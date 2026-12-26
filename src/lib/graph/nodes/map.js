// Map nodes: 2D grids on the wires (type 'map', types.js), for the dataset painter's mask chains (heat -> a part's mask).
// Every operation is a pure function of its input maps and plain numeric params (no hidden state), so a finished chain
// can be flattened into fixed code (mask.js toRecipe). Sources read the painter's picture through ctx.read (mask.js
// makeMaskSources); they are registered only in createMaskCatalog, never in the script graph's catalog.
// test/graph-map.test.mjs.

import { defineNode as define, createRegistry } from '../model.js';
import { num, int, choice, text, req } from './util.js';
import { traceRings, fillRings, smoothRing, simplifyRing, convexHull, ringArea } from './contour.js';

const map = (name = 'map', extra = {}) => ({ name, type: 'map', ...extra });
const numberOut = (name) => ({ name, type: 'number' });
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** A new map w x h filled with `fill`; cell = picture px per heat patch cell. */
export function makeMap(w, h, fill = 0, cell = 1) {
  const v = new Float32Array(w * h);
  if (fill) v.fill(fill);
  return { w, h, v, cell };
}
const like = (m, v) => ({ w: m.w, h: m.h, v, cell: m.cell ?? 1 });
const isMapValue = (x) => !!x && typeof x === 'object' && Number.isInteger(x.w) && Number.isInteger(x.h) && x.v?.length === x.w * x.h;
/** A map at W x H: nearest for a binary map (it stays binary), bilinear (pixel centers) for a graded one. */
export function resampleTo(m, W, H) {
  if (m.w === W && m.h === H) return m;
  if (!isBinary(m)) return resize(m, W, H);
  const out = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) { const y = Math.min(m.h - 1, Math.floor(((Y + 0.5) * m.h) / H)); for (let X = 0; X < W; X++) out[Y * W + X] = m.v[y * m.w + Math.min(m.w - 1, Math.floor(((X + 0.5) * m.w) / W))]; }
  return { w: W, h: H, v: out, cell: (m.cell ?? 1) * (W / m.w) * (H / m.h) };
}
/** A node's map inputs on one grid: every coarser one resampled to the finest (resampleTo). */
export function alignMaps(ins) {
  let fine = null;
  for (const x of Object.values(ins)) if (isMapValue(x) && (!fine || x.w * x.h > fine.w * fine.h)) fine = x;
  if (!fine) return ins;
  const out = {};
  for (const [k, x] of Object.entries(ins)) out[k] = isMapValue(x) && (x.w !== fine.w || x.h !== fine.h) ? resampleTo(x, fine.w, fine.h) : x;
  return out;
}
// every map node with two map inputs or more aligns them first (the rule in README "Grids")
const defineNode = ({ ownGrids, ...def }) => define((def.ins || []).filter((p) => p.type === 'map').length > 1 && !ownGrids ? { ...def, eval: (ins, p, ctx) => def.eval(alignMaps(ins), p, ctx) } : def);

/** p-th percentile (0..100) of the cells, linear between ranks. */
function percentile(sorted, p) {
  const n = sorted.length;
  if (!n) return 0;
  const x = (Math.min(100, Math.max(0, p)) / 100) * (n - 1), k = Math.floor(x), f = x - k;
  return k + 1 < n ? sorted[k] + (sorted[k + 1] - sorted[k]) * f : sorted[k];
}

/** Whole-picture dynamic range: the low..high percentiles map to 0..1. A flat map has no range: returned clamped, unchanged. */
export function rangeMap(m, { low = 0, high = 100 } = {}) {
  const s = Float32Array.from(m.v).sort();
  const lo = percentile(s, Math.min(low, high)), hi = percentile(s, Math.max(low, high));
  const out = new Float32Array(m.v.length);
  if (!(hi > lo)) { for (let i = 0; i < out.length; i++) out[i] = clamp01(m.v[i]); return like(m, out); }
  const k = 1 / (hi - lo);
  for (let i = 0; i < out.length; i++) out[i] = clamp01((m.v[i] - lo) * k);
  return like(m, out);
}

/** Levels: below inLow 0, above inHigh 1, between a curve x^(1/gamma) (gamma > 1 lifts the middle). inHigh <= inLow: a step at inLow. */
export function levels(m, { inLow = 0, inHigh = 1, gamma = 1 } = {}) {
  const out = new Float32Array(m.v.length), g = 1 / Math.max(1e-3, gamma);
  for (let i = 0; i < out.length; i++) {
    const v = m.v[i];
    out[i] = inHigh > inLow ? Math.pow(clamp01((v - inLow) / (inHigh - inLow)), g) : v >= inLow ? 1 : 0;
  }
  return like(m, out);
}

/** v x gain + offset, clamped 0..1. */
export function gainMap(m, { gain = 1, offset = 0 } = {}) {
  const out = new Float32Array(m.v.length);
  for (let i = 0; i < out.length; i++) out[i] = clamp01(m.v[i] * gain + offset);
  return like(m, out);
}

// reflect-101 index (the border rule of OpenCV's blur and GaussianBlur)
const refl = (i, n) => { if (n === 1) return 0; while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i; return i; };
// keep the summation order (k from -r to r, in doubles): Today's rule must stay bit for bit the seeder's
function convolve(m, kernel) {
  const { w, h } = m, r = (kernel.length - 1) / 2, n = kernel.length, v = m.v, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      if (x >= r && x < w - r) { const o = row + x - r; for (let k = 0; k < n; k++) s += v[o + k] * kernel[k]; }
      else for (let k = -r; k <= r; k++) s += v[row + refl(x + k, w)] * kernel[k + r];
      tmp[row + x] = s;
    }
  }
  const acc = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    acc.fill(0);
    for (let k = -r; k <= r; k++) { const src = refl(y + k, h) * w, c = kernel[k + r]; for (let x = 0; x < w; x++) acc[x] += tmp[src + x] * c; }
    out.set(acc, y * w);
  }
  return out;
}
/** A normalized Gaussian kernel of sigma (half width round(4 sigma), as OpenCV picks for float images). */
export function gaussKernel(sigma) {
  const r = Math.max(1, Math.round(4 * sigma)), k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return k;
}
/** Box (radius r cells: a (2r+1) square) or Gaussian (sigma = radius) blur; mix blends it with the input (1 = all blur). */
export function smooth(m, { kind = 'box', radius = 1, mix = 1 } = {}) {
  if (!(radius > 0) || !(mix > 0) || !m.v.length) return like(m, Float32Array.from(m.v));
  const r = Math.max(1, Math.round(radius));
  const kernel = kind === 'gaussian' ? gaussKernel(radius) : new Float32Array(2 * r + 1).fill(1 / (2 * r + 1));
  const b = convolve(m, kernel), out = new Float32Array(b.length);
  for (let i = 0; i < out.length; i++) out[i] = clamp01(b[i] * mix + m.v[i] * (1 - mix));
  return like(m, out);
}

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/** Grows `on` (Uint8Array) 8-connected through cells where ok(i). */
function grow(w, h, on, ok) {
  const stack = [];
  for (let i = 0; i < on.length; i++) if (on[i]) stack.push(i);
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    for (const [dx, dy] of N8) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      if (!on[j] && ok(j)) { on[j] = 1; stack.push(j); }
    }
  }
  return on;
}
/** Binary map: on where v >= level; with low < level (hysteresis) the cells >= level seed, and grow 8-connected through cells >= low. */
export function threshold(m, { level = 0.5, low = 0.5 } = {}) {
  const on = new Uint8Array(m.v.length);
  for (let i = 0; i < on.length; i++) on[i] = m.v[i] >= level ? 1 : 0;
  if (low < level) grow(m.w, m.h, on, (j) => m.v[j] >= low);
  return like(m, Float32Array.from(on));
}

/** 8-connected regions of cells >= 0.5 -> [{cells: int[] (raster order), first}] in raster order of their first cell. */
export function components(m) {
  const { w, h, v } = m, lab = new Int32Array(w * h), out = [];
  for (let i = 0; i < v.length; i++) {
    if (v[i] < 0.5 || lab[i]) continue;
    const cells = [i], id = out.length + 1;
    lab[i] = id;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], x = c % w, y = (c - x) / w;
      for (const [dx, dy] of N8) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        if (v[j] >= 0.5 && !lab[j]) { lab[j] = id; cells.push(j); }
      }
    }
    out.push({ cells, first: i });
  }
  return out;
}
/** The islands of `mask` scored and ranked: [{cells, first, area (patch cells), peak, score}], best first; ties: raster order. */
export function rankIslands(mask, heat, { measure = 'peakArea', minArea = 0 } = {}) {
  const cell = mask.cell ?? 1, hv = heat && heat.v.length === mask.v.length ? heat.v : null;
  const list = [];
  for (const c of components(mask)) {
    const area = c.cells.length / cell;
    if (area < minArea) continue;
    let peak = hv ? -Infinity : 1;
    if (hv) for (const i of c.cells) if (hv[i] > peak) peak = hv[i];
    const score = measure === 'area' ? area : measure === 'peak' ? peak : peak * Math.sqrt(area);
    list.push({ ...c, area, peak, score });
  }
  return list.sort((a, b) => b.score - a.score || a.first - b.first);
}
/** Keeps the `keep` best islands (0 = all) of at least minArea patch cells, ranked by `measure` on `heat` (or the mask itself). */
export function islands(mask, heat, { keep = 2, measure = 'peakArea', minArea = 1 } = {}) {
  const ranked = rankIslands(mask, heat, { measure, minArea }), out = new Float32Array(mask.v.length);
  for (const c of keep > 0 ? ranked.slice(0, keep) : ranked) for (const i of c.cells) out[i] = 1;
  return like(mask, out);
}

/** Binary erode ('shrink') or dilate ('grow') by `cells` (a square of 2 cells + 1): min / max over the window, clipped at the edge. */
export function morph(m, { op = 'shrink', cells = 1 } = {}) {
  const r = Math.max(0, Math.round(cells)), { w, h } = m, bin = Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0));
  if (!r) return like(m, bin);
  // the window's on count, slid along each row then each column: grow is any on, shrink all on (the window clipped at the edge)
  const grow = op === 'grow', tmp = new Float32Array(w * h), out = new Float32Array(w * h), col = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let n = 0;
    for (let k = 0; k <= Math.min(w - 1, r); k++) n += bin[row + k];
    for (let x = 0; x < w; x++) {
      const len = Math.min(w - 1, x + r) - Math.max(0, x - r) + 1;
      tmp[row + x] = grow ? (n > 0 ? 1 : 0) : n === len ? 1 : 0;
      if (x + r + 1 < w) n += bin[row + x + r + 1];
      if (x - r >= 0) n -= bin[row + x - r];
    }
  }
  for (let k = 0; k <= Math.min(h - 1, r); k++) for (let x = 0; x < w; x++) col[x] += tmp[k * w + x];
  for (let y = 0; y < h; y++) {
    const len = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1, add = y + r + 1 < h ? (y + r + 1) * w : -1, sub = y - r >= 0 ? (y - r) * w : -1;
    for (let x = 0; x < w; x++) {
      out[y * w + x] = grow ? (col[x] > 0 ? 1 : 0) : col[x] === len ? 1 : 0;
      if (add >= 0) col[x] += tmp[add + x];
      if (sub >= 0) col[x] -= tmp[sub + x];
    }
  }
  return like(m, out);
}

/** Off cells no 4-connected path of off cells joins to the border become on. */
export function fillHoles(m) {
  const { w, h } = m, out = Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0)), seen = new Uint8Array(w * h), stack = [];
  const push = (i) => { if (!seen[i] && !out[i]) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  for (let i = 0; i < out.length; i++) if (!seen[i]) out[i] = 1;
  return like(m, out);
}

/** Bilinear resample to W x H (pixel centers aligned, edges clamped); cell scales with the area. */
export function resize(m, W, H) {
  const out = new Float32Array(W * H), { w, h, v } = m;
  if (w && h) {
    for (let Y = 0; Y < H; Y++) {
      const y = Math.min(h - 1, Math.max(0, ((Y + 0.5) * h) / H - 0.5)), y0 = Math.floor(y), y1 = Math.min(h - 1, y0 + 1), fy = y - y0;
      for (let X = 0; X < W; X++) {
        const x = Math.min(w - 1, Math.max(0, ((X + 0.5) * w) / W - 0.5)), x0 = Math.floor(x), x1 = Math.min(w - 1, x0 + 1), fx = x - x0;
        const a = v[y0 * w + x0], b = v[y0 * w + x1], c = v[y1 * w + x0], d = v[y1 * w + x1];
        out[Y * W + X] = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
      }
    }
  }
  return { w: W, h: H, v: out, cell: (m.cell ?? 1) * (w && h ? (W / w) * (H / h) : 1) };
}

export const COMBINE_OPS = ['min', 'max', 'multiply', 'subtract', 'inside'];
/** Two maps cell by cell (b resized to a's size when they differ): min, max, multiply, subtract (a - amount x b), inside (a where b is on). */
export function combine(a, b, { op = 'min', amount = 1 } = {}) {
  const B = b.w === a.w && b.h === a.h ? b : resize(b, a.w, a.h), out = new Float32Array(a.v.length);
  for (let i = 0; i < out.length; i++) {
    const x = a.v[i], y = B.v[i];
    out[i] = op === 'max' ? Math.max(x, y) : op === 'multiply' ? x * y : op === 'subtract' ? clamp01(x - amount * y) : op === 'inside' ? (y >= 0.5 ? x : 0) : Math.min(x, y);
  }
  return like(a, out);
}

/** To size {w, h} with smooth edges: bilinear, then a Gaussian of `soft` x a source cell (skipped under 0.3 px), clamped 0..1. */
export function upscale(m, size, { soft = 0.4 } = {}) {
  const up = resize(m, size.w, size.h), sg = soft * Math.min(size.w / Math.max(1, m.w), size.h / Math.max(1, m.h));
  const v = sg > 0.3 ? convolve(up, gaussKernel(sg)) : up.v;
  for (let i = 0; i < v.length; i++) v[i] = clamp01(v[i]);
  return { ...up, v };
}

// ---------------------------------------------------------------- the edge as a shape (contour.js): traced, worked on, filled back
/** Every island's outline and holes smoothed as closed curves (radius px, area kept, corners kept 0..1), filled back. */
export function smoothEdge(m, { radius = 2, keepArea = 'on', corners = 0 } = {}) {
  const rings = traceRings(m).map((r) => smoothRing(r, { radius, keepArea: keepArea !== 'off', corners }));
  return fillRings(rings, m.w, m.h, m.cell ?? 1);
}
/** Every outline and hole reduced to fewer points at `tolerance` px (Douglas-Peucker), filled back. */
export function simplifyEdge(m, { tolerance = 1 } = {}) {
  return fillRings(traceRings(m).map((r) => simplifyRing(r, tolerance)), m.w, m.h, m.cell ?? 1);
}
/** Close (grow then shrink: gaps and notches under 2 x cells bridged) or open (shrink then grow: specks and spurs gone). */
export function closeOpen(m, { mode = 'close', cells = 2 } = {}) {
  const [a, b] = mode === 'open' ? ['shrink', 'grow'] : ['grow', 'shrink'];
  return morph(morph(m, { op: a, cells }), { op: b, cells });
}
/**
 * The shrink-wrapped outline per island: tightness 0 is its convex hull, 1 its own outline, between a closing whose reach grows as
 * tightness falls (notches narrower than about twice the reach bridged, wider ones kept); holes kept or filled. Islands never merge.
 */
