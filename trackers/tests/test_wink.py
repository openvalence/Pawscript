"""pawtrack/wink.py (a Winking modifier's pulses from a hole's clenches) on CPU: the measures and the signed trace, then
rendered clips (tests/wink_clip.py: a ring around a dark opening clenching on known frames) through run() with a stand-in
for SAM, still, stroking with a camera pan, on twos and threes; one real-SAM test (gpu)."""
import numpy as np
import pytest

import wink_clip as wc
from pawtrack import throb, wink

T = np.arange(0, 10000, 1000 / 30)
FRAME = 1000 / 30


def disk(r, n=96, ry=None):
    yy, xx = np.mgrid[0:n, 0:n] - n / 2
    return (xx / r) ** 2 + (yy / (ry or r)) ** 2 <= 1


def test_measures_area_opening_and_aperture():
    ring, gray = disk(30), np.full((96, 96), 150, np.uint8)
    gray[disk(10, ry=6)] = 20   # the opening: 20 wide, 12 tall
    thr = wink.dark_threshold(ring, gray)
    a, op, ap = wink.measures(ring, gray, thr)
    assert a == ring.sum() and abs(op - disk(10, ry=6).sum()) <= 1 and 10 <= ap <= 14
    assert wink.dark_threshold(ring, np.full((96, 96), 150, np.uint8)) is None   # no opening shows: its channels are NaN
    assert np.isnan(wink.measures(ring, gray, None)[1]) and all(np.isnan(wink.measures(disk(1), gray, thr)))
    shut = gray.copy()
    shut[:] = 150
    assert wink.measures(ring, shut, thr)[1:] == (0.0, 0.0)   # shut: 0, not lost


def channels(onsets, sign=1.0, noise=0.03, seed=0):
    """area / opening / aperture over T: each clench (or gape with sign -1) shrinks them fast and lets go over 160 ms."""
    rng = np.random.default_rng(seed)
    s = np.zeros(len(T))
    for o in onsets:
        s = np.maximum(s, np.where(T >= o, np.exp(-(T - o) / 160), 0))
    f = np.exp(-0.3 * sign * s)
    return (3000 * f ** 2 * np.exp(rng.normal(0, noise, len(T))), 400 * f ** 3 * np.exp(rng.normal(0, noise, len(T))),
            12 * f * np.exp(rng.normal(0, noise, len(T))))


def test_a_clench_is_positive_on_its_frame_and_a_gape_is_nothing():
    on = [1000, 2200, 3000, 4500, 6000, 7400]
    ev = wink.clenches(T, wink.trace(T, *channels(on)))
    assert [round(e["at"] / FRAME) for e in ev] == [round(o / FRAME) for o in on] and all(e["size"] > 5 for e in ev)
    assert wink.clenches(T, wink.trace(T, *channels([1000, 4500, 8000], sign=-1))) == []   # the hole opening wide: not a clench
    assert len(wink.clenches(T, wink.trace(T, *channels(on, sign=-1)))) <= 1   # gaping every second or so: rest sits higher
    assert wink.clenches(T, wink.trace(T, *channels([]))) == []
    assert np.isfinite(wink.trace(T, channels(on)[0])).all()   # no opening shows: the area alone


def test_a_hole_held_shut_is_not_a_wink():
    for s in range(4):
        f = np.where((T > 3000) & (T < 5000), 0.6, 1.0) * np.exp(np.random.default_rng(s).normal(0, 0.03, len(T)))   # shut for 2 s
        assert wink.clenches(T, wink.trace(T, 3000 * f ** 2, 400 * f ** 3, 12 * f)) == []


def trap(period, close, hold, opn, n_ms=10000, ph=500):
    """A steady rhythm (review of 962e271c): every period ms the hole closes over close ms, holds, opens over opn ms."""
    s, on = np.zeros(len(T)), np.arange(ph, n_ms, period)
    for o in on:
        u = T - o
        s = np.maximum(s, np.clip(u / close, 0, 1) * np.clip(1 - (u - close - hold) / opn, 0, 1) * (u >= 0))
    return s, on


