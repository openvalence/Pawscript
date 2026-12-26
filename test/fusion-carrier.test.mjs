// paw-8i5g: fusion never returns motion rougher than the cleanest signal it was given. One carrier per scene (fusion.js weigh): a
// ragged row the tags lift sets no waveform; a lead (lib/depth-seat.js leadOn / leadDepth) teaches only from a live reading that
// covers enough of the scene in stretches of a stroke or more, and never puts its own waveform over a moving fusion signal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fusedChannel } from '../src/lib/fusion.js';
import { leadOn, leadDepth, LEAD } from '../src/lib/depth-seat.js';
import { signalTurns } from '../src/lib/strokes.js';
import { channelOf } from '../src/lib/runs.js';
import { T, N, stroke, runOf, wander } from './fusion-synth.mjs';

const fin = Number.isFinite;
const truth = T.map((_, i) => stroke(i));
const corr = (x, y) => { let n = 0, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { if (!fin(x[i]) || !fin(y[i])) continue; n++; sx += x[i]; sy += y[i]; sxy += x[i] * y[i]; sxx += x[i] ** 2; syy += y[i] ** 2; } return (sxy - (sx * sy) / n) / Math.sqrt((sxx - (sx * sx) / n) * (syy - (sy * sy) / n)); };
/** turns and steadiness (p25 / p75 of the half-stroke sizes) as the strokes step reads them */
const read = (v) => { const { y, turns } = signalTurns(T, Float64Array.from(v)); const a = turns.slice(1).map(([i], k) => Math.abs(y[i] - y[turns[k][0]])).sort((p, q) => p - q); return { turns: turns.length, steady: a[Math.floor(0.25 * (a.length - 1))] / a[Math.floor(0.75 * (a.length - 1))] }; };
const hash = (k) => { const x = Math.sin(k * 12.9898) * 43758.5453; return x - Math.floor(x); };

test('carrier: a ragged head row the oral tag lifts does not splice its amplitude swings and wiggles into the fused stroke', () => {
  // the bodies stroke cleanly; the head on the shaft swings its amplitude every 450 ms and wobbles on its own
  const W = wander(4, 250), g = (i) => 0.3 + 1.1 * hash(Math.floor(T[i] / 450)), wig = (i) => 0.03 * W[i];
  const run = runOf({
    c1_hips: { at: (i) => [0.4, 0.58 - 0.03 * stroke(i)] }, c1_torso: { at: (i) => [0.3, 0.5 - 0.025 * stroke(i)] },
    c2_hips: { at: (i) => [0.5, 0.42 + 0.02 * stroke(i)] }, c2_penis: { at: (i) => [0.47, 0.48 + 0.02 * stroke(i)] },
    c1_head: { at: (i) => [0.45, 0.35 - 0.05 * g(i) * stroke(i) + wig(i)] },
  });
  const f = fusedChannel(run, { derives: [{ acts: ['oral', 'penetration'] }] }), inf = f.info[0];
  assert.ok(/^c1:head~/.test(inf.relations[0].id), `the tag still gives the head row the most say: ${inf.relations[0].id}`);
  const a = read(f.v), b = read(truth);
  assert.ok(Math.abs(a.turns - b.turns) <= 3, `turns ${a.turns}, truth ${b.turns}`);
  assert.ok(a.steady >= 0.8 * b.steady, `steadiness ${a.steady.toFixed(2)}, truth ${b.steady.toFixed(2)}`);
  assert.ok(!/c1_head|c1:head/.test(inf.carrier?.id), `the carrier is a clean row: ${inf.carrier?.id}`);
  assert.ok(corr(Array.from(f.v), truth) > 0.95, `r ${corr(Array.from(f.v), truth).toFixed(3)}`);
});

