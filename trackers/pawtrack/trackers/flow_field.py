"""Flow field: the whole picture's dense optical flow, its main motion pattern read by PCA (paw-9nvi.8).

The cheapscript lab's ffp160 builder (trackers/experiments/cheapscript: trk.fb160 -> trk.field_pca -> sig.integ ->
sig.smooth) as a tracker: per scene each frame goes to gray at flow_width px, Farneback flow
between neighboring frames, the field averaged down to flow_cell px blocks with the per-frame median (the camera) taken
out; the PCA of that field over the scene gives the
motion pattern that moves most, its score per frame is a velocity, integrated (slow drift high-passed; flow_reading 'as is'
uses it as the position instead) and smoothed (one sample per drawing on twos / threes). The PCA needs the whole
scene, so the scene is buffered (only the small field, never the frames) and then yielded; Track's own pipeline makes
the points. Its default pipeline adds the stroke snap (pipeline.snap_strokes): the lab's ffp160_snap."""
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from scipy.linalg import eigh
from scipy.ndimage import gaussian_filter1d, uniform_filter1d
from scipy.signal import butter, sosfiltfilt

from pawtrack import flow_strokes, progress
from pawtrack.camera import pct8
from pawtrack.groups import default_threads
from pawtrack.loops import held_from_diffs, retime, thumb
from pawtrack.registry import param, register
from pawtrack.trackers import note
from pawtrack.scenes import SCAN_WIDTH

MIN_FRAMES = 16  # a scene shorter than this gives no signal (the lab's: integ's filter needs 16)


