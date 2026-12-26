"""v4.39: a modifier's own SAM run (painted seed, corrections) and the mask-only inside fraction. CPU only: the SAM
video predictor is faked (it returns each object's ground-truth mask and records the prompts it was given)."""
from contextlib import nullcontext

import numpy as np
import pytest

from pawtrack import cli, shaft
from pawtrack.trackers import sam2_mask as sm

H, W = 180, 320


def rod(x0, x1, y=90, half=8):
    m = np.zeros((H, W), bool)
    m[y - half:y + half, max(0, int(x0)):max(0, int(x1))] = True
    return m


def region(x0=200):
    m = np.zeros((H, W), bool)
    m[50:130, x0:W - 10] = True
    return m


def shaft_frames(n=60, full=120):
    """A 120 px shaft (base left, tip right) going into a region that starts at x = 200: the tip slides from x = 140
    (out, free) to 260 (half in) and back; frames 0..9 start with its base off screen (x0 < 0)."""
    out = []
    for i in range(n):
        tip = 140 + 120 * np.sin(np.pi * i / (n - 1))
        x0 = -10 if i < 10 else tip - full   # the first 10 frames: the base cut by the left border (off screen)
        visible = rod(x0, min(tip, 200))           # inside the region the shaft is hidden: the mask stops at the entry
        out.append((visible, tip))
    return out


def test_frame_measure_and_inside():
    fr = shaft_frames()
    cols = {k: [] for k in ("mL", "w", "holes", "gap", "edge", "dp", "mconf")}
    truth = []
    for m, tip in fr:
        r = shaft.frame_measure(m, region(), 0.95)
        for k in cols:
            cols[k].append(r.get(k, np.nan))
        truth.append(np.clip((tip - 200) / 120, 0, 1))
    alone = shaft.frame_measure(fr[20][0], None)   # no region (vNEXT): measured, nothing about contact
    assert np.isnan(alone["dp"]) and alone["mL"] == pytest.approx(cols["mL"][20], abs=0.02)
    ch, rec = shaft.mask_scene({k: np.array(v, float) for k, v in cols.items()}, 30)
    ins, conf = ch["in"], ch["in_conf"]
    edge = np.arange(len(fr)) < 10
    ok = (conf >= shaft.CONF_MIN) & ~edge
    assert ok.sum() > 30
    assert np.nanmax(np.abs(ins[ok] - np.array(truth)[ok])) < 0.08   # inside fraction within 8 % of the length
    # the frames whose base is off screen: cut by the border, never trusted, never the reference length
    assert (conf[edge] < shaft.CONF_MIN).all()
    assert rec["full"] == "seen" and rec["source"] == "sam" and rec["edge_share"] > 0


def test_inside_relative_when_never_free():
    # the tip always at the region: the full length is the longest trusted one (relative)
    cols = {k: [] for k in ("mL", "w", "holes", "gap", "edge", "dp", "mconf")}
    for i in range(30):
        tip = 230 + 20 * np.sin(i / 3)
        r = shaft.frame_measure(rod(tip - 150, 200), region(), 0.9)
        for k in cols:
            cols[k].append(r.get(k, np.nan))
    ch, rec = shaft.mask_scene({k: np.array(v, float) for k, v in cols.items()}, 30)
    assert rec["full"] == "relative"


def test_parse_groups_fixes():
    g = cli.parse_groups([{"name": "x", "who": "c2", "part": "penis", "poly": [[0, 0], [1, 0], [1, 1]], "t_ms": 10,
                           "fixes": [{"t_ms": 500, "poly": [[0.1, 0.1], [0.5, 0.1], [2, 0.5]]}]}])[0]
    assert g["name"] == "c2_penis" and g["fixes"] == [{"t_ms": 500.0, "poly": [[0.1, 0.1], [0.5, 0.1], [1.0, 0.5]]}]
    with pytest.raises(ValueError):
        cli.parse_groups([{"name": "x", "poly": [[0, 0], [1, 0], [1, 1]], "fixes": [{"t_ms": 1}]}])


