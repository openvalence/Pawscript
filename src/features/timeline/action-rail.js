// action-rail.js -- the Actions row's layout and hit-test (Task 3.4; the looks: action-rail-views.html / action-colors.html). Pure.
// Collapsed: one ROW_H row, the bases full height with their name along the top (nothing covers it, so a modifier over the whole video
// hides none), secondaries / modifiers / tied spans inset under the names, three rows of them at most (as many as fit whole in a row given
// less than ROW_H) and the rest folded into a line over their span with a "+N", moments as diamonds on the bar they belong to, repositions hatched. Expanded: a lane per kind (base BASE_H, the rest LANE_H, the modifiers' a row per overlap; a secondary drawn like a base, a moment's label
// above it); a hidden kind's lane is a STUB_H stub.
// x is X(view, w, t), never rounded (draw.js pixel rule).
import { msToX, frameStartOf, frameStep, frameLen, frameAt, frameTime, clockOf } from '../../lib/lane.js';
import { snapTime, snapDelta } from './intervals.js';
import { hexToRgb } from '../../ui/kit/color.js';
import { baseSpans, repositions, moveBoundary, moveMark, resizeMark, MIN_MS } from './marks.js';
import { NAMED, familyOf, familySeries, kindOfTag, markLabel } from './families.js';
import { nameOf } from './owned-fx.js';
import { tiedSpans } from './read.js';
import { MIN_SHOT_MS } from './scenes.js';
import { HIDEABLE, STUB_H, kindCount } from './kinds-hidden.js';
import { FX_KINDS, orgasmOf, MOMENT_PARENTS, envOf, envIsFlat } from '../../lib/fx.js';

export const RAIL = Object.freeze({ ROW_H: 56, BASE_H: 44, LANE_H: 30, SUB_H: 20, STUB_H: 16, BAND: 17, MAX_ROWS: 3, MIN_ROW: 12, EDGE_W: 3, SPLIT_GAP: 3, STRIPE_W: 6, FILL_A: 0.20, ALT_A: 0.32, INSET_A: 0.30, STRIPE_A: [0.26, 0.16], DIAMOND: 7 });
const PAD = 2, THIN_PAD = 3;   // a base's gap to its lane's top / bottom; a thin lane's
const LANES = ['base', 'secondary', 'modifiers', 'moments'];
/** item kind -> the hideable kind (kinds-hidden.js) it belongs to */
export const HIDES = { base: 'base', reposition: 'base', second: 'secondary', mod: 'modifiers', tied: 'modifiers', moment: 'moments' };
const STYLE = { base: 'solid', reposition: 'hatch', second: 'inset', mod: 'stripes', tied: 'stripes', moment: 'diamond' };
const BADGE = { blend: 'Blend', override: 'Override', ignore: 'Ignore' };
const RANGED = new Set(['base', 'second', 'mod']);   // what railHit takes (repositions and tied spans are worked out, not marks)
const STACKS = new Set(['second', 'mod', 'tied']);   // what stack() puts in rows

/** A block's label ink (the looks mockup: the family color toward the brightest text, so the label carries the color too): ink and
 *  hi are theme hex colors (draw.js theme: T.series(...), T.txHi). The blocks themselves sit on the card color (ActionsLane), as in
 *  the mockup, not on the row's near-black, where a 20 % fill read as no color at all. */
