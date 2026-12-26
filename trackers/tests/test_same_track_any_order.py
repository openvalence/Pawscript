"""paw-4vp4: Track gives the same result whatever ran before it in the process. serve runs every job on one worker thread,
and GrabCut (the tagger's part outlines, partlabel.grabcut) draws its GMM start from OpenCV's per-thread RNG, which was
never reset: each earlier GrabCut (another job, a soft-cut refill) moved every later outline, so the pinned group's seed
points and the whole track. Two jobs on one thread, both orders, through points.wrap's tagger seeding (a mocked tagger, a
fake runner: no models)."""
import cv2
import numpy as np

from pawtrack import partlabel
from pawtrack.points import wrap
from pawtrack.trackers import NOTES

WHOLE = {"kind": "box", "x": 0.0, "y": 0.0, "w": 1.0, "h": 1.0}
P = {"axis": "vertical", "axis_x0": 0.5, "axis_y0": 0.3, "axis_x1": 0.5, "axis_y1": 0.7, "gap_ms": 1000, "primary": "auto",
     "box_seed": "grid", "box_points": 64, "reseed_every_ms": 1000, "retire_ms": 2000, "max_points": 0, "held_input": "off",
     "seed_frame": "first", "sem_groups": True}


def scene(seed):
    """A textured frame with a textured blob of another color, and the tagger's CAM for it (blob + heat on a 9 x 16 grid)."""
    rng = np.random.default_rng(seed)
    img = cv2.GaussianBlur(rng.integers(0, 255, (180, 320, 3), dtype=np.uint8), (5, 5), 0)
    cx, cy = 120 + 40 * seed, 80 + 10 * seed
    obj = np.zeros(img.shape[:2], np.uint8)
    cv2.ellipse(obj, (cx, cy), (45, 30), 20, 0, 360, 1, -1)
    tint = cv2.GaussianBlur(rng.integers(0, 255, img.shape, dtype=np.uint8), (9, 9), 0) // 2 + np.uint8([30, 90, 40])
    img[obj > 0] = tint[obj > 0]
    yy, xx = np.mgrid[0:9, 0:16]
    heat = np.exp(-(((xx + 0.5) * 20 - cx) ** 2 + ((yy + 0.5) * 20 - cy) ** 2) / (2 * 30.0 ** 2)).astype(np.float32)
    return img, heat >= 0.3, heat


def job(monkeypatch, seed):
    img, blob, cam = scene(seed)

    def sem_regions(bgr, box, heat=None, **kw):
        heat["penis"] = cam
        return {"penis": blob}, {"penis": {"label": "penis", "source": "cam", "score": 0.9, "peak": [0.4, 0.4], "cells": int(blob.sum())}}
    monkeypatch.setattr(partlabel, "sem_regions", sem_regions)
    run = lambda fr, s, reseed=None: ((t, s.copy(), np.ones(len(s), bool), np.ones(len(s)), np.ones(len(s))) for t, _ in fr)
    NOTES.clear()
    out = list(wrap(run, WHOLE, [(k * 33, img) for k in range(30)], P, lambda vp, cf: 1.0, None, work_wh=(160, 90)))
    rec = next(n for n in NOTES if n["code"] == "group_labels")["data"]["groups"]["sem_penis"]
    assert rec["source"] == "grabcut"
    return rec["mask_px"], out[0][2]["pts"]


def test_a_job_seeds_the_same_after_any_other(monkeypatch):
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: True)
    monkeypatch.setattr(partlabel, "sam_ready", lambda: False)
    monkeypatch.setattr(partlabel, "SHAPE", "grabcut")
    a1, b2 = job(monkeypatch, 0), job(monkeypatch, 1)    # one thread (serve's worker): A then B
    b1, a2 = job(monkeypatch, 1), job(monkeypatch, 0)    # then B then A
    assert b1 == b2 and a1 == a2
