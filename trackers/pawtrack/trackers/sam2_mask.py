"""SAM 2.1 (facebookresearch/sam2, Apache-2.0 code and weights) video mask tracker.

Box or positive clicks on the first frame of the scene -> mask propagated by the video predictor
-> shape channels measured on the mask. Needs the `sam2` extra (see README). torch/sam2 are only
imported inside track(), so `list` stays light.

Frames are fed to SAM 2 straight from memory (no JPEG dump), in chunks of `chunk_frames`: each
chunk is a fresh inference state holding [scene's first frame + original prompt, previous chunk's
last frame + its mask, new frames...], so the object keeps its original anchor and continuity while
memory stays bounded by the chunk, not the range.
"""
import os
import sys
import urllib.request
from contextlib import nullcontext
from itertools import chain, islice
from pathlib import Path

import cv2
import numpy as np

from pawtrack import MODELS_DIR
from pawtrack.maskruns import Line, Runs
from pawtrack.registry import param, register
from pawtrack.trackers import low_motion_note

CHANNELS = ["centroid_x", "centroid_y", "area", "axis_len", "axis_width", "len_over_width", "axis_angle", "bulge", "raw_px"]
MODELS = {  # size -> (config inside the sam2 package, checkpoint file)
    "tiny": ("configs/sam2.1/sam2.1_hiera_t.yaml", "sam2.1_hiera_tiny.pt"),
    "small": ("configs/sam2.1/sam2.1_hiera_s.yaml", "sam2.1_hiera_small.pt"),
    "base_plus": ("configs/sam2.1/sam2.1_hiera_b+.yaml", "sam2.1_hiera_base_plus.pt"),
    "large": ("configs/sam2.1/sam2.1_hiera_l.yaml", "sam2.1_hiera_large.pt"),
}
CKPT_URL = "https://dl.fbaipublicfiles.com/segment_anything_2/092824/"
CACHE = MODELS_DIR / ".cache" / "sam2"  # trackers/.cache/sam2 (gitignored), or the app's models folder (paw-cdot)
MIN_PIXELS = 20  # smaller mask = lost
PREFETCH_MAX = 256  # paw-8qba0: frames read ahead of SAM at most (~3 MB each at 1024 x 1024: ~0.8 GB of RAM)


def mask_stats(mask, base_end, prev_ends=None):
    """Bool mask (H, W) -> (channels dict, ends) or (None, prev_ends) if empty.
    Lengths are in frame heights (normalized frame coords), area in frame fractions.
    axis_len / axis_width: sides of the rectangle with the same second moments (exact for a rectangle).
    bulge: max slice width in the basal third of the axis / shaft width (25th percentile of the slice widths).
    (The old reference, the median width of the middle third, is the knot itself once the visible part is short
    and the knot fills half of it, so bulge read ~1 exactly when the knot was about to pass.)
    base_end: "auto" = the axis end that has moved least so far (tracked across frames via `ends`),
    or "top" / "bottom" / "left" / "right"."""
    H, W = mask.shape
    R = Runs.of(mask)   # paw-1x30v
    m00, m10, m01, m20, m11, m02 = R.sums()
    if m00 < MIN_PIXELS:
        return None, prev_ends
    cx, cy = m10 / m00, m01 / m00
    ax, ay = m10 * (1 / m00), m01 * (1 / m00)   # as cv2.moments does it: the same numbers to the last bit
    cov = np.array([[m20 - m10 * ax, m11 - m10 * ay], [m11 - m10 * ay, m02 - m01 * ay]]) / m00
    (l2, l1), vecs = np.linalg.eigh(cov)  # ascending
    u = vecs[:, 1]
    length, width = np.sqrt(12 * max(l1, 0)), np.sqrt(12 * max(l2, 1e-6))

    # which axis end is the base
    c = np.array([cx, cy])
    ends = [c - u * length / 2, c + u * length / 2]
    moved = [0.0, 0.0]
    if prev_ends is not None:
        pe, pm = prev_ends
        if np.linalg.norm(ends[0] - pe[0]) + np.linalg.norm(ends[1] - pe[1]) > \
           np.linalg.norm(ends[0] - pe[1]) + np.linalg.norm(ends[1] - pe[0]):
            ends = ends[::-1]  # keep end identity across frames (u's sign is arbitrary)
        moved = [pm[k] + float(np.linalg.norm(ends[k] - pe[k])) for k in (0, 1)]
    pick = {"auto": lambda e: -moved[e], "top": lambda e: -ends[e][1], "bottom": lambda e: ends[e][1],
            "left": lambda e: -ends[e][0], "right": lambda e: ends[e][0]}[base_end]
    base = ends[max((0, 1), key=pick)]

    # width profile along the axis, oriented base -> tip
    sg = -1.0 if np.dot(base - c, u) > 0 else 1.0
    nb = 30  # slices; width of a slice = its extent across the axis
    along = Line(c, sg * u)
    xs, ys = R.outermost(along, (np.arange(1, nb) / nb - 0.5) * length)
    b = np.clip(((along(xs, ys) / length + 0.5) * nb).astype(int), 0, nb - 1)
    across = (ys - cy) * u[0] - (xs - cx) * u[1]
    hi, lo = np.full(nb, -np.inf), np.full(nb, np.inf)
    np.maximum.at(hi, b, across)
    np.minimum.at(lo, b, across)
    prof = np.where(hi >= lo, hi - lo + 1, 0)
    shaft = np.percentile(prof[prof > 0], 25) if (prof > 0).any() else 0
    bulge = float(prof[:nb // 3].max() / shaft) if shaft > 0 else None

    ang = float(np.degrees(np.arctan2(-u[1], u[0])))  # screen angle, counter-clockwise, 0 = horizontal
    ang = (ang + 90) % 180 - 90
    ch = {"centroid_x": cx / W, "centroid_y": cy / H, "area": m00 / (W * H),
          "axis_len": length / H, "axis_width": width / H, "len_over_width": length / width,
          "axis_angle": ang, "bulge": bulge}
    return ch, (ends, moved)


def _overlay(mask, W, H):
    x, y, w, h = cv2.boundingRect(mask.view(np.uint8))
    cs, _ = cv2.findContours(np.ascontiguousarray(mask[y:y + h, x:x + w]).view(np.uint8), cv2.RETR_EXTERNAL,
                             cv2.CHAIN_APPROX_SIMPLE, offset=(x, y)) if w else ((), None)
    cs = sorted(cs, key=cv2.contourArea, reverse=True)[:3]
    polys = []
    for c in cs:
        eps = 0.005 * cv2.arcLength(c, True)
        while len(p := cv2.approxPolyDP(c, eps, True)) > 64:  # at most 64 vertices per polygon
            eps *= 1.5
        if len(p) >= 3:
            polys.append((p.reshape(-1, 2) / [W, H]).round(4).tolist())
    boxes = []
    if cs:
        x, y, w, h = cv2.boundingRect(np.concatenate(cs))
        boxes = [[round(x / W, 4), round(y / H, 4), round(w / W, 4), round(h / H, 4)]]
    return {"points": [], "boxes": boxes, "masks": polys}


def _raster(poly, W, H):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.round(np.asarray(poly, float) * [W, H]).astype(np.int32)], 1)
    return m.astype(bool)


