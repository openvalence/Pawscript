"""SAM 2.1 mask tracker. The mask_stats test runs everywhere; the rest needs the sam2 extra and a CUDA
GPU (skipped otherwise; deselect with -m "not gpu"). Uses the tiny model (downloads ~150 MB once)."""
import importlib.util

import numpy as np
import pytest

import make_video as mv
from pawtrack.trackers.sam2_mask import mask_stats
from test_cli import DUR_MS, run, video  # noqa: F401 (video = fixture)

BLOB_BOX = {"kind": "box", "x": (mv.CX - 45) / mv.W, "y": (mv.CY - 45) / mv.H, "w": 90 / mv.W, "h": 90 / mv.H}
CLICK = {"kind": "points", "points": [[mv.CX / mv.W, mv.CY / mv.H]]}


def _cuda():
    if not (importlib.util.find_spec("torch") and importlib.util.find_spec("sam2")):
        return False
    import torch
    return torch.cuda.is_available()


def gpu(f):
    return pytest.mark.gpu(pytest.mark.skipif(not _cuda(), reason="needs `--extra sam2` and CUDA")(f))


def test_mask_stats():
    m = np.zeros((360, 640), bool)
    m[100:130, 200:440] = True  # 240 x 30 rod
    ch, _ = mask_stats(m, "auto")
    assert ch["axis_len"] * 360 == pytest.approx(240, rel=0.01)
    assert ch["axis_width"] * 360 == pytest.approx(30, rel=0.02)
    assert ch["len_over_width"] == pytest.approx(8, rel=0.03) and abs(ch["axis_angle"]) < 1
    assert ch["bulge"] == pytest.approx(1, abs=0.1)
    m[90:140, 200:230] = True  # knot at the left end
    assert mask_stats(m, "left")[0]["bulge"] > 1.5
    assert mask_stats(m, "right")[0]["bulge"] == pytest.approx(1, abs=0.1)
    assert mask_stats(np.zeros((10, 10), bool), "auto")[0] is None


def track(video, roi, end_ms, **params):
    code, ev, err = run({"cmd": "track", "video": video, "tracker": "sam2_mask", "start_ms": 0,
                         "end_ms": end_ms, "roi": roi, "params": {"model": "tiny", **params}})
    assert code == 0, err
    return ev


def _corr(pairs, truth):
    t, v = np.array([p for p in pairs if p[1] is not None], float).T
    return np.corrcoef(v, truth(t))[0, 1]


@gpu
@pytest.mark.parametrize("roi", [BLOB_BOX, CLICK], ids=["box", "click"])
def test_sam2_follows_blob(video, roi):
    ev = track(video, roi, DUR_MS, primary="centroid_y")
    res = ev[-1]
    frames = [e for e in ev if e["type"] == "frame"]
    assert len(frames) == mv.N and all(e["overlay"]["masks"] for e in frames)
    assert set(res["channels"]) == {"centroid_x", "centroid_y", "area", "axis_len", "axis_width",
                                    "len_over_width", "axis_angle", "bulge", "raw_px"}
    gt_y = lambda t: mv.blob_y(t / 1000) / mv.H
    assert _corr(res["channels"]["centroid_y"], gt_y) > 0.9
    cy = np.array([v for _, v in res["channels"]["centroid_y"] if v is not None])
    assert np.abs(cy - gt_y(np.array([t for t, v in res["channels"]["centroid_y"] if v is not None]))).max() * mv.H < 4  # px
    assert _corr(res["samples"], lambda t: -np.sin(2 * np.pi * mv.FREQ * t / 1000)) > 0.9
    assert min(c for _, c in res["confidence"][1:]) >= 0 and np.median([c for _, c in res["confidence"]]) > 0.9


