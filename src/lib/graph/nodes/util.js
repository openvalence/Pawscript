// Shared helpers for the node catalog (contract §7, src/lib/graph/README.md). Pure, no DOM.
// Param builders in the kit params.js dialect, signal kernels aligned on ctx.grid().

import { makeSignal } from '../types.js';

// ---------------------------------------------------------------- param builders

export const num = (key, label, def, min, max, step, extra = {}) => ({ key, label, type: 'number', default: def, min, max, step, ...extra });
export const int = (key, label, def, min, max, extra = {}) => ({ key, label, type: 'int', default: def, min, max, step: 1, ...extra });
export const choice = (key, label, def, choices, extra = {}) => ({ key, label, type: 'choice', default: def, choices, ...extra });
export const text = (key, label, def, extra = {}) => ({ key, label, type: 'text', default: def, ...extra });

// ---------------------------------------------------------------- ports

export const script = (name = 'script', extra = {}) => ({ name, type: 'script', ...extra });
export const signal = (name = 'signal', extra = {}) => ({ name, type: 'signal', ...extra });
export const req = { required: true };

// ---------------------------------------------------------------- signals

/** (i) => sample at ABSOLUTE grid index i of `sig` (t = i * dt), NaN outside. Reads past ctx.grid() into the halo. */
export function reader(sig) {
  if (!sig || !sig.v) return () => NaN;
  const { i0, v } = sig, n = v.length;
  return (i) => { const j = i - i0; return j >= 0 && j < n ? v[j] : NaN; };
}

/**
 * Zig-zag turning points of v[k0..k1) (finite samples): a reversal counts once the signal has retraced by `prom`
 * from the running extreme (the same rule as edit `turns`). -> [{ k, kind: 'top' | 'bottom' }], endpoints excluded.
 */
export function zigzag(v, k0, k1, prom) {
  const out = [];
  if (k1 - k0 < 3) return out;
  const P = Math.max(1e-9, prom);
  let hi = k0, lo = k0, dir = 0, cand = k0;
  for (let k = k0 + 1; k < k1; k++) {
    const x = v[k];
    if (dir === 0) {
      if (x > v[hi]) hi = k;
      if (x < v[lo]) lo = k;
      if (v[hi] - v[lo] >= P) { if (hi > lo) { dir = 1; cand = hi; if (lo > k0) out.push({ k: lo, kind: 'bottom' }); } else { dir = -1; cand = lo; if (hi > k0) out.push({ k: hi, kind: 'top' }); } }
    } else if (dir === 1) {
      if (x > v[cand]) cand = k;
      else if (v[cand] - x >= P) { out.push({ k: cand, kind: 'top' }); dir = -1; cand = k; }
    } else if (x < v[cand]) cand = k;
    else if (x - v[cand] >= P) { out.push({ k: cand, kind: 'bottom' }); dir = 1; cand = k; }
  }
  if (dir !== 0 && cand < k1 - 1) out.push({ k: cand, kind: dir === 1 ? 'top' : 'bottom' });
  return out;
}

/** Parabolic sub-sample refinement of an extreme at k: { dk in [-0.5, 0.5], value }. */
export function refine(v, k) {
  const a = v[k - 1], b = v[k], c = v[k + 1];
  if (!(a === a && c === c)) return { dk: 0, value: b };
  const den = a - 2 * b + c;
  if (den === 0) return { dk: 0, value: b };
  const dk = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
  return { dk, value: b - 0.25 * (a - c) * dk };
}

/** A new signal on ctx.grid() whose sample k is f(k, t). Non-finite results (also past float32 range) become NaN. */
export function genSignal(ctx, f, range) {
  const g = ctx.grid(), sig = makeSignal(g.i0, g.n, g.dt, NaN), v = sig.v;
  for (let k = 0; k < g.n; k++) { v[k] = f(k, (g.i0 + k) * g.dt); if (v[k] === Infinity || v[k] === -Infinity) v[k] = NaN; } // incl. float32 overflow
  if (range) sig.range = range;
  return sig;
}

/** Contiguous runs of finite samples: [[k0, k1)] */
export function finiteRuns(v) {
  const runs = [];
  let k0 = -1;
  for (let k = 0; k <= v.length; k++) {
    const ok = k < v.length && v[k] === v[k];
    if (ok && k0 < 0) k0 = k;
    else if (!ok && k0 >= 0) { runs.push([k0, k]); k0 = -1; }
  }
  return runs;
}
