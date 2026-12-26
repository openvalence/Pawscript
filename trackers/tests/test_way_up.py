"""paw-7v261: on animation the picture model says which of Flow's shots came out upside down (pawtrack/way_up.py). The numbers are those of the frozen judge
(anim-judge-2: judge.py, head.npz); without a card, the model or a rendered shot the pass is what it was."""
from pathlib import Path

import numpy as np
import pytest

import make_video as mv
from pawtrack import flow_cache, vram, way_up
from pawtrack import picture_strokes as P
from pawtrack.cli import cmd_track
from pawtrack.progress import Progress
from test_picture_strokes import bare, made_up

JUDGE = way_up.judge      # (conftest.py takes it out of every test)
END, CUT = mv.N * 1000 // mv.FPS, mv.CUT_FRAME * 1000 // mv.FPS
EX = np.load(Path(__file__).parent / "data" / "way_up_example.npz")      # the frozen judge's own numbers


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("v") / "synthetic.mp4"))


@pytest.fixture
def looks(monkeypatch):
    """A card and the model as far as read() asks; the looks made, and the second shot judged upside down."""
    made = []

    def look(video, start, end, prog, head=None):
        made.append((start, end))
        prog(0, 1, stage="pictures")
        return P.Looks(start, np.resize(EX["seen"], (int((end - start) * 7.5 / 1000) + 1, *EX["seen"].shape[1:])), P.weights(head)[1], (start, end), head)
    monkeypatch.setattr(way_up, "judge", JUDGE)
    monkeypatch.setattr(P, "missing", lambda: "")
    monkeypatch.setattr(P, "look", look)
    monkeypatch.setattr(way_up, "decide", lambda shots, q, t, v: [(a[0] >= CUT, .9) for a, _, _ in shots])
    return made


def track(video, emit=lambda e: None, params=None, cuts=(CUT,), **kw):
    return cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": END, "cuts": list(cuts), "params": {"flow_device": "cpu", **(params or {})}, **kw}, emit)


def said(r):
    return [(n["scene_index"], n["data"]) for n in r["notes"] if n["code"] == "way_up"]


def over(r, was, lo=0, hi=100):
    """r is `was` with the second shot turned over, the first as it was."""
    return ([(q["at"], q["pos"]) for q in r["points"]] == [(q["at"], lo + hi - q["pos"] if q["at"] >= CUT else q["pos"]) for q in was["points"]]
            and all(a == b if a[0] < CUT or a[1] is None else abs(a[1] + b[1] - 1) < 2e-4 for a, b in zip(r["samples"], was["samples"])))


def made_shots():
    """Four shots, 24 to 60 frames a second, and one drawn on twos, some with the pictures against them (way -1): script, field and read speed."""
    g, shots, q, tt, v, t0 = np.random.default_rng(7), [], [], np.arange(0, 28000, 1000 / 30), np.zeros(840), 0.
    for fps, n, held, way in ((30, 150, 1, -1), (60, 300, 1, 1), (24, 120, 1, -1), (30, 40, 1, -1), (24, 140, 2, -1)):
        t = np.round(t0 + np.arange(n) * 1000 / fps)
        s = -np.cos(2 * np.pi * (t - t0) / 700)      # out at 350 ms, as the script below
        F = g.normal(0, .3, (n, 11, 20, 2)).astype(np.float32)
        F[:, 3:8, 6:14, 1] += (np.gradient(s) * -9 * way)[:, None, None].astype(np.float32)
        shots.append((t, F, np.where(np.arange(1, n) % held == 0, 40., 1.)))
        k = np.arange(t[0], t[-1], 350.)
        q.append(np.c_[k, np.where(np.arange(len(k)) % 2, 85, 12)])
        v[tt >= t0] = way * 300 * np.sin(2 * np.pi * (tt[tt >= t0] - t0) / 700)
        t0 = t[-1] + 1000 / fps
    return shots, np.concatenate(q), tt, v + g.normal(0, 200, len(tt))


def test_decides_as_the_frozen_judge():
    got = way_up.decide(*made_shots())
    np.testing.assert_allclose([p for _, p in got], EX["chance"], rtol=1e-9)
    assert [t for t, _ in got] == EX["turn"].tolist() and any(EX["turn"]) and not all(EX["turn"])
    assert EX["chance"][-1] > way_up.GATE and not EX["turn"][-1]      # drawn: never, however sure


def test_the_nets_read_as_the_frozen_ones():
    k = P.Looks(0, EX["seen"], P.weights(way_up.HEAD)[1], (0, 2134), way_up.HEAD).at([1000])
    assert set(k.p) == {"vel"}
    np.testing.assert_allclose(k.p["vel"], EX["vel"], atol=.01)


def test_a_judged_shot_is_turned_over_points_and_signal(video, looks):
    was = track(video, params={"flow_way_up": False})
    assert not looks and not said(was)
    ev = []
    r = track(video, emit=ev.append)
    n = [e["done"] for e in ev if e["type"] == "progress"]
    assert n == sorted(n) and "pictures" in {e.get("stage") for e in ev}
    assert over(r, was) and said(r) == [(1, {"chance": .9})] and len(looks) == 1
    assert [s["sign"] for s in r["scenes"]] == [s["sign"] for s in was["scenes"]]      # the tracker's reading, no flip of the scene
    # Invert and the output range act on what was read, turned over or not
    p = {"pipe_invert": True, "pipe_pos_min": 20, "pipe_pos_max": 61}
    assert over(track(video, params=p), track(video, params={**p, "flow_way_up": False}), 20, 61)


