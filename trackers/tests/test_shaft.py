"""pawtrack/shaft.py (shaft consumption: how much of the penis is inside) on CPU: a rendered penetration shot
(tests/shaft_clip.py) with known inserted length, zoom, camera motion, a hand over the middle, a foreshortened pull-out,
a knot bulge, drawn on twos; through cli.shaft_mask_scene (vNEXT: the Track ROI mask measure) with a perfect stand-in
for sam2_mask's painted path."""
import functools
import math

import numpy as np
import pytest

import shaft_clip as sc
from pawtrack import cli, shaft
from pawtrack.trackers import sam2_mask

SQ = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]]


def run(monkeypatch, track=None, mod=sc, name="c1_penis", part=False, seed=0, knot=True, deep=False, groups=None, tick=None, p=None, new=None):
    """The mask pass of the clip's group `name`, seeded on frame `seed` (both ways), every group painted there."""
    monkeypatch.setattr(sam2_mask, "track", track or (mod.ORACLE if mod is sc else mod.oracle()))
    ts, pts, gs = mod.clip(deep=True, dying=True) if deep else mod.clip()
    frame = functools.partial(mod.frame, deep=True) if deep else mod.frame
    gs = [{**g, "pinned": True, "poly": SQ, "t_ms": float(ts[seed]), **(({"depth": True} if part else {"shaft": True}) if g["name"] == name else {})}
          for g in (groups if groups is not None else gs)]
    g = next(x for x in gs if x["name"] == name)
    frames = ((float(t), frame(i)) for i, t in enumerate(ts))
    rev = lambda tt: ((float(t), frame(int(round(t * 24 / 1000)))) for t in reversed(tt))
    return cli.shaft_mask_scene(ts, pts, gs, g, frames, rev, p or {}, knot=knot, part=part, tick=tick, new=new)


def truth():
    return [sc.truth(i) for i in range(sc.N)]


def errors(r, tr):
    ins, conf = r["channels"]["in"], r["channels"]["in_conf"]
    plain = [i for i, x in enumerate(tr) if not x["hand"] and not x["fore"] and conf[i] >= shaft.CONF_MIN]
    return np.array([abs(ins[i] - tr[i]["in"]) for i in plain]), plain


def test_inserted_fraction_matches_the_rendered_truth(monkeypatch):
    r = run(monkeypatch)
    tr = truth()
    err, plain = errors(r, tr)
    print(f"\nmask measure (oracle masks): inserted MAE {err.mean():.3f}, p95 {np.percentile(err, 95):.3f}, "
          f"confident {len(plain)} / {sum(not x['hand'] and not x['fore'] for x in tr)} plain frames")
    rec = r["record"]
    assert rec["source"] == "sam" and rec["from"] == "mask"
    assert rec["receiver"] == ["c2_anus", "c2_hips"] and rec["receiver_from"] == "parts" and rec["members"] == 16
    assert len(plain) >= 0.9 * sum(not x["hand"] and not x["fore"] for x in tr)
    assert err.mean() < 0.03 and np.percentile(err, 95) < 0.06
    assert {"in", "in_conf", "len", "knot", "ain", "ain_conf", "spill", "spill_tip", "spill_conf", "vis", "bx", "by", "ex", "ey", "w", "why"} == set(r["channels"])


def test_the_area_reading_matches_the_truth_and_is_flagged_under_a_hand(monkeypatch):
    """vNEXT: the mask's area over the seed frame's (sam2_mask's vis), in widths squared against its full, as a depth; the hand
    over the middle takes area away without anything going in: those frames are not trusted (the length reading still is)."""
    r = run(monkeypatch)
    tr = truth()
    c = r["channels"]
    ok = (c["ain_conf"] >= shaft.CONF_MIN) & np.isfinite(c["ain"])
    plain = np.array([not x["hand"] and not x["fore"] for x in tr])
    err = np.abs(c["ain"] - np.array([x["in"] for x in tr]))[ok & plain]
    print(f"\narea reading (oracle masks): MAE {err.mean():.3f}, p95 {np.percentile(err, 95):.3f}, confident {(ok & plain).sum()} / {plain.sum()}")
    assert (ok & plain).sum() >= 0.85 * plain.sum() and err.mean() < 0.04
    hand = [i for i in sc.HAND if c["ain_conf"][i] >= shaft.CONF_MIN]
    assert len(hand) < len(sc.HAND) / 2 and all(abs(c["ain"][i] - tr[i]["in"]) < 0.06 for i in hand), "flagged, or right where trusted"
    assert c["vis"][0] == pytest.approx(1.0) and r["record"]["area"]["conf_share"] > 0.7


def test_seeded_mid_scene_runs_both_ways_and_reads_the_same(monkeypatch):
    seen = []
    a = run(monkeypatch)
    b = run(monkeypatch, seed=120, tick=lambda k, t, m: seen.append(t))
    assert len(seen) == sc.N + 1 and seen[0] == seen[121] == pytest.approx(120 * 1000 / 24), "the seed frame in both halves, the backward one first"
    ok = np.isfinite(a["channels"]["in"]) & np.isfinite(b["channels"]["in"])
    assert ok.mean() > 0.95 and np.abs(a["channels"]["in"] - b["channels"]["in"])[ok].max() < 0.02


def test_the_paintings_and_fixes_are_sams_prompts_from_the_seed_frame(monkeypatch):
    got = []

    def spy(frames, roi, p):
        got.append((roi, p))
        yield from sc.ORACLE(frames, roi, p)
    ts, pts, gs = sc.clip()
    fx = [{"t_ms": float(ts[100]), "poly": SQ}]
    gs = [{**g, "pinned": True, "poly": SQ, "t_ms": float(ts[60]), **({"shaft": True, "fixes": fx} if g["name"] == "c1_penis" else {})} for g in gs]
    monkeypatch.setattr(sam2_mask, "track", spy)
    frames = ((float(t), sc.frame(i)) for i, t in enumerate(ts))
    rev = lambda tt: ((float(t), sc.frame(int(round(t * 24 / 1000)))) for t in reversed(tt))
    cli.shaft_mask_scene(ts, pts, gs, gs[0], frames, rev, {"shaft_model": "tiny"})
    assert len(got) == 2, "both halves"
    for roi, p in got:
        assert roi["t_ms"] == float(ts[60]) and p["raw_masks"] and p["model"] == "tiny" and p["chunk_frames"] == shaft.CHUNK
        assert [(g["name"], g.get("rival", False)) for g in p["groups"]] == [("c1_penis", False), ("c2_anus", False), ("c1_balls", True), ("c2_hand_l", True)] and p["groups"][0]["fixes"] == fx
        assert p["groups"][1]["polys"] == [SQ, SQ], "the region's parts: one SAM object, their union"


def test_a_hand_over_the_middle_is_never_insertion(monkeypatch):
    r = run(monkeypatch)
    tr = truth()
    ins = r["channels"]["in"]
    over = np.array([ins[i] - tr[i]["in"] for i in sc.HAND])
    ok = np.isfinite(over)
    print(f"\nhand frames: max over-read {over[ok].max():+.3f}")
    assert over[ok].max() < 0.06