# frames decoded at the flow width (the lab's own decode; the cut and camera passes read 160 px anyway)
@register("flow_field", "Flow field", roi="none", defaults={"snap_strokes": "on", "input_levels": "off"},
          frame_width=lambda p: max(SCAN_WIDTH, p["flow_width"]), prescan=lambda p: Prescan(p), levels=lambda p: bool(p.get("pictures")) or flow_strokes.wanted(p), params=[
    param("flow_strokes", "Strokes (live action)", "choice", "picture model", choices=["picture model", "flow strokes", "plain"],
          hint="Where the strokes come from when the project's Live action switch is on. 'picture model' reads the turns and the "
               "depth of every stroke from the video itself. It needs a graphics card and its own model (Settings > Models). "
               "Without either, this works as 'plain'. 'flow strokes' reads the turns from the measured motion with a small "
               "model on the processor, but every stroke gets the same depth. It only works with the flow width, grid cell, "
               "motion window and zoom levels at their defaults. 'plain' is the reading that animation gets. Motion pattern, "
               "Motion reading, Drift removal and Smoothing only act on 'plain'. Track uses the same choice for the Flow timing of "
               "shots with no painted part."),
    param("flow_way_up", "Turn over upside-down shots", "bool", True,
          hint="On rendered animation, the picture model looks at the video after the strokes are found. It turns a shot over when it is "
               "sure the strokes came out upside down. Shots with 16 new pictures a second or fewer are left as they are. It needs a "
               "graphics card and its own model (Settings > Models). Not used when the project's Live action switch is on."),
    param("flow_width", "Flow width (px)", "int", 160, 64, 640,
          hint="The flow is measured on a copy of the picture this many pixels wide. Wider sees small parts and fine "
               "motion but is slower (twice as wide is about four times the work) and picks up more noise; narrower is "
               "faster and steadier but small parts blur into their surroundings. Leave it at 160 unless the moving "
               "part is tiny in the frame."),
    param("flow_cell", "Grid cell (px)", "int", 8, 2, 32,
          hint="The flow is averaged over square cells this many pixels wide (of the picture above) before the main "
               "motion is picked. Bigger cells: steadier, ignores small jitter, but a small moving part gets averaged "
               "away with the background. Smaller cells: keeps small parts, but noise and flicker get through."),
    param("flow_window", "Motion window (px)", "int", 15, 5, 61,
          hint="How big a patch each flow estimate looks at. Bigger follows large, fast motion but blurs small parts "
               "together; smaller catches small parts but loses big fast strokes. Raise it when fast strokes come out "
               "missing or too shallow, lower it when a small part's strokes are drowned by a bigger body."),
    param("flow_levels", "Zoom levels", "int", 3, 1, 6,
          hint="How many halved copies of the picture the flow is also measured on, to catch motion bigger than the "
               "window. More: catches very fast, long strokes; fewer: a little faster and less fooled by flicker, "
               "but large jumps between frames are missed. Rarely needs changing. A copy smaller than 32 px is never used, so "
               "at the default 160 px width any setting gives one halved copy (the same result); at 320 px at most two."),
    param("flow_device", "Flow on", "choice", "auto", choices=["auto", "cpu", "gpu"],
          hint="Where the motion is measured. 'auto' uses the graphics card when there is one it can use (it leaves the "
               "processor free to read the video) and the processor otherwise; 'gpu' and 'cpu' pick one. Both give the same "
               "strokes: the card's numbers differ from the processor's only by tiny rounding. Try 'cpu' if the card is busy "
               "with something else."),
    param("flow_channel", "Motion pattern", "choice", "strongest", choices=["strongest", "second", "auto"],
          hint="Which motion pattern becomes the stroke. 'strongest' is the motion that moves most of the picture "
               "the most, usually the stroke. Try 'second' when the strongest one is something else (a body sway, a "
               "bouncing tail, a camera shake the median did not remove) and the script follows the wrong motion. "
               "'auto' lets a small trained model choose per scene. On our "
               "test videos it switches about one scene in five, finds the turns about as well as 'strongest' and gets the "
               "up-down direction wrong a little more often, so it is "
               "not the default."),
    param("flow_reading", "Motion reading", "choice", "added up", choices=["added up", "as is"],
          hint="How the main motion becomes the stroke. 'added up' adds the motion up into a position: right when the part "
               "that moves most is the stroke itself. Try 'as is' when a scene's script comes out a quarter stroke off (its "
               "turns land halfway between the real ones and the direction looks flipped): the part that moves most is then "
               "one that moves a quarter stroke out of step with the stroke (a bouncing body, a swinging tail), and its "
               "motion as is follows the stroke. No measurement of the picture told the scenes that need it apart on our "
               "test videos, so set it per scene by eye."),
    param("flow_drift_hz", "Drift removal (Hz)", "float", 0.2, 0.05, 1.0,
          hint="With Motion reading 'added up', the motion is added up into a position and slow wander is taken out of "
               "it. Higher takes out more wander, so the script stays centered, but very slow strokes (longer than about "
               "1 / this many seconds) get flattened. Lower keeps slow strokes but lets the position drift up or down over "
               "a long scene."),
    param("flow_stops", "Keep stops", "bool", True,
          hint="Where nothing moves, the stroke stays where it stopped: fully in stays fully in until the picture moves again. "
               "Off, a stop slides back to the middle within about two seconds. Used with Motion reading 'added up'."),
    param("flow_balance", "Even out jumps", "bool", True,
          hint="What moves out moves back in. A fast stroke drawn as a jump between two frames is often measured too short one way, so "
               "the stroke drifts and its turns land early or late. This evens out both ways over about four seconds. Used with Motion "
               "reading 'added up'."),
    param("flow_smooth_ms", "Smoothing (ms)", "int", 60, 0, 500,
          hint="How much the motion is smoothed before the strokes are found. More: fewer tiny false strokes from "
               "jitter, but quick strokes get rounded off or merged and turns land a little late or early. Less: "
               "keeps quick strokes and sharp turns, but noise can add extra small strokes."),
])
def track(frames, roi, p):
    w = p["flow_width"]
    T, diffs, drawn, TH = [], [], [], []  # times, thumbs' change per pair, the flow picture's (drawn()), thumbs (flow_pick)
    flow = make_flow(p)
    scored = _scored(p)
    keep = p.get("keep")  # flow_cache.Keep: the field kept for other cuts
    pg = pth = first = None
    t0 = time.perf_counter()
    progress.pulling("flow")
    for t, img in frames:
        g, th = _gray_thumb(img, w)
        first = first or (g, th)
        if scored or keep:
            TH.append(th)
        if pg is not None and pg.shape == g.shape:
            diffs.append(_changed(th, pth))
            drawn.append(_drawn(g, pg))
        flow.push(g)
        T.append(t)
        pg, pth = g, th
    if not T:
        return
    B = flow.result()
    if keep:
        keep.add(T, B, diffs, drawn, TH, first, (pg, pth))
    yield from _rows(np.asarray(T, float), B, diffs, p, time.perf_counter() - t0, TH if scored else None, drawn)


