"""pawtrack: one JSON request on stdin -> JSON Lines events on stdout. See PROTOCOL.md.
`pawtrack serve` is the long-lived variant (one request per line, models kept loaded): pawtrack/serve.py.
"""
import bisect
import json
from contextlib import ExitStack, closing, contextmanager, nullcontext
from itertools import chain
import os
import sys

# SAM 2 and the tagger draw tqdm bars on stderr, which serve forwards as log lines: off before anything imports tqdm.
os.environ.setdefault("TQDM_DISABLE", "1")
import time
import traceback

import cv2
import numpy as np

from pawtrack import progress
from pawtrack.progress import Progress
from pawtrack.loops import FOLD_PARAMS, LOOP_PARAMS, THUMB_W, detect_period, fold, held_frames, retime, thumb
from pawtrack.pipeline import (PIPE_PARAMS, cadence_fill, cadence_turns, cam_detrend, finish_range, snap_scenes,
                               normalize, project_auto, to_points)
from pawtrack.registry import coerce, load, param
from pawtrack.levels import LEVEL_PARAMS, apply_levels, leveled, scene_levels
from pawtrack.scenes import SCAN_WIDTH, SCENE_PARAMS, CutDetector
from pawtrack import flow_cache, flow_strokes, picture_strokes, way_up
from pawtrack.camera import CameraDetector, Jobs, _gray
from pawtrack.camera_moves import MoveDetector
from pawtrack.knot import knot_passes
from pawtrack import sam_side, shaft


def _knot_tagged(tags):
    """Any knot-related e621 tag (describe.KNOT: knot, knotted_penis, knotting, anal_knotting ...), without importing the tagger."""
    return any(t == "knot" or "knot" in t for t in tags)


def _xray_scene(spans, ts):
    """vNEXT (paw-8sy52): is the scene at frame times ts an X-ray shot? spans: the request's `xray` [[t0, t1], ...] (the X-ray shots
    in range, the app's shotView 'internal'). Per scene, by most of its frames (ponytail: a scene spanning an X-ray shot and a plain
    one without a cut between them reads as one; the document's cuts split shots)."""
    if not spans or not len(ts):
        return False
    t = np.asarray(ts, float)
    return bool(np.mean(np.logical_or.reduce([(t >= a) & (t < b) for a, b in spans])) > 0.5)
from pawtrack.trackers import NOTES, note
from pawtrack.score import aggregate, public, score
from pawtrack.video import open_frames, probe


def _describe_module():
    """pawtrack/describe.py is written separately: describe(video, start_ms, end_ms, params,
    emit_progress(done, total)) -> dict of result fields, and PARAMS (param schema)."""
    try:
        from pawtrack import describe
    except ImportError as e:
        raise RuntimeError(f"describe is not available: {e}") from e
    return describe


def cmd_list(req, emit):
    try:
        describe_params = _describe_module().PARAMS
    except Exception:  # a missing or broken describe must not break list
        traceback.print_exc()
        describe_params = None
    from pawtrack import gpu
    from pawtrack.serve import GPU_TRACKERS
    return {"trackers": [{"id": t.id, "name": t.name, "roi": t.roi, "channels": t.channels, "gpu": t.id in GPU_TRACKERS,  # v4.56
                          "params": t.schema(PIPE_PARAMS + SCENE_PARAMS + FOLD_PARAMS + LEVEL_PARAMS + shaft.SHAFT_PARAMS)}
                         for t in load().values()],
            "scene_params": SCENE_PARAMS, "loop_params": LOOP_PARAMS, "pixel_params": PIXEL_PARAMS, "describe_params": describe_params,
            "gpu": gpu.state(probe=False)}  # v4.56 (paw-k97q); paw-1dt4: a listed card is probed at its first use


def cmd_probe(req, emit):
    return {"media": probe(req["video"])}


def cmd_gray_frames(req, emit):
    """vNEXT (bean shots): the frames shown at `times` (ms), `width` px wide (default 128), as 8-bit gray (frames.luma) for
    the app's dct64 hash: {w, h, gray: base64 of the frames back to back, in the order of times}. CPU only."""
    import base64
    from pawtrack.frames import grab, luma
    times = [int(t) for t in req["times"]]
    if not times:
        raise ValueError("no times")
    prog = Progress(emit, len(times))
    g = [luma(img[..., ::-1]) for img in grab(req["video"], times, int(req.get("width") or 128), on=prog)]
    if len({x.shape for x in g}) > 1:
        raise ValueError("the frames are not all one size")
    h, w = g[0].shape
    return {"w": int(w), "h": int(h), "gray": base64.b64encode(b"".join(x.tobytes() for x in g)).decode("ascii")}


def cmd_scenes(req, emit):
    p = coerce(SCENE_PARAMS, req.get("params"))
    media = probe(req["video"])
    scenes, cam = _scan(req["video"], 0, None, p, Progress(emit), media["duration_ms"], moves=True, keep=media)
    scenes = [{**s, "camera": cam.segments(s["start_ms"], s["end_ms"])} for s in scenes]
    return {"scenes": [{**s, "cam_moves": cam_moves(s, cam.moves)} for s in scenes], "media": media}


def cam_moves(sc, det):
    """vNEXT (paw-it09): a scene's camera moves (camera_moves.MoveDetector.ranges) over its clean span: its fade ramps left
    out (a picture fading in reads as a zoom), none in a blank or a still."""
    if sc.get("kind") in ("blank", "still"):
        return []
    tr = sc.get("transition") or {}
    lo = sc["start_ms"] + (tr.get("in_ms", 0) if tr.get("in") == "fade" else 0)
    hi = sc["end_ms"] - (tr.get("out_ms", 0) if tr.get("out") == "fade" else 0)
    return det.ranges(lo, hi) if hi > lo else []


@contextmanager
def _one_cv_thread():
    """cv2's own threads off: with a frame per core already, splitting each small picture again only costs (a fifth of the CPU)."""
    n = cv2.getNumThreads()
    cv2.setNumThreads(1)
    try:
        yield
    finally:
        cv2.setNumThreads(n)


def _scan(video, start_ms, end_ms, p, prog, range_end_ms, stage=None, moves=False, keep=None):
    """One 160 px pass: the CutDetector (hard cuts, blanks / fades, dissolves, flashes, stills: pawtrack/scenes.py) and
    the camera. moves: the camera moves too
    (camera.moves). keep (paw-6lshj; the media facts, a pass over the whole video): what Flow track and the loop search would
    decode the video again for is measured from the same frames and kept (flow_cache.Recorder). The decoder, the camera's fits and
    the flow run in threads beside the cut detector, which reads the frames in order.
    -> (scenes [{start_ms, end_ms, kind, transition}] over [start_ms, range_end_ms], camera)."""
    keep = keep if keep and (keep["width"] or 0) > SCAN_WIDTH else None   # (a video that small is not scaled for Flow track)
    total, frames = open_frames(video, start_ms, end_ms, width=[SCAN_WIDTH, THUMB_W] if keep else SCAN_WIDTH)
    cut = CutDetector(p)
    prog(0, total, stage=stage)
    n, g0 = 0, None
    with _one_cv_thread(), Jobs() as jobs, closing(ahead(frames, TRACK_AHEAD)) as frames, closing(flow_cache.Recorder(video, jobs)) if keep else nullcontext() as rec:
        det, cam = _with_camera(cut, moves, jobs=jobs, whole=bool(keep))
        for t, img in frames:
            img, small = img if keep else (img, None)
            if det(t, img):
                prog.cut(cut.last_cut_ms)  # paw-svg5: each hard cut as it is found (cut_live: its own frame, decided a few frames on)
            # paw-svg5: the frame's change for the timeline (mean |gray step|; the detector's HSV score is hue noise on gray footage)
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            prog.sample(t, float(cv2.absdiff(g, g0).mean()) if g0 is not None and g0.shape == g.shape else None)
            g0 = g
            if rec:
                rec.push(t, img, small)
            n += 1
            prog(n)
        if n == 0:
            raise ValueError("no decodable video frames")
        jobs.done()
        if rec:
            cam.settle()
            rec.save(cam.twin, keep)
    prog(n, n, force=True)
    return cut.finish(start_ms, range_end_ms), cam


def _prescan(video, start, end, p, prog, width, feed):
    """paw-9nvi.13: Track's cut pre-pass (_scan) and its run's frames from one decode, when the app sent no cuts. Each frame
    at SCAN_WIDTH goes to the CutDetector; the run's frames (t <= end - 1, at `width`) to the tracker's prescan feeder and
    the thumbs. The run's camera (reset at the final hard cuts, as _with_camera feeds it) is replayed after the pass from the
    160 px gray frames, kept in a temp file (memory stays bounded on hours of video), one reset-free run per pool job.
    -> (scenes, run camera, frames [(t_ms, index)] for the run, thumb(index))."""
    import tempfile
    from concurrent.futures import ThreadPoolExecutor
    from pawtrack.groups import default_threads
    two = width != SCAN_WIDTH  # the run reads wider frames: its camera reads them (_gray scales them to 160 px itself)
    total, frames = open_frames(video, start, end, width=[SCAN_WIDTH, width] if two else SCAN_WIDTH)
    cut = CutDetector(p)
    T, TH, shapes = [], [], []
    prog(0, total, stage="scenes")
    g0 = None
    with tempfile.TemporaryFile() as f0, tempfile.TemporaryFile() as f1, ThreadPoolExecutor(default_threads()) as ex:
        files = [f0, f1] if two else [f0]
        for t, img in frames:
            img, big = img if two else (img, img)
            if cut(t, img):
                prog.cut(cut.last_cut_ms)
            g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            prog.sample(t, float(cv2.absdiff(g, g0).mean()) if g0 is not None and g0.shape == g.shape else None)
            g0 = g
            xs = (g, _gray(big)) if two else (g,)
            if not shapes:
                shapes = [x.shape for x in xs]
            elif [x.shape for x in xs] != shapes:
                raise ValueError("the frame size changed inside the video")
            for fh, x in zip(files, xs):
                fh.write(x.tobytes())
            if t <= end - 1:
                TH.append(thumb(big).astype(np.uint8))  # whole gray levels: float32 again is exact
                feed.push(t, big)
            T.append(t)
            prog(len(T))
        if not T:
            raise ValueError("no decodable video frames")
        prog(len(T), len(T), force=True)
        found = cut.finish(start, end)
        for fh in files:
            fh.flush()
        grays = [np.memmap(fh, np.uint8, "r", shape=(len(T), *shp)) for fh, shp in zip(files, shapes)]
        nt = len(TH)
        hard = sorted({bisect.bisect_left(T, c, 0, nt) for c in (s["start_ms"] for s in found[1:])} - {0, nt})  # _fixed_cuts
        starts = [0, *hard]
        runs = [ex.submit(_camera_run, grays[-1], T, a, b) for a, b in zip(starts, [*starts[1:], nt])]
        rcam = _camera_of(T[:nt], [r.result() for r in runs])
        del grays
    return found, rcam, nt, [(t, i) for i, t in enumerate(T[:nt])], lambda i: TH[i].astype(np.float32)


class FlowTiming:
    """paw-2lwvl: a grid Track's flow timing. Fed the run's frames at the flow width (open_frames' second width, the same swscale
    the flow_field tracker decodes with), it keeps their flow field (flow_field.Prescan); points() gives the flow_field tracker's
    points (its own defaults: field PCA, process_scene, the stroke snap) on the run's own scenes, which the app plays as the
    stroke's default turn timing (src/lib/flow-timing.js). The lab's flowspine flowpts.py, inside the Track job."""

    def __init__(self, kept=None, live=None):
        """live (paw-bu73p): the request's `flow_strokes` {how, spans}: on live action a scene inside a span plays a model's finished
        strokes (flow_field's param flow_strokes: how) in the place of flow's points."""
        from pawtrack.trackers import flow_field as FF
        from pawtrack.levels import LEVEL_PARAMS as LP
        self.FF, self.tr = FF, load()["flow_field"]
        self.p = coerce(self.tr.schema(PIPE_PARAMS + SCENE_PARAMS + FOLD_PARAMS + LP + shaft.SHAFT_PARAMS), {})
        self.p.update(live=bool(live), flow_strokes=(live or {}).get("how"))
        self.p["pipe_hold_ms"] = 300   # paw-jxtzt: a stop is two points here (a Flow pass gets its holds from the app's Detail)
        self.spans, self.looks, self.read = (live or {}).get("spans") or [], None, []   # read: per scene, did points() take them?
        self.width = self.p["flow_width"]
        self.at_cut = bool(kept and kept.at_cut)
        self.pre = FF.Prescan.of(kept, self.p) if kept else FF.Prescan(self.p)  # kept: a flow_cache.Field in the place of a decode
        self.pre.scored = True  # it keeps the 64 px thumbs (uint8): the pipeline reads them
        # ponytail: the whole run's field and thumbs stay in memory (~4 KB a frame: ~450 MB for an hour at 30 fps); per scene
        # as the cuts pass if long Tracks need it

    def feed(self, frames):
        """(t, [big, small]) frames -> (t, big), the small ones kept."""
        for t, (big, small) in frames:
            self.pre.push(t, small)
            yield t, big

    def points(self, starts, ends, cam, soft):
        """The run's scenes (starts / ends ms, the camera Track read, its soft cuts) -> flow's points [{at, pos}]. Per scene
        field_signal as the lab's harness calls it (no drawings retime: the flowspine numbers), then _track's own steps. Its
        notes are dropped (the run's notes are Track's)."""
        T, p, out, ev, n0 = self.pre.T, {**self.p, "soft_cuts": soft, "groups": []}, [], [], len(NOTES)
        self.read, fin = [], []
        if not T:
            return []
        if self.looks:
            self.looks.at([*starts, ends[-1]])
        self.small = bool(self.spans) and flow_strokes.wanted(self.p)
        B, D = self.pre.field(), self.pre.diffs
        for k, a in enumerate(starts):
            i0, i1 = bisect.bisect_left(T, a), bisect.bisect_left(T, (starts[1:] + [ends[-1]])[k])   # (a stopped Track read ahead of its end)
            if i1 <= i0:
                self.read.append(False)
                continue
            ts = T[i0:i1]
            q = self._model(ts, B[i0:i1], (starts[1:] + [ends[-1]])[k])
            self.read.append(bool(q))
            if q:
                fin += [r for r in _finished(q, 1, p) if not fin or r["at"] > fin[-1]["at"]]
                continue
            x = self.FF.field_signal(ts, B[i0:i1], [d for d in D[i0 + 1:i1] if d == d], p)
            if (k or self.at_cut) and len(x):
                x[0] = np.nan  # a cut frame is flagged, as _track does
            v, good = np.full(len(ts), np.nan), np.flatnonzero(np.isfinite(x))
            if len(good) >= 2:
                v[good] = _unit(x[good], p)
            _, pts, _ = process_scene(ts, v, [th.astype(np.float32) for th in self.pre.TH[i0:i1]], p, ev, {},
                                      soft=[c for c in soft if ts[0] < c <= ts[-1]], camera=cam.segments(ts[0], ts[-1] + 1))
            out += [q for q in pts if not out or q["at"] > out[-1]["at"]]
        del NOTES[n0:]
        out = snap_scenes(out, list(zip(starts, ends)), p)
        return sorted(out + fin, key=lambda r: r["at"]) if fin else out

    def _model(self, ts, B, end):
        """The model's finished turns of the scene of frames ts [(ms, 0..100)] | None: not asked for there, or it cannot."""
        mid = (ts[0] + end) / 2
        if not any(a <= mid < b for a, b in self.spans):
            return None
        if self.looks:
            return self.looks.strokes(ts[0], end)
        return flow_strokes.strokes(ts, B, end) if self.small else None


def flow_wanted(req):
    """paw-2lwvl: does this track request get flow's timing (result.flow)? Only the one the flowspine lab measured: Track's
    whole-frame grid (params box_seed "grid" sent, a box roi over the whole picture). A click-seeded run, a drawn or painted
    part's box (the part tracker's CPU fallback included) and a groups-only reseed get none: the app plays their own points."""
    roi = req.get("roi") or {}
    whole = roi.get("kind") == "box" and all(isinstance(roi.get(k), (int, float)) and abs(roi[k] - v) < 1e-6 for k, v in (("x", 0), ("y", 0), ("w", 1), ("h", 1)))
    return whole and (req.get("params") or {}).get("box_seed") == "grid" and not req.get("groups_only")