def test_a_hand_at_the_entry_edge_hides_the_reading():
    """A hand member at the tip (nearer than the region): in null, why hidden; without it the shorter mask reads as inside."""
    n, (W, H) = 6, (320, 180)
    ts = np.arange(n) * 40.0
    g = {"name": "c1_penis", "id": 1, "who": "c1", "part": "penis", "t_ms": 0.0}
    hand = {"name": "c2_hand_l", "id": 2, "who": "c2", "part": "hand", "t_ms": 0.0}

    def rod(x1):
        m = np.zeros((H, W), bool)
        m[82:98, 40:x1] = True
        return m
    def region(x0):
        m = np.zeros((H, W), bool)
        m[40:140, x0:x0 + 60] = True
        return m
    out = []
    for at_tip in (True, False):   # the shaft shortens with the hand at its tip (the region stays) / the region at its tip
        pts = [[[0.5, 0.5, 1, 0, 0, 1]] * 3 + [[(140 if (at_tip and k >= 3) else 20) / W, 90 / H, 1, 0, 0, 2]] for k in range(n)]
        mr = shaft.MaskRun(ts, g, [g, hand], (W, H), pts)
        for k in range(n):
            mr.add(ts[k], [rod(250 if k < 3 else 140), region(250 if k < 3 or at_tip else 140)], [1.0, 1.0])
        out.append(mr.finish()["channels"])
    hid, plain = out
    assert np.isnan(hid["in"][3:]).all() and (hid["why"][3:] == shaft.WHY["hidden"]).all()
    assert (plain["in"][3:] > 0.3).all() and (plain["why"][3:] == shaft.WHY["seen"]).all()


def test_foreshortened_pull_out_is_not_trusted(monkeypatch):
    r = run(monkeypatch)
    conf = r["channels"]["in_conf"]
    fore = [i for i in sc.FORE if i % 2 == 0 and i - 2 in sc.FORE]  # well inside the stretch
    assert max(conf[i] for i in fore) < shaft.CONF_MIN


def test_sign_is_always_right(monkeypatch):
    r = run(monkeypatch)
    out = np.array([1 - x["in"] for x in truth()])
    ln, conf = r["channels"]["len"], r["channels"]["in_conf"]
    noise = np.random.default_rng(0).normal(0, 0.05, len(out))
    assert shaft.shaft_sign(out + noise, ln, conf) == {**shaft.shaft_sign(out + noise, ln, conf), "sign": 1, "confident": True}
    flipped = shaft.shaft_sign(1 - out + noise, ln, conf)
    assert flipped["sign"] == -1 and flipped["confident"]
    for k in range(0, sc.N - 48, 24):  # every 2 s window on its own
        s = slice(k, k + 48)
        w = shaft.shaft_sign(out[s] + noise[s], ln[s], conf[s])
        assert w["sign"] == 1 or not w["confident"]


def test_knot_events_within_a_drawing(monkeypatch):
    r = run(monkeypatch)
    tr = truth()
    ts = np.arange(sc.N) * 1000 / 24
    want = shaft.knot_events(ts, np.array([x["knot"] for x in tr]))
    got = [e for e in r["events"] if e["kind"] == "knot"]
    print(f"\nknot: {len(got)} events found, {len(want)} true; place {r['record'].get('knot')}")
    assert r["record"]["knot"] and len(want) >= 4
    assert [e["dir"] for e in got] == [e["dir"] for e in want]
    assert all(abs(a["t_ms"] - b["t_ms"]) <= 2 * 1000 / 24 + 1 for a, b in zip(got, want))  # one drawing (twos)


@pytest.mark.parametrize("stride", [1, 2, 3])
def test_sam_sees_only_new_drawings_and_every_nth_and_the_reading_holds(monkeypatch, stride):
    """paw-p3zl: the clip is on twos and its pts repeat on held frames (held_input): SAM gets only the new drawings, at
    shaft_stride N every Nth (plus the seed and the scene's ends); the channels stay dense and match measuring every frame,
    and the knot events are kept."""
    seen = []

    def spy(frames, roi, p):
        yield from sc.ORACLE(((t, img) for t, img in frames if not seen.append(t)), roi, p)
    ref = run(monkeypatch, seed=120)
    ts, pts, _ = sc.clip()
    new = cli.new_drawings(pts)
    assert sum(new) == sc.N // 2, "a held frame repeats its drawing's pts"
    r = run(monkeypatch, track=spy, seed=120, p={"shaft_stride": stride}, new=new)
    assert len(seen) <= sc.N / (2 * stride) + 4 and r["record"]["sam_frames"] == len(set(seen))
    a, b = ref["channels"], r["channels"]
    for k in ("in", "len", "ain", "in_conf", "w", "bx", "ex"):
        assert np.isfinite(b[k]).sum() >= np.isfinite(a[k]).sum() - 2, k
        ok = np.isfinite(a[k]) & np.isfinite(b[k])
        d = np.abs(a[k] - b[k])[ok]
        print(f"stride {stride} {k}: median |diff| {np.median(d):.4f}, p95 {np.percentile(d, 95):.4f}")
        if stride == 1:   # a held frame is its drawing; the corridor width's per-frame update (WREF_RATE) moves it a little
            assert np.median(d) <= 0.005 and d.max() <= 0.02, k
        else:   # interpolated: within 0.015 typical, 0.1 at the 95th percentile (the confidence gate: typical only)
            assert np.median(d) <= 0.015 and (k == "in_conf" or np.percentile(d, 95) <= 0.1), k
    ka, kb = [e for e in ref["events"] if e["kind"] == "knot"], [e for e in r["events"] if e["kind"] == "knot"]
    assert [e["dir"] for e in kb] == [e["dir"] for e in ka] and len(ka) >= 4
    assert all(abs(x["t_ms"] - y["t_ms"]) <= 2 * stride * 1000 / 24 + 1 for x, y in zip(ka, kb))


def test_the_mask_holds_through_a_long_deep_hold(monkeypatch):
    """paw-4c48.13's shot (the penis members die inside during a 4 s hold): the mask measure does not lean on them."""
    r = run(monkeypatch, deep=True, knot=False)
    tr = np.array([sc.truth(i, deep=True)["in"] for i in range(sc.N_DEEP)])
    c = r["channels"]
    ok = (c["in_conf"] >= shaft.CONF_MIN) & np.isfinite(c["in"])
    hold = np.zeros(len(tr), bool)
    hold[list(sc.HILT)] = True
    err = np.abs(c["in"] - tr)
    print(f"\ndeep hold (oracle): MAE {err[ok].mean():.3f}, hold {err[ok & hold].mean():.3f}, confident {ok.mean():.2f}")
    assert ok.mean() > 0.9 and err[ok].mean() < 0.03 and err[ok & hold].mean() < 0.02


