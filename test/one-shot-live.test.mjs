// A project starts as one whole shot; Detect over it keeps the work on it; Live action (owner 2026-11-22: "long cuts no tripod
// either static, handheld or pov so I don't have to wait 10 mins for the detect") skips the animation-only searches, picks a
// camera kind that reaches its consumers, and merges a falsely cut project back to one shot.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { base } from './timeline-fixtures.mjs';
import { parse, serialize } from '../src/lib/io/index.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { shotCamera } from '../src/features/timeline/shotlist.js';
import * as SL from '../src/features/timeline/shotlist.js';
import { actionRuns, shotActIds, shotView } from '../src/features/timeline/read.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, C, S, P, LA, A, RD, RC, PR, RP, RS;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  [M, T, C, S, P, LA, A, RD, RC, PR, RP, RS] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/commands.js',
    '/src/features/timeline/shots.js', '/src/app/project-logic.js', '/src/features/tracking/live-action.js', '/src/features/timeline/acts.js', '/src/lib/rederive.js',
    '/src/lib/runs-channel.js', '/src/lib/protocol.js', '/src/features/timeline/repeats.svelte.js', '/src/lib/runs.js'].map(L));
  C = C.default;
});
after(() => server?.close());

const DUR = 10000;
const doc = (extra = {}) => ({ ...M.sampleDoc(), media: { path: 'C:/v/live.mp4', name: 'live.mp4', durationMs: DUR, fps: 30 }, axes: { stroke: [] }, activeAxis: 'stroke', fx: [], plan: [], loops: [], ghosts: [], ...extra });
function mk(extra, backend = M.mockBackend()) {
  const app = M.createMockApp({ doc: doc(extra), keys: false, backend });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media?.path || null);   // the store's media effect (no effect flush in this harness)
  return { app, tr };
}
const when = (app, id) => C.find((c) => c.id === id).when(app);
const det = [{ start_ms: 0, end_ms: 4000, kind: null, transition: { in: null, out: 'cut' }, camera: [{ t0: 0, t1: 4000, kind: 'static' }] },
  { start_ms: 4000, end_ms: 7000, kind: null, transition: { in: 'cut', out: null }, camera: [{ t0: 4000, t1: 7000, kind: 'pan' }] },
  { start_ms: 7000, end_ms: DUR, kind: null, transition: { in: null, out: null }, camera: [{ t0: 7000, t1: DUR, kind: 'static' }], join: true, split: 'camera' }];

test('a video opens as one whole shot: the guarded commands work, it saves, a project saved with none gets it, one with shots keeps them', () => {
  const { app } = mk();
  assert.deepEqual(app.doc.shots, [S.wholeShot(DUR)]);
  assert.deepEqual(app.doc.shots[0], { start_ms: 0, end_ms: DUR, kind: null, transition: { in: null, out: null } }, 'the shape Detect gives a video with no cut');
  assert.equal(app._history.entries.length, 0, 'no undo step');
  assert.equal(when(app, 'track.rangeToScene'), true);
  assert.equal(P.projectDoc(app.doc).extra.shots.length, 1);
  const rt = (d) => P.appDocFrom(parse(serialize(P.projectDoc(d))));   // a v5 file by its own version: through the file
  const restored = rt({ ...doc(), shots: [] });
  app.load(restored);
  assert.equal(app.doc.shots.length, 1);
  const two = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: DUR }];
  app.load(rt({ ...doc(), shots: two }));
  assert.deepEqual(app.doc.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 5000], [5000, DUR]]);
  app.load({ axes: { stroke: [] } });
  assert.deepEqual(app.doc.shots, [], 'no video: no shot');
});

test('Detect over the untouched shot = Detect on nothing (today); over hand cuts and work: the cuts stay, the work stays', () => {
  const clean = SL.shotsFromSaved(det);
  const signed = clean.map((s, k) => (k ? { ...s, cutAuto: s.start_ms } : s));   // Detect's cuts carry its signature (QA walk 2026-12-13)
  assert.deepEqual(S.applyDetected([S.wholeShot(DUR)], clean), signed);
  assert.deepEqual(S.applyDetected([], clean), signed);
  const old = [{ start_ms: 0, end_ms: 2000, cutaway: 'timing', tags: ['internal'] }, { start_ms: 2000, end_ms: DUR, describe: { tags: [] }, loop: { kind: 'exact' } }];
  const out = S.applyDetected(old, clean);
  assert.deepEqual(out.map((s) => [s.start_ms, s.end_ms]), [[0, 2000], [2000, 4000], [4000, DUR]], 'the hand cut at 2 s stays; the camera move at 7 s is no cut');
  assert.deepEqual([out[0].cutaway, out[0].tags], ['timing', ['internal']]);
  assert.ok(out.slice(1).every((s) => s.describe), 'the describe of the split shot on every piece');
  assert.ok(out.slice(1).every((s) => !s.loop), 'a loop result of a shot that was split goes');
  assert.deepEqual(out[2].camera, [{ t0: 4000, t1: 7000, kind: 'pan' }, { t0: 7000, t1: DUR, kind: 'static' }], 'the joined take keeps both camera pieces');
});

