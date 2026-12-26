"""paw-txgrc: a long uncut shot. What grew with the square of its length (the live value, the motion groups, the frames' JSON)
gives the same numbers from less work; the frames are tracked while the rest is still read; the shaft pass's masks are made by
a process beside the tracking. CPU, no models."""
import json
import sys
from pathlib import Path

import numpy as np
import pytest

import shaft_clip as sc
from pawtrack import cli, groups, sam_side, shaft, vram
from pawtrack import points as C
import test_shaft_live
from test_shaft_live import _video, _track
from test_user_groups import P, SQ, WHOLE, static_run

RNG = np.random.default_rng(5)


def test_the_live_value_is_the_whole_historys_last_one():
    for vals in ([0.5] * 4 + list(RNG.normal(0, 1, 300)), [3.0, 3.0 + 1e-12, 2.0], [(float(a), float(b)) for a, b in RNG.normal(0, 1, (40, 2))]):
        live, hist = cli.Live(), []
        for v in vals:
            hist.append(v)
            assert live(v) == float(cli._scalar(hist)[-1])


def test_a_window_of_the_group_pass_works_on_the_points_seen_in_it(monkeypatch):
    T, n, late = 1800, 60, 400   # 60 s; 400 points re-seeded over the shot, each seen for 3 s
    t = np.arange(T)
    body = np.r_[np.zeros(n // 2, int), np.ones(n // 2, int), RNG.integers(0, 2, late)]
    xy = RNG.random((n + late, 2))[None] * [0.35, 0.8] + 0.1 + np.stack([0.45 * body, 0 * body], 1) + np.stack([0 * t, 0.05 * np.sin(t / 6)], 1)[:, None] * body[:, None]
    xy += RNG.normal(0, 0.0005, xy.shape)
    vis = np.ones((T, n + late), bool)
    b = RNG.integers(0, T - 90, late)
    vis[:, n:] = (t[:, None] >= b) & (t[:, None] < b + 90)
    seen, real = [], groups.cluster
    monkeypatch.setattr(groups, "cluster", lambda d, *a: (seen.append(d.shape[1]), real(d, *a))[1])
    g = groups.group_tracks(xy, vis, 30.0, aspect=16 / 9, threads=1)
    assert max(seen) < n + late / 3, "not every point of the shot in every window"
    lab = g["labels"][vis]
    assert (lab[np.broadcast_to(body, vis.shape)[vis] == 1] > 0).mean() > 0.7, "the late points join the body they move with"


def test_packed_points_say_what_the_lists_say():
    xy = np.array([[.1, .2], [1.2, .33336], [.5, .5], [.25, .75], [.9, .0601]])
    vis, lab = np.array([1, 1, 0, 0, 1], bool), np.array([-1, 2, 0, -1, 1], np.int8)
    a = (xy, vis, lab, np.array([1, 1, 1, 0, 1], bool), np.array([0, 1, 0, 0, 0]), np.array([4, 0, 0, 0, 0]))
    # test/runs-compact.test.mjs reads these very lines back
    assert C.overlay(*a, pack=True) == {"pk": "6APQBwH/ECcGDQECiBOIEwAAxAlMHQD/KCNZAgEBAAQBAAAAAAAAAA==", "n": 5, "x": 1, "occ": "BA=="}
    assert C.overlay(xy, vis, pack=True) == {"pk": "6APQBwGAECcGDQGAiBOIEwCAxAlMHQCAKCNZAgGA", "n": 5}
    N, frames = 300, []
    for _ in range(12):   # the shaft pass reads its groups' points from either
        kw = {"lab": RNG.integers(-1, 5, N).astype(np.int8), "part": RNG.integers(0, 3, N), "sem": RNG.integers(0, 7, N) * (RNG.random(N) > .7)}
        frames.append((RNG.normal(.5, .4, (N, 2)), RNG.random(N) > .2, kw))
    lists, packed = ([C.overlay(x, v, **kw, pack=k) for x, v, kw in frames] for k in (False, True))
    for gid in (1, 4, 6, 9):
        A, B = (shaft.members(f, gid, (1280, 720)) for f in ([o["pts"] for o in lists] + [None], [*packed, None]))
        assert np.array_equal(A, B, equal_nan=True) and A.shape == B.shape


@pytest.mark.parametrize("held", ["off", "on"])
@pytest.mark.parametrize("t_ms", [0, 1000])
def test_the_forward_pass_starts_before_the_shot_is_read(t_ms, held):
    rng = np.random.default_rng(0)
    pic = [rng.integers(0, 255, (90, 160, 3), dtype=np.uint8) for _ in range(150)]
    fr = [(round(k * 1000 / 30), pic[k // 2]) for k in range(300)]
    gs = cli.parse_groups([{"name": "hips", "poly": SQ(.1, .5, .4, .9), "t_ms": t_ms}, {"name": "tail", "poly": SQ(.6, .1, .9, .4), "t_ms": 19000}])
    out, first = [], []
    for scene in ({}, {"scene_ms": (0, 10000)}):   # without the shot's span the whole of it is read first, as before
        read = [0]

        def frames():
            for f in fr:
                read[0] += 1
                yield f

        def run(frs, seed, reseed=None):
            for k, r in enumerate(static_run(frs, seed)):
                if not k:
                    first.append(read[0])
                yield r
        out.append(list(C.wrap(run, WHOLE, frames(), P | {"groups": gs, "held_input": held} | scene, lambda vp, cf: 1.0, None, work_wh=(160, 120))))
    assert len(out[0]) == 300 and json.dumps(out[0]) == json.dumps(out[1])
    ways = 1 + (t_ms > 0)
    assert first[0] == 300 and first[ways] < 200, "(held drawings are looked for up to 5 s ahead)"


def _side(monkeypatch, *args):
    made = []

    def side():
        made.append(real([sys.executable, str(Path(__file__).with_name("side_oracle.py")), *args]))
        return made[-1]
    real = sam_side.Side
    monkeypatch.setattr(sam_side, "Side", side)
    monkeypatch.setattr(sam_side, "room", lambda: True)
    monkeypatch.setattr(sam_side, "MIN_MS", 0)
    monkeypatch.setenv("PYTHONPATH", str(Path(__file__).parent))
    return made


@pytest.mark.parametrize("args", [(), ("50",)])
def test_the_shaft_pass_beside_the_tracking_reads_the_same(tmp_path, monkeypatch, args):
    path = _video(tmp_path)
    want = _track(path, monkeypatch, [])
    made = _side(monkeypatch, *args)
    here, oracle = [], test_shaft_live._tolerant

    def spy(*a):
        here.append(1)
        yield from oracle(*a)
    monkeypatch.setattr(test_shaft_live, "_tolerant", spy)
    got = _track(path, monkeypatch, [])
    assert len(made) == 1 and made[0].p.poll() == 0, "it ended by itself, before the job did"
    assert vram.SIDE == 0, "the card is this process's again"
    assert bool(here) == bool(args), "SAM runs here only when the one beside failed"
    drop = lambda r: {k: v for k, v in r.items() if k not in ("sam_s", "sam_s_per_s")}
    for a, b in zip(want["scenes"], got["scenes"]):
        assert {k: drop(v) for k, v in a["shaft"].items()} == {k: drop(v) for k, v in b["shaft"].items()}
    assert got["channels"] == want["channels"] and got["points"] == want["points"]


def test_a_painting_the_points_must_carry_waits_for_them(monkeypatch):
    ts, pts, gs = sc.clip()
    gs = [{**g, "pinned": True, "poly": SQ(.1, .1, .2, .2), "t_ms": float(ts[0 if g["part"] == "penis" else 40])} for g in gs]
    q = cli.shaft_prompts([ts[0]], None, gs, gs[0], {})
    assert q["carried"] == ["c2_anus", "c2_hips"]
    s = sam_side.Side.__new__(sam_side.Side)
    s.sent, s.got = {"k": {"sp": q["sp"], "seed": q["seed"]}}, {"k": []}
    assert s.masks("k", {**q["sp"], "fix_tol_ms": 3}, q["seed"], ts) is not None
    assert s.masks("k", {**q["sp"], "model": "tiny"}, q["seed"], ts) is None and s.masks("k", q["sp"], 40.0, ts) is None
