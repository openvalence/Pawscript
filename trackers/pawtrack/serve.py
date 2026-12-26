"""`pawtrack serve`: one long-lived process, JSON Lines both ways (PROTOCOL.md, `pawtrack serve`).

  <- {"type":"hello","protocol":"pawtrack-serve/1","pid":..,"commands":[..]}
  -> {"id":"7","cmd":"frames",...}     any one-shot request + a string id; its events echo the id, a result or an
                                        error line closes it. Jobs run one at a time, FIFO, on a worker thread.
  -> {"id":"c1","cmd":"cancel","target":"7"} | {"cmd":"status"} | {"cmd":"shutdown"}
                                        answered at once by the reader thread, even while a job runs.
Cancel is cooperative: the job's next event raises Canceled (a queued job is just dropped). stdin EOF = shutdown
after the queued jobs finished; `shutdown` cancels them, and so does EOF under the app (PAWTRACK_APP: it is gone).

Isolation: `describe` imports the Hydra tagger's own `hydra` package, `sam2` imports hydra-core's `hydra`: one
interpreter can hold only one of them, so describe runs in a resident `serve --role describe` child.

VRAM: PAWSCRIPT_GPU_FRACTION (gpu_lock) is read once; budget = fraction x card. Residents: one GPU tracker in this
process (its model caches; switching tracker drops the other's) and the describe child (3 GB cap). Before a job,
residents that would push the total over the budget are evicted (the tracker, then describe); in-process trackers are
capped to what the child leaves. Without a fraction (the app's own resident serve) the child caps itself (3 GB), a
GPU job evicts the child of another kind first, and this process caps itself through pawtrack/vram.py
(what stays loaded here + the job's need, within the card's free memory; LRU eviction; one retry after an OOM). paw-mhme: a job of another kind keeps
the models here when the card holds both once their cached blocks went back (a describe no longer costs the next
Track its tracker load). The describe child goes after PAWTRACK_IDLE_UNLOAD_S (default 120) without a job,
when the models here also give their cached blocks back; their weights go after PAWTRACK_TRACKER_IDLE_S (600).
"""
import json
import os
import subprocess
import sys
import threading
import time
import traceback
import weakref
from collections import deque

from pawtrack import progress

PROTOCOL = "pawtrack-serve/1"
GPU_TRACKERS = {"sam2_mask": 4.3, "cotracker_points": 4.3, "tapnext_points": 4.3}  # GB, DESIGN §5.2 "one tracker <= 4.3"
DESCRIBE_GB = 3.0
CONTROL = ("cancel", "status", "shutdown")
HOLDS_CARD = ("track", "suggest_groups", "seed_train", "describe", "tag_image", "throb", "wink", "grow")  # a running job of these refuses a `segment` (v4.25)
IDLE_UNLOAD_S = float(os.environ.get("PAWTRACK_IDLE_UNLOAD_S") or 120)
# paw-mhme: the models in this process (tracker, tagger / SAM copies) keep their weights this long without a job (their
# cached blocks go back after IDLE_UNLOAD_S); the app kills an idle serve after PAWTRACK_SERVE_IDLE_S (600) anyway
TRACKER_IDLE_S = max(IDLE_UNLOAD_S, float(os.environ.get("PAWTRACK_TRACKER_IDLE_S") or 600))


class Canceled(BaseException):
    """Raised by a job's emit after cancel (BaseException: no `except Exception` in a command swallows it)."""


class Relayed(Exception):
    """An error event of a child, passed on with its message as is."""
    relayed = True


