"""v4.54 (paw-njnf): the knot is a section of the penis group, not a group of its own: its points are the penis' points inside
the section (same id: one fit, one re-placement), and the section's center comes out as sem_<who>_knot_* like an old knot
group's. CPU only (a fake runner)."""
import numpy as np

from pawtrack import cli, partlabel
from pawtrack import points as C
from test_user_groups import FRAMES, P, SQ, WHOLE, static_run

PEN, KNOT = (0.3, 0.3, 0.7, 0.6), (0.3, 0.3, 0.42, 0.6)   # the knot section: the penis' base end


def run(groups):
    return list(C.wrap(static_run, WHOLE, FRAMES, P | {"groups": cli.parse_groups(groups)}, lambda vp, cf: 1.0, None, work_wh=(160, 120)))


def test_parse_groups_keeps_a_section_on_a_pinned_group_only():
    g = cli.parse_groups([{"name": "x", "who": "c2", "part": "penis", "poly": SQ(*PEN), "knot": [SQ(*KNOT), "bad"]},
                          {"name": "body", "poly": SQ(0, 0, 1, 1), "pinned": False, "knot": [SQ(*KNOT)]}])
    assert g[0]["knot"] == [SQ(*KNOT)] and "knot" not in g[1]


def test_the_section_is_a_labeled_subset_of_the_penis_points(monkeypatch):
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: False)
    pen = {"name": "p", "who": "c2", "part": "penis", "poly": SQ(*PEN), "t_ms": 1000}
    out = run([pen | {"knot": [SQ(*KNOT)]}])
    pts = out[0][2]["pts"]
    gid = 4
    mem = [q for q in pts if len(q) == 6 and q[5] == gid]
    assert len(mem) >= 8 and not any(len(q) == 6 and q[5] not in (gid,) for q in pts), "no group of its own: every pinned point is the penis'"
    ch = out[0][1]["channels"]
    inside = [q for q in mem if KNOT[0] - 0.01 <= q[0] <= KNOT[2] + 0.01]
    assert inside and ch["sem_c2_knot_x"] is not None
    assert abs(ch["sem_c2_knot_x"] - np.mean([q[0] for q in inside])) < 0.03, "the section's center"
    assert ch["sem_c2_knot_x"] < ch["sem_c2_penis_x"], "at the base end, left of the penis' center"
    assert ch["sem_c2_knot_n"] == len(inside) / len(pts)
    # absent: no knot channels, and everything else exactly as without the field
    plain = run([pen])
    assert not any("knot" in k for k in plain[0][1]["channels"])
    assert [r[2]["pts"] for r in plain] == [r[2]["pts"] for r in out]
    same = {k: v for k, v in out[0][1]["channels"].items() if "knot" not in k}
    assert same == plain[0][1]["channels"]


def test_an_old_separate_knot_group_keeps_working(monkeypatch):
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: False)
    out = run([{"name": "p", "who": "c2", "part": "penis", "poly": SQ(0.42, 0.3, 0.7, 0.6), "t_ms": 1000},
               {"name": "k", "who": "c2", "part": "knot", "poly": SQ(*KNOT), "t_ms": 1000}])
    ch = out[0][1]["channels"]
    assert ch["sem_c2_knot_x"] is not None and ch["sem_c2_penis_x"] is not None
    assert {q[5] for q in out[0][2]["pts"] if len(q) == 6} == {4, 5}, "two groups, as before"


def test_a_repeat_penis_section_is_that_repeats_knot(monkeypatch):
    """paw-h09vt: two knotted penises of one character (c2_penis, c2_penis2): each section gets channels of its own
    (sem_c2_knot_*, sem_c2_knot2_*), the stem carrying the penis' repeat digits as the app's names do; before, the second was
    skipped (the stem already used): no channels, no hold."""
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: False)
    pen2, knot2 = (0.3, 0.65, 0.7, 0.95), (0.58, 0.65, 0.7, 0.95)   # a second penis below the first, its knot at the right end
    out = run([{"name": "a", "who": "c2", "part": "penis", "poly": SQ(*PEN), "t_ms": 1000, "knot": [SQ(*KNOT)]},
               {"name": "b", "who": "c2", "part": "penis", "poly": SQ(*pen2), "t_ms": 1000, "knot": [SQ(*knot2)]}])
    ch = out[0][1]["channels"]
    assert ch["sem_c2_knot_x"] is not None and ch["sem_c2_knot2_x"] is not None
    assert ch["sem_c2_knot_x"] < 0.45 < ch["sem_c2_knot2_x"], "each section's own center"
    assert ch["sem_c2_knot2_y"] > 0.65 > ch["sem_c2_knot_y"]
    gs = cli.parse_groups([{"name": "c2_penis", "who": "c2", "part": "penis", "poly": SQ(*PEN), "knot": [SQ(*KNOT)]},
                           {"name": "c2_penis", "who": "c2", "part": "penis", "poly": SQ(*pen2), "knot": [SQ(*knot2)]}])
    seed = np.array([[0.35, 0.45], [0.65, 0.8]])
    assert [k[0] for k in C.knot_members(gs, seed, np.array([gs[0]["id"], gs[1]["id"]]), 16 / 9)] == ["c2_knot", "c2_knot2"]


def test_the_knot_section_is_the_mask_passes_base_end_hint():
    """paw-adxi's hint (an own knot group told the shaft pass where its base is; the section does the same), lost when run_scene
    went (paw-o23z) and the mask pass took only a knot GROUP (paw-b52d): back on MaskRun, from the section's members."""
    from pawtrack import shaft
    n, (W, H) = 4, (320, 180)
    ts = np.arange(n) * 40.0
    rod = np.zeros((H, W), bool)
    rod[82:98, 40:260] = True
    pts = [[[x / W, 90 / H, 1, 0, 0, 1] for x in range(50, 260, 15)] for _ in range(n)]

    def base_x(knot):   # the knot drawn at the rod's right end: that end is the base
        g = {"name": "y1_penis", "id": 1, "who": "y1", "part": "penis", "t_ms": 0.0, "poly": SQ(40 / W, 82 / H, 260 / W, 98 / H),
             **({"knot": [SQ(215 / W, 78 / H, 255 / W, 102 / H)]} if knot else {})}
        mr = shaft.MaskRun(ts, g, [g], (W, H), pts)
        for k in range(n):
            mr.add(ts[k], [rod], [1.0])
        return np.nanmedian(mr.finish()["channels"]["bx"])   # 0..1 of the frame width
    assert base_x(True) > 0.6, "the base end is the knot's"
    assert base_x(False) < 0.4, "without the section: the default end (this rod's other one)"
