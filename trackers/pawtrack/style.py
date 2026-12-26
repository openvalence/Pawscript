"""Where the motion's style changes (paw-25np, the pixel pass): uniform stretches, then a switch. No ML.

Every STEP s, features over a WIN s window of the whole frame's summed change: log mean change, stroke rate (the FFT peak
0.5-5 Hz of the detrended signal, Hann, zero-padded 4x), its sharpness (peak power / band power), and (opt-in: with_cells)
each grid cell's share of the change: the probe found the shares add noise (r with the script's novelty 0.69-0.71 without,
0.53-0.57 at 3x3 and up). z-scored;
novelty = the weighted distance between the features' mean over the `half` s before and the `half` s after each sample
(the cell shares together weigh about one feature); its peaks by prominence are style changes, those within CUT_S of a
camera cut dropped (the scene pass has those). The probe that chose it: on gold clip10 the peaks land within 2 s of a
script style change 62 % of the time (random: 19 %). The same novelty from a script's |velocity| (no cells) compares."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks

STEP, WIN, CUT_S = 0.25, 2.0, 1.0


def features(ts, x, cells, T):
    """ts (s) per frame, x the summed change per frame, cells (n, m) per-cell change or None -> (len(T), 3 + m)."""
    fps = (len(ts) - 1) / (ts[-1] - ts[0])
    m = 0 if cells is None else cells.shape[1]
    out = np.full((len(T), 3 + m), np.nan)
    for j, tc in enumerate(T):
        a, b = np.searchsorted(ts, [tc - WIN / 2, tc + WIN / 2])
        v = x[a:b]
        if len(v) < 8:
            continue
        n = 4 * len(v)
        F = np.abs(np.fft.rfft((v - v.mean()) * np.hanning(len(v)), n)) ** 2
        fr = np.fft.rfftfreq(n, 1 / fps)
        band = (fr >= 0.5) & (fr <= min(5, fps / 2))
        k = np.argmax(F[band])
        out[j, :3] = np.log1p(v.mean()), fr[band][k], F[band][k] / max(F[band].sum(), 1e-9)
        if m:
            sh = cells[a:b].mean(0)
            out[j, 3:] = sh / max(sh.sum(), 1e-9)
    return out


def novelty(F, w, half):
    F = np.nan_to_num((F - np.nanmean(F, 0)) / (np.nanstd(F, 0) + 1e-9))
    k = max(1, int(round(half / STEP)))
    nov = np.zeros(len(F))
    for i in range(k, len(F) - k):
        nov[i] = np.sqrt((((F[i - k:i].mean(0) - F[i:i + k].mean(0)) * w) ** 2).sum())
    return gaussian_filter1d(nov, 1)


def style_change(ts_ms, cells, half=4.0, prominence=0.3, cuts_ms=(), script=None, with_cells=False):
    """ts_ms per frame, cells (n, k*k) per-cell mean |difference|; prominence: of a peak, as a share of the novelty's 95th
    percentile; with_cells: the cell shares join the features; script: optional [{at, pos}] -> {t [ms], novelty, rate [Hz], peaks [ms], script_novelty?, script_rate?}."""
    ts = np.asarray(ts_ms, float) / 1000
    cells = np.asarray(cells, float)
    T = np.arange(ts[0] + WIN / 2, ts[-1] - WIN / 2, STEP)
    out = {"t": (T * 1000).round().astype(int).tolist(), "novelty": [], "rate": [], "peaks": []}
    if len(T) < 3 or len(ts) < 16:
        return out
    m = cells.shape[1] if with_cells else 0
    F = features(ts, cells.sum(1), cells if m else None, T)
    nov = novelty(F, np.r_[1.0, 1.0, 0.5, np.full(m, 1 / np.sqrt(max(m, 1)))], half)
    pk = find_peaks(nov, prominence=prominence * max(np.percentile(nov, 95), 1e-9), distance=max(1, int(half / STEP)))[0]
    cuts = np.asarray(cuts_ms, float) / 1000
    pk = [i for i in pk if not len(cuts) or np.min(np.abs(cuts - T[i])) > CUT_S]
    out.update(novelty=nov.round(3).tolist(), rate=F[:, 1].round(3).tolist(), peaks=[int(round(T[i] * 1000)) for i in pk])
    if script and len(script) >= 2:
        at = np.array([a["at"] for a in script], float) / 1000
        gv = np.abs(np.gradient(np.interp(ts, at, np.array([a["pos"] for a in script], float))))
        inside = (ts >= at[0]) & (ts <= at[-1])
        gv[~inside] = 0
        Fs = features(ts, gv, None, T)
        out.update(script_novelty=novelty(Fs, np.r_[1.0, 1.0, 0.5], half).round(3).tolist(), script_rate=Fs[:, 1].round(3).tolist())
    return out
