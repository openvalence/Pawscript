"""paw-2ydu: a limb that rolls about its own axis (its painted surface turns out of view) with a geometric fake runner, no
models: the group refills on the part before it starves, its re-seeds stay on the part (its colors), its center keeps to the
part and passes through the painting's center at its seed frame. Plus a groups_only Reseed (a later seed's call): its pinned group
re-seeds, nothing fills voids; lost_stop counts a re-seeding group's live points."""
import cv2
import numpy as np

from pawtrack import cli, partlabel
from pawtrack import points as C

WHOLE = {"kind": "box", "x": 0.0, "y": 0.0, "w": 1.0, "h": 1.0}
P = {"axis": "vertical", "axis_x0": 0.5, "axis_y0": 0.3, "axis_x1": 0.5, "axis_y1": 0.7, "gap_ms": 1000,
     "primary": "auto", "box_seed": "grid", "box_points": 64, "reseed_every_ms": 1000, "retire_ms": 2000,
     "max_points": 0, "held_input": "off", "seed_frame": "first", "sem_groups": True}
W, H, FPS, N = 160, 120, 30, 165
L, R = 0.6, 0.12          # the limb: length (frame widths) and radius (frame heights)
VIS = 0.2                 # a surface point shows while the cosine of its angle to the camera is above this


def center(t):
    return 0.5 + 0.03 * np.sin(2 * np.pi * 0.4 * t), 0.5 + 0.08 * np.sin(2 * np.pi * 0.9 * t)


def roll(t):
    s = lambda u: 0.0 if u <= 0 else 1.0 if u >= 1 else u * u * (3 - 2 * u)
    return np.radians(130) * (s(t - 1.0) - s(t - 3.5))


def frames():
    rng = np.random.default_rng(3)
    bg = np.clip(rng.normal(110, 12, (H, W, 1)), 0, 255).astype(np.uint8).repeat(3, 2)   # gray: no hue
    hsv = np.stack([rng.integers(0, 180, (int(2 * R * H), int(L * W))), np.full((int(2 * R * H), int(L * W)), 220),
                    rng.integers(120, 255, (int(2 * R * H), int(L * W)))], -1).astype(np.uint8)
    skin = cv2.cvtColor(cv2.resize(cv2.resize(hsv, (12, 4), interpolation=cv2.INTER_NEAREST), hsv.shape[1::-1],
                                   interpolation=cv2.INTER_NEAREST), cv2.COLOR_HSV2BGR)
    out = []
    for k in range(N):
        img = bg.copy()
        cx, cy = center(k / FPS)
        x0, y0 = int(round((cx - L / 2) * W)), int(round((cy - R) * H))
        img[y0:y0 + skin.shape[0], x0:x0 + skin.shape[1]] = skin
        out.append((round(k * 1000 / FPS), img))
    return out


def rolling(seen=None):
    """A runner that honors Reseed like the real ones: a point born on the limb is a surface point (along, angle) that rides
    its translation and roll and shows while it faces the camera; a point born off it stays where it is, visible."""
    def to_surface(xy, t):
        cx, cy = center(t / 1000)
        u, s = xy[:, 0] - cx, (xy[:, 1] - cy) / R
        on = (np.abs(u) <= L / 2) & (np.abs(s) < 1)
        return u, np.arcsin(np.clip(s, -1, 1)) - roll(t / 1000), on, xy.copy()

    def run(fr, seed, reseed=None):
        fr = list(fr)   # paw-txgrc: a runner gets a stream
        surf, last = list(to_surface(np.asarray(seed, float), fr[0][0])), None
        for t, img in fr:
            if reseed is not None and last is not None:
                slots, new = reseed(t, img, *last)
                grow = int((slots >= len(surf[0])).sum())
                surf = [np.r_[a, np.zeros((grow, *a.shape[1:]), a.dtype)] for a in surf]
                if len(slots):
                    u, a, on, xy0 = to_surface(np.asarray(new, float).reshape(-1, 2), t)
                    for k, v in enumerate((u, a, on, xy0)):
                        surf[k][slots] = v
            u, a, on, xy0 = surf
            cx, cy = center(t / 1000)
            xy = np.where(on[:, None], np.c_[cx + u, cy + R * np.sin(a + roll(t / 1000))], xy0)
            vis = ~on | (np.cos(a + roll(t / 1000)) > VIS)
            last = xy, vis
            if seen is not None:
                seen.append((t, xy.copy(), vis.copy()))
            yield t, xy, vis, vis.astype(float), np.ones(len(xy))
    return run


