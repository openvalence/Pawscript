"""Per-shot content tagger: RedRocket Hydra 3.5 (successor of JTP-3, e621 tags, SigLIP2-so400m NaFlex).

describe(video, start_ms, end_ms, params, emit_progress) -> {"tags": [{"tag","score","box"}], "summary": {...}, ...}

Model code + weights come from huggingface.co/RedRocket/Hydra (Apache-2.0) at a pinned revision into
<models folder>/.models/hydra/ (must be gitignored; the app's Settings > Models puts them there, a script may set
PAWTRACK_ALLOW_DOWNLOAD=1 to fetch them itself) and are imported from there. Heavy deps
(torch, pyvips, einops, safetensors) are imported lazily, so importing this module stays cheap.

Boxes come from the model's own CAM (as in upstream gui.pyw): gradient of the tag logit w.r.t. the
final per-patch SigLIP features, dotted with sign(features). One value per 16x16 px patch of the
~512x512-equivalent model input (e.g. 42x24 patches for 16:9 at seqlen 1024), so boxes are coarse.
"""
import hashlib
import os
import sys
import urllib.request
from pathlib import Path

from pawtrack import MODELS_DIR
from pawtrack.registry import param

REPO = "RedRocket/Hydra"  # formerly RedRocket/JTP-3 (that URL redirects here)
REVISION = "cfa9b0a1ffcf2b8df8553be7673210fd60fba23b"
WEIGHTS = "models/hydra-3.5.safetensors"
WEIGHTS_SHA256 = "5e9337c21019c51f2bb5b33d053ea3e2c0412e5ca972b5ea3c4c21e6987452ca"
CODE = [f"hydra/{m}.py" for m in ("__init__", "classification", "cufork", "glu", "head", "image",
                                  "label", "model", "pool", "siglip2")]
MODEL_DIR = MODELS_DIR / ".models" / "hydra"  # or the app's models folder (paw-cdot)

PARAMS = [
    param("frames", "Frames sampled", "int", 5, 1, 32),
    # Raw scores are not comparable across tags (noise gets 0.5+ on many species), so tags use the
    # model's per-tag thresholds calibrated on its embedded validation data, exactly like upstream's
    # GUI slider: 0 = speculative (F4), 0.5 = F1 (upstream default), 1 = confident (F0.25).
    param("confidence", "Tag confidence (0 = more tags, 1 = fewer)", "float", 0.5, 0.0, 1.0),
    param("box_thresh", "Box: heatmap level (x max)", "float", 0.5, 0.1, 0.95),
    param("seqlen", "Model patches (CAM detail vs. speed)", "int", 1024, 256, 2048),
    param("localize", "Compute boxes", "bool", True),
]

# --- rule table: real Hydra 3.5 tag names. Edit by hand. -------------------------------------
COUNT = {"solo": "solo", "duo": "duo", "trio": "trio", "group": "group"}
RATING = ["safe", "questionable", "explicit"]
ACTS = [
    "sex", "penetration", "anal", "anal_penetration", "vaginal", "vaginal_penetration", "oral",
    "oral_penetration", "fellatio", "autofellatio", "deep_throat", "irrumatio", "cunnilingus", "rimming", "ball_lick",
    "penis_lick", "double_penetration", "spitroast", "handjob", "footjob", "tailjob", "titfuck",
    "thigh_sex", "frottage", "grinding", "tribadism", "humping", "masturbation", "fingering",
    "anal_fingering", "vaginal_fingering", "fisting", "knotting", "anal_knotting", "vaginal_knotting",
    "oral_knotting", "dildo_insertion", "sex_toy_insertion", "kissing", "licking", "thrusting",
]
POSITIONS = [
    "from_behind_position", "doggystyle", "standing_doggystyle", "missionary_position",
    "reverse_missionary_position", "cowgirl_position", "reverse_cowgirl_position", "mating_press",
    "prone_bone_position", "spoon_position", "stand_and_carry_position",
    "reverse_stand_and_carry_position", "amazon_position", "piledriver_position", "69_position",
    "kneeling_oral_position", "facesitting", "knot_sitting", "dildo_sitting", "standing_sex",
    "all_fours", "bent_over", "on_back", "on_front", "on_top", "riding",
]
VIEWS = ["side_view", "front_view", "rear_view", "high-angle_view", "low-angle_view", "close-up",
         "genital_close-up", "x-ray_view", "internal", "penetrating_pov", "receiving_pov"]
