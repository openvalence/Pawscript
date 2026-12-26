// The number fields of Wriggle and Tremolo took 30 a second, while no more than 25 plays and the lane's handle stops there.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { applyFx, fxParams, fxSchema } from '../src/lib/fx.js';
import { tremoloTop } from '../src/lib/fx-kinds.js';
import { CEILING } from '../src/lib/ceiling.js';
import { curveModel, curveTwins, fieldMax } from '../src/features/timeline/fx-edit.js';

const base = Array.from({ length: 12 }, (_, k) => ({ at: 1000 * k, pos: k % 2 ? 90 : 10 })), top = tremoloTop(CEILING.minGapMs);
for (const kind of ['wriggle', 'tremolo']) test(`${kind}: its rate field ends at the most that plays`, () => {
  const e = (rate) => ({ id: 'm', kind, t0: 1000, t1: 9000, params: { rate } }), out = (r) => applyFx(base, [e(r)], CEILING), p = fxParams(e(8));
  assert.deepEqual(out(30), out(top), 'more than this changes nothing');
  assert.equal(curveTwins(kind, p).find((t) => t.key === 'rate').max, top);
  for (const h of curveModel(kind, p).handles.filter((h) => h.key === 'rate')) assert.equal(h.max, top);
  assert.equal(fieldMax(kind, fxSchema(kind).find((s) => s.key === 'rate')), top);
  assert.equal(fxParams(e(30)).rate, 30, 'a stored 30 is left as it is: a rate that follows something plays the same');
});
test('every other number keeps its own limit', () => {
  const s = fxSchema('shudder').find((q) => q.key === 'rate');
  assert.equal(fieldMax('shudder', s), s.max);
  assert.equal(fieldMax('tremolo', fxSchema('tremolo').find((q) => q.key === 'depth')), 40);
});
test('Type a value on the lane uses the same limit', () => {
  assert.match(readFileSync(new URL('../src/features/timeline/ModHandles.svelte', import.meta.url), 'utf8'), /const specOf = .*fieldMax\(/);
});
