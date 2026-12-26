// paw-8i5g: marks as teacher (lib/anchors.js marksTeach, withShaftMarks; lib/fusion.js fusedChannel; lib/autorange.js rangePlan).
// The owner's marks are samples of true depth: they set the whole scene's scale and direction, a one-off excursion past a marked
// end never owns the range, one kind pins its end only, a reading keeps teaching beside them, the shaft's hilted / fully out
// marks count the same (not on a licking-only shot), and no mark is the automatic result exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { marksTeach, withShaftMarks, lickOnly, MARKS } from '../src/lib/anchors.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { rangePlan } from '../src/lib/autorange.js';
import { fromScenes } from './timeline-fixtures.mjs';
import { channelOf } from '../src/lib/runs.js';
import { T, N, stroke, wander, runOf } from './fusion-synth.mjs';

// 20 s at 30 fps, a 1 s stroke (tops on the second, bottoms on the half second); one stroke at 10..11 s goes twice as deep,
// one at 15..16 s twice as far out
const t = Array.from({ length: 600 }, (_, i) => (i * 1000) / 30);
const bump = (ms, a) => (ms >= a && ms < a + 1000 ? (1 - Math.cos((2 * Math.PI * (ms - a)) / 1000)) / 2 : 0);
const v = t.map((ms) => Math.cos((2 * Math.PI * ms) / 1000) - bump(ms, 10000) + bump(ms, 14500));
const at = (ms) => Math.round((ms * 30) / 1000);
const lohi = [Math.min(...v), Math.max(...v)];
const teach = (marks) => marksTeach(t, v, marks.map(([ms, y]) => ({ ms, y })), lohi, { periodMs: 1000 });
const normal = (ms) => !(ms >= 9500 && ms < 16500);

test('one fully in on a normal bottom and one fully out on a normal top set the scale of every stroke; the excursions are squeezed past the ends', () => {
  assert.ok((-1 - lohi[0]) / (lohi[1] - lohi[0]) >= 0.25, 'automatic: the excursions own the range, normal strokes play a half of it');
  const m = teach([[5500, 0], [3000, 1]]), u = m.map(v);
  assert.deepEqual(m.info.ends, { lo: 'marks', hi: 'marks' });
  for (let k = 0; k < 20; k++) {
    if (!normal(k * 1000) || !normal(k * 1000 + 500)) continue;
    assert.ok(Math.abs(u[at(k * 1000 + 500)]) < 1e-9 && Math.abs(u[at(k * 1000)] - 1) < 1e-9, `stroke ${k}: ${u[at(k * 1000 + 500)]}..${u[at(k * 1000)]}`);
  }
  const deep = u.slice(at(10000), at(11000)), out = u.slice(at(14500), at(15500));
  assert.ok(Math.min(...deep) < 0 && Math.min(...deep) > -0.05, `the deep excursion just past 0: ${Math.min(...deep)}`);
  assert.ok(Math.max(...out) > 1 && Math.max(...out) < 1.05, `the far one just past 1: ${Math.max(...out)}`);
  assert.equal(deep.indexOf(Math.min(...deep)) + at(10000), at(10500), 'its turn keeps its frame');
  assert.match(m.info.why, /Depth scale/);
});

test('fully in alone pins the bottom only: the top stays automatic', () => {
  const m = teach([[5500, 0]]), u = m.map(v);
  assert.deepEqual(m.info.ends, { lo: 'marks', hi: 'automatic' });
  assert.ok(Math.abs(u[at(5500)]) < 1e-9 && Math.abs(u[at(7500)]) < 1e-9, 'normal bottoms at 0');
  assert.ok(Math.abs(u[at(15000)] - 1) < 1e-9, 'the automatic top (the far excursion) is still 1');
  assert.ok(Math.abs(u[at(3000)] - 2 / 3) < 1e-9, `a normal top: ${u[at(3000)]}`);
});

test('marks that sit on the other kind of turn flip the whole scene, unmarked strokes included', () => {
  const m = teach([[3000, 0], [5500, 1]]), u = m.map(v);
  assert.equal(m.flipped, true);
  assert.ok(Math.abs(u[at(3000)]) < 1e-9 && Math.abs(u[at(5500)] - 1) < 1e-9);
  assert.ok(u[at(18000)] < 0.01 && u[at(18500)] > 0.99, 'a stroke far from the marks plays the other way up too');
  assert.match(m.info.why, /turned over/);
  const one = teach([[3000, 0]]);
  assert.equal(one.flipped, true, 'one in mark on a top says it as well');
});

