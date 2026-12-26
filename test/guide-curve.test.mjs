// guide-curve.test.mjs -- the guide's pictures draw a script as a device plays it (dev/curve.mjs), not with straight lines between its points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { curveAt, curvePath } from '../dev/curve.mjs';
import { pchipAt } from '../packages/device/feed.js';

const S = [[0, 80], [400, 20], [700, 35], [1000, 90], [1500, 90], [1900, 5]], P = S.map(([at, pos]) => ({ at, pos }));
const numbers = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);

test('the path is the PCHIP curve, through every point', () => {
  const [x0, y0, ...n] = numbers(curvePath(S)), ends = [[x0, y0]]; let far = 0;
  for (let i = 0; i < n.length; i += 6) {
    const [a, b] = ends.at(-1), [ax, ay, bx, by, x, y] = n.slice(i, i + 6);
    for (let u = 0.1; u < 1; u += 0.1) {
      const at = (p, q, r, s) => (1 - u) ** 3 * p + 3 * u * (1 - u) ** 2 * q + 3 * u * u * (1 - u) * r + u ** 3 * s, t = at(a, ax, bx, x), v = at(b, ay, by, y);
      assert.ok(Math.abs(v - pchipAt(P, t)) < 0.15, `${v} at ${t} ms`);
      far = Math.max(far, Math.abs(v - (b + ((y - b) * (t - a)) / (x - a))));
    }
    ends.push([x, y]);
  }
  assert.deepEqual(ends, S);
  assert.ok(far > 4, 'and not the straight line');
});

test('a part of a script keeps the slopes of the whole, and [{at, pos}] is the same script', () => {
  assert.ok(curvePath(S).includes(curvePath(S, undefined, undefined, 450, 900).slice(1).replace(/^[^C]+/, '')));
  assert.equal(curvePath(S, undefined, undefined, 450, 900).split('C').length - 1, 2);
  assert.equal(curvePath(P), curvePath(S));
  assert.equal(curveAt(S, 550), pchipAt(P, 550));
});
