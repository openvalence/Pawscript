"""A hole's clenches over one tagged range -> the frames a Winking modifier pulses on (PROTOCOL vNEXT: `wink`).

Owner 2026-12-14: "Yes, build Winking" (a hole rhythmically clenching and relaxing: the anus, or a vulva). Built the way
the throb job is (throb.py follow: the seed, the LK body pass, held frames, SAM 2.1 on a crop, all over just the tagged
range, never part of Track); only what is measured on the mask and what counts as an event differ:

 measures()  per frame on SAM's mask of the hole (the ring and its opening): its area, the opening (pixels inside it under
             the seed frame's Otsu split: the dark hole, when one shows) and the opening's aperture (its short extent, PCA),
             in the seed frame's body coordinates (body_shape: the body's similarity undone, so a stroke, the body coming
             closer or a camera zoom are not a clench).
 trace()     each channel's log minus the hole at rest (rest(): its REST_Q percentile over REST_MS, so a steady rhythm
             clenched half the time is still measured from open) in its noise sigma (noise_sigma(): from frame to
             frame, never set by the clenches); their mean, negated, in its own noise sigma: > 0 = clenched. Signed: a gape
             is not a clench.
 clenches()  throb.twitches on that trace with the hole's timing: a close (under half to the peak within ONSET_MS) then open
             again (under half within RETURN_MS), over half for >= MIN_WIDTH_MS (a one-frame flicker is not one), >= K / 2 over
             the dips beside it, >= MIN_GAP_MS apart, timed on the new drawing where it closes fastest; size = its height.

The seed: the owner's painted anus (or vulva: the slit part) on a frame in the range, else the tagger's box for either.
run() -> {seed, part?, t, trace, clenches [{at, size}], frames, lost, crop, note?}. Never the balls' scale peaks.
Pure parts (CPU, tested on a synthetic clip, tests/wink_clip.py: sparse quick clenches and a steady 1..2 Hz rhythm of
closes over a few frames, held, opened slowly): measures, body_shape, noise_sigma, rest, trace, clenches.
"""
import math

import numpy as np

from pawtrack import throb
from pawtrack.shaft import _fill

K = 12.0                # a clench's height over the hole at rest, in noise sigma (param wink_k); it stands half that
                        # over the dips beside it. On real SAM over the synthetic clip a still hole's wobble reaches
                        # 4..11.4 (the body's scale and the codec wobble over a few frames) and the faintest clench 14.5
MIN_GAP_MS = 250        # two clenches closer than this are one
ONSET_MS = 800          # it closes from under half to its peak within this (a hold counts: the peak may be at its end)
RETURN_MS = 1000        # and opens again (under half) within this: a hole held shut is not a wink
MIN_WIDTH_MS = 60       # it stays over half its peak at least this long: a one-frame mask flicker is not a wink
REST_MS = 5000          # the hole at rest: over this long (a hole held shut 2 s is under REST_Q of it: it stays a hold)
REST_Q = 60             # its rest: this percentile of each measure over REST_MS: clenched up to ~60 % of the time is still
                        # measured from open (a median would hide a steady rhythm's smaller clenches), while a hole that
                        # gapes (opens wider) every second or two is not raised into looking clenched between its gapes
REST_Z = 0.2533         # how far REST_Q's percentile sits over gaussian noise's middle, in sigma
LABELS = {"anus": "anus", "slit": "pussy"}   # the tagger's parts (partlabel SUGGEST_VOCAB: anus tags; pussy = vulva / slit / cloaca)


