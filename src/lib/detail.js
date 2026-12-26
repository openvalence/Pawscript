// detail.js -- where a half-stroke's Detail setting comes from, and Simplify to it (paw-izk). Pure (test/detail.test.mjs).
// Owner: "the detail I think should be a default setting across an entire scene, then adjustable per cut or area".
// The document's Detail (T.detail, app.doc.detail; Task 5.1: read here as one list, no scenes):
//   {shape?, sens?, spans: [{t0, t1, shape, sens}]}   (lib/stroke-shape.js shapes; absent = SHAPE: By render, 50 since paw-na9u)
// shape / sens = the default; spans = overrides with absolute times (like modifier spans, timeline/mods.js): one with
// exactly a shot's times is that shot's override ("per cut"), any other an area override. A moved cut keeps them where
// they were (a shot override then reads as an area). Setting an override over a span replaces whatever overrides were
// under it.
import { SHAPE, shapeClean, shapeFit, heldArrival } from './stroke-shape.js';
import { turns } from './edit/strokes.js';

const fin = Number.isFinite;
const same = (a, b) => a.shape === b.shape && a.sens === b.sens;
/** A stored `detail` cleaned: {shape?, sens?, spans?} or undefined (nothing differs from the defaults). */
export function detailClean(d) {
  if (!d || typeof d !== 'object') return undefined;
  const out = {};
  if (d.shape !== undefined || d.sens !== undefined) { const b = shapeClean(d); if (!same(b, SHAPE)) Object.assign(out, b); }
  const spans = (Array.isArray(d.spans) ? d.spans : []).filter((s) => fin(s?.t0) && fin(s?.t1) && s.t1 > s.t0)
    .map((s) => ({ t0: Math.round(s.t0), t1: Math.round(s.t1), ...shapeClean(s) })).sort((a, b) => a.t0 - b.t0);
  if (spans.length) out.spans = spans;
  return Object.keys(out).length ? out : undefined;
}
/** The settings over [t0, t1) for strokes.js `shapes` (later entries win): the default over all of it, then the overrides
 *  that meet it, clipped. No window: the default over all time. */
export function detailSpans(detail, t0 = -Infinity, t1 = Infinity) {
  if (!(t1 > t0)) return [];
  const d = detailClean(detail) || {}, def = shapeClean(d.shape ? d : SHAPE);
  return [{ t0, t1, shape: def.shape, sens: def.sens },
    ...(d.spans || []).filter((s) => s.t1 > t0 && s.t0 < t1).map((s) => ({ t0: Math.max(s.t0, t0), t1: Math.min(s.t1, t1), shape: s.shape, sens: s.sens }))];
}
/** What governs time t: the override over it ({t0, t1, shape, sens}), else the default ({shape, sens}: no times). */
export function detailAt(detail, t) {
  const d = detailClean(detail) || {};
  return d.spans?.findLast((s) => t >= s.t0 && t < s.t1) ?? shapeClean(d.shape ? d : SHAPE);
}
/** spans with [t0, t1) taken out (trimmed / split). */
const cut = (spans, t0, t1) => spans.flatMap((s) => (s.t1 <= t0 || s.t0 >= t1 ? [s] : [...(s.t0 < t0 ? [{ ...s, t1: t0 }] : []), ...(s.t1 > t1 ? [{ ...s, t0: t1 }] : [])]));
/**
 * Task 2.4: the document's Detail ({shape?, sens?, spans}: app.doc.detail) set. span null: the default (setting null =
 * back to the defaults); span {t0, t1}: an override there (setting null = the overrides under it removed: back to the
 * default). -> a new detail ({spans} always), or the same object when nothing changes.
 */
export function setDetailIn(detail, span, setting) {
  const cur = detailClean(detail), d = cur || {};
  let next;
  if (!span) next = { ...(setting ? shapeClean(setting) : {}), spans: d.spans };
  else {
    const a = Math.round(span.t0), b = Math.round(span.t1);
    if (!(b > a)) return detail;
    const spans = cut(d.spans || [], a, b);
    if (setting) spans.push({ t0: a, t1: b, ...shapeClean(setting) });
    next = { ...(d.shape ? { shape: d.shape, sens: d.sens } : {}), spans };
  }
  next = detailClean(next);
  return JSON.stringify(next) === JSON.stringify(cur) ? detail : { spans: [], ...next };
}
/**
 * Simplify to this detail: the points of `script` inside [t0, t1] re-fitted to the stroke-shape model. Turns = the
 * zig-zag turns (lib/edit/strokes.js) of at least minProm pos (default: 10 % of the span's p5..p95, at least 4), kept
 * exactly (time and depth); between them at most one midpoint per half-stroke and one hold per turn, chosen among the
 * existing points by the setting at their time (at: lib/stroke-shape.js shapeAt). The span's first and last points
 * stay. -> a new script (the same array when there is nothing to do).
 */
export function simplifyScript(script, t0, t1, at, { minProm = null, minIntervalMs = 60, maxSpeed = 0 } = {}) {
  let ia = script.findIndex((p) => p.at >= t0), ib = script.findLastIndex((p) => p.at <= t1);
  if (ia < 0 || ib - ia < 2) return script;
  const seg = script.slice(ia, ib + 1), pos = seg.map((p) => p.pos), sorted = [...pos].sort((a, b) => a - b);
  const P = minProm ?? Math.max(4, 0.1 * (sorted[Math.floor(0.95 * (sorted.length - 1))] - sorted[Math.floor(0.05 * (sorted.length - 1))]));
  const T = turns(seg, P), L = T.length > 2 ? T[T.length - 2].i : -1;
  // a move that ends held to the span's end: its arrival stays a turn (as the strokes step makes it; 120 = its minMs)
  const m = L >= 0 && Math.abs(pos[L] - pos[pos.length - 1]) >= P ? heldArrival(seg.map((p) => p.at), pos, L, 120) : -1;
  const anchors = [...new Set([0, ...T.map((x) => x.i), ...(m > 0 ? [m] : []), seg.length - 1])].sort((a, b) => a - b);
  const fit = shapeFit(seg.map((p) => p.at), pos, anchors, new Set(anchors), at, { minIntervalMs, maxSpeed, quant: false });
  const pts = [];
  for (const q of fit) if (!pts.length || seg[q.i].at > pts[pts.length - 1].at) pts.push({ at: seg[q.i].at, pos: q.why === 'mid' ? seg[q.i].pos : Math.round(q.pos) });   // a kept midpoint keeps its own level
  return pts.length === seg.length && pts.every((p, k) => p.pos === seg[k].pos) ? script : [...script.slice(0, ia), ...pts, ...script.slice(ib + 1)];
}