def test_a_stub_seed_is_noted_and_a_longer_seed_painting_anchors_sam(monkeypatch):
    """Seeded on the long deep hold (a stub shows), the record says so; with a second seed painting of the shaft out (a fix),
    SAM is seeded on that one instead (anchor_ms) and the region's painting is carried there by its points."""
    import cv2
    got = []

    def spy(frames, roi, p):
        got.append((roi["t_ms"], p["groups"]))
        yield from sc.ORACLE(frames, roi, p)
    ts, pts, gs = sc.clip(deep=True, dying=True)
    k = 200   # in the hold: 0.8 of the shaft inside
    img = sc.frame(k, deep=True)
    poly = lambda m: (max(cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], key=cv2.contourArea).reshape(-1, 2) / [sc.W, sc.H]).tolist()
    stub = poly(np.all(np.abs(img.astype(int) - sc.SHAFT_C) <= 2, axis=2))
    out = poly(np.all(np.abs(sc.frame(0, deep=True).astype(int) - sc.SHAFT_C) <= 2, axis=2))
    body = poly(np.all(np.abs(img.astype(int) - sc.BODY_C) <= 2, axis=2))
    base = [{**g, "pinned": True, "t_ms": float(ts[k]), "poly": stub if g["name"] == "c1_penis" else body if g["part"] in ("anus", "hips") else SQ,
             **({"shaft": True} if g["name"] == "c1_penis" else {})} for g in gs]
    monkeypatch.setattr(sam2_mask, "track", spy)
    frame = functools.partial(sc.frame, deep=True)
    go = lambda gs2: cli.shaft_mask_scene(ts, pts, gs2, gs2[0], ((float(t), frame(i)) for i, t in enumerate(ts)),
                                          lambda tt: ((float(t), frame(int(round(t * 24 / 1000)))) for t in reversed(tt)), {}, aspect=sc.W / sc.H)
    r = go(base)
    assert r["record"]["stub"]["seed_lw"] < shaft.STUB_LW and "the longest it is seen" in r["record"]["note"] and "paint it" not in r["record"]["note"]
    assert "anchor_ms" not in r["record"] and got[0][0] == float(ts[k])
    got.clear()
    two = [{**base[0], "fixes": [{"t_ms": float(ts[0]), "poly": out}]}] + base[1:]
    r = go(two)
    assert r["record"]["anchor_ms"] == int(round(ts[0])) and got[0][0] == float(ts[0]) and "stub" not in r["record"]
    seed_objs = got[0][1]
    assert seed_objs[0]["poly"] == out and seed_objs[0]["fixes"] == [{"t_ms": float(ts[k]), "poly": stub}]


def test_sam_finding_nothing_is_none(monkeypatch):
    def blind(frames, roi, p):
        for t, img in frames:
            z = np.zeros(img.shape[:2], bool)
            yield t, {}, {"raw": ([z] * len(p["groups"]), [0.0] * len(p["groups"]))}
    assert run(monkeypatch, track=blind) is None


# ---------------------------------------------------------------- paw-8wf5c: fully inside is not lost

def _full(monkeypatch, track=sc.ORACLE):
    """The full-insertion clip (sc.state deep "full": one stroke, pushed all the way in over PUSH, held there) through the mask pass,
    seeded on frame 0; track: the SAM stand-in. -> (result, truth in per frame)."""
    monkeypatch.setattr(sam2_mask, "track", track)
    ts, pts, gs = sc.clip(deep="full")
    gs = [{**g, "pinned": True, "poly": SQ, "t_ms": 0.0, **({"shaft": True} if g["name"] == "c1_penis" else {})} for g in gs]
    frame = functools.partial(sc.frame, deep="full")
    r = cli.shaft_mask_scene(ts, pts, gs, gs[0], ((float(t), frame(i)) for i, t in enumerate(ts)), None, {}, knot=True)
    return r, np.array([sc.truth(i, deep="full")["in"] for i in range(sc.N_FULL)])


def _masked(track, drop):
    """track with the masks of objects drop(frame index) -> [object index] emptied (SAM losing them)."""
    def go(frames, roi, p):
        for t, ch, ov in track(frames, roi, p):
            ms, conf = ov["raw"]
            k = set(drop(int(round(t * 24 / 1000))))
            yield t, ch, {"raw": ([np.zeros_like(m) if j in k else m for j, m in enumerate(ms)], [0.0 if j in k else c for j, c in enumerate(conf)])}
    return go


def test_a_shaft_pushed_all_the_way_in_reads_inside_not_lost(monkeypatch):
    """The owner's insertion shot (paw-8wf5c): the mask shrinks toward the entry and is gone; the region is still there. Those
    frames are fully inside (why inside, in 1, confident, the entry at the base), never lost (in null: the app filled them from
    fusion, which rose back out)."""
    r, tr = _full(monkeypatch)
    c = r["channels"]
    gone = np.flatnonzero(tr >= 0.999)
    assert len(gone) >= 40
    assert (c["why"][gone] == shaft.WHY["inside"]).all(), np.unique(c["why"][gone])
    assert (c["in"][gone] == 1).all() and (c["len"][gone] == 0).all() and (c["ain"][gone] == 1).all() and (c["vis"][gone] == 0).all()
    assert (c["in_conf"][gone] >= shaft.CONF_MIN).all() and (c["knot"][gone] == 1).all()
    assert np.allclose(c["ex"][gone], c["bx"][gone]) and np.allclose(c["ey"][gone], c["by"][gone]) and np.isfinite(c["bx"][gone]).all()
    ok = (c["in_conf"] >= shaft.CONF_MIN) & np.isfinite(c["in"])
    err = np.abs(c["in"] - tr)[ok]
    print(f"\nfull insertion (oracle): MAE {err.mean():.3f}, p95 {np.percentile(err, 95):.3f}, confident {ok.mean():.2f}, inside {len(gone)}")
    assert ok.mean() > 0.9 and err.mean() < 0.03
    assert r["record"]["lost"] == 0 and r["record"]["inside"] >= len(gone) / sc.N_FULL


def test_sam_dropping_the_mask_mid_stroke_is_lost(monkeypatch):
    """SAM losing the shaft while half of it is out (the mask vanishes from a long reading, the region still there): lost."""
    r, tr = _full(monkeypatch, _masked(sc.ORACLE, lambda i: [0] if 8 <= i < 20 else []))
    c = r["channels"]
    k = np.arange(8, 20)
    assert (tr[k] < 0.6).all() and (c["why"][k] == shaft.WHY["lost"]).all() and np.isnan(c["in"][k]).all()


def test_the_region_gone_too_is_lost(monkeypatch):
    """Fully in, but the region's mask is gone as well from frame 120 (nothing tells inside from a lost track): lost from there.
    paw-q8we2: unless its own balls are still in view: they sit at its base, so it is where it was."""
    gone = _masked(sc.ORACLE, lambda i: [1] if i >= 120 else [])
    r, tr = _full(monkeypatch, gone)
    assert (r["channels"]["why"][104:] == shaft.WHY["inside"]).all()
    monkeypatch.setattr(sc, "GROUPS", [g for g in sc.GROUPS if not g["name"].endswith("balls")])
    r, tr = _full(monkeypatch, gone)
    c = r["channels"]
    assert (c["why"][104:120] == shaft.WHY["inside"]).all() and (c["why"][120:] == shaft.WHY["lost"]).all() and np.isnan(c["in"][120:]).all()


# ---------------------------------------------------------------- paw-nonv: the zoom, not the mask's width, cancels in L / w

def _tapered(members=True, n=240, fps=24.0, period=60):
    """A tapered shaft (36 px wide at the base, 12 at the tip, 240 long at zoom 1) stroking 0 .. 0.8 inside under a slow zoom
    (+-20 % over 10 s), drawn as masks and measured by shaft.measure(): what shows of it is wider the deeper it is, so the mask's
    width follows the stroke. members: the tracked members' scale (sc) is the zoom; else unknown. -> (mask_scene result, truth in)."""
    cols = {k: np.full(n, np.nan) for k in ("mL", "w", "holes", "gap", "edge", "mconf", "shape", "sc", "dp")}
    yy, xx = np.mgrid[0:300, 0:640]
    tr = np.zeros(n)
    for i in range(n):
        z = 1 + 0.2 * math.sin(2 * math.pi * i / (10 * fps))
        tr[i] = 0.4 * (1 - math.cos(2 * math.pi * i / period))
        s = (xx - 40) / z   # along the shaft from its base (x 40), in zoom-1 px
        mask = (s >= 0) & (s <= 240 * (1 - tr[i])) & (np.abs(yy - 150) <= z * (18 - 12 * s / 240))
        m = shaft.measure(mask, np.array([40.0, 150.0]), np.array([1.0, 0.0]))
        cols["mL"][i], cols["w"][i], cols["holes"][i], cols["gap"][i], cols["edge"][i] = m["L"] / 300, m["w"] / 300, m["holes"], m["gap"], float(m["edge"])
        cols["mconf"][i], cols["shape"][i], cols["sc"][i], cols["dp"][i] = 1.0, 1.0, z if members else np.nan, 0.0 if tr[i] > 0.02 else 10.0
    return shaft.mask_scene(cols, fps), tr