def track(monkeypatch):
    monkeypatch.setattr(partlabel, "hydra_ready", lambda: False)
    cx, cy = center(0)
    poly = [[cx - L / 2 + 0.03, cy - R + 0.02], [cx + L / 2 - 0.03, cy - R + 0.02], [cx + L / 2 - 0.03, cy + R - 0.02], [cx - L / 2 + 0.03, cy + R - 0.02]]
    groups = cli.parse_groups([{"name": "thigh", "who": "c1", "part": "thigh", "side": "l", "poly": poly, "t_ms": 0}])
    seen = []
    out = list(C.wrap(rolling(seen), WHOLE, frames(), P | {"groups": groups}, lambda vp, cf: 1.0, None, work_wh=(W, H)))
    return out, seen


def test_a_rolling_limb_refills_on_the_part_and_keeps_its_center(monkeypatch):
    out, _ = track(monkeypatch)
    ts = np.array([o[0] for o in out]) / 1000
    n_vis = np.array([sum(1 for q in o[2]["pts"] if len(q) == 6 and q[2]) for o in out])
    n0 = n_vis[0]
    hold = (ts >= 2.2) & (ts <= 3.4)   # rolled 130 deg: the whole painted face is out of view
    assert n_vis[hold].min() >= 0.6 * n0, (n0, n_vis[hold].min())   # refilled (before: a few rim points at most)
    off = []
    for o, t in zip(out, ts):
        cx, cy = center(t)
        q = np.array([p[:2] for p in o[2]["pts"] if len(p) == 6 and p[2]]).reshape(-1, 2)
        off.append(int(((np.abs(q[:, 0] - cx) > L / 2 + 0.02) | (np.abs(q[:, 1] - cy) > R + 0.02)).sum()))
    assert max(off) == 0, max(off)   # no re-seed off the part
    ch = [o[1]["channels"] for o in out]
    err = np.array([np.hypot((c["sem_c1_thigh_l_x"] + c["cam_x"] - center(t)[0]) * W, (c["sem_c1_thigh_l_y"] + c["cam_y"] - center(t)[1]) * H)
                    for c, t in zip(ch, ts)])
    c0 = np.array([ch[0]["sem_c1_thigh_l_x"] + ch[0]["cam_x"], ch[0]["sem_c1_thigh_l_y"] + ch[0]["cam_y"]])
    assert np.abs((c0 - center(0)) * [W, H]).max() < 0.5, c0   # through the painting's own center on its frame
    assert np.isfinite(err).all()   # never absent (before: no member showed for the whole rolled hold)
    assert np.median(err[hold]) < 0.6 * R * H, np.median(err[hold])   # on the part while it is rolled (px)
    assert np.median(err[ts >= 4.7]) < 0.6 * R * H, np.median(err[ts >= 4.7])   # and after it rolled back
    i = int(np.argmax(np.abs(np.diff(err))))
    assert err[i + 1] < err[i], (i, err[i], err[i + 1])   # its largest step is the correction onto the part, never off it


def test_groups_only_reseeds_its_group_and_fills_no_voids():
    lay = np.stack(np.meshgrid(np.linspace(0.3, 0.45, 4), np.linspace(0.3, 0.45, 4)), -1).reshape(-1, 2)
    p = P | {"retire_ms": 600, "reseed_every_ms": 500, "groups_only": True}
    rs = C.Reseed(WHOLE, lay, 0, 0, p, 0, sem=np.full(16, 5), aspect=1.0)
    img = np.random.default_rng(0).integers(0, 255, (90, 160, 3), dtype=np.uint8)
    vis = np.ones(16, bool)
    vis[:4] = False   # one row hidden: the group is not under the floor; a hull pick after retire_ms
    rs(250, img, lay, vis)
    slots, new = rs(1200, img, lay + [0.3, 0.0], vis)   # the group moved away: its old place (and the frame around) is empty
    assert sorted(slots.tolist()) == [0, 1, 2, 3] and (new[:, 0] > 0.55).all()   # its own members, near the group
    assert rs.voids_on is False and len(rs.ids) == 16   # nothing seeded into the emptied frame


def test_lost_stop_counts_live_points():
    ts = np.arange(60) * 1000 / 30
    sem = np.full(24, 4)   # 8 seeds, then 16 re-seeds of the same group taking their slots over the run
    V = np.zeros((60, 24), bool)
    A = np.zeros((60, 24), bool)
    for k in range(60):
        live = np.arange(8) + 8 * min(2, k // 20)
        A[k, live] = True
        V[k, live[:8 if k < 30 else 4]] = True   # all 8 alive visible, then half of them
    assert C.lost_stop(list(V), ts, 0, "forward", sem, 8, A) is None
    assert C.lost_stop(list(V), ts, 0, "forward", sem, 8) is not None   # by every point ever output it looked lost
