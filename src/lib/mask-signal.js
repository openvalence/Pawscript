// mask-signal.js -- a SAM run's stored mask measures as what a modifier reads, with no new SAM job (owner 2026-12-18: "pipe
// existing sam into modifiers and pick what signal"). A SAM run seeded with painted parts stores per frame and part
// sem_<group>_area and sem_<group>_alen (trackers/pawtrack/trackers/sam2_mask.py _track_painted): the part's mask area and its
// length. From those, the JS twin of the sidecar's pure parts:
//   Throbbing  throb.py swings (paw-mhtcu: the size growing and shrinking, each swing's end, 'big' or 'small', steady or single)
//   Winking    wink.py trace (each channel's log minus its rest, in noise sigma, their mean negated) + clenches
//   Strength   grow.py stretch (each channel's log minus its moving median, their mean, in percent)
// The jobs measure in the body's coordinates (an LK pass undoes the body's motion and zoom); a run's measures are in the
// frame's, so only the shape is read (its size and length), never its position or angle: a stroke moves those.
// A source: 'run3:c2_penis' (size and length) or 'run3:c2_penis:area' / ':length' (one of them). Pure.

export const SIGNALS = { '': ['area', 'alen'], area: ['area'], length: ['alen'] };
export const PAD_MS = 750;       // read on each side of the span (the trend's edges), as the jobs decode (throb.PAD_MS)
export const TREND_MS = 1500;    // throb.TREND_MS
const THROB = { k: 7, min: 0.05, rel: 0.5, around: 3000, drift: 4000, near: 0.2, rise: 700, hold: 1500, coverLen: 0.15, coverShare: 0.6 };   // throb.K, MIN_SWING, REL, AROUND_MS, DRIFT_MS, NEAR, RISE_MS, HOLD_MS, COVER_LEN, COVER_SHARE
const WINK = { k: 12, gap: 250, ret: 1000, onset: 800, width: 60, prominence: 6, ownRise: true };   // wink.K ... (prominence K / 2)
const REST_MS = 5000, REST_Q = 60, REST_Z = 0.2533, MED3 = 1.02;   // wink.py
const COVER = 0.1;               // a run covers a span when its part's data starts and ends within this share of its ends

/** 'run3:c2_penis[:area|:length]' -> {run, group, signal ('' | 'area' | 'length')} | null. */
export function samSource(s) {
  const m = /^([A-Za-z0-9_-]+):([a-z0-9_]+)(?::(area|length))?$/.exec(typeof s === 'string' ? s : '');
  return m ? { run: m[1], group: m[2], signal: m[3] || '' } : null;
}
export const samKey = (run, group, signal = '') => `${run}:${group}${signal ? ':' + signal : ''}`;
/** A group name's part ('c2_penis2' -> 'penis', 'c1_hand_l' -> 'hand'); the Groups tool's naming (groups.js splitName). */
export const groupPart = (g) => /^[a-z]+\d*_([a-z0-9]+?)(?:_[lr])?\d*$/.exec(g || '')?.[1] ?? g;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
/** The SAM runs' parts whose mask data covers [t0, t1]: [{run (its id), group}], in run order. runs: the tracker's runs. */
export function samParts(runs, t0, t1) {
  const out = [], slack = COVER * (t1 - t0);
  for (const r of runs || []) {
    if (r?.ref) continue;
    for (const k of Object.keys(r?.channels || {})) {
      const m = /^sem_([a-z0-9_]+)_area$/.exec(k), A = r.channels[k];
      if (!m || !r.channels[`sem_${m[1]}_alen`] || !A?.t) continue;
      let first = NaN, last = NaN, n = 0;
      for (let i = 0; i < A.t.length; i++) if (A.t[i] >= t0 && A.t[i] <= t1 && fin(A.v[i])) { if (!n) first = A.t[i]; last = A.t[i]; n++; }
      if (n >= 5 && first <= t0 + slack && last >= t1 - slack) out.push({ run: r.id, group: m[1] });
    }
  }
  return out;
}

/** The run's channels of `signal` for group over [a, b] -> {t, X: [values per channel]} | null (a channel missing). */
function cut(run, group, signal, a, b) {
  const C = (SIGNALS[signal] ?? SIGNALS['']).map((c) => run?.channels?.[`sem_${group}_${c}`]);
  if (!C.every((c) => c?.t?.length) || C.some((c) => c.t.length !== C[0].t.length)) return null;
  const idx = [];
  for (let i = 0; i < C[0].t.length; i++) if (C[0].t[i] >= a && C[0].t[i] <= b) idx.push(i);
  return { t: idx.map((i) => C[0].t[i]), X: C.map((c) => idx.map((i) => (fin(c.v[i]) && c.v[i] > 0 ? Math.log(c.v[i]) : NaN))) };
}

