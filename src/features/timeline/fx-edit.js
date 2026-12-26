// fx-edit.js -- pure edits of the effects (doc.fx, lib/fx.js). Modifiers are LAYERS: they may overlap (applyFx
// runs them in t0 order, later on top), so the row keeps them sorted by t0 and draws overlaps in sub-rows (fxRows). They
// are never baked here: they stay a layer until Flatten (timeline.flatten) writes them into the points. No DOM, no
// Svelte. A baked modifier stays baked through an edit (span, kind, params): its motion is in the points, it would act on top of
// itself (paw-rsc; commands-fx.js commitFx says so). A copy is live.
// Inner events (innerOf): an orgasm's spurts are its markers (paw-d1g7): drawn on its block, they move and go with it.
import { splitPatch, handlesOf, patchFx } from '../../lib/fx-handles.js';
import { moveCurve, spurtKeys, knotInKeys, unknotKeys, isPushFx, throbBeat, PULSED, applyFx, MARKER_KEYS, FX_KINDS, fxSchema, fxParams, isPointFx, baseTurns, ENV, orgasmOf, markerParams, MOMENT_PARENTS } from '../../lib/fx.js';
import { posAt } from '../../lib/core/script.js';
import { freshParams, tremoloTop } from '../../lib/fx-kinds.js';
import { sampleOf } from '../../lib/fx-looks.js';
import { CEILING } from '../../lib/finish.js';

const byT0 = (a, b) => a.t0 - b.t0;
const live = ({ baked: _, ...e }) => e;
const patch = (list, ids, fn) => list.map((e) => (ids.includes(e.id) ? { ...e, ...fn(e) } : e));
export const makeFx = (id, kind, t0, t1) => ({ id, kind, t0: Math.round(t0), t1: Math.round(t1), params: {} });
/** A handle's patch (lib/fx-handles.js set()) onto effect id in list: its params, amount and drives (patchFx), and its span unless the
 *  effect is owned (its times are its owner's). -> the new list. */
export function handlePatch(list, id, patch) {
  const { span } = splitPatch(patch), e = list.find((x) => x.id === id);
  if (!e) return list;
  let out = patchFx(e, patch) === e ? list : editFx(list, id, (x) => patchFx(x, patch));
  if (span && !e.on) out = out.map((x) => (x.id === id ? { ...x, ...span } : x)).sort((a, b) => a.t0 - b.t0);
  return out;
}
/** Where handle id of effect e (a modifier, or a join: {at, params}) sits in time once patch is applied (ctx: handlesOf's), or
 *  null when the patch does not move it in time (an owned effect's span is its owner's): what a drag's playhead follows. */
export function handleTimeAfter(e, id, patch, ctx = {}) {
  const was = handlesOf(e, e.kind === 'join' ? e.params : fxParams(e), ctx).find((q) => q.id === id)?.t;
  const n = e.kind === 'join' ? { ...e, params: { ...e.params, ...splitPatch(patch).params } } : handlePatch([e], e.id, patch)[0];
  const t = handlesOf(n, n.kind === 'join' ? n.params : fxParams(n), ctx).find((q) => q.id === id)?.t;
  return Number.isFinite(t) && t !== was ? t : null;
}

/** The spurts whose handles show with e selected (owner, Dec 18): an Orgasm's own spurts (orgasmOf: by coverage); a spurt's
 *  shot's spurts (no shot: its Orgasm's, or itself). Baked ones never. */
export function spurtsInPlay(list, shots, e) {
  if (e?.kind === 'orgasm') return list.filter((s) => s.kind === 'spurt' && !s.baked && orgasmOf(list, s) === e);
  if (e?.kind !== 'spurt') return [];
  const sh = shots.find((x) => x.start_ms <= e.t0 && e.t0 < x.end_ms), o = orgasmOf(list, e);
  const kin = list.filter((s) => s.kind === 'spurt' && !s.baked && (sh ? s.t0 >= sh.start_ms && s.t0 < sh.end_ms : o ? orgasmOf(list, s) === o : s === e));
  return kin.includes(e) ? kin : [...kin, e];
}
/** Their lane handles (lib/fx-handles.js spurt: the diamond and the length pill), each with `fx` (the effect its drag writes: the
 *  spurt, but a child's length its Orgasm, so all its spurts), `src` (the spurt), `gp` (its params as they play: set()'s grab
 *  params) and `key` (its own id; `id` is made unique per spurt). */
export function spurtHandlesOf(list, spurts, ctx) {
  return spurts.flatMap((s) => {
    const o = orgasmOf(list, s), gp = o ? markerParams(s, o) : fxParams(s);
    return handlesOf(s, gp, ctx).map((q) => ({ ...q, key: q.id, id: `${s.id}:${q.id}`, src: s, fx: q.id === 'len' && o ? o : s, gp }));
  });
}

/** The inner events of modifier m: an orgasm's spurts (on [t0, t1]); [] for the other kinds. */
export const innerOf = (list, m) => (m ? list.filter((e) => MOMENT_PARENTS[e.kind]?.parent === m.kind && e.t0 >= m.t0 && e.t0 <= m.t1) : []);
/** ids plus the inner events of the modifiers among them (what moves / goes with them). */
export const withInner = (list, ids) => [...new Set([...ids, ...list.filter((e) => ids.includes(e.id)).flatMap((m) => innerOf(list, m).map((x) => x.id))])];

/** Nearest cut strictly before / at-or-after t (0 and dur when none). */
function cutBounds(cuts, t, dur) {
  let lo = 0, hi = dur;
  for (const c of cuts) { if (c <= t && c > lo) lo = c; if (c > t && c < hi) hi = c; }
  return { lo, hi };
}

/** The span a drop at t fills: between the cuts around t; with no cuts, `fallback` ms from t (slid back inside [0, dur]).
 *  -> {t0, t1} | null (shorter than minLen). */
export function fillSpan(t, { cuts = [], dur, fallback = 10000, minLen = 1 } = {}) {
  t = Math.max(0, Math.min(dur, Math.round(t)));
  let t0, t1;
  if (cuts.length) ({ lo: t0, hi: t1 } = cutBounds(cuts, t, dur));
  else { t1 = Math.min(dur, t + fallback); t0 = Math.max(0, t1 - fallback); }
  return t1 - t0 >= minLen ? { t0, t1 } : null;
}

/** The scene around t as a span for a new modifier (between the cuts; 10 s without cuts). -> {t0, t1} | null. */
export function dropSpan(t, { cuts = [], dur, minLen = 1 }) { return fillSpan(t, { cuts, dur, minLen }); }

