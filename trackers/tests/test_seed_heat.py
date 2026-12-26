"""vNEXT seed_heat (the painter's live heat): the head's heat per part it answers for and the tagger's CAM per tag it used, as small
patch grids. The tagger, the GPU and the head are stand-ins (no model): only the command's shape and encoding are checked."""
import types

import numpy as np

from pawtrack import cli, partlabel, seeder


def test_seed_heat_answers_parts_and_tags_as_patch_grids(monkeypatch, tmp_path):
    import torch
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: True)
    monkeypatch.setattr(seeder, "read_image", lambda p, w=None: np.zeros((90, 160, 3), np.uint8))
    cam = np.zeros((3, 4), np.float32)
    cam[1, 2] = 1.0

    def regions(bgr, box, probs, heat, labels, vocab, feats=None):
        heat["torso"] = cam
        feats.append((np.zeros((12, 8), np.float16), (3, 4)))
        return {"torso": cam > 0.5}, {"torso": {"score": 0.73}}
    monkeypatch.setattr(partlabel, "sem_regions", regions)
    use = np.array([p == "torso" for p in seeder.PARTS])
    hm = np.zeros((3, 4, len(seeder.PARTS)), np.float32)
    hm[0, 0, seeder.PI["torso"]] = 0.8
    head = types.SimpleNamespace(use=use, features={"source": "hydra"}, heat=lambda f, g: hm, info={"frames": 9})
    monkeypatch.setattr(seeder.Head, "load", staticmethod(lambda d: head))
    monkeypatch.setattr(seeder, "usable_head", lambda h, prefer="auto": (h, None))
    monkeypatch.setattr(cli, "seeder_record", lambda h, prefer="auto", why=None: {"frames": 9})
    r = cli.cmd_seed_heat({"image": "x.png", "seed": {"dir": str(tmp_path)}}, lambda e: None)
    assert r["heat"]["tags"]["torso"] == {"w": 4, "h": 3, "map": [0] * 6 + [255] + [0] * 5, "p": 0.73}
    t = r["heat"]["parts"]["torso"]
    assert (t["w"], t["h"], t["map"][0], t["score"]) == (4, 3, 204, 0.8) and set(r["heat"]["parts"]) == {"torso"}
    assert r["seeder"] == {"frames": 9} and isinstance(r["ms"], int)
    monkeypatch.setattr(seeder.Head, "load", staticmethod(lambda d: None))
    monkeypatch.setattr(seeder, "usable_head", lambda h, prefer="auto": (None, None))
    assert cli.cmd_seed_heat({"image": "x.png"}, lambda e: None)["heat"]["parts"] == {}, "no head: the tagger's heat only"
