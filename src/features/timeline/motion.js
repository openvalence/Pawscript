// motion.js -- how much motion the script has at a time (paw-v4rdo), for the fill of the action blocks: its mean speed (the distance it
// travels over a time), so many small strokes and a few long ones read alike. Pure; test/timeline-motion.test.mjs.
import { lowerBound } from '../../lib/core/script.js';

/** FULL: the mean speed (pos/s) that fills a block; WINDOW: the least time a mean covers (ms), or a zoomed-in block would show each
 *  stroke's turns, which the stroke lane draws. */
export const MOTION = Object.freeze({ FULL: 400, WINDOW: 2000 });

const sums = new WeakMap();
/** The distance the script has traveled up to each point; once per script array (an edit makes a new one). */
function travelOf(s) {
  let c = sums.get(s);
  if (!c) { c = new Float64Array(s.length); for (let i = 1; i < s.length; i++) c[i] = c[i - 1] + Math.abs(s[i].pos - s[i - 1].pos); sums.set(s, c); }
  return c;
}
function travelAt(s, c, t) {
  const j = lowerBound(s, t);
  if (j <= 0) return 0;
  if (j >= s.length) return c[s.length - 1];
  return c[j - 1] + (c[j] - c[j - 1]) * (t - s[j - 1].at) / (s[j].at - s[j - 1].at);
}
/** How much motion script s has around t, 0..1: over `ms` (WINDOW at least), kept inside [t0, t1] (a block shows its own only). */
export function motionAt(s, t, ms, t0, t1) {
  if (!(s?.length > 1) || !(t1 > t0)) return 0;
  const w = Math.min(t1 - t0, Math.max(ms, MOTION.WINDOW)), a = Math.max(t0, Math.min(t1 - w, t - w / 2)), c = travelOf(s);
  return Math.min(1, (travelAt(s, c, a + w) - travelAt(s, c, a)) / w * 1000 / MOTION.FULL);
}

/** The blocks' motion, a value per column of cells: at(id, s, t0, t1, ms (a column's time)) -> (column) => 0..1. Each is worked out
 *  once: again only when the script, the block or the zoom changes. */
export function motionColumns() {
  const by = new Map();
  return (id, s, t0, t1, ms) => {
    let b = by.get(id);
    if (!b || b.s !== s || b.t0 !== t0 || b.t1 !== t1 || b.ms !== ms) by.set(id, (b = { s, t0, t1, ms, v: new Float32Array(Math.ceil((t1 - t0) / ms) + 1).fill(-1) }));
    const { v } = b;
    return (i) => { const k = Math.max(0, Math.min(v.length - 1, i)); if (v[k] < 0) v[k] = motionAt(s, t0 + (k + 0.5) * ms, ms, t0, t1); return v[k]; };
  };
}
