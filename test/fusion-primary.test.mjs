// fusion.js paw-vumj: the run's own signal (the sidecar's points) competes as a row ('primary'), and a mix led by a
// relationship between two characters is oriented by the bodies (farther apart = out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusedChannel } from '../src/lib/fusion.js';
import { channelOf } from '../src/lib/runs.js';

const FPS = 30, N = 600, A = 16 / 9;   // 20 s
const T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / FPS));
const stroke = (ms) => Math.sin(2 * Math.PI * 1.2 * (ms / 1000));   // + = out
const truth = T.map(stroke);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5; }
/** A slow rhythmless wander, about unit size. */
function wander(seed) { const r = rng(seed); let a = 0, b = 0; return T.map(() => { a = 0.97 * a + r(); b = 0.95 * b + 0.05 * a; return b; }); }
const corr = (a, b) => { const k = a.map((_, i) => i).filter((i) => a[i] === a[i] && b[i] === b[i]); const ma = k.reduce((s, i) => s + a[i], 0) / k.length, mb = k.reduce((s, i) => s + b[i], 0) / k.length; let x = 0, y = 0, z = 0; for (const i of k) { x += (a[i] - ma) * (b[i] - mb); y += (a[i] - ma) ** 2; z += (b[i] - mb) ** 2; } return x / Math.sqrt(y * z); };
/** parts {name: (ms, i) -> [x, y] | null} -> a points run; points: the sidecar's points (ms -> pos 0..100) or none. */
function runOf(parts, { points = null, scenes = [], notes = [], extra = {} } = {}) {
  const ch = {};
  for (const [name, f] of Object.entries(parts)) {
    const p = T.map((ms, i) => f(ms, i));
    ch[`sem_${name}_x`] = channelOf(T.map((ms, i) => [ms, p[i] ? p[i][0] : null]));
    ch[`sem_${name}_y`] = channelOf(T.map((ms, i) => [ms, p[i] ? p[i][1] : null]));
  }
  for (const [k, f] of Object.entries(extra)) ch[k] = channelOf(T.map((ms) => [ms, f(ms)]));
  const run = { id: 'r', params: { axis: 'auto' }, scenes, channels: ch, notes, flips: [], range: { start: 0, end: T[N - 1] + 1 } };
  if (points) run.points0 = { at: Float64Array.from(T), pos: Float64Array.from(T, points) };
  return run;
}
const sidecar = (ms) => 50 + 40 * stroke(ms);

test('paw-vumj a run scene with no part seen plays the tracker\'s own points instead of nothing', () => {
  const half = (ms) => ms < 10000;   // the parts are seen in the first scene only
  const parts = { c1_hips: (ms) => (half(ms) ? [0.4, 0.45 - 0.02 * stroke(ms)] : null), c2_hips: (ms) => (half(ms) ? [0.5, 0.6 + 0.02 * stroke(ms)] : null) };
  const scenes = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }];
  const second = T.map((ms, i) => (ms >= 10000 ? i : -1)).filter((i) => i >= 0);
  const without = fusedChannel(runOf(parts, { scenes }), { aspect: A });
  assert.ok(second.every((i) => !(without.v[i] === without.v[i])), 'without the tracker\'s points the scene has no fused signal (it played nothing)');
  const f = fusedChannel(runOf(parts, { scenes, points: sidecar }), { aspect: A });
  const v = second.map((i) => f.v[i]);
  assert.ok(v.every((x) => x === x), 'every frame has a value');
  assert.ok(Math.abs(corr(v, second.map((i) => truth[i]))) > 0.95, 'and it is the stroke: ' + corr(v, second.map((i) => truth[i])));
  assert.equal(f.info[1].relations[0].id, 'primary');
  assert.equal(f.info[1].relations[0].label, "Tracker's choice");
  assert.deepEqual(f.info[1].relations[0].parts, [], 'a row of no part: nothing to paint');
});