/** paw-d1g7: spurt id -> the orgasm it is a marker of (lib/fx orgasmOf), for the spurts inside an orgasm. */
export function markerOwners(list) {
  const own = new Map();
  for (const e of list) if (isPointFx(e)) { const o = orgasmOf(list, e); if (o) own.set(e.id, o); }
  return own;
}
/** Sub-row of every effect, first free row from the top (an effect starting where another ends shares its row); an
 *  orgasm's markers take its row (drawn on its block, paw-d1g7). -> {row: Map(id -> i), rows}. */
export function fxRows(list) {
  const ends = [], row = new Map(), own = markerOwners(list);
  for (const e of [...list].sort(byT0)) {
    if (own.has(e.id)) continue;
    let i = ends.findIndex((t) => t <= e.t0);
    if (i < 0) i = ends.push(0) - 1;
    ends[i] = e.t1; row.set(e.id, i);
  }
  for (const [id, o] of own) row.set(id, row.get(o.id) ?? 0);
  return { row, rows: Math.max(1, ends.length) };
}

// ---- paw-r9nh: hit sizes, turn snaps, default spans ----
/** How near (CSS px) a modifier's edge or a spurt's diamond takes the pointer (was 6 / 7, less on a narrow block). */
export const FX_EDGE_PX = 9;
/** The stroke's turns in [t0, t1] as snap targets (a modifier's edges land on a turn by default; Shift: free). */
export const turnSnaps = (script, t0, t1) => (Array.isArray(script) && script.length > 2 ? baseTurns(script, t0, t1).map((x) => ({ t: x.at, label: 'turn' })) : []);
/** span with each edge moved onto the nearest turn within maxMs (no turn there: as it was), kept at least minLen long. */
export function onTurns(span, turns, maxMs = 400, minLen = 1) {
  const near = (t) => { let b = t, d = maxMs + 1; for (const x of turns) if (Math.abs(x.at - t) < d) { d = Math.abs(x.at - t); b = x.at; } return b; };
  const t0 = near(span.t0), t1 = near(span.t1);
  return t1 - t0 >= minLen ? { t0, t1 } : span;
}
/** The default span of a new / re-fitted modifier of `kind` at t (double-click on the row; a key with nothing to go on):
 *  a slow single move (push: a Push in / Pull out, lib/fx isPushFx) = the stroke's half-stroke around t, from turn to
 *  turn; every other span kind = the shot around t (between cuts; no cuts: 10 s, its edges on turns). -> {t0, t1} | null. */
export function defaultSpan(kind, t, { cuts = [], dur = Infinity, script = [], minLen = 1, push = false } = {}) {
  if (FX_KINDS[kind]?.point) return null;
  const T = baseTurns(script, t - 5000, t + 5000), k = T.findIndex((x) => x.at > t);
  if (push && k > 0 && T[k].at - T[k - 1].at >= minLen) return { t0: T[k - 1].at, t1: T[k].at };
  const g = dropSpan(t, { cuts, dur, minLen });
  return g && !cuts.length ? onTurns(g, baseTurns(script, g.t0 - 1000, g.t1 + 1000), 600, minLen) : g;
}

/** Effect e at t0..t1. A hand edit's own times (a Nudge's turn, a Patch's points) go the same way: left behind, a moved Patch plays an empty
 *  stretch and a moved Nudge the wrong turn. */
export function movedFx(e, t0, t1) {
  const d = t0 - e.t0, p = e.params;
  if (e.kind === 'nudge' && Number.isFinite(p?.at)) return { ...e, t0, t1, params: { ...p, at: p.at + d } };
  if (e.kind === 'patch' && p?.pts) return { ...e, t0, t1, params: { ...p, pts: p.pts.map((q) => ({ ...q, at: q.at + d })) } };
  return { ...e, t0, t1 };
}
/** A drag on one modifier: part 'body' shifts it (and its inner events, unless inner: false: an Alt-drag copy) by dt,
 *  't0' / 't1' moves that edge to t. Others never move (layers). -> list (sorted by t0); the very same list when nothing moves (let go where it started:
 *  no undo step). */
export function dragFx(list, id, part, { dt = 0, t = 0, dur = Infinity, minLen = 1, inner: withIn = true }) {
  const m = list.find((e) => e.id === id), inner = part === 'body' && withIn ? innerOf(list, m) : [];
  const d = m && part === 'body' ? Math.max(-m.t0, Math.min(dur - m.t1, Math.round(dt))) : 0;
  const edge = !m || part === 'body' ? null : part === 't0' ? Math.max(0, Math.min(m.t1 - minLen, Math.round(t))) : Math.min(dur, Math.max(m.t0 + minLen, Math.round(t)));
  if (!m || (part === 'body' ? !d : edge === m[part === 't0' ? 't0' : 't1'])) return list;
  return list.map((e) => {
    if (d && inner.includes(e)) return { ...e, t0: e.t0 + d, t1: e.t1 + d };
    if (e.id !== id) return e;
    return part === 'body' ? movedFx(e, e.t0 + d, e.t1 + d) : { ...e, [part === 't0' ? 't0' : 't1']: edge };
  }).sort(byT0);
}

/** A copy right after the effect (cut at dur). -> {list, id} | null. */
export function duplicateFx(list, id, { newId, dur = Infinity, minLen = 1 }) {
  const e = list.find((x) => x.id === id);
  if (!e) return null;
  if (isPointFx(e)) { const t = Math.min(dur, e.t0 + 300), nid = newId(); return { list: [...list, live({ ...e, id: nid, t0: t, t1: t })].sort(byT0), id: nid }; }   // a spurt: the next one 300 ms on
  const nid = newId(), t0 = e.t1, t1 = Math.min(dur, e.t1 + (e.t1 - e.t0));
  return t1 - t0 >= minLen ? { list: [...list, live({ ...movedFx(e, t0, t1), id: nid })].sort(byT0), id: nid } : null;
}

/** paw-bmlb6: the keys beside its params that say how a modifier plays (lib/fx.js, the list at its top): linked ones share them. */
const SHARED = ['look', 'env', 'only', 'drive'];
const without = (e, keys) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k)));
/** Params that say where this one modifier is (a time in the video, the run it reads): linked ones and copies never take another's. */
export const HERE = { nudge: ['at'], throbbing: ['edits', 'maskFrom'], winking: ['edits', 'maskFrom'] };
/** params with e's own HERE in place of what they say of it. */
const keepHere = (e, params) => Object.fromEntries([...Object.entries(params).filter(([k]) => !HERE[e.kind]?.includes(k)), ...(HERE[e.kind] ?? []).filter((k) => e.params?.[k] !== undefined).map((k) => [k, e.params[k]])]);
export const toggleMute = (list, id) => list.map((e) => (e.id !== id ? e : e.muted ? (({ muted: _, ...r }) => r)(e) : { ...e, muted: true }));
/** Param overrides: undefined removes one (back to the default). On a linked effect the same overrides go to every
 *  member (same link, same kind); the members keep their own spans, and a baked one stays baked. */
