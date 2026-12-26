// Review checks what plays (the final) against the realistic ceiling (800 pos/s, lib/finish.js CEILING), not against the device profile:
// the device profile is an opt-in second check. A problem a modifier made has no fix (a point edit cannot change it) and says who made it.
// The toasts' Undo only undoes its own edit (review/undo.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, R, U;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  R = await server.ssrLoadModule('/src/features/review/state.svelte.js');
  U = await server.ssrLoadModule('/src/features/review/undo.js');
});
after(() => server?.close());

// 0 <-> 90 every 300 ms: 300 pos/s, over the generic device profile (250) and far under the ceiling (800)
const zigzag = (n, step = 300, lo = 0, hi = 90) => Array.from({ length: n }, (_, i) => ({ at: i * step, pos: i % 2 ? hi : lo }));
const open = (extra = {}) => {
  const app = M.createMockApp({ keys: false, doc: { axes: { stroke: zigzag(12) }, media: { path: 'C:/v/a.mp4', name: 'a.mp4', durationMs: 20000, fps: 30, width: 640, height: 360 }, ...extra } });
  const rv = R.getReview(app);
  rv.recompute();
  return { app, rv, speed: () => rv.problems.filter((p) => p.kind === 'speed-limit') };
};

test('a 300 pos/s segment is not a problem under the ceiling; with the device profile it is, and says the profile', () => {
  const { app, rv, speed } = open();
  assert.equal(rv.checkDevice, false);
  assert.equal(speed().length, 0);
  app.settings.set('review.checkDevice', true); rv.recompute();
  assert.ok(speed().length > 0);
  assert.match(speed()[0].message, /Generic/);
  assert.match(speed()[0].message, /pos\/s/);
  app.settings.set('review.checkDevice', false); rv.recompute();
  assert.equal(speed().length, 0);
});

test('a segment over the ceiling reads "over the 800 pos/s ceiling"', () => {
  const { speed } = open({ axes: { stroke: [{ at: 0, pos: 0 }, { at: 1000, pos: 0 }, { at: 1050, pos: 100 }, { at: 3000, pos: 100 }] } });
  assert.equal(speed().length, 1);
  assert.match(speed()[0].message, /is over the 800 pos\/s ceiling/);
});

test('Copy statistics from the menu has the share over the ceiling, as the panel copies it', async () => {
  const { app } = open({ axes: { stroke: [{ at: 0, pos: 0 }, { at: 1000, pos: 0 }, { at: 1050, pos: 100 }, { at: 3000, pos: 100 }, { at: 4000, pos: 0 }] } });
  const cmds = (await server.ssrLoadModule('/src/features/review/commands.js')).default, was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let text = '';
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { text = t; } } } });
  try { await cmds.find((c) => c.id === 'review.copyStats').run(app); } finally { Object.defineProperty(globalThis, 'navigator', was); }
  assert.match(text, /Over the ceiling +25% of segments/);
});

test('a right-click on the lane where two problems lie takes the worst, as its tick is colored', async () => {
  const L = await server.ssrLoadModule('/src/features/lanes/deps.js'), { app, rv } = open();
  rv.problems = [{ id: 'x', axis: 'stroke', kind: 'redundant', severity: 'info', t0: 900, t1: 1100, message: '' }, { id: 'y', axis: 'stroke', kind: 'speed-limit', severity: 'error', t0: 1080, t1: 1130, message: '' }];
  assert.equal(L.problemItemsAt(app, 'stroke', 1090)[0].label, 'Problem: speed limit');
});

test('Adopt of what already plays there changes nothing, says so and offers no Undo of the edit before it', async () => {
  const { app } = open(), { getCompare } = await server.ssrLoadModule('/src/features/review/compare.svelte.js');
  const run = zigzag(12).map((p) => ({ at: p.at + 5000, pos: p.pos }));
  app.liveOf = (axis) => (axis === 'stroke' ? { script: [...app.doc.axes.stroke, ...run], spans: [{ t0: 5000, t1: 9000, kind: 'run', id: 'r1', name: 'Run 1', shot: 0 }] } : null);
  app.doc.ghosts = [{ id: 'r1', name: 'Run 1', color: 'red', visible: true, script: run }];
  app.edit('his edit', 'stroke', [...app.doc.axes.stroke, { at: 4000, pos: 10 }, ...run]);
  const top = app.history.topId, said = [];
  app.toast = (text, kind, opts) => said.push({ text, action: opts?.action });
  assert.equal(getCompare(app).adopt(5000, 7000), false);
  assert.equal(app.history.topId, top);
  assert.deepEqual(said, [{ text: 'Your script already has these points', action: undefined }]);
});

test('a score that was canceled is no error', async () => {
  const { app } = open(), { getCompare } = await server.ssrLoadModule('/src/features/review/compare.svelte.js'), cmp = getCompare(app);
  app.doc.ghosts = [{ id: 'A', name: 'A', color: 'red', visible: true, script: zigzag(12, 310) }];
  app.backend.score = async () => ({ canceled: true });
  await cmp.runScore();
  assert.equal(cmp.scoreErr, '');
  assert.equal(cmp.score, null);
});

test('undoAction undoes its own edit, and nothing once the history moved on', () => {
  const { app } = open();
  const s0 = app.doc.axes.stroke;
  app.edit('one', 'stroke', [...s0, { at: 5000, pos: 10 }]);
  const undo = U.undoAction(app);
  app.edit('two', 'stroke', [...app.doc.axes.stroke, { at: 5400, pos: 80 }]);
  undo.run();
  assert.equal(app.doc.axes.stroke.length, s0.length + 2, 'refused: the newer edit is still there');
  const again = U.undoAction(app);
  again.run();
  assert.equal(app.doc.axes.stroke.length, s0.length + 1, 'its own edit is undone');
});

test('the heat scale tops out at the ceiling unless the setting says otherwise', () => {
  const { app } = open();
  assert.equal(R.heatMaxOf(app), 800);
  assert.equal(R.heatmapSettings(app).max, 800);
  app.settings.set('review.heatmapMax', 400);
  assert.equal(R.heatMaxOf(app), 400);
});