test('paw-vumj unnamed parts that only wander do not outweigh the tracker\'s points', () => {
  const a = wander(3), b = wander(7);
  const parts = { penis: (ms, i) => [0.5 + 0.03 * a[i], 0.5 + 0.03 * b[i]], balls: (ms, i) => [0.5 + 0.03 * b[i], 0.55 + 0.03 * a[i]] };
  const old = fusedChannel(runOf(parts), { aspect: A });
  assert.ok(Math.abs(corr(Array.from(old.v), truth)) < 0.5, 'the parts alone are no stroke: ' + corr(Array.from(old.v), truth));
  const f = fusedChannel(runOf(parts, { points: sidecar }), { aspect: A });
  assert.ok(Math.abs(corr(Array.from(f.v), truth)) > 0.9, 'with the tracker\'s points the fused signal is the stroke: ' + corr(Array.from(f.v), truth));
  assert.ok(f.info[0].relations.find((r) => r.id === 'primary').share > 0.6, 'and the tracker\'s choice carries it');
});

test('paw-vumj two characters that carry the stroke keep the lead over tracker\'s points that do not', () => {
  const w = wander(11);
  const parts = { c1_hips: (ms) => [0.4, 0.45 - 0.02 * stroke(ms)], c1_torso: (ms) => [0.35, 0.35 - 0.02 * stroke(ms)], c2_hips: (ms) => [0.5, 0.6 + 0.02 * stroke(ms)], c2_torso: (ms) => [0.55, 0.45 + 0.02 * stroke(ms)] };
  const f = fusedChannel(runOf(parts, { points: (ms) => 50 + 40 * w[Math.round((ms * FPS) / 1000)] }), { aspect: A, derives: [{ acts: ['penetration'] }] });
  assert.ok(corr(Array.from(f.v), truth) > 0.95, 'the stroke, out up: ' + corr(Array.from(f.v), truth));
  assert.ok(f.info[0].relations.find((r) => r.id === 'primary').share < 0.1, 'the tracker\'s choice has next to no say');
});

test('paw-vumj the owner can leave the tracker\'s points out of the mix', () => {
  const parts = { c1_hips: (ms) => [0.4, 0.45 - 0.02 * stroke(ms)], c2_hips: (ms) => [0.5, 0.6 + 0.02 * stroke(ms)] };
  const r = runOf(parts, { points: sidecar });
  assert.ok(fusedChannel(r, { aspect: A }).info[0].relations.some((x) => x.id === 'primary'));
  assert.ok(!fusedChannel(r, { aspect: A, derives: [{ fuse: { exclude: ['primary'] } }] }).info[0].relations.some((x) => x.id === 'primary'));
});

test('paw-vumj a mix led by two characters goes the bodies\' way (farther apart = out) whatever the pick says, as the scene plays', () => {
  // the hips move apart on + (out); the sidecar's pick runs the other way up
  const parts = { c1_hips: (ms) => [0.4, 0.45 - 0.02 * stroke(ms)], c2_hips: (ms) => [0.5, 0.6 + 0.02 * stroke(ms)] };
  const notes = [{ code: 'primary', scene_index: 0, data: { chosen: 'proj' } }], extra = { proj: (ms) => 0.5 - 0.5 * stroke(ms) };
  for (const sign of [1, -1]) {
    const f = fusedChannel(runOf(parts, { scenes: [{ start_ms: 0, end_ms: 20000, sign }], notes, extra }), { aspect: A });
    assert.equal(f.info[0].orient, 'bodies');
    assert.ok(sign * corr(Array.from(f.v), truth) > 0.95, `played with scene sign ${sign}: out up (${sign * corr(Array.from(f.v), truth)})`);
  }
  // the sidecar's own distance between the characters is the same reading: it is followed
  const pair = { who_pair_proj: (ms) => 0.5 - 0.5 * stroke(ms) };
  const g = fusedChannel(runOf(parts, { extra: pair }), { aspect: A });
  assert.equal(g.info[0].orient, 'pick');
  assert.ok(corr(Array.from(g.v), truth) < -0.95, 'oriented like who_pair');
  // unnamed parts may be one body: the pick orients
  const u = fusedChannel(runOf({ penis: (ms) => [0.4, 0.45 - 0.02 * stroke(ms)], hips: (ms) => [0.5, 0.6 + 0.02 * stroke(ms)] }, { notes, extra }), { aspect: A });
  assert.equal(u.info[0].orient, 'pick');
});
