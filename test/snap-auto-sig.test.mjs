// paw-a1vb (bug hunt #115): frame snapping moves Describe's untouched sections and they stay Describe's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAutoActs, autoIds, forgetAct, deletedActs } from '../src/features/timeline/auto-acts.js';
import { edgesOnFrames } from '../src/features/timeline/scenes.js';
import { baseSpans, moveBoundary, deleteMark } from '../src/features/timeline/marks.js';

const d = (acts, rating = 'explicit') => ({ tags: [], summary: { acts, positions: [], views: [], rating } });
const ORAL = d(['fellatio']), ANAL = d(['anal_penetration']);
const spans = (m, dur) => baseSpans(m, dur).map((s) => [s.t0, s.t1, s.mark.tag]);

test('an off-frame cut snapped: Describe\'s untouched sections stay Describe\'s; one he edited stays his', () => {
  const dur = 9000, grid = 1000 / 30;
  const shots = [{ start_ms: 0, end_ms: 3010, describe: ORAL }, { start_ms: 3010, end_ms: 9000, describe: ANAL }];
  const marks = applyAutoActs([], shots, dur);
  assert.equal(autoIds(marks, dur).size, 2);
  const r = edgesOnFrames({ shots, marks, fx: [], loops: [] }, grid);
  assert.deepEqual(spans(r.marks, dur), [[0, 3000, 'MO1'], [3000, 9000, 'AN1']]);
  assert.equal(autoIds(r.marks, dur).size, 2, 'both still Describe\'s');
  const swapped = r.shots.map((s, i) => ({ ...s, describe: i ? ORAL : ANAL }));
  assert.deepEqual(spans(applyAutoActs(r.marks, swapped, dur), dur), [[0, 3000, 'AN1'], [3000, 9000, 'MO1']], 'a re-Describe refreshes them');
  const his = moveBoundary(marks, marks[1].id, 't1', 8000);   // he ended the anal one at 8 s
  const h = edgesOnFrames({ shots, marks: his }, grid);
  assert.deepEqual([...autoIds(h.marks, dur)], [marks[0].id], 'his stays his');
});

test('an off-frame cut snapped: a section he deleted is not laid back by a re-Describe', () => {
  const dur = 9000, grid = 1000 / 30;
  const shots = [{ start_ms: 0, end_ms: 3010, describe: ORAL }, { start_ms: 3010, end_ms: 9000, describe: ANAL }];
  const marks = applyAutoActs([], shots, dur), cleared = forgetAct([], marks[0]);
  const r = edgesOnFrames({ shots, marks: deleteMark(marks, marks[0].id) }, grid);
  const again = applyAutoActs(r.marks, r.shots, dur, [{ t0: 0, t1: dur }], deletedActs(cleared)) ?? r.marks;
  assert.deepEqual(spans(again, dur), [[3000, 9000, 'AN1']]);
});
