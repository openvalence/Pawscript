"""pawtrack.camera on synthetic 160 px frame sequences (CPU): the classifier's kinds, held frames, the
scenes command's camera segments; pipeline.rolling_axes (the turntable's rolling stroke axis)."""
import json

import cv2
import numpy as np
import pytest

import make_video as mv
from pawtrack import camera as C
from pawtrack.pipeline import pca_axis, project_auto, rolling_axes
from test_cli import run

FPS, N, W, H = 30, 90, 160, 90
RNG = np.random.default_rng(7)
BIG = cv2.GaussianBlur((RNG.random((600, 900)) * 255).astype(np.uint8), (0, 0), 1.5)
PATCH = cv2.GaussianBlur((np.random.default_rng(8).random((H // 2, W // 2)) * 255).astype(np.uint8), (0, 0), 1.5)


def crop(x, y, s=1.0):
    """160 x 90 gray view of BIG centered at (300 + x, 250 + y), s = zoom (> 1 = in)."""
    M = np.float32([[s, 0, W / 2 - s * (300 + x)], [0, s, H / 2 - s * (250 + y)]])
    return cv2.warpAffine(BIG, M, (W, H), flags=cv2.INTER_LINEAR)


def kinds(frames):
    det = C.CameraDetector()
    for i, f in enumerate(frames):
        det(round(i * 1000 / FPS), cv2.cvtColor(f, cv2.COLOR_GRAY2BGR))
    t, m = det.motion()
    return C.classify(t, m, round(len(frames) * 1000 / FPS), det.still()), m


def dominant(segs):
    """The kind covering most of the segments' time, None for none."""
    tot = {}
    for s in segs:
        tot[s["kind"]] = tot.get(s["kind"], 0) + s["t1"] - s["t0"]
    return max(tot, key=tot.get) if tot else None


def only(segs):
    return dominant(segs), {s["kind"] for s in segs}


def test_static():
    segs, _ = kinds([crop(0, 0) for _ in range(N)])
    assert only(segs) == ("static", {"static"})


def test_pan_direction_and_amount():
    segs, _ = kinds([crop(1.5 * i, 0) for i in range(N)])  # the view moves right: content moves left
    s = max(segs, key=lambda s: s["t1"] - s["t0"])
    assert s["kind"] == "pan" and s["dir"] == "right"
    assert s["amount"] == pytest.approx(1.5 * (s["t1"] - s["t0"]) * FPS / 1000 / W, rel=0.25)


def test_tilt_is_a_pan_up_or_down():
    segs, _ = kinds([crop(0, -1.0 * i) for i in range(N)])  # the view moves up: content moves down
    s = max(segs, key=lambda s: s["t1"] - s["t0"])
    assert s["kind"] == "pan" and s["dir"] == "up"


def test_zoom_in():
    segs, _ = kinds([crop(0, 0, 1.01 ** i) for i in range(N)])
    s = max(segs, key=lambda s: s["t1"] - s["t0"])
    assert s["kind"] == "zoom" and s["dir"] == "in" and s["amount"] > 1.2


def test_pan_on_twos_is_spread_over_the_held_frames():
    frames = [crop(3.0 * (i // 2), 0) for i in range(N)]  # a new drawing every second frame
    segs, m = kinds(frames)
    assert dominant(segs) == "pan"
    dx = m[2:-2, 0] * W
    assert np.allclose(dx, -1.5, atol=0.15)  # 0, 3, 0, 3 px -> a steady 1.5 px per frame


def test_handheld_jitter():
    j = np.random.default_rng(3).normal(0, 2.5, (N, 2))
    segs, _ = kinds([crop(*j[i]) for i in range(N)])
    assert dominant(segs) == "handheld"


def wobble(n=120, amp=2.0):
    """A locked-off shot: a strip of textured background along the top, flat elsewhere, and three body parts (left,
    right, center) that each drift their own irregular way by about amp px: most corners of the border ring move."""
    rng = np.random.default_rng(6)
    k = np.ones(8) / 8
    paths = [np.stack([np.convolve(rng.normal(0, 1, n + 7), k, "valid") for _ in range(2)], 1) for _ in range(3)]
    boxes = [(28, 90, 0, 50), (24, 90, 112, 160), (30, 80, 62, 100)]  # y0, y1, x0, x1
    out = []
    for i in range(n):
        f = np.full((H, W), 128, np.uint8)
        f[:16] = BIG[100:116, 100:100 + W]
        for (y0, y1, x0, x1), p, o in zip(boxes, paths, (200, 400, 600)):
            d = amp * p[i] / p.std()
            M = np.float32([[1, 0, -o - x0 + d[0]], [0, 1, -o - y0 + d[1]]])
            f[y0:y1, x0:x1] = cv2.warpAffine(BIG, M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR)
        out.append(f)
    return out


def test_body_wobble_over_a_still_background_is_static():
    frames = wobble()
    segs, m = kinds(frames)
    assert np.hypot(m[:, 4] * W, m[:, 5] * H).max() > 0.3  # the bodies do bend the border ring's path
    assert only(segs) == ("static", {"static"})  # paw-uirk: the background did not move, so neither did the camera


def test_a_shaking_camera_is_not_still():
    j = np.random.default_rng(3).normal(0, 2.5, (N, 2))
    det = C.CameraDetector()
    for i in range(N):
        det(round(i * 1000 / FPS), crop(*j[i]))
    s = det.still()
    assert np.isnan(s[:int(C.BASE_MS * FPS / 1000)]).all()  # no drawing BASE_MS back yet: not measured
    assert np.nanmedian(s) < C.STILL_MIN
    det = C.CameraDetector()
    for i in range(N):
        det(round(i * 1000 / FPS), crop(0, 0) if i % 2 else cv2.add(crop(0, 0), 8))  # a new drawing each frame, nothing moves
    assert np.nanmin(det.still()) > 0.7


def test_reciprocal_bob():
    segs, _ = kinds([crop(0, 5 * np.sin(2 * np.pi * 1.5 * i / FPS)) for i in range(N)])
    s = max(segs, key=lambda s: s["t1"] - s["t0"])
    assert s["kind"] == "reciprocal" and s["dir"] == "vertical"


def test_orbit_border_streams_center_stays():
    def frame(i):
        f = crop(2.0 * i, 0)
        f[H // 4:H // 4 + H // 2, W // 4:W // 4 + W // 2] = PATCH  # the subject stays put while the background streams
        return f
    segs, _ = kinds([frame(i) for i in range(N)])
    s = max(segs, key=lambda s: s["t1"] - s["t0"])
    assert s["kind"] == "orbit" and s["dir"] == "right"


def test_short_scene_is_static():
    segs, _ = kinds([crop(3.0 * i, 0) for i in range(20)])  # < NET_MS: too short to tell
    assert only(segs) == ("static", {"static"})


def test_scenes_command_reports_camera_segments(tmp_path):
    v = str(mv.make(tmp_path / "s.mp4"))
    code, ev, err = run({"cmd": "scenes", "video": v, "params": {}})
    assert code == 0, err
    sc = ev[-1]["scenes"]
    assert all(isinstance(s["camera"], list) for s in sc)
    assert all(g["kind"] in C.KINDS and s["start_ms"] <= g["t0"] < g["t1"] <= s["end_ms"] for s in sc for g in s["camera"])
    assert not any(s.get("split") or s.get("continues") for s in sc)  # paw-dbgq: no camera splits by default
    json.dumps(ev[-1])


def test_a_pan_is_a_range_not_a_cut(tmp_path):
    """paw-dbgq: a static - pan - static take is one scene by default; its camera segments still carry the pan (the
    app proposes camera ranges from them)."""
    v = tmp_path / "pan.mp4"
    xs = [0.0] * 45 + [0.5 * i for i in range(60)] + [30.0] * 45  # a slow pan from rest (paw-pvto: a fast one reads reciprocal)
    vw = cv2.VideoWriter(str(v), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    for x in xs:
        vw.write(cv2.cvtColor(crop(x, 0), cv2.COLOR_GRAY2BGR))
    vw.release()
    code, ev, err = run({"cmd": "scenes", "video": str(v), "params": {}})
    assert code == 0, err
    sc = ev[-1]["scenes"]
    assert len(sc) == 1 and "split" not in sc[0]
    pans = [g for g in sc[0]["camera"] if g["kind"] == "pan"]
    assert pans and pans[0]["dir"] == "right" and 1000 <= pans[0]["t0"] <= 2500 and 3000 <= pans[0]["t1"] <= 4500


def test_rolling_axis_is_byte_identical_when_the_axis_holds():
    t = np.arange(600) / 30
    xy = np.c_[0.3 * np.sin(2 * np.pi * t), 1.0 * np.sin(2 * np.pi * t)] + np.random.default_rng(1).normal(0, 0.01, (600, 2))
    assert rolling_axes(xy) is None
    assert np.array_equal(project_auto(xy), (xy - xy.mean(0)) @ pca_axis(xy))


def test_rolling_axis_follows_a_turning_stroke():
    t = np.arange(900) / 30
    ang = np.radians(360 * t / t[-1])  # the stroke axis turns a full circle over the scene (a turntable)
    s = np.sin(2 * np.pi * 1.2 * t)
    xy = np.c_[np.cos(ang) * s, np.sin(ang) * s]
    r = rolling_axes(xy)
    assert r is not None
    rolled = ((xy - r[1]) * r[0]).sum(1)
    fixed = (xy - xy.mean(0)) @ pca_axis(xy)
    assert abs(np.corrcoef(rolled, s)[0, 1]) > 0.95 > abs(np.corrcoef(fixed, s)[0, 1])
