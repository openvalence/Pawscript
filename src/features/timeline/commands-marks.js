// commands-marks.js -- the edits behind the Actions row's right-click menus (Task 4.3; marks-menu.js builds them), each
// one undo step; a refused edit toasts. The arrows move it a frame (an editor selection, ui/kit/editor-item.svelte.js).
// Shift+K (Task 4.6) starts an action at the playhead and opens the act picker card on it (ActionsLane hosts the card).
// Ctrl+C / Ctrl+V / Shift+D copy, paste and duplicate modifiers and moments, and M mutes modifiers, while the Actions row has the keyboard
// (the points' keys, and the device view's M, elsewhere).
// An id names a mark; owned effects follow their owner through the Doc setters (a deleted owner takes its effect).
import { tl, newId, durOf, cutsOf } from './state.svelte.js';
import { CEILING } from '../../lib/finish.js';
import { guard } from '../../app/commands.js';
import { setTag, setMode, promote, demote, endBaseAt, clearEnd, moveBoundary, resizeMark, newMarkId } from './marks.js';
import { ownedFxFor, splitMod, canSplit, ownedBy, clipOf, pasteMarks, withMoments, nameOf, aroundPlan } from './owned-fx.js';
import { addLength } from './mod-span.js';
import { fxParams, MOMENT_PARENTS, FX_KINDS, isPushFx, orderOf, moveInOrder } from '../../lib/fx.js';
import { scriptOf } from '../../lib/script-of.js';
import { grabRow } from './interact.js';
import { setFxParams, defaultSpan } from './fx-edit.js';
import { forgetAct } from './auto-acts.js';
import { showContextMenu } from '../../ui/kit/contextmenu.js';
import { applyPick, openOf, openActCard } from './commands-add.js';
import { withRunSources, bakedNote, muteFx, fitNew } from './commands-fx.js';
import { playheadFrameStart, gridOf, frameAt, frameTime, clockOf } from '../../lib/lane.js';
import { markLabel } from './families.js';
import { dragPlan, marksWords } from './action-rail.js';
import { markIds, pickMarks } from './selection.js';
import { addEditorSelection } from '../../ui/kit/editor-item.svelte.js';

const keyOf = (app, id) => (app.doc.marks.some((m) => m.id === id) ? 'marks' : null);

/** list = the new marks (null = refused: toast `no`); fx = the effects to write after it, or null; cleared = doc.cleared
 *  in the same step, or null. */
function commit(app, what, key, list, { fx = null, cleared = null, no = `Cannot ${what.toLowerCase()}` } = {}) {
  if (!list) { app.toast(no, 'quiet'); return false; }
  if (fx) fx = withRunSources(app, fx, new Set(app.doc.fx.map((e) => e.id)));   // paw-ck1m: a new owned event effect takes the run that tracks its part
  app.transact(what, () => { app.doc[key] = list; if (fx) app.doc.fx = fx; if (cleared) app.doc.cleared = cleared; });   // the owner first: a new owned effect is not dropped as ownerless
  return true;
}
const unselect = (id) => { if (tl.mark === id) tl.mark = null; };

/** Marks ids (one or several) and the moments that go with them, as marks: {ms, all, ids (all's)}. */
const withThem = (app, ids) => { const L = app.doc.marks, all = withMoments(L, app.doc.fx || [], ids); return { ms: L.filter((m) => ids.includes(m.id)), all: L.filter((m) => all.includes(m.id)), ids: all }; };
/** Delete marks `ids` (one or several), an Orgasm's, Throbbing's or Winking's moments with it: one undo step. */
export function del(app, ids) {
  const { ms, all } = withThem(app, ids);
  if (!ms.length) { app.toast('Nothing to delete here', 'quiet'); return false; }
  // paw-dan2: a section Describe laid is remembered, so Describe again never lays it back (undo takes both back)
  const auto = all.filter((m) => m.auto), cleared = auto.length ? auto.reduce(forgetAct, app.doc.cleared) : null;
  commit(app, `Delete ${marksWords(ms, all)}`, 'marks', app.doc.marks.filter((m) => !all.includes(m)), { cleared });
  return true;   // paw-ij54t: the ids stay picked, as a deleted camera move's does: gone they select nothing, an undo has them selected again
}

const OWN = new Set(['id', 't0', 't1', 'on', 'mask']);   // paw-059jm: mask = a Throbbing's job answer, not his edit
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
/** Stored effect a alike default b but for their id, times, owner and job answer. A param only the default has is not his edit
 *  (paw-059jm: a Throbbing saved before `beat`). */
