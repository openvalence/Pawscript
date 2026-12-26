"""Flow field tracker and the 'Snap strokes to their class' step (paw-9nvi.8), on the synthetic clip."""
import numpy as np
import pytest

import make_video as mv
from pawtrack.cli import cmd_list, cmd_track
from pawtrack.pipeline import snap_strokes


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("v") / "synthetic.mp4"))


def test_listed_with_its_defaults():
    ts = {t["id"]: {p["key"]: p for p in t["params"]} for t in cmd_list({}, lambda e: None)["trackers"]}
    ff = ts["flow_field"]
    assert ff["snap_strokes"]["default"] == "on" and ff["input_levels"]["default"] == "off"
    assert ts["lk_box"]["snap_strokes"]["default"] == "off" and ts["lk_box"]["input_levels"]["default"] == "auto"
    assert all(p.get("hint") for k, p in ff.items() if k.startswith(("flow_", "snap_")))


def test_tracks_the_blob(video):
    res = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS}, lambda e: None)
    assert len(res["scenes"]) == 2 and len(res["samples"]) == mv.N
    t, v = np.array([s for s in res["samples"] if s[1] is not None]).T
    assert np.corrcoef(v, -np.sin(2 * np.pi * mv.FREQ * t / 1000))[0, 1] > 0.95  # up = higher (image y down)
    pts = res["points"]
    d = np.sign(np.diff([q["pos"] for q in pts]))
    d = d[d != 0]
    assert 16 <= 1 + int(np.count_nonzero(d[1:] != d[:-1])) <= 21  # 0.8 Hz over 10 s, plus partial strokes at the ends
    inner = [q["pos"] for q in pts if 600 < q["at"] < 4400]  # snapped (default on): one depth for the steady stroke
    assert set(inner) <= {0, 100}, inner


def test_snap_strokes():
    rng = np.random.default_rng(0)
    pts, t = [], 0
    for i in range(32):  # 16 big quick strokes, then 16 small slow ones, depth jittered
        big = i < 16
        pts.append({"at": t, "pos": int((90 if big else 60) + rng.integers(-4, 5)) if i % 2 else int((10 if big else 40) + rng.integers(-4, 5))})
        t += int((300 if big else 700) + rng.integers(-60, 61))
    out = snap_strokes(pts, 0, t)
    big, small = out[2:14], out[19:30]
    assert len({q["pos"] for q in big[0::2]}) == 1 and len({q["pos"] for q in big[1::2]}) == 1
    assert len({q["pos"] for q in small[0::2]}) == 1 and len({q["pos"] for q in small[1::2]}) == 1
    assert abs(np.ptp([q["pos"] for q in big]) - 80) <= 6 and abs(np.ptp([q["pos"] for q in small]) - 20) <= 6
    assert [q["at"] for q in out] == [q["at"] for q in pts]
    assert len({q["pos"] for q in snap_strokes(pts, 0, t, size_gap=60, speed_gap=3)[2:30]}) == 2  # gaps too big: one class
    ev = snap_strokes(pts, 0, t, even=True)
    gaps = lambda o: np.diff([q["at"] for q in o[2:14]])
    assert np.std(gaps(ev)) < np.std(gaps(out))


def test_reading_as_is_is_a_quarter_stroke_later(video):
    """flow_reading 'as is' (paw-9nvi.7): the field-PCA score itself, negated: on the blob (a true velocity) a quarter stroke
    after the default reading."""
    def run(reading):
        res = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS,
                         "params": {"flow_reading": reading}}, lambda e: None)
        return np.array([s for s in res["samples"] if s[1] is not None]).T
    t, a = run("added up")
    t2, b = run("as is")
    w = 2 * np.pi * mv.FREQ
    assert np.corrcoef(a, -np.sin(w * t / 1000))[0, 1] > 0.95
    assert np.corrcoef(b, -np.sin(w * (t2 / 1000 - 0.25 / mv.FREQ)))[0, 1] > 0.9  # = +cos: the default delayed by P / 4


def _serial(video, params, monkeypatch):
    """Two decodes (cut pre-pass, then the run), the flow on one CPU core: the path before paw-9nvi.13."""
    from pawtrack.registry import load
    from pawtrack.trackers import flow_field as ff
    with monkeypatch.context() as m:
        m.setattr(load()["flow_field"], "prescan", None)
        m.setattr(ff, "default_threads", lambda: 1)
        return cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS,
                          "params": {**params, "flow_device": "cpu"}}, lambda e: None)


@pytest.mark.parametrize("params", [{}, {"flow_width": 320}])
def test_shared_decode_and_threads_equal_the_serial_run(video, monkeypatch, params):
    """paw-9nvi.13: the shared decode (cut pre-pass + run in one decode, cameras replayed per run on a pool) and the flow on
    all cores give the very result of two decodes and one core."""
    fast = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS,
                      "params": {**params, "flow_device": "cpu"}}, lambda e: None)
    slow = _serial(video, params, monkeypatch)
    for k in ("points", "samples", "scenes", "events"):
        assert fast[k] == slow[k], k