export function wrap(m, { tightness = 0.5, holes = 'keep' } = {}) {
  const { w, h } = m, out = new Float32Array(w * h);
  for (const c of components(m)) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const i of c.cells) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const reach = tightness >= 1 ? 0 : Math.round(((1 - tightness) ** 2) * Math.sqrt(c.cells.length / Math.PI));
    const pad = reach + 1, cw = x1 - x0 + 1 + 2 * pad, ch = y1 - y0 + 1 + 2 * pad, isl = new Float32Array(cw * ch);
    for (const i of c.cells) { const x = i % w, y = (i - x) / w; isl[(y - y0 + pad) * cw + (x - x0 + pad)] = 1; }
    let r = { w: cw, h: ch, v: isl };
    if (tightness <= 0) {
      const outer = traceRings(r).reduce((a, b) => (Math.abs(ringArea(b)) > Math.abs(ringArea(a ?? [])) ? b : a), null);
      r = fillRings([convexHull(outer)], cw, ch);
    } else if (reach > 0) {
      const closed = closeOpen(r, { mode: 'close', cells: reach });
      r = { w: cw, h: ch, v: closed.v.map((x, i) => (x || isl[i] ? 1 : 0)) };
    }
    if (holes === 'fill') r = fillHoles(r);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const X = x + x0 - pad, Y = y + y0 - pad;
      if (r.v[y * cw + x] >= 0.5 && X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1;
    }
  }
  return { w, h, v: out, cell: m.cell ?? 1 };
}

// ---------------------------------------------------------------- occlusion
const binary = (m) => Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0));
const centroid = (cells, w) => { let sx = 0, sy = 0; for (const i of cells) { sx += i % w; sy += (i - (i % w)) / w; } return [sx / cells.length, sy / cells.length]; };

/**
 * Occlusion by a part in front: islands of `self` (this part, binary) that touch the same island of `front` (within `gap` cells)
 * from opposite sides of it (the line between their contact centers crosses it) are joined across it, and holes of `self`
 * that `front` covers are filled. -> {map: self (report) or self with the hidden cells (add), occluded: the hidden cells}.
 * The joined region is front (grown by gap) inside the bounding box of the joined islands.
 */
export function bridge(self, front, { gap = 2, add = 'report' } = {}) {
  const { w, h } = self, F2 = front.w === w && front.h === h ? front : resize(front, w, h);
  const me = binary(self), hidden = new Float32Array(w * h);
  const fd = morph({ w, h, v: binary(F2) }, { op: 'grow', cells: gap }).v;
  const mine = components({ w, h, v: me }), owner = new Int32Array(w * h).fill(-1);
  mine.forEach((c, k) => { for (const i of c.cells) owner[i] = k; });
  for (const fi of components({ w, h, v: binary(F2) })) {
    const zone = morph({ w, h, v: (() => { const z = new Float32Array(w * h); for (const i of fi.cells) z[i] = 1; return z; })() }, { op: 'grow', cells: gap }).v;
    const touch = new Map();   // island k -> its cells in the zone
    for (let i = 0; i < zone.length; i++) if (zone[i] && owner[i] >= 0) { const k = owner[i]; if (!touch.has(k)) touch.set(k, []); touch.get(k).push(i); }
    if (touch.size < 2) continue;
    // opposite sides: the segment between the two islands' contact centers crosses the front island itself
    const fset = new Set(fi.cells), at = new Map([...touch].map(([k, c]) => [k, centroid(c, w)])), ks = [...touch.keys()], join = new Set();
    const crosses = ([ax, ay], [bx, by]) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) + 1; for (let t = 0; t <= n; t++) { const x = Math.round(ax + ((bx - ax) * t) / n), y = Math.round(ay + ((by - ay) * t) / n); if (fset.has(y * w + x)) return true; } return false; };
    for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) if (crosses(at.get(ks[a]), at.get(ks[b]))) { join.add(ks[a]); join.add(ks[b]); }
    if (!join.size) continue;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const k of join) for (const i of mine[k].cells) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if (zone[i] && !me[i]) hidden[i] = 1; }
  }
  // holes of self that front (grown by gap) covers whole
  const filled = fillHoles({ w, h, v: me }).v, holeMap = new Float32Array(w * h);
  for (let i = 0; i < me.length; i++) holeMap[i] = filled[i] && !me[i] ? 1 : 0;
  for (const c of components({ w, h, v: holeMap })) if (c.cells.every((i) => fd[i])) for (const i of c.cells) hidden[i] = 1;
  const cell = self.cell ?? 1, out = add === 'add' ? Float32Array.from(me, (x, i) => (x || hidden[i] ? 1 : 0)) : me;
  return { map: { w, h, v: out, cell }, occluded: { w, h, v: hidden, cell } };
}

/** Per island of `self`, the share of its boundary cells (on, with an off 4-neighbor or on the border) within `gap` cells of `front`.
 *  -> {map: each island's cells carry its share, top: the largest share (0 with no island)}. */
export function behind(self, front, { gap = 1 } = {}) {
  const { w, h } = self, F2 = front.w === w && front.h === h ? front : resize(front, w, h);
  const me = binary(self), fd = morph({ w, h, v: binary(F2) }, { op: 'grow', cells: gap }).v, out = new Float32Array(w * h);
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && me[y * w + x];
  let top = 0;
  for (const c of components({ w, h, v: me })) {
    let n = 0, t = 0;
    for (const i of c.cells) { const x = i % w, y = (i - x) / w; if (on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1)) continue; n++; if (fd[i]) t++; }
    const s = n ? t / n : 0;
    for (const i of c.cells) out[i] = s;
    if (s > top) top = s;
  }
  return { map: { w, h, v: out, cell: self.cell ?? 1 }, top };
}

// ---------------------------------------------------------------- parts over each other: exclusive, avoid
/** A per-cell maximum over `r` cells (a square window, clipped at the edge): a graded map grown. */
export function maxFilter(m, r) {
  if (!(r > 0)) return m;
  const { w, h, v } = m, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) s = Math.max(s, v[y * w + k]); tmp[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) s = Math.max(s, tmp[k * w + x]); out[y * w + x] = s; }
  return like(m, out);
}
/** Is a map binary (every cell 0 or 1)? */
export const isBinary = (m) => m.v.every((x) => x === 0 || x === 1);
export const EXCL_MODES = ['strongest', 'priority', 'score'];
/**
 * Maps (an array; null for an input not wired) where every cell belongs to at most one of them, pairs allowed(i, j) left alone.
 * strongest: the higher value wins (ties: the earlier input); priority: the earlier input wins wherever it is on; score: the island
 * with the higher peak wins the whole contested area (ties: the earlier input), an island left with less than `keep` of itself is
 * dropped (tidy's rule for unrelated parts). margin (cells): a cell within it of another map's on area is contested too, so two
 * parts never share a ragged border. On graded maps a cell is on above 0, on binary maps at 1.
 */
export function exclusive(maps, { mode = 'strongest', keep = 0.4, margin = 0, allowed = () => false } = {}) {
  const live = maps.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
  if (!live.length) return maps.map(() => null);
  const { w, h } = maps[live[0]], n = w * h;
  const M = maps.map((m) => (m ? (m.w === w && m.h === h ? m : resize(m, w, h)) : null));
  const out = M.map((m) => (m ? Float32Array.from(m.v) : null));
  const reach = M.map((m) => (m ? maxFilter(m, Math.round(margin)).v : null));   // a map's values grown by the margin
  const rivals = (i, j) => i !== j && M[j] && !allowed(i, j);
  if (mode === 'score') {
    const isl = [];
    for (const i of live) for (const c of components({ w, h, v: M[i].v.map((x) => (x > 0 ? 1 : 0)) })) { let pk = 0; for (const k of c.cells) pk = Math.max(pk, M[i].v[k]); isl.push({ i, cells: c.cells, pk }); }
    isl.sort((a, b) => b.pk - a.pk || a.i - b.i);
    const owned = M.map(() => new Uint8Array(n));
    for (const I of isl) {
      const taken = new Uint8Array(n);
      for (const j of live) {
        if (!rivals(I.i, j)) continue;
        const grown = margin > 0 ? morph({ w, h, v: Float32Array.from(owned[j]) }, { op: 'grow', cells: Math.round(margin) }).v : owned[j];
        for (const k of I.cells) if (grown[k]) taken[k] = 1;
      }
      const left = I.cells.filter((k) => !taken[k]);
      if (left.length < keep * I.cells.length) { for (const k of I.cells) out[I.i][k] = 0; continue; }
      for (const k of I.cells) { if (taken[k]) out[I.i][k] = 0; else owned[I.i][k] = 1; }
    }
  } else {
    for (let k = 0; k < n; k++) for (const i of live) {
      if (!(M[i].v[k] > 0)) continue;
      for (const j of live) {
        if (!rivals(i, j) || !(reach[j][k] > 0)) continue;
        const loses = mode === 'priority' ? j < i : reach[j][k] > M[i].v[k] || (reach[j][k] === M[i].v[k] && j < i);
        if (loses) { out[i][k] = 0; break; }
      }
    }
  }
  return M.map((m, i) => (m ? like(m, out[i]) : null));
}
/**
 * This minus the others: their per-cell maximum grown by `grow` cells, taken away hard (on at 0.5: gone) or soft (x (1 - other));
 * where This is stronger than the others by at least `keepBy` it stays. -> {map, removed: the share of This taken away}.
 */
export function avoid(self, others, { grow = 1, edge = 'hard', keepBy = 0.3 } = {}) {
  const { w, h } = self, O = new Float32Array(w * h);
  for (const o of others) { if (!o) continue; const R = o.w === w && o.h === h ? o : resize(o, w, h); for (let k = 0; k < O.length; k++) if (R.v[k] > O[k]) O[k] = R.v[k]; }
  const G = maxFilter({ w, h, v: O }, Math.round(grow)).v, out = new Float32Array(w * h);
  let before = 0, after = 0;
  for (let k = 0; k < out.length; k++) {
    const s = self.v[k], o = G[k];
    out[k] = s - o >= keepBy ? s : edge === 'soft' ? s * (1 - o) : o >= 0.5 ? 0 : s;
    before += s; after += out[k];
  }
  return { map: like(self, out), removed: before > 0 ? (before - after) / before : 0 };
}

// ---------------------------------------------------------------- seeds: an island's middle, its mass, its guaranteed center
/** Exact Euclidean distance (cells) from every cell to the nearest cell where on(i) is false (Felzenszwalb's separable transform);
 *  outside the map counts as off (borderOff false: as on). -> Float32Array. */
export function distanceIn(w, h, on, borderOff = true) {
  const INF = 1e20, f = new Float64Array(Math.max(w, h) + 2), d = new Float64Array(Math.max(w, h) + 2), v = new Int32Array(Math.max(w, h) + 2), z = new Float64Array(Math.max(w, h) + 3);
  const g = new Float64Array(w * h);
  const pass = (n, get, set) => {
    // 1D squared distance with the borders off: pad one off cell on each side
    const pad = borderOff ? 0 : INF;
    f[0] = pad; for (let i = 0; i < n; i++) f[i + 1] = get(i); f[n + 1] = pad;
    const N = n + 2;
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < N; q++) {
      let s;
      while ((s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= z[k]) k--;
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < N; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
    for (let i = 0; i < n; i++) set(i, d[i + 1]);
  };
  for (let x = 0; x < w; x++) pass(h, (y) => (on(y * w + x) ? INF : 0), (y, val) => { g[y * w + x] = val; });
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) pass(w, (x) => g[y * w + x], (x, val) => { out[y * w + x] = Math.sqrt(val); });
  return out;
}
/** Per island, its inner part by its own size: cells at least depth x the island's largest inscribed radius (and `min` cells) from
 *  its edge; an island never empties (its deepest cell stays). -> a binary map. */
export function core(m, { depth = 0.5, min = 0 } = {}) {
  const { w, h } = m, on = (i) => m.v[i] >= 0.5, D = distanceIn(w, h, on), out = new Float32Array(w * h);
  for (const c of components(m)) {
    let R = 0, deep = c.cells[0];
    for (const i of c.cells) if (D[i] > R) { R = D[i]; deep = i; }
    const need = Math.max(depth * R, min);
    let any = false;
    for (const i of c.cells) if (D[i] >= need - 1e-6) { out[i] = 1; any = true; }
    if (!any) out[deep] = 1;
  }
  return like(m, out);
}
/** An island's equivalent radius (cells): the radius of a disc of its area. */
export const eqRadius = (cells) => Math.sqrt(cells.length / Math.PI);
/**
 * Up to n points spread over an island's whole extent: the deepest cell first (its distance to the edge), then each the cell farthest
 * from the chosen ones weighted by its depth (a medial-axis-like spread along an elongated part); fewer when the island cannot keep
 * them `spacing` cells apart. -> [[x, y] cell coordinates].
 */
export function spreadByDepth(m, cells, n, { spacing = 2 } = {}) {
  if (!cells.length || n < 1) return [];
  const { w } = m, set = new Uint8Array(m.v.length);
  for (const i of cells) set[i] = 1;
  const D = distanceIn(w, m.h, (i) => !!set[i]), xy = (i) => [i % w, (i - (i % w)) / w];
  const deepest = (cs) => cs.reduce((a, i) => (D[i] > D[a] ? i : a), cs[0]);
  // a joined hotspot: the deepest cell of every patch first (largest patches first), then the spread goes on
  const patches = patchesOf(m, cells).sort((a, b) => b.length - a.length);
  const out = patches.length > 1 ? patches.slice(0, n).map(deepest) : [deepest(cells)], md = new Float64Array(cells.length).fill(Infinity);
  for (const p of out.slice(0, -1)) { const [px, py] = xy(p); cells.forEach((i, k) => { md[k] = Math.min(md[k], Math.hypot((i % w) - px, (i - (i % w)) / w - py)); }); }
  while (out.length < n) {
    const [lx, ly] = xy(out[out.length - 1]);
    let best = -1, bs = -1, bd = 0;
    cells.forEach((i, k) => {
      const [x, y] = xy(i);
      md[k] = Math.min(md[k], Math.hypot(x - lx, y - ly));
      const s = md[k] * Math.sqrt(D[i]);
      if (s > bs) { bs = s; best = i; bd = md[k]; }
    });
    if (best < 0 || bd < spacing) break;
    out.push(best);
  }
  return out.map(xy);
}
/** The island cells' weights: a graded map's own values, a binary one's 1, or a Weight map's. */
const weightsOf = (m, weight, cells) => cells.map((i) => (weight ? Math.max(0, weight.v[i]) : m.v[i] >= 1 || isBinary(m) ? 1 : Math.max(0, m.v[i])));
/** Weighted median of values. */
const wmedian = (vals, ws) => { const o = vals.map((v, i) => [v, ws[i]]).sort((a, b) => a[0] - b[0]), tot = ws.reduce((a, b) => a + b, 0); let s = 0; for (const [v, w] of o) { s += w; if (s >= tot / 2) return v; } return o.length ? o[o.length - 1][0] : 0; };
/**
 * Per island (or all as one), a clean blob at its center of mass (the weighted mean, or median when robust): an ellipse of its second
 * moments (or a circle of the same area) scaled by size, at least floor cells across; clipped to the island; a center that falls
 * outside it (a crescent) moved to its deepest cell nearest to it. -> {map, info: the largest island's {cx, cy (shares), mass (cells),
 * angle (degrees), elongation, moved, robustDiffers}}.
 */
