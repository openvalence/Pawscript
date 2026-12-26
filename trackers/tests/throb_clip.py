"""A synthetic throbbing clip for pawtrack/throb.py: a textured body on a textured background with a pink penis-like
capsule on it that twitches (a quick lift and stretch, a slower return) on known, irregular frames (gaps 300..1200 ms,
sizes 0.5..1); optionally the body strokes (moves and tilts), the camera pans and zooms, and the clip is on twos.
Numbers only (tests and experiments/throbmask/synth_eval.py)."""
import cv2
import numpy as np

W, H, FPS = 640, 360, 30
BASE = np.array([300.0, 210.0])   # the penis's root on the body (body coordinates = frame coordinates at rest)
L0, R0, ANG0 = 110.0, 13.0, np.deg2rad(-20.0)   # its length, half width, angle (image y down: negative = pointing up-right)
LIFT, STRETCH, TAU_MS = np.deg2rad(9.0), 0.07, 120.0   # a size-1 twitch: lifts this much, stretches this much, decays so
SWELL = 0.18   # and thickens this much: its area grows by about a quarter
PINK = np.array([170.0, 80.0, 230.0])   # BGR


def _texture(rng, h, w, blur, lo, hi):
    x = cv2.GaussianBlur(rng.uniform(0, 1, (h, w)).astype(np.float32), (0, 0), blur)
    x = (x - x.min()) / max(1e-6, np.ptp(x))
    return lo + (hi - lo) * x


def schedule(dur_ms, seed=0, first_ms=700.0, gap=(300.0, 1200.0), size=(0.5, 1.0)):
    """Twitch onsets on frames: (frame indices, sizes), gaps uniform in `gap` ms, the first after first_ms."""
    rng = np.random.default_rng(seed)
    t, fr, sz = first_ms, [], []
    while t < dur_ms - 400:
        fr.append(int(round(t * FPS / 1000)))
        sz.append(float(rng.uniform(*size)))
        t += rng.uniform(*gap)
    return fr, sz


def twitch(n, frames, sizes):
    """Twitch strength per frame: jumps to its size on the onset frame, decays with TAU_MS (fast up, slower back)."""
    s = np.zeros(n)
    t = np.arange(n) * 1000.0 / FPS
    for k, a in zip(frames, sizes):
        s[k:] = np.maximum(s[k:], a * np.exp(-(t[k:] - t[k]) / TAU_MS))
    return s


def _sim(tx, ty, rot, sc, cx=W / 2, cy=H / 2):
    c, s = sc * np.cos(rot), sc * np.sin(rot)
    return np.array([[c, -s, cx - c * cx + s * cy + tx], [s, c, cy - s * cx - c * cy + ty]], np.float32)


def motion(i, n, stroke=False, pan=False):
    """(body similarity, camera similarity) at frame i (2x3, body / world px -> frame px)."""
    t = i / FPS
    Bm = _sim(28 * np.sin(2 * np.pi * 1.3 * t), 10 * np.sin(2 * np.pi * 1.3 * t + 1), np.deg2rad(3) * np.sin(2 * np.pi * 1.3 * t + 0.5), 1.0) if stroke else _sim(0, 0, 0, 1)
    Cm = _sim(-90 * i / max(1, n - 1), 25 * i / max(1, n - 1), 0, 1 + 0.15 * i / max(1, n - 1)) if pan else _sim(0, 0, 0, 1)
    return Bm, Cm


def _then(A, B):
    """A then B (2x3 each): x -> B(A(x))."""
    return np.c_[B[:, :2] @ A[:, :2], B[:, :2] @ A[:, 2] + B[:, 2]].astype(np.float32)


def small_after(onset_ms, a, near=0.2):
    """When a twitch of size a (alone) is back within `near` of its height: where its size is at the small end."""
    return onset_ms + TAU_MS * np.log(1 / near)


def penis_axis(s):
    ang, L = ANG0 - LIFT * s, L0 * (1 + STRETCH * s)
    return BASE, BASE + L * np.array([np.cos(ang), np.sin(ang)])


