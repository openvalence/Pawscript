"""What a flow pass measured, kept on disk so its script can be made again on other cuts without the video (paw-h7tw7): the
flow field of every pair of neighboring frames, the pair across each cut included, the thumbs, the pictures' change and the
camera detector's rows. `track` with `field` (PROTOCOL vNEXT) reads it in place of decoding and goes through the same code as a
fresh pass, so the points are a fresh pass' points.

Detect shots keeps one too (Recorder), of the whole video from its own decode, with the loop search's thumbs: Flow track and the
loop search after it then decode nothing.

One folder of plain .npy files per pass under <models>/.cache/flow, named by the video file, the range and the flow settings
(the same pass again finds its own). Disposable: over CAP bytes the ones not used for longest go, and a run whose folder is
gone is asked to Flow track again."""
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

import numpy as np

from pawtrack import MODELS_DIR, camera

DIR = MODELS_DIR / ".cache" / "flow"
CAP = 4 << 30  # ~4 KB a frame: about ten hours of video at 30 fps (Detect's: ~6 KB)
FLOW_KEYS = ("flow_width", "flow_cell", "flow_window", "flow_levels", "input_levels")  # the settings the field itself depends on


CPU = "-cpu"      # ends the name of a pass the processor measured: the card's field is another one (flow_field.on_card)


def name_of(video, start, end, p, cuts=()):
    """cuts (ms): they count only with input levels on, which adjust each shot by its own frames (paw-g2h1z)."""
    from pawtrack.trackers import flow_field as FF
    return _hash(video, start, end, p, cuts) + ("" if FF.on_card(p) else CPU)


def _hash(video, start, end, p, cuts=()):
    st = os.stat(video)
    key = [os.path.abspath(video), st.st_size, st.st_mtime_ns, start, end, [p[k] for k in FLOW_KEYS]]
    if p["input_levels"] != "off":
        key.append(sorted({c for c in cuts if start < c < end}))
    return hashlib.sha1(json.dumps(key).encode()).hexdigest()[:24]


class Keep:
    """Collects flow_field.track's scenes, one after the other, into one unbroken field: a scene has no flow at its first frame,
    so the pair across the cut is measured here."""

    def __init__(self, p):
        self.p, self.last, self.ok = p, None, True
        self.T, self.B, self.diffs, self.drawn, self.TH = [], [], [], [], []

    def add(self, T, B, diffs, drawn, TH, first, last):
        from pawtrack.trackers import flow_field as FF
        if len(diffs) != len(T) - 1 or (self.last and self.last[0].shape != first[0].shape):
            self.ok = False  # the picture changed its size
        if not self.ok:
            return
        B, d, w = list(B), np.nan, np.nan
        if self.last:
            B[0] = FF._fields(self.last[0], [first[0]], FF._fb(self.p), self.p["flow_cell"])[0]
            d, w = FF._changed(first[1], self.last[1]), FF._drawn(first[0], self.last[0])
        self.T += T
        self.B += B
        self.diffs += [d, *diffs]
        self.drawn += [w, *drawn]
        self.TH += [np.asarray(th, np.uint8) for th in TH]
        self.last = last


def save(name, T, B, diffs, drawn, TH, cam, media):
    """-> name, or None when it could not be written (the run is fine without it)."""
    if not len(T) or not (len(T) == len(B) == len(diffs) == len(drawn) == len(TH) == len(cam.t)):
        return None
    tmp = _tmp(name)
    try:
        tmp.mkdir(parents=True, exist_ok=True)
        np.save(tmp / "B.npy", np.asarray(B, np.float32))
        np.save(tmp / "TH.npy", np.stack(TH).astype(np.uint8))
    except OSError:  # a full disk
        shutil.rmtree(tmp, ignore_errors=True)
        return None
    return _place(name, tmp, T, diffs, drawn, cam, media)


def _tmp(name):
    return DIR / f"{name}.{os.getpid()}.tmp"