def test_shaft_pair():
    objs = [{"part": "anus", "who": "c1"}, {"part": "penis", "who": "c2"}, {"part": "hand", "who": "c1"}]
    assert sm.shaft_pair(objs) == (1, 0)
    assert sm.shaft_pair([{"part": "balls", "who": "c2"}]) == (None, None)


class FakeTorch:
    """Just enough torch for _track_painted on CPU (the fake predictor's logits are numpy-backed)."""
    float = None

    @staticmethod
    def inference_mode():
        return nullcontext()

    @staticmethod
    def from_numpy(a):
        return a

    @staticmethod
    def sigmoid(x):
        return Arr(1 / (1 + np.exp(-np.asarray(x))))

    @staticmethod
    def stack(xs):
        return Arr(np.stack([np.asarray(x) for x in xs]))


class Arr(np.ndarray):
    is_cuda = False

    def __new__(cls, a):
        return np.asarray(a).view(cls)

    def cpu(self):
        return self

    def numpy(self):
        return np.asarray(self)

    def float(self):
        return self


@pytest.fixture(autouse=True)
def sam2_loop(monkeypatch):   # paw-dp1yr: FakePred has sam2's public loop only, not what the batched one (_propagate) is made of
    monkeypatch.setattr(sm, "_propagate", lambda pred, state, *a: ((i, ids, lg, Arr(np.full((len(ids), 1), 5.0))) for i, ids, lg in pred.propagate_in_video(state)))


class FakePred:
    """Tracks by looking up each object's truth by the frame's time; records every add_new_mask (chunk, frame_idx, obj)."""

    def __init__(self, truth):
        self.truth, self.calls, self.chunk = truth, [], -1

    def init_state(self, x):
        frames, _, _ = x
        self.chunk += 1
        return {"frames": list(frames), "output_dict_per_obj": {}, "objs": set()}

    def _obj_id_to_idx(self, state, obj_id):
        state["objs"].add(obj_id)
        state["output_dict_per_obj"].setdefault(obj_id - 1, {"cond_frame_outputs": {}, "non_cond_frame_outputs": {}})

    def add_new_mask(self, state, frame_idx, obj_id, mask):
        self.calls.append((self.chunk, frame_idx, obj_id))

    def propagate_in_video(self, state):
        n = max(state["objs"])
        for k in range(n):
            state["output_dict_per_obj"][k]["non_cond_frame_outputs"].update({i: {"object_score_logits": Arr([5.0])} for i in range(len(state["frames"]))})
        for i, t in enumerate(state["frames"]):
            yield i, list(range(1, n + 1)), Arr(np.stack([self.truth[k](t)[None] for k in range(n)]).astype(float) * 2 - 1)


