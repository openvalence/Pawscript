// paw-d9t29: anchors on points no fusion made (lib/anchors.js anchorPoints): "anchors don't work on flow timing".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorPoints } from '../src/lib/anchors.js';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { channelPatch } from '../src/lib/runs-channel.js';
import { runDerives } from '../src/lib/rederive.js';

// strokes of 1 s: in at 0, 1000, 2000 ..., out at 500, 1500 ...
const S = (n = 6, lo = 0, hi = 100, off = 0) => Array.from({ length: 2 * n + 1 }, (_, k) => [k * 500 + off, k % 2 ? hi : lo]);
const at = (P, ms) => { const j = P.findIndex((q) => q[0] >= ms), a = P[Math.max(0, j - 1)], b = P[j]; return j <= 0 ? P.at(j).at(1) : a[1] + ((b[1] - a[1]) * (ms - a[0])) / (b[0] - a[0]); };
const IN = (ms) => ({ ms, pos: 0 }), OUT = (ms) => ({ ms, pos: 100 }), MID = (ms) => ({ ms, pos: 50 });

test('no anchors, or anchors the points already meet: the points as they are', () => {
  const P = S();
  assert.equal(anchorPoints(P, []), P);
  assert.equal(anchorPoints(P, null), P);
  assert.deepEqual(anchorPoints(P, [IN(2000), OUT(3500)]), P);
});

test('timing: the nearest turn of its kind goes onto the frame, its neighbors stay', () => {
  const R = anchorPoints(S(), [IN(2200)]);
  assert.deepEqual(R.filter((q) => q[0] > 1000 && q[0] < 3500), [[1500, 100], [2200, 0], [2500, 100], [3000, 0]]);
});

test('timing: a steady lag moves the whole scene, its ends stay', () => {
  const R = anchorPoints(S(), [IN(2100), OUT(3600)]);
  assert.deepEqual(R.map((q) => q[0]), [0, 600, 1100, 1600, 2100, 2600, 3100, 3600, 4100, 4600, 5100, 5600, 6000]);
});

test('direction: every anchor on the opposite turn turns the scene over; some of them, only the stretch up to half way to the next that agrees', () => {
  assert.deepEqual(anchorPoints(S(), [IN(2500)]), S(6, 100, 0));
  const R = anchorPoints(S(), [IN(1000), IN(4500)]);
  assert.equal(at(R, 1000), 0); assert.equal(at(R, 1500), 100); assert.equal(at(R, 2000), 0);
  assert.equal(at(R, 4500), 0); assert.equal(at(R, 4000), 100); assert.equal(at(R, 5000), 100);
});

test('a stroke the points miss, and a hold: a point of its own', () => {
  const slow = [[0, 0], [500, 100], [1000, 0], [4000, 100], [4500, 0]];
  assert.equal(at(anchorPoints(slow, [OUT(1500), IN(2000)]), 1500), 100);
  assert.equal(at(anchorPoints(slow, [OUT(1500), IN(2000)]), 2000), 0);
  const hold = anchorPoints(S(), [IN(2000), IN(2300)]);
  assert.deepEqual([2000, 2150, 2300].map((x) => at(hold, x)), [0, 0, 0]);
  const flat = [[0, 0], [500, 100], [1000, 0], [1600, 0], [2100, 100], [2600, 0]];
  assert.deepEqual(anchorPoints(flat, [IN(1400)]).filter((q) => q[1] === 0).map((q) => q[0]).filter((x) => x >= 1000 && x <= 1600 && x !== 1400), [1000, 1600], 'inside a hold: the hold stays');
});

test('depth: the scene reaches the anchored end, only the anchored turn takes his value, and no other stroke goes flat', () => {
  const R = anchorPoints(S(6, 30, 80), [IN(2000)]);
  assert.equal(at(R, 2000), 0); assert.equal(at(R, 4000), 0); assert.equal(at(R, 2500), 80, 'the other end is not touched');
  const P = S(6, 10, 80); P[4][1] = 40;   // one shallow stroke he says is fully in
  const Q = anchorPoints(P, [IN(2000)]);
  assert.equal(at(Q, 2000), 0);
  assert.ok(at(Q, 3000) === 0 && at(Q, 2500) === 80);
  const T = S(6, 40, 60); T[3][1] = 90;
  assert.ok(new Set(anchorPoints(T, [OUT(500)]).filter((_, k) => k % 2).map((q) => q[1])).size > 1, 'a tease keeps its different strokes');
});