export function mass(m, weight = null, { shape = 'ellipse', size = 0.5, floor = 1, clip = 'on', inside = 'on', robust = 'mean', per = 'island' } = {}) {
  const { w, h } = m, W = weight && (weight.w === w && weight.h === h ? weight : resize(weight, w, h)), out = new Float32Array(w * h);
  const comps = components(m), groups = per === 'all' ? (comps.length ? [comps.flatMap((c) => c.cells)] : []) : comps.map((c) => c.cells);
  let best = null;
  for (const cells of groups) {
    const ws = weightsOf(m, W, cells), xs = cells.map((i) => i % w), ys = cells.map((i) => (i - (i % w)) / w), tot = ws.reduce((a, b) => a + b, 0) || cells.length;
    const wv = tot === cells.length && !ws.some((x) => x) ? cells.map(() => 1) : ws;
    let mx = 0, my = 0;
    cells.forEach((_, k) => { mx += xs[k] * wv[k]; my += ys[k] * wv[k]; });
    mx /= tot; my /= tot;
    const medx = wmedian(xs, wv), medy = wmedian(ys, wv), robustDiffers = Math.hypot(medx - mx, medy - my) > 1;
    let cx = robust === 'median' ? medx : mx, cy = robust === 'median' ? medy : my;
    let sxx = 0, syy = 0, sxy = 0;
    cells.forEach((_, k) => { const dx = xs[k] - mx, dy = ys[k] - my; sxx += dx * dx * wv[k]; syy += dy * dy * wv[k]; sxy += dx * dy * wv[k]; });
    sxx /= tot; syy /= tot; sxy /= tot;
    const tr = sxx + syy, det = sxx * syy - sxy * sxy, d = Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l1 = tr / 2 + d, l2 = Math.max(0, tr / 2 - d);
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), set = new Uint8Array(w * h);
    for (const i of cells) set[i] = 1;
    let moved = false;
    if (inside === 'on' && !set[Math.round(cy) * w + Math.round(cx)]) {   // a crescent: its deepest cell nearest to the center
      const D = distanceIn(w, h, (i) => !!set[i]);
      let R = 0; for (const i of cells) if (D[i] > R) R = D[i];
      let bi = cells[0], bd = Infinity;
      for (const i of cells) { if (D[i] < R * 0.5) continue; const dd = Math.hypot((i % w) - cx, (i - (i % w)) / w - cy); if (dd < bd) { bd = dd; bi = i; } }
      cx = bi % w; cy = (bi - cx) / w; moved = true;
    }
    let a = 2 * Math.sqrt(l1), b = 2 * Math.sqrt(l2);
    if (shape === 'circle') a = b = Math.sqrt(a * b) || Math.sqrt(cells.length / Math.PI);
    a = Math.max(floor / 2, a * size); b = Math.max(floor / 2, b * size);
    const c = Math.cos(ang), s = Math.sin(ang), R = Math.ceil(Math.max(a, b)) + 1;
    let any = false;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++) {
      const dx = x - cx, dy = y - cy, u = (dx * c + dy * s) / a, v = (-dx * s + dy * c) / b;
      if (u * u + v * v <= 1 && (clip !== 'on' || set[y * w + x])) { out[y * w + x] = 1; any = true; }
    }
    const ci = Math.round(cy) * w + Math.round(cx);
    if (!any) out[set[ci] || clip !== 'on' ? ci : cells[0]] = 1;
    if (!best || tot > best.mass) best = { cx: (cx + 0.5) / w, cy: (cy + 0.5) / h, mass: tot, angle: (ang * 180) / Math.PI, elongation: b > 0 ? a / b : 1, moved, robustDiffers };
  }
  return { map: like(m, out), info: best || { cx: 0, cy: 0, mass: 0, angle: 0, elongation: 1, moved: false, robustDiffers: false } };
}
/**
 * Per island, the biggest clean blob that provably fits inside: at its guaranteed center (the deepest cell: the distance transform's
 * peak, keep-out cells counted as outside; ties toward the weighted center), a circle of size x that depth, or a capsule (the circle
 * swept along the ridge while it stays deeper than 0.7 of the peak: a long part's spine). Never empty (the center cell), always inside
 * the island and off keep-out. -> {map, info: the largest island's {cx, cy, radius (cells), confidence (radius / equivalent radius)}}.
 */
export function inscribed(m, { shape = 'circle', size = 0.8, keepOut = null, weight = null } = {}) {
  const { w, h } = m, K = keepOut && (keepOut.w === w && keepOut.h === h ? keepOut : resize(keepOut, w, h)), Wt = weight && (weight.w === w && weight.h === h ? weight : resize(weight, w, h));
  const out = new Float32Array(w * h);
  let best = null;
  for (const whole of components(m)) {
    const parts = patchesOf(m, whole.cells), many = parts.length > 1, centers = [];
    for (const cells of many ? parts : [whole.cells]) {
    const c = { cells };
    const set = new Uint8Array(w * h);
    for (const i of c.cells) if (!(K && K.v[i] >= 0.5)) set[i] = 1;
    const free = c.cells.filter((i) => set[i]);
    if (!free.length) continue;
    const D = distanceIn(w, h, (i) => !!set[i]);
    let R = 0;
    for (const i of free) if (D[i] > R) R = D[i];
    const ws = weightsOf(m, Wt, free), tot = ws.reduce((a, b) => a + b, 0) || 1;
    let mx = 0, my = 0;
    free.forEach((i, k) => { mx += (i % w) * ws[k]; my += ((i - (i % w)) / w) * ws[k]; });
    mx /= tot; my /= tot;
    let ci = -1, cd = Infinity;
    for (const i of free) if (D[i] >= R - 1e-6) { const dd = Math.hypot((i % w) - mx, (i - (i % w)) / w - my); if (dd < cd) { cd = dd; ci = i; } }
    const cx = ci % w, cy = (ci - cx) / w, r = Math.max(0, size * (R - 0.5));
    if (shape === 'capsule') {
      const ridge = new Uint8Array(w * h);
      for (const i of free) if (D[i] >= 0.7 * R) ridge[i] = 1;
      const toRidge = distanceIn(w, h, (i) => !ridge[i]), rr = Math.max(0, size * (0.7 * R - 0.5));
      for (const i of free) if (ridge[i] || toRidge[i] <= rr + 1e-6) out[i] = 1;
    } else {
      for (const i of free) if (Math.hypot((i % w) - cx, (i - (i % w)) / w - cy) <= r + 1e-6) out[i] = 1;
    }
    out[ci] = 1; centers.push(ci);
    const eq = eqRadius(c.cells);
    if (!best || R > best.R) best = { R, cx: (cx + 0.5) / w, cy: (cy + 0.5) / h, radius: R - 0.5, confidence: eq > 0 ? Math.min(1, (R - 0.5) / eq) : 0 };
    }
    // the patches' blobs stay one island: each center joined to the nearest one already joined (a spanning tree of lines)
    for (let k = 1; k < centers.length; k++) {
      const c = centers[k], cx = c % w, cy = (c - cx) / w;
      const to = centers.slice(0, k).reduce((a, d) => (Math.hypot((d % w) - cx, (d - (d % w)) / w - cy) < Math.hypot((a % w) - cx, (a - (a % w)) / w - cy) ? d : a));
      for (const i of lineCells(w, c, to)) if (!out[i]) out[i] = PATCH_JOIN;
    }
  }
  return { map: like(m, out), info: best ? { cx: best.cx, cy: best.cy, radius: Math.max(0, best.radius), confidence: best.confidence } : { cx: 0, cy: 0, radius: 0, confidence: 0 } };
}
/** A median filter of radius r cells (a (2r+1) square, clipped at the edge): a binary map by majority vote over an integral image,
 *  a graded one by sorting each window. Removes specks and pinholes, keeps edges and corners (a blur rounds them). */
export function median(m, { radius = 1 } = {}) {
  const r = Math.max(1, Math.round(radius)), { w, h, v } = m, out = new Float32Array(w * h);
  if (isBinary(m)) {
    const S = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) S[(y + 1) * (w + 1) + x + 1] = v[y * w + x] + S[y * (w + 1) + x + 1] + S[(y + 1) * (w + 1) + x] - S[y * (w + 1) + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r) + 1, y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r) + 1;
      const n = (x1 - x0) * (y1 - y0), on = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      out[y * w + x] = on * 2 > n ? 1 : on * 2 === n ? v[y * w + x] : 0;
    }
    return like(m, out);
  }
  const buf = new Float32Array((2 * r + 1) ** 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) buf[n++] = v[yy * w + xx];
    const s = buf.subarray(0, n).sort();
    out[y * w + x] = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  return like(m, out);
}
/** The share of a map's total heat inside a region (a binary map at its size). */
export function heatShare(m, region) {
  let tot = 0, ins = 0;
  for (let i = 0; i < m.v.length; i++) { const x = Math.max(0, m.v[i]); tot += x; if (region.v[i] >= 0.5) ins += x; }
  return tot > 0 ? ins / tot : 0;
}
/**
 * Even: heat divided by its own local envelope (the maximum within radius cells, blurred), so weak but real stretches of a region
 * come up to its hot patches; at floor x the map's peak or under, the gain is 1 (an empty background is never lifted), full from twice
 * that; amount blends.
 */
export function evenHeat(m, { radius = 3, floor = 0.15, amount = 1 } = {}) {
  let peak = 0;
  for (const x of m.v) if (x > peak) peak = x;
  if (!(peak > 0) || !(amount > 0)) return like(m, Float32Array.from(m.v));
  const r = Math.max(1, Math.round(radius)), mx = maxFilter(m, r), env = convolve(mx, gaussKernel(Math.max(0.5, r / 2)));
  const fl = Math.max(1e-6, floor * peak), out = new Float32Array(m.v.length);
  for (let i = 0; i < out.length; i++) {
    const e = Math.max(env[i], 0), t = Math.min(1, Math.max(0, (e - fl) / fl)), g = e > fl ? 1 + (peak / e - 1) * t * t * (3 - 2 * t) : 1;   // full gain from 2 x floor
    const x = Math.min(peak, m.v[i] * g);
    out[i] = m.v[i] + (x - m.v[i]) * amount;
  }
  return like(m, out);
}
// a hotspot's own cells (its patches) are 1, the cells joining its patches PATCH_JOIN: still on (one island), but not a patch
export const PATCH_JOIN = 0.6;
/** Cells on a straight line between two cells (8-connected). */
function lineCells(w, a, b) {
  const ax = a % w, ay = (a - ax) / w, bx = b % w, by = (b - bx) / w, n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)), out = [];
  for (let k = 0; k <= n; k++) { const t = n ? k / n : 0; out.push(Math.round(ay + (by - ay) * t) * w + Math.round(ax + (bx - ax) * t)); }
  return out;
}
/** An island's patches: the 8-connected groups of its cells at 0.75 or more (a joined hotspot's parts); [] when it has none. */
export function patchesOf(m, cells) {
  const set = new Set(cells.filter((i) => m.v[i] >= 0.75)), out = [], { w, h } = m;
  for (const s of set) {
    if (!set.size) break;
    const p = [s];
    set.delete(s);
    for (let k = 0; k < p.length; k++) {
      const c = p[k], x = c % w, y = (c - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && set.has(j)) { set.delete(j); p.push(j); }
      }
    }
    out.push(p);
  }
  return out;
}
/**
 * The hot spots, clean, nothing else, for patchy heat: the heat lightly denoised (a 3 x 3 median) and evened first (even: amount);
 * every local maximum over floor grows its patch down to level x its own peak; two peaks connected through cells at joinDown x the
 * stronger one or more are ONE hotspot (their patches merged with the cells at the level where they meet); hotspots whose patches lie
 * within joinWithin x their mean diameter, with no keep-out and no rival heat stronger than theirs on the line between, are one too
 * (a line of PATCH_JOIN cells joins them: one island, one SAM box over the part), never two that would leave fewer strong ones than
 * keep (a pair's two instances stay apart). Then a hotspot starts only at rival x the best peak;
 * at most keep (0: all); under minCells dropped; tidy cleans the outline, never emptying one. Patch cells are 1, joins PATCH_JOIN.
 * -> {map, peaks (one cell per patch), count, best, share (of the heat inside), values: [top peak per hotspot], patches, joined}.
 */
