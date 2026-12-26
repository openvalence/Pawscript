// owned-fx.js -- effects owned by a mark (doc.fx entries with `on`): their times follow the owner. Pure, but for the last
// picks below (one map per window, written into the project).
import { makeMod } from './mods.js';
import { HERE, unlinkFx } from './fx-edit.js';
import { insertBase, addRanged, addMoment, deleteMark, newMarkId, normMarks } from './marks.js';
import { NAMED, kindOfTag, tagOfKind, isModKind, markLabel } from './families.js';
import { freshParams } from '../../lib/fx-kinds.js';
import { posAt } from '../../lib/core/script.js';
import { fxSchema, fxParams, KNOT_IN_KEYS, baseTurns, MOMENT_PARENTS, PULSED, FX_KINDS, orgasmOf, isPointFx, isPushFx, knotMode, envFlat, strength, envOf, driveOf, withDrive, onlyOf, withOnly } from '../../lib/fx.js';
import { envKeys, ENV_MAX, monotone, strokesUnder } from '../../lib/fx-keys.js';

export const KNOT_LEAD_MS = 1500;

// ---- UI audit 2 call 10: a new modifier inherits the last pick of its kind (its beat, the kind of source its strength
// follows: Flat, Thrust, a part or a mask, never a run id). No settings row. Kept in project.extra.modLast so a reopened
// project starts from them (loadPicks, read on trackedOf). ----
const LAST = new Map(), loaded = new WeakSet();
/** A pick of kind's {beat} or {strengthFrom} (null = Flat): kept, and written into the project outside the undo steps. */
export function notePick(app, kind, patch) {
  LAST.set(kind, { ...LAST.get(kind), ...patch });
  const p = app?.doc?.project;
  if (p) app.doc.project = { ...p, extra: { ...(p.extra || {}), modLast: Object.fromEntries(LAST) } };
}
/** The project's saved picks, once per project.extra object; a pick made in this window wins. */
export function loadPicks(app) {
  const x = app?.doc?.project?.extra;
  if (!x || loaded.has(x)) return;
  loaded.add(x);
  for (const [k, v] of Object.entries(x.modLast || {})) LAST.set(k, { ...v, ...LAST.get(k) });
}
/** params for a new modifier of kind with the last picks in (given ones win). -> params (null when there are none). */
export function withLast(kind, params = null) {
  const l = LAST.get(kind), q = { ...(params || {}) };
  if (PULSED.has(kind) && l?.beat && q.beat == null) q.beat = l.beat;
  if (FX_KINDS[kind]?.strength && l?.strengthFrom && q.strengthFrom === undefined) q.strengthFrom = l.strengthFrom;
  return Object.keys(q).length ? q : params;
}

/** The span an owner gives its effect: a moment's tie / untie centered on it (its pop at 0.5 is the moment; paw-7p1h: near
 *  the video's start both sides shrink alike), a spurt / throb / wink (MOMENT_PARENTS) is a point, else the owner's own. */
export function spanOf(o) {
  const r = (a, b) => [Math.round(a), Math.round(b)];   // makeMod rounds too
  if (o.kind !== 'moment') return r(o.t0, o.t1);
  const lead = Math.min(KNOT_LEAD_MS, Math.max(0, o.t0));
  return MOMENT_PARENTS[o.tag] ? r(o.t0, o.t0) : r(o.t0 - lead, o.t0 + lead);
}

/** How far past a moment an Orgasm / Throbbing / Winking made longer for it goes (ms): room for its kicks, and its band not still easing in on it. */
const AROUND_MS = 1000;
/** What gives a loose moment (its effect e; MOMENT_PARENTS: a spurt, a throb, a wink) its Orgasm / Throbbing / Winking (paw-dn1ap): the one
 *  nearest it, at most `len` ms away (the length of a new range), made longer to cover it, since a spurt just outside an Orgasm is one of its
 *  own; else a new one over its shot, up to the next of its kind on each side (no shots: 1 s before it to 3 s after). T: {marks, fx, shots, dur}.
 *  -> {tag, id (the mark to make longer | null), t0, t1 (its span then), label, tip} | null (e is no such moment). */
