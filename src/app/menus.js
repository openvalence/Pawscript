// menus.js -- the top-bar menu model from the command registry. Pure (test/app-menus.test.mjs).
//
// Each menu keeps it short: the shell's own commands and the everyday sections of the core editors (lanes, video:
// clipboard, selection, stepping, zoom) sit at the top level, ordered by section (Undo/Redo first in Edit, Open/Save
// first in File); the editors' other sections get one submenu each (Points, Nudge, ...), every other feature ONE
// submenu named after it (its sections become separators, or nested submenus when it has many). A menu named after
// a feature (Review) lists that feature at the top level (its own prefix stripped: Review: Copy statistics as text reads Copy statistics as text).
// Track has its own layout (TRACK below). Everything stays in the palette, which lists a menu in this same order (palette/logic.js).
// A command may name its submenu (`submenu`: Transform tools), or be one choice of a radio group (`radio: [submenu, group]`).

import { fmtKeys } from './keymap.js';

export const MENU_ORDER = ['File', 'Edit', 'Play', 'View', 'Track', 'Review', 'Help'];
const SHELL = new Set(['project', 'app']);
const EDITORS = new Set(['lanes', 'video']);   // the core editors: their everyday sections are top level, the rest one submenu per section
const TOP_GROUPS = new Set(['open', 'save', 'close', 'history', 'clip', 'select', 'range', 'step', 'jump', 'rate', 'loop', 'zoom', 'mode', 'layout']);
const HOME = { Track: 'tracking', Review: 'review' };   // the feature a menu belongs to
// top-level sections in this order (others keep registration order after them)
const GROUP_ORDER = ['open', 'save', 'close', 'history', 'clip', 'select', 'points', 'nudge', 'transform', 'ghost', 'record', 'drag',
  'nav', 'range', 'axis', 'step', 'jump', 'rate', 'loop', 'shuttle', 'audio', 'zoom', 'mode', 'layout', 'lane', 'lanes', 'rows', 'snap', 'video', 'theme', 'density', 'preview',
  'guide', 'Keyboard', 'about'];
/** A section's place in its menu: ungrouped first, listed groups in GROUP_ORDER, the rest after (the palette sorts by it too). */
export const groupRank = (g) => { if (!g) return -1; const k = GROUP_ORDER.indexOf(g); return k < 0 ? GROUP_ORDER.length : k; };
const NEST_OVER = 16;   // a feature submenu with more items nests its sections
// The Edit sections by name: its submenus here, the sub-headings of the help and the keys editor (a group with no name stays unlabeled there)
const GROUP_LABELS = { add: 'Add', Effects: 'Modifiers and hand edits', Timeline: 'Modifier settings', select: 'Select', selmode: 'Select mode', points: 'Points', nudge: 'Nudge', xform: 'Grab, scale, rotate', pivot: 'Pivot',
  clip: 'Clipboard', transform: 'Transform', drag: 'Drag', ghost: 'Ghosts', record: 'Record', history: 'Undo', range: 'Range', menu: 'Menus',
  frame: 'Frame', Selection: 'Selection', Snippets: 'Snippets', 'Quick transforms': 'Quick transforms', 'Transform tools': 'Transform tools' };
/** The name of a group of the Edit menu, '' when it has none. */
export const groupLabel = (menu, group) => (menu === 'Edit' && GROUP_LABELS[group]) || '';
const NAMES = { timeline: 'Timeline', inspector: 'Inspector', palette: 'Keyboard', review: 'Review', tracking: 'Tracking' };

// paw-u6s5: the Track menu by what you are doing (it had 66 entries at its top level): the everyday commands at the top, then
// one submenu per job; every other Track command (the rarely used, the diagnostic, other features' submenus) under Advanced.
// A Track command added later and not listed here lands in Advanced. [id, label]: the menu names them by what they do here, the
// palette keeps each one's full title; keys and tips are the registry's.
const TRACK_TOP = [['tracking.groups', 'Groups'], ['track.gridFrame', 'Fusion track'], ['track.run', 'Track part'], ['track.plan', 'Track every action'],
  ['track.cancel', 'Stop tracking'], null, ['track.flipAtPlayhead', 'Flip at the playhead'], ['tracking.bake', 'Bake']];   // 12 rows at most: Split (K) is in its submenu
