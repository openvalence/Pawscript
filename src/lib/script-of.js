// script-of.js -- the script at time t (paw-x7w7): ONE accessor for what is drawn, edited, played, analyzed and written.
//
//   doc.axes[axis]   the BAKED points: permanent. No run, fusion, derive, anchor, range or flip change ever alters them. What
//                    Accept wrote before paw-x7w7 is baked as it is, byte for byte.
//   live             every piece of a shot (a run range's part of it; a project before ranges: the whole shot, its link's run)
//                    with NO baked points in it whose run has points there plays that run's derived points, recomputed whenever
//                    anything they come from changes; then (stroke) the fills, bridges, holds and positioning eases over spans
//                    with no baked points. Per piece: baked wins; live elsewhere; untracked gaps are the base as before.
//
// scriptOf(app, axis) = the base with the live spans in (composeLive), the same array while nothing changes it. The tracking
// store computes it (tracking.svelte.js liveOf, registered as app.liveOf; one memo per app and axis); without that store it is
// doc.axes[axis] itself. lib/finish.js finalOf / finalAxes evaluate autorange + modifiers over it: what plays and exports.
//
// Writes: app.edit(label, axis, next) settles `next` (settleEdit): every region an edit left as it was keeps the base there (a
// live piece stays live, a baked one keeps its points exactly), every region it changed takes the edit. So an edit computed from
// scriptOf that touches a live piece BAKES that piece in the same undo step; untouched live pieces stay live. Bake (bakeSpans)
// copies live points into the base; Unbake (unbakeRanges) removes a piece's baked points: the run plays there again.
import { lowerBound, isValid, normalize, slice, cleanMicro, MICRO } from './core/script.js';
import { acceptGhost } from '../features/tracking/accept.js';
import { handScript } from './hand.js';
import { cutsOf, cutMoves, followCuts } from './join.js';
import { cutRangeAt, rangeAt } from './run-ranges.js';

const EMPTY = Object.freeze([]);
/** Points of s in [t0, t1). */
export const hasIn = (s, t0, t1) => { const k = lowerBound(s || EMPTY, t0); return k < (s?.length || 0) && s[k].at < t1; };
const part = (s, t0, t1) => s.slice(lowerBound(s, t0), lowerBound(s, t1));
export const same = (a, b) => a === b || (a.length === b.length && a.every((p, k) => p.at === b[k].at && p.pos === b[k].pos));

/** The script of `axis` as it plays before autorange / modifiers: baked points + live spans (raw: those, or the caller's own
 *  with more spliced in, e.g. a running trace; paw-7p1h), the hand modifiers over the stroke. Never null. */
export function scriptOf(app, axis = app.doc.activeAxis, raw = rawScriptOf(app, axis)) {
  return axis === 'stroke' ? handScript(raw, app.doc.fx) : raw;   // paw-1292.4: hand edits kept as modifiers play here (lib/hand.js)
}
/** scriptOf without the hand modifiers: what settleEdit compares against (baked + live). */
export const rawScriptOf = (app, axis = app.doc.activeAxis) => app.liveOf?.(axis)?.script ?? app.doc.axes?.[axis] ?? EMPTY;
/** The axis playback sends to the device (playback.svelte.js #script): stroke when there is one, else the active axis. */
export const playedAxis = (app) => ('stroke' in (app.doc.axes || {}) || scriptOf(app, 'stroke').length ? 'stroke' : app.doc.activeAxis);
/** Every axis of the document as scriptOf gives it: {axis: Script} (for code that reads a doc-shaped object), a stroke only a run plays too. */
export const axesOf = (app) => Object.fromEntries([...new Set([...(scriptOf(app, 'stroke').length ? ['stroke'] : []), ...Object.keys(app.doc.axes || {})])].map((a) => [a, scriptOf(app, a)]));
/** The live part of `axis`: {script (= scriptOf), spans [{t0, t1, kind: 'run' | 'fill', id?, name, shot?}]} | null (nothing live). */
export const liveOf = (app, axis = app.doc.activeAxis) => app.liveOf?.(axis) ?? null;

/** What of a run's `script` its piece [t0, t1) plays: 'nopoints' (it has none there), 'baked' (one baked point in the piece is enough:
 *  baked goes per piece, paw-40ps), 'empty' (baked empty), else 'run'. */