export function aroundPlan(T, e, len) {
  const P = e && MOMENT_PARENTS[e.kind], t = e?.t0, dur = T.dur ?? Infinity;
  if (!P) return null;
  const tag = tagOfKind(P.parent), L = FX_KINDS[P.parent].label, a = /^[AEIOU]/.test(L) ? 'an' : 'a', sh = (T.shots || []).find((s) => s.start_ms <= t && t < s.end_ms);
  const [s0, s1] = [Math.max(0, sh ? sh.start_ms : t - AROUND_MS), Math.min(dur, sh ? sh.end_ms : t + 3 * AROUND_MS)];
  const has = (T.marks || []).filter((m) => m.kind === 'mod' && m.tag === tag && !T.fx?.some((x) => x.on === m.id && x.baked) && (t < m.t0 || t > m.t1)), gap = (m) => Math.max(m.t0 - t, t - m.t1);
  const near = has.reduce((b, m) => (!b || gap(m) < gap(b) ? m : b), null);
  if (near && gap(near) <= len) return { tag, id: near.id, t0: Math.min(near.t0, Math.max(s0, t - AROUND_MS)), t1: Math.max(near.t1, Math.min(s1, t + AROUND_MS)),
    label: `Extend the ${L} to it`, tip: `Make the ${L} beside it cover this frame, with one shape for every ${FX_KINDS[e.kind].label.toLowerCase()} in it` };
  const t0 = Math.max(s0, ...has.filter((m) => m.t1 < t).map((m) => m.t1)), t1 = Math.min(s1, ...has.filter((m) => m.t0 > t).map((m) => m.t0));
  return { tag, id: null, t0, t1, label: `Make ${a} ${L} around it`, tip: `Add ${a} ${L} over ${t0 > s0 || t1 < s1 ? 'the free part of ' : ''}this shot with this shape` };
}

/** The effect a mark brings, or null. Finish brings none (a signal, no shaping). ctx {minGapMs}: the ceiling's (lib/finish.js
 *  CEILING), for the params a new effect is stamped with (fx-kinds.js freshParams). An Orgasm (the cumming) plays from the start (owner
 *  2026-12-18: "why does orgasm get added muted"): its band and its spurts' shape (spurts parent to the Orgasm that covers them). */
export function ownedFxFor(owner, newId, ctx = {}) {
  const id = newId(), [t0, t1] = spanOf(owner), on = owner.id;
  if (owner.kind === 'mod') {
    const kind = kindOfTag(owner.tag);
    if (!isModKind(kind) || !FX_KINDS[kind]) return null;
    const fresh = NAMED[owner.tag].script || ctx.minGapMs ? freshParams(kind, ctx) : {};
    return { ...makeMod(id, kind, t0, t1, withLast(kind, Object.keys(fresh).length ? fresh : null)), on };
  }
  if (owner.kind === 'moment') {
    if (MOMENT_PARENTS[owner.tag]) return { ...makeMod(id, owner.tag, t0, t1, withLast(owner.tag)), on };
    return { ...makeMod(id, 'knotting', t0, t1, { mode: owner.tag === 'tie' ? 'single' : 'unknot', popAt: 0.5 }), on };
  }
  return null;
}

/** The Tie / Untie that owns knot e, or null: the knot's pop is that moment (spanOf), so on the stroke lane its pop handle moves
 *  the moment (ModHandles), the knot following. A spurt's diamond stays its own. */
export function knotMoment(e, marks) {
  const m = e?.on && (marks || []).find((x) => x.id === e.on);
  return m?.kind === 'moment' && (m.tag === 'tie' || m.tag === 'untie') ? m : null;
}

/** What the row calls mark m: the name its own effect was given (a library preset: Dwell at the top), else its kind's. */
export const nameOf = (fx, m) => (m.kind === 'mod' && ownedBy(fx, m.id)?.label) || markLabel(m);

/** The effect the selected mark (id, tl.mark) owns, or null: its handles show on the stroke lane (ModHandles). */
export const ownedBy = (fx, id) => (id ? (fx || []).find((e) => e.on === id) ?? null : null);

/** Marks `ids` and the moments under the Orgasms, Throbbings and Winkings among them (lib/fx orgasmOf: by coverage), which move, go
 *  and are copied with them. -> ids, in marks' order */
export function withMoments(marks, fx, ids) {
  const under = (m) => m.kind === 'moment' && ids.includes(orgasmOf(fx, ownedBy(fx, m.id))?.on);
  return marks.filter((m) => ids.includes(m.id) || under(m)).map((m) => m.id);
}

