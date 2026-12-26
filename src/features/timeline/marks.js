// marks.js -- the action line: bases (what is happening), secondaries, modifiers and moments, and their edits. Pure; lists are immutable.
// A mark is {id, kind, t0, t1?, mode?} + action fields {tag?, path?, label?, family?} (see families.js).
// Every edit returns the new list, or null when nothing changes or it is refused.
import { familyOf, sameAction } from './families.js';

export const MARK_KINDS = ['base', 'second', 'mod', 'moment'];
export const MODES = ['blend', 'override', 'ignore'];
export const MIN_MS = 1;
const MOMENTS = ['tie', 'untie', 'spurt', 'throb', 'wink'];

let seq = 0;
export const newMarkId = () => `mk${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const shallowSame = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => a[x] === b[x]); };
const byTime = (a, b) => MARK_KINDS.indexOf(a.kind) - MARK_KINDS.indexOf(b.kind) || a.t0 - b.t0;
const bases = (marks) => marks.filter((m) => m.kind === 'base').sort((a, b) => a.t0 - b.t0);

/** One entry made valid, or null when it cannot be. Returns the same object when it is already fine. */
function fix(m) {
  if (!m || typeof m !== 'object' || !MARK_KINDS.includes(m.kind) || !fin(m.t0)) return null;
  const n = { ...m }, t0 = (n.t0 = Math.max(0, m.t0));
  if (m.kind === 'moment') { if (!MOMENTS.includes(m.tag)) return null; }
  else if (m.kind === 'base') { if (n.t1 !== undefined && !(fin(n.t1) && (n.t1 = Math.max(0, n.t1)) > t0)) delete n.t1; }
  else {
    if (!fin(n.t1) || (n.t1 = Math.max(0, n.t1)) <= t0 || (m.kind === 'mod' && m.tag === 'tied')) return null;
    if (!MODES.includes(n.mode)) n.mode = 'blend';
  }
  return shallowSame(n, m) ? m : n;
}

/** Garbage dropped or clamped, ids unique, one base per t0, one moment of a kind per t0, sorted. The same array when it was already normal. */
export function normMarks(list) {
  if (!Array.isArray(list)) return [];
  let out = list.map(fix).filter(Boolean);
  const lastBase = new Map();
  out.forEach((m, i) => m.kind === 'base' && lastBase.set(m.t0, i));
  out = out.filter((m, i) => m.kind !== 'base' || lastBase.get(m.t0) === i);
  const onFrame = new Set();   // paw-ksaq: one moment of a kind per frame (one marker per cumshot), so a move onto one is refused (patch)
  out = out.filter((m) => m.kind !== 'moment' || (!onFrame.has(m.tag + '@' + m.t0) && onFrame.add(m.tag + '@' + m.t0)));
  const ids = new Set();
  out = out.map((m) => { if (m.id && !ids.has(m.id)) { ids.add(m.id); return m; } const id = newMarkId(); ids.add(id); return { ...m, id }; });
  out = [...out].sort(byTime);
  const bs = bases(out);
  out = out.map((m) => { const nx = m.kind === 'base' && m.t1 !== undefined && bs[bs.indexOf(m) + 1]; if (!nx || m.t1 < nx.t0) return m; const { t1, ...rest } = m; return rest; });
  return out.length === list.length && out.every((m, i) => m === list[i]) ? list : out;
}

/** Each base from its t0 to its own t1, else the next base's t0, else dur. */
export function baseSpans(marks, dur) {
  const bs = bases(marks), spans = [];
  bs.forEach((m, i) => {
    const prev = spans[i - 1], span = { id: m.id, tag: m.tag, ...(m.path && { path: m.path }), t0: m.t0, t1: m.t1 ?? bs[i + 1]?.t0 ?? dur, mark: m };
    span.split = !!prev && sameAction(prev.mark, m);
    span.alt = !!prev && prev.t1 === m.t0 && familyOf(prev.mark) === familyOf(m) && !sameAction(prev.mark, m) && !prev.alt;
    spans.push(span);
  });
  return spans;
}

/** The gaps between a base's end and the next base's start. */
export function repositions(marks, dur) {
  const bs = bases(marks);
  return bs.flatMap((m, i) => (m.t1 !== undefined && bs[i + 1] && m.t1 < bs[i + 1].t0 ? [{ t0: m.t1, t1: bs[i + 1].t0 }] : []));
}

export const baseAt = (marks, t, dur) => baseSpans(marks, dur).find((s) => s.t0 <= t && t < s.t1) ?? null;

// -- edits --
const done = (marks, next) => { const n = normMarks(next); return JSON.stringify(n) === JSON.stringify(marks) ? null : n; };
const act = ({ tag, path, label, family }) => ({ ...(tag !== undefined && { tag }), ...(path && { path }), ...(label !== undefined && { label }), ...(family !== undefined && { family }) });
const find = (marks, id) => marks.find((x) => x.id === id);
/** One mark rewritten; refused (null) when it would drop or overwrite any mark. */
const patch = (marks, id, f) => { const m = find(marks, id), n = m && normMarks(marks.map((x) => (x === m ? f(x) : x))); return n && n.length === marks.length ? done(marks, n) : null; };

/** The base covering time t (its own end, else the next base's start), before it is edited. */
const holding = (marks, t) => baseAt(marks, t, Infinity)?.mark;

/** A base from t0 on. Inside a base with its own end it ends there too; on that base's own t0 only the action changes (its end,
 *  range and tease stay). */
export function addBase(marks, { t0, ...a }) {
  if (!fin(t0) || marks.some((m) => m.kind === 'base' && m.t0 === Math.max(0, t0) && sameAction(m, a))) return null;
  t0 = Math.max(0, t0);
  const c = holding(marks, t0), { tag, path, label, family, ...kept } = c?.t0 === t0 ? c : c?.t1 !== undefined ? { t1: c.t1 } : {};
  return done(marks, [...marks, { ...kept, id: newMarkId(), kind: 'base', t0, ...act(a) }]);
}

/** A base over [t0, t1); the base it interrupts resumes at t1 as a new mark. */
export function insertBase(marks, { t0, t1, ...a }) {
  if (!fin(t0) || !fin(t1)) return null;
  t0 = Math.max(0, t0);
  if (t1 <= t0) return null;
  const c = holding(marks, t1), resume = c && c.t0 < t1 && { ...c, id: newMarkId(), t0: t1 };
  const kept = marks.filter((m) => m.kind !== 'base' || m.t0 < t0 || m.t0 >= t1);
  return done(marks, [...kept, { id: newMarkId(), kind: 'base', t0, t1, ...act(a) }, ...(resume ? [resume] : [])]);
}

export function endBaseAt(marks, t) {
  const b = fin(t) && holding(marks, t);
  return b && t > b.t0 ? patch(marks, b.id, (m) => ({ ...m, t1: t })) : null;
}

export const clearEnd = (marks, id) => (find(marks, id)?.kind === 'base' ? patch(marks, id, ({ t1, ...m }) => m) : null);

/** A base t0 moves between the previous base's t0 and its own end (a frame apart); a t1 between its t0 and the next base's t0. */
export function moveBoundary(marks, id, edge, t, frameMs = MIN_MS) {
  const bs = bases(marks), i = bs.findIndex((b) => b.id === id);
  if (i < 0 || !fin(t) || (edge !== 't0' && edge !== 't1')) return null;
  const b = bs[i], prev = bs[i - 1], next = bs[i + 1];
  if (edge === 't1') {
    const hi = next?.t0 ?? Infinity;
    if (b.t0 + frameMs > hi) return null;
    const v = Math.min(Math.max(t, b.t0 + frameMs), hi);
    return patch(marks, id, (m) => ({ ...m, t1: v }));
  }
  const lo = prev ? prev.t0 + frameMs : 0, hi = (b.t1 ?? next?.t0 ?? Infinity) - frameMs;
  if (lo > hi) return null;
  const v = Math.min(Math.max(t, lo), hi);
  return done(marks, marks.map((m) => (m === b ? { ...m, t0: v } : m === prev && m.t1 !== undefined && m.t1 > v ? { ...m, t1: v } : m)));
}

export function addRanged(marks, { kind, tag, path, t0, t1, mode = 'blend', label, family }) {
  if ((kind !== 'second' && kind !== 'mod') || !fin(t0) || !fin(t1) || t1 <= t0 || !MODES.includes(mode)) return null;
  return done(marks, [...marks, { id: newMarkId(), kind, t0, t1, mode, ...act({ tag, path: kind === 'second' ? path : undefined, label, family }) }]);
}

/** A moment on its frame; refused (null) where the same moment already is (one marker per cumshot, as the old U). */
export const addMoment = (marks, { tag, t0 }) => (MOMENTS.includes(tag) && fin(t0) && !marks.some((m) => m.kind === 'moment' && m.tag === tag && m.t0 === t0)
  ? done(marks, [...marks, { id: newMarkId(), kind: 'moment', tag, t0 }]) : null);

/** Mark id, or several (ids), moved: by dt ms, never before 0, or each time t to dt(t). Refused where one would drop another. */
export function moveMark(marks, id, dt) {
  const go = marks.filter((m) => [id].flat().includes(m.id)), d = Math.max(dt, -Math.min(...go.map((m) => m.t0))), by = typeof dt === 'function' ? dt : (t) => t + d;
  if (!go.length || (by !== dt && !(fin(dt) && dt))) return null;
  const n = normMarks(marks.map((x) => (go.includes(x) ? { ...x, t0: by(x.t0), ...(x.t1 !== undefined && { t1: by(x.t1) }) } : x)));
  return n.length === marks.length ? done(marks, n) : null;
}

export const resizeMark = (marks, id, t0, t1) => (fin(t0) && fin(t1) && t1 > t0 && find(marks, id)?.kind !== 'moment' ? patch(marks, id, (m) => ({ ...m, t0, t1 })) : null);

export function setTag(marks, id, a) {
  const next = marks.map((m) => { if (m.id !== id) return m; const { tag, path, label, family, ...rest } = m; return { ...rest, ...act(a) }; });
  return normMarks(next).length === marks.length ? done(marks, next) : null;
}

export const setMode = (marks, id, mode) => (MODES.includes(mode) && ['second', 'mod'].includes(find(marks, id)?.kind) ? patch(marks, id, (m) => ({ ...m, mode })) : null);

/** A secondary becomes the base over its span. */
export function promote(marks, id) {
  const m = find(marks, id);
  if (m?.kind !== 'second') return null;
  const { tag, path, label, family, t0, t1 } = m;
  return insertBase(marks.filter((x) => x !== m), { t0, t1, tag, path, label, family });
}

/** A base becomes a blend secondary over its span (dur: where the last one runs to); the base before it runs on under it. Its range /
 *  tease stay behind (a secondary has none). */
export function demote(marks, id, dur) {
  const m = find(marks, id), s = m?.kind === 'base' && baseSpans(marks, dur).find((x) => x.id === id);
  if (!s || !(s.t1 > s.t0)) return null;
  const { tag, path, label, family } = m;
  return addRanged(marks.filter((x) => x !== m), { kind: 'second', tag, path, label, family, t0: s.t0, t1: s.t1 });
}

/** A base mark's depth band settings: patch {range} and / or {tease} (null removes it). Bases only (range is the action's:
 *  Autorange reads it for every shot under it; tease too, unless it lists the shots teased whole [{t0, t1}]). */
export function setBand(marks, id, p) {
  if (find(marks, id)?.kind !== 'base' || !p) return null;
  return patch(marks, id, (m) => { const n = { ...m }; for (const k of ['range', 'tease']) if (k in p) { if (p[k] == null) delete n[k]; else n[k] = p[k]; } return n; });
}
export const deleteMark = (marks, id) => (marks.some((m) => m.id === id) ? marks.filter((m) => m.id !== id) : null);
