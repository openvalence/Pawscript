// paw-8i5g: a lead teaches fusion (lib/depth-seat.js leadOn / teach): the body's timing and shape at the lead's depth scale where
// the lead is trusted, the fit carried where it is not, the lead smoothed where the body does not move with it; modifiers act last.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadOn, seatDepth } from '../src/lib/depth-seat.js';
import { strokes } from '../src/lib/strokes.js';
import { finalScript } from '../src/lib/finish.js';
import { applyFx } from '../src/lib/fx.js';

const fin = Number.isFinite;
const rng = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const R = rng(3), gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, R()))) * Math.cos(2 * Math.PI * R());
const n = 900, t = Array.from({ length: n }, (_, i) => (i * 1000) / 30), P = 900;
let acc = 0;
const PH = t.map((ms, i) => (acc += i ? (2 * Math.PI * (1000 / 30)) / (P * (1 + 0.15 * Math.sin(ms / 4000))) : 0));
/** truth: strokes whose size and level wander (0..1, 1 = out) */
const truth = t.map((ms, i) => 0.5 + 0.12 * Math.sin(ms / 5200) + (0.32 + 0.08 * Math.sin(ms / 3100)) * Math.sin(PH[i]));
/** fusion's body signal: the right timing, the wrong scale, inverted */
const body = Float64Array.from(t, (ms, i) => -3.1 * Math.sin(PH[i]) * (0.9 + 0.1 * Math.sin(ms / 2300)) + 0.7);
/** the lead: the true depth, quantized and noisy frame to frame (a staircase) */
const stair = truth.map((x) => Math.round((x + 0.015 * gauss()) / 0.07) * 0.07);
const mae = (v, sel = () => true) => { let s = 0, k = 0; for (let i = 0; i < n; i++) if (sel(i) && fin(v[i])) { s += Math.abs(v[i] - truth[i]); k++; } return s / k; };
/** direction reversals, each a move back of more than hy */
const rev = (x, hy = 0.02) => {
  let c = 0, dir = 0, ext = NaN;
  for (const v of x) {
    if (!fin(v)) continue;
    if (!fin(ext)) { ext = v; continue; }
    if (dir === 0) { if (Math.abs(v - ext) > hy) { dir = Math.sign(v - ext); ext = v; } continue; }
    if (dir > 0 ? v > ext : v < ext) ext = v; else if (Math.abs(v - ext) > hy) { c++; dir = -dir; ext = v; }
  }
  return c;
};
const lead = (d, f) => leadOn(d, t, f, () => 1, P, true);

test('teach: a noisy staircase lead scales the smooth, inverted body signal; its frame-to-frame steps do not reach the output', () => {
  const L = lead(stair, body);
  assert.equal(L.from, 'fit');
  assert.ok(L.stretches.length === 1 && L.stretches[0].by === 'fit', JSON.stringify(L.stretches));
  // before: the lead replaced fusion, the output was the staircase
  assert.ok(mae(L.v) < 0.5 * mae(stair) && mae(L.v) < 0.01, `error ${mae(L.v).toFixed(4)} vs the staircase ${mae(stair).toFixed(4)}`);
  assert.ok(Math.abs(rev(L.v) - rev(truth)) <= 2 && rev(stair) > rev(truth) + 4, `reversals ${rev(L.v)}, truth ${rev(truth)}, staircase ${rev(stair)}`);
});

test('teach: the shaft seen in the first half only; the fit carries its scale into the hidden half', () => {
  const half = stair.map((x, i) => (i < n / 2 ? x : NaN)), L = lead(half, body);
  const hidden = (i) => i >= n / 2, seat = seatDepth(t, Float64Array.from(body, (x) => -x), half, { periodMs: P });
  assert.ok(mae(L.v, hidden) < 0.12 && mae(L.v, hidden) < mae(seat.v, hidden) - 0.03, `hidden ${mae(L.v, hidden).toFixed(4)} vs seated ${mae(seat.v, hidden).toFixed(4)}`);
  assert.ok(mae(L.v, (i) => i < n / 2 - 10) < 0.01, `seen ${mae(L.v, (i) => i < n / 2 - 10).toFixed(4)}`);
});

test('teach: a flat body signal under a moving lead falls back to the lead, smoothed, and says so', () => {
  const flat = Float64Array.from(t, () => 0.2 + 0.001 * gauss()), L = lead(stair, flat);
  assert.ok(L.stretches[0].by === 'lead' && /does not move with it/.test(L.stretches[0].why), JSON.stringify(L.stretches));
  assert.ok(mae(L.v) < mae(stair) && rev(L.v) < rev(stair), `error ${mae(L.v).toFixed(4)} vs ${mae(stair).toFixed(4)}, reversals ${rev(L.v)} vs ${rev(stair)}`);
});

test('teach: a lead stretch across an Orgasm range; the modifier acts on the taught base and survives (lib/finish.js: modifiers last)', () => {
  const L = lead(stair.map((x, i) => (t[i] >= 5000 && t[i] < 25000 ? x : NaN)), body);
  const base = strokes(t, Float64Array.from(L.v, (x) => 100 * x), { undrift: false }).points.map((p) => ({ at: Math.round(p.at), pos: Math.round(p.pos) }));
  const fx = [{ id: 'o', kind: 'orgasm', t0: 10000, t1: 20000 }], out = finalScript({ axes: { stroke: base }, fx, scenes: [] });
  const inR = (p) => p.at >= 10000 && p.at <= 20000;
  assert.deepEqual(out, applyFx(base, fx, {}), 'the final script is the modifier over the base');
  assert.notDeepEqual(out.filter(inR), base.filter(inR), 'the orgasm squeezes the strokes there');
  assert.ok(out.filter((p) => p.at >= 11000 && p.at <= 19000).every((p) => p.pos <= 40), 'inside the band past its edge eases (default depth ceiling 40)');
  assert.ok(out.filter((p) => !inR(p)).every((p) => base.some((q) => q.at === p.at && q.pos === p.pos)), 'outside the range the base is unchanged');
});