HELD_PCT = 99.9  # points.HELD_PCT (the points runs' held_input): the thumbs' 64 px p99 sits in codec noise for a part under ~1 % of the frame


def _changed(th, pth):
    """A pair's change on the thumbs: loops.held_frames'."""
    return float(np.percentile(np.abs(np.asarray(th, np.float32) - np.asarray(pth, np.float32)), 99))


def _drawn(g, pg):
    """A pair's change on the flow picture (grays at the flow width), HELD_PCT percentile: the held retime's (paw-u02c)."""
    return pct8(cv2.absdiff(g, pg), HELD_PCT)


def _fb(p):
    return (0.5, p["flow_levels"], p["flow_window"], 3, 5, 1.2, 0)  # trk.fb160's Farneback (pyr_scale ... flags)


def _gray_thumb(img, w):
    """A frame -> its gray at the flow width (video.open_frames' scaling, even height) and its thumb."""
    H, W = img.shape[:2]
    small = img if W == w else cv2.resize(img, (w, max(2, round(H * w / W / 2) * 2)), interpolation=cv2.INTER_AREA)
    return cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), thumb(small)


def _scored(p):
    """flow_pick scores the scene (its confidence, and 'auto') from the thumbs too."""
    from pawtrack import flow_pick
    return p["flow_channel"] == "auto" or bool(flow_pick.model())


def _rows(T, B, diffs, p, t_flow, thumbs=None, drawn=None):
    progress.stage("motion pattern")
    t0 = time.perf_counter()
    if p.get("levels"):   # paw-bu73p: finished turns (the picture model's, or flow_strokes.wanted), the value between them for the samples
        q = p["pictures"].strokes(T[0], p["scene_ms"][1]) if p.get("pictures") else flow_strokes.strokes(T, B, p["scene_ms"][1])
        p["finished"] += q
        x = np.interp(T, *zip(*q)) / 100 if q else [None] * len(T)
        print(f"pawtrack: flow_field {len(T)} frames: flow {t_flow:.1f} s, strokes {time.perf_counter() - t0:.2f} s", file=sys.stderr)
        for k, (t, v) in enumerate(zip(T, x)):
            yield int(t), None if v is None else float(v), _overlay(B, k, p)
        return
    tr = {}
    x = field_signal(T, B, diffs, p, trace=tr, thumbs=thumbs, drawn=drawn)
    pk = tr.get("pick")
    if pk and p["flow_channel"] == "auto":  # one note per scene: what 'auto' chose (cli stamps the scene index)
        note("flow_pick", f"Flow field auto: {pk['reading']}, {pk['channel']} pattern"
             + (f" (confidence {pk['conf']:.2f})" if pk["conf"] is not None else ""),
             {"reading": pk["reading"], "channel": pk["channel"], "confidence": pk["conf"],
              "better": {k: round(v, 3) for k, v in pk["better"].items()}})
    print(f"pawtrack: flow_field {len(T)} frames: flow {t_flow:.1f} s, pca + signal {time.perf_counter() - t0:.2f} s", file=sys.stderr)
    conf = pk["conf"] if pk else None
    for k, (t, xi) in enumerate(zip(T, x)):
        val = float(xi) if np.isfinite(xi) else None
        yield int(t), (val if conf is None else {"value": val, "confidence": conf}), _overlay(B, k, p)


FIELD_MAX = (32, 18)  # vNEXT (paw-fhxci): the overlay's motion grid, at most this many cells across / down
FIELD_EVERY = 3  # every 3rd frame carries it (~1 KB each): the app's activity layer shows the frame on show, 4 a second at most


def _overlay(B, k, p):
    return {"points": [], "boxes": [], **({"field": field_overlay(B[k], p["flow_cell"])} if k % FIELD_EVERY == 0 else {})}


