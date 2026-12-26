// Push in / Pull out over tracked motion (owner Dec 18: "they want to make strokes, not a single direction action, so a way
// to track or tune the data so it's actually just from 0 to 100 or 100 to 0 (or somewhere between)"): over a run the
// effect follows the trace under it, made one-way (isotonic fit), its own start..end mapped onto from..to; a hold stays a
// hold, noise creep is no staircase; no run (or too little motion) plays the plain push as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, pushFollow, pushKeys, fxParams, FOLLOW } from '../src/lib/fx.js';
import { posAt, isValid } from '../src/lib/core/script.js';
import { resolveTracked } from '../src/features/timeline/mods-tracked.js';

const PULL = (id, t0, t1, o = {}) => ({ id, kind: 'pullout', t0, t1, params: {}, ...o });
const PUSH = (id, t0, t1, o = {}) => ({ id, kind: 'insertion', t0, t1, params: {}, ...o });
/** A trace sampled every 33 ms from f(t) over [0, 30 s], strokes 20 <-> 80 outside [a, b]. */
const trace = (f, a = 10000, b = 20000) => { const s = []; for (let t = 0; t <= 30000; t += 33) s.push({ at: t, pos: Math.round(t < a || t > b ? (Math.floor(t / 400) % 2 ? 80 : 20) : f(t)) }); return s; };
const inside = (s, a, b) => s.filter((p) => p.at >= a && p.at <= b);
const oneWay = (s, dir) => s.every((p, i) => !i || dir * (p.pos - s[i - 1].pos) >= 0);
const spread = (s) => Math.max(...s.map((p) => p.pos)) - Math.min(...s.map((p) => p.pos));
/** What plays every 50 ms over [a, b]. */
const plays = (s, a, b) => { const o = []; for (let t = a; t <= b; t += 50) o.push({ at: t, pos: posAt(s, t) }); return o; };
/** Staged (held at `lo` before t0): from `lo` out to halfway over 1 s, held 1 s (with a small wiggle), out the rest over 1 s, held. */
const staged = (lo, hi, t0 = 10000) => (t) => {
  const u = t - t0, mid = (lo + hi) / 2;
  return u < 0 ? lo : u < 1000 ? lo + (mid - lo) * (u / 1000) : u < 2000 ? mid + 2 * Math.sin(u / 50) : u < 3000 ? mid + (hi - mid) * ((u - 2000) / 1000) : hi;
};

test('a Pull out over a trace that strokes on the way out: one way, monotone, from where it starts to out', () => {
  const base = trace((t) => 10 + (80 * (t - 10000)) / 6000 + 15 * Math.sin((2 * Math.PI * t) / 600), 10000, 16000);
  const out = applyFx(base, [PULL('p', 10000, 16000, { follow: true })]), mid = inside(out, 10000, 16000);
  assert.ok(isValid(out));
  assert.ok(oneWay(mid, 1), 'never goes back in');
  assert.ok(Math.abs(mid[0].pos - posAt(base, 10000)) <= 1, 'starts where the trace is'); assert.equal(mid.at(-1).pos, 100, 'ends out');
  // it follows the pull's own pace (half way about half way through), not the plain push's (held, then late)
  assert.ok(Math.abs(posAt(out, 13000) - 55) <= 15, `half way at ${posAt(out, 13000)}`);
  assert.notDeepEqual(out, applyFx(base, [PULL('p', 10000, 16000)]));
});

test('staged pull out (out to 50, hold 1 s, out to 100): the hold survives where the motion holds', () => {
  const base = trace(staged(0, 100), 0, 30000), out = applyFx(base, [PULL('p', 10000, 14000, { follow: true })]);
  const hold = plays(out, 11150, 11850);
  assert.ok(oneWay(inside(out, 10000, 14000), 1) && oneWay(plays(out, 10000, 14000), 1));
  assert.ok(spread(hold) <= 1, `held: ${hold.map((p) => p.pos)}`);
  assert.ok(Math.abs(hold[0].pos - 50) <= 4, `held half way: ${hold[0].pos}`);
  assert.ok(posAt(out, 10500) > 10 && posAt(out, 10500) < 40, 'the first stage on its time');
  assert.ok(posAt(out, 12500) > 60 && posAt(out, 12500) < 90, 'the second stage on its time');
  assert.equal(posAt(out, 13500), 100);
  // his levels: to 60 = the same stages, out to 60 with the hold at 30
  const part = pushFollow(base, 10000, 14000, 0, 60).map(([u, pos]) => ({ at: 10000 + u * 4000, pos }));
  assert.ok(Math.abs(posAt(part, 11500) - 30) <= 3 && Math.abs(posAt(part, 13500) - 60) < 0.5, `${posAt(part, 11500)} ${posAt(part, 13500)}`);
});

