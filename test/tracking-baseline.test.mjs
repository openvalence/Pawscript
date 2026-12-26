// The level knots' spline (strokes.js), the auto knots a level line is read with, the channel picker and the weak-camera chips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spline } from '../src/lib/strokes.js';
import { autoKnots, pickerChannels, camWeak, camChannel } from '../src/lib/runs-channel.js';

const dt = 1000 / 30;
const drift = (t) => 0.5 * Math.sin((Math.PI * t) / 10000);           // half a wave over a 10 s scene
const strokes = (t) => 0.1 * Math.sin((2 * Math.PI * t) / 1000);      // 1 Hz, small next to the drift
test('spline: through the knots, a smooth level from knots 2 s apart, flat beyond the ends', () => {
  const k = [[0, 0], [1000, 10], [2000, 10], [3000, 0]], f = spline(k);
  for (const [t, v] of k) assert.ok(Math.abs(f(t) - v) < 1e-9);
  assert.equal(f(-500), 0); assert.equal(f(9000), 0);
  const g = spline([0, 2000, 4000, 6000, 8000, 10000].map((t) => [t, drift(t)]));
  for (let t = 1000; t <= 9000; t += 100) assert.ok(Math.abs(g(t) - drift(t)) < 0.02, `carrier at ${t}: ${g(t)} vs ${drift(t)}`);
  assert.equal(spline([[5, 7]])(100), 7);
  assert.ok(Number.isNaN(spline([])(0)));
  assert.ok(Math.abs(spline([[2000, 1], [0, 0]])(1000) - 0.5) < 1e-9, 'unsorted knots');
});

test('autoKnots: midpoints of consecutive extremes follow the drift; one knot per ~2 s, at least 3', () => {
  const x = { i0: 0, dt, v: Float32Array.from({ length: 300 }, (_, k) => drift(k * dt) + strokes(k * dt)) };
  const mid = autoKnots(x, 5000, 'mid');
  assert.equal(mid.length, 6);
  assert.equal(mid[0][0], 5000); assert.equal(mid[5][0], 5000 + Math.round(299 * dt));
  for (const [t, v] of mid) assert.ok(Math.abs(v - drift(t - 5000)) < 0.06, `knot at ${t}: ${v} vs ${drift(t - 5000)}`);
  const top = autoKnots(x, 0, 'top'), bot = autoKnots(x, 0, 'bottom');
  for (let i = 1; i < 5; i++) assert.ok(top[i][1] - bot[i][1] > 0.15 && top[i][1] - bot[i][1] < 0.25, 'envelope ~ 2 x stroke amplitude');
  const short = autoKnots({ i0: 0, dt, v: Float32Array.from({ length: 20 }, (_, k) => k) }, 0);
  assert.equal(short.length, 3, 'a short scene still gets 3 knots (no extremes: window means)');
  assert.deepEqual(autoKnots({ i0: 0, dt, v: new Float32Array(5).fill(NaN) }, 0), []);
});

test('pickerChannels: primary, then the camera / group set in order; else every channel', () => {
  const ch = (names) => ({ channels: Object.fromEntries(names.map((n) => [n, {}])) });
  assert.deepEqual(pickerChannels(ch(['cam_y', 'g2_proj', 'g1_n', 'pair_proj', 'g1_proj', 'cam_x', 'pair_dist'])), ['primary', 'cam_x', 'cam_y']);   // paw-57dw: g* / pair_* are no picks
  assert.deepEqual(pickerChannels(ch(['area', 'raw_px'])), ['primary', 'area', 'raw_px']);
  assert.deepEqual(pickerChannels(null), ['primary']);
  assert.deepEqual(pickerChannels(ch(['sem_hips_proj', 'raw_px_cam', 'proj_cam', 'cam_conf'])), ['primary', 'proj_cam', 'sem_hips_proj']);
});

test('camWeak: mean cam_conf under 0.3 grays the camera-removed chips (proj_cam, g*, pair)', () => {
  const run = (v) => ({ channels: v ? { cam_conf: { v: Float32Array.from(v) } } : {} });
  assert.equal(camWeak(run([0, 0.2, NaN, 0.4])), true);
  assert.equal(camWeak(run([0.5, 0.2, 0.3])), false);
  assert.equal(camWeak(run(null)), false, 'no cam_conf: not weak');
  assert.equal(camWeak(null), false);
  assert.ok(camChannel('proj_cam') && camChannel('sem_hips_proj') && !camChannel('g3_proj') && !camChannel('pair_proj'));
  assert.ok(!camChannel('primary') && !camChannel('cam_x') && !camChannel('proj'));
});
