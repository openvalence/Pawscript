"""paw-xlaxt: the app never has to kill a tracker inside a GPU step. A one-shot run stops at its next event when a further
line comes on stdin; before a stopped process exits, the GPU work already sent is waited for."""
import json
import os
import subprocess
import sys
import time
import types

import pytest

# a one-shot run whose job sends an event every 50 ms for a minute
SLOW = r"""
import sys, time
from pawtrack import cli, gpu
def slow(req, emit):
    for i in range(1200):
        emit({"type": "progress", "done": i, "total": 1200, "big": len(req.get("pad", ""))})
        time.sleep(0.05)
    return {}
cli.COMMANDS["slow"], cli.COMMANDS["quick"] = slow, lambda req, emit: {"n": len(req["pad"])}
gpu.settle = lambda: print("settled", file=sys.stderr, flush=True)
sys.argv = ["pawtrack"]
cli.main()
"""


def start():
    return subprocess.Popen([sys.executable, "-c", SLOW], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8")


def test_a_further_line_stops_a_one_shot_run_at_its_next_event():
    p = start()
    p.stdin.write(json.dumps({"cmd": "slow", "pad": "x" * 200_000}) + "\n")   # longer than one read
    p.stdin.flush()
    assert json.loads(p.stdout.readline()) == {"type": "progress", "done": 0, "total": 1200, "big": 200_000}
    t = time.monotonic()
    p.stdin.write('{"cmd":"cancel"}\n')
    p.stdin.flush()   # stays open: the exit must not wait for its end
    last = [json.loads(x) for x in p.stdout][-1]
    assert last == {"type": "error", "message": "canceled", "canceled": True}
    assert p.wait(10) == 1 and time.monotonic() - t < 8
    assert "settled" in p.stderr.read(), "the GPU work already sent is waited for"


def test_a_run_ends_while_stdin_is_open_and_the_end_of_stdin_stops_nothing():
    p = start()
    p.stdin.write(json.dumps({"cmd": "quick", "pad": "abc"}) + "\n")
    p.stdin.flush()
    assert json.loads(p.stdout.readline()) == {"type": "result", "n": 3}
    assert p.wait(10) == 0
    out, _ = start().communicate('{"cmd": "quick",\n "pad": "abcd"}', timeout=60)   # as piped from a shell, no last newline
    assert json.loads(out) == {"type": "result", "n": 4}


def test_settle_waits_for_the_card_only_where_it_was_used(monkeypatch):
    from pawtrack import gpu
    calls = []
    cuda = types.SimpleNamespace(is_initialized=lambda: bool(used), synchronize=lambda: calls.append(1))
    monkeypatch.setitem(sys.modules, "torch", types.SimpleNamespace(cuda=cuda))
    used = []
    gpu.settle()
    assert not calls
    used.append(1)
    gpu.settle()
    assert calls == [1]
    monkeypatch.setitem(sys.modules, "torch", None)
    gpu.settle()


def test_serve_settles_before_it_exits():
    code = ("import sys\nfrom pawtrack import cli, gpu\ngpu.settle = lambda: print('settled', file=sys.stderr, flush=True)\n"
            "sys.argv = ['pawtrack', 'serve']\ncli.main()\n")
    r = subprocess.run([sys.executable, "-c", code], input='{"id":"x","cmd":"shutdown"}\n', capture_output=True, text=True, timeout=60)
    assert r.returncode == 0 and "settled" in r.stderr


# a tracker under the app, its job a command that writes to a file: `step` / `done` around each batch, `settled` before it exits
APP_RUN = r"""
import sys, time
from pawtrack import cli, gpu
log, mode, hang = sys.argv[1:]
def note(s):
    with open(log, "a") as f:
        f.write(s + "\n")
def work(req, emit):
    if hang == "hang":
        note("step")
        time.sleep(600)
    for i in range(1200):
        note("step")
        time.sleep(0.2)
        note("done")
        emit({"type": "progress", "done": i, "total": 1200})
    return {}
cli.COMMANDS["work"] = work
gpu.settle = lambda: note("settled")
if hang == "hang":
    gpu.STOP_S = 2
sys.argv = ["pawtrack"] + (["serve"] if mode == "serve" else [])
cli.main()
"""


@pytest.mark.parametrize("mode", ["serve", "one-shot"])
@pytest.mark.parametrize("hang", ["works", "hang"])
def test_the_app_is_gone_so_the_tracker_leaves(tmp_path, mode, hang):
    """All its pipes break at once (a crash, a kill, a `tauri dev` rebuild). It ends between two batches; in a step that never
    ends the watchdog ends it, so nothing is left holding the card."""
    log = tmp_path / "log"
    p = subprocess.Popen([sys.executable, "-c", APP_RUN, str(log), mode, hang], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         env={**os.environ, "PAWTRACK_APP": "1"})
    try:
        p.stdin.write(b'{"id": "1", "cmd": "work"}\n')
        p.stdin.flush()
        t = time.monotonic()
        while not log.exists() or log.read_text().count("step") < (1 if hang == "hang" else 3):
            assert time.monotonic() - t < 60 and p.poll() is None
            time.sleep(0.02)
        for f in (p.stdout, p.stderr, p.stdin):
            f.close()
        p.wait(20)
        got = log.read_text().split()
        if hang == "works":
            assert got.count("step") == got.count("done") and got[-1] == "settled", got
    finally:
        p.kill()   # (no GPU work in it)
