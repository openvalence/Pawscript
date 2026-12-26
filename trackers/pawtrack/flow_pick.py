"""Flow field 'auto' (paw-9nvi.11): per scene, which reading of the flow field becomes the script, and how good it looks.

The candidates are flow_reading {added up, as is} x flow_channel {strongest, second} (CANDS). features() reads one scene
with no script: the field PCA's spectrum and where its patterns sit, the patterns' phase and coherence at the stroke
period, each candidate's own shape (period strength, turn rate and regularity, dwell, crispness, loop self-consistency,
low-frequency share, how its speed follows the motion energy), the candidates' turn agreement with each other and with
the thumbs' rhythm (pipeline.cadence_signal). A small linear model (flow_pick.json, fit by
experiments/picker/train.py) gives each other candidate's chance of beating the default reading and the chosen output's
chance of a good scene (turn F1 >= 0.6). Numbers only.

ponytail: one choice per scene. The per-scene gold oracle (+0.06 turn F1 held-out) is mostly not a scene property: picked by the
gold on one half of a scene it gains +0.003 on the other half, so the picker scores about the default (experiments/picker,
halves.py). A per-window choice is no upgrade either (paw-9nvi.15, picker/win.py): the old +0.04 previous-window figure came from
scoring each window with its own sign; with one sign per scene the pickers tie or lose on held-out."""
import json
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks

CANDS = (("added up", "strongest"), ("as is", "strongest"), ("added up", "second"), ("as is", "second"))
CAND_KEYS = ("add1", "asis1", "add2", "asis2")
TOL_MS = 120  # turn agreement tolerance (conf.py's)
MODEL_PATH = Path(__file__).with_name("flow_pick.json")
_MODEL = None

PER_CAND = ("acp", "rate", "ivcv", "dwell", "crisp", "low", "e_fld", "e_thd", "ag_cad", "xc_cad", "lag_cad")
SHARED = ("share1", "share2", "lratio", "coh12", "quad12", "per_s", "has_per", "step", "dur_s", "mag", "f0_share",
          "cy1", "cx1", "pr1", "vert1", "cy2", "cx2", "pr2", "vert2", "cad_per", "cad_ok")
PAIRS = [(a, b) for i, a in enumerate(CAND_KEYS) for b in CAND_KEYS[i + 1:]]
NAMES = SHARED + tuple(f"{k}_{f}" for k in CAND_KEYS for f in PER_CAND) + tuple(f"ag_{a}_{b}" for a, b in PAIRS)


def model():
    global _MODEL
    if _MODEL is None:
        _MODEL = json.loads(MODEL_PATH.read_text("utf-8")) if MODEL_PATH.exists() else {}
    return _MODEL


def _z(x):
    x = np.nan_to_num(np.asarray(x, float))
    s = x.std()
    return (x - x.mean()) / s if s > 1e-12 else x - x.mean()


def _turns(x, prom=0.15):
    """Alternating turn indices of x at prom x its p5..p95 range."""
    from pawtrack.pipeline import _alternate
    lo, hi = np.percentile(x, [5, 95])
    q = prom * max(hi - lo, 1e-9)
    return np.array([i for i, _ in _alternate(x, find_peaks(x, prominence=q)[0], find_peaks(-x, prominence=q)[0])], int)


def _agree(ta, tb, tol=TOL_MS):
    """Sign-free turn match: 2 x matched / (n_a + n_b), matched = a's turns with one of b's within tol (capped)."""
    if not len(ta) or not len(tb):
        return 0.0
    j = np.clip(np.searchsorted(tb, ta), 1, len(tb) - 1) if len(tb) > 1 else np.zeros(len(ta), int)
    d = np.minimum(np.abs(tb[j] - ta), np.abs(tb[j - 1] - ta)) if len(tb) > 1 else np.abs(tb[0] - ta)
    return float(2 * min((d <= tol).sum(), len(tb)) / (len(ta) + len(tb)))


def _ac(x, lag):
    """Normalized autocorrelation of x at an integer lag (0 if out of range)."""
    x = x - x.mean()
    if lag < 1 or lag >= len(x) - 2 or not np.any(x):
        return 0.0
    return float((x[:-lag] @ x[lag:]) / (x @ x) * len(x) / (len(x) - lag))


def _smooth(x, k):
    k = max(1, int(k))
    return np.convolve(x, np.ones(k) / k, "same") if k > 1 else x


def _corr(a, b):
    a, b = a - a.mean(), b - b.mean()
    d = np.sqrt((a @ a) * (b @ b))
    return float(a @ b / d) if d > 1e-12 else 0.0


