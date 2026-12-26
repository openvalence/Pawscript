// paw-o74b.1 / paw-2ydu, lib/seed-stitch.js: one part tracked from several seed frames -> each seed's weight per frame, and
// one series that passes through every seed's own track at its frame, blends the two around it, and never steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extent, ownership, stitch, STITCH } from '../src/lib/seed-stitch.js';

const FM = 1000 / 30, T = Array.from({ length: 301 }, (_, i) => i * FM);   // 0..10 s
const on = (f, a = -Infinity, b = Infinity) => T.map((t) => (t >= a && t <= b ? f(t) : NaN));
const truth = (t) => 0.5 + 0.1 * Math.sin((2 * Math.PI * t) / 800);   // a stroke: 1.25 Hz
const R = (o) => o.own.map((l) => l && l.map((r) => r.map(Math.round)));
const near = (t) => T.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), T[0]);
const ix = (t) => T.indexOf(near(t));
const steps = (v) => v.slice(1).map((x, i) => Math.abs(x - v[i])).filter(Number.isFinite);

test('extent: the run of data through the seed frame, short gaps bridged', () => {
  const x = on(() => 1, 1000, 6000);
  for (let i = 90; i < 96; i++) x[i] = NaN;   // 200 ms gap at 3 s: bridged
  assert.deepEqual(extent(T, x, 2000).map((i) => Math.round(T[i])), [1000, 6000]);
  for (let i = 120; i < 150; i++) x[i] = NaN;   // 1 s gap at 4..5 s: the track ends there
  assert.deepEqual(extent(T, x, 2000).map((i) => Math.round(T[i])), [1000, 3967]);
  assert.deepEqual(extent(T, x, 5500).map((i) => Math.round(T[i])), [5000, 6000]);
  assert.equal(extent(T, on(() => NaN), 2000), null);
});

test('weights: a seed alone at its frame, the two around a frame share it by nearness, nothing from the seed beyond', () => {
  const full = (t) => ({ t, v: { x: on(truth) } });
  const o = ownership(T, [full(1000), full(5000), full(9000)]);
  for (const [k, t] of [[0, 1000], [1, 5000], [2, 9000]]) assert.equal(o.w[k][ix(t)], 1, `seed ${k} alone at its frame`);
  T.forEach((t, i) => {
    assert.ok(Math.abs(o.w[0][i] + o.w[1][i] + o.w[2][i] - 1) < 1e-12);
    if (t > 1000 && t < 5000) assert.equal(o.w[2][i], 0, 'between two seed frames only those two');
    if (t >= 5000) assert.equal(o.w[0][i], 0, 'from the next seed frame on the earlier track counts for nothing');
  });
  assert.ok(o.w[0][ix(2000)] > 0.8 && o.w[1][ix(4000)] > 0.8, 'the nearer seed weighs more');
  assert.ok(Math.abs(o.w[0][ix(3000)] - 0.5) < 1e-9, 'half way: half each');
  assert.deepEqual(R(o).map((l) => l.length), [1, 1, 1]);
  assert.ok(Math.abs(o.own[0][0][1] - 3000) <= FM && Math.abs(o.own[2][0][0] - 7000) <= FM, 'each frame drawn by the seed weighing most');
  o.w[0].forEach((_, i) => { if (i) for (const w of o.w) assert.ok(Math.abs(w[i] - w[i - 1]) < 0.06, 'weights never jump'); });
  // input order kept, time order used
  const r = ownership(T, [full(9000), full(1000)]);
  assert.equal(r.w[0][ix(9000)], 1); assert.equal(r.w[1][ix(1000)], 1);
});

