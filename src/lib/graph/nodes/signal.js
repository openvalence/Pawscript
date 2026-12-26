// Signal nodes (DESIGN §7 "Signal"): typed-array kernels on the graph grid, NaN-aware, no per-sample allocation.
// Every node writes its output on ctx.grid(); inputs are read by absolute grid index (reader()), so a local node
// can look into the halo its input carries.
//
// PROVENANCE: OpenValence/Phosphor (same owner, Apache-2.0), src/model/graph.js: lowpassStep / slewStep (l.58-78) are
// rewritten as whole-array functions run forward and back (zero phase, so offline smoothing never adds lag).

import { defineNode } from '../model.js';
import { normalize as normalizeScript } from '../../core/script.js';
import { simplify } from '../../edit/index.js';
import { signalAt } from '../types.js';
import { num, choice, script, signal, req, genSignal, reader, finiteRuns, zigzag, refine } from './util.js';

const G = 'Signal';
const unary = (extra = {}) => ({ ins: [signal('signal', req)], outs: [signal()], bypass: { signal: 'signal' }, ...extra });

/** Out signal on ctx.grid(): y[k] = f(x(i), i, t) with x read by absolute index. */
function mapGrid(ctx, x, f, range) {
  const g = ctx.grid(), rd = reader(x);
  return genSignal(ctx, (k, t) => f(rd(g.i0 + k), g.i0 + k, t), range);
}

// ---------------------------------------------------------------- filters

const radius = (ms, dt) => Math.max(0, Math.round(ms / 2 / dt));

function savgolW(r) { // quadratic/cubic Savitzky–Golay smoothing weights over 2r+1 points
  const den = (2 * r + 1) * (4 * r * r + 4 * r - 3);
  return Array.from({ length: 2 * r + 1 }, (_, j) => (3 * (3 * r * r + 3 * r - 1) - 15 * (j - r) * (j - r)) / den);
}

// first-order low-pass, forward then backward, per finite run (Phosphor lowpassStep as a whole-array pass)
function onepole(v, tauMs, dt) {
  const out = Float32Array.from(v), a = tauMs > 0 ? 1 - Math.exp(-dt / tauMs) : 1;
  for (const [k0, k1] of finiteRuns(v)) {
    let y = out[k0];
    for (let k = k0; k < k1; k++) { y += (out[k] - y) * a; out[k] = y; }
    y = out[k1 - 1];
    for (let k = k1 - 1; k >= k0; k--) { y += (out[k] - y) * a; out[k] = y; }
  }
  return out;
}

export const smooth = defineNode({
  ...unary(), type: 'sig.smooth', title: 'Smooth', group: G, icon: 'smooth',
  aliases: ['lowpass', 'filter', 'blur', 'average', 'savgol', 'gaussian', 'denoise'],
  help: 'Zero-phase smoothing (never adds lag): moving average, gaussian, Savitzky–Golay (keeps peaks) or a one-pole low-pass run forward and back. Gaps stay gaps.',
  params: [choice('method', 'Method', 'gaussian', ['gaussian', 'moving', 'savgol', 'onepole']), num('windowMs', 'Window', 200, 0, 10000, 10, { unit: 'ms', inline: true })],
  halo: (p) => (p.method === 'onepole' ? Infinity : p.windowMs), local: true,
  eval({ signal: x }, p, ctx) {
    const g = ctx.grid(), dt = g.dt;
    if (p.method === 'onepole') {
      const y = onepole(x.v, p.windowMs / 2, dt);
      return { signal: mapGrid(ctx, { i0: x.i0, dt, v: y }, (v) => v) };
    }
    const rd = reader(x);
    let r, w;
    if (p.method === 'gaussian') {
      const sigma = p.windowMs / 4 / dt;
      r = Math.ceil(3 * sigma);
      w = Array.from({ length: 2 * r + 1 }, (_, j) => (sigma > 0 ? Math.exp(-((j - r) ** 2) / (2 * sigma * sigma)) : 1));
    } else {
      r = radius(p.windowMs, dt);
      w = p.method === 'savgol' && r >= 2 ? savgolW(r) : new Array(2 * r + 1).fill(1);
    }
    const sg = p.method === 'savgol' && r >= 2;
    return { signal: genSignal(ctx, (k) => {
      const i = g.i0 + k;
      if (rd(i) !== rd(i)) return NaN;
      let acc = 0, ws = 0, gap = false;
      for (let j = -r; j <= r; j++) { const v = rd(i + j); if (v === v) { acc += v * w[j + r]; ws += w[j + r]; } else gap = true; }
      if (sg && gap) { // a gap inside the window: fall back to the plain mean of what is there
        acc = 0; ws = 0;
        for (let j = -r; j <= r; j++) { const v = rd(i + j); if (v === v) { acc += v; ws++; } }
      }
      return sg && !gap ? acc : acc / ws;
    }) };
  },
});