def _flow_points(flow, starts, ends, cam, soft):
    """result.flow, or {} when it fails: flow is an extra, a failure there drops it with a note and keeps the Track run."""
    n0 = len(NOTES)
    try:
        return {"flow": flow.points(starts, ends, cam, soft)}
    except Exception as e:  # noqa: BLE001 -- any failure in the flow side; the run's own result stands
        del NOTES[n0:]  # (the flow side's own notes)
        flow.read = []
        print(f"pawtrack: flow timing failed: {e!r}", file=sys.stderr)
        note("flow_failed", "Flow timing failed on this run, so it plays Track's own timing")
        return {}


def _camera_run(gray, T, a, b):
    """One reset-free run of the CameraDetector over frames [a, b) of a (n, h, w) gray stack -> (m (b - a, 8), s (b - a,), d (b - a,))."""
    cam = CameraDetector()
    for i in range(a, b):
        cam(T[i], np.asarray(gray[i]))
    d = np.asarray(cam.d, int)
    return np.asarray(cam.m, float).reshape(-1, 8), np.asarray(cam.s, float), np.where(d >= 0, d + a, -1)


def _camera_of(t, runs):
    """A CameraDetector holding the rows of consecutive runs, (m, s) or (m, s, d) each (its segments() reads t, m, s)."""
    cam = CameraDetector()
    cam.t, cam.m, cam.s = list(t), np.concatenate([r[0] for r in runs]), np.concatenate([r[1] for r in runs])
    if all(len(r) > 2 for r in runs):
        cam.d = np.concatenate([r[2] for r in runs])
    return cam


def _with_camera(det, moves=False, through=False, jobs=None, whole=False):
    """A cut detector (t, img) -> bool that also feeds a CameraDetector (pawtrack/camera.py), reset at each cut (through: never;
    its recut() resets it afterwards); moves: and a camera_moves.MoveDetector on the same frames (camera.moves).
    jobs (camera.Jobs): their fits run there; read them after its done(). whole: and a camera that is never reset (camera.twin;
    then settle() this one). -> (detector, camera)."""
    cam = CameraDetector(jobs, CameraDetector(jobs) if whole else None)
    mv = cam.moves = MoveDetector(jobs) if moves else None

    def both(t, img):
        cut = det(t, img)
        if cut and not through:
            cam.cut()
            if mv:
                mv.cut()
        g = img
        if whole:
            cam.twin(t, g := _gray(img))
        cam(t, g)
        if mv:
            mv(t, g)
        return cut
    return both, cam


def cmd_loop(req, emit):
    p = coerce(LOOP_PARAMS, req.get("params"))
    a, b = int(req["start_ms"]), int(req["end_ms"])
    kept = flow_cache.loop_thumbs(req["video"], a, b)  # paw-6lshj: Detect's own frames, no decode
    total, frames = (len(kept[0]), zip(*kept)) if kept else open_frames(req["video"], a, b, width=THUMB_W)
    ts, thumbs, prog = [], [], Progress(emit, total)
    for t, img in frames:
        ts.append(t)
        thumbs.append(img if kept else thumb(img))
        prog.sample(t, float(np.abs(thumbs[-1] - thumbs[-2]).mean()) if len(thumbs) > 1 else 0.0)  # paw-svg5: frame change
        prog(len(ts))
    prog(len(ts), len(ts), force=True)  # the last frames' trace too
    per, held = detect_period(thumbs), held_frames(thumbs)
    m = per["period_frames"]
    n = m if per["confidence"] >= p["loop_min_confidence"] else None
    ms = lambda k: round(k * (ts[-1] - ts[0]) / (len(ts) - 1), 3) if k else None
    return {"period_ms": ms(n), "period_frames": n, "confidence": per["confidence"], "cycles": per["cycles"] if n else 0,
            "kind": per["kind"], "prominence": per["prominence"], "motion_period_frames": m,
            "motion_period_ms": ms(m), "held": {"step": held["step"], "ratio": held["ratio"]},
            "media": probe(req["video"])}


PIXEL_PARAMS = [
    param("px_grid", "Region grid (cells per side)", "int", 3, 1, 12, hint="3: the 9drants (center vs the ring of eight)"),
    param("px_thumb_w", "Thumbnail width (px)", "int", THUMB_W, 16, SCAN_WIDTH, hint="the period and the cadence signal are found on thumbnails this wide"),
    param("px_band", "Band around the period (f0 / x .. f0 * x)", "float", 2.5, 1.1, 6.0),
    param("px_period_ms", "Period (ms, 0 = detect per shot)", "int", 0, 0, 5000),
    param("px_held_thr", "Held threshold (99th pct gray, 0 = auto)", "float", 0.0, 0.0, 64.0),
    param("px_smooth_s", "Smoothing before the band-pass (s)", "float", 0.06, 0.0, 0.5),
    param("px_style_half", "Style change: window each side (s)", "float", 4.0, 1.0, 15.0, hint="novelty compares the features' mean this long before and after each moment"),
    param("px_style_prom", "Style change: peak prominence", "float", 0.3, 0.05, 2.0, hint="as a share of the novelty's 95th percentile"),
    param("px_style_cells", "Style change: include cell shares", "bool", False, hint="off: the whole frame's change alone (the probe: the shares add noise)"),
]


def cmd_pixel_pass(req, emit):
    """vNEXT (paw-25np, the Experiments tab): one 160 px decode of [start_ms, end_ms] -> per frame the gray difference to
    the previous frame (whole frame and per grid cell), the camera, cuts, held frames, and per scene the stroke period
    and the kf_pca cadence signal (pipeline.cadence_signal) with its turns. No ML. PROTOCOL.md vNEXT (wt-experiments)."""
    import cv2
    from pawtrack.pipeline import cadence_signal, turns_of
    from pawtrack.loops import held_from_changed, held_from_diffs
    from pawtrack.style import style_change
    p = coerce(PIXEL_PARAMS + SCENE_PARAMS, req.get("params"))
    media = probe(req["video"])
    a = int(req.get("start_ms") or 0)
    b = int(req.get("end_ms") or media["duration_ms"])
    t_start = time.monotonic()
    total, frames = open_frames(req["video"], a, b, width=SCAN_WIDTH)
    cut = CutDetector(p)
    det, cam = _with_camera(cut)
    prog, k, tw = Progress(emit, total), p["px_grid"], p["px_thumb_w"]
    prog(0, total, stage="decode")
    ts, thumbs, mean, p90, cells, changed, prev = [], [], [], [], [], [], None
    for t, img in frames:
        det(t, img)
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        d = cv2.absdiff(g, prev if prev is not None and prev.shape == g.shape else g)
        prev = g
        ts.append(t)
        thumbs.append(thumb(img, tw))
        mean.append(float(d.mean()))
        p90.append(float(np.percentile(d, 90)))
        changed.append(int(np.count_nonzero(d > 12)))   # held frames: codec noise only (held_from_changed)
        cells.append(cv2.resize(d.astype(np.float32), (k, k), interpolation=cv2.INTER_AREA).ravel())  # mean per cell
        prog(len(ts))
    n = len(ts)
    if n < 2:
        raise ValueError("no decodable video frames")
    prog(n, n, stage="analyze", force=True)
    t_decode = time.monotonic() - t_start
    scenes = cut.finish(a, b)
    fps = 1000 * (n - 1) / (ts[-1] - ts[0])
    held = (held_from_diffs([np.percentile(np.abs(x - y), 99) for x, y in zip(thumbs[1:], thumbs[:-1])], p["px_held_thr"])
            if p["px_held_thr"] else held_from_changed(changed[1:], g.size))
    x, turns, per_scene, ta = np.full(n, np.nan), [], [], np.asarray(ts)
    for sc in scenes:
        i, j = np.searchsorted(ta, sc["start_ms"]), np.searchsorted(ta, sc["end_ms"])
        th = thumbs[i:j]
        per = detect_period(th) if j - i >= 16 else {"period_frames": None, "kind": None, "confidence": 0.0}
        P = round(p["px_period_ms"] * fps / 1000) if p["px_period_ms"] else per["period_frames"]
        c = cadence_signal(ts[i:j], th, period=P, band=p["px_band"], smooth_s=p["px_smooth_s"], new=held["new"][i:j]) if P else {}
        if c.get("x") is not None:
            x[i:j] = c["x"] / (float(c["x"].std()) or 1.0)  # unit std per scene: the scenes share one axis
            turns += [int(ts[i + q]) for q in turns_of(c["x"])]
        per_scene.append({"start_ms": sc["start_ms"], "end_ms": sc["end_ms"], "kind": sc.get("kind"),
                          "period_ms": _r(P * 1000 / fps, 1) if P else None, "period_frames": P, "detected_frames": per["period_frames"],
                          "period_kind": per["kind"], "confidence": per["confidence"], "band_hz": [_r(c.get("lo"), 3), _r(c.get("hi"), 3)],
                          "camera": cam.segments(sc["start_ms"], sc["end_ms"])})
    cuts = [s["start_ms"] for s in scenes[1:]]
    style = style_change(ts, np.asarray(cells), p["px_style_half"], p["px_style_prom"], cuts, req.get("script"), p["px_style_cells"])
    prog(n, n, force=True)
    m = cam.motion()[1]
    rnd = lambda v, nd=2: np.round(np.asarray(v, float), nd).tolist()
    return _json_safe({
        "t": ts, "diff_mean": rnd(mean), "diff_p90": rnd(p90), "grid": k, "cells": rnd(np.asarray(cells).ravel(), 1),
        "camera": {"dx": rnd(m[:, 0], 5), "dy": rnd(m[:, 1], 5), "zoom": rnd(m[:, 2], 5), "conf": rnd(m[:, 3], 2)},
        "cuts": cuts, "style": style,
        "held": {"new": held["new"].astype(int).tolist(), "step": held["step"], "ratio": held["ratio"], "thr": held["thr"]},
        "cadence": rnd(x, 3), "turns": turns, "scenes": per_scene, "fps": round(fps, 3),
        "params": p, "media": media, "timing": {"decode_s": round(t_decode, 2), "total_s": round(time.monotonic() - t_start, 2), "frames": n}})


def cmd_describe(req, emit):
    """One range (start_ms, end_ms), or v4.2 `ranges`: [[start_ms, end_ms], ...] in one process and one model load.
    With ranges: progress carries `range` (index) and `ranges` (count), done/total count frames over all ranges; each
    range's result (or {"error"}) is sent as a `described` event as soon as it is done, and again in `results`."""
    d = _describe_module()
    p = coerce(d.PARAMS, req.get("params"))
    ranges = req.get("ranges")
    if ranges is not None and not (isinstance(ranges, list) and ranges
                                   and all(isinstance(r, list) and len(r) == 2 and r[1] > r[0] for r in ranges)):
        raise ValueError("ranges: a non-empty list of [start_ms, end_ms] with end_ms > start_ms")
    try:
        import torch
        if not torch.cuda.is_available():
            raise RuntimeError("describe needs a CUDA GPU (no CPU fallback)")
        spans = [(int(a), int(b)) for a, b in ranges] if ranges else [(int(req["start_ms"]), int(req["end_ms"]))]
        n, f = len(spans), p["frames"]
        if d._MODEL is None:
            emit({"type": "progress", "done": 0, "total": n * f, "stage": "model load"})
            d.load()
        if ranges is None:
            res = d.describe(req["video"], *spans[0], p,
                             lambda done, total, *fr: emit({"type": "progress", "done": int(done), "total": int(total), **_seen(fr)}))
            return {**res, "media": probe(req["video"])}
        results = []
        for i, (a, b) in enumerate(spans):
            ev = lambda done, total, *fr, i=i: emit({"type": "progress", "done": i * f + int(done), "total": n * f,
                                                     "stage": "describe", "range": i, "ranges": n, **_seen(fr)})
            try:
                r = d.describe(req["video"], a, b, p, ev)
            except Exception as e:  # one bad range (no decodable frames) must not lose the others
                traceback.print_exc()
                r = {"error": f"{type(e).__name__}: {e}"}
            emit({"type": "described", "range": i, **_json_safe(r)})
            results.append(r)
    except ImportError as e:  # its heavy deps are imported lazily inside describe()
        raise RuntimeError(f"describe dependencies are not installed: {e}") from e
    return {"results": _json_safe(results), "media": probe(req["video"])}


def _seen(fr):
    """paw-svg5: describe's frame (t_ms, tags seen) as a progress event's `trace` (one per frame: it runs ~10 frames a second)."""
    return {"trace": [[int(fr[0]), int(fr[1])]]} if len(fr) == 2 else {}


def cmd_tag_image(req, emit):
    """v4.40: the Hydra tagger on ONE still image (`image`: a file path): {scores: {tag: p}} of the count tags (solo / duo / trio / group)
    and the best gender pairings, raw probabilities (the labeling workspace's "duos first"). CUDA only; the describe child runs it."""
    img = req.get("image")
    if not isinstance(img, str) or not img:
        raise ValueError("tag_image needs image (a file path)")
    try:
        import torch
        if not torch.cuda.is_available():
            raise RuntimeError("tag_image needs a CUDA GPU (no CPU fallback)")
        return _describe_module().tag_image(img, int(req.get("seqlen") or 512))
    except ImportError as e:
        raise RuntimeError(f"tag_image dependencies are not installed: {e}") from e


def cmd_throb(req, emit):
    """vNEXT (paw-059jm): the penis's twitches over [start_ms, end_ms] (a Throbbing modifier's span, at most 60 s): SAM 2.1
    on a crop, seeded with `seed` {poly, t_ms} (his painted penis) or, without one, the tagger's penis box
    (pawtrack/throb.py). CUDA only. -> {throb: {seed, t, trace, twitches: [{at, size (%), end}], frames, lost, ...}}."""
    from pawtrack import throb
    return _span_job(req, emit, throb, "throb")


def cmd_wink(req, emit):
    """vNEXT (paw-dq7nt): a hole's clenches over [start_ms, end_ms] (a Winking modifier's span, at most 60 s), as throb:
    seeded with his painted anus / vulva or the tagger's box for either (pawtrack/wink.py). CUDA only.
    -> {wink: {seed, part?, t, trace, clenches: [{at, size}], frames, lost, ...}}."""
    from pawtrack import wink
    return _span_job(req, emit, wink, "wink")


def cmd_grow(req, emit):
    """vNEXT (paw-5q927): how much a painted part grows or stretches over [start_ms, end_ms] (a modifier's span whose strength
    follows a mask, at most 60 s), as throb: seeded with his painting of params.part or the tagger's box for it
    (pawtrack/grow.py). CUDA only. -> {grow: {seed, part, t, trace (the stretch, %), frames, lost, ...}}."""
    from pawtrack import grow
    return _span_job(req, emit, grow, "grow")


def _span_job(req, emit, mod, name):
    """throb / wink / grow: the request checked, then mod.run over the span with progress events of stage `name`."""
    from pawtrack import throb, vram
    a, b, seed = int(req["start_ms"]), int(req["end_ms"]), req.get("seed")
    if not 0 < b - a <= throb.MAX_RANGE_MS:
        raise ValueError(f"end_ms must be > start_ms and at most {throb.MAX_RANGE_MS} ms after it")
    if seed is not None and not (isinstance(seed, dict) and isinstance(seed.get("poly"), list) and len(seed["poly"]) >= 3
                                 and isinstance(seed.get("t_ms"), (int, float))):
        raise ValueError("seed: {poly (>= 3 points, 0..1), t_ms} or null")
    if vram._cuda() is None:
        raise RuntimeError(f"{name} needs a CUDA GPU (SAM on the CPU takes minutes)")
    res = mod.run(req["video"], a, b, seed, dict(req.get("params") or {}),
                  lambda done, total, stage=name: emit({"type": "progress", "done": int(done), "total": int(total), "stage": stage}))
    return _json_safe({name: res})


