// paw-im5l: the owner pressed F eight times on a Smart stroke scene (a fused link, fuse depth from the shaft, the scene sign -1)
// and the script never changed, while the toast said "Flipped". A reading that leads fusion (lib/depth-seat.js: the shaft's
// mask measure, size, bulge, a tongue) was oriented by the owner's flips too: it turned the fused signal over to agree with the
// flipped reading, and the points step flipped it back. A flip is the exact mirror (paw-s80k) with a lead engaged as well.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { channelPatch } from '../src/lib/runs-channel.js';
import { channelOf, makeRun } from '../src/lib/runs.js';
import { T, N, stroke, wander, runOf, ASPECT } from './fusion-synth.mjs';
import { mirrorDiff } from './mirror-synth.mjs';

/** The owner's shape: one run scene, sign -1, fusing bodies, a mask-measured shaft (from: 'mask') seen most of the time. */
function leadRun() {
  const truth = Array.from({ length: N }, (_, i) => 0.5 + 0.5 * stroke(i)), amp = wander(6, 2500).map((x) => 1 + 0.45 * x), drift = wander(10, 3000);
  const body = (i) => amp[i] * stroke(Math.max(0, i - 4)) + 0.35 * drift[i];
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.5 - 0.02 * body(i)] }, c2_hips: { at: (i) => [0.55, 0.45 + 0.03 * body(i)] }, c2_torso: { at: (i) => [0.62, 0.32 + 0.025 * body(i)] } });
  const hid = (ms) => ms >= 5000 && ms < 8000;
  const len = T.map((ms, i) => [ms, hid(ms) ? null : truth[i]]);
  run.channels.sem_c2_penis_len = channelOf(len);
  run.channels.sem_c2_penis_in = channelOf(len.map(([ms, v]) => [ms, v == null ? null : 1 - v]));
  run.channels.sem_c2_penis_in_conf = channelOf(T.map((ms) => [ms, hid(ms) ? 0 : 0.95]));
  run.scenes = [{ start_ms: 0, end_ms: run.range.end, sign: -1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'seen', l_full_w: 8 } } }];
  return { ...run, id: 'run6', channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } };
}
const DERIVE = { smart: true, fuse: { depth: 'shaft' }, match: true };
const pts = (p) => Array.from(p.points0.at, (at, k) => ({ at, pos: p.points0.pos[k], why: 'turn' }));

test('F on a scene a shaft reading leads: the exact mirror of the points (they did not change)', () => {
  const R = leadRun(), comp = (r, ctx = {}) => channelPatch(r, 'fused', {}, [], { aspect: ASPECT, derives: [DERIVE], ...ctx });
  const a = comp(R), b = comp({ ...R, flips: [0] }), s = comp(R, { flips: [[0, R.range.end]] });
  assert.ok(a.channels.fused.info[0].lead?.share > 0.5, 'the shaft leads fusion here (the case is shaped like the owner\'s)');
  assert.ok(a.points0.at.length >= 20, 'points');
  for (const [how, p] of [['F', b], ['a stretch over the whole scene', s]]) {
    const d = mirrorDiff(pts(p), pts(a));
    assert.deepEqual({ t: d.t, d: d.d }, { t: 0, d: 0 }, `${how}: the same times, every depth 100 - pos (max off ${d.dMax})`);
  }
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T2, SO;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T2 = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  SO = await server.ssrLoadModule('/src/lib/script-of.js');
});
after(() => server?.close());

test('the store: F at the playhead flips run.flips, run.points and the played script', async () => {
  const end = T[N - 1] + 1, media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: end, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], media, shots: [{ start_ms: 0, end_ms: end, derives: { run6: DERIVE } }],
    runRanges: [{ id: 'a', run: 'run6', t0: 0, t1: end, layer: 0 }] }, keys: false });
  const toasts = []; app.toast = (m) => toasts.push(m);
  const tr = T2.trackingFor(app);
  const L = leadRun(), r0 = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end }, roi: null, frames: null, runs: [],
    result: { samples: [], points: [{ at: 0, pos: 50 }], scenes: L.scenes, channels: {} } });
  const run = { ...r0, id: 'run6', channels: L.channels, scenes: L.scenes, channel: 'fused' };
  tr.links = [{ t0: 0, t1: end, run: 'run6', channel: 'fused' }];
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)];
  tr.applyRunPatch(run, { flips: [] });   // composed as the document says (Smart stroke, depth from the shaft)
  const before = tr.run('run6'), played = () => SO.scriptOf(app).map((q) => [q.at, q.pos]);
  const p0 = played();
  assert.ok(before.points.at.length >= 20 && p0.length >= 20, 'the run plays');
  await app.player.seek(9000);
  assert.equal(tr.flipAtPlayhead(), true);
  assert.match(toasts.at(-1), /Flipped shot 1/);
  const flipped = tr.run('run6'), p1 = played();
  assert.deepEqual(flipped.flips, [0]);
  const d = mirrorDiff(pts({ points0: flipped.points }), pts({ points0: before.points }));
  assert.deepEqual({ t: d.t, d: d.d }, { t: 0, d: 0 }, `run.points: the exact mirror (max off ${d.dMax})`);
  assert.notDeepEqual(p1, p0, 'the played script changed');
  tr.destroy?.();
});
