// looks.svelte.js -- looks in the app (lib/fx-looks.js is what they are): what a tile does to the document, trying one without
// writing it, his own looks in the settings. The Modifiers panel, the look strip (LookStrip.svelte), the drop on the timeline
// (lookDrop) and commands-looks.js all come through here.
//   THE SEAM  planAdd: how a look becomes a new modifier. A kind the Actions row makes (families.js NAMED, whose mark owned-fx.js ownedFxFor
//             gives that effect) is a mark there; any other goes straight into doc.fx. Nothing here names the kinds: once ownedFxFor
//             makes every kind, every look lands on the Actions row.
//   trying    peekLook: held `delay` ms, the plan is written inside a history group and canceled when the pointer leaves, so nothing
//             reaches the undo steps, the usage log or a mask job; every reader of the script (the lanes, the player, the device) sees it
//             at once. Any key but the transport's ends it first (an edit must not land in a group that is canceled).
import { fxParams, isPointFx, orgasmOf, MOMENT_PARENTS, FX_KINDS } from '../../lib/fx.js';
import { CEILING, fxCtxOf } from '../../lib/finish.js';
import { applyLook, defaultLook, findLook, isOwn, kindLabel, lookFrom, lookKind, lookState, cleanName, readLooks, looksText, parseLooks, firstLook, idleOn } from '../../lib/fx-looks.js';
import { fmtSpan } from '../../lib/time-format.js';
import { scriptOf } from '../../lib/script-of.js';
import { playheadFrameStart } from '../../lib/lane.js';
import { NAMED } from './families.js';
import { HIDES } from './action-rail.js';
import { hiddenOf, setHidden } from './kinds-hidden.js';
import { addMoment, addRanged } from './marks.js';
import { ownedBy, ownedFxFor } from './owned-fx.js';
import { linkMembers, setFxParams } from './fx-edit.js';
import { targetSpan } from './selection.js';
import { bakedNote, noStrokesNote, withRunSources } from './commands-fx.js';
import { endPeek as endPicker } from './strength-follow.js';
import { dropSpanAt, entryFx, libDrag } from './library.js';
import { newId, tl } from './state.svelte.js';
import { modSpan, noteMod } from './mod-span.js';

export const PEEK_MS = 120;
/** The look being named in place: {id, where: 'panel' | 'card'} (the tile there turns into a field). */
export const naming = $state({ id: null, where: 'panel' });
/** The modifier a held tile's look is on right now. */
export const trying = $state({ id: null });

// ---- his own looks and what a new modifier starts from (settings: all projects) ----
let raw = null, mine = [];
export function ownLooks(app) {
  const l = app.settings.get('fx.looks', []);
  if (l !== raw) { raw = l; mine = readLooks(l); }
  return mine;
}
const defaults = (app) => app.settings.get('fx.defaultLook', {});
const ctxOf = (app) => ({ minGapMs: CEILING.minGapMs, own: ownLooks(app) });
export const isDefault = (app, look) => defaultLook(look.kind, defaults(app), ownLooks(app))?.id === look.id;
/** A new modifier on its kind's default look; as it is when he picked none (its first look is what a new one plays). */
export const withDefaultLook = (app, e) => (e && defaults(app)[lookKind(e)] ? applyLook(e, defaultLook(lookKind(e), defaults(app), ownLooks(app)), ctxOf(app)) : e);

// ---- the modifier a look goes to ----
/** The selected modifier: on the Actions row (its mark) or the Hand edits row; null. */
export const selectedMod = (app) => (tl.fx ? (app.doc.fx || []).find((e) => e.id === tl.fx) : ownedBy(app.doc.fx, tl.mark)) ?? null;
/** Modifier e with the shape it plays: a spurt, a throb or a wink under a parent has the parent's (lib/fx MOMENT_PARENTS). */
export function shaped(app, e) {
  const o = isPointFx(e) ? orgasmOf(app.doc.fx || [], e) : null, p = o && fxParams(o);
  return o ? { ...e, params: { ...e.params, ...Object.fromEntries(MOMENT_PARENTS[e.kind].keys.map((k) => [k, p[k]])) } } : e;
}
/** {look, changed} of modifier e, in words too: 'Tongue', 'Tongue, changed', 'Custom'. */
export function stateOf(app, e) {
  const s = lookState(shaped(app, e), ownLooks(app), ctxOf(app));
  return { ...s, text: !s.look ? 'Custom' : s.changed ? `${s.look.name}, changed` : s.look.name };
}

