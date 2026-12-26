// paw-a1vb (bug hunt #112): Describe again never lays the same act back over time he took off its section (End here, an edge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAutoActs, deletedActs } from '../src/features/timeline/auto-acts.js';
import { endBaseAt, baseSpans, moveBoundary } from '../src/features/timeline/marks.js';

const d = (acts, rating = 'explicit') => ({ tags: [], summary: { acts, positions: [], views: [], rating } });
const ORAL = d(['fellatio']), ANAL = d(['anal_penetration']), SAFE = d([], 'safe');
const sh = (...l) => l.map(([start_ms, end_ms, describe]) => ({ start_ms, end_ms, ...(describe && { describe }) }));
const spans = (m, dur) => baseSpans(m, dur).map((s) => [s.t0, s.t1, s.mark.tag]);

test('End here at 5000 on Describe\'s oral [0,6000): Describe again leaves his gap empty', () => {
  const S = sh([0, 6000, ORAL], [6000, 9000, SAFE]), dur = 9000;
  const marks = endBaseAt(applyAutoActs([], S, dur), 5000);
  assert.deepEqual(spans(marks, dur), [[0, 5000, 'MO1']]);
  assert.equal(applyAutoActs(marks, S, dur, [{ t0: 0, t1: 6000 }], deletedActs([])), null, 'Describe again on the shot');
  assert.equal(applyAutoActs(marks, S, dur), null, 'Describe all');
});

test('a start dragged in stays his; another act Describe now sees there is laid; time past the old section still is', () => {
  const S = sh([0, 6000, ORAL], [6000, 9000, SAFE]), dur = 9000;
  const m0 = applyAutoActs([], S, dur), id = m0[0].id;
  const later = moveBoundary(m0, id, 't0', 2000);
  assert.equal(applyAutoActs(later, S, dur), null, 'the [0,2000) he took off stays empty');
  const now = sh([0, 6000, ANAL], [6000, 9000, SAFE]);
  assert.deepEqual(spans(applyAutoActs(later, now, dur), dur), [[0, 2000, 'AN1'], [2000, 6000, 'MO1']], 'a new act is new information');
  const longer = sh([0, 6000, ORAL], [6000, 9000, ORAL]), ended = endBaseAt(m0, 5000);
  assert.deepEqual(spans(applyAutoActs(ended, longer, dur), dur), [[0, 5000, 'MO1'], [6000, 9000, 'MO1']], 'only the time he took off stays empty');
});