PARTS = [
    "penis", "knot", "knotted_penis", "sheath", "balls", "vulva", "anus", "cloaca", "genital_slit",
    "butt", "breasts", "nipples", "tongue", "open_mouth", "tail", "paws", "hindpaw", "pawpads",
    "feet", "hooves", "canine_penis", "equine_penis", "feline_penis", "humanoid_penis",
    "tapering_penis", "flared_penis",
]
KNOT = ["knot", "knotted_penis", "knotting", "anal_knotting", "vaginal_knotting", "oral_knotting",
        "knot_sitting", "big_knot", "huge_knot", "imminent_knotting", "knot_hanging", "knotted_dildo"]
# Tags that get a CAM box by default (others: box None).
LOCALIZABLE = frozenset(ACTS + PARTS + KNOT + ["internal", "x-ray_view", "bulge"]) - {"sex"}
# ---------------------------------------------------------------------------------------------

_MODEL = None


def _download(rel, sha256=None):
    dst = MODEL_DIR / rel
    if dst.exists():
        return
    if not os.environ.get("PAWTRACK_ALLOW_DOWNLOAD"):  # paw-atp: the app fetches models on the user's say-so only (paw-cdot)
        print(f"pawtrack.describe: no tagger in {MODEL_DIR} (a script: set PAWTRACK_ALLOW_DOWNLOAD=1 to fetch it)", file=sys.stderr)
        raise RuntimeError("The tagger (Hydra 3.5) is not installed. Get it in Settings > Models.")
    url = f"https://huggingface.co/{REPO}/resolve/{REVISION}/{rel}"
    print(f"pawtrack.describe: downloading {url}", file=sys.stderr)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp, h = dst.with_suffix(dst.suffix + ".part"), hashlib.sha256()
    with urllib.request.urlopen(url) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 22):
            h.update(chunk)
            f.write(chunk)
    if sha256 and h.hexdigest() != sha256:
        tmp.unlink()
        raise RuntimeError(f"checksum mismatch for {rel}")
    os.replace(tmp, dst)


def _forget():
    global _MODEL
    _MODEL = None


def load(device="cuda", gb=3):
    """Hydra model on device (cached per process). Missing weights are an error (Settings > Models fetches them; a script
    may set PAWTRACK_ALLOW_DOWNLOAD=1 to fetch the ~1.1 GB itself, paw-atp). gb: this job's VRAM need for it
    (describe 3 GB; partlabel / the seeder ask for HYDRA_GB beside a tracker); counted every job (pawtrack/vram.py)."""
    global _MODEL
    from pawtrack import vram
    if str(device).startswith("cuda"):
        vram.cap("hydra", gb)
    if _MODEL is not None and _MODEL.embeds.proj.weight.device.type != str(device).split(":")[0]:
        vram.evict(["hydra"]) or _forget()   # the other device's copy goes (the hydra view may load it on the CPU)
    if _MODEL is not None:
        return _MODEL
    if not (MODEL_DIR / WEIGHTS).exists() and os.environ.get("PAWTRACK_ALLOW_DOWNLOAD"):  # else _download says it is missing
        print(f"pawtrack.describe: first run, fetching Hydra 3.5 (https://huggingface.co/{REPO}, "
              "Apache-2.0; base google/siglip2-so400m-patch16-naflex, Apache-2.0) "
              f"into {MODEL_DIR}", file=sys.stderr)
    from pawtrack.progress import sub
    with sub("tagger"):  # v4.43: a track's first tagger load names itself (~4.5 s: code import + 1 GB of weights)
        for rel in CODE:
            _download(rel)
        _download(WEIGHTS, WEIGHTS_SHA256)
        sys.path.insert(0, str(MODEL_DIR))
        try:
            from hydra.model import load_model
        finally:
            sys.path.remove(str(MODEL_DIR))
        with vram.loading("hydra", _forget):
            m = load_model(str(MODEL_DIR / WEIGHTS)).to(device)
            m.index = {l.label: i for i, l in enumerate(m.labels)}
            _MODEL = m
    return m