test('a point of its own: no point of the Detail, and no turn that is now on the way, a few ms beside it', () => {
  // the sample clip, fully in at 41733 on the way down: 51 -> 0 -> 32 within 27 ms; the clip "covered": 57 -> 100 -> 60 within 83 ms
  const deep = [[0, 47, 'turn'], [600, 33, 'turn'], [1170, 51, 'turn'], [1810, 32, 'mid'], [2640, 31, 'mid'], [3475, 10, 'turn'], [3730, 45, 'turn']];
  assert.deepEqual(anchorPoints(deep, [IN(1785)]).filter((q) => q[0] > 1170 && q[0] < 3475).map((q) => q[0]), [1785, 2640]);
  const high = [[0, 6, 'turn'], [235, 82, 'turn'], [415, 52, 'turn'], [504, 57, 'mid'], [587, 60, 'turn'], [881, 16, 'turn'], [1137, 86, 'turn']];
  assert.deepEqual(anchorPoints(high, [OUT(556)]).filter((q) => q[0] > 415 && q[0] < 881).map((q) => q[0]), [556]);
});

test('a middle anchor is a point at 50 on the way; at a turn it does nothing', () => {
  assert.equal(at(anchorPoints(S(), [MID(2100)]), 2100), 50);
  assert.equal(at(anchorPoints(S(6, 0, 40), [MID(2100)]), 2100), at(S(6, 0, 40), 2100));
});

test('what a point carries stays with it, points stay in order and inside 0..100', () => {
  const P = S().map((q, k) => [...q, `why${k}`]);
  const R = anchorPoints(P, [IN(2200), OUT(2300), IN(2350), OUT(5900)]);
  assert.ok(R.every((q, i) => (!i || q[0] > R[i - 1][0]) && q[1] >= 0 && q[1] <= 100));
  assert.equal(R[0][2], 'why0');
  for (const [ms, pos] of [[2200, 0], [2300, 100], [2350, 0], [5900, 100]]) assert.equal(at(R, ms), pos, `${ms}`);
});

// 2026-12-25, a Flow track of the sample clip: one anchor 101 ms beside its turn, 111 -> 132 points, a flat pair at every turn and strokes twice as
// fast between them. The Detail was put on after the anchors: on turns that had left the signal it is read from, it made each one a hold
for (const [name, flow] of [['a Flow pass', false], ['a Flow pass with a part added', true]]) test(`${name}: an anchor moves the strokes with the shape they have, and is met wherever it stands`, () => {
  const shot = { start_ms: 0, end_ms: 20000 }, t = Array.from({ length: 600 }, (_, i) => Math.round((i * 1000) / 30));
  // strokes of 700 ms up to 7 s, at rest to 12 s, strokes again; the points are the turns
  const go = (x) => (x < 7000 ? x : x < 12000 ? 7000 : x - 5000), v = t.map((x) => 0.5 - 0.4 * Math.cos((Math.PI * go(x)) / 350));
  const points = [...Array.from({ length: 21 }, (_, k) => ({ at: 350 * k, pos: k % 2 ? 90 : 10 })), ...Array.from({ length: 22 }, (_, k) => ({ at: 12000 + 350 * k, pos: k % 2 ? 90 : 10 }))];
  const run = makeRun({ n: 1, tracker: { id: 'flow_field', name: 'Flow field' }, params: {}, range: { start: 0, end: 20000 }, roi: null, frames: newFrames(), runs: [],
    result: { samples: t.map((x, i) => [x, v[i]]), points, scenes: [{ ...shot, sign: 1 }], channels: {}, notes: [], ...(flow ? { flow: points } : {}) } });
  const play = (...anchors) => { const p = channelPatch(run, run.channel, {}, [], { derives: runDerives(run, { shots: [{ ...shot, anchors }] }) }).points0; return [...p.at].map((x, j) => [x, p.pos[j]]); };
  const flat = (P) => P.filter((q, j) => j && Math.abs(q[1] - P[j - 1][1]) < 1).length, P0 = play();
  for (const a of [IN(4300), OUT(3960), IN(3850), OUT(9500)]) {   // 100 ms late, 110 ms late, on the other turn, in the rest
    const P = play(a), more = a.ms === 9500 ? 1 : 0;
    assert.equal(at(P, a.ms), a.pos, `${a.pos} at ${a.ms}`);
    assert.ok(P.length <= P0.length + more && flat(P) <= flat(P0), `${a.pos} at ${a.ms}: ${P0.length} -> ${P.length} points, ${flat(P0)} -> ${flat(P)} flat pairs`);
  }
});