class Child:
    """A resident JSONL child (`serve --role describe`): hello first, then request/relay."""

    def __init__(self, argv, env, name):
        self.name = name
        self.p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, env=env,
                                  text=True, encoding="utf-8", bufsize=1,
                                  creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        hello = self.p.stdout.readline()
        if not hello:
            raise RuntimeError(f"{name} child exited at start (code {self.p.wait()})")
        self.hello = json.loads(hello)
        self.lock = threading.Lock()

    def alive(self):
        return self.p.poll() is None

    def send(self, obj):
        with self.lock:
            self.p.stdin.write(json.dumps(obj) + "\n")
            self.p.stdin.flush()

    def run(self, req, emit):
        """Send req (with its id), relay its events through emit, return the closing result/error event.
        Canceled from emit is forwarded to the child; the child's close is awaited, then Canceled re-raised."""
        self.send(req)
        canceled = False
        while True:
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError(f"{self.name} child exited (code {self.p.wait()})")
            ev = json.loads(line)
            if ev.get("id") != req["id"]:
                continue
            if ev.get("type") in ("result", "error"):
                if canceled:
                    raise Canceled()
                return ev
            if not canceled:
                try:
                    emit({k: v for k, v in ev.items() if k != "id"})
                except Canceled:
                    canceled = True
                    self.send({"id": f"{req['id']}-x", "cmd": "cancel", "target": req["id"]})

    def close(self):
        if self.alive():
            from pawtrack.gpu import STOP_S
            try:
                self.send({"id": "bye", "cmd": "shutdown"})
                self.p.wait(STOP_S)
            except Exception:
                pass
        if self.alive():
            self.p.kill()


class Job:
    def __init__(self, id, req):
        self.id, self.req, self.canceled = id, req, False


def _fraction():
    f = os.environ.get("PAWSCRIPT_GPU_FRACTION")
    return float(f) if f else None


