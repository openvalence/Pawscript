// Owner, 2026-12-26: "for anchors, perhaps they are less of 0 100 they just mark the bottom of a stroke, so they don't mess with range".
// An anchor set now (turn: true) says where a stroke turns and which way up, and no depth changes for it. One without `turn` (every project
// saved before, and "Set the depth too") does what it did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorDepth, anchorPoints, anchorWord, anchorsOf, marksTeach, putAnchor, shotAnchors } from '../src/lib/anchors.js';
import { rangePlan } from '../src/lib/autorange.js';
import { fromScenes } from './timeline-fixtures.mjs';

// strokes of 1 s between 20 and 70, a deeper one (5) at 4000
const P = Array.from({ length: 13 }, (_, k) => [k * 500, k % 2 ? 70 : k === 8 ? 5 : 20]);
const levels = (Q) => Q.map((q) => q[1]).sort((a, b) => a - b);
const turn = (ms, pos) => ({ ms, pos, turn: true });

test('a bottom or a top moves its turn onto the frame and leaves every depth alone', () => {
  const R = anchorPoints(P, [turn(2200, 0)]);
  assert.deepEqual(levels(R), levels(P));
  assert.deepEqual(R.filter((q) => q[0] > 1000 && q[0] < 3500), [[1500, 70], [2200, 20], [2500, 70], [3000, 20]]);
  assert.deepEqual(levels(anchorPoints(P, [turn(1600, 100), turn(3100, 0)])), levels(P));
  assert.deepEqual(anchorPoints(P, [turn(2000, 0), turn(2500, 100)]), P, 'on its turns already: nothing changes');
  // the same frames as depth marks do scale, as before
  assert.equal(Math.max(...anchorPoints(P, [{ ms: 2500, pos: 100 }]).map((q) => q[1])), 100);
});
test('the direction still follows it: anchors on the other turns turn the strokes over', () => {
  const R = anchorPoints(P, [turn(2500, 0)]);
  assert.deepEqual(R.map((q) => q[1]), P.map((q) => 100 - q[1]));
});
test('a bottom where the points have none, and a hold: a point as deep as its nearest bottom, never at 0', () => {
  const slow = [[0, 20], [500, 70], [1000, 20], [4000, 70], [4500, 20]], R = anchorPoints(slow, [turn(1000, 0), turn(1400, 0)]);
  assert.equal(R.find((q) => q[0] === 1400)[1], 20);
  assert.equal(Math.min(...R.map((q) => q[1])), 20);
});

const t = Array.from({ length: 300 }, (_, i) => (i * 1000) / 30), v = t.map((ms) => Math.cos((2 * Math.PI * ms) / 1000) * (ms < 5000 ? 1 : 0.5)), ends = [Math.min(...v), Math.max(...v)];
test('the fused scale: a turn has no say in it, and turns the shot over when it sits on the other kind', () => {
  const small = (ms, y) => ({ ms, y, turn: true });
  assert.equal(marksTeach(t, v, [small(7500, 0), small(8000, 1)], ends, { periodMs: 1000 }), null, 'the automatic scale stands: the small strokes stay small');
  assert.ok(marksTeach(t, v, [{ ms: 7500, y: 0 }], ends, { periodMs: 1000 }).map, 'the same frame as a depth mark sets it');
  const f = marksTeach(t, v, [small(2000, 0)], ends, { periodMs: 1000 }), u = f.map(v);
  assert.equal(f.flipped, true);
  v.forEach((x, k) => assert.ok(Math.abs(u[k] - (1 - (x - ends[0]) / (ends[1] - ends[0]))) < 1e-9));
  assert.deepEqual(f.info.ends, { lo: 'automatic', hi: 'automatic' });
  // beside a depth mark it does not pull the scale either
  const one = marksTeach(t, v, [{ ms: 2500, y: 0 }, { ms: 3000, y: 1 }], [-2, 2], { periodMs: 1000 }), both = marksTeach(t, v, [{ ms: 2500, y: 0 }, { ms: 3000, y: 1 }, small(7500, 0)], [-2, 2], { periodMs: 1000 });
  assert.deepEqual([...both.map(v)], [...one.map(v)]);
});
test('Autorange: the band stays as the policy says', () => {
  const script = Array.from({ length: 80 }, (_, k) => ({ at: 100 + k * 240, pos: k % 2 ? 70 : 40 }));
  const plan = (anchors) => rangePlan(fromScenes([{ start_ms: 0, end_ms: 20000, tags: ['penetration'], ...(anchors ? { anchors } : {}) }]), script, { linked: () => true })[0];
  const free = plan(null), turns = plan([turn(2000, 0), turn(2500, 100)]), deep = plan([{ ms: 2000, pos: 0 }]);
  assert.deepEqual(turns.pieces, free.pieces);
  assert.ok(free.lo > 0 && deep.pieces.every((p) => p.lo === 0));
});
test('the keys: a new bottom / top is a turn, the depth pair says a depth, the same again takes it off, the other replaces it; one switch between them', () => {
  const S0 = [{ start_ms: 0, end_ms: 9000 }], a = putAnchor(S0, 1000, 0), one = (l) => shotAnchors(l[0]);
  assert.deepEqual(one(a.list), [{ ms: 1000, pos: 0, turn: true }]);
  const d = putAnchor(a.list, 1000, 0, 1, null, true);
  assert.equal(d.did, 'replace');
  assert.deepEqual(one(d.list), [{ ms: 1000, pos: 0 }]);
  assert.equal(putAnchor(d.list, 1000, 0, 1, null, true).did, 'remove');
  assert.equal(putAnchor(a.list, 1000, 0).did, 'remove');
  assert.deepEqual(one(anchorDepth(a.list, one(a.list)[0], true)), [{ ms: 1000, pos: 0 }]);
  assert.deepEqual(one(anchorDepth(d.list, one(d.list)[0], false)), [{ ms: 1000, pos: 0, turn: true }]);
  assert.deepEqual(putAnchor(S0, 1000, 50).list[0].anchors, [{ ms: 1000, pos: 50 }], 'the middle is a depth');
  assert.deepEqual(anchorsOf({ shots: JSON.parse(JSON.stringify(a.list)) }), [{ shot: 0, ms: 1000, pos: 0, turn: true }], 'saved and read again');
  assert.deepEqual([{ pos: 0, turn: true }, { pos: 100, turn: true }, { pos: 0 }, { pos: 100 }, { pos: 50 }].map(anchorWord), ['bottom', 'top', 'fully in', 'fully out', 'middle']);
});
