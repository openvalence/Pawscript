// shaft-fix.js -- the shaft as a rigid object over a run scene (lib/shaft.js shaftGeom's G), and the owner's corrections of it.
// steadyGeom: one width for the scene (the median of the confident frames) scaled only by the anchor's apparent size (the balls'
// spread, anchorScale), and the axis smoothed over STEADY.WIN frames weighted by the visible length, frames off the window's
// median by more than STEADY.OUT_DEG dropped, a frame whose visible stub is under STEADY.SHORT of the scene's median holding the last
// good direction. fixGeom: the owner's keyed corrections on the shot (derive.shaft.fix, interpolated by time; one key holds for the
// whole shot): a: the axis absolute (he snapped it), da: an offset from the tracked axis, bx / by: the base off the tracked root,
// w: the width, L: the full length; lengths in anchor units (frame heights at the anchor's median size in the scene) so they hold
// through a zoom. Pure; results kept per G and fix.

import { channelOf } from './runs.js';

export const STEADY = Object.freeze({ WIN: 4, OUT_DEG: 15, SHORT: 0.3, MIN_ANCHOR: 3 });
const fin = Number.isFinite;
const median = (a) => { const s = a.filter(fin).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** The anchor's apparent size through run scene k on G's frames: the balls' (else the sheath's) member points' RMS spread (square
 *  units) per frame, median-filtered, over its scene median -> {rel: Float64Array (1 = median size), size (median, frame heights:
 *  twice the RMS spread)} | null (no anchor group with points). */
export function anchorScale(run, k, name, T, aspect = 16 / 9) {
  const who = /^([a-z]+\d*)_/.exec(name || '')?.[1], groups = run?.scenes?.[k]?.groups || {}, fr = run?.frames;
  const id = who ? (groups[`sem_${who}_balls`] || groups[`sem_${who}_sheath`])?.id : null;
  if (id == null || !fr?.t?.length || !T?.length) return null;
  const raw = new Float64Array(T.length).fill(NaN);
  let j = 0;
  for (let i = 0; i < T.length; i++) {
    while (j + 1 < fr.t.length && Math.abs(fr.t[j + 1] - T[i]) <= Math.abs(fr.t[j] - T[i])) j++;
    if (Math.abs(fr.t[j] - T[i]) > 60) continue;
    const pts = (fr.ov[j]?.pts || []).filter((p) => p && p[5] === id && p[2] && fin(p[0]) && fin(p[1]));
    if (pts.length < STEADY.MIN_ANCHOR) continue;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    raw[i] = Math.sqrt(pts.reduce((s, p) => s + ((p[0] - cx) * aspect) ** 2 + (p[1] - cy) ** 2, 0) / pts.length);
  }
  const sm = Float64Array.from(raw, (_, i) => median(Array.from(raw.slice(Math.max(0, i - 5), i + 6))));
  const med = median(Array.from(sm));
  if (!(med > 0)) return null;
  return { rel: Float64Array.from(sm, (v) => (fin(v) ? v / med : 1)), size: 2 * med };
}

const steadyMemo = new WeakMap();
/** G with one width for the scene x the anchor's relative size, and a smoothed, outlier-free, held axis (see the head). anchor:
 *  anchorScale's | null. G's other fields unchanged. */
export function steadyGeom(G, anchor = null) {
  if (!G?.t?.length) return G;
  const memo = steadyMemo.get(G);
  if (memo && memo.anchor === anchor) return memo.out;
  const n = G.t.length, rel = anchor?.rel || null, ok = (i) => G.src?.[i] && fin(G.ang[i]);
  const w0 = median(Array.from({ length: n }, (_, i) => (ok(i) && fin(G.w[i]) ? G.w[i] / (rel ? rel[i] : 1) : NaN)));
  const w = Float64Array.from({ length: n }, (_, i) => (fin(w0) ? w0 * (rel ? rel[i] : 1) : G.w[i]));
  const Lmed = median(Array.from({ length: n }, (_, i) => (ok(i) ? G.L[i] : NaN)));
  const ang = Float64Array.from(G.ang);
  let last = NaN;
  for (let i = 0; i < n; i++) {
    const idx = [];
    for (let q = Math.max(0, i - STEADY.WIN); q <= Math.min(n - 1, i + STEADY.WIN); q++) if (ok(q) && fin(G.L[q]) && G.L[q] >= STEADY.SHORT * Lmed) idx.push(q);
    if (!idx.length) { if (fin(last)) ang[i] = last; continue; }
    const ref = G.ang[idx[0]], d = idx.map((q) => wrap(G.ang[q] - ref)), md = median(d);
    let sw = 0, sa = 0;
    idx.forEach((q, k) => { if (Math.abs(d[k] - md) <= (STEADY.OUT_DEG * Math.PI) / 180) { sw += G.L[q]; sa += G.L[q] * d[k]; } });
    ang[i] = sw > 0 ? ref + sa / sw : ref + md;
    last = ang[i];
  }
  const out = { ...G, w, ang, anchor };
  steadyMemo.set(G, { anchor, out });
  return out;
}

