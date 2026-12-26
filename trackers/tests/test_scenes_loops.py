"""paw-fc0r: hard cuts inside fast loops (pawtrack/scenes.py cut_repeat). A fast cycle makes every step big, so the
adaptive rule (3 x the window max) misses a cut between two loops of similar color; the cycle-aware rule (a cut's first
frame has no near twin one cycle back) finds it at its exact frame, and stays quiet where a loop continues under a pan
or stops into free motion. Synthetic 160 px frames, CPU only."""
import numpy as np
import pytest
import cv2

from test_scenes import H, W, DT, texture, run, starts, ms

BG = texture(7, (90, 150, 110))          # one set, similar colors for both angles
BLOBS = [texture(8 + k, (210, 190, 170)) for k in range(2)]


def drawing(angle, d, period=8, pan=0, free=None):
    """Frame of a loop drawn in `period` drawings (d = drawing index, or free = a non-repeating phase), seen from camera
    angle 0 (wide) or 1 (closer, offset): the same set and characters, so the colors barely change at a cut."""
    ox, oy, z = (30 + pan, 20, 1.0) if angle == 0 else (120 + pan, 60, 1.8)
    crop = BG[oy:oy + int(H / z), ox:ox + int(W / z)]
    img = cv2.resize(crop, (W, H), interpolation=cv2.INTER_AREA)
    ph = (d / period) if free is None else free
    for k, blob in enumerate(BLOBS):   # two big bodies moving fast, a large step every frame
        x = int(W * (0.3 + 0.4 * k) + 40 * np.sin(2 * np.pi * ph + k + 2 * angle))
        y = int(H * 0.5 + 25 * np.cos(2 * np.pi * ph + 2 * k))
        r = int(20 * z)
        x0, y0 = max(0, x - r), max(0, y - r)
        img[y0:y + r, x0:x + r] = blob[:min(H, y + r) - y0, :min(W, x + r) - x0]
    return img


def loop(angle, n, start=0, period=8, **kw):
    return [drawing(angle, (start + i) % period, period, **kw) for i in range(n)]


def test_cut_between_two_fast_loops_of_similar_color():
    fr = loop(0, 8 * 12) + loop(1, 8 * 12, start=3)
    sc, _ = run(fr, cut_repeat=False)
    assert len(sc) == 1, "the adaptive rule alone misses it (the paw-fc0r case)"
    sc, _ = run(fr)
    assert starts(sc) == [ms(96)]


def test_cut_between_two_fast_loops_on_twos():
    fr = [f for f in loop(0, 4 * 12) for _ in (0, 1)] + [f for f in loop(1, 4 * 12, start=1) for _ in (0, 1)]
    sc, _ = run(fr)
    assert starts(sc) == [ms(96)]


