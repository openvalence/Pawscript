// A run that barely moved (tracking/motion.js lowMotion: under 3 px) is not stretched to full range: the sidecar normalizes
// each scene to 0..100, so 1.5 px of jitter played 5..99 (owner project, Dec 18: run #23, "almost no motion: do not trust it").
// Its script points keep the size of the motion it really saw; a run that moved plays as it did.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { lowMotion } from '../src/features/tracking/motion.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const ts = Array.from({ length: 300 }, (_, i) => Math.round((i * 1000) / 30));
const points = Array.from({ length: 20 }, (_, i) => ({ at: 250 + i * 500, pos: i % 2 ? 99 : 5 }));
/** A run whose tracked thing swings `px` frame px (raw_px p5..p95), its sidecar points 5..99 either way. */
function runOf(px) {
  const raw = ts.map((t, i) => [t, (px / 2) * Math.sin(i / 3)]);
  const run = makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 10000 }, roi: null,
    result: { samples: ts.map((t) => [t, 0.5]), points, scenes: [{ start_ms: 0, end_ms: 10000, sign: 1 }], channels: { raw_px: raw }, notes: [] }, frames: newFrames(), runs: [] });
  run.lowMotion = lowMotion(run, { width: 640, height: 360 });
  return run;
}
const span = (s) => { const v = s.map((p) => p.pos); return Math.max(...v) - Math.min(...v); };

test('a run with almost no motion plays a small swing, not 0..100; a moving run plays as tracked', () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  const still = runOf(1.5), moving = runOf(20);
  assert.ok(still.lowMotion.low && !moving.lowMotion.low, 'the verdicts');
  const g = tr.ghostOf(still), h = tr.ghostOf(moving);
  assert.ok(span(g.script) < 30, `1.5 px plays a small swing (${span(g.script)})`);
  assert.ok(span(g.script) > 0, 'it still moves with what it saw');
  const mid = (s) => (Math.max(...s.map((p) => p.pos)) + Math.min(...s.map((p) => p.pos))) / 2;
  assert.ok(Math.abs(mid(g.script) - 52) <= 1, 'about the middle it played at');
  assert.deepEqual(h.script.map((p) => p.pos), points.map((p) => p.pos), 'a run that moved: its points as they are');
  assert.equal(g.script.length, points.length, 'no point dropped');
});

/** A grid of 40 points on 640x360, `n` of them on what moves (moving group 1) by px, the others still but for a little noise. */
const grid = (px, n) => ts.map((_, i) => ({ pts: Array.from({ length: 40 }, (_, j) => [0.02 * j, 0.5 + (j < n ? (px / 2) * Math.sin(i / 3) : 0.1 * Math.sin(i * (j + 1))) / 360, 1, j < n ? 1 : 0]) }));
const many = (...shots) => {
  const len = 10000, t = shots.flatMap((_, k) => ts.map((x) => x + k * len)), sc = shots.map((_, k) => ({ start_ms: k * len, end_ms: (k + 1) * len, sign: 1 }));
  const raw = shots.flatMap(([px, n], k) => ts.map((x, i) => [x + k * len, (px * n / 40 / 2) * Math.sin(i / 3) + 0.25 * Math.sin(i * 7)]));   // the average of every point
  const run = makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: len * shots.length }, roi: null,
    result: { samples: t.map((x) => [x, 0.5]), points: shots.flatMap((_, k) => points.map((p) => ({ at: p.at + k * len, pos: p.pos }))), scenes: sc, channels: { raw_px: raw }, notes: [] },
    frames: { t, v: t.map(() => 0.5), ov: shots.flatMap(([px, n]) => grid(px, n)) }, runs: [] });
  run.lowMotion = lowMotion(run, { width: 640, height: 360 });
  return run;
};
const part = (s, k) => s.filter((p) => p.at >= k * 10000 && p.at < (k + 1) * 10000);

test('real strokes of a few grid points keep their size: the points that move are measured, not the average of the frame', () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  const run = many([20, 2]);   // the average moves 1 px
  assert.equal(run.lowMotion.low, false, JSON.stringify(run.lowMotion));
  assert.deepEqual(tr.ghostOf(run).script.map((p) => p.pos), points.map((p) => p.pos));
});

test('a still shot in a run whose other shots move plays still, and Autorange does not stretch its noise either', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  const run = many([40, 20], [0, 0], [6, 2]), s = tr.ghostOf(run).script;
  assert.equal(run.lowMotion.low, false);
  assert.ok(span(part(s, 1)) <= 3, `the still shot: ${span(part(s, 1))}`);
  assert.deepEqual([span(part(s, 0)), span(part(s, 2))], [94, 94], 'the others, a small real motion too, as tracked');
  const { finalScript } = await import('../src/lib/finish.js'), { quietAt } = await import('../src/features/tracking/motion.js');
  const doc = { axes: { stroke: s }, fx: [], finish: { autorange: true }, timeline: { shots: run.scenes, marks: [], fx: [], detail: { spans: [] }, signal: { spans: [] }, dur: 30000 } };
  const quiet = Object.fromEntries([0, 1, 2].map((k) => [k, quietAt(run.lowMotion, k * 10000 + 5000)]));
  const mid = (out, k) => span(part(out, k).filter((p) => p.at % 10000 > 1500 && p.at % 10000 < 8500));   // away from the joins at the cuts
  assert.ok(mid(finalScript({ ...doc, axes: { stroke: s.map((p) => ({ ...p })) } }, 'stroke', {}), 1) > 30, 'precondition: Autorange alone stretches it');
  const out = finalScript(doc, 'stroke', { quiet, shaftsId: 1 });
  assert.ok(span(part(out, 1)) <= 4, `still under Autorange, to its cuts: ${span(part(out, 1))}`);
  assert.ok(mid(out, 2) > 30, 'the small real motion is ranged as ever');
});
