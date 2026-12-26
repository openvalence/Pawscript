"""Camera motion before tracking (CPU, < 1 ms/frame): per consecutive frame pair at the cut detector's 160 px gray, a
global similarity (translation of the frame center + scale) from Shi-Tomasi corners, pyramidal LK and a RANSAC
partial-affine fit (inlier share = confidence), plus the median motion of the border ring and of the center (central
half x half); with too few corners (flat animation backgrounds) phase correlation gives the translation (whole frame,
and the center crop) alone, its response = confidence.

Held frames (animation on twos / threes, or a static shot): a frame whose 99th-percentile gray difference to the last
new drawing is under HELD is not estimated; the next new drawing is compared with that drawing and the motion is spread
evenly over the frames in between, so 0, 0, x stays a steady x / 3 per frame (and a slow pan is measured over a longer,
more precise baseline). The cut detector's frames reset it (cut()).

The still test (still_share()): each new drawing is also compared with the drawing BASE_MS back, on corners of the
border ring alone. Corners that stayed within STILL_PX over that long are background behind a camera that did not move:
no pan, zoom or shake at its threshold leaves them there. An oscillation of the path without net motion counts only
where that evidence is missing (bodies that fill the ring bend the path with nothing behind them moving).

Two natures (classify()): over a centered NET_MS window (a few stroke periods), the NET displacement (mean velocity, frame
sizes / s; log scale / s for zoom) against the OSCILLATION about it (RMS of the camera path minus its moving average,
frame sizes):
  progressive  net >= its threshold: zoom (radial: scale), orbit (the border streams past while the center stays put:
               a turntable around the action), pan (border and center agree; a tilt is a pan 'up' / 'down'). A
               progressive segment that also bobs carries recip_amp.
  reciprocal   no net motion, oscillation >= OSC and periodic (velocity autocorrelation peak >= PERIODIC between 0.2
               and 2.5 s): the camera rides the stroke. Its path IS a stroke signal. Never splits a scene.
  handheld     no net motion, oscillation >= OSC, not periodic.
  An oscillating run (reciprocal or handheld) whose frames mostly carry a still share >= STILL_MIN is static.
  static       neither.
A moving kind holds while its measure stays above EXIT x its threshold (hysteresis); runs shorter than MIN_MS merge into
a neighbor. Segments {t0, t1, kind, dir?, amount, recip_amp?}:
  pan / orbit  dir = where the CAMERA goes (content moving left = 'right'), amount = net travel in frame sizes
               (orbit: of the border)
  zoom         dir 'in' | 'out', amount = scale factor over the segment (end / start, > 1 = in)
  reciprocal   dir 'vertical' | 'horizontal' (main axis of the bob), amount = oscillation RMS (frame sizes)
  handheld     amount = oscillation RMS (frame sizes)
  static       amount = mean net speed (frame sizes / s)
Thresholds: tuned on the gold set against the CoTracker grids' camera and the reference scripts (eval/camera_eval.py).
"""
import math
import os
import pickle
import subprocess
import sys
import threading
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress

import cv2
import numpy as np

from pawtrack.scenes import SCAN_WIDTH

HELD = 4.0        # gray levels, 99th pct |diff| (loops.held_from_diffs' floor): below = the same drawing
NET_MS = 1000     # window for net motion and oscillation (a few stroke periods)
PAN = 0.06        # net speed, frame sizes / s
ZOOM = 0.08       # net zoom, log scale / s
ORBIT = 0.4       # orbit: center speed < ORBIT x border speed
OSC = 0.008       # oscillation RMS, frame sizes (border ring path)
PERIODIC = 0.3    # velocity autocorrelation peak that makes an oscillation reciprocal
EXIT = 0.6        # hysteresis: a moving kind holds above EXIT x its threshold
MIN_MS = 400      # shortest segment
MIN_CONF = 0.25   # estimates below count as no motion
BASE_MS = 500     # the still test's baseline: a drawing against the one this far back
STILL_PX = 0.3    # px at SCAN_WIDTH: a corner that moved less over BASE_MS did not move
STILL_MIN = 0.2   # share of the border ring's corners that did not move: the background is still, the camera with it
KINDS = ("static", "reciprocal", "pan", "zoom", "orbit", "handheld")
PROGRESSIVE = ("pan", "zoom", "orbit", "handheld")  # the camera travels (handheld too: the shot is not steady); pipeline.cam_detrend keeps a copy