test('store: Detect on a one-shot project keeps the painted groups (by frame), the marks, the runs and links', async () => {
  const g1 = { name: 'c1_hips', t_ms: 1000 }, g2 = { name: 'c2_penis', t_ms: 8000 };
  const { app, tr } = mk({ ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: [{ at: 0, pos: 0 }, { at: 9000, pos: 100 }], source: { kind: 'tracker' } }] });
  app.doc.shots = [{ ...app.doc.shots[0], groups: [g1, g2] }];
  tr.links = [{ t0: 0, t1: DUR, run: 'run1', channel: 'primary' }];
  const out = await tr.detectScenes({ owner: 'test', result: { scenes: det } });
  assert.equal(out.error, undefined);
  const L = app.doc.shots;
  // Task 2.4: Detect writes its hard cuts only: the camera move at 7 s is no cut (shotlist.js joinCameraSplits)
  assert.deepEqual(app.doc.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 4000], [4000, DUR]], 'Detect cuts at the detected hard cuts');
  assert.deepEqual(out.scenes.map((s) => [s.start_ms, s.end_ms]), [[0, 4000], [4000, 7000], [7000, DUR]], 'it returns the detected list');
  assert.deepEqual(L.map((s) => (s.groups || []).map((g) => g.name)), [['c1_hips'], ['c2_penis']], 'each shot keeps the groups drawn in it');
  assert.ok(L.every((s) => RS.runForScene(s, tr.links, tr.ghosts) === 'run1'), 'the whole-video link covers every piece');
  app.undo();
  assert.equal(app.doc.shots.length, 1, 'one undo step');
  // an action marked over the whole video: it stays as it was, the pieces are one action run under it with its tags
  app.doc.marks = [base('AN1', 0, { path: pathOfAct('AN1') })];
  const marks = app.doc.marks;
  await tr.detectScenes({ owner: 'test', result: { scenes: det } });
  assert.equal(app.doc.shots.length, 2);
  assert.equal(app.doc.marks, marks, 'the marks are untouched');
  assert.ok(app.doc.shots.every((_, i) => shotActIds(app.doc.timeline, i).includes('anal') && shotActIds(app.doc.timeline, i).includes('penetration')));
  assert.deepEqual(actionRuns(app.doc.timeline), [[0, 1]], 'one action run: a hard cut inside it');
  assert.deepEqual(app.doc.shots.map((s) => s.groups), [[g1], [g2]], 'each shot of the run shows its own groups (Task 5.7)');
});

test('live action: on with handheld, undoable; the camera kind is on every shot (handheld: Moving) and reaches its consumers', () => {
  const { app } = mk();
  LA.setLive(app, true);
  assert.deepEqual(app.doc.liveAction, { camera: 'handheld' });
  assert.deepEqual([app.doc.shots[0].type, shotCamera(app.doc.shots[0])], ['moving', 'move']);
  const run = { channels: { proj: { t: [0], v: [0] }, proj_cam: { t: [0], v: [0] } } };
  assert.equal(RC.cameraDefault('move', run, 0, DUR), 'proj_cam', 'handheld: camera removed');
  LA.setCamera(app, 'pov');
  assert.equal(app.doc.shots[0].type, 'povTop');
  assert.equal(RD.camTagDefault(app.doc.shots[0]).cam.mode, 'off', 'POV: no camera removal');
  assert.equal(RC.cameraDefault('pov', run, 0, DUR), 'proj');
  LA.setCamera(app, 'static');
  assert.deepEqual(LA.liveTrackParams(LA.liveOf(app), [{ key: 'pipe_cam_detrend' }, { key: 'held_retime' }, { key: 'flow_way_up' }]), { pipe_cam_detrend: false, held_retime: 'off', flow_way_up: false });
  app.undo(); app.undo();
  assert.equal(shotCamera(app.doc.shots[0]), 'move');
  LA.setLive(app, false);
  assert.equal(app.doc.liveAction, null);
  assert.equal(shotCamera(app.doc.shots[0]), null, 'off: the hand-set camera goes');
  assert.equal(app.doc.shots[0].type, undefined);
  const saved = P.projectDoc({ ...app.doc, liveAction: { camera: 'pov' } });
  assert.deepEqual(P.appDocFrom(saved).liveAction, { camera: 'pov' });
  assert.equal(P.appDocFrom(P.projectDoc(app.doc)).liveAction, null);
});

