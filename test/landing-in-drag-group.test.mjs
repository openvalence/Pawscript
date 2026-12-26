// An async job's landing (Detect shots, the loop search, Describe, a re-track) while the owner holds a group open (a curve
// drag: FxEditor's app.begin) is its own undo step: the drag's Esc does not revert it, the drag's undo does not take it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

function setup() {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 8000 }], fx: [{ id: 'fx1', kind: 'shape', t0: 0, t1: 4000 }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path;
  return { app, tr };
}
const RESULT = { scenes: [{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 8000 }] };

test('Detect lands during a curve drag, the owner presses Esc: Detect\'s cuts are kept, as their own step', async () => {
  const { app, tr } = setup();
  try {
    const g = app.begin('Modifier: Reshape');                     // FxEditor.preview on the first pointer move
    app.doc.fx = app.doc.fx.map((f) => ({ ...f, depth: 0.7 }));   // FxEditor.flush
    const r = await tr.detectScenes({ result: RESULT });
    assert.ok(r.scenes, 'Detect reported success');
    g.cancel();                                                   // CurveEditor Esc -> FxEditor.cancel
    assert.equal(app.doc.shots.length, 2, 'Detect\'s cuts survive the Esc of an unrelated drag');
    assert.equal(app.doc.fx[0].depth, undefined, 'the drag itself is canceled');
    assert.deepEqual(app.history.entries.map((e) => e.label), ['Detect shots']);
    app.undo();
    assert.equal(app.doc.shots.length, 1, 'Detect is undoable');
  } finally { tr.destroy(); }
});

test('Detect lands during a curve drag, the owner releases: Ctrl+Z of the tweak keeps Detect', async () => {
  const { app, tr } = setup();
  try {
    const g = app.begin('Modifier: Reshape');
    app.doc.fx = app.doc.fx.map((f) => ({ ...f, depth: 0.7 }));
    await tr.detectScenes({ result: RESULT });
    g.commit();
    assert.deepEqual(app._history.entries.map((e) => e.label + ':' + e.patches.map((p) => p.path)), ['Detect shots:shots', 'Modifier: Reshape:fx']);
    app.undo();
    assert.equal(app.doc.shots.length, 2, 'undo of the modifier tweak leaves Detect\'s cuts');
    assert.equal(app.doc.fx[0].depth, undefined);
  } finally { tr.destroy(); }
});

test('a sync transact inside an open drag still folds into the drag', () => {
  const { app, tr } = setup();
  try {
    const g = app.begin('Move points');
    app.edit('Move points', 'stroke', [{ at: 100, pos: 10 }]);
    app.edit('Move points', 'stroke', [{ at: 120, pos: 10 }]);
    g.commit();
    assert.deepEqual(app.history.entries.map((e) => e.label), ['Move points']);
  } finally { tr.destroy(); }
});

test('the loops from repeated frames land during a curve drag, the owner presses Esc: the loops stay, as their own step', async () => {
  const RS = await server.ssrLoadModule('/src/features/timeline/repeats.svelte.js');
  const O = await server.ssrLoadModule('/src/features/timeline/repeat-offers.svelte.js');
  // 'ABCD' x6 at 10 fps: one back-to-back loop at 0-400 ms
  const pics = 'ABCD'.repeat(6), occ = new Map();
  [...pics].forEach((c, f) => occ.set(c, [...(occ.get(c) || []), { f0: f, f1: f, t_ms: f * 100 }]));
  const r = { frames: pics.length, exact: 1, buckets: [...occ.values()] };
  const backend = { ...M.mockBackend(), frameRepeats: () => ({ promise: Promise.resolve(r), cancel() {} }) };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 2400 }], fx: [{ id: 'fx1', kind: 'shape', t0: 0, t1: 2000 }], media: { path: 'v.mp4', durationMs: 2400, fps: 10 } }, keys: false, backend });
  app.toast = () => {};
  app.player.frameMs = 100;
  RS.loadRepeats(app);
  await new Promise((res) => setTimeout(res, 0));
  const g = app.begin('Modifier: Reshape');
  app.doc.fx = app.doc.fx.map((f) => ({ ...f, depth: 0.7 }));
  assert.equal(O.markAutoLoops(app), 1);                          // searchLoops / the Ruler's $effect, after the repeats came in
  g.cancel();
  assert.equal(app.doc.loops.length, 1, 'the marked loop survives the Esc of an unrelated drag (it is never marked again)');
  assert.deepEqual(app.history.entries.map((e) => e.label), ['Loops from repeated frames']);
});

test('groups re-found after a cut land during a curve drag, the owner presses Esc: they stay, as their own step', async () => {
  const poly = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]];
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [{ id: 'fx1', kind: 'shape', t0: 0, t1: 4000 }],
    shots: [{ start_ms: 0, end_ms: 4000, groups: [{ name: 'c1_penis', who: 'c1', part: 'penis', poly, pinned: true, t_ms: 1000 }] }, { start_ms: 4000, end_ms: 8000 }],
    marks: [{ id: 'b0', kind: 'base', tag: 'AN1', t0: 0 }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  try {
    const g = app.begin('Modifier: Reshape');
    app.doc.fx = app.doc.fx.map((f) => ({ ...f, depth: 0.7 }));
    tr.job = async () => ({ result: { t_ms: 4000, groups: [{ name: 'c1_penis', who: 'c1', part: 'penis', poly, unconfirmed: true, prior: 'c1_penis' }] } });
    assert.equal(await tr.refindGroups(0, 8000), 1);
    g.cancel();
    assert.equal(app.doc.shots[1].groups?.length, 1, 'the re-found groups survive the Esc of an unrelated drag');
    assert.deepEqual(app.history.entries.map((e) => e.label), ['Groups: re-found after a cut']);
  } finally { tr.destroy(); }
});
