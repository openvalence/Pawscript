"""A rendered licking shot (tests/test_shaft.py, vNEXT pair measure): a textured shaft at an angle with a rounded tip of its own
shade (the glans), a flat-colored tongue (a deforming blob) coming out of a head, sliding along the shaft's upper side and
lifting off it near the top of every stroke; `off`: the same picture moved so the base is off screen (bottom right).
Truth per frame: the tongue's contact place along the shaft (0 base .. 1 tip of the full length), in contact or not."""
import math

import numpy as np

W, H = 640, 360
L, WID = 240.0, 40.0                     # the shaft's full length (base to tip end) and width, px
ANG = math.radians(-28)                  # the axis base -> tip (screen, y down): up and to the left
U = np.array([-math.cos(ANG), math.sin(ANG)])
NRM = np.array([U[1], -U[0]])            # the shaft's upper side
SHAFT_C, TIP_C, TONGUE_C, HEAD_C, BG_C = (90, 140, 210), (120, 110, 235), (150, 90, 230), (90, 160, 90), (45, 45, 45)
IDS = {"c2_penis": 1, "c1_head": 4, "c1_tongue": 5}
GROUPS = [{"name": k, "id": v, "who": k[:2], "part": k.split("_")[1], "t_ms": 0.0} for k, v in IDS.items()]
N, PERIOD = 240, 48                      # frames (24 fps), frames per stroke
LIFT = 0.18                              # the share of each stroke (around its top) the tongue is off the shaft
GAP = 22.0                               # px off the surface while lifted


def base(off=False):
    return np.array([470.0, 300.0]) + ([180.0, 72.0] if off else [0.0, 0.0])


def state(i):
    """-> {f: the tongue's contact place (0 base .. 1 tip), lift (px off the surface), sq (its squash 0..1)}."""
    ph = 2 * math.pi * i / PERIOD
    f = 0.55 + 0.35 * math.sin(ph)                    # 0.2 .. 0.9 along the shaft
    top = (ph / (2 * math.pi)) % 1.0                  # 0.25 = the top of the stroke
    lift = GAP if abs(top - 0.25) < LIFT / 2 else 0.0
    return {"f": f, "lift": lift, "sq": 0.5 + 0.5 * math.sin(3.1 * ph)}


def truth(i, off=False):
    """seen: the tongue wholly in the picture."""
    s = state(i)
    c, ax, _ = _tongue(s, off)
    return {"f": s["f"], "contact": s["lift"] == 0.0, "seen": bool(ax[0] <= c[0] <= W - ax[0] and ax[0] <= c[1] <= H - ax[0])}


def _tongue(s, off):
    """The tongue's ellipse: center, axes, angle (degrees)."""
    a, b = 34 + 6 * s["sq"], 13 - 3 * s["sq"]
    c = base(off) + s["f"] * L * U + NRM * (WID / 2 + b - 3 + s["lift"])
    return c, (a, b), math.degrees(math.atan2(U[1], U[0]))


def frame(i, off=False):
    import cv2
    s = state(i)
    img = np.full((H, W, 3), BG_C, np.uint8)
    rng = np.random.default_rng(3)
    tex = cv2.GaussianBlur(rng.integers(0, 2, (H * 2, W * 2)).astype(np.float32), (0, 0), 2.0)   # fixed to the shaft (it does not move)
    b, tip = base(off), base(off) + (L - WID / 2) * U
    sh = np.zeros((H, W), np.uint8)
    cv2.line(sh, tuple(np.round(b).astype(int)), tuple(np.round(tip).astype(int)), 1, int(WID))
    tp = np.zeros((H, W), np.uint8)
    cv2.circle(tp, tuple(np.round(tip).astype(int)), int(WID / 2), 1, -1)
    k = sh.astype(bool) & ~tp.astype(bool)
    t = tex[:H, :W]
    img[k] = (np.asarray(SHAFT_C, np.float32) * (0.75 + 0.5 * (t[k, None] - 0.5))).clip(0, 255).astype(np.uint8)
    img[tp.astype(bool)] = TIP_C
    hc = base(off) + 0.55 * L * U + NRM * 120
    cv2.ellipse(img, tuple(np.round(hc).astype(int)), (70, 60), 0, 0, 360, HEAD_C, -1)
    c, ax, ang = _tongue(s, off)
    root = hc - NRM * 50
    cv2.line(img, tuple(np.round(root).astype(int)), tuple(np.round(c).astype(int)), TONGUE_C, int(2 * ax[1]))
    cv2.ellipse(img, tuple(np.round(c).astype(int)), tuple(int(round(v)) for v in ax), ang, 0, 360, TONGUE_C, -1)
    return img


