"""Scene detector (pawtrack/scenes.py) on synthetic 160 px clips: hard cut, fade out / in through black, dissolve,
flash, still, a fast pan, and the same on twos. CPU only, no video files."""
import numpy as np
import pytest
import cv2

from pawtrack.registry import coerce
from pawtrack.scenes import SCENE_PARAMS, CutDetector

W, H, FPS = 160, 90, 30
DT = 1000 / FPS


def texture(seed, tint):
    rng = np.random.default_rng(seed)
    tex = cv2.GaussianBlur(rng.integers(0, 256, (H * 2, W * 2, 3), dtype=np.uint8), (0, 0), 5).astype(np.float32)
    return tex * 0.6 + np.array(tint, np.float32) * 0.4


A, B = texture(1, (200, 120, 60)), texture(2, (30, 60, 220))


def shot(bg, i, moving=True):
    """A frame of a shot: a crop of bg drifting slowly (1 px / 4 frames), a bright disk bobbing (the action)."""
    k = i % 160 if moving else 0
    img = bg[20 + k // 8:20 + k // 8 + H, 30 + k // 4:30 + k // 4 + W].copy()
    if moving:
        y = int(45 + 15 * np.sin(2 * np.pi * i / 24))
        cv2.circle(img, (80, y), 12, (250, 250, 250), -1)
    return img


def run(frames, twos=False, **params):
    p = coerce(SCENE_PARAMS, params)
    det = CutDetector(p)
    rng = np.random.default_rng(0)
    for i, f in enumerate(frames):
        if twos and i % 2:
            f = frames[i - 1]
        det(round(i * DT), np.clip(f + rng.normal(0, 1, f.shape), 0, 255).astype(np.uint8))
    out = det.finish(0, round(len(frames) * DT))
    return out, det.found


def starts(sc):
    return [s["start_ms"] for s in sc[1:]]


def ms(i):
    return round(i * DT)


@pytest.mark.parametrize("twos", [False, True])
def test_hard_cut(twos):
    sc, found = run([shot(A, i) for i in range(60)] + [shot(B, i) for i in range(60)], twos)
    assert starts(sc) == [ms(60)]
    assert sc[0]["transition"] == {"in": None, "out": "cut"} and sc[1]["transition"] == {"in": "cut", "out": None}
    assert all(s["kind"] is None for s in sc)


@pytest.mark.parametrize("twos", [False, True])
def test_fade_through_black(twos):
    fr = [shot(A, i) for i in range(60)]
    fr += [shot(A, 60 + k) * (1 - (k + 1) / 18) for k in range(18)]       # fade out: 60..77, 77 is black
    fr += [np.zeros((H, W, 3), np.float32)] * 15                          # black 78..92
    fr += [shot(B, k) * ((k + 1) / 18) for k in range(18)]                # fade in: 93..110, 110 full
    fr += [shot(B, 18 + k) for k in range(60)]
    sc, found = run(fr, twos)
    assert [s["kind"] for s in sc] == [None, "blank", None]
    a, b = sc[1]["start_ms"], sc[2]["start_ms"]  # the ramps belong to their own pictures: the blank is the black only
    assert abs(a - ms(77)) <= DT * (3 + twos) and abs(b - ms(93)) <= DT * (3 + twos)  # (+ the ramps' near-black ends)
    assert sc[0]["transition"]["out"] == "fade" and sc[1]["transition"]["in"] == "fade"
    assert sc[1]["transition"]["out"] == "fade" and sc[2]["transition"]["in"] == "fade"
    assert 300 <= sc[1]["transition"]["in_ms"] <= 650 and sc[0]["transition"]["out_ms"] == sc[1]["transition"]["in_ms"]
    assert found["blank"] == 1 and found["fade"] == 2


@pytest.mark.parametrize("twos", [False, True])
def test_fade_ramps_belong_to_their_shots(twos):
    """Owner, paw-ef73.13 (reported twice): picture A -> linear fade to black over N frames -> K black frames -> fade in to
    picture B. The blank is the black frames only; A ends at the black with a fade out of the ramp's length, B starts
    after it with a fade in of the ramp's length; no hard cut inside either ramp."""
    N, K, A0 = 15, 12, 60
    fr = [shot(A, i) for i in range(A0)]
    fr += [shot(A, A0 + k) * (1 - (k + 1) / (N + 1)) for k in range(N)]         # fade out: A0 .. A0+N-1
    fr += [np.zeros((H, W, 3), np.float32)] * K                                 # black: A0+N .. A0+N+K-1
    fr += [shot(B, k) * ((k + 1) / (N + 1)) for k in range(N)]                  # fade in: A0+N+K .. A0+2N+K-1
    fr += [shot(B, N + k) for k in range(60)]
    det = CutDetector(coerce(SCENE_PARAMS, {"cut_min_scene_ms": 0}))  # no min length: only the ramps keep cuts out
    rng = np.random.default_rng(0)
    for i, f in enumerate(fr):
        f = fr[i - 1] if twos and i % 2 else f
        det(round(i * DT), np.clip(f + rng.normal(0, 1, f.shape), 0, 255).astype(np.uint8))
    end = round(len(fr) * DT)
    sc = det.finish(0, end)
    assert [s["kind"] for s in sc] == [None, "blank", None], sc
    a, blank, z = sc
    tol = DT * (3 + twos)  # the last / first ramp frames are already dark enough to count as blank
    assert abs(blank["start_ms"] - ms(A0 + N)) <= tol and abs(blank["end_ms"] - ms(A0 + N + K)) <= tol, blank
    assert a["end_ms"] == blank["start_ms"] and a["transition"]["out"] == "fade"
    assert z["start_ms"] == blank["end_ms"] and z["transition"]["in"] == "fade"
    for got in (a["transition"]["out_ms"], z["transition"]["in_ms"]):
        assert abs(got - N * DT) <= 4 * DT, sc
    assert blank["transition"] == {"in": "fade", "out": "fade", "in_ms": a["transition"]["out_ms"],
                                   "out_ms": z["transition"]["in_ms"]}
    assert det.found["blank"] == 1 and det.found["fade"] == 2
    # a cut-sized step in the dark end of a ramp (hue noise in near-black frames) is the fade's own: never a hard cut
    t = det.t
    out_ramp = [k for k in range(len(t)) if a["end_ms"] - a["transition"]["out_ms"] <= t[k] < a["end_ms"]]
    in_ramp = [k for k in range(len(t)) if z["start_ms"] <= t[k] < z["start_ms"] + z["transition"]["in_ms"]]
    dark = [k for k in out_ramp[1:] + in_ramp if det.s[k] < 20]
    assert len([k for k in dark if k in out_ramp]) >= 2 and len([k for k in dark if k in in_ramp]) >= 2
    for k in dark:
        det.raw[k] = True
    assert det.finish(0, end) == sc


def test_title_card_fading_out_stays_one_still():
    """The owner's clip: a title card (a still) fades to black, then the next shot fades in. The card's fade out is its
    own ramp, so the still is measured without it: one 'still' scene with a fade out, no ramp split off as a shot."""
    fr = [shot(A, 0, moving=False)] * 90 + [shot(A, 0, moving=False) * (1 - (k + 1) / 16) for k in range(15)]
    fr += [np.zeros((H, W, 3), np.float32)] * 12 + [shot(B, k) * ((k + 1) / 16) for k in range(15)]
    fr += [shot(B, 15 + k) for k in range(60)]
    sc, _ = run(fr)
    assert [s["kind"] for s in sc] == ["still", "blank", None], sc
    assert sc[0]["transition"]["out"] == "fade" and sc[2]["transition"]["in"] == "fade"


def test_hard_cut_to_black_has_no_fade():
    fr = [shot(A, i) for i in range(60)] + [np.zeros((H, W, 3), np.float32)] * 10 + [shot(B, i) for i in range(60)]
    sc, found = run(fr)
    assert starts(sc) == [ms(60), ms(70)] and [s["kind"] for s in sc] == [None, "blank", None]
    assert sc[1]["transition"] == {"in": "cut", "out": "cut"} and found["fade"] == 0


def test_short_black_is_not_blank():
    fr = [shot(A, i) for i in range(60)] + [np.zeros((H, W, 3), np.float32)] * 3 + [shot(B, i) for i in range(60)]
    sc, found = run(fr)
    assert all(s["kind"] is None for s in sc) and found["blank"] == 0 and len(sc) == 2


def test_blank_is_near_black_throughout():
    """paw-ix6c: a blank frame is near-black everywhere. A dim frame with bright spots (a fade ramp's dark end, a night
    scene: luma mean < 16 and std < 10, the old rule's blank) is a picture; black with compression noise and a stray hot
    pixel is still blank."""
    dim = np.full((H, W, 3), 6, np.float32)
    dim[40:44, 20:24], dim[10:13, 120:123] = 90, 70
    noisy = np.clip(np.random.default_rng(5).normal(3, 3, (H, W, 3)), 0, 255)
    noisy[5, 5], noisy[80, 150] = 60, 45
    head, tail = [shot(A, i) for i in range(60)], [shot(B, i) for i in range(60)]
    sc, found = run(head + [dim] * 30 + tail)
    assert [s["kind"] for s in sc] == [None, None, None] and found["blank"] == 0, sc
    sc, found = run(head + [noisy] * 15 + tail)
    assert [s["kind"] for s in sc] == [None, "blank", None] and found["blank"] == 1, sc
    # white the same way round
    sc, found = run(head + [255 - dim] * 30 + tail)
    assert [s["kind"] for s in sc] == [None, None, None] and found["blank"] == 0, sc
    sc, found = run(head + [255 - noisy] * 15 + tail)
    assert [s["kind"] for s in sc] == [None, "blank", None] and found["blank"] == 1, sc


def test_blank_holds_the_black_of_a_dim_run_only():
    """paw-ix6c: a dark picture with a few bright spots, then black: the blank starts at the black, the dark picture stays the
    scene before (its frames are no blank and no clean frames of a still either)."""
    dim = np.full((H, W, 3), 6, np.float32)
    dim[40:44, 20:24] = 90
    fr = [shot(A, i) for i in range(60)] + [dim] * 20 + [np.zeros((H, W, 3), np.float32)] * 15 + [shot(B, i) for i in range(60)]
    sc, found = run(fr)
    assert [s["kind"] for s in sc] == [None, None, "blank", None], sc
    assert sc[2]["start_ms"] == ms(80) and sc[3]["start_ms"] == ms(95), sc


@pytest.mark.parametrize("twos", [False, True])
def test_dissolve(twos):
    fr = [shot(A, i) for i in range(60)]
    fr += [shot(A, 60 + k) * (1 - (k + 1) / 19) + shot(B, k) * ((k + 1) / 19) for k in range(18)]  # 60..77
    fr += [shot(B, 18 + k) for k in range(60)]
    sc, found = run(fr, twos)
    assert len(sc) == 2 and found["dissolve"] == 1
    assert abs(sc[1]["start_ms"] - ms(69)) <= 2 * DT
    assert sc[0]["transition"]["out"] == "dissolve" and sc[1]["transition"]["in"] == "dissolve"
    assert 400 <= sc[1]["transition"]["in_ms"] <= 800


def stroking(bg, i, period=24, amp=22, ph=None, body=(235, 235, 250)):
    """A close-up mid-stroke: a plain body that fills a third of the picture moves by 2 x amp px, a cycle every `period` frames."""
    img = bg[20:20 + H, 30:30 + W].copy()
    x = 80 + round(amp * np.sin(2 * np.pi * i / period if ph is None else ph))
    cv2.rectangle(img, (x - 32, 0), (x + 32, H), body, -1)
    return img


@pytest.mark.parametrize("twos", [False, True])
@pytest.mark.parametrize("ramp", [40, 75])
def test_dissolve_under_strokes(ramp, twos):
    """A slow dissolve between two views that both keep stroking: no single frame is a blend of the two ends (each has moved
    on), their averages over a stroke are. Without a cut there one run scene, and one direction, spans both views."""
    k = lambda j: min(1, max(0, (j - 120) / ramp))
    fr = [stroking(A, j) * (1 - k(j)) + stroking(B, j, 30, body=(200, 190, 160)) * k(j) for j in range(240 + ramp)]
    sc, found = run(fr, twos)
    assert len(sc) == 2 and found["dissolve"] == 1, sc
    assert abs(sc[1]["start_ms"] - ms(120 + ramp / 2)) <= 400
    assert sc[0]["transition"]["out"] == "dissolve" and sc[1]["transition"]["in"] == "dissolve"


def test_strokes_and_a_slow_drift_are_no_dissolve():
    """The same strokes without a second view, steady, slowing down, or with the camera drifting across: one scene."""
    slowing = np.cumsum([2 * np.pi / (24 + j / 5) for j in range(300)])
    for f in (lambda j: stroking(A, j), lambda j: stroking(A, j, ph=slowing[j]), lambda j: stroking(A[:, j // 4:], j)):
        sc, found = run([f(j) for j in range(300)])
        assert len(sc) == 1 and found["dissolve"] == 0, sc


def test_dissolve_off_is_today():
    fr = [shot(A, i) for i in range(60)]
    fr += [shot(A, 60 + k) * (1 - (k + 1) / 19) + shot(B, k) * ((k + 1) / 19) for k in range(18)]
    fr += [shot(B, 18 + k) for k in range(60)]
    sc, _ = run(fr, cut_dissolve=False)
    assert len(sc) == 1


def test_flash_is_no_cut():
    fr = [shot(A, i) for i in range(120)]
    fr[60] = np.full((H, W, 3), 255, np.float32)
    sc, found = run(fr, cut_min_scene_ms=0)
    assert len(sc) == 1 and found["flash"] == 1
    fr[61] = fr[60]  # two frames at 30 fps = 67 ms: still a flash
    sc, found = run(fr, cut_min_scene_ms=0)
    assert len(sc) == 1 and found["flash"] == 1


def test_still_title_card_between_cuts():
    fr = [shot(A, i) for i in range(60)] + [shot(B, 0, moving=False)] * 75 + [shot(A, i) for i in range(60)]
    sc, found = run(fr)
    assert starts(sc) == [ms(60), ms(135)] and [s["kind"] for s in sc] == [None, "still", None]


def test_frozen_start_splits_off():
    fr = [shot(A, 0)] * 75 + [shot(A, i) for i in range(1, 90)]  # the opening pose held 2.5 s, then the action
    sc, found = run(fr)
    assert [s["kind"] for s in sc] == ["still", None] and abs(sc[1]["start_ms"] - ms(75)) <= DT
    assert found["still"] == 1


def test_short_hold_is_no_still():
    fr = [shot(A, i) for i in range(60)] + [shot(A, 60)] * 30 + [shot(A, i) for i in range(61, 120)]
    sc, found = run(fr)
    assert len(sc) == 1 and found["still"] == 0


def test_fast_pan_is_no_dissolve():
    big = texture(3, (120, 160, 90))
    fr = [big[30:30 + H, 2 * i:2 * i + W] for i in range(80)]
    sc, found = run(fr)
    assert len(sc) == 1 and found["dissolve"] == 0


def test_online_return_is_the_hard_cut_test():
    p = coerce(SCENE_PARAMS, {})
    det = CutDetector(p)
    fr = [shot(A, i) for i in range(60)] + [shot(B, i) for i in range(60)]
    flags = [det(ms(i), f.astype(np.uint8)) for i, f in enumerate(fr)]
    assert [i for i, x in enumerate(flags) if x] == [60]


def test_cut_disabled_is_one_scene():
    sc, _ = run([shot(A, i) for i in range(60)] + [shot(B, i) for i in range(60)], cut_enabled=False)
    assert sc == [{"start_ms": 0, "end_ms": ms(120), "kind": None, "transition": {"in": None, "out": None}}]


def test_scenes_and_track_commands_share_the_detector(tmp_path):
    """End to end on an encoded clip: `scenes` reports the blank and its fades; track without `cuts` cuts at the same
    starts (one detector, run over the range first)."""
    from test_cli import run as cli
    fr = [shot(A, i) for i in range(60)] + [shot(A, 60 + k) * (1 - (k + 1) / 18) for k in range(18)]
    fr += [np.zeros((H, W, 3), np.float32)] * 15 + [shot(B, k) * ((k + 1) / 18) for k in range(18)] + [shot(B, 18 + k) for k in range(60)]
    path = str(tmp_path / "fade.mp4")
    vw = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (2 * W, 2 * H))
    for f in fr:
        vw.write(cv2.resize(np.clip(f, 0, 255).astype(np.uint8), (2 * W, 2 * H)))
    vw.release()
    code, ev, err = cli({"cmd": "scenes", "video": path, "params": {}})
    assert code == 0, err
    sc = ev[-1]["scenes"]
    assert [s["kind"] for s in sc] == [None, "blank", None], sc
    assert sc[0]["transition"]["out"] == "fade" and sc[2]["transition"]["in"] == "fade"
    assert sc[0]["transition"]["in"] is None and sc[-1]["transition"]["out"] is None
    code, ev, err = cli({"cmd": "track", "video": path, "tracker": "lk_box", "start_ms": 0, "end_ms": sc[-1]["end_ms"],
                         "roi": {"kind": "box", "x": 0.4, "y": 0.3, "w": 0.2, "h": 0.4}, "params": {}})
    assert code == 0, err
    assert [s["start_ms"] for s in ev[-1]["scenes"]] == [s["start_ms"] for s in sc]
    assert any(e.get("stage") == "scenes" for e in ev if e["type"] == "progress")