def _place(name, tmp, T, diffs, drawn, cam, media):
    """The rest of a pass beside its B and TH in tmp, then the folder under its name."""
    try:
        for k, x in (("T", np.asarray(T, np.int64)), ("diffs", np.asarray(diffs, float)), ("drawn", np.asarray(drawn, float)),
                     ("cam_m", np.asarray(cam.m, float).reshape(-1, 8)), ("cam_s", np.asarray(cam.s, float)), ("cam_d", np.asarray(cam.d, np.int64))):
            np.save(tmp / f"{k}.npy", x)
        (tmp / "media.json").write_text(json.dumps(media), encoding="utf-8")
        for f in (DIR / name).glob("looks*.npz"):   # paw-bu73p: what the picture model saw of the same frames stays with them
            f.replace(tmp / f.name)
        shutil.rmtree(DIR / name, ignore_errors=True)
        tmp.rename(DIR / name)
        _trim(name)
        return name
    except OSError:  # a full disk, a folder in use
        shutil.rmtree(tmp, ignore_errors=True)
        return name if (DIR / name / "media.json").exists() else None


class Rows:
    """A .npy file written row by row: the pass never holds them all (20 KB a frame on a tall 60 fps video)."""

    def __init__(self, path):
        self.path, self.f, self.n = path, None, 0

    def add(self, rows):
        if self.f is None:
            self.f, self.dtype, self.shape = open(self.path, "wb"), rows.dtype, rows.shape[1:]
            self._header()
        if (rows.dtype, rows.shape[1:]) != (self.dtype, self.shape):
            raise ValueError("the frame size changed inside the video")
        self.f.write(rows.tobytes())
        self.n += len(rows)

    def _header(self):   # (numpy leaves room in it for the row count to grow)
        np.lib.format.write_array_header_1_0(self.f, {"descr": np.lib.format.dtype_to_descr(self.dtype), "fortran_order": False, "shape": (self.n, *self.shape)})

    def close(self):
        if self.f:
            self.f.seek(0)
            self._header()
            self.f.close()


class Recorder:
    """Detect's part (cli._scan): push(t, img, small) every frame at SCAN_WIDTH and THUMB_W, in order; save(cam, media) at the end, after
    jobs.done(); close() either way. An extra: a disk that fills up stops it, never the pass."""

    def __init__(self, video, jobs):
        from pawtrack.trackers import flow_field as FF
        self.FF, self.jobs, self.name = FF, jobs, detect_name(video)
        self.w, self.tmp, self.ok = _defaults()["flow_width"], _tmp(self.name), True
        self.T, self.diffs, self.drawn, self.last = [], [], [], None
        self.B, self.TH, self.L = (Rows(self.tmp / f"{k}.npy") for k in ("B", "TH", "L"))
        self.flow = None
        try:
            self.tmp.mkdir(parents=True, exist_ok=True)
            self.flow = FF.make_flow(_defaults())   # Flow track's own engine (on_card)
            self.flow.sink = lambda rows: self._put(self.B, np.stack(rows))
        except (OSError, RuntimeError) as e:
            self._drop(e)

    def _put(self, to, rows):
        try:
            if self.ok:
                to.add(rows)
        except (OSError, ValueError) as e:
            self._drop(e)

    def _drop(self, e):
        print(f"pawtrack: Detect keeps no flow field: {e!r}", file=sys.stderr)
        self.ok = False

    def push(self, t, img, small):
        if not self.ok:
            return
        from pawtrack.loops import thumb
        g, th = self.FF._gray_thumb(img, self.w)
        self._put(self.TH, th.astype(np.uint8)[None])
        self._put(self.L, thumb(small).astype(np.uint8)[None])   # whole gray levels: float32 again is exact
        try:
            self.flow.push(g)
        except RuntimeError as e:   # the card's
            return self._drop(e)
        self.T.append(t)
        self.diffs.append(np.nan)
        self.drawn.append(np.nan)
        if self.last:
            self.jobs(self._pair, len(self.T) - 1, g, th, *self.last)
        self.last = g, th

    def _pair(self, i, g, th, pg, pth):
        self.diffs[i], self.drawn[i] = self.FF._changed(th, pth), self.FF._drawn(g, pg)

    def save(self, cam, media):
        try:
            if self.ok:
                self.flow.result()
        except RuntimeError as e:
            self._drop(e)
        for r in (self.B, self.TH, self.L):
            r.close()
        if self.ok and self.T and len(self.T) == len(cam.t) == self.B.n:
            _place(self.name, self.tmp, self.T, self.diffs, self.drawn, cam, media)

    def close(self):
        if self.flow and self.flow.ex:
            self.flow.ex.shutdown(cancel_futures=True)
            if hasattr(self.flow.fn, "close"):
                self.flow.fn.close()
        for r in (self.B, self.TH, self.L):
            if r.f:
                r.f.close()
        shutil.rmtree(self.tmp, ignore_errors=True)


