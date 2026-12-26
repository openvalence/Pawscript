// paw-23d4: drawStrip had no branch for {kind: 'prostate'} events (physics.js pushes them into the same list): they fell
// through to the knot branch and were drawn red as a "rigid" dot joined to a "real" one, a knot event that never was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawStrip } from '../src/features/machine/draw.js';

function recorder() {
  const calls = [], o = {};
  const g = new Proxy(o, { get: (_, k) => (k in o ? o[k] : (...a) => calls.push({ fn: k, a })), set: (_, k, v) => { o[k] = v; return true; } });
  return { g, calls };
}
const C = new Proxy({}, { get: (_, k) => `c-${String(k)}` });

test('a prostate spell is not drawn as a knot event in the strip', () => {
  const { g, calls } = recorder();
  drawStrip(g, 400, 64, null, [{ kind: 'prostate', tRigid: 2000, t: 4000, peak: 0.8, mean: 0.5 }], { start: 0, span: 10000 }, 5000, C);
  assert.equal(calls.filter((c) => c.fn === 'arc').length, 0);
});

test('a knot that went in still draws its rigid and real dots', () => {
  const { g, calls } = recorder();
  drawStrip(g, 400, 64, null, [{ kind: 'in', tRigid: 2000, t: 4000 }], { start: 0, span: 10000 }, 5000, C);
  assert.equal(calls.filter((c) => c.fn === 'arc').length, 2);
});
