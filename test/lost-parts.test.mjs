// paw-xe4w: where Track lost its pinned parts (features/tracking/lost-parts.js), on synthetic run results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lostStretches, lostOf, lostAt, lostTip, leftFrame } from '../src/features/tracking/lost-parts.js';
import { series } from '../src/lib/runs.js';

const T = Array.from({ length: 300 }, (_, k) => k * 33);   // 9.9 s at ~30 fps
const ch = (f) => series(T.map((t) => [t, f(t)]));
const run = (channels, scenes = [{ start_ms: 0, end_ms: 9900 }], extra = {}) => ({ id: 'r1', range: { start: 0, end: 9900 }, scenes, channels, ...extra });

test('a part under 30 % of its best for a second or more is lost there; shorter dips are not', () => {
  const r = run({
    sem_penis_n: ch((t) => (t >= 3000 && t < 4500 ? 0.01 : 0.1)),   // lost 1.5 s
    sem_balls_n: ch((t) => (t >= 6000 && t < 6900 ? 0 : 0.05)),      // 0.9 s: a stroke hiding it
    sem_penis_x: ch(() => 0.5),                                       // not a health channel
  });
  assert.deepEqual(lostStretches(r), [{ t0: 3003, t1: 4521, parts: ['penis'], scene: 0 }]);
});

test('parts lost together in one scene are one stretch; a cut keeps them apart; a part never found asks nothing', () => {
  const r = run({
    sem_penis_n: ch((t) => (t >= 2000 && t < 3200 ? 0 : 0.1)),
    sem_hips_n: ch((t) => (t >= 2800 && t < 4000 ? 0 : 0.2)),
    sem_balls_n: ch((t) => (t >= 4800 && t < 6300 ? 0 : 0.1)),
    sem_c1_thigh_l_n: ch((t) => (t > 1000 ? 0 : 0.1)),   // not a stroke part
    sem_c2_penis_n: ch(() => null),                        // never found
  }, [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 9900 }]);
  assert.deepEqual(lostStretches(r).map((h) => [h.t0, h.t1, h.parts.join('+'), h.scene]), [[2013, 4026, 'penis+hips', 0], [5016, 6303, 'balls', 1]]);
});

test('a part lost to the end of its scene stretches to the cut; its best is per scene', () => {
  const r = run({ sem_c1_penis_n: ch((t) => (t < 5000 ? (t > 3800 ? 0.02 : 0.3) : 0.05)) }, [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 9900 }]);
  assert.deepEqual(lostStretches(r).map((h) => [h.t0, h.t1]), [[3828, 5000]]);
});

test('the "?"s: clipped to where the run plays, Checked ones hidden, why from the stored points', () => {
  const r = run({ sem_penis_n: ch((t) => (t >= 3000 && t < 6000 ? 0 : 0.1)), sem_balls_n: ch((t) => (t >= 3000 && t < 6000 ? 0 : 0.1)) });
  const spans = [{ kind: 'run', id: 'r1', t0: 0, t1: 5000 }, { kind: 'run', id: 'r1', t0: 5800, t1: 9900 }, { kind: 'base', t0: 5000, t1: 5800 }];
  const L = lostOf(spans, (id) => (id === 'r1' ? r : null));
  assert.deepEqual(L.map((h) => [h.t0, h.t1, h.run, h.why]), [[3003, 5000, 'r1', 'lost']]);   // 5800..6006 is under a second
  assert.equal(lostAt(L, 4000), L[0]);
  assert.equal(lostAt(L, 5000), null);
  assert.deepEqual(lostOf(spans, () => r, [{ kind: 'unsure', run: 'r1', t0: 3000, t1: 5000 }]), []);
  // the frames: penis (id 1) on the right edge, balls (id 2) inside at 3003
  const at = (x1, x2) => ({ pts: [[x1, 0.5, 0, 0, 0, 1], [x1, 0.4, 0, 0, 0, 1], [x2, 0.5, 0, 0, 0, 2], [0.3, 0.3, 1, 1]] });
  r.frames = { t: [3003], v: [0], ov: [at(1, 0.5)] };
  assert.equal(leftFrame(r, 'penis', 3003), true);
  assert.equal(leftFrame(r, 'balls', 3003), false);
  assert.equal(lostOf(spans, () => r)[0].why, 'lost');
  r.frames = { t: [3003], v: [0], ov: [at(1, 0)] };
  assert.equal(lostOf(spans, () => r)[0].why, 'edge');
});

test('the tip says who and why in 60 characters or fewer', () => {
  assert.equal(lostTip({ parts: ['penis'], why: 'lost' }), 'Penis lost here: click to paint this stretch');
  assert.equal(lostTip({ parts: ['penis', 'balls'], why: 'edge' }), 'Penis and balls left the frame: click to paint this stretch');
  const long = lostTip({ parts: ['c1_penis', 'c1_balls', 'c2_hips'], why: 'lost' });
  assert.ok(long.length <= 60, long);
});

test('a cut put in after the track splits the "?" there (the run keeps its channels, its scenes are new)', () => {
  const r = run({ sem_penis_n: ch((t) => (t >= 3000 && t < 6000 ? 0 : 0.1)) });
  assert.deepEqual(lostStretches(r).map((h) => [h.t0, h.t1, h.scene]), [[3003, 6006, 0]]);
  const now = { ...r, scenes: [{ start_ms: 0, end_ms: 4500 }, { start_ms: 4500, end_ms: 9900 }] };
  assert.deepEqual(lostStretches(now).map((h) => [h.t0, h.t1, h.scene]), [[3003, 4500, 0], [4521, 6006, 1]]);
});
