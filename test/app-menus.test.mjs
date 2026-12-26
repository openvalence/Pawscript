import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuModel, menuItemOf, menuPaths, stripPrefix } from '../src/app/menus.js';
import { Registry } from '../src/app/commands.js';

const cmd = (id, menu, source, group, title = id) => ({ id, title, keys: [], menu, source, group, hidden: false });
const toItem = (c, label) => ({ id: c.id, label });

test('Edit starts with Undo/Redo; each other feature is one submenu; big features nest their sections', () => {
  const list = [
    ...Array.from({ length: 12 }, (_, i) => cmd('plan' + i, 'Edit', 'timeline', 'plan', 'Plan: step ' + i)),
    ...Array.from({ length: 30 }, (_, i) => cmd('tt' + i, 'Edit', 'inspector', i < 20 ? 'Transform tools' : 'Quick actions', 'Quick: t' + i)),
    cmd('lanes.cut', 'Edit', 'lanes', 'clip'), cmd('lanes.dup', 'Edit', 'lanes', 'clip'),
    cmd('edit.undo', 'Edit', 'app', 'history'), cmd('edit.redo', 'Edit', 'app', 'history'), cmd('edit.selectAll', 'Edit', 'app', 'select'),
    cmd('pal.x', 'View', 'palette', 'Navigate'),
    cmd('track.run', 'Track', 'tracking', 'track'), ...Array.from({ length: 4 }, (_, i) => cmd('g' + i, 'Track', 'graph', 'Graph')),
  ];
  const m = Object.fromEntries(menuModel(list, toItem).map((x) => [x.label, x.items]));
  assert.deepEqual(m.Edit.slice(0, 2).map((x) => x.id), ['edit.undo', 'edit.redo']);
  const subs = m.Edit.filter((x) => x.items).map((x) => x.label);
  assert.deepEqual(subs, ['Timeline', 'Inspector']);
  assert.ok(m.Edit.length < 15, 'top level stays short: ' + m.Edit.length);
  const insp = m.Edit.find((x) => x.label === 'Inspector').items;
  assert.deepEqual(insp.filter((x) => x.items).map((x) => x.label), ['Transform tools', 'Quick actions']);
  assert.equal(m.Edit.find((x) => x.label === 'Timeline').items[0].label, 'Step 0');   // area prefix dropped inside its submenu
  assert.equal(m.View.length, 1);   // a lone feature item is inlined, not a submenu of one
  assert.equal(m.Track[0].id, 'track.run');
  assert.equal(m.Track.at(-1).label, 'Advanced');   // paw-u6s5: Track has its own layout; another feature's commands nest under Advanced
  assert.equal(m.Track.at(-1).items.at(-1).label, 'Graph');
  assert.equal(stripPrefix('Next loop'), 'Next loop');
});

test('a command with `checked` gives a checked row (a getter: nothing runs until the menu reads it); a disabled row says why', () => {
  const app = { on: false };
  const reg = new Registry({ app });
  let read = 0;
  reg.register([{ id: 'view.follow', title: 'Follow playhead', keys: ['Shift+F'], checked: (a) => { read++; return a.on; }, run() {} },
    { id: 'edit.undo', title: 'Undo', when: () => false, why: 'Nothing to undo', run() {} }, { id: 'plain', title: 'Plain', run() {} }], 'app');
  const rows = Object.fromEntries(reg.list({ enabled: false }).map((c) => [c.id, menuItemOf({ commands: reg }, c, c.title)]));
  assert.equal(read, 0);
  assert.equal(rows['view.follow'].checked, false);
  app.on = true;
  assert.equal(rows['view.follow'].checked, true);
  assert.equal(rows['plain'].checked, undefined, 'no checked: a plain row, not a checkbox');
  assert.equal(rows['view.follow'].shortcut, 'Shift+F');
  assert.equal(rows['edit.undo'].disabled, true);
  assert.equal(rows['edit.undo'].tip, 'Nothing to undo');
});

test('cycles are radio groups: one submenu, a heading per group, one radio per choice with its own state', () => {
  const choice = (id, title, group) => ({ ...cmd(id, 'View', 'app', 'theme', title), radio: ['Appearance', group] });
  const list = [cmd('view.zoomIn', 'View', 'app', 'zoom'), choice('t.dark', 'Theme: Dark', 'Theme'), choice('t.light', 'Theme: Light', 'Theme'), choice('d.a', 'Density: compact', 'Density'), choice('d.b', 'Density: default', 'Density')];
  const view = menuModel(list, (c, label) => ({ id: c.id, label })).find((m) => m.label === 'View').items;
  const sub = view.find((x) => x.label === 'Appearance');
  assert.ok(sub, 'one submenu');
  assert.deepEqual(sub.items.map((x) => x.section ?? (x.separator ? '-' : x.label)), ['Theme', 'Dark', 'Light', '-', 'Density', 'Compact', 'Default']);
  assert.ok(sub.items.filter((x) => x.id).every((x) => x.type === 'radio'));
  assert.ok(!view.some((x) => x.id === 't.dark'), 'not also a top-level row');
});

test('a feature\'s own menu strips its prefix on top-level rows; the palette keeps the full title; rows sort into a Rows submenu', () => {
  const list = [cmd('review.next', 'Review', 'review', 'problems', 'Review: next problem'), cmd('review.prev', 'Review', 'review', 'problems', 'Review: previous problem'),
    ...['a', 'b', 'c'].map((x) => ({ ...cmd('timeline.toggle.' + x, 'View', 'timeline', 'rows', 'Show the ' + x + ' row') }))];
  const m = Object.fromEntries(menuModel(list, (c, label) => ({ id: c.id, label })).map((x) => [x.label, x.items]));
  assert.deepEqual(m.Review.map((x) => x.label), ['Next problem', 'Previous problem']);
  assert.equal(list[0].title, 'Review: next problem');
  assert.deepEqual(m.View.find((x) => x.label === 'Rows')?.items.map((x) => x.id), ['timeline.toggle.a', 'timeline.toggle.b', 'timeline.toggle.c']);
});

test('menuPaths: the palette hint is the menu and the first submenu', () => {
  const list = [cmd('edit.undo', 'Edit', 'app', 'history'), ...Array.from({ length: 4 }, (_, i) => ({ ...cmd('tt' + i, 'Edit', 'inspector', 'Amplitude', 'Transform: t' + i), submenu: 'Transform tools' }))];
  const p = menuPaths(list);
  assert.equal(p.get('edit.undo'), 'Edit');
  assert.equal(p.get('tt0'), 'Edit › Transform tools');
});