// [label, ids, the prefix its rows drop when it is not the label]
const TRACK_SUBS = [
  ['In the Groups tool', ['tracking.groupsSuggest', 'tracking.groupsCopyFrom', 'tracking.groupsSwap', 'tracking.groupsCircle', 'tracking.groupsGrow',
    'tracking.groupsKnot', 'tracking.groupsGrowFill', 'tracking.groupsAutoFill', 'tracking.groupsLabels', 'tracking.groupsDepth'], 'Groups'],
  ['Direction, splits and anchors', ['tracking.axisDraw', 'tracking.axisClear', 'tracking.flipAxis',
    'track.splitRun', 'track.renormHere', 'tracking.anchorIn', 'tracking.anchorOut', 'tracking.anchorMid', 'tracking.shaftOut', 'tracking.shaftHilt']],
  ['Runs, ranges and shots', ['tracking.checkCamera',
    'tracking.fillFromLink', 'tracking.fillDismiss', 'tracking.fillDetach', 'tracking.deriveAxes', 'tracking.addAxisLanes',
    'track.detectScenes', 'track.describeAll', 'track.flowPass', 'track.nextLowConf', 'track.rangeToScene']],
  ['Bake and export', ['tracking.unbake', 'track.export', 'track.simplifyDetail', 'track.simplifyAccept']],
];
// a Track command that stays callable (a key, the palette, a script) but has no menu row: the Runs panel and a drag do it
const TRACK_OFF = new Set(['tracking.retrack']);
// Help > Developer (a dev build): the owner's own instruments, the usage log and the feedback notes
const HELP_DEV = new Set(['usage', 'feedback']);

const title = (s) => NAMES[s] || (s ? s[0].toUpperCase() + s.slice(1) : 'Other');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
/** 'Plan: split segment' inside the Timeline submenu reads 'Split segment'. */
export const stripPrefix = (t) => { const m = /^[A-Z][\w ]{1,18}: (.+)$/.exec(t); return m ? cap(m[1]) : t; };

function withSeparators(cmds, toItem, label = (c) => c.title) {
  const items = [];
  let group;
  for (const c of cmds) {
    if (items.length && c.group !== group) items.push({ separator: true });
    group = c.group;
    items.push(toItem(c, label(c)));
  }
  return items;
}

/** One menu row for command c (a list() row): everything live is a getter, so a predicate runs only while the menu is open. A toggle
 *  with `checked` shows its state; a disabled row's tip is its reason. */
export function menuItemOf(app, c, label) {
  const reg = app.commands;
  return { id: c.id, command: c.id, label, shortcut: c.keys[0] ? fmtKeys(c.keys[0]) : undefined, run: () => reg.run(c.id),
    get tip() { return (!reg.enabled(c.id) && reg.whyNot?.(c.id)) || c.tip; },
    get disabled() { return !reg.enabled(c.id); },
    get checked() { return reg.checkedOf?.(c.id); } };
}

/** A choice of a radio group: the row's type is set on the item itself (its getters stay lazy). */
function radioItem(c, toItem) {
  const it = toItem(c, stripPrefix(c.title));
  it.type = 'radio';
  return it;
}
/** The radio submenus: [{label, items}], each group a heading over its radios (Appearance: Theme, Density). */
function radioMenus(cmds, toItem) {
  const subs = new Map();
  for (const c of cmds) {
    const [sub, group] = c.radio;
    if (!subs.has(sub)) subs.set(sub, new Map());
    const g = subs.get(sub);
    if (!g.has(group)) g.set(group, []);
    g.get(group).push(c);
  }
  return [...subs].map(([label, groups]) => ({ label, items: [...groups].flatMap(([g, gc], i) => [...(i ? [{ separator: true }] : []), { section: g }, ...gc.map((c) => radioItem(c, toItem))]) }));
}

/**
 * list: app.commands.list() rows; toItem(cmd, label) -> kit MenuItem. -> [{label, items}] in MENU_ORDER.
 */
