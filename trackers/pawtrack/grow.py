"""How much a painted part grows or stretches over one modifier's span -> the series a modifier's strength follows (PROTOCOL
vNEXT: `grow`; paw-5q927, owner 2026-12-17: "kinda all 3, no reason I can't map it to anything?").

The throb job's pipeline (throb.follow: the seed, the LK body pass, held frames, SAM 2.1 on a crop, only over the span,
never part of Track); only the measure differs:

 stretch()  per frame, the part's area and its length (body coordinates: a stroke, the body coming closer or a camera zoom
            are not growth), each as its log minus its TREND_MS moving median (throb's idea: its slow drift and pose changes
            left out); their mean in percent: > 0 = bigger or longer than it has been, NaN where both are lost.

The seed: his painting of the part on a frame in the span, else the tagger's box for it (`part` in the request's params: a
taxonomy part, partlabel SUGGEST_VOCAB names it). run() -> {seed, part, t, trace (the stretch), frames, lost, crop?, note?}.
Pure part (CPU, tests/test_grow.py; the run on throb's synthetic clip): stretch.
"""
import warnings

import numpy as np

from pawtrack import throb
from pawtrack.shaft import _fill

TREND_MS = throb.TREND_MS   # the part's slow drift: a stretch lasting under half of this stands out of it


def stretch(t, area, length, *_):
    """Per-frame area and length (NaN = lost) -> the part's stretch: the mean of log(area) and log(length), each minus
    its TREND_MS moving median, in percent (the answer keeps two decimals); NaN where both are lost."""
    Z = []
    for x in (area, length):
        with np.errstate(all="ignore"):
            x = np.log(np.asarray(x, float))
        lost = ~np.isfinite(x)
        if lost.all():
            continue
        z = _fill(x) - throb.moving_median(t, x, TREND_MS)
        z[lost] = np.nan
        Z.append(z)
    if not Z:
        return np.full(len(t), np.nan)
    with warnings.catch_warnings():   # a frame where both are lost: NaN, said once by numpy otherwise
        warnings.simplefilter("ignore", RuntimeWarning)
        return 100 * np.nanmean(np.vstack(Z), 0)


def run(video, a, b, seed, p=None, emit=lambda d, t, **k: None):
    """The part's stretch over [a, b] ms. seed: {poly (>= 3 points, 0..1), t_ms} (his painting) or None (the tagger's box
    for p["part"], default the penis). -> {seed, part, t, trace, frames, lost, crop?, sam_ms?, note?}; no seed: an empty
    trace and a note."""
    from pawtrack.partlabel import SUGGEST_VOCAB
    p = p or {}
    part = str(p.get("part") or "penis")
    if part not in SUGGEST_VOCAB:
        raise ValueError(f"part: one of {', '.join(sorted(SUGGEST_VOCAB))}")
    out = throb.follow(video, a, b, seed, emit, stage="grow", word=part, model=p.get("grow_model", "small"),
                       trace_of=stretch, key="events", labels={part: part}, vocab=SUGGEST_VOCAB, find=lambda *_: [])
    out.pop("events", None)
    out["part"] = part
    return out