test('marks that agree with the automatic scale change nothing; marks that contradict each other leave it', () => {
  assert.equal(teach([[10500, 0], [15000, 1]]).map, null);
  assert.match(teach([[10500, 0], [15000, 1]]).info.why, /unchanged, the anchors fit it/);
  const c = teach([[3000, 0], [5500, 1], [7000, 1]]);
  assert.equal(c.map, null, 'fully in above fully out, and the marks split on which way up');
  assert.match(c.info.why, /contradict/);
  assert.equal(marksTeach(t, v, [], lohi), null);
  assert.equal(marksTeach(t, v, [{ ms: 99999, y: 0 }], lohi), null, 'no mark on the signal');
});

test('several marks of a kind at different levels: each holds on its own frame', () => {
  const m = teach([[5500, 0], [10500, 0], [3000, 1]]), u = m.map(v);
  assert.ok(Math.abs(u[at(5500)]) < 1e-6 && Math.abs(u[at(10500)]) < 1e-6, `${u[at(5500)]} / ${u[at(10500)]}`);
  assert.ok(Math.abs(u[at(3000)] - 1) < 1e-6);
  assert.match(m.info.why, /scaled to reach/);
});

test('a middle mark alone moves the level only', () => {
  const m = teach([[3125, 0.5]]), u = m.map(v);
  assert.deepEqual(m.info.ends, { lo: 'automatic', hi: 'automatic' });
  assert.ok(Math.abs(u[at(3125)] - 0.5) < 0.02, `${u[at(3125)]}`);
  assert.ok(Math.abs((u[at(3000)] - u[at(3500)]) - 2 / (lohi[1] - lohi[0])) < 1e-6, 'the stroke keeps its automatic size');
});

test('the shaft marks are marks: hilted = fully in, fully out = fully out; not on a licking-only shot; the owner\'s own mark wins its frame', () => {
  assert.deepEqual(withShaftMarks([{ ms: 100, pos: 50 }], { hilt: 900, out: 400 }, ['penetration']), [{ ms: 100, pos: 50 }, { ms: 400, pos: 100 }, { ms: 900, pos: 0 }]);
  assert.deepEqual(withShaftMarks([], { hilt: 900, out: 400 }, ['licking']), []);
  assert.deepEqual(withShaftMarks([{ ms: 900, pos: 50 }], { hilt: 900 }, []), [{ ms: 900, pos: 50 }]);
  assert.deepEqual(withShaftMarks(undefined, undefined, undefined), []);
  assert.equal(lickOnly(['licking', 'penetration']), false);
});

// a run fusion reads (two bodies stroking, a drift), and the same with a mask-measured shaft that leads (test/depth-seat.test.mjs)
const truth = Array.from({ length: N }, (_, i) => 0.5 + 0.5 * stroke(i));
function bodyRun(shaft = false) {
  const amp = wander(6, 2500).map((x) => 1 + 0.45 * x), drift = wander(10, 3000), body = (i) => amp[i] * stroke(Math.max(0, i - 4)) + 0.35 * drift[i];
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.5 - 0.02 * body(i)] }, c2_hips: { at: (i) => [0.55, 0.45 + 0.03 * body(i)] }, c2_torso: { at: (i) => [0.62, 0.32 + 0.025 * body(i)] } });
  if (shaft) {
    const len = T.map((ms, i) => [ms, truth[i]]);
    run.channels.sem_c2_penis_len = channelOf(len);
    run.channels.sem_c2_penis_in = channelOf(len.map(([ms, x]) => [ms, 1 - x]));
    run.channels.sem_c2_penis_in_conf = channelOf(T.map((ms) => [ms, 0.95]));
    run.scenes = [{ start_ms: 0, end_ms: T[N - 1] + 1, sign: 1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'seen', l_full_w: 8 } } }];
  }
  return run;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const turnOf = (k, lo, hi) => { let b = lo; for (let i = lo; i < hi; i++) if (k * (truth[i] - truth[b]) > 0) b = i; return b; };

