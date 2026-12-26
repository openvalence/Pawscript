"""Shaft consumption: how much of the penis is inside (PROTOCOL v4.17: `track.groups[].shaft`; vNEXT: the mask measure).

Owner 2026-11-10: "a shaft consumption sam tracker on TOP of seeded grid tracking, so we have an accurate amount of the
penis that is inside". Owner 2026-11-22 (paw-o23z): the Track ROI run's mask measure (sam2_mask on the painted shaft) is
"SUPERIOR IN EVERY CAPACITY": a T run's shaft reading is that measure. After a points tracker has tracked a scene, for
every painted penis group flagged `shaft` (and every part flagged `depth`, v4.52), cli runs sam2_mask's painted path on
the scene: the group's painting and the region it goes into (receiver()) are SAM 2.1's mask prompts on their frame, each
correction or other seed painting of the group one more (`fixes`), both ways from the seed frame over full frames. MaskRun
takes each frame's masks as they come:

 1. frame_measure()  one frame: the mask's principal axis, its base end the end away from the region (no region: the end
                     at the frame border, else the lower one), the visible length L along it to the entry edge (99th
                     percentile), the width w (25th percentile of the slice widths: a knot does not count), holes, the
                     mask at the frame border, the entry edge's distance to the region's mask (dp), the knot bulge's place.
                     What the owner erased on the painted frame stays out of the mask on every frame (moved with the
                     group's tracked points: erase_at).
 2. mask_scene()     inserted(): L / w (zoom cancels) against the full length = the 90th percentile over the frames whose
                     tip is free of the region (dp > CONTACT_W widths) and that SAM trusts; never seen free: the 98th
                     percentile of the trusted frames (`relative`). inserted = 1 - L / L_full, clamped. Confidence = SAM's
                     x no holes x off the frame border x base end in view x not foreshortened (the group's tracked
                     points' scale against the width: a shaft turning toward the camera shortens without going in); 0
                     (in null: hidden) where a hand / paw / tail
                     member of the points run sits at the entry edge nearer than the region; x 0.3 where the tip is free
                     but short (turned toward the camera, not inside).
    area             the same masks' area over the seed frame's (vis: the Track ROI run's primary, the reading the owner
                     checked against his script), in widths squared against its full, as a second inserted fraction (ain,
                     ain_conf: holes, an occluder over the mask, foreshortening, a hand at the entry make it untrusted); the
                     app leads with it on the length reading's scale. A stub seed painting is noted on the record (a fact: the seed
                     painting is what showed on its frame, never the full shaft).
 3. knot             (scene tagged knotting) on frames with L near L_full: the bulge (width >= KNOT_RATIO x w) between
                     the base 15 % and 70 % of the shaft -> its place along it; per frame out / at the entrance / in;
                     events at the state changes held >= HOLD frames.
MaskRun.finish() -> {"channels": {suffix: per-frame array}, "record", "events"}; cli adds sem_<name>_<suffix> to the rows.
 4. tongue           (vNEXT) a painted tongue (partner()) is one more SAM object; pair_measure() per frame: its contact with
                     the shaft in picture coordinates (centroid, ends, amount) or, lifted off, its nearest point and the gap; the
                     app reads them along its corrected axis.
 5. grip              (vNEXT, paw-b52d) a hand over the shaft's middle shows it as two collinear pieces: grip_measure() per frame
                     finds the gap between them along the axis (or, the base side hidden under the hand, the tip piece's base
                     end), grip_scene() turns it into the occluder's place along the shaft (sem_<name>_grip, 0 base .. 1 tip,
                     _grip_conf): in a handjob that place is the stroke. Without a region, the base end is the one toward the
                     shaft's own balls / sheath / hips (a hand is never the region: receiver()).
The same frame_measure / mask_scene serve a sam2_mask run on a painted shaft and its region (v4.39, cli.mask_inside).
Pure parts (CPU, tested on rendered clips: tests/test_shaft.py, tests/test_mask_inside.py, tests/tongue_clip.py): members,
sim_fit, measure, mask_axis, frame_measure, inserted, mask_scene, knot_place, bulge, erase_at, receiver, partner,
pair_measure, MaskRun, shaft_sign.
"""
import math

import numpy as np

from pawtrack.maskruns import Line, Runs
from pawtrack.registry import param

SHAFT_PARAMS = [
    param("shaft_model", "Shaft: SAM model size", "choice", "small", choices=["tiny", "small", "base_plus", "large"]),
    param("shaft_held", "Shaft: skip held frames", "bool", False,
          hint="A frame that repeats its drawing (held_input) takes that drawing's measure instead of going to SAM"),
    param("shaft_stride", "Shaft: SAM on every Nth drawing", "int", 1, min=1, max=4,
          hint="The drawings between are interpolated; the seed, painted frames and scene ends are always measured"),
    param("shaft_turn", "Shaft: follow a fast turn", "bool", False,
          hint="For a shot where the shaft swings around fast (more than 20 degrees from one frame to the next) and the strokes after it come out too short. Most other shots come out the same with it on"),
]
FILL_HOLD = ("edge", "ocov", "anc")   # MaskRun.cols that are flags: an unmeasured frame takes the nearest measured one's (fill)
BASE_PARTS = ("sheath", "knot", "balls", "hips", "torso", "body")  # the shaft's own character's: never its receiver
RECEIVE = ("anus", "slit", "hips", "head", "torso", "body", "sheath", "other")  # the partner's parts it goes into / against
OCCLUDE = ("hand", "fingers", "paws", "tail", "foot", "feet")   # anyone's: at the entry edge = occlusion, never insertion; never a region
CONTACT_W = 2.5      # the region within this many shaft widths of the entry edge = the tip is at the partner
OCCLUDE_W = 1.0      # an occluder member this close to the entry edge (and nearer than the region) = tip hidden
KNOT_RATIO = 1.3     # a slice this many shaft widths wide is the knot bulge
KNOT_BASE = 0.15     # the base end's share of the shaft that is never the knot (the sheath / balls widen the first slices)
HOLD = 2             # knot state changes must hold this many frames (one drawing on twos)
MIN_PX = 30          # a smaller mask is lost
CONF_MIN = 0.5       # frames below this confidence do not set L_full or the sign
FREE_SHORT = 0.8     # a free tip on a shaft under this share of the full length: turned toward the camera or covered, no view of the whole shaft
ELONG = 2.0          # a mask at least this many times longer than wide has an axis of its own (mask_axis)
CHUNK = 150          # sam2_mask chunk_frames for the T run's mask pass (the Track ROI default)
HOLE_MAX = 0.05      # area: a mask with more of its length empty than this has something over the shaft (a hand): not trusted
STUB_LW = 2.5        # a seed painting under this many widths long (half the humanoid prior, cards.js SHAFT_FORM) is a stub
STUB_SHARE = 0.5     # ... or under this share of the longest the shaft is later seen
PAIR_NEAR = 0.25     # a tongue within this many shaft widths of the shaft's mask touches it (pair_measure)
PAIR_SIZE = 3.0     # a tongue mask this many times off its median area says nothing (pair confidence 0)
CORRIDOR = 1.25     # the corridor around the shaft's axis is this many shaft widths wide: mask outside it is not the shaft
WREF_RATE = 0.2     # width_ref follows a clean frame's width at this rate per frame (a zoom)
MAX_TURN = 20       # degrees: the shaft (rigid) turns less than this from one frame to the next (corridor)
TURNED = 3          # paw-janep: ... unless this many frames in a row show the whole mask as a shaft on one other axis (carried_measure)
TURNED_AC = 0.9     # ... with this share of the mask within that axis' corridor (a mask that took a limb in has less)
THIN = 0.5          # slices under this many widths wide past the shaft's end, two or more, are a stream: cut off the length
TIP_ZONE = 1.5      # mask outside the corridor within this many widths of the entry edge (or past it) is spill at the tip
SPILL_OK, SPILL_BAD = 0.3, 0.9   # spill at the tip (widths squared): shape 1 up to SPILL_OK, 0 from SPILL_BAD
SPILL_BASE = 10     # the scene's percentile of the outside area that is the shaft's own (balls, a knot's sides): never spill
PAIR = ("on_x", "on_y", "on0x", "on0y", "on1x", "on1y", "on_ct", "on_gap", "on_conf")   # pair_measure's channels
GRIP = ("gt", "ga", "gb", "gq")   # vNEXT grip_measure's raw columns (widths along the axis from the base; gq its quality)
PIECE_MIN = 0.05    # vNEXT a connected piece of the shaft's mask under this share of its area is a crumb, not a piece
SPLIT_W = 1.0       # a piece whose center is within this many widths of the axis line is the shaft's (split by an occluder)
GAP_MIN = 0.2       # widths: a gap between two pieces narrower than this is a crack in the mask, not an occluder
GRIP_NEAR = 2.0     # widths: an occluder member this near the axis line (between base and tip) grips the shaft
GRIP_HALF = 0.5     # widths: the gap's half length when no frame of the scene shows both pieces
GRIP_SHARE = 0.1    # the grip channels only where the occluder splits the shaft on this share of the scene (a hand passing by: none)
IN_STUB = 0.3       # paw-8wf5c: SAM finding no mask right after a sure reading this short (visible share of the full length) ...
FELL = 0.75         # paw-q8we2: ... or right after its area fell to this share of what it was within IN_LOOK before (going_in)
GONE_MAX = 1.5      # seconds: a longer stretch without a mask is no stroke's deep end: the trend says nothing about it (going_in)
IN_LOOK = 0.5       # ... within this many seconds before (and nothing longer since) = the shaft went all the way in, not lost
# v4.50 sem_<name>_why per frame (paw-4c48.13 / paw-4c48.3): what the reading is. seen: confident; low: a reading under
# CONF_MIN; hidden: a hand / paw / tail at the entry edge (in null); lost: SAM found no mask. bound / few / points: codes of
# the crop pass before vNEXT, never written now (the app still reads them on old runs). vNEXT (paw-8wf5c) inside: no mask
# because the shaft went all the way in (inside_gaps): in 1, len 0, the entry at the base. vNEXT (paw-8sy52) out: an X-ray
# shot's mask (the inside part) shrank to nothing: all the way out (in 0, len 1)
WHY = {"seen": 0, "low": 1, "bound": 2, "hidden": 3, "few": 4, "lost": 5, "points": 6, "inside": 7, "out": 8}


