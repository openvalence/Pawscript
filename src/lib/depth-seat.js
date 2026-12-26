// depth-seat.js -- paw-gy1r: the fused stroke's MOTION seated on a depth reference's LEVEL and SIZE. Pure
// (test/depth-seat.test.mjs; measured in experiments/fusion/level.mjs, RESULTS.md).
// Fusion keeps the timing and shape of the strokes but not where they sit in the depth range or how big they are against
// each other: every relationship row is its position minus its own moving average over two strokes (lib/fusion.js r.f:
// relative rows have no absolute zero and bodies settle), and each row is divided by its own spread, so a stretch of small
// strokes at depth comes out centered and as big as the rest. Here, per run scene, with a shot's derive.fuse.depth:
//   reference  'pick' = the sidecar pick's channel (what it chose for the scene), 'pair' = the two bodies' distance along the
//              stroke (who_pair_proj), 'shaft' = the SAM shaft's visible share
//              (lib/shaft.js shaftDepth, only where confident over SHARE_MIN of the scene)
//   slow stats over a few strokes (DEPTH.STROKES x the stroke period, DEPTH.WIN): level = the running median, size = the
//              running p90 - p10, of the reference and of the fused signal; robust, so the reference's spikes, clipped
//              floor and jitter never come through (never a per-stroke copy)
//   seated     level_ref + (fused - level_fused) x size_ref / size_fused (the gain capped at GAIN_CAP x its median)
//   absent     where the reference is missing (coverage under COV in the window) the fused signal keeps its own shape about
//              the reference's median level with the median gain, cross-faded; a reference that does not move with the
//              stroke (|r| of the two above their slow levels < R_MIN) is not used at all, and says why
// The turn times barely move (a slowly varying affine map); HOW / the Detail's read (fusion's raw signal) is not touched.
// paw-miltm: with no reference chosen, a scene whose carrier is the sidecar pick and whose pick level travels over AUTO_PICK of its
// strokes (levelDrift: a slow sink under small strokes) is seated on the pick by itself (fusion.js fusedChannel, info.depth.auto),
// in a scene of AUTO_MAX_MS or less. ponytail: a length cap, measured not derived: on the 18 gold clips' Track runs the scenes it
// would seat past it (28-88 s) carry tracker / camera wander in the pick's level, not depth (Track-timing turn F1 -0.04, trusted
// -0.07); a per-stretch seat is the upgrade if a long scene needs it.
import { savgol, signalTurns } from './strokes.js';
import { shaftDepth, shaftOf, railContext, railAt, railPos, partOf, partWord, shaftGeom, groupsOf, pairOf, tongueAt, roundness, END_ON, SHARE_MIN, CONF_MIN, lenOf, WHY } from './shaft.js';
import { fixGeom } from './shaft-fix.js';
import { lowerBound } from './lane.js';

const fin = Number.isFinite;
export const DEPTH = { FROM: ['pick', 'pair', 'shaft'], STROKES: 3, WIN: [2500, 8000], COV: [0.3, 0.7], R_MIN: 0.3, GAIN_CAP: 4, SMOOTH_MS: 150, MIN_SEEN: 0.3, AUTO_PICK: 2.5, AUTO_LEVEL_MS: 2000, AUTO_MAX_MS: 10000, AUTO_STROKE_MIN: 0.15 };
export const DEPTH_WORD = { pick: 'the sidecar pick', pair: "the bodies' distance", shaft: 'the shaft' };
/** paw-4c48.19: the words for a depth reference, a depth part's ('part:<name>') included. */
export const depthWord = (from) => DEPTH_WORD[from] || (partOf(from) ? `the ${partWord(partOf(from))}` : from);

const smooth = (x, [a, b]) => (x <= a ? 0 : x >= b ? 1 : ((x - a) / (b - a)) ** 2 * (3 - (2 * (x - a)) / (b - a)));
const pctOf = (s, p) => { const x = (s.length - 1) * p, i = Math.floor(x); return s[i] + (s[Math.min(s.length - 1, i + 1)] - s[i]) * (x - i); };
const median = (a) => { const s = a.filter(fin).sort((p, q) => p - q); return s.length ? pctOf(s, 0.5) : NaN; };
function corr(x, y) {
  let n = 0, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { const u = x[i], v = y[i]; if (!(fin(u) && fin(v))) continue; n++; sx += u; sy += v; sxy += u * v; sxx += u * u; syy += v * v; }
  const vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n;
  return n >= 8 && vx > 1e-12 && vy > 1e-12 ? (sxy - (sx * sy) / n) / Math.sqrt(vx * vy) : NaN;
}

/** Slow robust stats of x (NaN = none) over a window of w samples: per sample {mid (median), size (p90 - p10), cov (share
 *  seen)}: computed every ~w/16 samples, linear between, then a moving average over half the window (slow on purpose). */
export function slowStats(x, w) {
  const n = x.length, step = Math.max(1, Math.floor(w / 16)), h = Math.floor(w / 2), at = [], M = [], S = [], C = [];
  for (let i = 0; i < n; i += step) {
    const s = [];
    for (let k = Math.max(0, i - h); k <= Math.min(n - 1, i + h); k++) if (fin(x[k])) s.push(x[k]);
    s.sort((p, q) => p - q);
    at.push(i); C.push(s.length / (Math.min(n - 1, i + h) - Math.max(0, i - h) + 1));
    M.push(s.length >= 4 ? pctOf(s, 0.5) : NaN); S.push(s.length >= 4 ? pctOf(s, 0.9) - pctOf(s, 0.1) : NaN);
  }
  if (at[at.length - 1] !== n - 1) { at.push(n - 1); M.push(M[M.length - 1]); S.push(S[S.length - 1]); C.push(C[C.length - 1]); }
  // a missing center takes its nearest known one (the coverage says how far to trust it)
  for (const A of [M, S]) { let last = NaN; for (let k = 0; k < A.length; k++) if (fin(A[k])) last = A[k]; else A[k] = last; last = NaN; for (let k = A.length - 1; k >= 0; k--) if (fin(A[k])) last = A[k]; else if (fin(last)) A[k] = last; }
  const lin = (A) => { const o = new Float64Array(n); let k = 0; for (let i = 0; i < n; i++) { while (k + 1 < at.length && at[k + 1] <= i) k++; const k2 = Math.min(at.length - 1, k + 1), f = k2 > k ? (i - at[k]) / (at[k2] - at[k]) : 0; o[i] = A[k] + (A[k2] - A[k]) * f; } return o; };
  const avg = (a) => { const hw = Math.max(1, Math.floor(h / 2)), cs = new Float64Array(n + 1), o = new Float64Array(n); for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + a[i]; for (let i = 0; i < n; i++) { const l = Math.max(0, i - hw), r = Math.min(n, i + hw + 1); o[i] = (cs[r] - cs[l]) / (r - l); } return o; };
  return { mid: avg(lin(M)), size: avg(lin(S)), cov: avg(lin(C)) };
}

/**
 * Seat fused v (one scene, on times t) on reference ref (same samples; NaN = none): -> {v, map (x -> seated, for a series
 * on the same samples: fusion's timing), level (the level used, per sample), used (0..1: the share seated on the
 * reference), r (|r| of the two above their slow levels), gain} | {why, r} (not used).
 */
export function seatDepth(t, v, ref, { periodMs = 0 } = {}) {
  const n = v.length, dt = n > 1 ? (t[n - 1] - t[0]) / (n - 1) || 1000 / 30 : 1000 / 30;
  const seen = ref.reduce((s, x) => s + (fin(x) ? 1 : 0), 0) / (n || 1);
  if (seen < DEPTH.MIN_SEEN) return { why: `seen on ${Math.round(100 * seen)} % of the shot`, r: 0 };
  // the reference smoothed like the strokes step (its tracker jitter out) over its seen stretches
  const x = Float64Array.from(ref, (q) => (fin(q) ? q : NaN)), hs = Math.floor(Math.round(DEPTH.SMOOTH_MS / dt) / 2);
  for (let i = 0; i < n;) { if (!fin(x[i])) { i++; continue; } let j = i; while (j < n && fin(x[j])) j++; if (j - i >= 5) x.set(savgol(x.subarray(i, j), hs), i); i = j; }
  const w = Math.max(5, Math.round(Math.min(DEPTH.WIN[1], Math.max(DEPTH.WIN[0], DEPTH.STROKES * (periodMs || 1000))) / dt));
  const F = slowStats(v, w);
  let R = slowStats(x, w);
  const r = corr(Array.from(v, (q, i) => q - F.mid[i]), Array.from(x, (q, i) => q - R.mid[i]));
  if (!(Math.abs(r) >= DEPTH.R_MIN)) return { why: `does not move with the stroke here (r ${fin(r) ? Math.abs(r).toFixed(2) : '-'})`, r: fin(r) ? Math.abs(r) : 0 };
  if (r < 0) { for (let i = 0; i < n; i++) x[i] = -x[i]; R = { ...R, mid: R.mid.map((q) => -q) }; }   // oriented like the fused stroke
  const c = Float64Array.from(R.cov, (q) => smooth(q, DEPTH.COV)), g0 = [], lv = [];
  for (let i = 0; i < n; i++) if (c[i] > 0.5 && F.size[i] > 1e-9 && fin(R.size[i])) { g0.push(R.size[i] / F.size[i]); lv.push(R.mid[i]); }
  const G = median(g0), Mx = median(lv);
  if (!(G > 0) || !fin(Mx)) return { why: 'no stretch where both are seen', r: Math.abs(r) };
  const gain = Float64Array.from(F.size, (s, i) => (s > 1e-9 && fin(R.size[i]) ? Math.min(G * DEPTH.GAIN_CAP, Math.max(G / DEPTH.GAIN_CAP, R.size[i] / s)) : G));
  const level = Float64Array.from(c, (ci, i) => ci * R.mid[i] + (1 - ci) * Mx);
  const map = (y) => Float64Array.from(y, (q, i) => (fin(q) ? c[i] * (R.mid[i] + (q - F.mid[i]) * gain[i]) + (1 - c[i]) * (Mx + (q - F.mid[i]) * G) : NaN));
  let us = 0, un = 0;
  for (let i = 0; i < n; i++) if (fin(v[i])) { us += c[i]; un++; }
  return { v: map(v), map, level, used: un ? us / un : 0, r: Math.abs(r), gain: G };
}