class Service:
    def __init__(self, write, role=None):
        self.write, self.role = write, role
        if role == "describe":
            from pawtrack.cli import cmd_describe, cmd_tag_image
            self.commands = {"describe": cmd_describe, "tag_image": cmd_tag_image}  # every command dispatch() routes here
        else:
            from pawtrack.cli import COMMANDS
            self.commands = COMMANDS
        from pawtrack import vram
        self.fraction = _fraction()       # read once
        self.card = vram.card_gb() if self.fraction and not role else None
        self.budget = self.fraction * self.card if self.fraction and self.card else None
        self.queue, self.cv, self.busy, self.stop = deque(), threading.Condition(), None, False
        self.thread, self.left = None, weakref.WeakKeyDictionary()   # check(): the jobs' thread; a thread a job left behind -> that job
        self.describe = None              # Child
        self.tracker = None               # resident GPU tracker id (this process)
        self.last = time.monotonic()      # end of the last job (idle unload)
        self.trimmed = False              # the cached blocks went back since the last job

    # ---------------------------------------------------------------- residents and VRAM

    def resident(self):
        out = []
        if self.tracker:
            mib = None
            if "torch" in sys.modules:
                import torch
                mib = int(torch.cuda.memory_reserved() / 2**20) if torch.cuda.is_available() else 0
            out.append({"kind": "tracker", "name": self.tracker, "mib": mib if mib is not None else int(GPU_TRACKERS[self.tracker] * 1024)})
        if self.describe and self.describe.alive():
            out.append({"kind": "describe", "name": "hydra", "mib": int(DESCRIBE_GB * 1024)})
        return out

    def _drop_tracker(self, keep=None):
        """Every model loaded in this process (pawtrack/vram.py: trackers, the tagger / SAM copies partlabel loads);
        keep (a tracker id): drop only the other trackers' models."""
        from pawtrack import vram
        if keep:
            return vram.evict([n for n in vram.RESIDENT if n.split(":")[0] in GPU_TRACKERS and n.split(":")[0] != keep])
        self.tracker = None
        return vram.evict()

    def _drop_describe(self):
        if self.describe:
            self.describe.close()
            self.describe = None
            return ["describe"]
        return []

    def unload(self, name):
        """Unload residents not used by the running job. name: None (all) | "describe" | "tracker" | a tracker id."""
        cmd = (self.busy.req.get("cmd"), self.busy.req.get("tracker")) if self.busy else (None, None)
        out = []
        if name in (None, "describe") and cmd[0] != "describe":
            out += self._drop_describe()
        if (name in (None, "tracker") or name == self.tracker) and cmd[0] not in ("track", "suggest_groups", "seed_train", "name_groups", "throb", "wink", "grow"):
            out += self._drop_tracker()
        return out

    def _make_room(self, need_gb, keep):
        """Evict residents (tracker, then describe; never `keep`) until need_gb fits the budget.
        No budget: evict every resident of another kind (VRAM as a one-shot process of this job)."""
        if self.budget is None:
            gone = sum((drop() for kind, drop in (("tracker", self._drop_tracker), ("describe", self._drop_describe))
                        if kind != keep and not (kind == "tracker" and self._room_beside(need_gb))), [])
            if gone:
                print(f"pawtrack serve: evicted {gone} (no VRAM budget: one GPU model kind at a time)", file=sys.stderr)
            return
        used = lambda: sum(r["gb"] for r in self._gb() if r["kind"] != keep)
        for kind, drop in (("tracker", self._drop_tracker), ("describe", self._drop_describe)):
            if used() + need_gb <= self.budget:
                return
            if kind != keep:
                gone = drop()
                if gone:
                    print(f"pawtrack serve: evicted {gone} for {need_gb:g} GB", file=sys.stderr)
        if used() + need_gb > self.budget:
            raise RuntimeError(f"VRAM budget {self.budget:.1f} GB cannot hold {need_gb:g} GB")

    def _room_beside(self, need_gb):
        """paw-mhme: no budget, a job of another kind (describe) needs need_gb: True when the card holds it
        beside the models loaded here once their cached blocks went back (a TAPNext++ 512 run keeps ~12 GB reserved,
        its weights are 0.9 GB), so they stay and the next Track does not load them again."""
        from pawtrack import vram
        torch = sys.modules.get("torch")
        if not vram.RESIDENT or torch is None or not torch.cuda.is_initialized():
            return False
        vram.trim()
        free = vram.free_gb(torch)
        ok = free >= need_gb + vram.MARGIN_GB
        print(f"pawtrack serve: {'kept' if ok else 'unloading'} {sorted(vram.RESIDENT)} "
              f"({free:.1f} GB free on the card for {need_gb:g} GB)", file=sys.stderr)
        return ok

    def _gb(self):
        out = []
        if self.tracker:
            out.append({"kind": "tracker", "gb": GPU_TRACKERS[self.tracker]})
        if self.describe and self.describe.alive():
            out.append({"kind": "describe", "gb": DESCRIBE_GB})
        return out

    # ---------------------------------------------------------------- dispatch

    def dispatch(self, req, emit):
        cmd = req.get("cmd")
        if self.role is None and cmd in ("describe", "tag_image"):  # the Hydra tagger: the describe child
            self._make_room(DESCRIBE_GB, "describe")
            if not (self.describe and self.describe.alive()):
                env = {k: v for k, v in os.environ.items() if k != "PAWSCRIPT_GPU_FRACTION"}  # caps itself at 3 GB
                trk = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                env["PYTHONPATH"] = trk + os.pathsep + env.get("PYTHONPATH", "")
                self.describe = Child([sys.executable, "-m", "pawtrack.cli", "serve", "--role", "describe"], env, "describe")
            ev = self.describe.run(req, emit)
            if ev["type"] == "error":
                raise Relayed(ev["message"])
            return {k: v for k, v in ev.items() if k not in ("id", "type")}
        if self.role is None and cmd == "segment":  # v4.25: SAM 2 (image) in this process, beside a resident points tracker
            from pawtrack.segment import SEG_GB
            self._make_room(SEG_GB, "tracker")
        if self.role is None and cmd in ("throb", "wink", "grow"):  # the penis's twitches / a hole's clenches / a part's stretch: the tagger (nothing painted) + SAM 2.1 video on a crop here
            self._make_room(GPU_TRACKERS["sam2_mask"] + (0 if req.get("seed") else DESCRIBE_GB), "tracker")
        if self.role is None and cmd in ("suggest_groups", "seed_train", "name_groups", "hydra_view"):  # v4.11: the tagger (+ SAM) in this process, beside a points tracker
            self._make_room(DESCRIBE_GB, "tracker")
        frac = os.environ.get("PAWSCRIPT_GPU_FRACTION")  # paw-8gvq: a track's lowered cap is its own; the next job gets the budget back
        if self.role is None and cmd == "track" and req.get("tracker") in GPU_TRACKERS:
            tr = req["tracker"]
            if (self.describe and self.describe.alive()) or (self.tracker and self.tracker != tr):
                emit({"type": "progress", "done": 0, "total": 0, "stage": "freeing"})  # v4.43: the describe child / the other tracker go
            if self.tracker and self.tracker != tr:
                self._drop_tracker(keep=tr)
            self._make_room(GPU_TRACKERS[tr], "tracker")
            self.tracker = tr
            if self.budget is not None:  # this process may use what the describe child leaves
                left = self.budget - sum(r["gb"] for r in self._gb() if r["kind"] != "tracker")
                os.environ["PAWSCRIPT_GPU_FRACTION"] = str(max(0.01, left / self.card))
        fn = self.commands.get(cmd)
        if fn is None:
            raise ValueError(f"unknown cmd {cmd!r}")
        from pawtrack import vram
        sent = []  # a retry after an out-of-memory error must not stream frames / results twice

        def emit_(ev):
            if ev.get("type") != "progress":
                sent.append(ev.get("type"))
            emit(ev)
        try:
            return vram.run(lambda: fn(req, emit_), lambda: not sent)
        finally:
            if frac is not None:
                os.environ["PAWSCRIPT_GPU_FRACTION"] = frac

    def check(self):
        """progress.check(): on the job's thread a cancel ends it here (owner 2026-12-26: SAM waited half a minute for a canceled training);
        a thread that a job left behind stands still while another job runs."""
        th, busy = threading.current_thread(), self.busy
        if th is self.thread:
            if busy is not None and busy.canceled:
                raise Canceled()
            return
        mine = self.left.setdefault(th, busy)
        while self.busy is not None and self.busy is not mine and not self.stop:
            time.sleep(0.05)

    def run(self, job):
        def emit(ev):
            if job.canceled:
                raise Canceled()
            self.write({"id": job.id, **ev})
        self.thread = threading.current_thread()
        progress.CURRENT = None   # until this job makes its own: a cancel with keep never lands on the last job's
        progress.CHECK = self.check
        try:
            res = self.dispatch(job.req, emit)
            self.write({"id": job.id, "type": "result", **(res or {})})
        except Canceled:
            self.write({"id": job.id, "type": "error", "message": "canceled", "canceled": True})
        except Relayed as e:
            self.write({"id": job.id, "type": "error", "message": str(e)})
        except Exception as e:
            traceback.print_exc()
            from pawtrack import gpu, vram
            if vram.is_fatal(e):  # paw-ldfs: the CUDA context is broken; the app starts a fresh serve on its next run
                self.write({"id": job.id, "type": "error", "message": vram.FATAL + gpu.hint(), "restart": True})
                sys.stderr.flush()
                os._exit(3)
            self.write({"id": job.id, "type": "error",
                        "message": str(e) if getattr(e, "relayed", False) else f"{type(e).__name__}: {e}"})

    def worker(self):
        try:  # paw-1dt4: whatever happens here, the jobs are still answered (the CPU trackers need no torch)
            from pawtrack import gpu
            gpu.install()  # paw-k97q: the first torch.cuda.is_available() probes the card (a failing one turns CUDA off here)
        except Exception:
            traceback.print_exc()
        while True:
            with self.cv:
                while not self.queue and not self.stop:
                    self.cv.wait(5)
                    self._idle()
                if self.stop:
                    return
                job = self.queue.popleft()
                self.busy = job
            try:
                self.run(job)
            finally:
                with self.cv:
                    self.busy = None
                    self.last = time.monotonic()
                    self.trimmed = False

    def _idle(self):
        if self.busy is not None or self.queue:  # a job just queued: don't unload what it is about to use
            return
        gone = []
        idle = time.monotonic() - self.last
        if idle > TRACKER_IDLE_S:
            gone += self.unload(None)
        elif idle > IDLE_UNLOAD_S:  # paw-mhme: the describe child goes, the models here keep their weights only
            gone += self.unload("describe")
            if not self.trimmed:
                from pawtrack import vram
                vram.trim()
                self.trimmed = True
        if gone:
            print(f"pawtrack serve: unloaded idle {gone}", file=sys.stderr)

    # ---------------------------------------------------------------- control (reader thread)

    def control(self, rid, req):
        cmd = req["cmd"]
        if cmd == "cancel":
            tgt, ok = req.get("target"), False
            with self.cv:
                for j in list(self.queue):
                    if j.id == tgt:
                        self.queue.remove(j)
                        self.write({"id": j.id, "type": "error", "message": "canceled", "canceled": True})
                        ok = True
                if self.busy and self.busy.id == tgt:
                    ok, prog = True, progress.CURRENT
                    if req.get("keep") and self.busy.req.get("cmd") == "track" and prog is not None and prog.keeps:
                        prog.stop = True   # paw-0z9: it closes with a result, partial: true (canceled when nothing was tracked)
                    else:
                        self.busy.canceled = True
            self.write({"id": rid, "type": "result", "canceled": ok})
        elif cmd == "status":
            with self.cv:
                busy, queued = (self.busy.id if self.busy else None), [j.id for j in self.queue]
            res = self.resident()
            self.write({"id": rid, "type": "result", "busy": busy, "queued": queued, "resident": res,
                        "vram_mib": sum(r["mib"] or 0 for r in res), "fraction": self.fraction})
        elif cmd == "shutdown":
            self.write({"id": rid, "type": "result"})
            return True
        return False

    def submit(self, line):
        """One input line. -> True to shut down."""
        try:
            req = json.loads(line)
            if not isinstance(req, dict):
                raise ValueError("a request is a JSON object")
        except ValueError as e:
            self.write({"id": None, "type": "error", "message": f"malformed request: {e}"})
            return False
        rid = req.get("id")
        if not isinstance(rid, str) or not rid:
            self.write({"id": None if rid is None else rid, "type": "error", "message": "request needs a string id"})
            return False
        if req.get("cmd") in CONTROL:
            return self.control(rid, req)
        with self.cv:
            held = self.busy.req.get("cmd") if self.busy else None
            if req.get("cmd") == "segment" and held in HOLDS_CARD:   # v4.25: a prompt must answer in a moment, never wait out a job
                self.write({"id": rid, "type": "error", "message": "the card is busy tracking" if held == "track" else f"the card is busy ({held})", "busy": held})
                return False
            self.queue.append(Job(rid, req))
            self.cv.notify()
        return False

    def shutdown(self):
        with self.cv:
            for j in self.queue:
                self.write({"id": j.id, "type": "error", "message": "canceled", "canceled": True})
            self.queue.clear()
            if self.busy:
                self.busy.canceled = True
            self.stop = True
            self.cv.notify_all()