def painted(groups, W, H):
    """v4.39 `track.groups` (cli.parse_groups) for sam2_mask: each pinned group with a polygon is one SAM object, its
    polygon the mask prompt on the stream's first frame (the seed: cli runs both ways from roi.t_ms), its `fixes`
    [{t_ms, poly}] (the owner's corrections) more mask prompts on those frames. vNEXT (paw-o23z, cli.shaft_mask_scene): a
    group or fix may give `polys` (several outlines: one object, their union) for `poly`. -> [{name, part, who, shaft (its
    shaft / depth flag), mask, fixes: [(t_ms, mask)]}] (empty: the box / clicks path as before)."""
    out = []
    for g in groups or ():
        if not g.get("pinned", True) or not g.get("poly"):
            continue
        part = g.get("part") or str(g["name"]).split("_")[-1].rstrip("0123456789")
        from pawtrack.partlabel import erased_mask
        er = erased_mask(g, W, H)   # v4.53: what the owner erased stays out of the seed mask
        ras = lambda q: np.logical_or.reduce([_raster(x, W, H) for x in q["polys"]]) if q.get("polys") else _raster(q["poly"], W, H)
        out.append({"name": g["name"], "part": part, "who": g.get("who"), "shaft": bool(g.get("shaft") or g.get("depth")),
                    "mask": ras(g) & (True if er is None else ~er), "fixes": [(float(f["t_ms"]), ras(f)) for f in g.get("fixes") or ()],
                    "rival": bool(g.get("rival")), "t_ms": g.get("t_ms")})
    return apart(out)


RIVAL = ("balls", "sheath", "penis")   # paw-q8we2: what SAM takes for a penis
IGNORE_NEAR = 1.0   # an ignore region counts within this many part widths of its outline (the balls start at most .68 off on 15 dev paintings); a watermark does not


def apart(objs):
    """paw-q8we2: the parts asked for, then at most one rival: what must not be taken for them (groups[].rival: painted in the run's range, never measured), {name, part,
    who, rival, at: {t_ms: its mask on that frame}} without what the parts' own paintings cover there. The ignore regions near the part, all
    of them one object (painted as "not this", so a ring over the part too: what is left of it counts); without any, for a shaft, the
    one part SAM would take for it (the first of RIVAL, the nearest of those; not one that is mostly the part's own painting). It costs
    about a quarter of the pass. A second part won nothing, and one object of everything painted did worse (experiments/samballs)."""
    mine = [o for o in objs if not o.get("rival")]
    k, no, others = shaft_pair(mine)[0] if mine else None, {}, []
    far = lambda m: cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5)
    me = mine[k or 0]["mask"] if mine else np.zeros((1, 1), bool)
    near = far(~me) <= IGNORE_NEAR * 2 * far(me).max() if me.any() and any(o["name"].startswith("ignore") for o in objs) else me
    for o in objs if mine else ():
        ignore = o["name"].startswith("ignore")
        if not o.get("rival") or not ignore and (k is None or o["part"] not in RIVAL) or ignore and not (o["mask"] & near).any():
            continue
        m, t = o["mask"], o["t_ms"]
        for q in mine:
            if None in (q["t_ms"], t) or abs(q["t_ms"] - t) <= 1:
                m = m & ~q["mask"]
        if np.count_nonzero(m) < max(MIN_PIXELS, 0 if ignore else 0.5 * np.count_nonzero(o["mask"])):
            continue
        if ignore:
            no[t] = no[t] | m if t in no else m
        else:
            others.append({**o, "at": {t: m}})
    mid = lambda m: np.argwhere(m).mean(0) if m.any() else np.zeros(2)
    others.sort(key=lambda o: (RIVAL.index(o["part"]), float(np.linalg.norm(mid(o["mask"]) - mid(mine[k]["mask"])))))
    no = [{"name": "ignore", "part": "ignore", "who": None, "shaft": False, "rival": True, "fixes": [], "at": no}] if no else []
    return mine + (no or others[:1])


