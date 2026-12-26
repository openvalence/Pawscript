"""paw-t703y: the fits of Detect's pass in processes of their own (camera.Jobs(procs)): the same numbers, in order, whatever happens to a
process; and none is left behind."""
import os
import subprocess
import sys
import time

import cv2
import numpy as np
import pytest

from pawtrack import camera

RNG = np.random.default_rng(5)
BIG = cv2.GaussianBlur(RNG.integers(0, 256, (120, 240), np.uint8), (0, 0), 2)
PICS = [BIG[10:100, k // 2:160 + k // 2].copy() for k in range(100)]
CALLS = [c for k in range(1, 100) for c in ((camera.fit, PICS[k - 1], PICS[k], PICS[k // 2]), (camera.pair, PICS[k], PICS[k], PICS[k - 1], PICS[k - 1]))]


def go(jobs):
    out = []
    for i, c in enumerate(CALLS):
        jobs(lambda r, i=i: out.append((i, repr(r))), *c)
    jobs.done()
    return out


WANT = go(camera.Jobs())


def running(jobs):
    return [p for p in jobs.ps if p.poll() is None]


def test_processes_give_what_threads_give():
    assert [i for i, _ in WANT] == list(range(len(CALLS)))
    with camera.Jobs(2) as jobs:
        assert go(jobs) == WANT and len(running(jobs)) == 2
        assert go(jobs) == WANT, "used again"
        ps = list(jobs.ps)
    assert all(p.poll() is not None for p in ps), "gone with the pass"


def test_a_process_that_dies_or_does_not_start_is_replaced(monkeypatch):
    with camera.Jobs(2) as jobs:
        assert go(jobs) == WANT
        for p in jobs.ps:
            p.kill()
            p.wait()
        assert go(jobs) == WANT
    monkeypatch.setattr(camera, "_worker", lambda: (_ for _ in ()).throw(OSError("no process")))
    with camera.Jobs(2) as jobs:
        assert go(jobs) == WANT and not jobs.ps


def test_a_failure_is_the_callers():
    with camera.Jobs(2) as jobs, pytest.raises(cv2.error):
        jobs(print, camera.fit, PICS[0], np.zeros((0, 0), np.uint8))
        jobs.done()


def test_a_canceled_pass_does_not_wait_for_what_is_queued():
    jobs = camera.Jobs(2)
    for _ in range(3):
        for c in CALLS:
            jobs(lambda r: None, *c)
    t = time.perf_counter()
    jobs.close()
    assert not running(jobs) and time.perf_counter() - t < 5


def test_the_processes_go_when_the_tracker_is_killed():
    """No one closes them then: the end of their pipe does."""
    code = "from pawtrack import camera; import test_fit_procs as T, time; j = camera.Jobs(1); T.go(j); r = []; j(r.append, camera.os.getpid); j.done(); print(r[0], flush=True); time.sleep(60)"
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    p = subprocess.Popen([sys.executable, "-c", code], stdout=subprocess.PIPE, text=True, env={**os.environ, "PYTHONPATH": os.pathsep.join((root, os.path.join(root, "tests")))})
    pid = int(p.stdout.readline())
    assert alive(pid)
    p.kill()
    end = time.monotonic() + 10
    while alive(pid) and time.monotonic() < end:
        time.sleep(0.05)
    assert not alive(pid)


def alive(pid):
    if os.name != "nt":
        try:
            os.kill(pid, 0)
        except OSError:
            return False
        try:   # Linux: ended, but nobody has collected it (a container without an init)
            with open(f"/proc/{pid}/stat") as f:
                return f.read().rpartition(")")[2].split()[0] != "Z"
        except OSError:
            return os.name == "posix" and not os.path.isdir("/proc/self")
    import ctypes
    k = ctypes.windll.kernel32
    k.OpenProcess.restype = ctypes.c_void_p
    h = k.OpenProcess(0x100000, False, pid)   # SYNCHRONIZE
    if not h:
        return False
    h = ctypes.c_void_p(h)
    try:
        return k.WaitForSingleObject(h, 0) != 0
    finally:
        k.CloseHandle(h)
