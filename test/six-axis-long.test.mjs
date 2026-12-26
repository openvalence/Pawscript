// paw-x1gb: deriveShot on a shot past ~120k frames used to throw (Math.max spread over per-frame arrays)
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveShot } from '../src/lib/six-axis.js';

// the positioning.test.mjs meas shape: a stroke s and a wobbling measurement on every channel
function meas(n, dt = 1000 / 30) {
  const t = Float64Array.from({ length: n }, (_, i) => i * dt);
  const m = Float64Array.from(t, (x) => 0.03 * Math.sin((2 * Math.PI * x) / 1300 + 0.5));
  return { t, dt, s: Float64Array.from(t, (x) => Math.sin((2 * Math.PI * x) / 800)), m: { across: m, horiz: m, vert: m, rot: m, scale: m, prof: m, aniso: m, anisoXY: m } };
}

for (const n of [3000, 130000]) {
  test(`deriveShot on ${n} frames (${(n / 30 / 60).toFixed(1)} min at 30 fps) does not throw`, () => {
    let d, err;
    try { d = deriveShot(meas(n), { view: 'side' }); } catch (e) { err = e; }
    if (d) console.log(n, Object.fromEntries(Object.entries(d.axes).map(([k, a]) => [k, a.label + ' ' + a.amp])));
    assert.equal(err, undefined, `threw: ${err && (err.constructor.name + ': ' + err.message + '\n' + err.stack.split('\n').slice(1, 3).join('\n'))}`);
  });
}
