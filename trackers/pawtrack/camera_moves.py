"""Camera moves inside a shot (paw-it09; the camdet probe's candidate C1, experiments/camdet/RESULTS.md): ranges with the
right start and end, each a Camera move (paw-nb8tg: one kind; Detect never proposes a Turntable).

Per new drawing at WIDTH px gray (held frames, the same drawing again, are skipped: animation on twos / threes):
  pair  a GRID of points tracked from the last drawing by pyramidal LK (forward only), one robust similarity fit
        (groups.robust_sim) -> [dx / w, dy / h, log scale, rotation, inlier share]; a drawing's motion is spread over at most
        SPREAD frames (a longer hold was still, so a still shot before a pan does not read as moving from its start)
  long  the same against the drawing LB_MS back: where the motion is small, its fit replaces the pair fits (sub-pixel
        wobble averages out over the longer baseline instead of adding up)
  gate  each fit counts only when few points stayed still (<= STILL_MAX: a still background means a still camera) and the
        grid's blocks agree with the fit (>= COV_MIN of the blocks it moves: one body moving is not the camera)
Ranges: the gated velocity, median + box smoothed over W_MS, scored against PAN (frame sizes / s) / ZOOM (log / s) / ROT
(rad / s); a range opens at 1 and holds above EXIT (hysteresis), ranges closer than MERGE_MS join, each edge then moves to
where a WS_MS speed first / last reaches half the range's median. A range is kept when it lasts MIN_MS, travels TRAVEL
(frame sizes, log scale or rad) and goes one way: its net travel is at least DIRECT x the path it moved (paw-ndd9: a POV
shot's bob passed the gate and its half-strokes joined into one 56 s tilt over three tilts the owner marked by hand;
back and forth is a bob or a shake, not a camera move), and its net travel reaches TRAVEL in one of pan (frame sizes), zoom (log
scale) or roll (rad). No direction (paw-ibye) and no kind beyond 'move' (paw-nb8tg).
Synthetic regression: tests/test_camera_moves.py (every move within 67 ms, no range on wobble, strokes, jitter)."""
import math

import cv2
import numpy as np

from pawtrack.camera import _now
from pawtrack.groups import robust_sim

WIDTH = 160           # px; the frames it reads: Detect's own 160 px scan frames (the probe read 320: the same synthetic results)
GRID = (16, 8)        # points across, down (NB x NB blocks of 4 x 2)
HELD = 4.0            # gray levels: a frame with under 1 % of its pixels this far from the last drawing is that drawing
LB_MS = 333           # the long baseline
SPREAD = 4            # frames a drawing's motion is spread over, at most
STILL_PAIR, STILL_LONG = 0.25, 0.4   # px at 320: a point that moved less stayed still (pair, long)
AGREE = 0.5           # px at 320: a block agrees with the fit within max(AGREE, 0.3 x its predicted motion)
NB = 4                # blocks per side
LK = dict(winSize=(11, 11), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 10, 0.03), minEigThreshold=5e-4)
FIT_ITERS = 3         # robust_sim's reweighting rounds (6 there: the same synthetic results, half the time)
LONG_EVERY_MS = 50    # the long fit at most this often (every other frame at 30 fps; each drawing on twos)
MIN_INL, LONG_INL, LONG_MAX = 0.3, 0.6, 0.05
STILL_MAX, COV_MIN = 0.2, 0.3
W_MS, WS_MS, MERGE_MS, MIN_MS = 500, 130, 300, 500
PAN, ZOOM, ROT, EXIT = 0.05, 0.08, 0.08, 0.5
TRAVEL = 0.06
DIRECT = 0.5          # net travel / path under this: the range went back and forth (a bob, a shake), not a move


def grid(h, w):
    nx, ny = GRID
    xs, ys = (np.arange(nx) + 0.5) * w / nx, (np.arange(ny) + 0.5) * h / ny
    return np.stack(np.meshgrid(xs, ys), -1).reshape(-1, 1, 2).astype(np.float32)


