// paw-v5mu: a run rebuilt from its ghost (no .pawruns) composes points0 without the document's derives (Detail, Smart
// stroke, ...); the stitch on a timeline change must never write those derive-less points over the ghost's saved script.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';
import { projectDoc, appDocFrom } from '../src/app/project-logic.js';
import { parse, serialize } from '../src/lib/io/index.js';

const root = fileURLToPath(new URL('..', import.meta.url)), PROJ = 'C:/videos/sample.pawproj';
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }];
function open(ghosts, shots = SHOTS) {
  const doc = { ...M.sampleDoc(), project: { path: PROJ }, shots };
  if (ghosts) doc.ghosts = ghosts;
  const app = M.createMockApp({ backend: M.mockBackend(), doc, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  return { app, tr };
}
const TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
const sig = (t) => Math.sin((2 * Math.PI * t) / 900) + 0.15 * Math.sin((2 * Math.PI * t) / 170);   // small wiggles: Detail keeps them
const script = (a, id) => a.tr.ghost(id).script.map((p) => `${p.at}:${p.pos}`);

test('a ghost-rebuilt run keeps its saved script when the stitch runs', async () => {
  const a = open();
  await a.tr.runsLoad;
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: TS.map((t) => [t, sig(t)]) } } });
  a.tr.runs = [...a.tr.runs, run];
  a.app.doc.ghosts = [...a.app.doc.ghosts, a.tr.ghostOf(run)];
  a.tr.select(run.id);
  a.tr.setChannel(run.id, 'sig');   // composed with the document's derives (Detail by default); the ghost keeps source.keep
  const saved = script(a, 'run6');
  assert.ok(a.tr.ghost('run6').source?.keep);
  assert.equal(a.tr.restitch(), 0, 'a live run: nothing to restitch');
  const d = a.app.doc, back = appDocFrom(parse(serialize(projectDoc({ media: d.media, axes: d.axes, shots: d.shots, ghosts: d.ghosts, project: d.project }), { ghostScripts: true })), { path: PROJ });
  const c = open(back.ghosts, back.shots);   // no .pawruns: rebuilt from its ghost
  await c.tr.runsLoad;
  const r = c.tr.run('run6');
  assert.equal(r?.restored, true);
  assert.ok(r.lane, 'it has a lane');
  assert.deepEqual(script(c, 'run6'), saved);
  const h0 = c.app.history.index;
  c.tr.restitch();
  assert.deepEqual(script(c, 'run6'), saved, 'the saved script stays');
  assert.equal(c.app.history.index, h0);
});

// paw-ezwp: a run rebuilt from its ghost says why its points are there (the Detail's holds / midpoints: the lane and the Detail
// chip read run.whys) as the run did before it was saved, not only after the next flip recomposes it
test('a ghost-rebuilt run has its whys at once', async () => {
  const a = open();
  await a.tr.runsLoad;
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: TS.map((t) => [t, sig(t)]) } } });
  a.tr.runs = [...a.tr.runs, run];
  a.app.doc.ghosts = [...a.app.doc.ghosts, a.tr.ghostOf(run)];
  a.tr.select(run.id);
  a.tr.setChannel(run.id, 'sig');
  const w0 = a.tr.run('run6').whys;
  assert.ok(w0?.why.includes('hold') || w0?.why.includes('mid'), 'the live run is dressed');
  const d = a.app.doc, back = appDocFrom(parse(serialize(projectDoc({ media: d.media, axes: d.axes, shots: d.shots, ghosts: d.ghosts, project: d.project }), { ghostScripts: true })), { path: PROJ });
  const c = open(back.ghosts, back.shots);
  await c.tr.runsLoad;
  const r = c.tr.run('run6');
  assert.equal(r?.restored, true);
  assert.deepEqual([r.whys?.at, r.whys?.why], [w0.at, w0.why], 'the same whys as before it was saved (the kept channels are rounded: a speed cap flag may differ)');
  assert.deepEqual(script(c, 'run6'), script(a, 'run6'), 'its saved script plays');
});

// paw-b9m: a shot's own signal source (derive.source) and a range's (doc.signal) are kept on the ghost with the run's channel
// and its links', so a run rebuilt from its ghost plays them, not the link channel
test('a ghost-rebuilt run keeps the channels its shots pick as their source', async () => {
  const a = open();
  await a.tr.runsLoad;
  const other = (t) => Math.sin((2 * Math.PI * t) / 600), third = (t) => Math.cos((2 * Math.PI * t) / 700);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS,
      channels: { sig: TS.map((t) => [t, sig(t)]), other: TS.map((t) => [t, other(t)]), third: TS.map((t) => [t, third(t)]), unused: TS.map((t) => [t, 0]) } } });
  a.tr.runs = [...a.tr.runs, run];
  a.app.doc.ghosts = [...a.app.doc.ghosts, a.tr.ghostOf(run)];
  a.tr.select(run.id);
  a.tr.setChannel(run.id, 'sig');
  a.tr.setDerive(1, { source: 'other' });
  a.tr.setChannel(run.id, 'sig');   // composed again (no effects here)
  assert.deepEqual(Object.keys(a.tr.ghost('run6').source.keep.channels).sort(), ['other', 'sig']);
  const d = a.app.doc, back = appDocFrom(parse(serialize(projectDoc({ media: d.media, axes: d.axes, shots: d.shots, ghosts: d.ghosts, project: d.project }), { ghostScripts: true })), { path: PROJ });
  const c = open(back.ghosts, back.shots);
  await c.tr.runsLoad;
  assert.equal(c.tr.run('run6').sceneChannels[1], 'other', 'shot 2 plays its own source');
});