export function setFxParams(list, id, p) {
  const ids = new Set(linkMembers(list, id).map((e) => e.id));
  return list.map((e) => {
    if (!ids.has(e.id)) return e;
    const params = e.id === id ? { ...e.params, ...p } : keepHere(e, { ...e.params, ...p });
    for (const k of Object.keys(params)) if (params[k] === undefined) delete params[k];
    return { ...e, params };
  });
}

/** paw-bmlb6: effect id through fn (e -> e': lib/fx.js withEnv, withOnly, withDrive, withAmount, withPath ...), and every effect linked to
 *  it: how each plays, never where it is, its order or its own flags. */
export function editFx(list, id, fn) {
  const e = list.find((x) => x.id === id);
  if (!e) return list;
  const to = fn(e), keys = Object.fromEntries(['params', ...SHARED].filter((k) => to[k] !== undefined).map((k) => [k, to[k]])), ids = linkMembers(list, id).map((x) => x.id);
  return list.map((x) => (ids.includes(x.id) ? { ...without(x, ['params', ...SHARED]), ...structuredClone(keys), ...(x.id !== id && keys.params && { params: keepHere(x, structuredClone(keys.params)) }) } : x));
}

// ---- linked effects: `link` = a group id; same kind; shared params, own spans ----
/** The effect and every effect linked to it (same link, same kind), in list order. [] when id is not there. */
export function linkMembers(list, id) {
  const e = list.find((x) => x.id === id);
  return !e ? [] : e.link ? list.filter((x) => x.link === e.link && x.kind === e.kind) : [e];
}
/** Link the effects `ids` per kind (a kind with one effect there is left alone). Each kind's group takes the params and
 *  the link id (else newLink()) of `primary` when it has params of its own, else of its first effect by t0 that has
 *  (a tuned recipe is never lost to a default one), else of `primary` / the first.
 *  -> list (the same array when nothing links). */
export function linkFx(list, ids, { primary = null, newLink }) {
  const byKind = new Map(), set = new Map();
  for (const e of list) if (ids.includes(e.id)) byKind.set(e.kind, [...(byKind.get(e.kind) || []), e]);
  for (const g of byKind.values()) {
    if (g.length < 2) continue;
    const own = (e) => e && (Object.keys(e.params || {}).length > 0 || SHARED.some((k) => e[k])), pe = g.find((e) => e.id === primary), byT = [...g].sort(byT0);
    const src = (own(pe) && pe) || byT.find(own) || pe || byT[0], link = src.link ?? newLink();
    for (const e of g) set.set(e.id, { link, params: keepHere(e, src.params ?? {}), ...Object.fromEntries(SHARED.filter((k) => src[k]).map((k) => [k, structuredClone(src[k])])) });
  }
  return set.size ? list.map((e) => (set.has(e.id) ? { ...without(e, SHARED), ...set.get(e.id) } : e)) : list;
}
/** Unlink the effects `ids` (their params stay as they are); a group left with one member drops its link too. */
export function unlinkFx(list, ids) {
  const drop = ({ link: _, ...r }) => r;
  let next = list.map((e) => (ids.includes(e.id) && e.link ? drop(e) : e));
  const n = new Map();
  for (const e of next) if (e.link) n.set(e.link, (n.get(e.link) || 0) + 1);
  next = next.map((e) => (e.link && n.get(e.link) < 2 ? drop(e) : e));
  return next.some((e, i) => e !== list[i]) ? next : list;
}

// ---- the effect popover's curve (CurveEditor lines + handles), per kind; viewBox W x H ----
export const CW = 300, CH = 140;
const PAD = 12, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const xOf = (u) => PAD + u * (CW - 2 * PAD), uOf = (x) => (x - PAD) / (CW - 2 * PAD);
const yOf = (pos) => PAD + (1 - pos / 100) * (CH - 2 * PAD), posOf = (y) => 100 * (1 - (y - PAD) / (CH - 2 * PAD));
const pct = (v) => `${Math.round(v * 100)}%`;
/** The most a number field takes: the schema's max, for Tremolo's and Wriggle's rate the most that plays (tremoloTop, where the lane's handle
 *  stops). The schema keeps its 30: a stored rate that follows something plays as it did. */
export const fieldMax = (kind, s) => (s.key === 'rate' && (kind === 'tremolo' || kind === 'wriggle') ? Math.min(s.max, tremoloTop(CEILING.minGapMs)) : s.max);
/** A param's limits and `reset`: what a double-click on its handle writes: a new effect's value (freshParams), else the schema's default
 *  (null for an optional one: as tracked). None for a key the schema lacks. */
const lim = (key, kind) => {
  const s = fxSchema(kind).find((q) => q.key === key) || {}, fresh = freshParams(kind);
  return { min: s.min, max: fieldMax(kind, s), step: s.step, ...(s.key ? { reset: key in fresh ? fresh[key] : s.default ?? null } : {}) };
};
/** How a schema unit reads to a person: a depth in pos is a plain 0 to 100, a share of something a percent (the field shows the value x
 *  scale), a size `×`. -> {unit, scale}. */
export const unitOf = (u) => (u === 'span' || u === 'share' || u === 'half' ? { unit: '%', scale: 100 } : u === 'x' ? { unit: '×', scale: 1 } : u === 'pos' ? { unit: '', scale: 1 } : { unit: u || '', scale: 1 });

