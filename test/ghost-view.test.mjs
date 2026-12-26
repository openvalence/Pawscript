// The lane menu's Ghosts submenu (lanes/ghost-view.js, commands.js ghostItems): each kind hides exactly its lines, "Only the run that
// plays here" follows the playhead's run, the final is always there, Alt+G and "Ghosts on this lane" stay the master switches.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C, S, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
  S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const line = [{ at: 0, pos: 10 }, { at: 500, pos: 90 }, { at: 1000, pos: 10 }];
const run = (id, name, tracker) => ({ id, name, color: 'sky', visible: true, script: line, source: { kind: 'tracker', tracker, runId: id } });
const GHOSTS = () => [
  run('run1', '#1 TAPNext++ points', 'tapnext_points'), run('run2', '#2 TAPNext++ points', 'tapnext_points'),
  run('run3', '#3 Flow pass', 'flow_field'), run('run4', '#4 SAM', 'sam2_mask'),
  { id: 'ref', name: 'OG.funscript', color: 'orange', visible: true, script: line, source: { kind: 'reference', path: 'C:/v/OG.funscript', axis: 'stroke' } },
  { id: 'prev', name: 'Simplified', color: 'pink', visible: true, script: line, axis: 'stroke', source: { kind: 'bridge-preview' } },
];
function open(extra = {}) {
  const stroke = Array.from({ length: 21 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));
  const app = M.createMockApp({ commands: C.default, keys: false, doc: { axes: { stroke }, ghosts: GHOSTS(), ...extra } });
  const tr = T.trackingFor(app);
  let playing = 'run1';   // the run that plays at the playhead (tracking runAtTime), by the test
  tr.runAtTime = () => (playing ? { id: playing, name: playing } : null);
  tr.shotSource = () => 'fused';
  return { app, L: S.lanes(app), plays: (id) => { playing = id; app.player.seek(app.player.timeMs + 1); } };
}
const ids = (a) => a.L.ghostsFor('stroke').map((g) => g.id);
const menu = (a) => C.contextItems(a.app, 'stroke').find((x) => x.label === 'Ghosts');   // the submenu: switches, Only, kinds, eyes
const row = (a, label) => menu(a).items.find((x) => x.label === label);

test('nothing filtered: every ghost shows, the preview too', () => {
  assert.deepEqual(ids(open()), ['run1', 'run2', 'run3', 'run4', 'ref', 'prev']);
});

test('each kind hides exactly its own lines, and the preview is never filtered', () => {
  const a = open();
  const hide = (label) => { row(a, label).run(); const got = ids(a); row(a, label).run(); return got; };
  assert.deepEqual(hide('Tracker runs'), ['run3', 'run4', 'ref', 'prev']);
  assert.deepEqual(hide('Flow track'), ['run1', 'run2', 'run4', 'ref', 'prev']);
  assert.deepEqual(hide('SAM'), ['run1', 'run2', 'run3', 'ref', 'prev']);
  assert.deepEqual(hide('References'), ['run1', 'run2', 'run3', 'run4', 'prev']);
  assert.deepEqual(ids(a), ['run1', 'run2', 'run3', 'run4', 'ref', 'prev'], 'each toggles back on');
});

test('the menu: only the kinds that exist; checked = shown; no Machine / SAM rows without them', () => {
  const a = open({ ghosts: GHOSTS().filter((g) => g.id !== 'run4' && g.id !== 'ref') });
  assert.deepEqual(menu(a).items.filter((x) => !x.sep).slice(0, 7).map((x) => x.label), ['Show ghosts', 'Ghosts on this lane', 'Only the run that plays here', 'Tracker runs', 'Flow track', 'Signal lines', '#1 TAPNext++ points']);
  assert.deepEqual(menu(a).items.filter((x) => !x.sep).map((x) => x.checked), [true, true, false, true, true, true, true, true, true], 'Only is off; the switches, the kinds and the runs show');
  const b = open({ ghosts: [GHOSTS()[4]] });   // a reference alone: no run rows to filter by playhead
  assert.deepEqual(menu(b).items.filter((x) => !x.sep).map((x) => x.label), ['Show ghosts', 'Ghosts on this lane', 'References', 'OG.funscript']);
  assert.deepEqual(menu(open({ ghosts: [] })).items.filter((x) => !x.sep).map((x) => x.label), ['Show ghosts', 'Ghosts on this lane'], 'no ghosts: the two switches only');
});