/** paw-miltm: how far a reference's slow level travels against its own strokes over one scene (t, x: its samples, NaN = none):
 *  the range (p95 - p5) of its moving average over LEVEL_MS, over the median half-stroke (the size between its consecutive turns,
 *  lib/strokes.js signalTurns) -> ratio. NaN: under 3 turns, or no strokes to speak of: the median half-stroke under AUTO_STROKE_MIN
 *  of the reference's own range (p98 - p2) is jitter on a hold or a drift (0.01-0.04 measured), never strokes (the owner's knot shot
 *  0.22, its 30-unit bounces). The knot shot: 77 -> 0 across those bounces, 2.85. ponytail: a size floor only; white noise over a
 *  third of the drift reads as strokes (0.18-0.23); the carrier must be the pick (rhythm) before this is asked. */
export function levelDrift(t, x, levelMs = DEPTH.AUTO_LEVEL_MS) {
  const n = x.length, { y, turns } = signalTurns(t, x);
  if (turns.length < 3) return NaN;
  const hs = turns.slice(1).map(([i], q) => Math.abs(y[i] - y[turns[q][0]])).filter(fin), stroke = median(hs);
  const ys = Array.from(y).filter(fin).sort((p, q) => p - q);
  if (!(stroke >= DEPTH.AUTO_STROKE_MIN * (pctOf(ys, 0.98) - pctOf(ys, 0.02)))) return NaN;
  const dt = n > 1 ? (t[n - 1] - t[0]) / (n - 1) || 1000 / 30 : 1000 / 30, h = Math.max(1, Math.round(levelMs / dt / 2)), cs = new Float64Array(n + 1), cn = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const ok = fin(y[i]); cs[i + 1] = cs[i] + (ok ? y[i] : 0); cn[i + 1] = cn[i] + (ok ? 1 : 0); }
  const L = [];
  for (let i = 0; i < n; i++) { const l = Math.max(0, i - h), r = Math.min(n, i + h + 1); if (cn[r] - cn[l] > 0) L.push((cs[r] - cs[l]) / (cn[r] - cn[l])); }
  L.sort((p, q) => p - q);
  return L.length && stroke > 1e-9 ? (pctOf(L, 0.95) - pctOf(L, 0.05)) / stroke : NaN;
}

// ---- paw-o23z: the shaft leads where it is seen. The owner, on a real shot: the Track ROI run's AREA signal (the painted mask's
// area over its seed frame's, sem_<name>_vis) "follows the reference almost stroke for stroke in timing and depth" where fusion
// wanders. A mask-measured shaft (sidecar vNEXT record from 'mask': a T run's shaft pass, a Track ROI run) carries it as a depth
// (sem_<name>_ain / _ain_conf: 1 - area / its full) beside the length reading (_in, read here as the rail reads it: the owner's
// hilted / fully out marks, his hand-set axis and full length, lib/shaft-fix.js). Per frame the lead depth is:
//   area     where ain_conf >= CONF_MIN and the rail is live (not held, not low): its visible share mapped onto the length reading's level and scale by their p10..p90
//            over the frames where both are trusted (real depth units, hilted = in; as it is under LEAD.MIN_SAMPLES of them)
//   length   where the area is not trusted (an occluder over the shaft, foreshortened, holes) and the length reading is
//   none     where both are trusted and differ by over LEAD.DISAGREE: that stretch is not led (fusion carries it), never one
//            picked silently; info.lead.disagree is its share
// Per stretch, never per scene: every run of led frames lasting max(LEAD.MIN_MS, LEAD.STROKES periods) is trusted, ramped in and
// out over LEAD.XF_MS from the stretch's ends (smoothstep); there the lead teaches fusion (teach, below: the fused signal turned to
// agree with the shaft first, the shaft has a physical direction), never replaces it. With no good fit anywhere, or good fits on
// under LEAD.MIN_SHARE of the scene, it teaches nothing. Runs whose shaft came from the crop pass before (no record `from: 'mask'`) are left as they were; a mask run without
// area channels leads with its length. ----
// paw-8i5g: a lead engages only on a live reading. A stretch shorter than LEAD.STROKES stroke periods teaches nothing (a sliver
// cannot say a depth scale); a frozen or flat stretch fits nothing and teaches nothing (teach); under LEAD.MIN_SHARE of the
// scene taught by a good fit (or filled where fusion is flat), the lead does not engage at all (null: fusion stands at its own scale)
export const LEAD = { MIN_MS: 300, XF_MS: 250, MIN_SAMPLES: 10, DISAGREE: 0.25, STROKES: 1, MIN_SHARE: 0.2 };
const ss01 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const near = (c, ms) => {   // channel c's value nearest ms (within 60 ms) | NaN
  if (!c?.t?.length) return NaN;
  const i = lowerBound(c.t, ms), j = i > 0 && (i >= c.t.length || ms - c.t[i - 1] < c.t[i] - ms) ? i - 1 : Math.min(i, c.t.length - 1), y = c.v[j];
  return Math.abs(c.t[j] - ms) <= 60 && y != null && y === y ? +y : NaN;
};
/**
 * Run scene k's lead depth on times t (visible share: 1 = out, pos / 100) -> {d (NaN: not led), from: Int8Array (1 area, 2 length,
 * 0 none), disagree (share of t)} | null (no mask-measured shaft). calib: the shot's derive.shaft (marks, fix).
 */
export function leadDepth(run, k, t, { calib = null, aspect = 16 / 9, motion = null } = {}) {
  const s = shaftOf(run, k, { aspect });
  if (!s || s.rec?.from !== 'mask') return null;
  const n = t.length, C = run.channels, n0 = `sem_${s.name}_`, ctx = railContext(run, k, calib, { aspect, reading: 'sam', motion });
  let L, dead = null;   // dead: the rail held or low there; a reading that is not live teaches nothing, the area included
  if (ctx.G) { dead = new Uint8Array(n); L = Float64Array.from(t, (ms, i) => { const r = railAt(ctx, ms, aspect); if (r && !r.low && !r.held) return railPos(r, aspect) / 100; dead[i] = 1; return NaN; }); }
  else { const sd = shaftDepth(run, k, t, calib, { aspect, motion }); L = sd ? Float64Array.from(sd.depth) : new Float64Array(n).fill(NaN); }
  const A = Float64Array.from(t, (ms, i) => (!dead?.[i] && near(C[n0 + 'ain_conf'], ms) >= CONF_MIN ? 1 - near(C[n0 + 'ain'], ms) : NaN));
  // end-on: a shaft never longer than END_ON widths within 2 s is seen along its axis (lib/shaft.js roundness): neither reading says how deep
  const rnd = roundness(shaftGeom(run, k, s.name, { aspect }), t);
  for (let i = 0; i < n; i++) if (rnd[i] < END_ON) A[i] = L[i] = NaN;
  const both = [];
  for (let i = 0; i < n; i++) if (fin(A[i]) && fin(L[i])) both.push(i);
  if (both.length >= LEAD.MIN_SAMPLES) {   // the area onto the length reading's level and scale (its units: the marks, the fix)
    // p10..p90 of each, refit twice on the frames where the two then agree (a disagreeing stretch does not bend the scale)
    let use = both, map = (x) => x;
    for (let it = 0; it < 3 && use.length >= LEAD.MIN_SAMPLES; it++) {
      const sa = use.map((i) => A[i]).sort((p, q) => p - q), sl = use.map((i) => L[i]).sort((p, q) => p - q);
      const a0 = pctOf(sa, 0.1), a1 = pctOf(sa, 0.9), l0 = pctOf(sl, 0.1), l1 = pctOf(sl, 0.9), g = a1 - a0 > 1e-6 ? (l1 - l0) / (a1 - a0) : 1;
      map = (x) => l0 + (x - a0) * g;
      use = both.filter((i) => Math.abs(map(A[i]) - L[i]) <= LEAD.DISAGREE / 2);
    }
    for (let i = 0; i < n; i++) if (fin(A[i])) A[i] = map(A[i]);
  }
  const d = new Float64Array(n).fill(NaN), from = new Int8Array(n);
  let dis = 0;
  for (let i = 0; i < n; i++) {
    if (fin(A[i]) && fin(L[i]) && Math.abs(A[i] - L[i]) > LEAD.DISAGREE) { dis++; continue; }
    if (fin(A[i])) { d[i] = A[i]; from[i] = 1; } else if (fin(L[i])) { d[i] = L[i]; from[i] = 2; }
  }
  return { d, from, disagree: n ? dis / n : 0 };
}
/**
 * Run scene k's fused v (one scene, on times t, in its final 0..1 orientation before the scene sign: pos / 100 = sgn(ms) > 0 ?
 * v : 1 - v) with the shaft leading -> {v, map (the same blend for a series on the same samples: fusion's timing), w (the
 * shaft's weight per sample), share (mean w), area / length (the shares led by each), disagree, from ('fit' | 'fill')} | null
 * (no mask-measured shaft, or under LEAD.MIN_SAMPLES led frames).
 */
