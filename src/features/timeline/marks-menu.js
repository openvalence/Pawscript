// marks-menu.js -- the right-click menu of the Actions row (Task 4.3). Pure. A leaf carries `pick` (an add at the
// spot: timeline.add.pick) or `cmd` + `args` (an edit: commands-marks.js); commands-marks.js showMarksMenu wires them.
// Every menu has one shape (the run strip's too, RunRangeStrip rangeItems): a section `<name> · <t0> to <t1>`, then "Open in the
// Inspector" (or "Curve…" when the mark has one), then its kind's rows, then a separator and the destructive rows last.
import { addEntries } from './add-menu.js';
import { baseAt, baseSpans, MODES } from './marks.js';
import { MOMENT_PARENTS, FX_KINDS, orgasmOf } from '../../lib/fx.js';
import { markLabel, behaviorOf } from './families.js';
import { nameOf, aroundPlan } from './owned-fx.js';
import { DEFAULT_MS } from './mods.js';
import { fmtTime } from '../../lib/funscript.js';
import { lookKind } from '../../lib/fx-looks.js';
import { home } from '../help/topics-modifiers.js';

const MODE_LABEL = { blend: 'Blend', override: 'Override', ignore: 'Ignore' };
// paw-719pb: what each mode does to the script (secondary-spans.js)
export const MODE_TIP = { blend: 'Fill in strokes where the main action goes still', override: "Drive the stroke by this action's parts over its span", ignore: 'Keep as a label only, with no change to the script' };
const sub = (ctx, label) => addEntries(ctx).find((i) => i.label === label).items;
/** A secondary's mode as radios (its menu and the Inspector, paw-igadz): timeline.marks.setMode. */
export const modeItems = (m) => MODES.map((mode) => ({ label: MODE_LABEL[mode], tip: MODE_TIP[mode], type: 'radio', checked: m.mode === mode, cmd: 'timeline.marks.setMode', args: { id: m.id, mode } }));

/** An add-menu subtree turned into Change entries for owner `id`: New tag… (and Tied: no modifier) dropped, the current one checked.
 *  second: a secondary's list, so the base-only entries (idle, a positioning, a held one: families.js behaviorOf) go and a family
 *  left empty goes with them. */
function change(items, id, current, second = false) {
  return items.flatMap((it) => {
    if (it.section) return [it];
    if (it.items) { const l = change(it.items, id, current, second); return l.length ? [{ label: it.label, items: l }] : []; }
    if (!it.pick || it.pick.type === 'newTag' || it.pick.tag === 'tied') return [];
    if (second && behaviorOf({ tag: it.pick.tag, path: it.pick.path })) return [];
    const on = it.pick.tag === current;
    return [{ label: it.label, ...(it.help && { help: it.help }), cmd: 'timeline.marks.change', args: { id, pick: it.pick }, ...(on && { checked: true, disabled: true }) }];
  });
}

const del = (id, keys) => ({ label: 'Delete', cmd: 'timeline.marks.delete', args: { id }, shortcut: keys('lanes.delete') });
const inspect = (id) => ({ label: 'Open in the Inspector', cmd: 'timeline.marks.inspect', args: { id } });
const DBL = { detail: 'Double-click' };   // a base action's double-click is its act picker, everything else opens
/** Secondary action ▸, Modifier ▸, Moment ▸ at the pointer's frame. */
const addHere = (ctx) => ({ label: 'Add here', items: ['Secondary action', 'Modifier', 'Moment'].map((l) => ({ label: l, items: sub(ctx, l) })) });
const span = (a, b) => `${fmtTime(a)} to ${fmtTime(b)}`;

/** The Orgasm / Throbbing / Winking mark a moment m (a spurt, a throb, a wink) plays under (lib/fx orgasmOf by coverage of its
 *  frame; one whose effect is baked parents nothing), as action-rail.js draws the dashed line. -> the mark | null. */
export function momentParent(T, m) {
  const P = m?.kind === 'moment' && MOMENT_PARENTS[m.tag];
  if (!P) return null;
  const baked = new Set((T.fx ?? []).filter((e) => e.on && e.baked).map((e) => e.on));
  const orgs = (T.marks ?? []).filter((x) => x.kind === 'mod' && x.tag === P.parent).map((x) => ({ id: x.id, kind: x.tag, t0: x.t0, t1: x.t1, baked: baked.has(x.id) }));
  const o = orgasmOf(orgs, { kind: m.tag, t0: m.t0, t1: m.t0 });
  return o ? T.marks.find((x) => x.id === o.id) : null;
}
/** A moment's words: 'Spurt · 0:12.3 · in the Orgasm 0:10.0 to 0:18.0'. */
function momentSection(T, m) {
  const p = momentParent(T, m), P = MOMENT_PARENTS[m.tag];
  return `${markLabel(m) || 'Moment'} · ${fmtTime(m.t0)}${p ? ` · in the ${FX_KINDS[P.parent].label} ${span(p.t0, p.t1)}` : ''}`;
}

