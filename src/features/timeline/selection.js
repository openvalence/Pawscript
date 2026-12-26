// selection.js -- paw-168y.6: what is selected on the timeline, as one thing. The timeline has several selections (shots, a
// cut, a loop, modifiers, a Range piece; points live in app.doc.selection): they exclude each
// other (state.svelte.js selectOnly), so there is at most one, and "the selection itself is what commands act on" (a click on
// a shot does not select the points under it; paw-qkji: it sets the I-O range to the shots again, as a click on any timeline item
// does). This file reads it: its span and words for the pill (SelectionPill), the span commands act on (targetSpan: the selection,
// else the I-O range), what Track takes (trackSpan: the range first), and clearSelection (Esc, the pill's ×).
import { tl, tlFor, listOf, durOf, timelineOf, byClick } from './state.svelte.js';
import { baseSpans } from './marks.js';
import { markLabel } from './families.js';
import { HIDES, marksWords } from './action-rail.js';
import { cleanSel, contiguous, selHull, selText, stretches } from './shots.js';
import { sceneIndexAt } from './scenes.js';
import { runOf } from './read.js';
import { modLabel } from './mods.js';
import { endOf, KIND as FADE } from './transitions.js';
import { fmtSpan, fmtSpanTime, fmtDuration } from '../../lib/time-format.js';
import { timesSpan } from '../../lib/edit/util.js';
import { trackingOf } from './deps.js';
import { passGeom } from './loop-marks.js';
import { gridOf, playheadFrameStart } from '../../lib/lane.js';
import { keyId } from '../../lib/autorange-env.js';
import { selectedFade } from './transitions.svelte.js';
import { hiddenOf } from './kinds-hidden.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const hullOf = (list) => (list.length ? { t0: Math.min(...list.map((x) => x.t0)), t1: Math.max(...list.map((x) => x.t1)) } : null);

/** The selected cut is still there: a cut at that time (one undone or merged away is no selection, as a dangling mark id is none). */
const cutHere = (app) => { const c = tlFor(app).cut; return c != null && listOf(app, 'shots').some((s, k) => k > 0 && Math.abs(s.start_ms - c) < 1); };
/** The run strip's selected flipped stretch {run, t0, t1}, or null: none, or one that is gone (an undo of the flip leaves the strip's pick). */
export function selectedFlip(app) {
  const tr = trackingOf(app), p = tr?.polSel, run = p && tr.run(tr.runRanges.find((x) => x.id === p.rid)?.run);
  return run && tr.flipsOf(run).some(([a, b]) => a === p.st[2] && b === p.st[3]) ? { run, t0: p.st[2], t1: p.st[3] } : null;
}
/** The selected re-normalize marker's time, or null: none, or one that is gone. */
export const selectedRenorm = (app) => { const t = tlFor(app).renorm; return (app.doc.renorm || []).includes(t) ? t : null; };
/** The selected Autorange key {edge, t, d}, or null: none, one that is gone, or Autorange is off (its band is not drawn). */
export const selectedRangeKey = (app) => { const id = tlFor(app).rangeKey, f = app.doc.finish; return (id != null && f?.autorange && (f.keys || []).find((k) => keyId(k) === id)) || null; };
/** The hull of the timeline selection: {t0, t1, kind, label} | null. kind: 'shots' | 'fx' | 'loop' | 'cut' | 'fade' | 'renorm' (a re-normalize
 *  marker) | 'rangeKey' (an Autorange key) | 'flip' (a flipped stretch) | 'run' (the run strip's piece) | 'mark' (in that priority, though they exclude each other); a cut, a marker and a key have t0 === t1. Points are
 *  not in it (pointsSpan). */