export const slew = defineNode({
  ...unary(), type: 'sig.slew', title: 'Slew limit', group: G, icon: 'speed',
  aliases: ['rate limit', 'speed limit', 'max speed', 'slope'],
  help: 'Limits how fast the value may change (units per second), forward and then backward so it stays centered. Restarts after every gap.',
  params: [num('maxPerSec', 'Max change', 400, 0.1, 100000, 10, { unit: '/s', inline: true })],
  eval({ signal: x }, p, ctx) {
    const out = Float32Array.from(x.v), step = (p.maxPerSec * x.dt) / 1000;
    for (const [k0, k1] of finiteRuns(out)) { // Phosphor slewStep, both directions
      for (let k = k0 + 1; k < k1; k++) out[k] = Math.min(out[k - 1] + step, Math.max(out[k - 1] - step, out[k]));
      for (let k = k1 - 2; k >= k0; k--) out[k] = Math.min(out[k + 1] + step, Math.max(out[k + 1] - step, out[k]));
    }
    return { signal: mapGrid(ctx, { i0: x.i0, dt: x.dt, v: out }, (v) => v) };
  },
});

export const fillGaps = defineNode({
  ...unary(), type: 'sig.fillGaps', title: 'Fill gaps', group: G, icon: 'magnet',
  aliases: ['interpolate', 'bridge', 'dropouts', 'hold', 'carry', 'repair', 'nan'],
  help: 'Fills unknown (NaN) stretches no longer than Max gap: linear bridges them, hold keeps the last value. Longer gaps stay unknown.',
  params: [num('maxGapMs', 'Max gap', 500, 0, 60000, 10, { unit: 'ms', inline: true }), choice('mode', 'Mode', 'linear', ['linear', 'hold', 'none'])],
  halo: (p) => p.maxGapMs, local: true,
  eval({ signal: x }, p, ctx) {
    const g = ctx.grid(), rd = reader(x), m = Math.floor(p.maxGapMs / g.dt);
    return { signal: genSignal(ctx, (k) => {
      const i = g.i0 + k, v = rd(i);
      if (v === v || p.mode === 'none') return v;
      let L = -1, R = -1;
      for (let j = 1; j <= m; j++) if (rd(i - j) === rd(i - j)) { L = i - j; break; }
      if (L < 0) return NaN;
      for (let j = 1; i + j - L <= m + 1; j++) if (rd(i + j) === rd(i + j)) { R = i + j; break; }
      if (R < 0 || R - L - 1 > m) return NaN;
      return p.mode === 'hold' ? rd(L) : rd(L) + ((rd(R) - rd(L)) * (i - L)) / (R - L);
    }) };
  },
});

// ---------------------------------------------------------------- conversions

