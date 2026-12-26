"""The penis's twitches over one tagged range -> the frames a Throbbing modifier pulses on (PROTOCOL vNEXT: `throb`).

Owner 2026-12-14: "Less of a tempo and more accurate Sam to stroke when you tag throbbing." The app asks only for the span
of a Throbbing modifier (never part of Track, never the whole video): SAM 2.1 follows the penis there, its shape is
measured per frame in the body's coordinates, and every swing of its size is one pulse. Built from the throb-mask probe
(experiments/throbmask: job.py, analyze.py) and the pucker snap's pulse tracking (pulse_ref.py there).

 1. body()      CPU. Lucas-Kanade at BODY_W px wide from the seed frame across the range: corners in a ring around the
                penis (the body it sits on) give a similarity per frame (where the body went, its zoom): stroke, body
                motion and camera pan in one.
 2. SAM 2.1     video propagation (trackers/sam2_mask.track) on a fixed crop around the penis's path, seeded on the range
                frame nearest the seed with its polygon (moved there by step 1), forward and backward.
 3. measures()  per frame: mask area, length, width (PCA of its pixels), centroid and axis angle, all in the seed frame's
                body coordinates (the body similarity removed).
 4. swings()    the size (area) growing and shrinking, each way one swing, steady or single (paw-mhtcu, owner 2026-12-24:
                "the throb goes the wrong way"): timed on the drawing where it is at its end, big or small, so the app's dip
                lands where the penis is smallest. Until then the pulses were peaks of the channels' rms in their own robust
                sigma: no sign, and a steady throb was its own noise. twitches() below is that finder, still the hole's (wink).

The seed: the owner's painted penis on a frame in the range, else the tagger's penis CAM box on the frame (of a few) where
the penis scores highest. run() -> {seed, t, trace, twitches [{at, size, end}], frames, lost, crop, note?}.
Pure parts (CPU, tested on a synthetic clip, tests/throb_clip.py): body, held_new, crop_box, prompt, measures, trace, noise_sigma, undrift, swings, twitches.
"""
import math

import numpy as np

from pawtrack.shaft import _fill

BODY_W = 640            # px width of the LK pass
RING = (2.0, 4.0)       # the body ring around the penis: from / to these multiples of its equivalent radius
CROP_PAD = 1.0          # SAM crop = the penis's path + this many penis sizes on each side ...
CROP_MIN = 0.12         # ... and at least this share of the frame height per side
CROP_W = 512            # crops are resized to at most this many px per side before SAM
PAD_MS = 750            # decoded on each side of the range (the trend's edges); twitches are only reported inside it
TREND_MS = 1500         # moving median: the penis's slow drift (a twitch lasting < TREND_MS / 2 stays out of it)
K = 7.0                 # a swing of the size stands at least this many noise_sigma tall (param throb_k) ...
MIN_SWING = 0.05        # ... at least this (log area: 5 %; a mask's edge moving 1 px on a thin shaft is about that) ...
REL = 0.5               # ... and at least this share of the swings around it (their 75th percentile within AROUND_MS)
AROUND_MS = 3000
DRIFT_MS = 4000         # the slow change taken out first: a straight line fitted over this much around each frame (a zoom)
NEAR = 0.2              # a swing is at its end once within this share of its height
RISE_MS = 700           # it gets there within this: a zoom or a pose change is slower
HOLD_MS = 1500          # and one the other way follows, or came before, within this: a size that stays is not a throb
COVER_LEN = 0.15        # a length going by more than this (log), with at least COVER_SHARE of the area's change: the shaft is
COVER_SHARE = 0.6       # being covered along its length (area ~ length); a throb swells its width, or its length by a few %
MED3 = 1.02             # the robust sigma of x minus its 3-point median (where not 0), for unit gaussian noise
MIN_GAP_MS = 150        # two twitches closer than this are one
RETURN_MS = 600         # a twitch comes back under half its height within this (a held pose is not a twitch)
ONSET_MS = 300          # its time: the fastest rise within this before the peak
CONF_MIN = 0.5          # SAM frames under this confidence are lost
MAX_RANGE_MS = 60000    # a request over a longer range is refused (the app asks for a modifier's span)
TAG_FRAMES = 5          # frames the tagger looks at for the penis when none is painted
TICK_S = 0.25           # the long loops re-send the progress this often: serve raises Canceled in emit, so a cancel lands
                        # within about this (his job preempts this one: it must not wait out a stage, nor the app kill serve)


