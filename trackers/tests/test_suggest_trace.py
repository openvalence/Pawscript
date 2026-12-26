"""suggest_groups `trace` (the app's "What Suggest sees"): the same groups as without it, plus the heat per part and every blob thrown out
with the step that did it. Tagger, head and SAM faked; no models, no GPU."""
import json

import numpy as np
import pytest

from pawtrack import cli, partlabel, seeder, seedsam, tidy

GH, GW = 18, 32


class Head:
    """penis; a torso hotter than the hand lying under it and than the calf's peak; a second, fainter torso beside a tail; a faint neck."""
    features = seeder.HYDRA
    refs = {}
    use = np.isin(seeder.PARTS, ["penis", "torso", "hand", "neck", "knot", "calf"])

    def heat(self, f, grid):
        h = np.zeros((GH, GW, len(seeder.PARTS)), np.float32)
        h[7:11, 12:17, seeder.PI["penis"]] = 0.95
        h[2:6, 3:9, seeder.PI["torso"]] = 0.9
        h[3:5, 4:7, seeder.PI["hand"]] = 0.7      # wholly under the torso: another part is hotter there
        h[2:6, 6:9, seeder.PI["calf"]] = 0.85     # its peak is the torso's; a fainter rest stands beside it
        h[2:6, 9:13, seeder.PI["calf"]] = 0.62
        h[11, 24, seeder.PI["neck"]] = 1.0        # one hot cell: no spot, and no strong heat on the map
        h[12:15, 26:30, seeder.PI["knot"]] = 0.8  # on no penis
        h[13:16, 3:6, seeder.PI["neck"]] = 0.3    # under the bar
        return h


@pytest.fixture
def faked(monkeypatch):
    def sem(bgr, box, probs, heat_out, labels, vocab, feats=None):
        cam = np.zeros((GH, GW), np.float32)
        cam[14:17, 14:19] = 1.0
        heat_out["tail"] = cam
        feats.append((np.zeros((GH * GW, 8), np.float16), (GH, GW)))
        return {"tail": cam > 0}, {"tail": {"label": "tail", "source": "cam", "score": 0.6, "peak": [16.5 / GW, 15.5 / GH], "cells": 15}}
    monkeypatch.setattr(partlabel, "sem_regions", sem)
    monkeypatch.setattr(partlabel, "sam_ready", lambda: False)


def run(fn):
    return fn(np.zeros((180, 320, 3), np.uint8), shape="cam", head=Head(), head_shape="head", margin=0.0)


def test_the_trace_changes_nothing_and_says_what_went_and_why(faked):
    plain = run(partlabel.suggest)
    groups, tr = run(partlabel.suggest_traced)
    assert groups == plain and len(plain) == 4, [g["name"] for g in plain]
    assert seedsam.DROPS is None and "heat" not in partlabel.LAST
    why = {d["part"]: (d["why"], d["by"]) for d in tr["dropped"]}
    assert why == {"hand": ("hotter", "torso"), "knot": ("owner", "penis"), "calf": ("hotter", "torso")}
    assert all(len(d["poly"]) >= 3 for d in tr["dropped"])
    h = tr["heat"]
    assert set(h) == {"calf", "penis", "torso", "hand", "neck", "knot", "tail"} and tr["bar"] == seeder.THR
    assert h["neck"]["score"] < tr["bar"] < h["penis"]["score"] and (h["tail"]["source"], h["penis"]["source"]) == ("tagger", "seeder")
    assert all(x["map"].max() <= x["score"] + 1e-6 for x in h.values()), "what is drawn is what is held against the bar"
    assert h["tail"]["map"].max() == pytest.approx(0.6), "the tagger's map at its tag's probability"


def test_a_failed_run_stops_recording(monkeypatch):
    monkeypatch.setattr(partlabel, "sem_regions", lambda *a, **k: 1 / 0)
    with pytest.raises(ZeroDivisionError):
        run(partlabel.suggest_traced)
    assert seedsam.DROPS is None


def m(x0, y0, x1, y1):
    a = np.zeros((90, 160), bool)
    a[y0:y1, x0:x1] = True
    return a


def test_every_step_names_its_reason(monkeypatch):
    monkeypatch.setattr(seedsam, "DROPS", [])
    said = lambda: [(d["part"], d["why"], d["by"]) for d in seedsam.DROPS]
    r = lambda part, score, mask: {"part": part, "score": score, "mask": mask, "peak": (0.5, 0.5)}
    seedsam.resolve([r("torso", 0.9, m(10, 10, 50, 50)), r("tail", 0.8, m(10, 10, 50, 50)), r("head", 0.7, m(20, 10, 52, 50))])
    assert said() == [("tail", "same", "torso"), ("head", "overlap", "torso")]
    seedsam.DROPS.clear()
    tidy.drop_overlap([r("torso", 0.9, m(10, 10, 50, 50)), r("tail", 0.8, m(12, 12, 40, 40)), r("head", 0.7, m(100, 10, 102, 12))])
    assert said() == [("tail", "overlap", "torso"), ("head", "tiny", None)]
    seedsam.DROPS.clear()
    g = lambda score, mask: {"name": "c1_head", "who": "c1", "part": "head", "side": None, "score": score, "_mask": mask}
    out = tidy.select([g(0.9, m(10, 10, 40, 40)), g(0.6, m(41, 10, 60, 40)), g(0.6, m(120, 60, 150, 85))])
    assert len(out) == 1 and said() == [("head", "joined", "head"), ("head", "second", "head")]
    seedsam.DROPS.clear()
    partlabel.cards_apply([g(0.9, m(10, 10, 40, 40))], {w: {"absent": ["head"]} for w in ("c1", "c2")})
    assert said() == [("head", "card", None)]
    seedsam.DROPS.clear()
    heat = np.zeros((9, 16, len(seeder.PARTS)), np.float32)
    for x in (1, 6, 11):
        heat[2:5, x:x + 3, seeder.PI["head"]] = 0.7 + x / 100
    seeder.regions(heat, (160, 90))
    assert said() == [("head", "count", None)]
    seedsam.DROPS.clear()
    seeder.regions(heat, (160, 90), box=(0.0, 0.0, 0.5, 1.0))
    assert ("head", "outside", None) in said()


def test_the_command_sends_small_grids_and_only_when_asked(faked, monkeypatch, tmp_path):
    cv2 = pytest.importorskip("cv2")
    torch = pytest.importorskip("torch")
    img = tmp_path / "pic.png"
    cv2.imwrite(str(img), np.zeros((180, 320, 3), np.uint8))
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: True)
    monkeypatch.setattr(cli, "_describe_module", lambda: type("M", (), {"_MODEL": object()}))
    monkeypatch.setattr(seeder.Head, "load", classmethod(lambda cls, d: Head()))
    monkeypatch.setattr(seeder, "usable_head", lambda h, p: (h, None))
    monkeypatch.setattr(cli, "seeder_record", lambda *a: None)
    req = {"image": str(img), "seed": {"dir": "d"}, "params": {"head_shape": "head", "sem_shape": "cam"}}
    assert "trace" not in cli.cmd_suggest_groups(req, lambda e: None)
    r = cli.cmd_suggest_groups({**req, "trace": True}, lambda e: None)
    json.dumps(r)
    p = r["trace"]["heat"]["penis"]
    assert (p["w"], p["h"], len(p["map"])) == (GW, GH, GW * GH) and max(p["map"]) == round(0.95 * 255) and p["source"] == "seeder"
    assert {d["why"] for d in r["trace"]["dropped"]} == {"hotter", "owner"}
