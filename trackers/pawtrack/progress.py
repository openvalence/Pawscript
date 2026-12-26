"""Progress events on a wall-clock cadence (PROTOCOL.md `progress`): at most one per `every` seconds while a loop
runs (so at least one a second; paw-svg5: four a second, so the timeline's live data trails the work by a quarter
second), and one at once on every stage change, with `"stage"` when one is set.
`stage(name)` is the hook a tracker calls (model load, groups) without knowing the job's emitter: cmd_track installs
the job's Progress as CURRENT for its duration (one job at a time per process, as `pawtrack serve` runs them).
v4.43 (paw-mhme): every stage's wall time is kept (`table()`): cmd_track writes it to stderr at the end.
paw-svg5: `sample(t_ms, v)` / `cut(t_ms)` queue a frame's value and a cut found; the next event that goes out carries
them (`trace` [[t_ms, v], ...], `cuts` [t_ms, ...]) and clears them, so each is sent once, batched at the cadence."""
import time
from contextlib import contextmanager

CURRENT = None
CHECK = None  # serve's, see check()


def check():
    """For a loop that runs long and sends no progress: a cancel lands here (serve raises Canceled), and work a job left behind on a thread of
    its own (the seeder's score) stands still here while another job runs. Nothing outside serve."""
    if CHECK is not None:
        CHECK()


class Progress:
    def __init__(self, emit, total=0, every=0.25):
        self.emit, self.total, self.every = emit, int(total), every
        self.done, self.name, self.last = 0, None, float("-inf")
        self.pull = "tracking"  # the stage frames pulled before a tracker's first output count under (v4.43)
        self.base = 0  # the frames done before this scene
        self.tracked = None  # the scene's frames a streaming tracker says are done (tracked()); None = the frames it pulled
        self.t0 = self.t = time.monotonic()
        self.spent = {}  # stage -> seconds (a stage repeats per scene: summed)
        self.trace, self.cuts = [], []  # paw-svg5: queued for the next event
        self.keeps = False  # paw-0z9: a Track that has frames to track: a stop that keeps them can be asked (stop)
        self.stop = False   # asked (serve's cancel with keep): no frame more, what is tracked is finished as the result

    def sample(self, t_ms, v):
        """A frame's live value (paw-svg5: frame change, the tagger's tag count ...), sent with the next event."""
        self.trace.append([int(t_ms), None if v is None else round(float(v), 3)])

    def cut(self, t_ms):
        """A cut just found (paw-svg5), sent with the next event."""
        self.cuts.append(int(t_ms))

    def __call__(self, done=None, total=None, stage=None, force=False, extra=None):
        if done is not None:
            self.done = int(done)
        if total is not None:
            self.total = int(total)
        if stage is not None and stage != self.name:
            self._clock()
            self.name, force = stage, True
        now = time.monotonic()
        if not force and now - self.last < self.every:
            return
        self.last = now
        ev = {"type": "progress", "done": self.done, "total": max(self.total, self.done)}
        if self.name:
            ev["stage"] = self.name
        if self.trace:
            ev["trace"], self.trace = self.trace, []
        if self.cuts:
            ev["cuts"], self.cuts = self.cuts, []
        self.emit({**ev, **extra} if extra else ev)

    def _clock(self):
        now = time.monotonic()
        if self.name is not None:
            self.spent[self.name] = self.spent.get(self.name, 0.0) + now - self.t
        self.t = now

    def table(self):
        """-> [[stage, seconds]] in first-seen order, the running stage counted up to now."""
        self._clock()
        return [[k, round(v, 2)] for k, v in self.spent.items()]


def stage(name):
    """A tracker's stage change for the running job (no-op outside a track)."""
    if CURRENT is not None:
        CURRENT(stage=name)


def beat(**extra):
    """paw-eeod: work goes on (a tracker's output frame): a progress event at the cadence with the same counts, so the
    app's stall watchdog hears from a scene that is tracked before any of its rows go out. extra: fields of this event."""
    if CURRENT is not None:
        CURRENT(extra=extra)


def tracked(n):
    """The scene's first n frames are tracked: they are its done count, not the frames pulled (the held-drawings check reads up
    to 5 s ahead of the tracker: counted as done, that burst made the time left far too short)."""
    if CURRENT is not None:
        CURRENT.tracked, CURRENT.done = n, CURRENT.base + n


def stopping():
    """paw-0z9: the owner stopped this Track and keeps what is tracked: a loop over frames ends here."""
    return CURRENT is not None and CURRENT.stop


def due():
    """Whether the running job's next event would go out now (what costs something to make is made only then)."""
    return CURRENT is not None and time.monotonic() - CURRENT.last >= CURRENT.every


def sample(t_ms, v):
    """paw-svg5: a frame's live value for the running job (no-op outside a track)."""
    if CURRENT is not None:
        CURRENT.sample(t_ms, v)


def pulling(name):
    """v4.43: the frames the tracker pulls from now on count under this stage (a buffering tracker: "reading"). paw-s00ph:
    None = its pulls are no progress (it reads ahead of its work: SAM's prefetch); its rows are."""
    if CURRENT is not None:
        CURRENT.pull = name
        CURRENT(stage=name)


@contextmanager
def sub(name):
    """v4.43: a stage inside whatever runs (a model load, the tagger): the stage before comes back after it, so a
    load in the middle of a scene never names the rest of the scene."""
    p = CURRENT
    prev = p.name if p is not None else None
    stage(name)
    try:
        yield
    finally:
        if p is not None and prev is not None:
            p(stage=prev)


STEPS = 1000


@contextmanager
def steps(name):
    """v4.42: a stage that counts its own work (the motion groups): while it runs done / total are its share done out
    of STEPS, so the app's bar moves; yields tick(frac 0..1). The job's counts come back after (the next stage's
    events carry them)."""
    p = CURRENT
    if p is None:
        yield lambda f, **extra: None
        return
    done, total = p.done, p.total
    p(0, STEPS, stage=name)
    try:  # extra (v4.44): fields of this event (the shaft pass's t_ms + outline); such a tick always goes out
        yield lambda f, **extra: p(min(STEPS, int(f * STEPS)), STEPS, force=f >= 1 or bool(extra), extra=extra)
    finally:
        p.done, p.total = done, total