test('Signal lines is a setting the run traces read; it hides no ghost line', () => {
  const a = open();
  assert.equal(a.L.showsSignal(a.app.doc.ghosts[0]), true);
  row(a, 'Signal lines').run();
  assert.equal(a.L.showsSignal(a.app.doc.ghosts[0]), false);
  assert.deepEqual(ids(a), ['run1', 'run2', 'run3', 'run4', 'ref', 'prev']);
  assert.equal(row(a, 'Signal lines').checked, false);
});

test('Only the run that plays here follows the playhead: that run, nothing else of runs or references', () => {
  const a = open();
  row(a, 'Only the run that plays here').run();
  assert.deepEqual(ids(a), ['run1', 'prev'], 'run1 plays at the playhead');
  assert.equal(a.L.showsSignal(a.app.doc.ghosts[0]), true);
  assert.equal(a.L.showsSignal(a.app.doc.ghosts[1]), false, 'the other runs have no signal line either');
  a.plays('run3');
  assert.deepEqual(ids(a), ['run3', 'prev'], 'a later shot: its run');
  a.plays(null);
  assert.deepEqual(ids(a), ['prev'], 'no run plays here: none');
  row(a, 'Only the run that plays here').run();
  assert.equal(ids(a).length, 6, 'off again');
});

test('the item rows: the run that plays first, each one the ghost\'s own eye; a row a kind hides is grayed', () => {
  const a = open();
  a.plays('run3');
  const items = menu(a).items.filter((x) => !x.sep).slice(8);
  assert.deepEqual(items.map((x) => x.label), ['#3 Flow pass', '#1 TAPNext++ points', '#2 TAPNext++ points', '#4 SAM', 'OG.funscript']);
  items[1].run();
  assert.equal(a.app.doc.ghosts.find((g) => g.id === 'run1').visible, false);
  assert.deepEqual(ids(a), ['run2', 'run3', 'run4', 'ref', 'prev']);
  assert.equal(row(a, '#1 TAPNext++ points').checked, false);
  row(a, 'Flow track').run();
  assert.equal(row(a, '#3 Flow pass').disabled, true);
});

test('many ghosts: twelve eyes, no count row', () => {
  const many = Array.from({ length: 14 }, (_, i) => run('r' + i, `#${i + 1} run`, 'tapnext_points'));
  const a = open({ ghosts: many });
  const rows = menu(a).items.filter((x) => !x.sep && /run$|more/.test(x.label));
  assert.equal(rows.length, 12);
  assert.ok(!menu(a).items.some((x) => /more in/.test(x.label)));
});

test('the final always shows, with every kind off and with Only on', () => {
  const stroke = Array.from({ length: 21 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));
  const a = open({ fx: [{ id: 'a', kind: 'amplitude', t0: 0, t1: 10000, params: { factor: 0.5 } }], axes: { stroke } });
  for (const k of ['Tracker runs', 'Flow track', 'SAM', 'References']) row(a, k).run();
  row(a, 'Only the run that plays here').run();
  assert.deepEqual(ids(a), ['prev', 'final']);
  assert.ok(!menu(a).items.some((x) => /final/i.test(x.label)), 'not listed as hideable');
});

test('Alt+G and "Ghosts on this lane" stay master switches over the filter', () => {
  const a = open();
  row(a, 'SAM').run();
  a.app.settings.set('lanes.ghosts', false);
  assert.deepEqual(ids(a), []);
  a.app.settings.set('lanes.ghosts', true);
  assert.deepEqual(ids(a), ['run1', 'run2', 'run3', 'ref', 'prev'], 'the filter is kept');
  a.L.toggleFlag('ghostsOff', 'stroke', true);
  assert.deepEqual(ids(a), []);
  const lane = C.laneItems(a.app, 'stroke');
  assert.ok(lane.find((x) => x.label === 'Ghosts')?.items.some((x) => x.label === 'Ghosts on this lane'), 'the lane header menu has the switch in its Ghosts submenu');
  assert.ok(!C.contextItems(a.app, 'stroke').find((x) => x.label === 'Lane').items.some((x) => /Ghosts/.test(x.label)), 'the canvas menu keeps the ghost rows out of its Lane submenu');
});

test('the filter is app-wide view state: the setting, no undo step, no document change', () => {
  const a = open();
  const was = JSON.stringify(a.app.doc.ghosts);
  row(a, 'Flow track').run();
  assert.deepEqual(a.app.settings.get('lanes.ghostView'), { only: false, off: ['flow'] });
  assert.equal(JSON.stringify(a.app.doc.ghosts), was);
});
