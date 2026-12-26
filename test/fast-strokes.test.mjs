// paw-kw4is: Smart stroke keeps very fast strokes. At 4 to 5 strokes a second a half stroke falls on 2 to 4 frames, so every other
// half is under the strokes step's shortest stroke (120 ms) and the run used to fold up, half by half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusedChannel } from '../src/lib/fusion.js';
import { STEADY } from '../src/lib/strokes.js';
import { pointsFromChannel } from '../src/lib/runs-channel.js';
import { runOf, T, FPS, ASPECT } from './fusion-synth.mjs';

/** Two bodies stroking against each other at hz with tracker jitter (frame heights), and the tracker's own points -> Smart stroke's
 *  turns [ms] and the true ones. */
function smart(hz, { jitter = 0.003, strokes, wobble = 0, seed = 1 } = {}) {
  const ph = T.map((ms) => 2 * Math.PI * hz * (ms / 1000) + wobble * Math.sin(ms / 900)), s = (i) => Math.sin(ph[i]);
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.45 - 0.02 * s(i)] }, c2_hips: { at: (i) => [0.5, 0.6 + 0.02 * s(i)] } }, { jitter, seed, pair: (i) => 0.5 + 0.5 * s(i) });
  run.points0 = { at: Float64Array.from(T), pos: Float64Array.from(T, (_, i) => 50 + 45 * s(i)) };
  const f = fusedChannel(run, { aspect: ASPECT });
  const p = pointsFromChannel({ ...run, channels: { ...run.channels, fused: f } }, 'fused', { strokes });
  const truth = [];
  for (let i = 1; i < T.length; i++) { const a = (ph[i - 1] - Math.PI / 2) / Math.PI, b = (ph[i] - Math.PI / 2) / Math.PI; if (Math.floor(b) > Math.floor(a)) truth.push(T[i - 1] + ((Math.ceil(a) - a) / (b - a)) * (T[i] - T[i - 1])); }
  const got = Array.from(p.at).filter((_, q) => p.why[q] !== 'end' && p.why[q] !== 'hold' && p.why[q] !== 'mid');
  return { f, got, truth, recall: truth.filter((x) => got.some((y) => Math.abs(x - y) <= 1000 / FPS)).length / truth.length };
}

test('Smart stroke keeps the turns of fast strokes, whatever share of a frame their halves fall on', () => {
  for (const hz of [4, 4.3, 4.6, 5]) for (const seed of [1, 2]) {
    const { got, truth, recall } = smart(hz, { seed });
    assert.ok(recall > 0.9 && got.length <= 1.05 * truth.length, `${hz} strokes a second: ${got.length} turns for ${truth.length}, recall ${recall.toFixed(2)}`);
  }
});
test('a drifting tempo stays a run of fast strokes', () => {
  const { got, truth, recall } = smart(4.4, { wobble: 1 });
  assert.ok(recall > 0.9, `${got.length} turns for ${truth.length}, recall ${recall.toFixed(2)}`);
});
test('jitter on slow strokes makes no extra turns', () => {
  for (const seed of [1, 2, 3]) {
    const { got, truth } = smart(0.8, { jitter: 0.006, seed });
    assert.ok(got.length <= truth.length + 2, `${got.length} turns for ${truth.length}`);
  }
});
test('the rule makes points only: the fused signal and its main signal are the same without it', () => {
  const on = smart(4.3).f, tol = STEADY.tol;
  STEADY.tol = -1;
  try { const off = smart(4.3).f; assert.deepEqual([on.v, on.timing, on.info[0].carrier, on.info[0].periodMs], [off.v, off.timing, off.info[0].carrier, off.info[0].periodMs]); }
  finally { STEADY.tol = tol; }
});
test('a Min length over the default still merges fast strokes', () => {
  const { got, truth } = smart(4.3, { strokes: { minMs: 200, undrift: false, shape: 'turns' } });
  assert.ok(got.length < 0.5 * truth.length, `${got.length} turns for ${truth.length}`);
});