/** Reshape: one stroke drawn between two turns (bottom -> top -> bottom), x = share of the stroke's time. */
function reshapeModel(p, kind) {
  const f = p.inFrac ?? 0.5, uT = 1 - f, lo = p.lo ?? 0, hi = p.hi ?? 100, N = 48;
  const outY = (u) => yOf(lo + moveCurve(u, p.accelIn, p.accelOut, p.dwellTop) * (hi - lo));
  const inY = (u) => yOf(hi - moveCurve(u, p.accelIn, p.accelOut, p.dwellBottom) * (hi - lo));
  const pts = [];
  for (let k = 0; k <= N; k++) pts.push([xOf((uT * k) / N), outY(k / N)]);
  for (let k = 1; k <= N; k++) pts.push([xOf(uT + ((1 - uT) * k) / N), inY(k / N)]);
  const L = (key) => ({ key, value: p[key], ...lim(key, kind) });
  // the tangent diamonds slide along the first / last part of the out move (before its dwell)
  const mw = uT * (1 - p.dwellTop);
  const depU = 0.05 + 0.2 * (p.accelIn + 1), arrU = 0.95 - 0.2 * (p.accelOut + 1);
  return {
    lines: [{ pts: [[PAD, yOf(hi)], [CW - PAD, yOf(hi)]], kind: 'guide' }, { pts: [[PAD, yOf(lo)], [CW - PAD, yOf(lo)]], kind: 'guide' },
      { pts: [[PAD, yOf(0)], [xOf(0.5), yOf(100)], [CW - PAD, yOf(0)]], kind: 'ghost' }, { pts }],
    handles: [
      { ...L('inFrac'), label: 'Where in the stroke the out turn falls', shape: 'vpill', axis: 'x', x: xOf(uT), y: yOf(hi),
        text: p.inFrac == null ? 'turn as tracked' : `out turn at ${pct(f)}`, toValue: (x) => 1 - clamp(uOf(x), 0.1, 0.9) },
      { ...L('dwellTop'), label: 'Rest at the out end, share of the stroke', shape: 'vpill', axis: 'x', x: xOf(uT * (1 - p.dwellTop)), y: yOf(hi) + 16,
        text: `rest out ${pct(p.dwellTop)}`, toValue: (x) => 1 - clamp(uOf(x) / uT, 0, 1) },
      { ...L('dwellBottom'), label: 'Rest at the deep end, share of the stroke', shape: 'vpill', axis: 'x', x: xOf(uT + (1 - uT) * (1 - p.dwellBottom)), y: yOf(lo) - 16,
        text: `rest deep ${pct(p.dwellBottom)}`, toValue: (x) => 1 - clamp((uOf(x) - uT) / (1 - uT), 0, 1) },
      { ...L('accelIn'), label: 'How it leaves a turn (right: slower)', shape: 'diamond', axis: 'x', x: xOf(mw * depU), y: outY((mw * depU) / uT),
        text: `leave ${p.accelIn.toFixed(2)}`, toValue: (x) => (clamp(uOf(x) / mw, 0.05, 0.45) - 0.05) / 0.2 - 1 },
      { ...L('accelOut'), label: 'How it arrives at a turn (left: slower)', shape: 'diamond', axis: 'x', x: xOf(mw * arrU), y: outY((mw * arrU) / uT),
        text: `arrive ${p.accelOut.toFixed(2)}`, toValue: (x) => (0.95 - clamp(uOf(x) / mw, 0.55, 0.95)) / 0.2 - 1 },
      { ...L('hi'), label: 'Out end', shape: 'hpill', axis: 'y', x: xOf(0.97), y: yOf(hi), text: p.hi == null ? 'out as tracked' : `out ${Math.round(hi)}`, toValue: (_, y) => posOf(y) },
      { ...L('lo'), label: 'Deep end', shape: 'hpill', axis: 'y', x: xOf(uT), y: yOf(lo), text: p.lo == null ? 'deep as tracked' : `deep ${Math.round(lo)}`, toValue: (_, y) => posOf(y) },
    ],
  };
}

/** Orgasm (paw-d1g7, paw-nhxuq): the real orgasm (lib/fx applyFx, no device cap) over example strokes 15..95 at 1.25 Hz
 *  (the ghost), x = 2 s inside it, one marker at 1.2 s: the strokes squeezed into the band (bottom on the deep end, never
 *  stretched), the marker's kicks out of the deep end. The ceiling and deep-end pills; hi = lo is a deep hold. */
const ORG_EX = Array.from({ length: 21 }, (_, k) => ({ at: -3000 + k * 400, pos: k % 2 ? 95 : 15 }));
function orgasmModel(p, kind) {
  const params = Object.fromEntries(['lo', 'hi', ...MARKER_KEYS].map((k) => [k, p[k]]));
  const r = applyFx(ORG_EX, [{ id: 'o', kind: 'orgasm', t0: -3000, t1: 5000, params }, { id: 'm', kind: 'spurt', t0: 1200, t1: 1200, params: {} }], { maxSpeed: 0, minGapMs: 1 });
  const lo = Math.min(p.lo, p.hi), hi = Math.max(p.lo, p.hi), x = (ms) => xOf(ms / 2000), L = (key) => ({ key, value: p[key], ...lim(key, kind) });
  const win = (S) => [{ at: 0, pos: posAt(S, 0) }, ...S.filter((q) => q.at > 0 && q.at < 2000), { at: 2000, pos: posAt(S, 2000) }].map((q) => [x(q.at), yOf(q.pos)]);
  return {
    lines: [{ pts: win(ORG_EX), kind: 'ghost' }, { pts: [[PAD, yOf(hi)], [CW - PAD, yOf(hi)]], kind: 'guide' }, { pts: [[PAD, yOf(lo)], [CW - PAD, yOf(lo)]], kind: 'guide' }, { pts: win(r) }],
    handles: [
      { ...L('hi'), label: 'Depth ceiling: bigger strokes are squeezed under it (at the deep end: a deep hold)', shape: 'hpill', axis: 'y', x: xOf(0.3), y: yOf(p.hi),
        text: p.hi === p.lo ? 'deep hold' : `ceiling ${Math.round(p.hi)}`, toValue: (_, y) => clamp(posOf(y), 0, 100) },
      { ...L('lo'), label: 'Deep end: the strokes\' bottom', shape: 'hpill', axis: 'y', x: xOf(0.9), y: yOf(p.lo), text: `deep ${Math.round(p.lo)}`, toValue: (_, y) => clamp(posOf(y), 0, 100) },
    ],
  };
}
/** A marker (a spurt inside an orgasm, paw-d1g7): its orgasm's spurt shape (op = fxParams of the orgasm) at its velocity;
 *  one pill on its first kick, the velocity (the kick it reaches over the orgasm's). */
export function markerModel(op, vel) {
  const m = spurtModel({ ...op, amount: op.amount * vel }, 'orgasm'), a = Math.max(1, op.amount);
  return { lines: m.lines, handles: [{ key: 'vel', value: vel, min: 0, max: 2, step: 0.05, reset: 1, label: 'Size of its kicks, against the others in the Orgasm', shape: 'hpill', axis: 'y',
    x: m.handles[0].x, y: yOf(clamp(SP_B - op.amount * vel, 0, 100)), text: `size ${vel.toFixed(2)}×`, toValue: (_, y) => clamp((SP_B - posOf(y)) / a, 0, 2) }] };
}

/** paw-afoe: the knot's one level set, named the same in every mode. */
const KNOT_LV = { lo: 'deep', knotIn: 'catch', press: 'knot depth', knotOut: 'tie', popTo: 'pop out to', hi: 'out' };
const KNOT_TIP = { lo: 'Deep end of each stroke', knotIn: 'Catch: where the knot stops on the way in', press: 'Knot depth: where it pops in', knotOut: 'Tie: where the knot stops on the way out', popTo: 'Where it lands after it pops out', hi: 'Out end of each stroke' };
/** A knot level as a horizontal pill at x (share of the span). */
const knotLevel = (p, kind, key, x, label) => ({ key, value: p[key], ...lim(key, kind), label, shape: 'hpill', axis: 'y', x: xOf(x), y: yOf(p[key]),
  text: `${KNOT_LV[key]} ${Math.round(p[key])}`, toValue: (_, y) => clamp(posOf(y), 0, 100) });