export function shaftLead(run, k, t, v, sgn = () => 1, { calib = null, aspect = 16 / 9, motion = null, periodMs = 0 } = {}) {
  const ld = leadDepth(run, k, t, { calib, aspect, motion }), L = ld && leadOn(ld.d, t, v, sgn, periodMs);
  if (!L) return null;
  const n = t.length, sh = (c) => (n ? +(Array.from(ld.from).filter((x) => x === c).length / n).toFixed(3) : 0);
  return { ...L, area: sh(1), length: sh(2), disagree: +ld.disagree.toFixed(3) };
}
/**
 * The lead (paw-o23z's structure, for any reading): depth d0 on times t (NaN = not led; bounded: 0..1 with 1 = out, flipped as
 * 1 - d and clipped; else any scale, flipped as -d) teaches fused v on every run of live led frames lasting max(LEAD.MIN_MS,
 * LEAD.STROKES periods), ramped over LEAD.XF_MS (teach) -> {v, map, w, share, from ('fit' | 'fill'), stretches} | null
 * (under LEAD.MIN_SAMPLES led, or under LEAD.MIN_SHARE of the scene taught).
 */
export function leadOn(d0, t, v, sgn = () => 1, periodMs = 0, bounded = true) {
  const n = t.length, d = Float64Array.from(t, (ms, q) => (fin(d0[q]) ? (sgn(ms) > 0 ? d0[q] : bounded ? 1 - d0[q] : -d0[q]) : NaN));
  if (d.reduce((a, x) => a + (fin(x) ? 1 : 0), 0) < LEAD.MIN_SAMPLES) return null;
  const r = corr(Array.from(v), Array.from(d)), f = fin(r) && r < 0 ? Float64Array.from(v, (x) => -x) : Float64Array.from(v);
  const w = new Float64Array(n), minMs = Math.max(LEAD.MIN_MS, LEAD.STROKES * (periodMs || 0));
  for (let i = 0; i < n;) {
    if (!fin(d[i])) { i++; continue; }
    let j = i;
    while (j + 1 < n && fin(d[j + 1])) j++;
    if (t[j] - t[i] >= minMs) for (let q = i; q <= j; q++) w[q] = ss01(Math.min(t[q] - t[i], t[j] - t[q]) / LEAD.XF_MS);
    i = j + 1;
  }
  const T = teach(d, t, f, w, periodMs);
  if (T.cover < LEAD.MIN_SHARE) return null;
  const clip = bounded ? (x) => Math.min(1, Math.max(0, x)) : (x) => x, flip = (y) => (r < 0 ? Float64Array.from(y, (x) => -x) : y);
  const map = (y) => { const u = T.out(flip(y)); return Float64Array.from(u, (q) => (fin(q) ? clip(q) : NaN)); };
  return { v: map(v), map, w, share: n ? w.reduce((a, x) => a + x, 0) / n : 0, from: T.good ? 'fit' : 'fill', stretches: T.stretches };
}

// ---- Fusion 2 (paw-8i5g): a lead teaches fusion, it never replaces it. The lead's frame-to-frame reading (an area is quantized)
// must not reach the script; its depth scale, direction and slow level must. Per sample, over the trusted stretches (w):
//   fit      d ~ a + b f(t - lag), local weighted least squares over TEACH.FIT x the period (one Huber pass), the lag searched
//            within a quarter of TEACH.LAG about the scene's own lag (none: the reading does not move with fusion, r < TEACH.R[0]); q = smooth(r, TEACH.R) where b > 0 (fusion is already turned to agree with the lead) and fusion is
//            not still there, else 0; a good fit's gain within TEACH.GAIN of the scene's median good gain
//   fit + the residual d - fit averaged over TEACH.RES x the period (holds and drifts), by q: only where the fit holds
//   carried  the fit from the nearest good fits (q >= TEACH.GOOD) on each side, linear between them in time: outside the stretches
//            and wherever the fit is poor; the reading's own waveform never replaces fusion's moving signal
//   fill     only where fusion itself is flat (its slow size under TEACH.FLAT of its median) while the reading moves at its stroke
//            size (its own slow size against its median, TEACH.MOVES): the lead averaged over TEACH.SL x the period, by (1 - q)
// No good fit anywhere: fusion as it is, filled where flat (good false). cover = the share of the samples taught by a good fit or
// filled. Each stretch says what
// carried it (stretches [{t0, t1, by, r, why}]). ----
export const TEACH = { FIT: [1.5, 800, 4000], LAG: [0.25, 300], RES: [0.5, 250, 1000], SL: [0.25, 120, 300], R: [0.5, 0.9], MISS: [0.08, 0.25], GOOD: 0.5, COV: 0.3, FLAT: [0.1, 0.35], SNR: [3, 8], GAIN: 4, MOVES: [0.4, 0.7] };
const BY_WHY = { fit: "the body's motion, scaled to the reading", carried: "the body's motion at the carried scale: the reading does not fit it here", lead: 'the reading, smoothed: the body does not move with it' };
function teach(d, t, f, w, periodMs) {
  const n = t.length, dt = n > 1 ? (t[n - 1] - t[0]) / (n - 1) || 1000 / 30 : 1000 / 30, P = periodMs || 1000;
  const S = ([p, a, b]) => Math.max(1, Math.round(Math.min(b, Math.max(a, p * P)) / dt));
  const W = S(TEACH.FIT), h = Math.floor(W / 2), Lm = Math.round(Math.min(TEACH.LAG[1], TEACH.LAG[0] * P) / dt), step = Math.max(1, Math.floor(W / 8));
  // flat: fusion's slow size small against its own median, or against its frame-to-frame jitter (a scene flat throughout); a
  // window where fusion is flat fits nothing (a gain fit on stillness amplifies its noise)
  const fs = slowStats(f, W).size, fm = median(Array.from(fs)), j2 = [];
  for (let i = 1; i + 1 < n; i++) if (fin(f[i - 1]) && fin(f[i]) && fin(f[i + 1])) j2.push(Math.abs(f[i + 1] - 2 * f[i] + f[i - 1]));
  const jit = (1.4826 * median(j2)) / Math.sqrt(6) || 1e-12, still = Float64Array.from(fs, (s) => 1 - (fm > 1e-12 ? smooth(s / fm, TEACH.FLAT) : 0) * smooth(s / jit, TEACH.SNR));
  // one lag for the scene (the reading against fusion over every trusted frame); a window searches only near it, and a reading
  // that does not move with fusion over the scene (r under TEACH.R's floor) fits nowhere: two rhythms near the stroke's would line
  // up somewhere in a free search window by window
  const tr = [];
  for (let j = 0; j < n; j++) if (w[j] > 0 && fin(d[j])) tr.push(j);
  let Lg = 0, rg = NaN;
  for (let l = -Lm; l <= Lm; l++) { const r = corr(tr.map((j) => d[j]), tr.map((j) => f[j - l] ?? NaN)); if (fin(r) && !(r <= rg)) { rg = r; Lg = l; } }
  const Lw = Math.max(1, Math.round(Lm / 4)), live = rg >= TEACH.R[0];
  const at = [], A = [], B = [], LG = [], Q = [], RB = [], MX = [], MY = [];
  for (let c = 0; ; c = Math.min(n - 1, c + step)) {
    const js = [];
    for (let j = Math.max(0, c - h); j <= Math.min(n - 1, c + h); j++) if (w[j] > 0 && fin(d[j])) js.push(j);
    let a = NaN, b = NaN, L = 0, rb = NaN, mx = NaN, my = NaN;
    if (live && js.length >= Math.max(8, TEACH.COV * (2 * h + 1))) {
      for (let l = Lg - Lw; l <= Lg + Lw; l++) {
        const r = corr(js.map((j) => d[j]), js.map((j) => f[j - l] ?? NaN));
        if (fin(r) && !(r <= rb)) { rb = r; L = l; }
      }
      // weighted least squares (triangular about c), once more with Huber weights on its residuals
      const x = js.map((j) => f[j - L] ?? NaN), k0 = js.map((j) => 1 - Math.abs(j - c) / (h + 1));
      const ls = (k) => { let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; js.forEach((j, q) => { if (!fin(x[q])) return; const u = k[q]; sw += u; sx += u * x[q]; sy += u * d[j]; sxx += u * x[q] * x[q]; sxy += u * x[q] * d[j]; }); const vx = sxx - (sx * sx) / sw; const g = sw > 0 && vx > 1e-12 * sw ? (sxy - (sx * sy) / sw) / vx : NaN; return [sw > 0 ? (sy - g * sx) / sw : NaN, g, sx / sw, sy / sw]; };
      [a, b, mx, my] = ls(k0);
      if (fin(b)) {
        const e = js.map((j, q) => d[j] - a - b * x[q]), s = 1.4826 * median(e.map(Math.abs)) || 1e-9;
        [a, b, mx, my] = ls(k0.map((u, q) => (fin(e[q]) ? u * Math.min(1, (1.5 * s) / Math.max(1e-12, Math.abs(e[q]))) : 0)));
      }
    }
    at.push(c); A.push(a); B.push(b); LG.push(L); RB.push(rb); MX.push(mx); MY.push(my); Q.push(fin(rb) && b > 0 ? smooth(rb, TEACH.R) * (1 - still[c]) : 0);
    if (c === n - 1) break;
  }
  // per sample: q linear over the grid; the fit linear between the nearest good grid fits (constant beyond them)
  const G = at.length, good = at.map((_, g) => Q[g] >= TEACH.GOOD && fin(A[g]) && fin(B[g])), any = good.includes(true);
  // slow gain only: a good fit's gain stays within TEACH.GAIN of the scene's median good gain (its level refit about its means)
  const Bm = median(B.filter((_, g) => good[g]));
  if (Bm > 0) for (let g = 0; g < G; g++) if (good[g]) { const bc = Math.min(Bm * TEACH.GAIN, Math.max(Bm / TEACH.GAIN, B[g])); if (bc !== B[g]) { A[g] = MY[g] - bc * MX[g]; B[g] = bc; } }
  const pg = new Int32Array(G), ng = new Int32Array(G);   // the nearest good grid point at or before / at or after (-1 = none)
  for (let g = 0, p = -1; g < G; g++) pg[g] = p = good[g] ? g : p;
  for (let g = G - 1, p = -1; g >= 0; g--) ng[g] = p = good[g] ? g : p;
  const q = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n), lag = new Float64Array(n);
  for (let g = 0, i = 0; i < n; i++) {
    while (g + 1 < G && at[g + 1] <= i) g++;
    const g2 = Math.min(G - 1, g + 1), u = g2 > g ? (i - at[g]) / (at[g2] - at[g]) : 0;
    q[i] = Q[g] + (Q[g2] - Q[g]) * u;
    if (!any) { b[i] = 1; continue; }   // no good fit: fusion as it is (only a fill below can teach)
    const l = pg[g] >= 0 ? pg[g] : ng[g2], r = ng[g2] >= 0 ? ng[g2] : l, v = r !== l ? Math.min(1, Math.max(0, (i - at[l]) / (at[r] - at[l]))) : 0;
    a[i] = A[l] + (A[r] - A[l]) * v; b[i] = B[l] + (B[r] - B[l]) * v; lag[i] = LG[l] + (LG[r] - LG[l]) * v;
  }
  const shifted = (y, i) => { const x = i - lag[i], j = Math.floor(x), u = x - j, y0 = y[Math.max(0, Math.min(n - 1, j))], y1 = y[Math.max(0, Math.min(n - 1, j + 1))]; return fin(y0) && fin(y1) ? y0 + (y1 - y0) * u : fin(y0) ? y0 : y1; };
  const fitOf = (y) => Float64Array.from(y, (_, i) => a[i] + b[i] * shifted(y, i));
  const fv = fitOf(f), Wr = S(TEACH.RES), Ws = S(TEACH.SL), tri = (x, m) => movMean(movMean(x, Math.max(1, m >> 1)), Math.max(1, m >> 1));
  const res = tri(Float64Array.from(d, (x, i) => (w[i] > 0 && fin(x) && fin(fv[i]) ? x - fv[i] : NaN)), Wr), sl = tri(Float64Array.from(d, (x, i) => (w[i] > 0 ? x : NaN)), Ws);
  // the fit misses here (its slow residual is a large share of the lead's own spread): no fit, the carried scale stands
  const spread = slowStats(Float64Array.from(d, (x, i) => (w[i] > 0 ? x : NaN)), W).size;
  const qi = Float64Array.from(q, (x, i) => x * (1 - smooth(fin(res[i]) && spread[i] > 1e-9 ? Math.abs(res[i]) / spread[i] : 0, TEACH.MISS)));
  // the fill: fusion still while the reading moves at its stroke size (its slow size against its median, TEACH.MOVES); where both
  // are still, or the reading only twitches, stillness is the answer
  const sm = median(Array.from(spread)), flat = Float64Array.from(still, (s, i) => s * (sm > 1e-12 && fin(spread[i]) ? smooth(spread[i] / sm, TEACH.MOVES) : 0));
  const out = (y) => { const fy = fitOf(y); return Float64Array.from(fy, (p, i) => { const k = any && fin(p) ? qi[i] : 0, e = w[i] * (1 - k) * flat[i], s = fin(sl[i]) ? sl[i] : d[i]; return fin(p) ? p + w[i] * k * (fin(res[i]) ? res[i] : 0) + (fin(s) ? e * (s - p) : 0) : w[i] > 0 && fin(s) ? s : NaN; }); };
  let cov = 0;
  for (let i = 0; i < n; i++) if (w[i] > 0) cov += w[i] * (any && qi[i] >= TEACH.GOOD ? 1 : (1 - qi[i]) * flat[i]);
  const stretches = [];
  for (let i = 0; i < n;) {
    if (!(w[i] > 0)) { i++; continue; }
    let j = i, sq = 0, sf = 0;
    while (j + 1 < n && w[j + 1] > 0) j++;
    for (let k = i; k <= j; k++) { sq += qi[k]; sf += flat[k]; }
    const mq = sq / (j - i + 1), gs = at.map((c, g) => (c >= i && c <= j && fin(B[g]) ? g : -1)).filter((g) => g >= 0), rr = gs.length ? median(gs.map((g) => RB[g])) : NaN;
    const by = mq >= TEACH.GOOD ? 'fit' : sf / (j - i + 1) > 0.5 ? 'lead' : 'carried';
    stretches.push({ t0: t[i], t1: t[j], by, q: +mq.toFixed(2), r: fin(rr) ? +rr.toFixed(2) : null, why: `${BY_WHY[by]} (r ${fin(rr) ? rr.toFixed(2) : '-'})` });
    i = j + 1;
  }
  return { out, good: any, cover: n ? cov / n : 0, stretches };
}