# ---------------------------------------------------------------- pure (CPU)

def _dt(t):
    return float(np.median(np.diff(t))) if len(t) > 1 else 40.0


def moving_median(t, x, ms):
    from scipy.ndimage import median_filter
    k = max(3, int(round(ms / max(_dt(t), 1))) | 1)
    return median_filter(_fill(x), size=k, mode="reflect")


def robust_sigma(x):
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    return max(1.4826 * float(np.median(np.abs(x - np.median(x)))) if len(x) else 0.0, 1e-9)


def measures(mask):
    """bool mask -> (area, length, width, cx, cy, angle) in its px (length / width: the PCA's long / short extent);
    NaNs when (nearly) empty."""
    ys, xs = np.nonzero(mask)
    if len(xs) < 8:
        return (np.nan,) * 6
    cov = np.cov(np.vstack([xs, ys]))
    w, v = np.linalg.eigh(cov)
    return (float(len(xs)), math.sqrt(12 * max(w[1], 0)), math.sqrt(12 * max(w[0], 0)), float(xs.mean()), float(ys.mean()),
            float(math.atan2(v[1, 1], v[0, 1])))


def trace(t, area, *_):
    """Per-frame mask area (body coordinates; NaN = lost) -> the size in percent of its TREND_MS moving median, signed (> 0 =
    bigger than it has been): what the answer shows. The pulses are read off the area itself (swings())."""
    with np.errstate(all="ignore"):
        x = np.log(np.asarray(area, float))
    if not np.isfinite(x).any():
        return np.full(len(t), np.nan)
    z = 100 * (_fill(x) - moving_median(np.asarray(t, float), x, TREND_MS))
    z[~np.isfinite(x)] = np.nan
    return z


def noise_sigma(x):
    """A series' noise from frame to frame: the robust sigma of what its 3-point median takes away where it takes anything,
    over MED3, a held frame (the same value again) counted once. A swing's rise and fall are monotone runs the median keeps,
    so a steady rhythm of them leaves it alone; the whole series' sigma would be set by the swings themselves."""
    from scipy.ndimage import median_filter
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    x = x[np.r_[True, np.diff(x) != 0]]
    r = x - median_filter(x, 3, mode="nearest") if len(x) > 2 else np.zeros(0)
    r = r[r != 0]   # a monotone run (a rise, a fall) or the middle of three: nothing taken away
    return robust_sigma(r) / MED3 if len(r) > 2 else 0.0


def undrift(t, x, ms=DRIFT_MS):
    """x (no gaps) minus its slow change: at each frame, the least squares line over the frames within ms / 2. A camera's
    zoom is a straight line in log size, and it would eat the falls between the pulses otherwise."""
    u = (t - t[0]) / 1000
    lo, hi = np.searchsorted(t, t - ms / 2), np.searchsorted(t, t + ms / 2, side="right")

    def over(v):
        c = np.r_[0.0, np.cumsum(v)]
        return c[hi] - c[lo]
    n, a, b, c, d = hi - lo, over(u), over(u * u), over(x), over(u * x)
    q = n * b - a * a
    k = np.where(q > 1e-9, (n * d - a * c) / np.where(q > 1e-9, q, 1), 0.0)
    return x - (c - k * a) / n - k * u


