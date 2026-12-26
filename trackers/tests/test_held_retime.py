"""paw-u02c: a part under ~1 % of the frame animated on twos / threes. The thumbs' held detector (loops.held_frames: 64 px,
p99) does not see its drawings; the run's own detector does (points.drawings: p99.9 at the working size; flow_field: p99.9
at the flow width). Where the thumbs see no holds, Track retimes the run by its own drawings, so a turn lands on its drawing, not (step - 1) / 2 frames
late (mid-hold: +21 ms on twos, +42 ms on threes at 24 fps)."""
import cv2
import numpy as np
import pytest

from pawtrack import cli
from pawtrack.loops import held_frames, thumb
from pawtrack.points import drawings
from pawtrack.registry import Tracker
from pawtrack.video import open_frames

W, H, FPS, N, F = 640, 360, 24, 240, 1.1  # 10 s; the part's sine at 1.1 Hz falls at every phase of the drawings


def part_y(k, ph, amp):
    return int(round((H - ph) / 2 + amp * np.sin(2 * np.pi * F * k / FPS)))


def clip(path, step, pw, ph, amp):
    """A pw x ph textured part on a textured background, at part_y of its drawing, one drawing every `step` frames."""
    rng = np.random.default_rng(5)
    bg = cv2.GaussianBlur(rng.integers(0, 256, (H, W, 3), dtype=np.uint8), (0, 0), 3)
    part = cv2.GaussianBlur(rng.integers(0, 256, (ph, pw, 3), dtype=np.uint8), (0, 0), 1)
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    for j in range(N):
        y, img = part_y(j - j % step, ph, amp), bg.copy()
        img[y:y + ph, (W - pw) // 2:(W + pw) // 2] = part
        vw.write(img)
    vw.release()
    _, it = open_frames(str(path))
    assert held_frames([thumb(img) for _, img in it])["step"] == 1  # the premise: the thumbs do not see the drawings
    return str(path)


def offset_ms(points):
    """Median offset (ms, + = late) of the script's turns from the sine's peaks and valleys."""
    at = np.array([q["at"] for q in points], float)
    pos = np.array([q["pos"] for q in points], float)
    mid = pos[1:-1]
    turns = at[1:-1][((mid > pos[:-2]) & (mid > pos[2:])) | ((mid < pos[:-2]) & (mid < pos[2:]))]
    truth = (np.arange(40) + 0.5) / (2 * F) * 1000
    truth = truth[(truth > 500) & (truth < N * 1000 / FPS - 500)]
    return float(np.median([turns[np.argmin(np.abs(turns - t))] - t for t in truth]))


def track(video, tracker, params=None, cuts=()):
    req = {"cmd": "track", "video": video, "tracker": tracker, "start_ms": 0, "end_ms": 99999, "roi": None, "params": params or {}}
    if cuts is not None:
        req["cuts"] = list(cuts)
    return cli.cmd_track(req, lambda e: None)


def points_run(frames, roi, p):
    """A points run with held_input as points.wrap hands it to cli: the drawings points.drawings finds are tracked (here: the
    part's true place), every held frame repeats its drawing's row and overlay pts."""
    frames = list(frames)
    st = {"ts": [], "new": [], "d": [], "thr": None}
    for _ in drawings(iter(frames), (256, 256), "auto", st):
        pass
    assert st["thr"] is not None, "held_input finds the drawings"
    y = None
    for (t, _), new in zip(frames, st["new"]):
        if new:
            y = part_y(round(t * FPS / 1000), 30, 60) / H
        yield t, -y, {"points": [], "boxes": [], "pts": [[0.5, round(y, 4), 1]]}


@pytest.mark.parametrize("step", [2, 3])
def test_points_run_retimed_by_its_drawings(tmp_path, monkeypatch, step):
    v = clip(tmp_path / f"s{step}.mp4", step, 40, 30, 60)  # 0.5 % of the frame
    fake = Tracker("fake_points", "Fake points", "none", [], points_run, [])
    monkeypatch.setattr(cli, "load", lambda: {"fake_points": fake})
    assert abs(offset_ms(track(v, "fake_points")["points"])) < 10  # was +21 / +42 ms


@pytest.mark.parametrize("cuts", [(), None])  # None: no cuts sent, the scan and the run share one decode (flow_field.Prescan)
def test_flow_field_retimed_by_its_drawings(tmp_path, cuts):
    v = clip(tmp_path / "f3.mp4", 3, 24, 120, 60)  # a thin upright part, 1.25 % of the frame, on threes
    assert abs(offset_ms(track(v, "flow_field", {"flow_device": "cpu"}, cuts)["points"])) < 15  # was +81 ms


def test_thumbs_win_where_both_see_holds():
    """Whole picture on twos, and the run also calls 1 in 4 held frames new (something else in the frame changed) and
    re-tracks it to about the same place. Retimed by the run's drawings, that frame is a step again; the thumbs see the
    twos, so they retime (on the gold set the run's drawings there lost 0.04 turn F1)."""
    rng = np.random.default_rng(1)
    n = 96
    ts = np.arange(n) * 1000 / FPS
    pics = [cv2.GaussianBlur(rng.integers(0, 256, (36, 64), dtype=np.uint8), (0, 0), 1).astype(np.float32) for _ in range(n // 2)]
    thumbs = [pics[k // 2] for k in range(n)]
    v = np.sin(2 * np.pi * F * (ts - ts % (2000 / FPS)) / 1000)  # the part's drawing, every 2nd frame
    new = np.arange(n) % 2 == 0
    new[1::8] = True  # held frames the run re-tracked
    v[1::8] += 1e-3
    p = {"held_retime": "auto", "loop_fold": "off"}
    got = cli._loop_post(ts, v.copy(), thumbs, p, [])
    assert held_frames(thumbs)["step"] == 2
    np.testing.assert_allclose(cli._loop_post(ts, v.copy(), thumbs, p, [], new=list(new)), got)