def test_a_tapered_shaft_reads_its_depth_not_its_width():
    """paw-nonv: on owner shots the mask's own width followed the depth (what shows of the shaft changes shape as it goes in),
    the half-second width that canceled the zoom carried the stroke with it, and L / w lost it at full confidence (99 %
    confident at r ~0 against his script). The zoom comes from the tracked members (their scale), never from the stroke (on the
    record: zoom; without members the half-second width, as before)."""
    assert _tapered(False)[0][1]["zoom"] == "width"
    (ch, rec), tr = _tapered()
    ok = ch["in_conf"] >= shaft.CONF_MIN
    err = np.abs(ch["in"] - tr)[ok]
    print(f"\ntapered shaft: MAE {err.mean():.3f}, p95 {np.percentile(err, 95):.3f}, "
          f"r {np.corrcoef(ch['in'][ok], tr[ok])[0, 1]:.3f}, confident {ok.mean():.2f}")
    assert rec["zoom"] == "members"
    assert ok.mean() > 0.9 and np.corrcoef(ch["in"][ok], tr[ok])[0, 1] > 0.98 and err.mean() < 0.05


# ---------------------------------------------------------------- vNEXT: the shaft-shaped part of a mask that spreads onto fluid

@functools.lru_cache(maxsize=None)
def _spilled(kind):
    """The clip's mask pass (seeded on frame 0) with the shaft's mask grown onto sc.spill(kind) ("clean": none)."""
    keep = sam2_mask.track
    try:
        sam2_mask.track = sc.ORACLE if kind == "clean" else sc.spilled(kind)
        ts, pts, gs = sc.clip()
        gs = [{**g, "pinned": True, "poly": SQ, "t_ms": 0.0, **({"shaft": True} if g["name"] == "c1_penis" else {})} for g in gs]
        return cli.shaft_mask_scene(ts, pts, gs, gs[0], ((float(t), sc.frame(i)) for i, t in enumerate(ts)), None, {}, knot=True)
    finally:
        sam2_mask.track = keep


def _lead(c):
    """What the app leads with (lib/depth-seat.js leadDepth): the area reading where trusted, else the length reading."""
    return np.where(c["ain_conf"] >= shaft.CONF_MIN, c["ain"], np.where(c["in_conf"] >= shaft.CONF_MIN, c["in"], np.nan))


def _onset(c, thr=0.05, hold=3):
    """The first frame of a run of `hold` frames whose spill is at least thr with spill_conf trusted | None."""
    run = 0
    for i, x in enumerate((c["spill"] >= thr) & (c["spill_conf"] >= shaft.CONF_MIN)):
        run = run + 1 if x else 0
        if run == hold:
            return i - hold + 1
    return None


@pytest.mark.parametrize("kind", sc.SPILLS)
def test_spill_is_not_depth_and_lowers_the_confidence(kind):
    """The mask spreads onto fluid (a blob at the tip growing over the clip; a drip trail hanging from the shaft; a blob at the
    entry while the shaft is mostly in): the reading comes from the shaft-shaped part, its confidence drops where the mask is
    no shaft shape at the tip, the full length and area are never redefined by it, and the spill is a channel of its own.
    Master (2026-11-23) on the same cases: the lead's MAE 0.095 / 0.372 / 0.084 at confidence ~0.99 / 0.98 / 0.89, the
    area's full 300 / 386 / 215 against 213 clean."""
    clean, r = _spilled("clean"), _spilled(kind)
    tr = truth()
    c = r["channels"]
    on = np.array([not x["hand"] and not x["fore"] and sc.spill(i, kind).any() for i, x in enumerate(tr)])
    err = np.abs(_lead(c) - np.array([x["in"] for x in tr]))
    led = on & np.isfinite(err)
    print(f"\n{kind}: lead MAE {err[led].mean():.3f} on {led.sum() / on.sum():.2f} of the spill frames, mean ain_conf "
          f"{c['ain_conf'][on].mean():.2f}, onset {_onset(c)} (true {sc.SPILL_FROM.get(kind)}), record {r['record']['area']}")
    rc, rk = r["record"], clean["record"]
    assert abs(rc["l_full_w"] / rk["l_full_w"] - 1) < 0.05 and abs(rc["area"]["a_full"] / rk["area"]["a_full"] - 1) < 0.05, "no ratchet"
    assert np.nanmax(clean["channels"]["spill"]) < 0.05, "no spill on the clean stroke"
    tip = np.nanmedian(c["spill_tip"][c["spill"] >= 0.05] / c["spill"][c["spill"] >= 0.05])
    if kind == "tip":
        assert err[led].mean() < 0.06 and led.mean() > 0.6 * on.mean()
        assert np.nanmax(c["spill"][180:]) > 0.5 and np.nanmax(c["spill_tip"][180:]) > 0.2, "the blob grows at the tip"
    elif kind == "drip":
        assert err[led].mean() < 0.04 and led.mean() > 0.5 * on.mean(), "the drip is outside the corridor: the reading holds"
        assert _onset(c) == sc.SPILL_FROM["drip"] and tip < 0.5, "beside the shaft"
    else:
        assert c["ain_conf"][on].mean() < 0.3 and (not led.any() or err[led].mean() < 0.04), "no shaft shape at the tip: not led"
        assert abs(_onset(c) - np.flatnonzero(on)[0]) <= 2 and tip > 0.5


def test_seeded_mostly_in_or_with_the_tip_covered_reads_the_same(monkeypatch):
    """The seed painting is what shows on its frame, never the full shaft: seeded 70 % in, or on a frame where the distal 40 % is
    covered (cut from that frame's mask), the reading and the full length match the run seeded with the shaft out."""
    def covered(frames, roi, p):
        for t, ch, ov in sc.ORACLE(frames, roi, p):
            ms, conf = ov["raw"]
            if int(round(t * 24 / 1000)) == 60:
                ys, xs = np.nonzero(ms[0])
                m = ms[0].copy()
                m[:, int(xs.min() + 0.6 * (xs.max() - xs.min())):] = False
                ms = [m] + ms[1:]
            yield t, ch, {"raw": (ms, conf)}
    tr = truth()
    a = run(monkeypatch)
    # paw-ioer2: the covered seed frame's tip is "free" at half the length. Counted as the third frame that shows the whole shaft, it
    # let two frames beside the turned stretch (their half-second zoom too small) set the full length: 9.61 widths, MAE 0.054.
    for r in (run(monkeypatch, seed=22), run(monkeypatch, track=covered, seed=60)):
        assert abs(r["record"]["l_full_w"] - a["record"]["l_full_w"]) < 0.1
        ea, er = errors(a, tr)[0], errors(r, tr)[0]
        assert er.mean() < ea.mean() + 0.01 and len(er) >= 0.95 * len(ea)
    assert sc.truth(22)["in"] > 0.7


