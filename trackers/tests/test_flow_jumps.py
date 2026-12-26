"""paw-7ired: strokes drawn as one-frame jumps between held drawings (owner: "it's also 1 frame from out to in so it's difficult")."""
import numpy as np
from pawtrack.loops import held_from_diffs, retime
from pawtrack.trackers import flow_field as FF

FPS = 30.0
T = np.arange(210) * 1000 / FPS


def _strokes():
    """10 strokes of 21 frames: out for 11, then in from one frame to the next, a small settle, in for 10 -> the position, 0 (in) .. 1."""
    one = np.r_[np.full(11, 1.0), np.full(4, 0.15), np.full(6, 0.0)]
    return np.tile(one, 10)


def _field(pos, short=0.45):
    """Flow's field of it: the jump in is measured `short` (the real thing: a jump too large to follow)."""
    d = np.r_[0, np.diff(pos)] * 10
    d[d < -5] *= short
    B = np.zeros((len(pos), 8, 10, 2), np.float32)
    B[:, :, :3, 1] = -d[:, None, None]
    return list(B)


def _p(**k):
    from pawtrack.cli import FOLD_PARAMS, PIPE_PARAMS, SCENE_PARAMS
    from pawtrack.registry import coerce, load
    return coerce(load()["flow_field"].schema(PIPE_PARAMS + SCENE_PARAMS + FOLD_PARAMS), {"flow_channel": "strongest", **k})


def _read(**k):
    pos = _strokes()
    x = FF.field_signal(T, _field(pos), np.where(np.abs(np.diff(pos)) > 0, 60.0, 0.0), _p(**k))
    return pos, x if np.corrcoef(x, pos)[0, 1] > 0 else -x


def test_a_long_hold_is_held_then_jumps():
    new = np.zeros(30, bool)
    new[[0, 2, 4, 15, 17]] = True
    v = np.where(np.arange(30) < 15, 1.0, 0.0)
    v[:4] = [0, 0, .5, .5]
    t = np.arange(30.0)
    r = retime(t, v, new, 2)
    assert np.all(r[4:14] == 1) and r[14] == 0.5 and r[15] == 0, r[:18]
    assert np.allclose(r[:5], [0, .25, .5, .75, 1]), "between drawings of the usual length: a ramp, as before"
    old = retime(t, v, new)
    assert 0.4 < old[10] < 0.5, "without the step the hold was a slide"
    n = np.where(np.arange(30) == 20, np.nan, v)
    assert np.isnan(retime(t, n, new, 2)[20])


def test_what_goes_out_comes_back_in():
    v = np.zeros(210)
    v[5::21], v[16::21] = 10.0, -4.0
    b = FF.balance(v, FPS)
    assert abs(b.sum()) < 0.5 * abs(v.sum()), (b.sum(), v.sum())
    assert np.array_equal(b == 0, v == 0), "a still frame stays still"
    one = np.where(np.arange(210) < 60, 1.0, 0.0)
    assert np.allclose(FF.balance(one, FPS)[:20], 1), "one way only (an insertion): nothing to even out"
    push = np.where(np.arange(210) % 10 == 0, -0.8, 1.0)
    assert np.array_equal(FF.balance(push, FPS), push), "a slow push in with small steps back is one move: left"
    even = np.zeros(210)
    even[5::42], even[26::42] = 10.0, -10.0
    assert np.allclose(FF.balance(even[:120], FPS), even[:120]), "one stroke more one way than back (it starts out and ends in): left as it is"


def _early(x, pos):
    """Per stroke, how many frames before its drawn jump in the signal passes its middle on the way in."""
    s = x[42:168]
    mid = (np.percentile(s, 5) + np.percentile(s, 95)) / 2
    down = [i for i in range(43, 168) if x[i - 1] >= mid > x[i]]
    jump = [i for i in range(43, 168) if pos[i - 1] == 1 and pos[i] < 1]
    assert len(down) == len(jump) == 6, (down, jump)
    return [b - a for a, b in zip(down, jump)]


def test_a_jumped_stroke_goes_in_at_its_jump(monkeypatch):
    pos, x = _read()
    assert max(map(abs, _early(x, pos))) <= 2, _early(x, pos)
    monkeypatch.setattr(FF, "retime", lambda t, v, new, step=None: retime(t, v, new))   # as before: a slide over the whole hold
    pos, was = _read()
    assert max(_early(was, pos)) >= 4, _early(was, pos)