def field_overlay(b, cell):
    """One frame's field row (gh, gw, 2: flow px of the flow picture per frame, per flow_cell px block) -> the overlay's `field`
    {w, h, v}: the camera (the median block) out, as the PCA reads it, averaged down to at most FIELD_MAX cells, v = dx, dy per
    cell (row-major) in thousandths of the frame height per frame (ints)."""
    b = np.asarray(b, np.float32)
    gh, gw = b.shape[:2]
    m = b - np.median(b.reshape(-1, 2), 0)
    k = max(1, -(-gw // FIELD_MAX[0]), -(-gh // FIELD_MAX[1]))
    w, h = max(1, gw // k), max(1, gh // k)
    if (w, h) != (gw, gh):
        m = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)
    return {"w": w, "h": h, "v": np.rint(m * (1000 / (gh * cell))).astype(int).reshape(-1).tolist()}


def _fields(prev, gs, fb, cell):
    """Farneback flow of each gray in gs from the one before it (prev: the gray before gs[0], None at a scene start), averaged
    to cell px blocks -> (len(gs), h // cell, w // cell, 2); a first frame (or a size change) gives zeros."""
    out = []
    for g in gs:
        h, w = g.shape
        gw, gh = max(1, w // cell), max(1, h // cell)
        out.append(np.zeros((gh, gw, 2), np.float32) if prev is None or prev.shape != g.shape else
                   cv2.resize(cv2.calcOpticalFlowFarneback(prev, g, None, *fb), (gw, gh), interpolation=cv2.INTER_AREA))
        prev = g
    return out


CHUNK = 32  # frame pairs per CPU pool job
# a CPU thread's memory per frame pixel: 2 waiting chunks of CHUNK gray frames + Farneback's float pyramids, coefficients and
# matrices (~25 floats a pixel); the threads get at most RAM_SHARE of the free memory (160 px: ~3 MB a thread; 640 px: ~40 MB)
THREAD_PX_BYTES, RAM_SHARE = 2 * CHUNK + 100, 0.25


def free_ram():
    """Available physical memory, bytes (8 GB when it cannot be read)."""
    try:
        if sys.platform == "win32":
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [("len", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in (
                    "total", "avail", "ptotal", "pavail", "vtotal", "vavail", "xavail")]
            m = MS()
            m.len = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return int(m.avail)
        with open("/proc/meminfo") as f:
            return int(next(l for l in f if l.startswith("MemAvailable")).split()[1]) * 1024
    except Exception:
        return 8 << 30
GPU_PIXELS = 4_000_000  # frame pixels per GPU batch: ~0.8 GB of VRAM at the peak (flow_gpu: ~200 B a pixel)


def on_card(p):
    """Does the flow run on the GPU with these settings: its field differs from the CPU's by up to ~0.1 px, enough to move a point."""
    if p["flow_device"] == "cpu":
        return False
    try:
        import torch
        return torch.cuda.is_available()
    except (ImportError, OSError):  # OSError: a DLL of it does not load
        return False


def make_flow(p):
    """The flow engine flow_device picks: a FlowPool on every CPU core, or on the GPU (pawtrack.flow_gpu, batched) when one is
    there and flow_device is not 'cpu'."""
    fb, cell = _fb(p), p["flow_cell"]
    if on_card(p):
        return FlowPool(_Gpu(fb, cell), threads=1)
    if p["flow_device"] == "gpu":
        print("pawtrack: flow_field: no CUDA GPU, the flow runs on the CPU", file=sys.stderr)
    return FlowPool(lambda prev, gs: _fields(prev, gs, fb, cell))


class _Gpu:
    """_fields on the GPU (flow_gpu.Farneback): one batch per call; a batch the GPU cannot take (out of memory, a size change)
    goes to the CPU. chunk(shape) = frames per batch."""

    def __init__(self, fb, cell):
        from pawtrack.flow_gpu import Farneback
        self.fb, self.cell, self.f = fb, cell, Farneback(*fb)

    def chunk(self, shape):
        return max(8, min(512, GPU_PIXELS // (shape[0] * shape[1])))

    def __call__(self, prev, gs):
        import torch
        if any(g.shape != gs[0].shape for g in gs) or (prev is not None and prev.shape != gs[0].shape):
            return _fields(prev, gs, self.fb, self.cell)
        stack = ([] if prev is None else [prev]) + gs
        out = []
        if prev is None:
            out.append(_fields(None, gs[:1], self.fb, self.cell)[0])
        if len(stack) < 2:
            return out
        try:
            with torch.no_grad():
                return out + list(self.f.field(torch.from_numpy(np.stack(stack)).to(self.f.dev), self.cell).cpu().numpy())
        except torch.OutOfMemoryError:
            torch.cuda.empty_cache()
            print("pawtrack: flow_field: GPU out of memory, this batch runs on the CPU", file=sys.stderr)
            return _fields(prev, gs, self.fb, self.cell)

    def close(self):
        import torch
        torch.cuda.empty_cache()


class FlowPool:
    """The flow of a stream of gray frames, in order (paw-9nvi.13): fn(prev, grays) -> their field rows (_fields; prev = the
    gray before them, None at the start) runs on chunks of frames in a thread pool: on every core for the CPU (the pairs are
    independent; cv2 releases the GIL), one thread feeding the GPU (fn.chunk(shape): its batch size). push(g) per frame;
    result() -> the rows. At most 2 chunks per thread wait, so memory stays bounded however long the input, and the CPU threads
    are as many as fit in RAM_SHARE of the free memory (THREAD_PX_BYTES each per pixel), at most the cores. sink(rows): takes
    each chunk's rows, in order, in place of result() (nothing is kept here then)."""

    def __init__(self, fn, threads=None, sink=None):
        self.fn, self.threads, self.sink, self.ex = fn, threads, sink, None
        self.futs, self.k, self.buf, self.prev, self.n = [], 0, [], None, CHUNK

    def push(self, g):
        if self.ex is None:  # the first frame's size sets the chunk and how many threads fit in the free memory
            self.n = self.fn.chunk(g.shape) if hasattr(self.fn, "chunk") else CHUNK
            n = self.threads or max(1, min(default_threads(), int(RAM_SHARE * free_ram() // (THREAD_PX_BYTES * g.size + 1))))
            self.ex, self.cap = ThreadPoolExecutor(n), 2 * n
        self.buf.append(g)
        if len(self.buf) >= self.n:
            self._send()

    def _send(self):
        if not self.buf:
            return
        self.futs.append(self.ex.submit(self.fn, self.prev, self.buf))
        self.prev, self.buf = self.buf[-1], []
        while self.k < len(self.futs) and self.futs[self.k].done():
            self._took()
        if len(self.futs) - self.k > self.cap:
            self.futs[self.k].result()

    def _took(self):
        if self.sink:
            self.sink(self.futs[self.k].result())
            self.futs[self.k] = None
        self.k += 1

    def result(self):
        self._send()
        try:
            while self.sink and self.k < len(self.futs):
                self._took()
            return [r for f in self.futs if f for r in f.result()]
        finally:
            if self.ex:
                self.ex.shutdown()
            if hasattr(self.fn, "close"):
                self.fn.close()


class Prescan:
    """flow_field's part of Track's shared decode (cli._prescan, paw-9nvi.13): fed every frame of the pass at frame_width, it
    computes the flow of all consecutive pairs (cuts are not known yet) and the thumbs' change; track() then takes a scene's
    (t_ms, frame index) pairs and gives the rows track() gives on its frames (a scene's first row zero, its pairs only)."""

    def __init__(self, p):
        self.w, self.flow, self.scored = p["flow_width"], make_flow(p), _scored(p)
        self.T, self.diffs, self.drawn, self.B, self.pg, self.pth, self.TH = [], [np.nan], [np.nan], None, None, None, []
        self.t0, self.t_flow = time.perf_counter(), 0.0

    def push(self, t, img):
        g, th = _gray_thumb(img, self.w)
        if self.pg is not None:
            same = self.pg.shape == g.shape
            self.diffs.append(_changed(th, self.pth) if same else np.nan)
            self.drawn.append(_drawn(g, self.pg) if same else np.nan)
        if self.scored:
            self.TH.append(th.astype(np.uint8))  # whole gray levels: float32 again is exact
        self.flow.push(g)
        self.T.append(t)
        self.pg, self.pth = g, th

    @classmethod
    def of(cls, kept, p):
        """A kept pass (flow_cache.Field) in the place of a decode."""
        o = cls.__new__(cls)
        o.T, o.B, o.diffs, o.drawn, o.TH, o.scored, o.t_flow = kept.T, kept.B, kept.diffs, kept.drawn, kept.TH, _scored(p), 0.0
        return o

    def field(self):
        """Every frame's field row (n, h // cell, w // cell, 2)."""
        if self.B is None:
            self.B = np.asarray(self.flow.result(), np.float32)
            self.t_flow = time.perf_counter() - self.t0
        return self.B

    def track(self, frames, roi, p):
        idx = [i for _, i in frames]
        if not idx:
            return
        self.field()
        a, b = idx[0], idx[-1] + 1
        assert idx == list(range(a, b)), "a scene is a run of consecutive frames"
        B = self.B[a:b].copy()
        B[0] = 0  # a scene's first frame has no flow
        yield from _rows(np.asarray(self.T[a:b], float), B, [d for d in self.diffs[a + 1:b] if d == d], p, self.t_flow,
                         [th.astype(np.float32) for th in self.TH[a:b]] if self.scored else None,
                         [d for d in self.drawn[a + 1:b] if d == d])


def field_signal(T, B, diffs, p, trace=None, thumbs=None, drawn=None):
    """One scene's stroke signal from its flow field: T (n,) ms, B n rows of (h // cell, w // cell, 2), diffs the thumbs' change
    per pair (n - 1). -> x (n,), NaN under MIN_FRAMES. trace (dict, optional) gets the steps: v (the PCA velocity), y (integrated,
    drift high-passed), held (held_from_diffs | None), yr (after the retime), fps (experiments/shootoff reads these), and with an
    'auto' channel, or thumbs, `pick` (flow_pick: the chosen candidate, its features, each other candidate's chance of
    beating the default, the scene's confidence). thumbs: the scene's thumbs (loops.thumb): with them (or 'auto') the scene is
    scored by flow_pick (paw-9nvi.11); a fixed reading and channel keep their own output. drawn: the flow picture's change per
    pair (_drawn): its drawings retime the signal when it finds twos / threes and the thumbs find none (cli._loop_post's rule);
    flow_pick reads the thumbs'.
    trace held = the retime's."""
    T = np.asarray(T, float)
    hd = held_from_diffs(diffs) if len(diffs) >= 2 else None  # sig.smooth: retimed on twos / threes only
    hw = held_from_diffs(drawn) if drawn is not None and len(drawn) >= 2 else None
    hr = hw if hw and hw["step"] >= 2 and not (hd and hd["step"] >= 2) else hd  # paw-u02c
    x = np.full(len(T), np.nan)
    # ponytail: one PCA per scene, soft cuts ignored (as the lab). Per soft-cut segment lost 0.014 turn F1 vs gold on the trusted
    # clips (experiments/flow_parity, 2026-12-03); the pipeline still normalizes per segment.
    if len(T) >= MIN_FRAMES:
        info = {} if p["flow_channel"] == "auto" or thumbs is not None else None
        held = {} if p["flow_reading"] != "as is" else None
        Bw = np.stack(B)
        V = field_pca(Bw, info=info, still=held)
        fps = 1000 * (len(T) - 1) / (T[-1] - T[0]) if T[-1] > T[0] else 30.0
        reading, channel = p["flow_reading"], p["flow_channel"]
        if info is not None:
            from pawtrack import flow_pick as FP
            xs = {k: _signal(T, V[1 if c == "second" else 0], r, hr, fps, p) for k, (r, c) in zip(FP.CAND_KEYS, FP.CANDS)}
            M = Bw.reshape(len(Bw), -1, 2)
            info["mag"] = np.abs(M - np.median(M, 1, keepdims=True)).sum(-1).mean(1)
            info["v"] = V
            f = FP.features(T, {k: v[0] for k, v in xs.items()}, info, np.asarray(diffs, float), hd, fps, thumbs)
            ok = [k for k, (r, c) in zip(FP.CAND_KEYS, FP.CANDS) if r == reading and channel in ("auto", c)]
            fb = FP.CAND_KEYS[FP.CANDS.index((reading, "strongest" if channel == "auto" else channel))]
            ch, g, conf = FP.pick(f, ok, fb)
            reading, channel = FP.CANDS[FP.CAND_KEYS.index(ch)]
            x, y, yr = xs[ch]
            if trace is not None:
                trace["pick"] = {"cand": ch, "reading": reading, "channel": channel, "feats": f, "better": g, "conf": conf,
                                 "xs": {k: v[0] for k, v in xs.items()}}
        else:
            x, y, yr = _signal(T, V[1 if channel == "second" else 0], reading, hr, fps, p)
        if held and reading == "added up":   # (after the pick: its features stay the ones it was trained on)
            j = 1 if channel == "second" else 0
            v2 = np.nan_to_num(V[j] - held["still"][j])
            if p.get("flow_balance"):
                v2 = balance(v2, fps)
            y2 = keep_stops(T, v2, p["flow_drift_hz"], fps) if p.get("flow_stops") else None
            if y2 is None:   # no stop: the plain high-pass, of the evened motion when it is on
                y2 = y if not p.get("flow_balance") else sosfiltfilt(butter(2, p["flow_drift_hz"], "highpass", fs=fps, output="sos"), np.cumsum(v2))
            x, y, yr = _finish(T, y2, hr, fps, p, hr["step"] if hr else None)
        if trace is not None:
            trace.update(v=V[1 if channel == "second" else 0], y=y, held=hr, yr=yr, fps=fps, still=held["still"][1 if channel == "second" else 0] if held else 0.0)
    return x


def _signal(T, v, reading, hd, fps, p):
    """A PCA velocity -> (x the tracker's signal, y the position, yr retimed)."""
    if reading == "as is":  # paw-9nvi.7: a quarter stroke later; this sign came out upright on the gold scenes that needed it
        y = -np.nan_to_num(v)
    else:
        y = sosfiltfilt(butter(2, p["flow_drift_hz"], "highpass", fs=fps, output="sos"), np.cumsum(np.nan_to_num(v)))
    return _finish(T, y, hd, fps, p)


def _finish(T, y, hd, fps, p, step=None):
    """step: the drawings' usual length, for retime (None in flow_pick's candidates: its features stay the ones it was trained on)."""
    yr = retime(T, y, hd["new"], step) if hd and hd["step"] >= 2 else y
    return gaussian_filter1d(np.nan_to_num(yr), max(0.5, p["flow_smooth_ms"] / 1000 * fps), mode="nearest"), y, yr


ONE_WAY = 8.0
BALANCE_S = 4.0   # paw-7ired, trackers/experiments/onejump: the window the two ways are evened over


def _stroke_way(v):
    """The way of one stroke: the 80th percentile of the sums between two changes of direction (moves under 3 % of the largest left out)."""
    i = np.flatnonzero(np.abs(v) > 0.03 * np.abs(v).max()) if len(v) else []
    if len(i) < 2:
        return 0.0
    e = np.r_[0, np.flatnonzero(np.diff(np.sign(v[i]))) + 1, len(i)]
    return float(np.percentile([abs(v[i[a:b]].sum()) for a, b in zip(e, e[1:])], 80))


def balance(v, fps):
    """The velocity v with its up and its down motion scaled toward one sum over BALANCE_S (each takes half of the difference).
    Flow measures a jump between two drawings short, more so one way than back (an owner shot: in 78, out 178 a stroke), so the
    added-up stroke climbs, and taking that climb out as drift tilts every hold: the turns moved to the wrong end of it.
    What one stroke more one way explains is left: a stretch may start out and end in, and a stop has to stay all the way in.
    Over ONE_WAY to one is no stroke measured short but a move one way (an insertion with small steps back): left too."""
    n = max(3, int(BALANCE_S * fps))
    up, dn = np.maximum(v, 0), np.maximum(-v, 0)
    U, D = (n * uniform_filter1d(q, n, mode="constant") for q in (up, dn))   # sums of the frames there are
    one_way = np.maximum(U, D) > ONE_WAY * np.minimum(U, D)
    half, over = (U + D) / 2, np.sign(D - U) * np.maximum(np.abs(D - U) - _stroke_way(v), 0) / 2
    U, D = half - over, half + over
    g = np.sqrt(np.where(one_way, 1.0, np.clip(D / np.maximum(U, 1e-12), 0.2, 5.0)))
    return up * g - dn / g


# paw-jxtzt, trackers/experiments/holds: a stop = the picture's motion under STOP[0] of the scene's usual (its 60th percentile) over the
# half second's quieter STOP_S before or after; from STOP[1] on it counts in full. A scene with no stop of STOP_MIN_S stays as it was.
STOP, STOP_S, STOP_MIN_S = (0.03, 0.08), 0.3, 0.25


def _pace(v, fps):
    """0 (a stop) .. 1 per frame: how much the picture moves there. The quieter side of the frame counts, so a stop starts on its
    first frame, and a turn, still for a moment, is none."""
    n, i = max(2, int(round(STOP_S * fps))), np.arange(len(v))
    c = np.r_[0, np.cumsum(v ** 2)]
    before = np.sqrt((c[i + 1] - c[np.maximum(0, i + 1 - n)]) / np.minimum(i + 1, n))
    after = np.sqrt((c[np.minimum(len(v), i + n)] - c[i]) / np.minimum(len(v) - i, n))
    usual = max(np.percentile(np.maximum(before, after), 60), 1e-12)
    q = np.clip((np.minimum(before, after) / usual - STOP[0]) / (STOP[1] - STOP[0]), 0, 1)
    return q * q * (3 - 2 * q)


def keep_stops(T, v, hz, fps):
    """The added-up position of a velocity that reads 0 on a still picture, its drift taken out in motion time: a stop takes none, so the
    stroke stays where it stopped (the plain high-pass pulls every stop back to the middle, within about 1.5 s at 0.2 Hz).
    None: the scene has no stop, or too little motion to tell."""
    v = np.nan_to_num(v)
    q = _pace(v, fps)
    e = np.flatnonzero(np.diff(np.r_[0, (q < 0.5).astype(int), 0]))
    if not len(e) or (e[1::2] - e[::2]).max() < STOP_MIN_S * fps:
        return None
    s = np.cumsum(q) - q[0]
    if s[-1] < MIN_FRAMES:
        return None
    y, u, n = np.cumsum(v), np.arange(int(s[-1]) + 1.0), np.arange(len(v))
    yu = np.interp(np.interp(u, s + 1e-9 * n, n), n, y)   # the position, one sample per frame's worth of motion
    # the ends mirrored over 4 s: the last stop keeps its place beside the strokes before it (an odd end would be the middle)
    drift = yu - sosfiltfilt(butter(2, hz, "highpass", fs=fps, output="sos"), yu, padtype="even", padlen=min(len(yu) - 2, int(4 * fps)))
    return y - np.interp(s, u, drift)


def _top(G, k):
    """A symmetric matrix' k largest eigenvalues, falling, their vectors (n, k), and the sum of all."""
    if len(G) > 500:  # a tall picture's field (1400): only the k wanted, a fraction of the time
        e, U = eigh(G, subset_by_index=(len(G) - k, len(G) - 1), check_finite=False)
        if e[0] > 1e-9 * np.trace(G):  # (else, a still scene, the vector is any of many: the full solve's pick stays)
            return e[::-1], U[:, ::-1], float(np.trace(G))
    e, U = np.linalg.eigh(G)
    o = np.argsort(e)[::-1][:k]
    return e[o], U[:, o], float(e.sum())


def field_pca(Vb, k=2, info=None, still=None):
    """Flow field over time (n, ..., 2) -> the top-k PCs of the camera-free field (per-frame median block removed) as
    velocities (n,) each, signed so its loading's net vertical motion is up = higher (trk.field_pca). info (dict, optional) gets
    share (each PC's share of the field's variance) and loadings (k, *Vb.shape[1:]) (flow_pick reads these). still (dict, optional)
    gets still: what each velocity reads on a still picture (the PCA is centered on the scene's mean motion, so not 0)."""
    n = len(Vb)
    V = Vb.reshape(n, -1, 2).astype(np.float64)
    V = V - np.median(V, 1, keepdims=True)
    V[0] = 0
    X = V.reshape(n, -1)
    mean = X.mean(0)
    X = X - mean
    k = min(k, n - 1, X.shape[1])
    if X.shape[0] <= X.shape[1]:  # the smaller Gram matrix (trk.top_pcs)
        e, U, total = _top(X @ X.T, k)
        s = np.sqrt(np.maximum(e, 1e-12))
        Z, Ld = U * s, (U.T @ X) / s[:, None]
    else:
        e, Vt, total = _top(X.T @ X, k)
        Z, Ld = X @ Vt, Vt.T
    Ld = Ld.reshape(len(Ld), -1, 2)
    sg = [-np.sign(Ld[j, :, 1].sum()) or 1.0 for j in range(Z.shape[1])]
    out = [Z[:, j] * sg[j] for j in range(Z.shape[1])]
    if still is not None:
        still["still"] = [-float(mean @ Ld[j].ravel()) * sg[j] for j in range(len(sg))] + [0.0] * (2 - len(sg))
    if info is not None:
        info["share"] = [float(e[j] / max(total, 1e-12)) for j in range(len(sg))]
        info["loadings"] = np.stack([Ld[j] * sg[j] for j in range(len(sg))]).reshape(len(sg), *Vb.shape[1:]) if sg else np.zeros(0)
    return out + [np.zeros(n)] * (2 - len(out))
