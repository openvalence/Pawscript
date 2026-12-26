// paw-ew28f in the app: the modifier takes the stroke pointed at, covers the strokes selected, and reads the motion of the run that plays there
// (timeline/match.js, strength-follow.js rawMotionOf), only while it needs it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, X, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  X = await server.ssrLoadModule('/src/features/timeline/match.js');
  F = await server.ssrLoadModule('/src/features/timeline/strength-follow.js');
});
after(() => server?.close());
const L = [[0, 0], [1000, 100], [2000, 0], [3000, 100], [4000, 0], [4150, 8], [4300, 2], [5000, 100], [6000, 0], [7000, 100]].map(([at, pos]) => ({ at, pos }));
function open() {
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: L }, fx: [], marks: [], ghosts: [], project: { path: 'C:/v/a.pawproj' }, shots: [{ start_ms: 0, end_ms: 8000 }] }, keys: false });
  app.loadBlocks({});
  const toasts = []; app.toast = (m) => toasts.push(m);
  return { app, toasts };
}

test('the stroke at the spot gives the shape; the selected points, whole strokes, take it; without them the shot', () => {
  const { app } = open();
  assert.deepEqual(X.shapeAt(app, 4100).up, [[0.15, 0.08], [0.3, 0.02]]);
  assert.deepEqual(X.matchSpan(app, 4100), { t0: 0, t1: 8000 });
  app.select([1000, 2000, 3000, 4000], 'stroke');
  assert.deepEqual(X.matchSpan(app, 4100), { t0: 1000, t1: 4000 });
  app.select([4000, 4150, 4300], 'stroke');
  assert.deepEqual(X.matchSpan(app, 4100), { t0: 0, t1: 8000 }, 'the one stroke itself is no selection of others');
});
test('one modifier, one undo step; no stroke there: said, nothing added', () => {
  const { app, toasts } = open(), n = app.history.index;
  assert.ok(X.matchStrokes(app, 4100));
  assert.deepEqual([app.doc.fx.length, app.doc.fx[0].kind, app.doc.fx[0].params.at, app.history.index], [1, 'match', 4000, n + 1]);
  assert.match(toasts.at(-1), /take the shape of the one at/);
  app.undo();
  assert.equal(app.doc.fx.length, 0);
  assert.equal(X.matchStrokes(app, 7900), null);
  assert.match(toasts.at(-1), /No whole stroke here/);
});
test('the motion under it: the signal of the run there, baked or not, and none when no modifier asks', () => {
  const { app } = open(), tr = T.trackingFor(app), TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const run = makeRun({ n: 1, tracker: { id: 'lk_box', name: 'LK box' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * Math.sin(t / 300)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 8000 }], channels: {} } });
  tr.runs = [run]; app.doc.runRanges = [{ id: 'r', run: run.id, t0: 0, t1: 8000, layer: 0 }];
  assert.equal(F.rawMotionOf(app), null);
  X.matchStrokes(app, 4100);
  const m = F.rawMotionOf(app), r = m.rawMotion(1000, 2000);
  assert.ok(r.t.length > 25 && r.t[0] >= 1000 && r.t.at(-1) < 2000);
  assert.ok(Math.abs(r.v[0] - (0.5 + 0.5 * Math.sin(r.t[0] / 300))) < 1e-6);
  assert.equal(F.rawMotionOf(app).rawId, m.rawId, 'the same until a run changes');
  app.doc.fx = app.doc.fx.map((e) => ({ ...e, params: { ...e.params, timing: 'shape' } }));
  assert.equal(F.rawMotionOf(app), null);
});