/** paw-r0vv9: the effect a modifier or moment mark m shapes the strokes with, or null (a base or secondary: none): a double-click
 *  on it, or Shape… on its menu, opens its curve (ActionsLane). */
export const shapeOf = (fx, m) => (m && (m.kind === 'mod' || m.kind === 'moment') ? ownedBy(fx, m.id) : null);

/** Owned entries take their owner's times; one whose owner is gone is removed. The same array when nothing changes. */
export function followOwners(fx, marks) {
  const owners = new Map(marks.map((o) => [o.id, o]));
  let changed = false;
  const out = [];
  for (const e of fx) {
    const o = e.on && owners.get(e.on);
    if (e.on && !o) { changed = true; continue; }
    const [t0, t1] = o ? spanOf(o) : [];
    if (o && (e.t0 !== t0 || e.t1 !== t1)) { changed = true; out.push({ ...e, t0, t1 }); } else out.push(e);
  }
  return changed ? out : fx;
}

/** An old project's event effects onto the action line (an orgasm an Orgasm modifier). Nothing is dropped: a refused one stays as it was. */
export function marksFromFx(fx) {
  let marks = [], onLine = 0;
  const out = [];
  for (const e of fx) {
    const ok = !e.on && Number.isFinite(e.t0) && Number.isFinite(e.t1);
    let next = null;
    if (ok && e.kind === 'idle') {
      next = insertBase(marks, { t0: e.t0, t1: e.t1, tag: 'idle' });
      if (next) { marks = next; onLine++; continue; }
    } else if (ok && (['knotting', 'insertion', 'pullout', 'throbbing', 'orgasm', 'spurt'].includes(e.kind))) {
      next = e.kind === 'spurt' ? addMoment(marks, { tag: 'spurt', t0: e.t0 }) : addRanged(marks, { kind: 'mod', tag: e.kind, t0: e.t0, t1: e.t1 });
      const m = next?.find((x) => !marks.includes(x) && x.tag === e.kind);
      if (m) { marks = next; out.push({ ...e, on: m.id }); onLine++; continue; }
    }
    out.push(e);
  }
  return { fx: out, marks, onLine, note: onLine ? `old modifiers: ${onLine} now on the action line` : '' };
}

const scriptEdit = (e) => isModKind(e.kind) && (NAMED[tagOfKind(e.kind)].script || e.kind === 'wriggle') && Math.round(e.t0) >= 0 && Math.round(e.t1) > Math.round(e.t0);
/** What the Hand edits row lists: every effect with no mark (Patch, Nudge, an old event effect that could not move). A script edit still
 *  without one is being dropped from the library: it gets its mark when it lands. */
export const handEdits = (fx) => (fx || []).filter((e) => !e.on && !scriptEdit(e));
/** The script edits no mark owns (a project from before Dec 23, when they had a row of their own; a library drop) as modifier marks that
 *  own them: nothing about an effect changes but its owner, so it plays as it did. A hand edit (Nudge, Patch), a system kind and one that
 *  does not span a whole ms stay unowned (the Hand edits row). `old`: from a file, where a Wriggle described no scene (read.js
 *  hisShot). idFor(e): the mark's id. -> {marks, fx, ids (the new marks')} */
export function markScripts(marks, fx, idFor = newMarkId, { old = false } = {}) {
  const add = [], out = fx.map((e) => {
    if (e.on || !scriptEdit(e)) return e;
    const m = { id: idFor(e), kind: 'mod', t0: Math.round(e.t0), t1: Math.round(e.t1), mode: 'blend', tag: tagOfKind(e.kind), ...(old && e.kind === 'wriggle' && { quiet: true }) };
    add.push(m);
    return { ...e, on: m.id };
  });
  return add.length ? { marks: normMarks([...marks, ...add]), fx: out, ids: add.map((m) => m.id) } : { marks, fx, ids: [] };
}