def shaft_pair(objs):
    """(shaft index, receiving region index | None) among the painted objects: the one flagged shaft / depth, else the penis /
    knot, and the region it goes into (another character's anus / slit / hips / head ..., else any other group that is no rival) | (None, None)."""
    from pawtrack.shaft import RECEIVE
    mine = [k for k, o in enumerate(objs) if not o.get("rival")]
    s = next((k for k in mine if objs[k].get("shaft")), next((k for k in mine if objs[k]["part"] in ("penis", "knot")), None))
    if s is None:
        return None, None
    rest = [k for k in range(len(objs)) if k != s]
    r = next((k for k in rest if objs[k]["part"] in RECEIVE and (not objs[s]["who"] or objs[k]["who"] != objs[s]["who"])), None)
    return s, (r if r is not None else next((k for k in rest if k in mine), None))


MASK_RAW = ("mL", "w", "holes", "gap", "edge", "dp", "bx", "by", "ex", "ey", "mconf", "ka", "kh", "ac", "sp", "spt", "shape",
            "gt", "ga", "gb", "gq")  # shaft.frame_measure + grip_measure (paw-hko2t: shaft.GRIP) -> cli.mask_inside
OFF, GROW, SHRUNK, STOLEN, JUMP_MS, SURE = 0.5, 1.6, 0.85, 0.5, 1200, 1.0   # paw-q8we2: Guard's and Jumps' limits
BACK = 0.05   # Jumps: the last mask away and the first one back share less than this (IoU): two jumps, not one part moving
REACH = 0.05   # frame heights around the last sure mask that still are its place (Guard)


class Jumps:
    """paw-q8we2: did SAM leave the part for something else? One frame tells no wrong object from a part that comes out fast: both
    are a mask off the last sure one, larger, after the part had shrunk (Guard's own limits). The way back does: the part comes
    back in one piece, SAM on the balls jumps back (IoU 0 to .01 on the owner's shot, .14 to .66 where the shaft did come out).
    settled() holds the rows of such a stretch until it ends. In one piece, or after JUMP_MS: they go out as they are. By a jump:
    redo = its frames, proven = True, and the caller runs SAM from there again under a Guard. A shot without one is tracked as if
    this were not here."""

    def __init__(self, k, dt_ms):   # k: the object watched
        self.k, self.most, self.fade = k, max(2, round(JUMP_MS / max(dt_ms, 1.0))), 0.5 ** (dt_ms / 2000.0)
        self.near, self.a, self.top, self.far, self.wait, self.redo, self.proven = None, 0, 0.0, None, [], None, False

    def settled(self, rows, end):
        """rows (index in the chunk, ..., masks, scores) -> the rows that hold; an open stretch waits for the next chunk's (end: there is
        none, it goes out). redo = (the rows of the stretch, the chunk index of the frame that showed it)."""
        for row in rows:
            m = row[-2][self.k][::4, ::4]
            a = np.count_nonzero(m)
            on = 1.0 if self.near is None else np.count_nonzero(m & self.near) / max(min(a, np.count_nonzero(self.near)), 1)
            if self.wait:
                back = a and on >= OFF and a <= GROW * self.a
                if back and np.count_nonzero(m & self.far) < BACK * np.count_nonzero(m | self.far):
                    self.redo, self.proven, self.wait, self.top = (self.wait, row[0]), True, [], self.top / m.size
                    return
                self.far = m if a else self.far
                if not back and len(self.wait) < self.most:
                    self.wait.append(row)
                    continue
                yield from self.wait
                self.wait = []
            elif a and on < OFF and a > GROW * self.a and self.a < SHRUNK * self.top:
                self.wait, self.far = [row], m
                continue
            ok = a and row[-1][self.k] > 1 / (1 + np.exp(-SURE))
            if ok:
                q = 2 * max(1, round(REACH * m.shape[0])) + 1
                self.near, self.a = cv2.dilate(m.astype(np.uint8), np.ones((q, q), np.uint8)) > 0, a
            self.top = max(self.top * self.fade, a if ok else 0)
            yield row
        if end:
            yield from self.wait


