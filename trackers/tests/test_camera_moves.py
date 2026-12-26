"""pawtrack.camera_moves on synthetic clips with known moves (experiments/camdet synth.py, no footage): every move found with
its start and end within TOL_MS and the right kind, no range on a still scene, body strokes, a close-up, sub-pixel wobble,
a reciprocal bob (also a big one drifting slowly: paw-ndd9) or handheld jitter. paw-pvto: a fast pan from rest (camera.py read it reciprocal). paw-uirk: sub-pixel
body wobble over a still background (camera.py split it as handheld)."""
import math

import cv2
import numpy as np
import pytest

from pawtrack.camera_moves import MoveDetector

FPS, W, H = 30, 320, 180
TOL_MS = 100
_rng = np.random.default_rng(7)
BIG = cv2.GaussianBlur((_rng.random((1400, 2000)) * 255).astype(np.uint8), (0, 0), 2.0)
BODY = cv2.GaussianBlur((np.random.default_rng(9).random((400, 400)) * 255).astype(np.uint8), (0, 0), 2.0)
ms = lambda i: round(i * 1000 / FPS)


def view(x, y, s=1.0):
    M = np.float32([[s, 0, W / 2 - s * (700 + x)], [0, s, H / 2 - s * (500 + y)]])
    return cv2.warpAffine(BIG, M, (W, H), flags=cv2.INTER_LINEAR)


def body(f, frac, dx, dy):
    """A textured body filling frac of the frame (centered), shifted by (dx, dy) px."""
    bw, bh = int(W * math.sqrt(frac)), int(H * math.sqrt(frac))
    x0, y0 = (W - bw) // 2, (H - bh) // 2
    f[y0:y0 + bh, x0:x0 + bw] = cv2.warpAffine(BODY, np.float32([[1, 0, -50 + dx], [0, 1, -50 + dy]]), (bw, bh), flags=cv2.INTER_LINEAR)
    return f


def stroke(i, a=6):
    p = 2 * math.pi * 1.5 * i / FPS
    return a * math.sin(p), 0.5 * a * math.sin(p + 1)


ramp = lambda i, a, b: min(max(i - a, 0), b - a)


def clip(name, n=150):
    """-> frames (gray W x H), truth [(t0, t1, kind)]."""
    if name == "static_body":
        return [body(view(0, 0), 0.4, *stroke(i)) for i in range(n)], []
    if name == "slow_pan_body":
        return [body(view(1.0 * ramp(i, 45, 105), 0), 0.4, *stroke(i)) for i in range(n)], [(ms(45), ms(105), "pan")]
    if name == "fast_pan_from_rest":  # paw-pvto
        return [view(6.0 * ramp(i, 45, 105), 0) for i in range(n)], [(ms(45), ms(105), "pan")]
    if name == "fast_pan_body":
        return [body(view(5.0 * ramp(i, 45, 105), 0), 0.3, *stroke(i)) for i in range(n)], [(ms(45), ms(105), "pan")]
    if name == "zoom_in":
        return [body(view(0, 0, 1.01 ** ramp(i, 45, 90)), 0.2, *stroke(i, 4)) for i in range(n)], [(ms(45), ms(90), "zoom")]
    if name == "tilt_on_twos":
        return [view(0, -2.0 * ramp(2 * (i // 2), 40, 110)) for i in range(n)], [(ms(40), ms(110), "tilt")]
    if name == "handheld":
        j = np.random.default_rng(3).normal(0, 4, (n, 2))
        return [view(*j[i]) for i in range(n)], []
    if name == "reciprocal_bob":
        return [view(0, 8 * math.sin(2 * math.pi * 1.5 * i / FPS)) for i in range(n)], []
    if name == "pov_bob_drift":  # paw-ndd9: a POV shot's big bob with a slow drift read as one long tilt over the whole shot
        return [view(0, 30 * math.sin(2 * math.pi * 1.5 * i / FPS) + 0.3 * i) for i in range(n)], []
    if name == "closeup_body":
        return [body(view(0, 0), 0.8, *stroke(i, 10)) for i in range(n)], []
    if name == "subpixel_wobble":  # paw-uirk
        r = np.random.default_rng(5).normal(0, 0.3, (n, 2))
        return [body(view(0, 0), 0.5, *r[i]) for i in range(n)], []
    raise KeyError(name)


def small(f):
    return cv2.resize(f, (160, 90), interpolation=cv2.INTER_AREA)  # Detect's scan width


def run(frames):
    det = MoveDetector()
    for i, f in enumerate(frames):
        det(ms(i), small(f))
    return det.ranges(0, ms(len(frames)))


@pytest.mark.parametrize("name", ["slow_pan_body", "fast_pan_from_rest", "fast_pan_body", "zoom_in", "tilt_on_twos"])
def test_a_move_is_one_range_with_its_edges(name):
    fr, [(a, b, _)] = clip(name)
    R = run(fr)
    assert len(R) == 1, R
    r = R[0]
    assert abs(r["t0"] - a) <= TOL_MS and abs(r["t1"] - b) <= TOL_MS, (r, a, b)
    assert r["kind"] == "move" and "dir" not in r, r  # paw-nb8tg: every range Detect proposes is a Camera move, no direction


@pytest.mark.parametrize("name", ["static_body", "handheld", "reciprocal_bob", "pov_bob_drift", "closeup_body", "subpixel_wobble"])
def test_no_range_without_a_camera_move(name):
    assert run(clip(name)[0]) == []


def test_a_pan_and_zoom_at_once_is_one_move():
    """A pan and a zoom of the same size at once (it was '?': no kind led): one Camera move over the right span."""
    fr = [view(3.0 * ramp(i, 45, 105), 0, 1.006 ** ramp(i, 45, 105)) for i in range(150)]
    R = run(fr)
    assert len(R) == 1 and R[0]["kind"] == "move", R
    assert abs(R[0]["t0"] - ms(45)) <= TOL_MS and abs(R[0]["t1"] - ms(105)) <= TOL_MS, R


def test_a_cut_starts_over():
    """cut() between two shots: nothing measured across it, each shot's ranges are its own."""
    det = MoveDetector()
    a, _ = clip("static_body", 60)
    b, _ = clip("fast_pan_from_rest")
    for i, f in enumerate(a + b):
        if i == len(a):
            det.cut()
        det(ms(i), small(f))
    assert det.ranges(0, ms(len(a))) == []
    R = det.ranges(ms(len(a)), ms(len(a) + len(b)))
    assert len(R) == 1 and R[0]["kind"] == "move"
