"""pawtrack/throb.py (a Throbbing modifier's pulses from the penis's twitches) on CPU: the detector on synthetic traces, then
rendered clips (tests/throb_clip.py: a penis-like capsule twitching on known, irregular frames) through run() with a
stand-in for SAM, still, stroking with a camera pan, and on twos; one real-SAM test (gpu)."""
import numpy as np
import pytest

import throb_clip as tc
from pawtrack import throb

T = np.arange(0, 10000, 1000 / 30)
FRAME = 1000 / 30


def spikes(onsets, sizes, noise=1.0, seed=0, tau=120.0):
    e = noise * np.sqrt((np.random.default_rng(seed).normal(0, 1, (6, len(T))) ** 2).mean(0))   # rms of 6 noise channels
    for o, a in zip(onsets, sizes):
        e += np.where(T >= o, a * np.exp(-(T - o) / tau), 0)
    return e


def test_twitches_time_each_one_on_its_frame_and_keep_its_size():
    on, sz = [1000, 1400, 2600, 3300, 5000], [20, 10, 15, 30, 8]
    ev = throb.twitches(T, spikes(on, sz))
    assert len(ev) == 5 and all(abs(e["at"] - o) <= FRAME + 1 for e, o in zip(ev, on))
    assert all(e["size"] > 0 for e in ev) and ev[3]["size"] > ev[1]["size"] > ev[4]["size"]
    assert throb.twitches(T, spikes(on, sz), a=1200, b=3000) == [e for e in ev if 1200 <= e["at"] <= 3000]


def test_twitches_noise_and_a_held_pose_give_nothing():
    for s in range(4):
        assert throb.twitches(T, spikes([], [], seed=s)) == []
    held = spikes([], [], seed=1) + np.where((T > 4000) & (T < 6000), 12.0, 0)   # up for 2 s: a pose, not a twitch
    assert throb.twitches(T, held) == []


def test_twitches_150_ms_apart_at_least_and_on_new_drawings():
    two = throb.twitches(T, spikes([2000, 2066], [20, 25], noise=0.1))
    assert len(two) == 1 and two[0]["size"] >= 24
    held = spikes([2000, 4033], [20, 20], noise=0.1)
    for i in range(1, len(T), 2):
        held[i] = held[i - 1]
    ev = throb.twitches(T, held, np.arange(len(T)) % 2 == 0)
    assert len(ev) == 2 and all(round(e["at"] / FRAME) % 2 == 0 for e in ev)


def test_throbbing_times_twitches_as_before_and_only_winking_uses_its_own_rise():
    """Winking times a clench inside its own rise; on Throbbing's heartbeat traces that splits peaks that merged on one rise
    into an extra, false pulse (27 % more false pulses at 600-740 ms gaps), so twitches() keeps the old timing by default."""
    rng = np.random.default_rng(0)
    t = np.arange(0, 12000, 1000 / 30)
    on = 500 + np.cumsum(rng.uniform(600, 740, 80))
    on = np.round(on[on < 11500] / (1000 / 30)) * (1000 / 30)
    e = np.abs(rng.normal(0, 1, len(t)))
    for k in on:
        a, u = rng.uniform(4, 14), t - k
        e = e + a * np.where(u >= 0, np.exp(-np.maximum(u, 0) / rng.uniform(60, 250)), 0)
    old, own = throb.twitches(t, e), throb.twitches(t, e, own_rise=True)
    assert len(old) == 16 and 7500 not in [x["at"] for x in old]
    assert len(own) == 17 and 7500 in [x["at"] for x in own]


def pulses(kind, seed, noise=0.005, amp=0.2):
    """A size over 15 s at 30 fps -> (t, area, length, when it is biggest, when it is smallest): 'steady' swings, a 'single'
    one, 'zoom' (steady under a camera zooming in), 'covered' (the shaft's length and area go together at a steady rate), 'noise'."""
    rng = np.random.default_rng(seed)
    t = np.arange(0, 15000, FRAME)
    s, big, small, per = np.zeros(len(t)), [], [], rng.uniform(550, 1200)
    on = {"steady": 600.0, "zoom": 600.0, "single": rng.uniform(3000, 9000)}.get(kind, 1e9)
    while on < 13800:
        up, hold, down = rng.uniform(60, 140), per * rng.uniform(0.2, 0.4), rng.uniform(120, 220)
        u = t - on
        s += amp * np.clip(np.minimum(u / up, 1 - (u - up - hold) / down), 0, 1)
        big.append(on + 0.8 * up)
        small.append(on + up + hold + 0.8 * down)
        on += 1e9 if kind == "single" else per * rng.uniform(0.93, 1.07)
    a, l = s.copy(), 0.25 * s
    if kind == "zoom":
        z = 0.2 * t / 1000   # a real zoom: a fifth a second
        a, l = a + 2 * z, l + z
    if kind == "covered":
        z = np.log(1 - 0.225 * (1 + np.sin(2 * np.pi * t / per)))
        a, l = a + z, l + z
    return t, 3000 * np.exp(a + rng.normal(0, noise, len(t))), 110 * np.exp(l + rng.normal(0, 0.6 * noise, len(t))), big, small