def render(path, n=360, frames=(), sizes=(), stroke=False, pan=False, twos=False, noise=3.0, seed=0, swell=SWELL, cover=False):
    """Write the clip; -> onset times (ms) as they show (on twos: on the next drawing). swell: a size-1 twitch thickens the
    shaft by this share; cover: the body's skin slides over the shaft's lower half and back at 1.3 Hz (the stroke's rate)."""
    rng = np.random.default_rng(seed)
    pad = 160
    bg = np.dstack([_texture(rng, H + 2 * pad, W + 2 * pad, 3, 30, 100)] * 3) * [1.0, 1.1, 1.2]
    tex = np.dstack([_texture(rng, H, W, 1.5, 80, 140), _texture(rng, H, W, 1.5, 110, 170), _texture(rng, H, W, 1.5, 150, 210)])
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    body = (((xx - 310) / 230) ** 2 + ((yy - 200) / 150) ** 2 <= 1).astype(np.float32)
    st = twitch(n, frames, sizes)
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    shade = 0.85 + 0.15 * _texture(rng, H, W, 4, 0, 1)
    frame = None
    for i in range(n):
        if frame is None or not (twos and i % 2):
            a, b = penis_axis(st[i])
            u = (b - a) / np.linalg.norm(b - a)
            px, py = xx - a[0], yy - a[1]
            along = np.clip(px * u[0] + py * u[1], 0, np.linalg.norm(b - a))
            d = np.hypot(px - along * u[0], py - along * u[1])
            pm = np.clip(R0 * (1 + swell * st[i]) - d + 0.5, 0, 1)[..., None]
            if cover:
                pm = pm * (px * u[0] + py * u[1] > 0.25 * L0 * (1 + np.sin(2 * np.pi * 1.3 * i / FPS)) - 14)[..., None]
            layer = tex * (1 - pm) + PINK * shade[..., None] * pm
            alpha = np.maximum(body, pm[..., 0])
            Bm, Cm = motion(i, n, stroke, pan)
            lw = cv2.warpAffine(layer.astype(np.float32), Bm, (W, H), borderMode=cv2.BORDER_REFLECT)
            aw = cv2.warpAffine(alpha, Bm, (W, H))[..., None]
            world = bg[pad:pad + H, pad:pad + W] * (1 - aw) + lw * aw
            # the camera sees the world (background with the body on it): a bigger background behind its pan
            big = bg.copy()
            big[pad:pad + H, pad:pad + W] = world
            frame = cv2.warpAffine(big.astype(np.float32), _then(_sim(-pad, -pad, 0, 1, 0, 0), Cm), (W, H), borderMode=cv2.BORDER_REFLECT)
        vw.write(np.clip(frame + rng.normal(0, noise, frame.shape), 0, 255).astype(np.uint8))
    vw.release()
    return [(k + (k % 2 if twos else 0)) * 1000.0 / FPS for k in frames]


def seed_poly(i, n, stroke=False, pan=False):
    """The resting penis's outline on frame i (normalized), as the owner would paint it: {poly, t_ms}."""
    a, b = penis_axis(0.0)
    u = (b - a) / np.linalg.norm(b - a)
    v = np.array([-u[1], u[0]])
    P = np.array([a + R0 * v, b + R0 * v, b - R0 * v, a - R0 * v])
    Bm, Cm = motion(i, n, stroke, pan)
    M = _then(Bm, Cm)
    Q = P @ M[:, :2].T + M[:, 2]
    return {"poly": [[float(x) / W, float(y) / H] for x, y in Q], "t_ms": i * 1000.0 / FPS}


def pink_masks(crops, seed, roi, model="small", tick=lambda: None):
    """A stand-in for SAM on this clip: the pink pixels (R - G > 100, B > 120), the component nearest the crop center;
    tick() per crop, as SAM per frame."""
    out = []
    for c in crops:
        tick()
        c = c.astype(np.int16)
        m = (((c[..., 2] - c[..., 1]) > 100) & (c[..., 0] > 120)).astype(np.uint8)
        k, lab, stats, cen = cv2.connectedComponentsWithStats(m)
        if k < 2:
            out.append(None)
            continue
        j = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        out.append(lab == j)
    return out, np.ones(len(crops))


def score(found, truth, tol_ms):
    """-> (tp, fp, fn, signed offsets ms of the matched ones); greedy nearest within tol_ms, one to one."""
    pairs = sorted((abs(f - g), i, j, f - g) for i, f in enumerate(found) for j, g in enumerate(truth) if abs(f - g) <= tol_ms)
    ui, uj, off = set(), set(), []
    for _, i, j, e in pairs:
        if i not in ui and j not in uj:
            ui.add(i); uj.add(j); off.append(e)
    return len(off), len(found) - len(off), len(truth) - len(off), off
