// commands-add.js -- Shift+A (Task 4.2): one searchable menu at the pointer adds anything at the playhead (add-menu.js builds it), and
// applyPick applies what was picked as one undo step. A secondary or a modifier is left open
// (tl.openMark): the next range picked inside it ends it there first (a moment never does; one at or past its end only closes it,
// never stretches it), and the menu leads with "End <label> here".
import { tl, setShots, durOf, newId } from './state.svelte.js';
import { addEntries } from './add-menu.js';
import { can } from './commands-select.js';
import { guard } from '../../app/commands.js';
import { NAMED, markLabel, isModKind, tagOfKind } from './families.js';
import { addBase, insertBase, addRanged, addMoment, resizeMark } from './marks.js';
import { setShotType, setCutaway, SHOT_TYPES } from './shotlist.js';
import { sceneIndexAt } from './scenes.js';
import { ownedFxFor } from './owned-fx.js';
import { withRunSources, noStrokesNote, fitNew } from './commands-fx.js';
import { modSpan, spanWords, addSpot, addLength, noteMod, recentMods } from './mod-span.js';
import { fmtDuration } from '../../lib/time-format.js';
import { withDefaultLook } from './looks.svelte.js';
import { CEILING } from '../../lib/finish.js';
import { whoName } from '../tracking/groups.js';
import { showContextMenu } from '../../ui/kit/contextmenu.js';
import { playheadFrameStart } from '../../lib/lane.js';
import { lastPointer } from '../../lib/selmodal.js';
import { hiddenOf, setHidden } from './kinds-hidden.js';
import { HIDES } from './action-rail.js';

const RANGED = new Set(['base', 'second', 'mod']);
const newIds = (doc, list) => { const had = new Set(doc.map((x) => x.id)); return list.filter((x) => !had.has(x.id)); };
const shotAt = (shots, t) => sceneIndexAt(shots, t);

/** The range left open, as it is now: {id, t0, t1, label} | null (gone after an undo or a delete: null). */
export function openOf(app) {
  const o = tl.openMark, m = o && app.doc.marks.find((x) => x.id === o.id);
  return m ? { ...o, t0: m.t0, t1: m.t1, label: markLabel(m) } : null;
}

/** The playhead's frame: where a moment goes, and anything else that is given no span (mod-span.js addSpot). */
export const addTime = (app) => playheadFrameStart(app.player);

const label = (p) => (p.type === 'shotType' ? SHOT_TYPES[p.shotType]?.label
  : p.type === 'cutaway' ? 'Cutaway' : markLabel(p) || NAMED[p.tag]?.label || 'action');

/** Why a pick changed nothing, for its toast. */
function refusal(pick, o, t, shot, what) {
  if (pick.type === 'end') return !o ? 'Nothing open to end' : t === o.t1 ? `${o.label} already ends here` : `${o.label} starts after here: move past it to end it`;
  if (['shotType', 'cutaway'].includes(pick.type) && !shot) return 'No shot here';
  if (pick.type === 'shotType' && shot.type === pick.shotType) return `Already ${what}`;
  if (pick.type === 'cutaway' && shot.cutaway === pick.mode) return 'Already a cutaway';
  if (pick.type === 'moment' && ['spurt', 'throb', 'wink'].includes(pick.tag)) return `A ${pick.tag} is already on this frame`;
  return `Cannot add ${what} here`;
}

/** A tag made on the spot, kept app-wide for the next video (unique by id: one already kept stays as it is, never renamed here). */
export function noteCustomTag(app, tag) {
  const l = app.settings.get('timeline.customTags', []);
  if (!l.some((c) => c.id === tag.id)) app.settings.set('timeline.customTags', [...l, tag]);
}

/** The Actions row card (ActionsLane hosts it): the kind it shows or adds is un-hidden first, so the card and its mark are seen. */
export function openActCard(app, card, kind = 'base') {
  if (hiddenOf(app).has(kind)) setHidden(app, [kind], false);
  tl.actCard = card;
}

/** Apply one add-menu pick at t, one undo step. -> true when it changed the document; false (and a toast) when refused. A pick
 *  with its own `t1` (a tagger proposal, Task 6.1; a drag on a row's empty space, interact.js regionDrag) spans [t, t1) and is not
 *  left open: a secondary, a modifier, a Tied (its untie at t1), an action (insertBase: the one it
 *  interrupts goes on after it). A modifier with no `t1` covers what modSpan says (the range, the short action, else the default
 *  length, left open); pick.here: from t whatever is there. pick.fx: what its effect takes over the kind's defaults ({params, only, drive, env, look, label, muted}). */