class Guard:
    """paw-q8we2: SAM on something else than the part. When a shaft goes into the mouth its mask shrinks to nothing, and SAM, which
    must find it somewhere, takes the balls: another place, a mask some times the size, a score of 0.9. Per object and frame
    (on the 256 x 256 masks SAM decides on, on the card, without a wait for it), a mask is no more the part when either
      - Jumps has seen SAM leave the part in this pass, and it lies off the last sure mask (under OFF of it within REACH of that one), is over GROW times its size, and the part had
        shrunk before it (its last sure size under SHRUNK of its largest of late): the part went, something else came. After
        JUMP_MS the mask is taken as the part all the same (it did move while it was hidden);
      - or a rival object (exclusive) has STOLEN more than half of it.
    Such a frame is a hidden one: no mask, score 0, and its memory and pointer are those of the last sure frame, so SAM keeps
    looking for the part and never learns the other thing. The state goes on from chunk to chunk (one direction of a run)."""

    def __init__(self, dt_ms, jumps=None):
        """jumps: (the watched object's index, its largest size of late as a share of the frame), from Jumps; None: it has seen no jump."""
        self.most, self.fade, self.st = max(2, round(JUMP_MS / max(dt_ms, 1.0))), 0.5 ** (dt_ms / 2000.0), None
        self.jumps, self.new = jumps, True

    def sure(self, out, which, torch):
        """The objects `which` are where out has them (a painted frame)."""
        m = (out["pred_masks"] > 0).float()
        a = m.sum((1, 2, 3))
        top = a.clone()
        if self.jumps and self.new:
            top[self.jumps[0]] = top[self.jumps[0]].clamp(min=self.jumps[1] * m[0].numel())
        new = {"m": m, "a": a, "n": torch.zeros_like(a), "top": top, "mem": out["maskmem_features"], "ptr": out["obj_ptr"]}
        c = torch.tensor(which, device=a.device)
        self.st = new if self.st is None else {k: torch.where(c.view(-1, *[1] * (v.dim() - 1)), v, self.st[k]) for k, v in new.items()}

    def __call__(self, out, raw, aspect, torch):
        """out (sam2's frame output, a batch of objects; pred_masks already exclusive), raw: the masks before that -> out."""
        F = torch.nn.functional
        L = out["pred_masks"].float()
        m = (L > 0).float()
        size = m.sum((1, 2, 3))
        there = (out["object_score_logits"].float().flatten() > 0) & (size > 0)
        s, self.new = self.st, False
        ry = max(1, round(REACH * L.shape[-2]))
        rx = max(1, round(REACH * L.shape[-1] / aspect))
        near = F.max_pool2d(F.max_pool2d(s["m"], (2 * ry + 1, 1), 1, (ry, 0)), (1, 2 * rx + 1), 1, (0, rx))
        on = (m * near).sum((1, 2, 3)) / torch.minimum(size, near.sum((1, 2, 3))).clamp(min=1)
        off = there & bool(self.jumps) & (on < OFF) & (size > GROW * s["a"]) & (s["a"] < SHRUNK * s["top"]) & (s["n"] < self.most)
        took = there & (size < STOLEN * (raw > 0).float().sum((1, 2, 3)))
        bad = off | took
        ok = there & ~bad & (out["object_score_logits"].float().flatten() > SURE)   # a doubtful mask is shown, not learnt: it is often the first step to the other thing
        w = lambda c, x, y: torch.where(c.view(-1, *[1] * (x.dim() - 1)), x, y)
        self.st = {"m": w(ok, m, s["m"]), "a": w(ok, size, s["a"]), "n": w(off, s["n"] + 1, w(ok, torch.zeros_like(size), s["n"])),
                   "top": torch.maximum(s["top"] * self.fade, w(ok, size, torch.zeros_like(size))),
                   "mem": w(ok, out["maskmem_features"], s["mem"]), "ptr": w(ok, out["obj_ptr"], s["ptr"])}
        return {**out, "pred_masks": w(bad, L.clamp(max=-10), L), "object_score_logits": w(bad, torch.full_like(out["object_score_logits"], -20.0), out["object_score_logits"]),
                "maskmem_features": w(bad, s["mem"], out["maskmem_features"]), "obj_ptr": w(bad, s["ptr"], out["obj_ptr"])}


def _propagate(pred, state, torch, head=1, guard=None, exclusive=()):
    """pred.propagate_in_video(state), forward from the first prompted frame, with the objects as one batch (sam2 runs them
    one at a time: the pass is bound by its per-call overhead, not the math) -> (idx, obj ids, logits at the frame's size, object
    scores). Each object keeps its own memory, so it is the same tracking. An object not prompted on a frame the others are: on
    the first `head` frames (a chunk's anchors, in no order of time) its nearest prompt stands in, further on what it is tracked to there.
    paw-q8we2 exclusive: the objects (indices) that share no pixel: it is the one's with the highest score, in what comes out and in what
    SAM remembers. Never the region a shaft goes into: hips may be painted right over the shaft.
    guard: a Guard, its frames hidden ones."""
    pred.propagate_in_video_preflight(state)
    n = len(state["obj_ids"])
    per = [state["output_dict_per_obj"][k]["cond_frame_outputs"] for k in range(n)]
    keys = sorted(set().union(*per))
    cat = lambda outs: {k: [torch.cat(x) for x in zip(*(o[k] for o in outs))] if k == "maskmem_pos_enc" else torch.cat([o[k] for o in outs])
                        for k in ("maskmem_features", "maskmem_pos_enc", "pred_masks", "obj_ptr", "object_score_logits")}
    both = {"cond_frame_outputs": {}, "non_cond_frame_outputs": {}}
    aspect = state["video_width"] / state["video_height"]
    pred.non_overlap_masks_for_mem_enc = bool(exclusive)
    pred.__dict__.pop("_apply_non_overlapping_constraints", None)   # the class' own: every object of the batch
    if exclusive:
        every = pred._apply_non_overlapping_constraints
        some = torch.tensor([k in exclusive for k in range(n)], device=state["device"])[:, None, None, None]

        def apart_only(x):   # still on pred while the next chunk's paintings go in, one object at a time: nothing to keep apart there
            return x if len(x) != n else torch.where(some, every(torch.where(some, x, torch.finfo(x.dtype).min)), x)
        pred._apply_non_overlapping_constraints = apart_only
    for idx in range(keys[0], state["num_frames"]):
        given = [o.get(idx) for o in per]
        if any(given) and (idx < head or all(given)):
            out = cat([g or o[max((t for t in o if t < idx), default=min(o))] for g, o in zip(given, per)])
        else:
            out, _ = pred._run_single_frame_inference(inference_state=state, output_dict=both, frame_idx=idx, batch_size=n,
                                                      is_init_cond_frame=False, point_inputs=None, mask_inputs=None, reverse=False,
                                                      run_mem_encoder=True)
            raw = out["pred_masks"]
            if exclusive:
                out = {**out, "pred_masks": pred._apply_non_overlapping_constraints(raw)}
            if guard:
                out = guard(out, raw, aspect, torch)
            if any(given):
                own = [{k: [x[j:j + 1] for x in v] if k == "maskmem_pos_enc" else v[j:j + 1] for k, v in out.items()} for j in range(n)]
                out = cat([g or o for g, o in zip(given, own)])
        if guard and any(given) and (idx >= head or guard.new):   # a painting is sure
            guard.sure(out, [bool(g) or idx < head for g in given], torch)
        both["cond_frame_outputs" if any(given) else "non_cond_frame_outputs"][idx] = out
        yield idx, state["obj_ids"], pred._get_orig_video_res_output(state, out["pred_masks"])[1], out["object_score_logits"]


