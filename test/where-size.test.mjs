// paw-f498: Where (level knots, DC + attack) and Size (ott) in the strokes step (strokes.js strokeLevels / placeStrokes /
// majorTurns), and one pipeline: every picked channel goes through the strokes step (runs-channel.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strokes, strokeLevels, majorTurns, placeStrokes, placing } from '../src/lib/strokes.js';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { channelPatch, levelLine } from '../src/lib/runs-channel.js';

const T6 = [0, 500, 1000, 1500, 2000, 2500], K6 = [-1, 1, -1, 1, -1, 1];
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e);

test('DC + attack: the owner example (DC 0, turns 0 50 25 50 25 50)', () => {
  const Y = [0, 50, 25, 50, 25, 50];
  assert.deepEqual(strokeLevels(T6, Y, K6, { dc: 0, attackMs: 0 }).O, [0, 50, 0, 25, 0, 25]);
  assert.ok(near(strokeLevels(T6, Y, K6, { dc: 0, attackMs: 1e9 }).O, Y, 1e-3), 'a long attack: as it is');
  assert.deepEqual(strokeLevels(T6, Y, K6, {}).O, Y, 'DC 50: nothing');
  // the mirror: DC 100, a peak follower
  assert.deepEqual(strokeLevels(T6, [100, 50, 75, 50, 75, 50], [1, -1, 1, -1, 1, -1], { dc: 100, attackMs: 0 }).O, [100, 50, 100, 75, 100, 75]);
  // between: partway (DC 25 = half the way to the wall)
  assert.deepEqual(strokeLevels(T6, Y, K6, { dc: 25, attackMs: 0 }).O, [0, 50, 12.5, 37.5, 12.5, 37.5]);
  // the wall-ward direction is instant whatever the attack: a deeper stroke is taken at once
  const O = strokeLevels(T6, [30, 60, 10, 40, 30, 60], K6, { dc: 0, attackMs: 1e9 }).O;
  assert.ok(Math.min(...O) >= 0 && Math.abs(O[2]) < 1e-9, `nothing passes the wall: ${O}`);
});

test('walls: a stroke pushed past 0 / 100 stops there whole (size kept, never clipped)', () => {
  const Y = [20, 60, 30, 70, 20, 60];
  const k = strokeLevels(T6, Y, K6, { level: 'knots', knots: [[0, 90], [2500, 90]] }).O;
  for (let q = 0; q < 6; q += 2) assert.ok(Math.abs(k[q + 1] - k[q] - (Y[q + 1] - Y[q])) < 1e-9, `stroke ${q / 2}: size kept`);
  assert.ok(Math.max(...k) <= 100 + 1e-9 && Math.abs(Math.max(...k) - 100) < 1e-9, `stopped at the top: ${k}`);
  const d = strokeLevels(T6, [-10, 40, 5, 45, 0, 40], K6, { dc: 100, attackMs: 0 }).O;
  assert.ok(Math.min(...d) >= -1e-9 && Math.max(...d) <= 100 + 1e-9, `inside: ${d}`);
});

test('ott: 0 % is the identity, 100 % makes every stroke full; size first, then where', () => {
  const Y = [40, 60, 30, 80, 45, 55];
  assert.ok(near(strokeLevels(T6, Y, K6, { range: 'ott', ott: 0 }).O, Y));
  const F = strokeLevels(T6, Y, K6, { range: 'ott', ott: 1 }).O;
  assert.ok(near(F, [0, 100, 0, 100, 0, 100]), `full: ${F}`);
  const H = strokeLevels(T6, Y, K6, { range: 'ott', ott: 0.5 }).O, sz = (Z, q) => Z[q + 1] - Z[q];
  assert.ok(sz(H, 0) > sz(Y, 0) && sz(H, 4) > sz(Y, 4) && sz(H, 2) > sz(Y, 2), 'every stroke toward full');
  assert.ok(sz(H, 2) / sz(H, 0) < sz(Y, 2) / sz(Y, 0), 'toward each other: big over small shrinks');
  // size then where: the grown stroke is what DC seats on the wall (its trough exactly 0, its size the grown one)
  const W = strokeLevels(T6, Y, K6, { range: 'ott', ott: 0.5, dc: 0, attackMs: 0 }).O;
  for (let q = 0; q < 6; q += 2) { assert.ok(Math.abs(W[q]) < 1e-9, `stroke ${q / 2} seated at 0`); assert.ok(Math.abs(sz(W, q) - sz(H, q)) < 1e-9, 'its grown size'); }
});