export function hotspot(m, { level = 0.5, joinDown = 0.25, joinWithin = 1, rival = 0.5, keep = 1, floor = 0.15, minCells = 0, tidy = 0.5, keepOut = null, rivals = null, even = 0, evenRadius = 3 } = {}) {
  const { w, h } = m, n = w * h, fit = (x) => x && (x.w === w && x.h === h ? x : resize(x, w, h)), K = fit(keepOut), RV = fit(rivals);
  let src = median(m, { radius: 1 });
  if (even > 0) src = evenHeat(src, { radius: evenRadius, floor, amount: even });
  const v = Float32Array.from(src.v);
  if (K) for (let i = 0; i < n; i++) if (K.v[i] >= 0.5) v[i] = 0;
  const nb = (c, fn) => { const x = c % w, y = (c - x) / w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) fn(Y * w + X); } };
  // the merge tree: cells added strongest first; a cell with no added neighbor is a peak; two components meeting at a cell of
  // joinDown x the stronger top or more put their tops in one group
  const order = [];
  for (let i = 0; i < n; i++) if (v[i] > 0) order.push(i);
  order.sort((a, b) => v[b] - v[a] || a - b);
  const par = new Int32Array(n).fill(-1), top = new Int32Array(n), find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const gpar = new Map(), gfind = (x) => { while (gpar.get(x) !== x) x = gpar.get(x); return x; }, meet = new Map(), peaks = [];
  // basin[i]: the top of the strongest component the cell joined when added (a watershed: patches split at their saddles)
  const basin = new Int32Array(n).fill(-1), fake = new Set();
  for (const i of order) {
    par[i] = i; top[i] = i;
    let alone = true;
    nb(i, (j) => { if (par[j] >= 0) { const t = top[find(j)]; if (basin[i] < 0 || v[t] > v[basin[i]]) basin[i] = t; } });
    nb(i, (j) => {
      if (par[j] < 0) return;
      alone = false;
      let a = find(i), b = find(j);
      if (a === b) return;
      let ta = top[a], tb = top[b];
      if (v[tb] > v[ta] || (v[tb] === v[ta] && gpar.has(tb) && !gpar.has(ta))) { [a, b] = [b, a]; [ta, tb] = [tb, ta]; }   // a tie keeps the peak
      if (v[ta] > v[tb] && v[i] >= v[tb]) fake.add(tb);   // a plateau that reaches higher ground was never a peak
      else if (gpar.has(ta) && gpar.has(tb) && v[i] >= joinDown * v[ta]) {
        const ga = gfind(ta), gb = gfind(tb);
        if (ga !== gb) { const [hi, lo] = v[ga] >= v[gb] ? [ga, gb] : [gb, ga]; gpar.set(lo, hi); meet.set(hi, Math.min(meet.get(hi) ?? Infinity, meet.get(lo) ?? Infinity, v[i])); }
      }
      par[b] = a; top[a] = ta;
    });
    if (alone) { basin[i] = i; if (v[i] >= floor) { peaks.push(i); gpar.set(i, i); } }
  }
  // each peak's patch: its own basin's cells down to level x its peak, connected to it
  const lab = new Int32Array(n), patch = new Uint8Array(n), groups = new Map();
  for (const p of peaks) {
    if (fake.has(p)) continue;
    const g = gfind(p), id = g + 1, lim = level * v[p];
    if (!groups.has(g)) groups.set(g, { top: g, peaks: [], cells: new Set() });
    const G2 = groups.get(g);
    G2.peaks.push(p);
    const st = [p], seen = new Set(st);
    while (st.length) {
      const c = st.pop();
      lab[c] = id; patch[c] = 1; G2.cells.add(c);
      nb(c, (j) => { if (!seen.has(j) && basin[j] === p && v[j] >= lim) { seen.add(j); st.push(j); } });
    }
  }
  // the cells where a joined group's peaks meet: its component at the meeting level
  for (const G2 of groups.values()) {
    if (G2.peaks.length < 2) continue;
    const lim = meet.get(G2.top), id = G2.top + 1, st = [G2.top], seen = new Set(st);
    while (st.length) {
      const c = st.pop();
      if (!lab[c]) lab[c] = id;
      G2.cells.add(c);
      nb(c, (j) => { if (!seen.has(j) && v[j] >= lim && (!lab[j] || lab[j] === id)) { seen.add(j); st.push(j); } });
    }
  }
  // the distance join: nearest groups first, while their gap is within joinWithin x their mean diameter and nothing rival between
  let list = [...groups.values()].sort((a, b) => v[b.top] - v[a.top]);
  let joined = 0;
  if (joinWithin > 0 && list.length > 1) {
    // ponytail: closest pair by brute force over the outline cells; fine at heat-grid sizes
    const info = list.map((G2) => {
      const set = G2.cells, edge = [];
      for (const c of set) { let out = false; nb(c, (j) => { if (!set.has(j)) out = true; }); if (out) edge.push(c); }
      return { G2, edge, diam: 2 * Math.sqrt(set.size / Math.PI) };
    });
    const pairs = [];
    for (let a = 0; a < info.length; a++) for (let b = a + 1; b < info.length; b++) {
      let gap = Infinity, ca = -1, cb = -1;
      for (const c of info[a].edge) for (const d of info[b].edge) { const g = Math.hypot((c % w) - (d % w), (c - (c % w)) / w - (d - (d % w)) / w); if (g < gap) { gap = g; ca = c; cb = d; } }
      pairs.push({ a, b, gap: gap - 1, ca, cb });   // cells between them
    }
    pairs.sort((p, q) => p.gap - q.gap);
    const up = info.map((_, k) => k), uf = (k) => { while (up[k] !== k) k = up[k]; return k; }, strong = (k) => v[info[k].G2.top] >= rival * v[list[0].top];
    let instances = info.filter((_, k) => strong(k)).length;
    for (const p of pairs) {
      const A = info[p.a], B = info[p.b];
      if (p.gap > joinWithin * (A.diam + B.diam) / 2) continue;
      let ra = uf(p.a), rb = uf(p.b);
      if (ra === rb) continue;
      if (v[info[rb].G2.top] > v[info[ra].G2.top]) [ra, rb] = [rb, ra];   // the stronger one is the hotspot joined into
      const both = strong(ra) && strong(rb);
      if (both && keep > 0 && instances <= keep) continue;   // never below the part's count: two hands stay two
      const line = lineCells(w, p.ca, p.cb), own = Math.max(joinDown * Math.min(v[A.G2.top], v[B.G2.top]), 1e-6);
      if (line.some((c) => (K && K.v[c] >= 0.5) || (RV && RV.v[c] >= Math.max(own, src.v[c])))) continue;
      up[rb] = ra; joined++;
      if (both) instances--;
      const into = info[ra].G2;
      for (const c of line) into.cells.add(c);
      if (rb !== ra) { const from = info[rb].G2; for (const c of from.cells) into.cells.add(c); into.peaks.push(...from.peaks); from.cells = new Set(); from.peaks = []; }
    }
    list = info.map((x) => x.G2).filter((G2) => G2.peaks.length).sort((a, b) => v[b.top] - v[a.top]);
  }
  const best = list.length ? v[list[0].top] : 0, kept = [];
  for (const G2 of list) { if (v[G2.top] < rival * best) break; kept.push(G2); if (keep > 0 && kept.length >= keep) break; }
  const out = new Float32Array(n), pk = new Float32Array(n), values = [];
  let patches = 0;
  for (const G2 of kept) {
    let reg = { w, h, v: new Float32Array(n) };
    for (const i of G2.cells) reg.v[i] = 1;
    reg = fillHoles(reg);
    if (tidy > 0) {
      let t = median(reg, { radius: 1 });
      if (tidy >= 0.5) t = closeOpen(closeOpen(t, { mode: 'open', cells: 1 }), { mode: 'close', cells: 1 });
      if (G2.peaks.every((p) => t.v[p] >= 0.5)) reg = t;   // tidied, never emptied: every patch's peak stays
    }
    let size = 0;
    for (let i = 0; i < n; i++) if (reg.v[i] >= 0.5 && !(K && K.v[i] >= 0.5)) size++;
    if (size < minCells && kept.length > 1) continue;
    for (let i = 0; i < n; i++) if (reg.v[i] >= 0.5 && !(K && K.v[i] >= 0.5)) out[i] = patch[i] ? 1 : G2.peaks.length > 1 ? PATCH_JOIN : 1;
    for (const p of G2.peaks) { out[p] = 1; pk[p] = 1; }
    values.push(v[G2.top]); patches += G2.peaks.length;
  }
  const map = like(m, out);
  return { map, peaks: like(m, pk), count: values.length, best: values[0] ?? 0, share: heatShare(m, map), values, patches, joined };
}
/**
 * How clean a part's heat is (cleanest first ranks parts by it, the Hotspot node reports it): the share of the map's heat inside its
 * main hotspot (the default Hotspot, keep 1), times its peak's height over the map's mean (a flat haze is not clean), times the
 * head's score for the part. 0..1.
 */
export function cleanliness(m, score = 1) {
  if (!m?.v?.length) return 0;
  const r = hotspot(m, { keep: 1 });
  let mean = 0;
  for (const x of m.v) mean += Math.max(0, x);
  mean /= m.v.length;
  return r.share * Math.max(0, r.best - mean) * Math.max(0, Math.min(1, score));
}

// ---------------------------------------------------------------- SAM prompts (the SAM node asks the sidecar's segment)
/** Up to n cells of `cells` spread out: the strongest (nearest the center on a tie) first, then each the farthest from those
 *  chosen among the cells within 10 % of the strongest value. -> [[x, y] cell coordinates]. */
export function spreadPoints(m, cells, n) {
  if (!cells.length || n < 1) return [];
  const { w, v } = m, xy = (i) => [i % w, (i - (i % w)) / w];
  let top = -Infinity;
  for (const i of cells) if (v[i] > top) top = v[i];
  const strong = cells.filter((i) => v[i] >= top * 0.9 - 1e-6);
  const [cx, cy] = centroid(cells, w);
  let first = strong[0], bd = Infinity;
  for (const i of strong) { const [x, y] = xy(i), d = (x - cx) ** 2 + (y - cy) ** 2 - v[i] * 1e-6; if (d < bd) { bd = d; first = i; } }
  const out = [first], dist = new Float64Array(strong.length).fill(Infinity);
  while (out.length < Math.min(n, strong.length)) {
    const [lx, ly] = xy(out[out.length - 1]);
    let best = -1, bv = -1;
    strong.forEach((i, k) => { const [x, y] = xy(i); dist[k] = Math.min(dist[k], (x - lx) ** 2 + (y - ly) ** 2); if (dist[k] > bv) { bv = dist[k]; best = i; } });
    if (bv <= 0) break;
    out.push(best);
  }
  return out.map(xy);
}
const SAM_PICKS = ['best', 'smallest', 'largest'];
/**
 * SAM prompts from a prompt map (on at 0.5) and an optional avoid map: one per island (per 'island') or one for all; each
 * {pos: [[x, y]], neg: [[x, y]], box: [x0, y0, x1, y1] | null}, coordinates 0..1 of the picture (cell centers; the box's outer
 * edges). Negatives: spread-out avoid cells within the island's box grown by half its size (else anywhere). [] = nothing to ask.
 */
export function samPrompts(prompt, avoid = null, { mode = 'both', points = 3, negatives = 0, per = 'island' } = {}) {
  const { w, h } = prompt, groups = components(prompt).map((c) => c.cells);
  const sets = per === 'all' ? (groups.length ? [groups.flat()] : []) : groups;
  const A = avoid && negatives > 0 ? (avoid.w === w && avoid.h === h ? avoid : resize(avoid, w, h)) : null;
  const norm = ([x, y]) => [(x + 0.5) / w, (y + 0.5) / h];
  return sets.map((cells) => {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const i of cells) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pos = mode === 'box' ? [] : spreadByDepth(prompt, cells, points, { spacing: Math.max(2, eqRadius(cells) * 0.3) }).map(norm);
    let neg = [];
    if (A) {
      const gx = (x1 - x0 + 1) / 2, gy = (y1 - y0 + 1) / 2, near = [], all = [];
      for (let i = 0; i < A.v.length; i++) {
        if (A.v[i] < 0.5 || prompt.v[i] >= 0.5) continue;
        all.push(i);
        const x = i % w, y = (i - x) / w;
        if (x >= x0 - gx && x <= x1 + gx && y >= y0 - gy && y <= y1 + gy) near.push(i);
      }
      neg = spreadPoints(A, near.length ? near : all, negatives).map(norm);
    }
    return { pos, neg, box: mode === 'points' ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] };
  });
}
/** The per-cell maximum of several maps (at the first one's size). */
export function combineAll(maps) { return maps.slice(1).reduce((a, b) => combine(a, b, { op: 'max' }), maps[0]); }
/** Which of SAM's candidates a prompt takes: [{score, area}] (any order) -> its index. */
export function samPick(cands, pick = 'best') {
  if (!cands?.length) return -1;
  let k = 0;
  for (let i = 1; i < cands.length; i++) {
    const a = cands[i], b = cands[k];
    if (pick === 'smallest' ? a.area < b.area : pick === 'largest' ? a.area > b.area : a.score > b.score) k = i;
  }
  return k;
}
/** Intersection over union of two maps (on at 0.5; b resized to a). */
export function iou(a, b) {
  const B = b.w === a.w && b.h === a.h ? b : resize(b, a.w, a.h);
  let i = 0, u = 0;
  for (let k = 0; k < a.v.length; k++) { const x = a.v[k] >= 0.5, y = B.v[k] >= 0.5; if (x && y) i++; if (x || y) u++; }
  return u ? i / u : 0;
}
const onCount = (m) => { let n = 0; for (const x of m.v) if (x >= 0.5) n++; return n; };
/**
 * Which of SAM's candidates (smallest first, as the sidecar sends them) a prompt takes: 'match' the best IoU with expect among those
 * at most cap x its area (none fits: the smallest; no expect: the best score), 'c1'..'c3' that candidate, else samPick. -> index.
 */
export function samChoose(cands, pick = 'match', expect = null, cap = 3) {
  if (!cands?.length) return -1;
  const c = /^c(\d)$/.exec(pick);
  if (c) return Math.min(cands.length, Number(c[1])) - 1;
  if (pick !== 'match') return samPick(cands, pick);
  if (!expect) return samPick(cands, 'best');
  const ea = onCount(expect) * (cands[0].map.w * cands[0].map.h) / (expect.w * expect.h);
  let k = -1, best = -1;
  cands.forEach((x, i) => { if (onCount(x.map) <= cap * ea) { const s = iou(x.map, expect); if (s > best) { best = s; k = i; } } });
  return k >= 0 ? k : samPick(cands, 'smallest');
}
/** The prompts drawn as a map at w x h: positive points 1 (3 x 3), the box outline 0.6, negative points 0.3. */
export function promptMap(prompts, w, h, cell = 1) {
  const v = new Float32Array(w * h), dot = ([x, y], val) => { const cx = Math.floor(x * w), cy = Math.floor(y * h); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) v[Y * w + X] = Math.max(v[Y * w + X], val); } };
  for (const q of prompts) {
    if (q.box) {
      const [x0, y0, x1, y1] = [Math.floor(q.box[0] * w), Math.floor(q.box[1] * h), Math.min(w - 1, Math.ceil(q.box[2] * w) - 1), Math.min(h - 1, Math.ceil(q.box[3] * h) - 1)];
      for (let x = x0; x <= x1; x++) { v[y0 * w + x] = Math.max(v[y0 * w + x], 0.6); v[y1 * w + x] = Math.max(v[y1 * w + x], 0.6); }
      for (let y = y0; y <= y1; y++) { v[y * w + x0] = Math.max(v[y * w + x0], 0.6); v[y * w + x1] = Math.max(v[y * w + x1], 0.6); }
    }
    for (const p of q.neg) dot(p, 0.3);
    for (const p of q.pos) dot(p, 1);
  }
  return { w, h, v, cell };
}
/** A binary map's footer: islands and the on area in px at 1000 squared; null for a graded map. Memoized per map. */
const footers = new WeakMap();
export function mapFooter(m) {
  if (!m?.v || typeof m !== 'object') return null;
  if (footers.has(m)) return footers.get(m);
  let s = null;
  if (isBinary(m)) {
    const k = components(m).length, a = onCount(m) * (1000 / Math.max(m.w, m.h)) ** 2;
    s = k ? `${k} island${k === 1 ? '' : 's'} · ${Math.round(a).toLocaleString('en-US')} px²@1000` : 'empty';
  }
  footers.set(m, s);
  return s;
}
// ---------------------------------------------------------------- Check: did we grow too big, did we miss a part
// the verdict's weights: covered matters most (a missed part is the costliest error for the seeder), then support, growth, spill
export const CHECK_WEIGHTS = Object.freeze({ covered: 0.35, supported: 0.3, growth: 0.2, spill: 0.15 });
/**
 * A result checked against its part's heat, fairly for patchy heat: a graded heat is evened (evenHeat, amount 1) and its joined
 * hotspots (hotspot, keep 0) are what it should cover; a binary heat input is taken as those regions. covered: the share of the
 * evened heat inside the result (binary: of the regions' area); supported: the share of the result where the evened heat is at
 * low x its peak or more (binary: within reach cells of a region); growth: result area / region area; spill: the share of the
 * result where a rival's heat beats this part's. verdict 0..1 by CHECK_WEIGHTS (covered against want, growth against tolerate).
 * Pure; at the finer grid of the two. -> {covered, supported, growth, spill, verdict, state, missed, overgrown, spillMap, regions}.
 */