def test_a_shot_it_doubts_stays_as_it_is_and_says_so(video, looks, monkeypatch):
    was = track(video, params={"flow_way_up": False})

    def doubt(r):
        return [s.get("upside_down") for s in r["scenes"]]
    for chance, says in ((way_up.DOUBT, None), (.684, .68), (way_up.GATE, way_up.GATE), (.9, None)):      # (.9 and not turned over: a drawn shot)
        monkeypatch.setattr(way_up, "decide", lambda s, q, t, v, c=chance: [(False, .2), (False, c)])
        r = track(video)
        assert doubt(r) == [None, says] and r["points"] == was["points"] and not said(r)
    monkeypatch.setattr(way_up, "decide", lambda s, q, t, v: [(True, .9), (False, .7)])
    assert doubt(track(video)) == [None, .7]
    monkeypatch.setattr(way_up, "rate", lambda t, d: 16. if t[0] == CUT + 1000 else 30.)
    monkeypatch.setattr(way_up, "decide", lambda s, q, t, v: [(False, .7)] * 3)
    r = track(video, cuts=(CUT, CUT + 1000))
    assert doubt(r) == [.7, .7, None]      # nor a drawn one


def test_judges_the_script_as_read_not_as_inverted(video, looks, monkeypatch):
    q = []
    monkeypatch.setattr(way_up, "decide", lambda s, x, t, v: q.append(x) or [(False, .1)] * len(s))
    track(video), track(video, params={"pipe_invert": True})
    assert len(q[0]) > 8 and np.array_equal(q[0][:, 0], q[1][:, 0]) and np.abs(q[0][:, 1] - q[1][:, 1]).max() <= 1


def test_looks_once_whatever_is_set_after(video, looks):
    r = track(video)
    for p in ({}, {"flow_smooth_ms": 90}, {"flow_width": 128}):
        track(video, params=p)
    again = track(video, field=r["field"])
    track(video, cuts=(2000, CUT), field=r["field"])
    assert len(looks) == 1 and again["points"] == r["points"] and said(again) == said(r)
    # a pass that was not judged is not on a new cut either
    (flow_cache.DIR / flow_cache.detect_name(video) / "looks-way_up.npz").unlink()
    assert not said(track(video, field=r["field"])) and len(looks) == 1
    assert not (flow_cache.DIR / r["field"] / "looks.npz").exists()      # the live action's are another file


def test_drawn_shots_and_live_action_are_not_looked_at(video, looks, monkeypatch):
    track(video, live=True, params={"flow_strokes": "plain"})
    for drawn in (lambda t: True, lambda t: t[0] < CUT):      # all of it, half of it
        monkeypatch.setattr(way_up, "rate", lambda t, d: 16. if drawn(t) else 30.)
        assert not said(track(video, cuts=(CUT,)))
    assert not looks
    monkeypatch.setattr(way_up, "rate", lambda t, d: 16. if t[0] == CUT else 30.)
    track(video, cuts=(CUT, CUT + 1000))
    assert len(looks) == 1


def test_what_stops_it_leaves_the_pass_and_one_line(video, looks, monkeypatch, capfd, tmp_path):
    was = bare(track(video, params={"flow_way_up": False}))

    def says(why):
        capfd.readouterr()
        r, err = bare(track(video)), capfd.readouterr().err
        assert r == was and err.count("no shot is checked for its way up") == 1 and why in err

    def full(*a):
        raise vram.OutOfVram("only 0.3 GB is free")
    monkeypatch.setattr(P, "look", full)
    says("0.3 GB")
    monkeypatch.setattr(P, "look", lambda v, a, b, prog, head: P.Looks(a, np.zeros((2, 4, 9), np.float32), P.weights(head)[1], (a, b), head))
    says("RuntimeError")      # what was seen is of no use
    monkeypatch.undo()
    monkeypatch.setattr(flow_cache, "DIR", tmp_path / "flow2")
    monkeypatch.setattr(way_up, "judge", JUDGE)
    monkeypatch.setattr(P, "EYES", tmp_path / "none.safetensors")
    says("not downloaded")


def test_esc_in_the_look_keeps_the_whole_pass(video, looks, monkeypatch):
    was = track(video, params={"flow_way_up": False})
    from pawtrack import progress

    def emit(e):
        if e.get("stage") == "pictures":
            progress.CURRENT.stop = True
    r = track(video, emit=emit)
    assert bare(r) == bare(was) and r["field"] == was["field"] and "partial" not in r


def test_sees_as_the_frozen_judge(video, monkeypatch):
    """With the real network on the card."""
    if P.missing():
        pytest.skip(P.missing())
    monkeypatch.setattr(way_up, "judge", JUDGE)
    with monkeypatch.context() as m:
        m.setattr(P, "pictures", lambda *a: iter([(0, made_up(), P.LEN)]))
        q = P.look("", 0, 2134, Progress(lambda e: None), way_up.HEAD).q
    vram.evict([P.NAME])
    assert q.shape == EX["seen"].shape
    assert np.corrcoef(q.ravel().astype(float), EX["seen"].ravel().astype(float))[0, 1] > .999
    ev = []
    track(video, emit=ev.append)
    assert "pictures" in {e.get("stage") for e in ev} and P.NAME not in vram.RESIDENT