def _json_safe(x):
    """NaN/inf -> null, numpy scalars -> python, recursively (json.dumps would emit bare NaN)."""
    if isinstance(x, dict):
        return {k: _json_safe(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_json_safe(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return float(x) if np.isfinite(x) else None
    return x.item() if isinstance(x, np.generic) else x


def dumps(obj):
    """One JSONL line of obj, as json.dumps(_json_safe(obj)) gives it. Plain JSON (no NaN / inf, no numpy scalar other
    than float64, which json writes as float) skips the walk: a points frame is ~75 KB of lists and the walk was ~2/3 of
    the time spent sending a TAPNext scene's frames (paw-iyl3)."""
    try:
        return json.dumps(obj, separators=(",", ":"), allow_nan=False)
    except (TypeError, ValueError):
        return json.dumps(_json_safe(obj), separators=(",", ":"))


def cmd_score(req, emit):
    """Candidate script vs reference script (pawtrack/score.py). No video decode."""
    acts = lambda k: sorted(({"at": int(a["at"]), "pos": float(a["pos"])} for a in req[k]), key=lambda a: a["at"])
    cand, ref = acts("candidate"), acts("reference")
    t0, t1, fps = int(req["start_ms"]), int(req["end_ms"]), float(req.get("fps") or 30.0)
    if t1 <= t0:
        raise ValueError("end_ms must be > start_ms")
    spans = [(int(s["start_ms"]), int(s["end_ms"])) for s in req.get("scenes") or []] or [(t0, t1)]
    rows = []
    for a, b in spans:
        s = score(cand, ref, max(a, t0), min(b, t1), fps)
        if s:
            rows.append(s)
    out = {"overall": public(aggregate(rows)) if req.get("scenes") else public(rows[0]) if rows else {}}
    if req.get("scenes"):
        out["scenes"] = [public(s) for s in rows]
    return _json_safe(out)


TRUE_LEVELS = {"levels": True, "pipe_cam_detrend": False, "pipe_norm_window_ms": 0, "snap_strokes": "off"}


def true_levels(tracker, p):
    """paw-bu73p: p for a tracker whose values are true positions (registry `levels`): every step that moves a level is off (the camera
    trend, the local range, the snap; `levels`: the scene's 0..1 range and the shaft's say on the direction too). What finds the
    turns stays. Any other tracker: p itself."""
    return {**p, **TRUE_LEVELS} if tracker.levels and tracker.levels(p) else p


def _finished(turns, sign, p):
    """A tracker's finished turns [(ms, 0..100)] -> points as to_points gives them: only the output range and Invert act on them."""
    lo, hi = p["pipe_pos_min"], p["pipe_pos_max"]
    return [{"at": int(round(t)), "pos": int(round(lo + (hi - lo) * (y if sign > 0 else 100 - y) / 100))} for t, y in turns]


def _unit(vals, p):
    """A scene's tracker values -> 0..1: over the scene (_scalar), true positions as they read."""
    return np.clip(np.asarray(vals, float), 0, 1) if p.get("levels") else _scalar(vals)


def _scalar(vals):
    """Tracker values (floats or (dx, dy) tuples, no None) -> 0..1 over this scene."""
    return normalize(project_auto(vals) if isinstance(vals[0], tuple) else vals)


class Live:
    """_scalar over the values so far, its newest one, a value at a time. normalize's own arithmetic on a running range: the whole
    history again for every frame made the sending of a long shot's frames grow with its square (90 s for 290 s of video)."""

    def __init__(self):
        self.hist, self.lo, self.hi = [], np.inf, -np.inf

    def __call__(self, val):
        if isinstance(val, tuple):   # 2-D values: their axis turns with every one
            # ponytail: O(n) a frame; only a click / box run on centroid_auto comes here
            self.hist.append(val)
            return float(_scalar(self.hist)[-1])
        v = np.float64(val)
        self.lo, self.hi = min(self.lo, v), max(self.hi, v)
        return 0.5 if self.hi - self.lo < 1e-9 else float((v - self.lo) / (self.hi - self.lo))


def _unpack(val, p):
    """Plug-in value -> (primary value, channels dict | None, confidence | None).
    Forms: float | (dx, dy) | None, or {"channels": {...}, "confidence": c, "value": optional}
    (without "value", the channel named by the "primary" param is the primary signal)."""
    if not isinstance(val, dict):
        return val, None, None
    ch = val.get("channels") or {}
    return (val["value"] if "value" in val else ch.get(p["primary"])), ch, val.get("confidence")


def _r(v, nd=4):
    return None if v is None or not np.isfinite(v) else round(float(v), nd)


def _fixed_cuts(cuts):
    """v3.1 `cuts` in place of the CutDetector: a frame starts a scene iff it is the first frame >= a cut.
    The first call (the range's first frame) swallows every cut at or before it."""
    pending = sorted(float(c) for c in cuts)

    def det(t, img):
        hit = bool(pending) and t >= pending[0]
        while pending and t >= pending[0]:
            pending.pop(0)
        return hit
    return det


def parse_cuts(cuts):
    """v4.9 `cuts`: numbers (hard) or {"t_ms", "kind": "hard" | "soft", "why"?} -> (hard [ms], soft [ms] sorted)."""
    hard, soft = [], []
    for c in cuts:
        if isinstance(c, (int, float)) and not isinstance(c, bool):
            hard.append(float(c))
            continue
        t = c.get("t_ms") if isinstance(c, dict) else None
        if not isinstance(t, (int, float)) or isinstance(t, bool) or c.get("kind", "hard") not in ("hard", "soft"):
            raise ValueError(f'cuts: a number or {{"t_ms": ms, "kind": "hard" | "soft"}}, got {c!r}')
        (soft if c.get("kind") == "soft" else hard).append(float(t))
    return hard, sorted(soft)


SEM_IDS = {"penis": 1, "balls": 2, "hips": 3}  # points.SEM: old clients' pts 6th element stays these


def parse_groups(groups):
    """v4.11 `track.groups`: [{name, poly: [[x, y], ...] (0..1, >= 3 vertices), pinned?: bool, t_ms?: ms}] -> the same
    validated: name lower-cased to [a-z0-9] ("other" if nothing is left; a repeat gets 2, 3, ...), pinned default true
    (false = a `body` seed hull), t_ms float | None, poly a list of [x, y] clipped to 0..1, and id: the pts 6th element
    of a pinned group (penis / balls / hips 1 / 2 / 3, any other name 4, 5, ... in request order; None unpinned).
    v4.12: optional who (an entity: "c1" = Bottom | "c2" = Top | vNEXT "b2" / "t2" ... Bottom / Top n, "y1" ... Toy n, "e1" ... Tentacle n; "x" read as before), part (a name as above) and side ("l" | "r"): with a who or a part the name is
    derived, who_part_side ("c1_penis", "c2_hand_l"; underscores kept), and who / part / side come back (None when
    absent); without them the v4.11 rules apply unchanged.
    v4.21: optional points ([[x, y], ...], >= 1, 0..1 frame, clipped) on a pinned group: Track seeds exactly these points
    for it on its frame instead of laying them inside the polygon (points.box_seeds `fixed`)."""
    import re
    from pawtrack.partlabel import is_who
    if not isinstance(groups, list):
        raise ValueError("groups: a list")
    out, seen, nxt = [], set(), 4
    for g in groups:
        poly = g.get("poly") if isinstance(g, dict) else None
        if not (isinstance(poly, list) and len(poly) >= 3 and all(
                isinstance(q, (list, tuple)) and len(q) == 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in q)
                for q in poly)):
            raise ValueError(f'groups: {{"name", "poly": [[x, y], ...] (>= 3 vertices)}}, got {g!r}'[:300])
        t = g.get("t_ms")
        if t is not None and (not isinstance(t, (int, float)) or isinstance(t, bool)):
            raise ValueError("groups: t_ms must be a number")
        clean = lambda v: re.sub(r"[^a-z0-9]", "", str(v or "").lower())
        who, part, side = g.get("who"), g.get("part"), g.get("side")
        if who is not None and not (is_who(who) or who == "x") or side not in (None, "l", "r"):
            raise ValueError(f'groups: who an entity (c1, c2, b2, t2, y1, e1 ...), side "l" | "r", got {who!r} / {side!r}')
        if who or part:
            part = clean(part) or clean(g.get("name")) or "other"
            base = "_".join(x for x in (who, part, side) if x)
        else:
            base = clean(g.get("name")) or "other"
        name, k = base, 2
        while name in seen:
            name, k = f"{base}{k}", k + 1
        seen.add(name)
        pts = g.get("points")
        if pts is not None and not (isinstance(pts, list) and pts and all(
                isinstance(q, (list, tuple)) and len(q) == 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in q)
                for q in pts)):
            raise ValueError(f'groups: points must be [[x, y], ...] (>= 1), got {pts!r}'[:300])
        pinned = bool(g.get("pinned", True))
        gid = None
        if pinned:
            gid = SEM_IDS.get(name)
            if gid is None:
                gid, nxt = nxt, nxt + 1
        out.append({"name": name, "poly": [[min(1.0, max(0.0, float(x))), min(1.0, max(0.0, float(y)))] for x, y in poly],
                    "pinned": pinned, "t_ms": None if t is None else float(t), "id": gid,
                    "who": who, "part": part or None, "side": side,
                    **({"shaft": True} if g.get("shaft") is True else {}),  # v4.17: shaft consumption pass
                    **({"depth": True} if g.get("depth") is True and pinned else {}),  # v4.52: the same pass on any part (opt-in)
                    **({"rival": True} if g.get("rival") is True and pinned else {}),  # paw-q8we2: only kept apart from the others (sam2_mask)
                    **({"key": True} if g.get("key") is True and pinned else {}),  # vNEXT (paw-xlse7): the act's key part
                    **({"points": [[min(1.0, max(0.0, float(x))), min(1.0, max(0.0, float(y)))] for x, y in pts]}
                       if pts and pinned else {}),  # v4.21: seed exactly these
                    **({"fixes": _fixes(g.get("fixes"))} if g.get("fixes") and pinned else {}),  # v4.39: sam2_mask corrections
                    **({"erased": er} if (er := _erased(g.get("erased"))) else {}),  # v4.53: what the owner erased on its frame
                    **({"knot": kn} if pinned and (kn := _erased(g.get("knot"))) else {})})  # v4.54: the group's knot section (outlines)
    return out


def _erased(polys):
    """v4.53 (paw-yx6q) a group's `erased` [[[x, y], ...] (>= 3), ...]: what the owner erased from it on its frame (0..1);
    v4.54 (paw-njnf) the same shape for a group's `knot` section. Malformed outlines are skipped, never an error (an old
    client never sends them; a bad one costs only the cut / the section)."""
    ok = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    return [[[min(1.0, max(0.0, float(x))), min(1.0, max(0.0, float(y)))] for x, y in q] for q in polys or ()
            if isinstance(q, list) and len(q) >= 3 and all(isinstance(v, (list, tuple)) and len(v) == 2 and all(ok(c) for c in v) for v in q)] \
        if isinstance(polys, list) else []


def _fixes(fixes):
    """v4.39 a group's `fixes` [{t_ms, poly}] (the owner's mask corrections on later frames; sam2_mask prompts them)."""
    ok = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    if not isinstance(fixes, list) or not all(isinstance(f, dict) and ok(f.get("t_ms")) and isinstance(f.get("poly"), list) and len(f["poly"]) >= 3
                                              and all(isinstance(q, (list, tuple)) and len(q) == 2 and all(ok(v) for v in q) for q in f["poly"]) for f in fixes):
        raise ValueError(f'groups: fixes must be [{{"t_ms", "poly": [[x, y], ...] (>= 3)}}], got {fixes!r}'[:300])
    return [{"t_ms": float(f["t_ms"]), "poly": [[min(1.0, max(0.0, float(x))), min(1.0, max(0.0, float(y)))] for x, y in f["poly"]]} for f in fixes]


def _painted_goal(groups):
    """paw-q8we2: is a part the run's first one goes into painted (named as a rival: not tracked)."""
    got, how = shaft.receiver(groups[0], groups, 9) if groups else ([], "none")
    return how == "parts" and any(g.get("rival") for g in got)


def mask_inside(rows, fps, knot=False, events=None, xray=False, first=None, into=False):
    """v4.39: a sam2_mask run on a painted shaft + the region it goes into (vNEXT: or alone): per scene, the shaft's raw
    measure (sem_<name>_mL ..., sam2_mask.MASK_RAW, and its _vis) -> sem_<name>_in / _in_conf / _len / _ain / _ain_conf in
    the rows (shaft.mask_scene; paw-8wf5c: _anc, the region in view, lets it read a vanished mask as all the way in), the record for scenes[].shaft.
    paw-hko2t: everything the T run's second SAM pass (_shaft_scene) used to add, from this one: _why, _vis / _bx .. _w held at the
    base where it went all the way in, _grip / _grip_conf (a split shaft) and, knot (the scene tagged knotting), _knot, the record's
    knot {at_w, half_w} and the knot events into events (shaft.scene_tail). vNEXT (paw-8sy52) xray: the scene is an X-ray shot (the mask
    is the part inside: shaft.mask_scene's xray). first: the name of the run's first part (its value).
    into: what the shaft goes into (another character's mouth, hips ...) is painted in this shot, though not tracked: a shaft that
    shrank and then was gone (shaft.going_in) is inside it. -> {records, sign_from: None} | None (no such shaft)."""
    names = sorted({c[4:-3] for r in rows for c in (r[2] or ()) if c.startswith("sem_") and c.endswith("_mL")})
    ts = [r[0] for r in rows]
    recs = {}
    for nm in names:
        col = lambda k: np.array([np.nan if not r[2] or r[2].get(f"sem_{nm}_{k}") is None else r[2][f"sem_{nm}_{k}"] for r in rows], float)
        c = {k: col(k) for k in ("mL", "w", "holes", "gap", "edge", "dp", "mconf", "vis", "ac", "sp", "spt", "shape", "anc",
                                 "bx", "by", "ex", "ey", "ka", "kh", *shaft.GRIP)}
        if into and not np.isfinite(c["anc"]).any():
            c["anc"] = np.where(np.isfinite(shaft.going_in(c["vis"], c["mconf"], fps)), 1.0, np.nan)
        res = shaft.mask_scene(c, fps, knot=knot, xray=xray)
        if res is None:
            recs[nm] = {"source": "none", "from": "mask", "note": "the shaft or the region was never measured together"}
            continue
        ch, recs[nm] = res
        del ch["ln"]
        _, ev = shaft.scene_tail(c, ch, recs[nm], ts)
        if events is not None:
            events += [{**e, "label": f"{e['label']} ({nm})"} for e in ev]
        for k, x in ch.items():
            for row, val in zip(rows, x):
                if row[2] is not None:
                    row[2][f"sem_{nm}_{k}"] = None if not np.isfinite(val) else float(val)
        # paw-q8we2: the run plays its first part's visible share: where that is the shaft and it went in, its script goes deep there too
        for i, r in enumerate(rows):
            if r[1] is None and r[2] and first == nm and r[2].get(f"sem_{nm}_vis") is not None:
                rows[i] = (r[0], r[2][f"sem_{nm}_vis"], *r[2:])
    return {"records": recs, "sign_from": None} if recs else None


SUGGEST_PARAMS = None


def cmd_suggest_groups(req, emit):
    """v4.11: the groups the points trackers would pin on a frame, as polygons (partlabel.suggest). t_ms = that frame (the
    one at or before it); without t_ms, start_ms / end_ms = a scene and params.seed_frame picks its frame as the tracker
    would (first, or auto: the thumbnail medoid). roi (optional box): only regions peaking inside it.
    v4.13: prior (optional, [{name, who?, part?, side?, poly?}]: the previous shot's groups after a hard cut inside one
    scene): the suggestions that re-find a prior identity take it, flagged unconfirmed (partlabel.match_prior); the
    result's `missing` lists the prior names not found.
    v4.18: seed {dir, key} (optional): the learned part head under dir (pawtrack/seeder.py, trained by `seed_train`)
    answers for the parts it has enough painted examples of, and key (the video's media hash) names the characters
    from that video's painted Bottom / Top; candidates (optional, [ms]: frames near the start of the shot): every one is
    scored (parts shown confidently, partlabel.frame_parts) and the best is suggested on (ties: the first listed),
    frame "best" with `candidates` [{t_ms, parts}]. The params who_split (v4.17) and who_left (v4.19) went in paw-s57x: bodies
    first, Bottom = the character whose head is further left (else its parts').
    v4.20: candidate_bonus (optional, [float] parallel to candidates): added to a candidate's parts when picking the best
    (pick_candidate); result candidates carry `bonus`.
    v4.29: param head_shape (sam | head): the learned parts' and the CAM parts' outlines are drawn by SAM from the head's peak (groups carry
    `mask_from` sam | head | cam; result `sam` = the step's counts and ms); see PROTOCOL.
    v4.26: image (optional, a file path) in place of video: the still is the one frame (t_ms 0, frame "image", no candidates);
    everything else answers as on a video frame (learned head where it has enough examples, the tagger's CAMs for the rest).
    vNEXT: trace true: the same answer plus `trace`, how it got there (partlabel.suggest_traced): the app's "What Suggest sees"."""
    global SUGGEST_PARAMS
    import time
    from pawtrack import partlabel, segment
    from pawtrack.frames import grab
    from pawtrack.registry import coerce, param
    from pawtrack.points import AUTO_RULE, roi_region, seed_candidates
    SUGGEST_PARAMS = SUGGEST_PARAMS or [
        param("seed_frame", "Seed frame", "choice", "first", choices=["first", "auto"]),
        param("sem_shape", "Outline", "choice", partlabel.SHAPE, choices=["cam", "grabcut", "sam"]),
        param("head_shape", "Seeded parts drawn by", "choice", partlabel.HEAD_SHAPE, choices=["sam", "head"],
              hint="sam: the learned head (or the tagger's heat) locates a part and SAM 2 draws it, from the head's peak (v4.29); head: the head's own coarse blob"),
        param("paint_margin", "Paint margin (%)", "float", 15.0, 0.0, 100.0,
              hint="v4.33: SAM-drawn parts are pulled this far inside their edge, the app's own paint margin (a share of the part's size; 0 = at the edge)")]
    p = coerce(SUGGEST_PARAMS, req.get("params"))
    video, roi, t, image = req.get("video"), req.get("roi"), req.get("t_ms"), req.get("image")
    if image is not None and not isinstance(image, str):
        raise ValueError("image is a file path")
    media = None if image else probe(req["video"])
    if image:
        t, how = 0, "image"
    elif t is None:
        a, b = int(req["start_ms"]), int(req["end_ms"])
        if b <= a:
            raise ValueError("end_ms must be > start_ms")
        t, how = a, "first"
        if p["seed_frame"] == "auto":
            _, fr = open_frames(video, a, b, width=THUMB_W)
            ts, th = [], []
            for tt, img in fr:
                ts.append(tt)
                th.append(thumb(img))
            if len(ts) >= 2:
                t, how = ts[seed_candidates(ts, th, roi)[AUTO_RULE]], "auto"
            elif ts:
                t = ts[0]
    else:
        how = "given"
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("suggest_groups needs a CUDA GPU (the describe tagger; no CPU fallback)")
    if not partlabel.hydra_ready():
        raise RuntimeError("suggest_groups needs the describe extra's tagger weights")
    from pawtrack import seeder
    seed = req.get("seed") or {}
    head = seeder.Head.load(seed.get("dataset") or seed.get("dir")) if seed.get("dir") else None   # v4.32: the active dataset's head
    prefer = seed.get("features") if seed.get("features") in ("auto", "hydra") else "auto"
    asked, why = head, None
    head, why = seeder.usable_head(head, prefer)   # v4.28: a head is used only with the feature source it was trained on
    width = 1920 if image or (media["width"] or 0) > 1920 else None
    t0 = time.perf_counter()
    if _describe_module()._MODEL is None:
        emit({"type": "progress", "done": 0, "total": 1, "stage": "model load"})
    cands = None
    want = [int(round(c)) for c in req.get("candidates") or [] if isinstance(c, (int, float))]
    bonus = candidate_bonus(req.get("candidates"), req.get("candidate_bonus"))
    if want and how == "given":
        ts = [int(round(t))] + [c for c in want if c != int(round(t))]
        n = partlabel.frame_parts(list(zip(ts, grab(video, ts, width=width))), head)
        cands = [{"t_ms": a, "parts": b, **({"bonus": bonus[a]} if a in bonus else {})} for a, b in zip(ts, n)]
        best = pick_candidate(ts, n, bonus)
        if best:
            t, how = ts[best], "best"
    bgr = seeder.read_image(image, 1920) if image else grab(video, [t], width=width)[0]
    ign = seeder.request_ignore(req.get("ignore"))   # v4.31: regions the owner marked ignore on this picture: blanked as in training, nothing proposed inside
    bgr = seeder.blank(bgr, ign)
    fn = partlabel.suggest_traced if req.get("trace") is True else partlabel.suggest
    groups = fn(bgr, roi_region(roi), p["sem_shape"], head=head, head_shape=p["head_shape"], margin=p["paint_margin"],
                key=segment.frame_key(image or video, 0 if image else int(round(t)), ign),
                who_ref=head.refs.get(seed.get("key")) if head is not None else None, cards=request_cards(req.get("cards")),
                painted=request_painted(req.get("painted")))
    trace = None
    if req.get("trace") is True:
        groups, trace = groups
        trace["heat"] = {n: {**heat_grid(h["map"]), "score": round(h["score"], 3), "source": h["source"]} for n, h in trace["heat"].items()}
    groups = seeder.drop_ignored(groups, ign)
    groups, missing = partlabel.match_prior(groups, req.get("prior") or [], bgr.shape[1] / bgr.shape[0])
    return {"t_ms": int(round(t)), "frame": how, "groups": groups, **({"missing": missing} if req.get("prior") else {}), "frame_wh": [int(bgr.shape[1]), int(bgr.shape[0])],
            "ms": int(round(1000 * (time.perf_counter() - t0))), "media": media or {"width": int(bgr.shape[1]), "height": int(bgr.shape[0])},
            **({"trace": trace} if trace is not None else {}), **({"candidates": cands} if cands is not None else {}), **({"sam": partlabel.LAST["sam"]} if partlabel.LAST.get("sam") else {}), **({"who": partlabel.LAST["who"]} if partlabel.LAST.get("who") else {}),
            **({"seeder": seeder_record(asked, prefer, why)} if seed.get("dir") else {})}


def request_painted(ps):
    """vNEXT `painted` [{w, h, rle, part, who?, side?}] (the owner's named regions of the picture) -> [{part, who, side, mask (bool)}];
    anything malformed is left out."""
    from pawtrack import seeder
    out = []
    for p in ps if isinstance(ps, list) else ():
        if isinstance(p, dict) and isinstance(p.get("part"), str) and isinstance(p.get("rle"), list) and int(p.get("w") or 0) > 0 and int(p.get("h") or 0) > 0:
            out.append({"part": p["part"], "who": p.get("who") if isinstance(p.get("who"), str) else None, "side": p.get("side") if p.get("side") in ("l", "r") else None,
                        "mask": seeder.decode_mask(p) >= 0.5})
    return out


def request_cards(c):
    """vNEXT `cards` {who: {present?: [part], absent?: [part]}} -> the cards of Bottom 1 and Top 1 ({c1?, c2?}, the two Suggest names)
    or None. Other entities' cards and anything malformed are left out."""
    out = {}
    for w, v in (c.items() if isinstance(c, dict) else ()):
        if w in ("c1", "c2") and isinstance(v, dict):
            out[w] = {k: [p for p in v[k] if isinstance(p, str)] for k in ("present", "absent") if isinstance(v.get(k), list)}
    return out or None


def heat_grid(a):
    """(ph, pw) heat 0..1 -> {w, h, map: [0..255 per cell, row-major]} (what seed_heat sends: a patch grid, small)."""
    a = np.clip(np.nan_to_num(np.asarray(a, np.float32)), 0, 1)
    return {"w": int(a.shape[1]), "h": int(a.shape[0]), "map": np.round(a * 255).astype(np.uint8).reshape(-1).tolist()}


def cmd_seed_heat(req, emit):
    """vNEXT (the painter's live heat): what the models see on one still, as suggest_groups computes it but without outlines, SAM or
    characters: image (a file path), seed {dir, dataset?, features?} (the head as suggest_groups loads it), ignore (optional, as
    suggest_groups). -> {heat: {parts: {part: {w, h, map, score}} (the learned head's heat per part it answers for; score = its peak),
    tags: {name: {w, h, map, p}} (the tagger's CAM for each SUGGEST part whose tags passed, normalized to its peak; p = the tag
    probability)}, seeder: the head's record (null: none trained), ms}. GPU (the tagger), about one tagger pass. vNEXT card_tags (a list
    of tag names, optional): heat also carries `card` {tag: {w, h, map, p}} (the attention map of each listed tag that passes, normalized
    to its peak) and `card_scores` {tag: p} (every listed tag at or above 0.05): a second tagger pass, the character cards' guesses."""
    import time
    from pawtrack import partlabel, seeder
    image = req.get("image")
    if not isinstance(image, str):
        raise ValueError("seed_heat needs image (a file path)")
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("seed_heat needs a CUDA GPU (the describe tagger)")
    if not partlabel.hydra_ready():
        raise RuntimeError("seed_heat needs the describe extra's tagger weights")
    t0 = time.perf_counter()
    seed = req.get("seed") or {}
    prefer = seed.get("features") if seed.get("features") in ("auto", "hydra") else "auto"
    asked = seeder.Head.load(seed.get("dataset") or seed.get("dir")) if seed.get("dir") else None
    head, why = seeder.usable_head(asked, prefer)
    bgr = seeder.blank(seeder.read_image(image, 1920), seeder.request_ignore(req.get("ignore")))
    probs, cam, fx = {}, {}, []
    _, rec = partlabel.sem_regions(bgr, (0.0, 0.0, 1.0, 1.0), probs, cam, partlabel.SUGGEST, partlabel.SUGGEST_VOCAB, feats=fx)
    tags = {n: {**heat_grid(cam[n]), "p": round(float(rec[n]["score"]), 3)} for n in cam if n in rec}
    parts = {}
    if head is not None:
        if head.features["source"] != "hydra":
            fx = [seeder.head_features(head, bgr)]
        if fx:
            hm = head.heat(*fx[0])
            for i, p in enumerate(seeder.PARTS):
                if head.use[i]:
                    parts[p] = {**heat_grid(hm[..., i]), "score": round(float(np.max(hm[..., i])), 3)}
    heat = {"parts": parts, "tags": tags}
    card = [t for t in (req.get("card_tags") or []) if isinstance(t, str)][:4000]
    if card:
        cp = {}
        hm = partlabel.heat_maps([(0, bgr)], probs=cp, vocab={t: [t] for t in card})[0]
        heat["card"] = {t: {**heat_grid(m / max(float(m.max()), 1e-6)), "p": round(float(cp[t][-1]), 3)} for t, m in hm.items() if t in cp}
        heat["card_scores"] = {t: v[-1] for t, v in cp.items() if v and v[-1] >= 0.05}
    return {"heat": heat, "ms": int(round(1000 * (time.perf_counter() - t0))),
            **({"seeder": seeder_record(asked, prefer, why)} if seed.get("dir") else {})}


def cmd_hydra_view(req, emit):
    """vNEXT: what the tagger sees on ONE frame (the app's "Show what Hydra sees"; read-only): video + t_ms, params (describe's
    confidence / box_thresh / seqlen) -> {t_ms, frame_wh, device, grid [w, h], tags: [{tag, p, thr, strong, part, box, heat?}],
    parts: {name: {w, h, map (the CAM region, 0 / 255), score, peak, cells}}, ms} (partlabel.view; heat / map: heat_grid). The GPU
    when it has room (partlabel.view_device), else the CPU."""
    import time
    from pawtrack import describe as D, partlabel
    from pawtrack.frames import grab
    video, t = req.get("video"), req.get("t_ms")
    if not isinstance(video, str) or not isinstance(t, (int, float)) or isinstance(t, bool):
        raise ValueError("hydra_view needs video (a path) and t_ms")
    if not (D.MODEL_DIR / D.WEIGHTS).exists():
        raise RuntimeError("The tagger (Hydra 3.5) isn't installed: get it in Settings > Models")
    p = coerce(D.PARAMS, req.get("params"))
    dev = req.get("device") if req.get("device") in ("cpu", "cuda") else partlabel.view_device()
    t0 = time.perf_counter()
    if D._MODEL is None:
        emit({"type": "progress", "done": 0, "total": 1, "stage": "model load"})
    bgr = grab(video, [int(round(t))], width=partlabel.KEEP_W)[0]
    v = partlabel.view(bgr, p["confidence"], p["box_thresh"], p["seqlen"], dev)
    tags = [{**{k: x for k, x in g.items() if k != "cam"}, **({"heat": heat_grid(g["cam"])} if g["cam"] is not None else {})} for g in v["tags"]]
    parts = {n: {**heat_grid(r.pop("mask").astype(np.float32)), **{k: x for k, x in r.items() if k not in ("label", "source")}} for n, r in v["parts"].items()}
    return {"t_ms": int(round(t)), "frame_wh": [int(bgr.shape[1]), int(bgr.shape[0])], "device": dev, "grid": [int(v["grid"][1]), int(v["grid"][0])],
            "tags": tags, "parts": parts, "ms": int(round(1000 * (time.perf_counter() - t0)))}


def candidate_bonus(candidates, bonus):
    """v4.20: candidate_bonus [float] parallel to candidates -> {t_ms: bonus} (non-numbers and missing entries left out)."""
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)
    return {int(round(c)): float(b) for c, b in zip(candidates or [], bonus or []) if num(c) and num(b)}