def _phase(a, b, P):
    """Coherence-like |<a, b>| at the stroke period and |sin| of the phase between a and b there (single-bin DFT over the
    scene, windowed): (coherence 0..1, quadrature 0..1)."""
    n = len(a)
    w = np.hanning(n)
    e = np.exp(-2j * np.pi * np.arange(n) / P)
    A, B = (w * (a - a.mean())) @ e, (w * (b - b.mean())) @ e
    if abs(A) < 1e-12 or abs(B) < 1e-12:
        return 0.0, 0.0
    # coherence over 3 sub-blocks (one block is always 1)
    blocks = np.array_split(np.arange(n), 3) if n >= 3 * P else [np.arange(n)]
    sab = saa = sbb = 0
    for ix in blocks:
        ww = np.hanning(len(ix))
        ee = np.exp(-2j * np.pi * ix / P)
        aa, bb = (ww * (a[ix] - a[ix].mean())) @ ee, (ww * (b[ix] - b[ix].mean())) @ ee
        sab, saa, sbb = sab + aa * np.conj(bb), saa + abs(aa) ** 2, sbb + abs(bb) ** 2
    coh = abs(sab) ** 2 / max(saa * sbb, 1e-24) if len(blocks) > 1 else 0.5
    return float(coh), float(abs(np.sin(np.angle(A * np.conj(B)))))


def _loading(L):
    """Loading (cells_y, cells_x, 2) -> (centroid y 0..1 top-down, |centroid x - 0.5|, participation ratio, vertical share)."""
    gh, gw, _ = L.shape
    e = (L ** 2).sum(-1)
    s = e.sum()
    if s <= 0:
        return 0.5, 0.0, 0.0, 0.5
    yy, xx = np.mgrid[:gh, :gw]
    p = e / s
    return (float((p * (yy + 0.5)).sum() / gh), float(abs((p * (xx + 0.5)).sum() / gw - 0.5)),
            float(1 / (p ** 2).sum() / p.size), float((L[..., 1] ** 2).sum() / s))