/** One line when modifier e changes nothing on the strokes under it, worked out from what it plays there; '' when it does (or is off,
 *  or waits for a mask). */
export function idleNote(app, e) {
  const s = e && !e.muted && !e.baked && !isPointFx(e) && fxParams(e).beat !== 'mask' ? scriptOf(app, 'stroke') : [];
  if (s.length < 2) return '';
  return { fast: 'Strokes too fast for this', none: 'Changes nothing here' }[idleOn(s, e, fxCtxOf(app.finishEnv?.() ?? {}))] ?? '';
}

// ---- plans: what the document would be ----
/** list with the look on modifier id: every modifier linked to it too; one under a parent: the parent's shape, so all of its. */
function applyIn(app, list, id, look) {
  const e = list.find((x) => x.id === id), parent = isPointFx(e) ? orgasmOf(list, e) : null, ctx = ctxOf(app);
  if (!parent) { const ids = new Set(linkMembers(list, id).map((x) => x.id)); return list.map((x) => (ids.has(x.id) ? applyLook(x, look, ctx) : x)); }
  const p = fxParams(applyLook({ kind: e.kind, params: {} }, look, ctx));
  return setFxParams(list, parent.id, Object.fromEntries(MOMENT_PARENTS[e.kind].keys.map((k) => [k, p[k]]))).map((x) => (x.id === id ? { ...x, look: look.id } : x));
}
/** kind -> {as, tag}: the mark whose own effect is that look kind; null = none (it goes into doc.fx by itself). */
const owners = new Map();
function ownerOf(kind) {
  if (!owners.has(kind)) owners.set(kind, Object.entries(NAMED).filter(([, n]) => !n.retired && (n.as === 'mod' || n.as === 'moment')).map(([tag, n]) => ({ tag, as: n.as }))
    .find((o) => lookKind(ownedFxFor({ id: 'x', kind: o.as, tag: o.tag, t0: 5000, t1: 9000 }, () => 'x')) === kind) ?? null);
  return owners.get(kind);
}
/** THE SEAM: a new modifier on this look over span {t0, t1, at} (at: a one-instant kind's place) -> {marks, fx, id, mark} | null
 *  (refused: the same moment is already there, no room). */
export function planAdd(app, look, span, id = newId('fx')) {
  if (!span) return null;
  const { marks, fx = [] } = app.doc, o = ownerOf(look.kind);
  let e, mark = null, next = marks;
  if (o) {
    next = o.as === 'moment' ? addMoment(marks, { tag: o.tag, t0: span.at }) : addRanged(marks, { kind: 'mod', tag: o.tag, t0: span.t0, t1: span.t1 });
    mark = next?.find((m) => !marks.some((x) => x.id === m.id)) ?? null;
    if (!mark) return null;
    const own = ownedFxFor(mark, () => id), { strengthFrom: _a, strengthLo: _b, strengthHi: _c, ...params } = own.params;   // eslint-disable-line no-unused-vars -- a look is what its tile shows: not the last pick of its kind (withLast)
    e = applyLook({ ...own, params }, look, ctxOf(app));
  } else e = entryFx(look, id, span, ctxOf(app));
  if (!e) return null;
  const list = [...fx, e].sort((a, b) => a.t0 - b.t0);
  return { add: true, marks: next, fx: isPointFx(e) && orgasmOf(list, e) ? applyIn(app, list, id, look) : list, id, mark: mark?.id ?? null };
}

/** Where a new modifier goes, as every other add (mod-span.js: the range wherever it is, else the short action here, else the default length); a
 *  one-instant kind on the playhead's frame. text: in words. */
