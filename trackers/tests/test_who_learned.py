"""paw-yiim: the learned Bottom / Top (bodies.fit_who, bodies.name_learned) as partlabel.assign_bodies / assign_who use it. Synthetic
layouts and features on a 160 x 90 grid; no models, no GPU, no pictures."""
import json

import numpy as np

from pawtrack import bodies, partlabel, seeder
from test_bodies import ASP, P, box, groups_of, two_chars

GRID, D = (9, 16), 8
F = np.zeros((GRID[0] * GRID[1], D), np.float32)
F.reshape(GRID[0], GRID[1], D)[:, :8, 0] = 1   # left half of the picture: feature 0
F.reshape(GRID[0], GRID[1], D)[:, 8:, 1] = 1   # right half: feature 1
FX = (F, GRID)
N = D + 4 * len(seeder.PARTS) + 10


def ridge(left, right):
    w = np.zeros(N, np.float32)
    w[0], w[1] = left, right
    return w.tolist()


def test_two_bodies_the_higher_mean_is_top_and_overrides_the_left_head_rule():
    gs, rec = partlabel.assign_bodies(groups_of(two_chars()), ASP, None, FX, None, sam=False, who_model=ridge(1, -1))
    assert rec["by"] == "learned" and rec["bodies"] == 2
    left = [g for g in gs if g["part"] in ("head", "torso") and g["poly"][0][0] < 0.5]
    right = [g for g in gs if g["part"] in ("head", "torso") and g["poly"][0][0] > 0.5]
    assert {g["who"] for g in left} == {"c2"} and {g["who"] for g in right} == {"c1"}, "the left body scores higher: Top"
    assert all(g["who_by"] == "learned" and g["who_conf"] == bodies.LEARNED_CONF and g["name"].startswith(g["who"]) for g in gs)
    gs, _ = partlabel.assign_bodies(groups_of(two_chars()), ASP, None, FX, None, sam=False, who_model=ridge(-1, -2))
    assert {g["who"] for g in gs} == {"c1"}, "no body with a positive mean: one character"


def test_one_body_is_named_per_part():
    ps = [P("head", box(10, 10, 25, 25)), P("torso", box(10, 30, 40, 50)), P("penis", box(100, 38, 120, 44))]
    gs, rec = partlabel.assign_bodies(groups_of(ps), ASP, None, FX, None, sam=False, who_model=ridge(-1, 1))
    assert rec["by"] == "learned" and [g["who"] for g in gs] == ["c1", "c1", "c2"]


def test_without_a_model_or_with_another_features_model_the_rule_stays():
    ps = [P("head", box(10, 10, 25, 25)), P("torso", box(10, 30, 40, 50)), P("penis", box(100, 38, 120, 44))]
    for wm in (None, ridge(-1, 1)[:-1]):   # an older head.json (no `who`), and weights of another feature size
        gs, rec = partlabel.assign_bodies(groups_of(ps), ASP, None, FX, None, sam=False, who_model=wm)
        assert rec["by"] == "solo" and {g["who"] for g in gs} == {"c1"}
    gs, rec = partlabel.assign_bodies(groups_of(two_chars()), ASP, None, FX, None, sam=False)
    assert rec["by"] == "left"


def test_the_owners_named_blob_still_wins_over_the_model():
    ps = two_chars()
    right_head = max((i for i, p in enumerate(ps) if p["part"] == "head"), key=lambda i: ps[i]["mask"].nonzero()[1].mean())
    gs, rec = partlabel.assign_bodies(groups_of(ps), ASP, None, FX, None, whos={right_head: "c2"}, sam=False, who_model=ridge(1, -1))
    assert rec["by"] == "given" and gs[right_head]["who"] == "c2"


def test_the_old_split_is_named_by_the_model_too():
    three = groups_of(two_chars() + [P("head", box(70, 70, 80, 80))])
    assert partlabel.assign_bodies(three, ASP, None, FX, None, sam=False, who_model=ridge(1, -1))[0] is None
    gs = partlabel.assign_who(three, (), ASP, feats=FX, who_model=ridge(1, -1))
    assert all(g["who_by"] == "learned" and g["name"].startswith(g["who"]) for g in gs)
    assert all("who_by" not in g for g in partlabel.assign_who(three, (), ASP, feats=FX))


def test_fit_who_learns_top_from_the_painted_groups_and_survives_json():
    frames, feats = [], {}
    for k in range(4):
        frames.append({"key": f"s{k}", "t": 0, "groups": [{"part": "head", "who": "c2", "mask": box(10, 10, 30, 30)},
                                                           {"part": "head", "who": "c1", "mask": box(120, 10, 140, 30)},
                                                           {"part": "hips", "who": "c1", "mask": box(100, 40, 130, 60)},
                                                           {"part": "tail", "mask": box(60, 60, 70, 80)}]})
        feats[(f"s{k}", 0)] = FX
    w = bodies.fit_who(frames, feats)
    assert isinstance(w, list) and len(w) == N
    w2 = json.loads(json.dumps({"who": w}))["who"]   # head.json
    s = bodies.who_rows([{"part": "head", "mask": box(10, 10, 30, 30)}, {"part": "head", "mask": box(120, 10, 140, 30)}], FX) @ np.asarray(w2, np.float32)
    assert s[0] > 0 > s[1]
    assert bodies.fit_who([{"key": "a", "t": 0, "groups": [{"part": "tail", "mask": box(1, 1, 5, 5)}]}], {("a", 0): FX}) is None


def test_decide_keeps_the_capacities():
    assert bodies.decide(["penis", "penis", "hips"], [-1, -2, -3]) == ["c1", "c1", "c1"]
    assert bodies.decide(["penis", "penis", "hips"], [-1, -2, 3]) == ["c2", "c1", "c2"]
    assert bodies.decide(["penis", "penis", "hips"], [2, 1, -3]) == ["c2", "c1", "c1"]