// ---- vNEXT: a tongue on the shaft leads (lib/shaft.js tongueAt: the sidecar's pair measure read along the corrected axis). On a
// scene whose shaft has a tongue partner the fused signal IS the tongue's place along the shaft wherever its confidence holds
// (>= CONF_MIN; lifted off it, x PAIR.LIFT_W), by leadOn's stretches. Its scale is the shaft's own: the place from the base
// over the full length (0..1) where most read frames have one (the owner's hand-set full length, or the base in the picture),
// else minus its distance from the tip in shaft widths. The place is the contact's centroid (its ends, _on0 / _on1, are stored
// and not read here). ----
/** Run scene k's tongue reading on times t -> {d, bounded, name, tongue, contact (share of read frames in contact)} | null. */
export function pairDepth(run, k, t, { calib = null, aspect = 16 / 9 } = {}) {
  const p = pairOf(run, k), G = p && fixGeom(shaftGeom(run, k, p.name, { aspect }), calib?.fix);
  if (!G) return null;
  const R = Array.from(t, (ms) => { const r = tongueAt(run, p.name, G, ms, aspect); return r && r.conf >= CONF_MIN ? r : null; }), got = R.filter(Boolean);
  if (!got.length) return null;
  const bounded = got.filter((r) => fin(r.pos)).length >= got.length / 2;
  return { d: Float64Array.from(R, (r) => (!r ? NaN : bounded ? r.pos : -r.fromTip)), bounded, name: p.name, tongue: p.tongue, contact: got.filter((r) => r.contact).length / got.length };
}
/** shaftLead's shape for the tongue -> {v, map, w, share, from, bounded, contact} | null. */
export function pairLead(run, k, t, v, sgn = () => 1, { calib = null, aspect = 16 / 9, periodMs = 0 } = {}) {
  const pd = pairDepth(run, k, t, { calib, aspect }), L = pd && leadOn(pd.d, t, v, sgn, periodMs, pd.bounded);
  return L ? { ...L, bounded: pd.bounded, contact: +pd.contact.toFixed(3) } : null;
}

// ---- paw-b52d: a hand on the shaft (handjob, nothing goes in). The hand splits SAM's shaft mask in two; the sidecar's grip channel
// (vNEXT sem_<shaft>_grip: where the occluder sits along the shaft, 0 = base .. 1 = tip) is the stroke itself, the owner's
// "100% perfect tracking data", so it leads as it reads wherever confident (1 - grip: the hand at the base = the most shaft shown,
// out, as the visible length reads). A run without it: the shaft's visible share (shaftDepth). Fusion only fills where SAM is unsure,
// on SAM's scale (leadOn's teach, else one linear fit); a ghost hand's noise never reaches the confident frames. ----
/** The grip reading on times t -> {d (0..1, 1 = out, NaN = unsure), from: 'grip' | 'length'} | null. spans [[t0, t1]] | null
 *  (paw-zgqt): where the hand act holds in the scene; the reading and its scale come from there only (NaN elsewhere). */