class Jobs:
    """Measurements of frames that do not wait for each other, while the caller reads the next frame: jobs(put, fn, *args) is
    put(fn(*args)), the put in the caller, by done() at the latest. At most 4 sends a thread wait. A failure is raised in the caller.
    procs: that many processes of their own do the work (paw-t703y), BATCH calls a send: the fits' small numpy steps hold the GIL, which
    made the cut detector five times slower. fn: a module's function. A process that does not start, or dies, is replaced by its thread."""
    BATCH = 64

    def __init__(self, procs=0):
        from pawtrack.groups import default_threads
        n = procs or default_threads()
        self.ex, self.cap, self.q = ThreadPoolExecutor(n), 4 * n, deque()
        self.send, self.size, self.buf = self._away if procs else _run, self.BATCH if procs else 1, []
        self.own, self.ps, self.over = threading.local(), [], False

    def __call__(self, put, fn, *args):
        self.buf.append((put, (fn, args)))
        if len(self.buf) >= self.size:
            self._flush()
            while len(self.q) > self.cap:
                self._take()

    def _flush(self):
        if self.buf:
            puts, calls = zip(*self.buf)
            self.q.append((puts, self.ex.submit(self.send, calls)))
            self.buf = []

    def _take(self):
        puts, f = self.q.popleft()
        for put, r in zip(puts, f.result()):
            put(r)

    def _away(self, calls):
        """On a thread: the calls in the thread's own process."""
        try:
            if not hasattr(self.own, "p"):
                self.own.p = None
                self.own.p = _worker()
                self.ps.append(self.own.p)
            if self.own.p:
                pickle.dump(calls, self.own.p.stdin, 5)
                self.own.p.stdin.flush()
                return pickle.load(self.own.p.stdout)
        except (OSError, EOFError, pickle.UnpicklingError) as e:
            self.own.p = None
            if not self.over:
                print(f"pawtrack: a process for the camera's fits is gone, its thread goes on: {e!r}", file=sys.stderr)
        return [] if self.over else _run(calls)

    def done(self):
        self._flush()
        while self.q:
            self._take()

    def close(self):
        self.over = True
        self.ex.shutdown(wait=False, cancel_futures=True)
        for p in list(self.ps):
            p.kill()   # (it only computes: nothing to save)
        self.ex.shutdown()
        for p in self.ps:   # one that a thread had just started too
            p.kill()
            with suppress(OSError):
                p.stdin.close()
            p.stdout.close()
            p.wait()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def _run(calls):
    return [fn(*args) for fn, args in calls]


def _now(put, fn, *args):
    put(fn(*args))


