"""paw-6lshj: the quick automatic pass (Detect shots, the loop search, Describe's frames, Flow track) reads the video once and gives
what its steps give one by one."""
import shutil

import numpy as np
import pytest

from pawtrack import camera, cli, describe, flow_cache
from pawtrack.camera import CameraDetector
from pawtrack.camera_moves import MoveDetector
from pawtrack.registry import coerce
from pawtrack.scenes import NOV_MS, SCENE_PARAMS, CutDetector
from pawtrack.video import open_frames
from test_flow_cache import CUTS, END, flow, video  # noqa: F401 (the fixture)


def detect(video, **params):
    ev = []
    return cli.cmd_scenes({"video": video, "params": params}, ev.append), ev


def no_decode(monkeypatch):
    monkeypatch.setattr(cli, "open_frames", lambda *a, **k: pytest.fail("the video was decoded again"))


@pytest.mark.parametrize("live", [False, True])
def test_detect_is_its_detectors_one_by_one(video, live):
    got, ev = detect(video, cut_live=live)
    cut, cam, mv = CutDetector(coerce(SCENE_PARAMS, {"cut_live": live})), CameraDetector(), MoveDetector()
    for t, img in open_frames(video, width=160)[1]:
        if cut(t, img):
            cam.cut(), mv.cut()
        cam(t, img), mv(t, img)
    want = [{**s, "camera": cam.segments(s["start_ms"], s["end_ms"])} for s in cut.finish(0, got["media"]["duration_ms"])]
    assert got["scenes"] == [{**s, "cam_moves": cli.cam_moves(s, mv)} for s in want]
    assert live or [s["start_ms"] for s in want[1:]] == CUTS
    assert sum(len(e.get("trace", [])) for e in ev) == len(cut.t)


@pytest.mark.parametrize("cuts,end", [(CUTS, END), ([CUTS[0] + 300, CUTS[2]], END), (CUTS[:1], CUTS[1])])
def test_flow_track_after_detect_is_a_fresh_flow_track(video, monkeypatch, cuts, end):
    auto = {"flow_device": "auto"}   # the app's own setting: on a machine with a card both run there
    want = flow(video, cuts, 0, end, params=auto)
    detect(video)
    no_decode(monkeypatch)
    got = flow(video, cuts, 0, end, params=auto)
    assert flow_cache.load(got["field"], 0, end).T == flow_cache.load(want["field"], 0, end).T
    assert {**got, "field": 0} == {**want, "field": 0}, "the frame events too"


def test_a_range_from_the_middle_and_other_flow_settings_read_the_video(video):
    detect(video)
    kept = flow_cache.detect_name(video)
    assert flow(video, [], CUTS[0], END)["field"] != kept
    assert flow(video, CUTS, params={"flow_device": "cpu", "flow_width": 128})["field"] != kept


def card(monkeypatch, **methods):
    """A GPU engine whose field is not the CPU's."""
    from pawtrack.trackers import flow_field as FF

    class Card:
        def __init__(self, fb, cell):
            self.a = fb, cell

        def __call__(self, prev, gs):
            return [r * 1.25 for r in FF._fields(prev, gs, *self.a)]
    for k, f in methods.items():
        setattr(Card, k, f)
    monkeypatch.setattr(FF, "_Gpu", Card)
    monkeypatch.setattr(FF, "on_card", lambda p: p["flow_device"] != "cpu")


def test_with_a_card_detect_measures_what_flow_track_would(video, monkeypatch):
    card(monkeypatch)
    auto = {"flow_device": "auto"}
    def B(r):   # (a fresh pass measures the pair across a cut on the CPU, for later cuts only: no point of its own reads it)
        f = flow_cache.load(r["field"], 0, END)
        return f.B[~np.isin(f.T, CUTS)]
    want = flow(video, CUTS, params=auto)
    fresh = B(want)
    cpu = flow(video, CUTS)
    detect(video)
    got = flow(video, CUTS, params=auto)
    assert got["field"] == flow_cache.detect_name(video) and np.array_equal(B(got), fresh)
    assert {**got, "field": 0} == {**want, "field": 0}
    again = flow(video, CUTS)
    assert again["field"] != got["field"] and {**again, "field": 0} == {**cpu, "field": 0}, "asked for the CPU: its own pass"