export function applyPick(app, pick, t) {
  const d = app.doc, dur = durOf(app), what = pick.fx?.label ?? label(pick);
  t = Math.max(0, Math.min(Math.round(t), dur));
  if (pick.type === 'mod' && pick.tag !== 'tied' && pick.t1 == null && !pick.here) { const s = modSpan(app, t); if (s.by !== 'length') { t = Math.round(s.t0); pick = { ...pick, t1: Math.round(s.t1) }; } }
  let marks = d.marks, shots = d.shots, open = null, sel = null, r = null;
  // the open range ends here first when a pick that starts a range lands inside it (a shortening); at or past its end it is left as it
  // is and closed (walkthrough: an Orgasm at 22 s stretched Winking to 8-22 s). End here ends it anywhere past its start. A moment
  // (U spurt, a Tied), a shot type, a cutaway or a span with its own t1 (a region drag, a proposal) leaves it open
  const ranged = RANGED.has(pick.type) && pick.tag !== 'tied' && pick.t1 == null;
  const o = openOf(app), past = ranged && !!o && t >= o.t1;
  const ending = !!o && t > o.t0 && (pick.type === 'end' ? t !== o.t1 : ranged && t < o.t1);
  if (ending) marks = resizeMark(marks, o.id, o.t0, t) ?? marks;
  const i = shotAt(shots, t), shot = shots[i], len = addLength(app), nextOf = ({ type, tag }) => Math.min(t + len, dur, ...marks.filter((m) => m.kind === type && (type === 'second' || m.tag === tag) && m.t0 > t).map((m) => m.t0));   // modifiers lie over one another: only its own kind stops one
  switch (pick.type) {
    case 'end': r = marks !== d.marks || null; break;
    case 'base': { const a = { tag: pick.tag, path: pick.path, label: pick.label, family: pick.family }; r = marks = pick.t1 > t ? insertBase(marks, { ...a, t0: t, t1: Math.min(pick.t1, dur) }) : addBase(marks, { ...a, t0: t }); sel = true; break; }
    case 'second': case 'mod':
      if (pick.tag === 'tied') { const tie = addMoment(marks, { tag: 'tie', t0: t }); r = marks = tie && addMoment(tie, { tag: 'untie', t0: Math.min(pick.t1 ?? t + len, dur) }); sel = true; break; }
      r = marks = addRanged(marks, { kind: pick.type, tag: pick.tag, path: pick.path, label: pick.label, family: pick.family, t0: t, t1: pick.t1 ?? nextOf(pick) }); sel = true; open = pick.t1 == null; break;
    case 'moment': r = marks = addMoment(marks, { tag: pick.tag, t0: t }); sel = true; break;
    case 'shotType': r = shots = i >= 0 ? setShotType(shots, i, pick.shotType) : null; break;
    case 'cutaway': r = shots = i >= 0 ? setCutaway(shots, i, pick.mode) : null; break;
    case 'newTag': openActCard(app, { as: pick.as, family: pick.family, t, ...(pick.t1 != null && { t1: pick.t1 }) }, pick.as === 'second' ? 'secondary' : 'base'); return true;   // the New tag… card adds it
    default: r = null;
  }
  if (!r) {
    app.toast(refusal(pick, o, t, shot, what), 'quiet');
    return false;
  }
  const added = newIds(d.marks, marks);
  if (open === true) open = added[0] && { id: added[0].id };
  // paw-ck1m: a new event effect over a run that tracks its part is sourced from it (one toast), as commitFx does
  const laid = (e) => { const d = withDefaultLook(app, e); return d === e && pick.type === 'mod' ? fitNew(app, e) : d; };   // his default look for the kind, else (a Reshape) the motion's own shape
  const owned = added.map((x) => ownedFxFor(x, () => newId('fx'), { minGapMs: CEILING.minGapMs })).filter(Boolean)
    .map((e) => (pick.fx?.params ? { ...e, ...pick.fx, params: { ...e.params, ...pick.fx.params } } : { ...laid(e), ...pick.fx }));
  app.transact(pick.type === 'end' ? `End ${o.label}` : `Add ${what}`, () => {
    if (shots !== d.shots) setShots(app, shots);
    if (marks !== d.marks) app.doc.marks = marks;   // before the fx: a new owned effect is not dropped as ownerless
    // read after the marks write: it moved the owned effect of a range this add shortened to its new end (followOwners)
    if (owned.length) app.doc.fx = withRunSources(app, [...app.doc.fx, ...owned], new Set(app.doc.fx.map((e) => e.id)));
  });
  const hide = added[0] && HIDES[added[0].kind];   // what was added shows on the Actions row (its kind un-hidden)
  if (hide && hiddenOf(app).has(hide)) setHidden(app, [hide], false);
  noStrokesNote(app, owned);   // paw-68kqx
  tl.openMark = open || (ending || past ? null : tl.openMark);
  if (sel && added[0]) tl.mark = added[0].id;   // its handles show (Task 4.7); the other selections drop
  if (pick.type === 'mod' && added[0]) noteMod(app, pick.tag, owned[0]);
  app.usage?.note?.('timeline:add', { type: pick.type, ...(pick.type === 'mod' && { tag: pick.tag }) });
  return true;
}