def _worker():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    env = {**os.environ, "PYTHONPATH": root + os.pathsep + os.environ.get("PYTHONPATH", ""), "OPENBLAS_NUM_THREADS": "1"}
    return subprocess.Popen([sys.executable, "-c", "from pawtrack.camera import work; work()"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            env=env, cwd=root, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def work():
    """A process of Jobs: lists of calls in, lists of results out, until the pipe ends (the tracker closed it, or is gone)."""
    out = os.fdopen(os.dup(1), "wb")   # stray prints go to stderr, as in cli.main
    os.dup2(2, 1)
    cv2.setNumThreads(1)
    with suppress(EOFError, OSError):
        while True:
            pickle.dump(_run(pickle.load(sys.stdin.buffer)), out, 5)
            out.flush()


def pct8(x, q):
    """np.percentile(x, q) of a uint8 picture, the same number, from its histogram (about 8 times faster on a 160 px frame)."""
    c = np.cumsum(cv2.calcHist([x], [0], None, [256], [0, 256]).ravel().astype(np.int64))
    at = (x.size - 1) * (q / 100)
    lo = int(at)
    a, b = (int(v) for v in np.searchsorted(c, (lo + 1, min(lo + 2, x.size))))
    f = at - lo
    return b - (b - a) * (1 - f) if f >= 0.5 else a + (b - a) * f


HELD_PCT = 99.9  # points.HELD_PCT (the points runs' held_input): the thumbs' 64 px p99 sits in codec noise for a part under ~1 % of the frame


def _changed(th, pth):
    """A pair's change on the thumbs: loops.held_frames'."""
    return float(np.percentile(np.abs(np.asarray(th, np.float32) - np.asarray(pth, np.float32)), 99))


def _drawn(g, pg):
    """A pair's change on the flow picture (grays at the flow width), HELD_PCT percentile: the held retime's (paw-u02c)."""
    return pct8(cv2.absdiff(g, pg), HELD_PCT)


def pair(g, th, pg, pth):
    return _changed(th, pth), _drawn(g, pg)


def _gray(img):
    if img.shape[1] > SCAN_WIDTH:
        img = cv2.resize(img, (SCAN_WIDTH, max(2, img.shape[0] * SCAN_WIDTH // img.shape[1])), interpolation=cv2.INTER_AREA)
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img


def estimate(a, b, pa=None):
    """Gray uint8 frames a -> b: [dx, dy] px of the frame center (content motion), log scale (> 0 = content grows),
    confidence 0..1 (inlier share of one global similarity), then the median motion [bx, by] of the border ring (outside
    the central half x half) and [cx, cy] of the center (NaN with < 4 points there). pa = a's corners
    (goodFeaturesToTrack), computed when None."""
    h, w = a.shape
    if pa is None:
        pa = cv2.goodFeaturesToTrack(a, 200, 0.01, 4, blockSize=5)
    if pa is not None and len(pa) >= 12:
        pb, st, _ = cv2.calcOpticalFlowPyrLK(a, b, pa, None, winSize=(15, 15), maxLevel=3)
        ok = st.ravel() == 1
        if ok.sum() >= 12:
            M, inl = cv2.estimateAffinePartial2D(pa[ok], pb[ok], method=cv2.RANSAC, ransacReprojThreshold=1.0)
            if M is not None and inl.sum() >= 8:
                c = np.array([w / 2, h / 2])
                d = M[:, :2] @ c + M[:, 2] - c
                p0, p1 = pa[ok].reshape(-1, 2), pb[ok].reshape(-1, 2)
                mid = (np.abs(p0[:, 0] - w / 2) < w / 4) & (np.abs(p0[:, 1] - h / 2) < h / 4)
                med = lambda s: np.median(p1[s] - p0[s], 0) if s.sum() >= 4 else np.full(2, np.nan)
                return [float(d[0]), float(d[1]), math.log(max(1e-6, math.hypot(M[0, 0], M[1, 0]))),
                        float(inl.sum()) / len(pa), *med(~mid), *med(mid)]
    (dx, dy), r = cv2.phaseCorrelate(a.astype(np.float32), b.astype(np.float32), _hann(a.shape))
    ca, cb = a[h // 4:h - h // 4, w // 4:w - w // 4], b[h // 4:h - h // 4, w // 4:w - w // 4]
    (cx, cy), _ = cv2.phaseCorrelate(ca.astype(np.float32), cb.astype(np.float32), _hann(ca.shape))
    return [float(dx), float(dy), 0.0, float(r), float(dx), float(dy), float(cx), float(cy)]


def ring_corners(g):
    """Corners of gray g's border ring (outside the central half x half)."""
    h, w = g.shape
    m = np.full((h, w), 255, np.uint8)
    m[h // 4:h - h // 4, w // 4:w - w // 4] = 0
    return cv2.goodFeaturesToTrack(g, 100, 0.01, 4, blockSize=5, mask=m)


def still_share(a, b, pa):
    """Gray uint8 frames a -> b, a's ring corners pa: the share of them that stayed within STILL_PX (NaN with < 8)."""
    if pa is None or len(pa) < 8:
        return math.nan
    pb, st, _ = cv2.calcOpticalFlowPyrLK(a, b, pa, None, winSize=(15, 15), maxLevel=3)
    d = (pb - pa).reshape(-1, 2)[st.ravel() == 1]
    return float((np.hypot(d[:, 0], d[:, 1]) < STILL_PX).sum()) / len(pa)


def fit(ref, g, key=None):
    """The motion ref -> g (estimate) and the still share since the drawing `key` (NaN without one)."""
    return estimate(ref, g), math.nan if key is None else still_share(key, g, ring_corners(key))


_HANN = {}


def _hann(shape):
    if shape not in _HANN:
        _HANN[shape] = cv2.createHanningWindow(shape[::-1], cv2.CV_32F)
    return _HANN[shape]


class CameraDetector:
    """Call once per frame, in order (cut() at each hard cut); then segments(t0, t1) per scene. jobs (Jobs): the fits run there,
    so the rows are whole after its done(). twin: a CameraDetector given each of the same gray frames just before this one, with
    other cuts: where both compare the same drawings its fit is taken, by settle() after done()."""

    def __init__(self, jobs=None, twin=None):
        self.jobs, self.twin, self.fit, self.same = jobs or _now, twin, None, []
        self.t, self.m = [], []  # m: per frame [dx / w, dy / h, log scale, conf, bx / w, by / h, cx / w, cy / h] (estimate())
        self.s = []  # per frame still share (still_share(); NaN = not measured)
        self.d = []  # per frame the index of the drawing whose estimate it has (its own, or the next new one after a hold); -1 = none
        self.back = []  # the drawings since the one BASE_MS back, oldest first: (t, gray)
        self.ref = None
        self.pend = 0

    def cut(self):
        self.ref = None

    def __call__(self, t_ms, img):
        g = _gray(img)
        self.t.append(t_ms)
        self.m.append([0.0] * 8)
        self.s.append(math.nan)
        self.d.append(-1)
        if self.ref is None or self.ref.shape != g.shape:
            self.ref, self.pend = g, 0
            self.back = [(t_ms, g)]
            return
        self.pend += 1
        if pct8(cv2.absdiff(g, self.ref), 99) < HELD:
            return  # held: filled in when the drawing changes
        while len(self.back) > 1 and t_ms - self.back[1][0] >= BASE_MS:
            self.back.pop(0)
        (t0, key), i, j = self.back[0], len(self.m) - self.pend, len(self.m)
        self.fit = [self.ref, g, key if t_ms - t0 >= BASE_MS else None]
        if self.twin and self.twin.fit and all(a is b for a, b in zip(self.fit, self.twin.fit)):
            self.same.append((i, j))
        else:
            self.jobs(lambda r: self._put(*r, *g.shape, i, j), fit, *self.fit)
        self.back.append((t_ms, g))
        self.ref, self.pend = g, 0

    def _put(self, e, share, h, w, i, j):
        """fit()'s result into the rows of the frames i .. j - 1."""
        n = j - i
        row = [e[0] / w / n, e[1] / h / n, e[2] / n, e[3], e[4] / w / n, e[5] / h / n, e[6] / w / n, e[7] / h / n]
        for k in range(i, j):
            self.m[k], self.s[k], self.d[k] = row, share, j - 1

    def settle(self):
        for i, j in self.same:
            self.m[i:j], self.s[i:j], self.d[i:j] = [self.twin.m[j - 1]] * (j - i), [self.twin.s[j - 1]] * (j - i), [j - 1] * (j - i)

    def recut(self, cuts):
        """A pass that was never reset, as one reset at the first frame at or after each of `cuts` (ms) leaves it (paw-h7tw7) ->
        a CameraDetector with those rows. A reset forgets the drawing before it: its frame has no motion, the held frames
        before it are never filled, those after it share their drawing's motion among themselves, and nothing is BASE_MS back yet."""
        t, d = np.asarray(self.t, float), np.asarray(self.d, int)
        m, s = np.array(self.m, float).reshape(-1, 8), np.array(self.s, float)
        for c in sorted({int(np.searchsorted(t, x)) for x in cuts} - {len(t)}):
            e, r = d[c], c
            while e >= 0 and r > 0 and d[r - 1] == e:
                r -= 1
            if e > c:
                m[c + 1:e + 1, [0, 1, 2, 4, 5, 6, 7]] *= (e - r + 1) / (e - c)
            m[r:c + 1], s[r:c + 1] = 0, math.nan
            w = np.arange(c + 1, np.searchsorted(t, t[c] + BASE_MS))
            s[w[t[d[w]] - t[c] < BASE_MS]] = math.nan
        out = CameraDetector()
        out.t, out.m, out.s, out.d = self.t, m, s, d
        return out

    def motion(self, t0=-math.inf, t1=math.inf):
        """-> (t (n,), m (n, 8)) of the frames in [t0, t1)."""
        t = np.asarray(self.t, float)
        sel = (t >= t0) & (t < t1)
        return t[sel], np.asarray(self.m, float).reshape(-1, 8)[sel]

    def still(self, t0=-math.inf, t1=math.inf):
        """-> the still share (n,) of the frames in [t0, t1)."""
        t = np.asarray(self.t, float)
        return np.asarray(self.s, float)[(t >= t0) & (t < t1)]

    def segments(self, t0, t1):
        t, m = self.motion(t0, t1)
        return classify(t, m, t1, self.still(t0, t1))


def _smooth(x, k):
    if k <= 1 or len(x) < 2:
        return x.copy()
    pad = np.pad(x, (k // 2, k - 1 - k // 2), mode="edge")
    return np.convolve(pad, np.ones(k) / k, mode="valid")


def measures(t, m):
    """Per frame, over the NET_MS window: net velocity vx, vy (frame sizes / s) and speed, zoom rate z (log / s), border
    and center speed, osc (frame sizes), plus dt (s), the per-second velocity v (n, 2) and the camera path."""
    n = len(t)
    dt = float(np.median(np.diff(t))) / 1000 if n > 1 else 1 / 30
    dt = dt if dt > 0 else 1 / 30
    k = max(1, int(round(NET_MS / 1000 / dt)))
    ok = m[:, 3] >= MIN_CONF
    g = np.where(ok[:, None], m[:, :3], 0.0)
    b = np.where(ok[:, None] & np.isfinite(m[:, 4:6]), m[:, 4:6], g[:, :2])
    c = np.where(ok[:, None] & np.isfinite(m[:, 6:8]), m[:, 6:8], g[:, :2])
    sm = lambda x: np.stack([_smooth(x[:, j], k) for j in range(x.shape[1])], 1) / dt
    vs, bs, cs = sm(g), sm(b), sm(c)
    path = np.cumsum(b, 0)  # the camera path: the border ring's (background, more often than the center)
    trend = np.stack([_smooth(path[:, j], k) for j in range(2)], 1)
    osc = np.sqrt(_smooth(((path - trend) ** 2).sum(1), k))
    return {"vx": vs[:, 0], "vy": vs[:, 1], "z": vs[:, 2], "speed": np.hypot(vs[:, 0], vs[:, 1]),
            "border": np.hypot(bs[:, 0], bs[:, 1]), "center": np.hypot(cs[:, 0], cs[:, 1]), "bx": bs[:, 0], "by": bs[:, 1],
            "osc": osc, "dt": dt, "v": b / dt, "path": path}


def periodic(v, dt):
    """Velocity (n, 2) -> peak of its normalized autocorrelation (on the main axis) between 0.2 and 2.5 s lag."""
    if len(v) < 8:
        return 0.0
    c = v - v.mean(0)
    u = np.linalg.eigh(c.T @ c)[1][:, -1]
    x = c @ u
    if not x.any():
        return 0.0
    ac = np.correlate(x, x, "full")[len(x) - 1:] / (x @ x)
    lo, hi = max(1, int(0.2 / dt)), min(len(x) - 1, int(2.5 / dt))
    return float(ac[lo:hi + 1].max()) if hi >= lo else 0.0


I = {k: i for i, k in enumerate(KINDS)}


def labels(t, m, still=None):
    """Per-frame kind (index into KINDS) with hysteresis and min durations; still: the frames' still share
    (CameraDetector.still), None = not measured; -> (labels, measures | None)."""
    n = len(t)
    if n == 0:
        return np.zeros(0, int), None
    q = measures(t, m)
    if t[-1] - t[0] < NET_MS:  # shorter than the window: too little to tell a camera move from noise
        return np.zeros(n, int), q
    mov = np.maximum(q["speed"], q["border"]) / PAN
    orbit = (q["center"] < ORBIT * q["border"]) & (q["border"] >= EXIT * PAN)
    val = {I["zoom"]: np.abs(q["z"]) / ZOOM, I["orbit"]: np.where(orbit, q["border"] / PAN, 0.0),
           I["pan"]: np.where(orbit, 0.0, mov), I["handheld"]: q["osc"] / OSC}
    order = (I["zoom"], I["orbit"], I["pan"], I["handheld"])
    lab, cur = np.zeros(n, int), 0
    for i in range(n):
        if cur and val[cur][i] >= EXIT:
            lab[i] = cur
            continue
        cur = next((k for k in order if val[k][i] >= 1.0), 0)
        lab[i] = cur
    min_n = max(1, int(round(MIN_MS / 1000 / q["dt"])))
    while True:  # merge the shortest too-short run into its longer neighbor
        runs = _runs(lab)
        short = [r for r in runs if r[2] - r[1] < min_n]
        if not short or len(runs) == 1:
            break
        k, a, b = min(short, key=lambda r: r[2] - r[1])
        i = runs.index((k, a, b))
        nb = [runs[j] for j in (i - 1, i + 1) if 0 <= j < len(runs)]
        lab[a:b] = max(nb, key=lambda r: r[2] - r[1])[0]
    for k, a, b in _runs(lab):  # an oscillation without net motion: periodic = reciprocal, else handheld
        if k != I["handheld"]:
            continue
        if still is not None and np.mean(np.nan_to_num(still[a:b]) >= STILL_MIN) >= 0.5:
            lab[a:b] = I["static"]  # the background behind it did not move
        elif periodic(q["v"][a:b], q["dt"]) >= PERIODIC:
            lab[a:b] = I["reciprocal"]
    return lab, q


def _runs(lab):
    out, a = [], 0
    for i in range(1, len(lab) + 1):
        if i == len(lab) or lab[i] != lab[a]:
            out.append((int(lab[a]), a, i))
            a = i
    return out


def classify(t, m, t_end=None, still=None):
    """Frames t (ms), motion m (n, 8), still as in labels() -> segments [{t0, t1, kind, dir?, amount, recip_amp?}]
    tiling [t[0], t_end)."""
    lab, q = labels(t, m, still)
    if q is None:
        return []
    t_end = t_end if t_end is not None else t[-1] + 1000 * q["dt"]
    out, dt = [], q["dt"]
    for k, a, b in _runs(lab):
        kind = KINDS[k]
        s = {"t0": int(t[a]), "t1": int(t[b]) if b < len(t) else int(t_end), "kind": kind}
        osc = round(float(np.sqrt(np.mean(q["osc"][a:b] ** 2))), 4)
        if kind in ("pan", "orbit"):
            vx, vy = (q["bx"], q["by"]) if kind == "orbit" else (q["vx"], q["vy"])
            dx, dy = vx[a:b].sum() * dt, vy[a:b].sum() * dt
            s["dir"] = ("right" if dx < 0 else "left") if abs(dx) >= abs(dy) else ("up" if dy > 0 else "down")
            s["amount"] = round(math.hypot(dx, dy), 3)
        elif kind == "zoom":
            z = q["z"][a:b].sum() * dt
            s["dir"], s["amount"] = ("in" if z > 0 else "out"), round(math.exp(z), 3)
        elif kind == "reciprocal":
            sd = q["path"][a:b].std(0)
            s["dir"], s["amount"] = ("vertical" if sd[1] > sd[0] else "horizontal"), osc
        elif kind == "handheld":
            s["amount"] = osc
        else:
            s["amount"] = round(float(q["speed"][a:b].mean()), 3)
        if kind in ("pan", "zoom", "orbit") and osc >= OSC:
            s["recip_amp"] = osc
        out.append(s)
    return out