export function spanNow(app) {
  const at = playheadFrameStart(app.player), { t0, t1 } = modSpan(app, at, true);
  return t1 > t0 ? { t0: Math.round(t0), t1: Math.round(t1), at, text: fmtSpan(t0, t1) } : null;
}
/** The selected modifier when a look of `kind` goes onto it: the same kind, and he has not set a range elsewhere since. */
export function targetFor(app, kind) {
  const e = selectedMod(app), r = targetSpan(app, { mods: false });
  return e && lookKind(e) === kind && !(r && (r.t1 <= e.t0 || r.t0 > e.t1)) ? e : null;
}
const planOf = (app, look, e = targetFor(app, look.kind)) => (e ? { marks: app.doc.marks, fx: applyIn(app, app.doc.fx, e.id, look), id: e.id } : planAdd(app, look, spanNow(app)));
function write(app, p) {
  if (p.marks !== app.doc.marks) app.doc.marks = p.marks;   // before the fx: a new owned effect is not dropped as ownerless
  app.doc.fx = p.fx;
}
/** What follows an add: selected, its row shown, a note when it plays nothing. */
function added(app, look, p, src) {
  const hide = p.mark && HIDES[p.marks.find((m) => m.id === p.mark).kind];
  if (hide && hiddenOf(app).has(hide)) setHidden(app, [hide], false);
  tl.cut = null; tl.fxSel = [];
  if (p.mark) { tl.fx = null; tl.mark = p.mark; } else { tl.mark = null; tl.fx = p.id; }
  const e = app.doc.fx.find((x) => x.id === p.id), o = e && isPointFx(e) ? orgasmOf(app.doc.fx, e) : null;
  noStrokesNote(app, [e]);
  const m = p.marks.find((x) => x.id === p.mark);
  if (m?.kind === 'mod') noteMod(app, m.tag, e);
  if (o) app.toast(`Every ${kindLabel(look.kind).toLowerCase()} of this ${FX_KINDS[o.kind].label} has this look now`, 'quiet');
  used(app, look, src);
}
function used(app, look, src) {
  app.settings.set('fx.recent', [look.id, ...app.settings.get('fx.recent', []).filter((x) => x !== look.id)].slice(0, 6));
  app.usage?.note?.('timeline:look', { id: isOwn(look) ? look.kind : look.id, src });   // his looks' names stay out of the log
}

// ---- trying one, picking one ----
let peek = null;   // {app, g: the open group | null, dirty: unsaved work when it opened, timer, key: its keydown listener}
/** Ends the look being tried: the document is as it was. */
export function endPeek() {
  const p = peek;
  peek = null;
  if (!p) return;
  clearTimeout(p.timer);
  removeEventListener('keydown', p.key, true);
  trying.id = null;
  if (!p.g) return;
  p.g.cancel();
  if (p.dirty && !p.app.doc.dirty) p.app.history.markDirty();   // a save meanwhile wrote the look: the next one writes the document as it is
}
const TRANSPORT = new Set([' ', 'Shift', 'Control', 'Alt', 'Meta']);
/** Look on what a click would put it (e: that modifier), after `delay` ms, until endPeek. */
export function peekLook(app, look, { e, delay = PEEK_MS } = {}) {
  endPeek();
  const p = peek = { app, g: null, key: (ev) => { if (!TRANSPORT.has(ev.key)) endPeek(); } };
  addEventListener('keydown', p.key, true);
  p.timer = setTimeout(() => {
    endPicker();
    if (app.history?.busy || !app.durationMs) return;
    const plan = planOf(app, look, e);
    if (!plan) return;
    p.dirty = app.doc.dirty;
    p.g = app.begin('Look (preview)', { preview: true });
    write(app, plan);
    trying.id = plan.id;
  }, delay);
}
/** A click: the look onto the modifier it goes to, else a new one; one undo step. -> true when it changed the document. */
export function pickLook(app, look, { e, src = 'panel' } = {}) {
  endPeek();
  if (!app.durationMs) return refuse(app, 'Open a video or script first');
  const to = e ?? targetFor(app, look.kind);
  if (to?.baked) return refuse(app, bakedNote(app, to));
  const p = planOf(app, look, to ?? undefined);
  if (!p) return refuse(app, ownerOf(look.kind)?.as === 'moment' ? `A ${kindLabel(look.kind).toLowerCase()} is already on this frame` : 'No room for a modifier here');
  const what = kindLabel(look.kind), was = new Set((app.doc.fx || []).map((x) => x.id));
  app.transact(p.add ? `Add ${what}: ${look.name}` : `${what}: ${look.name}`, () => write(app, p.add ? { ...p, fx: withRunSources(app, p.fx, was) } : p));
  if (p.add) added(app, look, p, src); else used(app, look, src);
  return true;
}
const refuse = (app, why) => { app.toast(why, 'quiet'); return false; };

