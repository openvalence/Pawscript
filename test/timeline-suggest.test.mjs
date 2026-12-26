// read.js tagSpansOf (Track's span labels from the timeline; suggestWhat / suggestWhere went in Task 2.1 with the quick bar's
// chips); scenes.js coverage / sceneStatus (the Scenes panel's run status).
import assert from 'node:assert/strict';
import test from 'node:test';
import { tagSpansOf } from '../src/features/timeline/read.js';
import { coverage, sceneStatus } from '../src/features/timeline/scenes.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { T, shots, base, mod } from './timeline-fixtures.mjs';

const S = (t0, t1, tags = [], extra = {}) => ({ start_ms: t0, end_ms: t1, tags, ...extra });

test('tagSpansOf: an ending / blank -> idle, a carried cutaway -> carry, an orgasm / Orgasm modifier -> no label, an idle base over part of a shot -> idle, manual wins', () => {
  const t = T({
    shots: shots([1000, 2000, 1000, 2000, 1000, 1000, 1000], [{ kind: 'still', ending: 'intro' }, {}, { cutaway: 'scene' }, {}, { cutaway: 'scene' }, { kind: 'blank' }, { ending: 'after' }]),
    marks: normMarks([base('AN1', 1000, { t1: 6000 })]),             // the cutaway at 3-4 s is under it, the one at 6-7 s is not
    fx: [{ id: 'o', kind: 'orgasm', t0: 5000, t1: 6000, params: {} }],
  });
  assert.deepEqual(tagSpansOf(t), [
    { start_ms: 0, end_ms: 1000, state: 'idle' },                    // his Intro (a guessed one is tracked: no label)
    { start_ms: 3000, end_ms: 4000, state: 'carry' },
    { start_ms: 7000, end_ms: 8000, state: 'idle' },                 // blank
    { start_ms: 8000, end_ms: 9000, state: 'idle' },                 // his After ending on the shot
  ], 'the cutaway with no action under it is muted: no label');
  assert.deepEqual(tagSpansOf(t, [{ start_ms: 500, end_ms: 1500, state: 'active' }]).slice(0, 2), [
    { start_ms: 0, end_ms: 500, state: 'idle' }, { start_ms: 500, end_ms: 1500, state: 'active' }], 'a manual label trims the derived one');
  const one = (o) => tagSpansOf(T({ shots: shots([4000]), ...o }));
  assert.deepEqual(one({ marks: normMarks([base('AN1', 0), base('idle', 1000, { t1: 2000 }), base('AN1', 2000)]) }), [{ start_ms: 1000, end_ms: 2000, state: 'idle' }], 'an idle base over part of the shot');
  assert.deepEqual(one({ marks: normMarks([base('AN1', 0), mod('orgasm', 3000, 6000)]) }), [], 'an Orgasm modifier: no label');
  assert.deepEqual(one({ marks: normMarks([base('presenting', 0), mod('finish', 0, 4000)]) }), [], 'a Finish is tracked like normal: no label');
  assert.deepEqual(tagSpansOf(T()), []);
});

test('coverage / sceneStatus: accepted when the axis covers half, else ghost, else none', () => {
  const P = (...at) => at.map((t) => ({ at: t, pos: 50 }));
  assert.equal(coverage(P(0, 500, 1000), 0, 1000), 1);
  assert.equal(coverage(P(0, 500, 4000, 4500), 0, 5000), 0.2, 'a gap over 2 s is not covered');
  assert.equal(coverage(P(-500, 1500), 0, 1000), 1, 'points around the span');
  assert.equal(coverage([], 0, 1000), 0);
  const sc = S(0, 1000);
  assert.deepEqual(sceneStatus(sc, P(0, 900)), { state: 'accepted', cover: 0.9 });
  assert.deepEqual(sceneStatus(sc, [], { script: P(0, 250) }), { state: 'ghost', cover: 0.25 });
  assert.deepEqual(sceneStatus(sc, []), { state: 'none', cover: 0 });
});