@gpu
def test_sam2_visible_length(tmp_path):
    v = str(mv.make_rod(tmp_path / "rod.mp4"))
    x0 = mv.rod_left(0)
    roi = {"kind": "box", "x": (x0 - 10) / mv.W, "y": (mv.ROD_Y - 25) / mv.H,
           "w": (mv.OCC_X - x0 + 10) / mv.W, "h": 50 / mv.H}
    res = track(v, roi, 5000, chunk_frames=40)[-1]  # small chunks: exercises the chunk hand-over too
    truth = lambda t: np.array([mv.rod_visible_len(round(x * mv.FPS / 1000)) for x in t])
    for ch in ("axis_len", "len_over_width"):
        r = _corr(res["channels"][ch], truth)
        assert r > 0.9, (ch, r)
    assert _corr(res["samples"], truth) > 0.9  # default primary = len_over_width
    L = np.array([v for _, v in res["channels"]["axis_len"]]) * mv.H
    assert np.abs(L - truth([t for t, _ in res["channels"]["axis_len"]])).max() < 12  # px


KNOT_X, KNOT_W, KNOT_H = 30, 30, 60  # knot: rod coords 30..60 from the left end, twice the rod width


def knot_left(i):
    return 315 + 85 * np.sin(2 * np.pi * mv.FREQ * i / mv.FPS)  # 230..400 px; the occluder starts at OCC_X = 420


