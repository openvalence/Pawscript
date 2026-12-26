// paw-mwzp.3: a re-track keeps the direction the owner set on the run it re-tracks (lib/polarity.js carryDirection).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryDirection } from '../src/lib/polarity.js';

const wave = (t0, t1, sign = 1, step = 200) => { const at = [], pos = []; for (let t = t0; t < t1; t += step) { at.push(t); pos.push(50 + sign * 40 * Math.sin(t / 300)); } return { at, pos }; };
const scenes = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }];
const run = (points, flips = []) => ({ range: { start: 0, end: 10000 }, scenes, flips, points });

test('a scene the owner flipped plays the same way after a re-track, whatever the new tracker guessed', () => {
  // the old run played scene 0 flipped (its points as they play), scene 1 as tracked and never decided
  const prev = run({ at: [...wave(0, 5000, -1).at, ...wave(5000, 10000, 1).at], pos: [...wave(0, 5000, -1).pos, ...wave(5000, 10000, 1).pos] }, [0]);
  const same = carryDirection(run(wave(0, 10000, 1)), () => ({ run: prev, stretches: [] }));
  assert.deepEqual(same, { flips: [0], stretches: [], decided: [0] }, 'new points agree with the old raw: flip to match what played');
  const opposite = carryDirection(run(wave(0, 10000, -1)), () => ({ run: prev, stretches: [] }));
  assert.deepEqual(opposite.flips, [], 'the new tracker already plays it the decided way');
  assert.deepEqual(opposite.decided, [0]);
});

test('flipped stretches are copied, scenes nobody decided are left alone, no old run = nothing', () => {
  const prev = run(wave(0, 10000, 1));
  const st = [[6000, 7000]];
  const out = carryDirection(run(wave(0, 10000, 1)), () => ({ run: prev, stretches: st }));
  assert.deepEqual(out, { flips: [], stretches: [[6000, 7000]], decided: [1] });
  assert.deepEqual(carryDirection(run(wave(0, 10000, 1)), () => null), { flips: [], stretches: [], decided: [] });
});