# ---------------------------------------------------------------- the points (CPU)

def members(pts_frames, gid, size):
    """pts per frame (overlay `pts` lists | None) -> X (n, m, 2) frame px of the group's members, NaN where hidden,
    absent or not that group (m = every point index that is ever in group gid). A frame may be a packed overlay (points.pack_pts)."""
    W, H = size
    if any(isinstance(f, dict) for f in pts_frames):
        from pawtrack.points import unpack_pts
        F = [unpack_pts(f) if f else None for f in pts_frames]
        ids = np.flatnonzero(np.logical_or.reduce([f[2] == gid for f in F if f]))
        X = np.full((len(F), len(ids), 2), np.nan)
        for t, f in enumerate(F):
            if f:
                on = f[1][ids] & (f[2][ids] == gid)
                X[t, on] = f[0][ids[on]] * [W, H]
        return X
    ids = sorted({i for f in pts_frames if f for i, q in enumerate(f) if len(q) >= 6 and q[5] == gid})
    X = np.full((len(pts_frames), len(ids), 2), np.nan)
    for t, f in enumerate(pts_frames):
        if not f:
            continue
        for j, i in enumerate(ids):
            q = f[i] if i < len(f) else None
            if q is not None and q[2] and len(q) >= 6 and q[5] == gid:
                X[t, j] = (q[0] * W, q[1] * H)
    return X


def sim_fit(A, B):
    """Similarity B ~ z (A - ca) + cb (complex z = scale x rotation), least squares, refit once without the members
    whose residual is over 3 x the median. A, B (k, 2), k >= 2 -> (z, ca, cb) | None."""
    def fit(a, b):
        ca, cb = a.mean(0), b.mean(0)
        za, zb = (a - ca) @ [1, 1j], (b - cb) @ [1, 1j]
        den = float((np.abs(za) ** 2).sum())
        return None if den < 1e-9 else ((np.conj(za) * zb).sum() / den, ca, cb)
    if len(A) < 2:
        return None
    T = fit(A, B)
    if T is None or len(A) < 4:
        return T
    r = np.abs(apply(T, A) - B).sum(1)
    keep = r <= max(3 * np.median(r), 1.0)
    return fit(A[keep], B[keep]) if keep.sum() >= 2 else T


def apply(T, P):
    z, ca, cb = T
    q = (np.asarray(P, float) - ca) @ [1, 1j] * z
    return np.stack([q.real + cb[0], q.imag + cb[1]], -1)


# ---------------------------------------------------------------- one mask (CPU)

def _box(m):
    """The rows and columns a bool mask's pixels fill, as slices | None (empty)."""
    r = np.flatnonzero(m.any(1))
    if not len(r):
        return None
    c = np.flatnonzero(m[r[0]:r[-1] + 1].any(0))
    return slice(r[0], r[-1] + 1), slice(c[0], c[-1] + 1)


def _slices(R, s, a, L, dl, lim=math.inf):
    """Slice widths (px) along the axis, slices of dl from the base to L, of the pixels of R (Runs) within lim of the axis;
    s, a: the Lines along and across it."""
    nb = int(math.ceil(L / dl))
    px = R.outermost(s, np.r_[np.arange(nb + 1) * dl, L])
    s, a = s(*px), a(*px)
    k = np.clip((s / dl).astype(int), 0, nb - 1)
    inside = (s >= 0) & (s <= L) & (np.abs(a) <= lim)
    hi, lo = np.full(nb, -np.inf), np.full(nb, np.inf)
    np.maximum.at(hi, k[inside], a[inside])
    np.minimum.at(lo, k[inside], a[inside])
    return np.where(hi >= lo, hi - lo + 1, 0.0)


def measure(mask, base, u_hint, wc=None):
    """bool mask (h, w) (or its Runs), base (px, the base point), u_hint (unit, base -> tip) -> {L (px, base point to the entry
    edge along the axis), w (shaft width px), u, entry (px), prof (slice widths / w, base -> entry, slices of w / 2),
    holes (share of empty slices between the first and the last), gap (where the mask starts, share of L: > 0.2 = the
    base end is hidden), edge (mask on the crop border), area} | None (lost).
    vNEXT wc (px, the corridor's shaft width): only the mask within CORRIDOR x wc of the axis is the shaft (L, w, holes,
    gap, edge, area); a thin tail of THIN slices past its end is cut off L; prof stays the whole mask's (the knot is wider
    than the corridor). + share (area over the mask's), sp / spt (the rest of the mask, all / within TIP_ZONE of the entry
    edge or past it, never the base's first half width, in wc squared)."""
    R = Runs.of(mask)
    if R.n < MIN_PX:
        return None
    u = np.asarray(u_hint, float)
    s, a = Line(base, u), Line(base, (-u[1], u[0]))
    lim = math.inf if wc is None else CORRIDOR * wc / 2
    K = R if wc is None else R.within(a, lim)
    if K.n < MIN_PX:
        return None
    L, start = K.percentile(s, 99), K.percentile(s, 1)
    if L <= 2:
        return None
    w0 = max(2.0, K.n / max(L - max(0.0, start), 1.0))  # mean width: the slice length
    dl = max(1.0, w0 / 2)
    wid = _slices(K, s, a, L, dl, lim)
    nz = np.flatnonzero(wid > 0)
    if not len(nz):
        return None
    w = float(np.percentile(wid[nz], 25))
    if wc is not None:
        g = np.flatnonzero(wid >= THIN * w)
        if len(g) and len(wid) - 1 - g[-1] >= 2:
            L = float(g[-1] + 1) * dl
            wid = wid[:g[-1] + 1]
            nz = np.flatnonzero(wid > 0)
    span = wid[nz[0]:nz[-1] + 1]
    h_, w_ = mask.shape
    edge = bool(K.a.min() <= 0 or K.y[0] <= 0 or K.b.max() >= w_ - 1 or K.y[-1] >= h_ - 1)
    out = {"L": L, "w": w, "u": u, "entry": base + L * u, "dl": dl,
           "holes": float((span == 0).mean()), "gap": max(0.0, start) / L, "start": start, "edge": edge,
           "area": float(K.n)}
    if wc is None:
        return {**out, "prof": wid / max(w, 1e-9)}
    on = K.upto(s, L)   # the shaft's pixels
    z = max(L - TIP_ZONE * wc, 0.5 * wc)   # the base's first half width: the balls / sheath
    past = lambda r: r.upto(-s, -z).n
    return {**out, "prof": _slices(R, s, a, L, dl) / max(w, 1e-9), "area": float(on.n),
            "share": on.n / R.n, "sp": (R.n - on.n) / wc ** 2, "spt": (past(R) - past(on)) / wc ** 2}


def corridor(mask, u, wc, held=False):
    """vNEXT: the shaft's axis line in a mask that may have spread past it (fluid): from the line through the mask's centroid
    along u, refit three times on the mask within CORRIDOR x wc of the line (its centroid and, at least ELONG times longer
    than wide, its principal direction, oriented as u; held: u is the last frame's axis, and a direction more than MAX_TURN
    off it is not the shaft's) -> (base px: the line's end of those pixels toward -u, u)."""
    R = Runs.of(mask)
    u = u0 = np.asarray(u, float)
    c = R.center()
    base = c + R.span(Line(c, u))[0] * u
    for _ in range(3):
        Q = R.within(Line(c, (-u[1], u[0])), CORRIDOR * wc / 2)
        if Q.n < MIN_PX:
            break
        c = Q.center()
        lam, vec = np.linalg.eigh(Q.cov())
        v = vec[:, 1] if lam[1] >= ELONG ** 2 * max(lam[0], 1e-9) else u
        v = v if v @ u >= 0 else -v
        u = u0 if held and v @ u0 < math.cos(math.radians(MAX_TURN)) else v
        base = c + Q.span(Line(c, u))[0] * u
    return base, u


def shape_of(spt):
    """vNEXT: how shaft-shaped a frame's mask is, from its spill at the tip (measure()'s spt, widths squared) -> 0..1."""
    return float(np.clip(1 - (spt - SPILL_OK) / (SPILL_BAD - SPILL_OK), 0, 1))


def width_ref(wref, fm):
    """vNEXT: the shot's steady shaft width (frame heights) after frame fm (frame_measure()): it follows the frames SAM is sure
    of whose mask has no spill at the tip (shape 1) at WREF_RATE (a zoom); a spilled frame never moves it."""
    if not fm or fm["shape"] < 1 or fm["mconf"] < CONF_MIN:
        return wref
    return fm["w"] if wref is None else wref + WREF_RATE * (fm["w"] - wref)