/**
 * paw-x11iy: a Knotting is knot cycles (owner: "if it's one knot I am gonna use tie or untie, knotting is knotting"). A
 * Knotting stored as One knot by the old 8 s rule (its mode alone) plays cycles; one whose knot was set by hand (an Unknot, or
 * a param off its default: Fit, a handle) becomes a Tie / Untie at its pop, its id, flags and levels kept (every leg, stored
 * or default, the same ms on the Tie's span, or the Tie's own timing when one does not fit in its half before / after the
 * pop; the pop at the moment; a moment already on that ms: the next free ms); its Knotting mark goes. A stored 'cycles' is dropped (no mode = cycles).
 * `auto` (a file saved before this, project-logic knotsDone): a Knotting with no mode picked its knot from the strokes (the
 * old auto rule on `base`, the stroke as it played: baked + live) and may have played one knot: counted, and one the rule played as one knot
 * whose knot-in params are set by hand becomes a Tie (one that played cycles stays a Knotting: they ignored its knot-in).
 * `one` (a file below version 5: 0.2.1): every Knotting that played one knot becomes a Tie / Untie, its params set by hand or not
 * (a project from a release plays what it played), and such a Tie is `free`: it holds none of the strokes after it (read.js
 * tiedSpans), as the old knot did not. One that played cycles stays, not counted. A Tie / Untie stays as it is. -> {marks, fx, cycles: n, ties: n}
 */
export function knotsAsCycles(marks, fx, { auto = false, base = [], one = false } = {}) {
  const S = new Map(fxSchema('knotting').map((s) => [s.key, s])), out = [], off = (k, v) => S.has(k) && v !== S.get(k).default;
  let cycles = 0, ties = 0;
  for (const e of fx) {
    let mode = e.params?.mode ?? (auto ? 'auto' : null);
    if (e.kind !== 'knotting' || knotMoment(e, marks) || mode == null) { out.push(e); continue; }
    const { mode: _, ...rest } = e.params || {};   // eslint-disable-line no-unused-vars
    if (!['single', 'unknot', 'auto'].includes(mode)) { out.push({ ...e, params: rest }); continue; }   // 'cycles' (or garbage): no mode
    // the old auto rule's cycles used the levels too: only a knot-in param says he set its one knot
    const n = mode === 'auto' ? baseTurns(base, e.t0, e.t1).length : 0, played = n >= 6 || (n >= 2 && e.t1 - e.t0 > 8000);   // the old rule's cycles
    if (one && mode === 'auto') {
      if (played || e.muted) { out.push(e); continue; }   // muted with no mode: one a scene's tag made, never a knot he placed
      mode = !n && base.length && posAt(base, e.t0) < posAt(base, e.t1) ? 'unknot' : 'single';   // no turn and coming out: the old rule's Unknot
    }
    const tuned = one || mode === 'unknot' || (!played && Object.entries(rest).some(([k, v]) => off(k, v) && (mode !== 'auto' || KNOT_IN_KEYS.has(k))));
    if (!tuned) { out.push(mode === 'auto' ? e : { ...e, params: rest }); cycles++; continue; }
    const p = fxParams(e), span = e.t1 - e.t0, tag = mode === 'unknot' ? 'untie' : 'tie';
    const owner = e.on && marks.find((m) => m.id === e.on && m.kind === 'mod' && m.tag === 'knotting'), from = owner ? deleteMark(marks, owner.id) : marks;
    let next = null;
    for (let d = 0; !next && d < 1000; d++) next = addMoment(from, { tag, t0: Math.round(e.t0 + p.popAt * span) + d });
    const m = next?.find((x) => !marks.includes(x) && x.kind === 'moment');
    if (!m) { out.push({ ...e, params: rest }); cycles++; continue; }
    const [t0, t1] = spanOf(m), k = span / (t1 - t0), a = p.popAt, tie = tag === 'tie';
    // every leg as it played, stored or default (lib/fx.js knotInKeys / unknotKeys cut a push before the span's start, a
    // settle past its end), in the same ms on the Tie
    const push = Math.min(tie ? p.push : p.pull, a), settle = Math.min(p.settle, 1 - a);
    const legs = tie ? { push, pressTakes: Math.min(p.pressTakes, push), settle, pullOut: Math.max(0, Math.min(p.pullOut, 1 - a - settle)) } : { pull: push, settle };
    legs.envIn = p.envIn; legs.envOut = p.envOut;
    // the Tie pops at 0.5: the push in the half before, the settle and pull-out in the half after; else its own timing
    const fits = push * k <= 0.5 && (settle + (legs.pullOut ?? 0)) * k <= 0.5 && Math.max(legs.envIn, legs.envOut) * k <= 1;
    const timing = fits ? Object.entries(legs).map(([q, v]) => [q, Math.round(Math.max(S.get(q).min, v * k) * 1000) / 1000]).filter(([q, v]) => v !== S.get(q).default) : [];
    const levels = Object.entries(rest).filter(([q]) => S.has(q) && S.get(q).unit !== 'span');
    marks = tie && one ? next.map((x) => (x === m ? { ...x, free: true } : x)) : next; ties++;
    out.push({ ...e, on: m.id, t0, t1, params: { mode: tie ? 'single' : 'unknot', ...Object.fromEntries([...levels, ...timing]), popAt: 0.5 } });
  }
  return { marks, fx: out, cycles, ties };
}

