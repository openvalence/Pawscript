// paw-o3o6t, Make loop (doc.finish.loop): the end of the video joined to its start the way a Join smooths a cut (lib/join.js
// loopSeam): the end runs into the start, what plays first stays as it was; off changes nothing; a Tie hold over the seam keeps it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { loopSeam } from '../src/lib/join.js';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { base, moment, shots, T } from './timeline-fixtures.mjs';

const S = [];
for (let t = 0, k = 0; t < 29800; t += 400) S.push({ at: t, pos: k++ % 2 ? 100 : 0 });
S.push({ at: 29900, pos: 40 });   // the video ends mid-stroke: a stub
const SHOTS = shots([10000, 10000, 10000]);
const doc = (finish, marks = [base('AN1', 0)], fx = []) => ({ axes: { stroke: S }, fx, timeline: T({ shots: SHOTS, marks: normMarks(marks) }), finish });
const play = (finish, marks, fx) => finalScript(doc(finish, marks, fx));
const first = (s) => s.filter((p) => p.at < 15000), last = (s) => s.filter((p) => p.at >= 15000);

test('Make loop off (or never set) changes nothing', () => {
  const none = play({ joins: {} });
  assert.deepEqual(play({ joins: {}, loop: false }), none);
  assert.deepEqual(play({ joins: {}, loop: undefined }), none);
  assert.equal(loopSeam(S, 30000, { off: true }), S, 'Joins off: the seam is not joined either');
});

test('Make loop on: the end runs into the start (the stub goes), the start plays as before', () => {
  const off = play({ joins: {} }), on = play({ joins: {}, loop: true });
  assert.deepEqual(first(on), first(off), 'what plays first is untouched');
  assert.notDeepEqual(last(on), last(off), 'the end changes');
  assert.ok(!on.some((p) => p.at === 29900 && p.pos === 40), 'the stub before the seam is tidied as at a cut');
  assert.ok(on.at(-1).at < 30000 && on.every((p, i) => !i || p.at > on[i - 1].at), 'inside the video, in time order');
});

test('a Tie held over the seam: the loop leaves the held end alone', () => {
  let n = 0;
  const TIE = moment('tie', 25000), own = (m) => ownedFxFor(m, () => `fx${n++}`);
  const marks = [base('AN1', 0), TIE], fx = [own(TIE)];
  const held = play({ joins: {} }, marks, fx), looped = play({ joins: {}, loop: true }, marks, fx);
  assert.deepEqual(looped, held, 'tied to the end: no join across it');
  assert.equal(loopSeam(S, 30000, {}, { holds: [[0, 2000]] }), S, 'a hold over the start: the same');
});

test('an end rest the join tidies away: the device never sits on the last stroke and jumps; it moves into the start by the last ms', () => {
  const R = [];
  for (let t = 0, k = 0; t <= 17000; t += 500) R.push({ at: t, pos: k++ % 2 ? 90 : 10 });   // strokes until 17 s (17000: 90)
  for (let t = 17500; t <= 19900; t += 600) R.push({ at: t, pos: 50 });                     // a rest at 50 until 19.9 s
  const out = loopSeam(R, 20000, {});
  const tail = out.filter((p) => p.at > 17000);
  assert.ok(tail.length, `something after the last stroke: ${JSON.stringify(out.slice(-3))}`);
  assert.equal(out.at(-1).at, 19999, 'it reaches the video\'s last ms');
  assert.ok(Math.abs(out.at(-1).pos - R[0].pos) <= 20, `heading into the start (${out.at(-1).pos} -> ${R[0].pos})`);
  assert.deepEqual(out.filter((p) => p.at < 10000), R.filter((p) => p.at < 10000), 'the start untouched');
  const fin = finalScript({ axes: { stroke: R }, fx: [], timeline: T({ shots: shots([10000, 10000]), marks: normMarks([base('AN1', 0)]) }), finish: { joins: {}, loop: true } });
  assert.ok(fin.at(-1).at >= 19900, `played: no 3 s sit before the end (${JSON.stringify(fin.slice(-2))})`);
});