def bulge(m):
    """One measure() -> the knot bulge (slices >= KNOT_RATIO x w) between KNOT_BASE and 70 % of that frame's own length,
    as (center, half) shares of its length | None (under two such slices)."""
    p, sh = m["prof"], m["dl"] / m["L"]
    lo, hi = np.arange(len(p)) * sh, (np.arange(len(p)) + 1) * sh
    big = np.flatnonzero((p >= KNOT_RATIO) & (lo >= KNOT_BASE) & (hi <= 0.7))
    return (float(lo[big[0]] + hi[big[-1]]) / 2, float(hi[big[-1]] - lo[big[0]]) / 2) if len(big) >= 2 else None


def knot_place(ln, ka, kh, lfull):
    """The knot's place along the shaft in widths from the base: on frames whose visible length ln (widths) is within 15 %
    of the full length (the base 70 % is outside then, inserted or not), the median of the bulge's share of the frame's
    length (ka, kh: bulge() per frame, NaN = none), x lfull (a frame whose width reads thin counts more widths than the
    scene's full length has: its share does not). -> {at, half} (widths) | None (under two frames show one)."""
    ln, ka, kh = (np.asarray(x, float) for x in (ln, ka, kh))
    ok = np.isfinite(ln) & np.isfinite(ka) & (ln >= 0.85 * lfull)
    return {"at": float(np.median(ka[ok])) * lfull, "half": float(np.median(kh[ok])) * lfull} if ok.sum() >= 2 else None


def knot_states(ln, knot):
    """Visible length in widths per frame (NaN = unknown) + knot_place() -> state per frame: 0 out (the whole bulge is
    outside the entry edge), 0.5 at the entrance, 1 in; NaN unknown."""
    ln = np.asarray(ln, float)
    st = np.where(ln > knot["at"] + knot["half"], 0.0, np.where(ln < knot["at"] - knot["half"], 1.0, 0.5))
    st[~np.isfinite(ln)] = np.nan
    return st


def knot_events(t, st, hold=HOLD):
    """Knot state per frame -> [{t_ms, dir in | out}]: in = the first frame of a run of `in` that holds >= hold frames
    after a run of out / at; out = the reverse (the pop)."""
    out, cur, run_s, run_n = [], None, None, 0
    for i, x in enumerate(st):
        if not np.isfinite(x):
            continue
        s = "in" if x == 1 else "out" if x == 0 else None
        if s is None:
            continue
        if s == run_s:
            run_n += 1
        else:
            run_s, run_n, start = s, 1, i
        if run_n == hold and s != cur:
            if cur is not None:
                out.append({"t_ms": int(t[start]), "dir": s})
            cur = s
    return out


# ---------------------------------------------------------------- the series (CPU)

def _fill(x):
    """NaN -> linear interpolation (edges held); all-NaN -> zeros."""
    x = np.asarray(x, float)
    ok = np.isfinite(x)
    if ok.sum() < 2:
        return np.zeros_like(x)
    return np.interp(np.arange(len(x)), np.flatnonzero(ok), x[ok])


def _medfilt(x, k):
    from scipy.ndimage import median_filter
    ok = np.isfinite(x)
    if ok.sum() < 2:
        return x
    return median_filter(_fill(x), size=max(1, k | 1), mode="nearest")


def nearest(Q, P):
    """Distance from point Q to the nearest of P (k, 2) (NaN rows ignored) -> float (inf if none)."""
    P = P[np.isfinite(P[:, 0])] if len(P) else P
    return float(np.min(np.linalg.norm(P - Q, axis=1))) if len(P) else math.inf


def mask_axis(mask, away=None, hint=None, toward=None):
    """A mask-only shaft (v4.39, no tracked points): its principal axis and base end. away (px, the receiving region's
    center) -> the base is the axis end farther from it; None -> vNEXT toward (px, its own base part's center: balls /
    sheath / knot / hips) the end nearer that, else the end nearer the mask's own centroid of the frame's
    border pixels it touches (a shaft entering from off screen has its base there), else the lower end. hint (unit, the
    axis of an earlier frame) stands in for the principal axis of a mask under ELONG times longer than wide (a stub of a
    shaft nearly all inside: its principal axis is its width). -> (base px, u unit base -> tip) | None (lost)."""
    R = Runs.of(mask)
    if R.n < MIN_PX:
        return None
    c = R.center()
    lam, vec = np.linalg.eigh(R.cov())
    u = vec[:, 1]
    if hint is not None and lam[1] < ELONG ** 2 * max(lam[0], 1e-9):
        u = np.asarray(hint, float)
    s0, s1 = R.span(Line(c, u))
    ends = [c + s0 * u, c + s1 * u]
    if away is not None and np.isfinite(away).all():
        k = int(np.linalg.norm(ends[0] - away) < np.linalg.norm(ends[1] - away))   # the end nearer `away` is the tip
    elif toward is not None and np.isfinite(toward).all():
        k = int(np.linalg.norm(ends[0] - toward) > np.linalg.norm(ends[1] - toward))   # the end nearer `toward` is the base
    else:
        h, w = mask.shape
        xs, ys = R.pixels() if R.a.min() <= 0 or R.b.max() >= w - 1 or R.y[0] <= 0 or R.y[-1] >= h - 1 else (np.zeros(0),) * 2
        rim = (xs <= 0) | (ys <= 0) | (xs >= w - 1) | (ys >= h - 1)
        q = np.array([xs[rim].mean(), ys[rim].mean()]) if rim.any() else np.array([c[0], h])
        k = int(np.linalg.norm(ends[0] - q) > np.linalg.norm(ends[1] - q))
    base = ends[k]
    tip = ends[1 - k]
    v = tip - base
    return base, v / max(np.linalg.norm(v), 1e-9)


def zoom_width(w, sc, fps):
    """paw-nonv: the shaft's width as the zoom alone moves it, the divisor that cancels the zoom in L / w. The mask's own width
    moves with the depth too (on owner shots it followed his script at r up to 0.9 and L / w lost the stroke the length had), so
    the zoom comes from the group's tracked members: their scale against the seed frame (sc, half a second median) x the
    scene's median width per unit of it. No members: the width over half a second, as before. -> ((n,) px, "members" | "width")."""
    w, sc = np.asarray(w, float), np.asarray(sc, float)
    ok = np.isfinite(w) & np.isfinite(sc) & (sc > 0)
    if ok.sum() >= 3:
        return float(np.median(w[ok] / sc[ok])) * _medfilt(sc, int(round(0.5 * fps))), "members"
    return _medfilt(w, int(round(0.5 * fps))), "width"


def inserted(meas, sam_conf, fps, contact, occ=None, fore=None, sc=None):
    """Per-frame measures (measure() | None) -> {in, conf, len (L / L_full), ln (L / w), free, lfull, relative}.
    contact (n,): the distance from the entry edge to the receiving region's mask per frame (same units as L / w; NaN =
    unknown); occ (n,)?: the distance from the entry edge to the nearest occluding member (same units; NaN = none);
    fore (n,)?: the tracked members' scale over the width's (1 = flat on, NaN = unknown): a shaft turning toward the
    camera shortens without going in; sc (n,)?: the members' scale against the seed frame (zoom_width)."""
    n = len(meas)
    ln, conf, free, hidden = np.full(n, np.nan), np.zeros(n), np.zeros(n, bool), np.zeros(n, bool)
    contact = np.asarray(contact, float)
    occ = np.full(n, np.nan) if occ is None else np.asarray(occ, float)
    fore = np.full(n, np.nan) if fore is None else np.asarray(fore, float)
    w = np.array([m["w"] if m else np.nan for m in meas])
    ws, zoom = zoom_width(w, np.full(n, np.nan) if sc is None else sc, fps)
    for i, m in enumerate(meas):
        if m is None:
            continue
        ln[i] = m["L"] / ws[i]
        c = sam_conf[i] * (1 - m["holes"]) * (0.3 if m["edge"] else 1.0) * (0.6 if m["gap"] > 0.2 else 1.0) * m.get("shape", 1.0)
        c *= float(np.clip((fore[i] - 0.6) / 0.3, 0, 1)) if np.isfinite(fore[i]) else 1.0
        dp = contact[i] if np.isfinite(contact[i]) else math.inf
        do = occ[i] if np.isfinite(occ[i]) else math.inf
        if do < OCCLUDE_W * ws[i] and do < dp:
            c, hidden[i] = 0.0, True  # a hand / paw / tail at the entry edge: shorter, but not inside (unknown)
        free[i] = np.isfinite(contact[i]) and dp > CONTACT_W * ws[i]   # the region lost on this frame: not known free
        conf[i] = c
    good = conf >= CONF_MIN
    relative = False
    # the full length is seen when three frames with the tip free show it (paw-ioer2: a seed frame with the tip covered is free at
    # half the length, so it is no third one)
    whole = ln[free & good]
    lfull = float(np.percentile(whole, 90)) if len(whole) else np.nan
    if (whole >= FREE_SHORT * lfull).sum() < 3:
        relative, lfull = True, float(np.nanpercentile(ln[good], 98)) if good.any() else float(np.nanmax(ln)) if np.isfinite(ln).any() else np.nan
    vis = ln / lfull if lfull > 0 else np.full(n, np.nan)
    ins = np.clip(1 - vis, 0, 1)
    ins[hidden] = np.nan

    short = free & (vis < FREE_SHORT)  # the tip free but short: turned toward the camera (foreshortened), not inside
    conf[short] *= 0.3
    return {"in": ins, "conf": conf, "len": vis, "ln": ln, "free": free, "lfull": lfull, "relative": relative, "zoom": zoom, "ws": ws}


