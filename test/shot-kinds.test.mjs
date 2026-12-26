// paw-b4iv item 5: the Tracking notice's left-out shots grouped by kind (the regions, shot kinds and flows of C7-C10 went with
// Task 6.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftOutGroups } from '../src/lib/track-plan.js';


test('item 5: the left-out shots grouped by kind and reason, numbered from 1', () => {
  const g = leftOutGroups([
    { action: 'skip', reason: 'cutaway: muted, nothing carried', sceneIdx: [3], seekMs: 3000 },
    { action: 'track', sceneIdx: [0] },
    { action: 'skip', reason: 'cutaway: muted, nothing carried', sceneIdx: [7], seekMs: 7000 },
    { action: 'skip', reason: 'blank: hold', sceneIdx: [0], seekMs: 0 },
  ]);
  assert.deepEqual(g, [{ kind: 'cutaway', why: 'muted, nothing carried', shots: [{ n: 4, at: 3000 }, { n: 8, at: 7000 }] }, { kind: 'blank', why: 'hold', shots: [{ n: 1, at: 0 }] }]);
});


// QA walk: "Nothing to track ... Make a shot plain (the act on screen) to track it": there is no "plain" control. The advice names
// the real one per kind (the ending word's None, the Cutaway menu's Not a cutaway), none for a blank.
test('the left-out advice names a control that exists', async () => {
  const { leftOutAdvice } = await import('../src/lib/track-plan.js');
  const g = (kind) => ({ kind, why: '', shots: [] });
  assert.equal(leftOutAdvice([g('outro')]), 'To track one, click its outro word and pick None.');
  assert.equal(leftOutAdvice([g('cutaway'), g('intro'), g('intro')]), 'To track one, right-click it, Cutaway › Not a cutaway, or click its intro word and pick None.');
  assert.equal(leftOutAdvice([g('blank')]), '');
  assert.doesNotMatch(leftOutAdvice([g('idle'), g('after')]), /plain/);
});
