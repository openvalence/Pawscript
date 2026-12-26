"""A synthetic winking clip for pawtrack/wink.py: throb_clip's textured body and background with a hole on it (a mauve,
folded ring around a dark opening) that clenches on known, irregular frames (a radial pull toward its middle: the ring
tightens and the opening nearly shuts in one frame, then opens again slower), gaps 400..1500 ms, sizes 0.5..1; or a
steady rhythm (rhythm(): 1..2 Hz) whose clenches close over a few frames, hold and open slowly (shape); optionally
the body strokes, the camera pans and zooms, and the clip is on twos or threes. Numbers only (tests and
experiments/wink/synth_eval.py)."""
import cv2
import numpy as np

import throb_clip as tc

W, H, FPS = tc.W, tc.H, tc.FPS
HOLE = np.array([310.0, 205.0])   # the opening's middle on the body (body coordinates = frame coordinates at rest)
R0, RING, PULL = 12.0, 2.6, 0.6   # the opening's radius, the ring's (x R0), how far a size-1 clench pulls in at the middle
TAU_MS = 160.0                     # the opening again: decays so
MAUVE = np.array([115.0, 55.0, 125.0])   # BGR


def schedule(dur_ms, seed=0, size=(0.5, 1.0)):
    return tc.schedule(dur_ms, seed=seed, gap=(400.0, 1500.0), size=size)


def rhythm(dur_ms, hz, seed=0, size=(0.5, 1.0)):
    """A steady rhythm: a clench every 1 / hz s (+-5 %)."""
    return tc.schedule(dur_ms, seed=seed, gap=(950.0 / hz, 1050.0 / hz), size=size)


def _ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def one(n, k, shape=None):
    """One clench from frame k, strength 0..1 per frame. shape None: shut on frame k, open again with TAU_MS; else
    (close frames, hold ms, open ms): eased shut over close frames (fastest at their middle), held, eased open."""
    u = (np.arange(n) - k) * 1000.0 / FPS
    if shape is None:
        return np.where(u >= 0, np.exp(-np.maximum(u, 0) / TAU_MS), 0.0)
    c, hold, opn = shape
    c *= 1000.0 / FPS
    return np.where(u >= 0, _ease(u / c), 0.0) * (1 - _ease((u - c - hold) / opn))


def clench(n, frames, sizes, shape=None):
    """Clench strength per frame (one()'s, the strongest where two overlap)."""
    s = np.zeros(n)
    for k, a in zip(frames, sizes):
        s = np.maximum(s, a * one(n, k, shape))
    return s


def render(path, n=360, frames=(), sizes=(), stroke=False, pan=False, step=1, noise=3.0, seed=0, shape=None):
    """Write the clip; -> clench times (ms) as they show: the drawing (every step-th frame) nearest the middle of its close,
    each drawing weighted by how far it shrinks the hole (log scale; a one-frame shut: its drawing). A close over several
    drawings has no one frame: two of them can shrink it about as much (score those within a drawing)."""
    rng = np.random.default_rng(seed)
    pad = 160
    bg = np.dstack([tc._texture(rng, H + 2 * pad, W + 2 * pad, 3, 30, 100)] * 3) * [1.0, 1.1, 1.2]
    tex = np.dstack([tc._texture(rng, H, W, 1.5, 80, 140), tc._texture(rng, H, W, 1.5, 110, 170), tc._texture(rng, H, W, 1.5, 150, 210)])
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    body = (((xx - 310) / 230) ** 2 + ((yy - 200) / 150) ** 2 <= 1).astype(np.float32)
    dx, dy = xx - HOLE[0], yy - HOLE[1]
    rr, th = np.hypot(dx, dy), np.arctan2(dy, dx)
    ring = np.clip((RING * R0 - rr) / 2 + 0.5, 0, 1)[..., None]
    fold = (0.8 + 0.2 * np.cos(14 * th))[..., None]   # the pucker's radial folds
    hole = np.clip((R0 - np.hypot(dx, 1.3 * dy)) / 2 + 0.5, 0, 1)[..., None]   # the opening: a little wider than tall
    skin = (tex * (1 - ring) + MAUVE * fold * ring) * (1 - hole) + 18 * hole
    st = clench(n, frames, sizes, shape)
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    frame = None
    for i in range(n):
        if frame is None or i % step == 0:
            g = 1 - PULL * st[i] * np.exp(-(rr / (RING * R0)) ** 2)   # sample farther out: the ring and opening pulled in
            layer = cv2.remap(skin.astype(np.float32), (HOLE[0] + dx / g).astype(np.float32), (HOLE[1] + dy / g).astype(np.float32), cv2.INTER_LINEAR)
            Bm, Cm = tc.motion(i, n, stroke, pan)
            lw = cv2.warpAffine(layer, Bm, (W, H), borderMode=cv2.BORDER_REFLECT)
            aw = cv2.warpAffine(body, Bm, (W, H))[..., None]
            world = bg[pad:pad + H, pad:pad + W] * (1 - aw) + lw * aw
            big = bg.copy()
            big[pad:pad + H, pad:pad + W] = world
            frame = cv2.warpAffine(big.astype(np.float32), tc._then(tc._sim(-pad, -pad, 0, 1, 0, 0), Cm), (W, H), borderMode=cv2.BORDER_REFLECT)
        vw.write(np.clip(frame + rng.normal(0, noise, frame.shape), 0, 255).astype(np.uint8))
    vw.release()
    d = np.arange(0, n, step)
    shuts = lambda k: np.maximum(np.diff(-np.log(1 - PULL * one(n, k, shape)[d]), prepend=0.0), 0)
    return [float(d[np.argmin(np.abs(d - d @ shuts(k) / shuts(k).sum()))] * 1000.0 / FPS) for k in frames]


def seed_poly(i, n, stroke=False, pan=False):
    """The resting hole's outline (its ring) on frame i (normalized), as the owner would paint it: {poly, t_ms}."""
    a = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    P = HOLE + RING * R0 * np.c_[np.cos(a), np.sin(a)]
    Bm, Cm = tc.motion(i, n, stroke, pan)
    M = tc._then(Bm, Cm)
    Q = P @ M[:, :2].T + M[:, 2]
    return {"poly": [[float(x) / W, float(y) / H] for x, y in Q], "t_ms": i * 1000.0 / FPS}


def hole_masks(crops, seed, roi, model="small", tick=lambda: None):
    """A stand-in for SAM on this clip: the ring and its opening (mauve: G < 85 and R - G > 30; or dark: every channel
    < 50), the component nearest the crop center; tick() per crop, as SAM per frame."""
    out = []
    for c in crops:
        tick()
        c = c.astype(np.int16)
        m = (((c[..., 1] < 85) & (c[..., 2] - c[..., 1] > 30)) | (c.max(2) < 50)).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        k, lab, stats, cen = cv2.connectedComponentsWithStats(m)
        if k < 2:
            out.append(None)
            continue
        h, w = m.shape
        j = 1 + int(np.argmin([np.hypot(*(cen[q] - [w / 2, h / 2])) - 0.01 * stats[q, cv2.CC_STAT_AREA] for q in range(1, k)]))
        out.append(lab == j)
    return out, np.ones(len(crops))


score = tc.score

if __name__ == "__main__":   # dev/wink-check.mjs: python trackers/tests/wink_clip.py <out.mp4> -> {clenches (ms), seed}, JSON
    import json
    import sys
    n = 300
    fr, sz = schedule(n * 1000 / FPS, seed=7)
    print(json.dumps({"clenches": [round(t) for t in render(sys.argv[1], n=n, frames=fr, sizes=sz)], "seed": seed_poly(0, n)}))