def pts(i, off=False):
    """The overlay `pts`: the shaft's members (in frame), the head's, the tongue's ([x, y, visible, 0, 0, id])."""
    s = state(i)
    out = []

    def add(p, gid):
        out.append([round(p[0] / W, 4), round(p[1] / H, 4), int(0 <= p[0] < W and 0 <= p[1] < H), 0, 0, gid])
    for f in np.linspace(0.05, 0.9, 8):
        for a in (-0.25, 0.25):
            add(base(off) + f * L * U + a * WID * NRM, IDS["c2_penis"])
    hc = base(off) + 0.55 * L * U + NRM * 120
    for a in np.linspace(0, 2 * math.pi, 8, endpoint=False):
        add(hc + 40 * np.array([math.cos(a), math.sin(a)]), IDS["c1_head"])
    c, _, _ = _tongue(s, off)
    for d in (-15, 0, 15):
        add(c + d * U, IDS["c1_tongue"])
    return out


def clip(off=False):
    return np.arange(N) * 1000 / 24, [pts(i, off) for i in range(N)], [dict(g) for g in GROUPS]


def paint(img, inset=2):
    """The owner's paintings on one frame: the shaft (with its tip), the head, the tongue -> {part: poly 0..1}."""
    import cv2
    col = lambda c: np.all(np.abs(img.astype(int) - c) <= 2, axis=2)
    lo = np.array(SHAFT_C) * 0.45
    shaft = (np.all(img >= lo.astype(int) - 2, axis=2) & (img[..., 2] > img[..., 1] + 20)) & ~col(TONGUE_C)
    out = {}
    for part, m in (("penis", shaft), ("head", col(HEAD_C)), ("tongue", col(TONGUE_C))):
        m = cv2.erode(m.astype(np.uint8), np.ones((2 * inset + 1,) * 2, np.uint8))
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        out[part] = (max(cs, key=cv2.contourArea).reshape(-1, 2) / [W, H]).round(4).tolist()
    return out


def oracle(off=False):
    """sam2_mask's painted path with perfect masks: each object's part drawn alone."""
    import cv2

    def masks(i):
        s = state(i)
        b, tip = base(off), base(off) + (L - WID / 2) * U
        sh = np.zeros((H, W), np.uint8)
        cv2.line(sh, tuple(np.round(b).astype(int)), tuple(np.round(tip).astype(int)), 1, int(WID))
        cv2.circle(sh, tuple(np.round(tip).astype(int)), int(WID / 2), 1, -1)
        tg = np.zeros((H, W), np.uint8)
        c, ax, ang = _tongue(s, off)
        cv2.ellipse(tg, tuple(np.round(c).astype(int)), tuple(int(round(v)) for v in ax), ang, 0, 360, 1, -1)
        hd = np.zeros((H, W), np.uint8)
        cv2.ellipse(hd, tuple(np.round(base(off) + 0.55 * L * U + NRM * 120).astype(int)), (70, 60), 0, 0, 360, 1, -1)
        return {"penis": sh.astype(bool) & ~tg.astype(bool), "tongue": tg.astype(bool), "head": hd.astype(bool) & ~tg.astype(bool)}

    def track(frames, roi, p):
        for t, _img in frames:
            ms = masks(int(round(t * 24 / 1000)))
            out = [ms.get(o["part"], np.zeros((H, W), bool)) for o in p["groups"]]
            yield t, {"value": None, "channels": {}, "confidence": 1.0}, {"raw": (out, [1.0] * len(out))}
    return track


def place(ch, i):
    """The contact place read from the raw facts along the shaft's own mask axis (base bx, by -> entry ex, ey, which is the
    tip end: nothing goes in) as a share of the base-to-tip-end length -> float (NaN: not read)."""
    b = np.array([ch["bx"][i] * W, ch["by"][i] * H])
    e = np.array([ch["ex"][i] * W, ch["ey"][i] * H])
    c = np.array([ch["on_x"][i] * W, ch["on_y"][i] * H])
    v = e - b
    return float((c - b) @ v / max(v @ v, 1e-9))