export function gripDepth(run, k, t, { calib = null, aspect = 16 / 9, spans = null } = {}) {
  const C = run?.channels || {}, s = shaftOf(run, k, { aspect }), inS = (ms) => !spans || spans.some(([a, b]) => ms >= a && ms < b);
  const nm = [s?.name, ...Object.keys(C).map((c) => /^sem_(.+)_grip$/.exec(c)?.[1])].find((x) => x && C[`sem_${x}_grip`]?.t?.length);
  if (nm) {
    const g = C[`sem_${nm}_grip`], cf = C[`sem_${nm}_grip_conf`];
    const d = Float64Array.from(t, (ms) => (inS(ms) && (!cf || near(cf, ms) >= CONF_MIN) ? 1 - near(g, ms) : NaN));
    if (d.filter(fin).length >= LEAD.MIN_SAMPLES) return { d, from: 'grip', name: nm };
  }
  const sd = s && shaftDepth(run, k, t, calib, { aspect, spans });
  if (!sd || sd.share < SHARE_MIN) return null;
  // the sidecar calls a hand at the entry "hidden" (WHY.HIDDEN) and drops in_conf there, but on a handjob that IS the stroke's deep
  // end: those frames' visible length on the confident frames' linear scale (shaftDepth's map, refit where it is not clipped)
  const len = lenOf(run, sd.name, aspect), wy = C[`sem_${sd.name}_why`], d = Float64Array.from(sd.depth);
  let m = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let q = 0; q < t.length; q++) { const x = near(len, t[q]), y = d[q]; if (fin(x) && fin(y) && y > 0.02 && y < 0.98) { m++; sx += x; sy += y; sxx += x * x; sxy += x * y; } }
  const b = m >= LEAD.MIN_SAMPLES && m * sxx - sx * sx > 1e-12 ? (m * sxy - sx * sy) / (m * sxx - sx * sx) : NaN, a = (sy - b * sx) / m;
  if (wy && fin(b)) for (let q = 0; q < t.length; q++) { const x = near(len, t[q]); if (!fin(d[q]) && inS(t[q]) && near(wy, t[q]) === WHY.HIDDEN && fin(x)) d[q] = Math.min(1, Math.max(0, a + b * x)); }
  return { d, from: 'length', name: sd.name };
}
/** shaftLead's shape for a hand on the shaft -> {v, map, w, share, from, name, bounded: true} | null. */
export function gripLead(run, k, t, v, sgn = () => 1, { calib = null, aspect = 16 / 9, periodMs = 0, spans = null } = {}) {
  const gd = gripDepth(run, k, t, { calib, aspect, spans });
  if (!gd) return null;
  const n = t.length, d = Float64Array.from(t, (ms, q) => (fin(gd.d[q]) ? (sgn(ms) > 0 ? gd.d[q] : 1 - gd.d[q]) : NaN));
  const L = leadOn(gd.d, t, v, sgn, periodMs);
  let fill = L?.map;
  if (!fill) {   // no teach: fusion onto the reading by one least-squares line over the frames both have (its sign included)
    let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
    for (let q = 0; q < n; q++) if (fin(d[q]) && fin(v[q])) { sx += v[q]; sy += d[q]; sxx += v[q] * v[q]; sxy += v[q] * d[q]; m++; }
    const b = m >= LEAD.MIN_SAMPLES && m * sxx - sx * sx > 1e-12 ? (m * sxy - sx * sy) / (m * sxx - sx * sx) : 0, a = m ? (sy - b * sx) / m : 0.5;
    fill = (y) => Float64Array.from(y, (x) => (fin(x) ? Math.min(1, Math.max(0, a + b * x)) : NaN));
  }
  const w = Float64Array.from(d, (x) => (fin(x) ? 1 : 0)), share = n ? w.reduce((a, x) => a + x, 0) / n : 0;
  const map = (y) => { const u = fill(y); return Float64Array.from(u, (x, q) => (w[q] ? d[q] : x)); };
  return { v: map(v), map, w, share, from: gd.from, name: gd.name, bounded: true, stretches: L?.stretches || [] };
}

// ---- paw-8i5g: a bulge zone (taxonomy v3 stomach / neck bulge: the shaft seen through the receiver's body) reads how deep the tip is.
// Its place along the line from the receiver's entry (BULGE_ENTRY: the head for the neck, the opening or hips for the stomach) to the
// bulge, in the picture as fusion reads it (camera removed where the shot asks), larger = deeper. Never against the receiver's core:
// the core strokes too, and a bulge that does not move would read as the stroke. It sets fusion's orientation (fusion.js) and
// teaches the depth scale like any lead (leadOn, unbounded: the scene's scaling places it). ----
export const BULGE_ENTRY = { neckbulge: ['head'], stomachbulge: ['anus', 'slit', 'hips', 'thigh'] };
/** The bulge reading on times t -> {d (larger = deeper, NaN = not seen), name, entry} | null. */
export function bulgeDepth(run, t, { aspect = 16 / 9 } = {}) {
  const C = run?.channels || {}, n = t.length;
  const gs = Object.keys(C).map((k) => /^sem_([a-z0-9_]+)_x$/.exec(k)?.[1]).filter((nm) => nm && C[`sem_${nm}_y`]).map((nm) => { const m = WHO_PART.exec(nm); return m ? { nm, who: m[1], part: m[2] } : null; }).filter(Boolean);
  const xy = (nm) => [Float64Array.from(t, (ms) => near(C[`sem_${nm}_x`], ms) * aspect), Float64Array.from(t, (ms) => near(C[`sem_${nm}_y`], ms))];
  const mean = (a) => { let s = 0, k = 0; for (const x of a) if (fin(x)) { s += x; k++; } return k ? s / k : NaN; };
  let best = null;
  for (const b of gs.filter((g) => BULGE_ENTRY[g.part])) {
    const e = (BULGE_ENTRY[b.part].map((p) => gs.find((g) => g.who === b.who && g.part === p)).find(Boolean));
    if (!e) continue;
    const [bx, by] = xy(b.nm), [ex, ey] = xy(e.nm), ux = mean(bx) - mean(ex), uy = mean(by) - mean(ey), L = Math.hypot(ux, uy);
    if (!(L > 1e-6)) continue;
    const d = Float64Array.from(t, (_, q) => (bx[q] * ux + by[q] * uy) / L), seen = d.filter(fin).length;
    if (seen >= 16 && (!best || seen > best.seen)) best = { d, name: b.nm, entry: e.nm, seen };
  }
  return best && { d: best.d, name: best.name, entry: best.entry };
}
/** shaftLead's shape for a bulge zone (unbounded) -> {v, map, w, share, from, name} | null. */
export function bulgeLead(run, k, t, v, sgn = () => 1, { aspect = 16 / 9, periodMs = 0 } = {}) {
  const bd = bulgeDepth(run, t, { aspect }), L = bd && leadOn(Float64Array.from(bd.d, (x) => -x), t, v, sgn, periodMs, false);
  return L ? { ...L, name: bd.name } : null;
}

// ---- camera moves: body units and where the camera moves (owner: "during camera moves relativity and core needs to kinda
// re-calibrate"). A zoom / push-in multiplies every distance in the picture: a relative row's swing and the bodies' distance
// grow for no depth reason. The characters' own size per frame (the distances between the rigid-ish parts of one character:
// its core and genital groups, each pair against its own median, only pairs that hold within CAM.RIGID of their slow level
// (not a stroke between them), the median over the pairs, slow over CAM.SCALE_MS) is the
// body unit; only where it changes by more than CAM.ZOOM over the scene is anything divided by it (else nothing changes).
// move (0..1 per sample) = how fast the body unit changes or the camera path (cam_x / cam_y) travels: fusion lowers its
// absolute rows (a body against the frame) there ----
export const CAM = { ZOOM: 0.25, RIGID: 0.05, SCALE_MS: 2000, RATE: [0.04, 0.15], SPEED: [0.1, 0.3], ABS_MOVE: 0.75, MAX_PAIRS: 12 };
const RIGID = new Set(['hips', 'thighs', 'thigh', 'taint', 'torso', 'body', 'belly', 'penis', 'balls', 'sheath', 'slit', 'anus']);
const cache = new WeakMap();
/**
 * Body scale of a run scene (idx into the run's channels, times T, aspect): {s (Float64Array: the body unit, 1 = its median;
 * null = no zoom worth correcting), move (Float64Array 0..1 | null), zoom (p95 / p5 of the body unit), pairs}.
 */