export const pieceBy = (script, base, empty, t0, t1) => (!hasIn(script, t0, t1) ? 'nopoints' : hasIn(base, t0, t1) ? 'baked' : emptyIn(empty, t0, t1) ? 'empty' : 'run');
/**
 * The live spans in the order they apply. shots [{start_ms, end_ms}], base (doc.axes[axis]), runOf(i) -> the ghost
 * ({id, name, script}) shot i plays from on this axis | null, or (paw-1ysd, run ranges) [{t0, t1, g}] pieces of the shot, selected: the run ghost used when there are no shots,
 * bridges [{t0, t1, script, mode}] (fills, holds, eases; stroke only), empty [{t0, t1}] this axis's spans baked EMPTY
 * (paw-q8jh: every point of a live piece deleted: nothing plays there). A piece / bridge with baked points, or baked empty, is skipped.
 */
export function liveSpans({ shots = [], base = EMPTY, runOf = () => null, selected = null, bridges = [], empty = EMPTY }) {
  const out = [], baked = (a, b) => hasIn(base, a, b) || emptyIn(empty, a, b);
  if (!shots.length && selected?.script?.length) {
    const s = selected.script, t0 = s[0].at, t1 = s[s.length - 1].at + 1;
    if (!baked(t0, t1)) out.push({ t0, t1, script: s, kind: 'run', id: selected.id, name: selected.name });
  }
  // paw-40ps: baked per PIECE (a run range's part of the shot): an edit or a Bake of one piece leaves the shot's other pieces
  // live. A project before ranges has one piece per shot (its link's run over the whole shot): per shot, as before.
  // paw-3ga3: span edges on the integer ms the points use (a cut at a fractional ms, from an old or hand-made file, left the
  // point at its floor in neither shot: a 1 ms hole at every such cut)
  shots.forEach((sh, i) => {
    const t0 = Math.round(sh.start_ms), t1 = Math.round(sh.end_ms);
    if (!(t1 > t0)) return;
    const r = runOf(i), pieces = Array.isArray(r) ? r : r ? [{ t0, t1, g: r }] : [];
    for (const { t0: a, t1: b, g, join } of pieces) {
      const p0 = Math.max(t0, Math.round(a)), p1 = Math.min(t1, Math.round(b));
      if (p1 > p0 && g && pieceBy(g.script, base, empty, p0, p1) === 'run') out.push({ t0: p0, t1: p1, script: g.script, kind: 'run', id: g.id, name: g.name, shot: i, ...(join != null ? { join } : {}) });
    }
  });
  for (const b of bridges || []) { const t0 = Math.round(b.t0), t1 = Math.round(b.t1); if (b.script?.length && t1 > t0 && !baked(t0, t1)) out.push({ t0, t1, script: b.script, kind: 'fill', name: b.mode || 'fill' }); }
  return out;
}

// ---- paw-q8jh: baked EMPTY. doc.bakedEmpty [{axis, t0, t1}] (undoable, the .pawproj extra `bakedEmpty`): a live piece whose
// every point an edit deleted is baked with nothing in it: nothing plays there, the Scenes row shows it baked, Unbake gives it
// back to its run. A baked-empty span that later gets points is just baked (the points decide); Unbake drops both. ----
/** Does a baked-empty span of `empty` ([{t0, t1}], one axis) overlap [t0, t1)? */
export const emptyIn = (empty, t0, t1) => !!empty?.length && empty.some((m) => m.t0 < t1 && m.t1 > t0);
/** paw-v5mu: a baked-empty span follows a cut edit (shots before -> after, the cuts join.js cutMoves pairs, cap as there): an
 *  edge on a cut that moved moves with it, so the span never reaches into the neighbor's piece; one on a cut taken away stays (a
 *  cut put back there finds it). -> list itself when nothing moves. */
export function followEmpty(list, before, after, cap) {
  const mv = list?.length ? cutMoves(cutsOf(before), cutsOf(after), cap) : null, to = (t) => mv.get(t) ?? t;
  if (!mv?.size || !list.some((m) => to(m.t0) !== m.t0 || to(m.t1) !== m.t1)) return list;
  return list.map((m) => (to(m.t0) !== m.t0 || to(m.t1) !== m.t1 ? { ...m, t0: to(m.t0), t1: to(m.t1) } : m)).filter((m) => m.t1 > m.t0);
}
/** paw-nln3e: baked goes per piece of a shot, so a cut that moves (or goes) between a baked and a live shot would bake the live one
 *  with the few baked points now on its side. The run's range over that cut is cut where the cut was: each side stays what it is.
 *  -> doc.runRanges itself when no such cut moved. */