def _moves(x, th):
    """x's swings of at least th (per frame) -> [(way: 1 grows | -1 shrinks, the frame it leaves its start, the frame it
    reaches its end, height)]: between the turning points a move of th against them confirms; leaving / reaching = within
    NEAR of the height."""
    E, hi, lo, d = [], 0, 0, 0
    for i in range(len(x)):
        if x[i] > x[hi]:
            hi = i
        if x[i] < x[lo]:
            lo = i
        if d >= 0 and x[hi] - x[i] >= th[i]:
            E.append(hi)
            d, hi, lo = -1, i, i
        elif d <= 0 and x[i] - x[lo] >= th[i]:
            E.append(lo)
            d, hi, lo = 1, i, i
    if d:
        E.append(hi if d > 0 else lo)
    out = []
    for i, j in zip(E, E[1:]):
        way, h = (1 if x[j] > x[i] else -1), abs(x[j] - x[i])
        y = way * (x[i:j + 1] - x[i]) / h
        out.append((way, i + int(np.flatnonzero(y <= NEAR)[-1]), i + int(np.flatnonzero(y >= 1 - NEAR)[0]), h))
    return out


def swings(t, area, length, new=None, k=K, a=None, b=None, of=None):
    """The part's size over t (ms) -> its swings' ends: [{"at" (ms, a drawing's time), "size" (% it grew or shrank by to get
    there), "end": "big" | "small"}] by time, only those with a <= at <= b. area, length: per frame (NaN = lost); of: the
    series read (default the area), each without its slow change (undrift); new: bool per frame, True on a new drawing (None: every frame).
    A swing is as tall as MIN_SWING, k x the frame noise (noise_sigma) and REL of the swings within AROUND_MS (so a steady
    throb is measured against itself, never lost in its own spread), takes at most RISE_MS and has one the other way beside
    it within HOLD_MS (a pose change, a zoom or a drift has not). One whose length goes with the area is the part being
    covered (a hand, a body over it), not a throb: over COVER_LEN of the length, and at least COVER_SHARE of the area's."""
    t = np.asarray(t, float)
    n = len(t)
    with np.errstate(all="ignore"):
        A, L, X = (np.log(np.asarray(v, float)) for v in (area, length, area if of is None else of))
    A, L, X = (np.where(np.isfinite(v), v, np.nan) for v in (A, L, X))
    if n < 5 or np.isfinite(X).sum() < 5:
        return []
    x, A, L = (undrift(t, _fill(v)) for v in (X, A, L))
    th = np.full(n, max(MIN_SWING, k * noise_sigma(X)))
    M = [m for m in _moves(x, th) if t[m[2]] - t[m[1]] <= RISE_MS]
    if M:
        at, h = np.array([t[m[2]] for m in M]), np.array([m[3] for m in M])
        near = (np.sort(h[np.abs(at - u) <= AROUND_MS]) for u in t)
        M = _moves(x, np.maximum(th, [REL * w[(len(w) - 1) * 3 // 4] if len(w) else 0 for w in near]))

    def throbs(m):
        way, i, j, _ = m
        dl = way * (L[j] - L[i])
        return t[j] - t[i] <= RISE_MS and not (dl > COVER_LEN and dl > COVER_SHARE * way * (A[j] - A[i]))
    ok = [throbs(m) for m in M]
    out = []
    for q, (way, i, j, h) in enumerate(M):
        before = q > 0 and ok[q - 1] and t[i] - t[M[q - 1][2]] <= HOLD_MS
        after = q + 1 < len(M) and ok[q + 1] and t[M[q + 1][1]] - t[j] <= HOLD_MS
        if not ok[q] or not (before or after):
            continue
        while new is not None and j > 0 and not new[j]:
            j -= 1   # the drawing it shows on
        at = int(round(t[j]))
        if (a is None or at >= a) and (b is None or at <= b):
            out.append({"at": at, "size": round(100 * float(h), 1), "end": "big" if way > 0 else "small"})
    return out


def twitches(t, e, new=None, k=3.0, a=None, b=None, gap=MIN_GAP_MS, ret=RETURN_MS, onset=ONSET_MS, width=0, prominence=None,
             own_rise=False):
    """Twitch events on trace e (wink.trace()) at times t (ms); new: bool per frame, True on a new drawing (None: every frame).
    A twitch rises fast (from under half its height within onset ms, ONSET_MS) and comes back (under half within ret,
    RETURN_MS), >= gap ms (MIN_GAP_MS) after the one before; over half its height for >= width ms (0: any) and standing
    >= prominence over the dips beside it (None: any). own_rise: time it inside its own rise (from where it was last under
    half), not on the biggest step in the onset window; Winking only, since on Throbbing's heartbeat traces it adds false
    pulses (two peaks that merged on one rise come out apart).
    -> [{"at" (ms, a frame's time), "size" (peak height, sigma)}] by time, only those with a <= at <= b."""
    from scipy.signal import find_peaks
    t = np.asarray(t, float)
    if len(t) < 5 or not np.isfinite(e).any():
        return []
    x, dt = _fill(e), _dt(t)
    new = np.ones(len(t), bool) if new is None else np.asarray(new, bool)
    pk, _ = find_peaks(x, height=k, distance=max(1, int(round(gap / dt))), prominence=prominence)
    rn, on = max(1, int(round(ret / dt))), max(1, int(round(onset / dt)))
    step = np.r_[0.0, np.diff(x)]
    out = []
    for i in pk:
        if i + rn < len(x) and x[i + 1:i + 1 + rn].min() > 0.5 * x[i]:
            continue  # it stays up: a held pose or the trend's edge, not a twitch
        if width:
            lo_r, lo_l = np.flatnonzero(x[i:] <= 0.5 * x[i]), np.flatnonzero(x[i::-1] <= 0.5 * x[i])
            if ((lo_r[0] if len(lo_r) else len(x) - i) + (lo_l[0] if len(lo_l) else i + 1) - 1) * dt < width:
                continue  # a frame's flicker, not a twitch
        lo = max(1, i - on)
        if x[lo - 1:i + 1].min() > 0.5 * x[i]:
            continue  # no fast rise: up already (a slow swell)
        if own_rise:
            lo += int(np.flatnonzero(x[lo - 1:i + 1] <= 0.5 * x[i])[-1])   # from where it was last under half
        cand = [j for j in range(lo, i + 1) if new[j]] or [i]
        j = max(cand, key=lambda q: step[q])
        at = int(round(t[j]))
        if (a is not None and at < a) or (b is not None and at > b):
            continue
        if out and at - out[-1]["at"] < gap:  # two peaks on one rise: the bigger
            out[-1]["size"] = max(out[-1]["size"], round(float(x[i]), 2))
            continue
        out.append({"at": at, "size": round(float(x[i]), 2)})
    return out


def crop_box(polys, W, H, pad=CROP_PAD, min_frac=CROP_MIN):
    """Polygons in frame px (the penis moved through the range) -> the crop (x0, y0, x1, y1) in px: their union box plus
    pad x the penis's size on each side, at least min_frac x H per side, clamped to the frame."""
    P = np.concatenate([np.asarray(p, float) for p in polys])
    x0, y0 = P.min(0)
    x1, y1 = P.max(0)
    sz = max(np.ptp(np.asarray(polys[0], float)[:, 0]), np.ptp(np.asarray(polys[0], float)[:, 1]), 1.0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    hw = max((x1 - x0) / 2 + pad * sz, min_frac * H / 2)
    hh = max((y1 - y0) / 2 + pad * sz, min_frac * H / 2)
    return (int(max(0, cx - hw)), int(max(0, cy - hh)), int(min(W, math.ceil(cx + hw))), int(min(H, math.ceil(cy + hh))))


def prompt(poly, w, h):
    """The SAM prompt on a crop of w x h px: poly (crop px) -> {"kind": "box", x, y, w, h (0..1), "points", "labels"}:
    the polygon's box, positives at its deepest interior point and halfway to each end of its long axis (when inside)."""
    import cv2
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [np.round(np.asarray(poly, float)).astype(np.int32)], 1)
    if not m.any():
        raise ValueError("the penis polygon is empty on the crop")
    ys, xs = np.nonzero(m)
    d = cv2.distanceTransform(m, cv2.DIST_L2, 3)
    pos = [np.unravel_index(int(np.argmax(d)), d.shape)[::-1]]
    c = np.array([xs.mean(), ys.mean()])
    cov = np.cov(np.vstack([xs, ys])) if len(xs) > 2 else np.eye(2)
    u = np.linalg.eigh(cov)[1][:, 1]
    half = 0.5 * np.sqrt(max(np.linalg.eigvalsh(cov)[1], 0) * 3)
    for s in (-1, 1):
        q = np.round(c + s * half * u).astype(int)
        if 0 <= q[0] < w and 0 <= q[1] < h and m[q[1], q[0]]:
            pos.append(tuple(q))
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    return {"kind": "box", "x": x0 / w, "y": y0 / h, "w": (x1 - x0) / w, "h": (y1 - y0) / h,
            "points": [[float(a) / w, float(b) / h] for a, b in pos], "labels": [1] * len(pos)}


def body(grays, seed, poly, tick=lambda: None):
    """LK pass. grays: uint8 frames (h, w) in time order; seed: index of the seed frame; poly: normalized polygon.
    -> (n, 2, 3) seed px -> frame px similarity per frame (NaN where unknown): RANSAC on LK corners in the ring around
    the penis, frame to frame, composed from the seed both ways; the ring re-seeded when half its corners are gone."""
    import cv2
    from pawtrack.partlabel import poly_mask
    n, (h, w) = len(grays), grays[0].shape
    reg = poly_mask(poly, w, h).astype(np.uint8)
    if not reg.any():
        raise ValueError("the penis polygon is empty")
    r = max(2.0, math.sqrt(reg.sum() / math.pi))
    disk = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(k) + 1, 2 * int(k) + 1))
    ring = cv2.dilate(reg, disk(RING[1] * r)) & ~cv2.dilate(reg, disk((RING[0] - 1) * r))
    I = np.array([[1.0, 0, 0], [0, 1.0, 0]])
    M = np.full((n, 2, 3), np.nan)
    M[seed] = I
    lk = dict(winSize=(15, 15), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 20, 0.03))

    def corners(img, mask):
        p = cv2.goodFeaturesToTrack(img, 300, 0.005, 2, mask=mask)
        return np.zeros((0, 2), np.float32) if p is None else p.reshape(-1, 2)

    def track(a, b, p):
        if len(p) == 0:
            return p, np.zeros(0, bool)
        q, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p.reshape(-1, 1, 2), None, **lk)
        back, st2, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **lk)
        ok = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm(back.reshape(-1, 2) - p, axis=1) < 1.0)
        return q.reshape(-1, 2), ok

    for d in (1, -1):
        A, prev = I.copy(), seed
        pb = corners(grays[seed], ring)
        nb0 = max(len(pb), 1)
        for i in range(seed + d, n if d > 0 else -1, d):
            tick()
            qb, okb = track(grays[prev], grays[i], pb)
            S, inl = None, None
            if okb.sum() >= 4:
                S, inl = cv2.estimateAffinePartial2D(pb[okb], qb[okb], method=cv2.RANSAC, ransacReprojThreshold=1.5)
            if S is None:
                S, inl = I.copy(), None
            A = S[:, :2] @ A + np.c_[np.zeros((2, 2)), S[:, 2]]
            M[i] = A
            pb = qb[okb][inl.ravel() == 1] if inl is not None else qb[okb]
            if len(pb) < 0.5 * nb0:
                pb = corners(grays[i], cv2.warpAffine(ring, A, (w, h), flags=cv2.INTER_NEAREST))
            prev = i
    return M