@pytest.mark.parametrize("kind", ["steady", "single", "zoom"])
def test_swings_find_each_end_of_a_throb_steady_or_single(kind):
    """paw-mhtcu (owner: "the throb goes the wrong way"): a steady throb was its own noise and gave nothing."""
    for s in range(6):
        t, a, l, big, small = pulses(kind, s)
        ev = throb.swings(t, a, l)
        for end, want in (("big", big), ("small", small)):
            tp, fp, fn, _ = tc.score([e["at"] for e in ev if e["end"] == end], want, 2 * FRAME + 1)
            assert (tp, fp, fn) == (len(want), 0, 0), (kind, s, end)
        assert all(10 < e["size"] < 30 for e in ev)


def test_swings_leave_out_noise_a_covered_shaft_a_pose_and_a_flicker():
    for s in range(6):
        for kind in ("noise", "covered"):
            t, a, l, *_ = pulses(kind, s)
            assert throb.swings(t, a, l) == [], (kind, s)
    t, a, l, *_ = pulses("noise", 0)
    assert throb.swings(t, a * np.where(t > 7000, 1.3, 1), l * np.where(t > 7000, 1.1, 1)) == []   # grown, and it stays: a pose
    assert throb.swings(t, a * (1 + 0.015 * np.sin(2 * np.pi * t / 700)), l) == []                 # 3 % in all: a mask's edge
    assert throb.swings(t, a * np.nan, l) == []


def test_the_apps_twin_finds_the_same_swings():
    """src/lib/mask-signal.js swings: test/throb-mask.test.mjs reads the same file."""
    import json
    from pathlib import Path
    for c in json.loads((Path(__file__).parents[2] / "test/fixtures/throb-swings.json").read_text(encoding="utf-8")):
        num = lambda v: [np.nan if x is None else x for x in v]
        assert throb.swings(c["t"], num(c["area"]), num(c["length"]), a=c["a"], b=c["b"]) == c["swings"], c["kind"]


def test_trace_is_the_size_signed_with_the_slow_drift_out():
    t, a, l, big, small = pulses("steady", 1)
    e = throb.trace(t, a)
    at = lambda q: e[int(np.argmin(np.abs(t - q)))]
    assert all(at(b + 60) > 3 for b in big[2:-2]) and all(at(s + 80) < 3 for s in small[2:-2])


def test_swings_ignore_slow_drift_and_a_pose_change():
    rng = np.random.default_rng(0)
    n = len(T)
    drift = np.linspace(0, 0.3, n)
    step = np.where(T > 5000, 0.2, 0.0)
    noise = lambda s: rng.normal(0, s, n)
    assert throb.swings(T, 3000 * np.exp(drift + step + noise(0.01)), 110 * np.exp(step + noise(0.005))) == []


def run_clip(tmp_path, monkeypatch, n=300, seed=3, **kw):
    fr, sz = tc.schedule(n * 1000 / tc.FPS, seed=seed)
    truth = tc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz, **kw)
    monkeypatch.setattr(throb, "sam_masks", tc.pink_masks)
    res = throb.run(str(tmp_path / "c.mp4"), 0, n * 1000 / tc.FPS - 1, tc.seed_poly(0, n, kw.get("stroke"), kw.get("pan")))
    return res, truth


@pytest.mark.parametrize("kw", [{}, {"stroke": True, "pan": True}, {"twos": True, "stroke": True}])
def test_run_finds_the_twitches_of_a_rendered_clip(tmp_path, monkeypatch, kw):
    res, truth = run_clip(tmp_path, monkeypatch, **kw)
    for end, want in (("big", truth), ("small", [tc.small_after(x, 1) for x in truth])):
        found = [e["at"] for e in res["twitches"] if e["end"] == end]
        tp, fp, fn, off = tc.score(found, want, 3 * FRAME + 1)
        f1 = 2 * tp / max(1, len(found) + len(want))
        assert f1 >= 0.9, (kw, end, f1, found, want)
    assert res["seed"] == "painted" and res["frames"] == len(res["t"]) == len(res["trace"]) and res["lost"] < 0.05