// leads on a generated clip: the body has the right timing and the wrong scale; the reading is the true depth
const P = 900, n = 900, t = Array.from({ length: n }, (_, i) => (i * 1000) / 30);
const depth = t.map((ms) => 0.5 + 0.35 * Math.sin((2 * Math.PI * ms) / P)), body = Float64Array.from(t, (ms) => -3 * Math.sin((2 * Math.PI * ms) / P) + 0.4);

test('lead: slivers shorter than a stroke, or a reading on a small share of the scene, teach nothing (fusion stands at its own scale)', () => {
  const sliver = depth.map((x, i) => (Math.floor(t[i] / 1500) % 3 === 0 && t[i] % 1500 < 0.8 * P ? x : NaN));
  assert.equal(leadOn(sliver, t, body, () => 1, P, true), null, 'stretches of 0.8 strokes');
  const small = depth.map((x, i) => (t[i] < (LEAD.MIN_SHARE / 2) * t[n - 1] ? x : NaN));
  assert.equal(leadOn(small, t, body, () => 1, P, true), null, `a reading on ${100 * LEAD.MIN_SHARE / 2} % of the scene`);
  assert.ok(leadOn(depth, t, body, () => 1, P, true), 'the whole scene read: it teaches');
});

test('lead: where the reading is live but the moving body does not fit it, the body stays at the carried scale (no reading spliced in)', () => {
  // first half: the true depth; second half: a live reading that wanders on its own (a hand over the shaft)
  const own = t.map((ms) => 0.5 + 0.3 * Math.sin((2 * Math.PI * ms) / 2300) * Math.sin((2 * Math.PI * ms) / 410));
  const d = depth.map((x, i) => (i < n / 2 ? x : own[i])), L = leadOn(d, t, body, () => 1, P, true);
  const late = (a) => Array.from(a).slice(n / 2 + 30), r = corr(late(L.v), late(body));
  assert.ok(Math.abs(r) > 0.95, `the body's own motion carries the second half: |r| ${Math.abs(r).toFixed(3)}`);
  assert.ok(L.stretches.some((s) => s.by === 'carried'), JSON.stringify(L.stretches.map((s) => s.by)));
});

test('lead: the area reading teaches nothing where the shaft is low (rail not live), even with the area itself confident', () => {
  const S = 'sem_c2_penis_', A = 16 / 9, LF = 0.3, b = [0.3, 0.5], low = (ms) => ms >= 6000 && ms < 12000;
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.5 - 0.02 * stroke(i)] }, c2_hips: { at: (i) => [0.55, 0.45 + 0.03 * stroke(i)] } });
  const v = T.map((_, i) => 0.5 + 0.5 * stroke(i)), ch = (f) => channelOf(T.map((ms, i) => [ms, f(i, ms)]));
  Object.assign(run.channels, { [S + 'len']: ch((i) => v[i]), [S + 'in']: ch((i) => 1 - v[i]), [S + 'in_conf']: ch((i, ms) => (low(ms) ? 0 : 0.95)),
    [S + 'bx']: ch(() => b[0]), [S + 'by']: ch(() => b[1]), [S + 'ex']: ch((i) => b[0] + (v[i] * LF) / A), [S + 'ey']: ch(() => b[1]), [S + 'w']: ch(() => 0.05),
    [S + 'ain']: ch((i) => 1 - v[i]), [S + 'ain_conf']: ch(() => 0.95) });
  run.scenes = [{ start_ms: 0, end_ms: T[N - 1] + 1, sign: 1, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'seen', l_full_w: 8 } } }];
  const ld = leadDepth(run, 0, T);
  assert.ok(T.every((ms, i) => !low(ms) || !fin(ld.d[i])), 'not led where the rail is low');
  assert.ok(T.filter((ms, i) => !low(ms) && fin(ld.d[i])).length > 0.5 * T.filter((ms) => !low(ms)).length, 'led where it is live');
});

