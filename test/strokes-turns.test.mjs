// strokes.js findTurns: every pair of turns is a reversal in the smoothed signal (paw-18w7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signalTurns } from '../src/lib/strokes.js';

const FPS = 30;
const grid = (n) => Array.from({ length: n }, (_, i) => Math.round((i * 1000) / FPS));
/** Piecewise-linear signal through [ms, level] knots, repeated every `period` ms. */
const lin = (knots, period) => (ms) => { const x = ms % period; let k = 0; while (k + 2 < knots.length && knots[k + 1][0] <= x) k++; const [a, p] = knots[k], [b, q] = knots[k + 1]; return p + ((q - p) * Math.min(1, Math.max(0, (x - a) / (b - a)))); };

test('paw-18w7: every pair of turns is a reversal in the signal (a short jump, a moving local range)', () => {
  // strokes of 1, and during an out-move a drop of 6 within two frames: a stroke under minMs between two smaller ones
  const T = grid(600), v = T.map((ms) => lin([[0, 0], [250, 1], [500, 0]], 500)(ms) - (ms > 10100 ? 6 : 0));
  // a level that climbs faster than its strokes are tall, the strokes fading: the local range moves, the signal barely turns
  const w = T.map((ms) => (ms / 1000) ** 2 / 40 + 0.5 * Math.exp(-ms / 6000) * Math.sin((2 * Math.PI * ms) / 700));
  for (const [name, x] of [['jump', v], ['climb', w]]) {
    const { y, turns } = signalTurns(T, x);
    const bad = turns.slice(1).filter(([i, k], q) => !(k * (y[i] - y[turns[q][0]]) > 0)).length;
    assert.ok(turns.length > 8 && bad === 0, `${name}: ${bad} of ${turns.length} turns sit on the wrong side of the turn before`);
  }
});