export function check(result, heat, { rivals = null, low = 0.2, tolerate = 0, want = 0.7, reach = 0 } = {}) {
  const fine = result.w * result.h >= heat.w * heat.h ? result : heat, W = fine.w, H = fine.h, at = (m) => (m.w === W && m.h === H ? m : resize(m, W, H));
  const R = at(result), n = W * H, on = (i) => R.v[i] >= 0.5;
  const graded = !heat.v.every((x) => x === 0 || x === 1 || Math.abs(x - PATCH_JOIN) < 1e-6), Hm = graded ? at(evenHeat(heat, { radius: Math.max(1, Math.round(Math.max(heat.w, heat.h) / 16)), amount: 1 })) : at(heat);
  const regions = graded ? at(hotspot(heat, { keep: 0, rival: 0, even: 1, evenRadius: Math.max(1, Math.round(Math.max(heat.w, heat.h) / 16)) }).map) : { ...Hm, v: Float32Array.from(Hm.v, (x) => (x >= 0.5 ? 1 : 0)) };
  let peak = 0;
  for (const x of Hm.v) if (x > peak) peak = x;
  let rArea = 0, regArea = 0, eTot = 0, eIn = 0, sup = 0;
  const reachCells = reach || Math.max(1, Math.round(Math.max(W, H) / 20)), D = graded ? null : distanceIn(W, H, (i) => regions.v[i] < 0.5, false);
  for (let i = 0; i < n; i++) {
    const r = on(i), reg = regions.v[i] >= 0.5;
    if (reg) regArea++;
    if (r) rArea++;
    if (graded) { const e = Math.max(0, Hm.v[i]); eTot += e; if (r) eIn += e; if (r && Hm.v[i] >= low * peak) sup++; }
    else { if (reg) { eTot++; if (r) eIn++; } if (r && D[i] <= reachCells) sup++; }
  }
  const covered = eTot ? eIn / eTot : 0, supported = rArea ? sup / rArea : 0, growth = regArea ? rArea / regArea : rArea ? Infinity : 0;
  // the growth it tolerates: SAM's whole part is normally bigger than its hot core; auto: the core's equivalent radius grown by reach
  const req = Math.sqrt(regArea / Math.PI), tol = tolerate > 0 ? tolerate : regArea ? ((req + reachCells) / Math.max(1, req)) ** 2 : 1;
  const RV = rivals && at(rivals);
  let spillN = 0;
  const missed = new Float32Array(n), over = new Float32Array(n), spill = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = on(i);
    if (!r && regions.v[i] >= 0.5) missed[i] = 1;
    if (r && (graded ? Hm.v[i] < low * peak : D[i] > reachCells)) over[i] = 1;
    if (r && RV && RV.v[i] > (graded ? Math.max(Hm.v[i], low * peak) : 0.5)) { spill[i] = 1; spillN++; }
  }
  const spillShare = rArea ? spillN / rArea : 0, gScore = growth <= tol ? 1 : tol / growth;
  const verdict = rArea ? CHECK_WEIGHTS.covered * Math.min(1, covered / want) + CHECK_WEIGHTS.supported * supported + CHECK_WEIGHTS.growth * gScore + CHECK_WEIGHTS.spill * (1 - spillShare) : 0;
  const state = !rArea ? 'empty' : spillShare > 0.1 ? 'spill' : growth > tol && supported < 0.8 ? `overgrown x ${growth.toFixed(1)}` : covered < want ? `missed ${Math.round((1 - covered) * 100)}%` : 'ok';
  const like2 = (v) => ({ w: W, h: H, v, cell: fine.cell ?? 1 });
  return { covered, supported, growth, tolerate: tol, spill: spillShare, verdict, state, missed: like2(missed), overgrown: like2(over), spillMap: like2(spill), regions };
}
/** One answer per prompt (each {map, score} | null) -> the node's {map (the union, at `size`: the mask grid or the prompt's when
 *  finer, whatever grid the prompt was on), score (their mean)}. */
export function samMerge(prompt, answers, size = null, { merge = true, iou = 0.5 } = {}) {
  const T = size && size.w * size.h > prompt.w * prompt.h ? { w: size.w, h: size.h, cell: (prompt.cell ?? 1) * (size.w / prompt.w) * (size.h / prompt.h) } : { w: prompt.w, h: prompt.h, cell: prompt.cell ?? 1 };
  const N = T.w * T.h, list = [];
  for (const a of answers) {
    if (!a?.map) continue;
    const m = a.map.w === T.w && a.map.h === T.h ? a.map : resize(a.map, T.w, T.h), on = [];
    for (let i = 0; i < N; i++) if (m.v[i] >= 0.5) on.push(i);
    list.push({ on, score: a.score });
  }
  // answers of one part instance (IoU over iou, or one inside the other) become one: their union, the best score
  const grp = list.map((_, k) => k), gf = (k) => { while (grp[k] !== k) k = grp[k]; return k; };
  let merged = 0;
  if (merge) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const A = new Set(list[a].on);
    let inter = 0;
    for (const i of list[b].on) if (A.has(i)) inter++;
    const small = Math.min(list[a].on.length, list[b].on.length), uni = list[a].on.length + list[b].on.length - inter;
    if (inter && (inter / uni >= iou || inter >= 0.9 * small) && gf(a) !== gf(b)) { grp[gf(b)] = gf(a); merged++; }
  }
  const byGroup = new Map();
  list.forEach((x, k) => { const g = gf(k); if (!byGroup.has(g)) byGroup.set(g, { on: new Set(), score: 0 }); const G2 = byGroup.get(g); for (const i of x.on) G2.on.add(i); G2.score = Math.max(G2.score, x.score); });
  // separate instances stay separate islands: the stronger answer keeps a contested cell, a cell's width of gap between them
  const v = new Float32Array(N), owner = new Int32Array(N);
  const gs = [...byGroup.values()].sort((a, b) => b.score - a.score);
  gs.forEach((G2, k) => {
    for (const i of G2.on) {
      if (owner[i]) continue;
      const x = i % T.w, y = (i - x) / T.w;
      let clash = false;
      for (let dy = -1; dy <= 1 && !clash; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < T.w && Y < T.h && owner[Y * T.w + X] && owner[Y * T.w + X] !== k + 1) { clash = true; break; } }
      if (!clash) { owner[i] = k + 1; v[i] = 1; }
    }
  });
  const score = gs.length ? gs.reduce((s, G2) => s + G2.score, 0) / gs.length : 0;
  return { map: { w: T.w, h: T.h, v, cell: T.cell }, score, merged, answers: list.length };
}

// ---------------------------------------------------------------- node definitions

const G = 'Mask';
// Lengths and areas in params are resolution independent: px at 1000 (the length in pixels were the picture's long side 1000 px),
// areas in px² at 1000. A node turns them into its map's own cells when it runs (the map covers the picture: its long side is 1000).
export const L1000 = 'px@1000', A1000 = 'px²@1000';
/** Cells of map m per px at 1000 (its long side over 1000). */
export const perUnit = (m) => Math.max(m.w, m.h) / 1000;
/** A length in px at 1000 as cells of m; whole: rounded, a nonzero length never under one cell. */
export const toCells = (units, m, whole = false) => { const c = units * perUnit(m); return whole ? (units > 0 ? Math.max(1, Math.round(c)) : 0) : c; };
/** The node's note when the grid is too coarse for the length it was given ('1 cell = 31 at this grid'). */
const coarseFor = (units, m, ctx) => { if (units > 0 && units * perUnit(m) < 0.5) ctx.warn(`1 cell = ${Math.round(1 / perUnit(m))} at this grid`); };
const need = (ctx, kind, ref, what) => {
  const v = ctx.read(kind, ref);
  if (v == null) throw new Error(what);
  return v;
};

export const heatSource = defineNode({
  type: 'src.heat', title: 'Heat', group: `${G} · sources`, icon: 'heatmap',
  help: "This picture's heat for a part of the seeder head or a tagger tag; score is the chip's peak or probability.",
  ins: [], outs: [map('map', { label: 'Heat' }), numberOut('score')],
  params: [text('layer', 'Layer', '', { editor: 'heat', inline: true, hint: 'Empty: the part this chain is for' })],
  reads: (p) => [['heat', p.layer || '']],
  eval(_in, p, ctx) {
    const h = need(ctx, 'heat', p.layer || '', `no heat for ${p.layer || 'this part'} on this picture`);
    return { map: h.map, score: h.score };
  },
});

export const bodySource = defineNode({
  type: 'src.body', title: 'Body', group: `${G} · sources`, icon: 'image',
  help: "The head's heat over all its parts (the top part at each cell).",
  ins: [], outs: [map()], params: [],
  reads: () => [['body']],
  eval: (_in, _p, ctx) => ({ map: need(ctx, 'body', undefined, 'no head heat on this picture') }),
});

export const paintedSource = defineNode({
  type: 'src.painted', title: 'Painted', group: `${G} · sources`, icon: 'brush',
  help: 'A painted group on this picture as a map; empty layer: every painted group of this part.',
  ins: [], outs: [map()],
  params: [text('group', 'Group', '', { editor: 'painted', inline: true, hint: 'Empty: the painted groups of this part' })],
  reads: (p) => [['painted', p.group || '']],
  eval: (_in, p, ctx) => ({ map: need(ctx, 'painted', p.group || '', 'nothing painted for it on this picture') }),
});

const unary = (type, title, help, params, fn, extra = {}) => defineNode({
  type, title, group: G, help, ins: [map('map', req)], outs: [map()], params,
  bypass: { map: 'map' }, eval: ({ map: m }, p) => ({ map: fn(m, p) }), ...extra,
});

export const rangeNode = unary('map.range', 'Range', 'Maps the low..high percentile of the whole picture to 0..1.',
  [num('low', 'Low %', 0, 0, 100, 0.5, { inline: true }), num('high', 'High %', 100, 0, 100, 0.5, { inline: true })], rangeMap, { icon: 'normalize', aliases: ['normalize', 'dynamic range', 'min max'] });
export const trimNode = unary('map.trim', 'Trim', 'Levels: under In low is 0, over In high is 1, gamma bends the middle.',
  [num('inLow', 'In low', 0, 0, 1, 0.01, { inline: true, mod: 'number' }), num('inHigh', 'In high', 1, 0, 1, 0.01, { inline: true, mod: 'number' }), num('gamma', 'Gamma', 1, 0.1, 10, 0.05, { inline: true, hint: 'Over 1 compresses: weak heat comes up' })],
  levels, { icon: 'sliders', aliases: ['levels', 'trim mapping', 'curve'] });
export const gainNode = unary('map.gain', 'Gain', 'Multiplies and offsets every cell, clamped 0..1.',
  [num('gain', 'Gain', 1, 0, 16, 0.01, { inline: true, mod: 'number' }), num('offset', 'Offset', 0, -1, 1, 0.01, { inline: true, mod: 'number' })], gainMap, { icon: 'tune', aliases: ['gain compensate', 'multiply', 'boost'] });
export const smoothNode = unary('map.smooth', 'Smooth', 'Box or Gaussian blur by a radius; Mix blends it with the input.',
  [choice('kind', 'Kind', 'box', ['box', 'gaussian'], { inline: true }), num('radius', 'Radius', 23.256, 0, 800, 0.5, { inline: true, unit: L1000 }), num('mix', 'Mix', 1, 0, 1, 0.01, { inline: true })],
  smooth, { version: 2, icon: 'smooth', aliases: ['blur', 'soften'], eval: ({ map: m }, p, ctx) => { coarseFor(p.radius, m, ctx); const r = toCells(p.radius, m); return { map: smooth(m, { ...p, radius: p.kind === 'box' && p.radius > 0 ? Math.max(1, Math.round(r)) : r }) }; } });
export const thresholdNode = unary('map.threshold', 'Threshold', 'Seeds where a cell reaches Seed level, keeps cells joined to a seed down to Keep.',
  [num('level', 'Seed level', 0.5, 0, 1, 0.01, { inline: true, mod: 'number' }), num('low', 'Keep down to', 0.5, 0, 1, 0.01, { inline: true, mod: 'number' })],
  threshold, { icon: 'contrast', aliases: ['hysteresis', 'binary', 'track contiguous', 'cut'] });
export const morphNode = unary('map.morph', 'Shrink / Grow', 'Erodes or dilates the on cells by a distance.',
  [choice('op', 'Do', 'shrink', ['shrink', 'grow'], { inline: true }), num('cells', 'By', 3.125, 0, 400, 0.5, { inline: true, unit: L1000 })],
  morph, { version: 2, icon: 'grow', aliases: ['erode', 'dilate', 'shrink', 'grow'], eval: ({ map: m }, p, ctx) => { coarseFor(p.cells, m, ctx); return { map: morph(m, { ...p, cells: toCells(p.cells, m, true) }) }; } });
export const fillNode = unary('map.fill', 'Fill holes', 'Turns on the off cells enclosed by on cells.', [], fillHoles, { icon: 'frame', aliases: ['holes'] });

export const islandsNode = defineNode({
  type: 'map.islands', title: 'Islands', group: G, icon: 'roi',
  help: 'Connected regions: keeps the best by a measure on Heat, drops specks under Min area.',
  aliases: ['blobs', 'regions', 'specks', 'contiguous', 'connected'],
  ins: [map('mask', { required: true, label: 'Mask' }), map('heat', { label: 'Heat' })], outs: [map('mask', { label: 'Mask' })],
  params: [int('keep', 'Keep', 2, 0, 32, { inline: true, hint: '0 keeps every island' }),
    choice('measure', 'By', 'peakArea', [{ value: 'peakArea', label: 'peak × √area' }, { value: 'peak', label: 'peak' }, { value: 'area', label: 'area' }], { inline: true }),
    num('minArea', 'Min area', 540.8, 0, 200000, 10, { inline: true, unit: A1000 }),
    num('relMin', 'Min of largest', 0, 0, 1, 0.01, { inline: true, hint: "Drops islands under this share of the part's largest island" })],
  version: 2,
  bypass: { mask: 'mask' },
  // the area in px² at 1000 as the map's cells (islands() counts min area in cells / cell: cell 1 here)
  eval({ mask, heat }, p) {
    const m = { ...mask, cell: 1 };
    let minArea = p.minArea * perUnit(mask) ** 2;
    if (p.relMin > 0) { let big = 0; for (const c of components(m)) big = Math.max(big, c.cells.length); minArea = Math.max(minArea, p.relMin * big); }   // a firefly against the real part
    return { mask: islands(m, heat, { ...p, minArea }) };
  },
});

export const combineNode = defineNode({
  type: 'map.combine', title: 'Combine', group: G, icon: 'link',
  help: 'Two maps cell by cell: min, max, multiply, subtract (A minus Amount × B) or inside (A where B is on).',
  aliases: ['rival', 'minus', 'intersect', 'union', 'mask by'],
  ins: [map('a', { required: true, label: 'A' }), map('b', { required: true, label: 'B' })], outs: [map()],
  params: [choice('op', 'Do', 'min', COMBINE_OPS, { inline: true }), num('amount', 'Amount', 1, 0, 4, 0.01, { inline: true, mod: 'number' })],
  bypass: { map: 'a' },
  eval: ({ a, b }, p) => ({ map: combine(a, b, p) }),
});

export const upscaleNode = defineNode({
  type: 'map.upscale', title: 'Upscale', group: G, icon: 'zoom-in',
  help: "To the painter's mask size: bilinear, then a soft blur of Soft × a heat cell (smooth outlines).",
  aliases: ['resize', 'resolution', 'smooth edges'],
  ins: [map('map', req), map('guide', { label: 'Guide' })], outs: [map()], ownGrids: true,
  params: [num('soft', 'Soft', 9.302, 0, 100, 0.1, { inline: true, unit: L1000 }),
    choice('mode', 'Mode', 'exact', [{ value: 'exact', label: 'exact' }, { value: 'fast', label: 'fast' }, { value: 'guided', label: 'guided' }], { inline: true, hint: "Fast blurs on the coarse grid; guided follows Guide's edges" })],
  version: 2,
  reads: () => [['size']],
  bypass: { map: 'map' },
  // soft in px at 1000 as a share of a source cell (upscale() blurs soft x a source cell)
  eval: ({ map: m, guide }, p, ctx) => {
    const size = need(ctx, 'size', undefined, 'no mask size'), soft = toCells(p.soft, m);
    if (m.w >= size.w && m.h >= size.h) {   // already at the mask grid (a SAM answer): no resampling, its soft only
      ctx.info('at the mask grid: soft only');
      return { map: soft > 0.3 ? smooth(m, { kind: 'gaussian', radius: soft, mix: 1 }) : m };
    }
    if (p.mode === 'fast') return { map: resize(soft > 0.075 ? smooth(m, { kind: 'gaussian', radius: soft, mix: 1 }) : m, size.w, size.h) };
    if (p.mode === 'guided') {
      if (!guide) { ctx.warn('guided needs a Guide: exact used'); return { map: upscale(m, size, { soft }) }; }
      const k = Math.min(size.w / Math.max(1, m.w), size.h / Math.max(1, m.h));
      return { map: guided(resize(m, size.w, size.h), guide, { radius: Math.max(1, Math.round(k)), eps: 0.01 }) };   // edges within a source cell snap
    }
    return { map: upscale(m, size, { soft }) };
  },
});

