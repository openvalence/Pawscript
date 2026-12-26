"""Taxonomy v3 in the seeder's labels: every owner's secondary (seeder.INNER) is a label of its own class, may reach outside its owner,
and is the same class as a stand-alone group of it; a v3 dataset reads an older project's retired parts by their v3 names (hips and torso
both torso: their union), an older dataset reads them as they are. Generated files only."""
import json

from pawtrack import seeder

from test_seeder import box_mask, rle, write_proj
from test_seeder_images import grp, label, make_image


def test_a_secondary_is_a_label_of_its_class_and_may_reach_outside_its_owner(tmp_path):
    labels = tmp_path / "labels"
    labels.mkdir()
    im = make_image(tmp_path / "a.png")
    head = grp("c1_head", (.1, .1, .3, .4), tongue=rle(box_mask(.25, .3, .45, .35)))   # the tongue reaches far outside the head
    torso = grp("c1_torso", (.3, .3, .6, .9), stomachbulge=rle(box_mask(.4, .5, .5, .6)))
    lone = grp("c2_knot", (.7, .5, .75, .6))                                            # a stand-alone knot (the shaft inside)
    label(labels, "iaaaaaaaaaaaaaa", im, [head, torso, lone])
    f = seeder.image_labels(str(labels))[0][0]
    parts = {g["part"]: g for g in f["groups"]}
    assert sorted(parts) == ["head", "knot", "stomachbulge", "tongue", "torso"]
    assert parts["tongue"]["mask"][int(.32 * 180), int(.4 * 320)], "outside the head: kept, never clipped to the owner"
    assert parts["tongue"]["who"] == "c1" and parts["knot"]["who"] == "c2"
    assert set(seeder.INNER.values()) <= set(seeder.PARTS) and not seeder.SKIP_SECTIONS


def test_a_v3_dataset_reads_an_older_project_by_the_v3_names(tmp_path):
    def G(name, box):
        who, part = name.split("_")[:2]
        return {"name": name, "who": who, "part": part, "poly": [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], "t_ms": 1000, "source": "user", "mask": rle(box_mask(*box))}
    p = write_proj(tmp_path / "old.pawproj", [G("c1_hips", (.3, .5, .6, .7)), G("c1_torso", (.3, .2, .6, .5)), G("c1_thighs_l", (.3, .7, .4, .9))])
    old = [g["part"] for g in seeder.project_labels(p)[0][0]["groups"]]
    v3 = [g["part"] for g in seeder.project_labels(p, 3)[0][0]["groups"]]
    assert old == ["hips", "torso", "thighs"] and v3 == ["torso", "torso", "thigh"]
    d = json.loads((tmp_path / "old.pawproj").read_text("utf-8"))
    d["taxonomy"] = 3
    (tmp_path / "old.pawproj").write_text(json.dumps(d), encoding="utf-8")
    assert [g["part"] for g in seeder.project_labels(p, 3)[0][0]["groups"]] == ["hips", "torso", "thighs"], "a v3 file is read as it is"
