// A Detect cut he nudged one frame (",", ".") or dragged: a re-Detect lays Detect's original cut again beside his -> a sliver shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDetected } from '../src/features/timeline/shots.js';
import { shotsFromSaved, moveCut, nudgeCut } from '../src/features/timeline/shotlist.js';
const DUR = 36000;
const det = (...cuts) => shotsFromSaved([0, ...cuts].map((t, k, a) => ({ start_ms: t, end_ms: a[k + 1] ?? DUR, kind: null, transition: { in: null, out: null } })));
const cutsOf = (l) => l.slice(1).map((s) => s.start_ms);
test('re-Detect after he moved a Detect cut one frame does not add a 1-frame sliver', () => {
  let a = applyDetected([{ start_ms: 0, end_ms: DUR }], det(5000));
  a = moveCut(a, 1, 5033);                       // one frame later at 30 fps (what nudgeCut does)
  const b = applyDetected(a, det(5000));          // same Detect settings again
  assert.deepEqual(cutsOf(b), [5033], `got ${JSON.stringify(cutsOf(b))}: a ${cutsOf(b)[1] - cutsOf(b)[0]} ms shot`);
});
test('same through nudgeCut (the "." key) at 30 fps', () => {
  let a = applyDetected([{ start_ms: 0, end_ms: DUR }], det(5000));
  a = nudgeCut(a, 1, 1, 1000 / 30);
  const b = applyDetected(a, det(5000));
  assert.equal(b.length, 2, `cuts ${JSON.stringify(cutsOf(b))}`);
});
test('a dragged Detect cut: a re-Detect seeing it a little off does not lay a cut closer than the drag minimum (250 ms)', () => {
  let a = applyDetected([{ start_ms: 0, end_ms: DUR }], det(5000, 20000));
  a = moveCut(a, 1, 5200);
  const b = applyDetected(a, det(5100, 20000));
  assert.deepEqual(cutsOf(b), [5200, 20000]);
  assert.ok(b.every((s) => s.end_ms - s.start_ms >= 250));
});