// a neck bulge zone: the shaft seen through the throat; it moves away from the mouth as the tip goes deeper
function bulgeRun({ still = 0 } = {}) {
  const deep = (i) => (still && T[i] >= still ? 0 : -stroke(i)), amp = wander(9, 1500).map((x) => 1 + 0.5 * x);   // deep: larger = deeper
  const body = (i) => (still && T[i] >= still ? 0 : amp[i] * stroke(i));   // the bodies: right timing, their swing wanders
  return runOf({
    c1_torso: { at: (i) => [0.4, 0.62 - 0.02 * body(i)] }, c1_head: { at: (i) => [0.42, 0.3 - 0.03 * body(i)] },
    c1_neckbulge: { at: (i) => [0.42, 0.4 - 0.02 * body(i) + 0.02 * deep(i)] },
    c2_hips: { at: (i) => [0.5, 0.2 + 0.02 * body(i)] }, c2_penis: { at: (i) => [0.44, 0.26 + 0.02 * body(i)] },
  });
}
test('bulge zone: a row of its own with a say, it orients the scene (deeper = in) and teaches one stroke size where the bodies wander', () => {
  const run = bulgeRun(), f = fusedChannel(run, { derives: [{ acts: ['oral', 'penetration'] }] }), inf = f.info[0];
  const row = inf.relations.find((r) => r.kind === 'bulge');
  assert.ok(row && row.share > 0.05, `the bulge row counts: ${JSON.stringify(row && { id: row.id, share: row.share })}`);
  assert.equal(inf.orient, 'bulge');
  const deep = T.map((_, i) => -stroke(i));
  assert.ok(corr(Array.from(f.v), deep) < -0.9, `deeper plays lower (in): r ${corr(Array.from(f.v), deep).toFixed(3)}`);
  assert.ok(inf.bulge?.share > 0.5, JSON.stringify(inf.bulge && { share: inf.bulge.share, from: inf.bulge.from }));
  assert.ok(read(f.v).steady >= 0.8 * read(truth).steady, `one stroke size: steadiness ${read(f.v).steady.toFixed(2)}, truth ${read(truth).steady.toFixed(2)}`);
  // paw-im5l: the scene's own sign (signs, the owner's flips, orient the marks only: F mirrors what plays)
  const down = fusedChannel({ ...run, scenes: [{ start_ms: 0, end_ms: run.range.end, sign: -1 }] }, { derives: [{ acts: ['oral', 'penetration'] }], signs: () => -1 });
  assert.ok(corr(Array.from(down.v), Array.from(f.v)) < -0.99, 'the scene sign maps the bulge into the signal, as the shaft');
  const flipped = fusedChannel(run, { derives: [{ acts: ['oral', 'penetration'] }], signs: () => -1 });
  assert.ok(corr(Array.from(flipped.v), Array.from(f.v)) > 0.99, 'an owner\'s flip does not turn it: the points step mirrors it');
});

test('bulge zone: where the bodies stop and the bulge only twitches, the output stays still (no fit on stillness, no fill)', () => {
  const run = bulgeRun({ still: 14000 }), tw = T.map((ms) => 0.002 * Math.sin(ms / 37));
  run.channels.sem_c1_neckbulge_y = channelOf(T.map((ms, i) => [ms, run.channels.sem_c1_neckbulge_y.v[i] + (ms >= 14000 ? tw[i] : 0)]));
  const f = fusedChannel(run, { derives: [{ acts: ['oral', 'penetration'] }] }), sd = (a0, a1) => { const x = T.map((ms, i) => (ms >= a0 && ms < a1 ? f.v[i] : NaN)).filter(fin), m = x.reduce((p, q) => p + q, 0) / x.length; return Math.sqrt(x.reduce((p, q) => p + (q - m) ** 2, 0) / x.length); };
  assert.ok(sd(15000, 20000) < 0.1 * sd(2000, 13000), `still ${sd(15000, 20000).toFixed(4)} against the strokes ${sd(2000, 13000).toFixed(4)}`);
});