const alike = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => OWN.has(k)
  || (k === 'params' ? Object.entries(a.params || {}).every(([j, v]) => same(v, b.params?.[j])) : same(a[k], b[k])));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** The effects after owner `was` became `now`: the same effect kind keeps the stored entry (its edits) and takes only the params the
 *  new default changes (tie -> untie: mode); another kind replaces it, muted, over the span and on the strokes as it was. -> {fx (null = unchanged), reset: kind | null (edits lost)}. */
function fxAfter(fx, was, now) {
  const old = fx.find((e) => e.on === was.id), dOld = ownedFxFor(was, () => ''), dNew = ownedFxFor(now, () => '', { minGapMs: CEILING.minGapMs });
  if (!old && !dNew) return { fx: null, reset: null };
  if (old && dNew && old.kind === dNew.kind) {
    const p = Object.fromEntries(Object.entries(dNew.params ?? {}).filter(([k, v]) => v !== dOld?.params?.[k] && v !== old.params?.[k]));
    return { fx: Object.keys(p).length ? fx.map((e) => (e === old ? { ...e, params: { ...e.params, ...p } } : e)) : null, reset: null };
  }
  const e = dNew && { ...dNew, id: newId('fx'), ...Object.fromEntries(now.kind === 'mod' && old ? ['muted', 'env', 'only', 'z'].filter((k) => old[k] !== undefined).map((k) => [k, old[k]]) : []) };
  return { fx: [...fx.filter((x) => x !== old), ...(e ? [e] : [])], reset: old && !(dOld && alike(old, dOld)) ? old.kind : null };
}

/** A mark's tag change, with its owned effect (fxAfter); edits a replaced effect had are announced. */
function change(app, id, pick) {
  const key = keyOf(app, id), was = key && app.doc[key].find((x) => x.id === id);
  const list = key ? setTag(app.doc.marks, id, pick) : null;
  const now = list?.find((x) => x.id === id), f = now ? fxAfter(app.doc.fx, was, now) : { fx: null, reset: null };
  const what = now && (now.kind === 'base' || now.kind === 'second') ? `Name action: ${markLabel(now) || '?'}` : `Change to ${markLabel(now) || 'action'}`;   // the act picker's step names the act
  const ok = commit(app, what, key ?? 'marks', list, { fx: f.fx?.map((e) => (e.on === id && !app.doc.fx.some((x) => x.id === e.id) ? fitNew(app, e) : e)) ?? null, no: 'Nothing to change' });
  if (ok && f.reset) app.toast(`${cap(f.reset)} edits reset: {edit.undo} to undo`, 'quiet');
  return ok;
}

/** id = a base: it ends at t, after its start and before the next base. No id: the base running at t ends there (the empty
 *  spot's End the action here). */
function endHere(app, id, t) {
  const m = id && app.doc.marks.find((x) => x.id === id && x.kind === 'base');
  if (m) {
    const next = Math.min(Infinity, ...app.doc.marks.filter((x) => x.kind === 'base' && x.t0 > m.t0).map((x) => x.t0));
    return commit(app, 'End here', 'marks', t > m.t0 && t < next ? moveBoundary(app.doc.marks, id, 't1', t) : null, { no: 'End it after its start and before the next action' });
  }
  return commit(app, 'End here', 'marks', id ? null : endBaseAt(app.doc.marks, t), { no: id ? 'Nothing to end here' : 'No action runs here' });
}

/** Open a marks-menu.js menu at the event (or a point {x, y}); picks add at t, edits run their command with t. opts: the kit menu's
 *  onactive / onclose (strength-follow.js followPeek: a row hovered plays as a preview). */
export function showMarksMenu(app, e, items, t, opts = {}) {
  const wire = (l) => l.map((it) => (it.items ? { ...it, items: wire(it.items) }
    : it.pick ? { ...it, run: () => app.commands.run('timeline.add.pick', { pick: it.pick, t }) }
      : it.cmd ? { ...it, command: it.cmd, run: () => app.commands.run(it.cmd, { ...it.args, t }) } : it));   // D12: the row names its command
  showContextMenu(e, wire(items), { search: true, ...opts });
}

/** The marks `ids` moved (a drag, the arrows): one undo step; one whose effect is baked says that what plays stays. */
export function moveMarks(app, label, list, ids, opts) {
  app.transact(label, () => { app.doc.marks = list; }, opts);
  const e = app.doc.fx.find((x) => x.baked && ids.includes(x.on));
  if (e) app.toast(bakedNote(app, e));
}
/** The arrows on the selected marks (the Actions row focused): all of them one frame (dx -1 | 1), through dragPlan's limits, rapid
 *  presses one undo step. -> moved */
