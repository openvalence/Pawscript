// paw-23d4: offload.js turned a failed run into null, the same as "passed over": the panel's error branch for the knot
// events never ran, so the old setup's events stayed published and the strip stayed dimmed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOffload } from '../src/features/machine/offload.js';
import { params } from '../src/features/machine/physics.js';

test('a knots() run that throws rejects (not null): the caller can tell it from being passed over', async () => {
  const off = createOffload(), script = [{ at: 0, pos: 100 }, { at: 500, pos: 0 }];
  await assert.rejects(off.knots(script, null, { offsetMm: -15, strokeMm: 180 }, params()));
  // a passed-over ask still answers null, and the lane is free for the next one
  const empty = { mesh: { pos: new Float32Array(3) }, ix: [], tc: null };
  assert.deepEqual(await Promise.all([off.bulge(empty), off.bulge(empty), off.bulge(empty)]), [0, null, 0]);
  off.close();
});