export function selectionSpan(app) {
  const T = tlFor(app), d = app.doc, dur = durOf(app);
  const list = listOf(app, 'shots');
  const s = cleanSel(list, { active: T.scene, shots: T.shots }), h = selHull(list, s.shots);
  if (h) return { t0: h[0], t1: Math.min(h[1], dur), kind: 'shots', label: selText(list, s.shots) };
  const ids = T.fxSel.length ? T.fxSel : T.fx ? [T.fx] : [], mods = (d.fx || []).filter((e) => ids.includes(e.id)), m = hullOf(mods);
  if (m) return { ...m, kind: 'fx', label: mods.length === 1 ? modLabel(mods[0].kind) : plural(mods.length, 'hand edit') };
  const loop = T.loop ? (d.loops || []).find((l) => l.id === T.loop) : null;
  if (loop) { const g = passGeom(loop, gridOf(app.player)); return { t0: loop.t0, t1: loop.t1, kind: 'loop', label: `Loop ${g.frames} f × ${g.n}` }; }
  if (cutHere(app)) return { t0: T.cut, t1: T.cut, kind: 'cut', label: 'Cut' };
  const f = selectedFade(app);
  if (f) return { t0: f.ts, t1: endOf(f, dur), kind: 'fade', label: FADE[f.kind] ?? 'Fade' };
  const rn = selectedRenorm(app), rk = selectedRangeKey(app);
  if (rn != null) { const t = T.draft.renorm?.to ?? rn; return { t0: t, t1: t, kind: 'renorm', label: 'Re-normalize marker' }; }
  if (rk) return { t0: rk.t, t1: rk.t, kind: 'rangeKey', label: `Autorange key, ${rk.edge === 'hi' ? 'top' : 'bottom'} edge` };
  const fl = selectedFlip(app);
  if (fl) return { t0: fl.t0, t1: fl.t1, kind: 'flip', label: 'Flipped stretch' };
  const tr = trackingOf(app), p = tr?.rangeSel ? tr.runRanges?.find((x) => x.id === tr.rangeSel) : null;
  if (p) { const { t0, t1 } = tr.rangeDraft?.id === p.id ? tr.rangeDraft : p; return { t0, t1, kind: 'run', label: `Run ${tr.nameOf(p.run)}` }; }
  return markSpan(app);
}
const ROLE = { base: 'Action', second: 'Secondary action', mod: 'Modifier', moment: 'Moment' };
const marksOf = (app) => { const T = tlFor(app), ids = T.markSel.length ? T.markSel : [T.mark], h = hiddenOf(app); return timelineOf(app).marks.filter((m) => ids.includes(m.id) && !h.has(HIDES[m.kind])); };
/** The selected marks' ids: one, or several (Shift+click, Ctrl+click, a box). One that is gone, or whose kind the Rows tab hides, is not in it. */
export const markIds = (app) => marksOf(app).map((m) => m.id);
/** Select these marks together, `active` the one the Inspector and the handles show and Ctrl+click extends from. */
export function pickMarks(ids, active = ids.at(-1)) { tl.mark = ids.includes(active) ? active : ids.at(-1) ?? null; if (ids.length > 1) tl.markSel = ids; }
/** The selected marks as they are now: {t0, t1, kind: 'mark', label} (a base to its end, as read.js reads it; a moment zero-length, like
 *  a point; several: their hull), or null when none is. */
export function markSpan(app) {
  const ms = marksOf(app), T = timelineOf(app), [m] = ms;
  if (!m) return null;
  const h = hullOf(ms.map((x) => ({ t0: x.t0, t1: x.kind === 'base' ? baseSpans(T.marks, T.dur).find((s) => s.id === x.id)?.t1 ?? x.t0 : x.t1 ?? x.t0 })));
  return { ...h, kind: 'mark', label: ms.length > 1 ? marksWords(ms) : `${ROLE[m.kind] ?? 'Action'}: ${markLabel(m) || '?'}` };
}
/** The selected points as a span, for the pill: {t0, t1, kind: 'points', label} | null. */
export function pointsSpan(app) {
  const s = app.doc.selection, ats = s?.axis === app.doc.activeAxis ? s.ats || new Set() : new Set(), h = timesSpan(ats);
  return h ? { t0: h[0], t1: h[1], kind: 'points', label: plural(ats.size, 'point') } : null;
}
/** What commands act on: the selection (when it has a width), else the I-O range (kind 'range'), else null. { mods: false }:
 *  a selected modifier is not a place to put things (new modifiers, the points under it), the range counts then. A selected
 *  mark never counts (every Shift+A add selects one), nor a fade, nor a run piece or its flipped stretch (T would take it): they are for showing, editing
 *  and Esc only. */
