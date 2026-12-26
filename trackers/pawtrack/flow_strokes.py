"""The quick pass on live action: a small net, taught on people's scripts, reads the strokes from the flow field (paw-bu73p).

field + times of one shot -> inputs(): the motion in 1/30 s steps on 11 x 20 cells, the camera (each step's median) apart, the shot's three strongest
patterns, all at the shot's own scale -> three nets' mean: signed speed, log odds of a turn at the top, at the bottom -> decode(): the up / down path
that agrees best with them -> turns, exact to a part of a step, every one at 10 or 90. On the processor: about a second a video minute.

Only where the request says the project is live action (cli `live`) and with the flow measured as in teaching (TAUGHT): on drawings it is no better than
the plain reading. No weights, or no torch: the plain reading. Teaching: experiments/flowread on branch flow-read (prep.py, read_net.py); inputs() is
its prep.one() + read_net.load(), and tests/test_flow_strokes.py holds the two together. Taught on 63 videos, the 30 of
picture_strokes.py among them."""
import sys
from pathlib import Path

import cv2
import numpy as np

WEIGHTS = Path(__file__).with_name("flow_strokes.npz")
TAUGHT = {"flow_width": 160, "flow_cell": 8, "flow_window": 15, "flow_levels": 3, "input_levels": "off"}
HZ, WIN, MIN_ROWS = 30, 512, 16
_NETS = None


def wanted(p):
    """Does this run (track params p) read its strokes with the nets? Says why not in one line when it should have."""
    if not (p.get("live") and p.get("flow_strokes") == "flow strokes"):
        return False
    other = [k for k, v in TAUGHT.items() if p.get(k, v) != v]
    why = f"{', '.join(other)} changed" if other else ""
    if not why:
        try:
            nets()
        except Exception as e:  # noqa: BLE001 -- any: no file, a damaged one, no torch
            why = f"the weights did not load: {e!r}"
    if why:
        print(f"pawtrack: flow_field: plain reading, not the flow strokes ({why})", file=sys.stderr)
    return not why


def grid(t, x, tg):
    """x[i] = what moved from t[i - 1] to t[i] -> what moved in each step of the grid tg."""
    c = np.cumsum(x.reshape(len(x), -1).astype(float), 0)
    i = np.clip(np.searchsorted(t, tg, side="right") - 1, 0, len(t) - 2)
    w = np.clip((tg - t[i]) / np.maximum(t[i + 1] - t[i], 1e-6), 0, 1)[:, None]
    return np.diff(c[i] * (1 - w) + c[i + 1] * w, axis=0, prepend=0 * c[:1]).reshape(len(tg), *x.shape[1:])


def inputs(T, B, end=None):
    """One shot: frame times T (ms), field rows B (n, gh, gw, 2), its end (ms) -> (tg (s), X (rows, 2, 11, 20), S (rows, 5)) | None (too short)."""
    from pawtrack.trackers import flow_field as FF
    t = np.asarray(T, float) / 1000
    if len(t) < 3:
        return None
    stop = min(np.inf if end is None else end / 1000, t[-1] + 1 / HZ)
    tg = np.arange(int(np.ceil(t[0] * HZ - 1e-6)), int(np.ceil(stop * HZ - 1e-6))) / HZ
    if len(tg) < MIN_ROWS:
        return None
    f = np.array(B, np.float32)
    f[0] = 0
    m = np.median(f.reshape(len(f), -1, 2), 1)
    pca = np.zeros((len(tg), 3), np.float32)
    if len(f) >= FF.MIN_FRAMES:
        pca[:] = grid(t, np.column_stack(FF.field_pca(f, 3)[:3]), tg)
    f -= m[:, None, None]
    if f.shape[1:3] != (11, 20):
        f = np.stack([cv2.resize(x, (20, 11), interpolation=cv2.INTER_AREA) for x in f])
    X = grid(t, f, tg).astype(np.float16).astype(np.float32)
    med = grid(t, m, tg).astype(np.float32)
    X /= max(.02, np.sqrt((X ** 2).mean()))   # the shot's own scale
    pca /= np.maximum(1e-3, pca.std(0))
    med /= max(.05, med.std())
    return tg, X.clip(-30, 30).transpose(0, 3, 1, 2).astype(np.float16), np.column_stack([pca, med]).clip(-8, 8)


def nets():
    """The nets of WEIGHTS ("<net>/<name>" arrays), loaded once."""
    global _NETS
    if _NETS is None:
        import torch
        with np.load(WEIGHTS) as z:
            by = {}
            for k in z.files:
                i, name = k.split("/")
                by.setdefault(i, {})[name] = torch.from_numpy(z[k].astype(np.float32))
        got = []
        for i in sorted(by):
            net = _net()
            net.load_state_dict(by[i])
            got.append(net.eval())
        if not got:
            raise ValueError("no net in it")
        _NETS = got
    return _NETS