/** Extremes of a signal per finite run, parabolically refined: [{ at (float ms), value, kind }] plus run ends (kind 'end'). */
export function signalExtremes(x, prom, { ends = true } = {}) {
  const out = [], runs = finiteRuns(x.v);
  for (const [k0, k1] of runs) {
    if (ends) out.push({ at: (x.i0 + k0) * x.dt, value: x.v[k0], kind: 'end', run: k0 });
    for (const z of zigzag(x.v, k0, k1, prom)) {
      const r = refine(x.v, z.k);
      out.push({ at: (x.i0 + z.k + r.dk) * x.dt, value: r.value, kind: z.kind, run: k0 });
    }
    if (ends && k1 - 1 > k0) out.push({ at: (x.i0 + k1 - 1) * x.dt, value: x.v[k1 - 1], kind: 'end', run: k0 });
  }
  return out;
}

export const toScript = defineNode({
  type: 'sig.toScript', title: 'Signal → Script', group: G, icon: 'stroke',
  aliases: ['fit', 'extremes', 'convert', 'to script', 'actions', 'points'],
  help: 'Turns a signal into actions. Extremes: one action per turning point (sub-sample refined) plus the ends of known data; turns closer than Min gap are dropped in pairs. Resample: an action every N ms, then simplified. Gaps: break joins across them, hold keeps the last value until data returns, bridge joins gaps up to Max bridge and holds longer ones.',
  ins: [signal('signal', req)], outs: [script()],
  params: [choice('mode', 'Mode', 'extremes', ['extremes', 'resample']),
    num('minProminence', 'Min prominence', 3, 0, 100, 0.5, { inline: true }), num('minGapMs', 'Min gap', 60, 0, 2000, 5, { unit: 'ms' }),
    num('everyMs', 'Resample every', 100, 5, 10000, 5, { unit: 'ms' }), num('tolerance', 'Simplify tolerance', 1, 0, 50, 0.5),
    choice('gaps', 'Gaps', 'break', ['break', 'hold', 'bridge']), num('maxBridgeMs', 'Max bridge', 400, 0, 60000, 10, { unit: 'ms' })],
  eval({ signal: x }, p, ctx) {
    const runs = [];
    if (p.mode === 'resample') {
      for (const [k0, k1] of finiteRuns(x.v)) {
        const t0 = (x.i0 + k0) * x.dt, t1 = (x.i0 + k1 - 1) * x.dt, pts = [{ at: t0, pos: x.v[k0] }];
        for (let t = Math.ceil(t0 / p.everyMs) * p.everyMs; t < t1; t += p.everyMs) if (t > t0) pts.push({ at: t, pos: signalAt(x, t) });
        if (t1 > t0) pts.push({ at: t1, pos: x.v[k1 - 1] });
        runs.push(normalizeScript(pts));
      }
    } else {
      let cur = null, run = -1;
      for (const e of signalExtremes(x, p.minProminence)) {
        if (e.run !== run) { run = e.run; runs.push((cur = [])); }
        const last = cur[cur.length - 1];
        if (last && e.kind !== 'end' && last.kind !== 'end' && e.at - last.at < p.minGapMs) { cur.pop(); continue; }
        cur.push(e);
      }
      for (let r = 0; r < runs.length; r++) runs[r] = normalizeScript(runs[r].map((e) => ({ at: e.at, pos: e.value })));
    }
    const out = [];
    for (const r of runs) {
      if (!r.length) continue;
      const prev = out[out.length - 1];
      if (prev && (p.gaps === 'hold' || (p.gaps === 'bridge' && r[0].at - prev.at > p.maxBridgeMs))) {
        const at = r[0].at - x.dt;
        if (at > prev.at) out.push({ at, pos: prev.pos });
      }
      for (const a of r) if (!out.length || a.at > out[out.length - 1].at) out.push(a);
    }
    const s = normalizeScript(out);
    return { script: p.mode === 'resample' && p.tolerance > 0 ? simplify(s, null, { tolerance: p.tolerance }).script : s };
  },
});

