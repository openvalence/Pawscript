import assert from 'node:assert/strict';
import test from 'node:test';
import { sceneIndexAt, splitAt, MIN_SHOT_MS } from '../src/features/timeline/scenes.js';
import { dragCut as moveCut } from '../src/features/timeline/shotlist.js';   // Task 2.4: the cut drag on the stored shots

const L = () => [
  { start_ms: 0, end_ms: 1000, loop: { kind: 'exact', period_frames: 72 }, describe: { summary: { species: ['wolf'] } } },
  { start_ms: 1000, end_ms: 3000 }, { start_ms: 3000, end_ms: 4000 }];
const ok = (l) => l.every((s, i) => (i ? s.start_ms === l[i - 1].end_ms : s.start_ms === 0) && s.end_ms > s.start_ms);

test('index', () => { assert.equal(sceneIndexAt(L(), 1000), 1); assert.equal(sceneIndexAt(L(), 4000), 2); assert.equal(sceneIndexAt(L(), -1), -1); });
test('split', () => {
  const r = splitAt(L(), 400, 33);
  assert.ok(ok(r)); assert.equal(r.length, 4);
  assert.ok(!r[0].loop && !r[1].loop && r[0].describe && r[1].describe);
  assert.equal(splitAt(L(), 1000), null); assert.equal(splitAt(L(), 10, 33), null);
});
test('moveCut', () => {
  let r = moveCut(L(), 1, 1500, 33);
  assert.ok(ok(r)); assert.equal(r[0].end_ms, 1500);
  assert.equal(moveCut(L(), 1, -50, 10)[0].end_ms, MIN_SHOT_MS, 'paw-jfwv: stops MIN_SHOT_MS short of the neighboring cut');
  assert.equal(moveCut(L(), 2, 9999, 10)[2].start_ms, 4000 - MIN_SHOT_MS);
  assert.equal(moveCut(L(), 0, 5), null);
});

// Task 2.2: the scene-structure writers (scene merges, joins, takes, offers, the loop join) are gone with shots.js's scene level and
// regions.js (Task 6.3); the readers are off the scenes view (timeline.test.mjs greps the rest)
test('no scene merge / join / take / offer writer left anywhere', async () => {
  const { grepSrc } = await import('./timeline-fixtures.mjs');
  const re = /(mergeScenes|mergeScenesIn|splitScene|setTake|setTakeOn|acceptOffer|dropOffer|joinSelected|ownScene|mergeSelected|joinLoopMoves|extendTo|carryAcross)\(/;
  assert.deepEqual(grepSrc(re), []);
});
