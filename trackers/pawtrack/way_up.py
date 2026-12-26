"""The quick pass on animation: which shots did Flow read upside down (paw-7v261)?

On rendered animation Flow finds the strokes, but about one shot in five comes out the wrong way up. Two things say so: does the speed four small nets
read from the pictures go with Flow's strokes or against them, and Flow's own motion on the way out: does it go up in the picture, grow, take the camera
along. Their weighted sum is the odds, with no bias: turned over, every term changes its sign. A shot is turned over only when that is sure (GATE).
The eyes are picture_strokes' own (look(): one look at the video, on the card), with other nets behind them (way_up.npz). Drawn shots, DRAWN new pictures a
second or fewer, are never judged; where they fill half of the range or more, nothing is, and the video is not looked at.

Judge and weights are anim-judge-2 as it was frozen (branch anim-judge, experiments/animjudge), made on 25 December 2026: anim-judge-1's recipe, seeds and
videos (51 animated and the 30 live ones of picture_strokes), on picture_strokes' new squeeze. The scripters held out: 18 shots put right, 2 spoilt, turn F1
.626 to .659; anim-judge-1: 19, 2, .661, and on 13 sealed videos, which anim-judge-2 was not tried on, 4, 1 and +.036. tests/test_way_up.py holds the two
together."""
import sys
from pathlib import Path

import numpy as np

from pawtrack import flow_cache, vram
from pawtrack.loops import held_from_diffs
from pawtrack.picture_strokes import Looks, read

HEAD = Path(__file__).with_name("way_up.npz")
# net, up, top, grow, cam
WEIGHTS = np.array([1.338770222466911, 0.534559864411262, -0.19931724106371432, 0.7283229759175462, 0.05153165800315705])
SPREAD = np.array([0.980230114668226, 0.43555781260076454, 0.24575242798053054, 0.33947620105394954, 0.41170488255137705])
GATE, DRAWN = .75, 16.
# not turned over, yet more likely upside down than not: the app marks the shot "?" (51 learning videos, scripters held out: 58 of the 667 shots it may judge; of the 23 a
# human script settles, 14 were upside down; from .5 on it would be 105 shots for 4 more)
DOUBT = .6
LAGS = np.arange(-80, 81, 10)     # ms; past 100 a delay is half a fast stroke, a flip by another name


def rate(t, diffs):
    """A shot's new pictures a second by its usual step: t its frames' ms, diffs the change from frame to frame."""
    h = held_from_diffs(diffs) if len(diffs) >= 2 else None
    return 1000 * (len(t) - 1) / max(1, t[-1] - t[0]) / (h["step"] if h else 1)


def _agree(q, a, b, tt, v):
    """Script q (n, 2) against the read speed v at tt in [a, b] -> r as it is, r the other way up, each at its best delay."""
    k = (tt >= a) & (tt <= b)
    t, w = tt[k], v[k]
    if k.sum() < 45 or w.std() < 1e-9 or len(q) < 2:
        return 0., 0.
    w = w - w.mean()
    X = np.stack([np.gradient(np.interp(t - L, q[:, 0], q[:, 1])) for L in LAGS])
    X -= X.mean(1, keepdims=True)
    r = np.nan_to_num(X @ w / np.maximum(np.sqrt((X * X).sum(1) * (w * w).sum()), 1e-12))
    return float(r.max()), float(-r.min())


def _motion(t, F, q, a, b):
    """Of Flow's motion on the way out: how much goes up in the picture, the same for the upper half of what moves, does it grow, does the camera go along."""
    i, j = np.searchsorted(t, [a, b + .5])
    i += 1      # the first frame's motion is the cut
    if j - i < 8:
        return np.zeros(4)
    f = np.gradient(np.interp(t[i:j], q[:, 0], q[:, 1]))
    if f.std() < 1e-9:
        return np.zeros(4)
    f = (f - f.mean()) / f.std()
    G = np.asarray(F[i:j], np.float32)
    cam = np.median(G.reshape(len(G), -1, 2), 1)
    A = np.tensordot(f, G - cam[:, None, None], (0, 0)) / len(f)
    E = np.linalg.norm(A, axis=2)
    s = E.sum() + 1e-9
    yy, xx = np.meshgrid(np.linspace(0, 1, E.shape[0]), np.linspace(0, 1, E.shape[1]), indexing="ij")
    cy, cx = (E * yy).sum() / s, (E * xx).sum() / s
    grow = ((A[..., 1] * (yy - cy) + A[..., 0] * (xx - cx)) / (np.hypot(yy - cy, xx - cx) + 1e-3)).sum() / s
    return np.array([-A[..., 1].sum() / s, -(A[..., 1] * (yy <= cy)).sum() / s, grow, np.clip(-np.mean(f * cam[:, 1]) * E.size / s, -1, 1)])


def decide(shots, q, tt, v):
    """shots [(t, field, diffs)]: each one's frames (ms), their field rows, the change between them; q (n, 2) the whole script (ms, 0 in .. 100 out);
    v the read speed at tt -> [(turn it over, the chance that it is upside down)]."""
    out = []
    for t, F, D in shots:
        r, over = _agree(q, t[0], t[-1], tt, v)
        p = 1 / (1 + np.exp(np.r_[r - over, _motion(t, F, q, t[0], t[-1])] / SPREAD @ WEIGHTS))
        out.append((bool(p > GATE and rate(t, D) > DRAWN), float(p)))
    return out


def judge(video, start, end, prog, shots, q, again=False):
    """decide() on [start, end) ms of the video | None: nothing to judge, or it cannot look (one line in the log says why). What was seen is kept by the
    video alone, in the folder of Detect's flow: a second pass, other cuts and other Flow settings look at nothing again. again: a finished pass made
    again on other cuts: judged only from what is kept, as that pass was or was not."""
    length = np.array([t[-1] - t[0] for t, _, _ in shots])
    # a drawn video has shots with a new picture every frame too (a pan, a title): on nine of them the judge turned ten over, none that a person's
    # script calls right. So half of the time drawn, or more: left as it is (of the rendered videos .4 at most)
    if len(q) < 2 or length[[rate(t, D) <= DRAWN for t, _, D in shots]].sum() >= length.sum() / 2:
        return None

    was = prog.done

    def tick(n, total, stage=None):
        prog(was + n, was + total, stage=stage)      # on top of the frames: done never steps back
        if prog.stop:      # Esc: the strokes are all there, only this look is left out
            prog.stop = False
            raise RuntimeError("stopped")
    try:
        home = flow_cache.DIR / flow_cache.detect_name(video)
        if again:
            looks = Looks.load(home, start, end, HEAD)
        else:
            looks = read(video, start, end, tick, home, HEAD, "no shot is checked for its way up")
        if not looks:
            return None
        home.mkdir(parents=True, exist_ok=True)
        looks.save(home)
        looks.at([c for c in (*(t[0] for t, _, _ in shots), end) if looks.span[0] < c < looks.span[1]])
        return decide(shots, q, looks.t, looks.p["vel"])
    except Exception as e:  # noqa: BLE001 -- anything but a broken driver, as read(): the pass stands without it
        if vram.is_fatal(e):
            raise
        print(f"pawtrack: flow_field: no shot is checked for its way up ({e!r})", file=sys.stderr)
        return None