/** Knotting: one knot cycle (the fitted move shares), its levels as horizontal pills. */
function knotModel(p, kind) {
  const fr = [p.fPull, p.fPopOut, p.fTop, p.fDown, p.fPress, p.fPopIn].map((x) => Math.max(0, x)), sum = fr.reduce((a, b) => a + b, 0) || 1;
  const lv = ['lo', 'knotOut', 'popTo', 'hi', 'knotIn', 'press'];
  let u = 0;
  const at = [0, ...fr.map((x) => (u += x / sum))];
  const pts = [[xOf(0), yOf(p.lo)], ...lv.slice(1).map((k, i) => [xOf(at[i + 1]), yOf(p[k])]), [xOf(1), yOf(p.lo)]];
  return { lines: [{ pts }], handles: lv.map((key, i) => knotLevel(p, kind, key, i ? at[i] : 0.02, KNOT_TIP[key])) };
}

/** Knotting, one knot (mode 'single') over the span (x = span time): the start level, the push, the catch and the press,
 *  the pop (time, knot depth, full depth), the settle onto the tie, and the pull-out (its length, the level it passes). */
function knotInModel(p, kind) {
  const from = p.from ?? p.hi, a = p.popAt, u0 = Math.max(0, a - p.push), uP = Math.max(u0, a - p.pressTakes), popU = 0.04;
  const b = Math.min(1, a + popU), c = Math.min(1, b + p.settle), q = p.pullOut > 0 && c < 1 ? Math.max(c, 1 - p.pullOut) : 1;
  const L = (key) => ({ key, value: p[key], ...lim(key, kind) }), lv = (key, x, label) => knotLevel(p, kind, key, x, label);
  return {
    lines: [{ pts: [[PAD, yOf(p.knotOut)], [CW - PAD, yOf(p.knotOut)]], kind: 'guide' }, { pts: [[PAD, yOf(p.lo)], [CW - PAD, yOf(p.lo)]], kind: 'guide' },
      { pts: knotInKeys(p, from, popU).map(([u, pos]) => [xOf(u), yOf(pos)]) }],
    handles: [
      { ...L('from'), label: 'Depth the move starts from; empty: as tracked', shape: 'hpill', axis: 'y', x: xOf(Math.min(0.04, u0 / 2)), y: yOf(from),
        text: p.from == null ? 'from as tracked' : `from ${Math.round(from)}`, toValue: (_, y) => clamp(posOf(y), 0, 100) },
      { ...L('push'), label: 'Push takes, share of the span before the pop', shape: 'vpill', axis: 'x', x: xOf(u0), y: yOf(from) + 16,
        text: `push ${pct(Math.min(p.push, a))}`, toValue: (x) => clamp(a - uOf(x), 0.05, a) },
      lv('knotIn', Math.max(0, uP - 0.06), 'Catch: where the press starts'),
      { ...L('pressTakes'), label: 'Press takes, share of the span before the pop', shape: 'vpill', axis: 'x', x: xOf(uP), y: yOf(p.knotIn) - 16,
        text: `press ${pct(p.pressTakes)}`, toValue: (x) => clamp(a - uOf(x), 0, a - u0) },
      lv('press', Math.max(0, a - 0.03), 'Knot depth: where the knot pops'),
      { ...L('popAt'), label: 'The knot pops at (share of the span)', shape: 'vpill', axis: 'x', x: xOf(a), y: yOf((p.press + p.lo) / 2),
        text: `pops at ${pct(a)}`, toValue: (x) => clamp(uOf(x), 0.05, 1) },
      lv('lo', Math.min(0.99, b + 0.02), 'Deep: where the pop lands'),
      { ...L('settle'), label: 'Settles over, share of the span after the pop', shape: 'vpill', axis: 'x', x: xOf(c), y: yOf(p.knotOut) - 16,
        text: `settle ${pct(p.settle)}`, toValue: (x) => clamp(uOf(x) - b, 0, 0.5) },
      lv('knotOut', q < 1 ? (c + q) / 2 : 0.97, 'Tie: where it settles'),
      { ...L('pullOut'), label: 'Pull-out takes (far right: held at the tie)', shape: 'vpill', axis: 'x', x: xOf(1 - p.pullOut), y: yOf(p.knotOut) + 16,
        text: p.pullOut > 0 ? `pull-out ${pct(p.pullOut)}` : 'held', toValue: (x) => clamp(1 - uOf(x), 0, 0.5) },
      ...(q < 1 ? [lv('popTo', q + 0.36 * (1 - q), 'Pull-out passes')] : []),
    ],
  };
}

/** Knotting, unknot (mode 'unknot'): the knot coming out over the span (x = span time): the tie, the pull (start pill,
 *  tug diamonds: the first slip's depth and, left-right, how many), the catch where the knot gives, the pop (time, where
 *  it lands), the settle and the level it ends at. */
function unknotModel(p, kind) {
  const to = p.to ?? 100, a = p.popAt, u0 = Math.max(0, a - p.pull), b = Math.min(1, a + 0.04), c = Math.min(1, b + p.settle), n = Math.round(p.tugs);
  const L = (key) => ({ key, value: p[key], ...lim(key, kind) }), mw = Math.max(a - u0, 1e-3), lv = (key, x, label) => knotLevel(p, kind, key, x, label);
  const line = (w) => p.knotOut + w * (p.knotIn - p.knotOut), wTug = n ? 0.4 + 0.3 / n : 0.9;   // the first slip (no tugs: parked at 0.9)
  return {
    lines: [{ pts: [[PAD, yOf(p.knotOut)], [CW - PAD, yOf(p.knotOut)]], kind: 'guide' }, { pts: [[PAD, yOf(to)], [CW - PAD, yOf(to)]], kind: 'guide' },
      { pts: unknotKeys(p, to).map(([u, pos]) => [xOf(u), yOf(pos)]) }],
    handles: [
      lv('knotOut', Math.min(0.04, u0 / 2), 'Tie: held until the pull'),
      { ...L('pull'), label: 'Pull length, share of the span before the pop', shape: 'vpill', axis: 'x', x: xOf(u0), y: yOf(p.knotOut) - 16,
        text: `pull ${pct(Math.min(p.pull, a))}`, toValue: (x) => clamp(a - uOf(x), 0.05, a) },
      { ...L('tugs'), label: 'Tugs before it gives (left: more, far right: none)', shape: 'diamond', axis: 'x', x: xOf(u0 + wTug * mw), y: yOf(line(wTug)) - 14,
        text: `${n} tug${n === 1 ? '' : 's'}`, toValue: (x) => { const w = (uOf(x) - u0) / mw; return w >= 0.78 ? 0 : clamp(Math.round(0.3 / Math.max(0.01, w - 0.4)), 1, 6); } },
      ...(n ? [{ ...L('tugAmp'), label: 'How far each tug slips back in', shape: 'diamond', axis: 'y', x: xOf(u0 + wTug * mw), y: yOf(Math.max(0, line(wTug) - p.tugAmp)),
        text: `slip ${Math.round(p.tugAmp)}`, toValue: (_, y) => clamp(line(wTug) - posOf(y), 0, 30) }] : []),
      lv('knotIn', Math.max(0, a - 0.07), 'Catch: where the knot gives'),
      { ...L('popAt'), label: 'The knot pops out at (share of the span)', shape: 'vpill', axis: 'x', x: xOf(a), y: yOf((p.knotIn + p.popTo) / 2),
        text: `pops at ${pct(a)}`, toValue: (x) => clamp(uOf(x), 0.05, 1) },
      lv('popTo', Math.min(0.99, b + 0.02), 'The pop lands at'),
      { ...L('settle'), label: 'Settles over, share of the span after the pop', shape: 'vpill', axis: 'x', x: xOf(c), y: yOf(to) + 16,
        text: `settle ${pct(p.settle)}`, toValue: (x) => clamp(uOf(x) - b, 0, 0.5) },
      { ...L('to'), label: 'Depth it ends at, held to the end; empty: as tracked', shape: 'hpill', axis: 'y', x: xOf(0.97), y: yOf(to),
        text: p.to == null ? 'to as tracked' : `to ${Math.round(to)}`, toValue: (_, y) => clamp(posOf(y), 0, 100) },
    ],
  };
}