/** The add menu's context (add-menu.js addEntries) at t; every menu that offers its tree asks this. */
export const addCtx = (app, t) => ({ custom: app.settings.get('timeline.customTags', []), names: { c1: whoName('c1'), c2: whoName('c2') }, recent: recentMods(app), len: addLength(app) / 1000, ...(Number.isFinite(t) && { over: spanWords(app, t) }) });

/** Add a modifier of effect `kind` as a mark on the Actions row, one undo step, selected: over `span` {t0, t1}, or (none) what modSpan says at
 *  the playhead. The rest is what its effect takes over the kind's defaults; `label`: its name (a preset's). For the panel, the card and
 *  the commands. -> the new mark's id, or null (refused: a toast says why). */
export function addModifierOver(app, kind, span = null, { params, only, drive, env, look, label: name, muted } = {}) {
  const fx = Object.fromEntries(Object.entries({ params, only, drive, env, look, label: name, muted }).filter(([, v]) => v != null));
  if (!isModKind(kind)) return null;
  const pick = { type: 'mod', tag: tagOfKind(kind), ...(span && { t1: Math.round(span.t1) }), ...(Object.keys(fx).length && { fx }) };
  return applyPick(app, pick, span ? span.t0 : addTime(app)) ? tl.mark : null;
}

/** A Shift+A pick at the spot it was opened on (mod-span.js addSpot): {pick, t} for applyPick. What has a length covers the span; a moment, a
 *  Tied and an End stay on the playhead's frame; a shot type or a cutaway is the pointed-at shot's. */
export function placePick(pick, { t, shot, span }) {
  if (pick.type === 'shotType' || pick.type === 'cutaway') return { pick, t: shot ? shot.start_ms : t };
  if (!(RANGED.has(pick.type) || pick.type === 'newTag') || pick.tag === 'tied') return { pick, t };
  return span ? { pick: { ...pick, t1: span.t1 }, t: span.t0 } : { pick: { ...pick, here: true }, t };
}

function openMenu(app) {
  const at = addSpot(app, addTime(app)), s = at.span, o = openOf(app), p = lastPointer();
  const run = (items) => items.map((it) => (it.items ? { ...it, items: run(it.items) } : it.pick ? { ...it, run: () => app.commands.run('timeline.add.pick', placePick(it.pick, at)) } : it));
  const items = addEntries({ ...addCtx(app), open: o && { label: o.label }, span: s && `over the ${s.by}, ${fmtDuration(s.t1 - s.t0)}`, shot: !!at.shot });
  const shown = s && (tl.region = { lane: 'actions', t0: s.t0, t1: s.t1 });   // the span it covers, painted while the menu is open, as a drag's is
  showContextMenu(p ? { x: p[0], y: p[1] } : { x: innerWidth / 2, y: innerHeight / 3 }, run(items), { search: true, label: 'Add', initial: 'first', onclose: () => { if (s && tl.region?.t0 === shown.t0 && tl.region.t1 === shown.t1) tl.region = null; } });
}

export default [
  { id: 'timeline.add', title: 'Add an action, modifier or camera type', keys: ['Shift+A'], menu: 'Edit', group: 'add', when: can, repeat: false,
    aliases: ['add menu', 'insert'], run: openMenu },
  { id: 'timeline.add.pick', title: 'Add what was picked in the add menu', hidden: true, when: guard((app) => app.durationMs > 0, 'Open a video or script first'), run: (app, a) => a?.pick && applyPick(app, a.pick, a.t ?? addTime(app)) },
  // Task 6.1 fix: hand spurts keep their one key (owner: one marker per cumshot on its frame). Always the playhead's
  // frame, as K, I and Shift+A, never the pointer
  { id: 'timeline.add.spurt', title: 'Add a spurt at the playhead', keys: ['U'], menu: 'Edit', group: 'add', repeat: false, when: guard((app) => app.durationMs > 0, 'Open a video or script first'),
    run: (app) => applyPick(app, { type: 'moment', tag: 'spurt' }, addTime(app)) },
];
