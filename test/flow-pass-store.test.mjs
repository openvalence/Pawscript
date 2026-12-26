// paw-s9kq: the Flow pass on the real tracking store (mock app, the sidecar stubbed): Flow field over the whole video, once,
// the panel's tracker untouched; another tracker's run keeps its shot; an earlier pass is replaced; the hatches follow what
// plays (a Bake or another run over a stretch clears its hatch). Loaded through vite's SSR transform as test/fusion-runs.test.mjs.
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

const DUR = 30000;
const SHOTS = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 }];
const GRID = { id: 'tapnext_points', name: 'TAPNext++', roi: 'box_or_points', params: [] };
const FLOW = { id: 'flow_field', name: 'Flow field', roi: 'none', params: [] };
// the flow run's scene confidence per shot: shot 1 0.05 (red), shot 2 0.2 (orange), shot 3 0.8 (fine)
const confAt = (t) => (t < 10000 ? 0.05 : t < 20000 ? 0.2 : 0.8);
const strokes = (a, b) => { const out = []; for (let t = a + 100, up = false; t < b; t += 400, up = !up) out.push({ at: t, pos: up ? 90 : 10 }); return out; };

function open() {
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: DUR, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], shots: SHOTS.map((s) => ({ ...s })), media }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(media.path);
  tr.trackers = [GRID, FLOW];
  tr.trackerId = 'tapnext_points';   // the pick in the Tracker panel
  const jobs = [];
  tr.job = async (label, req) => {
    jobs.push(req);
    if (label !== 'track') return { canceled: true };
    const a = req.start_ms, b = req.end_ms, ts = []; for (let t = a; t < b; t += 100) ts.push(t);
    return { result: { samples: ts.map((t) => [t, 0.5]), points: strokes(a, b), scenes: SHOTS.filter((s) => s.end_ms > a && s.start_ms < b).map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [],
      ...(req.tracker === 'flow_field' ? { confidence: ts.map((t) => [t, confAt(t)]) } : {}) } };
  };
  return { app, tr, jobs };
}
const playing = (tr) => tr.runRanges.map((r) => [tr.run(r.run)?.tracker, r.t0, r.t1]).sort((p, q) => p[1] - q[1]);
const hatches = (tr) => tr.lowConf.map((h) => [h.t0, h.t1, h.level]);

test('Flow pass: the whole video with Flow field, the pick unchanged, hatches where its confidence is low', async () => {
  const { tr, jobs } = open();
  const run = await tr.flowPass();
  assert.ok(run, 'a run came back');
  assert.equal(jobs.at(-1).tracker, 'flow_field');
  assert.deepEqual([jobs.at(-1).start_ms, jobs.at(-1).end_ms], [0, DUR], 'the whole video');
  assert.equal(tr.trackerId, 'tapnext_points', 'the Tracker panel\'s pick stays');
  assert.deepEqual(playing(tr), [['flow_field', 0, DUR]]);
  assert.deepEqual(hatches(tr), [[0, 10000, 'low'], [10000, 20000, 'doubt']]);
});

test('Flow pass after a grid run: the grid shot keeps its run, no hatch on it; a second pass replaces the first', async () => {
  const { tr } = open();
  const g = (await tr.runTrack(GRID, { start: 0, end: 10000 }, {}, null, [], { check: false, take: true })).run;
  const f1 = await tr.flowPass();
  assert.deepEqual(playing(tr), [['tapnext_points', 0, 10000], ['flow_field', 10000, DUR]]);
  assert.deepEqual(hatches(tr), [[10000, 20000, 'doubt']], 'the grid shot plays the grid run: not hatched');
  const f2 = await tr.flowPass();
  assert.deepEqual(playing(tr), [['tapnext_points', 0, 10000], ['flow_field', 10000, DUR]]);
  assert.equal(tr.runRanges.find((r) => r.t0 === 10000).run, f2.id, 'the new pass plays');
  assert.equal(tr.run(f1.id), null, 'the earlier pass, left with no range, is gone');
  assert.ok(tr.run(g.id), 'the grid run stays');
});

// paw-p07s (a repro: a second flow pass with the points 40 ms later took the stroke from 75 to 141 points): the second pass
// replaces the first everywhere, as one undo step, and the stroke is the new run's points alone (a single pass with these
// off-grid synthetic points composes to 141 on its own: the count is the run's, not two runs')
test('paw-p07s: a second flow pass with shifted points: one run plays, the stroke is not doubled, undo brings the first back', async () => {
  const { app, tr } = open();
  const f1 = await tr.flowPass();
  const job = tr.job;
  tr.job = async (label, req) => { const r = await job(label, req); if (r.result) r.result.points = r.result.points.map((p) => ({ ...p, at: p.at + 40 })); return r; };
  const f2 = await tr.flowPass();
  assert.deepEqual(tr.runRanges.map((r) => [r.run, r.t0, r.t1]), [[f2.id, 0, DUR]], 'the new pass alone plays');
  assert.deepEqual(tr.liveOf('stroke').script.map((p) => p.at), Array.from(tr.run(f2.id).points.at), 'the stroke: the new pass\'s points, none of the first');
  assert.equal(tr.run(f1.id), null, 'the first pass is out of the list');
  app.undo(); tr.syncShelf();
  assert.deepEqual(tr.runRanges.map((r) => [r.run, r.t0, r.t1]), [[f1.id, 0, DUR]], 'undo: the first pass plays again');
});

test('a hatch clears when its stretch is baked or tracked with another run', async () => {
  const { tr } = open();
  await tr.flowPass();
  assert.equal(hatches(tr).length, 2);
  tr.bake({ shots: [1] });   // the orange shot made permanent (an edit bakes the piece it touches the same way)
  assert.deepEqual(hatches(tr), [[0, 10000, 'low']]);
  await tr.runTrack(GRID, { start: 0, end: 10000 }, {}, null, [], { check: false, take: true });
  assert.deepEqual(hatches(tr), [], 'the red shot plays the grid run now');
});

test('a baked shot keeps its points: the pass does not take it', async () => {
  const { app, tr } = open();
  app.doc.axes = { ...app.doc.axes, stroke: strokes(20000, 30000) };   // shot 3 scripted by hand
  await tr.flowPass();
  assert.deepEqual(playing(tr), [['flow_field', 0, 20000]], 'not over the hand-scripted shot');
  assert.equal(tr.bakeState(2).state, 'baked');
});