export function bodyScale(run, idx, T, aspect = 16 / 9) {
  const ch = run?.channels || {}, first = Object.keys(ch).find((k) => /^sem_.+_x$/.test(k));
  const key = `${idx[0]}:${idx.length}:${aspect}:${CAM.ZOOM}:${CAM.ABS_MOVE}`, memo = first && cache.get(ch[first]);
  if (memo?.has(key)) return memo.get(key);
  const m = idx.length, dt = m > 1 ? (T[idx[m - 1]] - T[idx[0]]) / (m - 1) || 1000 / 30 : 1000 / 30;
  const by = {};
  for (const k of Object.keys(ch)) {
    const g = /^sem_([a-z0-9_]+)_x$/.exec(k);
    if (!g || !ch[`sem_${g[1]}_y`]) continue;
    const s = /^(c[12]|[bt](?:[2-9]|[1-9]\d+)|[ye][1-9]\d*|x)_([a-z0-9]+?)(?:_[lr])?\d*$/.exec(g[1]);
    if (s && RIGID.has(s[2])) (by[s[1]] ||= []).push(g[1]);
  }
  const ratios = [];
  for (const L of Object.values(by)) for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length && ratios.length < CAM.MAX_PAIRS; b++) {
    const ax = ch[`sem_${L[a]}_x`].v, ay = ch[`sem_${L[a]}_y`].v, bx = ch[`sem_${L[b]}_x`].v, by2 = ch[`sem_${L[b]}_y`].v;
    const d = Float64Array.from(idx, (j) => { const v = [ax[j], ay[j], bx[j], by2[j]]; return v.every((x) => x != null && x === x) ? Math.hypot((v[0] - v[2]) * aspect, v[1] - v[3]) : NaN; });
    const md = median(Array.from(d));
    if (!(md > 0.01 && d.filter(fin).length >= 0.3 * m)) continue;
    // rigid enough: what is left of the ratio about its own slow level (a stroke, a swinging part) under CAM.RIGID
    const r = d.map((x) => x / md), sl = slowStats(r, Math.max(5, Math.round(CAM.SCALE_MS / dt))).mid;
    if (1.4826 * median(Array.from(r, (x, q) => Math.abs(x - sl[q]))) < CAM.RIGID) ratios.push(r);
  }
  let s = null, move = null, zoom = 1;
  if (ratios.length) {
    const raw = Float64Array.from({ length: m }, (_, q) => median(ratios.map((r) => r[q])));
    const sl = slowStats(raw, Math.max(5, Math.round(CAM.SCALE_MS / dt))).mid, mu = median(Array.from(sl));
    if (mu > 0) {
      const u = sl.map((x) => x / mu), srt = Array.from(u).filter(fin).sort((p, q) => p - q);
      zoom = srt.length ? pctOf(srt, 0.95) / pctOf(srt, 0.05) : 1;
      if (zoom > 1 + CAM.ZOOM) { s = u; move = Float64Array.from(u, (x, q) => smooth((Math.abs(Math.log(u[Math.min(m - 1, q + 1)] / u[Math.max(0, q - 1)])) / (2 * dt)) * 1000, CAM.RATE)); }
    }
  }
  // the camera path's travel (the sidecar's background motion, frame units): a pan / handheld sweep
  const cx = ch.cam_x, cy = ch.cam_y;
  if (cx?.v && cy?.v) {
    const h = Math.max(1, Math.round(250 / dt)), at = (c, q) => { const y = c.v[idx[Math.min(m - 1, Math.max(0, q))]]; return y != null && y === y ? +y : NaN; };
    const sp = Float64Array.from({ length: m }, (_, q) => { const v = Math.hypot((at(cx, q + h) - at(cx, q - h)) * aspect, at(cy, q + h) - at(cy, q - h)) / ((2 * h * dt) / 1000); return fin(v) ? smooth(v, CAM.SPEED) : 0; });
    if (sp.some((x) => x > 0)) move = move ? move.map((x, q) => Math.max(x, sp[q])) : sp;
  }
  const out = { s, move, zoom, pairs: ratios.length };
  if (first) { if (!cache.has(ch[first])) cache.set(ch[first], new Map()); cache.get(ch[first]).set(key, out); }
  return out;
}

/**
 * The depth reference of run scene k (sample indices idx into the run's channels, times T): from 'pick' (pick = the
 * sidecar pick's channel name), 'pair' or 'shaft' (calib: derive.shaft) -> {x (Float64Array on idx, NaN = none), name} |
 * {why} (nothing to read).
 */
export function depthRef(run, k, idx, T, from, { pick = null, calib = null, aspect = 16 / 9, scale = null, motion = null } = {}) {
  const ch = run?.channels || {};
  if (from === 'pair' && (scale?.s || !ch.who_pair_proj)) {
    // under a zoom (or with no stored pair channel): the two characters' centers (who_c1 / who_c2, else the mean of each one's
    // core groups), their difference along its own main direction, in body units (bodyScale: a zoom cancels). The stored
    // who_pair_proj (the sidecar's stroke axis) reads better on the owner's shots, but it is normalized per scene: a zoom
    // cannot be taken out of it
    const center = (w) => {
      if (ch[`who_${w}_x`] && ch[`who_${w}_y`]) return [ch[`who_${w}_x`].v, ch[`who_${w}_y`].v].map((v) => idx.map((j) => (v[j] != null && v[j] === v[j] ? +v[j] : NaN)));
      const gs = Object.keys(ch).map((c) => new RegExp(`^sem_(${w}_(?:hips|thighs|thigh|torso|body|belly)(?:_[lr])?\\d*)_x$`).exec(c)?.[1]).filter((g) => g && ch[`sem_${g}_y`]);
      if (!gs.length) return null;
      return ['x', 'y'].map((a) => idx.map((j) => { let s = 0, n = 0; for (const g of gs) { const y = ch[`sem_${g}_${a}`].v[j]; if (y != null && y === y) { s += +y; n++; } } return n ? s / n : NaN; }));
    };
    const A = center('c1'), B = center('c2');
    if (A && B) {
      const dx = A[0].map((x, q) => (B[0][q] - x) * aspect), dy = A[1].map((y, q) => B[1][q] - y);
      let mx = 0, my = 0, n = 0;
      dx.forEach((x, q) => { if (fin(x) && fin(dy[q])) { mx += x; my += dy[q]; n++; } });
      if (n >= 8) {
        mx /= n; my /= n;
        let sxx = 0, syy = 0, sxy = 0;
        dx.forEach((x, q) => { if (fin(x) && fin(dy[q])) { const a = x - mx, b = dy[q] - my; sxx += a * a; syy += b * b; sxy += a * b; } });
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), u = [Math.cos(th), Math.sin(th)];
        const x = Float64Array.from(dx, (v, q) => (fin(v) && fin(dy[q]) ? (v * u[0] + dy[q] * u[1]) / (scale?.s ? scale.s[q] : 1) : NaN));
        return { x, name: ch.who_c1_x ? 'who_c1 / who_c2' : 'c1 / c2 core', body: !!scale?.s };
      }
    }
  }
  if (from === 'shaft' || partOf(from)) {   // paw-4c48.19: a depth part ('part:<name>') reads the same way
    const part = partOf(from), sd = shaftDepth(run, k, idx.map((j) => T[j]), calib, { aspect, motion, part });   // paw-4c48: its scale agrees with the stroke being seated
    if (!sd) return { why: part ? `no ${partWord(part)} measured in this shot (turn it on in the Groups tool and re-track)` : 'no shaft pass in this shot (paint the penis and re-track)' };
    // he asked for it: what is seen is enough from MIN_SEEN on, the rest sits at its middle level (seatDepth's coverage). SHARE_MIN is for what turns on by itself
    if (sd.share < DEPTH.MIN_SEEN) return { why: `the ${part ? partWord(part) : 'shaft'} is clear on ${Math.round(100 * sd.share)} % of the shot only` };
    return { x: sd.depth, name: `sem_${sd.name}_len` };
  }
  const name = from === 'pick' ? (pick && pick !== 'fused' && ch[pick] ? pick : null) : from === 'pair' ? (ch.who_pair_proj ? 'who_pair_proj' : null) : null;
  if (!name) return { why: from === 'pick' ? 'no sidecar pick channel for this scene' : from === 'pair' ? 'no pair tracked (two characters)' : `unknown reference ${from}` };
  const c = ch[name], x = new Float64Array(idx.length).fill(NaN);
  let p = 0;
  idx.forEach((j, q) => {
    const tj = T[j];
    if (c.t[j] === tj) { const y = c.v[j]; x[q] = y != null && y === y ? +y : NaN; return; }   // channels share the frame times
    while (p + 1 < c.t.length && Math.abs(c.t[p + 1] - tj) <= Math.abs(c.t[p] - tj)) p++;
    const y = c.v[p];
    x[q] = Math.abs(c.t[p] - tj) <= 60 && y != null && y === y ? +y : NaN;
  });
  return { x, name };
}

// ---- end-on: a stroke along the camera axis read from SIZE (the owner's shot: the shaft seen end-on, the tip a circle, the balls large
// below it, two heads on the shaft; the shaft's length and area need it seen from the side, points measure motion across the
// picture). Per run scene, for the character whose genitals are painted (penis / balls / sheath: the anchor; any number of other
// characters, every other character's parts are the receivers):
//   size     the anchor's apparent size: sqrt of its mask area over the seed frame's (sem_<name>_vis: a T run's shaft pass, a depth
//            part, a Track ROI run) where the mask is there, else the scale of its tracked points: the weighted median of their
//            pairwise distance ratios against a keyframe (re-keyed every SIZE.KEY_MS or when under SIZE.KEY_SHARE of its points
//            remain, chained; at most SIZE.MAX_PTS points, the heaviest). The balls swing and lag: a ball point weighs exp(-d / r) by
//            its distance d past the ball point nearest the penis (r: the balls' RMS radius), so the points at the root carry the
//            balls' reading, the bulk little. Each part (the penis, the balls / sheath) is read on its own and the parts blended by
//            1 / jitter^2 (the tip lies deeper than the balls: they do not scale as one rigid set; measured, one set read 0.75
//            where each part alone read 0.98, trackers/experiments/endon)
//   relative the anchor's log size minus the median of the receivers' (each about its own median): a zoom scales them all
//   radial   a point off the optical center slides outward as it nears the camera: log of the anchor's distance from the frame
//            center minus the receivers' (the cross-check; only where the anchor sits SIZE.RAD_MIN of its radius off center)
// The result is relative depth in its own scale (log size, detrended over SIZE.LEVEL_MS: no units, never stretched; the scene's
// 0..1 scaling places it), approach = out (the root nearer the camera than the receivers, as on the owner's shot; the scene sign
// and the owner's flip turn it). Evidence per sample over SIZE.WIN_MS, no gate (each factor a smooth 0..1):
//   noside   1 - smooth(p90 of the shaft's visible length over width, SIZE.ROUND): no long shaft seen from the side (none painted: 1)
//   along    smooth(Z / (Z + X), SIZE.ALONG): Z = the relative size's p90 - p10, X = the anchor's in-picture motion (over SIZE.WIN_MS) against the
//            receivers (what the radial slide of its size change does not explain) in anchor radii
//   view     the shot's angle: front / rear hand-set 1, from Describe SIZE.VIEW_AUTO; a hand-set side / top multiplies all by SIZE.VIEW_CUT
//   quality  smooth(Z / jitter, SIZE.SNR) x (radial agreeing: 0.5 + 0.5 smooth(r, SIZE.RAD_R); radial unreadable: 0.75)
//   conf     (1 - (1 - noside x along) (1 - view)) x quality; it leads (leadOn) where conf >= SIZE.LEAD_ON ----
export const SIZE = { WIN_MS: 2000, LEVEL_MS: 4000, KEY_MS: 1000, KEY_SHARE: 0.7, MIN_PTS: 4, MAX_PTS: 20, ROUND: [1.6, 2.6], ALONG: [0.05, 0.2], SNR: [2, 5], RAD_MIN: 1.5, RAD_R: [-0.2, 0.6], VIEW_AUTO: 0.5, VIEW_CUT: 0.25, LEAD_ON: 0.5, MASK_SEEN: 0.5 };
const WHO_PART = /^(c[12]|[bt](?:[2-9]|[1-9]\d+)|[ye][1-9]\d*|x)_([a-z]+)/;
const ANCHOR = ['penis', 'balls', 'sheath'];
const movMean = (x, w) => {   // NaN-aware centered moving average over w samples
  const n = x.length, h = Math.max(1, Math.floor(w / 2)), s = new Float64Array(n + 1), c = new Float64Array(n + 1), o = new Float64Array(n);
  for (let i = 0; i < n; i++) { s[i + 1] = s[i] + (fin(x[i]) ? x[i] : 0); c[i + 1] = c[i] + (fin(x[i]) ? 1 : 0); }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1), k = c[b] - c[a]; o[i] = k ? (s[b] - s[a]) / k : NaN; }
  return o;
};
const hp = (x, w) => { const m = movMean(x, w); return Float64Array.from(x, (v, i) => (fin(v) && fin(m[i]) ? v - m[i] : NaN)); };
function wmedian(v, w) {
  const o = v.map((x, i) => [x, w[i]]).sort((a, b) => a[0] - b[0]), tot = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (const [x, ww] of o) { acc += ww; if (acc >= tot / 2) return x; }
  return NaN;
}
/** Log scale of a point set over the samples (frame indices fi, -1 = none; times ms): keyframed pairwise ratios (see the head).
 *  pts(i) -> Map j -> [x, y, weight] (square units). -> {ls (NaN = not read), c (weighted centroid per sample | null), rho (RMS
 *  radius on the first keyframe, frame heights)} */
