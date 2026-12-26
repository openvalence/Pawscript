"""paw-bu73p: the quick pass on live action reads strokes and depth with the picture model (pawtrack/picture_strokes.py); where that cannot run, the plain
pass. The nets' part runs here with stored looks; what needs Meta's network (Settings > Models) and a card is skipped without them."""
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

import make_video as mv
from pawtrack import picture_strokes as P
from pawtrack import cli, flow_cache, vram
from pawtrack.cli import cmd_track
from pawtrack.serve import Canceled

END, CUT = mv.N * 1000 // mv.FPS, mv.CUT_FRAME * 1000 // mv.FPS
EX = np.load(Path(__file__).parent / "data" / "picture_strokes_example.npz")   # teaching's own numbers round one cut of a dev video, and of a made up window


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("v") / "synthetic.mp4"))


def track(video, cuts=(CUT,), emit=lambda e: None, params=None, live=True, **kw):
    return cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": END, "cuts": None if cuts is None else list(cuts),
                      "params": {"flow_device": "cpu", "held_retime": "off", **(params or {})}, **({"live": True} if live else {}), **kw}, emit)


def bare(r):
    return {k: v for k, v in r.items() if k != "field"}


def stored(video, start, end, prog, head=None):
    """look() without the card: the example's looks, over and over, from the start of the video."""
    n = int((end - start) * 7.5 / 1000) + 1
    prog(0, n, stage="pictures")
    return P.Looks(start, np.resize(EX["q"], (n, *EX["q"].shape[1:])), P.weights()[1], (start, end))


@pytest.fixture
def card(monkeypatch):
    """A card and the model, as far as read() asks."""
    monkeypatch.setattr(P, "missing", lambda: "")
    monkeypatch.setattr(P, "look", stored)


@pytest.fixture
def bare_pc(monkeypatch, tmp_path):
    monkeypatch.setattr(P, "EYES", tmp_path / "none.safetensors")


def test_reads_the_looks_as_in_teaching():
    t = EX["t"]
    k = P.Looks(t[0], EX["q"], P.weights()[1], (int(t[0]), int(t[-1]) + 34)).at([t[0], *EX["cut"], t[-1] + 34])
    np.testing.assert_allclose(k.t, t, atol=.01)
    assert np.abs(k.p["vel"] - EX["vel"] * EX["v_std"]).max() < 2   # positions a second (the shipped weights are half precision)
    for n in ("level", "lo", "hi"):
        assert np.abs(k.p[n] - EX[n]).max() < 1, n
    q = np.array(k.strokes(t[0], EX["cut"][0]) + k.strokes(EX["cut"][0], t[-1] + 500))
    assert len(q) == len(EX["at"])
    late = EX["at"] >= EX["cut"][0]
    inside = late | (EX["at"] < EX["cut"][0] - 1)      # the one before the cut: teaching's lies up to 25 ms past it, ours stays in its shot
    np.testing.assert_allclose(q[inside, 0], EX["at"][inside], atol=1)
    np.testing.assert_allclose(q[:, 1], EX["ps"], atol=1)