@pytest.mark.gpu
def test_real_sam_on_the_rendered_clips():
    """vNEXT with real SAM 2.1 small, seeded on painted outlines (2026-11-22: shaft MAE 0.031 / deep hold 0.018 / forearm
    0.038 over 98-100 % confident frames; ~70 s per 1000 frames of 640 x 360 on an RTX 4090)."""
    pytest.importorskip("sam2")
    import time
    import limb_clip as lc
    for mod, name, part, deep, col in ((sc, "c1_penis", False, False, sc.SHAFT_C), (sc, "c1_penis", False, True, sc.SHAFT_C),
                                       (lc, "c2_forearm_r", True, False, lc.ARM_C)):
        ts, pts, gs = mod.clip(deep=True, dying=True) if deep else mod.clip()
        frame = functools.partial(mod.frame, deep=True) if deep else mod.frame
        poly = sc.paint(frame(0), {"shaft": col, "anus": mod.BODY_C, "hips": mod.BODY_C})
        gs = [{**g, "pinned": True, "t_ms": 0.0, "poly": poly["shaft"] if g["name"] == name else poly.get(g["part"], SQ),
               **(({"depth": True} if part else {"shaft": True}) if g["name"] == name else {})} for g in gs]
        g = next(x for x in gs if x["name"] == name)
        t0 = time.perf_counter()
        r = cli.shaft_mask_scene(ts, pts, gs, g, ((float(t), frame(i)) for i, t in enumerate(ts)), None, {}, knot=not part, part=part)
        tr = np.array([mod.truth(i, deep=True)["in"] if deep else mod.truth(i)["in"] for i in range(len(ts))])
        c = r["channels"]
        ok = (c["in_conf"] >= shaft.CONF_MIN) & np.isfinite(c["in"])
        err = np.abs(c["in"] - tr)[ok]
        oka = (c["ain_conf"] >= shaft.CONF_MIN) & np.isfinite(c["ain"])
        erra = np.abs(c["ain"] - tr)[oka]
        print(f"\nreal SAM {name}{' deep' if deep else ''}: length MAE {err.mean():.3f} confident {ok.mean():.2f}, area MAE {erra.mean():.3f} "
              f"confident {oka.mean():.2f}, {time.perf_counter() - t0:.1f} s")
        assert err.mean() < 0.06 and ok.mean() > 0.85 and erra.mean() < 0.08 and oka.mean() > 0.7


# ---------------------------------------------------------------- the end to end runs

def _video(tmp_path, mod):
    import cv2
    path = tmp_path / "clip.avi"
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 24, (mod.W, mod.H))
    for i in range(mod.N):
        vw.write(mod.frame(i))
    vw.release()
    return str(path)


def _fake_points(monkeypatch, mod):
    from pawtrack import registry

    def fake(frames, roi, p):
        for i, (t, img) in enumerate(frames):
            v = mod.truth(i)["in"]
            yield t, {"value": v, "channels": {"raw_px": v}}, {"points": [], "boxes": [], "pts": mod.pts(i)}
    monkeypatch.setitem(registry.TRACKERS, "fake_points", registry.Tracker("fake_points", "fake", "none", [], fake, ["raw_px"]))


def _groups(**flag):
    return [{"who": g["who"], "part": g["part"], "poly": SQ, "t_ms": 0, **(flag if g["part"] == "penis" else {})} for g in sc.GROUPS]


def test_track_end_to_end_adds_channels_sets_the_direction_and_knots(tmp_path, monkeypatch):
    """Through cli.cmd_track: a stand-in points tracker reports the clip's pts and a primary oriented the WRONG way
    (larger = deeper); the shaft pass adds sem_c1_penis_* channels, flips the scene's sign, and finds the knot."""
    path = _video(tmp_path, sc)
    _fake_points(monkeypatch, sc)
    monkeypatch.setattr(sam2_mask, "track", sc.sam({"penis": sc.SHAFT_C, "anus": sc.BODY_C, "hips": sc.BODY_C}, tol=40))   # through MJPG
    res = cli.cmd_track({"cmd": "track", "video": path, "tracker": "fake_points", "start_ms": 0, "end_ms": 10000,
                         "roi": None, "cuts": [], "groups": _groups(shaft=True), "tags": ["knotting"],
                         "params": {"input_levels": "off"}}, lambda e: None)   # the color stand-in reads the colors as rendered
    ch = res["channels"]
    assert {f"sem_c1_penis_{k}" for k in ("in", "in_conf", "len", "knot", "bx", "by", "ex", "ey", "w", "why")} <= set(ch)
    assert not {f"sem_c1_penis_{k}" for k in ("mL", "dp", "holes", "gap", "edge", "mconf", "ka", "kh", "ln")} & set(ch), "no raw columns"
    rec = res["scenes"][0]["shaft"]["c1_penis"]
    assert rec["source"] == "sam" and rec["from"] == "mask" and rec["full"] == "seen"
    assert res["scenes"][0]["sign"] == -1
    ins = np.array([np.nan if v is None else v for _, v in ch["sem_c1_penis_in"]])
    tr = np.array([sc.truth(i)["in"] for i in range(sc.N)])
    conf = np.array([v or 0 for _, v in ch["sem_c1_penis_in_conf"]])
    ok = (conf >= shaft.CONF_MIN) & np.isfinite(ins)
    # paw-nonv: 0.057 with the members' zoom (0.05 before it): the fake points' scale is noisier than the oracle's width
    assert ok.mean() > 0.7 and np.abs(ins[ok] - tr[ok]).mean() < 0.06
    assert sum(e["kind"] == "knot" for e in res["events"]) >= 4


def test_track_reads_a_scene_in_the_requests_xray_spans_as_an_xray(tmp_path, monkeypatch):
    """vNEXT (paw-8sy52): the request's `xray` spans (the app's X-ray shots) reach the shaft pass per scene: there the visible part
    is read as the part inside (record xray; on this clip, rendered as a plain view, the reading turns over), elsewhere as before."""
    path = _video(tmp_path, sc)
    _fake_points(monkeypatch, sc)
    monkeypatch.setattr(sam2_mask, "track", sc.sam({"penis": sc.SHAFT_C, "anus": sc.BODY_C, "hips": sc.BODY_C}, tol=40))
    req = lambda **x: cli.cmd_track({"cmd": "track", "video": path, "tracker": "fake_points", "start_ms": 0, "end_ms": 10000, "roi": None,
                                     "cuts": [], "groups": _groups(shaft=True), "tags": [], "params": {"input_levels": "off"}, **x}, lambda e: None)
    tr = np.array([sc.truth(i)["in"] for i in range(sc.N)])
    for xray, sign in ((None, 1), ([[0, 10000]], -1), ([[9000, 20000]], 1)):
        res = req(**({"xray": xray} if xray else {}))
        rec = res["scenes"][0]["shaft"]["c1_penis"]
        ins = np.array([np.nan if v is None else v for _, v in res["channels"]["sem_c1_penis_in"]])
        ok = np.isfinite(ins)
        assert rec.get("xray", False) == (sign < 0) and sign * np.corrcoef(ins[ok], tr[ok])[0, 1] > 0.8