def pick_candidate(ts, parts, bonus):
    """Index of the frame to suggest on: the most parts shown confidently plus the frame's v4.20 bonus (the app's weight
    for a frame that repeats elsewhere / the owner's loop frame); ties: the first listed."""
    return max(range(len(ts)), key=lambda i: (parts[i] + bonus.get(ts[i], 0.0), -i))


def seeder_record(head, prefer="auto", why=None):
    """What Suggest says about the learned head (v4.18): null when none is trained yet. v4.28: `features` (seeder.status) and,
    when the head could not be used with its own feature source here, `unused` (a plain reason: the tagger's heat answered)."""
    from pawtrack import seeder
    if head is None:
        return None
    i = head.info
    return {"frames": i.get("frames"), "videos": i.get("videos"), "trained_at": i.get("trained_at"), "fingerprint": i.get("fingerprint"),
            "parts": [p for p, u in zip(seeder.PARTS, head.use) if u] if not why else [],
            "features": seeder.status(head, prefer), **({"unused": why} if why else {})}


def cmd_seed_train(req, emit):
    """v4.18: (re)train the learned part head (pawtrack/seeder.py) from the painted groups of the library: the *.pawproj
    in `folders` (not recursive) and the `projects` paths, stored under `dir`. A no-op when the painted groups did not
    change since the stored head (`changed` false), unless `force`. v4.24: `labels` = the app's still-image labels folder
    (seeder.image_labels): each labeled image is a frame of its own source. Frames without cached features go through the tagger
    (CUDA; progress stage "features"), then the head trains on CPU (stage "training", seconds).
    v4.27: the result carries `score`, the held-out score of the label set (seedscore.py, stage "scoring"; cached by the fingerprint)."""
    from pawtrack import seeder
    d = req.get("dir")
    if not d or not isinstance(d, str):
        raise ValueError("seed_train needs dir")
    folders, projects = req.get("folders") or [], req.get("projects") or []
    if not all(isinstance(x, str) for x in [*folders, *projects]):
        raise ValueError("folders / projects are paths")
    labels = req.get("labels")
    if labels is not None and not isinstance(labels, str):
        raise ValueError("labels is a folder path")
    prefer = req.get("features", "auto")
    if prefer not in ("auto", "hydra"):
        raise ValueError("features is auto | hydra")
    ds = req.get("dataset")
    if ds is not None and not isinstance(ds, str):
        raise ValueError("dataset is a folder path")
    nm = req.get("namer")   # v4.38: the shared namer's scope {labels: {dataset id: folder}, folders?, projects?}
    if nm is not None and not (isinstance(nm, dict) and isinstance(nm.get("labels") or {}, dict) and all(isinstance(x, str) for x in [*(nm.get("labels") or {}).values(), *(nm.get("folders") or []), *(nm.get("projects") or [])])):
        raise ValueError("namer is {labels: {id: folder}, folders?, projects?}")
    tx = req.get("taxonomy") or 0   # vNEXT: 3 = the dataset labels in taxonomy v3 (an older project's retired parts read by their v3 names)
    if not isinstance(tx, int):
        raise ValueError("taxonomy is an integer")
    frames, _ = seeder.gather(folders, projects, labels, **({"taxonomy": tx} if tx else {}))
    src, _ = seeder.pick_source(prefer)
    if any(not os.path.exists(seeder.feat_file(d, f["key"], f["t"], src, f.get("ign", ""))) for f in frames):
        import torch
        from pawtrack import partlabel
        if not torch.cuda.is_available():
            raise RuntimeError("seed_train needs a CUDA GPU for frames not seen yet (the describe tagger)")
        if src["source"] == "hydra" and not partlabel.hydra_ready():
            raise RuntimeError("seed_train needs the describe extra's tagger weights")
    return seeder.train(d, folders, projects, emit, force=bool(req.get("force")), labels=labels, features=prefer, **({"dataset": ds} if ds else {}), **({"namer": nm} if nm else {}), **({"taxonomy": tx} if tx else {}))


