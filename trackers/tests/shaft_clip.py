"""A rendered penetration shot with known inserted length (tests/test_shaft.py): a shaft (with a knot bulge) slides into
a partner body that hides what is inside, under a zooming, panning camera; a hand covers the middle of the shaft on some
frames; on others the shaft is pulled out and turned toward the camera (foreshortened, nothing inside); drawn on twos.
Also the points a seeded points tracker would report: the penis group's members on the shaft (hidden inside the partner
or under the hand), the partner's anus and hips, the own balls, the hand. Truth per frame: inserted fraction, knot state."""
import math

import numpy as np

W, H = 640, 360
L, WID = 200.0, 24.0                  # the shaft's full length and width (px at zoom 1)
KNOT_AT, KNOT_R = 0.25 * L, 0.8 * WID  # the knot bulge: center from the base, radius
EDGE = 320.0                          # the partner's entrance (the ellipse's left edge, x at zoom 1)
ELL = ((EDGE + 110, 180.0), (110, 120))
SHAFT_C, BODY_C, HAND_C, BG_C = (80, 200, 240), (150, 70, 60), (170, 190, 230), (40, 40, 40)
IDS = {"c1_penis": 4, "c2_anus": 5, "c2_hips": 6, "c1_balls": 7, "c2_hand_l": 8}
N, PERIOD = 240, 60                   # frames (24 fps), frames per stroke
HAND = range(150, 175)                # a hand over the middle of the shaft
FORE = range(200, 226)                # pulled out and turned toward the camera: foreshortened x0.6, nothing inside
PULL = range(226, 240)                # pulled out flat: the full length in view, the tip free
N_DEEP, HILT, HILT_D = 480, range(150, 250), 0.8 * L  # paw-4c48.13 the long shot: deep strokes, held deep ~4 s, then out
N_FULL, PUSH, ALL_IN = 144, range(60, 96), L + WID      # paw-8wf5c: one stroke, a push all the way in, held there (no mask)
ELL_FULL = ((EDGE + 160, 180.0), (160, 120))             # ... into a body deep enough to hide all of it
GROUPS = [{"name": k, "id": v, "who": k[:2], "part": k.split("_")[1], "t_ms": 0.0} for k, v in IDS.items()]


def state(i, deep=False):
    """The drawing of frame i (on twos) -> dict: d (inserted px), fs (foreshortening), cam (zoom, dx, dy), hand.
    deep (paw-4c48.13): the long shot (N_DEEP frames): strokes from fully out to 0.97 L inside, held 0.8 L deep over
    HILT, no hand, no foreshortening. deep "full" (paw-8wf5c, N_FULL frames): one stroke, then a push over PUSH until the whole
    shaft is inside (ALL_IN: its base cap past the entrance, nothing of it in view), held there to the end."""
    k = i - i % 2
    if deep == "full":
        d = 0.45 * L * (1 - math.cos(2 * math.pi * k / PERIOD)) if k < PUSH[0] else ALL_IN * min(1.0, (k - PUSH[0]) / len(PUSH))
        return {"d": d, "fs": 1.0, "z": 1 + 0.25 * math.sin(2 * math.pi * k / 90), "dx": 15 * math.sin(2 * math.pi * k / 70),
                "dy": 10 * math.cos(2 * math.pi * k / 110), "hand": False}
    if deep:
        d = HILT_D if k in HILT else 0.485 * L * (1 - math.cos(2 * math.pi * k / PERIOD))
        z = 1 + 0.25 * math.sin(2 * math.pi * k / 90)
        return {"d": d, "fs": 1.0, "z": z, "dx": 15 * math.sin(2 * math.pi * k / 70), "dy": 10 * math.cos(2 * math.pi * k / 110), "hand": False}
    d = 0.45 * L * (1 - math.cos(2 * math.pi * k / PERIOD))  # 0 .. 0.9 L inside
    fs = 1.0
    if k in FORE:
        d, fs = -30.0, 0.6
    if k in PULL:
        d = -70.0

    z = 1 + 0.25 * math.sin(2 * math.pi * k / 90)
    return {"d": d, "fs": fs, "z": z, "dx": 15 * math.sin(2 * math.pi * k / 70), "dy": 10 * math.cos(2 * math.pi * k / 110),
            "hand": k in HAND}


