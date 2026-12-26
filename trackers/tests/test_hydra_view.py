"""hydra_view (the app's "Show what Hydra sees"): partlabel.view over a stand-in tagger and the command's wire form. No model, CPU."""
import json
from types import SimpleNamespace

import numpy as np
import pytest

from pawtrack import cli, describe as D, partlabel as PL, vram

NAMES = ["penis", "balls", "solo", "anal_penetration", "noise"]
PROBS = [0.9, 0.3, 0.8, 0.7, 0.1]   # thresholds: confidence itself (0.5 strong, 0.25 = partlabel.CONF)


def _peak(i, j, shape=(6, 8)):
    y, x = np.mgrid[:shape[0], :shape[1]]
    return (4.0 * np.exp(-((y - i) ** 2 + (x - j) ** 2))).astype(np.float32)


@pytest.fixture
def tagger(monkeypatch):
    torch = pytest.importorskip("torch")
    pytest.importorskip("cv2")
    m = SimpleNamespace(labels=[SimpleNamespace(label=n) for n in NAMES], index={n: i for i, n in enumerate(NAMES)},
                        forward_head=lambda f, v: torch.tensor([PROBS]))
    asked = {}
    monkeypatch.setattr(D, "load", lambda device="cuda", gb=3: asked.setdefault("device", device) and m)
    monkeypatch.setattr(D, "thresholds", lambda m, c: np.full(len(NAMES), c, np.float32))
    monkeypatch.setattr(D, "_features", lambda m, bgr, seqlen: (None, None, (6, 8)))
    cams = {"penis": _peak(2, 3), "balls": _peak(4, 6), "anal_penetration": _peak(1, 1)}
    monkeypatch.setattr(D, "_cams", lambda m, f, v, g, tags: asked.setdefault("cams", sorted(tags)) and {t: cams[t] for t in tags if t in cams})
    return asked


def test_view_lists_what_passes_with_heat_box_and_part(tagger):
    v = PL.view(np.zeros((48, 64, 3), np.uint8), device="cpu")
    assert tagger["device"] == "cpu"
    by = {g["tag"]: g for g in v["tags"]}
    assert list(by) == ["penis", "solo", "anal_penetration", "balls"], "best first; noise under every threshold"
    assert by["penis"]["strong"] and by["penis"]["part"] == "penis" and by["penis"]["box"] is not None
    assert by["balls"]["part"] == "balls" and not by["balls"]["strong"], "a part tag over CONF shows, faint"
    assert by["solo"]["cam"] is None and by["solo"]["box"] is None, "not localizable: no heat"
    assert by["anal_penetration"]["part"] is None and by["anal_penetration"]["cam"].max() == pytest.approx(1.0)
    assert tagger["cams"] == ["anal_penetration", "balls", "penis"], "one CAM pass over the localizable ones"
    assert set(v["parts"]) == {"penis", "balls"}
    p = v["parts"]["penis"]
    assert p["mask"].shape == (6, 8) and p["mask"][2, 3] and p["peak"] == [round(3.5 / 8, 3), round(2.5 / 6, 3)]


def test_view_device_is_the_cpu_without_cuda(monkeypatch):
    monkeypatch.setattr(vram, "_cuda", lambda: None)
    assert PL.view_device() == "cpu"


def test_command_validates_and_sends_small_grids(tagger, monkeypatch, tmp_path):
    assert "hydra_view" in cli.COMMANDS
    with pytest.raises(ValueError):
        cli.COMMANDS["hydra_view"]({"video": "x.mp4"}, lambda e: None)
    monkeypatch.setattr(D, "MODEL_DIR", tmp_path)
    with pytest.raises(RuntimeError, match="Settings > Models"):
        cli.COMMANDS["hydra_view"]({"video": "x.mp4", "t_ms": 5}, lambda e: None)
    (tmp_path / D.WEIGHTS).parent.mkdir(parents=True)
    (tmp_path / D.WEIGHTS).write_bytes(b"")
    import pawtrack.frames
    monkeypatch.setattr(pawtrack.frames, "grab", lambda video, ts, width=None: [np.zeros((48, 64, 3), np.uint8)])
    r = cli.COMMANDS["hydra_view"]({"video": "x.mp4", "t_ms": 1234.4, "device": "cpu"}, lambda e: None)
    json.dumps(r)
    assert r["t_ms"] == 1234 and r["device"] == "cpu" and r["grid"] == [8, 6] and r["frame_wh"] == [64, 48]
    pen = next(g for g in r["tags"] if g["tag"] == "penis")
    assert pen["heat"]["w"] == 8 and len(pen["heat"]["map"]) == 48 and max(pen["heat"]["map"]) == 255
    assert "heat" not in next(g for g in r["tags"] if g["tag"] == "solo")
    part = r["parts"]["penis"]
    assert part["w"] == 8 and sorted(set(part["map"])) == [0, 255] and part["score"] == 0.9 and "label" not in part