def main(argv=()):
    """argv: the words after `serve` (`--role describe` for the internal child)."""
    argv = list(argv)
    role = argv[argv.index("--role") + 1] if "--role" in argv else None
    # only JSONL may reach the real stdout (as cli.main): private handle, fd 1 -> stderr
    out = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    lock = threading.Lock()

    def write(obj):
        from pawtrack.cli import dumps
        s = dumps(obj)
        try:
            with lock:
                out.write(s + "\n")
                out.flush()
        except OSError:   # nobody reads any more (the app is gone): the end of stdin says so too, and stops the job
            pass
    t0 = time.perf_counter()
    svc = Service(write, role)
    w = threading.Thread(target=svc.worker, daemon=True)
    w.start()
    write({"type": "hello", "protocol": PROTOCOL, "pid": os.getpid(), "commands": list(svc.commands),
           "role": role, "start_s": round(time.perf_counter() - t0, 3)})
    sys.stdin.reconfigure(encoding="utf-8")
    try:
        for line in sys.stdin:
            if line.strip() and svc.submit(line):
                break
        else:  # stdin EOF: finish what was asked (a piped batch), then exit; `shutdown` cancels instead
            with svc.cv:
                while (svc.queue or svc.busy) and not os.environ.get("PAWTRACK_APP"):
                    svc.cv.wait(0.5)
    finally:
        from pawtrack import gpu
        gpu.leave()
        svc.shutdown()
        w.join()  # a canceled job stops at its next event
        gpu.settle()
        svc._drop_describe()
        os._exit(0)  # don't wait on CUDA / native threads at interpreter teardown
