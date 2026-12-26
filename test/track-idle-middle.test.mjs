// paw-t09g: what Track and the readers after it ask of a shot is asked of the marks over the span, not of the mark at the shot's middle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, shots, base } from './timeline-fixtures.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { shotSkip, shotEnding, shotActIds, shotCarried, tagSpansOf } from '../src/features/timeline/read.js';
import { planTracks } from '../src/lib/track-plan.js';
import { rangePlan } from '../src/lib/autorange.js';

const HA1 = { path: pathOfAct('HA1') }, opts = { trackerId: 'x', trackers: [{ id: 'x', roi: 'none' }], force: true, panelOnly: true };
// one 4 s shot, then a 100 s one: a handjob over its first 5 s, idle on
const long = () => T({ shots: shots([4000, 100000]), marks: normMarks([base('idle', 0), base('HA1', 4000, HA1), base('idle', 9000)]) });
const plan = (t, t0, t1) => planTracks(t, { ...opts, range: { t0, t1 } }).map((x) => [x.sceneIdx, x.action, x.segments]);

test('T over an action at the start of a shot that is idle at its middle tracks it; over its idle part it is idle', () => {
  const t = long();
  assert.deepEqual(plan(t, 4000, 9000), [[[1], 'track', [[4000, 9000]]]]);
  assert.deepEqual(plan(t, 20000, 60000), [[[1], 'skip', []]], 'his Idle stays untracked');
  assert.deepEqual(plan(t, 4000, 104000), [[[1], 'track', [[4000, 104000]]]], 'the whole shot: its action is in it');
  assert.equal(shotSkip(t, 0), 'idle: nothing to track, generated');
});
test('the request holds only the idle part, and the shot reads as its action (autorange, fusion)', () => {
  const t = long();
  assert.deepEqual(tagSpansOf(t).filter((x) => x.end_ms > 4000), [{ start_ms: 9000, end_ms: 104000, state: 'idle' }]);
  assert.equal(shotEnding(t, 1), null);
  assert.ok(shotActIds(t, 1).includes('masturbation') || shotActIds(t, 1).includes('handjob'), shotActIds(t, 1).join());
  const pts = []; for (let k = 0; k <= 16; k++) pts.push({ at: 4000 + k * 300, pos: k % 2 ? 90 : 10 });
  assert.notEqual(rangePlan(t, pts)[1].rule, 'rest', 'its strokes are not flattened to rest');
});
test('a stretch no mark holds, in a shot idle at its middle, is tracked when asked for', () => {
  const t = T({ shots: shots([100000]), marks: normMarks([base('idle', 9000)]) });
  assert.deepEqual(plan(t, 0, 5000), [[[0], 'track', [[0, 5000]]]]);
  assert.deepEqual(tagSpansOf(t, [], 0, 5000), [{ start_ms: 9000, end_ms: 100000, state: 'idle' }]);
  assert.equal(shotSkip(t, 0), 'idle: nothing to track, generated', 'the whole shot: idle, as before');
});
test('a quiet end shot with an action at its start is his: no "after" is guessed over it', () => {
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } }, AN1 = { path: pathOfAct('AN1') };
  const t = (t1) => T({ shots: shots([4000, 60000], [{}, quiet]), marks: normMarks([base('AN1', 0, { ...AN1, t1: 4000 }), base('HA1', 4000, { ...HA1, t1 })]) });
  assert.equal(shotSkip(t(9000), 1), '');
  assert.equal(shotEnding(t(4200), 1), 'after', 'an action a few frames past the cut is not the shot\'s');
});
test('a cutaway is carried only by the action at its middle, as before', () => {
  const t = (t1) => T({ shots: shots([4000, 4000, 4000], [{}, { cutaway: 'scene' }, {}]), marks: normMarks([base('HA1', 0, { ...HA1, t1 })]) });
  assert.deepEqual([shotCarried(t(5000), 1), shotCarried(t(7000), 1)], [false, true]);
});