def move_poly(poly_px, M):
    P = np.asarray(poly_px, float)
    return P @ M[:, :2].T + M[:, 2]


def held_new(grays, poly, M, tick=lambda: None):
    """Held frames (animation on twos / threes) around the penis: loops.held_from_diffs on the 99th percentile |diff| of a
    crop (4 penis sizes across) following it (M: body()'s). -> bool per frame, True = a new drawing; all True unless the
    dominant step is >= 2 frames."""
    import cv2
    from pawtrack.loops import held_from_diffs
    n = len(grays)
    if n < 3:
        return np.ones(n, bool)
    h, w = grays[0].shape
    P = np.asarray(poly, float) * [w, h]
    c0, r = P.mean(0), max(4.0, 0.5 * float(np.ptp(P, 0).max()))
    I = np.array([[1.0, 0, 0], [0, 1.0, 0]])
    crops = []
    for g, m in zip(grays, M):
        tick()
        A = m if np.isfinite(m).all() else I
        cx, cy = A[:, :2] @ c0 + A[:, 2]
        sz = int(max(8, 4 * r * math.sqrt(abs(np.linalg.det(A[:, :2])))))
        crops.append(cv2.resize(cv2.getRectSubPix(g, (sz, sz), (float(cx), float(cy))), (64, 64), interpolation=cv2.INTER_AREA).astype(np.float32))
    hf = held_from_diffs([np.percentile(np.abs(a - b), 99) for a, b in zip(crops[1:], crops[:-1])])
    return hf["new"] if hf["step"] >= 2 else np.ones(n, bool)