// ---- a tile dragged onto the timeline (any row) ----
/** Attached to the timeline's stack (app/Timeline.svelte): the look plays where it would land while it is dragged there. headW: the
 *  rows' header column. */
export const lookDrop = (app, headW = 104) => (el) => {
  let g = null, id = null, key = '', plan = null;
  const off = () => { const x = g; g = null; plan = null; key = ''; x?.cancel(); tl.dropping = null; };
  const over = (ev) => {
    const look = libDrag.entry;
    if (!look || !app.durationMs) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'copy';
    const v = app.view, w = el.clientWidth - headW, x = Math.max(0, ev.clientX - el.getBoundingClientRect().left - headW);
    const span = dropSpanAt(app, v.start + (x / w) * v.span, { scene: ev.shiftKey, here: ev.altKey }), k = `${look.id}|${span?.t0}|${span?.t1}|${POINTY.has(look.kind) ? span?.at : ''}`;
    if (k === key) return;
    endPeek(); off();
    key = k;
    plan = planAdd(app, look, span, (id ??= newId('fx')));
    if (!plan || app.history?.busy) return;
    g = app.begin(`Add ${kindLabel(look.kind)}: ${look.name}`);
    tl.dropping = plan.id;   // a dragged Nudge does not bring up the Hand edits row: the rows would jump under the pointer
    write(app, plan);
  };
  const drop = (ev) => {
    const look = libDrag.entry;
    if (!look) return;
    ev.preventDefault();
    libDrag.entry = null;
    const x = g, p = plan, was = new Set(app.doc.fx.map((e) => e.id).filter((i) => i !== id));
    g = null; plan = null; key = ''; id = null;
    if (!x) return refuse(app, 'No room for a modifier here');
    app.doc.fx = withRunSources(app, app.doc.fx, was);
    x.commit();
    tl.dropping = null;
    added(app, look, p, 'drop');
  };
  const leave = (ev) => { if (!el.contains(ev.relatedTarget)) off(); };
  const L = { dragover: over, drop, dragleave: leave };
  for (const [k, f] of Object.entries(L)) el.addEventListener(k, f);
  addEventListener('dragend', off);
  return () => { off(); for (const [k, f] of Object.entries(L)) el.removeEventListener(k, f); removeEventListener('dragend', off); };
};
/** The kinds that land on the frame under the pointer (a drop's span alone says nothing about where). */
const POINTY = new Set(['spurt', 'throb', 'wink', 'tie', 'untie', 'nudge']);

