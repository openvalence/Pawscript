// paw-f498: Where / Size in the tracking store: one undo step each, a drag's preview none, values at their default not stored
// (back to none: the shot plays as before), the level chips' reasons, the knot keys. The store is a .svelte.js module: loaded
// through vite's SSR transform (effects do not run: recomposes are explicit).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
const sig = (t) => (t < 4000 ? 1 : 0.3) * Math.sin((2 * Math.PI * t) / 800);
function setup() {
  const doc = { ...M.sampleDoc(), project: { path: 'C:/videos/sample.pawproj' }, shots: [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }] };
  const app = M.createMockApp({ backend: M.mockBackend(), doc, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  const run = makeRun({ n: 1, tracker: { id: 'lk_box', name: 'LK box' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], channels: { sig: TS.map((t) => [t, sig(t)]) } } });
  tr.runs = [run];
  app.doc.ghosts = [...app.doc.ghosts, tr.ghostOf(run)];
  tr.select(run.id);
  tr.setChannel(run.id, 'sig');
  return { app, tr, id: run.id };
}

test('Where: one undo step each, a preview writes nothing, DC back to 50 leaves no strokes options', async () => {
  const { app, tr, id } = setup(), n0 = app.history.index;
  assert.deepEqual(tr.whereOf(1, id), { level: 'off', knots: [], dc: 50, attackMs: 0 });
  assert.equal(tr.whereBlock(1, id, 'auto'), 'needs Fused');
  assert.equal(tr.whereBlock(1, id), '');
  tr.setStrokes(1, { dc: 10 }, { id, commit: false });
  assert.equal(app.history.index, n0, 'a drag step: no history');
  assert.equal(tr.whereOf(1, id).dc, 10, 'the preview is what the shot reads');
  tr.setStrokes(1, { dc: 10 }, { id, label: 'Where: DC' });
  assert.equal(app.history.index, n0 + 1);
  assert.deepEqual(tr.shotDerive(1, id).strokes, { dc: 10 });
  tr.setStrokes(1, { dc: 50 }, { id });
  assert.equal(tr.shotDerive(1, id)?.strokes, undefined, 'the default is not stored: no strokes options left');
  tr.setStrokes(1, { range: 'ott', ott: 1 }, { id });
  assert.equal(tr.whereBlock(1, id), 'ott 100 %: every stroke full');
  app.undo();
  assert.equal(tr.shotDerive(1, id)?.strokes, undefined);
});

test('knots: Delete removes the selected one; the last one sets the level back to its default', () => {
  const { tr, id } = setup();
  tr.setStrokes(1, { level: 'knots', knots: [[4000, 40], [8000, 60]] }, { id });
  tr.knotSel = { i: 1, j: 0, id };
  tr.deleteKnot();
  assert.deepEqual(tr.whereOf(1, id), { level: 'knots', knots: [[8000, 60]], dc: 50, attackMs: 0 });
  assert.equal(tr.knotSel, null);
  tr.knotSel = { i: 1, j: 0, id };
  tr.deleteKnot();
  assert.equal(tr.whereOf(1, id).level, 'off');
  assert.equal(tr.shotDerive(1, id)?.strokes, undefined);
});

test('a level chip clicked again goes off: the tracked points play as before the first click', () => {
  const { tr, id } = setup(), click = (m) => { const p = tr.levelPatch(1, m, id); if (p) tr.setStrokes(1, p, { id }); return p; };
  const before = JSON.stringify(tr.shotDerive(1, id) ?? null);
  click('off');
  assert.deepEqual(tr.shotDerive(1, id).strokes, { level: 'off' }, 'center is set, never the default it reads as');
  click('off');
  assert.equal(JSON.stringify(tr.shotDerive(1, id) ?? null), before);
  tr.setStrokes(1, { level: 'knots', knots: [[4000, 40], [8000, 60]] }, { id });
  assert.deepEqual(click('off'), { level: 'off' });
  assert.equal(tr.whereOf(1, id).knots.length, 2, 'the curve is kept for a click back on knots');
  click('off');
  assert.equal(tr.shotDerive(1, id)?.strokes, undefined);
});