/** T = read.js Timeline; hit = action-rail.js railHit's {id, part} | null; t = the spot (ms); ctx = add-menu.js addEntries' ctx plus
 *  keys(id) -> a command's first key, curve(m) -> run() | null (m has a curve popover: ActionsLane openShape), modItems(e) ->
 *  mod-menu.js modMenuItems for a modifier's own effect e, paste: a moment clip that is not stale (commands-marks.js canPaste). */
export function railMenu(T, hit, t, ctx = {}) {
  const m = hit && T.marks.find((x) => x.id === hit.id), keys = ctx.keys ?? (() => undefined);
  if (!m) {
    return [
      { section: fmtTime(t) },
      { label: 'Start an action here', help: 'actions-list#the-add-menu/action', items: sub(ctx, 'Action') },
      { label: 'Add a secondary action from here', help: 'actions-list#the-add-menu/secondary-action', items: sub(ctx, 'Secondary action') },
      { label: 'Add a modifier from here', help: 'actions-list#the-add-menu/modifier', items: sub(ctx, 'Modifier') },
      { label: 'Add a moment here', help: 'actions-list#the-add-menu/moment', items: sub(ctx, 'Moment') },
      { label: 'End the action here', cmd: 'timeline.marks.endHere', args: {}, disabled: !baseAt(T.marks, t, T.dur) },
      ...(ctx.paste ? [{ label: 'Paste', cmd: 'timeline.marks.paste', args: {}, shortcut: keys('timeline.marks.paste') }] : []),
    ];
  }
  const t1 = m.kind === 'base' ? baseSpans(T.marks, T.dur).find((s) => s.id === m.id)?.t1 ?? T.dur : m.t1;
  const own = (T.fx || []).find((e) => e.on === m.id);
  const head = { help: own ? home(lookKind(own)) : m.kind === 'second' ? 'timeline#secondary-actions' : m.kind === 'base' ? 'timeline#actions' : 'timeline#modifiers-and-moments', section: m.kind === 'moment' ? momentSection(T, m) : `${nameOf(T.fx, m) || 'Action'} · ${span(m.t0, t1)}` };
  const curve = ctx.curve?.(m);
  const open = curve ? { label: 'Curve…', run: curve, ...DBL } : { ...inspect(m.id), ...DBL };
  if (m.kind === 'base') {
    const atStart = t <= m.t0;
    return [
      head, inspect(m.id),
      { label: 'Change action', items: change(sub(ctx, 'Action'), m.id, m.tag) },
      { label: 'Split here', tip: atStart ? 'The action starts on this frame' : 'Start the same action again on this frame', disabled: atStart,
        pick: { type: 'base', tag: m.tag, path: m.path, label: m.label, family: m.family } },
      addHere(ctx),
      { separator: true },
      { label: 'Make it a secondary action', cmd: 'timeline.marks.demote', args: { id: m.id } },
      { label: 'End here', cmd: 'timeline.marks.endHere', args: { id: m.id } },
      ...(m.t1 !== undefined ? [{ label: 'Remove the end', cmd: 'timeline.marks.clearEnd', args: { id: m.id } }] : []),
      { separator: true }, del(m.id, keys),
    ];
  }
  if (m.kind === 'second') {
    return [
      head, open,
      ...modeItems(m),
      { separator: true },
      { label: 'Change action', items: change(sub(ctx, 'Secondary action'), m.id, m.tag, true) },
      { label: 'Make it the main action', cmd: 'timeline.marks.promote', args: { id: m.id } },
      addHere(ctx),
      { separator: true }, del(m.id, keys),
    ];
  }
  const changeTo = { label: 'Change', items: change(sub(ctx, m.kind === 'mod' ? 'Modifier' : 'Moment'), m.id, m.tag) };
  if (m.kind === 'mod') {
    // its own effect's rows (mod-menu.js modMenuItems: Curve…, the pickers, Stack, Mute); none without an effect: the Inspector
    const rows = (own && ctx.modItems?.(own)) || [];
    return [head, ...(rows.length ? rows : [open]), addHere(ctx), changeTo,
      { label: 'Copy', cmd: 'timeline.marks.copy', args: {}, shortcut: keys('timeline.marks.copy') }, { separator: true }, del(m.id, keys)];
  }
  const P = MOMENT_PARENTS[m.tag], p = momentParent(T, m), a = P && !p && aroundPlan(T, own, ctx.len * 1000 || DEFAULT_MS);
  const parent = !P ? [] : p ? [{ label: `Select the ${FX_KINDS[P.parent].label}`, cmd: 'timeline.marks.select', args: { id: p.id } }]
    : a ? [{ label: a.label, tip: a.tip, cmd: 'timeline.marks.orgasmAround', args: { id: own.id } }] : [];
  return [head, open, ...parent, addHere(ctx), changeTo, { separator: true }, del(m.id, keys)];
}