export function nudgeMarks(app, sel, dx) {
  const T = app.doc.timeline ?? { marks: app.doc.marks, dur: durOf(app) }, { ms, all, ids } = withThem(app, sel), [m] = ms;
  if (!m || !dx) return false;
  const g = gridOf(app.player), to = clockOf(g) ? frameTime(frameAt(m.t0, g) + dx, g) : m.t0 + dx * 33;
  const list = dragPlan(T, { id: m.id, part: 'body', at: m.t0, ids }, to, g);
  if (!list) return false;
  moveMarks(app, `Nudge ${marksWords(ms, all)}`, list, ids, { coalesce: true });
  return true;
}
// paw-5z78: the selected marks on the focused Actions row are an editor selection: plain left / right nudge them a frame
addEditorSelection({ active: (app) => tl.focus === 'actions' && markIds(app).length > 0, nudge: (app, dx) => nudgeMarks(app, markIds(app), dx), drop: () => { tl.mark = null; } });

/** Shift+K: a new action on the playhead's frame (one already starting there: that one, an open range ended as an add ends it),
 *  selected, its picker card open (the Actions row's base kind shown). */
function startHere(app) {
  const t = playheadFrameStart(app.player), had = app.doc.marks.find((m) => m.kind === 'base' && m.t0 === t), o = openOf(app);
  if (had) { if (o && t > o.t0 && t !== o.t1) applyPick(app, { type: 'end' }, t); tl.mark = had.id; }
  else if (!applyPick(app, { type: 'base', tag: 'act' }, t)) return false;
  openActCard(app, { id: tl.mark });
  return true;
}

/** Split a modifier (id: its effect or its mark) at t (the playhead's frame): two, each with its own settings from then on, one undo step.
 *  An Orgasm's spurts go to the half that covers them. */
function split(app, id, t = playheadFrameStart(app.player)) {
  const m = app.doc.marks.find((x) => x.id === id || x.id === app.doc.fx.find((e) => e.id === id)?.on), name = m ? nameOf(app.doc.fx, m) : 'modifier';
  const r = splitMod(app.doc.marks, app.doc.fx, id, t, { mark: newMarkId, fx: () => newId('fx') }, scriptOf(app, 'stroke'));
  if (!r) { app.toast(m && !canSplit(ownedBy(app.doc.fx, m.id)) ? `${name} is one move: it cannot be split` : `Put the playhead inside the ${name} to split it`, 'quiet'); return false; }
  app.transact(`Split ${name}`, () => { app.doc.marks = r.marks; app.doc.fx = r.fx; });
  return true;
}
/** The modifier (id: its mark) one place earlier (by -1) or later (1) among the ones over it (lib/fx.js orderOf). */
function stack(app, id, by) {
  const e = ownedBy(app.doc.fx, id), L = e ? orderOf(app.doc.fx, e.id) : [], fx = e ? moveInOrder(app.doc.fx, e.id, L.indexOf(e) + by) : app.doc.fx;
  if (fx === app.doc.fx) { app.toast(L.length > 1 ? `It is ${by < 0 ? 'first' : 'last'} already` : 'No other modifier here', 'quiet'); return false; }
  app.transact(`${nameOf(fx, app.doc.marks.find((m) => m.id === id))} ${by < 0 ? 'earlier' : 'later'} in the stack`, () => { app.doc.fx = fx; });
  return true;
}
/** The modifier (id: its mark) over the shot around t; a Push in / Pull out over the stroke there (fx-edit.js defaultSpan). */
function fit(app, id, t = playheadFrameStart(app.player)) {
  const m = app.doc.marks.find((x) => x.id === id), e = m && ownedBy(app.doc.fx, id);
  const g = e && defaultSpan(e.kind, t, { cuts: cutsOf(app), dur: durOf(app), script: scriptOf(app, 'stroke'), minLen: Math.round(app.player.frameMs) || 100, push: isPushFx(e) });
  return commit(app, `Fit ${m ? nameOf(app.doc.fx, m) : 'modifier'} to the ${isPushFx(e) ? 'stroke' : 'shot'}`, 'marks', g ? resizeMark(app.doc.marks, id, g.t0, g.t1) : null, { no: 'It covers that already' });
}