/** Spurt (paw-nhxuq): its keys kicking down from a trace at 70, x = -150..1000 ms around the frame (fixed: a drag never
 *  moves its own scale): the first kick's size (pill on its peak), the half-swing (diamond on its return), the next kick's
 *  share (decay, pill on its peak) and the kicks (a pill on a track along the floor, 1..12). */
const SP_B = 70;
function spurtModel(p, kind) {
  const ms0 = -150, ms1 = 1000, xMs = (ms) => xOf((clamp(ms, ms0, ms1) - ms0) / (ms1 - ms0)), msX = (x) => ms0 + uOf(x) * (ms1 - ms0);
  const keys = spurtKeys(p), n = Math.round(p.count), w = p.swing, y = (o) => yOf(clamp(SP_B - o, 0, 100)), L = (key) => ({ key, value: p[key], ...lim(key, kind) });
  const track = (u) => xOf(0.04 + 0.92 * u);
  return {
    lines: [{ pts: [[PAD, yOf(SP_B)], [CW - PAD, yOf(SP_B)]], kind: 'ghost' }, { pts: [[xMs(0), PAD], [xMs(0), CH - PAD]], kind: 'guide' },
      { pts: [[PAD, yOf(SP_B)], ...keys.map(([t, o]) => [xMs(t), y(o)]), [CW - PAD, yOf(SP_B)]] }],
    handles: [
      { ...L('amount'), label: 'Size of the first kick', shape: 'hpill', axis: 'y', x: xMs(w), y: y(p.amount),
        text: `kick ${Math.round(p.amount)}`, toValue: (_, yy) => clamp(SP_B - posOf(yy), 0, SP_B) },
      { ...L('swing'), label: 'Each kick up or down takes (ms)', shape: 'diamond', axis: 'x', x: xMs(2 * w), y: yOf(SP_B) + 12,
        text: `${Math.round(w)} ms`, toValue: (x) => clamp(msX(x) / 2, 20, 500) },
      ...(n > 1 ? [{ ...L('decay'), label: 'Each kick, of the one before', shape: 'hpill', axis: 'y', x: xMs(3 * w), y: y(p.amount * p.decay),
        text: `next ${pct(p.decay)}`, toValue: (_, yy) => clamp((SP_B - posOf(yy)) / Math.max(1, p.amount), 0.1, 1) }] : []),
      { ...L('count'), label: 'Kicks: drag along the floor', shape: 'vpill', axis: 'x', x: track((n - 1) / 11), y: CH - PAD + 6,
        text: `${n} kick${n === 1 ? '' : 's'}`, toValue: (x) => clamp(Math.round(1 + (11 * (uOf(x) - 0.04)) / 0.92), 1, 12) },
    ],
  };
}

/** Throbbing: three beats on a flat trace over -100..2100 ms (x = ms, fixed, so dragging the period moves the second
 *  beat; depth drawn x2): the dip's depth, attack / release diamonds on the trace, the period pill on the second beat,
 *  and the lub-dub pill (its build / fade is the strength envelope). point (a single throb: one beat long): the one beat
 *  over -100..800 ms, no period. idle: why the period plays nothing now (mod-menu.js beatIdle), said on its pill. */
const SPAN_ONLY = new Set(['period', 'jitter']);
function throbModel(p, kind, point = false, idle = '') {
  const ms0 = -100, ms1 = point ? 800 : 2100, xMs = (ms) => xOf((ms - ms0) / (ms1 - ms0)), msX = (x) => ms0 + uOf(x) * (ms1 - ms0);
  const sg = p.dir === 'swell' ? 1 : -1, B = sg < 0 ? 90 : 10,
    off = (v) => sg * 80 * (Math.abs(v) / 40) ** 0.6, back = (y) => 40 * (clamp(sg * (posOf(y) - B), 0, 80) / 80) ** (1 / 0.6),   // a small beat drawn larger, 40 the whole plot
    A = p.amount, K = throbBeat(p), L = (key) => ({ key, value: p[key], ...lim(key, kind) });   // the attack / release diamonds sit on the trace: the depth pill is always off it
  const pts = [[PAD, yOf(B)]];
  for (let tb = 0; tb <= ms1; tb += point ? Infinity : Math.max(p.period, K[K.length - 1][0])) for (const [dt, o] of K) if (tb + dt <= ms1) pts.push([xMs(tb + dt), yOf(B + off(o))]);
  pts.push([CW - PAD, yOf(B)]);
  const atk = K[1][0], end = K[K.length - 1][0], dub = p.double > 0 ? K[3] : [Math.max(120, atk + 20) + p.attack, 0];
  const bpm = Math.round(60000 / p.period), up = sg < 0 ? -14 : 14;
  return {
    lines: [{ pts: [[PAD, yOf(B)], [CW - PAD, yOf(B)]], kind: 'ghost' }, { pts: [[PAD, yOf(B + off(A))], [CW - PAD, yOf(B + off(A))]], kind: 'guide' }, { pts }],
    handles: [
      { ...L('amount'), label: `How far each beat ${sg < 0 ? 'dips' : 'swells out'} from the strokes`, shape: 'hpill', axis: 'y', x: xMs(atk), y: yOf(B + off(A)),
        text: `${sg < 0 ? '−' : '+'}${Math.round(A)}`, toValue: (_, y) => back(y) },
      { ...L('attack'), label: 'The dip takes (ms)', shape: 'diamond', axis: 'x', x: xMs(atk), y: yOf(B),
        text: `down ${Math.round(p.attack)} ms`, toValue: (x) => clamp(msX(x), 10, 500) },
      { ...L('release'), label: 'The return takes (ms)', shape: 'diamond', axis: 'x', x: xMs(end), y: yOf(B),
        text: `back ${Math.round(p.release)} ms`, toValue: (x) => clamp(msX(x) - (end - p.release), 20, 1500) },
      { ...L('period'), label: idle ? `Time between beats, not used: ${idle}` : `Time between beats, ${bpm} bpm; drag the second beat`, shape: 'vpill', axis: 'x', x: xMs(p.period), y: yOf(B) - 2 * up,
        text: `${Math.round(p.period)} ms · ${idle ? 'not used' : `${bpm} bpm`}`, toValue: (x) => clamp(msX(x), 250, 2000) },
      { ...L('double'), label: 'Second beat right after each one, share of the first; 0: none', shape: 'hpill', axis: 'y', x: xMs(dub[0]), y: yOf(B + off(A * p.double)),
        text: p.double > 0 ? `2nd beat ${pct(p.double)}` : 'no 2nd beat', toValue: (_, y) => clamp(back(y) / Math.max(1, A), 0, 1) },
    ].filter((h) => !point || !SPAN_ONLY.has(h.key)),
  };
}