def test_a_failing_sam_is_a_note_and_the_run_goes_on(tmp_path, monkeypatch):
    path = _video(tmp_path, sc)
    _fake_points(monkeypatch, sc)

    def boom(frames, roi, p):
        raise RuntimeError("no GPU")
        yield
    monkeypatch.setattr(sam2_mask, "track", boom)
    res = cli.cmd_track({"cmd": "track", "video": path, "tracker": "fake_points", "start_ms": 0, "end_ms": 10000,
                         "roi": None, "cuts": [], "groups": _groups(shaft=True), "tags": [], "params": {}}, lambda e: None)
    rec = res["scenes"][0]["shaft"]["c1_penis"]
    assert rec["source"] == "none" and "no GPU" in rec["note"] and res["samples"]


# ---------------------------------------------------------------- paw-4c48.19: the same pass on any part (v4.52 `depth`)

def test_a_depth_part_reads_like_the_shaft(monkeypatch):
    """A forearm going into the Bottom (rendered: deep strokes, held deep 4 s, the other hand over its middle 2 s): the base is
    the end away from the receiver, its own hand at the tip is no occluder, the inserted fraction follows the truth."""
    import limb_clip as lc
    r = run(monkeypatch, mod=lc, name="c2_forearm_r", part=True)
    tr = np.array([lc.truth(i)["in"] for i in range(lc.N)])
    c, rec = r["channels"], r["record"]
    ok = (c["in_conf"] >= shaft.CONF_MIN) & np.isfinite(c["in"])
    err = np.abs(c["in"] - tr)[ok]
    print(f"\nforearm (oracle SAM): MAE {err.mean():.3f}, confident {ok.mean():.2f}, {rec}")
    assert rec["role"] == "part" and rec["receiver"] == ["c1_anus", "c1_hips"] and rec["receiver_from"] == "parts"
    assert err.mean() < 0.06 and ok.mean() > 0.9 and "knot" not in rec and "knot" not in c
    assert (c["bx"][ok] < c["ex"][ok]).all(), "the base is the elbow, away from the receiver"


def test_a_depth_part_without_a_receiving_part_takes_the_nearest_other_character(monkeypatch):
    import limb_clip as lc
    ts, pts, groups = lc.clip()
    groups = [x for x in groups if x["name"] not in ("c1_anus", "c1_hips")] + [{"name": "c1_thighs_l", "id": 6, "who": "c1", "part": "thighs", "side": "l", "t_ms": 0.0}]
    r = run(monkeypatch, mod=lc, name="c2_forearm_r", part=True, groups=groups)
    assert r["record"]["receiver"] == ["c1_thighs_l"] and r["record"]["receiver_from"] == "nearest"


def test_receiver_order_and_none():
    g = {"name": "c1_penis", "id": 1, "who": "c1", "part": "penis", "poly": SQ}
    mk = lambda who, part, x=0.5: {"name": f"{who}_{part}", "id": 2, "who": who, "part": part, "poly": [[x, 0.5], [x + 0.1, 0.5], [x, 0.6]]}
    names = lambda r: ([o["name"] for o in r[0]], r[1])
    assert names(shaft.receiver(g, [g, mk("c2", "hips"), mk("c2", "anus"), mk("c1", "balls"), mk("c2", "head")])) == (["c2_anus", "c2_hips"], "parts")
    assert names(shaft.receiver(g, [g, mk("c2", "hand", 0.9), mk("c2", "thighs", 0.2)])) == (["c2_thighs"], "nearest")
    assert shaft.receiver(g, [g, mk("c1", "balls")]) == ([], "none")


def test_track_measures_a_part_only_when_turned_on_and_never_changes_anything_else(tmp_path, monkeypatch):
    """Through cli.cmd_track: the same request with the forearm's `depth` flag adds sem_c2_forearm_r_* (record role part) and
    leaves every other channel, the scene sign and the samples exactly as without it."""
    import json
    import limb_clip as lc
    path = _video(tmp_path, lc)
    _fake_points(monkeypatch, lc)
    monkeypatch.setattr(sam2_mask, "track", sc.sam({"forearm": lc.ARM_C, "anus": lc.BODY_C, "hips": lc.BODY_C}, tol=40))

    def req(on):
        gs = [{"who": g["who"], "part": g["part"], **({"side": g["side"]} if g["side"] else {}), "poly": SQ, "t_ms": 0,
               **({"depth": True} if on and g["name"] == "c2_forearm_r" else {})} for g in lc.GROUPS]
        return cli.cmd_track({"cmd": "track", "video": path, "tracker": "fake_points", "start_ms": 0, "end_ms": 20000,
                              "roi": None, "cuts": [], "groups": gs, "tags": [], "params": {}}, lambda e: None)
    off, on = req(False), req(True)
    assert not any(k.startswith("sem_c2_forearm_r_in") for k in off["channels"])
    new = {k for k in on["channels"] if k not in off["channels"]}
    assert {f"sem_c2_forearm_r_{k}" for k in ("in", "in_conf", "len", "why", "bx", "ex")} <= new
    assert all(k.startswith("sem_c2_forearm_r_") for k in new)
    assert on["scenes"][0]["shaft"]["c2_forearm_r"]["role"] == "part"
    strip = lambda r: json.dumps({**r, "channels": {k: v for k, v in r["channels"].items() if k in off["channels"]},
                                  "scenes": [{k: v for k, v in s.items() if k != "shaft"} for s in r["scenes"]]}, sort_keys=True, default=str)
    assert strip(on) == strip(off)


def test_depth_cap_takes_the_key_part_first_and_notes_the_skipped(monkeypatch):
    """vNEXT (paw-xlse7): over DEPTH_MAX depth parts in a scene, the act's key part (`key`) is measured first, then the ones he
    turned on in request order; the skipped ones say so in their record; the key part's record carries `key`."""
    calls = []

    def fake(ts, pts, mine, g, frames, rev, p, **kw):
        calls.append(g["name"])
        return {"record": {"source": "sam", "conf_share": 0.9, "role": "part"}, "channels": {"len": [1.0] * len(ts), "in_conf": [1.0] * len(ts)}, "events": []}
    monkeypatch.setattr(cli, "shaft_mask_scene", fake)
    monkeypatch.setattr(cli, "open_frames", lambda *a, **k: (None, iter(())))
    ts = [0.0, 33.0, 66.0]
    rows = [[t, 0.5, {}] for t in ts]
    mine = [{"name": f"c2_part{i}", "id": i + 1, "t_ms": 0.0, "depth": True} for i in range(cli.DEPTH_MAX + 1)]
    mine.append({"name": "c2_forearm_r", "id": 9, "t_ms": 0.0, "depth": True, "key": True})
    out = cli._shaft_scene("v.mp4", {"width": 64, "height": 36}, rows, [None] * len(ts), {"groups": mine}, [], None, [])
    recs = out["records"]
    assert calls == ["c2_forearm_r"] + [f"c2_part{i}" for i in range(cli.DEPTH_MAX - 1)]
    assert recs["c2_forearm_r"]["key"] is True and "key" not in recs["c2_part0"]
    skipped = [n for n, r in recs.items() if r["source"] == "none"]
    assert skipped == [f"c2_part{i}" for i in range(cli.DEPTH_MAX - 1, cli.DEPTH_MAX + 1)]
    assert all(f"over {cli.DEPTH_MAX} depth parts" in recs[n]["note"] for n in skipped)
    assert out["sign_from"] is None, "a depth part never sets the sign, the key part neither"
    # the request flag: kept on a pinned group, dropped on an unpinned one or when not exactly true
    g = cli.parse_groups([{"name": "c2_forearm_r", "poly": SQ, "t_ms": 0, "depth": True, "key": True},
                          {"name": "c2_hand_r", "poly": SQ, "t_ms": 0, "key": 1}, {"name": "c1_tail", "poly": SQ, "pinned": False, "key": True}])
    assert [x.get("key") for x in g] == [True, None, None]