def cmd_seed_compare(req, emit):
    """v4.32: every dataset's head scored on the ACTIVE dataset's labels (pawtrack/seedcompare.py); CPU, cached by a fingerprint."""
    from pawtrack import seedcompare
    return seedcompare.compare(req, emit)


def cmd_name_groups(req, emit):
    """v4.34 (paw-p9ve): propose names for blobs the owner painted. image (a file path) or video + t_ms; masks [{w, h, rle, part?, who?}]
    (the groups' mask encoding; part / who when the blob is already named: they fix their blob and are the context of the others);
    seed {dir, dataset?, key, features?} as suggest_groups. -> {blobs: [{part: [{part, p} x 3], conf, auto, who, who_by, named}], model,
    seen, ms, note?}: one entry per mask. `auto`: conf >= the gate (autoname.GATE_PART) on an unnamed blob, what a confirm-all may accept;
    `who` / `who_by`: the character by the appearance split named by the blobs that carry a who (never a guess without one). A stale or
    missing model, or no features here, answers every blob unknown (empty part list) with a `note`. Cached features: tens of ms; an
    uncached picture takes the backbone once (CUDA)."""
    import time
    from pawtrack import autoname, partlabel, seeder
    t0 = time.perf_counter()
    seed, masks = req.get("seed") or {}, req.get("masks")
    image, video = req.get("image"), req.get("video")
    if not isinstance(masks, list) or not masks:
        raise ValueError("name_groups needs masks")
    if not seed.get("dir") or not seed.get("key") or not (isinstance(image, str) or isinstance(video, str)):
        raise ValueError("name_groups needs image or video, and seed {dir, key}")
    ds = seed.get("dataset") or seed["dir"]
    t = 0 if image else int(round(req.get("t_ms", 0)))
    ms = [seeder.decode_mask(m) >= 0.5 for m in masks]
    named = {i: m["part"] for i, m in enumerate(masks) if m.get("part") in seeder.PI}
    whos = {i: partlabel.role(m.get("who")) for i, m in enumerate(masks) if partlabel.role(m.get("who"))}   # the namer's context: a Bottom 2 is a Bottom
    done = lambda blobs, note=None, **kw: {"blobs": blobs, "ms": int(round(1000 * (time.perf_counter() - t0))), **({"note": note} if note else {}), **kw}
    namer = autoname.Namer.load(seed["dir"])   # v4.38: the one namer of every dataset, whichever is active; its own feature source
    src = (namer.info.get("features") if namer is not None else None)
    if src is None:   # none trained yet since v4.38: the dataset's own (v4.34), on its head's features
        head = seeder.Head.load(ds)
        namer = autoname.Namer.load(ds, head.info.get("fingerprint")) if head is not None else None
        if namer is None:
            return done(autoname.Namer.blank(len(ms), "no model"), "no naming model for these labels yet: Train", model=None)
        head, why = seeder.usable_head(head, seed.get("features") if seed.get("features") in ("auto", "hydra") else "auto")
        if head is None:
            return done(autoname.Namer.blank(len(ms), why), why, model=None)
        src = head.features
    bgr = seeder.read_image(image, 1000) if image else __import__("pawtrack.frames", fromlist=["grab"]).grab(video, [t], width=1000)[0]
    f = {"key": seed["key"], "video": image or video, "t": t, "W": int(bgr.shape[1]), "H": int(bgr.shape[0]),
         "groups": [{"mask": m} for m in ms], **({"image": True} if image else {})}
    ign = seeder.request_ignore(req.get("ignore"))
    f = seeder.with_ignore(f, [ign] if ign is not None else [])
    z = seeder.load_features(seed["dir"], f["key"], f["t"], src, f.get("ign", ""))
    if z is None:
        import torch
        if not torch.cuda.is_available():
            return done(autoname.Namer.blank(len(ms), "no features"), "this picture has no cached features and there is no CUDA GPU to compute them", model=None)
        try:
            seeder.ensure_features(seed["dir"], [f], emit, None, src)
        except seeder.FeatureSourceUnavailable as e:
            return done(autoname.Namer.blank(len(ms), str(e)), str(e), model=None)
        z = seeder.load_features(seed["dir"], f["key"], f["t"], src, f.get("ign", ""))
        if z is None:
            return done(autoname.Namer.blank(len(ms), "no features"), "the picture could not be read", model=None)
    hists = [autoname.color_hist(bgr, m) for m in ms]   # v4.36: always (the bodies split uses color)
    sides = {i: m["side"] for i, m in enumerate(masks) if i in named and m.get("side") in ("l", "r")}
    blobs = namer.propose(z[0], z[1], ms, bgr.shape[1] / bgr.shape[0], hists, named, whos, bgr=bgr, sides=sides)
    return done(blobs, model={"blobs": namer.info.get("blobs"), "images": namer.info.get("images"), "gate": autoname.GATE_PART},
                seen="%s_%d" % (f["key"], f["t"]) in set(namer.info.get("trained_on") or []))


DIRECTIONS = ("both", "forward", "backward")
REV_CHUNK = 32  # v4.22: frames re-decoded at a time for a backward half (one chunk in memory: ~200 MB at 1080p)


def seeds_itself(tracker):
    """The points trackers pick / honor their seed frame and track a buffered scene both ways themselves (wrap)."""
    return any(q["key"] == "seed_frame" for q in tracker.params)


def reverse_frames(video, ts, width=None, chunk=REV_CHUNK):
    """v4.22: (t_ms, BGR) of the frames at times ts (ascending) in reverse order: the video played backwards, re-decoded
    `chunk` frames at a time from the last chunk back (open_frames: the same frames, scaled the same, as the forward
    decode), so only one chunk is in memory."""
    for k in range(len(ts), 0, -chunk):
        part = ts[max(0, k - chunk):k]
        want = set(part)
        _, it = open_frames(video, part[0], part[-1], width=width)
        yield from reversed([f for f in it if f[0] in want])


def both_ways(track, frames, roi, p, seed, rev, tick=None):
    """v4.22: every tracker runs both ways from its seed frame (owner: "just play the video in reverse"). frames = a
    scene's (t_ms, BGR) stream; the seed frame = its last frame at or before `seed` (roi.t_ms). When that is not the
    scene's first frame, `track` (a tracker's track(frames, roi, p)) runs from it backward to the first frame on the
    frames played in reverse (rev(ts) -> reverse_frames), then forward from it to the scene's end on the rest of the
    stream: one after the other, so a pass's state (the model's caches, VRAM) is gone before the next starts. Rows (t,
    value, overlay) come back in time order as one run; the seed frame is in both halves (the same picture, the same
    seed: the same row) and the forward half's row is kept. Seeded on the first frame: exactly track(frames).
    tick(k, row): called with the backward half's row count and its newest row as it goes (progress)."""
    it = iter(frames)
    ts, seedf, nxt = [], None, None
    from pawtrack.progress import pulling, stopping
    pulling(None)   # paw-s00ph: reading to the seed tracks nothing (the halves count their own rows: tick, the forward rows)
    for f in it:
        if seedf is not None and f[0] > seed:
            nxt = f
            break
        ts.append(f[0])
        seedf = f
    rest = chain([seedf], [nxt] if nxt is not None else [], it)
    if len(ts) <= 1:
        yield from track(rest, roi, p)
        return
    back = []  # the frames before the seed, newest first; the rows only are kept
    for r in track(rev(ts), roi, p):
        back.append(r)
        if tick:
            tick(len(back), r)
        if stopping():
            break
    yield from back[:0:-1]
    yield from track(rest, roi, p)


def clamp_direction(req, tracker, roi, p):
    """v4.15 `direction` / `seed_ms` on track: -> (start_ms, end_ms, roi, p). both (default): the request's range as
    given. forward / backward: the range is cut at the seed (seed_ms, else roi.t_ms): forward = [seed, end_ms),
    backward = [start_ms, seed] (the seed frame included: end = seed + 1 ms), so start_ms / end_ms are the outer limits
    (a previous hard cut, the owner's range) and the run never crosses the seed. The roi's t_ms becomes the seed, and
    p["direction"] lets a points tracker stop where the tracked points are lost (points.lost_stop). v4.22:
    backward works with every tracker (the others run on the video played backwards from the seed: both_ways)."""
    a, b = int(req["start_ms"]), int(req["end_ms"])
    d = req.get("direction") or "both"
    if d not in DIRECTIONS:
        raise ValueError(f"direction: one of {DIRECTIONS}, got {d!r}")
    if d == "both":
        return a, b, roi, p
    seed = req.get("seed_ms", (roi or {}).get("t_ms"))
    if not isinstance(seed, (int, float)) or isinstance(seed, bool):
        raise ValueError(f"direction {d} needs seed_ms (or roi.t_ms)")
    seed = int(round(seed))
    if not a <= seed < b:
        raise ValueError(f"seed_ms {seed} outside [start_ms, end_ms) = [{a}, {b})")
    a, b = (seed, b) if d == "forward" else (a, seed + 1)
    return a, b, ({**roi, "t_ms": seed} if roi else roi), {**p, "direction": d}


def _retime(req):
    """vNEXT (paw-h7tw7): a grid Track's flow timing made again on other cuts, from its kept field: {"flow": [...]} | {"missing": true}."""
    start, end = int(req["start_ms"]), int(req["end_ms"])
    kept = flow_cache.load(req["field"], start, end)
    if not kept or not kept.T:
        return {"missing": True}
    cuts, soft = parse_cuts(req.get("cuts") or [])
    starts = [kept.T[i] for i in sorted({bisect.bisect_left(kept.T, c) for c in cuts} | {0}) if i < len(kept.T)]
    flow = FlowTiming(kept, req.get("flow_strokes"))
    if flow.p["flow_strokes"] == "picture model":
        flow.looks = picture_strokes.Looks.load(kept.folder, start, end)
    return {"flow": flow.points(starts, [*starts[1:], end], kept.camera(cuts), soft), **({"read": flow.read} if any(flow.read) else {})}


def on_first_frame(groups, roi, t0):
    """What was painted before the run's first picture (t0, ms) -> on it: a video whose first picture starts late (its sound starts
    first) shows it from 0, so a painting on that frame says 0, and every check of "is it in this scene" dropped it without a word."""
    late = lambda t: isinstance(t, (int, float)) and not isinstance(t, bool) and t < t0
    groups = [{**g, **({"t_ms": float(t0)} if late(g.get("t_ms")) else {}),
               **({"fixes": [{**f, "t_ms": float(t0)} if late(f["t_ms"]) else f for f in g["fixes"]]} if g.get("fixes") else {})} for g in groups]
    return groups, {**roi, "t_ms": t0} if roi and late(roi.get("t_ms")) else roi


def cmd_track(req, emit):
    if req.get("field") and req.get("timing"):
        return _retime(req)
    prog = progress.CURRENT = Progress(emit)
    try:
        with ExitStack() as closing:
            return _track(req, emit, prog, closing)
    finally:
        progress.CURRENT = None
        # paw-mhme: each stage's wall time (summed over scenes) in the sidecar log; the app keeps its own per label
        print("pawtrack: stage times " + ", ".join(f"{k} {s:.1f} s" for k, s in prog.table()), file=sys.stderr)


