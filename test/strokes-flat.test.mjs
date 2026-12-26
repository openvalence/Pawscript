// paw-gms5: a raw signal's drift removal (strokes.js undrift) keeps a long flat top flat, and leaves everything else as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strokes, STROKES } from '../src/lib/strokes.js';
import { track } from './how-synth.mjs';

const many = (n, s) => Array.from({ length: n }, () => ({ ...s }));
/** The depth the points are made from, and the points, of a raw signal. */
const raw = (tr, o = {}) => { const trace = [], r = strokes(tr.t, tr.d, { ...STROKES, undrift: true, trace, ...o }); return { t: trace[0].t, pos: trace[0].pos, points: r.points }; };
const range = (r, a, b) => { const p = Array.from(r.pos).filter((_, i) => r.t[i] >= a && r.t[i] <= b); return Math.max(...p) - Math.min(...p); };

for (const [name, drift] of [['', 0], [' on a slow drift', 0.05]]) test(`a long flat top${name}: no slope along it, in the depth and in the points`, () => {
  const tr = track([...many(8, { kind: 'sine', T: 700 }), ...many(6, { kind: 'shoulder', T: 1200, rest: 0, top: 0.6 }), ...many(8, { kind: 'slowout', T: 800 })]);
  if (drift) tr.d = tr.d.map((x, i) => x + (drift * tr.t[i]) / 1000);
  const r = raw(tr), tops = tr.truth.turns.filter((x) => x.hold && x.kind === 'top');
  assert.equal(tops.length, 6);
  // the 360 ms flat, a frame or two in from either end (the smoothing rounds its corners)
  tops.forEach((x, k) => assert.ok(range(r, x.t + 70, x.t + 290) < (drift ? 2.5 : 1), `flat top ${k + 1}: ${range(r, x.t + 70, x.t + 290).toFixed(1)} pos from end to end`));
});

test('rounded strokes and slow moves are not flats: their points as before', () => {
  // BEFORE: the points as the step gave them before the fix; 200 and 333: the 0.3 s it rests before the first stroke (paw-3odou)
  const tr = track([...many(8, { kind: 'sine', T: 700 }), ...many(8, { kind: 'slowout', T: 800 })]);
  tr.d = tr.d.map((x, i) => x + 0.1 * Math.sin(tr.t[i] / 2500));
  const got = raw(tr).points.map((p) => [p.at, p.pos]);
  assert.deepEqual(got, BEFORE);
});
const BEFORE = [[0,8],[200,13],[333,13],[651,96],[999,0],[1351,85],[1699,0],[2050,85],[2399,0],[2750,85],[3100,0],[3450,85],[3800,0],[4150,85],[4500,0],[4849,85],[5200,0],[5549,91],[5904,0],[6326,99],[6702,2],[7126,100],[7503,2],[7926,100],[8303,2],[8726,100],[9102,1],[9526,100],[9902,1],[10326,100],[10702,1],[11127,100],[11501,1],[11927,100],[12284,15],[12500,15],[12567,10]];