/** paw-r0vv9, Bumping: the real bump (lib/fx bumpFx at the default device) on one example thrust, 1 stroke/s, 90 -> 10 -> 90,
 *  around where it hits (x = 220 ms before the hit to 440 after, y = 0..85: room for the deepest stop and the biggest
 *  rebound). Each axis is set by no setting dragged along it, so a drag never moves its own scale: where it stops short
 *  (up / down), how hard it arrives (a diamond on the arrival), the rebound and the next bounce (decay) up / down, the
 *  spacing (the first bounce's end, left / right) and the count (a pill on a track along the floor, 1..6). The ghost is
 *  the stroke as tracked. */
const BUMP_EX = Array.from({ length: 201 }, (_, k) => ({ at: k * 10, pos: Math.round(50 - 40 * Math.cos((2 * Math.PI * (k * 10 - 1000)) / 1000)) }));
const flipped = (S) => S.map((q) => ({ at: q.at, pos: 100 - q.pos }));
/** Flick bumps off the tops (the same bump on the script turned over), so it runs on the example turned over and is drawn turned back: the
 *  hit is at the deep end here as in Bumping's. Slap's bounces end on the deep turn (its own apply, home: true). */
function bumpModel(p, kind) {
  const mir = kind === 'flick', raw = FX_KINDS[kind].apply(mir ? flipped(BUMP_EX) : BUMP_EX, 0, 2000, p, {}), r = mir ? flipped(raw) : raw, s = 10 + p.short, g = p.spacing, n = Math.round(p.count), L = (key) => ({ key, value: p[key], ...lim(key, kind) });
  const tin = r.find((q) => q.at > 500 && q.pos <= Math.round(s))?.at ?? 1000, ms0 = tin - 220, ms1 = tin + 440, Z = 85;
  const xMs = (ms) => xOf((clamp(ms, ms0, ms1) - ms0) / (ms1 - ms0)), msX = (x) => ms0 + uOf(x) * (ms1 - ms0);
  const yB = (pos) => PAD + (1 - clamp(pos, 0, Z) / Z) * (CH - 2 * PAD), posB = (y) => Z * (1 - (y - PAD) / (CH - 2 * PAD));
  const win = (S) => S.filter((q) => q.at >= ms0 && q.at <= ms1).map((q) => [xMs(q.at), yB(q.pos)]);
  const hitMs = tin - 160 + 120 * ((p.hit ?? 1) - 1), at = (t) => r.reduce((v, q) => (q.at <= t ? q.pos : v), s), track = (u) => xOf(0.04 + 0.92 * u);
  return {
    lines: [{ pts: win(BUMP_EX), kind: 'ghost' }, { pts: [[PAD, yB(s)], [CW - PAD, yB(s)]], kind: 'guide' }, { pts: win(r) }],
    handles: [
      { ...L('short'), label: mir ? 'How far it stops short of the out end' : 'How far it stops short of the deep end', shape: 'hpill', axis: 'y', x: xMs(tin), y: yB(s), text: `short ${Math.round(p.short)}`,
        toValue: (_, y) => clamp(posB(y) - 10, 0, 40) },
      ...(fxSchema(kind).some((x) => x.key === 'hit') ? [{ ...L('hit'), label: 'How hard it arrives (right: harder)', shape: 'diamond', axis: 'x', x: xMs(hitMs), y: yB(at(hitMs)), text: `hit ${p.hit.toFixed(2)}×`,
        toValue: (x) => 1 + clamp((msX(x) - (tin - 160)) / 120, 0, 1) }] : []),   // a Slap has none
      { ...L('bounce'), label: 'Height of the first rebound', shape: 'hpill', axis: 'y', x: xMs(tin + g), y: yB(s + p.bounce), text: `rebound ${Math.round(p.bounce)}`,
        toValue: (_, y) => clamp(posB(y) - s, 0, 30) },
      ...(n > 1 ? [{ ...L('decay'), label: 'Each bounce, of the one before', shape: 'hpill', axis: 'y', x: xMs(tin + 3 * g), y: yB(s + p.bounce * p.decay),
        text: `next ${pct(p.decay)}`, toValue: (_, y) => clamp((posB(y) - s) / Math.max(1, p.bounce), 0.1, 1) }] : []),
      { ...L('spacing'), label: 'Time each bounce up or down takes, in ms', shape: 'vpill', axis: 'x', x: xMs(tin + 2 * g), y: yB(s) + 16, text: `${Math.round(g)} ms`,
        toValue: (x) => clamp((msX(x) - tin) / 2, 20, 200) },
      { ...L('count'), label: 'Bounces (as many as fit): drag along the floor', shape: 'vpill', axis: 'x', x: track((n - 1) / 5), y: CH - PAD + 6,
        text: `${n} bounce${n === 1 ? '' : 's'}`, toValue: (x) => clamp(Math.round(1 + (5 * (uOf(x) - 0.04)) / 0.92), 1, 6) },
    ],
  };
}

/** Does a kind have a strength envelope (a span kind with no `noEnv`)? Nudge and Patch have none: no handles, no presets. */
export const hasEnv = (kind) => !!FX_KINDS[kind] && !FX_KINDS[kind].point && !FX_KINDS[kind].noEnv;
/** A kind with no curve of its own: what it does to its sample strokes (lib/fx-looks.js sampleOf), before and after, from its real math, with the
 *  stroke lane's own handles on it (lib/fx-handles.js), so the card and the lane say the same. */