def _track(req, emit, prog, closing=None):
    tracker = load().get(req.get("tracker"))
    if tracker is None:
        if req.get("tracker") == "cotracker_points":   # paw-vdr4 / paw-uekm: its module and package are in no public build
            raise ValueError("CoTracker3 is not installed (an optional, non-commercial add-on); track with tapnext_points")
        raise ValueError(f"unknown tracker {req.get('tracker')!r}")
    p = coerce(tracker.schema(PIPE_PARAMS + SCENE_PARAMS + FOLD_PARAMS + LEVEL_PARAMS + shaft.SHAFT_PARAMS), req.get("params"))
    if req.get("live") is True:   # paw-bu73p: the project's Live action switch (flow_strokes.wanted)
        p["live"] = True
    roi = req.get("roi")
    if tracker.roi != "none" and (not roi or roi.get("kind") not in tracker.roi.split("_or_")):
        raise ValueError(f"tracker {tracker.id} needs a {tracker.roi!r} roi")
    # vNEXT (paw-h7tw7): `field`: a kept flow pass in the place of the video, the same steps on other cuts
    kept = flow_cache.load(req["field"], int(req["start_ms"]), int(req["end_ms"])) if req.get("field") and tracker.prescan else None
    if req.get("field") and (not kept or not kept.T):
        return {"missing": True}
    media, again = kept.media if kept else probe(req["video"]), bool(kept)
    start, end, roi, p = clamp_direction(req, tracker, roi, p)
    if tracker.id == "flow_field" and not kept and req.get("cuts") is not None and start == 0 and p["input_levels"] == "off" and (roi or {}).get("t_ms") is None:
        # paw-6lshj: Detect measured the flow on its own decode: read it in place of the video, everything else as a fresh pass
        # ponytail: from the start of the video only: a kept pass read from the middle takes its first frame for a cut's
        name = flow_cache.name_of(req["video"], 0, None, p)
        kept = flow_cache.load(name, start, end)
        kept = kept if kept and kept.T else None
    if tracker.id == "flow_field" and p.get("live") and p["flow_strokes"] == "picture model":   # paw-bu73p: None: the plain reading
        p["pictures"] = picture_strokes.read(req["video"], start, end, prog, kept and kept.folder)
    want_thumbs = p["loop_fold"] != "off" or p["held_retime"] != "off" or p["pipe_cadence_fill"]
    # No tracker here uses more than ~1080p (SAM 2 resizes to 1024); 4K only costs decode time and memory.
    # ROI and overlays are normalized, so the cap is invisible to the caller.
    width = 1920 if (media["width"] or 0) > 1920 else None
    if tracker.frame_width:  # paw-9nvi.8: a tracker that reads small frames (flow_field) gets them decoded that small
        fw = int(tracker.frame_width(p))
        width = fw if (media["width"] or 0) > fw else None
    cuts = req.get("cuts")
    # paw-9nvi.13: the cut pre-pass and the run share one decode (a tracker with a prescan feeder, frames scaled down, raw
    # frames, one way through each scene)
    pre = (tracker.prescan(p) if not kept and cuts is None and tracker.prescan and width and width >= SCAN_WIDTH and p["input_levels"] == "off"
           and (roi or {}).get("t_ms") is None else None)
    thumb_of, flow = thumb, None
    if kept:
        from pawtrack.trackers import flow_field as FF
        cuts = cuts or []
        pre, pcam, total = FF.Prescan.of(kept, p), kept.camera(parse_cuts(cuts)[0]), len(kept.T)
        frames, thumb_of = list(zip(kept.T, range(total))), lambda i: kept.TH[i].astype(np.float32)
    elif pre:
        found, pcam, total, frames, thumb_of = _prescan(req["video"], start, end, p, prog, width, pre)
    else:  # [start, end): open_frames includes its end, and end is the next shot's first frame (cuts sit on frame starts)
        flow = FlowTiming(live=req.get("flow_strokes")) if flow_wanted(req) else None  # paw-2lwvl: Track also reads flow's timing
        if flow and flow.spans and flow.p["flow_strokes"] == "picture model":   # (what a Flow track of the whole video saw does here too)
            flow.looks = picture_strokes.read(req["video"], start, end, prog, flow_cache.DIR / flow_cache.name_of(req["video"], 0, None, flow.p))
        total, frames = open_frames(req["video"], start, end - 1, width=[width, flow.width] if flow else width)
        if flow:
            frames = flow.feed(frames)
        elif tracker.id == "flow_field":
            p["keep"] = flow_cache.Keep(p)
    if cuts is None:  # the sidecar's own cuts: the `scenes` detector (fades / dissolves need the whole range first)
        if not pre:
            found, _ = _scan(req["video"], start, end, p, prog, end, "scenes")
        cuts = [s["start_ms"] for s in found[1:]]  # paw-s57x: its camera splits are no soft cuts any more
    if not isinstance(cuts, list):
        raise ValueError("cuts: a list")
    cuts, soft = parse_cuts(cuts)
    if p.get("pictures"):
        p["pictures"].at([start, *cuts, end])
    # v4.9: soft cuts never stop the run; points trackers re-seed there (wrap), the pipeline normalizes per segment
    # v4.11: user groups replace the tagger's pinned groups in their scenes (points trackers, wrap)
    p = {**true_levels(tracker, p), "soft_cuts": soft, "groups": parse_groups(req["groups"]) if req.get("groups") is not None else [],
         "pack": bool(req.get("pack"))}   # paw-txgrc: the frames' points as bytes (points.pack_pts)
    if tracker.id != "sam2_mask" and any(g.get("rival") for g in p["groups"]):   # paw-q8we2: an ignore region is only for the shaft pass
        p.update(groups=[g for g in p["groups"] if not g.get("rival")], rivals=[g for g in p["groups"] if g.get("rival")])
    if req.get("groups_only"):  # v4.45: only the groups' own points (no box layout, no re-seeding into voids)
        if not p["groups"]:
            raise ValueError("groups_only needs groups")
        p.update(groups_only=True, box_seed="grid")  # paw-2ydu: its groups re-seed (Reseed fills no voids for it)
    through = bool(flow or p.get("keep"))  # paw-h7tw7: the camera is kept without the cuts, and read with them (recut)
    jobs = None if pre else Jobs()   # the camera's fits, beside the tracker
    det, cam = (_fixed_cuts(cuts), pcam) if pre else _with_camera(_fixed_cuts(cuts), through=through, jobs=jobs)
    want_pts = any((g.get("shaft") or g.get("depth")) and g["id"] is not None for g in p["groups"])  # v4.17: the shaft pass reads the pts (v4.52: a depth part too)
    ptss = []  # per scene: the overlay `pts` per frame (only with a shaft group)
    news = []  # per scene, per row: a new drawing (paw-u02c: a held_input points run repeats its drawing's overlay `pts`, new_drawings())
    from pawtrack.serve import GPU_TRACKERS
    cpu = tracker.id in GPU_TRACKERS and not __import__("torch").cuda.is_available()  # v4.56 (paw-eeod): said, not silent
    prog(0, total, stage="starting", extra={"device": "cpu"} if cpu else None)
    NOTES.clear()
    looked = ((t, img, det(t, img), thumb_of(img) if want_thumbs else None) for t, img in frames)
    # decoding, the camera and the thumbs run in a thread of their own, a few frames ahead of the tracker (the GPU waited for them)
    it = looked if pre else ahead(looked, TRACK_AHEAD)
    if closing and not pre:
        closing.callback(jobs.close)
        closing.callback(it.close)   # a run that fails or is canceled stops the thread and closes the file
    nxt = next(it, None)
    if nxt is None:  # paw-8gvq: a range past the end with the app's cuts (no scan pass to say so)
        raise ValueError("no decodable video frames")
    levels_rec = []  # per scene: what the input adjustment did (scenes[].input)
    adjs = []  # per scene: that adjustment (the shaft pass sees the frames the points run saw)
    prog.keeps = True   # paw-0z9: from here a stop keeps what is tracked (progress.stopping)
    side = None   # paw-txgrc: sam_side.Side once a scene has a shaft pass to run beside it (False: no room for it)
    fins = {}   # paw-bu73p: a scene's first frame -> its finished turns, from a tracker whose levels are true
    segs, done, peak = [], 0, 0  # per scene: (rows [(t, value, channels, confidence)], thumbs); peak: the most done sent
    while nxt is not None and not prog.stop:  # one tracker run per scene: a cut stops the run and re-seeds from the roi
        first, nxt, thumbs, tthumb = nxt, None, [], []
        if not segs:
            p["groups"], roi = on_first_frame(p["groups"], roi, first[0])
            p["rivals"] = on_first_frame(p.get("rivals", ()), None, first[0])[0]   # paw-q8we2: the ignore regions of the shaft pass

        def beside():
            # paw-txgrc: the shaft pass's masks are made while this scene is tracked, on a long range with room for both on the
            # card (the tracker said what it needs before it pulled its first frame)
            nonlocal side
            a, b = first[0], min(end_sc, end)
            mine, todo, _ = shaft_todo([*p["groups"], *p.get("rivals", ())], a, b - 2)
            if not todo or p.get("shaft_stride", 1) != 1 or p.get("shaft_held", False):
                return
            if side is None:
                side = sam_side.Side() if sam_side.room() else False
                if side and closing:
                    closing.callback(side.close)
            for g in todo if side else ():
                q = shaft_prompts([a], None, mine, g, p, (media.get("width") or 16) / (media.get("height") or 9))
                if not q["carried"]:   # else the points say where a painting goes: after them
                    # ponytail: the frame spacing from the file's rate, not the scene's own times (only a correction's frame is matched by it)
                    side.add((g["name"], a), {"video": os.path.abspath(req["video"]), "start": int(a), "end": int(b), "width": min(SHAFT_W, media.get("width") or SHAFT_W),
                                              "adj": adj, "seed": q["seed"], "sp": {**q["sp"], "fix_tol_ms": 500 / (media.get("fps") or 30)}})

        def scene():
            # the tracker pulls frames from here: one that buffers the scene (the point trackers, SAM's chunks) reports its
            # progress by the frames it has taken until its first output, then `inference` while it finishes the scene
            nonlocal nxt, peak
            f, pulled, pth = first, 0, None
            if want_pts and side is not False and end - start >= sam_side.MIN_MS and tracker.id != "sam2_mask":
                beside()
            try:
                while True:
                    th = f[3] if want_thumbs else thumb_of(f[1]) if not rows else None
                    if want_thumbs:
                        thumbs.append(th)
                        tthumb.append(f[0])
                    if not rows:  # paw-svg5: until its rows come, the frame's change is what the app can show of the scene
                        prog.sample(f[0], float(np.abs(th - pth).mean()) if pth is not None and pth.shape == th.shape else None)
                        pth = th
                    yield f[0], apply_levels(f[1], adj)  # v4.23: the scene's one adjustment, every frame alike
                    pulled += 1
                    if not rows and pulled > 1 and prog.pull:   # paw-s00ph: no pull stage = the pull is no work done
                        n = pulled if prog.tracked is None else prog.tracked
                        peak = max(peak, done + n)
                        prog(done + n, stage=prog.pull)  # v4.43: "reading" while a points tracker buffers
                    f = None if prog.stop else next(it, None)
                    if f is None:
                        return
                    if f[2]:
                        nxt = f
                        return
            finally:
                if not rows and prog.pull:
                    held.append(True)
                    prog(stage="inference")

        rows, live_of, n0, held = [], Live(), len(NOTES), []  # held: the tracker took the whole scene before its first row
        ptss.append([])
        news.append([])
        seed, end_sc = (roi or {}).get("t_ms"), min([c for c in cuts if c > first[0]], default=float("inf"))
        # v4.23: one auto-levels adjustment per scene from a sample of its frames (the seed frame among them), applied to
        # every frame the tracker gets, both halves alike; scene detection, thumbs and the other passes see raw frames
        if p["input_levels"] == "off":
            adj, lrec = None, {"applied": False, "mode": "off"}
        else:
            prog(stage="levels")  # v4.43: the sample of the scene's frames is decoded here
            in_sc = isinstance(seed, (int, float)) and not isinstance(seed, bool) and first[0] <= seed < end_sc
            adj, lrec = scene_levels(req["video"], first[0], min(end_sc, end), seed if in_sc else None)
        levels_rec.append(lrec)
        adjs.append(adj)
        prog.pull, prog.base, prog.tracked = "tracking", done, None
        prog(stage="tracking")
        # v4.22: the scene holding the roi's frame (not its first frame) runs both ways from it; the points trackers do
        # that themselves (wrap), the others through both_ways on the video played backwards
        two = (isinstance(seed, (int, float)) and not isinstance(seed, bool) and first[0] < seed < end_sc
               and not seeds_itself(tracker))
        ps = {**p, "scene_ms": (first[0], min(end_sc, end)), "finished": fins.setdefault(first[0], [])}  # v4.55: tapnext_points' auto size reads this scene's groups

        if tracker.id == "sam2_mask" and p["groups"]:   # paw-q8we2: the rivals painted in this scene, and their pictures
            ps["groups"] = [g for g in p["groups"] if not g.get("rival") or first[0] <= g["t_ms"] < end_sc]
            ps["rival_frames"] = rival_frames(req["video"], ps["groups"], first[0] if seed is None else seed, width, adj)

        def back(k, r, d=done):   # paw-s00ph: the backward half's rows are done as it makes them; their burst below adds nothing
            nonlocal peak
            peak = max(peak, d + k)
            prog(d + k, stage="tracking backward", extra={"t_ms": r[0], "overlay": r[2]})   # vNEXT: shown as it is made (the rows wait for the half's end)
        rows_in = (both_ways(tracker.track, scene(), roi, ps, seed, lambda ts: leveled(reverse_frames(req["video"], ts, width), adj),
                             tick=back)
                   if two else (pre or tracker).track(scene(), roi, ps))
        q0 = None
        for t, val, overlay in rows_in:
            packed = (overlay or {}).get("pk")
            q = packed or (overlay or {}).get("pts")
            if want_pts:
                ptss[-1].append(overlay if packed else q)
            news[-1].append(q is None or q != q0)
            q0 = q
            val, ch, cf = _unpack(val, p)
            if (segs or (kept and kept.at_cut)) and not rows:
                val, ch, cf = None, None, None  # cut frame: flagged, tracker re-seeded here
            rows.append((t, val, ch, cf))
            live = None
            if val is not None and not again:
                live = round(float(_unit([val], p)[0]) if p.get("levels") else live_of(val), 4)
            if not again:
                emit({"type": "frame", "t_ms": t, "value": live, "overlay": overlay})
            done += 1
            # v4.41: a buffered scene's rows go out in one burst; paw-svg5: done never steps back below the frames it read
            peak = max(peak, prog.base + (prog.tracked or 0))
            prog(max(done, peak), stage="frames" if held or prog.pull == "frames" else "tracking")
            if prog.stop and not held and not (two and t < seed) and not seeds_itself(tracker):   # a tracker working frame by frame (SAM's chunk): not the rest of what it read (a points tracker sends what it has in one burst, both_ways its half before the seed)
                break
        rec = next((n["data"] for n in NOTES[n0:] if n["code"] == "primary" and "data" in n), None)
        for n in NOTES[n0:]:
            n["scene_index"] = len(segs)
            if rec is not None and n["code"] in ("low_motion", "held_input"):
                rec[n["code"]] = n.get("data", n["message"])
        if len(thumbs) != len(rows):  # paw-o74b.1: a run that stops where its points are lost (groups_only, one-way) keeps
            keep = {r[0] for r in rows}  # fewer rows than the scene's frames: the thumbs of the frames it kept, in step
            thumbs = [th for th, t in zip(thumbs, tthumb) if t in keep]
            if len(thumbs) != len(rows):
                thumbs = []  # still out of step: the picture passes (loop, cadence) skip this scene
        segs.append((rows, thumbs))
    if prog.stop:
        if not pre:
            it.close()   # the reading thread still feeds the flow timing
        while segs and len(segs[-1][0]) < 2:   # one frame of the next shot is no stretch; a one-frame shot before it stays, or the shots after it shift by one
            segs.pop()
        segs = [s for s in segs if s[0]]
        if not segs:
            from pawtrack.serve import Canceled
            raise Canceled()
    if jobs:
        jobs.done()
    prog(done, done, stage="points", force=True)
    cam0 = cam
    if through:
        cam = cam.recut(cuts)

    samples, points, events, confidence, signs = [], [], [], [], []
    shafts = []   # v4.17: before the channel list (it adds sem_<name>_in ...)
    xrays = [_xray_scene(req.get("xray"), [r[0] for r in rows]) for rows, _ in segs]   # vNEXT (paw-8sy52): per scene
    for sc, (rows, _) in enumerate(segs):
        # v4.39: a painted shaft and its region: the inside fraction per scene; paw-hko2t: from this run's own masks alone, no
        # second SAM pass (_shaft_scene only where this run measured no shaft: a depth part on its own)
        # (a stopped Track takes no pass more over the video: paw-0z9)
        s = mask_inside(rows, media["fps"] or 30, _knot_tagged(req.get("tags") or []), events, xrays[sc], p["groups"][0]["name"] if p["groups"] else None,
                        _painted_goal([g for g in p["groups"] if not g.get("rival") or rows[0][0] <= g["t_ms"] <= rows[-1][0] + 1])) if tracker.id == "sam2_mask" and p["groups"] else None
        shafts.append(s if s is not None or not want_pts or prog.stop else _shaft_scene(req["video"], media, rows, ptss[sc], p, req.get("tags") or [], prog, events, adjs[sc], xrays[sc], side))
    prog(stage="points")  # after a shaft pass (stage "shaft"): the points pipeline again
    channels = {c: [] for c in tracker.channels}
    for rows, _ in segs:  # v4.11: user groups' sem_<name>_* channels (any name) beyond the tracker's fixed list
        for r in rows:
            for c in r[2] or ():
                if c.startswith(("sem_", "who_")) and c not in channels:  # v4.12: characters' who_* channels
                    channels[c] = []
    for sc, (rows, thumbs) in enumerate(segs):
        ts = [r[0] for r in rows]
        good = [i for i, r in enumerate(rows) if r[1] is not None]
        v = np.full(len(rows), np.nan)
        if len(good) >= 2:
            v[good] = _unit([rows[i][1] for i in good], p)
        dec = {}
        chans = None
        if any(r[2] and r[2].get("cam_conf") is not None for r in rows):  # points trackers: the groups' camera path
            col = lambda k: [np.nan if not r[2] or r[2].get(k) is None else r[2][k] for r in rows]
            chans = {k: col(k) for k in ("cam_x", "cam_y", "cam_conf", "raw_px")}
        soft = [c for c in p["soft_cuts"] if ts and ts[0] < c <= ts[-1]]
        v, pts, si = process_scene(ts, v, thumbs, p, events, dec, soft=soft,
                                   camera=cam.segments(ts[0], ts[-1] + 1) if ts else None, chans=chans,
                                   shaft_len=shafts[sc]["sign_from"] if shafts[sc] else None, new=news[sc])
        if ts and fins.get(ts[0]):
            pts = _finished(fins[ts[0]], si["sign"], p)
        if shafts[sc]:
            si["shaft"] = shafts[sc]["records"]  # scenes[].shaft (v4.17)
        if dec.get("segments"):
            si["segments"] = dec["segments"]  # scenes[].segments (v4.9)
        for n in NOTES:  # the scene's decision record (points trackers): + sign / cadence fill
            if n["code"] == "primary" and n.get("scene_index") == sc and "data" in n:
                n["data"].update(dec)
            if n["code"] == "group_labels" and n.get("scene_index") == sc and "data" in n:
                si["groups"] = n["data"]["groups"]  # scenes[].groups (PROTOCOL v3.3)
        if tracker.id == "sam2_mask" and _knot_tagged(req.get("tags") or []) and len(ts) >= 3:
            for e in knot_passes({"area": [(r[2] or {}).get("area") for r in rows], "confidence": [r[3] for r in rows]},
                                 media["fps"] or 30, ts):  # the scene gate (area p95/p5 <= 10) is inside
                d = {"in": "out", "out": "in"}[e["kind"]] if xrays[sc] else e["kind"]   # X-ray: the mask is the inside part, a knot in grows it
                events.append({"t_ms": e["t_ms"], "kind": "knot", "dir": d, "score": e["score"], "label": f"knot {d}"})
        si["input"] = levels_rec[sc]  # PROTOCOL v4.23
        signs.append(si)
        samples += [[t, _r(x)] for t, x in zip(ts, v)]
        points += [q for q in pts if not points or q["at"] > points[-1]["at"]]
        for t, _, ch, cf in rows:
            for c in channels:
                channels[c].append([t, _r((ch or {}).get(c), 5)])
            confidence.append([t, _r(cf, 3)])
    points = finish_range([r[0] for rows, _ in segs for r in rows], points, req.get("spans"), events)
    events.sort(key=lambda e: e["t_ms"])
    starts = [rows[0][0] for rows, _ in segs if rows]
    if starts:  # last scene ends one mean frame interval after its last frame
        ends = starts[1:] + [round(samples[-1][0] + (samples[-1][0] - samples[0][0]) / max(1, len(samples) - 1))]
    else:
        ends = []
    points = snap_scenes(points, list(zip(starts, ends)), p)  # paw-9nvi.8: each scene's strokes snapped to their class
    doubt = {}   # scene: the chance that it is upside down
    if tracker.id == "flow_field" and p["flow_way_up"] and not p.get("live") and not prog.stop:
        points, doubt = _right_way_up(req, start, end, p, prog, pre or p["keep"], segs, starts, ends, samples, points)
    res = {"samples": samples, "points": points, "events": events, "media": media,
           **(_flow_points(flow, starts, ends, cam, p["soft_cuts"]) if flow and starts else {}),
           "scenes": [{"start_ms": a, "end_ms": b, **si, "camera": cam.segments(a, b)}  # camera: v4.4, never splits a run
                      for a, b, si in zip(starts, ends, [si for (r, _), si in zip(segs, signs) if r])]}
    for k, chance in doubt.items():
        res["scenes"][k]["upside_down"] = chance   # paw-7v261: not turned over, may be upside down
    for s, read in zip(res["scenes"], flow.read if flow else ()):
        if read:
            s["levels"] = "flow"   # paw-bu73p: its flow points are a model's strokes, true positions
    if p.get("levels"):
        res["levels"] = "points"   # paw-bu73p: they reach the script as they are
    res["notes"] = list(NOTES)
    if prog.stop:
        res["partial"] = True   # paw-0z9: stopped by the owner, tracked this far
    if cpu:
        res["device"] = "cpu"
    # (a stopped pass measured a part of the range its field is named by: never kept)
    fld = None if prog.stop or flow and not res.get("flow") else name if kept and not again else _keep_field(req, start, end, p, cuts, flow, pre if not kept else None, thumb_of, cam0, media)
    if fld:
        res["field"] = fld
        looks = flow.looks if flow else p.get("pictures")
        if looks:
            looks.save(flow_cache.DIR / fld)
    if channels:
        res["channels"] = channels
    if any(c is not None for _, c in confidence):
        res["confidence"] = [[t, c or 0.0] for t, c in confidence]
    prog(stage="result")  # v4.41: the result line is being written (several MB with a points tracker's channels)
    return res