/** Can a modifier be cut in two? A push, a pull is one move: half of it is another move. */
export const canSplit = (e) => !!e && !isPointFx(e) && !isPushFx(e) && (e.kind !== 'knotting' || knotMode(e.params) === 'cycles');

/** The drawn curve (e.env) on the piece [a, b] of its span, as keys: its own keys inside and what it plays at the cut, then one more
 *  wherever the piece still bends away from the whole (a curve cut between two keys bends differently from them on). */
function envPiece(e, a, b) {
  const f = envOf(e), K = [a, ...e.env.map((k) => k[0]).filter((x) => x > a && x < b), b];
  for (; K.length < ENV_MAX; K.sort((x, y) => x - y)) {
    const g = monotone(K, K.map(f));
    let off = 0.01, at = null;
    for (let i = 1; i < 100; i++) { const x = a + ((b - a) * i) / 100, d = Math.abs(g(x) - f(x)); if (d > off) { off = d; at = x; } }
    if (at == null) break;
    K.push(at);
  }
  return envKeys(K.map((x) => [(x - a) / (b - a), Math.round(f(x) * 1e3) / 1e3]));
}
/** What is left of effect e on the piece [a, b] (0..1) of its span: its strength over the span, a number that follows the progress and a
 *  depth that slides (Reshape's band) go on where the other half stops, so a split plays what the whole did. cur: the script under it, for
 *  the count of "every 2nd stroke" (none: it counts from the cut). -> the piece, times and ids still e's.
 *  ponytail: what is drawn per stroke by chance is drawn anew right of the cut (its draws count from the span's start) */
function pieceOf(e, a, b, cur) {
  const p = fxParams(e), L = b - a, q = {}, share = (v) => Math.max(0, Math.min(1, v / L)), drawn = envKeys(e.env);
  if (!drawn && !envFlat(p)) {
    const k = Math.max(1, p.envIn + p.envOut), i = p.envIn / k, o = 1 - p.envOut / k;
    Object.assign(q, { envFrom: strength(a, p), envIn: share(i - a), envPeak: b <= i ? strength(b, p) : a >= o && p.envOut ? strength(a, p) : p.envPeak, envOut: p.envOut ? share(b - o) : 0, envTo: strength(b, p) });
  }
  if (e.kind === 'shape') for (const w of ['lo', 'hi']) if (p[w] != null && p[w + 'End'] != null) {
    const at = (u) => Math.round(p[w] + (p[w + 'End'] - p[w]) * u);
    q[w] = at(a); q[w + 'End'] = at(b);
  }
  let out = { ...e, ...(Object.keys(q).length && { params: { ...(e.params || {}), ...q } }), ...(drawn && { env: envPiece({ ...e, env: drawn }, a, b) }) };
  for (const [key, d] of Object.entries(driveOf(e))) if (d.src === 'progress') { const at = (u) => Math.round((d.lo + (d.hi - d.lo) * u) * 1e3) / 1e3; out = withDrive(out, key, { ...d, lo: at(a), hi: at(b) }); }
  const o = onlyOf(e);
  if (a > 0 && o?.every && cur?.length > 1) {   // the stroke that is the right half's first is stroke n of the whole
    const at = Math.round(e.t0 + a * (e.t1 - e.t0)), first = strokesUnder(cur, at, e.t1).strokes.find((s) => s.k === 0), n = first && strokesUnder(cur, e.t0, e.t1).strokes.find((s) => s.at === first.at)?.k;
    if (n != null) out = withOnly(out, { ...o, first: (((o.first - n) % o.every) + o.every) % o.every });
  }
  return out;
}
/** Split modifier `id` (its effect's id, or its mark's) at t, inside its span: the left half keeps its id and ends at t, the right
 *  half is a new one from t with the same settings (muted alike), on a new mark when it has one. A half with its own piece of a curve is linked no more. An Orgasm's spurts (a Throbbing's
 *  throbs) go to the half that covers them (by coverage: lib/fx orgasmOf). cur: the script under it (pieceOf). -> {marks, fx, id (the right half's effect)} | null. */
