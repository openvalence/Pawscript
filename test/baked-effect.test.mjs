// paw-rsc: a baked effect's motion is in the points. An edit of it, or Un-bake, may not put it on top of them again; Un-bake
// works once the shot plays its run again (tracking Unbake), where the effect is in no point.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';

let server, M, T, FX, R, FIN, E, TL;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, FX, R, FIN, E, TL] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/timeline/commands-fx.js', '/src/features/timeline/commands-range.js',
    '/src/lib/finish.js', '/src/features/timeline/fx-edit.js', '/src/features/timeline/state.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const DUR = 20000, HAND = Array.from({ length: 51 }, (_, i) => ({ at: i * 400, pos: i % 2 ? 70 : 30 }));
const LIFT = { id: 'f', kind: 'offset', t0: 5000, t1: 10000, params: { amount: -18 } };
function mk(doc) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: HAND }, activeAxis: 'stroke', ghosts: [], shots: [{ start_ms: 0, end_ms: DUR }], fx: [LIFT], plan: [], loops: [], marks: [], runRanges: [],
    finish: { autorange: false }, media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: DUR, fps: 30, width: 640, height: 360 }, ...doc }, keys: false });
  app.said = [];
  app.toast = (m) => app.said.push(m);
  app.finishEnv = () => R.finishEnv(app);
  return app;
}
const fin = (app) => FIN.finalOf(app).map((q) => [q.at, q.pos]), unbakeCmd = () => FX.default.find((c) => c.id === 'timeline.fx.unbake');

test('a baked effect moved, resized or shaped stays baked: what plays does not change, and it says why', () => {
  const app = mk(), f0 = fin(app);
  assert.notDeepEqual(f0, HAND.map((q) => [q.at, q.pos]));
  assert.ok(R.flatten(app, null) > 0);
  assert.deepEqual(fin(app), f0, 'Bake changes nothing');
  for (const edit of [(l) => E.setFxParams(l, 'f', { amount: -25 }), (l) => E.dragFx(l, 'f', 'body', { dt: 1000 }), (l) => E.dragFx(l, 'f', 't1', { t: 12000 })]) {
    app.said = [];
    FX.commitFx(app, 'Edit', edit(app.doc.fx));
    assert.deepEqual(fin(app), f0, 'not applied a second time');
    assert.match(app.said.join(' '), /baked into the points/);
  }
  app.undo();   // the kind (a Reshape as it starts changes nothing)
  const n = app.doc.fx.length;
  FX.commitFx(app, 'Duplicate effect', E.duplicateFx(app.doc.fx, 'f', { newId: () => 'f2', dur: DUR }).list);
  assert.equal(app.doc.fx.length, n + 1);
  assert.notDeepEqual(fin(app), f0, 'a copy is an effect of its own: it plays');
});

test('Un-bake is off while the effect is in the points, and says what gives them back', () => {
  const app = mk();
  R.flatten(app, null);
  TL.tl.fx = 'f';
  assert.equal(unbakeCmd().when(app), false);
  assert.match(unbakeCmd().when.why(app), /in the points/);
  TL.tl.fx = null;
});

test('Un-bake after the shot plays its run again: the effect acts once, as before the Bake', async () => {
  const app = mk({ axes: { stroke: [] }, runRanges: undefined }), tr = T.trackingFor(app);
  app.mode = 'track';
  tr.openVideo(app.doc.media.path); tr.listed = true;
  const hj = CASES.find((c) => c.id === 'handjob').make().run.channels, CH = Object.fromEntries(Object.entries(hj).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
  tr.job = async (label) => (label === 'track' ? { result: { samples: CH.who_pair_proj, points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: DUR, sign: 1 }], channels: CH, notes: [] } } : { canceled: true });
  await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [] }, { start: 0, end: DUR }, { axis: 'auto' }, null, [], { scenes: 'one' });
  app.doc.finish = { ...app.doc.finish, autorange: false };
  const f0 = fin(app);
  assert.ok(app.liveOf('stroke') && f0.length > 10);
  R.flatten(app, null);
  assert.deepEqual(fin(app), f0);
  TL.tl.fx = 'f';
  assert.equal(unbakeCmd().when(app), false);
  assert.ok(tr.unbake({ all: true }) > 0 && app.liveOf('stroke'), 'the run plays again');
  assert.notDeepEqual(fin(app), f0, 'without the effect');
  assert.equal(unbakeCmd().when(app), true);
  unbakeCmd().run(app, { id: 'f' });
  assert.deepEqual(fin(app), f0, 'once');
  TL.tl.fx = null;
});