def _right_way_up(req, start, end, p, prog, f, segs, starts, ends, samples, points):
    """paw-7v261: a Flow track's shots that came out upside down (way_up) turned over: the points returned, the samples in place, a note a shot; and
    {scene: chance} of those left as they are that may be upside down.
    f: what holds the pass's field (flow_field.Prescan, flow_cache.Keep). The scene's sign stays: this is the tracker's reading, not a flip."""
    if not getattr(f, "ok", True):
        return points, {}
    B, D, at, lim = f.field() if hasattr(f, "field") else f.B, f.diffs, [x["at"] for x in points], p["pipe_pos_min"] + p["pipe_pos_max"]
    shots, q, n = [], [], 0
    for rows in (rows for rows, _ in segs if rows):
        i, t = bisect.bisect_left(f.T, rows[0][0]), np.array([r[0] for r in rows], float)
        shots.append((t, B[i:i + len(t)], D[i + 1:i + len(t)]))
        q += [(x["at"], lim - x["pos"] if p["pipe_invert"] else x["pos"]) for x in points[bisect.bisect_left(at, t[0]):bisect.bisect_right(at, t[-1])]]   # Invert is the person's: judged as it was read
    said = way_up.judge(req["video"], start, end, prog, shots, np.array(q, float).reshape(-1, 2), bool(req.get("field"))) or ()
    for k, (turn, chance) in enumerate(said):
        if turn:
            for x in points[bisect.bisect_left(at, starts[k]):bisect.bisect_left(at, ends[k])]:
                x["pos"] = lim - x["pos"]
            for x in samples[n:n + len(shots[k][0])]:
                x[1] = None if x[1] is None else _r(1 - x[1])
            note("way_up", "The picture model turned this shot over", {"chance": round(chance, 2)})
            NOTES[-1]["scene_index"] = k
        n += len(shots[k][0])
    doubt = {k: round(c, 2) for k, ((_, c), (t, _, d)) in enumerate(zip(said, shots)) if way_up.DOUBT < c <= way_up.GATE and way_up.rate(t, d) > way_up.DRAWN}
    return finish_range([s[0] for s in samples], points, req.get("spans"), []) if any(x for x, _ in said) else points, doubt   # a carried stretch goes on from the shot beside it


def _keep_field(req, start, end, p, cuts, flow, pre, thumb_of, cam, media):
    """vNEXT (paw-h7tw7): the flow field this track measured, kept for other cuts (flow_cache) -> its name (result.field) | None."""
    f = flow.pre if flow else pre or p.get("keep")
    if not f or not getattr(f, "ok", True):
        return None
    try:
        # ponytail: the pass that finds its own cuts (pre) reset the camera at them; joined there, half a second of the still
        # test stays unmeasured
        return flow_cache.save(flow_cache.name_of(req["video"], start, end, flow.p if flow else p, cuts), f.T, f.field() if hasattr(f, "field") else f.B, f.diffs, f.drawn,
                               f.TH if len(f.TH) else [thumb_of(i) for i in range(len(f.T))], cam, media)
    except Exception as e:  # noqa: BLE001 -- an extra: the run stands without it
        print(f"pawtrack: the flow field was not kept: {e!r}", file=sys.stderr)
        return None


SHOW_HZ = 15  # v4.44: the shaft pass's outline events per second, at most
DEPTH_MAX = 3  # v4.52: depth parts measured per scene (each one more SAM pass over the scene)
SHAFT_W = 1280  # the shaft pass decodes at most this wide (SAM 2 resizes to 1024)


TRACK_AHEAD = 16  # frames a Track reads ahead of its tracker (6.2 MB each at 1080p: ~100 MB of RAM); TAPNext takes 8 at a time
AHEAD = 4  # paw-qmc4: SAM frames made ahead of the shaft measure
DECODE_AHEAD = 32  # paw-ky19b: frames decoded ahead of SAM (~2.7 MB each at 1280 x 720). Measured peak RAM: ~+190 MB over decoding
# in SAM's thread on a mid-seeded 1280 x 720 pass (the forward queue stays full through the backward half, and the reverse half
# holds its chunk and its own queue); more from taller sources (a 1600 x 1400 one decodes at 1280 x 1120: ~4.3 MB a frame)


def ahead(gen, n=AHEAD):
    """paw-qmc4: gen's items made in a worker thread, at most n ahead of the caller, in order (the shaft pass: SAM's GPU
    work goes on while the caller measures the previous frame's masks on the CPU; the masks and their order are the same).
    gen's exception is raised in the caller; a caller that stops early stops the worker and closes gen."""
    import queue
    import threading
    q, stop, end = queue.Queue(n), threading.Event(), object()

    def put(item):
        while not stop.is_set():
            try:
                q.put(item, timeout=0.1)
                return True
            except queue.Full:
                pass
        return False

    def work():
        try:
            for x in gen:
                if not put((x, None)):
                    return
            put((end, None))
        except BaseException as e:  # noqa: BLE001 (raised again in the caller)
            put((end, e))
        finally:
            getattr(gen, "close", lambda: None)()
    th = threading.Thread(target=work, name="ahead", daemon=True)
    th.start()
    try:
        while True:
            x, e = q.get()
            if x is end:
                if e is not None:
                    # paw-ky19b: not kept in this frame: a frame -> e -> traceback -> frame cycle held the decode threads,
                    # their queued frames and the video file until the cyclic gc
                    try:
                        raise e
                    finally:
                        del e
                return
            yield x
    finally:
        stop.set()
        th.join()


def rival_frames(video, groups, seed, width=None, adj=None):
    """paw-q8we2: the pictures of the rivals painted on another frame than the seed -> {t_ms: bgr} (sam2_mask's p["rival_frames"])."""
    from pawtrack.frames import grab
    ts = sorted({g["t_ms"] for g in groups if g.get("rival") and abs(g["t_ms"] - seed) > 1})
    return {t: next(iter(leveled([(t, im)], adj)))[1] for t, im in zip(ts, grab(video, [t + 1 for t in ts], width))} if ts else {}


def shaft_prompts(ts, pts, groups, g, p, aspect=16 / 9):
    """What SAM is asked for in shaft_mask_scene (its docstring): -> {objs, seed, sp (sam2_mask's params), recv, rfrom, t0g, tg,
    carried (a painting was moved by the points)}."""
    recv, rfrom = shaft.receiver(g, groups)
    t0g = g["t_ms"] if g.get("t_ms") is not None else ts[0]
    paints = [(t0g, g["poly"])] + [(f["t_ms"], f["poly"]) for f in g.get("fixes") or () if f.get("poly")]
    lens = [shaft.poly_len(q, aspect) for _, q in paints]
    j = int(np.argmax(lens))
    seed, sg = t0g, g
    if j and lens[j] >= 1.25 * lens[0]:
        seed = paints[j][0]
        sg = {k: v for k, v in g.items() if k != "erased"}   # the erase is the painted frame's (MaskRun keeps it out)
        sg.update(poly=paints[j][1], t_ms=seed, fixes=[{"t_ms": t, "poly": q} for k, (t, q) in enumerate(paints) if k != j])
    idx, carried = lambda t: int(np.argmin(np.abs(np.asarray(ts, float) - t))), []

    def at_seed(o):   # a region part's painting on the seed frame: its own there, else carried by its points
        own = next((f["poly"] for f in o.get("fixes") or () if abs(f["t_ms"] - seed) <= 1 and f.get("poly")), None)
        if own is not None or abs(o["t_ms"] - seed) <= 1:
            return own or o["poly"]
        carried.append(o["name"])
        X = shaft.members(pts, o["id"], (aspect, 1)) if pts and len(pts) == len(ts) else None
        return shaft.carry_poly(o["poly"], X, idx(o["t_ms"]), idx(seed), aspect)
    objs = [sg]
    if recv:   # one SAM object: the union of the region's parts (the measure takes their union anyway)
        fx = {}
        for o in recv:
            for f in [{"t_ms": o["t_ms"], "poly": o["poly"]}] + list(o.get("fixes") or ()):
                if abs(f["t_ms"] - seed) > 1:
                    fx.setdefault(round(f["t_ms"]), []).append(f["poly"])
        polys = [at_seed(o) for o in recv]
        objs.append({"name": recv[0]["name"], "id": recv[0]["id"], "who": recv[0].get("who"), "part": recv[0].get("part"),
                     "pinned": True, "t_ms": seed, "poly": polys[0], "polys": polys,
                     "fixes": [{"t_ms": float(t), "poly": q[0], "polys": q} for t, q in sorted(fx.items())]})
    tg = shaft.partner(g, groups)
    if tg:   # vNEXT: a tongue on the shaft is one more SAM object (its paintings away from the seed frame are its corrections)
        objs.append({"name": tg["name"], "id": tg["id"], "who": tg.get("who"), "part": "tongue", "pinned": True, "t_ms": seed,
                     "poly": at_seed(tg), "fixes": [f for f in [{"t_ms": float(tg["t_ms"]), "poly": tg["poly"]}] + list(tg.get("fixes") or ())
                                                    if abs(f["t_ms"] - seed) > 1 and f.get("poly")]})
    taken = {o["name"] for o in objs} | {o["name"] for o in recv}
    objs += [{k: o.get(k) for k in ("name", "id", "who", "part", "poly", "polys", "t_ms") if o.get(k) is not None} | {"pinned": True, "rival": True}
             for o in groups if o["name"] not in taken and o.get("t_ms") is not None]
    sp = {"primary": "area", "model": p.get("shaft_model", "small"), "bulge_base": "auto", "chunk_frames": shaft.CHUNK,
          "groups": objs, "raw_masks": True, "fix_tol_ms": 0.5 * float(np.median(np.diff(ts))) if len(ts) > 1 else 20}
    return {"objs": objs, "seed": seed, "sp": sp, "recv": recv, "rfrom": rfrom, "t0g": t0g, "tg": tg, "carried": carried}