def features(T, xs, info, diffs, hd, fps, thumbs=None):
    """One scene -> feature vector (len(NAMES),). xs: {cand key: the tracker's signal for that candidate}; info: field_pca's
    (share, loadings, mag); diffs: the thumbs' change per pair; hd: held_from_diffs; thumbs: the scene's thumbs or None."""
    from pawtrack.pipeline import cadence_signal, stroke_period
    T = np.asarray(T, float)
    n = len(T)
    dt = 1000 / fps
    sh = list(info["share"]) + [0.0, 0.0]
    x0 = xs["add1"]
    P = stroke_period(x0, dt) or stroke_period(xs["asis1"], dt)
    has = P is not None
    P = float(P) if has else max(4.0, fps * 0.8)
    v1, v2 = info["v"]
    coh12, quad12 = _phase(_z(v1), _z(v2), P) if n >= 2 * P else (0.0, 0.0)
    L = info["loadings"]
    lo1 = _loading(L[0]) if len(L) else (0.5, 0.0, 0.0, 0.5)
    lo2 = _loading(L[1]) if len(L) > 1 else (0.5, 0.0, 0.0, 0.5)
    mag = np.asarray(info["mag"], float)
    k3 = max(1, round(P / 8))
    msm = _smooth(mag, k3)
    d = np.r_[diffs[:1], diffs] if len(diffs) == n - 1 else np.zeros(n)
    dsm = _smooth(np.nan_to_num(d), k3)
    # share of the motion magnitude's spectral power near 2 x the stroke frequency (speed peaks twice a stroke)
    F = np.abs(np.fft.rfft(mag - mag.mean())) ** 2
    fr = np.fft.rfftfreq(n)
    f0_share = float(F[(fr > 1.6 / P) & (fr < 2.4 / P)].sum() / max(F[1:].sum(), 1e-12))
    cad, cad_t = None, np.zeros(0)
    if thumbs is not None and len(thumbs) == n and n >= 16:
        try:
            cs = cadence_signal(T, thumbs, period=int(round(P)), new=hd["new"] if hd and hd["step"] >= 2 else None)
            cad = cs["x"]
        except Exception:  # ponytail: a degenerate scene's thumbs; the cue is just missing then
            cad = None
        if cad is not None:
            cad = np.nan_to_num(np.asarray(cad, float))
            cad_t = T[_turns(cad, 0.1)]
    cad_per = 0.0
    if cad is not None:
        pc = stroke_period(cad, dt)
        cad_per = float(np.log(pc / P)) if pc else 0.0
    out = dict(share1=sh[0], share2=sh[1], lratio=float(np.log((sh[0] + 1e-9) / (sh[1] + 1e-9))), coh12=coh12, quad12=quad12,
               per_s=P / fps, has_per=float(has), step=float(hd["step"]) if hd else 1.0, dur_s=n / fps,
               mag=float(np.log(mag.mean() + 1e-6)), f0_share=f0_share, cy1=lo1[0], cx1=lo1[1], pr1=lo1[2], vert1=lo1[3],
               cy2=lo2[0], cx2=lo2[1], pr2=lo2[2], vert2=lo2[3], cad_per=cad_per, cad_ok=float(cad is not None))
    turns = {}
    lagk = max(1, int(round(P / 4)))
    for key in CAND_KEYS:
        x = _z(xs[key])
        ti = _turns(x)
        turns[key] = T[ti]
        lo, hi = np.percentile(x, [5, 95])
        r = max(hi - lo, 1e-9)
        iv = np.diff(T[ti])
        w = max(1, int(round(P / 8)))
        crisp = [abs(x[i] - (x[i - w] + x[i + w]) / 2) / r for i in ti if w <= i < n - w]
        X = np.abs(np.fft.rfft(x)) ** 2
        spd = np.abs(np.r_[0.0, np.diff(_smooth(x, k3))])
        acp = max(_ac(x, int(round(P * f))) for f in (0.85, 1.0, 1.15))
        lag_c = xc_c = ag_c = 0.0
        if cad is not None:
            cc = [_corr(np.roll(x, s)[lagk:-lagk], cad[lagk:-lagk]) for s in range(-lagk, lagk + 1)] if n > 4 * lagk else [0.0]
            j = int(np.argmax(np.abs(cc)))
            xc_c, lag_c = abs(_corr(x, cad)), abs(j - lagk) / max(lagk, 1)
            ag_c = _agree(T[ti], cad_t)
        out.update({f"{key}_acp": acp, f"{key}_rate": len(ti) / max(n / fps, 1e-3),
                    f"{key}_ivcv": float(iv.std() / iv.mean()) if len(iv) >= 2 and iv.mean() > 0 else 1.0,
                    f"{key}_dwell": float(((x > hi - 0.15 * r) | (x < lo + 0.15 * r)).mean()),
                    f"{key}_crisp": float(np.mean(crisp)) if crisp else 0.0,
                    f"{key}_low": float(X[(fr > 0) & (fr < 0.5 / P)].sum() / max(X[1:].sum(), 1e-12)),
                    f"{key}_e_fld": _corr(spd, msm), f"{key}_e_thd": _corr(spd, dsm),
                    f"{key}_ag_cad": ag_c, f"{key}_xc_cad": xc_c, f"{key}_lag_cad": lag_c})
    for a, b in PAIRS:
        out[f"ag_{a}_{b}"] = _agree(turns[a], turns[b])
    return np.array([out[k] for k in NAMES], float)


def conf_feats(f, key):
    """The confidence model's inputs for candidate key: the shared features, key's own block, its mean turn agreement with the
    other candidates."""
    f = np.asarray(f, float)
    ix = [NAMES.index(n) for n in SHARED] + [NAMES.index(f"{key}_{c}") for c in PER_CAND]
    ag = [f[NAMES.index(f"ag_{a}_{b}")] for a, b in PAIRS if key in (a, b)]
    return np.r_[f[ix], np.mean(ag)]


CONF_NAMES = SHARED + tuple(f"cand_{c}" for c in PER_CAND) + ("cand_agree",)


def _lin(m, x):
    z = (np.asarray(x, float) - np.asarray(m["mu"])) / np.asarray(m["sd"])
    return float(np.asarray(m["w"]) @ z + m["b"])


def pick(f, allowed, fallback, mdl=None):
    """Feature vector -> (chosen cand key, {key: P(it beats the default reading)}, confidence 0..1 | None). allowed: the candidate
    keys the params leave open; fallback: the one the fixed params give, kept unless another allowed one clears the model's
    threshold. With no model file: the fallback, no confidence."""
    m = mdl if mdl is not None else model()
    if not m:
        return fallback, {}, None
    p = {k: 1 / (1 + np.exp(-_lin(m["better"][k], f))) for k in allowed if k in m.get("better", {})}
    best = max(p, key=p.get, default=None)
    ch = best if best is not None and p[best] > m.get("threshold", 0.5) else fallback
    conf = 1 / (1 + np.exp(-_lin(m["conf"], conf_feats(f, ch)))) if "conf" in m else None
    return ch, {k: float(v) for k, v in p.items()}, (None if conf is None else float(conf))