test('noise creep is no staircase: a noisy hold with a slow drift stays one level', () => {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const f = staged(0, 100), base = trace((t) => f(t) + (t > 11000 && t < 12000 ? 5 * rnd() + (3 * (t - 11000)) / 1000 : 0), 0, 30000);   // +-2.5 noise, 3 pos/s drift
  const k = pushFollow(base, 10000, 14000, 0, 100);
  const lv = k.filter(([u]) => u * 4000 + 10000 > 11150 && u * 4000 + 10000 < 11850).map(([, p]) => p);
  assert.ok(!lv.length || Math.max(...lv) - Math.min(...lv) <= 1, `one level: ${lv}`);
  const out = plays(applyFx(base, [PULL('p', 10000, 14000, { follow: true })]), 11150, 11850);
  assert.ok(spread(out) <= 1, `${out.map((p) => p.pos)}`);
  assert.ok(FOLLOW.holdPos > 0 && FOLLOW.gapMs > 0);
});

test('Push in mirrors it: never back out, the hold half way', () => {
  const f = staged(0, 100), base = trace((t) => 100 - f(t), 0, 30000), out = applyFx(base, [PUSH('i', 10000, 14000, { follow: true })]);
  assert.ok(oneWay(inside(out, 10000, 14000), -1));
  assert.ok(spread(plays(out, 11150, 11850)) <= 1 && Math.abs(posAt(out, 11500) - 50) <= 4, String(posAt(out, 11500)));
  assert.equal(posAt(out, 13500), 0);
});

test('no motion to read: the plain push, exactly as before', () => {
  const flat = [{ at: 0, pos: 10 }, { at: 30000, pos: 10 }];
  assert.deepEqual(applyFx(flat, [PULL('p', 10000, 20000, { follow: true })]), applyFx(flat, [PULL('p', 10000, 20000)]), 'a hold under it');
  assert.equal(pushFollow(flat, 10000, 20000, 10, 100), null);
  // strokes with no trend: nothing one-way to follow
  const strokes = trace(() => 0, 0, 0);
  assert.equal(pushFollow(strokes, 10000, 20000, 20, 100), null);
  assert.deepEqual(applyFx(strokes, [PULL('p', 10000, 20000, { follow: true })]), applyFx(strokes, [PULL('p', 10000, 20000)]));
  // moving the other way: nothing to follow either
  assert.equal(pushFollow(trace((t) => 100 - (t - 10000) / 100), 10000, 20000, 0, 100), null);
});

test('resolveTracked: a Push in / Pull out follows when a run is under it; no run, or his own timing: the plain push', () => {
  const run = { id: 'r', channels: {} }, m = PULL('p', 1000, 5000);
  assert.equal(resolveTracked([m], () => run).list[0].follow, true);
  const none = [m];
  assert.equal(resolveTracked(none, () => null).list, none, 'no run: the same list, nothing follows');
  assert.ok(!resolveTracked([PULL('p', 1000, 5000, { params: { push: 0.4 } })], () => run).list[0].follow, 'his timing wins');
  assert.ok(!resolveTracked([PULL('p', 1000, 5000, { params: { popAt: 0.6 } })], () => run).list[0].follow);
  assert.equal(resolveTracked([PULL('p', 1000, 5000, { params: { from: 20, to: 70 } })], () => run).list[0].follow, true, 'levels are his, timing the motion');
  assert.ok(!resolveTracked([{ ...m, muted: true }], () => run).list[0].follow);
  assert.ok(!resolveTracked([{ id: 'k', kind: 'knotting', t0: 0, t1: 1, params: {} }], () => run).list[0].follow, 'only a push / pull');
  // a SAM-measured one plays on the measured depth, one way: live, not muted
  const v = { t: [], v: [] }, c = { t: [], v: [] };
  for (let t = 0; t < 6000; t += 33) { v.t.push(t); v.v.push(t < 2000 ? 1 : t > 4000 ? 0 : 1 - (t - 2000) / 2000); c.t.push(t); c.v.push(1); }
  const sam = { id: 's', channels: { sem_c2_penis_in: v, sem_c2_penis_in_conf: c } }, src = PULL('p', 1000, 5000, { src: { run: 's', ch: 'sem_c2_penis_in' } });
  const r = resolveTracked([src], () => null, () => [sam]);
  assert.equal(r.by.get('p').measured, true); assert.ok(!r.list[0].muted); assert.equal(r.list[0].follow, true);
});

test('a push that follows is parametric: his level goes, then comes back', () => {
  const base = trace(staged(0, 100), 0, 30000), p = fxParams(PULL('p', 10000, 14000));
  // parametric: an edit and its undo (the params as they were) play the same points as before, nothing baked
  const a = applyFx(base, [PULL('p', 10000, 14000, { follow: true })]);
  assert.notDeepEqual(applyFx(base, [PULL('p', 10000, 14000, { follow: true, params: { to: 70 } })]), a);
  assert.deepEqual(applyFx(base, [PULL('p', 10000, 14000, { follow: true, params: {} })]), a);
  assert.deepEqual(pushKeys(p, 0, 100), pushKeys(fxParams(PULL('p', 0, 1)), 0, 100));
});