/** The correction at t from keyed fixes [{t, a?, da?, bx?, by?, w?, L?}]: each field interpolated linearly between the keys that set
 *  it, held past them -> {a?, da?, bx?, by?, w?, L?} (only the fields some key sets). */
export function fixAt(fix, t) {
  const keys = (Array.isArray(fix) ? fix : []).filter((k) => fin(k?.t)).sort((p, q) => p.t - q.t), out = {};
  for (const f of ['a', 'da', 'bx', 'by', 'w', 'L']) {
    const ks = keys.filter((k) => fin(k[f]));
    if (!ks.length) continue;
    let i = 0;
    while (i + 1 < ks.length && ks[i + 1].t <= t) i++;
    const A = ks[i], B = ks[i + 1];
    if (!B || t <= A.t) { out[f] = A[f]; continue; }
    const s = (t - A.t) / (B.t - A.t);
    out[f] = f === 'a' || f === 'da' ? A[f] + s * wrap(B[f] - A[f]) : A[f] + s * (B[f] - A[f]);
  }
  return out;
}
/** A fix list's identity for memo keys ('' = none). */
export const fixKey = (calib) => (Array.isArray(calib?.fix) && calib.fix.length ? JSON.stringify(calib.fix) : '');

const fixMemo = new WeakMap();
/** G with the owner's corrections applied frame by frame (fixAt on each frame's time): the axis (a absolute, else + da), the base (+
 *  bx / by x the anchor's relative size), the width (w x that size), and Lfull (frame heights, L x that size; absent without an L)
 *  -> G (itself without a fix). */
export function fixGeom(G, fix) {
  if (!G?.t?.length || !Array.isArray(fix) || !fix.length) return G;
  const key = JSON.stringify(fix);
  let m = fixMemo.get(G);
  if (!m) fixMemo.set(G, (m = new Map()));
  if (m.has(key)) return m.get(key);
  const n = G.t.length, rel = G.anchor?.rel || null, ang = Float64Array.from(G.ang), bx = Float64Array.from(G.bx), by = Float64Array.from(G.by), w = Float64Array.from(G.w);
  let Lfull = null;
  for (let i = 0; i < n; i++) {
    const f = fixAt(fix, G.t[i]), s = rel ? rel[i] : 1;
    if (fin(f.a)) ang[i] = f.a; else if (fin(f.da) && fin(ang[i])) ang[i] += f.da;
    if (fin(f.bx)) bx[i] += f.bx * s;
    if (fin(f.by)) by[i] += f.by * s;
    if (fin(f.w)) w[i] = f.w * s;
    if (fin(f.L)) (Lfull ||= new Float64Array(n).fill(NaN))[i] = f.L * s;
  }
  const out = { ...G, ang, bx, by, w, ...(Lfull ? { Lfull } : {}), fixed: true };
  m.set(key, out);
  return out;
}

/** The anchor's relative size at time t on G (1 without an anchor). */
export function relAt(G, t) {
  const rel = G?.anchor?.rel, T = G?.t;
  if (!rel || !T?.length) return 1;
  let i = 0;
  while (i + 1 < T.length && Math.abs(T[i + 1] - t) <= Math.abs(T[i] - t)) i++;
  return fin(rel[i]) ? rel[i] : 1;
}

