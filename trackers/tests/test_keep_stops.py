"""paw-jxtzt: Flow keeps a stop where the stroke stopped (owner: "flow hates being in one place")."""
import numpy as np
from pawtrack.pipeline import local_normalize, to_points
from pawtrack.trackers import flow_field as FF

FPS, T = 30.0, np.arange(0, 12000, 1000 / 30)


def _field(pos):
    """A field whose main motion is d(pos): the left half moves with it, the right half stands (the per-frame median is the camera)."""
    v = np.r_[0, np.diff(pos)]
    B = np.zeros((len(pos), 8, 10, 2), np.float32)
    B[:, :, :3, 1] = v[:, None, None]
    return list(B)


def _p(**k):
    from pawtrack.cli import PIPE_PARAMS, SCENE_PARAMS, FOLD_PARAMS
    from pawtrack.registry import coerce, load
    return coerce(load()["flow_field"].schema(PIPE_PARAMS + SCENE_PARAMS + FOLD_PARAMS), {"flow_channel": "strongest", **k})


def _stroke(t):   # strokes of 0.8 s to 5 s, then fully in until the end; more way in than out, as a real shot
    return np.where(t < 5000, 40 * (1 - np.cos(2 * np.pi * t / 800)) / 2, 0) + np.interp(t, [0, 5000, 12000], [6, 0, 0])


def _signal(**k):
    x = FF.field_signal(T, _field(_stroke(T)), [], _p(**k))
    x = x if np.corrcoef(x[:140], _stroke(T)[:140])[0, 1] > 0 else -x
    return (x - x[10:140].min()) / np.ptp(x[10:140])


def test_a_stop_stays_where_the_stroke_stopped():
    on, off = _signal(), _signal(flow_stops=False)
    late = T > 6500
    assert abs(on[late].mean()) < 0.12 and np.ptp(on[late]) < 0.02, (on[late].mean(), np.ptp(on[late]))
    assert off[late].mean() > 0.35, "the plain high-pass goes back to the middle"


def test_a_scene_without_a_stop_is_as_before():
    pos = 40 * np.sin(2 * np.pi * T / 800)
    a, b = (FF.field_signal(T, _field(pos), [], _p(flow_stops=s)) for s in (True, False))
    assert np.array_equal(a, b)
    v = FF.field_pca(np.stack(_field(pos)))[0]
    assert FF.keep_stops(T, v, 0.2, FPS) is None
    assert FF.keep_stops(T, np.zeros(len(T)), 0.2, FPS) is None, "nothing moves at all"


def test_a_still_picture_reads_what_still_says():
    still = {}
    v = FF.field_pca(np.stack(_field(_stroke(T))), still=still)[0]
    assert np.allclose(v[T > 5200], still["still"][0], atol=1e-6) and abs(still["still"][0]) > 1e-4


def test_the_size_window_seats_a_hold_beside_its_strokes():
    v = np.where(T < 5000, 0.5 + 0.5 * np.cos(2 * np.pi * T / 800), 0.03)
    seat, plain = (local_normalize(v, 90, floor=0.75, seat=s) for s in (True, False))
    assert seat[-60:].max() < 0.1 and abs(plain[-60:].mean() - 0.5) < 0.05
    assert np.allclose(seat[:90], plain[:90])


def test_the_points_leave_a_stop_when_the_picture_does():
    """In to 2.0 s, still to 2.6 s, then out: the hold's second point sits where the motion starts."""
    pos = np.interp(T, [0, 400, 800, 1200, 1600, 2000, 2600, 2900, 3300, 3700, 4100, 12000], [0, 40, 0, 40, 0, 0, 0, 40, 0, 40, 0, 0])
    p = _p(pipe_hold_ms=300)
    x = FF.field_signal(T, _field(pos), [], p)
    x = x if np.corrcoef(x, pos)[0, 1] > 0 else -x
    q = [a for a in to_points(T, (x - x.min()) / np.ptp(x), p) if 1500 <= a["at"] <= 3000]
    low = [a["at"] for a in q if a["pos"] < 25]
    assert low and low[0] < 1800 and 2450 <= low[-1] <= 2700, q