def test_loop_under_a_pan_is_no_cut():
    fr = [drawing(0, i % 8, pan=i // 3) for i in range(8 * 20)]   # the camera travels; no cycle repeats exactly
    sc, _ = run(fr)
    assert len(sc) == 1


def test_loop_stopping_into_free_motion_is_no_cut():
    rng = np.random.default_rng(5)
    ph = np.cumsum(rng.uniform(0.05, 0.2, 100))
    fr = loop(0, 8 * 12) + [drawing(0, 0, free=p) for p in ph]
    sc, _ = run(fr)
    assert len(sc) == 1


@pytest.mark.parametrize("at", [40, 100])
def test_flash_inside_a_fast_loop_is_still_no_cut(at):
    fr = loop(0, 8 * 18)
    fr[at] = np.full((H, W, 3), 255, np.float32)
    sc, found = run(fr, cut_min_scene_ms=0)
    assert len(sc) == 1 and found["flash"] == 1


def test_numbers_of_the_case():
    """The step inside the loop is big and the cut's step under 3 x it (why the old rule missed it); the cut's novelty
    is far above the loop's (its frames repeat a cycle back)."""
    from pawtrack.registry import coerce
    from pawtrack.scenes import SCENE_PARAMS, CutDetector
    det = CutDetector(coerce(SCENE_PARAMS, {}))
    for i, f in enumerate(loop(0, 96) + loop(1, 96, start=3)):
        det(ms(i), np.clip(f, 0, 255).astype(np.uint8))
    d, nov = det.d, det.nov
    assert 15 <= d[96] < 3 * (max(d[88:96]) + 1)
    assert nov[96] >= 5 * (max(nov[88:96]) + 1)


def test_scenes_command_finds_the_loop_cut(tmp_path):
    """End to end: the encoded clip through the `scenes` command (the CLI the app runs): the cut at its exact frame."""
    from test_cli import run as cli
    from test_scenes import FPS
    path = str(tmp_path / "loops.mp4")
    vw = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (2 * W, 2 * H))
    for f in loop(0, 96) + loop(1, 96, start=3):
        vw.write(cv2.resize(np.clip(f, 0, 255).astype(np.uint8), (2 * W, 2 * H)))
    vw.release()
    code, ev, err = cli({"cmd": "scenes", "video": path, "params": {}})
    assert code == 0, err
    sc = ev[-1]["scenes"]
    assert [round(s["start_ms"] / DT) for s in sc[1:]] == [96], sc


def slam(angle, cycles, gap=14, start=0):
    """A stroke in two held drawings, a hard jump between them: every step before the jump is still."""
    a, b = (drawing(angle, d) for d in (0, 4))
    return ([a] * gap + [b] * gap) * cycles


def test_one_hard_jump_a_stroke_is_no_cut():
    fr = slam(0, 10)
    sc, _ = run(fr)
    assert starts(sc) == [], "the owner's video of Dec 24: one false cut a stroke"


def test_a_cut_right_after_a_false_one_is_found():
    fr = slam(0, 6) + [drawing(1, 2)] * 40   # the last jump is 14 frames (under cut_min_scene_ms) before the real cut
    sc, _ = run(fr)
    assert starts(sc) == [ms(6 * 28)]


def test_an_insert_of_a_second_is_a_shot():
    fr = [drawing(0, 0)] * 40 + [drawing(1, 2)] * 30 + [drawing(0, 0)] * 40   # the first picture is back after 1 s
    sc, _ = run(fr)
    assert starts(sc) == [ms(40), ms(70)]


def rough(angle, n, seed, twos=False):
    """A fast loop whose cycles are not exact (the phase and the camera wander), so its own frames are new to the last cycle too.
    Angle 1 is a little darker: the light falls differently there."""
    rng = np.random.default_rng(seed)
    ph = np.cumsum(rng.uniform(0.05, 0.21, n // 2 if twos else n))
    pan = np.round(6 * np.sin(np.arange(len(ph)) / 9)).astype(int)
    fr = [drawing(angle, 0, free=p, pan=int(q)) * (0.8 if angle else 1.0) for p, q in zip(ph, pan)]
    return [f for f in fr for _ in (0, 1)] if twos else fr


@pytest.mark.parametrize("seed, twos", [(5, False), (3, True)])
def test_cut_between_two_similar_angles_of_a_rough_loop(seed, twos):
    """paw-tbj1c: the step is under 3 x the loop's own and its novelty under 5 x: only the two sides tell (they never meet)."""
    fr = rough(0, 96, seed, twos) + rough(1, 96, seed + 1, twos)
    sc, _ = run(fr)
    assert starts(sc) == [ms(96)]


@pytest.mark.parametrize("twos", [False, True])
def test_a_rough_loop_alone_is_no_cut(twos):
    for seed in range(4):
        assert starts(run(rough(seed % 2, 240, seed, twos))[0]) == []


def test_a_jump_inside_a_rough_loop_is_no_cut():
    fr = rough(0, 200, 3)
    sc, _ = run(fr[:90] + fr[94:])   # four drawings dropped: one hard jump, the same view on both sides
    assert starts(sc) == []


def test_the_sample_clips_two_cuts():
    """The bundled sample (dev/sample/truth.json): the second cut joins two like angles inside a fast loop."""
    import json
    from pathlib import Path
    from pawtrack.registry import coerce
    from pawtrack.scenes import SCAN_WIDTH, SCENE_PARAMS, CutDetector
    from pawtrack.video import open_frames
    root = Path(__file__).resolve().parents[2]
    det, truth = CutDetector(coerce(SCENE_PARAMS, {})), json.loads((root / "dev/sample/truth.json").read_text())
    for t, img in open_frames(str(root / "sample/Pawscript sample.mp4"), 0, None, width=SCAN_WIDTH)[1]:
        det(t, img)
    got = [s["start_ms"] for s in det.finish(0, truth["frames"] * 1000 / truth["fps"])[1:]]
    assert [round(t * truth["fps"] / 1000) for t in got] == truth["cuts"]
