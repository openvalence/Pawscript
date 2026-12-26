// paw-hiq5: camera precedence (the shot's Adjust cam > the camera tag's default > as tracked, an explicit off / on at each level
// winning) through the store's setters; a pair now follows the camera setting. paw-o3o6t: range overrides are gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveCam, camTagDefault, runDerives, deriveClean, userReprojects, reprojects, CAM_DEFAULT } from '../src/lib/rederive.js';
import { relChannel } from '../src/lib/runs-channel.js';
import { channelOf } from '../src/lib/runs.js';
import { T } from './timeline-fixtures.mjs';

const ARC = { camera: [{ t0: 0, t1: 1000, kind: 'orbit' }] };   // Task 5.4: the camera a shot's type / Detect give (shotlist.js shotCamera)
const TT = camTagDefault({ start_ms: 0, end_ms: 1000, ...ARC });
const cam = (mode, extra = {}) => ({ ...CAM_DEFAULT, mode, ...extra });

test('camTagDefault: turntable and rides-the-stroke default to off, the other camera tags leave it alone', () => {
  assert.equal(TT.tag, 'orbit'); assert.equal(TT.label, 'turntable'); assert.equal(TT.cam.mode, 'off');
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, camera: [{ t0: 0, t1: 1, kind: 'reciprocal' }] }).cam.mode, 'off');
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, type: 'povTop' }).cam.mode, 'off', 'a POV type: the pov default');
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, type: 'reciprocal' }).cam.mode, 'off', 'Rides the stroke');
  for (const type of ['static', 'moving']) assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, type }), null, type);
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, type: 'turntable' }).cam.mode, 'off', 'a Turntable shot');
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1, type: 'static', camera: [{ t0: 0, t1: 1, kind: 'reciprocal' }] }), null, 'a stored Static beats what Detect saw');
  assert.equal(camTagDefault({ start_ms: 0, end_ms: 1 }), null);
});

test('effectiveCam: Adjust > tag default > tracked; an explicit off and an explicit on win at every level', () => {
  const on = cam('full'), off = cam('off'), auto = cam('auto', { explicit: true });
  // nothing set
  assert.deepEqual(effectiveCam(null, null), { cam: CAM_DEFAULT, from: 'tracked', tag: null });
  // the tag default alone
  const t = effectiveCam(TT, null);
  assert.equal(t.from, 'tag'); assert.equal(t.cam.mode, 'off'); assert.equal(t.tag, TT);
  // Adjust beats the tag, either way (on over a default off; an explicit auto too; and off over nothing)
  assert.equal(effectiveCam(TT, { cam: on }).cam.mode, 'full');
  assert.equal(effectiveCam(TT, { cam: auto }).from, 'adjust');
  assert.equal(effectiveCam(TT, { cam: auto }).cam.mode, 'auto');
  assert.deepEqual([effectiveCam(null, { cam: off }).from, effectiveCam(null, { cam: off }).cam.mode], ['adjust', 'off']);
  // the tag-default marker runDerives adds is never a choice
  assert.equal(effectiveCam(TT, { cam: { ...cam('off'), tag: true } }).from, 'tag');
});

test('deriveClean keeps a chosen auto (explicit); runDerives puts the tag default under every untouched shot of a tagged run', () => {
  assert.equal(deriveClean({ cam: cam('auto') }), null, 'a plain auto is still "as tracked"');
  assert.deepEqual(deriveClean({ cam: cam('auto', { explicit: true }) }), { cam: { ...CAM_DEFAULT, explicit: true } });
  assert.ok(reprojects(deriveClean({ cam: cam('auto', { explicit: true }) })), 'a chosen auto re-derives');
  const run = { id: 'R', range: { start: 0, end: 2000 }, scenes: [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }] };
  const shots = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000, camera: [{ t0: 1000, t1: 2000, kind: 'orbit' }] }];
  const d = runDerives(run, T({ shots }));
  assert.equal(d[0].cam, undefined, 'the untagged shot: nothing');
  assert.deepEqual([d[1].cam.mode, d[1].cam.tag], ['off', true]);
  assert.ok(!userReprojects(d[1]) && reprojects(d[1]), 'the default alone never swaps the sidecar\'s points, but pairs and fusion read it');
  const own = runDerives(run, T({ shots: [shots[0], { ...shots[1], derive: { cam: cam('full') } }] }));
  assert.equal(own[1].cam.mode, 'full'); assert.ok(!own[1].cam.tag && userReprojects(own[1]), 'a choice beats it');
  const auto = runDerives(run, T({ shots: [shots[0], { ...shots[1], derive: { cam: cam('auto', { explicit: true }) } }] }));
  assert.equal(auto[1].cam.mode, 'auto'); assert.ok(userReprojects(auto[1]));
});

