"""Progress events: a wall-clock cadence and a stage per change (pawtrack/progress.py, PROTOCOL.md progress v4.1)."""
import pawtrack.progress as pr
from test_cli import BOX, CUT_MS, DUR_MS, run, video  # noqa: F401  (video: the session fixture)


def test_throttle_and_stages(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(pr.time, "monotonic", lambda: now[0])
    out = []
    p = pr.Progress(out.append, total=100, every=0.5)
    p(1)                          # the first one always goes
    p(2)                          # within 0.5 s: dropped
    now[0] += 0.6
    p(3)
    p(4, stage="tracking")        # a stage change goes at once
    p(5, stage="tracking")
    p(9, total=8, force=True)     # total never below done
    assert out == [{"type": "progress", "done": 1, "total": 100}, {"type": "progress", "done": 3, "total": 100},
                   {"type": "progress", "done": 4, "total": 100, "stage": "tracking"},
                   {"type": "progress", "done": 9, "total": 9, "stage": "tracking"}]
    pr.stage("groups")            # no job: nothing, no error
    pr.CURRENT = p
    try:
        pr.stage("groups")
    finally:
        pr.CURRENT = None
    assert out[-1]["stage"] == "groups" and out[-1]["done"] == 9


def test_track_reports_stages(video):  # noqa: F811
    code, ev, err = run({"cmd": "track", "video": video, "tracker": "lk_box", "start_ms": 0, "end_ms": DUR_MS, "roi": BOX, "params": {}})
    assert code == 0, err
    prog = [e for e in ev if e["type"] == "progress"]
    stages = [e.get("stage") for e in prog]
    assert stages[0] == "scenes" and "starting" in stages and stages[-2:] == ["points", "result"] and "tracking" in stages  # "scenes": no cuts, the detector first (v4.5); "result" last (v4.41)
    assert prog[-1]["done"] == prog[-1]["total"] > 0
    assert all(b["done"] >= a["done"] or b["stage"] != a["stage"] for a, b in zip(prog, prog[1:]))


def test_trace_and_cuts_ride_the_next_event_once(monkeypatch):
    """paw-svg5: queued frame values and cuts go out with the next event that is sent, each once."""
    now = [0.0]
    monkeypatch.setattr(pr.time, "monotonic", lambda: now[0])
    out = []
    p = pr.Progress(out.append, total=10, every=0.5)
    p(0)
    p.sample(0, 1.23456), p.sample(33, None), p.cut(33)
    p(1)                          # throttled: they wait
    now[0] += 0.6
    p(2)
    p(3, force=True)
    assert out[1] == {"type": "progress", "done": 2, "total": 10, "trace": [[0, 1.235], [33, None]], "cuts": [33]}
    assert "trace" not in out[2] and "cuts" not in out[2]


def test_scenes_and_flow_field_stream_live_data(video):  # noqa: F811
    """paw-svg5: the scene pass streams every frame's change and the cut as found; a buffering tracker (flow_field) streams the
    frames' change before its burst of rows, and its done never steps back (it went to the scene's start at the burst)."""
    code, ev, err = run({"cmd": "scenes", "video": video})
    assert code == 0, err
    prog = [e for e in ev if e["type"] == "progress"]
    tr = [p for e in prog for p in e.get("trace", [])]
    assert [t for t, _ in tr] == sorted({t for t, _ in tr}) and len(tr) >= 290  # every frame once, in order
    cuts = [c for e in prog for c in e.get("cuts", [])]
    assert len(cuts) == 1 and abs(cuts[0] - CUT_MS) <= 34
    v = dict(tr)
    assert v[cuts[0]] > 5 * sorted(x for x in v.values() if x is not None)[len(v) // 2]  # the cut frame's change towers over the median
    code, ev, err = run({"cmd": "track", "video": video, "tracker": "flow_field", "start_ms": 0, "end_ms": DUR_MS, "cuts": [round(CUT_MS)]})
    assert code == 0, err
    prog = [e for e in ev if e["type"] == "progress"]
    assert all(b["done"] >= a["done"] for a, b in zip(prog, prog[1:]) if a.get("stage") != "scenes"), [(e.get("stage"), e["done"]) for e in prog]
    assert len([p for e in prog for p in e.get("trace", [])]) >= 280
