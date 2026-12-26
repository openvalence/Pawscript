"""Models: without PAWTRACK_MODELS the suite reads the main checkout's trackers/ folder (paw-cdot), so a git worktree finds
the same checkpoints as the live repo instead of downloading them again (dev/remote/sidecar.mjs does the same).

Every test starts with the optional taggerine pack 'not installed' (pawtrack/taggerine.py WEIGHTS pointing nowhere), so a developer machine
that has the 5 GB pack and a GPU still runs the seeder tests on the built-in Hydra source. Tests that need the pack patch it back.

Every test ends with this process's VRAM as a fresh sidecar has it: an in-process job's residents, needs and CUDA cap
otherwise outlive it, and the next test that loads a model directly runs under that cap or beside those residents."""
import os
import subprocess
import sys
from pathlib import Path

import pytest

if not os.environ.get("PAWTRACK_MODELS"):  # must run before pawtrack is imported: MODELS_DIR is read once
    try:
        common = subprocess.run(["git", "-C", str(Path(__file__).resolve().parents[1]), "rev-parse", "--path-format=absolute",
                                 "--git-common-dir"], capture_output=True, text=True, check=True).stdout.strip()
        os.environ["PAWTRACK_MODELS"] = str(Path(common).parent / "trackers")
    except (OSError, subprocess.CalledProcessError):
        pass
# paw-dp1yr: the suite runs the models eager (a first torch.compile takes minutes); test_sam2's compile test turns it on itself
os.environ.setdefault("PAWTRACK_COMPILE", "0")

from pawtrack import taggerine, vram  # noqa: E402


@pytest.fixture(autouse=True)
def own_flow_cache(tmp_path, monkeypatch):  # a flow pass keeps its field: never in the models folder's cache
    from pawtrack import flow_cache
    monkeypatch.setattr(flow_cache, "DIR", tmp_path / "flow")


@pytest.fixture(autouse=True)
def patient_score(monkeypatch):  # Train waits BUDGET_S for the score; on a loaded machine (pytest -n) 20 s is not enough and it comes back pending
    from pawtrack import seedscore
    monkeypatch.setattr(seedscore, "BUDGET_S", 600.0)


@pytest.fixture(autouse=True)
def no_taggerine_pack(tmp_path, monkeypatch):
    monkeypatch.setattr(taggerine, "WEIGHTS", tmp_path / "no-pack" / "tagger_proto.safetensors")


@pytest.fixture(autouse=True)
def no_way_up(monkeypatch):  # paw-7v261: a Flow track looks at the video with the picture model where it can; test_way_up.py puts it back
    from pawtrack import way_up
    monkeypatch.setattr(way_up, "judge", lambda *a: None)


@pytest.fixture(autouse=True)
def fresh_vram():  # keep its name sorting before no_taggerine_pack: autouse runs in name order, so it tears down after monkeypatch
    yield
    vram.evict()
    vram.JOB.clear()
    vram.BOOST = 1.0
    torch = sys.modules.get("torch")
    if torch is not None and torch.cuda.is_initialized():
        torch.cuda.set_per_process_memory_fraction(1.0)


def pytest_collection_modifyitems(items):  # the gpu marker says "needs a CUDA GPU": without one (the rig's AMD card, CUDA torch on the CPU) real SAM runs for 15+ min and hangs the suite
    try:
        import torch
        cuda = torch.cuda.is_available()
    except ImportError:
        cuda = False
    if not cuda:
        skip = pytest.mark.skip(reason="gpu-marked: no CUDA device")
        for it in items:
            if "gpu" in it.keywords:
                it.add_marker(skip)