def truth(i, deep=False):
    """The shaft runs from its base cap (WID / 2 behind the base) to its tip cap (WID / 2 past the tip): full length
    L + WID; what is past the entrance is inside."""
    s = state(i, deep)
    r = WID / 2
    b = EDGE - L + s["d"]
    vis = max(0.0, min(b + L + r, EDGE) - (b - r)) if s["fs"] == 1 else L + 2 * r
    kn = 0.0 if EDGE - b > KNOT_AT + KNOT_R else 1.0 if EDGE - b < KNOT_AT - KNOT_R else 0.5
    return {"in": 1 - vis / (L + 2 * r), "vis": vis / (L + 2 * r), "knot": kn, "hand": s["hand"], "fore": s["fs"] < 1}



def _cam(s, P):
    P = np.asarray(P, float)
    return (P - [W / 2, H / 2]) * s["z"] + [W / 2 + s["dx"], H / 2 + s["dy"]]


def _base(s):
    return np.array([EDGE - L * s["fs"] + s["d"], 180.0])


def frame(i, deep=False):
    import cv2
    s = state(i, deep)
    img = np.full((H, W, 3), BG_C, np.uint8)
    b = _base(s)
    tip = b + [L * s["fs"], 0]
    r = WID / 2 * s["z"]
    P = _cam(s, [b, tip, b + [KNOT_AT * s["fs"], 0]])
    cv2.line(img, tuple(np.round(P[0]).astype(int)), tuple(np.round(P[1]).astype(int)), SHAFT_C, int(round(2 * r)))
    cv2.circle(img, tuple(np.round(P[2]).astype(int)), int(round(KNOT_R * s["z"])), SHAFT_C, -1)
    e = ELL_FULL if deep == "full" else ELL
    c = _cam(s, [e[0]])[0]
    cv2.ellipse(img, tuple(int(v) for v in np.round(c)), (int(round(e[1][0] * s["z"])), int(round(e[1][1] * s["z"]))), 0, 0, 360, BODY_C, -1)

    if s["hand"]:
        q = _cam(s, [b + [0.3 * L, -30], b + [0.45 * L, 30]])
        cv2.rectangle(img, tuple(np.round(q[0]).astype(int)), tuple(np.round(q[1]).astype(int)), HAND_C, -1)
    return img


def _inside_ell(p):
    (cx, cy), (a, bb) = ELL
    return ((p[0] - cx) / a) ** 2 + ((p[1] - cy) / bb) ** 2 <= 1


def pts(i, deep=False, dying=False):
    """The overlay `pts` of frame i: [x, y, visible, motion group 0, part 0, group id] per point (fixed order).
    dying (paw-4c48.13, what the owner's tracker does on a long shot): the penis members that went inside during the
    long hold stay hidden for the rest of the shot (only the base ones survive)."""
    s = state(i, deep)
    b = _base(s)
    out = []

    def add(p, vis, gid):
        q = _cam(s, [p])[0]
        out.append([round(q[0] / W, 4), round(q[1] / H, 4), int(vis), 0, 0, gid])

    for f in np.linspace(0.06, 0.94, 8):  # penis members
        for a in (-0.25, 0.25):
            p = b + [f * L * s["fs"], a * WID]
            hid = p[0] > EDGE or (s["hand"] and b[0] + 0.3 * L <= p[0] <= b[0] + 0.45 * L)
            hid = hid or (dying and i >= HILT[0] and f * L > L - HILT_D)   # went in during the hold: lost for good
            add(p, not hid, IDS["c1_penis"])
    for y in np.linspace(160, 200, 6):
        add([EDGE + 6, y], True, IDS["c2_anus"])
    for p in [(380, 120), (420, 100), (470, 150), (500, 200), (450, 250), (400, 260), (460, 200), (420, 180)]:
        add(p, True, IDS["c2_hips"])
    for dx in (-8, 0, 8, 16):
        add(b + [dx, 22], True, IDS["c1_balls"])
    for dx in (0.32, 0.43):
        for dy in (-20, 20):
            add(b + [dx * L, dy], s["hand"], IDS["c2_hand_l"])
    return out