def body_shape(masks, conf, M, box, crop_wh, f):
    """SAM masks on the crop -> per frame (area, length, width, cx, cy, angle) in the seed frame's body px (BODY_W scale):
    the crop px mapped to the frame, the frame's body similarity M undone. Frames under CONF_MIN are NaN.
    box: the crop (x0, y0, x1, y1) in video px; crop_wh: its size after the resize; f: video px per body px."""
    x0, y0, x1, y1 = box
    cw, ch = crop_wh
    sx, sy = (x1 - x0) / cw / f, (y1 - y0) / ch / f
    I = np.array([[1.0, 0, 0], [0, 1.0, 0]])
    out = np.full((len(masks), 6), np.nan)
    for k, (m, cf) in enumerate(zip(masks, conf)):
        if m is None or cf < CONF_MIN:
            continue
        ar, L, Wd, cx, cy, ang = measures(m)
        if not np.isfinite(ar):
            continue
        Mi = M[k] if np.isfinite(M[k]).all() else I
        q = np.linalg.inv(Mi[:, :2]) @ (np.array([x0 / f + cx * sx, y0 / f + cy * sy]) - Mi[:, 2])
        bs = math.sqrt(abs(np.linalg.det(Mi[:, :2])))
        out[k] = (ar * sx * sy / bs ** 2, L * math.sqrt(sx * sy) / bs, Wd * math.sqrt(sx * sy) / bs, q[0], q[1],
                  ang - math.atan2(Mi[1, 0], Mi[0, 0]))
    return out


