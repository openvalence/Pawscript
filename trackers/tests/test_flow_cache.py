"""paw-h7tw7: a flow pass is kept (flow_cache), so its script can be made again on other cuts without the video, and comes out as
a fresh pass on those cuts does."""
import cv2
import numpy as np
import pytest

from pawtrack import camera as C, cli, flow_cache, progress
from pawtrack.cli import cmd_track
from pawtrack.registry import load
from pawtrack.trackers import flow_field as FF

FPS, SHOT, W, H = 30, 75, 320, 180
END = 4 * SHOT * 1000 // FPS
CUTS = [k * SHOT * 1000 // FPS for k in (1, 2, 3)]


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    """Four 2.5 s shots: a textured blob stroking up and down over its own background, each at its own beat; the second pans, the
    third is drawn on twos."""
    path = str(tmp_path_factory.mktemp("v") / "shots.mp4")
    rng = np.random.default_rng(3)
    tex = lambda h, w, tint: np.clip(cv2.GaussianBlur(rng.integers(0, 256, (h, w, 3), dtype=np.uint8), (0, 0), 2) * 0.6 + np.array(tint) * 0.4, 0, 255).astype(np.uint8)
    vw = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    for k, (hz, amp) in enumerate([(1.6, 40), (2.4, 25), (1.2, 45), (2.0, 30)]):
        bg, blob = tex(H, W + 120, rng.integers(0, 256, 3)), tex(50, 80, rng.integers(0, 256, 3))
        for i in range(SHOT):
            j = i // 2 * 2 if k == 2 else i
            img = bg[:, j if k == 1 else 0:][:, :W].copy()
            y = int(H / 2 + amp * np.sin(2 * np.pi * hz * j / FPS + k))
            img[y - 25:y + 25, 120:200] = blob
            vw.write(img)
    vw.release()
    return path


def flow(video, cuts, a=0, b=END, **kw):
    ev = []
    req = {"video": video, "tracker": "flow_field", "start_ms": a, "end_ms": b, "params": {"flow_device": "cpu"}, "cuts": cuts, **kw}
    return cmd_track(req, ev.append) | {"frames": sum(e["type"] == "frame" for e in ev)}


def same(got, want):
    for k in ("samples", "confidence"):
        x, y = np.array(got[k], float), np.array(want[k], float)
        assert np.array_equal(x[:, 0], y[:, 0])
        np.testing.assert_allclose(x[:, 1], y[:, 1], atol=2e-3)
    assert got["points"] == want["points"]
    assert [(s["start_ms"], s["camera"]) for s in got["scenes"]] == [(s["start_ms"], s["camera"]) for s in want["scenes"]]
    assert got["notes"] == want["notes"]


NEW = {"added": [CUTS[0], 3700, *CUTS[1:]], "deleted": [CUTS[0], CUTS[2]], "moved": [CUTS[0] + 300, *CUTS[1:]], "on a held drawing": [*CUTS[:2], 5933, CUTS[2]], "none": []}


@pytest.mark.parametrize("case", NEW)
def test_other_cuts_from_the_kept_field_are_a_fresh_pass(video, case):
    kept = flow(video, CUTS)
    want = flow(video, NEW[case])
    got = flow("gone.mp4", NEW[case], field=kept["field"])
    same(got, want)
    assert got["frames"] == 0 and want["frames"] == len(want["samples"])
    assert [tuple(q.values()) for q in kept["points"]] != [tuple(q.values()) for q in want["points"]]


def test_one_scene_of_it(video):
    kept, want = flow(video, CUTS), flow(video, [CUTS[0], 3700, *CUTS[1:]])
    got = flow("gone.mp4", [], 3700, CUTS[1], field=kept["field"])
    inside = lambda l, t: [q for q in l if 3700 <= t(q) < CUTS[1]]
    assert got["points"] == inside(want["points"], lambda q: q["at"])
    assert [t for t, _ in got["samples"]] == [t for t, _ in inside(want["samples"], lambda q: q[0])]


def test_kept_by_the_pass_that_finds_its_own_cuts(video):
    kept = flow(video, None)
    assert len(kept["scenes"]) == 4
    same(flow("gone.mp4", CUTS[:2], field=kept["field"]), flow(video, CUTS[:2]))


def test_gone(video):
    assert flow(video, [], field="0123")["missing"]


def test_a_grid_tracks_flow_timing(video):
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": END, "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, "params": {"input_levels": "off"}, "cuts": CUTS}
    wanted = cli.flow_wanted
    cli.flow_wanted = lambda r: True   # (the trackers with a grid need the GPU)
    try:
        kept, want = cmd_track(req, lambda e: None), cmd_track({**req, "cuts": [CUTS[0], 3700, *CUTS[1:]]}, lambda e: None)
    finally:
        cli.flow_wanted = wanted
    got = cmd_track({"field": kept["field"], "timing": True, "tracker": "flow_field", "start_ms": CUTS[0], "end_ms": CUTS[1], "cuts": [3700]}, lambda e: None)
    assert got["flow"] == [q for q in want["flow"] if CUTS[0] <= q["at"] < CUTS[1]]
    assert got["flow"] != [q for q in kept["flow"] if CUTS[0] <= q["at"] < CUTS[1]]


def stop_after(monkeypatch, mod, name, n):
    """The owner stops the running Track, keeping what is tracked (paw-0z9), at the n-th call of mod.name."""
    real, calls = getattr(mod, name), []

    def f(*a, **k):
        calls.append(1)
        if len(calls) == n:
            progress.CURRENT.stop = True
        return real(*a, **k)
    monkeypatch.setattr(mod, name, f)