def _net(c=128, h=32, k=6, ns=5, dil=(1, 2, 4, 8, 16, 32, 64, 1, 2, 4)):
    """experiments/flowread's Net("net2"), the parts that run."""
    import torch
    import torch.nn.functional as F
    from torch import nn

    class Res(nn.Module):
        def __init__(self, d):
            super().__init__()
            self.n, self.a, self.b = nn.GroupNorm(1, c), nn.Conv1d(c, c, 3, padding=d, dilation=d), nn.Conv1d(c, c, 1)

        def forward(self, x):
            return x + self.b(F.gelu(self.a(self.n(x))))

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.t1 = nn.Conv3d(3, h, (5, 3, 3), padding=(2, 1, 1))
            self.t2 = nn.Conv3d(h, h, (3, 3, 3), (1, 2, 2), 1)
            self.t3 = nn.Conv3d(h, h, (3, 3, 3), padding=1)
            self.n1, self.n2, self.n3 = nn.GroupNorm(4, h), nn.GroupNorm(4, h), nn.GroupNorm(4, h)
            self.pos = nn.Parameter(torch.zeros(1, h, 1, 11, 20))
            self.at, self.ou = nn.Conv3d(h, k, 1), nn.Linear(k * (h + 2 + 2) + h, c)
            self.s = nn.Conv1d(ns, c, 5, padding=2)
            self.t = nn.Sequential(*[Res(d) for d in dil], nn.GroupNorm(1, c))
            self.o = nn.Conv1d(c, 3, 1)

        def forward(self, X, S):
            """(batch, steps, 2, 11, 20), (batch, steps, ns) -> (batch, 3, steps)"""
            x = X.transpose(1, 2)
            y = torch.cat([torch.sign(x) * torch.log1p(x.abs()), torch.log1p(x.norm(dim=1, keepdim=True))], 1)
            half = lambda v: F.avg_pool3d(v, (1, 2, 2), ceil_mode=True)
            q = half(y[:, :2])
            y = F.gelu(self.n1(self.t1(y))) + self.pos
            y = half(y) + F.gelu(self.n2(self.t2(y)))
            y = y + F.gelu(self.n3(self.t3(y)))
            a = self.at(y).flatten(3).softmax(-1)   # where to look
            g = torch.stack(torch.meshgrid(*(torch.linspace(-1, 1, n) for n in y.shape[3:]), indexing="ij")).flatten(1)
            z = torch.einsum("bkts,bcts->btkc", a, torch.cat([y, q], 1).flatten(3))
            w = torch.einsum("bkts,gs->btkg", a, g)
            x = self.ou(torch.cat([z.flatten(2), w.flatten(2), y.mean((3, 4)).transpose(1, 2)], 2)).transpose(1, 2)
            return self.o(self.t(self.s(S.transpose(1, 2)) + x))
    return Net()


def predict(X, S):
    """(3, rows): the nets' mean answer. Windows of the teaching's own length, their middle halves kept."""
    import torch
    n, H = len(X), WIN // 2
    X, S = torch.from_numpy(np.ascontiguousarray(X)).float(), torch.from_numpy(np.ascontiguousarray(S)).float()
    out, at = np.zeros((3, n), np.float32), list(range(0, n, H))
    with torch.inference_mode():
        for q in range(0, len(at), 16):
            i = torch.as_tensor(at[q:q + 16])[:, None] - H // 2 + torch.arange(WIN)
            ok = (i >= 0) & (i < n)
            i = i.clamp(0, n - 1)
            x, s = X[i] * ok[..., None, None, None], S[i] * ok[..., None]
            for net in nets():
                for a, y in zip(at[q:q + 16], net(x, s).numpy()):
                    e = min(n, a + H)
                    out[:, a:e] += y[:, H // 2:H // 2 + e - a] / len(nets())
    return out


def decode(v, top, bot):
    """Per row: signed speed, log odds of a turn at the top / bottom -> [(row, 1 top | -1 bottom)]: the path up / down / up ... that agrees best with
    the speed and turns where turns are likely. Two states, exact."""
    s = v / max(1e-6, np.sqrt((v ** 2).mean()))
    up, dn, n = 0., 0., len(v)
    fu, fd = np.zeros(n, bool), np.zeros(n, bool)
    for i in range(n):
        u2, d2 = dn + bot[i], up + top[i]
        fu[i], fd[i] = u2 > up, d2 > dn
        up, dn = (u2 if fu[i] else up) + s[i], (d2 if fd[i] else dn) - s[i]
    out, st = [], up > dn
    for i in range(n - 1, 0, -1):
        if (fu if st else fd)[i]:
            out.append((i, -1 if st else 1))
            st = not st
    return out[::-1]


def strokes(T, B, end=None):
    """One shot's finished turns [(ms, 90 top | 10 bottom)] ([]: too short, or none found)."""
    x = inputs(T, B, end)
    if x is None:
        return []
    tg, X, S = x
    A, out = predict(X, S), []
    for i, k in decode(*A):
        q, f = A[1 if k > 0 else 2], 0.
        if 0 < i < len(tg) - 1:   # the top of the parabola through the log odds
            c = q[i - 1] - 2 * q[i] + q[i + 1]
            f = float(np.clip((q[i - 1] - q[i + 1]) / (2 * c), -.5, .5)) if c < -1e-6 else 0.
        t = 1000 * (tg[0] + (i + f) / HZ)
        if not out or t > out[-1][0] + 20:
            out.append((t, 90. if k > 0 else 10.))
    return out