# ---------------------------------------------------------------- decode + SAM + the tagger

def _gray_frames(video, a, b, width, tick=lambda: None):
    import cv2
    from pawtrack.video import open_frames
    _, it = open_frames(video, int(a), int(b), width=width)
    ts, gs = [], []
    for t, bgr in it:
        tick()
        ts.append(t)
        gs.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY))
    return np.array(ts, float), gs


def _crops(video, t, box, size, tick=lambda: None):
    """Full-resolution decode over t's span, each frame cropped to box and resized to size (w, h) -> bgr crops, one per t
    (the decoded frame nearest each t)."""
    import cv2
    from pawtrack.video import open_frames
    x0, y0, x1, y1 = box
    _, it = open_frames(video, int(t[0]), int(t[-1]))
    ts, cs = [], []
    for tt, bgr in it:
        tick()
        ts.append(tt)
        cs.append(cv2.resize(bgr[y0:y1, x0:x1], size, interpolation=cv2.INTER_AREA))
    if not cs:
        raise ValueError("no frames decoded for the SAM crop")
    k = np.abs(np.asarray(ts, float)[None, :] - np.asarray(t, float)[:, None]).argmin(1)
    return [cs[i] for i in k]


def sam_masks(crops, seed, roi, model="small", tick=lambda: None):
    """SAM 2.1 (trackers/sam2_mask.track) over crops (bgr, one size), seeded on crops[seed] with roi (prompt()); forward
    and backward; tick() on each frame it answers. -> (bool mask (h, w) | None per crop, confidence per crop). Test seam:
    monkeypatched on CPU."""
    import cv2
    from pawtrack.trackers import sam2_mask
    h, w = crops[0].shape[:2]
    masks, conf = [None] * len(crops), np.zeros(len(crops))
    sp = {"primary": "area", "model": model, "bulge_base": "auto", "chunk_frames": 64}
    quiet, sam2_mask.low_motion_note = sam2_mask.low_motion_note, lambda *a, **k: None  # a stroke's note: not ours
    try:
        for d in (1, -1):
            idx = list(range(seed, len(crops))) if d > 0 else list(range(seed, -1, -1))
            if len(idx) < 2:
                continue
            for i, res, ov in sam2_mask.track(((k, crops[k]) for k in idx), roi, sp):
                tick()
                if masks[i] is not None:  # the seed frame: the forward pass has it
                    continue
                m = np.zeros((h, w), np.uint8)
                for poly in ov.get("masks") or []:
                    cv2.fillPoly(m, [np.round(np.asarray(poly) * [w, h]).astype(np.int32)], 1)
                masks[i], conf[i] = m > 0, float(res.get("confidence") or 0)
    finally:
        sam2_mask.low_motion_note = quiet
    return masks, conf


