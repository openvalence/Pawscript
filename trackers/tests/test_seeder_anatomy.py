"""Suggestions respect the body (owner report 2026-11-21, pawtrack/anatomy.py): a secondary is offered only as a section of an owner of its
character, and a name fits the regions of its character it touches. Synthetic masks only."""
import copy

import numpy as np

from pawtrack import anatomy, autoname, partlabel, tidy

W, H = 120, 60


def box(x0, y0, x1, y1):
    m = np.zeros((H, W), bool)
    m[y0:y1, x0:x1] = True
    return m


def arm(who_mid="c1", alt=None):
    """A shoulder (painted, c1, L) and a hand (suggested, c1), and the region between them (suggested, `who_mid`) with heat `alt`."""
    painted = [{"part": "shoulder", "who": "c1", "side": "l", "mask": box(10, 20, 40, 40)}]
    groups = [{"name": "c1_hand_l", "part": "hand", "who": "c1", "side": "l", "score": 0.9, "_mask": box(80, 20, 100, 40), "alt": {"hand": 0.8}},
              {"name": f"{who_mid}_calf_l", "part": "calf", "who": who_mid, "side": "l", "score": 0.7, "_mask": box(41, 22, 79, 38),
               "alt": alt or {"calf": 0.5, "forearm": 0.45, "hand": 0.05, "thigh": 0.1}}]
    return groups, painted


def test_the_chain_fits_parent_child_and_torso_neighbors_with_missing_parts_skipped():
    assert anatomy.fits("forearm", "shoulder") and anatomy.fits("hand", "forearm") and anatomy.fits("calf", "thigh")
    assert anatomy.fits("thigh", "balls") and anatomy.fits("tail", "thigh") and anatomy.fits("neck", "shoulder"), "parts on the torso sit side by side"
    assert not anatomy.fits("calf", "shoulder") and not anatomy.fits("calf", "hand") and not anatomy.fits("head", "thigh")
    assert anatomy.fits("hand", "torso") and anatomy.fits("hips", "foot"), "the trunk every part rests on"
    assert anatomy.fits("hand", "shoulder") and anatomy.fits("foot", "thigh"), "a part hidden between them is skipped"
    assert anatomy.fits("thighs", "shin") and anatomy.fits("knot", "torso") and anatomy.fits("tentacle", "head"), "retired names, secondaries, parts off the chain"
    assert anatomy.factor("forearm", ["shoulder", "hand"]) == anatomy.COMPLETES
    assert anatomy.factor("calf", ["shoulder", "hand"]) == 1 / anatomy.MISFIT, "once, however many"


def test_a_region_between_a_shoulder_and_a_hand_is_a_forearm_on_that_side_even_when_the_raw_score_prefers_calf():
    groups, painted = arm()
    keep = copy.deepcopy(painted)
    out = anatomy.name_regions(groups, painted)
    assert [(g["name"], g["part"], g["side"]) for g in out] == [("c1_hand_l", "hand", "l"), ("c1_forearm_l", "forearm", "l")]
    painted[0]["side"] = "r"
    assert anatomy.name_regions(groups, painted)[1]["name"] == "c1_forearm_r", "the side of the shoulder it continues"
    assert all((a["part"], a["who"]) == (b["part"], b["who"]) and (a["mask"] == b["mask"]).all() for a, b in zip(painted, keep))


def test_another_characters_limbs_pull_nothing_and_a_clearly_dominant_score_still_wins():
    groups, painted = arm(who_mid="c2")
    assert anatomy.name_regions(groups, painted)[1]["name"] == "c2_calf_l", "touching another character says nothing"
    groups, painted = arm(alt={"calf": 0.9, "forearm": 0.03})
    assert anatomy.name_regions(groups, painted)[1]["part"] == "calf", "a prior, not a ban"
    groups, painted = arm(alt={"calf": 0.5, "torso": 0.4, "hips": 0.4})
    assert anatomy.name_regions(groups, painted)[1]["part"] == "calf", "the torso, which fits anything, is never the escape"


