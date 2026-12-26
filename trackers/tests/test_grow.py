"""pawtrack/grow.py (the series a modifier's strength follows when it follows a mask, paw-5q927) on CPU: the stretch on
synthetic shapes, then throb's rendered clip (tests/throb_clip.py: twitches that stretch the penis by size x 7 %) through
run() with a stand-in for SAM; the request is checked by the cli's span job."""
import numpy as np
import pytest

import throb_clip as tc
from pawtrack import grow, throb

T = np.arange(0, 10000, 1000 / 30)


def test_stretch_measures_how_much_bigger_than_lately_and_ignores_slow_drift():
    rng = np.random.default_rng(0)
    n = len(T)
    bump = lambda at, k: np.where((T >= at) & (T < at + 200), k, 0.0)   # 200 ms stretched by k
    grow_ = np.exp(bump(2000, 0.20) + bump(5000, 0.05) + np.linspace(0, 0.3, n))   # + a slow drift
    s = grow.stretch(T, 3000 * grow_ * np.exp(rng.normal(0, 0.005, n)), 110 * grow_ * np.exp(rng.normal(0, 0.003, n)))
    big, small = s[(T >= 2000) & (T < 2200)].mean(), s[(T >= 5000) & (T < 5200)].mean()
    assert 15 < big < 25 and 3 < small < 7, (big, small)
    assert abs(np.median(s[(T > 6000)])) < 1, "the drift is not growth"


def test_stretch_is_nan_where_the_part_is_lost():
    a = np.full(len(T), 3000.0)
    a[100:110] = np.nan
    s = grow.stretch(T, a, np.where(np.isnan(a), np.nan, 110.0))
    assert np.isnan(s[100:110]).all() and np.isfinite(s[:100]).all()


def test_run_on_a_rendered_clip_bigger_twitches_stretch_more(tmp_path, monkeypatch):
    n = 300
    fr, sz = tc.schedule(n * 1000 / tc.FPS, seed=3)
    tc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz)
    monkeypatch.setattr(throb, "sam_masks", tc.pink_masks)
    res = grow.run(str(tmp_path / "c.mp4"), 0, n * 1000 / tc.FPS - 1, tc.seed_poly(0, n), {"part": "penis"})
    assert res["part"] == "penis" and res["seed"] == "painted" and "events" not in res
    t, v = np.asarray(res["t"], float), np.asarray([np.nan if x is None else x for x in res["trace"]], float)
    peaks = [np.nanmax(v[(t >= k * 1000 / tc.FPS) & (t < k * 1000 / tc.FPS + 150)]) for k in fr]
    order = np.argsort(sz)
    lo, hi = np.mean([peaks[i] for i in order[:len(order) // 2]]), np.mean([peaks[i] for i in order[len(order) // 2:]])
    print(f"grow: stretch at the smaller twitches {lo:.2f} %, the bigger {hi:.2f} %")
    assert hi > lo > 0


def test_an_unknown_part_is_refused():
    with pytest.raises(ValueError):
        grow.run("nowhere.mp4", 0, 5000, None, {"part": "elbow"})


def test_cli_grow_checks_the_span_like_throb(monkeypatch):
    from pawtrack import cli, vram
    monkeypatch.setattr(vram, "_cuda", lambda: None)
    with pytest.raises(ValueError):
        cli.cmd_grow({"video": "x.mp4", "start_ms": 0, "end_ms": 70000}, lambda e: None)
    with pytest.raises(RuntimeError, match="CUDA"):
        cli.cmd_grow({"video": "x.mp4", "start_ms": 0, "end_ms": 5000, "params": {"part": "penis"}}, lambda e: None)