export const maskOut = defineNode({
  type: 'map.mask', title: 'Mask', group: G, icon: 'check',
  help: "The chain's result for the part: each island is one proposal, scored by the top of Score inside it.",
  ins: [map('mask', { required: true, label: 'Mask' }), map('score', { label: 'Score' }), map('occluded', { label: 'Occluded' }), { name: 'trust', type: 'number', label: 'Trust' },
    map('inner', { label: 'Inner' })],
  outs: [map('mask', { label: 'Mask' }), map('score', { label: 'Score' }), map('occluded', { label: 'Occluded' }), numberOut('trust')],
  params: [text('part', 'Part', '', { editor: 'flowpart', inline: true, hint: "In a flow: the part this output is; empty: the chain's" }),
    num('floor', 'Floor', 0, 0, 1, 0.05, { inline: true, hint: 'Trust under this: no proposal (silence beats a wrong mask)' }),
    choice('innerMode', 'Inner', 'auto', ['auto', 'wired', 'none'], { inline: true, hint: "Auto: the section's own result; wired: the Inner input" })],
  reads: () => [['size']],
  // Inner is never read here: the run drops its wire (mask.js withoutInner) and the attach step nests it after the section ran
  eval: ({ mask, score, occluded, trust }, p, ctx) => {
    const size = ctx.read?.('size');
    if (size?.w && mask.w * mask.h < size.w * size.h) {   // a chain may end on any grid: the mask grid here, as Upscale would
      const bin = isBinary(mask), up = upscale(mask, size, { soft: 0.4 });
      mask = bin ? { ...up, v: Float32Array.from(up.v, (x) => (x >= 0.5 ? 1 : 0)) } : up;
      if (score && score.w * score.h < size.w * size.h) score = resize(score, size.w, size.h);
      if (occluded && occluded.w * occluded.h < size.w * size.h) occluded = resampleTo(occluded, size.w, size.h);
    }
    if (Number.isFinite(trust) && trust < p.floor) { ctx.warn(`trust ${trust.toFixed(2)} under ${p.floor}: no proposal`); return { mask: like(mask, new Float32Array(mask.v.length)), trust }; }
    return { mask, ...(score ? { score } : {}), ...(occluded ? { occluded } : {}), ...(Number.isFinite(trust) ? { trust } : {}) };
  },
  summary: ({ mask }) => { const n = components(mask).length; return `${n} island${n === 1 ? '' : 's'}`; },
});

export const partSource = defineNode({
  type: 'src.part', title: 'Part result', group: `${G} · sources`, icon: 'layers',
  help: "Another part's chain result on this picture (its Mask, every island); that part is evaluated first.",
  ins: [], outs: [map('map', { label: 'Mask' }), numberOut('count')],
  params: [text('part', 'Part', '', { editor: 'part', inline: true })],
  reads: (p) => [['part', p.part || '']],
  eval(_in, p, ctx) {
    const r = need(ctx, 'part', p.part || '', p.part ? `no result for ${p.part} on this picture` : 'pick a part');
    if (r.cycle) ctx.warn(`cycle: ${r.cycle}; ${p.part}'s default chain used`);
    return { map: r.map, count: r.count };
  },
});

export const bridgeNode = defineNode({
  type: 'map.bridge', title: 'Bridge', group: G, icon: 'link',
  help: "Joins this part's islands split by a part in front, fills holes it covers; Occluded is what it hides.",
  aliases: ['occlusion', 'join', 'in front', 'hidden'],
  ins: [map('self', { required: true, label: 'This' }), map('front', { required: true, label: 'Front' })], outs: [map('map'), map('occluded', { label: 'Occluded' })],
  params: [num('gap', 'Gap', 6.25, 0, 200, 0.5, { inline: true, unit: L1000 }), choice('add', 'Hidden', 'report', [{ value: 'report', label: 'report only' }, { value: 'add', label: 'add to mask' }], { inline: true })],
  version: 2,
  bypass: { map: 'self' },
  eval: ({ self, front }, p, ctx) => { coarseFor(p.gap, self, ctx); return bridge(self, front, { ...p, gap: toCells(p.gap, self, true) }); },
});

export const behindNode = defineNode({
  type: 'map.behind', title: 'Behind', group: G, icon: 'layers',
  help: "Per island, the share of its edge touching Front (0..1); Top is the largest.",
  aliases: ['in front', 'occlusion', 'sliver', 'touch'],
  ins: [map('self', { required: true, label: 'This' }), map('front', { required: true, label: 'Front' })], outs: [map('map', { label: 'Share' }), numberOut('top')],
  params: [num('gap', 'Gap', 3.125, 0, 100, 0.5, { inline: true, unit: L1000 })],
  version: 2,
  eval: ({ self, front }, p, ctx) => { coarseFor(p.gap, self, ctx); return behind(self, front, { ...p, gap: toCells(p.gap, self, true) }); },
});

// the edge nodes work on the picture's mask grid: on the coarse heat grid the outline is the cells' staircase
const coarse = (m, ctx) => { if ((m.cell ?? 1) <= 1) ctx.warn('runs after Upscale: on the heat grid the edge is the staircase'); };
const edgeNode = (type, title, help, params, fn, extra = {}) => defineNode({
  type, title, group: `${G} · edge`, help, ins: [map('map', req)], outs: [map()], params, bypass: { map: 'map' },
  eval: ({ map: m }, p, ctx) => { if (!(type === 'map.wrap' && p.tightness <= 0)) coarse(m, ctx); return { map: fn(m, p) }; }, ...extra,   // a hull is fine on the coarse grid
});
export const smoothEdgeNode = edgeNode('map.smooth_edge', 'Smooth edge', 'Smooths each outline and hole as a curve, area kept; Corners keeps sharp ones.',
  [num('radius', 'Radius', 6.25, 0, 100, 0.5, { inline: true, unit: L1000 }), choice('keepArea', 'Keep area', 'on', ['on', 'off'], { inline: true }), num('corners', 'Corners', 0, 0, 1, 0.05, { inline: true })],
  (m, p) => smoothEdge(m, { ...p, radius: toCells(p.radius, m) }), { version: 2, icon: 'smooth', aliases: ['contour', 'outline', 'tidy', 'clean edge'] });
export const wrapNode = edgeNode('map.wrap', 'Wrap', 'Shrink-wraps each island: 0 its convex hull, 1 its own outline.',
  [num('tightness', 'Tightness', 0.5, 0, 1, 0.01, { inline: true }), choice('holes', 'Holes', 'keep', ['keep', 'fill'], { inline: true })],
  wrap, { icon: 'frame', aliases: ['hull', 'concave', 'alpha shape', 'join ragged'] });
export const simplifyNode = edgeNode('map.simplify', 'Simplify', 'Each outline with fewer points at a tolerance in px.',
  [num('tolerance', 'Tolerance', 3.125, 0, 50, 0.25, { inline: true, unit: L1000 })], (m, p) => simplifyEdge(m, { tolerance: toCells(p.tolerance, m) }), { version: 2, icon: 'simplify', aliases: ['polygon', 'points', 'rdp'] });
export const closeOpenNode = unary('map.close_open', 'Close / Open', 'Close bridges gaps and notches; Open removes specks and spurs.',
  [choice('mode', 'Do', 'close', ['close', 'open'], { inline: true }), num('cells', 'By', 6.25, 0, 400, 0.5, { inline: true, unit: L1000 })], closeOpen,
  { version: 2, icon: 'grow', aliases: ['closing', 'opening', 'morphology'], eval: ({ map: m }, p, ctx) => { coarseFor(p.cells, m, ctx); return { map: closeOpen(m, { ...p, cells: toCells(p.cells, m, true) }) }; } });

// a variadic group: N optional ports, the next one shown on the card as the previous is wired (Port.more; Port.follows: an output
// shown with its input)
export const VARIADIC = 8;
const inN = (base, label, k, extra = {}) => map(`${base}${k}`, { label: `${label} ${k}`, ...(k > 1 ? { more: true } : {}), ...extra });
const partsList = (s) => String(s || '').split(/[\s,]+/).filter(Boolean);
export const exclusiveNode = defineNode({
  type: 'map.exclusive', title: 'Exclusive', group: G, icon: 'split',
  help: 'Each cell to at most one input: strongest, priority (first wins) or score (tidy); allowed pairs overlap.',
  aliases: ['overlap', 'exclusive', 'one owner', 'tidy overlap'],
  ins: Array.from({ length: VARIADIC }, (_, i) => inN('in', 'In', i + 1)), outs: Array.from({ length: VARIADIC }, (_, i) => map(`out${i + 1}`, { label: `Out ${i + 1}`, follows: `in${i + 1}` })),
  params: [choice('mode', 'Winner', 'strongest', EXCL_MODES, { inline: true }), num('keep', 'Kept share', 0.4, 0, 1, 0.05, { inline: true }),
    num('margin', 'Contest', 0, 0, 100, 0.5, { inline: true, unit: L1000 }), text('parts', 'Parts', '', { inline: true, hint: 'In order, as In 1..N: allowed pairs come from them' })],
  reads: () => [['related']],
  eval(ins, p, ctx) {
    const maps = Array.from({ length: VARIADIC }, (_, i) => ins[`in${i + 1}`] || null), any = maps.find(Boolean);
    if (!any) return {};
    ctx.info(maps.filter(Boolean).every(isBinary) ? 'binary inputs' : 'graded inputs');
    const names = partsList(p.parts), related = ctx.read('related');
    const allowed = (i, j) => !!(related && names[i] && names[j] && related(names[i], names[j]));
    coarseFor(p.margin, any, ctx);
    const res = exclusive(maps, { mode: p.mode, keep: p.keep, margin: p.margin > 0 ? toCells(p.margin, any, true) : 0, allowed });
    return Object.fromEntries(res.map((m, i) => [`out${i + 1}`, m]).filter(([, m]) => m));
  },
});
export const avoidNode = defineNode({
  type: 'map.avoid', title: 'Avoid', group: G, icon: 'minus',
  help: 'This minus the others (grown first); kept where This is stronger by Keep by. Removed: the share taken.',
  aliases: ['rival', 'minus', 'not', 'subtract parts'],
  ins: [map('self', { required: true, label: 'This' }), ...Array.from({ length: VARIADIC }, (_, i) => inN('other', 'Other', i + 1))], outs: [map('map'), numberOut('removed')],
  params: [num('grow', 'Grow', 3.125, 0, 100, 0.5, { inline: true, unit: L1000 }), choice('edge', 'Edge', 'hard', ['hard', 'soft'], { inline: true }), num('keepBy', 'Keep by', 0.3, 0, 1, 0.05, { inline: true })],
  bypass: { map: 'self' },
  eval(ins, p, ctx) {
    const others = Array.from({ length: VARIADIC }, (_, i) => ins[`other${i + 1}`]).filter(Boolean);
    if (!others.length) return { map: ins.self, removed: 0 };
    coarseFor(p.grow, ins.self, ctx);
    return avoid(ins.self, others, { ...p, grow: p.grow > 0 ? toCells(p.grow, ins.self, true) : 0 });
  },
});
export const othersSource = defineNode({
  type: 'src.others', title: 'Other parts', group: `${G} · sources`, icon: 'layers',
  help: "Every other part's heat (or the results of the parts named) as one map: the top value at each cell.",
  ins: [], outs: [map()],
  params: [choice('use', 'Of', 'heat', ['heat', 'result'], { inline: true }), text('only', 'Only', '', { inline: true, hint: 'Parts to take; empty: every other part (heat)' }),
    text('exclude', 'Not', '', { inline: true, hint: 'Parts left out' })],
  reads: (p) => [['others', `${p.use}|${p.only}|${p.exclude}`]],
  eval: (_in, p, ctx) => ({ map: need(ctx, 'others', `${p.use}|${p.only}|${p.exclude}`, p.use === 'result' ? 'name the parts whose results to take' : 'no other heat on this picture') }),
});

const num2 = (name) => ({ name, type: 'number' });
export const coreNode = defineNode({
  type: 'map.core', title: 'Core', group: `${G} · seed`, icon: 'target',
  help: "The island's own middle by depth: follows its shape, a spine for long parts.",
  aliases: ['seed', 'middle', 'center', 'shrink relative'],
  ins: [map('map', req)], outs: [map()],
  params: [num('depth', 'Depth', 0.3, 0, 1, 0.05, { inline: true }), num('min', 'Min', 0, 0, 100, 0.5, { inline: true, unit: L1000 })],
  bypass: { map: 'map' },
  eval: ({ map: m }, p) => ({ map: core(m, { depth: p.depth, min: toCells(p.min, m) }) }),
});
export const massNode = defineNode({
  type: 'map.mass', title: 'Mass', group: `${G} · seed`, icon: 'dot',
  help: 'A clean blob at the center of mass: ignores ragged edges entirely.',
  aliases: ['centroid', 'center of mass', 'ellipse', 'blob'],
  ins: [map('map', req), map('weight', { label: 'Weight' })], outs: [map(), num2('cx'), num2('cy'), num2('mass'), num2('angle'), num2('elongation')],
  params: [choice('shape', 'Shape', 'ellipse', ['ellipse', 'circle'], { inline: true }), num('size', 'Size', 0.5, 0.05, 2, 0.05, { inline: true }),
    num('floor', 'Floor', 3.125, 0, 100, 0.5, { inline: true, unit: L1000 }), choice('clip', 'Clip to island', 'on', ['on', 'off'], { inline: true }),
    choice('inside', 'Center inside', 'on', ['on', 'off'], { inline: true }), choice('robust', 'Center', 'mean', ['mean', 'median'], { inline: true }),
    choice('per', 'Per', 'island', [{ value: 'island', label: 'island' }, { value: 'all', label: 'all as one' }], { inline: true })],
  bypass: { map: 'map' },
  eval({ map: m, weight }, p, ctx) {
    const r = mass(m, weight, { ...p, floor: Math.max(1, toCells(p.floor, m)) });
    if (r.info.robustDiffers) ctx.info(`mean and median centers differ`);
    if (r.info.moved) ctx.info('center moved inside the island');
    return { map: r.map, cx: r.info.cx, cy: r.info.cy, mass: r.info.mass / perUnit(m) ** 2, angle: r.info.angle, elongation: r.info.elongation };
  },
});
export const inscribedNode = defineNode({
  type: 'map.inscribed', title: 'Inscribed', group: `${G} · seed`, icon: 'roi',
  help: 'The biggest clean blob that provably fits inside, at the guaranteed center; Keep out moves it away.',
  aliases: ['guaranteed center', 'fits inside', 'inscribed circle', 'capsule', 'seed'],
  ins: [map('map', req), map('keepOut', { label: 'Keep out' }), map('weight', { label: 'Weight' })], outs: [map(), num2('cx'), num2('cy'), num2('radius'), num2('confidence')],
  params: [choice('shape', 'Shape', 'circle', ['circle', 'capsule'], { inline: true }), num('size', 'Size', 0.8, 0.05, 1, 0.05, { inline: true })],
  bypass: { map: 'map' },
  eval({ map: m, keepOut, weight }, p, ctx) {
    const r = inscribed(m, { ...p, keepOut, weight });
    if ((m.cell ?? 1) <= 1) ctx.info(`radius ${r.info.radius.toFixed(1)} cells`);
    return { map: r.map, cx: r.info.cx, cy: r.info.cy, radius: r.info.radius / perUnit(m), confidence: r.info.confidence };
  },
});
export const medianNode = unary('map.median', 'Median', 'Removes specks and pinholes, keeps edges and corners (a blur rounds them).',
  [num('radius', 'Radius', 3.125, 0, 100, 0.5, { inline: true, unit: L1000 })], median,
  { icon: 'smooth', aliases: ['majority', 'despeckle', 'denoise'], eval: ({ map: m }, p) => ({ map: median(m, { radius: Math.max(1, toCells(p.radius, m, true)) }) }) });