// ---- numerics (scipy's, as the sidecar uses them) ----
const dtOf = (t) => { if (t.length < 2) return 40; const d = []; for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]); return median(d); };
function median(xs) { const s = Float64Array.from(xs).sort(), n = s.length; return n ? (n % 2 ? s[(n - 1) >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; }
/** NaN -> linear interpolation (edges held); fewer than 2 known -> zeros (shaft._fill). */
export function fill(x) {
  const ok = []; for (let i = 0; i < x.length; i++) if (fin(x[i])) ok.push(i);
  if (ok.length < 2) return x.map(() => 0);
  return x.map((v, i) => {
    if (fin(v)) return v;
    if (i < ok[0]) return x[ok[0]];
    if (i > ok[ok.length - 1]) return x[ok[ok.length - 1]];
    let lo = 0, hi = ok.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok[m] < i) lo = m; else hi = m; }
    const a = ok[lo], b = ok[hi];
    return x[a] + ((x[b] - x[a]) * (i - a)) / (b - a);
  });
}
/** scipy.ndimage rank filter: each value's window of `size` sorted, its `rank`-th; mode 'reflect' (d c b a | a b c d) or 'nearest'. */
function rankFilter(x, size, rank, mode = 'reflect') {
  const n = x.length, h = size >> 1, w = new Float64Array(size), out = new Array(n);
  const at = (j) => { if (mode === 'nearest') return x[Math.min(n - 1, Math.max(0, j))]; while (j < 0 || j >= n) j = j < 0 ? -j - 1 : 2 * n - j - 1; return x[j]; };
  for (let i = 0; i < n; i++) { for (let k = 0; k < size; k++) w[k] = at(i - h + k); w.sort(); out[i] = w[rank]; }
  return out;
}
const oddWin = (t, ms) => Math.max(3, Math.round(ms / Math.max(dtOf(t), 1)) | 1);
const movingMedian = (t, x, ms) => { const k = oddWin(t, ms); return rankFilter(fill(x), k, k >> 1); };
export function robustSigma(x) {
  const v = x.filter(fin);
  if (!v.length) return 1e-9;
  const m = median(v);
  return Math.max(1.4826 * median(v.map((y) => Math.abs(y - m))), 1e-9);
}
const nanMean = (Z, i) => { let s = 0, n = 0; for (const z of Z) if (fin(z[i])) { s += z[i]; n++; } return n ? s / n : NaN; };

/** scipy.signal.find_peaks(x, height, distance, prominence): plateau middles, then height, distance (the higher kept), prominence. */
export function findPeaks(x, height, distance = 1, prominence = null) {
  const n = x.length;
  let pk = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(x[i - 1] < x[i])) continue;
    let j = i + 1;
    while (j < n - 1 && x[j] === x[i]) j++;
    if (x[j] < x[i]) { pk.push((i + j - 1) >> 1); i = j; }
  }
  pk = pk.filter((i) => x[i] >= height);
  const d = Math.ceil(distance);
  if (d > 1 && pk.length > 1) {
    const keep = pk.map(() => true), order = pk.map((_, k) => k).sort((a, b) => x[pk[a]] - x[pk[b]] || a - b);
    for (let o = order.length - 1; o >= 0; o--) {
      const j = order[o];
      if (!keep[j]) continue;
      for (let k = j - 1; k >= 0 && pk[j] - pk[k] < d; k--) keep[k] = false;
      for (let k = j + 1; k < pk.length && pk[k] - pk[j] < d; k++) keep[k] = false;
    }
    pk = pk.filter((_, k) => keep[k]);
  }
  if (prominence != null) pk = pk.filter((p) => {
    let l = x[p], r = x[p];
    for (let i = p; i >= 0 && x[i] <= x[p]; i--) l = Math.min(l, x[i]);
    for (let i = p; i < n && x[i] <= x[p]; i++) r = Math.min(r, x[i]);
    return x[p] - Math.max(l, r) >= prominence;
  });
  return pk;
}

