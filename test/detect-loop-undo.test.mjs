// Detect scenes and the loop search after it are one undo step (history group). The loop finds reach the fix log like any other
// edit, and the loop results the search writes on the shots (patchScene, outside history) survive an undo and redo of Detect.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { History } from '../src/app/history.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

test('history: a later part folded into a group step reaches onRecord', () => {
  const state = { a: 1, b: 1 }, seen = [];
  const h = new History({ read: () => ({ ...state }), write: (p, v) => { state[p] = v; }, onRecord: (label) => seen.push(label) });
  const run = (label, fn, opts) => h.transact(label, fn, opts);
  run('Detect scenes', () => { state.a = 2; }, { group: 'g' });
  run('Loop found by the loop search', () => { state.b = 2; }, { group: 'g' });
  assert.equal(h.entries.length, 1, 'one undo step');
  assert.deepEqual(seen, ['Detect scenes', 'Loop found by the loop search']);
});

const DUR = 10000;
const det = [{ start_ms: 0, end_ms: 4000, kind: null, transition: { in: null, out: 'cut' } }, { start_ms: 4000, end_ms: DUR, kind: null, transition: { in: 'cut', out: null } }];
const LOOP = { kind: 'exact', period_ms: 1200, confidence: 0.93, cycles: 3 };
test('store: undo and redo of Detect keep the loop search results on the shots and its loops, and the finds are in the fix log', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media: { path: 'C:/v/loop.mp4', name: 'loop.mp4', durationMs: DUR, fps: 30 }, axes: { stroke: [] }, activeAxis: 'stroke', fx: [], loops: [], ghosts: [] }, keys: false });
  app.toast = () => {};
  const rec = [], r0 = app.fixes.record.bind(app.fixes);
  app.fixes.record = (label, p) => { rec.push(label); return r0(label, p); };
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media.path);
  tr.loopParams = [{ key: 'loop_min_confidence' }];
  tr.job = async (kind) => (kind === 'scenes' ? { result: { scenes: det } } : kind === 'loop' ? { result: LOOP } : { error: 'no' });
  let search;
  const s0 = tr.searchLoops.bind(tr);
  tr.searchLoops = (g) => (search = s0(g));
  await tr.detectScenes();
  await search;
  const shots = app.doc.shots.map((s) => [s.start_ms, s.end_ms, !!s.loop]), loops = app.doc.loops.length;
  assert.ok(shots.some((s) => s[2]), 'the search wrote its result on a shot');
  assert.ok(loops > 0, 'and found a loop');
  assert.ok(rec.includes('Loop found by the loop search'), `fix log: ${JSON.stringify(rec)}`);
  app.undo();
  assert.equal(app.doc.shots.length, 1);
  assert.equal(app.doc.loops.length, 0, 'the loop finds go with Detect');
  app.redo();
  assert.deepEqual(app.doc.shots.map((s) => [s.start_ms, s.end_ms, !!s.loop]), shots, 'redo brings the loop results back');
  assert.equal(app.doc.loops.length, loops);
});

test('paw-66e1: a cut Detect finds inside an automatic loop splits it, in the same undo step; his own loop stays', async () => {
  const auto = { id: 'a', t0: 2000, t1: 2500, auto: { key: '3:0', t0: 2000, t1: 2500, end: 6000, n: 8 } }, his = { id: 'h', t0: 3800, t1: 4300 };
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media: { path: 'C:/v/loop.mp4', name: 'loop.mp4', durationMs: DUR, fps: 30 }, axes: { stroke: [] }, activeAxis: 'stroke', fx: [], loops: [auto, his], ghosts: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media.path);
  const was = JSON.stringify(app.doc.loops), of = () => app.doc.loops.filter((l) => l.auto).map((l) => [l.t0, l.auto.end, l.auto.n]);
  await tr.detectScenes({ owner: 'test', result: { scenes: det } });
  assert.deepEqual(app.doc.shots.map((s) => s.start_ms), [0, 4000]);
  assert.deepEqual(of(), [[2000, 4000, 4], [4000, 6000, 4]]);
  assert.deepEqual(app.doc.loops.find((l) => l.id === 'h'), his);
  app.undo();
  assert.deepEqual([app.doc.shots.length, JSON.stringify(app.doc.loops)], [1, was], 'one undo step');
});