def _defaults():
    from pawtrack.levels import LEVEL_PARAMS
    from pawtrack.registry import coerce, load as trackers
    return coerce(trackers()["flow_field"].schema(LEVEL_PARAMS), {})   # with input_levels, off for this tracker (FLOW_KEYS)


def detect_name(video):
    """The name of the pass Detect keeps: the whole video, the flow field's own settings."""
    return name_of(video, 0, None, _defaults())


def loop_thumbs(video, start, end):
    """The loop search's frames of [start, end] from Detect's pass -> ([t_ms], [thumb]) | None."""
    name = _hash(video, 0, None, _defaults())
    d = next((d for d in (DIR / name, DIR / (name + CPU)) if d.is_dir()), DIR / name)   # the same thumbs either way; asking on_card would load torch
    try:
        T = np.load(d / "T.npy")
        a, b = np.searchsorted(T, start), np.searchsorted(T, end, "right")
        L = np.load(d / "L.npy", mmap_mode="r")[a:b].astype(np.float32)
        os.utime(d)
    except (OSError, ValueError):
        return None
    return (T[a:b].tolist(), list(L)) if len(L) else None


def _trim(newest):
    dirs = sorted((d for d in DIR.iterdir() if d.is_dir() and d.name != newest), key=lambda d: d.stat().st_mtime, reverse=True)
    left = CAP - sum(f.stat().st_size for f in (DIR / newest).iterdir())
    for d in dirs:
        left -= sum(f.stat().st_size for f in d.iterdir())
        if left < 0:
            shutil.rmtree(d, ignore_errors=True)


class Field:
    """One kept pass over [start, end) ms. T / B / diffs / drawn / TH as flow_field.Prescan holds them."""

    def __init__(self, d, start, end):
        x = {f.stem: np.load(f, mmap_mode="r") for f in d.glob("*.npy")}
        T = np.asarray(x["T"])
        a, b = np.searchsorted(T, [start, end])
        self.folder = d
        self.at_cut = bool(a)  # it starts at a cut of the pass: that frame is flagged, as every cut's
        self.T, self.B = T[a:b].tolist(), np.array(x["B"][a:b])
        self.diffs, self.drawn, self.TH = x["diffs"][a:b].tolist(), x["drawn"][a:b].tolist(), np.array(x["TH"][a:b])
        m, s, k = (np.array(x[n][a:b]) for n in ("cam_m", "cam_s", "cam_d"))
        past = k >= b  # held to the end: the drawing that fills them is past it
        m[past], s[past] = 0, np.nan
        self.cam_rows = m, s, np.where((k >= 0) & ~past, k - a, -1)
        self.media = json.loads((d / "media.json").read_text(encoding="utf-8"))
        os.utime(d)  # used now

    def camera(self, cuts):
        """The camera detector as a pass reset at `cuts` (ms) and at the start leaves it."""
        cam = camera.CameraDetector()
        cam.t = self.T
        cam.m, cam.s, cam.d = self.cam_rows
        return cam.recut([self.T[0], *cuts]) if self.T else cam


def load(name, start, end):
    """-> Field | None (gone, or damaged)."""
    d = DIR / Path(str(name)).name
    try:
        return Field(d, start, end)
    except (OSError, ValueError, KeyError):
        return None