function sampleModel(kind, p) {
  const s = sampleOf(kind);
  if (!s) return { lines: [], handles: [] };
  const [a, b] = s.view, [lo, hi] = s.y, X = (t) => PAD + ((t - a) / (b - a)) * (CW - 2 * PAD), Y = (v) => PAD + (1 - (v - lo) / (hi - lo)) * (CH - 2 * PAD);
  const T = (x) => a + ((x - PAD) / (CW - 2 * PAD)) * (b - a), P = (y) => lo + (1 - (y - PAD) / (CH - 2 * PAD)) * (hi - lo);
  const params = Object.fromEntries(Object.entries(kind === 'nudge' ? { ...p, at: 2400 } : p).filter(([k]) => !ENV_KEYS.has(k))), e = { id: 's', kind, t0: s.span[0], t1: s.span[1], params }, q = fxParams(e);
  const win = (S) => [{ at: a, pos: posAt(S, a) }, ...S.filter((x) => x.at > a && x.at < b), { at: b, pos: posAt(S, b) }].map((x) => [X(x.at), Y(x.pos)]);
  const after = applyFx(s.base, [e], { maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs });
  const H = handlesOf({ ...e, t0: Math.max(e.t0, a), t1: Math.min(e.t1, b) }, q, { base: s.base, rateMax: tremoloTop(CEILING.minGapMs) }).filter((h) => !h.click && h.u == null && h.id !== 't0' && h.id !== 't1');
  const name = (key) => fxSchema(kind).find((x) => x.key === key)?.label ?? key;
  const one = (h, key, axis) => ({ key, value: p[key], ...lim(key, kind), label: name(key), shape: axis === 'x' ? 'vpill' : 'hpill', axis, x: clamp(X(h.t), PAD, CW - PAD), y: clamp(Y(h.pos), PAD / 2, CH - PAD / 2), text: h.label ?? '',
    toValue: (x, y) => h.set({ t: T(x), pos: P(y), u: 0, px: 0 }, { t: h.t, pos: h.pos, u: 0, px: 0, p: q })[key] });
  return { lines: [{ pts: win(s.base), kind: 'ghost' }, { pts: win(after) }],
    handles: H.flatMap((h) => (h.id === 'turn' ? [{ ...one(h, 'dpos', 'y'), text: `${p.dpos >= 0 ? 'shallower' : 'deeper'} by ${Math.abs(p.dpos)}` }, { ...one({ ...h, t: h.t + 0.12 * (b - a) }, 'dms', 'x'), text: `${p.dms >= 0 ? 'later' : 'earlier'} by ${Math.abs(p.dms)} ms` }] : [one(h, h.id, h.glyph === 'vpill' ? 'x' : 'y')])) };
}

/** -> {lines, handles} for CurveEditor; p = fxParams(modifier) merged with the drag draft (knotting: p.mode resolved,
 *  'single' draws the one knot in, 'unknot' the knot coming out, anything else the cycle); point = a single throb
 *  (one beat long: its one beat). A Push in / Pull out is its path of dots (DotCurve.svelte on lib/fx-handles.js pushDots). */
export function curveModel(kind, p, point = false, idle = '') {
  return kind === 'shape' ? reshapeModel(p, kind) : kind === 'knotting' ? (p.mode === 'single' ? knotInModel(p, kind) : p.mode === 'unknot' ? unknotModel(p, kind) : knotModel(p, kind))
    : kind === 'bumping' || kind === 'flick' || kind === 'slap' ? bumpModel(p, kind) : kind === 'spurt' ? spurtModel(p, kind) : PULSED.has(MOMENT_PARENTS[kind]?.parent ?? kind) ? throbModel(p, kind, point || !!MOMENT_PARENTS[kind], idle) : kind === 'orgasm' ? orgasmModel(p, kind) : sampleModel(kind, p);
}
/** paw-d1g7: an orgasm's markers' spurt shape (its MARKER_KEYS) as the spurt curve, at velocity 1. */
export const orgasmSpurtModel = (p) => spurtModel(p, 'orgasm');
// numbers with no handle that still belong in the twins (the rest of a kind's schema stays at its defaults)
const EXTRA = { knotting: ['variation'], spurt: ['vel'], throbbing: ['jitter', 'mix'], winking: ['jitter', 'mix'] };
const ENV_KEYS = new Set(ENV.map((s) => s.key));
/** The kinds with a curve of their own; the rest are drawn on their sample strokes (sampleModel). */
const OWN_CURVE = new Set(['shape', 'knotting', 'bumping', 'flick', 'slap', 'spurt', 'throb', 'wink', 'throbbing', 'winking', 'orgasm']);
/** The choices of a kind drawn on its sample (Wriggle's direction, Shudder's end ...): [{key, label, value, choices}], buttons under its curve. */
export const choicesOf = (kind, p) => (OWN_CURVE.has(kind) ? [] : fxSchema(kind).filter((s) => s.type === 'choice').map((s) => twinOf(kind, p, s)));
/** One schema param as a field: a number (shown as a person reads it: unitOf), or a choice (a segmented control). An `optional` one is
 *  null = as tracked: an empty state whose button sets `seed` (the middle of its range). `reset`: what a double-click writes. */
function twinOf(kind, p, s) {
  const base = { key: s.key, label: s.label, reset: lim(s.key, kind).reset };
  if (s.type === 'choice') return { ...base, type: 'choice', value: p[s.key] ?? s.default, choices: s.choices.map((c) => (typeof c === 'string' ? { value: c, label: c.charAt(0).toUpperCase() + c.slice(1) } : c)) };
  const u = unitOf(s.unit), seed = Math.round((((s.min ?? 0) + (s.max ?? 100)) / 2) / (s.step || 1)) * (s.step || 1);
  return { ...base, value: s.optional ? p[s.key] ?? null : p[s.key] ?? s.default ?? s.min, min: s.min, max: fieldMax(kind, s), step: s.step, unit: u.unit, scale: u.scale, ...(s.optional ? { optional: true, seed } : {}) };
}
/** The fields of a kind's numbers: one per handle plus EXTRA[kind] (null = as tracked shows the default); a kind drawn on its sample gets
 *  every number of its schema, the amount over the span aside (its own editor). Its choices are the card's own buttons (choicesOf). */
export function curveTwins(kind, p, handles = curveModel(kind, p).handles, point = false) {
  if (!OWN_CURVE.has(kind)) return fxSchema(kind).filter((s) => !ENV_KEYS.has(s.key) && (s.type === 'number' || s.type === 'int') && !(kind === 'nudge' && s.key === 'at')).map((s) => twinOf(kind, p, s));
  const keys = new Set([...handles.map((h) => h.key), ...((kind === 'knotting' && p.mode && p.mode !== 'cycles' ? [] : EXTRA[kind]) || []).filter((k) => !(point && SPAN_ONLY.has(k)))]);
  return fxSchema(kind).filter((s) => keys.has(s.key)).map((s) => twinOf(kind, p, s));
}