LAG = True   # paw-dp1yr: masks / scores copied one frame behind SAM (pinned, non_blocking), so the GPU never waits for the copy


def _lagged(gen, skip, torch):
    """(idx, ids, logits, score logits) from _propagate -> (idx, [bool mask per object], [object score per object]) for idx >= skip.
    Each frame's masks and scores go to pinned host memory without a sync and are handed out when SAM has queued the next
    frame: the copy waits on the GPU only for that frame, not for the one SAM works on. Same values as .cpu() per frame."""
    pend = side = None
    # paw-txgrc: on ROCm (RX 9070 XT, Windows) such a copy can run before the mask it copies is computed: masks of the whole frame,
    # or an older frame's. There the copy starts once the frame is through, on a stream of its own (no wait for the next one).

    def done(q):
        idx, hm, hc, ev = q
        ev.synchronize()
        if side:
            with torch.cuda.stream(side):
                hm, hc = hm.cpu(), hc.cpu()
        return idx, list(hm.numpy()), hc.tolist()
    for idx, _, logits, score in gen:
        if idx < skip:
            continue
        mb = logits[:, 0] > 0
        sc = torch.sigmoid(score[:, 0].float())
        if not (LAG and mb.is_cuda):
            yield idx, list(mb.cpu().numpy()), sc.tolist()
            continue
        hm, hc = mb, sc
        if torch.version.hip:
            side = side or torch.cuda.Stream()
        else:
            hm, hc = torch.empty(mb.shape, dtype=mb.dtype, pin_memory=True), torch.empty(sc.shape, dtype=sc.dtype, pin_memory=True)
            hm.copy_(mb, non_blocking=True)
            hc.copy_(sc, non_blocking=True)
        ev = torch.cuda.Event()
        ev.record()
        if pend is not None:
            yield done(pend)
        pend = (idx, hm, hc, ev)
    if pend is not None:
        yield done(pend)