function scaleTrack(fi, pts, ms) {
  const n = fi.length, ls = new Float64Array(n).fill(NaN), cen = new Array(n).fill(null);
  let K = null, kAt = 0, kLs = 0, rho = NaN;
  for (let q = 0; q < n; q++) {
    const P = fi[q] >= 0 ? pts(fi[q]) : null;
    if (!P || P.size < SIZE.MIN_PTS) continue;
    let cx = 0, cy = 0, cw = 0;
    for (const [x, y, w] of P.values()) { cx += w * x; cy += w * y; cw += w; }
    if (!(cw > 0)) continue;
    cx /= cw; cy /= cw; cen[q] = [cx, cy];
    if (!K) {
      K = P; kAt = ms[q]; ls[q] = kLs;
      if (!fin(rho)) { let r = 0; for (const [x, y] of P.values()) r += (x - cx) ** 2 + (y - cy) ** 2; rho = Math.sqrt(r / P.size); }
      continue;
    }
    const ids = [...P.keys()].filter((j) => K.has(j));
    if (ids.length >= SIZE.MIN_PTS) {
      const v = [], w = [], use = ids.length > SIZE.MAX_PTS ? ids.sort((a, b) => K.get(b)[2] - K.get(a)[2]).slice(0, SIZE.MAX_PTS) : ids;   // the heaviest: pairs grow as the square
      let r2 = 0;
      for (const j of use) { const a = K.get(j); r2 += (a[0] - cx) ** 2 + (a[1] - cy) ** 2; }
      const dmin = 0.25 * Math.sqrt(r2 / use.length);
      for (let a = 0; a < use.length; a++) for (let b = a + 1; b < use.length; b++) {
        const A0 = K.get(use[a]), B0 = K.get(use[b]), A1 = P.get(use[a]), B1 = P.get(use[b]), d0 = Math.hypot(A0[0] - B0[0], A0[1] - B0[1]), d1 = Math.hypot(A1[0] - B1[0], A1[1] - B1[1]);
        if (d0 > dmin && d1 > 0) { v.push(Math.log(d1 / d0)); w.push(A0[2] * B0[2] * d0); }
      }
      if (v.length) ls[q] = kLs + wmedian(v, w);
    }
    if (fin(ls[q])) { if (ids.length < SIZE.KEY_SHARE * K.size || ms[q] - kAt > SIZE.KEY_MS) { K = P; kAt = ms[q]; kLs = ls[q]; } }
    else K = null;   // lost: the next frame starts a new chain at the same level (detrended away)
  }
  return { ls, c: cen, rho };
}
/**
 * Run scene k's size reading on times t -> {d (relative log size, detrended), raw (relative log size), conf, lead (d where conf >=
 * SIZE.LEAD_ON), ev {noside, along, view, quality} (per sample), rad (the radial reading), from ('mask' | 'points'), owner,
 * receivers, pts / mask (the anchor's log size from each source; mask null without one)} | null (no anchor or no receiver read).
 * view: {angle, hand} (the shot's angle tag and whether the owner set it). Kept per run's frames and arguments.
 */