export function targetSpan(app, { mods = true } = {}) {
  const s = selectionSpan(app), r = app.doc.range;
  if (s && s.t1 > s.t0 && !['mark', 'fade', 'run', 'flip'].includes(s.kind) && (mods || s.kind !== 'fx')) return s;
  return r?.t1 > r?.t0 ? { t0: r.t0, t1: r.t1, kind: 'range', label: 'Range' } : null;
}
// paw-suvv9: an I-O range that a click on a timeline item set (a shot, an effect, an action, a "?"): byClick
// (state.svelte.js). Track takes it (trackSpan); the point keys never do (pointSpan).
/** Set the I-O range for a click on a timeline item. */
export function clickRange(app, t0, t1) { const r = { t0, t1 }; byClick.add(r); app.doc.range = r; }
/** paw-suvv9: what the point commands take with no point selected (Ctrl+C, Ctrl+X, the transforms): a selected loop or Range piece
 *  (spans he made), else the I-O range when he set it himself, whatever else is selected. A click on an effect, a shot or an action
 *  sets the range for Track, and Ctrl+X must not then cut every point under it. -> {t0, t1, kind, label} | null */
export function pointSpan(app) {
  const s = selectionSpan(app), r = app.doc.range;
  if (s?.kind === 'loop') return s.t1 > s.t0 ? s : null;
  return r?.t1 > r?.t0 && !byClick.has(r) ? { t0: r.t0, t1: r.t1, kind: 'range', label: 'Range' } : null;
}
/** Why pointSpan is null with an item selected or a range from a click ('' otherwise: nothing to say); verb: 'cut', 'copy'. A mark
 *  alone says nothing (every Shift+A add selects one). */
export function pointWhy(app, verb) {
  if (pointSpan(app)) return '';
  const s = selectionSpan(app), clicked = byClick.has(app.doc.range), k = app.commands?.keysFor?.('edit.selectInRange')?.[0];
  const how = `Select points${k ? ` (${k} takes the ones under the selection)` : ''}, or set a range with {range.in} and {range.out}`;
  if (s && (s.kind !== 'mark' || clicked)) return `No points to ${verb} with ${s.label} selected. ${how}`;
  if (clicked) return `The range is from a click, so there are no points to ${verb}. ${how}`;
  return '';
}
/** paw-p07s, paw-qkji: what Track takes, one rule for every entry point (T, Ctrl+T, the buttons, the panel: tracking.svelte.js span,
 *  commands.js spanOf): the I-O range when one is set ('range'; over any selection: a click on an action, an effect
 *  or a shot sets it, so what was clicked last is what Track takes); no range: the selected shots ('shots'), else the
 *  action run under the playhead ('playhead'), else (no shots) the whole video ('video': one piece). A range that is exactly the
 *  selected shots (a shot click sets it so) is named and kept as those shots ('shots': "Shot 2", tracked shot by shot when they
 *  are not one unbroken run). -> {t0, t1, kind, label} + paw-69n87, for shots that are not one unbroken run: shots (their indices)
 *  and spans ([{t0, t1}], one per unbroken stretch): t0..t1 also holds the shots between, which Track leaves alone */