export function railText(ink, hi) {
  try { const a = hexToRgb(ink), b = hexToRgb(hi); return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * 0.45)).join(', ')})`; } catch { return hi; }   // not hex: the plain text
}

const laneH = (kind, hidden, depth = 1) => (hidden.has(kind) ? STUB_H : kind === 'base' ? RAIL.BASE_H : kind === 'modifiers' && depth > 1 ? 2 * THIN_PAD + depth * RAIL.SUB_H : RAIL.LANE_H);
/** The row's height: ROW_H collapsed, the lanes' sum expanded (a hidden kind, the base too, a STUB_H stub); depth: railDepth. lane.js `extra` reads it. */
export const railHeight = (expanded, hidden, depth) => (expanded ? LANES.reduce((n, k) => n + laneH(k, hidden, depth), 0) : RAIL.ROW_H);

function ys(kind, L, expanded) {
  if (kind === 'base' || kind === 'reposition') return { y0: L.y + PAD, y1: L.y + L.h - PAD };
  if (kind === 'moment') {   // expanded: the diamond low in its lane, its label beside it (owner, Dec 18: above it is where a spurt's line to its Orgasm goes)
    if (!expanded) { const c = Math.min(RAIL.BAND + L.h - PAD - 2, 2 * (L.h - RAIL.DIAMOND)) / 2; return { y0: c - RAIL.DIAMOND, y1: c + RAIL.DIAMOND }; }
    const y1 = L.y + L.h - 2, y0 = y1 - 2 * RAIL.DIAMOND;
    return { y0, y1, labelY: (y0 + y1) / 2 };
  }
  return expanded ? { y0: L.y + THIN_PAD, y1: L.y + L.h - THIN_PAD } : { y0: RAIL.BAND, y1: L.h - PAD - 2 };
}

/** What a press (and the hover and cursor) at (x, y) takes, in this order (Task 4.7): the selected mark's own diamond, then a
 *  mark (railHit). One target per point: the press does what the hover says. The selected mark's effect's handles are on the
 *  stroke lane (ModHandles), over the strokes they shape, never on this row. -> {kind: 'mark', hit} | null. */
export function railTarget(layout, x, y, { selected = null } = {}) {
  const own = selected != null && layout.items.find((i) => i.id === selected && i.style === 'diamond');
  if (own && Math.abs(x - own.x0) <= RAIL.DIAMOND && y >= own.y0 && y <= own.y1) return { kind: 'mark', hit: { id: own.id, part: 'body' } };
  const hit = railHit(layout, x, y);
  return hit ? { kind: 'mark', hit } : null;
}

/** What a lane may shrink to when the row is given less than its lanes' sum (a low timeline): a text line and its box. */
const minH = (kind, depth) => (kind === 'base' ? 24 : kind === 'modifiers' && depth > 1 ? 2 * THIN_PAD + depth * 14 : 20);
/** The row's lanes [{kind, y, h, stub?: {label, count}}]: one ('actions') collapsed, base / secondary / modifiers / moments expanded.
 *  room: the row's px now; lanes taller than it together give way evenly down to minH, then the empty ones go (h 0), so no lane with a mark is cut at the row's foot. */
export function railLanes(T, expanded, hidden, depth, room = Infinity) {
  if (!expanded) return [{ kind: 'actions', y: 0, h: Math.min(RAIL.ROW_H, room) }];
  const full = LANES.map((k) => laneH(k, hidden, depth)), give = LANES.map((k, i) => (hidden.has(k) ? 0 : Math.max(0, full[i] - minH(k, depth))));
  const all = give.reduce((a, b) => a + b, 0), cut = all ? Math.min(1, Math.max(0, full.reduce((a, b) => a + b, 0) - room) / all) : 0;
  const hs = full.map((h, i) => h - Math.ceil(give[i] * cut));
  let over = hs.reduce((a, b) => a + b, 0) - room, y = 0;   // still too much at a line each: the lanes with nothing in them go, so none that holds a mark is cut
  LANES.forEach((k, i) => { if (over > 0 && k !== 'base' && !hidden.has(k) && !kindCount(T, k) && !(k === 'modifiers' && kindCount(T, 'moments'))) { over -= hs[i]; hs[i] = 0; } });   // a Tie, a moment, has its Tied span on the modifiers' lane
  return LANES.map((kind, i) => { const h = hs[i], l = { kind, y, h, ...(hidden.has(kind) && { stub: { label: HIDEABLE[kind], count: kindCount(T, kind) } }) }; y += h; return l; });
}

/** The color of a modifier's or a moment's kind: the one its handles on the stroke lane, its card and its library tile have. A mark with
 *  no kind of its own (Finish, Tie, Untie, an older tag): undefined, its family's. */
const kindInk = (tag) => FX_KINDS[kindOfTag(tag)]?.color;
const CURVE_N = 24, curves = new WeakMap();
/** Effect e's amount over its span as CURVE_N + 1 levels 0..1, for the block to show; null: in full all through. Kept per effect object
 *  (an edit makes a new one). */
export function amountCurve(e) {
  if (!curves.has(e)) { const f = envIsFlat(e) ? null : envOf(e), v = f && Array.from({ length: CURVE_N + 1 }, (_, k) => Math.max(0, Math.min(1, f(k / CURVE_N)))); curves.set(e, v?.some((x) => x < 0.995) ? v : null); }
  return curves.get(e);
}

/** T's marks laid out for a w px wide row over `view`: {lanes, items} in paint order (bases, then insets, moments on top), more: the "+N"s
 *  [{x0, x1, y0, y1, ids}] over the insets a full stack folds away, buried: those items. depth: the modifiers' lane's rows (railDepth of the doc). room: the row's px (railLanes).
 *  A modifier's own effect says its name (a preset's), its order (`z`) and `baked`.
 *  selected: the selected mark's id, or several (selection.js markIds): its item gets `selected` (an id no mark has: none). A mark whose own effect is
 *  muted (T.fx `on`; an Orgasm's never: it is muted by default) gets `muted`: ActionsLane paints it gray and its hover says so. */
export function railLayout(T, { view, w, expanded = false, hidden = new Set(), selected = null, depth = expanded ? railDepth(T) : 1, room }) {
  const marks = T.marks ?? [], dur = T.dur;
  const lanes = railLanes(T, expanded, hidden, depth, room);
  const laneOf = (k) => (expanded ? lanes[LANES.indexOf(k)] : lanes[0]);
  // a mark whose own effect is muted: it shapes nothing now. Not an Orgasm: its effect is muted until he turns it on, and the mark
  // still works muted (Autorange's orgasm band, the run's ending)
  const fxOf = new Map((T.fx ?? []).filter((e) => e.on).map((e) => [e.on, e]));
  const items = [], muted = new Set((T.fx ?? []).filter((e) => e.on && e.muted && e.kind !== 'orgasm').map((e) => e.on));
  const add = (kind, id, t0, t1, mark, more = {}) => {
    if (hidden.has(HIDES[kind])) return;
    const x0 = msToX(view, w, t0), x1 = t1 == null ? x0 : msToX(view, w, t1);
    const family = familyOf(mark);
    items.push({ id, kind, t0, t1, x0, x1, ...ys(kind, laneOf(HIDES[kind]), expanded), family, series: familySeries(family), alt: false, split: false, label: markLabel(mark), style: expanded && kind === 'second' ? 'solid' : STYLE[kind], selected: [selected].flat().includes(id), ...(muted.has(id) && { muted: true }), ...more });
  };
  for (const r of repositions(marks, dur)) add('reposition', `rep${r.t0}`, r.t0, r.t1, { tag: 'lineup' }, { label: 'Reposition' });
  // joined: no end of its own, so it runs into the next base (their shared boundary: its end inside it, the next one's start past it)
  const bs = baseSpans(marks, dur), joined = (k) => k >= 0 && k < bs.length - 1 && bs[k].mark.t1 === undefined;
  // an unnamed base (a bare Shift+K, Describe's unsure section, auto-acts.js): a neutral "?" a click names (ActionsLane), never a family's color
  for (const [k, s] of bs.entries()) add('base', s.id, s.t0, s.t1, s.mark, { alt: s.alt, split: s.split, ownEnd: s.mark.t1 !== undefined, joined: joined(k), joinedPrev: joined(k - 1), ...(s.mark.tag === 'act' && !markLabel(s.mark) && { unnamed: true, label: '?', alt: false }) });
  for (const m of marks) if (m.kind === 'second') add('second', m.id, m.t0, m.t1, m, { badge: BADGE[m.mode] ?? 'Blend', z: 0 });
  for (const m of marks) if (m.kind === 'mod') { const e = fxOf.get(m.id); add('mod', m.id, m.t0, m.t1, m, { label: nameOf(T.fx, m), ...orderIn(T, m.id), color: kindInk(m.tag), ...(e?.baked ? { baked: true } : e && { curve: amountCurve(e) }) }); }
  for (const s of tiedSpans(T)) add('tied', `tied${s.id}`, s.t0, s.t1, { tag: 'tied' }, { tie: s.tie, untie: s.untie, z: 0 });   // an old knot with no Tie mark too
  for (const m of marks) if (m.kind === 'moment') add('moment', m.id, m.t0, null, m, { color: kindInk(m.tag) });
  const more = stack(items, expanded, depth, lanes[0].h);   // before the cull, so the rows do not change as marks pan in and out of view
  // collapsed: a Tie or an Untie sits on its Tied bar, a spurt / throb / wink on its parent's (below), never across a neighbor's
  const onto = (it, bar) => { const c = (bar.y0 + bar.y1) / 2; it.y0 = c - RAIL.DIAMOND; it.y1 = c + RAIL.DIAMOND; };
  if (!expanded) for (const it of items) if (it.kind === 'moment') { const bar = items.find((b) => b.kind === 'tied' && !b.buried && (b.tie === it.id || b.untie === it.id)); if (bar) onto(it, bar); }
  // a moment's parent (lib/fx orgasmOf, MOMENT_PARENTS, by coverage of its frame: the live drag's too): the Orgasm / Throbbing /
  // Winking mark's item, for the dashed line from its bar down to the diamond; one whose effect is baked parents nothing
  const parents = new Set(Object.values(MOMENT_PARENTS).map((P) => P.parent));
  const orgs = marks.filter((m) => m.kind === 'mod' && parents.has(m.tag)).map((m) => ({ id: m.id, kind: m.tag, t0: m.t0, t1: m.t1, baked: !!fxOf.get(m.id)?.baked }));
  if (orgs.length) for (const it of items) {
    const m = it.kind === 'moment' && marks.find((x) => x.id === it.id);
    const o = m && MOMENT_PARENTS[m.tag] ? orgasmOf(orgs, { kind: m.tag, t0: m.t0, t1: m.t0 }) : null, pi = o && items.find((i) => i.id === o.id);
    if (pi && !expanded && !pi.buried) onto(it, pi);
    if (pi) it.parent = { y: pi.y1, series: pi.series, color: pi.color };
  }
  const inView = (i) => i.x1 >= -RAIL.DIAMOND && i.x0 <= w + RAIL.DIAMOND;
  return { lanes, items: items.filter((i) => !i.buried && inView(i)), more: more.filter(inView), buried: items.filter((i) => i.buried) };
}

/** Each inset its row: the first one free over its whole span, in the order they play (lib/fx.js orderOf: `z`, then the start, then the
 *  place in doc.fx), so what plays later is under what it plays over. -> how many rows. */
function rowsOf(list) {
  const rows = [];
  for (const it of [...list].sort((a, b) => a.z - b.z || a.x0 - b.x0 || (a.at ?? 0) - (b.at ?? 0))) {
    let r = rows.findIndex((l) => l.every((o) => o.x1 <= it.x0 || o.x0 >= it.x1));
    if (r < 0) r = rows.push([]) - 1;
    rows[r].push(it); it.row = r;
  }
  return rows.length;
}
/** Insets that overlap in time share their band as rows, a 1 px gap between, so no box, label or badge draws over another. Collapsed
 *  (secondaries, modifiers and tied spans together): each run of overlapping ones splits the band, into as many rows of MIN_ROW px as
 *  the row's height h has, MAX_ROWS at most; the rest of it is `buried` under a "+N" (`more`), never one that is selected. Expanded: the modifiers' lane has `depth` rows, the same all along
 *  it; a run of secondaries splits its band. */
function stack(items, expanded, depth, h) {
  const groups = new Map(), more = [], most = Math.max(0, Math.min(RAIL.MAX_ROWS, Math.floor((h - PAD - 1 - RAIL.BAND) / RAIL.MIN_ROW)));
  for (const it of items) if (STACKS.has(it.kind)) { const g = expanded ? HIDES[it.kind] : 'inset'; groups.set(g, [...(groups.get(g) ?? []), it]); }
  const put = (run, n) => { for (const it of run) { const h = (it.y1 - it.y0 + 1) / n; it.y0 += it.row * h; it.y1 = it.y0 + h - 1; } };   // whole px for 1, 2 and 3 rows collapsed
  for (const [g, list] of groups) {
    if (g === 'modifiers') { put(list, Math.max(rowsOf(list), depth)); continue; }
    list.sort((a, b) => a.x0 - b.x0);
    let run = [], end = -Infinity;
    const place = () => {
      const n = rowsOf(run), last = most - 1;
      if (expanded || n <= most) { put(run, n); return; }
      if (most) for (const s of run) if (s.selected && s.row > last) { for (const o of run) if (o.row === last && !o.selected && o.x0 < s.x1 && o.x1 > s.x0) o.row = s.row; s.row = last; }
      const under = run.filter((it) => it.row > last);
      for (const it of under) { it.row = last; it.buried = true; const m = more.at(-1); if (m && m.x1 > it.x0) { m.ids.push(it.id); m.x1 = Math.max(m.x1, it.x1); } else more.push({ x0: it.x0, x1: it.x1, y0: PAD, y1: RAIL.BAND - 1, ids: [it.id] }); }
      put(run, Math.max(1, most));
    };
    for (const it of list) { if (run.length && it.x0 >= end) { place(); run = []; end = -Infinity; } run.push(it); end = Math.max(end, it.x1); }
    if (run.length) place();
  }
  return more;
}
/** How many rows T's modifiers need where the most of them overlap (1 at least): the expanded lane's. Ask it of the doc, never of a drag's
 *  draft, so no row of the timeline moves under the pointer. */
export const railDepth = (T) => Math.max(1, rowsOf([...(T.marks ?? []).filter((m) => m.kind === 'mod'), ...tiedSpans(T)].map((m) => ({ x0: m.t0, x1: m.t1, ...orderIn(T, m.id) }))));
/** Where mark `id`'s effect stands in the order: {z, at (its place in doc.fx)}. */
const orderIn = (T, id) => { const at = (T.fx ?? []).findIndex((e) => e.on === id); return { z: Math.round(T.fx?.[at]?.z ?? 0), at }; };

/** What is under (x, y): the nearest moment's diamond first (a spurt at its Orgasm's start is grabbed, never the bar's edge),
 *  then an edge within edgePx (every base has its end: at a shared boundary the earlier base's t1 inside it, the later base's t0
 *  from the boundary on), then a Tied band's ends (its Tie and Untie: they move those, never the base under the band), then the
 *  topmost body. The block painted on top there is what a press takes: no edge of an action under a modifier's body, and in a narrow block
 *  an edge has a third of it, so its body can be moved (as interact.js hitInterval). {id, part: 'body'|'t0'|'t1'} or null. */
export function railHit(layout, x, y, edgePx = 5) {
  const top = layout.items.filter((i) => y >= i.y0 && y <= i.y1).reverse();
  let best = null;
  const near = (id, part, ex, reach) => { const d = Math.abs(x - ex); if (d <= reach && (!best || d < best.d)) best = { id, part, d }; };
  const reach = Math.max(edgePx, RAIL.DIAMOND), on = (i) => RANGED.has(i.kind) && x >= i.x0 && x < i.x1, k = top.findIndex(on), body = top[k], edges = k < 0 ? top : [body, ...top.slice(0, k)];   // body first: where two meet, the edge of the one pressed
  for (const i of top) if (i.kind === 'moment') near(i.id, 'body', i.x0, reach);
  if (!best) for (const i of edges) if (RANGED.has(i.kind)) { const r = on(i) ? Math.min(edgePx, (i.x1 - i.x0) / 3) : edgePx; if (!i.joinedPrev || x >= i.x0) near(i.id, 't0', i.x0, r); if (!i.joined || x < i.x1) near(i.id, 't1', i.x1, r); }
  if (!best) for (const i of top) if (i.kind === 'tied') { if (i.tie) near(i.tie, 'body', i.x0, reach); if (i.untie) near(i.untie, 'body', i.x1, reach); }
  if (!best && body) best = { id: body.id, part: 'body' };
  return best && { id: best.id, part: best.part };
}

/** Mark id's time in marks: {t0, t1} (a base: its span, so a base with no end of its own runs to the next start; a moment: no t1),
 *  or null. A drag's playhead follows its t0 / t1, a click goes to its t0 and makes it the range (interact.js). */
export function markSpan(marks, dur, id) {
  const m = marks?.find((x) => x.id === id);
  if (!m) return null;
  const s = m.kind === 'base' ? baseSpans(marks, dur).find((x) => x.id === id) : m;
  return { t0: s.t0, t1: Number.isFinite(s.t1) ? s.t1 : undefined };
}

/** The marks a box over [t0, t1] takes (either way round; y0 to y1: the row's px, all of it when not given): those wholly inside it.
 *  Marks lie over one another here, so one it only touches (the action or the Orgasm under the spurts he boxes) is left. -> ids */
export function boxMarks(T, { t0, t1, y0 = 0, y1 = Infinity, expanded = false, hidden = new Set(), room }) {
  const start = Math.min(t0, t1), span = Math.max(1, Math.abs(t1 - t0)), ids = new Set((T.marks ?? []).map((m) => m.id));
  const L = railLayout(T, { view: { start, span }, w: span, expanded, hidden, room });
  return [...L.items, ...L.buried].filter((i) => ids.has(i.id) && i.x0 >= 0 && i.x1 <= span && i.y1 >= y0 && i.y0 <= y1).map((i) => i.id);
}
/** Ctrl+click on mark id: from the active one to it, every mark of those two kinds that starts between (a kind lies over the others). */
export function extendMarks(marks, active, id) {
  const a = marks.find((m) => m.id === active), b = marks.find((m) => m.id === id);
  if (!a || !b) return [id];
  return marks.filter((m) => (m.kind === a.kind || m.kind === b.kind) && m.t0 >= Math.min(a.t0, b.t0) && m.t0 <= Math.max(a.t0, b.t0)).map((m) => m.id);
}
const WORD = { base: 'action', second: 'secondary action', mod: 'modifier', moment: 'moment' };
/** Marks ms in words: its name; '3 spurts'; '2 actions'; '4 actions and moments'. all: with what goes along, counted too
 *  ('Orgasm and its 2 spurts'). */
export function marksWords(ms, all = ms) {
  const plural = (l, w) => `${l.length} ${w}${l.length > 1 ? 's' : ''}`, along = all.filter((m) => !ms.includes(m));
  if (ms.length === 1) return `${markLabel(ms[0]) || 'action'}${along.length ? ` and its ${plural(along, markLabel(along[0]).toLowerCase())}` : ''}`;
  const names = new Set(all.map(markLabel)), [name] = names;
  return plural(all, names.size === 1 && name ? name.toLowerCase() : new Set(all.map((m) => m.kind)).size === 1 ? WORD[all[0].kind] : 'actions and moment');
}

/** A drag's undo step on mark m by the part pressed: 'Move <label>' for the body, 'Resize <label> start' / '... end' for an edge. */
export const dragLabel = (m, part) => { const n = markLabel(m) || 'action'; return part === 't0' || part === 't1' ? `Resize ${n} ${part === 't1' ? 'end' : 'start'}` : `Move ${n}`; };

/** Where a drag of hit ({id, part}, plus `at`: the press time, for a body) to time t leaves T's marks; null = refused or unchanged.
 *  On the frame grid (grid: a frame length in ms, or the player's clock), inside [0, dur]: a base t0 / t1 moves the one boundary
 *  (moveBoundary; a t1 short of the next start leaves a gap, on it they are joined again), a secondary / modifier edge resizes it, a
 *  body or a moment moves it whole (a base's between its neighbors). Like a cut's drag (shotlist.js dragCut), none makes an action (a
 *  base, a secondary; the base beside it too) shorter than MIN_SHOT_MS, one already shorter keeps its length at most; a modifier may
 *  be a frame long. hit.ids: a body moves all of these by as many frames, as far as each of them can go. */
export function dragPlan(T, hit, t, grid = 0) {
  const marks = T.marks ?? [], dur = T.dur, m = marks.find((x) => x.id === hit?.id);
  if (!m || !Number.isFinite(t)) return null;
  // every limit a real frame start (lane.js frameStep), never a neighbor ± frameLen: that is off the grid on a 30 fps clock
  const up = (v) => frameStep(v, grid, 1), dn = (v) => frameStep(v, grid, -1), floor = (v) => { const s = frameStartOf(v, grid); return s > v ? dn(v) : s; };
  const ceil = (v) => { const s = frameStartOf(v, grid); return s >= v ? s : clockOf(grid) ? frameTime(frameAt(v, grid) + 1, grid) : Math.ceil(v); };
  const after = (t0, t1) => Math.min(t1, Math.max(up(t0), ceil(t0 + MIN_SHOT_MS))), ahead = (t0, t1) => Math.max(t0, Math.min(dn(t1), floor(t1 - MIN_SHOT_MS)));   // how early the action over [t0, t1) may end, how late it may start
  const to = (v, lo, hi) => (hi < lo ? null : Math.min(Math.max(frameStartOf(v, grid), lo), hi));
  const bs = m.kind === 'base' ? baseSpans(marks, dur) : [], i = bs.findIndex((s) => s.id === m.id), prev = bs[i - 1], next = bs[i + 1];
  if (hit.part !== 'body') {
    const t0 = hit.part === 't0';
    if (m.kind === 'base') {   // moveBoundary at MIN_MS: the limits are these
      const v = t0 ? to(t, prev ? after(prev.t0, prev.t1) : 0, ahead(m.t0, bs[i].t1)) : to(t, after(m.t0, bs[i].t1), next?.t0 ?? dur);
      return v == null ? null : moveBoundary(marks, m.id, hit.part, v, MIN_MS);
    }
    const own = m.kind === 'second', v = t0 ? to(t, 0, own ? ahead(m.t0, m.t1) : dn(m.t1)) : to(t, own ? after(m.t0, m.t1) : up(m.t0), dur);
    return v == null ? null : resizeMark(marks, m.id, t0 ? v : m.t0, t0 ? m.t1 : v);
  }
  const F = (v) => (clockOf(grid) ? frameAt(v, grid) : Math.round(v)), ids = hit.ids ?? [m.id], bases = baseSpans(marks, dur);
  let n = F(m.t0 + t - hit.at) - F(m.t0), lo = -Infinity, hi = Infinity;
  for (const x of marks) if (ids.includes(x.id)) {
    const k = x.kind === 'base' ? bases.findIndex((s) => s.id === x.id) : -1, before = k > 0 ? bases[k - 1] : null, next = k >= 0 ? bases[k + 1] : null;
    if (!before || !ids.includes(before.id)) lo = Math.max(lo, F(before ? after(before.t0, before.t1) : 0) - F(x.t0));
    if (next && ids.includes(next.id)) continue;   // the one after it moves too
    const end = next?.t0 ?? dur;
    hi = Math.min(hi, k >= 0 && x.t1 === undefined ? F(ahead(x.t0, end)) - F(x.t0) : F(floor(end)) - F(x.t1 ?? x.t0));
  }
  n = Math.min(Math.max(n, lo), hi);
  return hi < lo || !n ? null : moveMark(marks, ids, (v) => (clockOf(grid) ? frameTime(F(v) + n, grid) : Math.round(v) + n));
}

/** dragPlan, snapped as the other rows snap (sc: interact.js rowSnap {targets, tol}; Shift: no targets): an edge drag's edge, or a
 *  body's nearer edge, onto a target within tol, then dragPlan's frame limits and clamps. -> {marks (dragPlan's), snap: the target
 *  the mark landed on (within a frame), null when none or a clamp kept it off}. */
export function snapPlan(T, hit, t, grid = 0, { targets = [], tol = 0 } = {}) {
  const m = (T.marks ?? []).find((x) => x.id === hit?.id);
  if (!m || !Number.isFinite(t)) return { marks: null, snap: null };
  let s;
  if (hit.part === 'body') { const d = snapDelta([m.t0, m.t1].filter(Number.isFinite), t - hit.at, targets, tol); s = { t: hit.at + d.dt, target: d.target }; }
  else s = snapTime(t, targets, tol);
  // where the mark is now (a base: its span, so an end snapped onto the next start, joined again with no t1 of its own, still counts)
  const marks = dragPlan(T, hit, s.t, grid), out = marks ?? T.marks;
  const n = s.target && (m.kind === 'base' ? baseSpans(out, T.dur).find((x) => x.id === m.id) : out.find((x) => x.id === m.id));
  const on = n && (hit.part === 'body' ? ['t0', 't1'] : [hit.part]).some((k) => Number.isFinite(n[k]) && Math.abs(n[k] - s.target.t) < Math.max(1, frameLen(grid)));
  return { marks, snap: on ? s.target : null };
}