def going_in(vis, conf, fps):
    """paw-q8we2: a shaft that shrinks and then is gone went in: a stroke's deep end, even where nothing else says so. Per gap (frames
    without a mask) of up to GONE_MAX s whose last sure reading is at most FELL of the largest within IN_LOOK s before it: the line
    it fell along carried on, and the one it comes back out along carried back (when it does), the lower of the two, 0 at the least:
    deeper than the last sure frame all through, never shallower. A mask that vanishes at full size is only lost: nothing.
    vis: the visible size (any unit, NaN = no mask), conf (n,). -> (n,) the estimate on those frames, NaN elsewhere."""
    vis, sure = np.asarray(vis, float), np.asarray(conf, float) >= CONF_MIN
    n, out, k = len(vis), np.full(len(vis), np.nan), max(1, int(round(IN_LOOK * fps)))
    ok, gone = np.flatnonzero(np.isfinite(vis) & sure), ~np.isfinite(vis)

    def line(I):   # I: the sure frames next to the gap, the nearest first -> (its frame, its size, the size lost per frame toward the gap) | None
        if not len(I):
            return None
        top = vis[I].max()
        if not 0 <= vis[I[0]] <= FELL * top:
            return None
        far = I[np.flatnonzero(vis[I] >= 0.9 * top)[0]]
        return I[0], vis[I[0]], (vis[far] - vis[I[0]]) / abs(int(far) - int(I[0]))
    i = 0
    while i < n:
        if not gone[i]:
            i += 1
            continue
        j = i
        while j < n and gone[j]:
            j += 1
        a = line(ok[(ok < i) & (ok >= i - k)][::-1])
        if a and j - i <= GONE_MAX * fps:
            q = np.arange(i, j)
            e, b = a[1] - a[2] * (q - a[0]), line(ok[(ok >= j) & (ok < j + k)])
            out[i:j] = np.clip(np.minimum(e, b[1] - b[2] * (b[0] - q)) if b else e, 0, a[1])
        i = j
    return out


def inside_gaps(vis, conf, anc, fps, fell=None):
    """paw-8wf5c: which frames without a mask (vis NaN) are the shaft fully inside rather than lost. A gap is inside when its
    last confident reading within IN_LOOK s before it, and every reading after that one, are short (visible share <= IN_STUB:
    the mask shrank to the entry before it went), and stays inside while the region it goes into (else its own base / points)
    is in view (anc 1); a mask that vanishes from a long reading, or with nothing left in view, is lost. paw-q8we2 fell
    (going_in's, not NaN on a gap whose area shrank before it): inside too, whatever its length read: a thick shaft seen side on is
    as long as it is wide well before it is gone. vis, conf:
    inserted()'s len / conf; anc (n,): 1 / 0 / NaN unknown. -> (n,) the confidence of each inside frame (that last confident
    reading's), NaN elsewhere."""
    vis, conf, anc = (np.asarray(x, float) for x in (vis, conf, anc))
    n, out, k = len(vis), np.full(len(vis), np.nan), max(1, int(round(IN_LOOK * fps)))
    i = 0
    while i < n:
        if np.isfinite(vis[i]):
            i += 1
            continue
        j = i
        while j < n and not np.isfinite(vis[j]):
            j += 1
        w = np.arange(max(0, i - k), i)
        sure = w[np.isfinite(vis[w]) & (conf[w] >= CONF_MIN)]
        if len(sure) and ((vis[sure[-1]:i] <= IN_STUB).all() or fell is not None and np.isfinite(fell[i])):   # (a frame in between without a mask is no reading: NaN fails it)
            for q in range(i, j):
                if anc[q] != 1:
                    break
                out[q] = conf[sure[-1]]
        i = j
    return out


def axis_hint(u, fm, W, H):
    """The mask_axis hint after frame_measure() fm: fm's base -> entry axis (unit, px) when the frame is long enough to have
    one (ELONG widths, a clean shape: a spilled frame never turns it), else u as it was. paw-8wf5c: the T run (MaskRun)
    and a sam2_mask run carry it alike. Once set it goes to frame_measure() on every later frame, which holds the corridor
    to it (corridor(held=True): a turn past MAX_TURN keeps the last axis) for the rest of the run, so every frame is
    measured as the T run measures it, not only a stub shorter than it is wide."""
    if not fm or fm["mL"] < ELONG * fm["w"] or fm["shape"] < 1:
        return u
    v = np.array([(fm["ex"] - fm["bx"]) * W, (fm["ey"] - fm["by"]) * H])
    return v / max(np.linalg.norm(v), 1e-9)


def unit_of(ax):
    """The axis carried_measure() carries (unit, px) | None."""
    return None if ax is None else ax[0]


def carried_measure(ax, mask, recv=None, conf=1.0, wref=None, toward=None, turn=False):
    """frame_measure() along the axis carried from the frames before -> (fm, ax for the next frame; None on the seed frame).
    A frame the held axis reads short is measured on its own axis as well. When TURNED frames in a row read there as a whole shaft
    (ELONG widths long, no spill, TURNED_AC of the mask, as wide as the shaft is) on one same axis, the shaft did turn (a fast turn, a
    drawing on twos, back after a gap: paw-janep) and that axis is the one carried on, its base end decided anew. A sliver, a stub and
    a mask that took something in never read so, and the axis holds against them as before.
    turn (param shaft_turn): off by default, it made no difference on the trusted clips (24 shots: mean |r| with the script +0.001)."""
    mask = Runs.of(mask)
    H, W = mask.shape
    u, other, n = ax or (None, None, 0)
    fm = frame_measure(mask, recv, conf, u, wref, toward)
    v = axis_hint(u, fm, W, H)
    if not turn or u is None or v is not u:
        return fm, (v, None, 0)
    own = frame_measure(mask, recv, conf, None, wref, toward)
    v = axis_hint(None, own, W, H) if own and own["ac"] >= TURNED_AC else None
    if v is None:
        return fm, (u, None, 0)
    n = n + 1 if other is not None and abs(v @ other) >= math.cos(math.radians(MAX_TURN)) else 1
    return (own, (v, None, 0)) if n >= TURNED else (fm, (u, v, n))


def frame_measure(mask, recv=None, conf=1.0, hint=None, wref=None, toward=None):
    """v4.39: one frame of a mask-only shaft (the shaft's mask, and the region it goes into) -> raw channels {mL, w, holes,
    gap, edge, dp, bx, by, ex, ey, mconf, ka, kh} in frame heights (positions 0..1), or {} (lost). recv: the receiving
    region's mask on the same frame (None / empty: dp NaN, the base end at the frame border, else the lower end). dp = the
    entry edge's distance to the region's mask (0 inside it); ka / kh: bulge() (NaN: none); hint: mask_axis(). The frame
    border is the crop
    border: a shaft cut by it (entering from off screen) gets edge 1 (inserted() trusts it 0.3).
    vNEXT (shaft shape): the shaft is the mask within the corridor (corridor(): the axis refit on it from the hint when given,
    else the principal axis; its width wref (frame heights; None: the frame's own, the seed frame)); everything is
    measured on that part; wc is the corridor's width. A mask under THIN corridor widths wide is no shaft either (a sliver:
    shape 0, full at 0.75). + ac (the corridor part's share of the mask's area), sp / spt (the rest of the mask, all / at the tip, widths
    squared), shape (shape_of(spt)). vNEXT toward (px): its own base part's center, the base end without a region (mask_axis)."""
    mask = Runs.of(mask)
    H, W = mask.shape
    G = None if recv is None else Runs.of(recv)
    has = G is not None and G.n > 0
    ax = mask_axis(mask, G.center() if has else None, hint, toward)
    if ax is None:
        return {}
    wc = wref * H if wref is not None and np.isfinite(wref) else None
    if wc is None:   # the first frame (the seed): the corridor is its own width, across the refit axis
        m0 = measure(mask, *ax)
        if m0 is None:
            return {}
        base, u = corridor(mask, ax[1], m0["w"])
        m0 = measure(mask, base, u)
        if m0 is None:
            return {}
        wc = m0["w"]
    base, u = corridor(mask, ax[1] if hint is None else hint, wc, held=hint is not None)
    m = measure(mask, base, u, wc)
    if m is None:
        return {}
    ex, ey = m["entry"]
    dp = math.nan
    if has:
        dp = G.distance(int(np.clip(round(ex), 0, W - 1)), int(np.clip(round(ey), 0, H - 1))) / H
    kb = bulge(m) or (math.nan, math.nan)
    return {"mL": m["L"] / H, "w": m["w"] / H, "wc": wc / H, "holes": m["holes"], "gap": m["gap"], "edge": float(m["edge"]),
            "dp": dp, "bx": base[0] / W, "by": base[1] / H, "ex": ex / W, "ey": ey / H, "mconf": float(conf),
            "ka": kb[0], "kh": kb[1], "ac": m["share"], "sp": m["sp"], "spt": m["spt"],
            "shape": shape_of(m["spt"]) * (1.0 if wref is None else float(np.clip((m["w"] / wc - THIN) / (1 - THIN) * 2, 0, 1)))}