def shaft_mask_scene(ts, pts, groups, g, frames, rev, p, knot=False, part=False, tick=None, aspect=16 / 9, new=None, xray=False, side=None, still=lambda objs, seed: {}):
    """vNEXT (paw-o23z): the T run's shaft reading of group g over one scene is the Track ROI run's measure: sam2_mask's
    painted path on g and the region it goes into (shaft.receiver: its parts' paintings one SAM object, their union), the
    paintings and their `fixes` the mask prompts, both ways from the seed, each frame's masks into shaft.MaskRun as they
    come. The seed is g's longest painting (its own or a fix: another seed frame of its take) when that one is 1.25 x
    longer: a stub painting (the shaft nearly all in) is never grown back by SAM; the region's paintings are carried there by
    their groups' tracked points when not painted on that frame. frames: the scene's (t_ms, bgr) stream; rev(ts) -> the same
    frames played backwards; tick(k, t_ms, mask): each frame SAM made (k: how many so far); aspect: the frame's width /
    height; new: per frame, True where it shows a new drawing (None: every frame; new_drawings()). -> MaskRun.finish() with the
    record's receiver / sam_s / sam_frames (/ anchor_ms) | None (SAM measured nothing). side (paw-txgrc): the sam_side.Side that may
    have made this group's masks beside the tracking; else SAM runs here."""
    from pawtrack.sam_side import SideFailed
    from pawtrack.trackers import sam2_mask
    q = shaft_prompts(ts, pts, groups, g, p, aspect)
    objs, seed, sp, recv, rfrom, t0g, tg = (q[k] for k in ("objs", "seed", "sp", "recv", "rfrom", "t0g", "tg"))
    idx = lambda t: int(np.argmin(np.abs(np.asarray(ts, float) - t)))
    # vNEXT (paw-p3zl): SAM sees every shaft_stride-th new drawing (counted from the seed's), the seed, the painted frames and
    # the scene's ends; MaskRun.fill gives the others their drawing's measure or the one interpolated between
    new = np.ones(len(ts), bool) if new is None else np.asarray(new, bool)
    paints = {idx(seed), 0, len(ts) - 1} | {idx(f["t_ms"]) for o in objs for f in [o] + list(o.get("fixes") or ())}
    dk = np.cumsum(new) - 1
    want = new & ((dk - dk[idx(seed)]) % max(1, int(p.get("shaft_stride", 1))) == 0)
    want[list(paints)] = True
    keep = {ts[i] for i in np.flatnonzero(want)}
    run, done, got, t0 = None, 0, [], time.perf_counter()

    def measure(t, masks, conf):
        nonlocal run, done
        if run is None:
            run = shaft.MaskRun(ts, g, groups, masks[0].shape[::-1], pts, part=part, anchor_ms=seed, recv=bool(recv), partner=tg, turn=p.get("shaft_turn", False))
        i, m = run.add(t, masks, conf)
        got.append(i)
        done += 1
        if tick:
            tick(done * len(ts) / len(keep), t, m)

    def measured(fr, roi, q):   # the masks are measured here and dropped: both_ways buffers the backward half's rows
        for t, _, ov in ahead(sam2_mask.track(fr, roi, q)):   # paw-qmc4: SAM runs on while the last frame is measured
            measure(t, *ov.pop("raw"))
            yield t, None, None
    ready = side.masks((g["name"], ts[0]), sp, seed, ts) if side and len(keep) == len(ts) else None
    try:
        for row in ahead(ready) if ready else ():
            measure(*row)
    except SideFailed as e:
        print(f"pawtrack: the shaft pass beside the tracking failed ({e}): it runs now", file=sys.stderr)
        side.close()   # its memory on the card is this one's
        ready, run, done, got = None, None, 0, []
    if ready is None:
        for _ in both_ways(measured, (f for f in frames if f[0] in keep), {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1, "t_ms": seed}, {**sp, "rival_frames": still(objs, seed)}, seed, rev):
            pass
    if run is not None:
        run.fill(got, new)
    r = run.finish(knot, xray) if run is not None else None
    if r is None:
        return None
    video_s = float(ts[-1] - ts[0] + (ts[1] - ts[0])) / 1000.0 if len(ts) > 1 else 0.0
    sam_s = time.perf_counter() - t0
    r["record"].update(receiver=[o["name"] for o in recv], receiver_from=rfrom, sam_s=round(sam_s, 2), sam_frames=len(set(got)),
                       sam_s_per_s=round(sam_s / max(video_s, 1e-3), 2), **({"anchor_ms": int(round(seed))} if seed != t0g else {}),
                       **({"role": "part"} if part else {}))
    return r


def new_drawings(pts):
    """vNEXT (paw-p3zl): per frame, True where it shows a new drawing: the points run's held_input decision, read off its
    overlay `pts` (PROTOCOL v3.1: a held frame repeats its drawing's)."""
    pts = [q["pk"] if isinstance(q, dict) else q for q in pts]
    return [i == 0 or q is None or q != pts[i - 1] for i, q in enumerate(pts)]


def shaft_todo(groups, t0, t1):
    """-> (the groups painted in the scene t0..t1 (ms), those of them the shaft pass reads, the depth parts over its limit)."""
    mine = [g for g in groups if g.get("t_ms") is not None and t0 - 1 <= g["t_ms"] <= t1 + 1]
    # v4.52 (paw-4c48.19): the parts the owner turned on (`depth`), at most DEPTH_MAX a scene (each costs a SAM pass);
    # vNEXT (paw-xlse7): the act's key part (`key`) first, then the rest in request order
    parts = sorted((g for g in mine if g.get("depth") and not g.get("shaft") and g["id"] is not None), key=lambda g: not g.get("key"))
    return mine, [g for g in mine if g.get("shaft") and g["id"] is not None] + parts[:DEPTH_MAX], parts[DEPTH_MAX:]


def _shaft_scene(video, media, rows, pts, p, tags, prog, events, adj=None, xray=False, side=None):
    """v4.17: the shaft pass of one scene, for each shaft group painted in it (and up to DEPTH_MAX depth parts): the Track
    ROI measure (shaft_mask_scene, vNEXT); its channels sem_<name>_in / _in_conf / _len / _knot / _ain / _ain_conf / _vis /
    _bx / _by / _ex / _ey / _w / _why go into the rows (cut frames stay out), knot events into events. adj: the scene's input levels (the points
    run's). -> {records: {name: record}, sign_from: (len, conf) of the most confident shaft | None} | None (no shaft group
    in this scene). xray (vNEXT, paw-8sy52): the scene is an X-ray shot (MaskRun.finish's)."""
    ts = [r[0] for r in rows]
    if not ts or len(pts) != len(rows):
        return None
    mine, todo, skipped = shaft_todo([*p["groups"], *p.get("rivals", ())], ts[0], ts[-1])
    if not todo:
        return None
    width = min(SHAFT_W, media.get("width") or SHAFT_W)
    new = new_drawings(pts) if p.get("shaft_held", False) else None
    records, best = {g["name"]: {"source": "none", "role": "part", "note": f"over {DEPTH_MAX} depth parts in one scene"} for g in skipped}, None
    for g in todo:
        part = not g.get("shaft")
        try:
            # v4.44: stage "shaft" counts the scene's frames SAM went through (out of 1000) and, at most SHOW_HZ times a
            # second, carries the frame's t_ms and the outline SAM just made (the app shows that frame with it)
            with progress.steps("shaft") as tick:
                last = [float("-inf")]

                def show(k, t, m):
                    if progress.stopping():   # the run is tracked: it goes on without this reading
                        raise RuntimeError("stopped")
                    now = time.perf_counter()
                    if now - last[0] >= 1 / SHOW_HZ:
                        last[0] = now
                        tick(min(1.0, k / len(ts)), t_ms=int(t), outline=shaft.outline(m, (0, 0), m.shape[::-1]))
                # paw-ky19b: decoded and leveled in a thread of their own, DECODE_AHEAD frames ahead of SAM
                frames = ahead(leveled(open_frames(video, int(ts[0]), int(ts[-1]) + 1, width=width)[1], adj), DECODE_AHEAD)
                r = shaft_mask_scene(ts, pts, mine, g, frames, lambda tt: ahead(leveled(reverse_frames(video, tt, width), adj), DECODE_AHEAD), p,
                                     knot=_knot_tagged(tags), part=part, tick=show,
                                     aspect=(media.get("width") or 16) / (media.get("height") or 9), new=new, xray=xray, side=side,
                                     still=lambda objs, seed: rival_frames(video, objs, seed, width, adj))
        except Exception as e:  # noqa: BLE001 (the pass is extra: a failure is a note, the run goes on)
            records[g["name"]] = {"source": "none", "note": f"shaft pass failed ({type(e).__name__}: {e})", **({"role": "part"} if part else {})}
            continue
        if r is None:
            records[g["name"]] = {"source": "none", "note": "SAM found no mask of it in the scene", **({"role": "part"} if part else {})}
            continue
        records[g["name"]] = {**r["record"], **({"key": True} if g.get("key") else {})}  # vNEXT (paw-xlse7): plays by default where sure
        for k, x in r["channels"].items():
            for row, val in zip(rows, x):
                if row[2] is not None:
                    row[2][f"sem_{g['name']}_{k}"] = None if not np.isfinite(val) else float(val)
        events += [{**e, "label": f"{e['label']} ({g['name']})"} for e in r["events"]]
        share = r["record"].get("conf_share", 0)
        if not part and (best is None or share > best[0]):   # a depth part never sets the sign
            best = (share, (r["channels"]["len"], r["channels"]["in_conf"]))
    return {"records": records, "sign_from": best[1] if best else None}


def process_scene(ts, v, thumbs, p, events, dec=None, soft=(), camera=None, chans=None, shaft_len=None, new=None):
    """One scene, after the tracker: 0..1 primary values (NaN = cut/lost) -> (samples, points,
    {sign}). sign = the shaft's direction where it is confident (else +1) x pipe_invert.
    dec (dict, optional) gets the decision record's "sign" and "cadence_fill" (PROTOCOL notes, code primary), and
    "segments" (v4.9, pipeline.cam_detrend's per-piece record).
    v4.9: soft (ms, inside the scene) = soft cuts, each a normalization boundary; camera = the camera detector's
    segments of the scene; chans = per-frame cam_x / cam_y / cam_conf / raw_px lists (points trackers) -> the camera
    trend is removed in progressive pieces first (pipeline.cam_detrend). Without them: the v4.8 path.
    new (per sample, optional): True where the run shows a new drawing (paw-u02c: a points run with held_input repeats its
    drawing's row on the held frames); with held frames in it the staircase is retimed by it, not by the thumbs.
    The eval (trackers/eval/baselines.py) calls exactly this, so it scores what track returns."""
    v = np.asarray(v, float)
    if np.isfinite(v).sum() < 2:
        return v, [], {"sign": -1 if p["pipe_invert"] else 1}
    if p.get("levels"):   # true positions (true_levels): no range per soft-cut piece, and the direction is theirs
        soft, shaft_len = (), None
    rec = []
    v = cam_detrend(ts, v, soft, camera, chans, p, rec)
    if rec:
        ok = np.isfinite(v)
        v[ok] = normalize(v[ok])
        if dec is not None:
            dec["segments"] = rec
    held = new is not None and not all(new)
    if thumbs or held:
        v = _loop_post(ts, v, thumbs, p, events, new if held else None)
    sh = None
    if shaft_len is not None:  # v4.17: the shaft's visible length (larger = out) sets the direction where it is confident
        sh = shaft.shaft_sign(v, *shaft_len)
    sign = (sh["sign"] if sh and sh["confident"] else 1) * (-1 if p["pipe_invert"] else 1)
    if dec is not None:
        dec["sign"] = {"mode": "shaft" if sh and sh["confident"] else "keep", "invert": bool(p["pipe_invert"]),
                       "applied": sign, **({"shaft": sh} if sh else {})}

    if sign < 0:
        v = 1 - v
    ok = np.isfinite(v)
    pts = to_points(np.asarray(ts, float)[ok], v[ok], p, soft) if ok.sum() >= 2 else []
    if p["pipe_cadence_fill"] and thumbs and pts:  # strokes the tracker missed, from the picture's own rhythm
        n_pts = len(pts)
        pts = cadence_fill(pts, cadence_turns(ts, thumbs), p["pipe_min_interval_ms"])
        if dec is not None:
            dec["cadence_fill"] = {"inserted": len(pts) - n_pts}
    return v, pts, {"sign": sign}


def _loop_post(ts, v, thumbs, p, events, new=None):
    """held_retime, then loop_fold, on one scene's 0..1 signal (NaN = lost). Appends cycle events. new: the run's own
    drawings (process_scene). The thumbs retime when they see twos / threes; the run's drawings only when the thumbs see
    none, since their 64 px p99 misses a part under ~1 % of the frame that the run's p99.9 at its working size catches, and
    the staircase then puts every turn mid-hold (paw-u02c). Where both see holds the thumbs win: the run also calls a held
    frame new when anything else in the picture changed, re-tracks it to about the same place, and that is a staircase
    again (on the gold set the run's drawings there lost 0.04 turn F1)."""
    if p["held_retime"] != "off":
        h = held_frames(thumbs)
        print(f"pawtrack: held frames step={h['step']} ratio={h['ratio']}", file=sys.stderr)
        if h["step"] < 2 and new is not None:
            v = retime(ts, v, np.asarray(new, bool))
        elif p["held_retime"] == "on" or h["step"] >= 2:
            v = retime(ts, v, h["new"])
    if p["loop_fold"] != "off":
        per = detect_period(thumbs)
        n = per["period_frames"]
        print(f"pawtrack: loop {per}", file=sys.stderr)
        # auto: exact loops only (confidence = exactness); on: any period, also periodic motion
        if n and per["cycles"] >= 2 and (p["loop_fold"] == "on" or per["confidence"] >= p["loop_min_confidence"]):
            v = fold(v, n)
            events += [{"t_ms": ts[i], "kind": "cycle", "label": f"cycle {k + 1}"}
                       for k, i in enumerate(range(0, len(ts), n))]
    ok = np.isfinite(v)
    if ok.sum() >= 2 and not p.get("levels"):
        v[ok] = normalize(v[ok])
    return v


def _safe(fn):
    return lambda req, emit: _json_safe(fn(req, emit))


# the dispatch table of one-shot requests and of `pawtrack serve` (PROTOCOL.md)
COMMANDS = {"list": cmd_list, "probe": cmd_probe, "scenes": cmd_scenes, "gray_frames": cmd_gray_frames, "track": cmd_track, "pixel_pass": cmd_pixel_pass,
            "loop": cmd_loop, "describe": cmd_describe, "score": cmd_score,
            "tag_image": cmd_tag_image, "throb": cmd_throb, "wink": cmd_wink, "grow": cmd_grow,
            "suggest_groups": _safe(cmd_suggest_groups), "seed_heat": _safe(cmd_seed_heat), "hydra_view": _safe(cmd_hydra_view), "seed_train": _safe(cmd_seed_train), "seed_compare": _safe(cmd_seed_compare), "name_groups": _safe(cmd_name_groups),
            "segment": _safe(lambda req, emit: __import__("pawtrack.segment", fromlist=["cmd_segment"]).cmd_segment(req, emit))}


def _request():
    """The one-shot request on stdin -> (request, stop: an event set when any further line comes). The app keeps stdin open
    and sends one to stop the run at its next event (paw-xlaxt: never killed inside a GPU step); `echo ... | pawtrack` ends
    stdin after the request, which stops nothing. Under the app (PAWTRACK_APP) its end means the app is gone: the run stops."""
    import threading
    buf = b""
    while True:  # raw reads: a thread that still waits in sys.stdin's own buffer breaks the interpreter's exit
        chunk = os.read(0, 1 << 16)
        buf += chunk
        if chunk and b"\n" not in chunk:
            continue
        try:
            text = buf.decode("utf-8").lstrip()
            req, end = json.JSONDecoder().raw_decode(text)
            break
        except ValueError:  # not all of it yet
            if not chunk:
                raise
    stop = threading.Event()
    if text[end:].strip():
        stop.set()

    def watch():
        while more := os.read(0, 4096):
            if more.strip():
                stop.set()
        if os.environ.get("PAWTRACK_APP"):
            from pawtrack import gpu
            stop.set()
            gpu.leave()
    threading.Thread(target=watch, daemon=True).start()
    return req, stop


def main():
    if sys.argv[1:2] == ["serve"]:  # long-lived JSONL session (pawtrack/serve.py)
        from pawtrack import serve
        return serve.main(sys.argv[2:])
    # Only JSONL events may reach the real stdout: keep a private handle to it and point fd 1
    # (and sys.stdout) at stderr, so stray prints from us or native libs can't corrupt the stream.
    out = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
    os.dup2(2, 1)
    sys.stdout = sys.stderr

    def emit(obj):
        out.write(json.dumps(obj, separators=(",", ":")) + "\n")
        out.flush()

    try:
        from pawtrack.serve import Canceled
        req, stop = _request()

        def emit_run(ev):
            if stop.is_set():
                raise Canceled()
            emit(ev)
        fn = COMMANDS.get(req.get("cmd"))
        if fn is None:
            raise ValueError(f"unknown cmd {req.get('cmd')!r}")
        from pawtrack import gpu, vram  # a CUDA out-of-memory error ends in words (what was loaded, what was needed)
        gpu.install()  # paw-k97q: the first torch.cuda.is_available() probes the card
        try:
            res = vram.run(lambda: fn(req, emit_run), lambda: False)
        except Canceled:
            emit({"type": "error", "message": "canceled", "canceled": True})
            sys.exit(1)
        emit({"type": "result", **res})
    except Exception as e:
        traceback.print_exc()
        from pawtrack import gpu, vram
        emit({"type": "error", "message": vram.FATAL + gpu.hint() if vram.is_fatal(e) else str(e) if getattr(e, "relayed", False) else f"{type(e).__name__}: {e}"})
        sys.exit(1)
    finally:   # however it ends, with its pipes gone too
        from pawtrack import gpu
        gpu.settle()


if __name__ == "__main__":  # python -m pawtrack.cli [serve]
    main()