test('minRev: a plateau dip (top, small dip, top) rides along; at 0 every wiggle is a stroke', () => {
  // half strokes 80 80 | a dip of 10 at the top | 80 80
  const Y = [10, 90, 80, 92, 10, 90, 10];
  assert.deepEqual(majorTurns(Y, 0.35), [0, 3, 4, 5, 6]);
  assert.deepEqual(majorTurns(Y, 0), [0, 1, 2, 3, 4, 5, 6]);
  // on a signal: a piecewise line through those levels, ott 100 %
  const idx = Y.map((_, q) => q * 10), n = idx[idx.length - 1] + 1, z = new Float64Array(n), t = Array.from({ length: n }, (_, i) => i * 33);
  for (let q = 1; q < Y.length; q++) for (let i = idx[q - 1]; i <= idx[q]; i++) z[i] = Y[q - 1] + ((Y[q] - Y[q - 1]) * (i - idx[q - 1])) / (idx[q] - idx[q - 1]);
  const turns = idx.map((i, q) => [i, q % 2 ? 1 : -1]);
  const rideAlong = Float64Array.from(z), every = Float64Array.from(z);
  placeStrokes(t, rideAlong, turns, 1, { range: 'ott', ott: 1, minRev: 0.35 });
  placeStrokes(t, every, turns, 1, { range: 'ott', ott: 1, minRev: 0 });
  assert.ok(rideAlong[idx[2]] > 75, `the dip stays near the top: ${rideAlong[idx[2]].toFixed(1)}`);
  assert.ok(every[idx[2]] < 5, `minRev 0: the dip is a full stroke: ${every[idx[2]].toFixed(1)}`);
});

test('strokes(): DC 0 seats every stroke on the bottom, sizes kept, nothing clipped; the default is untouched', () => {
  const t = Array.from({ length: 900 }, (_, i) => Math.round((i * 1000) / 30));
  const v = t.map((ms) => 0.25 * Math.sin((2 * Math.PI * ms) / 1000) + 0.35 * Math.sin((2 * Math.PI * ms) / 15000));
  const turns = (P) => P.points.filter((p) => p.why === 'turn' && p.at > 1500 && p.at < 28000);
  const a = turns(strokes(t, v)), b = turns(strokes(t, v, { dc: 0 }));
  assert.equal(a.length, b.length);
  assert.ok(Math.max(...a.filter((p, i) => i && p.pos < a[i - 1].pos).map((p) => p.pos)) > 30, 'as tracked the bottoms ride the drift');
  for (let i = 1; i < b.length; i++) if (b[i].pos < b[i - 1].pos) assert.ok(b[i].pos <= 1, `bottom at ${b[i].at}: ${b[i].pos}`);
  for (let i = 1; i < b.length; i++) if (b[i - 1].pos < b[i].pos && a[i].pos < 99 && a[i - 1].pos > 1) assert.ok(Math.abs(b[i].pos - b[i - 1].pos - (a[i].pos - a[i - 1].pos)) <= 2, `the stroke from the bottom at ${b[i - 1].at} keeps its size`);
  assert.deepEqual(strokes(t, v, { dc: 50, attackMs: 3000 }).points, strokes(t, v).points, 'DC 50: the default output');
  assert.ok(!placing({ dc: 50 }) && placing({ dc: 0 }) && placing({ range: 'ott' }) && placing({ level: 'knots', knots: [[0, 50]] }) && !placing({ level: 'knots', knots: [] }));
});

test('one pipeline: a picked channel with Where set goes through the strokes step (whys, Detail), only its shot moves', () => {
  const dt = 1000 / 30, pr = [], scenes = [{ start_ms: 0, end_ms: 5000, sign: 1 }, { start_ms: 5000, end_ms: 10000, sign: 1 }];
  for (let t = 0; t < 10000; t += dt) pr.push([Math.round(t), (t >= 7000 ? 0.03 : 0.1) * Math.sin((2 * Math.PI * t) / 1000)]);   // the last 3 s: small strokes
  const run = makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext' }, params: { primary: 'auto' }, range: { start: 0, end: 10000 }, roi: null,
    result: { samples: pr.map(([t]) => [t, 0.5]), points: [{ at: 0, pos: 50 }], scenes, channels: { g2_proj: pr } }, frames: newFrames(), runs: [] });
  const links = [{ t0: 0, t1: 10000, run: run.id, channel: 'g2_proj' }];
  const plain = channelPatch(run, run.channel, {}, links);
  assert.ok(plain.whys?.at.length > 10, 'a linked channel: the strokes step');
  const knots = [[5000, 80], [10000, 80]], d = [null, { strokes: { level: 'knots', knots } }];
  const kn = channelPatch(run, run.channel, {}, links, { derives: d });
  const rows = (p, a, b) => Array.from(p.points0.at, (x, j) => [x, p.points0.pos[j]]).filter(([x]) => x >= a && x < b);
  assert.deepEqual(rows(kn, 0, 4900), rows(plain, 0, 4900), 'the other shot as it was');
  const lv = levelLine(kn.points0.at, kn.points0.pos, 7600, 9800), lv0 = levelLine(plain.points0.at, plain.points0.pos, 7600, 9800);
  assert.ok(lv.length >= 2 && lv.every(([, p]) => Math.abs(p - 80) < 6) && lv0.every(([, p]) => Math.abs(p - 50) < 10), `the small strokes sit on the knots: ${JSON.stringify(lv)}`);
  assert.ok(Math.max(...kn.points0.pos) <= 100 && rows(kn, 5000, 7000).some(([, p]) => p >= 99), 'the full strokes stop at the wall');
  assert.equal(kn.pinned?.[1], 'where');
  const det = channelPatch(run, run.channel, {}, links, { derives: [null, { strokes: { dc: 0 }, detail: [{ t0: 5000, t1: 10000, shape: 'mid', sens: 100 }] }] });
  assert.ok(det.whys.why.some((w, j) => w === 'mid' && det.whys.at[j] >= 5000), 'the Detail still applies on a placed shot');
});