def test_picks_the_pictures_ffmpegs_filter_picks(tmp_path):
    """Teaching's pictures came from ffmpeg's fps filter: the same frames, at frame rates on and off the beat."""
    ff = shutil.which("ffmpeg")
    if not ff:
        pytest.skip("ffmpeg not on PATH")
    for fps, n in (("30", 95), ("24000/1001", 80), ("60000/1001", 130), ("25", 40)):
        f = str(tmp_path / "v.mp4")
        ramp = np.stack([np.full((64, 96, 3), 20 + (i * 53) % 200, np.uint8) for i in range(n)])      # a frame's gray says which it is
        subprocess.run([ff, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "96x64", "-r", fps, "-i", "-", "-pix_fmt", "yuv420p", "-qp", "0", f], input=ramp.tobytes(), check=True)
        out = subprocess.run([ff, "-v", "error", "-i", f, "-vf", "fps=15,scale=768:-2:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
        want = np.frombuffer(out, np.uint8).reshape(-1, 512, 768, 3)[:, 0, 0, 0].astype(int)
        w = list(P.pictures(f, 0, 60000))
        got = np.concatenate([x[:m, 0, 0, 0] for _, x, m in w]).astype(int)
        assert w[0][0] == 0 and all(x.shape == (P.LEN, P.SIZE, P.SIZE, 3) for _, x, _ in w)
        assert abs(len(got) - len(want)) <= 1, fps      # (the filter may say the last one twice)
        k = min(len(got), len(want))
        assert (np.abs(got[:k] - want[:k]) > 8).sum() == 0, fps


def test_live_action_plays_its_turns_and_depths(video, card):
    ev = []
    r = track(video, emit=ev.append)
    assert r["levels"] == "points" and "confidence" not in r and len(r["scenes"]) == 2
    ps = [q["pos"] for q in r["points"]]
    assert len(ps) >= 10 and len(set(ps)) > 6 and all(0 <= x <= 100 for x in ps)
    assert "pictures" in {e.get("stage") for e in ev} and sum(e["type"] == "frame" for e in ev) == mv.N
    assert track(video, None)["levels"] == "points"      # the detector's own cuts
    a = track(video, params={"pipe_invert": True, "pipe_pos_min": 20, "pipe_pos_max": 60})
    assert [q["at"] for q in a["points"]] == [q["at"] for q in r["points"]]
    assert all(abs(q["pos"] - (60 - .4 * x)) <= 1 for q, x in zip(a["points"], ps))


def test_other_cuts_need_neither_video_nor_card(video, card, monkeypatch):
    a, b = track(video), track(video, [2000, CUT])
    monkeypatch.setattr(P, "look", lambda *k: pytest.fail("the looks were kept"))
    monkeypatch.setattr(P, "missing", lambda: "no graphics card it can use")
    assert track("gone.mp4", field=a["field"])["points"] == a["points"]
    assert track("gone.mp4", [2000, CUT], field=a["field"])["points"] == b["points"] != a["points"]
    monkeypatch.setattr(P, "head_id", lambda *a: "taught again")
    assert P.Looks.load(flow_cache.DIR / a["field"], 0, END) is None


def test_without_live_action_nothing_of_it_runs(video, monkeypatch, bare_pc):
    want = track(video, live=False)
    monkeypatch.setattr(P, "read", lambda *a: pytest.fail("not live action"))
    assert "levels" not in want and bare(track(video, live=False)) == bare(want)
    assert bare(track(video, params={"flow_strokes": "plain"})) == bare(want)


def test_what_stops_it_leaves_the_plain_pass_and_one_line(video, monkeypatch, capfd, tmp_path):
    import torch
    plain = bare(track(video, live=False))

    def says(why):
        capfd.readouterr()
        r = track(video)
        err = [s for s in capfd.readouterr().err.splitlines() if "not the picture model" in s]
        assert bare(r) == plain and len(err) == 1 and why in err[0], err
    eyes = tmp_path / "eyes.safetensors"
    monkeypatch.setattr(P, "EYES", eyes)
    says("not downloaded")
    eyes.write_bytes(b"cut short")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    says("no graphics card")
    monkeypatch.setattr(P, "missing", lambda: "")
    monkeypatch.setattr(P, "look", lambda *a: (_ for _ in ()).throw(RuntimeError("CUDA out of memory. Tried to allocate")))
    says("out of memory")
    head = tmp_path / "head.npz"
    head.write_bytes(P.HEAD.read_bytes()[:5000])
    monkeypatch.setattr(P, "HEAD", head)
    monkeypatch.setattr(P, "look", stored)
    says("it failed")


def test_cancel_and_a_broken_driver_end_the_job(video, monkeypatch):
    monkeypatch.setattr(P, "missing", lambda: "")

    def broken(*a):
        raise RuntimeError("CUDA error: device-side assert triggered")
    monkeypatch.setattr(P, "look", broken)
    with pytest.raises(RuntimeError, match="device-side"):
        track(video)
    monkeypatch.setattr(P, "look", stored)

    def emit(e):
        if e.get("stage") == "pictures":
            raise Canceled()
    with pytest.raises(Canceled):
        track(video, emit=emit)


def grid(video, how="picture model", spans=((CUT, END),), cuts=(CUT,), emit=lambda e: None, **kw):
    """A grid Track's request; the trackers with a grid need the card, so the box tracker stands in for them (paw-h7tw7)."""
    return cmd_track({"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": END, "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, "params": {"input_levels": "off"},
                      "cuts": list(cuts), **({"flow_strokes": {"how": how, "spans": [list(s) for s in spans]}} if spans else {}), **kw}, emit)


@pytest.mark.parametrize("how", ["picture model", "flow strokes"])
def test_a_grid_tracks_flow_timing_takes_them_where_it_is_asked(video, card, monkeypatch, how):
    alone = track(video)["points"]
    monkeypatch.setattr(cli, "flow_wanted", lambda r: True)
    was, got = grid(video, spans=()), grid(video, how)
    assert grid(video, spans=())["field"] == got["field"]      # (a plain Track in between leaves the looks there)
    part = lambda r, a, b: [q for q in r["flow"] if a <= q["at"] < b]
    assert part(got, 0, CUT) == part(was, 0, CUT) and part(got, CUT, END) != part(was, CUT, END) and "levels" not in got
    assert [s.get("levels") for s in got["scenes"]] == [None, "flow"] and [s.get("levels") for s in was["scenes"]] == [None, None]
    assert bare({**got, "flow": 0, "scenes": 0}) == bare({**was, "flow": 0, "scenes": 0})      # Track's own part is what it was
    if how == "picture model":
        assert part(got, CUT, END) == [q for q in alone if q["at"] >= CUT]
    # another cut: from what is kept, without video or card
    monkeypatch.setattr(P, "look", lambda *k: pytest.fail("the looks were kept"))
    again = grid("gone.mp4", how, ((CUT, END),), (CUT, CUT + 1500), field=got["field"], timing=True)
    assert again["read"] == [False, True, True] and part(again, 0, CUT) == part(was, 0, CUT)
    plain = grid("gone.mp4", how, (), (CUT,), field=got["field"], timing=True)
    assert "read" not in plain and plain["flow"] == was["flow"]


def test_a_grid_track_without_the_card_keeps_flows_timing(video, bare_pc, monkeypatch, capfd):
    monkeypatch.setattr(cli, "flow_wanted", lambda r: True)
    was = grid(video, spans=())
    capfd.readouterr()
    assert bare(grid(video)) == bare(was) and capfd.readouterr().err.count("not the picture model") == 1


def made_up():
    y, x = np.mgrid[:P.SIZE, :P.SIZE]
    return np.stack([np.stack([127 + 100 * np.sin(x / (9 + 4 * j) + y / (23 - 5 * j) + s / (3 + j)) for j in range(3)], -1) for s in range(P.LEN)]).astype(np.uint8)


def test_sees_as_in_teaching(video, monkeypatch):
    """With the real network on the card: what a made up window leaves, a whole run, and nothing left on the card."""
    if P.missing():
        pytest.skip(P.missing())
    import torch
    from pawtrack.progress import Progress
    with monkeypatch.context() as m:
        m.setattr(P, "pictures", lambda *a: iter([(0, made_up(), P.LEN)]))
        q = P.look("", 0, 2134, Progress(lambda e: None)).q
    vram.evict([P.NAME])
    assert q.shape == EX["seen"].shape
    assert np.corrcoef(q.ravel().astype(float), EX["seen"].ravel().astype(float))[0, 1] > .999
    before = torch.cuda.memory_allocated()
    r = track(video)
    assert r["levels"] == "points" and len(r["points"]) > 4
    assert P.NAME not in vram.RESIDENT and P.NAME not in vram.JOB and torch.cuda.memory_allocated() <= before + 1e6
