"""paw-bu73p: the quick pass on live action with 'flow strokes' reads them with the shipped nets (pawtrack/flow_strokes.py), and only there."""
from pathlib import Path

import numpy as np
import pytest

import make_video as mv
from pawtrack import flow_strokes as L
from pawtrack.cli import cmd_track

END, CUT = mv.N * 1000 // mv.FPS, mv.CUT_FRAME * 1000 // mv.FPS
OFF = {"held_retime": "off"}   # as the app sends it with Live action on


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("v") / "synthetic.mp4"))


def track(video, cuts=(CUT,), frames=None, a=0, b=END, params=None, **kw):
    return cmd_track({"video": video, "tracker": "flow_field", "start_ms": a, "end_ms": b, "cuts": None if cuts is None else list(cuts),
                      "params": {"flow_device": "cpu", "flow_strokes": "flow strokes", **OFF, **(params or {})}, **kw}, frames.append if frames is not None else lambda e: None)


def bare(r):
    return {k: v for k, v in r.items() if k != "field"}


def test_reads_the_field_as_in_teaching():
    """One shot of a teaching video (numbers only): the nets' input is teaching's own to the bit, the answer and the turns too."""
    z = np.load(Path(__file__).parent / "data" / "flow_strokes_example.npz")
    tg, X, S = L.inputs(z["T"], z["B"], float(z["end"]))
    np.testing.assert_allclose(tg, z["tg"], atol=1e-9)
    assert np.array_equal(X, z["X"])
    np.testing.assert_allclose(S, z["S"], atol=1e-6)
    np.testing.assert_allclose(L.predict(X, S), z["A"], atol=5e-3)   # (the shipped weights are half precision)
    q = np.array(L.strokes(z["T"], z["B"], float(z["end"])))
    np.testing.assert_allclose(q[:, 0], z["at"] * 1000, atol=1)
    assert np.array_equal(q[:, 1], z["ps"]) and len(q) == 9


def test_long_and_short_shots():
    rng = np.random.default_rng(0)
    T = np.arange(0, 40000, 40)   # 25 a second, longer than two windows
    B = rng.normal(0, .1, (len(T), 11, 20, 2)) + np.sin(2 * np.pi * T / 800)[:, None, None, None] * (np.arange(11) > 5)[None, :, None, None] * [0, 2]
    q = L.strokes(T, B, 40000)
    assert 60 <= len(q) <= 104 and all(b[0] > a[0] and a[1] != b[1] for a, b in zip(q, q[1:]))
    assert L.strokes(T[:10], B[:10], 400) == [] and L.strokes(T[:1], B[:1], 40) == []


def test_live_action_plays_the_finished_turns(video):
    ev = []
    r = track(video, live=True, frames=ev)
    assert r["levels"] == "points" and "confidence" not in r and len(r["scenes"]) == 2
    assert len(r["points"]) >= 12 and {q["pos"] for q in r["points"]} == {10, 90}
    v = dict((t, x) for t, x in r["samples"])
    assert all(abs(v[min(v, key=lambda t: abs(t - q["at"]))] * 100 - q["pos"]) < 12 for q in r["points"] if q["at"] not in (0, CUT))
    assert sum(e["type"] == "frame" for e in ev) == mv.N
    # the detector's own cuts, the video read once: the same path
    assert track(video, None, live=True)["levels"] == "points"


def test_the_kept_field_gives_it_again_on_other_cuts(video):
    a = track(video, live=True)
    assert track("gone.mp4", live=True, field=a["field"])["points"] == a["points"]
    assert track("gone.mp4", [2000, CUT], live=True, field=a["field"])["points"] == track(video, [2000, CUT], live=True)["points"]


def test_range_and_invert_act_on_them(video):
    a, b = track(video, live=True), track(video, live=True, params={"pipe_invert": True, "pipe_pos_min": 20, "pipe_pos_max": 60})
    assert [q["at"] for q in a["points"]] == [q["at"] for q in b["points"]]
    assert [{90: 24, 10: 56}[q["pos"]] for q in a["points"]] == [q["pos"] for q in b["points"]]


def test_anything_else_is_the_plain_pass(video, monkeypatch, capfd):
    plain = track(video, params={"flow_strokes": "plain"})
    assert "levels" not in plain and "confidence" in plain
    assert bare(track(video, live=True, params={"flow_strokes": "plain"})) == bare(plain)   # turned off
    monkeypatch.setattr(L, "strokes", lambda *a: pytest.fail("no Live action, no nets"))
    monkeypatch.setattr(L, "nets", lambda: pytest.fail("not even loaded"))
    assert bare(track(video)) == bare(plain)
    capfd.readouterr()
    small = track(video, live=True, params={"flow_cell": 16})   # not the field it was taught on
    assert "levels" not in small and capfd.readouterr().err.count("plain reading, not the flow strokes (flow_cell changed)") == 1


@pytest.mark.parametrize("file", ["gone", "damaged"])
def test_without_its_weights_the_plain_pass(video, tmp_path, monkeypatch, capfd, file):
    w = tmp_path / "w.npz"
    if file == "damaged":
        w.write_bytes(L.WEIGHTS.read_bytes()[:5000])
    monkeypatch.setattr(L, "WEIGHTS", w)
    monkeypatch.setattr(L, "_NETS", None)
    capfd.readouterr()
    got = track(video, live=True)
    assert capfd.readouterr().err.count("the weights did not load") == 1
    assert bare(got) == bare(track(video, params={"flow_strokes": "plain"}))


def test_flow_timing_under_a_track_reads_them_only_where_asked(monkeypatch):
    from pawtrack.cli import FlowTiming
    monkeypatch.setattr(L, "nets", lambda: pytest.fail("not asked for"))
    assert not L.wanted(FlowTiming().p) and FlowTiming()._model([0, 40], None, 80) is None