class MoveDetector:
    """Call once per frame, in order (cut() at each hard cut), with a gray frame about WIDTH px wide; then ranges(t0, t1).
    jobs (camera.Jobs): the fits run there, so the rows are whole after its done()."""

    def __init__(self, jobs=None):
        self.jobs = jobs or _now
        self.t, self.pf, self.ps, self.pc, self.lf, self.ls, self.lc, self.ldt = [], [], [], [], [], [], [], []
        self.ref = None
        self.p0 = None

    def cut(self):
        self.ref = None

    def _setup(self, g):
        h, w = g.shape
        self.size, self.p0 = (h, w), grid(h, w)
        P = self.p0.reshape(-1, 2).astype(float)
        self.P0, self.Z = P, (P[:, 0] + 1j * P[:, 1]) / h
        blk = np.minimum((P[:, 1] / h * NB).astype(int), NB - 1) * NB + np.minimum((P[:, 0] / w * NB).astype(int), NB - 1)
        ix = [np.nonzero(blk == b)[0] for b in range(NB * NB)]
        m = max(len(x) for x in ix)
        self.bix = np.asarray([np.pad(x, (0, m - len(x)), constant_values=len(P)) for x in ix])  # (blocks, m); len(P) = a NaN row
        self.k = w / 320.0  # px thresholds scale with the width

    def __call__(self, t_ms, gray, small=None):
        """small: the same frame smaller (Detect's 160 px scan gray): the held test reads it (cheaper, less noise)."""
        g = gray if gray.ndim == 2 else cv2.cvtColor(gray, cv2.COLOR_BGR2GRAY)
        h = g if small is None else small
        if self.p0 is None or g.shape != self.size:
            getattr(self.jobs, "done", lambda: None)()  # the fits still waiting read the old size's grid
            self._setup(g)
            self.ref = None
        self.t.append(t_ms)
        for a in (self.pf, self.lf):
            a.append(None)
        for a in (self.ps, self.pc, self.ls, self.lc):
            a.append(math.nan)
        self.ldt.append(0.0)
        if self.ref is None:
            self.ref, self.img, self.pend, self.back, self.last_long = h, g, 0, [], -math.inf
            self.back.append((t_ms, self.img))
            return
        self.pend += 1
        if np.count_nonzero(cv2.absdiff(h, self.ref) >= HELD) < 0.01 * h.size:
            return  # held: its share of the next drawing's motion is filled in then
        img, n = g, len(self.t)
        pe, sp = self.pend, min(self.pend, SPREAD)
        for j in range(n - pe, n - sp):
            self.ps[j] = 1.0  # the hold before the spread: still
        self.jobs(self._pair, self.img, img, n, sp)
        while len(self.back) > 1 and t_ms - self.back[1][0] >= LB_MS:
            self.back.pop(0)
        if t_ms - self.back[0][0] >= LB_MS and t_ms - self.last_long >= LONG_EVERY_MS:
            self.last_long = t_ms
            self.jobs(self._long, self.back[0][1], img, n - 1, t_ms - self.back[0][0])
        self.back.append((t_ms, img))
        self.ref, self.img, self.pend = h, img, 0

    def _pair(self, a, b, n, sp):
        """The motion since the last drawing, spread over the sp frames before n."""
        m = self._measure(a, b, STILL_PAIR)
        if m is not None:
            row = [x / sp for x in m[0][:4]] + [m[0][4]]
            for j in range(n - sp, n):
                self.pf[j], self.ps[j], self.pc[j] = row, m[1], m[2]

    def _long(self, a, b, j, dt):
        m = self._measure(a, b, STILL_LONG)
        if m is not None:
            self.lf[j], self.ls[j], self.lc[j], self.ldt[j] = m[0], m[1], m[2], dt

    def _measure(self, a, b, still_px):
        """Gray a -> b: (fit [dx / w, dy / h, log scale, rot, inlier share], still share, block coverage) or None."""
        p1, st, _ = cv2.calcOpticalFlowPyrLK(a, b, self.p0, None, **LK)
        if p1 is None:
            return None
        ok = st.ravel() == 1
        if ok.sum() < 8:
            return None
        h, w = self.size
        d = (p1 - self.p0).reshape(-1, 2).astype(float)
        mag = np.hypot(d[ok, 0], d[ok, 1])
        still = float((mag < still_px * self.k).mean())
        R = self.Z[ok]
        A, B, inl = robust_sim(R, R + (d[ok, 0] + 1j * d[ok, 1]) / h, np.ones(int(ok.sum())), iters=FIT_ITERS)
        c = complex(w / 2, h / 2) / h
        dc = A * c + B - c
        fit = [dc.real * h / w, dc.imag, float(np.log(max(abs(A), 1e-6))), float(np.angle(A)), float(inl.mean())]
        pred = (A * self.Z + B - self.Z) * h  # px
        X = np.full((len(d) + 1, 4), np.nan)
        X[:-1][ok] = np.stack([pred.real, pred.imag, d[:, 0], d[:, 1]], 1)[ok]
        Bk = np.sort(X[self.bix], axis=1)  # (blocks, m, 4): each block's points, its NaN (lost) last
        cnt = np.isfinite(Bk[:, :, 0]).sum(1)
        lo, hi = np.maximum(cnt - 1, 0) // 2, cnt // 2
        at = lambda i: np.take_along_axis(Bk, np.broadcast_to(i[:, None, None], (len(i), 1, 4)), 1)[:, 0]
        med = (at(lo) + at(np.minimum(hi, Bk.shape[1] - 1))) / 2  # per block: median of its found points
        pm, md = med[:, 0] + 1j * med[:, 1], med[:, 2] + 1j * med[:, 3]
        tol = AGREE * self.k
        mov = (cnt >= 4) & (np.abs(pm) >= tol)
        agree = mov & (np.abs(md - pm) < np.maximum(tol, 0.3 * np.abs(pm)))
        return fit, still, (agree.sum() / mov.sum() if mov.sum() >= 3 else math.nan)

    def ranges(self, t0, t1):
        """Camera moves of the frames in [t0, t1) -> [{t0, t1, kind: 'move'}]."""
        t = np.asarray(self.t, float)
        i, j = int(np.searchsorted(t, t0)), int(np.searchsorted(t, t1))
        if j - i < 3:
            return []
        rows = lambda a, k: np.asarray([r if r is not None else [0.0] * 4 + [math.nan] if k == "p" else [math.nan] * 5
                                        for r in a[i:j]], float)
        f = lambda a: np.asarray(a[i:j], float)
        return detect(t[i:j], rows(self.pf, "p"), f(self.ps), f(self.pc), rows(self.lf, "l"), f(self.ls), f(self.lc), f(self.ldt), t1)