def mask_scene(cols, fps, knot=False, xray=False):
    """v4.39: the inside fraction of a mask-only shaft over one scene, from frame_measure()'s columns (name -> (n,) arrays,
    NaN = lost; optional `do`: the entry edge's distance to the nearest occluding member, frame heights; `fore`: inserted()'s
    foreshortening). The full length is
    the shaft's best visible length, not its first: inserted() takes the 90th percentile of L / w over the frames whose tip
    is free of the region (dp > CONTACT_W widths) and that SAM trusts (not cut by the frame border, no holes); a shaft
    never seen free gets the 98th percentile of its trusted frames (`relative`: 0 % inside = the longest it was seen).
    knot: + `knot` (knot_states, NaN unknown) and record knot {at_w, half_w} when knot_place() finds it.
    vNEXT (paw-8wf5c) `anc` (1 / 0: the region, else the shaft's own base, in view): frames without a mask that inside_gaps() reads
    as the shaft all the way in get in 1, len 0, ain 1 and the confidence of the reading before them; record inside (share). paw-q8we2:
    without that anchor, the ones going_in() can follow get its estimate (in, len, ain, and vis in cols, in place), confidence 0.
    vNEXT (paw-o23z) the AREA reading, from `vis` (the mask's area over its area on the seed frame: sam2_mask's sem_<name>_vis,
    the signal the owner checked stroke for stroke) and `ocov` (1: an occluding member over the mask): the area in widths
    squared (vis / w^2, the width smoothed as inserted() does: the zoom cancels) against its full = the 90th percentile over
    the tip-free frames it trusts (else the 98th of the trusted ones), ain = 1 - area / full, clamped; ain_conf = SAM's x off the
    frame border x base end in view x not foreshortened x 0 with holes over HOLE_MAX, an occluder over the mask or a hand at the
    entry edge (the area shrinks without going in), x 0.3 for a free tip under 0.8 x full. Record area {full, a_full,
    conf_share}.
    vNEXT (paw-8sy52) xray (the scene is an X-ray / cross-section shot): the mask is the part INSIDE, so the reading is the mirror:
    no frame is "free" (full = the longest seen, all the way in), in = ain = the visible share, a mask gone after a short reading
    is all the way OUT (in 0; record `out`, not `inside`), and len = 1 - in, the hidden share outside (larger = out, as everywhere
    else); knot states read the outside length; record xray: true. `_full` (the full length per frame, frame heights) is
    scene_tail's, for the geometry.
    -> ({in, in_conf, len, ln[, knot][, ain, ain_conf]}, record) | None (no frame measured)."""
    L = np.asarray(cols.get("mL", ()), float)
    if not len(L) or not np.isfinite(L).any():
        return None
    n = len(L)
    g = lambda k: np.asarray(cols[k], float) if k in cols else np.full(n, np.nan)
    shape = np.where(np.isfinite(g("shape")), g("shape"), 1.0)
    meas = [None if not np.isfinite(L[i]) else {"L": L[i], "w": g("w")[i], "holes": g("holes")[i], "gap": g("gap")[i],
                                                 "edge": bool(g("edge")[i] > 0.5), "shape": shape[i]} for i in range(n)]
    res = inserted(meas, np.nan_to_num(g("mconf")), fps, np.full(n, np.nan) if xray else g("dp"), g("do"), g("fore"), g("sc"))
    fell = going_in(g("vis"), g("mconf"), fps)
    inc = inside_gaps(res["len"], res["conf"], g("anc"), fps, fell)   # paw-8wf5c: gone in, not lost (X-ray: gone out)
    inn = np.isfinite(inc)
    est = np.flatnonzero(np.isfinite(fell) & ~inn & ~np.isfinite(g("anc"))) if not xray else ()   # (an anchor gone as well: lost)
    for i in est:   # paw-q8we2: nothing in view to say it is in: unsure (conf 0), but read on along the stroke, not as its last frame
        q = np.flatnonzero(np.isfinite(L[:i]) & (g("mconf")[:i] >= CONF_MIN))[-1]
        cols["vis"][i] = fell[i]
        res["len"][i] = res["len"][q] * fell[i] / max(g("vis")[q], 1e-9)
        res["in"][i] = np.clip(1 - res["len"][i], 0, 1)
    res["len"][inn], res["ln"][inn], res["in"][inn], res["conf"][inn] = 0.0, 0.0, 0.0 if xray else 1.0, inc[inn]
    if xray:   # the visible part is the inside part (a hand at the entry stays unknown)
        res["in"] = np.where(np.isfinite(res["in"]), np.clip(res["len"], 0, 1), np.nan)
    ins = np.where(np.isfinite(res["len"]), res["in"], np.nan)
    rec = {"source": "sam", "from": "mask", "full": "relative" if res["relative"] else "seen",
           "l_full_w": round(float(res["lfull"]), 2) if np.isfinite(res["lfull"]) else None,
           "conf_share": round(float((res["conf"] >= CONF_MIN).mean()), 3),
           "edge_share": round(float(np.nanmean(g("edge"))), 3), "zoom": res["zoom"],
           **({"out" if xray else "inside": round(float(inn.mean()), 3)} if np.isfinite(g("anc")).any() else {})}   # never checked (no region): no inside
    ch = {"in": ins, "in_conf": res["conf"], "len": np.clip(1 - res["len"], 0, 1) if xray else res["len"], "ln": res["ln"]}
    if xray:
        rec["xray"] = True
        ch["_full"] = res["lfull"] * res["ws"]
    if np.isfinite(g("vis")).any():
        ws = _medfilt(g("w"), int(round(0.5 * fps)))
        with np.errstate(all="ignore"):
            an = g("vis") * np.where(np.isfinite(g("ac")), g("ac"), 1.0) / ws ** 2
        fore = g("fore")
        ca = np.nan_to_num(g("mconf")) * np.where(g("edge") > 0.5, 0.3, 1.0) * np.where(g("gap") > 0.2, 0.6, 1.0) * shape
        ca *= np.where(np.isfinite(fore), np.clip((fore - 0.6) / 0.3, 0, 1), 1.0)
        bad = (np.nan_to_num(g("holes")) > HOLE_MAX) | (np.nan_to_num(g("ocov")) > 0.5) | (np.isfinite(res["len"]) & ~np.isfinite(res["in"]))
        ca = np.where(bad | ~np.isfinite(an), 0.0, ca)
        good, free = ca >= CONF_MIN, res["free"]
        arel = not (free & good).sum() >= 3
        afull = float(np.percentile(an[free & good], 90)) if not arel else float(np.nanpercentile(an[good], 98)) if good.any() else np.nan
        with np.errstate(all="ignore"):
            avis = an / afull
        ca[free & (avis < 0.8)] *= 0.3
        ch["ain"] = np.where(np.isfinite(avis) & ~(np.isfinite(res["len"]) & ~np.isfinite(res["in"])), np.clip(avis if xray else 1 - avis, 0, 1), np.nan)
        ch["ain"][inn], ca[inn] = 0.0 if xray else 1.0, inc[inn]
        ch["ain_conf"] = ca
        rec["area"] = {"full": "relative" if arel else "seen", "a_full": round(afull, 3) if np.isfinite(afull) else None,
                       "conf_share": round(float((ca >= CONF_MIN).mean()), 3)}
    if np.isfinite(g("sp")).any() and np.isfinite(res["lfull"]) and res["lfull"] > 0:
        for k, src in (("spill", "sp"), ("spill_tip", "spt")):
            x = g(src)
            ch[k] = np.clip((x - np.nanpercentile(x, SPILL_BASE)) / res["lfull"], 0, None)
        ch["spill_conf"] = np.where(np.isfinite(g("sp")), np.nan_to_num(g("mconf")), 0.0)
    if knot:
        kn = knot_place(res["ln"], g("ka"), g("kh"), res["lfull"]) if np.isfinite(res["lfull"]) else None
        ch["knot"] = np.full(n, np.nan)
        if kn is not None:
            ch["knot"] = knot_states(res["lfull"] - res["ln"] if xray else res["ln"], kn)   # X-ray: the length outside
            ch["knot"][res["conf"] < CONF_MIN] = np.nan
            rec["knot"] = {"at_w": round(kn["at"], 2), "half_w": round(kn["half"], 2)}
    return ch, rec


def shaft_sign(v, length, conf, min_share=0.5, min_r=0.3):
    """Direction from the shaft: the scene's 0..1 signal v (larger = out after the sign) against the visible length
    (larger = out) over the confident frames. -> {sign +1 (v as is) | -1 (flip), r, share, confident}."""
    v, length, conf = (np.asarray(x, float) for x in (v, length, conf))
    ok = np.isfinite(v) & np.isfinite(length) & (conf >= CONF_MIN)
    share = float(ok.mean()) if len(ok) else 0.0
    r = float(np.corrcoef(v[ok], length[ok])[0, 1]) if ok.sum() >= 10 and v[ok].std() > 0 and length[ok].std() > 0 else 0.0
    r = 0.0 if not np.isfinite(r) else r
    return {"sign": 1 if r >= 0 else -1, "r": round(r, 3), "share": round(share, 3),
            "confident": bool(share >= min_share and abs(r) >= min_r)}


# ---------------------------------------------------------------- the T run's mask pass