export function menuModel(list, toItem, { dev = false } = {}) {
  const by = new Map();
  list.forEach((c, i) => {
    if (c.hidden || !c.menu) return;
    if (!by.has(c.menu)) by.set(c.menu, []);
    by.get(c.menu).push({ ...c, i });
  });
  const names = [...by.keys()].sort((a, b) => ((MENU_ORDER.indexOf(a) + 1 || 99) - (MENU_ORDER.indexOf(b) + 1 || 99)));
  return names.map((name) => {
    const all = by.get(name);
    if (name === 'Track') return { label: name, items: trackMenu(all, toItem) };
    const radios = all.filter((c) => c.radio), cmds = all.filter((c) => !c.radio);
    const own = (c) => c.source === HOME[name];   // a feature's menu lists that feature's own commands at the top level, without its prefix
    const help = name === 'Help', developer = help && dev ? cmds.filter((c) => HELP_DEV.has(c.group)) : [];
    const top = help ? (c) => !HELP_DEV.has(c.group) : (c) => SHELL.has(c.source) || own(c) || (EDITORS.has(c.source) && TOP_GROUPS.has(c.group));
    const head = cmds.filter(top).sort((a, b) => groupRank(a.group) - groupRank(b.group) || a.i - b.i);
    const items = withSeparators(head, toItem, (c) => (own(c) ? stripPrefix(c.title) : c.title));
    const feats = new Map();   // submenu label -> commands: a command's own `submenu`, an editor's other sections by section, any other feature by name
    for (const c of cmds) {
      if (top(c) || help) continue;
      const k = c.submenu || (c.group === 'rows' ? 'Rows' : EDITORS.has(c.source) ? groupLabel(name, c.group) || cap(c.group || c.source) : title(c.source));
      if (!feats.has(k)) feats.set(k, []);
      feats.get(k).push(c);
    }
    const loose = [...feats.values()].filter((fc) => fc.length <= 2).flat();   // a submenu of one or two is noise: inline them
    const subs = radioMenus(radios, toItem);
    if (developer.length) subs.push({ label: 'Developer', items: withSeparators(developer, toItem) });
    if (loose.length && items.length) items.push({ separator: true });
    items.push(...loose.map((c) => toItem(c, c.title)));
    if (items.length && (subs.length || [...feats.values()].some((fc) => fc.length > 2))) items.push({ separator: true });
    items.push(...subs);
    for (const [src, fc] of feats) {
      if (fc.length <= 2) continue;
      let sub;
      if (fc.length > NEST_OVER) {
        const groups = new Map();
        for (const c of fc) { const g = c.group || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
        sub = [];
        for (const [g, gc] of groups) {
          if (!g || gc.length < 3) sub.push(...gc.map((c) => toItem(c, stripPrefix(c.title))));
          else sub.push({ label: groupLabel(name, g) || cap(g), items: gc.map((c) => toItem(c, stripPrefix(c.title))) });
        }
      } else sub = withSeparators(fc, toItem, (c) => stripPrefix(c.title));
      items.push({ label: src, items: sub });
    }
    return { label: name, items };
  });
}

/** The Track menu (TRACK_TOP, TRACK_SUBS, then Advanced: the rest, each other feature of three or more its own submenu). */
function trackMenu(cmds, toItem) {
  const byId = new Map(cmds.map((c) => [c.id, c])), used = new Set(TRACK_OFF);
  const take = (ids) => ids.map((id) => byId.get(id)).filter((c) => c && !used.has(c.id) && used.add(c.id));
  const items = [];
  for (const row of TRACK_TOP) {
    if (!row) { if (items.length) items.push({ separator: true }); continue; }
    const c = byId.get(row[0]);
    if (c && !used.has(c.id)) { used.add(c.id); items.push(toItem(c, row[1])); }
  }
  // a command listed at the top and in a submenu shows in both (one command)
  const subs = TRACK_SUBS.map(([label, ids, prefix = label]) => [label, ids.map((id) => byId.get(id)).filter((c) => c && (!used.has(c.id) || TRACK_TOP.some((r) => r?.[0] === c.id))), prefix]);
  subs.forEach(([, sc]) => sc.forEach((c) => used.add(c.id)));
  const rest = cmds.filter((c) => !used.has(c.id)), feats = new Map();
  for (const c of rest) if (c.source !== 'tracking') { if (!feats.has(c.source)) feats.set(c.source, []); feats.get(c.source).push(c); }
  const own = rest.filter((c) => c.source === 'tracking' || feats.get(c.source).length < 3);
  const adv = withSeparators(own, toItem, (c) => c.title);
  for (const [src, fc] of feats) if (fc.length >= 3) adv.push({ label: title(src), items: withSeparators(fc, toItem, (c) => stripPrefix(c.title)) });
  subs.push(['Advanced', null]);
  if (items.length) items.push({ separator: true });
  for (const [label, sc, prefix] of subs) {
    const sub = sc ? withSeparators(sc, toItem, (c) => (c.title.startsWith(prefix + ': ') ? stripPrefix(c.title) : c.title)) : adv;
    if (sub.length) items.push({ label, items: sub });
  }
  return items;
}

/** Where each command sits in the menus: Map id -> 'Edit › Transform tools' (the menu, then its submenu; a top-level row is just the menu).
 *  The palette's hint, from the same model the top bar draws. */
export function menuPaths(list, opts) {
  const out = new Map();
  const walk = (items, path) => items.forEach((it) => {
    if (it.items) walk(it.items, path.length > 1 ? path : [...path, it.label]);
    else if (it.id) out.set(it.id, path.join(' › '));
  });
  for (const m of menuModel(list, (c, label) => ({ id: c.id, label }), opts)) walk(m.items, [m.label]);
  return out;
}