@pytest.mark.parametrize("cuts", [CUTS, None])
def test_a_stopped_flow_pass_never_passes_for_a_whole_one(video, monkeypatch, cuts):
    """Its field would lie under the name of the whole range: it is not kept, and the whole pass's stays as it was."""
    whole = flow(video, cuts)
    with monkeypatch.context() as m:
        if cuts:
            stop_after(m, FF, "_gray_thumb", SHOT + 40)
        else:   # it finds its own cuts, then goes through the scenes
            stop_after(m, FF.Prescan, "track", 2)
        got = flow(video, cuts)
    assert got["partial"] is True and "field" not in got and got["scenes"][-1]["end_ms"] < END
    same(flow("gone.mp4", CUTS, field=whole["field"]), flow(video, CUTS))


def test_a_stop_on_a_shots_first_frame_ends_at_the_cut(video, monkeypatch):
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": END, "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, "params": {"input_levels": "off"}, "cuts": CUTS}

    def emit(e):
        if e["type"] == "frame" and e["t_ms"] >= CUTS[0]:
            progress.CURRENT.stop = True
    got = cmd_track(req, emit)
    assert got["partial"] is True and len(got["scenes"]) == 1 and got["scenes"][0]["end_ms"] == CUTS[0]


def test_a_one_frame_shot_before_the_stop_stays(video):
    """Dropped as if it were the stop's leftover, it moved every shot after it one scene over."""
    one = [CUTS[0], CUTS[0] + 33]   # a shot of one frame
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": END, "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, "params": {"input_levels": "off"}, "cuts": one}

    def emit(e):
        if e["type"] == "frame" and e["t_ms"] >= one[1] + 300:
            progress.CURRENT.stop = True
    got = cmd_track(req, emit)
    assert got["partial"] is True and [s["start_ms"] for s in got["scenes"]] == [0, *one]


def test_a_stop_past_the_seed_ends_there_though_the_tracker_read_on(video, monkeypatch):
    """SAM reads a chunk ahead: stopped in the half after the seed, it went on through all of it."""
    from dataclasses import replace
    t = load()["lk_box"]
    monkeypatch.setitem(load(), "lk_box", replace(t, track=lambda frames, *a: t.track(iter(list(frames)), *a)))
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": CUTS[0], "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1, "t_ms": CUTS[0] // 2}, "params": {"input_levels": "off"}}
    at = CUTS[0] // 2 + 200

    def emit(e):
        if e["type"] == "frame" and e["t_ms"] >= at:
            progress.CURRENT.stop = True
    got = cmd_track(req, emit)
    assert got["partial"] is True and got["samples"][0][0] == 0 and at <= got["samples"][-1][0] < at + 100


def test_a_stopped_grid_tracks_flow_timing_ends_where_it_does(video, monkeypatch):
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": END, "roi": {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, "params": {"input_levels": "off"}, "cuts": CUTS}
    monkeypatch.setattr(cli, "flow_wanted", lambda r: True)
    whole, n = cmd_track(req, lambda e: None), []

    def emit(e):
        n.append(e["type"] == "frame")
        if sum(n) == SHOT + 40:
            progress.CURRENT.stop = True
    got = cmd_track(req, emit)
    end = got["scenes"][-1]["end_ms"]
    assert got["partial"] is True and "field" not in got and len(got["samples"]) < SHOT + 45
    assert got["flow"] and got["flow"][-1]["at"] <= end and flow_cache.load(whole["field"], 0, END).T[-1] > end
    assert [q for q in got["flow"] if q["at"] < CUTS[0]] == [q for q in whole["flow"] if q["at"] < CUTS[0]]


def test_the_oldest_go_over_the_cap(video, monkeypatch):
    a = flow(video, CUTS, 0, 5000)["field"]
    monkeypatch.setattr(flow_cache, "CAP", 1)
    b = flow(video, CUTS)["field"]
    assert [d.name for d in flow_cache.DIR.iterdir()] == [b] and a != b


def test_a_pass_on_other_input_levels_keeps_its_own_field(video):
    a = flow(video, CUTS, params={"flow_device": "cpu", "input_levels": "off"})["field"]
    was = flow_cache.load(a, 0, END).T
    b = flow(video, CUTS, params={"flow_device": "cpu", "input_levels": "auto"})["field"]
    assert was and a != b


def test_what_changes_the_field_names_it_and_nothing_after_it_does(video, monkeypatch):
    """paw-g2h1z: the card's field is not the processor's, and input levels adjust each shot by its own frames, so the cuts count then."""
    monkeypatch.setattr(FF, "on_card", lambda p: p["flow_device"] != "cpu")
    p = flow_cache._defaults()
    name = lambda cuts=CUTS, **kw: flow_cache.name_of(video, 0, END, {**p, **kw}, cuts)
    assert name() == name(flow_device="gpu") != name(flow_device="cpu")
    assert name(input_levels="auto") != name([CUTS[0]], input_levels="auto")
    assert name(input_levels="auto") == name([*CUTS, END], input_levels="auto"), "a cut outside the range is none"
    assert name() == name([]) == name(flow_smooth_ms=0, flow_channel="second", flow_reading="as is", flow_drift_hz=1.0)


def test_leveled_passes_on_other_cuts_do_not_replace_each_other(video):
    auto = {"flow_device": "cpu", "input_levels": "auto"}
    a = flow(video, CUTS, params=auto)["field"]
    was = np.array(flow_cache.load(a, 0, END).B)
    assert flow(video, CUTS[:1], params=auto)["field"] != a
    assert np.array_equal(flow_cache.load(a, 0, END).B, was)
    off = [flow(video, c, params={"flow_device": "cpu", "flow_smooth_ms": s})["field"] for c, s in ((CUTS, 60), ([], 200))]
    assert off[0] == off[1], "the same field: kept once"
