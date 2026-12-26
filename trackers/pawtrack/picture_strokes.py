"""The quick pass on live action: strokes and their depth read from the pictures themselves (paw-bu73p).

V-JEPA 2.1 ViT-B (Meta, facebookresearch/vjepa2; code and weights MIT, Copyright (c) Meta Platforms) looks at 15 pictures a second, 32 at a
time, on the card; nets of our own, taught on people's scripts, read speed, level and both ends of the stroke from what it
sees. Their design (soft spots over the picture, a dilated net over time, speed as classes) is GoblinScript's (MIT, Copyright (c)
2026 ofs69); code, teaching and weights are ours: experiments/flowdepth (head_vjepa.py, turn_net.py, branch live-depth), and
tests/test_picture_strokes.py holds the two together.

  EYES   Meta's network, only the part that looks, in half precision (dev/share/make-vjepa.py): fetched in Settings > Models, never by itself
  HEAD   everything of ours in one file: the squeeze (pm, pu) and "<net>/<name>" weights, any number of nets. Taught again = this file replaced
         made on 25 December 2026 (vjepa-head-2): three nets on 30 live videos, the squeeze from ten of them

look() is the dear part: the video once, the card. What it leaves (Looks: 192 numbers a net, 7.5 times a second) does not know
the cuts, so it is kept beside the flow field and the strokes on other cuts cost neither the video nor the card."""
import hashlib
import sys
from pathlib import Path

import cv2
import numpy as np

from pawtrack import MODELS_DIR

EYES = MODELS_DIR / ".cache" / "vjepa21" / "vjepa2_1_vitb_encoder_fp16.safetensors"
HEAD = Path(__file__).with_name("picture_strokes.npz")
FPS, SIZE, LEN, READ_W = 15, 384, 32, 768      # pictures a second, their side, pictures a window, the width they are decoded at
HZ, UP, REACH, STEP = 30, 4, 1024, 4096     # rows a second out, rows a look, rows either side the nets see, rows at a time
RISE, LATE = 3., 25.      # positions a turn comes back by; ms: the scripts it learned from lie that much later than what it reads
VSTD = 100.       # teaching's unit of speed, positions a second
BINS = dict(vel=41, level=21, lo=21, hi=21)
NEED_GB = 1.5     # measured .8 on both cards
NAME = "picture_strokes"
_CARD = {}


def missing():
    """Why it cannot run here, '' when it can."""
    if not EYES.exists():
        return "its model is not downloaded: Settings > Models"
    try:
        import torch
    except Exception as e:  # noqa: BLE001 -- ImportError, or OSError from a DLL
        return f"PyTorch did not load: {e!r}"
    return "" if torch.cuda.is_available() else "no graphics card it can use"


def read(video, start, end, prog, kept=None, head=None, without="plain reading, not the picture model"):
    """Looks over [start, end) ms (kept: a flow_cache folder that may hold them) | None, with the reason in one line: `without`.
    head: other nets than HEAD's behind the same eyes (way_up)."""
    from pawtrack import vram
    try:
        got = Looks.load(kept, start, end, head) if kept else None
        if got:
            return got
        why = missing()
        if not why:
            return look(video, start, end, prog, head)
    except Exception as e:  # noqa: BLE001 -- anything but a broken driver (serve starts again): the pass goes on without it
        if vram.is_fatal(e):
            raise
        why = f"it failed: {e!r}"
    finally:
        vram.evict([NAME])
        vram.JOB.pop(NAME, None)     # what runs after it counts without it
    print(f"pawtrack: flow_field: {without} ({why})", file=sys.stderr)
    return None


def head_id(head=None):
    return hashlib.sha1((head or HEAD).read_bytes()).hexdigest()[:8]


def weights(head=None):
    """head (HEAD) as {"pm", "pu"} and [one net's {name: array}]."""
    with np.load(head or HEAD) as z:
        a = {k: z[k].astype(np.float32) for k in z.files}
    nets = {}
    for k in list(a):
        if "/" in k:
            i, n = k.split("/")
            nets.setdefault(i, {})[n] = a.pop(k)
    if not nets:
        raise ValueError(f"no net in {(head or HEAD).name}")
    return a, [nets[i] for i in sorted(nets)]


