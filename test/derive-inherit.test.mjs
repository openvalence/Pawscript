// paw-mwzp.3 (D13): a run's settings on a shot follow the shot's setting by setting; old (unmarked) entries play as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveOf, withDerive, ownKeys, shotsFor } from '../src/lib/rederive.js';

const shot = { start_ms: 0, end_ms: 1000, derive: { smart: true, fuse: { prior: 0.3 } } };

test('an old entry (no mark) replaces the shot wholesale, exactly as before', () => {
  const old = { ...shot, derives: { r1: { smart: true } } };
  assert.deepEqual(deriveOf(old, 'r1'), { smart: true }, 'the shot fusion is NOT inherited by an old entry');
  assert.deepEqual(deriveOf({ ...shot, derives: { r1: {} } }, 'r1'), {}, '{} = as tracked on purpose');
});

test('a written entry holds only what differs and follows the shot for the rest', () => {
  const s1 = withDerive(shot, 'r1', { smart: true, fuse: { prior: 0.3, pin: ['hips'] } });
  assert.deepEqual(s1.derives.r1, { inherit: true, fuse: { prior: 0.3, pin: ['hips'] } });
  assert.deepEqual(deriveOf(s1, 'r1'), { smart: true, fuse: { prior: 0.3, pin: ['hips'] } });
  assert.deepEqual(ownKeys(s1, 'r1'), ['fuse']);
  // the shot changes Smart stroke: the run follows (it never set it)
  const s2 = { ...s1, derive: { ...s1.derive, smart: false } };
  assert.equal(deriveOf(s2, 'r1').smart, false);
  // a setting the run turns back to as tracked while the shot has it: null, not inherited
  const s3 = withDerive(shot, 'r1', { smart: true });
  assert.deepEqual(s3.derives.r1, { inherit: true, fuse: null });
  assert.deepEqual(deriveOf(s3, 'r1'), { smart: true });
  // drop: the run stops setting fuse, so it follows the shot again
  assert.deepEqual(deriveOf(withDerive(s3, 'r1', deriveOf(s3, 'r1'), { drop: ['fuse'] }), 'r1'), shot.derive);
  assert.equal(shotsFor([s1], 'r1')[0].derive.fuse.pin[0], 'hips');
});

test('re-writing an old entry with its own effective derive keeps playback identical', () => {
  const old = { ...shot, derives: { r1: { smart: true } } };
  assert.deepEqual(deriveOf(withDerive(old, 'r1', deriveOf(old, 'r1')), 'r1'), { smart: true });
  assert.equal(withDerive({ start_ms: 0, end_ms: 1 }, 'r1', null).derives, undefined, 'no shared derive, as tracked: no entry');
});
