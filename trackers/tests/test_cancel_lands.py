"""A canceled training makes room at once (owner 2026-12-26: SAM waited 28 s for one, then gave up): its long loops send no progress, so
they look for the cancel themselves (progress.check); the score it left behind stands still while another job runs."""
import json
import threading
import time

import numpy as np
import pytest

from pawtrack import autoname, bodies, progress, seeder, serve


class Stop(BaseException):
    pass


@pytest.fixture
def svc():
    said, got = [], threading.Condition()

    def write(o):
        with got:
            said.append((time.monotonic(), o))
            got.notify_all()
    s = serve.Service(write)
    s.commands = {}
    threading.Thread(target=s.worker, daemon=True).start()

    def wait(rid, kind=("result", "error"), t=10):
        with got:
            assert got.wait_for(lambda: any(o.get("id") == rid and o["type"] in kind for _, o in said), t), (rid, said)
            return next((a, o) for a, o in said if o.get("id") == rid and o["type"] in kind)
    s.ask = lambda **r: s.submit(json.dumps(r))
    s.answer = wait
    yield s
    s.shutdown()
    progress.CHECK = None


def test_a_job_that_only_computes_ends_at_once_and_the_next_one_runs(svc):
    def train(req, emit):
        emit({"type": "progress", "done": 0, "total": 1, "stage": "training"})
        end = time.monotonic() + 20
        while time.monotonic() < end:
            progress.check()
            time.sleep(0.005)
    svc.commands.update(train=train, segment=lambda req, emit: {"masks": []})
    svc.ask(id="t", cmd="train")
    svc.answer("t", ("progress",))
    t0 = time.monotonic()
    svc.ask(id="c", cmd="cancel", target="t")
    svc.ask(id="s", cmd="segment")
    assert svc.answer("t")[1].get("canceled")
    at, res = svc.answer("s")
    assert res["type"] == "result" and at - t0 < 1


def test_what_a_job_left_behind_stands_still_while_another_runs(svc):
    n, ends = [0], threading.Event()

    def train(req, emit):
        def score():
            while not ends.is_set():
                progress.check()
                n[0] += 1
                time.sleep(0.002)
        threading.Thread(target=score, daemon=True).start()
        time.sleep(0.2)   # its own job waits for it: it goes on meanwhile
        return {"n": n[0]}

    def track(req, emit):
        time.sleep(0.15)   # one step may still be under way
        a = n[0]
        time.sleep(0.4)
        return {"moved": n[0] - a}
    svc.commands.update(train=train, track=track)
    svc.ask(id="t", cmd="train")
    assert svc.answer("t")[1]["n"] > 5
    svc.ask(id="k", cmd="track", tracker="fake")
    assert svc.answer("k")[1]["moved"] == 0
    a = n[0]
    time.sleep(0.4)
    ends.set()
    assert n[0] > a, "and goes on after it"


def test_the_training_looks_for_a_cancel_in_every_long_loop(tmp_path, monkeypatch):
    rng, src, S, D = np.random.default_rng(0), seeder.HYDRA, 16 * 9, 64
    frames = []
    for i in range(6):
        gs = []
        for p, who in (("penis", "c2"), ("torso", "c1")):
            m = np.zeros((36, 64), bool)
            y, x = rng.integers(0, 20), rng.integers(0, 40)
            m[y:y + 12, x:x + 16] = True
            gs.append({"part": p, "who": who, "name": f"{who}_{p}", "mask": m})
        frames.append({"key": f"v{i % 3}", "video": "x", "t": i, "W": 640, "H": 360, "groups": gs})
        fn = seeder.feat_file(str(tmp_path), f"v{i % 3}", i, src)
        (tmp_path / seeder.source_dir(src)).mkdir(exist_ok=True)
        np.savez(fn, f=rng.standard_normal((S, D)).astype(np.float16), grid=np.array((9, 16)))
    feats = seeder.load_all(str(tmp_path), frames, src)
    assert len(feats) == 6
    X = [feats[(f["key"], f["t"])][0] for f in frames]
    Y = [seeder.targets(f["groups"], (9, 16), None) for f in frames]
    rows = autoname.region_rows(frames, feats)
    for name, fn, least in (("load_all", lambda: seeder.load_all(str(tmp_path), frames, src), 6), ("head", lambda: seeder.Head.fit(X, Y), 14),
                            ("rows", lambda: autoname.region_rows(frames, feats), 6), ("namer", lambda: autoname.Lin.fit(np.concatenate([r[1] for r in rows]), [p for r in rows for p in r[2]], ["penis", "torso"], 1e-3), 20),
                            ("who", lambda: bodies.fit_who(frames, feats), 6)):
        n = [0]

        def count():
            n[0] += 1
            if n[0] == least:
                raise Stop()
        monkeypatch.setattr(progress, "CHECK", count)
        try:
            fn()
        except Stop:
            pass
        assert n[0] == least, name
    monkeypatch.setattr(progress, "CHECK", None)
