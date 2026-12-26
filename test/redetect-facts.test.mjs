// A re-Detect that no longer sees a cut of its own merges the shot after it away (shots.js applyDetected). His facts on that shot
// (its cutaway, type, ending, angle / X-ray) keep the cut: it is his from then on. A describe on it goes onto the merged shot
// when that has none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDetected } from '../src/features/timeline/shots.js';
import { shotsFromSaved, setCutaway, setShotEnding, setShotType, untouchedCut } from '../src/features/timeline/shotlist.js';
const DUR = 30000;
const det = (...cuts) => shotsFromSaved([0, ...cuts].map((t, k, a) => ({ start_ms: t, end_ms: a[k + 1] ?? DUR, kind: null, transition: { in: null, out: null } })));
const cutsOf = (l) => l.slice(1).map((s) => s.start_ms);
const first = () => applyDetected([{ start_ms: 0, end_ms: DUR }], det(10000, 20000));
for (const [what, edit, read] of [
  ['cutaway', (l) => setCutaway(l, 1, 'scene'), (s) => s.cutaway],
  ['type', (l) => setShotType(l, 1, 'reciprocal'), (s) => s.type],
  ['ending', (l) => setShotEnding(l, 1, 'none'), (s) => s.ending],
]) {
  test(`a re-Detect that no longer sees the cut keeps it when the shot after it has his ${what}`, () => {
    const a = edit(first()), want = read(a[1]);
    const b = applyDetected(a, det(20000));
    assert.deepEqual(cutsOf(b), [10000, 20000]);
    assert.deepEqual(read(b[1]), want);
    assert.ok(!untouchedCut(b[1]), 'the kept cut is his now');
    assert.deepEqual(cutsOf(applyDetected(b, det(20000))), [10000, 20000], 'and stays on the next re-Detect');
  });
}
test('the same fact on both shots: the cut goes (nothing of his is lost)', () => {
  const a = setShotType(setShotType(first(), 0, 'reciprocal'), 1, 'reciprocal');
  const b = applyDetected(a, det(20000));
  assert.deepEqual(cutsOf(b), [20000]);
  assert.equal(b[0].type, 'reciprocal');
});
test('a describe on the merged shot goes onto the shot it merges into when that has none', () => {
  const a = first().map((s, k) => (k === 1 ? { ...s, describe: { summary: { acts: ['licking'] } } } : s));
  const b = applyDetected(a, det(20000));
  assert.deepEqual(cutsOf(b), [20000]);
  assert.deepEqual(b[0].describe, { summary: { acts: ['licking'] } });
});