def _track_painted(pred, prep, Frames, frames, objs, p, H, W, torch, dev):
    """The painted-seed path (v4.39). Per frame and object: sem_<name>_{area, x, y (centroid), alen, awid (axis length /
    width), lw (length over width), vis (area / the seed frame's), scale (sqrt(vis) - 1: + = bigger), conf (SAM's
    object score), bulge / angle (mask_stats' bulge, base end auto, and axis_angle: the box path's, paw-mtsf)}; with a shaft (vNEXT: with or without a receiving region), the shaft's raw measure sem_<shaft>_<MASK_RAW>
    (cli.mask_inside turns it into _in / _in_conf / _len / _ain / _ain_conf / _why, knot and grip: paw-hko2t). p["raw_masks"] (vNEXT, the T run's shaft pass: cli._shaft_scene): the overlay
    is only raw = (the objects' bool masks, their scores), no channels (paw-qmc4: the caller measures). Chunks as the box path; every chunk's head = [the seed frame + the seed masks,
    the latest corrected frame + its masks, the last emitted frame + its masks], so the original seed and the newest
    correction stay anchors while memory stays bounded by the chunk."""
    from pawtrack.shaft import BASE_PARTS, MIN_PX, carried_measure, grip_measure, width_ref
    n, sk = len(objs), shaft_pair(objs)
    asked = sum(not o.get("rival") for o in objs)   # paw-q8we2: the rivals come after these
    exclusive, guard, watch = [sk[0] or 0, *range(asked, n)] if asked < n else (), None, None
    # paw-q8we2: the shaft's own base part among them (balls, sheath): where its base end is, and what stays in view when it is gone
    bp = None if sk[0] is None else next((k for q in BASE_PARTS for k, o in enumerate(objs) if k != sk[0] and o["part"] == q and o["who"] == objs[sk[0]]["who"]), None)
    wref = u = None   # the shaft corridor's steady width (shaft.width_ref) and its axis (shaft.carried_measure): this half starts at the seed
    it = iter(frames)
    f0 = next(it)
    # paw-q8we2: a rival's paintings on other frames than the seed: each such frame is an anchor of its own (p["rival_frames"]: t_ms -> its picture)
    still = p.get("rival_frames") or {}
    seed = (prep(f0[1]), [o["mask"] for o in objs[:asked]] + [next((m for t, m in o["at"].items() if t not in still), None) for o in objs[asked:]])
    away = [(prep(still[t]), [None] * asked + [o["at"].get(t) for o in objs[asked:]]) for t in sorted({t for o in objs[asked:] for t in o["at"]} & set(still))]
    ts, body, fixed = [f0[0]], [seed[0]], {}
    fixf, carry, last, ends, area0, tprev = None, None, None, [None] * n, [None] * n, f0[0]   # carry: the last frame the part was on, last: of those that went out
    amp = torch.autocast("cuda", dtype=torch.bfloat16) if dev == "cuda" else nullcontext()
    with torch.inference_mode(), amp:
        while True:
            for t, img in islice(it, max(0, p["chunk_frames"] - len(body))):
                tol, tprev = p.get("fix_tol_ms") or 0.5 * abs(t - tprev) or 20, t   # fix_tol_ms: a thinned stream (cli shaft_stride)
                ts.append(t)
                body.append(prep(img))
                fx = {k: m for k, o in enumerate(objs) for tf, m in o["fixes"] if abs(tf - t) <= tol}
                if fx:
                    fixed[len(body) - 1] = fx
            if not body:
                return
            head = away if carry is None else [seed] + away + ([fixf] if fixf else []) + [carry]
            state = pred.init_state((Frames([h[0] for h in head] + body), H, W))
            for k in range(n):   # sam2 numbers its objects as their first masks come, and a rival's may come first (away)
                pred._obj_id_to_idx(state, k + 1)
            for j, (_, ms) in enumerate(head):
                for k, m in enumerate(ms):
                    if m is not None and (m.any() or (j == 0 and k < asked)):
                        pred.add_new_mask(state, frame_idx=j, obj_id=k + 1, mask=torch.from_numpy(m))
            if carry is None:
                for k, m in enumerate(seed[1]):
                    if m is not None:
                        pred.add_new_mask(state, frame_idx=len(head), obj_id=k + 1, mask=torch.from_numpy(m))
            for i, fx in fixed.items():
                if i or carry is not None:
                    for k, m in fx.items():
                        pred.add_new_mask(state, frame_idx=len(head) + i, obj_id=k + 1, mask=torch.from_numpy(m))
            if watch is None and len(ts) > 1:
                dt = abs(ts[-1] - ts[0]) / (len(ts) - 1)
                watch, guard = Jumps(sk[0] or 0, dt), Guard(dt) if exclusive else None

            def rows(k0=len(head), loop=_propagate(pred, state, torch, len(head) + (carry is None), guard, exclusive)):
                nonlocal carry, fixf
                for idx, masks, conf in _lagged(loop, k0, torch):   # paw-qmc4: one copy per frame, not one per object
                    i = idx - k0
                    carry = (body[i], masks) if carry is None or masks[0].any() else carry   # paw-94msa: the last frame the part was on
                    if i in fixed:
                        fixf = (body[i], masks)
                    yield i, ts[i], body[i], fixed.get(i), masks, conf
            done = len(body) < p["chunk_frames"]
            for _, t, img, _, masks, conf in rows() if watch is None or watch.proven else watch.settled(rows(), done):
                last = (img, masks) if last is None or masks[0].any() else last
                if p.get("raw_masks"):   # paw-qmc4: the shaft pass measures the masks itself; the stats and outlines below went unused
                    yield t, {"value": None, "channels": {}, "confidence": min(conf[:asked])}, {"raw": (masks[:asked], conf[:asked])}
                    continue
                ch, ov = {}, {"points": [], "boxes": [], "masks": [], "mask_of": []}
                for k, o in enumerate(objs[:asked]):
                    nm = f"sem_{o['name']}_"
                    st, ends[k] = mask_stats(masks[k], "auto", ends[k])
                    if st is None:
                        ch.update({nm + c: None for c in ("area", "x", "y", "alen", "awid", "lw", "vis", "scale", "bulge", "angle")})
                        ch[nm + "conf"] = conf[k]
                        continue
                    area0[k] = area0[k] or st["area"]  # the stream's first frame is the seed (both halves)
                    v = st["area"] / area0[k]
                    ch.update({nm + "area": st["area"], nm + "x": st["centroid_x"], nm + "y": st["centroid_y"], nm + "alen": st["axis_len"],
                               nm + "awid": st["axis_width"], nm + "lw": st["len_over_width"], nm + "vis": v, nm + "scale": float(np.sqrt(v)) - 1,
                               nm + "conf": conf[k], nm + "bulge": st["bulge"], nm + "angle": st["axis_angle"]})
                    po = _overlay(masks[k], W, H)["masks"]
                    ov["masks"] += po
                    ov["mask_of"] += [k] * len(po)
                base = Runs.of(masks[bp]) if bp is not None else None
                base = base if base is not None and base.n >= MIN_PX else None
                if sk[0] is not None:   # vNEXT (paw-o23z): no region painted: measured all the same (the area needs none)
                    fm, u = carried_measure(u, masks[sk[0]], masks[sk[1]] if sk[1] is not None else None, conf[sk[0]], wref,
                                            base and base.center(), turn=p.get("shaft_turn", False))
                    wref = width_ref(wref, fm)
                    fm.update(grip_measure(masks[sk[0]], fm))   # paw-hko2t: a hand splitting the shaft (no points: no occluder known)
                    ch.update({f"sem_{objs[sk[0]]['name']}_{c}": fm.get(c) for c in MASK_RAW})
                    # paw-8wf5c: the region in SAM's view (shaft.inside_gaps), or (paw-q8we2) its own base part; neither painted: unknown
                    ch[f"sem_{objs[sk[0]]['name']}_anc"] = None if sk[1] is None and bp is None else float(base is not None or (
                        sk[1] is not None and np.count_nonzero(masks[sk[1]]) >= MIN_PX))
                ov["conf"] = [round(c, 3) for c in conf[:asked]]   # vNEXT (paw-fhxci): SAM's object score per object (mask_of indexes it)
                yield t, {"value": ch.get(f"sem_{objs[0]['name']}_vis"), "channels": ch, "confidence": min(conf[:asked])}, ov
            if watch and watch.redo:   # paw-q8we2: from the frame SAM left the part on
                (again, j), watch.redo = watch.redo, None
                fixed = {k: r[3] for k, r in enumerate(again) if r[3]} | {len(again) + i - j: fx for i, fx in fixed.items() if i >= j}
                carry, ts, body = last, [r[1] for r in again] + ts[j:], [r[2] for r in again] + body[j:]
                guard = Guard(dt, (watch.k, watch.top))
                del state
                if dev == "cuda":   # SAM is a frame ahead: pictures sent to the card now came out wrong now and then (ROCm: the same run, other masks)
                    torch.cuda.synchronize()
                continue
            ts, body, fixed = [], [], {}
            del state
            if done:
                return


