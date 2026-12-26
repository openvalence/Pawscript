"""maskruns.Runs (paw-1x30v): what is read off a mask's runs is what reading every pixel gives, and mask_stats keeps its numbers
to the last bit."""
import time

import cv2
import numpy as np
import pytest

from pawtrack import shaft
from pawtrack.maskruns import Line, Runs
from pawtrack.trackers.sam2_mask import mask_stats


def blobs(rng, W, H, k=3):
    m = np.zeros((H, W), np.uint8)
    for _ in range(rng.integers(1, k + 1)):
        c, sz, a = (rng.uniform(0, W), rng.uniform(0, H)), (rng.uniform(4, W), rng.uniform(3, H / 2)), rng.choice([0, 90, 45, rng.uniform(0, 180)])
        (cv2.ellipse(m, (c, sz, float(a)), 1, -1) if rng.random() < 0.5 else
         cv2.fillPoly(m, [cv2.boxPoints((c, sz, float(a))).astype(np.int32)], 1))
    cv2.circle(m, (int(rng.uniform(0, W)), int(rng.uniform(0, H))), int(rng.integers(1, 12)), 0, -1)   # a hole or a bite
    return m > 0


def test_runs_read_what_every_pixel_reads():
    rng = np.random.default_rng(5)
    for i in range(300):
        W, H = [(160, 90), (97, 203), (320, 240)][i % 3]
        m = blobs(rng, W, H)
        ys, xs = np.nonzero(m)
        R = Runs.of(m)
        assert R.n == len(xs)
        if R.n < 3:
            continue
        assert all((a == b).all() for a, b in zip(R.pixels(), (xs, ys)))
        assert np.allclose(R.center(), [xs.mean(), ys.mean()], rtol=1e-12)
        assert np.allclose(R.cov(), np.cov(np.stack([xs, ys])), rtol=1e-9, atol=1e-9)
        a = rng.choice([0, np.pi / 2, rng.uniform(0, 7)])
        f = Line(rng.uniform(0, W, 2), (np.cos(a), np.sin(a)))
        g = Line((f.ox, f.oy), (-f.gy, f.gx))
        v, across = f(xs, ys), g(xs, ys)
        assert R.span(f) == (v.min(), v.max())
        t = rng.choice(v) if i % 2 else rng.uniform(v.min(), v.max())   # a pixel right on the limit is in
        assert R.upto(f, t).n == (v <= t).sum() and R.within(f, abs(t)).n == (np.abs(v) <= abs(t)).sum()
        assert all((p == q[v <= t]).all() for p, q in zip(R.upto(f, t).pixels(), (xs, ys)))
        for q in (0, 1, 5, 50, 99, 100):
            assert R.percentile(f, q) == pytest.approx(np.percentile(v, q), abs=1e-9)
        edges = np.arange(np.floor(v.min()), v.max() + 1, rng.uniform(1, 9))
        px = R.outermost(f, edges)
        assert m[px[1], px[0]].all()
        slot, some = np.searchsorted(edges, v, "right"), np.searchsorted(edges, f(*px), "right")
        for k in np.unique(slot):   # every slice's outermost pixels are among them
            assert g(*px)[some == k].max() == across[slot == k].max() and g(*px)[some == k].min() == across[slot == k].min()
        x, y = int(rng.integers(0, W)), int(rng.integers(0, H))
        assert R.distance(x, y) == pytest.approx(cv2.distanceTransform((~m).view(np.uint8), cv2.DIST_L2, 3)[y, x], rel=1e-5)
    assert Runs.of(np.zeros((9, 9), bool)).n == 0


def pixel_stats(mask):
    """mask_stats' numbers as they were read before paw-1x30v: every pixel of the mask, cv2.moments of the whole picture."""
    H, W = mask.shape
    m = cv2.moments(mask.view(np.uint8), binaryImage=True)
    cx, cy = m["m10"] / m["m00"], m["m01"] / m["m00"]
    (l2, l1), vecs = np.linalg.eigh(np.array([[m["mu20"], m["mu11"]], [m["mu11"], m["mu02"]]]) / m["m00"])
    u, length = vecs[:, 1], np.sqrt(12 * max(l1, 0))
    ys, xs = np.nonzero(mask)
    s = (xs - cx) * u[0] + (ys - cy) * u[1]
    if np.dot(np.array([cx, cy]) - u * length / 2 - [cx, cy], u) > 0:
        s = -s
    across = (ys - cy) * u[0] - (xs - cx) * u[1]
    b = np.clip(((s / length + 0.5) * 30).astype(int), 0, 29)
    hi, lo = np.full(30, -np.inf), np.full(30, np.inf)
    np.maximum.at(hi, b, across)
    np.minimum.at(lo, b, across)
    prof = np.where(hi >= lo, hi - lo + 1, 0)
    return {"centroid_x": cx / W, "centroid_y": cy / H, "area": m["m00"] / (W * H), "axis_len": length / H,
            "axis_width": np.sqrt(12 * max(l2, 1e-6)) / H, "bulge": float(prof[:10].max() / np.percentile(prof[prof > 0], 25))}


def test_mask_stats_to_the_last_bit():
    rng = np.random.default_rng(7)
    seen = 0
    for i in range(300):
        m = blobs(rng, *[(160, 90), (97, 203), (320, 240)][i % 3])
        if m.sum() < 20:
            continue
        got, want = mask_stats(m, "auto")[0], pixel_stats(m)
        assert {k: got[k] for k in want} == want
        seen += 1
    assert seen > 250


def test_a_big_mask_costs_little_more_than_a_small_one():
    """The measure's time follows the mask's height, not its area. Before: 9 -> 37 ms (stats), 12 -> 300 ms (shaft)."""
    def rod(L, B):
        return cv2.fillPoly(np.zeros((1440, 1920), np.uint8), [cv2.boxPoints(((960, 720), (L, B), 23)).astype(np.int32)], 1) > 0

    def best(f, *a):
        t = []
        for _ in range(5):
            t0 = time.perf_counter()
            f(*a)
            t.append(time.perf_counter() - t0)
        return min(t)
    big, recv = rod(1500, 600), rod(200, 1200)
    every = best(np.nonzero, big)   # only listing its pixels, on this machine now
    assert best(mask_stats, big, "auto") < 2 * every
    fm = shaft.frame_measure(big, recv)
    assert best(shaft.frame_measure, big, recv, 1.0, shaft.axis_hint(None, fm, 1920, 1440), fm["w"]) < 3 * every   # was ~40 x