def test_run_finds_no_throb_in_a_shaft_covered_at_the_strokes_rate(tmp_path, monkeypatch):
    n = 300
    tc.render(tmp_path / "c.mp4", n=n, cover=True)
    monkeypatch.setattr(throb, "sam_masks", tc.pink_masks)
    assert throb.run(str(tmp_path / "c.mp4"), 0, n * 1000 / tc.FPS - 1, tc.seed_poly(0, n))["twitches"] == []


def test_a_tagger_seeded_throb_answers_as_before_without_a_part(tmp_path, monkeypatch):
    n = 120
    tc.render(tmp_path / "c.mp4", n=n)
    seed = tc.seed_poly(0, n)
    monkeypatch.setattr(throb, "sam_masks", tc.pink_masks)
    monkeypatch.setattr(throb, "tagger_seed", lambda *a, **k: {**seed, "score": 0.9, "part": "penis"})
    r = throb.run(str(tmp_path / "c.mp4"), 0, n * 1000 / tc.FPS - 1, None)
    assert r["seed"] == "tagger" and "part" not in r   # only a wink says which hole (review of paw-dq7nt)


def test_run_without_a_seed_and_without_the_tagger_says_why(monkeypatch):
    monkeypatch.setattr(throb, "tagger_seed", lambda *a, **k: None)
    r = throb.run("nowhere.mp4", 0, 5000, None)
    assert r["twitches"] == [] and r["seed"] is None and "tagger" in r["note"]


def test_run_decodes_only_the_span_and_ignores_a_seed_outside_it(monkeypatch):
    asked = {}
    monkeypatch.setattr(throb, "tagger_seed", lambda v, a, b, **k: asked.setdefault("tagger", (a, b)) and None)
    monkeypatch.setattr(throb, "_gray_frames", lambda *a, **k: asked.setdefault("decode", a) and (np.zeros(0), []))
    r = throb.run("nowhere.mp4", 60000, 65000, {"poly": [[0.4, 0.4], [0.6, 0.4], [0.5, 0.6]], "t_ms": 1000})
    assert asked["tagger"] == (60000, 65000) and "decode" not in asked and r["seed"] is None
    monkeypatch.setattr(throb, "tagger_seed", lambda *a, **k: {"poly": [[0.4, 0.4], [0.6, 0.4], [0.5, 0.6]], "t_ms": 62000})
    with pytest.raises(ValueError, match="under 5 frames"):
        throb.run("nowhere.mp4", 60000, 65000, {"poly": [[0.4, 0.4], [0.6, 0.4], [0.5, 0.6]], "t_ms": 1000})
    assert asked["decode"][1:3] == (60000 - throb.PAD_MS, 65000 + throb.PAD_MS)


@pytest.mark.gpu
def test_real_sam_finds_the_twitches(tmp_path):
    n = 300
    fr, sz = tc.schedule(n * 1000 / tc.FPS, seed=5)
    truth = tc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz, stroke=True)
    res = throb.run(str(tmp_path / "c.mp4"), 0, n * 1000 / tc.FPS - 1, tc.seed_poly(0, n, True))
    tp, fp, fn, _ = tc.score([e["at"] for e in res["twitches"] if e["end"] == "big"], truth, 2 * FRAME + 1)
    assert 2 * tp / max(1, tp + fp + tp + fn) >= 0.8


# ---- a cancel lands within a second in every stage (round 3: his job preempts this one; serve raises Canceled in emit)

class Stop(BaseException):
    pass


def canceling_emit(when, after_s=0.1):
    """-> (emit, log, asked): a cancel is asked after_s after emit(when) (when None: after_s from now); emit raises Stop
    once it was. log: [(done, time)]; asked["at"]: when the cancel was asked."""
    import threading
    import time
    log, asked = [], {}

    def ask():
        asked["timer"] = threading.Timer(after_s, lambda: asked.setdefault("at", time.monotonic()))
        asked["timer"].start()

    def emit(done, total, **k):
        log.append((done, time.monotonic()))
        if "at" in asked:
            raise Stop()
        if done == when and "timer" not in asked:
            ask()
    if when is None:
        ask()
    return emit, log, asked


def clip(tmp_path, n=300):
    fr, sz = tc.schedule(n * 1000 / tc.FPS, seed=3)
    tc.render(tmp_path / "c.mp4", n=n, frames=fr, sizes=sz)
    return str(tmp_path / "c.mp4"), n * 1000 / tc.FPS - 1, tc.seed_poly(0, n)