_PRED = {}  # (model, device) -> video predictor; cleared by serve when another GPU tracker loads
_PARKED = {}  # paw-dp1yr: (model, device) -> the compiled predictor vram took off the card, its weights in RAM (~0.2 GB)


def _park(k):
    """vram's drop for SAM: a compiled predictor goes to RAM instead of away. serve unloads it whenever another tracker runs
    (every T run's points pass), and a new one would compile again (~14 s from the disk cache); this one comes back to the card
    as it was, so its compiled code still fits. An eager one is dropped (it loads in ~2 s)."""
    pred = _PRED.pop(k, None)
    if pred is not None and k[1] == "cuda" and getattr(pred, "_compiled", False):
        _PARKED.clear()
        _PARKED[k] = pred.to("cpu")


def _bf16_weights(model, torch):
    """paw-ky19b: on CUDA every SAM call runs under bf16 autocast, which casts each Linear / Conv weight and bias to bf16 on
    every call (its cast cache is off under inference_mode): ~570 cast kernels a frame, half of the pass's launches. Cast
    once here instead: the same bf16 values reach the same kernels, so the same masks (only autocast ever runs these)."""
    for m in model.modules():
        if isinstance(m, (torch.nn.Linear, torch.nn.Conv1d, torch.nn.Conv2d, torch.nn.ConvTranspose2d)):
            m.to(torch.bfloat16)


COMPILED = (("image_encoder", False), ("memory_encoder", None), ("sam_prompt_encoder", None), ("sam_mask_decoder", None),
            ("memory_attention", True))   # (module, dynamic): sam2's own VOS set (SAM2VideoPredictorVOS); memories vary in number


def _compile(pred):
    """paw-dp1yr: the modules sam2's vos_optimized build compiles, under torch.compile's default mode (pawtrack.gpu.compiled:
    eager where it cannot). On the owner's shaft scene (RTX 4090, 2 objects): 0.77 -> 0.60 s per video second, masks at mean
    IoU 0.98 / depth r 0.995 against eager, inside SAM's own run-to-run spread (a chunk one frame shorter: r 0.989). Its
    max-autotune mode compiles for many minutes for no measured gain; reduce-overhead (CUDA graphs) gained 3 % and needs
    every output cloned (sam2 keeps them across frames)."""
    from pawtrack import gpu
    if not gpu.compile_ok():
        return
    for name, dyn in COMPILED:
        m = getattr(pred, name)
        m.forward = gpu.compiled(m.forward, f"sam2 {name}", fullgraph=True, dynamic=dyn)
    pred._compiled = True


def _checkpoint(size):
    path = CACHE / MODELS[size][1]
    if not path.exists():
        url = CKPT_URL + MODELS[size][1]
        print(f"pawtrack: downloading SAM 2.1 {size} checkpoint (Apache-2.0, Meta AI, "
              f"https://github.com/facebookresearch/sam2)\n  {url}\n  -> {path}", file=sys.stderr)
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.replace(path)
    return path


