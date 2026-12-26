"""pixel_pass (the Experiments tab, paw-25np) on the synthetic clip: a blob bobbing at mv.FREQ, a cut at mv.CUT_FRAME."""
import numpy as np
import pytest

import make_video as mv
from pawtrack.cli import cmd_pixel_pass


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("v") / "synthetic.mp4"))


def test_period_turns_cut(video):
    ev = []
    r = cmd_pixel_pass({"video": video, "params": {"px_grid": 3}}, ev.append)
    n = len(r["t"])
    assert n == mv.N and len(r["diff_mean"]) == n and len(r["cadence"]) == n and len(r["cells"]) == 9 * n
    assert any(e["type"] == "progress" for e in ev)
    assert len(r["cuts"]) == 1 and abs(r["cuts"][0] - mv.CUT_FRAME * 1000 / mv.FPS) <= 40
    true_ms = 1000 / mv.FREQ
    for s in r["scenes"]:
        assert abs(s["period_ms"] - true_ms) <= 0.05 * true_ms
    gaps = np.diff(r["turns"])
    assert len(r["turns"]) >= 12 and np.all(np.abs(gaps - true_ms / 2) <= 0.15 * true_ms)
    # the override wins over the detected period
    r2 = cmd_pixel_pass({"video": video, "start_ms": 0, "end_ms": 4900, "params": {"px_period_ms": 2000}}, lambda e: None)
    assert r2["scenes"][0]["period_frames"] == round(2000 * r2["fps"] / 1000)


def test_style_change_finds_a_switch():
    """A steady 1 Hz stroke in the top-left cell switching to a 3 Hz stroke in the bottom-right one at 10 s: one style change there."""
    from pawtrack.style import style_change
    fps, n = 30, 600
    t = np.arange(n) * 1000 / fps
    cells = np.full((n, 9), 0.5)
    first = t < 10000
    cells[first, 0] += 5 + 4 * np.sin(2 * np.pi * 1.0 * t[first] / 1000)
    cells[~first, 8] += 12 + 10 * np.sin(2 * np.pi * 3.0 * t[~first] / 1000)
    script = [{"at": int(a), "pos": int(50 + 40 * np.sin(2 * np.pi * (1.0 if a < 10000 else 3.0) * a / 1000))} for a in t[::2]]
    r = style_change(t, cells, half=3.0, script=script)
    assert r["peaks"] and min(abs(np.array(r["peaks"]) - 10000)) <= 1000
    rc = style_change(t, cells, half=3.0, with_cells=True)   # the shares (opt-in) see the move from one cell to another too
    assert rc["peaks"] and min(abs(np.array(rc["peaks"]) - 10000)) <= 1000
    assert len(r["script_novelty"]) == len(r["t"]) and abs(r["t"][int(np.argmax(r["script_novelty"]))] - 10000) <= 1500
    assert all(abs(x - 10000) > 1000 for x in style_change(t, cells, half=3.0, cuts_ms=[10000])["peaks"]), "a peak at a cut is the scene pass's"