test('a seed lost early, a later seed lost before the end, a real gap', () => {
  // the first seed loses its points at 2 s: its weight fades out before that, the second takes the frames, no jump
  let o = ownership(T, [{ t: 1000, v: { x: on(truth, 0, 2000) } }, { t: 5000, v: { x: on(truth) } }]);
  assert.equal(o.w[0][ix(1000)], 1);
  assert.equal(o.w[0][ix(2000)], 0);
  T.forEach((t, i) => { if (t > 2000) assert.equal(o.w[1][i], 1); if (i) assert.ok(Math.abs(o.w[0][i] - o.w[0][i - 1]) < 0.12); });
  // the later seed lost at 5.5 s, before the end of the take: the earlier one, still holding, takes the end again without a step
  o = ownership(T, [{ t: 1000, v: { x: on(truth) } }, { t: 5000, v: { x: on(truth, 2500, 5500) } }]);
  assert.equal(o.w[1][ix(5000)], 1);
  assert.equal(o.w[0][ix(6000)], 1);
  assert.deepEqual(R(o).map((l) => l.length), [2, 1], 'the earlier seed draws the end again');
  T.forEach((_, i) => { if (i) assert.ok(Math.abs(o.w[1][i] - o.w[1][i - 1]) < 0.12, `${i}`); });
  // neither reaches the other: a gap (NaN in the stitch)
  const g = stitch(T, [{ t: 1000, v: { x: on(truth, 0, 2000) } }, { t: 5000, v: { x: on(truth, 4000) } }]);
  assert.equal(g.hand[0].gap, true);
  T.forEach((t, i) => assert.equal(Number.isFinite(g.v.x[i]), t <= 2000 || t >= near(4000), `${t}`));
  assert.equal(STITCH.FADE_MS, 500);
});

test('the stitch: through every seed\'s own track at its frame, the paintings\' offset a ramp, no step; sizes aligned by ratio', () => {
  // three paintings of one part, their centroids a little apart; the first one drifts away from the part as it goes
  const A = (t) => truth(t) + 0.03 + 0.00001 * Math.max(0, t - 1000), B = (t) => truth(t) - 0.02, Cc = (t) => truth(t) + 0.01;
  const sc = (t) => 1 + 0.2 * Math.sin(t / 900);
  const s = stitch(T, [
    { t: 1000, v: { x: on(A), scale: on(sc), n: on(() => 1) } },
    { t: 5000, v: { x: on(B), scale: on((t) => 1.3 * sc(t)), n: on(() => 0.5) } },
    { t: 9000, v: { x: on(Cc), scale: on((t) => 0.8 * sc(t)), n: on(() => 0.5) } },
  ]);
  const x = s.v.x;
  assert.ok(x.every(Number.isFinite));
  for (const [f, t] of [[A, 1000], [B, 5000], [Cc, 9000]]) assert.ok(Math.abs(x[ix(t)] - f(near(t))) < 1e-12, `ground truth at ${t}`);
  T.forEach((t, i) => { if (t >= 5000) assert.ok(x[i] >= Math.min(B(t), Cc(t)) - 1e-12 && x[i] <= Math.max(B(t), Cc(t)) + 1e-12, `the first painting's drift gone at ${t}`); });
  // no step: the largest frame-to-frame change is the motion's plus the ramp of the offset between two paintings
  const motion = Math.max(...steps(T.map(truth))), ramp = (0.05 + 0.04) * 1.5 * FM / 4000;
  assert.ok(Math.max(...steps(x)) <= motion + ramp, `${Math.max(...steps(x))} vs ${motion} + ${ramp}`);
  assert.deepEqual(s.off.map((o) => o.x), [0, 0, 0], 'positions are never aligned');
  T.forEach((t, i) => assert.ok(Math.abs(s.v.scale[i] - sc(t)) < 1e-9, `scale at ${t}`));
  assert.ok(Math.abs(s.off[1].scale - 1.3) < 1e-9 && Math.abs(s.off[2].scale - 0.8) < 1e-9);
  assert.equal(s.v.n[0], 1); assert.equal(s.v.n[ix(5000)], 0.5);
  assert.ok(s.v.n[ix(3000)] > 0.5 && s.v.n[ix(3000)] < 1, 'a share is blended, never aligned');
});

test('the stitch of one seed is that seed', () => {
  const x = on(truth, 2000, 7000), s = stitch(T, [{ t: 4000, v: { x } }]);
  T.forEach((t, i) => assert.ok(Number.isFinite(x[i]) ? s.v.x[i] === x[i] : !Number.isFinite(s.v.x[i])));
  assert.deepEqual(s.hand, []);
});
