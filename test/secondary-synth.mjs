// secondary-synth.mjs -- paw-719pb: a rimming base with a handjob secondary over part of it, both tracked (test/fusion-synth.mjs
// parts), and the scorer the compose test and trackers/experiments/secmodes/score.mjs share. Not a test file itself.
// 20 s at 30 fps. The base: the Top's head (c2_head) strokes on the Bottom's hips (c1_hips) at the drifting tempo of
// fusion-synth's stroke. The secondary over [S0, S1): the Top's hand (c2_hand_r) strokes the Bottom's penis (c1_penis) at its own
// tempo (1.9 Hz, half again the depth); outside it the hand rests on the penis. quiet: the head holds still over [Q0, Q1) inside
// the span (Blend's gap). Bodies sway, the camera drifts.
import { channelOf } from '../src/lib/runs.js';
import { T, N, stroke, wander, runOf } from './fusion-synth.mjs';

export const S0 = 7000, S1 = 14000, Q0 = 9000, Q1 = 12000;
const sway = (amp, seed, ms) => { const a = wander(seed, ms), b = wander(seed + 50, ms); return (i) => [amp * a[i], 0.6 * amp * b[i]]; };
export const hand = (i) => 0.8 * Math.sin((2 * Math.PI * 1.9 * T[i]) / 1000 + 0.7);
export const inSpan = (i) => T[i] >= S0 && T[i] < S1;
export const isQuiet = (i, quiet) => quiet && T[i] >= Q0 && T[i] < Q1;
/** The head's stroke (0 where it holds still). */
export const head = (quiet) => (i) => (isQuiet(i, quiet) ? 0 : stroke(i));

/** -> the run (fused can play: two characters, five groups). */
export function secRun({ quiet = false, handTracked = true, seed = 3 } = {}) {
  const cam = sway(0.01, 11 + seed, 1500), r1 = sway(0.02, 21 + seed, 1300), r2 = sway(0.03, 31 + seed, 1100), h = head(quiet);
  const add = (...fs) => (i) => fs.reduce((s, f) => { const q = f(i); return [s[0] + q[0], s[1] + q[1]]; }, [0, 0]);
  const parts = {
    c2_head: { at: add(() => [0.5, 0.45], r2, (i) => [0.035 * h(i), 0.02 * h(i)], cam) },
    c2_torso: { at: add(() => [0.62, 0.35], r2, cam) },
    c1_hips: { at: add(() => [0.42, 0.5], r1, cam) },
    c1_penis: { at: add(() => [0.45, 0.62], r1, cam) },
    ...(handTracked ? { c2_hand_r: { at: add(() => [0.46, 0.6], r1, (i) => [0, inSpan(i) ? 0.04 * hand(i) : 0], cam) } } : {}),
  };
  const r = runOf(parts, { jitter: 0.002, seed, pair: false });
  return { ...r, id: 'sec', channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } };
}
/** The truth's turns per mode: [[ms, kind]] (kind 1 top, -1 bottom) of the stroke that should play at each time. */
export function truthOf(mode, { quiet = false } = {}) {
  const h = head(quiet), v = T.map((_, i) => (mode === 'override' && inSpan(i) ? hand(i) : mode === 'blend' && inSpan(i) && isQuiet(i, quiet) ? hand(i) : h(i)));
  return channelOf(T.map((ms, i) => [ms, v[i]]));
}
/** Turns of a signal {t, v} (local extrema with a swing of at least `min` of its range either side). -> [[ms, pos]]. */
export function turnsOf(c, min = 0.15) {
  const t = Array.from(c.t), v = Array.from(c.v), th = min * (Math.max(...v) - Math.min(...v)), out = [];
  let hi = 0, lo = 0, dir = 0;
  for (let j = 1; j < v.length; j++) {
    if (v[j] > v[hi]) hi = j;
    if (v[j] < v[lo]) lo = j;
    if (dir >= 0 && v[hi] - v[j] >= th) { out.push([t[hi], v[hi]]); dir = -1; lo = j; hi = j; }
    else if (dir <= 0 && v[j] - v[lo] >= th) { out.push([t[lo], v[lo]]); dir = 1; hi = j; lo = j; }
  }
  return out;
}
/** Turn F1 of points P [[at, pos]] against truth turns G over [a, b): matched within tol ms, one to one, kind ignored. And the
 *  depth error: mean |played - true| size of the matched half-strokes (consecutive matched pairs), each normalized to its own
 *  range over [a, b) (0..100). */
export function scoreIn(P, G, a, b, tol = 150) {
  const p = P.filter(([x]) => x >= a && x < b), g = G.filter(([x]) => x >= a && x < b), used = new Set(), m = [];
  for (const [x, y] of g) {
    let best = -1;
    p.forEach(([u], k) => { if (!used.has(k) && Math.abs(u - x) <= tol && (best < 0 || Math.abs(u - x) < Math.abs(p[best][0] - x))) best = k; });
    if (best >= 0) { used.add(best); m.push([y, p[best][1]]); }
  }
  const f1 = p.length + g.length ? (2 * m.length) / (p.length + g.length) : 1;
  const nr = (xs) => { const lo = Math.min(...xs), hi = Math.max(...xs); return (x) => (100 * (x - lo)) / (hi - lo || 1); };
  const ng = nr(g.map((q) => q[1])), np = nr(p.map((q) => q[1]));
  let e = 0, n = 0;
  for (let k = 1; k < m.length; k++) { e += Math.abs(Math.abs(np(m[k][1]) - np(m[k - 1][1])) - Math.abs(ng(m[k][0]) - ng(m[k - 1][0]))); n++; }
  return { f1, depth: n ? e / n : NaN, n: g.length };
}
export { T, N };