/** A moment under no parent (id: its effect; lib/fx MOMENT_PARENTS: a spurt, a throb, a wink) gets its parent kind (an Orgasm, a
 *  Throbbing, a Winking; owned-fx.js aroundPlan): the one beside it made longer, whose shape it then has, or a new one with the moment's own
 *  shape, so it plays as before and the moments added there share it (selected). One undo step. */
function orgasmAround(app, id) {
  const s = app.doc.fx.find((e) => e.id === id && MOMENT_PARENTS[e.kind]), P = s && MOMENT_PARENTS[s.kind];
  if (!s) return false;
  const a = aroundPlan({ marks: app.doc.marks, fx: app.doc.fx, shots: app.doc.shots, dur: durOf(app) }, s, addLength(app)), shape = Object.fromEntries(P.keys.map((k) => [k, fxParams(s)[k]]));
  if (a.id) return commit(app, a.label, 'marks', resizeMark(app.doc.marks, a.id, a.t0, a.t1));
  return app.transact(a.label, () => {
    const had = new Set(app.doc.fx.map((e) => e.id));
    if (!applyPick(app, { type: 'mod', tag: a.tag, t1: a.t1 }, a.t0)) return false;
    const o = app.doc.fx.find((e) => !had.has(e.id) && e.kind === P.parent);
    if (o) app.doc.fx = setFxParams(app.doc.fx, o.id, shape);
    return true;
  });
}

// ---- modifiers and moments: copy, paste, duplicate, mute ----
let clip = null, clipOn = null;   // owned-fx.js clipOf; clipOn: the video it was copied from
/** A clip for this video (one from another project is stale: never pasted there). */
export const canPaste = (app) => !!clip?.length && clipOn === (app.doc.media?.path ?? null);
/** What Ctrl+C / Shift+D take: the selected modifiers and moments, and the moments under a selected Orgasm / Throbbing / Winking. */
const copyable = (app) => withThem(app, markIds(app)).all.filter((m) => m.kind === 'moment' || m.kind === 'mod');
const lay = (app, marks, c, t) => pasteMarks(marks, app.doc.fx, c, t, { fx: () => newId('fx'), dur: durOf(app) });
/** The clip's marks (or n of them), in words: 'Wriggle', '3 moments', '4 modifiers and moments'. */
const words = (l, n = l.length) => (n === 1 && l.length === 1 ? l[0].fx?.label ?? markLabel(l[0]) : `${n} ${[['mod', 'modifiers'], ['moment', 'moments']].filter(([k]) => l.some((c) => c.kind === k)).map(([, w]) => w).join(' and ')}`);
function paste(app, t = playheadFrameStart(app.player)) {
  const r = lay(app, app.doc.marks, clip, t);
  if (!commit(app, `Paste ${words(clip, r?.ids.length)}`, 'marks', r?.marks, { fx: r?.fx, no: clip.some((c) => c.kind === 'mod') ? 'No room to paste here' : 'Those moments are already here' })) return false;
  pickMarks(r.ids, r.ids[0]);
  return true;
}
/** Shift+D: copies follow the mouse in time; a click lays them (one undo step), Esc lays nothing. */
function duplicateGrab(app) {
  const ms = copyable(app), c = clipOf(app.doc.fx, ms), first = Math.min(...ms.map((m) => m.t0));
  let last = null;
  grabRow(app, 'actions', 'marks', (base, dt) => { dt = Math.max(dt, -first); last = lay(app, base, c, first + dt); return { list: last?.marks ?? base, dt }; },
    () => { if (commit(app, `Duplicate ${words(c, last.ids.length)}`, 'marks', last.marks, { fx: last.fx })) pickMarks(last.ids, last.ids[0]); });
}
/** The effects of the selected modifiers (M): a mark with none (Finish) and the moments under them are left. */
const mutable = (app) => app.doc.marks.filter((m) => m.kind === 'mod' && markIds(app).includes(m.id)).map((m) => ownedBy(app.doc.fx, m.id)?.id).filter(Boolean);
const onActions = () => tl.focus === 'actions';

