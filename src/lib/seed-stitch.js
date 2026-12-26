// seed-stitch.js -- one part painted on several frames of a take (paw-o74b.1, "the same points on multiple frames"). Pure
// (test/seed-stitch.test.mjs). Each seed is tracked both ways from its own frame; here their tracks become ONE series.
// paw-2ydu: every seed frame is ground truth at its own frame. Between two seed frames the series blends the earlier seed's
// track (tracked forward) and the later one's (tracked backward), the nearer seed weighing more: each seed's weight is a
// smoothstep tent, 1 at its own frame and 0 at its neighbors' (so at a seed frame that seed alone, and from the next seed
// frame on the earlier track counts for nothing: its drift is reset there), times a fade over FADE_MS where its track ends
// inside the take. The weight a lost or fading track leaves goes to the seeds that still hold the frame, before or after,
// the nearer the more (1 / distance^2), so a seed lost early hands its frames over without a step. The two paintings' small
// offset becomes a ramp across the interval, never a step. Where no seed holds a frame, a gap stays a gap (NaN, never
// invented).
// Positions are ground truth as they are; the suffixes measured against each seed's own reference (sizes, turns, six-axis
// fits: KIND) are first aligned onto the earliest seed's (median difference or ratio on the frames two consecutive seeds
// both hold between their frames, chained), then blended alike.

export const STITCH = { GAP_MS: 500, FADE_MS: 500 };
const fin = Number.isFinite;
/** How a channel suffix is aligned before the blend: 'add' (angles, projections, offsets against a seed's own reference), 'mul'
 *  (sizes against it), 'none' (positions, areas, shares: ground truth on every seed frame). */
export const KIND = { rel: 'add', proj: 'add', rot: 'add', scale: 'mul', size: 'mul', lsz: 'add', prof: 'add', aniso: 'add', anisoXY: 'add' };   // the last four: six-axis.js group fits
export const kindOf = (sfx) => KIND[sfx] || 'none';

const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const nearest = (T, t) => { let lo = 0, hi = T.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo > 0 && Math.abs(T[lo - 1] - t) <= Math.abs(T[lo] - t) ? lo - 1 : lo; };

/** The frames a seed's track holds around its seed frame t: [i0, i1] (inclusive indices into T) of the run of finite
 *  values of x through t, gaps up to gapMs bridged; null when nothing finite lies within gapMs of t. */
export function extent(T, x, t, gapMs = STITCH.GAP_MS) {
  if (!T.length || !x) return null;
  let c = nearest(T, t);
  if (!fin(x[c])) {   // the seed frame itself lost: the nearest finite sample within gapMs
    let best = -1;
    for (let d = 1; d < T.length; d++) {
      const a = c - d, b = c + d;
      if ((a < 0 || t - T[a] > gapMs) && (b >= T.length || T[b] - t > gapMs)) break;
      if (a >= 0 && t - T[a] <= gapMs && fin(x[a])) { best = a; break; }
      if (b < T.length && T[b] - t <= gapMs && fin(x[b])) { best = b; break; }
    }
    if (best < 0) return null;
    c = best;
  }
  let i0 = c, i1 = c;
  for (let i = c - 1, last = c; i >= 0 && T[last] - T[i] <= gapMs; i--) if (fin(x[i])) i0 = last = i;
  for (let i = c + 1, last = c; i < T.length && T[i] - T[last] <= gapMs; i++) if (fin(x[i])) i1 = last = i;
  return [i0, i1];
}

/**
 * Each seed's weight per frame. seeds: [{t (seed frame, ms), v: {x: ArrayLike on T, ...}}]; key: the series whose finite
 * values say where a seed's track holds (default 'x'). -> {w: per seed Float64Array on T (summing to 1 where any seed holds
 * the frame, 0 elsewhere), own: per seed (input order) [[a, b], ...] (ms, first / last frame of each stretch where it weighs
 * most) | null (none), hand: [{p, q (seed indices: outgoing, incoming), a, b (ms: the frames around the handover where both
 * weigh), h (the incoming one's first frame weighing most), gap?: true (frames nobody holds between them)}], ext, owner (per
 * frame: the seed weighing most | -1)}.
 */