def pictures(video, start, end):
    """(first frame's ms, windows of LEN pictures (LEN, SIZE, SIZE, 3) RGB, the real ones of the last): picture i is the frame on show
    at the first one + i / FPS, as ffmpeg's fps filter picks it (the last whose time rounds to i or before). The last window is filled up."""
    from pawtrack.video import open_frames
    _, frames = open_frames(video, start, end - 1, width=READ_W, lazy=True)
    t0, last, out = None, None, []

    def shrink(f):
        return cv2.cvtColor(cv2.resize(f(), (SIZE, SIZE), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    try:
        for t, f in frames:
            t0 = t if t0 is None else t0
            k = int((t - t0) * FPS / 1000 + .51)    # .51: times are whole ms; at 30 a second every other picture is a tie, and the one at i / FPS is meant
            if last and k > last[0]:
                x = shrink(last[1])
                for _ in range(last[0], k):
                    out.append(x)
                    if len(out) == LEN:
                        yield t0, np.stack(out), LEN
                        out = []
            last = k, f
        if last:
            out.append(shrink(last[1]))
        if out:
            yield t0, np.stack(out + [out[-1]] * (LEN - len(out))), len(out)
    finally:
        frames.close()


def look(video, start, end, prog, head=None):
    """Looks over [start, end) ms, from the video, on the card."""
    import torch
    from pawtrack import vram
    from pawtrack.cli import ahead
    a, nets = weights(head)
    total = max(1, round((end - start) / 1000 * FPS))
    prog(0, total, stage="pictures")
    vram.cap(NAME, NEED_GB)
    with vram.loading(NAME, _CARD.clear):
        _CARD["eyes"] = eyes = _eyes()
    P = {k: torch.from_numpy(x).cuda() for k, x in a.items()}
    W = [{k: torch.from_numpy(x).cuda() for k, x in n.items() if k.startswith(("mask", "inp"))} for n in nets]
    t0, n, Q = start, 0, []
    windows = ahead(pictures(video, start, end), 3)
    try:
        with torch.inference_mode():
            for t0, x, m in windows:
                y = (eyes(torch.from_numpy(x).cuda()) - P["pm"]) @ P["pu"]
                y = (y.permute(0, 3, 1, 2) * (127 / 8)).round().clamp(-127, 127) * (8 / 127)      # teaching kept them as whole numbers
                Q.append(torch.stack([_spots(y, w) for w in W], 1)[:(m + 1) // 2].half().cpu().numpy())
                n += m
                prog(min(n, total), total)
    finally:
        windows.close()
    if not Q:
        raise ValueError("no decodable video frames")
    return Looks(t0, np.concatenate(Q), nets, (start, end), head)


def _conv(x, w, b):
    """A convolution as a matrix over patches: MIOpen compiles minutes for a new shape of a real one."""
    import torch.nn.functional as F
    n, _, h, k = x.shape
    s = w.shape[-1]
    y = x.flatten(2) if s == 1 else F.unfold(x, s, padding=s // 2)
    return (y.transpose(1, 2) @ w.flatten(1).T + b).transpose(1, 2).reshape(n, -1, h, k)


def _spots(x, w):
    """Net.look of teaching: (n, d, h, w) -> (n, c): what lies in each soft spot, how much of the picture it covers, and where."""
    import torch
    import torch.nn.functional as F
    n, _, h, k = x.shape
    y, z = torch.linspace(-1, 1, h, device=x.device), torch.linspace(-1, 1, k, device=x.device)
    m = torch.cat([x, torch.stack(torch.meshgrid(y, z, indexing="ij")).expand(n, 2, h, k)], 1)
    for i in (0, 2, 4):
        m = _conv(m, w[f"mask.{i}.weight"], w[f"mask.{i}.bias"])
        m = F.gelu(m) if i < 4 else m.sigmoid()
    a = m / (m.sum((2, 3), keepdim=True) + 1e-6)
    v = [torch.einsum("bhij,bdij->bhd", a, x).flatten(1), m.mean((2, 3)), torch.einsum("bhij,i->bh", a, y), torch.einsum("bhij,j->bh", a, z)]
    return torch.cat(v, 1) @ w["inp.weight"].T + w["inp.bias"]


def _eyes():
    """V-JEPA 2.1 ViT-B on the card: (T, H, W, 3) uint8 -> (T / 2, H / 16, W / 16, 768), as its own code (experiments' head_vjepa.py --check)."""
    import torch
    import torch.nn.functional as F
    from safetensors.torch import load_file
    w = load_file(EYES, device="cuda")
    mean, std = (torch.tensor(v, device="cuda").view(3, 1, 1, 1) for v in ((.485, .456, .406), (.229, .224, .225)))
    D, H, half = 768, 12, 10     # width, heads, turning pairs of a head's 64 numbers a direction
    lin = lambda x, k: F.linear(x, w[k + ".weight"], w[k + ".bias"])
    norm = lambda x, k: F.layer_norm(x, (D,), w[k + ".weight"], w[k + ".bias"], 1e-6)

    def turn(x, c, s):
        m = c.shape[-1]
        y = x[..., :m]
        return torch.cat([y * c + torch.stack([-y[..., 1::2], y[..., ::2]], -1).flatten(-2) * s, x[..., m:]], -1)

    def go(x):
        x = ((x.permute(3, 0, 1, 2).float() / 255 - mean) / std).half()
        _, T, h, k = x.shape
        t, h, k = T // 2, h // 16, k // 16
        x = x.reshape(3, t, 2, h, 16, k, 16).permute(1, 3, 5, 0, 2, 4, 6).flatten(3)
        x = F.linear(x, w["weight"].flatten(1), w["bias"]).flatten(0, 2)[None] + w["mod"]
        om = 1 / 10000 ** (torch.arange(half, device=x.device, dtype=torch.float32) / half)
        g = torch.meshgrid(torch.arange(t, device=x.device).float(), torch.arange(h, device=x.device) * 15 / (h - 1), torch.arange(k, device=x.device) * 15 / (k - 1), indexing="ij")
        e = torch.cat([(p.flatten()[:, None] * om).repeat_interleave(2, -1) for p in g], 1)
        c, s = e.cos().half(), e.sin().half()
        for i in range(12):
            b = f"blocks.{i}."
            q, r, v = lin(norm(x, b + "norm1"), b + "attn.qkv").view(1, -1, 3, H, D // H).permute(2, 0, 3, 1, 4)
            x = x + lin(F.scaled_dot_product_attention(turn(q, c, s), turn(r, c, s), v).transpose(1, 2).flatten(2), b + "attn.proj")
            x = x + lin(F.gelu(lin(norm(x, b + "norm2"), b + "mlp.fc1")), b + "mlp.fc2")
        return norm(x, "norm").view(t, h, k, D).float()
    return go


class Looks:
    """What the nets kept of the pictures of `span` (ms): q (looks, nets, 192), look j at t0 + j * 2 / FPS. at(cuts), then strokes(shot)."""

    def __init__(self, t0, q, nets, span, head=None):
        self.t0, self.q, self.nets, self.span, self.head, self.kept = float(t0), q, nets, span, head, None
        self.t = self.t0 + np.arange(len(q) * UP) * 1000 / HZ

    @staticmethod
    def file(folder, head):
        return folder / (f"looks-{head.stem}.npz" if head else "looks.npz")

    def save(self, folder):
        """Beside a kept flow field (flow_cache), for other cuts. An extra: a full disk costs only that."""
        if self.kept == folder:
            return
        try:
            np.savez(self.file(folder, self.head), id=head_id(self.head), t0=self.t0, q=self.q, span=self.span)
        except OSError as e:
            print(f"pawtrack: the picture model's looks were not kept: {e!r}", file=sys.stderr)

    @classmethod
    def load(cls, folder, start, end, head=None):
        """-> Looks | None: none there, of other weights, or not of all of [start, end)."""
        try:
            with np.load(cls.file(folder, head)) as z:
                if str(z["id"]) != head_id(head) or not (z["span"][0] <= start and end <= z["span"][1]):
                    return None
                got = cls(z["t0"], z["q"], weights(head)[1], tuple(int(x) for x in z["span"]), head)
            got.kept = folder
            return got
        except (OSError, ValueError, KeyError):
            return None

    def at(self, cuts):
        """The answer with these cuts (ms), over the whole span."""
        cut = np.zeros(len(self.t), np.float32)
        e = np.searchsorted(self.t, sorted(cuts))
        cut[e[(e > 0) & (e < len(cut))]] = 1
        self.p = _tracks(self.q.astype(np.float32), cut, self.nets)
        return self

    def strokes(self, a, b):
        """The finished points [(ms, 0..100)] of the shot [a, b) ms, all of them in it."""
        i, j = np.searchsorted(self.t, [a, b])
        out = []
        for k, y in _script({n: x[i:j] for n, x in self.p.items()}):
            t = min(self.t[i + k] + LATE, b - 1)
            if not out or t > out[-1][0]:
                out.append((float(t), float(y)))
        return out


def _tracks(Q, cut, nets):
    """Net.time of teaching, the nets' mean, as numbers: vel (positions a second), and of nets that read them level, lo, hi. On the processor."""
    import torch
    import torch.nn.functional as F
    n, p = len(cut), {}
    with torch.inference_mode():
        for i, w in enumerate(nets):
            w = {k: torch.from_numpy(x) for k, x in w.items() if not k.startswith(("mask", "inp"))}
            lin = lambda x, k: F.linear(x, w[k + ".weight"], w[k + ".bias"])
            norm = lambda x, k: F.layer_norm(x, (x.shape[-1],), w[k + ".weight"], w[k + ".bias"])
            for a in range(0, n, STEP):
                s, e = max(0, a - REACH), min(n, a + STEP + REACH)
                q = torch.from_numpy(Q[s // UP:-(-e // UP), i])
                x = F.interpolate(torch.cat([q, q[-1:]]).T[None], len(q) * UP + 1, mode="linear", align_corners=True)[0, :, :-1].T
                x = x + lin(torch.from_numpy(cut[s:e, None]), "cut")
                for k in range(10):
                    d, z = 2 ** k, norm(x, f"t.{k}.n")
                    z = F.pad(z, (0, 0, d, d))
                    x = x + lin(F.gelu(lin(torch.cat([z[:-2 * d], z[d:-d], z[2 * d:]], 1), f"t.{k}.a")), f"t.{k}.b")
                x = norm(x, "n")[a - s:min(a + STEP, n) - s]
                for k in (k for k in BINS if f"h.{k}.weight" in w):
                    p.setdefault(k, np.zeros((n, BINS[k])))[a:a + STEP] += lin(x, f"h.{k}").softmax(-1).numpy() / len(nets)

    def mean(k, top, sharp=1):
        q = (p[k] + 1e-9) ** sharp
        return q @ np.linspace(0, top, BINS[k]) / q.sum(1)
    return {k: (mean(k, 12) - 6) * VSTD if k == "vel" else mean(k, 100, 4) for k in p}


def _script(p):
    """One shot's rows -> [(row, position)]: the read speed summed up is the motion, a turn is where it comes back by RISE; a top lies on the
    upper end read there, a bottom on the lower one."""
    n = len(p["vel"])
    if n < 4:
        return []
    x = np.cumsum(p["vel"] / HZ)
    k, d, hi, lo = [0], 0, 0, 0
    for i, y in enumerate(x):
        hi, lo = i if y > x[hi] else hi, i if y < x[lo] else lo
        if d >= 0 and x[hi] - y > RISE:
            k, d, lo = k + [hi], -1, i
        elif d <= 0 and y - x[lo] > RISE:
            k, d, hi = k + [lo], 1, i
    k = np.array(sorted({*k, n - 1}))
    q = np.r_[np.sign(np.diff(x[k])), 0]
    q[-1] = -q[-2]      # 1: a bottom, the motion goes up from it
    return list(zip(k, np.clip(np.where(q > 0, p["lo"][k], np.where(q < 0, p["hi"][k], p["level"][k])), 0, 100)))