/** The receiving parts a shaft's sway is read from, most specific first (the partner's). */
export const SWAY_FROM = ['anus', 'slit', 'taint', 'hips', 'torso'];
/** The receiver's sideways offset from the shaft's axis at t: the partner's receiving group (SWAY_FROM, its visible points at the frame
 *  nearest t, at least STEADY.MIN_ANCHOR) against the line base + s u (square units), in shaft widths, + = the axis' left normal
 *  (n = [-u_y, u_x]) -> {v, conf (0..1: points seen / 12)} | null. g: geomAt's {base, u, w}; run scene k. */
// the partner's receiving group id in run scene k for shaft name | null
function receiverOf(run, k, name) {
  const who = /^([a-z]+\d*)_/.exec(name || '')?.[1], groups = run?.scenes?.[k]?.groups || {};
  if (!who) return null;
  const others = [...new Set(Object.keys(groups).map((key) => /^sem_([a-z]+\d*)_/.exec(key)?.[1]).filter((w) => w && w !== who))];
  return SWAY_FROM.flatMap((p) => others.map((w) => groups[`sem_${w}_${p}`]?.id)).find((x) => x != null) ?? null;
}
function swayOn(pts0, id, g, aspect) {
  const pts = (pts0 || []).filter((p) => p && p[5] === id && p[2] && fin(p[0]) && fin(p[1]));
  if (pts.length < STEADY.MIN_ANCHOR) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const dx = (cx - g.base[0]) * aspect, dy = cy - g.base[1];
  return { v: (-g.u[1] * dx + g.u[0] * dy) / g.w, conf: Math.min(1, pts.length / 12) };
}
export function swayAt(run, k, name, g, t, aspect = 16 / 9) {
  const fr = run?.frames, id = receiverOf(run, k, name);
  if (id == null || !g?.u || !(g.w > 0) || !fr?.t?.length) return null;
  let lo = 0, hi = fr.t.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (fr.t[m] < t) lo = m + 1; else hi = m; }
  const j = lo > 0 && Math.abs(fr.t[lo - 1] - t) < Math.abs(fr.t[lo] - t) ? lo - 1 : lo;
  return Math.abs(fr.t[j] - t) > 60 ? null : swayOn(fr.ov[j]?.pts, id, g, aspect);
}

/** The sway as stored channels: SWAY_RANGE shaft widths either side map to 0 .. 1 (0.5 = on the axis, + along n toward 1). */
export const SWAY_RANGE = 1;
/** Shaft name's sway over every run scene that has it, against its corrected axis: geomOf(k) -> that scene's geometry (lib/shaft.js
 *  shaftGeom with the shot's corrections, fixGeom) | null. -> {sem_<name>_sway, sem_<name>_sway_conf} (runs.js channelOf: {t, v, ...};
 *  v 0..1 as SWAY_RANGE says, NaN where not read) | {} (no frames, no receiver). Pure: the caller stores them in run.channels. */
export function swayChannels(run, name, geomOf, aspect = 16 / 9) {
  const fr = run?.frames, scenes = run?.scenes?.length ? run.scenes : [null], V = [], C = [];
  if (!fr?.t?.length) return {};
  scenes.forEach((sc, k) => {
    const G = geomOf(k), id = receiverOf(run, k, name);
    if (!G?.t?.length || id == null) return;
    let j = 0;
    for (let i = 0; i < G.t.length; i++) {
      const t = G.t[i];
      if (sc && (t < sc.start_ms || t >= sc.end_ms)) continue;
      while (j + 1 < fr.t.length && Math.abs(fr.t[j + 1] - t) <= Math.abs(fr.t[j] - t)) j++;
      const g = fin(G.ang[i]) ? { base: [G.bx[i], G.by[i]], u: [Math.cos(G.ang[i]), Math.sin(G.ang[i])], w: G.w[i] } : null;
      const r = g && g.w > 0 && Math.abs(fr.t[j] - t) <= 60 ? swayOn(fr.ov[j]?.pts, id, g, aspect) : null;
      V.push([t, r ? Math.min(1, Math.max(0, 0.5 + r.v / (2 * SWAY_RANGE))) : null]); C.push([t, r ? r.conf : 0]);
    }
  });
  return V.length ? { [`sem_${name}_sway`]: channelOf(V), [`sem_${name}_sway_conf`]: channelOf(C) } : {};
}