@register("sam2_mask", "SAM 2.1 mask (box or clicks)", roi="box_or_points", channels=CHANNELS, params=[
    param("primary", "Primary signal", "choice", "len_over_width",
          choices=["len_over_width", "centroid_auto", "centroid_x", "centroid_y", "area",
                   "axis_len", "axis_width", "axis_angle", "bulge"]),
    param("model", "Model size", "choice", "small", choices=list(MODELS)),
    param("bulge_base", "Bulge: base end", "choice", "auto", choices=["auto", "top", "bottom", "left", "right"]),
    param("chunk_frames", "Frames per chunk (memory ceiling)", "int", 150, 16, 2000),
])
def track(frames, roi, p):
    os.environ.setdefault("TQDM_DISABLE", "1")
    import torch
    import sam2.sam2_video_predictor as svp
    from sam2.build_sam import build_sam2_video_predictor

    dev = "cuda" if torch.cuda.is_available() else "cpu"
    from pawtrack import vram; vram.cap(f"sam2_mask:{p['model']}", max(3, 2 + 0.004 * p["chunk_frames"]))  # measured peak ~1 GiB + 5.4 MB/chunk frame (3 objects batched, small); PAWTRACK_VRAM_GB overrides
    if dev == "cpu":
        print("pawtrack: CUDA not available, SAM 2 runs on CPU (very slow)", file=sys.stderr)
    if (p["model"], dev) not in _PRED:  # one predictor per process (pawtrack serve keeps it between requests)
        from pawtrack.progress import sub   # the stage before (e.g. the shaft pass) comes back after the load
        vram.evict([f"sam2_mask:{k[0]}" for k in _PRED])
        _PRED.clear()
        with sub("model load"), vram.loading(f"sam2_mask:{p['model']}", lambda k=(p["model"], dev): _park(k)):
            pred = _PARKED.pop((p["model"], dev), None)
            if pred is not None:
                pred.to(dev)
            else:
                pred = build_sam2_video_predictor(MODELS[p["model"]][0], str(_checkpoint(p["model"])), device=dev)
                if dev == "cuda":
                    _bf16_weights(pred, torch)
                    _compile(pred)
            _PRED[p["model"], dev] = pred
    pred = _PRED[p["model"], dev]
    pred.fill_hole_area = 0  # needs sam2's optional CUDA op (not built); cosmetic only
    # ponytail: init_state() only takes a path; this hands it our in-memory frames instead.
    # Relies on sam2 internals (pinned commit in pyproject.toml): images[i] -> normalized CHW float tensor.
    svp.load_video_frames = lambda video_path, **kw: video_path
    S = pred.image_size
    mean = torch.tensor([0.485, 0.456, 0.406], device=dev)[:, None, None]
    std = torch.tensor([0.229, 0.224, 0.225], device=dev)[:, None, None]

    class Frames(list):  # uint8 (3, S, S) on device; normalized on access
        def __getitem__(self, i):
            return (super().__getitem__(i).float() / 255 - mean) / std

    def small(bgr):
        return cv2.cvtColor(cv2.resize(bgr, (S, S), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)

    def prep(rgb):   # a small() frame onto the device
        return torch.from_numpy(rgb).to(dev).permute(2, 0, 1)

    from pawtrack.progress import pulling
    pulling(None)   # paw-s00ph: the frames read ahead (below) are not tracked yet: progress = the rows SAM has finished
    it = iter(frames)
    f0 = next(it, None)
    if f0 is None:
        return
    H, W = f0[1].shape[:2]
    # paw-8qba0: the frames are decoded and resized in a thread, up to a chunk ahead of SAM. Pulled when a chunk starts,
    # they stalled the run ~0.7 s every chunk_frames frames (150 frames x ~4 ms decode + resize, the GPU idle meanwhile).
    from pawtrack.cli import ahead
    it, f0 = ahead(((t, small(img)) for t, img in it), min(p["chunk_frames"], PREFETCH_MAX)), (f0[0], small(f0[1]))
    objs = painted(p.get("groups"), W, H)
    if objs:  # v4.39: the painted seed (a modifier's own run): one SAM object per group, its mask the prompt
        p = {**p, "rival_frames": {t: small(img) for t, img in (p.get("rival_frames") or {}).items()}}
        yield from _track_painted(pred, prep, Frames, chain([f0], it), objs, p, H, W, torch, dev)
        return
    if roi["kind"] == "box":
        prompt = {"box": np.array([roi["x"] * W, roi["y"] * H, (roi["x"] + roi["w"]) * W, (roi["y"] + roi["h"]) * H])}
        if roi.get("points"):  # box plus clicks (positives inside the region, negatives on its neighbors)
            prompt.update(points=np.array(roi["points"], np.float32) * [W, H], labels=np.array(roi["labels"], np.int32))
    else:  # clicks; optional roi["labels"]: 1 = positive (default), 0 = negative (exclude this spot)
        pts = np.array(roi["points"], np.float32) * [W, H]
        prompt = {"points": pts, "labels": np.array(roi.get("labels") or [1] * len(pts), np.int32)}
    first = prep(f0[1])
    ts, body = [f0[0]], [first]
    carry, ends = None, None  # (frame tensor, mask) of the last emitted frame
    raws, c0 = [], None
    amp = torch.autocast("cuda", dtype=torch.bfloat16) if dev == "cuda" else nullcontext()
    with torch.inference_mode(), amp:
        while True:
            for t, img in islice(it, p["chunk_frames"] - len(body)):
                ts.append(t)
                body.append(prep(img))
            if not body:
                return
            head = [] if carry is None else [first, carry[0]]
            state = pred.init_state((Frames(head + body), H, W))
            pred.add_new_points_or_box(state, frame_idx=0, obj_id=1, **prompt)
            if carry is not None and carry[1].any():
                pred.add_new_mask(state, frame_idx=1, obj_id=1, mask=torch.from_numpy(carry[1]))
            last = carry
            for idx, (mask,), (conf,) in _lagged(_propagate(pred, state, torch, len(head) or 1), len(head), torch):
                i = idx - len(head)
                ch, ends = mask_stats(mask, p["bulge_base"], ends)
                if ch is None:
                    value, ch = None, dict.fromkeys(CHANNELS)
                elif p["primary"] == "centroid_auto":
                    value = (ch["centroid_x"] * W, ch["centroid_y"] * H)  # core projects on the motion axis
                elif p["primary"] == "centroid_y":
                    value = -ch["centroid_y"]  # up = higher, like the other trackers
                else:
                    value = ch[p["primary"]]
                # raw_px: what the primary measures, in frame px: the centroid coordinate for centroid_x / _y,
                # distance from the first centroid for centroid_auto, else the visible length (axis_len)
                if ch["centroid_x"] is not None:
                    cx, cy = ch["centroid_x"] * W, ch["centroid_y"] * H
                    c0 = c0 or (cx, cy)
                    ch["raw_px"] = {"centroid_x": cx, "centroid_y": -cy, "centroid_auto": float(np.hypot(cx - c0[0], cy - c0[1]))
                                    }.get(p["primary"], ch["axis_len"] * H)
                raws.append(ch.get("raw_px"))
                yield ts[i], {"value": value, "channels": ch, "confidence": conf}, {**_overlay(mask, W, H), "conf": [round(conf, 3)]}
                last = (body[i], mask) if last is None or mask.any() else last
            done = len(body) < p["chunk_frames"]  # short chunk = frames exhausted
            carry, ts, body = last, [], []
            del state
            if done:
                low_motion_note("sam2_mask", raws)
                return