def shaped(s, noise=0.03, seed=0, draw=None):
    rng = np.random.default_rng(seed)
    d = draw or (lambda: rng.normal(0, noise, len(T)))
    f = np.exp(-0.3 * s)
    return 3000 * f ** 2 * np.exp(d()), 400 * f ** 3 * np.exp(d()), 12 * f * np.exp(d())


@pytest.mark.parametrize("shape", [(1000, 150, 300, 400), (1000, 100, 200, 300), (667, 100, 150, 250), (500, 100, 100, 200),
                                   (1250, 100, 450, 300)])
def test_a_steady_rhythm_held_and_opened_slowly_is_found_on_its_closes(shape):
    """The whole trace's sigma was set by the clenches themselves: none of these were found (peaks 1..2.6 sigma)."""
    s, on = trap(*shape)
    for sd in range(3):
        ev = wink.clenches(T, wink.trace(T, *shaped(s, seed=sd)))
        hit = [o for o in on if any(abs(e["at"] - (o + shape[1] / 2)) <= shape[1] / 2 + FRAME for e in ev)]
        assert len(ev) <= len(on) and len(hit) >= len(on) - 1, (shape, sd, [e["at"] for e in ev], list(on))


def test_mask_noise_alone_and_a_one_frame_flicker_are_not_winks():
    T20 = np.arange(0, 20000, FRAME)
    n = 0
    for sd in range(10):
        rng = np.random.default_rng(sd)
        n += len(wink.clenches(T20, wink.trace(T20, *(c * np.exp(0.03 * rng.standard_t(3, len(T20))) for c in (3000, 400, 12)))))
    assert n / 200 <= 0.01   # heavy-tailed flicker: was 0.15 / s
    a = 3000 * np.exp(np.random.default_rng(0).normal(0, 0.03, len(T)))
    a[150] *= 0.5   # the mask loses half the hole on one frame
    assert wink.clenches(T, wink.trace(T, a)) == []


def run_clip(tmp_path, monkeypatch, n=300, seed=3, hz=None, **kw):
    fr, sz = wc.rhythm(n * 1000 / wc.FPS, hz, seed=seed) if hz else wc.schedule(n * 1000 / wc.FPS, seed=seed)
    truth = wc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz, **kw)
    monkeypatch.setattr(throb, "sam_masks", wc.hole_masks)
    res = wink.run(str(tmp_path / "c.mp4"), 0, n * 1000 / wc.FPS - 1, wc.seed_poly(0, n, kw.get("stroke"), kw.get("pan")))
    return res, truth


@pytest.mark.parametrize("kw", [{}, {"stroke": True, "pan": True}, {"step": 2, "stroke": True}, {"step": 3, "stroke": True, "pan": True}])
def test_run_finds_the_clenches_of_a_rendered_clip_on_their_frames(tmp_path, monkeypatch, kw):
    res, truth = run_clip(tmp_path, monkeypatch, **kw)
    found = [e["at"] for e in res["clenches"]]
    tp, fp, fn, off = wc.score(found, truth, FRAME + 1)
    assert 2 * tp / max(1, len(found) + len(truth)) >= 0.9, (kw, found, truth)
    assert res["seed"] == "painted" and res["frames"] == len(res["t"]) == len(res["trace"]) and res["lost"] < 0.05


@pytest.mark.parametrize("kw", [{"hz": 1.0, "shape": (5, 200, 400), "stroke": True, "pan": True},
                                {"hz": 1.5, "shape": (3, 150, 300), "step": 3, "stroke": True, "pan": True},
                                {"hz": 2.0, "shape": (3, 100, 200), "step": 2}])
def test_run_finds_a_steady_rhythm_of_a_rendered_clip_within_a_drawing(tmp_path, monkeypatch, kw):
    res, truth = run_clip(tmp_path, monkeypatch, **kw)
    found = [e["at"] for e in res["clenches"]]
    tp = wc.score(found, truth, kw.get("step", 1) * FRAME + 1)[0]
    assert 2 * tp / max(1, len(found) + len(truth)) >= 0.9, (kw, found, truth)