def slow_sam(crops, k0, roi, model="small", tick=lambda: None):
    """SAM as slow as on a big span: 8 s for the clip, answering frame by frame."""
    import time
    for _ in crops:
        time.sleep(8 / len(crops))
        tick()
    return tc.pink_masks(crops, k0, roi, model)


def test_a_cancel_during_sam_lands_within_a_second(tmp_path, monkeypatch):
    import time
    video, b, seed = clip(tmp_path)
    monkeypatch.setattr(throb, "sam_masks", slow_sam)
    emit, log, asked = canceling_emit(2)
    with pytest.raises(Stop):
        throb.run(video, 0, b, seed, emit=emit)
    assert time.monotonic() - asked["at"] < 1.0, log


def test_a_cancel_during_the_decode_lands_within_a_second(tmp_path, monkeypatch):
    import time
    from pawtrack import video as V
    video, b, seed = clip(tmp_path)
    real = V.open_frames

    def slow(*a, **k):   # a slow disk: 30 ms a frame, 9 s for this clip
        n, it = real(*a, **k)
        return n, ((t, f) for t, f in it if time.sleep(0.03) is None)
    monkeypatch.setattr(V, "open_frames", slow)
    emit, log, asked = canceling_emit(None, after_s=0.5)   # in the gray decode (a painted seed: no emit before it ends)
    with pytest.raises(Stop):
        throb.run(video, 0, b, seed, emit=emit)
    assert time.monotonic() - asked["at"] < 1.0, log


def test_every_long_loop_ticks(tmp_path, monkeypatch):
    """With TICK_S 0 every tick is an emit: the gray decode (stage 0), LK + held + crop decode (1), SAM (2), and the tagger's
    frame decode each emit once a frame at least."""
    from pawtrack import partlabel
    video, b, seed = clip(tmp_path, n=120)
    monkeypatch.setattr(throb, "TICK_S", 0.0)
    monkeypatch.setattr(throb, "sam_masks", tc.pink_masks)
    log = []
    throb.run(video, 0, b, seed, emit=lambda d, t, **k: log.append(d))
    count = lambda d: sum(1 for x in log if x == d)
    assert count(0) >= 120 and count(1) >= 3 * 120 and count(2) >= 120, [count(d) for d in range(5)]
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: True)
    monkeypatch.setattr(partlabel, "sem_regions", lambda bgr, labels=None: ({}, {}))
    log.clear()
    assert throb.run(video, 0, b, None, emit=lambda d, t, **k: log.append(d))["seed"] is None
    assert count(0) >= 50, log   # (paw-6lshj: only the frames decoded on the way to the sampled ones, each with its tick)


def test_serve_with_a_throb_job_running_refuses_a_prompt_at_once_and_stops_within_a_second(tmp_path, monkeypatch):
    """serve.py: a prompt must answer in a moment, never wait out a job (HOLDS_CARD); a cancel lands at the job's next emit."""
    import json
    import threading
    import time
    from pawtrack import serve
    video, b, seed = clip(tmp_path)
    monkeypatch.setattr(throb, "sam_masks", slow_sam)
    out = []
    svc = serve.Service(out.append)
    monkeypatch.setitem(svc.commands, "throb", lambda req, emit: {"throb": throb.run(video, 0, b, seed, emit=lambda d, t, stage="throb": emit(
        {"type": "progress", "done": d, "total": t, "stage": stage}))})   # cli.cmd_throb without its CUDA check
    threading.Thread(target=svc.worker, daemon=True).start()
    try:
        svc.submit(json.dumps({"id": "j", "cmd": "throb"}))
        until = time.monotonic() + 120
        while not any(e.get("id") == "j" and e.get("done") == 2 for e in out) and time.monotonic() < until:
            time.sleep(0.02)
        time.sleep(0.5)   # in SAM
        t0 = time.monotonic()
        svc.submit(json.dumps({"id": "s", "cmd": "segment", "image": "x.png", "pos": [[0.5, 0.5]]}))
        assert out[-1] == {"id": "s", "type": "error", "message": "the card is busy (throb)", "busy": "throb"} and time.monotonic() - t0 < 0.1
        svc.submit(json.dumps({"id": "c", "cmd": "cancel", "target": "j"}))
        while not any(e.get("id") == "j" and e.get("canceled") for e in out) and time.monotonic() - t0 < 10:
            time.sleep(0.01)
        assert time.monotonic() - t0 < 1.0, [e for e in out if e.get("id") != "j" or e.get("type") != "progress"]
        assert not any(e.get("id") == "j" and e.get("type") == "result" for e in out)
    finally:
        svc.shutdown()