export function trackSpan(app) {
  const s = selectionSpan(app), r = app.doc.range, dur = durOf(app), shots = s?.kind === 'shots' ? s : null;
  if (r?.t1 > r?.t0) return shots && shots.t0 === r.t0 && shots.t1 === r.t1 ? { t0: r.t0, t1: r.t1, kind: 'shots', label: shots.label, ...picks(app, dur) } : { t0: r.t0, t1: r.t1, kind: 'range', label: 'the I-O range' };
  if (shots) return { t0: shots.t0, t1: shots.t1, kind: 'shots', label: shots.label, ...picks(app, dur) };
  const p = playheadRun(app, dur);
  if (p) return { t0: p.t0, t1: p.t1, kind: 'playhead', label: p.text };
  return { t0: 0, t1: dur, kind: 'video', label: 'the whole video' };
}
function picks(app, dur) {
  const T = tlFor(app), L = listOf(app, 'shots'), { shots } = cleanSel(L, { active: T.scene, shots: T.shots });
  return contiguous(shots) ? {} : { shots, spans: stretches(shots).map(([a, b]) => ({ t0: L[a].start_ms, t1: Math.min(L[b].end_ms, dur) })) };
}
/** The action run (read.js runOf) under the playhead: {t0, t1, text ('Shots 2 to 4')}, or null with no shots. */
function playheadRun(app, dur) {
  const T = timelineOf(app), L = T.shots, r = runOf(T, sceneIndexAt(L, playheadFrameStart(app.player)));
  if (!r) return null;
  const ks = Array.from({ length: r[1] - r[0] + 1 }, (_, k) => r[0] + k);
  return { t0: L[r[0]].start_ms, t1: Math.min(L[r[1]].end_ms, dur), text: selText(L, ks) };
}
/** The pill's parts: {label, when, len} ('Shot 12', '5:00.0–5:40.0', '40 s'); a cut has only its time. */
export function describe(s) {
  return s.t1 > s.t0 ? { label: s.label, when: fmtSpan(s.t0, s.t1), len: fmtDuration(s.t1 - s.t0) } : { label: s.label, when: fmtSpanTime(s.t0), len: '' };
}

/** Is anything selected on the timeline (not points: Esc clears those on its own)? */
export const hasSelection = (app) => !!tlFor(app).match || !!selectionSpan(app);
/** Clear every selection: shots, cut, loop, modifiers, the Range piece, the highlighted matches, the run strip's piece and flipped
 *  stretch (paw-igadz: the Inspector then shows the project), and (points: true) the points and a range a click made (owner's
 *  call 4: one Esc after a click leaves nothing); a range he set (I / O) stays. */
export function clearSelection(app, { points = true } = {}) {
  const T = tlFor(app);
  if (T.shots.length || T.scene >= 0) { T.shots = []; T.scene = -1; }
  for (const k of ['cut', 'loop', 'match', 'fade', 'renorm', 'rangeKey']) if (T[k] != null) T[k] = null;
  if (T.fx != null || T.fxSel.length) { T.fx = null; T.fxSel = []; }
  if (T.mark != null) { T.mark = null; T.markSel = []; }
  const tr = trackingOf(app);
  if (tr?.rangeSel) tr.rangeSel = '';
  if (tr?.polSel) tr.polSel = null;
  if (points && byClick.has(app.doc.range)) app.doc.range = null;   // a clear for picked points keeps it (Fix re-track, T take it first)
  if (points && app.doc.selection?.ats?.size) app.select([]);
}
/** What the rest of the app reaches without importing the timeline (app.timelineSel; boot.js): the core Esc, Play range,
 *  Zoom to range, the lanes' clipboard and transforms (points), the Track span. */
export const bindSelection = (app) => {
  app.timelineSel = { has: () => hasSelection(app), clear: (o) => clearSelection(app, o), target: (o) => targetSpan(app, o), points: () => pointSpan(app), pointWhy: (v) => pointWhy(app, v), track: () => trackSpan(app) };
};