def test_run_strokes_and_a_pan_without_a_clench_give_nothing(tmp_path, monkeypatch):
    wc.render(tmp_path / "c.mp4", n=240, stroke=True, pan=True)
    monkeypatch.setattr(throb, "sam_masks", wc.hole_masks)
    res = wink.run(str(tmp_path / "c.mp4"), 0, 240 * 1000 / wc.FPS - 1, wc.seed_poly(0, 240, True, True))
    assert res["clenches"] == [] and res["lost"] < 0.05


def test_run_without_a_seed_asks_the_tagger_for_either_hole_and_says_why_when_none(monkeypatch):
    asked = {}
    monkeypatch.setattr(throb, "tagger_seed", lambda v, a, b, **k: asked.update(k) and None)
    r = wink.run("nowhere.mp4", 0, 5000, None)
    assert r["clenches"] == [] and r["seed"] is None and r["note"] == "no hole painted here and the tagger found none"
    assert asked["labels"] == {"anus": "anus", "slit": "pussy"} and "pussy" in asked["vocab"]


def test_the_tagger_seed_takes_the_best_scoring_part(monkeypatch):
    from pawtrack import describe as D
    from pawtrack import partlabel
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: True)
    monkeypatch.setattr(D, "sample_frames", lambda v, a, b, n, tick: [(1000.0 * k, None) for k in range(3)])
    m = np.zeros((8, 8), bool)
    m[2:4, 4:6] = True
    scores = iter([{"anus": 0.4}, {"anus": 0.5, "slit": 0.7}, {}])
    monkeypatch.setattr(partlabel, "sem_regions", lambda bgr, labels=None, vocab=None: (lambda s: ({k: m for k in s}, {k: {"score": v} for k, v in s.items()}))(next(scores)))
    s = throb.tagger_seed("x.mp4", 0, 3000, labels=wink.LABELS, vocab={})
    assert (s["part"], s["t_ms"], s["score"]) == ("slit", 1000, 0.7) and s["poly"][0] == [0.5, 0.25]


def test_the_wink_command_checks_its_request_runs_the_job_and_holds_the_card(monkeypatch):
    from pawtrack import cli, serve, vram
    with pytest.raises(ValueError, match="at most 60000"):
        cli.COMMANDS["wink"]({"video": "x.mp4", "start_ms": 0, "end_ms": 70000}, print)
    with pytest.raises(ValueError, match="seed"):
        cli.COMMANDS["wink"]({"video": "x.mp4", "start_ms": 0, "end_ms": 5000, "seed": {"poly": [[0, 0]], "t_ms": 1}}, print)
    monkeypatch.setattr(vram, "_cuda", lambda: None)
    with pytest.raises(RuntimeError, match="wink needs a CUDA GPU"):
        cli.COMMANDS["wink"]({"video": "x.mp4", "start_ms": 0, "end_ms": 5000}, print)
    monkeypatch.setattr(vram, "_cuda", lambda: object())
    monkeypatch.setattr(wink, "run", lambda v, a, b, s, p, emit: (emit(1, 4), {"clenches": [{"at": 100, "size": 5.0}], "lost": float("nan")})[1])
    ev = []
    r = cli.COMMANDS["wink"]({"video": "x.mp4", "start_ms": 0, "end_ms": 5000, "seed": None}, ev.append)
    assert r == {"wink": {"clenches": [{"at": 100, "size": 5.0}], "lost": None}} and ev == [{"type": "progress", "done": 1, "total": 4, "stage": "wink"}]
    assert "wink" in serve.HOLDS_CARD


@pytest.mark.gpu
def test_real_sam_finds_the_clenches(tmp_path):
    n = 300
    fr, sz = wc.schedule(n * 1000 / wc.FPS, seed=5)
    truth = wc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz, stroke=True)
    res = wink.run(str(tmp_path / "c.mp4"), 0, n * 1000 / wc.FPS - 1, wc.seed_poly(0, n, True))
    tp, fp, fn, _ = wc.score([e["at"] for e in res["clenches"]], truth, FRAME + 1)
    assert 2 * tp / max(1, tp + fp + tp + fn) >= 0.8