def clip(deep=False, dying=False):
    """-> (ts ms, pts per frame, groups)."""
    n = N_FULL if deep == "full" else N_DEEP if deep else N
    return np.arange(n) * 1000 / 24, [pts(i, deep, dying) for i in range(n)], [dict(g) for g in GROUPS]


def sam(colors, tol=2):
    """A stand-in for sam2_mask's painted path with raw masks (cli.shaft_mask_scene): each painted object's mask is its
    part's color in each frame (colors: part -> BGR; other parts: empty), score 1."""
    def track(frames, roi, p):
        objs = p["groups"]
        for t, img in frames:
            ms = [np.all(np.abs(img.astype(int) - colors[o["part"]]) <= tol, axis=2) if o["part"] in colors else np.zeros(img.shape[:2], bool)
                  for o in objs]
            yield t, {"value": None, "channels": {}, "confidence": 1.0}, {"raw": (ms, [1.0] * len(ms))}
    return track


ORACLE = sam({"penis": SHAFT_C, "anus": BODY_C, "hips": BODY_C})

SPILLS = ("tip", "drip", "deep")   # spill(): the shaft's mask spreading onto fluid
SPILL_FROM = {"tip": 60, "drip": 40}   # spill(): the first frame of each spill (deep: wherever more than 55 % is inside)


def spill(i, kind):
    """The fluid the shaft's mask spreads onto on frame i (bool (H, W), all False where none). tip: a blob at the entry edge
    from frame 60, growing to 3 widths across by the end; drip: a strip a third of a width wide hanging 3 widths down from
    70 % of the visible length, a drop at its end, from frame 40; deep: a blob 2.4 widths across at the entry edge on the
    frames more than 55 % inside."""
    import cv2
    s, m = state(i), np.zeros((H, W), np.uint8)
    b = _base(s)
    r = WID / 2
    tip = np.array([min(b[0] + L * s["fs"] + r, EDGE), b[1]])
    if kind == "tip" and i >= SPILL_FROM["tip"]:
        R = WID * (0.3 + 1.2 * (i - 60) / (N - 60))
        c = _cam(s, [tip + [0, 0.3 * R]])[0]
        cv2.circle(m, tuple(int(v) for v in np.round(c)), int(round(R * s["z"])), 1, -1)
    elif kind == "drip" and i >= SPILL_FROM["drip"]:
        top = np.array([b[0] - r + 0.7 * (tip[0] - b[0] + r), b[1]])
        P = _cam(s, [top, top + [0, 3 * WID]])
        cv2.line(m, tuple(int(v) for v in np.round(P[0])), tuple(int(v) for v in np.round(P[1])), 1, max(1, int(round(WID / 3 * s["z"]))))
        cv2.circle(m, tuple(int(v) for v in np.round(P[1])), int(round(0.4 * WID * s["z"])), 1, -1)
    elif kind == "deep" and truth(i)["in"] > 0.55:
        c = _cam(s, [tip])[0]
        cv2.circle(m, tuple(int(v) for v in np.round(c)), int(round(1.2 * WID * s["z"])), 1, -1)
    return m > 0


def spilled(kind):
    """ORACLE with the shaft's mask grown onto spill(i, kind) (the frame index from t at 24 fps)."""
    def track(frames, roi, p):
        for t, ch, ov in ORACLE(frames, roi, p):
            ms, conf = ov["raw"]
            yield t, ch, {"raw": ([ms[0] | spill(int(round(t * 24 / 1000)), kind)] + ms[1:], conf)}
    return track


def paint(img, colors, inset=2):
    """The owner's paintings on one frame: each part's color region (colors: part -> BGR), pulled inset px inside (the
    paint margin), as a polygon 0..1; anus = a strip of the body at its entrance. -> {part: poly}."""
    import cv2
    h, w = img.shape[:2]
    out = {}
    for part, col in colors.items():
        m = cv2.erode(np.all(np.abs(img.astype(int) - col) <= 2, axis=2).astype(np.uint8), np.ones((2 * inset + 1,) * 2, np.uint8))
        if part == "anus":
            ys, xs = np.nonzero(m)
            strip = np.zeros_like(m)
            strip[int(ys.mean()) - 25:int(ys.mean()) + 25, xs.min():xs.min() + 18] = 1
            m &= strip
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        out[part] = (max(cs, key=cv2.contourArea).reshape(-1, 2) / [w, h]).round(4).tolist()
    return out