export function ownership(T, seeds, { key = 'x', gapMs = STITCH.GAP_MS, fadeMs = STITCH.FADE_MS } = {}) {
  const n = T.length, K = seeds.length, ext = seeds.map((s) => extent(T, s.v?.[key], s.t, gapMs));
  const order = seeds.map((_, k) => k).filter((k) => fin(seeds[k].t)).sort((p, q) => seeds[p].t - seeds[q].t);
  const prev = new Array(K).fill(null), next = new Array(K).fill(null);
  order.forEach((k, j) => { if (j) prev[k] = seeds[order[j - 1]].t; if (j < order.length - 1) next[k] = seeds[order[j + 1]].t; });
  const tent = (k, t) => { const s = seeds[k].t, o = t < s ? prev[k] : next[k]; return t === s || o == null || o === s ? 1 : 1 - smooth((t - s) / (o - s)); };
  const fade = (k, i) => {   // 0 where its track ends inside the take, 1 from fadeMs in (or at its own frame); the take's own edges do not fade
    const [i0, i1] = ext[k], s = seeds[k].t;
    let f = 1;
    if (i0 > 0) f = Math.min(f, (T[i] - T[i0]) / Math.max(1e-9, Math.min(fadeMs, s - T[i0])));
    if (i1 < n - 1) f = Math.min(f, (T[i1] - T[i]) / Math.max(1e-9, Math.min(fadeMs, T[i1] - s)));
    return smooth(f);
  };
  const w = seeds.map(() => new Float64Array(n)), owner = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const hold = order.filter((k) => ext[k] && i >= ext[k][0] && i <= ext[k][1]);
    if (!hold.length) continue;
    // the tent weight a lost or fading track leaves goes to the OTHER seeds that hold the frame, the nearer the more (1 / d^2)
    const f = new Map(hold.map((k) => [k, fade(k, i)])), e = new Map(hold.map((k) => [k, f.get(k) / Math.max(1, Math.abs(T[i] - seeds[k].t)) ** 2]));
    for (const k of hold) w[k][i] = tent(k, T[i]) * f.get(k);
    for (const k of order) {
      const lost = tent(k, T[i]) * (f.has(k) ? 1 - f.get(k) : 1), es = hold.reduce((s, j) => s + (j === k ? 0 : e.get(j)), 0);
      if (lost > 1e-12 && es > 0) for (const j of hold) if (j !== k) w[j][i] += (lost * e.get(j)) / es;
    }
    const tot = hold.reduce((s, k) => s + w[k][i], 0);
    if (tot > 0) hold.forEach((k) => { w[k][i] /= tot; });
    else w[hold.reduce((b, k) => (Math.abs(seeds[k].t - T[i]) < Math.abs(seeds[b].t - T[i]) ? k : b))][i] = 1;
    owner[i] = hold.reduce((b, k) => (w[k][i] > w[b][i] ? k : b));
  }
  const own = seeds.map(() => null), hand = [];
  let last = -1, lastI = -1;
  for (let i = 0; i < n; i++) {
    const k = owner[i];
    if (k < 0) continue;
    if (last >= 0 && k !== last) {
      const p = last, q = k;
      let a = T[lastI], b = T[i];
      for (let j = lastI; j >= 0 && w[p][j] > 0 && w[q][j] > 0; j--) a = T[j];
      for (let j = i; j < n && w[p][j] > 0 && w[q][j] > 0; j++) b = T[j];
      hand.push({ p, q, a, b, h: T[i], ...(i - lastI > 1 ? { gap: true } : {}) });
    }
    if (k !== last || i - lastI > 1) (own[k] ||= []).push([T[i], T[i]]);
    own[k][own[k].length - 1][1] = T[i];
    last = k; lastI = i;
  }
  return { w, own, hand, ext, owner };
}

/**
 * The seeds' series stitched into one. seeds as for ownership (each v: {sfx: ArrayLike on T}); sfx: the suffixes to stitch
 * (default: those every seed has). -> {v: {sfx: Float64Array}, own, hand, off: per seed {sfx: its offset | ratio onto the
 * earliest seed's reference (0 / 1 for a 'none' suffix)}}.
 */
export function stitch(T, seeds, opts = {}) {
  const n = T.length, { w, own, hand, ext } = ownership(T, seeds, opts);
  const names = opts.sfx || Object.keys(seeds[0]?.v || {}).filter((s) => seeds.every((x) => x.v?.[s]));
  const order = seeds.map((_, k) => k).filter((k) => ext[k]).sort((p, q) => seeds[p].t - seeds[q].t);
  const out = {}, off = seeds.map(() => ({}));
  for (const sfx of names) {
    const kind = kindOf(sfx), raw = seeds.map((s) => s.v[sfx]), unit = kind === 'mul' ? 1 : 0;
    const D = seeds.map(() => unit);
    const al = (k, i) => { const x = raw[k]?.[i]; return !fin(x) ? NaN : kind === 'add' ? x - D[k] : kind === 'mul' ? x / D[k] : x; };
    for (let j = 1; kind !== 'none' && j < order.length; j++) {   // each seed onto the one before it (aligned), on the frames both hold between them
      const p = order[j - 1], q = order[j], d = [];
      D[q] = D[p];
      for (let i = Math.max(ext[p][0], ext[q][0]); i <= Math.min(ext[p][1], ext[q][1]); i++) {
        if (T[i] < seeds[p].t || T[i] > seeds[q].t) continue;
        const A = al(p, i), B = raw[q]?.[i];
        if (fin(A) && fin(B) && (kind === 'add' || (A > 0 && B > 0))) d.push(kind === 'add' ? B - A : B / A);
      }
      const m = median(d);
      if (fin(m) && (kind === 'add' || m > 0)) D[q] = m;
    }
    seeds.forEach((_, k) => { off[k][sfx] = D[k]; });
    const v = new Float64Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      let s = 0, ws = 0;
      for (let k = 0; k < seeds.length; k++) {
        if (!(w[k][i] > 0)) continue;
        const x = al(k, i);
        if (fin(x)) { s += w[k][i] * x; ws += w[k][i]; }
      }
      if (ws > 0) v[i] = s / ws;
    }
    out[sfx] = v;
  }
  return { v: out, own, hand, off };
}