def _box(x, k):
    if k <= 1:
        return x.copy()
    pad = np.pad(x, ((k // 2, k - 1 - k // 2), (0, 0)), mode="edge")
    c = np.cumsum(np.vstack([np.zeros((1, x.shape[1])), pad]), 0)
    return (c[k:] - c[:-k]) / k


def _med(x, k):
    if k <= 1:
        return x.copy()
    from scipy.ndimage import median_filter
    return median_filter(x, size=(k, 1), mode="nearest")


def signals(t, pf, ps, pc, lf, ls, lc, ldt):
    """Per frame: velocity (n, 4) per second, still share and block coverage; the long fit where it is valid and small."""
    n = len(t)
    dt = float(np.median(np.diff(t))) / 1000 if n > 1 else 1 / 30
    dt = dt if dt > 0 else 1 / 30
    ok = np.isfinite(pf[:, :4]).all(1) & (np.nan_to_num(pf[:, 4]) >= MIN_INL)
    v = np.where(ok[:, None], np.nan_to_num(pf[:, :4]), 0.0) / dt
    st, cv = np.nan_to_num(ps, nan=1.0), np.nan_to_num(pc, nan=0.0)
    kk = max(1, int(round(LB_MS / 1000 / dt)))
    cum = np.vstack([np.zeros((1, 4)), np.cumsum(v * dt, 0)])
    idx = np.arange(n)
    disp = cum[idx + 1] - cum[np.maximum(idx + 1 - kk, 0)]
    good = (np.isfinite(lf[:, :4]).all(1) & (ldt > 0) & (np.nan_to_num(lf[:, 4]) >= LONG_INL)
            & (np.hypot(disp[:, 0], disp[:, 1]) < LONG_MAX))
    if good.sum() >= 2:
        tc = t[good] - ldt[good] / 2
        vl = lf[good, :4] / (ldt[good, None] / 1000)
        jj = np.searchsorted(tc, t)
        near = np.zeros(n, bool)
        for c in (jj - 1, jj):
            near |= np.abs(tc[np.clip(c, 0, len(tc) - 1)] - t) <= 60
        vi = np.stack([np.interp(t, tc, vl[:, q]) for q in range(4)], 1)
        v, st, cv = v.copy(), st.copy(), cv.copy()
        v[near] = vi[near]
        st[near] = np.interp(t, tc, np.nan_to_num(ls[good], nan=1.0))[near]
        cv[near] = np.interp(t, tc, np.nan_to_num(lc[good], nan=0.0))[near]
    return v, dt, st, cv


def _score(v):
    return np.maximum.reduce([np.hypot(v[:, 0], v[:, 1]) / PAN, np.abs(v[:, 2]) / ZOOM, np.abs(v[:, 3]) / ROT])


def detect(t, pf, ps, pc, lf, ls, lc, ldt, t_end):
    """One shot's per-frame measures (MoveDetector's rows) -> its camera moves (MoveDetector.ranges)."""
    n = len(t)
    if n < 3 or t[-1] - t[0] < MIN_MS:
        return []
    v, dt, st, cv = signals(t, pf, ps, pc, lf, ls, lc, ldt)
    k = max(1, int(round(W_MS / 1000 / dt)))
    v = v * ((st <= STILL_MAX) & (cv >= COV_MIN))[:, None]
    s = _score(_box(_med(v, max(1, k // 2) | 1), k))
    runs, cur, lo = [], False, 0
    for i in range(n + 1):
        on = i < n and s[i] >= (EXIT if cur else 1.0)
        if on and not cur:
            lo = i
            while lo > 0 and s[lo - 1] >= EXIT:
                lo -= 1
        elif cur and not on:
            if runs and t[min(lo, n - 1)] - t[min(runs[-1][1], n - 1)] <= MERGE_MS:
                runs[-1][1] = i
            else:
                runs.append([lo, i])
        cur = on
    sq = _score(_box(v, max(1, int(round(WS_MS / 1000 / dt)))))
    out = []
    for lo, hi in runs:  # each edge where the short-window speed first / last reaches half the range's median
        lvl = 0.5 * float(np.median(sq[lo:hi]))
        a0, b0 = max(0, lo - k), min(n, hi + k)
        inside = np.nonzero(sq[lo:hi] >= lvl)[0] + lo if lvl > 0 else []
        if len(inside):
            lo, hi = int(inside[0]), int(inside[-1]) + 1
            while lo > a0 and sq[lo - 1] >= lvl:
                lo -= 1
            while hi < b0 and sq[hi] >= lvl:
                hi += 1
        r0, r1 = t[lo], (t[hi] if hi < n else t_end)
        if r1 - r0 < MIN_MS:
            continue
        net = v[lo:hi].sum(0) * dt
        if np.linalg.norm(net) < DIRECT * np.linalg.norm(v[lo:hi], axis=1).sum() * dt:
            continue
        if max(math.hypot(net[0], net[1]), abs(net[2]), abs(net[3])) < TRAVEL:
            continue
        out.append({"t0": int(r0), "t1": int(r1), "kind": "move"})
    return out
