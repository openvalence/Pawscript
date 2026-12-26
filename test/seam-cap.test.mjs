// paw-actp: the realistic ceiling (lib/finish.js CEILING; never the device's, owner Dec 18) holds at every cut in what plays and exports. The one limiter (lib/fx limitSpans) only
// caps points a modifier changed, so a cut the Join judged clean (two whole strokes either side) kept the tracker's jump.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript, seamsHeld, CEILING } from '../src/lib/finish.js';
import { capSeams } from '../src/lib/join.js';
import { handScript } from '../src/lib/hand.js';
import { getProfile } from '../src/lib/analyze/profiles.js';
import { fromScenes } from './timeline-fixtures.mjs';

const CUT = 10000, FR = 1000 / 30;
/** Whole strokes 10..90 every 400 ms up to a top right before the cut; after it, whole strokes from a bottom 33 ms later. */
function slam() {
  const s = [];
  for (let t = CUT - 20 - 400 * 12, k = 0; t <= CUT - 20; t += 400, k++) s.push({ at: t, pos: k % 2 ? 10 : 90 });
  for (let t = CUT + 13, k = 0; t < 20000; t += 400, k++) s.push({ at: t, pos: k % 2 ? 90 : 10 });
  return s;
}
const speed = (a, b) => (Math.abs(b.pos - a.pos) * 1000) / (b.at - a.at);
/** The fastest step touching [cut - 2.5 frames, cut + 1.5 frames] (the seams experiment's neighborhood). */
const seam = (s, c = CUT) => Math.max(0, ...s.slice(1).map((b, i) => (b.at >= c - 2.5 * FR && s[i].at <= c + 1.5 * FR ? speed(s[i], b) : 0)));
const sc = (a, b) => ({ start_ms: a, end_ms: b, tags: ['anal', 'penetration'] });
const scenes = [sc(0, CUT), sc(CUT, 20000)];
const env = { profile: getProfile('generic') };   // 250 u/s: not what the script is held to
const CAP = CEILING.maxSpeed;

test('a clean cut the Join leaves alone still plays under the cap; away from it nothing moves', () => {
  const base = slam(), doc = { axes: { stroke: base }, scenes, timeline: fromScenes(scenes), fx: [], finish: null };
  assert.ok(seam(base) > 2000, 'the jump is there');
  const out = finalScript(doc, 'stroke', env);
  assert.ok(seam(out) <= CAP && seam(out) > 250, `seam ${seam(out).toFixed(0)} u/s`);
  assert.deepEqual(out.map((p) => p.at), base.map((p) => p.at), 'times stay');
  for (const p of out) if (Math.abs(p.at - CUT) > 1000) assert.ok(base.includes(p), `untouched at ${p.at}`);
  const moved = out.filter((p, i) => p.pos !== base[i].pos);
  assert.ok(moved.length >= 1 && moved.length <= 4, `only the seam gives way (${moved.length} points)`);
});

test('the joins off, the cap still holds at the cut', () => {
  const doc = { axes: { stroke: slam() }, scenes, timeline: fromScenes(scenes), fx: [], finish: { joins: { off: true } } };
  assert.ok(seam(finalScript(doc, 'stroke', env)) <= CAP);
});

test('a placed point always wins: one side placed, the other gives way; both placed, the cut is reported and nothing moves them', () => {
  const base = slam(), i = base.findIndex((p) => p.at > CUT), a = base[i - 1], b = base[i];
  const patch = (pts) => [{ id: 'p', kind: 'patch', t0: base[i - 2].at, t1: base[i + 1].at, params: { pts } }];
  const run = (fx) => { const hand = handScript(base, fx); return finalScript({ axes: { stroke: hand }, scenes, timeline: fromScenes(scenes), fx, finish: null }, 'stroke', env); };
  const one = run(patch([{ at: a.at, pos: a.pos }, { at: b.at, pos: 5 }]));   // a as it was: only b is placed
  assert.equal(one.find((p) => p.at === b.at).pos, 5, 'the placed point where it was dropped');
  assert.ok(seam(one) <= CAP, `the other side gave way: ${seam(one).toFixed(0)} u/s`);
  assert.deepEqual(seamsHeld(one), []);
  const both = run(patch([{ at: a.at, pos: 92 }, { at: b.at, pos: 5 }]));
  assert.deepEqual([both.find((p) => p.at === a.at).pos, both.find((p) => p.at === b.at).pos], [92, 5], 'both where they were dropped');
  const held = seamsHeld(both);
  assert.equal(held.length, 1);
  assert.equal(held[0].at, CUT);
  assert.ok(held[0].speed > 2000);
});

test('capSeams: a seam under the cap is left as it is (the same array)', () => {
  const s = [{ at: 0, pos: 10 }, { at: 400, pos: 90 }, { at: 800, pos: 10 }];
  assert.equal(capSeams(s, [400], { maxSpeed: 250 }).out, s);
});
