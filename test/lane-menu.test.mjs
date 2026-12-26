// The stroke lane's right-click menu (lanes/commands.js contextItems), sorted by what the pointer is on: the point, the clipboard,
// Transform, Ghosts, Lane. Its Ghosts submenu runs switches, Only, kinds, eyes; disabled rows say why.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
});
after(() => server?.close());

const line = [{ at: 0, pos: 10 }, { at: 500, pos: 90 }, { at: 1000, pos: 10 }];
const run = (id, name) => ({ id, name, color: 'sky', visible: true, script: line, source: { kind: 'tracker', tracker: 'tapnext_points', runId: id } });
const open = (ghosts = [run('run1', '#1 run')]) => {
  const stroke = Array.from({ length: 21 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));
  return M.createMockApp({ commands: [C.default], keys: false, doc: { axes: { stroke }, ghosts } });
};
const labels = (items) => items.filter((x) => !x.sep && !x.section).map((x) => x.label);
const sub = (items, label) => items.find((x) => x.label === label);

test('contextItems: the point, the clipboard, Transform, Ghosts, Lane, in that order', () => {
  const l = labels(C.contextItems(open(), 'stroke'));
  const at = (x) => l.indexOf(x);
  const order = ['Edit point…', 'Delete', 'Copy', 'Paste', 'Duplicate', 'Transform', 'Ghosts', 'Lane'].map(at);
  assert.ok(order.every((i) => i >= 0), l.join(' | '));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), l.join(' | '));
});

test('no lanes.selectAll command; the menu\'s Select all is the shell\'s (Ctrl+A); the toggle is hidden', () => {
  const app = open();
  assert.equal(app.commands.get('lanes.selectAll'), null);
  assert.equal(app.commands.get('lanes.selectToggle').hidden, true);
  const select = sub(C.contextItems(app, 'stroke'), 'Select');
  assert.equal(select.items.find((x) => x.label === 'Select all').cmd, 'edit.selectAll');
});

test('Transform labels the pivot and carries the modal rows', () => {
  const t = sub(C.contextItems(open(), 'stroke'), 'Transform');
  assert.deepEqual(labels(t.items).slice(0, 5), ['Grab', 'Scale (about middle)', 'Rotate (about middle)', 'Extrude', 'Duplicate and grab']);
  assert.ok(sub(t.items, 'Pivot'));
});

test('Ghosts: Show ghosts, Ghosts on this lane, Only (kept while on), kinds, eyes; rows from the third on are off while ghosts are off', () => {
  const app = open();
  const g = () => sub(C.contextItems(app, 'stroke'), 'Ghosts');
  assert.deepEqual(labels(g().items), ['Show ghosts', 'Ghosts on this lane', 'Only the run that plays here', 'Tracker runs', 'Signal lines', '#1 run']);
  assert.ok(g().items.slice(2).every((x) => x.sep || !x.disabled));
  app.settings.set('lanes.ghosts', false);
  const off = g().items.filter((x) => !x.sep);
  assert.ok(off.slice(0, 2).every((x) => !x.disabled), 'the switches stay on');
  assert.ok(off.slice(2).every((x) => x.disabled && /Show ghosts/.test(x.tip)), 'the rest are off, with the reason');
  // Only is emitted whenever it is on, even with no run left to filter
  app.settings.set('lanes.ghosts', true);
  app.settings.set('lanes.ghostView', { only: true, off: [] });
  app.doc.ghosts = [];
  assert.ok(labels(g().items).includes('Only the run that plays here'));
  app.settings.set('lanes.ghostView', { only: false, off: [] });
  assert.ok(!labels(g().items).includes('Only the run that plays here'));
});

test('a disabled row carries the command\'s reason; an enabled one its tip', () => {
  const app = open();
  const paste = C.contextItems(app, 'stroke').find((x) => x.label === 'Paste');
  assert.equal(paste.disabled, true);
  assert.match(paste.tip, /copy first/i);
  const copy = C.contextItems(app, 'stroke').find((x) => x.label === 'Copy');
  assert.equal(copy.disabled, true);
  app.select([500, 1000], 'stroke');
  const c2 = C.contextItems(app, 'stroke').find((x) => x.label === 'Copy');
  assert.equal(c2.disabled, false);
  assert.match(c2.tip, /selected points/);
});

test('a hidden lane draws no ghosts and no Final', async () => {
  const S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
  const app = open();
  const L = S.lanes(app);
  assert.ok(L.ghostsFor('stroke').length > 0);
  L.toggleFlag('hidden', 'stroke', true);
  assert.deepEqual(L.ghostsFor('stroke'), []);
  L.toggleFlag('hidden', 'stroke', false);
  assert.ok(L.ghostsFor('stroke').length > 0);
});

test('Shift+F10 opens the same rows: the pointer\'s at the playhead, then the lane menu', () => {
  const app = open();
  app.commands.run('lanes.contextMenu');
  // st.menu is set on the lanes state of this app
  return server.ssrLoadModule('/src/features/lanes/state.svelte.js').then((S) => {
    const m = S.lanes(app).menu;
    assert.ok(m, 'the menu opened');
    const l = labels(m.items);
    assert.match(l[0], /^Add point here/);
    assert.ok(l.includes('Move playhead here') && l.includes('Remove this stroke') && l.includes('Ghosts'));
  });
});