test('live action skips the animation-only searches: repeats pass, loop search, held / loop fold in a track, the sidecar cut detector', async () => {
  let asked = 0;
  const be = { ...M.mockBackend(), frameRepeats: () => { asked++; return { promise: new Promise(() => {}), cancel() {} }; } };
  const { app, tr } = mk({ liveAction: { camera: 'handheld' } }, be);
  RP.loadRepeats(app);
  assert.equal(asked, 0, 'no repeated-frames pass');
  let req = null, searched = 0;
  tr.sceneParams = [{ key: 'cut_live' }, { key: 'cut_repeat' }];
  tr.sceneVals = { cut_repeat: true };
  tr.listed = true;
  tr.job = async (kind, r) => { req = r; return { result: { scenes: [{ start_ms: 0, end_ms: DUR, kind: null, transition: { in: null, out: null }, camera: [] }] } }; };
  tr.searchLoops = () => { searched++; };
  assert.equal((await tr.detectScenes()).error, undefined);
  assert.deepEqual([req.params.cut_live, req.params.cut_repeat], [true, true], 'whole-picture cuts only');
  assert.equal(searched, 0, 'no loop search after Detect');
  const t = { params: ['held_retime', 'held_input', 'loop_fold', 'pipe_cadence_fill', 'pipe_cam_detrend'].map((key) => ({ key })) };
  const p = tr.withAxis(t, {});
  assert.deepEqual([p.held_retime, p.held_input, p.loop_fold, p.pipe_cadence_fill, p.pipe_cam_detrend], ['off', 'off', 'off', false, undefined]);
  assert.deepEqual(PR.trackCuts('hand', app.doc.shots, 0, DUR), [], 'a track takes the document\'s cuts only');
  // animation: the same project off, the pass runs and the params stay the tracker's
  LA.setLive(app, false);
  RP.loadRepeats(app);
  assert.equal(asked, 1);
  assert.equal(tr.withAxis(t, {}).held_retime, undefined);
});

test('Merge to one shot: one undo step; groups and camera of all on their frames, the marks as they were, the first shot\'s facts', () => {
  const { app } = mk({ liveAction: { camera: 'handheld' } });
  // Task 2.4: every cut folded with shotlist.js removeCutAt (the majority vote over shot facts and the longest describe went:
  // the first shot's facts win, as on any merge)
  app.doc.shots = [
    { start_ms: 0, end_ms: 6000, groups: [{ name: 'c1_hips', t_ms: 500 }], describe: { tags: [{ tag: 'a', score: 1 }] }, cutaway: 'timing' },
    { start_ms: 6000, end_ms: 6500, tags: ['internal'], describe: { tags: [{ tag: 'b', score: 1 }] }, loop: { kind: 'exact' } },
    { start_ms: 6500, end_ms: DUR, groups: [{ name: 'c2_penis', t_ms: 9000 }], cutaway: 'timing' },
  ];
  app.doc.marks = [base('AN1', 0, { path: pathOfAct('AN1') })];
  app.doc.finish = { ...app.doc.finish, joins: { at: { 6000: { type: 'hard' } } }, fades: { 'in:6500': { off: true } } };
  const marks = app.doc.marks, n0 = app._history.entries.length;
  assert.equal(LA.mergeOne(app), true);
  assert.deepEqual([app.doc.finish.joins.at, app.doc.finish.fades], [{}, {}], 'paw-v5mu: each cut\'s Join override and fade edit go with it');
  const [s] = app.doc.shots;
  assert.equal(app.doc.shots.length, 1);
  assert.deepEqual([s.start_ms, s.end_ms], [0, DUR]);
  assert.deepEqual(s.groups.map((g) => [g.name, g.t_ms]), [['c1_hips', 500], ['c2_penis', 9000]]);
  assert.deepEqual(s.describe, { tags: [{ tag: 'a', score: 1 }] }, 'the first shot\'s');
  assert.equal(s.cutaway, 'timing', 'the first shot\'s');
  assert.notEqual(shotView(app.doc.timeline, 0), 'internal', 'the second shot\'s X-ray view goes');
  assert.equal(s.type, 'moving', 'live action\'s camera on the one shot');
  assert.equal(s.loop, undefined);
  assert.equal(app.doc.marks, marks);
  assert.equal(app._history.entries.length, n0 + 1);
  assert.equal(LA.mergeOne(app), false, 'one shot already');
});

test('Detect scenes writes doc.shots: hard cuts only; kind, transition and camera kept', async () => {
  const { app, tr } = mk();
  assert.equal((await tr.detectScenes({ owner: 'test', result: { scenes: det } })).error, undefined);
  assert.deepEqual(app.doc.shots.map((s) => [s.start_ms, s.end_ms, s.transition?.in ?? null, s.camera.length]), [[0, 4000, null, 1], [4000, DUR, 'cut', 2]]);
  assert.ok(app.doc.shots.every((s) => !('join' in s) && !('split' in s)), 'no scene facts on a shot');
});

test('Describe lands on the shot and gives an unmarked shot its acts', async () => {
  const { app, tr } = mk();
  const { shotActs } = await import('../src/features/timeline/read.js');
  tr.patchScene(0, { describe: { summary: { acts: ['anal_penetration'] }, tags: [] } });
  assert.deepEqual(app.doc.shots[0].describe, { summary: { acts: ['anal_penetration'] }, tags: [] });
  assert.deepEqual(shotActs(app.doc.timeline, 0), ['anal', 'penetration']);
});