def make_knot(path):
    """Rod with a knot near its base sliding in and out of an occluder; the tip end is always hidden."""
    import cv2
    rng = np.random.default_rng(4)
    bg, occ = mv._texture(rng, mv.H, mv.W, (200, 120, 60)), mv._texture(rng, mv.H, mv.W - mv.OCC_X, (60, 60, 200))
    rod = mv._texture(rng, KNOT_H, mv.ROD_L, (40, 200, 240))
    shape = np.zeros((KNOT_H, mv.ROD_L), bool)
    shape[(KNOT_H - mv.ROD_W) // 2:(KNOT_H + mv.ROD_W) // 2] = True
    shape[:, KNOT_X:KNOT_X + KNOT_W] = True
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), mv.FPS, (mv.W, mv.H))
    for i in range(mv.N // 2):
        img = bg.copy()
        x = int(round(knot_left(i)))
        y0 = mv.ROD_Y - KNOT_H // 2
        w = min(mv.ROD_L, mv.W - x)
        sub = img[y0:y0 + KNOT_H, x:x + w]
        sub[shape[:, :w]] = rod[:, :w][shape[:, :w]]
        img[:, mv.OCC_X:] = occ
        vw.write(np.clip(img + rng.normal(0, 4, img.shape), 0, 255).astype(np.uint8))
    vw.release()
    return path


@gpu
def test_sam2_knot(tmp_path):
    """The box is only the first-frame prompt: the mask must follow the rod beyond it (visible length up to
    190 px, the box is 115 px wide), bulge must peak while the knot is just outside the occluder (it is then in
    the basal third of the visible part, base = the end at the occluder), and axis_len tracks the visible length."""
    v = str(make_knot(tmp_path / "knot.mp4"))
    x0 = knot_left(0)
    roi = {"kind": "box", "x": (x0 - 10) / mv.W, "y": (mv.ROD_Y - 40) / mv.H, "w": (mv.OCC_X - x0 + 10) / mv.W, "h": 80 / mv.H}
    res = track(v, roi, 5000, chunk_frames=40)[-1]
    t = np.array([p[0] for p in res["channels"]["axis_len"]], float)
    i = np.round(t * mv.FPS / 1000).astype(int)
    left = knot_left(i)
    vis_len = np.clip(mv.OCC_X - np.round(left), 0, mv.ROD_L)
    L = np.array([np.nan if p[1] is None else p[1] for p in res["channels"]["axis_len"]]) * mv.H
    assert np.nanmax(L) > 160, np.nanmax(L)  # not clipped to the 115 px prompt box
    ok = np.isfinite(L)
    assert np.corrcoef(L[ok], vis_len[ok])[0, 1] > 0.9
    lw = np.array([np.nan if p[1] is None else p[1] for p in res["channels"]["len_over_width"]])
    far = left < 320            # knot well outside, in the middle / outer part of the visible rod
    near = (left > 358) & (left < 385)  # knot just outside the occluder: in the basal third
    b = np.array([np.nan if p[1] is None else p[1] for p in res["channels"]["bulge"]])
    assert np.nanmedian(b[near]) > 1.5 and np.nanmedian(b[near]) > 1.3 * np.nanmedian(b[far]), \
        (np.nanmedian(b[near]), np.nanmedian(b[far]))
    assert np.corrcoef(lw[ok & np.isfinite(lw)], vis_len[ok & np.isfinite(lw)])[0, 1] > 0.8


def rod_raw(tmp_path, n=30):
    """The shaft pass's raw SAM output on the synthetic rod clip (two painted objects: the rod and the occluder): -> run() ->
    [(the objects' masks, their scores)] per frame."""
    import cv2
    from pawtrack.trackers import sam2_mask
    cap = cv2.VideoCapture(str(mv.make_rod(tmp_path / "rod.mp4")))
    frames = [(i * 1000 / mv.FPS, cap.read()[1]) for i in range(n)]
    x0, y0 = mv.rod_left(0) / mv.W, (mv.ROD_Y - mv.ROD_W / 2) / mv.H
    box = lambda a, b, c, d: [[a, b], [c, b], [c, d], [a, d]]
    groups = [{"name": "rod", "id": 1, "poly": box(x0, y0, mv.OCC_X / mv.W, y0 + mv.ROD_W / mv.H), "t_ms": 0.0},
              {"name": "occ", "id": 2, "poly": box(mv.OCC_X / mv.W, 0, 1, 1), "t_ms": 0.0}]
    return lambda: [ov["raw"] for _, _, ov in sam2_mask.track(iter(frames), None, {"model": "tiny", "chunk_frames": 12, "raw_masks": True,
                                                                                     "groups": groups})]


def sam2_loop(pred, state, torch, *_):
    """sam2's own loop (one object at a time, no Guard), as sam2_mask._propagate's rows."""
    for i, ids, lg in pred.propagate_in_video(state):
        outs = [state["output_dict_per_obj"][k] for k in range(len(ids))]
        yield i, ids, lg, torch.cat([(o["cond_frame_outputs"].get(i) or o["non_cond_frame_outputs"].get(i))["object_score_logits"].reshape(1, 1) for o in outs])


def batched(tmp_path, n=30):
    """paw-vdbc: the shaft pass's raw masks -> mean IoU per object of batched vs one object at a time."""
    from pawtrack.trackers import sam2_mask
    go = rod_raw(tmp_path, n)
    both = [r[0] for r in go()]
    with pytest.MonkeyPatch.context() as m:
        m.setattr(sam2_mask, "_propagate", sam2_loop)
        one = [r[0] for r in go()]
    iou = lambda A, B, k: float(np.mean([(a[k] & b[k]).sum() / max((a[k] | b[k]).sum(), 1) for a, b in zip(A, B)]))
    return [iou(one, both, k) for k in (0, 1)]


@gpu
def test_batched_objects_keep_the_masks(tmp_path):
    same = batched(tmp_path)
    assert min(same) > 0.98, same


@gpu
def test_bf16_weights_keep_the_masks_and_scores(tmp_path, monkeypatch):
    """paw-ky19b: SAM's Linear / Conv weights cast to bf16 once at load (sam2_mask._bf16_weights) give the very masks and
    scores autocast's per-call cast gave: the same bf16 values into the same kernels."""
    from pawtrack.trackers import sam2_mask
    go = rod_raw(tmp_path)
    sam2_mask._PRED.clear()
    with monkeypatch.context() as m:
        m.setattr(sam2_mask, "_bf16_weights", lambda model, torch: None)
        off = go()
    sam2_mask._PRED.clear()   # loaded again, cast this time
    on = go()
    assert len(on) == len(off) == 30
    for (ma, sa), (mb, sb) in zip(on, off):
        assert sa == sb and all(np.array_equal(a, b) for a, b in zip(ma, mb))



@gpu
def test_lagged_copy_keeps_the_masks(tmp_path):
    """paw-dp1yr: masks and scores copied one frame behind SAM (sam2_mask._lagged) are the very ones a copy per frame gave."""
    from pawtrack.trackers import sam2_mask
    go = rod_raw(tmp_path)
    try:
        sam2_mask.LAG = False
        off = go()
    finally:
        sam2_mask.LAG = True
    on = go()
    assert len(on) == len(off) == 30
    for (ma, sa), (mb, sb) in zip(on, off):
        assert sa == sb and all(np.array_equal(a, b) for a, b in zip(ma, mb))


@gpu
def test_lagged_copy_waits_for_the_mask():
    """paw-txgrc: with the card behind on its work a mask is still copied after it is computed (an RX 9070 XT copied before:
    masks of the whole frame, or an older frame's)."""
    import torch
    from pawtrack.trackers import sam2_mask
    ref = [torch.rand(2, 1, 720, 1280, device="cuda") - (k + 1) / 9 for k in range(7)]
    want = [(r[:, 0] > 0).cpu().numpy() for r in ref]

    def loop():
        w = torch.randn(1500, 1500, device="cuda")
        for i in range(300):
            for _ in range(3):
                w = w @ w
                w = w / w.abs().max()
            yield i, None, ref[i % 7] + 0, torch.zeros(2, 1, device="cuda")
    got = [np.array_equal(np.stack(m), want[i % 7]) for i, m, _ in sam2_mask._lagged(loop(), 0, torch)]
    assert len(got) == 300 and all(got), f"{got.count(False)} of 300 masks wrong"


@gpu
@pytest.mark.skipif(not importlib.util.find_spec("triton"), reason="needs triton (triton-windows on Windows)")
def test_compiled_sam_keeps_the_masks(tmp_path, monkeypatch):
    """paw-dp1yr: SAM's modules under torch.compile (sam2_mask._compile) track the rod as eager does (other kernels: not
    bit-equal, the same masks to SAM's own spread)."""
    from pawtrack import gpu
    from pawtrack.trackers import sam2_mask
    go = rod_raw(tmp_path)
    sam2_mask._PRED.clear()
    off = [r[0] for r in go()]
    monkeypatch.setenv("PAWTRACK_COMPILE", "1")
    monkeypatch.setattr(gpu, "COMPILE", None)
    sam2_mask._PRED.clear()
    try:
        on = [r[0] for r in go()]
        assert gpu.COMPILE is True
    finally:
        sam2_mask._PRED.clear()   # the next test loads it eager again
    iou = lambda k: float(np.mean([(a[k] & b[k]).sum() / max((a[k] | b[k]).sum(), 1) for a, b in zip(on, off)]))
    assert min(iou(0), iou(1)) > 0.95, (iou(0), iou(1))


SAM2 = pytest.mark.skipif(not (importlib.util.find_spec("torch") and importlib.util.find_spec("sam2")), reason="needs `--extra sam2`")


class FakePred:
    """A stand-in SAM video predictor: every frame's mask a square, its score sure; `delay` s of work a frame; `made` counts
    the frames it has finished."""
    image_size, fill_hole_area = 32, 0

    def __init__(self, delay=0.0):
        self.delay, self.made = delay, 0

    def init_state(self, x):
        return {"n": len(x[0]), "output_dict_per_obj": {0: {"cond_frame_outputs": {}, "non_cond_frame_outputs": {}}}}

    def add_new_points_or_box(self, state, **kw):
        pass

    add_new_mask = add_new_points_or_box
    _obj_id_to_idx = lambda self, state, obj_id: 0

    def propagate_in_video(self, state):
        import time
        import torch
        lg = torch.full((1, 1, 48, 64), -1.0)
        lg[..., 10:30, 20:40] = 1
        for i in range(state["n"]):
            time.sleep(self.delay)
            state["output_dict_per_obj"][0]["non_cond_frame_outputs"][i] = {"object_score_logits": torch.tensor([5.0])}
            self.made += 1
            yield i, [1], lg


def _fake_sam(monkeypatch, pred):
    import torch
    from pawtrack import vram
    from pawtrack.trackers import sam2_mask
    monkeypatch.setattr(vram, "cap", lambda *a: None)
    monkeypatch.setitem(sam2_mask._PRED, ("small", "cuda" if torch.cuda.is_available() else "cpu"), pred)
    monkeypatch.setattr(sam2_mask, "_propagate", sam2_loop)   # paw-dp1yr: the fakes have sam2's public loop only


@SAM2
def test_next_chunk_is_read_while_sam_runs(monkeypatch):
    """paw-8qba0: track() reads the next chunk's frames while SAM goes through this one, so a chunk's start no longer waits
    for chunk_frames decodes + resizes (the ~0.7 s hitch every 150 frames). Same rows, in order."""
    import time
    from pawtrack.trackers import sam2_mask
    chunk, n = 8, 24
    pulled = []

    def frames():
        for k in range(n):
            pulled.append(k)
            yield k * 33, np.zeros((48, 64, 3), np.uint8)
    _fake_sam(monkeypatch, FakePred())
    rows, seen = [], []
    for t, _, _ in sam2_mask.track(frames(), {"kind": "box", "x": 0.1, "y": 0.1, "w": 0.5, "h": 0.5},
                                   {"primary": "area", "model": "small", "bulge_base": "auto", "chunk_frames": chunk}):
        rows.append(t)
        seen.append(len(pulled))
        time.sleep(0.01)   # SAM's work on the frame
    assert rows == [k * 33 for k in range(n)]
    assert seen[chunk - 1] >= 2 * chunk   # by the first chunk's last row, the whole next chunk was already read


@SAM2
@pytest.mark.parametrize("seed_ms", [None, 4000])
def test_progress_counts_frames_sam_finished(video, monkeypatch, seed_ms):  # noqa: F811
    """paw-s00ph: a SAM run's progress is the frames SAM has finished. It counted the frames read ahead for SAM (paw-8qba0's
    prefetch: a chunk and a queue, ~300 frames at decode speed) as tracked, so the bar sat near the end saying '0:00 left' at
    decode speed while SAM went on through the shot; a run seeded mid-shot counted its read to the seed (both_ways), and its
    backward half's rows, sent at once, then stepped done back and counted as a burst of speed."""
    from pawtrack import cli
    pred = FakePred(delay=0.004)
    _fake_sam(monkeypatch, pred)
    out = []
    roi = {"kind": "box", "x": 0.1, "y": 0.1, "w": 0.5, "h": 0.5, **({"t_ms": seed_ms} if seed_ms is not None else {})}
    cli.cmd_track({"cmd": "track", "video": video, "tracker": "sam2_mask", "start_ms": 0, "end_ms": DUR_MS, "roi": roi, "cuts": [],
                   "params": {"model": "small"}}, lambda e: out.append((e, pred.made)))
    track = [(e["done"], made) for e, made in out if e["type"] == "progress" and str(e.get("stage")).startswith("tracking")]
    assert track and all(done <= made for done, made in track), [x for x in track if x[0] > x[1]][:5]
    assert all(b[0] >= a[0] for a, b in zip(track, track[1:])), track   # never back (the backward half's rows go out as done)


@SAM2
def test_overlay_carries_sams_score_per_object(monkeypatch):
    """paw-fhxci: the overlay gives SAM's object score per object (mask_of indexes it): the activity layer fills a mask as
    dense as SAM is sure. The box path's one object and the painted path's objects."""
    from pawtrack.trackers import sam2_mask
    _fake_sam(monkeypatch, FakePred())
    frames = lambda: ((k * 33, np.zeros((48, 64, 3), np.uint8)) for k in range(6))
    sure = round(1 / (1 + np.exp(-5.0)), 3)
    box = list(sam2_mask.track(frames(), {"kind": "box", "x": 0.1, "y": 0.1, "w": 0.5, "h": 0.5},
                               {"primary": "area", "model": "small", "bulge_base": "auto", "chunk_frames": 8}))
    assert box and all(ov["conf"] == [sure] for _, _, ov in box)
    sq = [[0.3, 0.2], [0.6, 0.2], [0.6, 0.6], [0.3, 0.6]]
    painted = list(sam2_mask.track(frames(), {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1, "t_ms": 0},
                                   {"primary": "area", "model": "small", "bulge_base": "auto", "chunk_frames": 8,
                                    "groups": [{"name": "c1_penis", "id": 4, "poly": sq, "t_ms": 0.0, "part": "penis"}]}))
    assert painted and all(ov["conf"] == [sure] and set(ov["mask_of"]) <= {0} for _, _, ov in painted)


def guarded(frames, dt_ms=42.0):
    """sam2_mask.Guard over frames [(mask 64 x 64, its raw mask | None, object score)] -> [(held, the frame number its memory is from)]."""
    import torch
    from pawtrack.trackers.sam2_mask import Guard
    g, out = Guard(dt_ms, (0, 0.0)), []
    lg = lambda m: torch.from_numpy(np.where(m, 5.0, -5.0)).float()[None, None]
    for i, (m, raw, s) in enumerate(frames):
        o = {"pred_masks": lg(m), "object_score_logits": torch.tensor([[s]]), "maskmem_features": torch.full((1, 2, 4, 4), float(i)),
             "maskmem_pos_enc": [torch.zeros(1, 2, 4, 4)], "obj_ptr": torch.full((1, 8), float(i))}
        if i == 0:
            g.sure(o, [True], torch)
        else:
            o = g(o, lg(m if raw is None else raw), 1.0, torch)
        assert o["maskmem_features"][0, 0, 0, 0] == o["obj_ptr"][0, 0]
        out.append((bool(m.any()) and not (o["pred_masks"] > 0).any().item(), int(o["obj_ptr"][0, 0])))
    return out


def blob(x0, y0, w, h):
    m = np.zeros((64, 64), bool)
    m[y0:y0 + h, x0:x0 + w] = True
    return m


@SAM2
def test_the_balls_are_not_the_shaft_that_went_into_the_mouth():
    """paw-q8we2, his clip: the shaft shrinks to 60 % and goes; SAM then takes the balls below it (3 x the size, sure): hidden frames,
    the memory still the shaft's; back out where it went in, it is the shaft again at once."""
    shaft, part, balls, none = blob(20, 20, 10, 10), blob(20, 20, 6, 10), blob(16, 36, 18, 14), blob(0, 0, 0, 0)
    got = guarded([(shaft, None, 5.0), (shaft, None, 5.0), (part, None, 5.0), (none, None, -5.0), *[(balls, None, 3.0)] * 8, (part, None, 4.0), (shaft, None, 5.0)])
    assert [h for h, _ in got] == [False] * 4 + [True] * 8 + [False] * 2
    assert [f for _, f in got] == [0, 1, 2, 3, *[2] * 8, 12, 13]   # (an empty frame's memory stays SAM's own)


@SAM2
def test_a_doubtful_step_toward_the_balls_is_not_learnt_as_the_place():
    small, step, balls = blob(20, 20, 6, 10), blob(18, 28, 8, 8), blob(16, 36, 18, 14)
    got = guarded([(blob(20, 20, 10, 10), None, 5.0), (small, None, 5.0), (step, None, 0.4), (balls, None, 3.0)])
    assert [h for h, _ in got] == [False, False, False, True]


@SAM2
def test_a_fast_part_is_never_held():
    """A shaft that jumps by more than its own length a frame keeps its size; one that is far off for long is taken as it is."""
    a, b = blob(4, 20, 10, 10), blob(40, 40, 10, 10)
    assert not any(h for h, _ in guarded([(a, None, 5.0), (b, None, 5.0), (a, None, 5.0), (blob(40, 10, 9, 10), None, 5.0), (blob(5, 40, 14, 14), None, 5.0)]))
    far = guarded([(a, None, 5.0), (blob(4, 20, 6, 10), None, 5.0), *[(blob(40, 40, 14, 14), None, 5.0)] * 40])
    held = sum(h for h, _ in far)
    assert 0 < held <= round(1200 / 42) and not far[-1][0]


@SAM2
def test_a_mask_that_is_mostly_a_rivals_is_a_hidden_frame():
    whole, left = blob(16, 36, 18, 14), blob(16, 36, 4, 14)
    assert [h for h, _ in guarded([(blob(20, 20, 10, 10), None, 5.0), (left, whole, 5.0)])] == [False, True]


def test_what_a_run_is_told_is_not_its_part():
    """paw-q8we2: one rival. The Ignore regions near the part are one object, a ring painted around the shaft and over it too, without the
    shaft's own pixels; without any the nearest balls; never the hips it lies on or its own second name. A watermark far off counts for
    nothing (a shot with one is tracked as without), and a part that is no shaft takes only the Ignore regions."""
    from pawtrack import cli
    from pawtrack.trackers import sam2_mask
    box = lambda a, b, c, d: [[a, b], [c, b], [c, d], [a, d]]
    ig = lambda *q: {"name": "ignore", "poly": box(*q), "t_ms": 0}
    pen = {"who": "c2", "part": "penis", "poly": box(.4, .4, .6, .5), "t_ms": 0}
    ring, dot, mark = ig(.38, .37, .62, .53), ig(.62, .55, .7, .6), ig(.0, .0, .1, .05)
    balls, far = {"who": "c2", "part": "balls", "poly": box(.3, .4, .38, .5), "t_ms": 500}, {"who": "c1", "part": "balls", "poly": box(.9, .4, .98, .5), "t_ms": 0}
    hips = {"who": "c2", "part": "hips", "poly": box(.2, .2, .7, .8), "t_ms": 0}
    go = lambda me, *r: sam2_mask.painted(cli.parse_groups([me, *({**g, "rival": True} for g in r)]), 200, 100)
    shaft, no = go(pen, hips, far, balls, ring, dot, mark)
    m = no["at"][0]
    assert (shaft["name"], no["name"]) == ("c2_penis", "ignore")
    assert not (m & shaft["mask"]).any() and m[38, 100] and m[52, 104] and m[57, 130] and not m[2, 5] and not m[45, 180]
    b = go(pen, far, balls, mark)
    assert [o["name"] for o in b] == ["c2_penis", "c2_balls"] and list(b[1]["at"]) == [500]
    assert len(go(pen, mark)) == len(go(pen, hips, {**pen, "who": "c1"})) == 1 and [o["name"] for o in go(hips, balls, ring)] == ["c2_hips"]
    assert [o["name"] for o in go(hips, balls, ig(.65, .3, .8, .5))] == ["c2_hips", "ignore"]


def test_rivals_are_kept_apart_on_every_chunk():
    """paw-q8we2: objects 0 and 2 share no pixel, the region (1) keeps its own; and what keeps them apart stays off the paintings of the
    next chunk or direction, which SAM encodes one object at a time (it hung the card there: rows that are not in a batch of 1)."""
    import torch
    from sam2.modeling.sam2_base import SAM2Base
    from pawtrack.trackers import sam2_mask
    L = torch.tensor([3.0, 2.0, 5.0]).view(3, 1, 1, 1).expand(3, 1, 4, 4)
    row = lambda x: {"maskmem_features": x, "maskmem_pos_enc": [x], "pred_masks": x, "obj_ptr": x, "object_score_logits": x[:, :, 0, 0]}

    class Pred:
        _apply_non_overlapping_constraints = SAM2Base._apply_non_overlapping_constraints

        def propagate_in_video_preflight(self, state):   # each object's painted frame through the memory encoder
            for o in state["output_dict_per_obj"].values():
                x = o["cond_frame_outputs"][0]["pred_masks"]
                assert torch.equal(self._apply_non_overlapping_constraints(x), x)

        def _run_single_frame_inference(self, **k):
            return row(L), None

        def _get_orig_video_res_output(self, state, x):
            return None, x
    pred = Pred()
    for _ in range(2):
        state = {"obj_ids": [1, 2, 3], "num_frames": 2, "video_width": 4, "video_height": 4, "device": "cpu",
                 "output_dict_per_obj": {j: {"cond_frame_outputs": {0: row(L[j:j + 1])}} for j in range(3)}}
        out = list(sam2_mask._propagate(pred, state, torch, exclusive=[0, 2]))[1][2]
        assert [bool((m > 0).all()) for m in out] == [False, True, True] and (out[0] < 0).all()


@gpu
@pytest.mark.parametrize("away", [False, True])
def test_a_rival_shares_no_pixel_and_is_never_measured(tmp_path, away):
    """paw-q8we2: the occluder painted as a rival (on the seed frame, or on a later one: its picture comes along) runs in the rod's session:
    the rod's masks are the ones it has alone, and neither a channel, an overlay mask nor a raw mask of the rival comes out."""
    import cv2
    from pawtrack.trackers import sam2_mask
    cap = cv2.VideoCapture(str(mv.make_rod(tmp_path / "rod.mp4")))
    frames = [(i * 1000 / mv.FPS, cap.read()[1]) for i in range(30)]
    x0, y0, t1 = mv.rod_left(0) / mv.W, (mv.ROD_Y - mv.ROD_W / 2) / mv.H, frames[20][0] if away else 0.0
    box = lambda a, b, c, d: [[a, b], [c, b], [c, d], [a, d]]
    rod = {"name": "c2_penis", "part": "penis", "who": "c2", "id": 1, "poly": box(x0, y0, mv.OCC_X / mv.W, y0 + mv.ROD_W / mv.H), "t_ms": 0.0}
    occ = {"name": "c2_balls", "part": "balls", "who": "c2", "id": 2, "rival": True, "poly": box(mv.OCC_X / mv.W, 0, 1, 1), "t_ms": t1}

    def go(groups, raw):
        p = {"model": "tiny", "chunk_frames": 12, "groups": groups, "rival_frames": {t1: frames[20][1]} if away else {}, **({"raw_masks": True} if raw else {})}
        return [(v, ov) for _, v, ov in sam2_mask.track(iter(frames), None, p)]
    one, two = go([rod], True), go([rod, occ], True)
    assert all(len(ov["raw"][0]) == 1 for _, ov in two)
    iou = [(a["raw"][0][0] & b["raw"][0][0]).sum() / max((a["raw"][0][0] | b["raw"][0][0]).sum(), 1) for (_, a), (_, b) in zip(one, two)]
    assert len(two) == 30 and np.median(iou) > 0.95, iou
    rows = go([rod, occ], False)
    assert not any(k.startswith("sem_c2_balls") for v, _ in rows for k in v["channels"]) and all(len(ov["conf"]) == 1 for _, ov in rows)
    assert all(v["channels"]["sem_c2_penis_anc"] == 1 for v, _ in rows)
