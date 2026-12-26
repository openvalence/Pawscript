// paw-2kk7: a hand edit made while a drag preview is set (a key during a drag) settles against the script without the preview:
// the piece it bakes holds the run's own points, not the preview's, and the edit's own point is there
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';
import { rebaseEdit } from '../src/lib/script-of.js';

test('rebaseEdit: the edit\'s own changes carried onto the script without the preview', () => {
  const seen = [{ at: 0, pos: 10 }, { at: 100, pos: 90 }, { at: 200, pos: 10 }], now = [{ at: 0, pos: 20 }, { at: 150, pos: 80 }, { at: 200, pos: 20 }];
  const next = [{ at: 0, pos: 10 }, { at: 50, pos: 55 }, { at: 200, pos: 10 }];   // added 50, deleted 100
  assert.deepEqual(rebaseEdit(seen, next, now), [{ at: 0, pos: 20 }, { at: 50, pos: 55 }, { at: 150, pos: 80 }, { at: 200, pos: 20 }]);
  assert.deepEqual(rebaseEdit(seen, seen.map((p) => (p.at === 200 ? { at: 200, pos: 70 } : p)), now), [now[0], now[1], { at: 200, pos: 70 }], 'a moved point wins at its time');
  // review: deleting only the preview's own points leaves nothing to carry: null, so the app says so instead of a silent no-op
  assert.equal(rebaseEdit(seen, seen.filter((p) => p.at !== 100), now), null);
  assert.deepEqual(rebaseEdit(seen, seen, now), now, 'no edit at all: now as it is');
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

test('store: a point set on a live shot while a derive drag previews it bakes the run\'s own points', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, fx: [], plan: [], loops: [] }, keys: false });
  app.settings.set('edit.asModifiers', false); app.toast = () => {};
  const tr = T.trackingFor(app);
  await tr.runsLoad;
  const sig = (t) => Math.sin((2 * Math.PI * t) / 900), other = (t) => Math.sin((2 * Math.PI * t) / 500);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: TS.map((t) => [t, sig(t)]), other: TS.map((t) => [t, other(t)]) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
  tr.setChannel(run.id, 'sig');
  tr.links = SHOTS.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: run.id, channel: 'sig' }));
  tr.setChannel(run.id, 'sig');
  const own = app.liveOf('stroke').script.filter((p) => p.at < 4000);
  assert.ok(own.length > 8);
  tr.setDerive(0, { source: 'other' }, { commit: false });   // the drag's preview
  tr.setChannel(run.id, 'sig');   // composed with it (no effects here)
  const seen = app.liveOf('stroke').script;
  assert.notDeepEqual(seen.filter((p) => p.at < 4000), own, 'the preview plays');
  app.edit('Add point', 'stroke', [...seen, { at: 1234, pos: 77 }].sort((a, b) => a.at - b.at));
  assert.deepEqual(app.doc.axes.stroke.filter((p) => p.at < 4000), [...own, { at: 1234, pos: 77 }].sort((a, b) => a.at - b.at), 'baked with the run\'s own points');
  assert.equal(tr.derivePreview, null);
  // review: a delete that only hits the preview's points (shot 2 is still live) changes nothing and says so
  const said = []; app.toast = (m) => said.push(m);
  const own2 = new Set(app.liveOf('stroke').script.map((p) => p.at));
  tr.setDerive(1, { source: 'other' }, { commit: false });
  tr.setChannel(run.id, 'sig');
  const only = app.liveOf('stroke').script.find((p) => p.at >= 4000 && !own2.has(p.at));
  assert.ok(only, 'the preview has a point the run does not');
  const before = app.doc.axes.stroke;
  app.edit('Delete points', 'stroke', app.liveOf('stroke').script.filter((p) => p !== only));
  assert.equal(app.doc.axes.stroke, before, 'nothing written');
  assert.equal(said.length, 1);
});