def tagger_seed(video, a, b, n=TAG_FRAMES, tick=lambda: None, labels=None, vocab=None):
    """The tagger's part on the frame (of n over [a, b]) where it scores highest -> {poly (its CAM box, normalized), t_ms,
    score, part} | None (no tagger here, or none of the parts on any of them). labels {part: VOCAB label} (default the penis),
    vocab: partlabel.sem_regions'."""
    from pawtrack import describe as D
    from pawtrack.partlabel import hydra_ready, sem_regions
    if not hydra_ready():
        return None
    labels, best = labels or {"penis": "penis"}, None
    for t, bgr in D.sample_frames(video, int(a), int(b), n, tick):
        tick()
        reg, rec = sem_regions(bgr, labels=labels, **({"vocab": vocab} if vocab else {}))
        for part in labels:
            if part in reg and (best is None or rec[part]["score"] > best["score"]):
                ys, xs = np.nonzero(reg[part])
                ph, pw = reg[part].shape
                x0, y0, x1, y1 = xs.min() / pw, ys.min() / ph, (xs.max() + 1) / pw, (ys.max() + 1) / ph
                best = {"poly": [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "t_ms": int(t), "score": float(rec[part]["score"]), "part": part}
    return best


def follow(video, a, b, seed, emit, *, stage, word, model, find, measure=None, trace_of=None, key="twitches", labels=None, vocab=None):
    """The shared pipeline of a part's job over [a, b] ms (throb: the penis, wink.py: the hole): seed (or the tagger's box
    for `labels`), the LK body pass, held frames, SAM on a crop, then per frame measure(masks, conf, crops, k0, M, box,
    crop_wh, f) -> (n, c) channels in body coordinates, column 0 the mask's area (NaN = lost); trace_of(t, *channels) -> the
    trace; find(t, e, new, a, b, S: the channels) -> the events, under `key`. word names the part in the notes."""
    import time
    from pawtrack.video import probe
    measure = measure or (lambda masks, conf, crops, k0, M, box, wh, f: body_shape(masks, conf, M, box, wh, f))
    trace_of = trace_of or trace
    at = {"done": 0, "s": time.monotonic()}

    def step(done):  # a stage done
        at.update(done=done, s=time.monotonic())
        emit(done, 4, stage=stage)

    def tick():  # inside a stage's loop: the same progress again, so a cancel lands (TICK_S)
        if time.monotonic() - at["s"] >= TICK_S:
            step(at["done"])
    src = "painted"
    if seed is not None and not a <= float(seed["t_ms"]) <= b:
        seed = None   # painted outside the span (a modifier dragged away from its seed): the tagger's box there, never a long decode
    if seed is None:
        step(0)
        seed, src = tagger_seed(video, a, b, tick=tick, labels=labels, vocab=vocab), "tagger"
        if seed is None:
            return {"seed": None, "t": [], "trace": [], key: [], "frames": 0, "lost": None,
                    "note": f"no {word} painted here and the tagger found none"}
    tg = float(seed["t_ms"])
    A, B = max(0.0, a - PAD_MS), b + PAD_MS
    T, G = _gray_frames(video, A, B, BODY_W, tick)
    if len(T) < 5:
        raise ValueError("under 5 frames in range")
    step(1)
    M = body(G, int(np.argmin(np.abs(T - tg))), seed["poly"], tick)
    inr = (T >= A) & (T <= B)
    t, M = T[inr], M[inr]
    new = held_new([g for g, q in zip(G, inr) if q], seed["poly"], M, tick)
    gh, gw = G[0].shape
    del G
    t0 = time.perf_counter()
    media = probe(video)
    W, H = int(media.get("width") or gw), int(media.get("height") or gh)
    f = W / gw
    px = np.asarray(seed["poly"], float) * [gw, gh]
    path = [move_poly(px, M[q]) * f for q in range(len(t)) if np.isfinite(M[q]).all()]
    if not path:
        raise ValueError(f"the body around the {word} was lost in the LK pass")
    box = crop_box(path, W, H)
    x0, y0, x1, y1 = box
    s = min(1.0, CROP_W / max(x1 - x0, y1 - y0))
    cw, ch = max(16, round((x1 - x0) * s)), max(16, round((y1 - y0) * s))
    crops = _crops(video, t, box, (cw, ch), tick)
    step(2)
    k0 = int(np.argmin(np.abs(t - tg)))
    Mk = M[k0] if np.isfinite(M[k0]).all() else np.array([[1.0, 0, 0], [0, 1.0, 0]])
    to_crop = lambda P: (np.asarray(P, float) * f - [x0, y0]) * [cw / (x1 - x0), ch / (y1 - y0)]
    masks, conf = sam_masks(crops, k0, prompt(to_crop(move_poly(px, Mk)), cw, ch), model, tick)
    step(3)
    S = np.asarray(measure(masks, conf, crops, k0, M, box, (cw, ch), f), float)
    e = trace_of(t, *S.T)
    inb = (t >= a) & (t <= b)
    out = {"seed": src, "seed_ms": int(round(tg)), "t": [int(round(x)) for x in t[inb]],
           "trace": [None if not np.isfinite(v) else round(float(v), 2) for v in e[inb]],
           key: find(t, e, new, a, b, S), "frames": int(inb.sum()),
           "lost": round(float(np.mean(~np.isfinite(S[inb, 0]))), 3) if inb.any() else None,
           "crop": list(box), "sam_ms": int((time.perf_counter() - t0) * 1000)}
    if src == "tagger" and labels and seed.get("part"):   # which of the parts (wink: anus or slit); a throb's answer stays as it was
        out["part"] = seed["part"]
    if out["lost"] is not None and out["lost"] > 0.5:
        out["note"] = f"SAM lost the {word} on {round(out['lost'] * 100)} % of the frames"
    step(4)
    return out


def run(video, a, b, seed, p=None, emit=lambda d, t, **k: None):
    """The penis's twitches over [a, b] ms. seed: {poly (>= 3 points, 0..1), t_ms} (his painted penis) or None (the
    tagger's). -> {seed: "painted" | "tagger" | None, t, trace, twitches, frames, lost, crop?, sam_ms?, note?}; no seed:
    twitches [] and a note."""
    p = p or {}
    k = float(p.get("throb_k", K))
    return follow(video, a, b, seed, emit, stage="throb", word="penis", model=p.get("throb_model", "small"),
                  find=lambda t, e, new, a, b, S: swings(t, S[:, 0], S[:, 1], new, k, a, b))