export function splitMod(marks, fx, id, t, ids, cur = null) {
  const o = (fx || []).find((e) => e.id === id || (e.on && e.on === id));
  t = Math.round(t);
  if (!canSplit(o) || !(t > o.t0 && t < o.t1)) return null;
  const m = o.on && (marks || []).find((x) => x.id === o.on);
  if (o.on && !m) return null;
  const c = (t - o.t0) / (o.t1 - o.t0), mid = m ? ids.mark() : null, rid = ids.fx(), right = { ...pieceOf(o, c, 1, cur), id: rid, t0: t, ...(mid && { on: mid }) };
  const left = pieceOf(o, 0, c), own = [left, right].filter((h) => ['params', 'env', 'only', 'drive'].some((k) => JSON.stringify(h[k]) !== JSON.stringify(o[k]))).map((h) => h.id);   // a half that plays its own piece leaves the link
  return {
    marks: m ? [...marks.map((x) => (x === m ? { ...x, t1: t } : x)), { ...m, id: mid, t0: t }] : marks,
    fx: unlinkFx([...fx.map((e) => (e === o ? { ...left, t1: t } : e)), right].sort((a, b) => a.t0 - b.t0), own),
    id: rid, mark: mid,
  };
}

/** What a copy of mark m's own effect e takes: everything but what it is, where it is and what ran on it (its run, its mask answer,
 *  its link: a copy is its own; the pulses he placed on it: they are frames of the video there). */
const NOT_COPIED = new Set(['id', 'on', 't0', 't1', 'kind', 'baked', 'link', 'mask', 'runMask', 'strengthMask', 'driveMasks']);
const copied = (e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => !NOT_COPIED.has(k) && !(k === 'src' && v?.run))
  .map(([k, v]) => [k, k === 'params' && HERE[e.kind] ? Object.fromEntries(Object.entries(v ?? {}).filter(([p]) => !HERE[e.kind].includes(p))) : v]));
/** The marks `ms` (modifiers and moments) as a clip: [{kind, tag, dt (from the first), len?, fx (its effect's settings), free?}]. */
export function clipOf(fx, ms) {
  const t = Math.min(...ms.map((m) => m.t0));
  return ms.map((m) => { const e = ownedBy(fx, m.id); return { kind: m.kind, tag: m.tag, dt: m.t0 - t, ...(m.t1 !== undefined && { len: m.t1 - m.t0 }), ...(e && { fx: copied(e) }), ...(m.free && { free: true }) }; });
}
/** A clip (clipOf) laid with its first mark on t (Ctrl+V, Shift+D): each a new mark and its own effect with the copied settings (under a
 *  parent a moment's shape is the parent's: lib/fx orgasmOf). One that starts past dur, or a moment on a frame that already has it, is skipped; a
 *  modifier that runs past dur ends there. -> {marks, fx, ids (the new marks')} | null (nothing laid). */
export function pasteMarks(marks, fx, clip, t, { fx: fxId, dur = Infinity }) {
  let M = marks;
  const add = [], ids = [];
  for (const c of clip) {
    const t0 = Math.round(t + c.dt), had = new Set(M), t1 = Math.min(dur, t0 + (c.len ?? 0));
    const next = c.kind === 'mod' ? (t0 < dur ? addRanged(M, { kind: 'mod', tag: c.tag, t0, t1 }) : null) : t0 <= dur ? addMoment(M, { tag: c.tag, t0 }) : null, m = next?.find((x) => !had.has(x));
    if (!m) continue;
    M = c.free ? next.map((x) => (x === m ? { ...x, free: true } : x)) : next; ids.push(m.id);
    const e = ownedFxFor(m, fxId);
    if (e) add.push({ ...e, ...c.fx });
  }
  return ids.length ? { marks: M, fx: [...fx, ...add], ids } : null;
}