def test_track_painted_chunks_and_fixes():
    ts = list(range(0, 40 * 33, 33))
    truth = [lambda t: rod(100 + t / 33, 170 + t / 33), lambda t: region()]
    pred = FakePred(truth)
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "mask": truth[0](0), "fixes": [(ts[20], truth[0](ts[20]))]},
            {"name": "c1_anus", "part": "anus", "who": "c1", "mask": truth[1](0), "fixes": []}]
    frames = [(t, t) for t in ts]   # the "image" is its time: prep keeps it, the fake predictor looks the truth up by it
    rows = list(sm._track_painted(pred, lambda img: img, list, frames, objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu"))
    assert [r[0] for r in rows] == ts   # every frame once, in order
    ch = rows[5][1]["channels"]
    assert ch["sem_c2_penis_vis"] == pytest.approx(1, abs=0.01) and ch["sem_c1_anus_area"] > 0
    assert ch["sem_c2_penis_mL"] > 0 and "sem_c2_penis_dp" in ch
    assert rows[5][2]["mask_of"] == [0, 1]
    # chunk 0: the seed masks on frame 0; chunk 1 (frames 16..31): head = seed + carry, the fix (frame 20) at 2 + 4
    assert {(0, 0, 1), (0, 0, 2)} <= set(pred.calls)
    assert (1, 2 + 4, 1) in pred.calls and (1, 0, 1) in pred.calls and (1, 1, 1) in pred.calls
    # chunk 2: head = seed, the corrected frame, carry (3 frames)
    assert {c[1] for c in pred.calls if c[0] == 2} == {0, 1, 2}


@pytest.mark.parametrize("chunk", [16, 60])
@pytest.mark.parametrize("back, balls", [("jumps", False), ("moves", False), ("jumps", True), ("moves", True), ("stays", False), ("stays", True)])
def test_sam_that_left_the_part_is_run_again_from_there(monkeypatch, back, balls, chunk):
    """paw-q8we2: the shaft shrinks and the mask is somewhere else, larger, for 6 frames (over the end of a chunk of 16 too). It jumps back:
    that was something else, SAM goes again from its first frame under a Guard. It moves back in one piece: the part came out fast,
    every row as it was. It stays there: the same. The balls painted run beside it from the first frame on."""
    at = dict(zip(range(13, 19), (185,) * 6 if back != "moves" else (185, 185, 170, 150, 130, 115)))   # frame: its left end there
    if back == "stays":
        at.update({i: 185 for i in range(13, 60)})
    redone = back == "jumps"
    truth = [lambda t: rod(at[t // 33], at[t // 33] + 90) if t // 33 in at else rod(100, 200 - 4 * min(t // 33, 12))]
    ts, seen = list(range(0, 60 * 33, 33)), []

    def loop(pred, state, torch, head, guard=None, exclusive=()):
        n = max(state["objs"])
        guard = guard and guard.jumps
        seen.append((bool(guard), n, list(exclusive)))
        for i, t in enumerate(state["frames"]):
            m = np.stack([truth[0](t) & (not (guard and t // 33 in at)), rod(185, 275)][:n])
            yield i, [1, 2][:n], Arr(m[:, None].astype(float) * 2 - 1), Arr(np.full((n, 1), 5.0))
    monkeypatch.setattr(sm, "_propagate", loop)
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "mask": truth[0](0), "fixes": [], "t_ms": 0}] + [
        {"name": "c2_balls", "part": "balls", "who": "c2", "mask": rod(185, 275), "fixes": [], "rival": True, "t_ms": 0}][:balls]
    rows = list(sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], sm.apart(objs), {"chunk_frames": chunk, "raw_masks": True}, H, W, FakeTorch, "cpu"))
    assert [r[0] for r in rows] == ts   # every frame once, in order
    here = [bool(r[2]["raw"][0][0].any()) for r in rows]
    assert here == [not redone or i not in at for i in range(60)] and all(len(r[2]["raw"][0]) == 1 for r in rows)
    assert [x[0] for x in (seen[0], seen[-1])] == [False, redone] and all(x[1:] == ((2, [0, 1]) if balls else (1, [])) for x in seen)


def test_a_lone_painted_shaft_gets_the_area_depth_as_in_a_t_run():
    """vNEXT (paw-o23z): Ctrl+T on the painted penis alone (no region): the shaft is measured all the same, and mask_inside
    writes the area depth (and a relative length reading) from its sem_<name>_vis, as the T run's shaft pass does."""
    ts = list(range(0, 40 * 33, 33))
    full = lambda t: 60 + 50 * np.sin(np.pi * t / 33 / 39)   # the visible length breathes, no region painted
    truth = [lambda t: rod(100, 100 + full(t))]
    pred = FakePred(truth)
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": truth[0](0), "fixes": []}]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(pred, lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]
    assert rows[3][2]["sem_c2_penis_mL"] > 0 and np.isnan(rows[3][2]["sem_c2_penis_dp"])
    res = cli.mask_inside(rows, 30)
    rec = res["records"]["c2_penis"]
    assert rec["source"] == "sam" and rec["from"] == "mask" and rec["full"] == "relative" and rec["area"]["full"] == "relative"
    ain = np.array([r[2]["sem_c2_penis_ain"] for r in rows], float)
    want = 1 - np.array([full(t) for t in ts]) / max(full(t) for t in ts)
    assert np.nanmax(np.abs(ain - want)) < 0.12, (ain, want)


def _pushed_in(region_until=None, with_region=True):
    """paw-8wf5c through a modifier's own SAM run (cli.mask_inside): a 120 px shaft free for 10 frames, pushed all the way into
    the region (its mask shrinks to the entry at x = 200) by frame 26, then no mask to the end; region_until: the region's mask
    gone from that frame too. -> (rows after mask_inside, its record, the frames without a shaft mask)."""
    ts = list(range(0, 40 * 33, 33))
    tip = lambda i: 140 + 4 * i if i < 10 else 200 + 7.5 * (i - 10)
    truth = [lambda t: rod(tip(t // 33) - 120, min(tip(t // 33), 200)),
             lambda t: region() if region_until is None or t // 33 < region_until else np.zeros((H, W), bool)][:1 + with_region]
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": truth[0](0), "fixes": []},
            {"name": "c1_anus", "part": "anus", "who": "c1", "mask": truth[-1](0), "fixes": []}][:1 + with_region]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]
    gone = [i for i, r in enumerate(rows) if r[2]["sem_c2_penis_mL"] is None]
    return rows, cli.mask_inside(rows, 30)["records"]["c2_penis"], gone


def test_a_modifiers_sam_run_reads_a_shaft_gone_all_the_way_in_as_inside():
    """Review round 1 (paw-8wf5c): the region's mask on each frame reaches mask_scene from a sam2_mask run too, so a Tie / Untie /
    Insertion fit sees the shaft fully in (in 1, len 0) where its mask went, not a gap; the region gone as well: lost."""
    rows, rec, gone = _pushed_in()
    assert gone == list(range(26, 40))
    col = lambda k: [r[2][f"sem_c2_penis_{k}"] for r in rows]
    assert all(col("anc")[i] == 1 for i in range(40))
    assert [col("in")[i] for i in gone] == [1.0] * len(gone) and [col("len")[i] for i in gone] == [0.0] * len(gone)
    assert all(col("in_conf")[i] >= shaft.CONF_MIN for i in gone) and rec["inside"] == round(len(gone) / 40, 3)
    rows, rec, gone = _pushed_in(region_until=32)
    col = lambda k: [r[2][f"sem_c2_penis_{k}"] for r in rows]
    assert col("in")[26:32] == [1.0] * 6 and col("in")[32:] == [None] * 8 and rec["inside"] == round(6 / 40, 3)


def test_a_lone_shaft_never_says_it_checked_inside():
    """No region painted: nothing tells inside from lost, so its vanished frames stay unsure and the record has no `inside`; paw-q8we2:
    it shrank before it went, so they read on along the stroke, never shallower than the last frame it was seen on."""
    rows, rec, gone = _pushed_in(with_region=False)
    at = lambda i, k: rows[i][2][f"sem_c2_penis_{k}"]
    assert gone and all(at(i, "anc") is None and at(i, "in_conf") == 0 and at(i, "in") >= at(gone[0] - 1, "in") for i in gone)
    assert "inside" not in rec


def strokes(balls, into=False, n=72):
    """paw-q8we2, his shot: every 18 frames the shaft (100 px) goes into a mouth nobody painted: it shrinks to 60 px and is gone for 8
    frames, its base (x = 100) where it was. balls: painted too, below the base, in view all along. -> (rows after mask_inside, vis)."""
    ts, at = [i * 42 for i in range(n)], lambda t: (t // 42) % 18
    L = lambda t: [100, 100, 100, 80, 60][at(t)] if at(t) < 5 else 0 if at(t) < 13 else [40, 60, 80, 100, 100][at(t) - 13]
    truth = [lambda t: rod(100, 100 + L(t)) if L(t) else np.zeros((H, W), bool), lambda t: rod(60, 98, 120, 20)]
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "mask": truth[0](0), "fixes": [], "t_ms": 0.0},
            {"name": "c2_balls", "part": "balls", "who": "c2", "mask": truth[1](0), "fixes": [], "rival": True, "t_ms": 0.0}][:1 + balls]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], sm.apart(objs), {"chunk_frames": 150}, H, W, FakeTorch, "cpu")]
    assert not any(k.startswith("sem_c2_balls") for r in rows for k in r[2])   # a rival is never a channel
    cli.mask_inside(rows, 24, first="c2_penis", into=into)
    return rows, L


@pytest.mark.parametrize("balls, into", [(False, False), (True, False), (False, True)])
def test_a_shaft_gone_into_a_mouth_is_the_deep_end(balls, into):
    """The run's own script (its value) goes to the bottom where the shaft is gone, on every stroke; with its balls in view, or the mouth
    painted, it is known to be inside (sure), without either the reading is an estimate (confidence 0)."""
    rows, L = strokes(balls, into)
    for s in range(3):   # (the last stroke's way out is cut by the end)
        gone = range(18 * s + 5, 18 * s + 13)
        v = [rows[i][1] for i in gone]
        assert max(v) <= 0.61 and min(v) == 0 and rows[18 * s][1] == pytest.approx(1, abs=0.02), v
        assert all(rows[i][2]["sem_c2_penis_in"] >= 0.39 for i in gone)
        assert {rows[i][2]["sem_c2_penis_in_conf"] >= shaft.CONF_MIN for i in gone} == {balls or into}


def test_going_in_says_nothing_of_a_shaft_that_vanishes_whole():
    """A full-size mask that is gone from one frame to the next was lost (a hand, a cut-off), as is one gone for seconds."""
    v = np.array([1.0] * 10 + [np.nan] * 8 + [1.0] * 10)
    assert np.isnan(shaft.going_in(v, np.ones(28), 24)).all()
    v = np.array([1.0] * 6 + [0.8, 0.5] + [np.nan] * 60)
    assert np.isnan(shaft.going_in(v, np.ones(68), 24)).all()
    assert np.nanmin(shaft.going_in(v[:20], np.ones(20), 24)) == 0


def test_a_stub_held_at_the_entry_before_it_goes_reads_inside():
    """Review round 2 (paw-8wf5c, owner project B's shape): the 16 px wide shaft is pushed in until an 8 px stub shows (frame
    26), held there 30 frames (1 s, past IN_LOOK), then gone. The sam2_mask run now carries the axis of the last long frame
    into every frame_measure (shaft.axis_hint, as the T run's MaskRun), which holds the corridor to it (MAX_TURN) for the
    rest of the run: the stub, shorter than it is wide, reads its true short length with confidence, so the no-mask frames
    after it read inside; with no axis it was measured across its width (0.25 unsure) and they stayed lost."""
    hold, n = 30, 70
    ts = list(range(0, n * 33, 33))
    tip = lambda i: 140 + 4 * i if i < 10 else min(200 + 7.5 * (i - 10), 312) if i < 26 + hold else None
    vis = lambda i: rod(tip(i) - 120, 200) if tip(i) is not None else np.zeros((H, W), bool)
    truth = [lambda t: vis(t // 33), lambda t: region()]
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": truth[0](0), "fixes": []},
            {"name": "c1_anus", "part": "anus", "who": "c1", "mask": truth[1](0), "fixes": []}]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]
    rec = cli.mask_inside(rows, 30)["records"]["c2_penis"]
    col = lambda k: [r[2][f"sem_c2_penis_{k}"] for r in rows]
    gone = [i for i in range(n) if col("mL")[i] is None]
    assert gone == list(range(26 + hold, n))
    held = range(30, 26 + hold)
    assert all(col("len")[i] < 0.1 and col("in_conf")[i] >= shaft.CONF_MIN for i in held)   # truth 8 / 120 = 0.07
    assert [col("in")[i] for i in gone] == [1.0] * len(gone) and [col("len")[i] for i in gone] == [0.0] * len(gone)
    assert rec["inside"] == round(len(gone) / n, 3)


def test_mask_inside_gives_what_the_second_sam_pass_did():
    """paw-hko2t: Ctrl+T on a shaft runs SAM once. mask_inside, on the sam2_mask run's own per-frame measure of the rendered
    knotting clip (tests/shaft_clip.py: knot bulge, a hand over the middle), writes what the T run's mask pass
    (cli.shaft_mask_scene) adds: _why, the knot channel, the record's knot place and the knot events, the grip when the shaft
    is split; they agree with that pass on the same masks."""
    import shaft_clip as sc
    imgs = [sc.frame(i) for i in range(sc.N)]
    col = lambda img, c: np.all(np.abs(img.astype(int) - c) <= 2, axis=2)
    ts = [float(t) for t in np.arange(sc.N) * 1000 / 24]
    at = {t: i for i, t in enumerate(ts)}
    truth = [lambda t: col(imgs[at[t]], sc.SHAFT_C), lambda t: col(imgs[at[t]], sc.BODY_C)]
    objs = [{"name": "c1_penis", "part": "penis", "who": "c1", "shaft": True, "mask": truth[0](0.0), "fixes": []},
            {"name": "c2_anus", "part": "anus", "who": "c2", "mask": truth[1](0.0), "fixes": []}]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in
            sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 60}, sc.H, sc.W, FakeTorch, "cpu")]
    events = []
    rec = cli.mask_inside(rows, 24, knot=True, events=events)["records"]["c1_penis"]
    c = lambda k: np.array([np.nan if r[2].get(f"sem_c1_penis_{k}") is None else r[2][f"sem_c1_penis_{k}"] for r in rows], float)
    # the second pass on the same clip (its oracle masks are the same colors), as Ctrl+T ran it: a sam2_mask run has no points
    import pytest as _pt
    mp = _pt.MonkeyPatch()
    mp.setattr(sm, "track", sc.ORACLE)
    try:
        _, _, gs = sc.clip()
        pts = [None] * sc.N
        gs = [{**g, "pinned": True, "poly": [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], "t_ms": 0.0, **({"shaft": True} if g["name"] == "c1_penis" else {})} for g in gs]
        ref = cli.shaft_mask_scene(ts, pts, gs, gs[0], ((t, imgs[i]) for i, t in enumerate(ts)), None, {}, knot=True)
    finally:
        mp.undo()
    rc = ref["channels"]
    assert rec["knot"] and abs(rec["knot"]["at_w"] - ref["record"]["knot"]["at_w"]) < 0.5
    want = [e for e in ref["events"] if e["kind"] == "knot"]
    assert len(want) >= 4 and [e["dir"] for e in events] == [e["dir"] for e in want]
    assert all(abs(a["t_ms"] - b["t_ms"]) <= 2 * 1000 / 24 + 1 for a, b in zip(events, want))
    assert all(e["label"].endswith("(c1_penis)") and e["source"] == "shaft" for e in events)
    kn, why = c("knot"), c("why")
    ok = np.isfinite(kn) & np.isfinite(rc["knot"])
    assert ok.sum() > 0.5 * sc.N and (kn[ok] == rc["knot"][ok]).mean() > 0.9
    assert np.isfinite(why).all() and (why == rc["why"]).mean() > 0.95
    assert ("grip" in rc) == np.isfinite(c("grip")).any()