const has = guard((app) => app.durationMs > 0, 'Open a video or script first');
const G = { group: 'marks', hidden: true, when: has };
export default [
  { id: 'timeline.actions.startHere', title: 'New action at the playhead, then pick what it is', keys: ['Shift+K'], menu: 'Edit', group: 'add', when: has, repeat: false,
    aliases: ['start action', 'new action'], run: startHere },
  { id: 'timeline.marks.delete', title: 'Delete the selected marks', ...G, run: (app, a) => del(app, a?.id ? [a.id] : markIds(app)) },
  { id: 'timeline.marks.inspect', title: 'Show the mark in the Inspector', ...G, run: (app, a) => { tl.mark = a?.id ?? tl.mark; app.showPanel?.('timeline.inspector'); return true; } },
  { id: 'timeline.marks.select', title: 'Select a mark', ...G, run: (app, a) => { if (!keyOf(app, a?.id)) return false; tl.mark = a.id; return true; } },
  { id: 'timeline.marks.setMode', title: 'Set how a secondary action mixes in', ...G, run: (app, a) => commit(app, 'Set mode', 'marks', setMode(app.doc.marks, a?.id, a?.mode), { no: 'Nothing to change' }) },
  { id: 'timeline.marks.promote', title: 'Make a secondary action the main action', ...G, run: (app, a) => { const ok = commit(app, 'Make it the main action', 'marks', promote(app.doc.marks, a?.id), { no: 'Only a secondary action can become the main action' }); if (ok) unselect(a?.id); return ok; } },
  { id: 'timeline.marks.demote', title: 'Make a main action a secondary action', ...G, run: (app, a) => { const ok = commit(app, 'Make it a secondary action', 'marks', demote(app.doc.marks, a?.id, durOf(app)), { no: 'Only a main action can become a secondary action' }); if (ok) unselect(a?.id); return ok; } },
  { id: 'timeline.marks.endHere', title: 'End the action here', ...G, run: (app, a) => endHere(app, a?.id, a?.t) },
  { id: 'timeline.marks.clearEnd', title: 'Remove the end of an action', ...G, run: (app, a) => commit(app, 'Remove the end', 'marks', clearEnd(app.doc.marks, a?.id), { no: 'No end to remove' }) },
  { id: 'timeline.marks.change', title: 'Change a mark', ...G, run: (app, a) => a?.pick && change(app, a.id, a.pick) },
  { id: 'timeline.marks.split', title: 'Split the selected modifier at the playhead', ...G, hidden: false, when: guard((app) => has(app) && !!ownedBy(app.doc.fx, tl.mark), 'Select a modifier first'), run: (app, a) => split(app, a?.id ?? tl.mark, a?.t) },
  { id: 'timeline.marks.splitOrgasm', title: 'Split the Orgasm at the playhead', ...G, run: (app, a) => split(app, a?.id ?? tl.mark, a?.t) },   // FxEditor's button
  ...[['earlier', -1], ['later', 1]].map(([w, by]) => ({ id: `timeline.marks.${w}`, title: `Play the modifier ${w} in the stack`, ...G, hidden: false, when: guard((app) => has(app) && !!ownedBy(app.doc.fx, tl.mark), 'Select a modifier first'),
    run: (app, a) => stack(app, a?.id ?? tl.mark, by) })),
  { id: 'timeline.marks.fit', title: 'Fit the modifier to the shot', ...G, run: (app, a) => fit(app, a?.id ?? tl.mark, a?.t) },
  // paw-bmlb6.3: Blender's M on a strip; the Device view keeps its M everywhere else (the row unfocused, or no modifier selected)
  { id: 'timeline.marks.mute', title: 'Mute / unmute the selected modifiers', keys: ['M'], menu: 'Edit', group: 'clip', hidden: true, repeat: false,
    when: guard((app) => onActions() && mutable(app).length > 0, 'Select a modifier on the Actions row first'), run: (app) => muteFx(app, mutable(app)) },
  { id: 'timeline.marks.orgasmAround', title: 'Make an Orgasm, Throbbing or Winking around the moment', ...G, run: (app, a) => orgasmAround(app, a?.id) },
  { id: 'timeline.marks.copy', title: 'Copy the selected modifiers and moments', keys: ['Ctrl+C'], menu: 'Edit', group: 'clip', hidden: true, when: (app) => onActions() && copyable(app).length > 0,
    run: (app) => { clip = clipOf(app.doc.fx, copyable(app)); clipOn = app.doc.media?.path ?? null; app.toast(`Copied ${words(clip)}`, 'quiet'); return true; } },
  { id: 'timeline.marks.paste', title: 'Paste the modifiers and moments at the playhead', keys: ['Ctrl+V'], menu: 'Edit', group: 'clip', hidden: true,
    when: (app) => has(app) && canPaste(app) && ['actions', 'ruler'].includes(tl.focus), run: (app, a) => paste(app, a?.t) },
  { id: 'timeline.marks.duplicateGrab', title: 'Duplicate the selected modifiers and moments', keys: ['Shift+D'], menu: 'Edit', group: 'clip', hidden: true,
    when: (app) => onActions() && copyable(app).length > 0, run: duplicateGrab },
];