test('a pair built with a camera derive still builds (translation cancels in a pair; zoom / rot reach it through the camera setting)', () => {
  const T = Array.from({ length: 90 }, (_, i) => Math.round((i * 1000) / 30)), ch = {};
  const put = (name, f) => { ch[`sem_${name}_x`] = channelOf(T.map((ms) => [ms, f(ms)[0]])); ch[`sem_${name}_y`] = channelOf(T.map((ms) => [ms, f(ms)[1]])); };
  put('c1_hips', () => [0.3, 0.5]); put('c2_hips', () => [0.7, 0.5]);   // still bodies, the camera pushes them (cam_x shifts both)
  ch.cam_x = channelOf(T.map((ms) => [ms, 0.1 * (ms / 3000)])); ch.cam_y = channelOf(T.map((ms) => [ms, 0]));
  ch.centroid_x = ch.cam_x; ch.centroid_y = ch.cam_y;
  const run = { id: 'r', params: {}, scenes: [], range: { start: 0, end: 3000 }, channels: ch };
  const a = relChannel(run, 'sem_c1_hips', 'sem_c2_hips'), none = relChannel(run, 'sem_c1_hips', 'sem_c2_hips', { derives: [{ cam: cam('off') }] });
  assert.ok(a && none);
  assert.equal(a.v.length, none.v.length);
  assert.ok(Array.from(none.v).filter(Number.isFinite).length > 80, 'the camera-handled centers give a finite pair signal');
});

test('the camera precedence through the store\'s setters', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), R = await server.ssrLoadModule('/src/lib/runs.js');
    const doc = { ...M.sampleDoc(), ghosts: [], shots: [{ start_ms: 0, end_ms: 8000 }, { start_ms: 8000, end_ms: 14000, type: 'turntable' }] };
    const app = M.createMockApp({ doc, keys: false }), tr = T.trackingFor(app);
    const ch = {}, t = Array.from({ length: 420 }, (_, i) => Math.round((i * 1000) / 30));
    for (const k of ['proj', 'proj_cam', 'g1_proj']) ch[k] = channelOf(t.map((ms) => [ms, 0.5 + 0.4 * Math.sin(ms / 160)]));
    const run = R.makeRun({ n: 1, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: {}, range: { start: 0, end: 14000 }, roi: null,
      result: { samples: ch.proj, points: [{ at: 100, pos: 0 }, { at: 9000, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 8000, sign: 1 }, { start_ms: 8000, end_ms: 14000, sign: 1 }], channels: ch, notes: [] }, frames: R.newFrames(), runs: [] });
    tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
    app.player.timeMs = 9000;
    // the turntable shot: off by default, a choice turns it on (explicit auto too), Default brings it back
    assert.deepEqual([tr.camState(1).from, tr.camState(1).cam.mode], ['tag', 'off']);
    tr.setSignalCam({ mode: 'full' });   // the row's shot: shot B is under the playhead
    assert.deepEqual([tr.camState(1, run.id).from, tr.camState(1, run.id).cam.mode], ['adjust', 'full']);
    tr.setSignalCam({ mode: 'auto' });
    assert.deepEqual([tr.camState(1, run.id).from, tr.camState(1, run.id).cam.mode], ['adjust', 'auto'], 'a chosen auto is kept (it used to fall back to the tag)');
    tr.setSignalCam(null);
    assert.equal(tr.camState(1, run.id).from, 'tag');
  } finally { await server.close(); }
});