# ---------------------------------------------------------------- the knot's place

def _prof_meas(L, w, bumps, dl=None):
    """A measure() stand-in: a shaft L px long, w px wide, with (from_px, to_px, widths) bulges along it."""
    dl = dl or w / 2
    p = np.ones(int(math.ceil(L / dl)))
    for a, b, k in bumps:
        p[int(a / dl):int(b / dl)] = k
    return {"L": float(L), "w": float(w), "prof": p, "dl": dl}


def _place(meas, lfull):
    kb = [shaft.bulge(m) or (np.nan, np.nan) for m in meas]
    return shaft.knot_place([m["L"] / m["w"] for m in meas], [k[0] for k in kb], [k[1] for k in kb], lfull)


def test_knot_place_never_reads_the_wide_base_end_as_the_knot():
    """paw-4c48.6: the sheath / balls widen the first slices; the knot's place came out at the base (at - half <= 0)."""
    L, w = 200.0, 20.0   # 10 widths; base end 0-24 px wide (sheath), the knot at 70-100 px (3.5-5 widths)
    kn = _place([_prof_meas(L, w, [(0, 24, 1.6), (70, 100, 1.5)]) for _ in range(4)], L / w)
    assert kn is not None
    assert abs(kn["at"] - 4.25) < 0.3 and kn["half"] < 1.2, kn
    assert kn["at"] - kn["half"] > 0.15 * L / w, kn


def test_knot_place_without_a_bulge_past_the_base_end_is_none():
    assert _place([_prof_meas(200.0, 20.0, [(0, 24, 1.6)]) for _ in range(4)], 10.0) is None


def test_knot_place_stays_inside_the_full_length():
    """paw-4c48.6: frames whose own width reads thin gave a place in THEIR widths, past a full length in the scene's."""
    # the same shaft and knot (at 45 % of the length); on these frames the width reads 14 px, not 20: L / w = 14.3 "widths"
    lfull = 6.0   # relative: under those frames' own L / w
    kn = _place([_prof_meas(200.0, 14.0, [(75, 105, 1.5)]) for _ in range(4)], lfull)
    assert kn is not None and kn["at"] + kn["half"] < lfull, kn
    assert abs(kn["at"] / lfull - 0.45) < 0.05, kn


# ---------------------------------------------------------------- vNEXT: a tongue on the shaft (tests/tongue_clip.py)

def _tongue_run(monkeypatch, off=False, track=None, polys=None):
    import tongue_clip as tc
    monkeypatch.setattr(sam2_mask, "track", track or tc.oracle(off))
    ts, pts, gs = tc.clip(off)
    gs = [{**g, "pinned": True, "poly": (polys or {}).get(g["part"], SQ), **({"shaft": True} if g["part"] == "penis" else {})} for g in gs]
    g = next(x for x in gs if x["part"] == "penis")
    return cli.shaft_mask_scene(ts, pts, gs, g, ((float(t), tc.frame(i, off)) for i, t in enumerate(ts)), None, {}, knot=False)


def _tongue_scores(r, off):
    """-> (place MAE over the confident contact frames as a share of the visible base-to-tip length, contact detection
    rate, false contact rate, tip-relative MAE in shaft widths, the confident share of the frames showing the whole tongue)."""
    import tongue_clip as tc
    c, n = r["channels"], tc.N
    tr = [tc.truth(i, off) for i in range(n)]
    ok = [i for i in range(n) if c["on_conf"][i] >= shaft.CONF_MIN and np.isfinite(c["on_x"][i]) and tr[i]["seen"]]
    hit = np.array([c["on_ct"][i] > 0 for i in ok])
    want = np.array([tr[i]["contact"] for i in ok])
    tip = lambda i: (tc.L * (1 - tr[i]["f"])) / tc.WID   # widths from the tip end
    rd = lambda i: np.hypot((c["ex"][i] - c["on_x"][i]) * tc.W, (c["ey"][i] - c["on_y"][i]) * tc.H) / (c["w"][i] * tc.H)
    on = [i for i in ok if tr[i]["contact"]]
    mae_tip = float(np.mean([abs(rd(i) - tip(i)) for i in on]))
    vis = lambda i: tc.L + tc.WID / 2 if not off else np.nan   # the drawn base cap is WID / 2 behind the base
    mae = float(np.mean([abs(tc.place(c, i) - (tr[i]["f"] * tc.L + tc.WID / 2) / vis(i)) for i in on])) if not off else np.nan
    return mae, float((hit & want).sum() / max(1, want.sum())), float((hit & ~want).sum() / max(1, (~want).sum())), mae_tip, len(ok) / max(1, sum(x["seen"] for x in tr))


def test_a_tongue_on_the_shaft_is_tracked_with_it_and_read_along_it(monkeypatch):
    """vNEXT: a painted tongue is one more SAM object of the shaft's pass; per frame its contact with the shaft (centroid, ends,
    amount) or, lifted off, its nearest point and the gap; the record names it."""
    r = _tongue_run(monkeypatch)
    assert r["record"]["on"]["name"] == "c1_tongue"
    mae, det, false, tip, share = _tongue_scores(r, False)
    assert share > 0.95 and mae < 0.03 and det > 0.97 and false < 0.05 and tip < 0.3, (mae, det, false, tip, share)
    assert r["record"]["receiver"] == ["c1_head"], "the tongue is no receiving region"
    c = r["channels"]
    lifted = [i for i in range(len(c["on_gap"])) if c["on_ct"][i] == 0]
    assert lifted and all(c["on_gap"][i] > 0 for i in lifted)


def test_a_tongue_on_a_shaft_whose_base_is_off_screen_reads_from_the_tip(monkeypatch):
    r = _tongue_run(monkeypatch, off=True)
    _, det, false, tip, share = _tongue_scores(r, True)
    assert share > 0.95 and det > 0.97 and false < 0.05 and tip < 0.3, (det, false, tip, share)


def test_no_tongue_no_pair_channels(monkeypatch):
    import tongue_clip as tc
    ts, pts, gs = tc.clip()
    monkeypatch.setattr(sam2_mask, "track", tc.oracle())
    gs = [{**g, "pinned": True, "poly": SQ, **({"shaft": True} if g["part"] == "penis" else {})} for g in gs if g["part"] != "tongue"]
    r = cli.shaft_mask_scene(ts, pts, gs, gs[0], ((float(t), tc.frame(i)) for i, t in enumerate(ts)), None, {}, knot=False)
    assert "on_x" not in r["channels"] and "on" not in r["record"]