export const hotspotNode = defineNode({
  type: 'map.hotspot', title: 'Hotspot', group: `${G} · seed`, icon: 'target',
  help: 'The hot spots, clean, nothing else.',
  aliases: ['hot spot', 'peak', 'clean blob', 'firefly', 'trim'],
  ins: [map('map', { required: true, label: 'Heat' }), map('keepOut', { label: 'Keep out' }), map('rivals', { label: 'Rivals' })],
  outs: [map(), map('peaks', { label: 'Peaks' }), num2('count'), num2('best'), num2('cleanliness')],
  params: [num('level', 'Level', 0.5, 0.05, 1, 0.01, { inline: true, hint: 'How far down from its own peak a patch reaches' }),
    num('joinDown', 'Join down to', 0.25, 0, 1, 0.01, { inline: true, hint: 'Peaks connected above this share are one hotspot' }),
    num('joinWithin', 'Join within', 1, 0, 4, 0.05, { inline: true, hint: 'Patches this many diameters apart are one' }),
    num('rival', 'Rival', 0.5, 0, 1, 0.01, { inline: true, hint: 'A second hotspot needs this share of the best peak' }),
    int('keep', 'Keep', -1, -1, 16, { inline: true, hint: "-1: the part's usual count; 0: all" }),
    num('minSize', 'Min size', 100, 0, 100000, 10, { inline: true, unit: A1000 }), num('tidy', 'Tidy', 0.5, 0, 1, 0.05, { inline: true }),
    num('even', 'Even first', 0.3, 0, 1, 0.05, { inline: true, hint: 'Weak stretches come up to the hot patches' }),
    num('evenRadius', 'Even radius', 75, 1, 1000, 5, { inline: true, unit: L1000 })],
  reads: () => [['count']],
  bypass: { map: 'map' },
  eval({ map: m, keepOut, rivals }, p, ctx) {
    const keep = p.keep < 0 ? ctx.read('count') ?? 1 : p.keep;
    const r = hotspot(m, { level: p.level, joinDown: p.joinDown, joinWithin: p.joinWithin, rival: p.rival, keep, tidy: p.tidy, minCells: p.minSize * perUnit(m) ** 2,
      keepOut, rivals, even: p.even, evenRadius: Math.max(1, toCells(p.evenRadius, m, true)) });
    const joins = r.patches > r.count ? ` · ${r.patches} patches joined into ${r.count}` : '';
    ctx.info(r.count ? `${r.count} hotspot${r.count === 1 ? '' : 's'}, ${r.values.map((x) => x.toFixed(2)).join(', ')}${joins}` : 'no hotspot');
    return { map: r.map, peaks: r.peaks, count: r.count, best: r.best, cleanliness: r.share * r.best };
  },
});
export const evenNode = unary('map.even', 'Even', 'Weak but real heat comes up to its hot patches; the empty background stays.',
  [num('radius', 'Radius', 75, 1, 1000, 5, { inline: true, unit: L1000 }), num('floor', 'Floor', 0.15, 0, 1, 0.01, { inline: true, hint: 'Under this share of the peak nothing is lifted' }),
    num('amount', 'Amount', 1, 0, 1, 0.05, { inline: true })], evenHeat,
  { icon: 'levels', aliases: ['compress', 'compressor', 'auto gain', 'agc', 'normalize', 'flatten'], eval: ({ map: m }, p) => ({ map: evenHeat(m, { ...p, radius: Math.max(1, toCells(p.radius, m, true)) }) }) });
export const claimedSource = defineNode({
  type: 'src.claimed', title: 'Claimed', group: `${G} · sources`, icon: 'layers',
  help: 'What the parts before this one in its flow have taken: never seed or grow here.',
  ins: [], outs: [map()], params: [],
  reads: () => [['claimed'], ['size']],
  eval(_in, _p, ctx) {
    const c = ctx.read('claimed'), size = ctx.read('size');
    if (c?.by?.length) ctx.info(`claimed by ${c.by.join(', ')}`);
    return { map: c?.map ?? makeMap(size?.w || 1, size?.h || 1) };
  },
});

