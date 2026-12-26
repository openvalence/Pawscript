// Range anywhere (paw-1292.10): where auto has no segment (no scenes, untracked, too few turns, a rule that leaves a scene
// alone) the points' own band stands in, so a hand piece acts there too; untouched, the pass leaves those points as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { envelope, rangePass, setPiece } from '../src/lib/autorange-env.js';
import { finalScript } from '../src/lib/finish.js';
import { T } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const base = strokes(0, 30000);
const tops = (s, a, b) => s.filter((p) => p.at > a && p.at < b && p.pos > 50).map((p) => p.pos);

test('no plan rows: a stand-in piece per scene (whole stroke without scenes), marked and explained', () => {
  const env = envelope([], base, {});
  assert.equal(env.pieces.length, 1);
  assert.ok(env.pieces[0].fallback && /not ranged automatically/.test(env.pieces[0].why[0]));
  const sc = [{ start_ms: 0, end_ms: 15000 }, { start_ms: 15000, end_ms: 30000 }];
  assert.deepEqual(envelope([], base, { T: T({ shots: sc }) }).pieces.map((p) => [p.t0, p.t1]), [[0, 15000], [15000, base.at(-1).at]]);
  assert.deepEqual(env.bandAt(5000), [20, 80], 'the band of its own points');
});

test('untouched, the pass leaves the points; a hand piece shaped over a stand-in acts there and only there', () => {
  assert.equal(rangePass(base, [], {}), base);
  const sc = [{ start_ms: 0, end_ms: 15000 }, { start_ms: 15000, end_ms: 30000 }], env = envelope([], base, { T: T({ shots: sc }) });
  const ov = setPiece({ bands: [], keys: [] }, env, env.pieces[1], { dhi: -20, dhi1: -20 });
  const out = rangePass(base, [], { T: T({ shots: sc }), ...ov });
  assert.ok(Math.max(...tops(out, 16000, 29000)) <= 61, 'tops brought down to 60');
  assert.deepEqual(out.filter((p) => p.at < 15000), base.filter((p) => p.at < 15000), 'the other scene as it was');
});

test('finish: Autorange on with no scenes ranges the video as one section (a hand band acts), and plays as is untouched', () => {
  const doc = { axes: { stroke: base }, scenes: [], fx: [], finish: { autorange: true } };
  assert.deepEqual(finalScript(doc), base);
  const env = envelope([], base, {}), ov = setPiece({ bands: [], keys: [] }, env, env.pieces[0], { dlo: 30, dlo1: 30 });
  const out = finalScript({ ...doc, finish: { autorange: true, bands: ov.bands } });
  assert.ok(Math.min(...out.filter((p) => p.at > 1000 && p.at < 28000).map((p) => p.pos)) >= 49, 'bottoms raised to 50');
});