function keepBaked(doc, before, after, cap) {
  const cuts = cutsOf(before), mv = doc.runRanges?.length ? cutMoves(cuts, cutsOf(after), cap) : null;
  let list = doc.runRanges;
  for (const [c, to] of mv || []) {
    const r = rangeAt(list, c), k = cuts.indexOf(c), a = Math.max(r?.t0 ?? c, cuts[k - 1] ?? -Infinity), b = Math.min(r?.t1 ?? c, cuts[k + 1] ?? Infinity);
    const baked = ([axis, s], t0, t1) => hasIn(s, t0, t1) || (to == null && emptyIn((doc.bakedEmpty || []).filter((m) => m.axis === axis), t0, t1));   // a moved cut takes a baked-empty edge along (followEmpty)
    if (a < c && c < b && Object.entries(doc.axes || {}).some((x) => baked(x, a, c) !== baked(x, c, b))) list = cutRangeAt(list, c);
  }
  return list;
}
/** paw-v5mu: a cut edit on doc (shots before -> after), inside its undo step: what hangs on a cut follows it (join.js followCuts)
 *  and so do the baked-empty spans' edges (followEmpty); a baked shot and a live one stay so (keepBaked). cap: how far a cut may move and stay the same cut (Detect: DRIFT_MS). */
export function followCutEdit(doc, before, after, cap) {
  const f = followCuts(doc.finish, before, after, cap), e = followEmpty(doc.bakedEmpty, before, after, cap), r = keepBaked(doc, before, after, cap);
  if (f !== doc.finish) doc.finish = f;
  if (e !== doc.bakedEmpty) doc.bakedEmpty = e;
  if (r !== doc.runRanges) doc.runRanges = r;
}
/** The live spans an edit emptied (next has no point left in them): they are baked empty. */
export const emptiedLive = (live, next) => touchedLive(live, next).filter((s) => !hasIn(next, s.t0, s.t1));
/** The stored list cleaned (load): [{axis, t0, t1}] with t1 > t0. */
export const normEmpty = (list) => (Array.isArray(list) ? list.filter((m) => m && typeof m.axis === 'string' && Number.isFinite(m.t0) && Number.isFinite(m.t1) && m.t1 > m.t0).map(({ axis, t0, t1 }) => ({ axis, t0, t1 })) : []);
/** list without axis's spans that overlap any of ranges [{t0, t1}] (Unbake). -> list itself when nothing goes. */
export function unmarkEmpty(list, axis, ranges) {
  const out = (list || EMPTY).filter((m) => m.axis !== axis || !emptyIn(ranges, m.t0, m.t1));
  return out.length === (list || EMPTY).length ? list || EMPTY : out;
}
/** paw-68kqx: list with ranges [{t0, t1}] cut out of the spans on `axes` (a Set): a run put to play there plays; the rest of a
 *  span stays baked empty. -> list itself (undefined too) when nothing changes. */
export function clipEmpty(list, axes, ranges) {
  if (!list?.some((m) => axes.has(m.axis) && emptyIn(ranges, m.t0, m.t1))) return list;
  return list.flatMap((m) => {
    if (!axes.has(m.axis)) return [m];
    let parts = [[m.t0, m.t1]];
    for (const r of ranges) parts = parts.flatMap(([a, b]) => (r.t1 <= a || r.t0 >= b ? [[a, b]] : [[a, Math.min(b, r.t0)], [Math.max(a, r.t1), b]].filter(([x, y]) => y > x)));
    return parts.map(([t0, t1]) => (t0 === m.t0 && t1 === m.t1 ? m : { axis: m.axis, t0, t1 }));
  });
}

/** The ranges that are not live (between and around the spans), for the join cleanup's `keep`: it never removes a baked point. */
function keepOutside(spans) {
  const iv = spans.map((s) => [s.t0, s.t1 - 1]).sort((a, b) => a[0] - b[0]), keep = [];
  let from = -1;
  for (const [a, b] of iv) { if (a - 1 >= from) keep.push([from, a - 1]); from = Math.max(from, b + 1); }
  keep.push([from, Number.MAX_SAFE_INTEGER]);
  return keep;
}

/**
 * base with the spans put in, each a replace over [t0, t1) as Accept wrote it (join cleanup `clean`, never touching points
 * outside the live spans). -> {script (base itself when nothing changes), spans (the ones that changed it)}.
 * paw-3ga3: spans that do not overlap (every live script the store composes) go in one pass: base outside them + each span's
 * points (cached per run script and piece), then the join cleanup once, only around the joins. Overlapping spans (a fill over
 * a run piece) go one by one, later winning, as before.
 */