/** throb.twitches (every frame a new drawing): events on trace e at times t -> [{at, size}], only a <= at <= b. */
export function twitches(t, e, { k, gap, ret, onset, width = 0, prominence = null, ownRise = false }, a = null, b = null) {
  if (t.length < 5 || !e.some(fin)) return [];
  const x = fill(e), dt = dtOf(t), n = x.length, out = [];
  const rn = Math.max(1, Math.round(ret / dt)), on = Math.max(1, Math.round(onset / dt));
  const minOf = (i, j) => { let m = Infinity; for (let q = i; q < j; q++) m = Math.min(m, x[q]); return m; };
  for (const i of findPeaks(x, k, Math.max(1, Math.round(gap / dt)), prominence)) {
    const half = 0.5 * x[i];
    if (i + rn < n && minOf(i + 1, i + 1 + rn) > half) continue;   // it stays up: a held pose or the trend's edge
    if (width) {
      let r = i; while (r < n && x[r] > half) r++;
      let l = i; while (l >= 0 && x[l] > half) l--;
      if ((r - i + (i - l) - 1) * dt < width) continue;   // a frame's flicker
    }
    let lo = Math.max(1, i - on);
    if (minOf(lo - 1, i + 1) > half) continue;   // no fast rise: a slow swell
    if (ownRise) { let q = i; while (x[q] > half) q--; lo = q + 1; }
    let j = lo;
    for (let q = lo; q <= i; q++) if (x[q] - x[q - 1] > x[j] - x[j - 1]) j = q;
    const at = Math.round(t[j]), size = Math.round(x[i] * 100) / 100;
    if ((a != null && at < a) || (b != null && at > b)) continue;
    if (out.length && at - out[out.length - 1].at < gap) { out[out.length - 1].size = Math.max(out[out.length - 1].size, size); continue; }
    out.push({ at, size });
  }
  return out;
}

/** wink.noise_sigma: the robust sigma of what a 3-point median takes away (a held value counted once), over MED3. */
export function noiseSigma(z) {
  let v = z.filter(fin);
  v = v.filter((y, i) => i === 0 || y !== v[i - 1]);
  if (v.length < 3) return 0;
  const m = rankFilter(v, 3, 1, 'nearest'), r = v.map((y, i) => y - m[i]).filter((y) => y !== 0);
  return r.length > 2 ? robustSigma(r) / MED3 : 0;
}
/** wink.trace on the shape channels (logs): each minus its rest (moving REST_Q percentile) in noise sigma, mean negated (> 0 =
 *  clenched), over its own noise sigma. */
export function winkTrace(t, X) {
  const Z = [];
  for (const x of X) {
    if (!x.some(fin)) continue;
    const k = oddWin(t, REST_MS), rest = rankFilter(fill(x), k, Math.floor((k * REST_Q) / 100)), z = fill(x).map((v, i) => (fin(x[i]) ? v - rest[i] : NaN)), sd = noiseSigma(z);
    if (sd < 1e-6) continue;
    Z.push(z.map((v) => v / sd + REST_Z));
  }
  const e = t.map((_, i) => -nanMean(Z, i)), s = Math.max(noiseSigma(e), 1e-9);
  return e.map((v) => v / s);
}

/** throb.undrift: x minus the least squares line over the frames within THROB.drift / 2 of each (a camera's zoom). */
function undrift(t, x) {
  const u = t.map((v) => (v - t[0]) / 1000), sum = (f) => { const c = [0]; for (let i = 0; i < t.length; i++) c.push(c[i] + f(i)); return c; };
  const C = [sum((i) => u[i]), sum((i) => u[i] * u[i]), sum((i) => x[i]), sum((i) => u[i] * x[i])];
  let lo = 0, hi = 0;
  return x.map((v, i) => {
    while (t[lo] < t[i] - THROB.drift / 2) lo++;
    while (hi < t.length && t[hi] <= t[i] + THROB.drift / 2) hi++;
    const n = hi - lo, [a, b, c, d] = C.map((q) => q[hi] - q[lo]), q = n * b - a * a, k = q > 1e-9 ? (n * d - a * c) / q : 0;
    return v - (c - k * a) / n - k * u[i];
  });
}
/** throb._moves: x's swings of at least th (per frame) -> [{way (1 grows | -1 shrinks), i (it leaves its start), j (it reaches
 *  its end), h}]: between the turning points a move of th against them confirms; i / j within NEAR of the height. */