def test_gpu_flow_matches_the_cpu(video, monkeypatch):
    """paw-9nvi.13: flow_device 'gpu' (flow_gpu.Farneback, batched) gives OpenCV's field to float rounding: the same points."""
    torch = pytest.importorskip("torch")
    if not torch.cuda.is_available():
        pytest.skip("no CUDA")
    from pawtrack.flow_gpu import Farneback
    from pawtrack.trackers.flow_field import _fields
    rng = np.random.default_rng(3)
    g = cv2_blur(rng.integers(0, 256, (6, 120, 160), dtype=np.uint8))
    g[1:] = np.roll(g[0], 2, axis=1)[None]  # a 2 px shift right
    fb = (0.5, 3, 15, 3, 5, 1.2, 0)
    cpu = np.stack(_fields(None, list(g), fb, 8))[1:]
    gpu = Farneback(*fb).field(torch.from_numpy(g).cuda(), 8).cpu().numpy()
    assert np.abs(gpu - cpu).max() < 1e-3 and abs(float(cpu[0, 4:10, 4:15, 0].mean()) - 2) < 0.1
    res = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS,
                     "params": {"flow_device": "gpu"}}, lambda e: None)
    ref = _serial(video, {}, monkeypatch)
    assert res["points"] == ref["points"]
    a, b = (np.array([s[1] for s in r["samples"]], float) for r in (res, ref))
    assert np.nanmax(np.abs(a - b)) < 1e-3


def cv2_blur(x):
    import cv2
    return np.stack([cv2.GaussianBlur(f, (0, 0), 2) for f in x])


def test_auto_reading_notes_and_confidence(video):
    """flow_channel 'auto' (paw-9nvi.11; the 'auto' reading went in paw-s57x): flow_pick chooses per scene, says what in a `flow_pick` note per scene
    and, with the shipped model, gives each frame the scene's confidence."""
    from pawtrack import flow_pick as FP
    res = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS,
                     "params": {"flow_channel": "auto"}}, lambda e: None)
    picks = [n for n in res["notes"] if n["code"] == "flow_pick"]
    assert sorted(n["scene_index"] for n in picks) == [0, 1]
    assert all((n["data"]["reading"], n["data"]["channel"]) in FP.CANDS and n["data"]["reading"] == "added up" for n in picks)
    if FP.model():
        assert len(FP.model()["names"]) == len(FP.NAMES) and FP.model()["names"] == list(FP.NAMES)
        assert all(0 <= n["data"]["confidence"] <= 1 for n in picks)
        assert "confidence" in res and len(res["confidence"]) == mv.N
    assert len([s for s in res["samples"] if s[1] is not None]) >= mv.N - 4


def test_pick_keeps_the_fallback_inside_the_margin():
    from pawtrack import flow_pick as FP
    f = np.zeros(len(FP.NAMES))
    lin = lambda b: {"mu": [0.0] * len(f), "sd": [1.0] * len(f), "w": [0.0] * len(f), "b": b}
    m = {"better": {"asis1": lin(0.1), "add2": lin(0.8), "asis2": lin(-2.0)}, "threshold": 0.55}
    assert FP.pick(f, FP.CAND_KEYS, "add1", m)[0] == "add2"
    assert FP.pick(f, ("add1", "asis1"), "add1", m)[0] == "add1"  # P 0.52 is under the threshold
    assert FP.pick(f, ("asis1", "asis2"), "asis1", m)[0] == "asis1"
    assert FP.pick(f, FP.CAND_KEYS, "add1", {})[0] == "add1"  # no model: the fixed params' choice


def test_track_flow_timing_is_the_flow_field_run(video):
    """paw-2lwvl: a grid Track's flow timing (cli.FlowTiming, result.flow) is the flow_field tracker's points on the run's scenes."""
    from pawtrack import cli
    from pawtrack.video import open_frames
    end = mv.N * 1000 // mv.FPS
    ff = cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": end}, lambda e: None)
    starts, ends = [s["start_ms"] for s in ff["scenes"]], [s["end_ms"] for s in ff["scenes"]]
    flow = cli.FlowTiming()
    _, frames = open_frames(video, 0, end - 1, width=[None, flow.width])
    det, cam = cli._with_camera(cli._fixed_cuts(starts[1:]))
    for t, big in flow.feed(frames):
        assert big.shape[1] > flow.width
        det(t, big)
    pts = flow.points(starts, ends, cam, [])
    assert len(pts) > 10 and [(q["at"], q["pos"]) for q in pts] == [(q["at"], q["pos"]) for q in ff["points"]]


def test_flow_rides_only_on_the_whole_frame_grid_track():
    """paw-2lwvl: result.flow only for the request the lab measured (Track's whole-frame grid), not for every points-tracker run."""
    from pawtrack.cli import flow_wanted
    whole, grid = {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1}, {"box_seed": "grid", "box_points": 512}
    assert flow_wanted({"roi": whole, "params": grid})
    assert flow_wanted({"roi": {**whole, "t_ms": 1200}, "params": grid})
    assert not flow_wanted({"roi": whole, "params": {}})  # box_seed left at its default ("grid"): not Track's request
    assert not flow_wanted({"roi": {"kind": "points", "points": [[0.5, 0.5]]}, "params": grid})  # click-seeded
    assert not flow_wanted({"roi": {"kind": "box", "x": 0.2, "y": 0.1, "w": 0.5, "h": 0.6}, "params": grid})  # drawn / painted part
    assert not flow_wanted({"roi": whole, "params": {"box_seed": "line"}})
    assert not flow_wanted({"roi": whole, "params": grid, "groups_only": True})
    assert not flow_wanted({"roi": None, "params": grid})