def outline(m, off, size, k=32):
    """v4.44: a mask -> its largest outer contour as <= k points [x, y], normalized to the frame (size = (W, H)),
    off = its (x0, y0) in the frame; [] for an empty mask. What the app draws while the pass runs."""
    import cv2
    cs, _ = cv2.findContours(np.ascontiguousarray(m, np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs:
        return []
    c = max(cs, key=cv2.contourArea)
    eps = 0.005 * cv2.arcLength(c, True)
    q = cv2.approxPolyDP(c, eps, True)
    while len(q) > k:
        eps *= 1.5
        q = cv2.approxPolyDP(c, eps, True)
    W, H = size
    return [[round((float(x) + off[0]) / W, 4), round((float(y) + off[1]) / H, 4)] for x, y in q.reshape(-1, 2)]


def _part(g):
    return (g.get("part") or str(g.get("name", "")).split("_")[-1]).rstrip("0123456789")


def erase_at(X, painted, er0, k, size):
    """v4.53 (paw-jyf9): what the owner erased from the group on its painted frame (full-frame bool mask er0), on frame k:
    moved by the similarity of the group's tracked members (X: members()) from the painted frame to k; unmoved without one."""
    import cv2
    if er0 is None or k == painted or X is None or not X.shape[1]:
        return er0
    ok = np.isfinite(X[painted, :, 0]) & np.isfinite(X[k, :, 0])
    T = sim_fit(X[painted][ok], X[k][ok]) if ok.sum() >= 2 else None
    if T is None:
        return er0
    z, ca, cb = T   # p_k = z (p - ca) + cb
    t = np.asarray(cb, float) - [(complex(*ca) * z).real, (complex(*ca) * z).imag]
    M = np.array([[z.real, -z.imag, t[0]], [z.imag, z.real, t[1]]])
    return cv2.warpAffine(er0.astype(np.uint8), M, tuple(size), flags=cv2.INTER_NEAREST) > 0


def _center(o):
    return np.mean(np.asarray(o.get("poly") or [[math.nan, math.nan]], float), 0)


def receiver(g, groups, k=2):
    """The painted regions shaft / depth group g goes into: up to k of another character's receiving parts (RECEIVE order;
    without a who: any receiving part but the base parts; their masks are one region: SAM losing one keeps the others),
    else the other character's group nearest g on the painting. -> ([group], "parts" | "nearest" | "none")."""
    who = g.get("who")
    other = [o for o in groups if o is not g and o.get("pinned", True) and o.get("poly") and o.get("id") is not None]
    rec = sorted((o for o in other if _part(o) in RECEIVE and (o.get("who") != who if who else _part(o) not in BASE_PARTS)),
                 key=lambda o: RECEIVE.index(_part(o)))
    if rec:
        return rec[:k], "parts"
    # vNEXT (paw-b52d): never an occluder (a hand on the shaft is no region: the base went to the tip, away from it)
    far = [o for o in other if who and o.get("who") not in (None, who) and _part(o) not in OCCLUDE]
    if far:
        c = _center(g)
        return [min(far, key=lambda o: float(np.linalg.norm(_center(o) - c)))], "nearest"
    return [], "none"


def partner(g, groups):
    """vNEXT: the tongue that works on shaft / depth group g from outside (a pinned `tongue` group painted in the scene, any
    character: the one painted nearest g) | None."""
    tg = [o for o in groups if o is not g and _part(o) == "tongue" and o.get("pinned", True) and o.get("poly") and o.get("id") is not None and o.get("t_ms") is not None]
    c = _center(g)
    return min(tg, key=lambda o: float(np.linalg.norm(_center(o) - c))) if tg else None


def pair_measure(m, tg, fm, conf=1.0):
    """vNEXT: a tongue's mask tg against the shaft's mask m on one frame (fm: frame_measure() of m) -> raw facts in picture
    coordinates (0..1) for the app to read along its corrected axis: {on_x, on_y (the contact's centroid; no contact: the
    tongue's point nearest the shaft), on0x, on0y / on1x, on1y (the contact's ends toward the base / the tip, along the mask's
    own axis), on_ct (contact pixels in shaft widths squared, 0 = none), on_gap (the tongue's distance to the shaft, frame
    heights, 0 in contact), on_conf (SAM's score of the tongue), on_ar (the tongue's area, share of the frame)} | {} (either
    mask lost). Contact = the tongue within PAIR_NEAR shaft widths of the shaft's mask (the two masks may overlap or touch)."""
    import cv2
    if not fm or tg is None or tg.sum() < MIN_PX // 3:
        return {}
    H, W = m.shape
    w = max(1.0, fm["w"] * H)
    r = max(2, int(round(PAIR_NEAR * w)))
    near = cv2.dilate(m.view(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    ys, xs = np.nonzero(tg & near)
    if len(xs) >= 3:
        P = np.stack([xs, ys], 1).astype(float)
        b, e = np.array([fm["bx"] * W, fm["by"] * H]), np.array([fm["ex"] * W, fm["ey"] * H])
        u = (e - b) / max(np.linalg.norm(e - b), 1e-9)
        s = (P - b) @ u
        lo, hi = P[s <= np.percentile(s, 5)].mean(0), P[s >= np.percentile(s, 95)].mean(0)
        c, ct, gap = P.mean(0), len(xs) / w ** 2, 0.0
    else:
        dist = cv2.distanceTransform((~m).view(np.uint8), cv2.DIST_L2, 3)
        ys, xs = np.nonzero(tg)
        k = int(np.argmin(dist[ys, xs]))
        c = lo = hi = np.array([xs[k], ys[k]], float)
        ct, gap = 0.0, float(dist[ys[k], xs[k]]) / H
    return {"on_x": c[0] / W, "on_y": c[1] / H, "on0x": lo[0] / W, "on0y": lo[1] / H, "on1x": hi[0] / W, "on1y": hi[1] / H,
            "on_ct": ct, "on_gap": gap, "on_conf": float(conf), "on_ar": float(tg.sum()) / (W * H)}


def grip_measure(m, fm, occ=None):
    """vNEXT (paw-b52d): a shaft split by an occluder (a hand over its middle shows the shaft as two pieces, one each side).
    m: the shaft's mask; fm: frame_measure() of it (its base and axis); occ (k, 2) px: the occluding members (hand / paw /
    tail points of the points run) on this frame | None. The mask's pieces (>= PIECE_MIN of its area) whose centers lie
    within SPLIT_W widths of the axis line are the shaft's; along the axis from the base, in widths:
      two or more  the gap between two neighbors (>= GAP_MIN wide) that holds the occluder (no occluder known: the widest):
                   ga its base-side edge, gb its tip-side edge; gq 1 with the occluder in it, 0.6 none known, 0.3 one elsewhere
      one          the occluder at the piece's base end (within GRIP_NEAR widths of the axis, from 3 widths below it to half
                   a width in): the gap's tip-side edge gb only (the base side is hidden under it), gq 0.8
    gt: the tip end (the farthest piece's far end). -> {gt, ga, gb, gq} (gq 0: no grip, the rest NaN) | {} (no measure)."""
    import cv2
    if not fm:
        return {}
    H, W = m.shape
    b = np.array([fm["bx"] * W, fm["by"] * H])
    v = np.array([fm["ex"] * W, fm["ey"] * H]) - b
    w = fm["w"] * H
    if not np.linalg.norm(v) > 1e-9 or not w > 0:
        return {}
    u = v / np.linalg.norm(v)
    nrm = np.array([-u[1], u[0]])
    bx = _box(m)
    if bx is None:
        n = 1
    else:   # the pieces in the mask's box (the same pieces, in the same order), back in frame pixels
        n, lab, st, _ = cv2.connectedComponentsWithStats(np.ascontiguousarray(m[bx]).view(np.uint8), connectivity=8)
        b0 = b - [bx[1].start, bx[0].start]
        along, off = Line(b0, u), Line(b0, nrm)
    tot = float(np.count_nonzero(m))
    iv = []
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] < max(MIN_PX, PIECE_MIN * tot):
            continue
        p = Runs.of(lab == k)
        if abs(off(*p.center())) <= SPLIT_W * w:
            iv.append((p.percentile(along, 1) / w, p.percentile(along, 99) / w))
    out = dict.fromkeys(GRIP, math.nan)
    out["gq"] = 0.0
    if not iv:
        return out
    iv.sort()
    out["gt"] = iv[-1][1]
    sh = math.nan
    if occ is not None and len(occ):
        d = np.asarray(occ, float)
        d = d[np.isfinite(d[:, 0])] - b
        near = d[(np.abs(d @ nrm) <= GRIP_NEAR * w) & (d @ u >= -3 * w) & (d @ u <= out["gt"] * w)] if len(d) else d
        sh = float(np.median(near @ u)) / w if len(near) else math.nan
    gaps = [(a[1], c[0]) for a, c in zip(iv, iv[1:]) if c[0] - a[1] >= GAP_MIN]
    if gaps:
        hold = [g for g in gaps if g[0] - 0.5 <= sh <= g[1] + 0.5] if np.isfinite(sh) else []
        ga, gb = hold[0] if hold else max(gaps, key=lambda g: g[1] - g[0])
        out.update(ga=ga, gb=gb, gq=1.0 if hold else 0.6 if not np.isfinite(sh) else 0.3)
    elif len(iv) == 1 and np.isfinite(sh) and iv[0][0] - 3 <= sh <= iv[0][0] + 0.5:
        out.update(gb=iv[0][0], gq=0.8)
    return out


def grip_scene(cols, conf, lfull):
    """vNEXT: grip_measure()'s columns over a scene (cols: name -> (n,) arrays; conf: the frames' SAM confidence; lfull: the
    full length in widths, mask_scene's) -> ({grip, grip_conf}, record) | None (split on under GRIP_SHARE of the frames). The gap's center =
    the middle of its two edges, or, with only its tip-side edge seen, that edge less the scene's median half gap (frames
    with both; none: GRIP_HALF); grip = its place along the shaft from the base, 1 - (tip end - center) / lfull, clamped 0..1
    (1 = the occluder at the tip); grip_conf = gq x SAM's (0 where there is none)."""
    gq = np.nan_to_num(np.asarray(cols["gq"], float))
    if not (gq > 0).any() or not (lfull > 0):
        return None
    ga, gb, gt = (np.asarray(cols[k], float) for k in ("ga", "gb", "gt"))
    both = (gq > 0) & np.isfinite(ga) & np.isfinite(gb)
    if both.mean() < GRIP_SHARE:
        return None
    half = float(np.median((gb[both] - ga[both]) / 2)) if both.any() else GRIP_HALF
    c = np.where(np.isfinite(ga), (ga + gb) / 2, gb - half)
    with np.errstate(invalid="ignore"):
        grip = np.where(gq > 0, np.clip(1 - (gt - c) / lfull, 0, 1), np.nan)
    gc = np.where(np.isfinite(grip), gq * np.nan_to_num(np.asarray(conf, float)), 0.0)
    return {"grip": grip, "grip_conf": gc}, {"gap_w": round(2 * half, 2), "two_share": round(float(both.mean()), 3),
                                              "conf_share": round(float((gc >= CONF_MIN).mean()), 3)}


def poly_len(poly, aspect=16 / 9):
    """A painting's length: its vertices' extent along their principal axis (frame heights; x scaled by aspect)."""
    P = np.asarray(poly, float) * [aspect, 1]
    if len(P) < 3:
        return 0.0
    u = np.linalg.eigh(np.cov(P.T))[1][:, 1]
    return float(np.ptp(P @ u))


def carry_poly(poly, X, a, b, aspect=16 / 9):
    """A painting (0..1) on frame a moved to frame b by the similarity of its group's tracked members X (members() with size
    (aspect, 1)); unmoved without one."""
    if X is None or not X.shape[1]:
        return poly
    ok = np.isfinite(X[a, :, 0]) & np.isfinite(X[b, :, 0])
    T = sim_fit(X[a][ok], X[b][ok]) if ok.sum() >= 2 else None
    if T is None:
        return poly
    Q = apply(T, np.asarray(poly, float) * [aspect, 1]) / [aspect, 1]
    return np.clip(Q, 0, 1).round(4).tolist()


class MaskRun:
    """The T run's mask measure of one shaft / depth group over one scene, a frame at a time (masks are never kept: the
    backward half of a both-ways run is buffered as rows). ts: the scene's frame times; size (W, H) of the masks;
    pts_frames: the points run's overlay `pts` per frame (the occluders at the entry edge, the erase's motion); groups:
    the scene's groups; part: g is a depth part (its own hand / paw on the same side is no occluder, no knot); anchor_ms: the
    frame SAM was seeded on (default g's: the area's reference, the stub check); recv: masks[1] is the region (None: whenever
    there is a second mask); partner (vNEXT): the tongue group whose mask comes last (pair_measure on every frame)."""

    def __init__(self, ts, g, groups, size, pts_frames=None, part=False, anchor_ms=None, recv=None, partner=None, turn=False):
        from pawtrack.partlabel import erased_mask
        self.ts, self.g, self.size, self.part = np.asarray(ts, float), g, tuple(size), part
        self.recv, self.partner, self.turn = recv, partner, turn
        n, (W, H) = len(self.ts), self.size
        self.cols = {k: np.full(n, np.nan) for k in ("mL", "w", "holes", "gap", "edge", "dp", "bx", "by", "ex", "ey", "mconf", "ka", "kh", "do", "sc", "ar", "ocov", "ac", "sp", "spt", "shape", "wc", "anc", *PAIR, "on_ar", *GRIP)}
        pts = pts_frames if pts_frames is not None and len(pts_frames) == n else None
        self.X = members(pts, g["id"], self.size) if pts and g.get("id") is not None else None
        who = g.get("who")
        occ = [o for o in groups if o is not g and o.get("id") is not None and _part(o) in OCCLUDE
               and not (part and who and o.get("who") == who and o.get("side") == g.get("side"))]
        self.occ = np.concatenate([members(pts, o["id"], self.size) for o in occ], 1) if pts and occ else None
        # vNEXT (paw-b52d): a shaft's own base part (BASE_PARTS order: sheath > knot > balls > hips ...): without a region its base end is the one
        # toward it (its members' center per frame, else its painting's): a hand over the shaft no longer decides it
        bp = None if part or not who else next((o for p in BASE_PARTS for o in groups if o is not g and o.get("who") == who and _part(o) == p and o.get("poly")), None)
        self.base = None if bp is None else (members(pts, bp["id"], self.size) if pts and bp.get("id") is not None else None, _center(bp) * [W, H])
        self.seed = int(np.argmin(np.abs(self.ts - float(g["t_ms"] if g.get("t_ms") is not None else self.ts[0]))))
        self.hint = self.base   # the base-end hint (_toward); `anc` keeps reading self.base
        km = erased_mask({"erased": g.get("knot")}, W, H) if not part and (bp is None or BASE_PARTS.index(_part(bp)) > BASE_PARTS.index("knot")) else None
        if km is not None:   # paw-h09vt (paw-adxi's, lost with run_scene): its own knot section (v4.54) is the hint a knot group was: its members on the painted frame
            ys, xs = np.nonzero(km)
            P = self.X[self.seed] if self.X is not None else np.zeros((0, 2))
            ij = np.clip(np.nan_to_num(P, nan=-1).astype(int), 0, [W - 1, H - 1])
            cols = np.flatnonzero(np.isfinite(P[:, 0]) & km[ij[:, 1], ij[:, 0]])
            self.hint = (self.X[:, cols] if len(cols) else None, np.array([xs.mean(), ys.mean()]))
        self.er = erased_mask(g, W, H)
        self.anchor = self.seed if anchor_ms is None else int(np.argmin(np.abs(self.ts - float(anchor_ms))))
        self.u = None   # the axis carried from frame to frame (carried_measure)
        self.wref = self.w0 = None   # the corridor's steady width (width_ref(); frame heights) / its width on the seed frame

    def add(self, t, masks, conf):
        """One frame at time t: masks [the group's, the region's parts ..., the partner's (last)] (bool (H, W)), conf: SAM's object scores.
        -> (frame index, the group's mask as measured)."""
        i, (W, H) = int(np.argmin(np.abs(self.ts - t))), self.size
        m = masks[0]
        er = erase_at(self.X, self.seed, self.er, i, self.size)
        if er is not None:
            m = m & ~er
        k = len(masks) - 1 - (self.partner is not None) if self.recv is None else int(bool(self.recv))   # the region's masks
        if i == self.anchor:   # each half of a both-ways run starts at the seed: its axis and width start from the painting
            self.u = self.wref = self.w0 = None
        # the corridor's width: the seed frame's x the members' zoom since (a foreshortened shaft shrinks the members' scale, not
        # its width: never under width_ref's)
        z = self._scale(self.anchor, i)
        wexp = max(self.w0 * z, self.wref or 0.0) if self.w0 is not None and np.isfinite(z) else self.wref
        rg = np.logical_or.reduce(masks[1:1 + k]) if k > 0 else None
        fm, self.u = carried_measure(self.u, m, rg, conf[0], wexp, self._toward(i), self.turn)
        # paw-8wf5c: is what the shaft goes into (else its own base part's / its own tracked points) in view on this frame
        X = self.base[0] if self.base is not None and self.base[0] is not None else self.X
        near = np.isfinite(X[i, :, 0]).any() if X is not None and X.shape[1] else None
        # (paw-q8we2: the region out of SAM's sight, its own balls / sheath still tracked: they are where its base is)
        self.cols["anc"][i] = float(np.count_nonzero(rg) >= MIN_PX or bool(near) and X is not self.X) if rg is not None else np.nan if near is None else float(near)
        self.wref = width_ref(self.wref, fm)
        if i == self.anchor and fm:
            self.w0 = fm["w"]
        if self.partner is not None:
            for k, v in pair_measure(m, masks[-1], fm, conf[-1]).items():
                self.cols[k][i] = v
        for k, v in fm.items():
            self.cols[k][i] = v
        for k, v in grip_measure(m, fm, self.occ[i] if self.occ is not None else None).items():
            self.cols[k][i] = v
        if fm:
            self.cols["ar"][i] = np.count_nonzero(m) / (W * H)
        if fm and self.occ is not None:   # frame heights, x scaled like y
            self.cols["do"][i] = nearest(np.array([fm["ex"] * W / H, fm["ey"]]), self.occ[i] / H)
            r = max(2, int(round(fm["w"] * H)))   # an occluding member within a width of the mask: over the shaft
            P = self.occ[i][np.isfinite(self.occ[i, :, 0])]
            self.cols["ocov"][i] = float(any(m[max(0, int(y) - r):int(y) + r + 1, max(0, int(x) - r):int(x) + r + 1].any() for x, y in P))
        if fm:
            self.cols["sc"][i] = self._scale(self.seed, i)
        return i, m

    def _toward(self, i):
        """The own base part's (or knot section's) center on frame i (px) | None."""
        if self.hint is None:
            return None
        X, c = self.hint
        if X is not None and np.isfinite(X[i, :, 0]).any():
            return np.nanmean(X[i], 0)
        return c

    def _scale(self, a, b):
        """The group's tracked members' scale on frame b against frame a (similarity of the shared ones) | NaN."""
        if self.X is None:
            return np.nan
        ok = np.isfinite(self.X[a, :, 0]) & np.isfinite(self.X[b, :, 0])
        T = sim_fit(self.X[a][ok], self.X[b][ok]) if ok.sum() >= 3 else None
        return abs(T[0]) if T is not None else np.nan

    def fill(self, got, new):
        """vNEXT (paw-p3zl): the frames SAM did not measure, from the ones it did. got: the measured frame indices (the scene's
        first and last among them); new: per frame, True where it shows a new drawing. A frame of a measured drawing takes that
        drawing's measure (a held frame: the same picture); any other is interpolated between the measured frames around it at
        its drawing's time; a flag (FILL_HOLD), or a value missing on either side, is the nearer one's."""
        n, got = len(self.ts), np.unique(np.asarray(got, int))
        miss = np.setdiff1d(np.arange(n), got)
        if not len(miss) or len(got) < 2:
            return
        d = np.cumsum(new) - 1
        td = self.ts[np.flatnonzero(new)]   # each drawing's time (its first frame)
        own = np.full(d[-1] + 1, -1)
        own[d[got][::-1]] = got[::-1]   # a measured frame of each drawing (its first)
        J = own[d[miss]]
        k = np.clip(np.searchsorted(got, miss), 1, len(got) - 1)
        A, B = got[k - 1], got[k]
        W = np.clip((td[d[miss]] - td[d[A]]) / np.maximum(td[d[B]] - td[d[A]], 1e-9), 0, 1)
        for name, c in self.cols.items():
            a, b = c[A], c[B]
            near = np.where(W < 0.5, a, b)
            with np.errstate(invalid="ignore"):
                v = near if name in FILL_HOLD else np.where(np.isfinite(a) & np.isfinite(b), a + W * (b - a), near)
            c[miss] = np.where(J >= 0, c[np.maximum(J, 0)], v)

    def finish(self, knot=False, xray=False):
        """-> {"channels": {in, in_conf, len, knot?, ain, ain_conf, spill, spill_tip, spill_conf, vis, bx, by, ex, ey, w, why (WHY
        codes)[, PAIR][, grip, grip_conf (vNEXT: a shaft split by an occluder, grip_scene; + record grip)]}, "record"
        (+ on {name, contact_share, conf_share} with a partner), "events"} | None (nothing measured)."""
        ts, n = self.ts, len(self.ts)
        fps = 1000.0 / float(np.median(np.diff(ts))) if n > 1 else 30.0
        c = self.cols
        ok = np.flatnonzero(np.isfinite(c["ar"]))
        a0 = c["ar"][ok[np.argmin(np.abs(ok - self.anchor))]] if len(ok) else np.nan   # the area on the seed frame (sam2_mask's vis)
        with np.errstate(all="ignore"):
            c["fore"] = (c["sc"] / np.nanmedian(c["sc"])) / (c["w"] / np.nanmedian(c["w"])) if np.isfinite(c["sc"]).any() else np.full(n, np.nan)
            c["vis"] = c["ar"] / a0
        res = mask_scene(c, fps, knot=knot and not self.part, xray=xray)
        if res is None:
            return None
        ch, rec = res
        ln = ch.pop("ln")
        inside, events = scene_tail(c, ch, rec, ts)
        rec.update(frames=n, members=int(self.X.shape[1]) if self.X is not None else 0,
                   lost=round(float((np.isnan(c["mL"]) & ~inside).mean()), 3))
        k0 = ok[np.argmin(np.abs(ok - self.anchor))] if len(ok) else None
        if k0 is not None and np.isfinite(ln[k0]) and np.isfinite(ln).any() and not xray:   # X-ray: the seed shows the inside part
            # the seed painting is what showed on its frame, never the full shaft: a fact on the record, no advice (a frame with
            # the shaft out may not exist)
            sure = ch["in_conf"] >= CONF_MIN
            later = float(np.nanpercentile(ln[sure], 98)) if np.isfinite(ln[sure]).any() else float(np.nanpercentile(ln, 98))
            if ln[k0] < STUB_LW or ln[k0] < STUB_SHARE * later:
                rec["stub"] = {"seed_lw": round(float(ln[k0]), 2), "later_lw": round(later, 2), "t_ms": int(ts[self.anchor])}
                rec["note"] = "the seed painting shows little of the shaft: the full length is the longest it is seen" + (
                    " (at least: it is never seen whole)" if rec["full"] == "relative" else "")
        if self.partner is not None and np.isfinite(c["on_x"]).any():   # vNEXT: the tongue's facts; its confidence x the shaft's x a steady size
            with np.errstate(all="ignore"):
                steady = np.clip(1 - np.abs(np.log(c["on_ar"] / np.nanmedian(c["on_ar"]))) / np.log(PAIR_SIZE), 0, 1)
            c["on_conf"] = np.where(np.isfinite(c["on_x"]), np.nan_to_num(c["on_conf"]) * np.nan_to_num(c["mconf"]) * np.nan_to_num(steady), 0.0)
            ch.update({k: c[k] for k in PAIR})
            rec["on"] = {"name": self.partner["name"], "contact_share": round(float((np.nan_to_num(c["on_ct"]) > 0).mean()), 3),
                         "conf_share": round(float((c["on_conf"] >= CONF_MIN).mean()), 3)}
        return {"channels": ch, "record": rec, "events": events}


def xray_geom(c, out, full):
    """vNEXT (paw-8sy52): an X-ray scene's mask is the part inside, from where it goes in (its base end, bx / by) to the tip (ex / ey).
    The shaft as everywhere else (base -> entry the part outside, entry -> tip the part inside): the entry = the mask's base end,
    the base = the hidden outside part's end, out x full back along the mask's axis (the last axis held where there is no mask: all
    the way out). c: the raw columns (mL, bx, by, ex, ey; frame heights / positions); out: the share outside per frame; full: the full
    length per frame (frame heights). -> {bx, by, ex, ey} (NaN where unknown)."""
    bx, by, ex, ey, mL = (np.asarray(c[k], float) for k in ("bx", "by", "ex", "ey", "mL"))
    n = len(bx)
    ok = np.isfinite(mL) & (mL > 0) & np.isfinite(ex) & np.isfinite(bx)
    if not ok.any():
        return {}
    ux, uy = np.full(n, np.nan), np.full(n, np.nan)   # per frame height of length: entry = base + mL x (ux, uy)
    ux[ok], uy[ok] = (ex[ok] - bx[ok]) / mL[ok], (ey[ok] - by[ok]) / mL[ok]
    j = np.maximum.accumulate(np.where(ok, np.arange(n), -1))
    j = np.where(j >= 0, j, np.flatnonzero(ok)[0])   # before the first axis: the first
    ux, uy = ux[j], uy[j]
    h = np.asarray(out, float) * np.asarray(full, float)
    return {"bx": bx - h * ux, "by": by - h * uy, "ex": bx.copy(), "ey": by.copy()}


def scene_tail(c, ch, rec, ts):
    """What follows mask_scene() for the T run (MaskRun.finish) and a sam2_mask run (cli.mask_inside, paw-hko2t) alike. c: the
    scene's raw columns (mL, bx, by, ex, ey, w, vis, mconf, GRIP; the frames gone all the way in get the last measured base held,
    the entry at it and vis 0, in place); ch / rec: mask_scene()'s (ln popped). Adds vis, bx, by, ex, ey, w, why (WHY codes) and,
    on a shaft split by an occluder, grip / grip_conf (+ rec grip) to ch. vNEXT (paw-8sy52) an X-ray scene (rec xray): the frames
    gone are all the way out (why out), and the geometry is the shaft's as seen from outside (xray_geom). -> (the inside frames
    (X-ray: gone out), the knot events)."""
    n = len(ts)
    full = ch.pop("_full", None)
    inside = np.isfinite(ch["len"]) & np.isnan(c["mL"])   # paw-8wf5c: no mask because it went all the way in (mask_scene)
    if inside.any():   # the entry at the base: the last measured base held (ponytail: never moved with the camera while inside)
        last = np.maximum.accumulate(np.where(np.isfinite(c["bx"]), np.arange(n), -1))
        q = np.flatnonzero(inside & (last >= 0))
        for k in ("bx", "by", "w"):
            c[k][q] = c[k][last[q]]
        c["ex"][inside], c["ey"][inside], c["vis"][inside] = c["bx"][inside], c["by"][inside], 0.0
    ch["vis"] = c["vis"]
    got = np.isfinite(ch["len"])
    why = np.full(n, float(WHY["lost"]))
    why[got] = np.where(ch["in_conf"][got] >= CONF_MIN, WHY["seen"], WHY["low"])
    why[got & ~np.isfinite(ch["in"])] = WHY["hidden"]
    why[inside] = WHY["out"] if rec.get("xray") else WHY["inside"]
    ch.update(bx=c["bx"], by=c["by"], ex=c["ex"], ey=c["ey"], w=c["w"], why=why)
    if rec.get("xray") and full is not None:
        ch.update(xray_geom(c, ch["len"], full))
    gr = grip_scene(c, c["mconf"], rec.get("l_full_w") or math.nan)   # vNEXT (paw-b52d): only a split shaft gets these
    if gr is not None:
        ch.update(gr[0])
        rec["grip"] = gr[1]
    events = [{"t_ms": e["t_ms"], "kind": "knot", "dir": e["dir"], "label": f"knot {e['dir']}", "source": "shaft"}
              for e in knot_events(ts, ch["knot"])] if "knot" in rec else []
    return inside, events