def dark_threshold(mask, gray):
    """Otsu split of the gray values inside the seed frame's mask -> threshold, or None when the dark side is < 5 % or
    > 80 % of it (no opening to measure)."""
    import cv2
    v = gray[mask]
    if len(v) < 16:
        return None
    thr, _ = cv2.threshold(v.reshape(-1, 1).astype(np.uint8), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    share = float((v <= thr).mean())
    return float(thr) if 0.05 <= share <= 0.8 else None


def measures(mask, gray, thr):
    """bool mask + gray crop + the opening's threshold (None: none shows) -> (area, opening px, aperture px) in its px;
    the opening's two are NaN without a threshold, 0 when it is shut; all NaN when the mask is (nearly) empty."""
    a = float(mask.sum())
    if a < 8:
        return (np.nan,) * 3
    if thr is None:
        return a, np.nan, np.nan
    ys, xs = np.nonzero(mask & (gray <= thr))
    if len(xs) < 3:
        return a, float(len(xs)), 0.0
    w = np.linalg.eigvalsh(np.cov(np.vstack([xs, ys])))
    return a, float(len(xs)), math.sqrt(12 * max(w[0], 0))


def body_shape(masks, conf, crops, k0, M, box, crop_wh, f):
    """SAM masks on the crop -> per frame (area, opening, aperture) in the seed frame's body px (throb.body_shape's
    mapping: the crop's scale and the frame's body similarity M undone). The opening's threshold comes from the seed
    frame k0. Frames under throb.CONF_MIN are NaN."""
    import cv2
    x0, y0, x1, y1 = box
    cw, ch = crop_wh
    s2 = (x1 - x0) / cw / f * (y1 - y0) / ch / f
    gray = lambda c: cv2.cvtColor(c, cv2.COLOR_BGR2GRAY) if c.ndim == 3 else c
    m0 = masks[k0] if k0 < len(masks) else None
    thr = dark_threshold(m0, gray(crops[k0])) if m0 is not None and conf[k0] >= throb.CONF_MIN else None
    out = np.full((len(masks), 3), np.nan)
    for k, (m, cf) in enumerate(zip(masks, conf)):
        if m is None or cf < throb.CONF_MIN:
            continue
        ar, op, ap = measures(m, gray(crops[k]), thr)
        Mi = M[k] if np.isfinite(M[k]).all() else np.array([[1.0, 0, 0], [0, 1.0, 0]])
        bs2 = abs(np.linalg.det(Mi[:, :2]))
        out[k] = (ar * s2 / bs2, op * s2 / bs2, ap * math.sqrt(s2 / bs2))
    return out


def rest(t, x):
    """The hole at rest around each frame: x's moving REST_Q-th percentile over REST_MS. A clench only makes it smaller,
    so its rest is over the middle (a median would sit in a steady rhythm's clenches and hide the smaller ones)."""
    from scipy.ndimage import percentile_filter
    return percentile_filter(_fill(x), REST_Q, size=max(3, int(round(REST_MS / max(throb._dt(t), 1))) | 1), mode="reflect")


def trace(t, area, opening=None, aperture=None):
    """Per-frame hole measures (body coordinates; NaN = lost) -> the clench trace: the channels (log area, log 1 +
    opening, log 1 + aperture) minus their rest() in noise sigma (noise_sigma), their mean negated (> 0 = clenched), over
    its own noise sigma (K is in the trace's noise however many channels show); NaN where all are lost."""
    t = np.asarray(t, float)
    Z = []
    with np.errstate(all="ignore"):
        raw = [np.log(np.asarray(area, float))] + [np.log1p(np.asarray(x, float)) for x in (opening, aperture) if x is not None]
    for x in raw:
        lost = ~np.isfinite(x)
        if lost.all():
            continue
        z = _fill(x) - rest(t, x)
        z[lost] = np.nan
        sd = throb.noise_sigma(z)
        if sd < 1e-6:   # flat (a shut opening on every frame): no information
            continue
        Z.append(z / sd + REST_Z)   # the rest's own noise back on 0
    if not Z:
        return np.full(len(t), np.nan)
    with np.errstate(all="ignore"):
        e = -np.nanmean(np.vstack(Z), 0)
    return e / max(throb.noise_sigma(e), 1e-9)


def clenches(t, e, new=None, k=K, a=None, b=None):
    """Clench events on trace e (trace()) -> [{"at", "size"}] (throb.twitches with the hole's timing)."""
    return throb.twitches(t, e, new, k, a, b, gap=MIN_GAP_MS, ret=RETURN_MS, onset=ONSET_MS, width=MIN_WIDTH_MS, prominence=k / 2,
                          own_rise=True)


def run(video, a, b, seed, p=None, emit=lambda d, t, **k: None):
    """The hole's clenches over [a, b] ms. seed: {poly (>= 3 points, 0..1), t_ms} (his painted anus / vulva) or None (the
    tagger's). -> {seed: "painted" | "tagger" | None, part? (the tagger's: anus | slit), t, trace, clenches, frames, lost,
    crop?, sam_ms?, note?}; no seed: clenches [] and a note."""
    from pawtrack.partlabel import SUGGEST_VOCAB
    p = p or {}
    k = float(p.get("wink_k", K))
    return throb.follow(video, a, b, seed, emit, stage="wink", word="hole", model=p.get("wink_model", "small"),
                        measure=body_shape, trace_of=trace, key="clenches", labels=LABELS,
                        vocab=SUGGEST_VOCAB,
                        find=lambda t, e, new, a, b, _: clenches(t, e, new, k, a, b))