def test_a_card_that_fails_does_not_fail_detect(video, monkeypatch):
    want = detect(video)[0]
    def bad(*a):
        raise RuntimeError("CUDA error")
    for where in ("__init__", "__call__"):
        with monkeypatch.context() as m:
            card(m, **{where: bad})
            shutil.rmtree(flow_cache.DIR, ignore_errors=True)
            assert detect(video)[0] == want
            assert not flow_cache.load(flow_cache.detect_name(video), 0, END)


def test_the_loop_search_after_detect_is_the_same_search(video, monkeypatch):
    shots = [{"video": video, "start_ms": a, "end_ms": b} for a, b in zip([0, *CUTS], [*CUTS, END])]
    want = [cli.cmd_loop(r, lambda e: None) for r in shots]
    detect(video)
    no_decode(monkeypatch)
    assert [cli.cmd_loop(r, lambda e: None) for r in shots] == want


def test_a_stopped_or_diskless_detect_leaves_nothing(video, monkeypatch):
    def stop(e):
        if e["done"] > 100:
            raise RuntimeError("stopped")
    with pytest.raises(RuntimeError, match="stopped"):
        cli.cmd_scenes({"video": video}, lambda e: stop({"done": 101} if e.get("trace") else e))
    assert not list(flow_cache.DIR.iterdir())

    def full(self, rows):
        raise OSError("disk full")
    monkeypatch.setattr(flow_cache.Rows, "add", full)
    assert len(detect(video)[0]["scenes"]) == 4 and not list(flow_cache.DIR.iterdir())


def test_describes_frames_are_the_ones_a_whole_decode_gives(video, tmp_path):
    import av
    path = str(tmp_path / "keys.mp4")   # a keyframe every 20 frames, B frames, 30 s
    src = [i for _, i in open_frames(video, width=160)[1]]
    with av.open(path, "w") as o:
        s = o.add_stream("mpeg4", rate=30)
        s.width, s.height, s.pix_fmt, s.gop_size, s.max_b_frames = 160, 90, "yuv420p", 20, 2
        for img in src * 3:
            o.mux(s.encode(av.VideoFrame.from_ndarray(img, format="bgr24")))
        o.mux(s.encode())
    for a, b, n in ((0, 29000, 5), (3100, 27700, 7), (4000, 4400, 5), (1000, 1100, 12), (28000, 40000, 5)):
        want, n_all = [], 0
        for t, img in open_frames(path, a, b)[1]:
            n_all += 1
            while len(want) < n and t >= a + (len(want) + 0.5) * (b - a) / n:
                want.append((t, img))
        ticks = []
        got = describe.sample_frames(path, a, b, n, lambda: ticks.append(1))
        assert [t for t, _ in got] == [t for t, _ in want] and all(np.array_equal(x, y) for (_, x), (_, y) in zip(got, want))
        assert b - a < 20000 or len(ticks) < n_all / 2
    with pytest.raises(ValueError, match="no decodable"):
        describe.sample_frames(path, 60000, 61000, 5)


def test_a_uint8_percentile_is_numpys():
    rng = np.random.default_rng(0)
    for k in range(400):
        x = np.minimum(255, rng.exponential(rng.uniform(0.1, 60), (rng.integers(1, 90), 160 if k % 2 else 3))).astype(np.uint8)
        for q in (99, 99.9):
            assert camera.pct8(x, q) == np.percentile(x, q)


@pytest.mark.parametrize("fps", [30, 2.5])
def test_a_novelty_measured_late_is_the_one_of_its_frame(fps):
    rng = np.random.default_rng(1)
    pics = [rng.integers(0, 256, (90, 160, 3), dtype=np.uint8) for _ in range(5)]
    det, seen = CutDetector(coerce(SCENE_PARAMS, {})), []
    from pawtrack.scenes import _blend_frame
    for i in range(120):
        t, img = round(i * 1000 / fps), pics[int(rng.integers(5))] // (1 + i % 3)
        small = _blend_frame(img)
        near = [float(np.abs(small - f).mean()) for u, f, _ in seen if t - u <= NOV_MS]
        seen.append((t, small, min(near, default=0.0)))
        det(t, img)
    got = [(a, b[2]) for a, b in zip(det.nov, seen) if a is not None]
    assert len(got) > 60 and all(a == b for a, b in got)