def test_flow_failing_keeps_the_track_run(video, monkeypatch):
    """A failure in the flow side drops result.flow with a note; the Track run itself is the same as without flow."""
    from pawtrack import cli
    req = {"video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS, "cuts": [],
           "roi": {"kind": "box", "x": (mv.CX - 25) / mv.W, "y": (mv.CY - 25) / mv.H, "w": 50 / mv.W, "h": 50 / mv.H}}
    plain = cmd_track(req, lambda e: None)
    assert "flow" not in plain  # a drawn box: no flow
    monkeypatch.setattr(cli, "flow_wanted", lambda r: True)
    ok = cmd_track(req, lambda e: None)
    assert len(ok["flow"]) > 10 and ok["points"] == plain["points"]

    def boom(*a, **k):
        raise RuntimeError("flow side broke")
    monkeypatch.setattr(cli.FlowTiming, "points", boom)
    bad = cmd_track(req, lambda e: None)
    assert "flow" not in bad and [n["code"] for n in bad["notes"]].count("flow_failed") == 1
    assert {k: v for k, v in bad.items() if k != "notes"} == {k: v for k, v in plain.items() if k != "notes"}


def test_overlay_carries_a_small_field_grid(video):
    """paw-fhxci: every FIELD_EVERY-th frame's overlay carries the camera-free motion grid the PCA reads (at most FIELD_MAX
    cells, ints), the blob's up / down motion in it, small enough to send per frame."""
    import json
    from pawtrack.trackers.flow_field import FIELD_EVERY, FIELD_MAX, field_overlay
    out = []
    cmd_track({"video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": mv.N * 1000 // mv.FPS}, out.append)
    fr = [e for e in out if e["type"] == "frame"]
    with_f = [e for e in fr if "field" in e["overlay"]]
    assert len(with_f) >= len(fr) // FIELD_EVERY - 2 and all(e["overlay"]["points"] == [] for e in fr)
    f = with_f[len(with_f) // 2]["overlay"]["field"]
    assert 1 <= f["w"] <= FIELD_MAX[0] and 1 <= f["h"] <= FIELD_MAX[1] and len(f["v"]) == 2 * f["w"] * f["h"]
    assert all(isinstance(v, int) for v in f["v"]) and len(json.dumps(f)) < 2500
    assert max(abs(v) for e in with_f for v in e["overlay"]["field"]["v"][1::2]) > 0, "the blob's vertical motion shows"
    # a big field (640 px at 2 px cells) is averaged down to the cap, its aspect kept; the camera (a uniform shift) is out
    b = np.zeros((180, 320, 2), np.float32)
    b[..., 0] = 3.0
    b[60:120, 100:200, 1] = 9.0
    g = field_overlay(b, 2)
    assert (g["w"], g["h"]) == (32, 18)
    v = np.array(g["v"]).reshape(18, 32, 2)
    assert np.all(v[..., 0] == 0) and v[9, 16, 1] == round(9 * 1000 / 360) and v[0, 0, 1] == 0


def test_true_levels_reach_the_result(video, monkeypatch):
    """paw-bu73p: a tracker that says its values are positions (registry `levels`) gets them back: the same turns at the same levels,
    per scene no range of its own. Without the mark they are stretched, as before."""
    import dataclasses
    from pawtrack import registry
    end = mv.N * 1000 // mv.FPS
    # turns 500 ms apart between 0.30 and 0.62, a slow drift under them
    true = lambda t: .46 + .1 * np.sin(2 * np.pi * t / 1000) + .06 * np.sin(2 * np.pi * t / 9000)

    def fake(frames, roi, p):
        for t, img in frames:
            yield t, {"value": float(true(t)), "channels": {"raw_px": float(true(t))}}, {"points": [], "boxes": []}
    said = registry.Tracker("said", "said", "none", [], fake, ["raw_px"], levels=lambda p: True)
    monkeypatch.setitem(registry.TRACKERS, "said", said)
    monkeypatch.setitem(registry.TRACKERS, "plain", dataclasses.replace(said, id="plain", levels=None))
    run = lambda name, **k: cmd_track({"video": video, "tracker": name, "start_ms": 0, "end_ms": end, "params": {"pipe_smooth_ms": 0}, **k}, lambda e: None)

    def off(points):
        return max(abs(q["pos"] - 100 * true(q["at"])) for q in points)
    a, b = run("said"), run("plain")
    assert a["levels"] == "points" and "levels" not in b
    assert len(a["points"]) >= end / 500 - 3 and off(a["points"]) <= 2 < 15 < off(b["points"])
    assert max(abs(v - true(t)) for t, v in a["samples"] if v is not None) < 1e-3