export function composeLive(base, spans, clean = null) {
  base = base || EMPTY;
  const J = joinHalves(spans.filter((s) => s?.script?.length && s.t1 > s.t0)), S = [...J].sort((a, b) => a.t0 - b.t0);
  if (S.some((s, k) => k && s.t0 < S[k - 1].t1)) return composeSeq(base, J, clean, spans);
  const B = isValid(base) ? base : normalize(base), out = [], used = [], joins = [];
  let i = 0;
  for (const s of S) {
    const take = takeOf(s.script, s.t0, s.t1);
    if (!take.length) continue;   // nothing of the run here: the base stays
    const j0 = lowerBound(B, s.t0), j1 = upperBound(B, s.t1 - 1);
    if (same(take, B.slice(j0, j1))) continue;
    for (; i < j0; i++) out.push(B[i]);
    for (const p of take) out.push(p);
    i = Math.max(i, j1); used.push(...(s.parts || [s]));
    joins.push(s.t0, s.t1 - 1);
  }
  if (!used.length) return { script: base, spans: used };
  for (; i < B.length; i++) out.push(B[i]);
  if (!clean) return { script: out, spans: used };
  const script = cleanAround(out, [...joins, ...(clean.joins || [])], { ...clean, keep: [...(clean.keep || []), ...keepOutside(spans)] });
  return { script, spans: used };
}
/** The span-by-span compose (overlapping spans; all: the spans as given, for keepOutside). */
function composeSeq(base, spans, clean, all = spans) {
  let out = base;
  const used = [], c = clean ? { ...clean, keep: [...(clean.keep || []), ...keepOutside(all)] } : null;
  for (const s of spans) {
    if (!s?.script?.length || !(s.t1 > s.t0)) continue;
    const r = acceptGhost(out, s.script, { range: { t0: s.t0, t1: s.t1 - 1 }, mode: 'replace', clean: c }).script;
    if (r === out || same(part(r, s.t0, s.t1), part(out, s.t0, s.t1))) continue;
    out = r; used.push(...(s.parts || [s]));
  }
  return { script: out, spans: used };
}
/** paw-m477k: the two halves of a split run meeting at its cut (one join key, one shot, two runs, touching) go in as the one run
 *  did: one span over both, each half's points on its side, so no join cleanup at the cut, with or without a fill on top.
 *  `parts`: the spans it stands for (what composeLive reports, so an edit still bakes per piece). Order kept. */
function joinHalves(spans) {
  const out = [];
  for (const s of spans) {
    const p = out[out.length - 1];
    if (s.join != null && p?.join === s.join && p.shot === s.shot && p.id !== s.id && p.t1 === s.t0 && p.kind === 'run' && s.kind === 'run') {
      out[out.length - 1] = { ...p, t1: s.t1, id: s.id, script: joined(p.script, s.script, s.t0), parts: [...(p.parts || [p]), s] };
    } else out.push(s);
  }
  return out;
}
const halves = new WeakMap();   // a -> WeakMap b -> {t, v}: the same array while the two halves' scripts are
function joined(a, b, t) {
  let m = halves.get(a);
  if (!m) halves.set(a, (m = new WeakMap()));
  const c = m.get(b);
  if (c?.t === t) return c.v;
  const v = [...a.filter((p) => p.at < t), ...b.filter((p) => p.at >= t)];
  m.set(b, { t, v });
  return v;
}
/** First index with at > t. */
const upperBound = (s, t) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].at <= t) lo = m + 1; else hi = m; } return lo; };
// a run's script normalized once (ghosts are already: itself), and its points per piece [t0, t1) (an edit recomputes only the
// piece whose run changed; the other pieces' slices are reused while their run script is the same array)
const normed = new WeakMap(), takes = new WeakMap();
function takeOf(script, t0, t1) {
  let g = normed.get(script);
  if (!g) normed.set(script, (g = isValid(script) ? script : normalize(script)));
  let m = takes.get(g);
  if (!m) takes.set(g, (m = new Map()));
  const k = t0 + '|' + t1;
  let v = m.get(k);
  if (!v) m.set(k, (v = slice(g, t0, t1 - 1)));
  return v;
}
/** cleanJoins(s, joins, opts) worked out only near the joins: cleanMicro drops a point inside a join window looking at two
 *  neighbors each side, so each cluster of windows (with 3 points either side that it can never drop) is cleaned on its
 *  own slice, as the whole would be. -> s itself when nothing goes. */
