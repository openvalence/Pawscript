"""cut_live (pawtrack/scenes.py): live footage on a static mount. A body close to the camera that lunges after a still
moment, over a dim, gray, noisy room with exposure flicker, is no cut (the adaptive rule calls every lunge one); a real
change of picture is one cut at its frame. Synthetic 160 px frames, CPU only."""
import numpy as np
import pytest
import cv2

from test_scenes import H, W, DT, run, starts, ms


def room(seed, tint, sat):
    r = np.random.default_rng(seed)
    t = cv2.GaussianBlur(r.integers(0, 256, (H, W, 3), dtype=np.uint8), (0, 0), 3).astype(np.float32)
    g = t.mean(2, keepdims=True)
    return (g + (t - g) * sat) * 0.5 + np.array(tint, np.float32) * 0.5


ROOM, OTHER = room(3, (60, 58, 55), 0.15), room(11, (90, 70, 60), 0.2)
BODY, BODY2 = room(4, (120, 100, 95), 0.3), room(5, (150, 120, 110), 0.3)


def take(n, flicker, bg=ROOM, seed=1, body=BODY, x0=80, phase=0):
    """n frames: still most of the time, a fast lunge over 6 frames every 3 s; exposure flicker and sensor noise."""
    rng, out = np.random.default_rng(seed), []
    for i in range(n):
        img = bg.copy()
        if body is not None:
            k = (i + phase) % 90
            x, r = int(x0 + (60 * np.sin(np.pi * k / 6) if k < 6 else 0)), 45
            img[max(0, 50 - r):50 + r, max(0, x - r):min(W, x + r)] = body[max(0, 50 - r):50 + r, max(0, x - r):min(W, x + r)]
        img = img * (1.0 + flicker * (rng.random() - 0.5)) + rng.normal(0, 3, img.shape)
        out.append(np.clip(img, 0, 255).astype(np.uint8))
    return out


@pytest.mark.parametrize("flicker", [0.0, 0.2])
def test_lunges_on_a_static_mount_are_no_cuts(flicker):
    fr = take(900, flicker)
    sc, _ = run(fr)
    assert len(sc) == 1, "the body is back where it was right after each lunge: no cut (scenes.py return)"
    sc, found = run(fr, cut_live=True)
    assert len(sc) == 1 and found["still"] == 0


@pytest.mark.parametrize("flicker", [0.0, 0.2])
def test_two_shots_on_a_static_mount_are_two_shots(flicker):
    fr = take(450, flicker) + take(450, flicker, bg=OTHER, seed=2, body=BODY2, x0=40, phase=45)
    sc, _ = run(fr, cut_live=True)
    assert starts(sc) == [ms(450)]


def test_a_cut_too_close_to_the_last_is_dropped():
    fr = take(450, 0.1) + take(30, 0.1, bg=OTHER, seed=2, body=BODY2, x0=40, phase=45) + take(450, 0.1, seed=3, phase=45)
    sc, _ = run(fr, cut_live=True)
    assert len(sc) == 2, "the 1 s insert is shorter than LIVE_MIN_SHOT_MS: one of its cuts stands"