test('no marks: the automatic channel exactly, sample for sample (an empty list, a shaft record without marks, a licking-only shot\'s shaft marks)', () => {
  const run = bodyRun(), a = fusedChannel(run, { signs: () => 1 });
  for (const d of [{}, { anchors: [] }, { shaft: { knot: 0.5 } }, { acts: ['licking'], shaft: { hilt: 3000, out: 3500 } }]) {
    const b = fusedChannel(run, { signs: () => 1, derives: [d] });
    assert.ok(same(a.v, b.v) && same(a.timing, b.timing), JSON.stringify(d));
    assert.equal(b.info[0].anchors, undefined);
  }
});

test('the shaft marks set the fused scale like anchors on the same frames', () => {
  const run = bodyRun(), lo = turnOf(-1, 150, 190), hi = turnOf(1, 150, 190);
  const s = fusedChannel(run, { signs: () => 1, derives: [{ acts: ['penetration'], shaft: { hilt: T[lo], out: T[hi] } }] });
  const a = fusedChannel(run, { signs: () => 1, derives: [{ acts: ['penetration'], anchors: [{ ms: T[lo], pos: 0 }, { ms: T[hi], pos: 100 }] }] });
  assert.ok(same(s.v, a.v), 'the same channel');
  assert.ok(s.info[0].anchors.marks.ends.lo === 'marks' && s.info[0].anchors.marks.ends.hi === 'marks', JSON.stringify(s.info[0].anchors.marks));
  const w = (i) => Array.from(s.v.slice(i - 4, i + 5));
  assert.ok(Math.abs(Math.min(...w(lo))) <= MARKS.AGREE && Math.abs(Math.max(...w(hi)) - 1) <= MARKS.AGREE, `${Math.min(...w(lo))} / ${Math.max(...w(hi))}`);
});

test('a mark and a live reading: the reading still teaches, the mark wins on its frame', () => {
  const run = bodyRun(true), f0 = fusedChannel(run, { signs: () => 1 });
  assert.ok(f0.info[0].lead?.share > 0.6, 'the shaft leads without marks');
  // a shallow bottom marked fully in: the reading says otherwise there
  const shallow = [...Array(N - 60).keys()].map((i) => i + 30).filter((i) => truth[i] < truth[i - 1] && truth[i] <= truth[i + 1]).sort((x, y) => truth[y] - truth[x])[0];
  assert.ok(f0.v[shallow] > 0.15, `the reading reads ${f0.v[shallow]} there`);
  const f = fusedChannel(run, { signs: () => 1, derives: [{ anchors: [{ ms: T[shallow], pos: 0 }] }] });
  assert.ok(f.info[0].lead?.share > 0.6, 'the reading still teaches');
  assert.ok(Math.min(...Array.from(f.v.slice(shallow - 4, shallow + 5))) <= MARKS.AGREE, 'the mark holds on its frame');
  const far = (i) => Math.abs(i - shallow) > 90;
  const xs = [], ys = [];
  for (let i = 0; i < N; i++) if (far(i) && f.v[i] === f.v[i]) { xs.push(f.v[i]); ys.push(truth[i]); }
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let sxy = 0, sxx = 0, syy = 0;
  xs.forEach((x, j) => { sxy += (x - mx) * (ys[j] - my); sxx += (x - mx) ** 2; syy += (ys[j] - my) ** 2; });
  assert.ok(sxy / Math.sqrt(sxx * syy) > 0.97, `away from the mark the reading's shape: r ${(sxy / Math.sqrt(sxx * syy)).toFixed(3)}`);
});

test('autorange: the shaft marks pin the band like anchors, not on a licking-only shot', () => {
  const script = Array.from({ length: 80 }, (_, i) => ({ at: 100 + i * 240, pos: i % 2 ? 70 : 40 })), opt = { linked: () => true };
  const shot = (tags, shaft) => fromScenes([{ start_ms: 0, end_ms: 20000, tags, derive: { shaft } }]);
  const pen = rangePlan(shot(['penetration'], { hilt: 2000, out: 2200 }), script, opt)[0];
  assert.deepEqual(pen.marked, { in: true, out: true });
  assert.ok(pen.pieces.every((p) => p.lo === 0 && p.hi === 100));
  const lick = rangePlan(shot(['licking'], { hilt: 2000, out: 2200 }), script, opt)[0];
  assert.equal(lick.marked, undefined);
});
