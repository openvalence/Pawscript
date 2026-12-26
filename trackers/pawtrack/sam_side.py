"""paw-txgrc: the shaft pass's SAM run in a process of its own, beside the points tracker, while a long range tracks.

SAM's pass is bound by its launches from Python (paw-dp1yr: the card about half busy), and so is TAPNext++'s: one after the other
they took the sum of their times, in two threads of one process they take turns. Two processes share the card. The pass needs
the tracked points only to measure its masks, so the child makes the masks (the same sam2_mask run, both ways from the seed)
and cli.shaft_mask_scene measures them once the points are there. Whatever goes wrong here (no room on the card, a child that
fails, prompts that turn out to need the points): the pass runs after the tracking, as before.

Parent -> child: pickled jobs, one per group and scene, run in order; the pipe's end stops the child at its next frame (it is
never killed while it works on the card). Child -> parent: pickled (key, (t_ms, [mask bits], shape, conf)), (key, None) when a
job is through, (key, "error: ...")."""
import os
import pickle
import queue
import subprocess
import sys
import threading
import zlib

import numpy as np

OWN = 0.8       # of it: what the process itself takes on the card, which torch does not count (3.0 GB in all on an RX 9070 XT after 290 s)
GB = 2.2 + OWN  # what must be free beside the tracker's need; torch's cap in the child is the rest (SAM's small model, a chunk of 150 frames, 3 objects: ~1.8 GB)
MIN_MS = 60000  # a shorter range is through before a new process has loaded SAM


def room():
    """The card has GB left beside what the running job asked for (vram.cap, called by the tracker before its first frame)."""
    from pawtrack import vram
    torch = vram._cuda()
    return torch is not None and bool(vram.JOB) and vram.budget_gb(torch)[0] - vram.others_gb() - sum(vram.JOB.values()) >= GB


class Side:
    def __init__(self, argv=None):
        from pawtrack import vram
        env = dict(os.environ)
        torch = vram._cuda()
        if torch is not None:
            env["PAWSCRIPT_GPU_FRACTION"] = str((GB - OWN) * vram.GB / torch.cuda.get_device_properties(torch.cuda.current_device()).total_memory)
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # (and its folder: -m looks there first)
        env["PYTHONPATH"] = root + os.pathsep + env.get("PYTHONPATH", "")
        self.p = subprocess.Popen(argv or [sys.executable, "-m", "pawtrack.sam_side"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, cwd=root,
                                  creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        vram.SIDE = GB
        self.sent, self.got, self.cv, self.over = {}, {}, threading.Condition(), False
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        try:
            while True:
                key, x = pickle.load(self.p.stdout)
                with self.cv:
                    self.got[key].append(x)
                    self.cv.notify_all()
        except Exception:  # noqa: BLE001 (its end, however it came)
            from pawtrack import vram
            vram.SIDE = 0.0
            with self.cv:
                self.over = True
                self.cv.notify_all()

    def add(self, key, job):
        """job: {video, start, end (ms, the scene's [start, end)), width, adj, sp, seed}: sam2_mask's run of shaft_prompts."""
        self.sent[key], self.got[key] = job, []
        try:
            pickle.dump((key, job), self.p.stdin)
            self.p.stdin.flush()
        except OSError:
            pass   # it is gone: masks() says so

    def masks(self, key, sp, seed, ts):
        """The job's (t_ms, masks, conf) in the order SAM made them, as they come | None: it was sent other prompts than these."""
        job = self.sent.get(key)
        if job is None or job["seed"] != seed or {**job["sp"], "fix_tol_ms": 0} != {**sp, "fix_tol_ms": 0}:
            return None
        return self._masks(key, set(ts))

    def _masks(self, key, ts):
        k, rows = 0, self.got[key]
        while True:
            with self.cv:
                while len(rows) <= k and not self.over:
                    self.cv.wait(0.25)
                    from pawtrack.progress import stopping
                    if stopping():
                        raise RuntimeError("stopped")
                if len(rows) <= k:
                    raise SideFailed("its process ended")
                x, rows[k] = rows[k], None
            k += 1
            if x is None:
                if ts:
                    raise SideFailed(f"{len(ts)} frames without a mask")
                return
            if isinstance(x, str):
                raise SideFailed(x)
            t, bits, shape, conf = x
            ts.discard(t)
            n = shape[0] * shape[1]
            yield t, [np.unpackbits(np.frombuffer(zlib.decompress(b), np.uint8), count=n).astype(bool).reshape(shape) for b in bits], conf

    def close(self):
        """No more jobs, and none goes on: the child ends at its next frame. Back when it is gone and its memory is free (a retry
        after an out-of-memory error asks for the card at once)."""
        try:
            self.p.stdin.close()
        except OSError:
            pass
        try:
            self.p.wait(30)
            self.reader.join(5)
        except subprocess.TimeoutExpired:
            pass   # it ends by itself: its pipe is closed


class SideFailed(RuntimeError):
    pass


def work(job, send, stopped):
    """One job's rows (module docstring); SAM goes on in a thread of its own while a row is packed (ahead)."""
    from pawtrack import cli
    from pawtrack.trackers import sam2_mask
    width, adj = job["width"], job["adj"]

    def made(fr, roi, q):
        for t, _, ov in cli.ahead(sam2_mask.track(fr, roi, q)):
            if stopped():
                sys.exit(0)
            masks, conf = ov.pop("raw")
            send((t, [zlib.compress(np.packbits(m).tobytes(), 1) for m in masks], masks[0].shape, conf))
            yield t, None, None

    def decoded(frames):
        return cli.ahead(cli.leveled(frames, adj), cli.DECODE_AHEAD)
    for _ in cli.both_ways(made, decoded(cli.open_frames(job["video"], job["start"], job["end"] - 1, width=width)[1]),
                           {"kind": "box", "x": 0, "y": 0, "w": 1, "h": 1, "t_ms": job["seed"]},
                           {**job["sp"], "rival_frames": cli.rival_frames(job["video"], job["sp"]["groups"], job["seed"], width, adj)}, job["seed"],
                           lambda ts: decoded(cli.reverse_frames(job["video"], ts, width))):
        pass


def main():
    pipe = os.fdopen(os.dup(1), "wb")   # stray prints go to stderr, as in cli.main
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    jobs = os.fdopen(os.dup(0), "rb")   # not fd 0: a library loaded while a thread waits on the standard input's handle hangs (scipy's Fortran runtime)
    os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
    todo, stop = queue.Queue(), threading.Event()

    def read():
        try:
            while True:
                todo.put(pickle.load(jobs))
        except Exception:  # noqa: BLE001 (EOFError: the parent closed the pipe or is gone)
            stop.set()
            todo.put(None)
            gpu.leave()
    from pawtrack import gpu
    threading.Thread(target=read, daemon=True).start()
    from pawtrack.registry import load
    gpu.install()
    load()
    try:
        while (x := todo.get()) is not None:
            key, job = x

            def send(row):
                pickle.dump((key, row), pipe, pickle.HIGHEST_PROTOCOL)
                pipe.flush()
            try:
                work(job, send, stop.is_set)
                send(None)
            except Exception as e:  # noqa: BLE001 (the parent runs the pass itself)
                send(f"error: {type(e).__name__}: {e}")
    finally:
        gpu.settle()


if __name__ == "__main__":
    main()
