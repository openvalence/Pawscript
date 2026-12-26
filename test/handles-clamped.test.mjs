// paw-7p1h: a handle drawn at a clamped pos makes the value jump on the first drag (ModHandles: grab.pos = h.pos, patch = h.set(to, grab)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlesOf } from '../src/lib/fx-handles.js';
import { fxParams } from '../src/lib/fx.js';
import { findLook } from '../src/lib/fx-looks.js';

const strokes = (t0, t1, half = 400, lo = 20, hi = 95) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
// ModHandles.move with a drag of dpos units in pos (and no time change)
const drag = (h, p, dpos) => { const grab = { t: h.t, pos: h.pos ?? 50, u: h.u ?? 0, px: h.track ?? 0, p }; return h.set({ t: grab.t, pos: grab.pos + dpos, u: grab.u, px: grab.px }, grab); };

test('(a) library Nudge dpos -25: its turn handle sits on the turn; a 1-unit drag moves dpos by about 1', () => {
  const lib = findLook('nudge/deeper');
  const e = { id: 'n', kind: 'nudge', t0: 5000, t1: 7000, params: { at: 6000, ...lib.params } }, p = fxParams(e);
  const hs = handlesOf(e, p, { base: strokes(0, 12000) }), h = hs.find((q) => q.id === 'turn');
  assert.ok(!hs.some((q) => q.id === 'at'), 'no pill reads `at` (a time) as an offset from t0');
  assert.equal(h.t, p.at + p.dms, 'drawn at the moved turn');
  const up = drag(h, p, 1);
  console.log('1-unit drag up ->', JSON.stringify(up));
  assert.ok(Math.abs(up.dpos - p.dpos - 1) <= 0.5 && up.dms === p.dms, `dpos jumped from ${p.dpos} to ${up.dpos}`);
});

test('(b) Punchier turns amount 10 on strokes with top 95: a 1-unit drag moves amount by about 1', () => {
  // paw-68kqx: no longer a library tile; an old project's still has its handles
  const e = { id: 'x', kind: 'extremes', t0: 2000, t1: 10000, params: { amount: 10 } }, p = fxParams(e);
  const h = handlesOf(e, p, { base: strokes(0, 12000) }).find((q) => q.id === 'amount');
  console.log('amount handle drawn at pos', h.pos, 'value', p.amount);
  const patch = drag(h, p, -1);
  console.log('1-unit drag down ->', JSON.stringify(patch));
  assert.ok(Math.abs(patch.amount - p.amount) <= 2, `amount jumped from ${p.amount} to ${patch.amount}`);
});