def thresholds(m, confidence):
    """Per-tag thresholds (ndarray, len(m.labels)) for the upstream confidence slider. Tags without
    validation data get inf (never reported)."""
    import numpy as np
    from hydra import simple_slider
    cache = m.__dict__.setdefault("_thr", {})
    if confidence not in cache:
        thr = np.array(m.calibrate(simple_slider(confidence)).as_thresholds(), np.float32)
        cache[confidence] = np.where(np.isnan(thr), np.inf, thr)
    return cache[confidence]


def _features(m, bgr, seqlen):
    """BGR frame -> (features [1,S,1152] bf16, valid, (ph, pw) patch grid). Upstream preprocessing."""
    import pyvips
    import torch
    from hydra import image
    from hydra.model import open_image
    img = pyvips.Image.new_from_array(bgr[..., ::-1].copy(), interpretation="srgb")
    t = image.as_tensor(open_image(img, m.image_config, seqlen))
    patches, sizes = image.stack([t], 16, seqlen, device=m.embeds.proj.weight.device)
    with torch.no_grad():
        f = m.forward_features(m.from_srgb(patches), sizes)
    return f["features"], f["valid"], (t.shape[0] // 16, t.shape[1] // 16)


def _cams(m, feats, valid, grid, tags):
    """{tag: positive CAM (ph, pw) float32 ndarray}. One small head pass over just these tags.
    The pass runs on SDPA's math kernel (paw-w78sf): the default memory-efficient kernel's backward is nondeterministic,
    so heat maps drifted run to run and now and then a part blob gained or lost a cell. The head's attention is a few
    queries over ~1024 keys, so math costs little; every other model keeps its kernels."""
    import torch
    from torch.nn.attention import SDPBackend, sdpa_kernel
    if not tags:
        return {}
    ph, pw = grid
    m.select_labels(tags)  # restricts class-dim params to `tags`, in m.labels order
    order = [l.label for l in m.labels if l.label in set(tags)]
    m.head.logit = True
    try:
        x = feats.detach().requires_grad_(True)
        with torch.enable_grad(), sdpa_kernel(SDPBackend.MATH):
            logits = m.forward_head(x, valid)[0]
            out = {}
            for i, tag in enumerate(order):
                g, = torch.autograd.grad(logits[i], x, retain_graph=i < len(order) - 1)
                cam = torch.linalg.vecdot(g[0, :ph * pw], x.detach()[0, :ph * pw].sign()).float()
                out[tag] = cam.clamp(min=0).reshape(ph, pw).cpu().numpy()
    finally:
        m.select_labels(None)
        m.head.logit = False
    return out


def cam_box(cam, rel=0.5, pad=1):
    """Heatmap (ph, pw) -> normalized [x, y, w, h] of the blob >= rel*max that holds the peak,
    padded by `pad` patches; None if the map is empty.
    The raw CAM is speckled and often peaks on a lone background/edge patch (ViT artifact token,
    e.g. the same cell for "blue_eyes" on unrelated images), so it is 3x3-blurred first: a lone
    patch then loses to a coherent region. Peak blob, not largest: the largest is often diffuse
    background evidence."""
    import cv2
    import numpy as np
    cam = cv2.blur(np.asarray(cam, np.float32), (3, 3))
    if cam.max() <= 0:
        return None
    ph, pw = cam.shape
    _, lab, st, _ = cv2.connectedComponentsWithStats((cam >= rel * cam.max()).astype(np.uint8), connectivity=8)
    x, y, w, h, _ = st[lab.flat[cam.argmax()]]
    x0, y0 = max(0, x - pad), max(0, y - pad)
    x1, y1 = min(pw, x + w + pad), min(ph, y + h + pad)
    return [round(x0 / pw, 4), round(y0 / ph, 4), round((x1 - x0) / pw, 4), round((y1 - y0) / ph, 4)]


def _closure(m, tag, seen=None):
    seen = set() if seen is None else seen
    lab = m.labels[m.index[tag]] if tag in m.index else None
    for t in (lab.implies if lab else ()):
        if t not in seen:
            seen.add(t)
            _closure(m, t, seen)
    return seen


def summarize(m, scores, on):
    """Rule table over aggregated scores {tag: p} and the set of tags that passed -> summary dict."""
    pick = lambda lst: [t for t in sorted(lst, key=lambda t: -scores.get(t, 0)) if t in on]
    counts = pick(COUNT)
    species = [t for t in on if m.labels[m.index[t]].category == "species"]
    implied = set().union(*(_closure(m, t) for t in species)) if species else set()
    return {
        "count": COUNT[counts[0]] if counts else "unknown",
        "species": pick(set(species) - implied),  # most specific only (wolf, not canine/mammal)
        "acts": pick(ACTS), "positions": pick(POSITIONS), "views": pick(VIEWS),
        "visible_parts": pick(PARTS),
        "knot": any(t in on for t in KNOT),
        "rating": max(RATING, key=lambda t: scores.get(t, 0)),
    }


def describe_frames(frames, params, emit_progress=lambda *a: None, localize=LOCALIZABLE, keep_maps=False):
    """frames: list of (t_ms, bgr). Same output as describe(); keep_maps adds "heatmaps"
    {tag: ndarray (ph, pw)} (mean of per-frame max-normalized CAMs; not JSON-serializable).
    emit_progress(done, total, t_ms, seen): seen = the tags over their thresholds on that frame (paw-svg5)."""
    import numpy as np
    import torch
    m = load()
    thr, total = thresholds(m, params["confidence"]), len(frames)
    probs, maps, per_box = [], {}, []
    for i, (t, bgr) in enumerate(frames):
        feats, valid, grid = _features(m, bgr, params["seqlen"])
        with torch.no_grad():
            p = m.forward_head(feats, valid)[0].float().cpu().numpy()
        probs.append(p)
        boxes = {}
        if params["localize"]:
            want = [l.label for l, s, th in zip(m.labels, p, thr) if s >= th and l.label in localize]
            for tag, cam in _cams(m, feats, valid, grid, want).items():
                boxes[tag] = cam_box(cam, params["box_thresh"])
                if cam.max() > 0:
                    maps.setdefault(tag, []).append(cam / cam.max())
        per_box.append(boxes)
        emit_progress(i + 1, total, t, int(np.count_nonzero(p >= np.asarray(thr))))
    mean = np.mean(probs, 0)
    keep = [i for i in np.argsort(-mean) if mean[i] >= thr[i]]
    names = [m.labels[i].label for i in keep]
    heat = {t: np.mean(v, 0) for t, v in maps.items()}  # all frames share one grid (same video)
    tags = [{"tag": n, "score": round(float(mean[i]), 4),
             "box": cam_box(heat[n], params["box_thresh"]) if n in heat else None}
            for n, i in zip(names, keep)]
    out = {
        "tags": tags,
        "summary": summarize(m, {n: float(mean[i]) for n, i in zip(names, keep)}, set(names)),
        "per_frame": [{"t_ms": t, "scores": {n: round(float(p[i]), 4) for n, i in zip(names, keep)},
                       "boxes": b} for (t, _), p, b in zip(frames, probs, per_box)],
        "model": f"{REPO}@{REVISION[:8]} hydra-3.5",
    }
    if keep_maps:
        out["heatmaps"] = heat
    return out


def sample_frames(video, start_ms, end_ms, n, tick=lambda: None):
    """n frames at evenly spaced timestamps (centers of n equal slices of the range); tick() per decoded frame (a caller's
    cancel check: throb.py)."""
    from pawtrack.video import frames_at
    out = frames_at(video, [start_ms + (k + 0.5) * (end_ms - start_ms) / n for k in range(n)], end_ms, tick)
    if not out:
        raise ValueError("no decodable frames in range")
    return out


def describe(video: str, start_ms: int, end_ms: int, params: dict, emit_progress) -> dict:
    from pawtrack.registry import coerce
    p = coerce(PARAMS, params)
    frames = sample_frames(video, int(start_ms), int(end_ms), p["frames"])
    return describe_frames(frames, p, emit_progress)


def embed(bgr, box=None, seqlen=1024):
    """Pooled 2048-d image embedding (L2-normalized float32 ndarray) of a frame or a normalized
    [x,y,w,h] crop of it. Upstream's emb_head (extremum pool over unpooled head features)."""
    import torch
    m = load()
    if box is not None:
        H, W = bgr.shape[:2]
        x, y, w, h = box
        bgr = bgr[int(y * H):max(int(y * H) + 1, int((y + h) * H)), int(x * W):max(int(x * W) + 1, int((x + w) * W))]
    feats, valid, _ = _features(m, bgr, seqlen)
    with torch.no_grad():
        e = m.forward_emb_head(feats, valid)[0].float()
    return torch.nn.functional.normalize(e, dim=-1).cpu().numpy()


# v4.40 tag_image: what the labeling workspace's "duos first" order needs from one still, cheaply (one forward pass, no CAMs)
COUNT_TAGS = ("solo", "duo", "trio", "group", "duo_focus", "solo_focus")
# vNEXT: a solo picture with penetration is worth painting (a toy or a tentacle in play); the app's duos.js PEN_TAGS / EXTRA_TAGS read these
SCAN_TAGS = ("penetration", "anal_penetration", "vaginal_penetration", "oral_penetration", "double_penetration", "cloacal_penetration",
             "dildo_insertion", "sex_toy_insertion", "object_insertion", "tentacle_penetration", "dildo", "sex_toy", "strapon", "vibrator",
             "buttplug", "dildo_in_ass", "sex_toy_in_ass", "tentacles", "tentacle_sex", "tentacle_in_ass", "tentacle_in_mouth")
GENDERS = frozenset(("male", "female", "intersex", "andromorph", "gynomorph", "herm", "ambiguous", "femboy", "maleherm"))


def count_scores(names, probs, top=6):
    """{tag: p} of the count tags, the penetration / toy / tentacle tags (SCAN_TAGS) and the best few gender pairings (male/female, ...).
    Among all labels `names`.
    Raw probabilities, no threshold: the app turns them into a guess."""
    out = {n: round(float(p), 4) for n, p in zip(names, probs) if n in COUNT_TAGS or n in SCAN_TAGS}
    pairs = sorted(((float(p), n) for n, p in zip(names, probs)
                    if "/" in n and set(n.split("/")) <= GENDERS), reverse=True)[:top]
    out.update({n: round(p, 4) for p, n in pairs})
    return out


def tag_image(path, seqlen=512):
    """One still -> {"scores": count_scores(...)}. Smaller seqlen than describe: this runs over thousands of pictures."""
    import torch
    from pawtrack.seeder import read_image
    m = load()
    feats, valid, _ = _features(m, read_image(path, 1000), seqlen)
    with torch.no_grad():
        p = m.forward_head(feats, valid)[0].float().cpu().numpy()
    return {"scores": count_scores([l.label for l in m.labels], p), "model": f"{REPO}@{REVISION[:8]} hydra-3.5"}