export const samNode = defineNode({
  type: 'map.sam', title: 'SAM', group: G, icon: 'wand', ownGrids: true,
  help: "SAM's mask from the prompt on the picture's real edges; Avoid gives negative points. Runs on the GPU, async.",
  aliases: ['segment', 'outline', 'edges', 'sam 2'],
  ins: [map('prompt', { required: true, label: 'Prompt' }), map('box', { label: 'Box' }), map('expect', { label: 'Expect' }), map('avoid', { label: 'Avoid' }),
    ...Array.from({ length: VARIADIC - 1 }, (_, i) => map(`avoid${i + 2}`, { label: `Avoid ${i + 2}`, more: true }))],
  outs: [map('map'), numberOut('score'), map('shown', { label: 'Prompt' })],
  version: 2,
  migrate: (p, tv) => (tv < 2 ? { ...p, leash: 0, pick: p.pick ?? 'best', passes: 1, correct: 0 } : p),   // chains from before: as they were
  params: [
    choice('mode', 'Prompt', 'both', [{ value: 'both', label: 'box + points' }, { value: 'box', label: 'box' }, { value: 'points', label: 'points' }], { inline: true }),
    int('points', 'Points', 3, 1, 10, { inline: true }), int('negatives', 'Negatives', 4, 0, 10, { inline: true, hint: 'From Avoid, and a ring at the leash around Expect' }),
    choice('per', 'Masks', 'island', [{ value: 'island', label: 'one per island' }, { value: 'all', label: 'one for all' }], { inline: true }),
    choice('pick', 'Take', 'match', [{ value: 'match', label: 'best match' }, { value: 'best', label: 'best score' }, { value: 'smallest', label: 'smallest' }, { value: 'largest', label: 'largest' },
      { value: 'c1', label: 'candidate 1' }, { value: 'c2', label: 'candidate 2' }, { value: 'c3', label: 'candidate 3' }], { inline: true, hint: 'Best match: closest to Expect, at most Cap x its size' }),
    num('cap', 'Cap', 3, 1, 20, 0.5, { inline: true, hint: 'Best match never takes more than this x Expect' }),
    num('leash', 'Leash', 100, 0, 1000, 5, { inline: true, unit: L1000, hint: 'The answer stays this close to Expect (or the prompt); 0: off' }),
    int('correct', 'Correct', 1, 0, 3, { inline: true, hint: 'Retries checked against Expect: points added where it missed or spilled' }),
    int('passes', 'Passes', 2, 1, 3, { inline: true, hint: 'Pass 2 asks again with pass 1 as the mask prompt' }),
    choice('merge', 'Overlaps', 'merge', [{ value: 'merge', label: 'one part' }, { value: 'apart', label: 'kept apart' }], { inline: true, hint: 'Answers overlapping this much are one part' }),
    num('iou', 'Overlap', 0.5, 0.05, 1, 0.05, { inline: true }),
    int('slot', 'Slot', 1, 0, 2147483647, { seed: true, hidden: true }),   // this node's own request line: a newer ask replaces its older one
  ],
  reads: (p) => [['sam', p.slot], ['claimed'], ['size']],
  bypass: { map: 'prompt' },
  eval(ins, p, ctx) {
    const prompt = ins.prompt, avs = [ins.avoid, ...Array.from({ length: VARIADIC - 1 }, (_, i) => ins[`avoid${i + 2}`])].filter(Boolean);
    const claimed = ctx.read('claimed')?.map;   // the parts decided before this one in its flow: never grown into
    if (claimed) avs.push(claimed);
    if (p.leash > 0 && p.negatives > 0) avs.push(leashRing(ins.expect || prompt, p.leash));   // the fence: negatives at the leash
    const avoidMap = avs.length > 1 ? combineAll(avs) : avs[0] || null;   // several rivals: negatives from all of them
    const svc = ctx.read('sam', p.slot), size = ctx.read('size'), prompts = samPrompts(prompt, avoidMap, p);
    if (ins.box && p.mode !== 'points') for (const q of prompts) q.box = boxOf(ins.box, q) ?? q.box;   // Box: the box from that map
    const sw = Math.max(prompt.w, size?.w || 0), sh = Math.max(prompt.h, size?.h || 0), shown = promptMap(prompts, sw, sh);
    const out = (m) => ({ ...m, shown });
    if (!prompts.length) return out({ map: prompt, score: 0 });
    if (!svc) { ctx.warn('SAM is not available here: the prompt passes'); return out({ map: prompt, score: 0 }); }
    const placed = prompts.reduce((n, q) => n + q.pos.length, 0), want = p.mode === 'box' ? 0 : p.points * prompts.length;
    if (placed < want) ctx.warn(placed <= prompts.length && components(prompt).some((c) => c.cells.length < 12) ? `prompt ${Math.min(...components(prompt).map((c) => c.cells.length))} px: too small to place ${p.points} points` : `${placed} of ${want} points placed`);
    const r = svc.ask(prompts, SAM_PICKS.includes(p.pick) ? p.pick : 'best');   // {answers} | {pending, last?} | {error}
    if (r.answers) {
      // one pass: a candidate per answer (offset: that many smaller), merged, leashed, checked against Expect
      const pass = (answersIn, leash, offset = 0) => {
        const took = [], idx = [], answers = answersIn.map((a) => {
          if (!a?.cands?.length) return a;
          const k = Math.max(0, samChoose(a.cands, p.pick, ins.expect, p.cap) - offset);
          took.push(`${k + 1} of ${a.cands.length}`); idx.push(k);
          return { map: a.cands[k].map, score: a.cands[k].score };
        });
        const s = samMerge(prompt, answers, size, { merge: p.merge !== 'apart', iou: p.iou });
        let map = s.map, cut = 0;
        if (leash > 0) {   // never farther than the leash from what it grew from
          const from = ins.expect || prompt, F2 = from.w === map.w && from.h === map.h ? from : resize(from, map.w, map.h);
          const L = Math.max(1, toCells(leash, map, true)), D = distanceIn(map.w, map.h, (i) => F2.v[i] < 0.5, false);
          const v = Float32Array.from(map.v, (x, i) => (D[i] <= L ? x : 0)), before = onCount(map);
          map = { ...map, v }; cut = before ? 1 - onCount(map) / before : 0;
        }
        const c = ins.expect ? check(map, ins.expect, { rivals: claimed || null, reach: toCells(p.leash > 0 ? p.leash : 100, map, true) }) : null;
        return { map, score: s.score, took, idx, merged: s.merged, cut, c };
      };
      // the refine pass: each prompt again with its own chosen answer as the mask prompt, the box and points from that answer
      let use = r.answers, refined = '';
      for (let k = 1; k < p.passes; k++) {
        const qs2 = prompts.map((q, i) => {
          const a = use[i], m = a?.cands?.length ? a.cands[Math.max(0, samChoose(a.cands, p.pick, ins.expect, p.cap))].map : a?.map;
          const on = m ? [...m.v.keys()].filter((j) => m.v[j] >= 0.5) : [];
          if (!on.length) return q;
          let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
          for (const j of on) { const x = j % m.w, y = (j - x) / m.w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          const pos = spreadByDepth(m, on, p.points, { spacing: Math.max(2, eqRadius(on) * 0.3) }).map(([x, y]) => [(x + 0.5) / m.w, (y + 0.5) / m.h]);
          return { pos, neg: q.neg, box: p.mode === 'points' ? null : [x0 / m.w, y0 / m.h, (x1 + 1) / m.w, (y1 + 1) / m.h], mask: { w: m.w, h: m.h, v: m.v } };
        });
        const rr = svc.ask(qs2, SAM_PICKS.includes(p.pick) ? p.pick : 'best');
        if (!rr.answers) { refined = rr.error ? `refine failed: ${rr.error}` : 'refining'; break; }
        use = rr.answers; refined = `${k + 1} passes`;
        for (let i = 0; i < qs2.length; i++) prompts[i] = qs2[i];
      }
      const first = pass(use, p.leash);
      let best = first, leash = p.leash, qs = prompts, story = '', n = 1;
      // Correct: bounded retries, each one a visible prompt; never a worse answer than the first; not on a pass still being refined
      for (let k = 0; k < p.correct && refined !== 'refining' && best.c && best.c.state !== 'ok' && best.c.state !== 'empty'; k++) {
        const bad = best.c.state, over = /^overgrown|^spill/.test(bad);
        if (over && best.idx.some((x) => x > 0)) {   // a smaller candidate already cached: no new request
          const t = pass(r.answers, leash, 1);
          n++;
          if (t.c.verdict > best.c.verdict) { best = t; story = 'smaller candidate'; if (t.c.state === 'ok') break; }
        }
        const add = over ? (bad.startsWith('spill') ? best.c.spillMap : best.c.overgrown) : best.c.missed;
        // a missed region's point: its Inscribed center (a ragged patch gets it in the middle); a negative: the region's deepest cell
        const pts = components(add).sort((a, b) => b.cells.length - a.cells.length).slice(0, 2).map((cc) => {
          if (!over) { const v = new Float32Array(add.v.length); for (const i of cc.cells) v[i] = 1; const { cx, cy } = inscribed(like(add, v)).info; return [cx, cy]; }
          const i = deepestCell(add, cc.cells);
          return [((i % add.w) + 0.5) / add.w, (Math.floor(i / add.w) + 0.5) / add.h];
        });
        if (!pts.length) break;
        qs = qs.map((q) => ({ ...q, pos: over ? q.pos : [...q.pos, ...pts.filter((pt) => nearestPrompt(qs, pt) === q)], neg: over ? [...q.neg, ...pts.filter((pt) => nearestPrompt(qs, pt) === q)] : q.neg,
          box: !over && q.box ? growBox(q.box, pts.filter((pt) => nearestPrompt(qs, pt) === q)) : q.box }));
        if (over && leash > 0) leash *= 0.7;
        const rr = svc.ask(qs, SAM_PICKS.includes(p.pick) ? p.pick : 'best');
        if (!rr.answers) { story = rr.error ? `retry failed: ${rr.error}` : 'correcting'; break; }
        const t = pass(rr.answers, leash);
        n++;
        if (!(t.c.verdict > best.c.verdict)) { story ||= 'no better'; break; }
        best = t; story = t.c.state === 'ok' ? 'corrected' : t.c.state;
      }
      const m = { map: best.map, score: best.score };
      const passes = story ? ` · ${n} pass${n === 1 ? '' : 'es'}: ${first.c.state}, ${story}` : '';
      const notes = [refined, best.took.length ? `candidate ${best.took.join(', ')}` : '', best.merged ? `${best.merged} merged as one part` : '', best.cut > 0.005 ? `leash cut ${Math.round(best.cut * 100)}%` : '',
        best.c ? `check ${best.c.verdict.toFixed(2)}${passes}` : ''].filter(Boolean);
      if (notes.length) ctx.info(notes.join(' · '));
      if (best !== first || story === 'correcting') shownRetry(shown, qs);
      svc.keep?.(m);
      return out(m);
    }
    ctx.warn(r.error ? `SAM: ${r.error}; the prompt passes` : 'SAM running');
    return out(r.last || { map: prompt, score: 0 });
  },
});

/** The leash's fence: a two-cell ring at `leash` px@1000 outside a map's islands. */
function leashRing(m, leash) {
  const L = Math.max(1, toCells(leash, m, true)), D = distanceIn(m.w, m.h, (i) => m.v[i] < 0.5, false);
  return like(m, Float32Array.from(D, (d) => (d >= L && d < L + 2 ? 1 : 0)));
}
/** The cell of `cells` farthest inside them (their distance transform's peak). */
function deepestCell(m, cells) {
  const set = new Uint8Array(m.w * m.h);
  for (const i of cells) set[i] = 1;
  const D = distanceIn(m.w, m.h, (i) => !!set[i]);
  return cells.reduce((a, i) => (D[i] > D[a] ? i : a), cells[0]);
}
/** The prompt whose box (or first point) is nearest a point. */
function nearestPrompt(qs, [x, y]) {
  const c = (q) => (q.box ? [(q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2] : q.pos[0] || [0.5, 0.5]);
  return qs.reduce((a, q) => (Math.hypot(c(q)[0] - x, c(q)[1] - y) < Math.hypot(c(a)[0] - x, c(a)[1] - y) ? q : a), qs[0]);
}
const growBox = (b, pts) => pts.reduce((o, [x, y]) => [Math.min(o[0], x - 0.01), Math.min(o[1], y - 0.01), Math.max(o[2], x + 0.01), Math.max(o[3], y + 0.01)], b);
/** A retry's prompts drawn over the first ones (the Prompt output shows the last asked). */
function shownRetry(shown, qs) { const m = promptMap(qs, shown.w, shown.h); for (let i = 0; i < m.v.length; i++) shown.v[i] = Math.max(shown.v[i], m.v[i]); }
/** The box of the Box map's island overlapping a prompt's box (else of all of it): [x0, y0, x1, y1] 0..1, or null when empty. */
function boxOf(m, q) {
  const cs = components(m);
  if (!cs.length) return null;
  const bb = (cells) => { let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1; for (const i of cells) { const x = i % m.w, y = (i - x) / m.w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0 / m.w, y0 / m.h, (x1 + 1) / m.w, (y1 + 1) / m.h]; };
  const boxes = cs.map((c) => bb(c.cells)), hit = q.box && boxes.find((b) => b[0] < q.box[2] && b[2] > q.box[0] && b[1] < q.box[3] && b[3] > q.box[1]);
  return hit || bb(cs.flatMap((c) => c.cells));
}
export const checkNode = defineNode({
  type: 'map.check', title: 'Check', group: G, icon: 'check', ownGrids: true,
  help: 'Did it grow too big, did it miss part, did it spill onto a rival: a verdict 0..1.',
  aliases: ['verdict', 'feedback', 'qa', 'trust', 'validate'],
  ins: [map('result', { required: true, label: 'Result' }), map('heat', { required: true, label: 'Heat' }), map('rivals', { label: 'Rivals' })],
  outs: [numberOut('verdict'), numberOut('covered'), numberOut('supported'), numberOut('growth'), numberOut('spill'),
    map('missed', { label: 'Missed' }), map('overgrown', { label: 'Overgrown' }), map('spillMap', { label: 'Spill' })],
  params: [num('low', 'Low heat', 0.2, 0, 1, 0.01, { inline: true, hint: 'Heat under this share of the peak supports nothing' }),
    num('tolerate', 'Growth', 0, 0, 50, 0.5, { inline: true, hint: '0: auto, the hot core grown by Reach' }),
    num('reach', 'Reach', 100, 0, 1000, 5, { inline: true, unit: L1000, hint: 'How far past the hot core the part may reach' }),
    num('want', 'Covered', 0.7, 0, 1, 0.05, { inline: true, hint: 'The share of the heat a good result covers' })],
  reads: () => [['claimed'], ['section']],
  eval({ result, heat, rivals }, p, ctx) {
    const cl = ctx.read('claimed'), sec = ctx.read('section');
    let rv = rivals || cl?.map || null;
    if (rv && sec) { const S = resize(sec, rv.w, rv.h); rv = like(rv, Float32Array.from(rv.v, (x, i) => (S.v[i] >= 0.5 || (S.v[i] > 0 && S.v[i] >= x) ? 0 : x))); }   // where the inner section is the rival: never spill
    const c = check(result, heat, { rivals: rv, low: p.low, tolerate: p.tolerate, want: p.want, reach: toCells(p.reach, result.w * result.h >= heat.w * heat.h ? result : heat, true) });
    const who = !rivals && cl?.by?.length ? ` into ${cl.by.join(', ')}` : '';
    ctx.info(`${c.state === 'spill' ? `spill${who}` : c.state} · ${c.verdict.toFixed(2)}`);
    return { verdict: c.verdict, covered: c.covered, supported: c.supported, growth: c.growth, spill: c.spill, missed: c.missed, overgrown: c.overgrown, spillMap: c.spillMap };
  },
});
/** Box mean of radius r (clipped at the edge) over an integral image. */
function boxMean(v, w, h, r) {
  const S = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += v[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r) + 1, y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r) + 1;
    out[y * w + x] = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
/** Guided filter: m smoothed within radius r cells while following the edges of guide (gray 0..1, resampled to m); eps (0..1,
 *  squared contrast) sets how strong an edge must be to be kept. Clamped 0..1. */
export function guided(m, guide, { radius = 4, eps = 0.01 } = {}) {
  const { w, h } = m, I = guide.w === w && guide.h === h ? guide.v : resize(guide, w, h).v, p = m.v, r = Math.max(1, Math.round(radius)), n = w * h;
  const II = new Float32Array(n), Ip = new Float32Array(n);
  for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
  const mI = boxMean(I, w, h, r), mp = boxMean(p, w, h, r), mII = boxMean(II, w, h, r), mIp = boxMean(Ip, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const vI = mII[i] - mI[i] * mI[i], cv = mIp[i] - mI[i] * mp[i]; a[i] = cv / (vI + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = boxMean(a, w, h, r), mb = boxMean(b, w, h, r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = clamp01(ma[i] * I[i] + mb[i]);
  return like(m, out);
}
/** Catmull-Rom weights at t in [0, 1). */
const cr = (t) => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
/** A map on a W x H grid: 'nearest' (the blocks kept), 'linear' (bilinear, pixel centers), 'smooth' (bicubic Catmull-Rom, 0..1). */
export function subdivideTo(m, W, H, blend = 'linear') {
  if (blend === 'linear') return resize(m, W, H);
  if (blend === 'nearest') {
    const out = new Float32Array(W * H);
    for (let Y = 0; Y < H; Y++) { const y = Math.min(m.h - 1, Math.floor(((Y + 0.5) * m.h) / H)); for (let X = 0; X < W; X++) out[Y * W + X] = m.v[y * m.w + Math.min(m.w - 1, Math.floor(((X + 0.5) * m.w) / W))]; }
    return { w: W, h: H, v: out, cell: (m.cell ?? 1) * (W / m.w) * (H / m.h) };
  }
  const { w, h, v } = m, out = new Float32Array(W * H), at = (x, y) => v[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let Y = 0; Y < H; Y++) {
    const sy = ((Y + 0.5) * h) / H - 0.5, y0 = Math.floor(sy), wy = cr(sy - y0);
    for (let X = 0; X < W; X++) {
      const sx = ((X + 0.5) * w) / W - 0.5, x0 = Math.floor(sx), wx = cr(sx - x0);
      let s = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += wy[j] * wx[i] * at(x0 - 1 + i, y0 - 1 + j);
      out[Y * W + X] = clamp01(s);
    }
  }
  return { w: W, h: H, v: out, cell: (m.cell ?? 1) * (W / w) * (H / h) };
}
export const pictureSource = defineNode({
  type: 'src.picture', title: 'Picture', group: `${G} · sources`, icon: 'image',
  help: "The picture's brightness at the mask grid: a guide whose edges Guided and Upscale follow.",
  aliases: ['image', 'photo', 'guide', 'luminance', 'gray'],
  ins: [], outs: [map()], params: [],
  reads: () => [['picture_px'], ['size']],
  eval(_in, _p, ctx) {
    const px = ctx.read('picture_px'), size = ctx.read('size');
    if (!px?.data || !size?.w) { ctx.warn('no picture pixels here (only the picture on screen has them)'); return { map: makeMap(size?.w || 1, size?.h || 1) }; }
    return { map: pictureGray(px, size.w, size.h) };
  },
});
/** RGBA pixels {w, h, data} as brightness 0..1 at W x H (each cell the mean of the pixels it covers, Rec. 709 weights). */
export function pictureGray(px, W, H) {
  const v = new Float32Array(W * H), n = new Float32Array(W * H);
  for (let y = 0; y < px.h; y++) { const Y = Math.min(H - 1, Math.floor((y * H) / px.h)); for (let x = 0; x < px.w; x++) { const X = Math.min(W - 1, Math.floor((x * W) / px.w)), o = (y * px.w + x) * 4; v[Y * W + X] += (0.2126 * px.data[o] + 0.7152 * px.data[o + 1] + 0.0722 * px.data[o + 2]) / 255; n[Y * W + X]++; } }
  for (let i = 0; i < v.length; i++) v[i] = n[i] ? v[i] / n[i] : 0;
  return { w: W, h: H, v, cell: 1 };
}
export const guidedNode = defineNode({
  type: 'map.guided', title: 'Guided', group: G, icon: 'smooth',
  help: 'Smooths the map but keeps the edges of Guide (the Picture): a mask that snaps to real edges.',
  aliases: ['guided filter', 'edge aware', 'joint bilateral', 'snap to edges'],
  ins: [map('map', req), map('guide', { required: true, label: 'Guide' })], outs: [map()],
  params: [num('radius', 'Radius', 12.5, 0.5, 200, 0.5, { inline: true, unit: L1000 }), num('eps', 'Edge', 0.01, 0.0001, 1, 0.001, { inline: true, hint: 'Lower keeps fainter edges' })],
  bypass: { map: 'map' },
  eval: ({ map: m, guide }, p) => ({ map: guided(m, guide, { radius: Math.max(1, toCells(p.radius, m, true)), eps: p.eps }) }),
});
export const subdivideNode = defineNode({
  type: 'map.subdivide', title: 'Subdivide', group: G, icon: 'grid',
  help: 'A finer grid, never past the mask grid; Blend fills the new cells.',
  aliases: ['refine grid', 'upsample', 'finer', 'resolution', 'double'],
  ins: [map('map', req), map('guide', { label: 'Guide' })], outs: [map()], ownGrids: true,
  params: [choice('factor', 'Factor', '2', [{ value: '2', label: '2 x' }, { value: '3', label: '3 x' }, { value: '4', label: '4 x' }], { inline: true }),
    choice('blend', 'Blend', 'linear', [{ value: 'nearest', label: 'nearest' }, { value: 'linear', label: 'linear' }, { value: 'smooth', label: 'smooth' }, { value: 'guided', label: 'guided' }], { inline: true, hint: 'Nearest keeps a binary mask hard; guided needs Guide' })],
  reads: () => [['size']],
  bypass: { map: 'map' },
  eval({ map: m, guide }, p, ctx) {
    const size = ctx.read('size'), f2 = Number(p.factor) || 2;
    if (p.blend === 'guided' && !guide) ctx.warn('guided needs a Guide: linear used');
    let W = m.w * f2, H = m.h * f2, capped = false;
    if (size?.w && (W >= size.w || H >= size.h)) { W = Math.max(m.w, size.w); H = Math.max(m.h, size.h); capped = true; }
    let out = W === m.w && H === m.h ? m : subdivideTo(m, W, H, p.blend === 'guided' ? 'linear' : p.blend);
    if (p.blend === 'guided' && guide && out !== m) out = guided(out, guide, { radius: Math.max(1, Math.round(f2)), eps: 0.01 });
    const left = size?.w ? Math.max(0, Math.floor(Math.log2(Math.min(size.w / W, size.h / H)) + 1e-9)) : 0;
    ctx.info(capped ? `capped at ${W} x ${H}` : `${W} x ${H} · ${left} left`);
    return { map: out };
  },
});
/** The SAM params Grow runs with (and its recipe writes): the SAM node's own defaults, Grow's points, negatives and leash. */
export const growSam = (p) => ({ ...Object.fromEntries(samNode.params.filter((q) => !q.hidden).map((q) => [q.key, q.default])), points: p.points, negatives: p.negatives, leash: p.leash });
export const growNode = defineNode({
  type: 'map.grow', title: 'Grow', group: G, icon: 'wand', ownGrids: true,
  help: 'SAM grown from the clean heat blob: a Core seed, the blob as Box and Expect, the leash. Runs on the GPU.',
  aliases: ['grow', 'sam seed', 'seed and grow', 'segment from blob'],
  ins: [map('map', { required: true, label: 'Blob' }), map('avoid', { label: 'Avoid' })], outs: [map('map'), numberOut('score'), map('shown', { label: 'Prompt' })],
  params: [num('depth', 'Seed depth', 0.3, 0, 1, 0.05, { inline: true, hint: 'The seed: cells this deep in the blob' }),
    int('points', 'Points', 3, 1, 10, { inline: true }),
    num('leash', 'Leash', 100, 0, 1000, 5, { inline: true, unit: L1000, hint: 'How far past the blob it may grow; 0: off' }),
    int('negatives', 'Negatives', 4, 0, 10, { inline: true }),
    int('slot', 'Slot', 1, 0, 2147483647, { seed: true, hidden: true })],
  reads: (p) => [['sam', p.slot], ['claimed'], ['size']],
  bypass: { map: 'map' },
  eval({ map: m, avoid }, p, ctx) {
    const blob = { ...m, v: Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0)) }, seed = core(blob, { depth: p.depth });
    return samNode.eval({ prompt: seed, box: blob, expect: blob, avoid }, { ...growSam(p), slot: p.slot }, ctx);
  },
});
export const ringNode = defineNode({
  type: 'map.ring', title: 'Ring', group: G, icon: 'frame',
  help: 'A band around each island, Gap away and Width wide: Avoid for SAM, a fence.',
  aliases: ['band', 'halo', 'fence', 'border', 'outline'],
  ins: [map('map', req)], outs: [map()],
  params: [num('gap', 'Gap', 12.5, 0, 500, 0.5, { inline: true, unit: L1000 }), num('width', 'Width', 25, 0.5, 500, 0.5, { inline: true, unit: L1000 })],
  bypass: { map: 'map' },
  eval({ map: m }, p) {
    const bin = { ...m, v: Float32Array.from(m.v, (x) => (x >= 0.5 ? 1 : 0)) }, g = toCells(p.gap, m), wd = Math.max(1, toCells(p.width, m, true));
    const inner = g > 0 ? morph(bin, { op: 'grow', cells: g }) : bin, outer = morph(bin, { op: 'grow', cells: g + wd });
    return { map: like(m, Float32Array.from(outer.v, (x, i) => (x >= 0.5 && inner.v[i] < 0.5 ? 1 : 0))) };
  },
});
export const MAP_NODES = [heatSource, bodySource, paintedSource, partSource, othersSource, claimedSource, rangeNode, trimNode, gainNode, smoothNode, thresholdNode, islandsNode,
  morphNode, closeOpenNode, fillNode, medianNode, evenNode, hotspotNode, coreNode, massNode, inscribedNode, smoothEdgeNode, wrapNode, simplifyNode, combineNode, exclusiveNode, avoidNode, upscaleNode, bridgeNode, behindNode, pictureSource, guidedNode, subdivideNode, ringNode, checkNode, samNode, growNode, maskOut];

/** The mask chains' registry: the map nodes and their painter sources only. */
export const createMaskCatalog = () => createRegistry(MAP_NODES);