def test_mask_inside_writes_the_grip_of_a_split_shaft():
    """paw-hko2t: a hand bar over the middle of a lone painted shaft splits its mask; mask_inside reads the grip from the run's
    own measure (sam2_mask's grip_measure columns), following the bar (no points: no occluder known, gq 0.6)."""
    ts = list(range(0, 40 * 33, 33))
    bar = lambda t: 120 + int(60 * (0.5 + 0.5 * np.sin(t / 33 / 3)))

    def cut(t):
        m = rod(60, 260)
        m[:, bar(t) - 5:bar(t) + 5] = False
        return m
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": cut(0), "fixes": []}]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred([cut]), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]
    res = cli.mask_inside(rows, 30)
    grip = np.array([np.nan if r[2]["sem_c2_penis_grip"] is None else r[2]["sem_c2_penis_grip"] for r in rows])
    assert "grip" in res["records"]["c2_penis"] and np.isfinite(grip).all()
    assert abs(np.corrcoef(grip, [bar(t) for t in ts])[0, 1]) > 0.95
    assert all(r[2]["sem_c2_penis_gq"] == 0.6 for r in rows)


# ---------------------------------------------------------------- vNEXT (paw-8sy52): an X-ray shot, the mask is the part inside

def _xray_rows(depth, n=40):
    """An X-ray shot: the cutaway shows the inserted part, so the mask grows from the entry (x = 100) with the depth: 120 px all
    the way in. depth(i) -> share inside (0: no mask). -> rows of a sam2_mask run on it (no region painted)."""
    ts = list(range(0, n * 33, 33))
    vis = lambda i: rod(100, 100 + 120 * depth(i)) if depth(i) > 0 else np.zeros((H, W), bool)
    truth = [lambda t: vis(t // 33)]
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": truth[0](ts[n // 2]), "fixes": []}]
    return [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]


def test_an_xray_shot_reads_the_visible_part_as_the_inside():
    """The owner: "xray shaft tracking is broken, visible = inside". Before, an X-ray shot read in = 1 - visible (r -1.00 with the
    truth on this clip). Now: in = the visible share (the longest seen = all the way in), len = the share outside, larger = out, as
    on every other shot; the geometry is the shaft's as seen from outside (the entry where the mask starts, the base the outside part
    back along it: base -> tip = the full length), and the plain read of the same frames is unchanged."""
    depth = lambda i: 0.2 + 0.8 * np.sin(np.pi * i / 39)
    rows, plain = _xray_rows(depth), _xray_rows(depth)
    rec = cli.mask_inside(rows, 30, xray=True)["records"]["c2_penis"]
    col = lambda k, rs=rows: np.array([np.nan if r[2][f"sem_c2_penis_{k}"] is None else r[2][f"sem_c2_penis_{k}"] for r in rs], float)
    want = np.array([depth(i) for i in range(40)])
    assert rec["xray"] is True and rec["full"] == "relative" and "stub" not in rec
    assert np.nanmax(np.abs(col("in") - want)) < 0.05 and np.corrcoef(col("in"), want)[0, 1] > 0.99
    assert np.nanmax(np.abs(col("len") - (1 - col("in")))) < 1e-9 and np.nanmax(np.abs(col("ain") - want)) < 0.08
    assert (col("in_conf") >= shaft.CONF_MIN).mean() > 0.9 and (col("why") == shaft.WHY["seen"]).mean() > 0.9
    assert np.allclose(col("ex") * W, 100, atol=2) and np.allclose(col("ey") * H, 90, atol=2)   # the entry: where the mask starts
    tip = col("bx") * W + 120 * np.ones(40)   # the base the full length back from the tip (along x here)
    assert np.nanmax(np.abs(tip - (100 + 120 * want))) < 8
    cli.mask_inside(plain, 30)   # not an X-ray shot: the old reading, untouched (1 - visible; no xray on the record)
    assert np.nanmax(np.abs(col("in", plain) - (1 - want))) < 0.05 and "xray" not in cli.mask_inside(_xray_rows(depth), 30)["records"]["c2_penis"]


def test_an_xray_mask_gone_after_a_short_reading_is_all_the_way_out():
    """The mirror of paw-8wf5c: in an X-ray the mask is the inside part, so it shrinks to nothing as the shaft pulls OUT. With the
    shaft's own base in view (its tracked points: here the region stands in) the frames without a mask read in 0, len 1, why out."""
    depth = lambda i: 1.0 if i < 10 else max(0.0, 1 - 0.1 * (i - 10)) if i < 20 else 0.0
    ts = list(range(0, 40 * 33, 33))
    vis = lambda i: rod(100, 100 + 120 * depth(i)) if depth(i) > 0.02 else np.zeros((H, W), bool)
    truth = [lambda t: vis(t // 33), lambda t: region(240)]
    objs = [{"name": "c2_penis", "part": "penis", "who": "c2", "shaft": True, "mask": truth[0](0), "fixes": []},
            {"name": "c1_anus", "part": "anus", "who": "c1", "mask": truth[1](0), "fixes": []}]
    rows = [(t, v["value"], v["channels"], v["confidence"]) for t, v, _ in sm._track_painted(FakePred(truth), lambda img: img, list, [(t, t) for t in ts], objs, {"chunk_frames": 16}, H, W, FakeTorch, "cpu")]
    gone = [i for i, r in enumerate(rows) if r[2]["sem_c2_penis_mL"] is None]
    rec = cli.mask_inside(rows, 30, xray=True)["records"]["c2_penis"]
    col = lambda k: [r[2][f"sem_c2_penis_{k}"] for r in rows]
    assert gone and gone[-1] == 39
    assert [col("in")[i] for i in gone] == [0.0] * len(gone) and [col("len")[i] for i in gone] == [1.0] * len(gone)
    assert [col("why")[i] for i in gone] == [shaft.WHY["out"]] * len(gone) and rec["out"] == round(len(gone) / 40, 3) and "inside" not in rec
    assert col("in")[5] == pytest.approx(1, abs=0.05)


def test_an_xray_knot_reads_the_length_outside():
    """Knot states in an X-ray read the outside length (full - visible): deep frames (the mask nearly the full length) are knot in."""
    n = 30
    vis = 0.5 + 0.5 * np.sin(np.linspace(0, 3 * np.pi, n)) ** 2   # visible (inside) share
    cols = {"mL": 0.6 * vis, "w": np.full(n, 0.1), "holes": np.zeros(n), "gap": np.zeros(n), "edge": np.zeros(n), "dp": np.full(n, np.nan),
            "mconf": np.full(n, 0.95), "ka": np.where(vis > 0.9, 0.4 * 6 / (6 * vis), np.nan), "kh": np.where(vis > 0.9, 0.05, np.nan)}
    ch, rec = shaft.mask_scene(cols, 30, knot=True, xray=True)
    assert rec["knot"]["at_w"] == pytest.approx(2.4, abs=0.2)
    deep, shallow = vis > 0.95, vis < 0.52   # outside: under 0.3 widths | over 2.9 (the knot at 2.4 +- 0.3)
    assert (ch["knot"][deep] == 1).all() and (ch["knot"][shallow] == 0).all()
    ch0, _ = shaft.mask_scene(cols, 30, knot=True)   # read as a plain shot: the opposite
    assert (ch0["knot"][deep] == 0).all()


def test_xray_scene_is_per_shot():
    ts = np.arange(0, 3000, 33)
    assert cli._xray_scene([[0, 3000]], ts) and not cli._xray_scene(None, ts) and not cli._xray_scene([], ts)
    assert not cli._xray_scene([[2500, 9000]], ts) and cli._xray_scene([[0, 1000], [1000, 2000]], ts)