// ---- his own looks: save, change, share ----
const put = (app, looks) => app.settings.set('fx.looks', looks);
const newLookId = () => `own/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** A settings change with its way back in a toast (the settings have no undo steps). */
function withUndo(app, text, change) {
  const was = Object.fromEntries(['fx.looks', 'fx.defaultLook'].map((k) => [k, app.settings.get(k)]));
  change();
  app.toast(text, 'quiet', { action: { label: 'Undo', run: () => app.settings.setMany(was) } });
}
/** Modifier e's settings kept as a look of his own, named in place (where) -> its id. The modifier is on it from then on. */
export function saveLook(app, e, where = 'panel') {
  const own = ownLooks(app), kind = lookKind(e), taken = new Set(own.map((l) => l.name));
  let n = 1;
  while (taken.has(`${kindLabel(kind)} ${n}`)) n++;
  const look = lookFrom(shaped(app, e), { id: newLookId(), name: `${kindLabel(kind)} ${n}` });
  put(app, [look, ...own]);
  const ids = new Set(linkMembers(app.doc.fx, e.id).map((x) => x.id));
  app.transact(`Look saved: ${look.name}`, () => { app.doc.fx = app.doc.fx.map((x) => (ids.has(x.id) ? { ...x, look: look.id } : x)); });
  if (where === 'panel') app.showPanel?.('timeline.library');
  naming.id = look.id; naming.where = where;
  return look.id;
}
export function overwriteLook(app, id, e) {
  const old = findLook(id, ownLooks(app)), look = isOwn(old) && lookKind(e) === old.kind ? lookFrom(shaped(app, e), old) : null;
  if (!look) return false;
  withUndo(app, `${old.name} has this modifier's settings now`, () => put(app, ownLooks(app).map((l) => (l.id === id ? look : l))));
  return true;
}
export function renameLook(app, id, name) {
  if (naming.id === id) naming.id = null;
  const n = cleanName(name);
  if (n) put(app, ownLooks(app).map((l) => (l.id === id ? { ...l, name: n } : l)));
}
export function deleteLook(app, id) {
  const look = findLook(id, ownLooks(app));
  if (!isOwn(look)) return;
  endPeek();
  withUndo(app, `${look.name} deleted. Modifiers made with it stay as they are`, () => {
    put(app, ownLooks(app).filter((l) => l.id !== id));
    app.settings.set('fx.defaultLook', Object.fromEntries(Object.entries(defaults(app)).filter(([, v]) => v !== id)));
  });
}
/** A new modifier of the look's kind starts from it (again on the one that is: back to the built-in first). */
export function useAsDefault(app, look) {
  const { [look.kind]: _, ...rest } = defaults(app), first = firstLook(look.kind), to = isDefault(app, look) ? first : look;   // eslint-disable-line no-unused-vars
  app.settings.set('fx.defaultLook', to === first ? rest : { ...rest, [look.kind]: to.id });
  app.toast(`A new ${kindLabel(look.kind)} starts from ${to?.name ?? 'the strokes under it'}`, 'quiet');
}
const FILTERS = [{ name: 'Pawscript looks', extensions: ['json'] }];
export async function exportLooks(app) {
  const looks = ownLooks(app), path = looks.length && await app.backend.saveDialog?.({ title: 'Export your looks', defaultPath: 'pawscript-looks.json', filters: FILTERS });
  if (!path) return false;
  try { await app.backend.writeText(path, looksText(looks)); } catch (e) { app.toast(`Looks not exported: ${e?.message || e}`, 'error'); return false; }
  app.toast(`${looks.length} look${looks.length === 1 ? '' : 's'} exported`, 'ok');
  return true;
}
/** Looks from a file added to his: the same one is left out, another one under an id he has gets a new id. */
export async function importLooks(app) {
  const path = await app.backend.openDialog?.({ title: 'Import looks', multiple: false, filters: FILTERS });
  if (typeof path !== 'string' || !path) return false;
  let got;
  try { got = parseLooks(await app.backend.readText(path)); } catch (e) { app.toast(`Looks not imported: ${e?.message || e}`, 'error'); return false; }
  const own = ownLooks(app), text = (l) => JSON.stringify({ ...l, id: '' }), have = new Set(own.map(text)), ids = new Set(own.map((l) => l.id));
  const add = got.looks.filter((l) => !have.has(text(l))).map((l) => (ids.has(l.id) ? { ...l, id: newLookId() } : l)), same = got.looks.length - add.length;
  const say = [`${add.length} look${add.length === 1 ? '' : 's'} imported`, same && `${same} you already have`, got.bad && `${got.bad} could not be read`].filter(Boolean).join(', ');
  if (add.length) withUndo(app, say, () => put(app, [...own, ...add])); else app.toast(say, 'quiet');
  return true;
}

/** A tile's menu (⋯, right-click). */
export function lookMenu(app, look, where = 'panel') {
  const own = isOwn(look), e = selectedMod(app), cur = own && e && lookKind(e) === look.kind, kind = kindLabel(look.kind), def = isDefault(app, look), first = firstLook(look.kind);
  return [
    { label: `Use for every new ${kind}`, help: 'modifiers-reference#looks/use-for-every-new-', checked: def, disabled: def && look === first, tip: 'What a new one starts from, in every project', run: () => useAsDefault(app, look) },
    ...(own ? [
      { label: 'Rename', help: 'modifiers-reference#looks/rename', icon: 'pen', run: () => { naming.id = look.id; naming.where = where; } },
      { label: 'Overwrite', help: 'modifiers-reference#looks/overwrite', icon: 'save', disabled: !cur, tip: cur ? `Put the selected ${kind}'s settings into this look` : `Select a ${kind} first`, run: () => overwriteLook(app, look.id, e) },
      { separator: true },
      { label: 'Delete', help: 'modifiers-reference#looks/delete', icon: 'trash', danger: true, run: () => deleteLook(app, look.id) },
    ] : []),
  ];
}
