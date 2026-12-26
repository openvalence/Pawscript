"""v4.53 (paw-yx6q): what the owner erased from a group stays out: no points seeded there, and the shaft pass's SAM mask
never takes it in (vNEXT: on any frame, moved with the group). CPU only (a fake runner, a stand-in SAM mask)."""
import numpy as np

from pawtrack import cli, partlabel, shaft
from pawtrack import points as C
from test_user_groups import FRAMES, P, SQ, WHOLE, static_run


def test_parse_groups_keeps_erased_and_skips_bad_outlines():
    g = cli.parse_groups([{"name": "tail", "poly": SQ(.1, .1, .5, .5), "erased": [SQ(.2, .2, .3, .3), [[0, 0], [1, 1]], "x"]},
                          {"name": "hips", "poly": SQ(.1, .1, .5, .5), "erased": "nope"},
                          {"name": "head", "poly": SQ(.1, .1, .5, .5)}])
    assert g[0]["erased"] == [SQ(.2, .2, .3, .3)]
    assert "erased" not in g[1] and "erased" not in g[2]
    m = partlabel.erased_mask(g[0], 100, 100)
    assert m[25, 25] and not m[10, 10] and partlabel.erased_mask(g[2], 100, 100) is None


def test_no_point_is_seeded_in_an_erased_hole(monkeypatch):
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: False)
    hole = (0.35, 0.35, 0.65, 0.65)   # the middle of the group, erased (the outline the app sends has no hole)
    groups = cli.parse_groups([{"name": "tail", "poly": SQ(.1, .1, .9, .9), "t_ms": 1000, "erased": [SQ(*hole)]}])
    out = list(C.wrap(static_run, WHOLE, FRAMES, P | {"groups": groups}, lambda vp, cf: 1.0, None, work_wh=(160, 120)))
    pts = [q for q in out[0][2]["pts"] if len(q) == 6 and q[5] == 4]
    assert len(pts) >= 8
    inn = [q for q in pts if hole[0] + 0.02 < q[0] < hole[2] - 0.02 and hole[1] + 0.02 < q[1] < hole[3] - 0.02]
    assert not inn, f"{len(inn)} points seeded inside the erased hole"
    plain = list(C.wrap(static_run, WHOLE, FRAMES, P | {"groups": cli.parse_groups([{"name": "tail", "poly": SQ(.1, .1, .9, .9), "t_ms": 1000}])},
                        lambda vp, cf: 1.0, None, work_wh=(160, 120)))
    assert any(hole[0] < q[0] < hole[2] and hole[1] < q[1] < hole[3] for q in plain[0][2]["pts"] if len(q) == 6), "without it the hole is seeded"


def test_the_erased_area_stays_out_of_the_shaft_mask_and_follows_the_group():
    """paw-jyf9 (vNEXT: the mask measure): SAM takes in everything similar (the whole frame); what the owner erased on the
    painted frame (frame 3) is cut from the measured mask on every frame, carried by the group's tracked members (they move
    6 px a frame); the rest of the mask is kept."""
    W, H, n = 240, 120, 10
    X = np.full((n, 5, 2), np.nan)
    X[:, :, 0], X[:, :, 1] = np.linspace(60, 140, 5)[None] + 6 * np.arange(n)[:, None], 60.0
    pts = [[[x / W, y / H, 1, 0, 0, 4] for x, y in X[k]] for k in range(n)]
    er = np.zeros((H, W), bool)
    er[50:70, 90:110] = True   # on frame 3: between two members
    g = {"name": "c1_penis", "id": 4, "who": "c1", "part": "penis", "t_ms": 3 * 40.0,
         "erased": [[[90 / W, 50 / H], [110 / W, 50 / H], [110 / W, 70 / H], [90 / W, 70 / H]]]}
    mr = shaft.MaskRun(np.arange(n) * 40.0, g, [g], (W, H), pts)
    for k in range(n):
        _, z = mr.add(k * 40.0, [np.ones((H, W), bool)], [0.9])
        moved = np.roll(er, 6 * (k - 3), 1)
        assert z[moved].sum() <= 0.05 * moved.sum(), f"frame {k}: the erased area, moved with the group, stays out"
        assert z[np.roll(er, 6 * (k - 3) + 30, 1)].all(), f"frame {k}: the rest of the mask is kept"
    plain = shaft.MaskRun(np.arange(n) * 40.0, {**g, "erased": []}, [g], (W, H), pts)
    assert plain.add(120.0, [np.ones((H, W), bool)], [0.9])[1].all(), "without an erase: SAM's whole mask"
