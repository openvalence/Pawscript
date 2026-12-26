// paw-23d4: scriptDepth spread the whole script into Math.max. A long planned script (the Capstan planner's output is
// ~3-4k points a minute) past ~125k points threw RangeError from MachineSim.configure / startState / simulateKnots
// with Warmed start on: the Machine view froze and the knot events never updated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TOYS } from '../src/features/machine/toys.js';
import { paramsFor, MachineSim, scriptDepth, depthOf } from '../src/features/machine/physics.js';

const TOY = BUILTIN_TOYS.find((t) => t.id === 'b-knot'), RIG = { offsetMm: -15, strokeMm: 180 };
const script = Array.from({ length: 200000 }, (_, i) => ({ at: i * 10, pos: i % 2 ? 0 : 100 }));

test('scriptDepth on a 200k-point script: the deepest point, no RangeError', () => {
  assert.equal(scriptDepth(script, RIG, TOY), Math.min(depthOf(RIG, 0), TOY.usable_mm || TOY.length_mm));
});

test('configure with Warmed start light on a 200k-point script does not throw', () => {
  const P = { ...paramsFor('some', {}), bodyScale: 1, warmup: 'light' };
  assert.doesNotThrow(() => new MachineSim().configure(script, TOY, RIG, P));
});