def test_finish_renames_by_adjacency_and_a_secondary_rides_on_its_owner_or_goes():
    groups, painted = arm()
    groups += [{"name": "c1_penis", "part": "penis", "who": "c1", "side": None, "score": 0.9, "_mask": box(10, 45, 40, 55)},
               {"name": "c1_knot", "part": "knot", "who": "c1", "side": None, "score": 0.8, "_mask": box(30, 44, 50, 56)},
               {"name": "c2_stomachbulge", "part": "stomachbulge", "who": "c2", "side": None, "score": 0.8, "_mask": box(100, 2, 118, 12)}]
    out = tidy.finish(groups, W / H, 0.0, partlabel.mask_poly, painted)
    by = {g["name"]: g for g in out}
    assert set(by) == {"c1_hand_l", "c1_forearm_l", "c1_penis"}, "the knot is the penis' section; the zone with no torso is dropped"
    assert by["c1_penis"]["section"]["part"] == "knot" and "alt" not in by["c1_penis"]
    sec = partlabel.poly_mask(by["c1_penis"]["section"]["poly"], W, H)
    assert sec[50, 35] and not sec[50, 45], "clipped to the penis"


def test_attach_prefers_a_painted_owner_and_only_the_tongue_reaches_outside():
    painted = [{"part": "penis", "who": "c1", "mask": box(10, 10, 40, 20)}, {"part": "head", "who": "c2", "mask": box(60, 10, 80, 30)}]
    items = [{"part": "penis", "who": "c1", "score": 0.5, "mask": box(10, 10, 40, 20)}, {"part": "knot", "who": "c1", "score": 0.8, "mask": box(30, 8, 50, 22)},
             {"part": "tongue", "who": "c2", "score": 0.7, "mask": box(70, 28, 76, 45)}, {"part": "tongue", "who": "c1", "score": 0.7, "mask": box(90, 40, 100, 50)}]
    out = anatomy.attach(items, painted)
    assert [(r["part"], r.get("on")) for r in out] == [("penis", None), ("knot", "c1_penis"), ("tongue", "c2_head")]
    assert out[1]["mask"].sum() == box(30, 10, 40, 20).sum() and out[2]["mask"].sum() == box(70, 28, 76, 45).sum()


class _Fixed:
    """A part model answering fixed probabilities (the namer's decode is what is tested)."""

    def __init__(self, classes, P):
        self.classes, self.P = classes, np.asarray(P, float)

    def proba(self, X):
        return self.P.copy()


def test_the_namer_uses_the_chain_never_changes_an_owner_name_and_offers_a_secondary_only_inside_its_owner():
    parts = ["shoulder", "forearm", "hand", "calf", "penis", "knot"]
    masks = [box(10, 20, 40, 40), box(80, 20, 100, 40), box(41, 22, 79, 38), box(10, 45, 40, 55), box(90, 45, 110, 55)]
    P = [[.9, 0, 0, .1, 0, 0], [0, 0, .9, .1, 0, 0], [0, .45, .05, .5, 0, 0], [0, 0, 0, 0, .9, .1], [0, 0, 0, 0, .4, .6]]
    nm = autoname.Namer(_Fixed(parts, P))
    F = np.random.default_rng(0).normal(0, 1, (6 * 12, 8)).astype(np.float32)
    named, whos, sides = {0: "shoulder", 1: "hand", 3: "penis"}, {0: "c1", 1: "c1", 3: "c1"}, {0: "l", 1: "l"}
    out = nm.propose(F, (6, 12), masks, W / H, None, dict(named), dict(whos), sides=sides)
    assert out[2]["part"][0]["part"] == "forearm" and out[2]["side"] == "l", out[2]
    assert [out[i]["part"][0]["part"] for i in named] == list(named.values()), "the owner's names are never changed"
    assert out[4]["part"][0]["part"] == "penis", "a knot only inside a penis"
    masks[4] = box(20, 46, 30, 54)
    assert nm.propose(F, (6, 12), masks, W / H, None, dict(named), dict(whos), sides=sides)[4]["part"][0]["part"] == "knot"
