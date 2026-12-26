"""The picture model's files (trackers/pawtrack/picture_strokes.py), paw-bu73p. CPU, nothing is fetched or sent.

  python dev/share/make-vjepa.py eyes <vjepa2_1_vitb_dist_vitG_384.pt> [<models folder>]
      Meta's checkpoint (MIT; https://dl.fbaipublicfiles.com/vjepa2/vjepa2_1_vitb_dist_vitG_384.pt, 1.7 GB with what its teaching needs)
      -> .cache/vjepa21/vjepa2_1_vitb_encoder_fp16.safetensors: the part that looks, in half precision (it always ran so)
  python dev/share/make-vjepa.py head <pca.npz> <net.pt> [<net.pt> ...]
      our own nets as turn_net.py (branch live-depth) leaves them -> trackers/pawtrack/picture_strokes.npz: another version is this file replaced
  python dev/share/make-vjepa.py way_up <pca.npz> <net.pt> [<net.pt> ...]
      the nets of the way-up judge (animjudge/teach.py, branch anim-judge), only their speed -> trackers/pawtrack/way_up.npz (paw-7v261)"""
import hashlib
import sys
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[2]
SHA = "848a77c33cc9e6649ed2119c9bea1e2c569bcdab9539ff3e7c02ccc2959ddf4d"


def eyes(ck, models=ROOT / "trackers"):
    from safetensors.torch import save_file
    with open(ck, "rb") as f:
        assert hashlib.file_digest(f, "sha256").hexdigest() == SHA, "not the checkpoint this was tested with"
    s = {k.replace("module.backbone.", ""): v for k, v in torch.load(ck, map_location="cpu", weights_only=True, mmap=True)["ema_encoder"].items()}
    o = {k: v for k, v in s.items() if k.startswith("blocks.")}
    o |= {"weight": s["patch_embed.proj.weight"], "bias": s["patch_embed.proj.bias"], "mod": s["video_mod_embed"],
          "norm.weight": s["norms_block.3.weight"], "norm.bias": s["norms_block.3.bias"]}
    out = Path(models) / ".cache" / "vjepa21" / "vjepa2_1_vitb_encoder_fp16.safetensors"
    out.parent.mkdir(parents=True, exist_ok=True)
    save_file({k: v.half().contiguous().clone() for k, v in o.items()}, out,
              {"from": "facebookresearch/vjepa2 vjepa2_1_vitb_dist_vitG_384.pt, ema_encoder, half precision", "license": "MIT, Copyright (c) Meta Platforms, Inc. and affiliates."})
    return out


def head(pca, *nets, to="picture_strokes.npz", drop=("h.env", "h.rev")):    # those two only helped the teaching
    with np.load(pca) as z:
        o = {k: z[k].astype(np.float32) for k in ("pm", "pu")}
    for i, n in enumerate(nets):
        w = torch.load(n, map_location="cpu", weights_only=True)
        o |= {f"{i}/{k}": v.numpy().astype(np.float16) for k, v in w.items() if not k.startswith(drop)}
    out = ROOT / "trackers" / "pawtrack" / to
    np.savez_compressed(out, **o)
    return out


if __name__ == "__main__":
    way_up = lambda *a: head(*a, to="way_up.npz", drop=("h.env", "h.rev", "h.level", "h.lo", "h.hi"))
    f = {"eyes": eyes, "head": head, "way_up": way_up}[sys.argv[1]](*sys.argv[2:])
    b = f.read_bytes()
    print(f, len(b), hashlib.sha256(b).hexdigest())