@pytest.mark.gpu
def test_real_sam_tracks_the_tongue_on_the_shaft():
    """vNEXT with real SAM 2.1 small seeded on the paintings of frame 0: the tongue sliding along the shaft and lifting off
    (2026-11-22, RTX 4090: place MAE 0.012 of the length; tip-relative MAE 0.07 widths, base off screen 0.11; contact found on
    100 % of the contact frames, none on the lifted ones; confident on 100 % of the frames showing the whole tongue)."""
    pytest.importorskip("sam2")
    import tongue_clip as tc
    for off in (False, True):
        ts, pts, gs = tc.clip(off)
        poly = tc.paint(tc.frame(0, off))
        gs = [{**g, "pinned": True, "poly": poly[g["part"]], **({"shaft": True} if g["part"] == "penis" else {})} for g in gs]
        g = next(x for x in gs if x["part"] == "penis")
        r = cli.shaft_mask_scene(ts, pts, gs, g, ((float(t), tc.frame(i, off)) for i, t in enumerate(ts)), None, {}, knot=False)
        mae, det, false, tip, share = _tongue_scores(r, off)
        print(f"\nreal SAM tongue{' (base off screen)' if off else ''}: place MAE {mae:.3f} of the length, tip-relative MAE {tip:.2f} widths, "
              f"contact found {det:.2f}, false contact {false:.2f}, confident {share:.2f}")
        assert share > 0.8 and det > 0.9 and false < 0.2 and tip < 0.6
        assert off or mae < 0.05


# ---- vNEXT (paw-b52d): a hand over the middle of a shaft splits SAM's mask in two; where the gap sits is the stroke ----
def _split_shaft(c, H=200, W=320, half=14):
    """A vertical shaft (base at the bottom, y 170 -> 40, 16 px wide) with a hand bar 2 * half px tall centered at y = c."""
    m = np.zeros((H, W), bool)
    m[40:170, 152:168] = True
    m[max(0, c - half):c + half, :] = False
    return m


def test_a_moving_hand_bar_is_followed_by_the_grip_center():
    """The gap's center along the axis follows the bar; the hand's members in the gap make it certain (gq 1), none known 0.6;
    over a scene grip goes 0 (base) .. 1 (tip) with the bar."""
    cs = [70 + int(60 * (0.5 + 0.5 * math.sin(i / 3))) for i in range(40)]
    cols = {k: [] for k in shaft.GRIP}
    for c in cs:
        m = _split_shaft(c)
        fm = shaft.frame_measure(m, toward=np.array([160.0, 190.0]))
        assert fm and fm["by"] > fm["ey"], "the base toward the balls (below)"
        g = shaft.grip_measure(m, fm, occ=np.array([[150.0, c], [170.0, c + 3]]))
        assert g["gq"] == 1.0
        center = (g["ga"] + g["gb"]) / 2 * fm["w"] * m.shape[0]
        assert abs((170 - center) - c) <= 3, (c, center)
        assert shaft.grip_measure(m, fm)["gq"] == 0.6
        for k in shaft.GRIP:
            cols[k].append(g[k])
    out = shaft.grip_scene({k: np.array(v) for k, v in cols.items()}, np.ones(len(cs)), 130 / 16)
    assert out is not None
    grip, want = out[0]["grip"], np.array([(170 - c) / 130 for c in cs])
    assert np.corrcoef(grip, want)[0, 1] > 0.99 and np.abs(grip - want).max() < 0.06
    assert out[1]["two_share"] == 1.0 and (out[0]["grip_conf"] == 1.0).all()


def test_one_piece_has_no_grip_and_a_hand_never_receives():
    """A whole shaft gives no grip, and a scene with too few split frames writes no grip channels (a single piece: as before);
    receiver() never takes a hand / paw / tail as the region (it was the 'nearest' one, and the base went to the tip)."""
    m = np.zeros((200, 320), bool)
    m[40:170, 152:168] = True
    fm = shaft.frame_measure(m, toward=np.array([160.0, 190.0]))
    assert shaft.grip_measure(m, fm, occ=np.array([[160.0, 100.0]]))["gq"] == 0.0
    cols = {k: np.full(20, np.nan) for k in shaft.GRIP}
    cols["gq"] = np.zeros(20)
    cols["gq"][0], cols["ga"][0], cols["gb"][0], cols["gt"][0] = 1.0, 2.0, 3.0, 8.0
    assert shaft.grip_scene(cols, np.ones(20), 8.0) is None
    g = {"name": "c2_penis", "id": 1, "who": "c2", "part": "penis", "poly": SQ}
    mk = lambda who, part, x=0.5: {"name": f"{who}_{part}", "id": 2, "who": who, "part": part, "poly": [[x, 0.5], [x + 0.1, 0.5], [x, 0.6]]}
    for part in ("hand", "fingers", "paws", "tail"):
        assert shaft.receiver(g, [g, mk("c1", part, 0.52)]) == ([], "none"), part


# ---------------------------------------------------------------- the axis is carried from frame to frame, and let go when it is wrong (paw-janep)

def _rod_run(angles, L=100, B=16, spill=None, turn=True):
    """A free rod at angles[i] (degrees; None: no mask) through MaskRun -> (len over the rod's own, in_conf) per frame, the axis carried last."""
    import cv2
    W, H, n = 320, 240, len(angles)
    ts = np.arange(n) * 40.0
    g = {"name": "c1_penis", "who": "c1", "id": None, "poly": SQ, "t_ms": 0.0, "shaft": True}
    r = shaft.MaskRun(ts, g, [g], (W, H), recv=True, turn=turn)
    recv = np.zeros((H, W), bool)
    recv[:12, :12] = True
    for i, a in enumerate(angles):
        m = np.zeros((H, W), np.uint8)
        if a is not None:
            cv2.fillPoly(m, [cv2.boxPoints(((160, 130), (L, B), a)).astype(np.int32)], 1)
            if spill:
                spill(m, i)
        r.add(ts[i], [m > 0, recv], [0.99, 0.99])
    return r.cols["mL"] * H / L, r.finish()["channels"]["in_conf"], shaft.unit_of(r.u)


@pytest.mark.parametrize("turn", [15, 21, 25, 30, 40, 60, 80, 90])
def test_a_fast_turn_is_measured_along_the_shaft_again(turn):
    ln, conf, _ = _rod_run([30] * 10 + [30 + turn] * 20)
    assert np.abs(ln[13:] - 1).max() < 0.06 and conf[13:].min() > 0.9
    back, conf, _ = _rod_run([30] * 10 + [None] * 10 + [30 + turn] * 20)   # gone, and back turned
    assert np.abs(back[23:] - 1).max() < 0.06 and conf[23:].min() > 0.9
    assert np.abs(_rod_run([30 + 5 * i for i in range(30)])[0] - 1).max() < 0.06


def test_a_fast_turn_keeps_the_old_axis_unless_asked():
    assert next(q for q in shaft.SHAFT_PARAMS if q["key"] == "shaft_turn")["default"] is False
    assert _rod_run([30] * 10 + [90] * 20, turn=False)[0][13:].max() < 0.5


def test_the_axis_holds_against_a_sliver_a_stub_and_a_wide_spill():
    """What the hold is for: none of these is the shaft turned, however long it lasts."""
    import cv2
    def thin(m, i):   # SAM left a thin line across
        if i >= 10:
            m[:] = 0
            cv2.fillPoly(m, [cv2.boxPoints(((160, 130), (90, 5), 120)).astype(np.int32)], 1)
    def stub(m, i):   # nearly all in: wider than long
        if i >= 10:
            m[:] = 0
            cv2.fillPoly(m, [cv2.boxPoints(((160, 130), (7, 16), 30)).astype(np.int32)], 1)
    def wide(m, i):   # it took a leg in, crossing the shaft
        if i >= 10:
            cv2.fillPoly(m, [cv2.boxPoints(((160, 130), (190, 45), 115)).astype(np.int32)], 1)
    for what in (thin, stub, wide):
        u = _rod_run([30] * 40, spill=what)[2]
        assert abs(u @ [math.cos(math.radians(30)), math.sin(math.radians(30))]) > math.cos(math.radians(5)), what.__name__