export function sizeDepth(run, k, t, opts = {}) {
  const fr = run?.frames, key = `${k}|${t[0]}|${t.length}|${t[t.length - 1]}|${opts.aspect ?? ''}|${JSON.stringify(opts.view ?? null)}`;
  if (!fr) return null;
  let m = sizeMemo.get(fr);
  if (!m) sizeMemo.set(fr, (m = new Map()));
  if (!m.has(key)) { if (m.size > 32) m.delete(m.keys().next().value); m.set(key, sizeDepth0(run, k, t, opts)); }
  return m.get(key);
}
const sizeMemo = new WeakMap();
function sizeDepth0(run, k, t, { aspect = 16 / 9, view = null } = {}) {
  const groups = groupsOf(run, k), fr = run?.frames, n = t.length, C = run?.channels || {};
  const named = Object.entries(groups).map(([key, g]) => { const nm = key.replace(/^sem_/, ''), m = WHO_PART.exec(nm); return m && Number.isInteger(g?.id) ? { name: nm, id: g.id, who: m[1], part: m[2] } : null; }).filter(Boolean);
  const owners = [...new Set(named.filter((g) => ANCHOR.includes(g.part)).map((g) => g.who))];
  if (!owners.length || !fr?.t?.length || n < 16) return null;
  const dt = (t[n - 1] - t[0]) / (n - 1) || 1000 / 30, W = (ms) => Math.max(5, Math.round(ms / dt)), LV = W(SIZE.LEVEL_MS);
  const fi = Array.from(t, (ms) => { const j = lowerBound(fr.t, ms), c = j > 0 && (j >= fr.t.length || ms - fr.t[j - 1] < fr.t[j] - ms) ? j - 1 : Math.min(j, fr.t.length - 1); return Math.abs(fr.t[c] - ms) <= 60 ? c : -1; });
  const ptsOf = (ids, weigh = null) => (i) => {
    const m = new Map(), p = fr.ov[i]?.pts;
    if (p) for (let j = 0; j < p.length; j++) { const q = p[j]; if (q && q[2] && ids.has(q[5]) && fin(q[0]) && fin(q[1])) m.set(j, [q[0] * aspect, q[1], 1, q[5]]); }
    if (weigh) weigh(m, i);
    return m;
  };
  const mid = (vals) => { const v = vals.filter(fin).sort((a, b) => a - b); return v.length ? pctOf(v, 0.5) : NaN; };
  // several parts' log sizes -> one: each about its own median (its level is arbitrary), by 1 / its jitter^2 (the tip and the balls lie
  // at different depths and do not scale as one; whichever reads cleaner says more) | null
  const blend = (L) => {
    const wt = L.map((x) => { const j = []; for (let i = 1; i + 1 < n; i++) if (fin(x[i - 1]) && fin(x[i]) && fin(x[i + 1])) j.push(Math.abs(x[i + 1] - 2 * x[i] + x[i - 1])); j.sort((a, b) => a - b); return j.length >= 8 ? 1 / Math.max(1e-6, pctOf(j, 0.5)) ** 2 : 0; });
    const m0 = L.map((x) => mid(Array.from(x)));
    if (!L.some((_, i) => wt[i] > 0)) return null;
    return Float64Array.from(t, (_, q) => { let a = 0, c = 0; L.forEach((x, i) => { if (fin(x[q]) && wt[i] > 0) { a += wt[i] * (x[q] - m0[i]); c += wt[i]; } }); return c ? a / c : NaN; });
  };
  const maskLs = (names) => {   // 0.5 log vis of the parts' masks, blended
    const ls = blend(names.map((nm) => C[`sem_${nm}_vis`]).filter((c) => c?.t?.length).map((c) => Float64Array.from(t, (ms) => { const v = near(c, ms); return v > 0 ? 0.5 * Math.log(v) : NaN; })));
    return ls && ls.filter(fin).length >= SIZE.MASK_SEEN * n ? ls : null;
  };
  const c0 = [0.5 * aspect, 0.5], lr = (c) => (c ? Math.log(Math.hypot(c[0] - c0[0], c[1] - c0[1]) || 1e-6) : NaN);
  let best = null;
  for (const who of owners) {
    const mine = named.filter((g) => g.who === who && ANCHOR.includes(g.part)), recv = named.filter((g) => g.who !== who);
    if (!recv.length) continue;
    const pen = new Set(mine.filter((g) => g.part === 'penis').map((g) => g.id)), balls = new Set(mine.filter((g) => g.part !== 'penis').map((g) => g.id));
    const penAt = ptsOf(pen);
    const weigh = (m, i) => {   // the balls' points by their distance past the one nearest the penis (the root), in the balls' RMS radii
      const P = [...penAt(i).values()], B = [...m.values()];
      if (!P.length || B.length < 2) return;
      const pc = [P.reduce((s, q) => s + q[0], 0) / P.length, P.reduce((s, q) => s + q[1], 0) / P.length], bc = [B.reduce((s, q) => s + q[0], 0) / B.length, B.reduce((s, q) => s + q[1], 0) / B.length];
      const r = Math.sqrt(B.reduce((s, q) => s + (q[0] - bc[0]) ** 2 + (q[1] - bc[1]) ** 2, 0) / B.length) || 1e-3, d = B.map((q) => Math.hypot(q[0] - pc[0], q[1] - pc[1])), d0 = Math.min(...d);
      B.forEach((q, i) => { q[2] = Math.exp(-(d[i] - d0) / r); });
    };
    const parts = [pen.size ? scaleTrack(fi, penAt, t) : null, balls.size ? scaleTrack(fi, ptsOf(balls, pen.size ? weigh : null), t) : null].filter((x) => x && x.ls.some(fin));
    if (!parts.length) continue;
    const pl = blend(parts.map((x) => x.ls)), big = parts.reduce((a, b) => (b.rho > a.rho ? b : a));
    // A: the anchor's centroid (the mean of its parts' where seen) and the larger part's log size (the radial slide's)
    const A = { ls: big.ls, rho: big.rho, c: Array.from({ length: n }, (_, q) => { const cs = parts.map((x) => x.c[q]).filter(Boolean); return cs.length === parts.length ? [cs.reduce((a, c) => a + c[0], 0) / cs.length, cs.reduce((a, c) => a + c[1], 0) / cs.length] : null; }) };
    const rho = (() => { const all = ptsOf(new Set([...pen, ...balls])); for (const i of fi) { const P = i >= 0 ? [...all(i).values()] : []; if (P.length >= SIZE.MIN_PTS) { const cx = P.reduce((a, q) => a + q[0], 0) / P.length, cy = P.reduce((a, q) => a + q[1], 0) / P.length; return Math.sqrt(P.reduce((a, q) => a + (q[0] - cx) ** 2 + (q[1] - cy) ** 2, 0) / P.length); } } return A.rho; })();   // the whole anchor's radius
    const mk = maskLs(mine.map((g) => g.name)), la = mk || pl;
    // each receiver about its own median (its chain's level is arbitrary; a zoom stays in, to cancel)
    const R = recv.map((g) => { const s = scaleTrack(fi, ptsOf(new Set([g.id])), t), x = maskLs([g.name]) || s.ls, m0 = mid(Array.from(x)); return { ...s, name: g.name, h: Float64Array.from(x, (v) => v - m0) }; }).filter((r) => r.h.some(fin));
    if (!R.length || !la?.some(fin)) continue;
    const raw = Float64Array.from(la, (x, q) => x - mid(R.map((r) => r.h[q]))), d = hp(raw, LV);
    const ra = hp(Float64Array.from(A.c, lr), LV), rr = R.map((r) => hp(Float64Array.from(r.c, lr), LV));
    const rad = Float64Array.from(ra, (x, q) => (fin(x) ? x - mid(rr.map((h) => h[q])) : NaN));
    const off = Float64Array.from(A.c, (c) => (c && rho > 0 ? Math.hypot(c[0] - c0[0], c[1] - c0[1]) / rho : NaN));
    // in-picture motion against the receivers, less the radial slide its own size change makes (anchor radii)
    const SW = W(SIZE.WIN_MS), la0 = hp(A.ls, SW), rc = Array.from({ length: n }, (_, q) => { const cs = R.map((r) => r.c[q]).filter(Boolean); return cs.length ? [cs.reduce((s, c) => s + c[0], 0) / cs.length, cs.reduce((s, c) => s + c[1], 0) / cs.length] : null; });
    const rx = hp(Float64Array.from(A.c, (c, q) => (c && rc[q] ? c[0] - rc[q][0] : NaN)), SW), ry = hp(Float64Array.from(A.c, (c, q) => (c && rc[q] ? c[1] - rc[q][1] : NaN)), SW);
    const sl = (q, ax) => (A.c[q] && fin(la0[q]) ? (A.c[q][ax] - c0[ax]) * la0[q] : 0), ex = Float64Array.from(rx, (x, q) => x - sl(q, 0)), ey = Float64Array.from(ry, (y, q) => y - sl(q, 1));
    const w = W(SIZE.WIN_MS), h = Math.floor(w / 2), along = new Float64Array(n), quality = new Float64Array(n);
    for (let q = 0; q < n; q++) {
      const a = Math.max(0, q - h), b = Math.min(n, q + h + 1), z = [], e = [], j2 = [], pr = [];
      for (let i = a; i < b; i++) {
        if (fin(d[i])) z.push(d[i]);
        if (fin(ex[i]) && fin(ey[i])) e.push(Math.hypot(ex[i], ey[i]));
        if (i > a && i + 1 < b && fin(d[i - 1]) && fin(d[i]) && fin(d[i + 1])) j2.push(Math.abs(d[i + 1] - 2 * d[i] + d[i - 1]));
        if (fin(d[i]) && fin(rad[i]) && off[i] >= SIZE.RAD_MIN) pr.push(i);
      }
      if (z.length < 8) continue;
      z.sort((p, r2) => p - r2); e.sort((p, r2) => p - r2); j2.sort((p, r2) => p - r2);
      const Z = pctOf(z, 0.9) - pctOf(z, 0.1), X = e.length >= 8 ? (2 * pctOf(e, 0.8)) / (rho || 1) : 0, jit = j2.length ? (1.4826 * pctOf(j2, 0.5)) / Math.sqrt(6) : 0;
      along[q] = smooth(Z / (Z + X || 1), SIZE.ALONG);
      const rk = pr.length >= 8 ? corr(pr.map((i) => d[i]), pr.map((i) => rad[i])) : NaN;
      quality[q] = smooth(jit > 0 ? Z / jit : 0, SIZE.SNR) * (fin(rk) ? 0.5 + 0.5 * smooth(rk, SIZE.RAD_R) : 0.75);
    }
    // a shaft with a geometry pass but no reading at a frame (held, lost) is no evidence of end-on there; with no pass at all the
    // geometry cannot tell (1)
    const pn = mine.find((g) => g.part === 'penis'), pg = pn ? shaftGeom(run, k, pn.name, { aspect }) : null, rnd = pg?.t?.length ? roundness(pg, t) : null;
    const noside = Float64Array.from(t, (_, q) => (!rnd ? 1 : fin(rnd[q]) ? 1 - smooth(rnd[q], SIZE.ROUND) : 0));
    const ang = view?.angle, vw = ang === 'front' || ang === 'rear' ? (view.hand ? 1 : SIZE.VIEW_AUTO) : 0, cut = view?.hand && (ang === 'side' || ang === 'top') ? SIZE.VIEW_CUT : 1;
    const conf = Float64Array.from(t, (_, q) => (1 - (1 - noside[q] * along[q]) * (1 - vw)) * quality[q] * cut), score = conf.reduce((s, x) => s + x, 0);
    if (!best || score > best.score) best = { d, raw, conf, lead: Float64Array.from(d, (x, q) => (conf[q] >= SIZE.LEAD_ON ? x : NaN)), ev: { noside, along, view: vw * cut, quality }, rad, from: mk ? 'mask' : 'points', owner: who, receivers: R.map((r) => r.name), pts: pl, mask: mk, score };
  }
  return best;
}
/** shaftLead's shape for the size reading (unbounded: the scene's scaling places it) -> {v, map, w, share, from, owner, src} | null. */
export function sizeLead(run, k, t, v, sgn = () => 1, { aspect = 16 / 9, view = null, periodMs = 0 } = {}) {
  const sd = sizeDepth(run, k, t, { aspect, view }), L = sd && leadOn(sd.lead, t, v, sgn, periodMs, false);
  return L ? { ...L, owner: sd.owner, src: sd.from } : null;
}
/** The size reading at t for the overlay: the anchor's size against the receivers', percent of its median over run scene k (100 =
 *  as usual, 108 = 8 % nearer) | NaN (nothing read). */
export function sizeAt(run, k, t, { aspect = 16 / 9, view = null } = {}) {
  const fr = run?.frames, sc = run?.scenes?.[Math.max(0, k)];
  if (!fr?.t?.length) return NaN;
  const T = Array.from(fr.t).filter((x) => !sc || (x >= sc.start_ms && x < sc.end_ms)), sd = T.length ? sizeDepth(run, k, T, { aspect, view }) : null;
  if (!sd) return NaN;
  const q = Math.min(T.length - 1, lowerBound(T, t)), j = q > 0 && Math.abs(T[q - 1] - t) < Math.abs(T[q] - t) ? q - 1 : q, m = median(Array.from(sd.raw));
  return Math.abs(T[j] - t) <= 60 && fin(sd.raw[j]) && fin(m) ? 100 * Math.exp(sd.raw[j] - m) : NaN;
}