function moves(x, th) {
  const E = [];
  let hi = 0, lo = 0, d = 0;
  for (let i = 0; i < x.length; i++) {
    if (x[i] > x[hi]) hi = i;
    if (x[i] < x[lo]) lo = i;
    if (d >= 0 && x[hi] - x[i] >= th[i]) { E.push(hi); d = -1; hi = lo = i; }
    else if (d <= 0 && x[i] - x[lo] >= th[i]) { E.push(lo); d = 1; hi = lo = i; }
  }
  if (d) E.push(d > 0 ? hi : lo);
  return E.slice(1).map((b, q) => {
    const a = E[q], way = x[b] > x[a] ? 1 : -1, h = Math.abs(x[b] - x[a]), y = (k) => (way * (x[k] - x[a])) / h;
    let i = b, j = a;
    while (y(i) > THROB.near) i--;
    while (y(j) < 1 - THROB.near) j++;
    return { way, i, j, h };
  });
}
/** throb.swings (every frame a new drawing): the size's swings over t -> [{at, size (%), end: 'big' | 'small'}], a <= at <= b.
 *  X: the series read, A / L: the area and the length (all logs, NaN = lost). */
export function swings(t, X, A, L, a = null, b = null) {
  if (t.length < 5 || X.filter(fin).length < 5) return [];
  const T = THROB, [x, fa, fl] = [X, A, L].map((v) => undrift(t, fill(v))), base = Math.max(T.min, T.k * noiseSigma(X)), took = (m) => t[m.j] - t[m.i];
  let M = moves(x, x.map(() => base)).filter((m) => took(m) <= T.rise);
  if (M.length) M = moves(x, t.map((u) => { const w = M.filter((m) => Math.abs(t[m.j] - u) <= T.around).map((m) => m.h).sort((p, q) => p - q); return w.length ? Math.max(base, T.rel * w[Math.floor(((w.length - 1) * 3) / 4)]) : base; }));
  const ok = M.map((m) => { const dl = m.way * (fl[m.j] - fl[m.i]); return took(m) <= T.rise && !(dl > T.coverLen && dl > T.coverShare * m.way * (fa[m.j] - fa[m.i])); });
  return M.flatMap((m, q) => {
    const beside = (q > 0 && ok[q - 1] && t[m.i] - t[M[q - 1].j] <= T.hold) || (q + 1 < M.length && ok[q + 1] && t[M[q + 1].i] - t[m.j] <= T.hold), at = Math.round(t[m.j]);
    return ok[q] && beside && (a == null || at >= a) && (b == null || at <= b) ? [{ at, size: Math.round(1000 * m.h) / 10, end: m.way > 0 ? 'big' : 'small' }] : [];
  });
}

/** The pulses of a Throbbing (kind 'throbbing') or Winking ('winking') modifier over [t0, t1] from run's mask data ->
 *  {twitches [{at, size, end? (a throb's: 'big' | 'small')}], frames} | null (no such data). */
export function samTwitches(run, group, signal, t0, t1, kind = 'throbbing') {
  const wink = kind === 'winking', c = cut(run, group, signal, t0 - PAD_MS, t1 + PAD_MS), both = wink ? c : cut(run, group, '', t0 - PAD_MS, t1 + PAD_MS);
  if (!c || c.t.length < 5) return null;
  const [A, L] = both?.X ?? [c.X[0], c.t.map(() => NaN)];
  return { twitches: wink ? twitches(c.t, winkTrace(c.t, c.X), WINK, t0, t1) : swings(c.t, c.X[0], A, L, t0, t1), frames: c.t.filter((x) => x >= t0 && x <= t1).length };
}
/** grow.stretch over [t0, t1] from run's mask data: {t, v (%: > 0 bigger or longer than it has been, NaN lost)} | null. */
export function samStretch(run, group, signal, t0, t1) {
  const c = cut(run, group, signal, t0 - PAD_MS, t1 + PAD_MS);
  if (!c || c.t.length < 5) return null;
  const Z = c.X.filter((x) => x.some(fin)).map((x) => { const f = fill(x), mm = movingMedian(c.t, x, TREND_MS); return f.map((v, i) => (fin(x[i]) ? v - mm[i] : NaN)); });
  const T = [], V = [];
  c.t.forEach((t, i) => { if (t >= t0 && t <= t1) { T.push(t); V.push(100 * nanMean(Z, i)); } });
  return T.length ? { t: T, v: V } : null;
}