function cleanAround(s, joins, opts) {
  const w = opts.blendMs ?? MICRO.blendMs, M = 3;
  const wins = joins.map((j) => (Array.isArray(j) ? [j[0] - w, j[1] + w] : [j - w, j + w])).sort((a, b) => a[0] - b[0]);
  const cl = [];   // [lo, hi, wins]
  for (const W of wins) {
    const lo = Math.max(0, lowerBound(s, W[0]) - M), hi = Math.min(s.length, upperBound(s, W[1]) + M), c = cl[cl.length - 1];
    if (c && lo <= c[1]) { c[1] = Math.max(c[1], hi); c[2].push(W); } else cl.push([lo, hi, [W]]);
  }
  let out = null, from = 0;
  for (const [lo, hi, ws] of cl) {
    const part0 = s.slice(lo, hi), r = cleanMicro(part0, { ...opts, spans: ws });
    if (r === part0) continue;
    out ??= [];
    for (let k = from; k < lo; k++) out.push(s[k]);
    for (const p of r) out.push(p);
    from = hi;
  }
  if (!out) return s;
  for (let k = from; k < s.length; k++) out.push(s[k]);
  return out;
}

/** Region bounds of the live spans, sorted, unique. */
const boundsOf = (spans) => [...new Set(spans.flatMap((s) => [s.t0, s.t1]))].sort((a, b) => a - b);

/**
 * What app.edit writes when the caller hands `next` (computed from the composed script, or from the base: both work):
 * per region (the live spans' edges cut the time line) next's points if the edit changed that region of the composed
 * script, else the base's (untouched live stays live; untouched baked points stay exactly as they are).
 * live = {script, spans} | null. -> the base itself when the edit changes nothing.
 */
export function settleEdit(base0, live, next) {
  const base = base0 || EMPTY;
  if (!live?.spans?.length || next === base) return next;
  const b = boundsOf(live.spans), comp = live.script, out = [];
  let changed = false;
  for (let k = -1; k < b.length; k++) {
    const t0 = k < 0 ? -Infinity : b[k], t1 = k + 1 < b.length ? b[k + 1] : Infinity;
    const n = part(next, t0, t1), c = part(comp, t0, t1), o = part(base, t0, t1);
    const take = same(n, c) ? o : n;
    if (!same(take, o)) changed = true;
    for (const p of take) out.push(p);
  }
  return changed || !base0 ? out : base;
}

/** paw-2kk7: an edit made against seen (the script with a drag's preview) carried onto now (the script without it): the points
 *  it deleted or moved go from now (by time), the ones it added or moved come in (they win at their time). -> sorted script,
 *  or null when the edit changed seen but nothing of it lands on now (it only deleted the preview's own points). */
export function rebaseEdit(seen, next, now) {
  const key = (p) => `${p.at}:${p.pos}`, was = new Set(seen.map(key)), kept = new Set(next.map(key));
  const added = next.filter((p) => !was.has(key(p))), gone = new Set([...seen.filter((p) => !kept.has(key(p))), ...added].map((p) => p.at));
  const out = [...now.filter((p) => !gone.has(p.at)), ...added].sort((a, b) => a.at - b.at);
  return same(out, now) && !same(next, seen) ? null : out;
}

/** The live spans an edit changed (next differs from the composed script inside them): the shots it bakes. */
export const touchedLive = (live, next) => (live?.spans || []).filter((s) => !same(part(next, s.t0, s.t1), part(live.script, s.t0, s.t1)));

/** base with the composed points of the given live spans copied in (each over [t0, t1)): Bake. -> base when nothing changes. */
export function bakeSpans(base, live, spans) {
  base = base || EMPTY;
  if (!live || !spans?.length) return base;
  let out = base;
  for (const s of [...spans].sort((a, b) => a.t0 - b.t0)) {
    const pts = part(live.script, s.t0, s.t1);
    if (!pts.length || hasIn(out, s.t0, s.t1)) continue;
    const k = lowerBound(out, s.t0);
    out = [...out.slice(0, k), ...pts, ...out.slice(k)];
  }
  return out;
}

/** base without its points in each [t0, t1): Unbake. -> base when nothing changes. */
export function unbakeRanges(base, ranges) {
  base = base || EMPTY;
  const r = (ranges || []).filter((x) => x.t1 > x.t0);
  if (!r.some((x) => hasIn(base, x.t0, x.t1))) return base;
  return base.filter((p) => !r.some((x) => p.at >= x.t0 && p.at < x.t1));
}
