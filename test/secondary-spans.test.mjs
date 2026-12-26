// paw-719pb: a secondary action's mode (features/tracking/secondary-spans.js): the spans, overlaps, the Blend weight, his anchors,
// the cut; the compose itself: test/secondary-compose.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secondarySpans, movesStroke, secondaryOff, quietWeight, anchorWeight, weightWindows, ANCHOR_MS, ANCHOR_FADE_MS, QUIET_LO, QUIET_HI } from '../src/features/tracking/secondary-spans.js';
import { actSpans } from '../src/features/tracking/act-chips.js';
import { splice } from '../src/lib/signal-source.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

const sec = (id, t0, t1, mode, act = 'HA1') => ({ id, kind: 'second', tag: act, path: pathOfAct(act), t0, t1, mode });
const base = { id: 'b', kind: 'base', tag: 'AN17', path: pathOfAct('AN17'), t0: 0 };

test('Ignore is a label only: no span, no act chip; Blend and Override get both', () => {
  const marks = [base, sec('i', 1000, 5000, 'ignore'), sec('o', 6000, 9000, 'override')];
  assert.deepEqual(secondarySpans(marks).map((s) => [s.t0, s.t1, s.sec.mode]), [[6000, 9000, 'override']]);
  assert.deepEqual(actSpans(marks, 10000).filter((a) => a.kind === 'second').map((a) => a.id), ['o']);
  assert.equal(movesStroke(sec('p', 0, 1000, 'blend', 'presenting')), false, 'an act with no parts to measure stays a label');
});

test("a span knows its act's sides and the base's (where Blend reads the base going quiet)", () => {
  const [s] = secondarySpans([base, sec('o', 1000, 4000, 'blend')]);
  assert.deepEqual(s.sec.acts, ['handjob']);
  assert.deepEqual(s.sec.sides[0].map((x) => [x.part, x.who]), [['hand', 'c2'], ['penis', 'c1']]);
  assert.deepEqual(s.sec.base[0].map((x) => x.part), ['head', 'anus']);
});

test('overlaps: two Blends are one span with both acts; Overrides by start after the Blends (the later start wins, an Override beats a Blend)', () => {
  const sp = secondarySpans([base, sec('o2', 5000, 9000, 'override', 'MO1'), sec('b1', 1000, 4000, 'blend'), sec('b2', 3000, 6000, 'blend', 'MO1'), sec('o1', 2000, 7000, 'override')]);
  assert.deepEqual(sp.map((s) => [s.sec.mode, s.t0, s.t1]), [['blend', 1000, 6000], ['override', 2000, 7000], ['override', 5000, 9000]]);
  assert.equal(sp[0].sec.sides.length, 2, 'both acts measured in the merged Blend');
  // splice applies them in this order (signal-source.js: the last over a time wins)
});

test('his picks keep a secondary out: a source he picked, Smart off, its act turned off; his other settings and anchors do not', () => {
  const [s] = secondarySpans([base, sec('o', 1000, 4000, 'override')]);
  for (const d of [{ source: 'proj' }, { source: 'flow' }, { smart: false }, { fuse: { actsOff: ['handjob'] } }]) assert.equal(secondaryOff(d, s), true, JSON.stringify(d));
  for (const d of [null, { source: 'fused' }, { source: 'fused', smart: true }, { smart: true, acts: ['anal'] }, { strokes: { minMs: 80 } }, { cam: { mode: 'off' } }, { axis: { mode: 'custom' } }, { fuse: { pad: 2 } }, { fuse: { actsOff: ['licking'] } }, { anchors: [{ ms: 100, pos: 0 }], smart: true }]) assert.equal(secondaryOff(d, s), false, JSON.stringify(d));
});

test('Blend weight: 1 where the base goes quiet, 0 where it strokes, smooth between', () => {
  const t = Array.from({ length: 900 }, (_, j) => j * 33), still = (x) => x >= 10000 && x < 20000;
  const b = { t, v: Float32Array.from(t, (x) => (still(x) ? 0.02 * Math.sin(x / 700) : Math.sin((2 * Math.PI * x) / 800))) };
  const w = quietWeight(b, t);
  assert.ok(t.every((x, j) => !(x > 11500 && x < 18500) || w[j] > 0.99), 'quiet: the secondary fills');
  assert.ok(t.every((x, j) => !(x < 8500 || (x > 21500 && x < 29000)) || w[j] < 0.01), 'stroking: the base keeps it');
  assert.deepEqual(weightWindows(t, w).length, 1);
  assert.ok(Array.from(quietWeight({ t, v: Float32Array.from(t, () => 0.3) }, t)).every((x) => x === 1), 'a base that never moves is all quiet');
});

test('his anchors hold: the base plays within ANCHOR_MS of each, fading back after', () => {
  const t = Array.from({ length: 300 }, (_, j) => j * 10), w = anchorWeight(new Float32Array(300).fill(1), t, [{ ms: 1500, pos: 0 }]);
  assert.equal(w[150], 0);
  assert.equal(w[(1500 + ANCHOR_MS) / 10], 0);
  assert.equal(w[0], 1);
  assert.ok(w[(1500 + ANCHOR_MS + 150) / 10] > 0 && w[(1500 + ANCHOR_MS + 150) / 10] < 1);
  // linear back to its weight (splice smooths it once): half way at half the fade, a quarter at a quarter
  const t5 = Array.from({ length: 600 }, (_, j) => j * 5), w5 = anchorWeight(new Float32Array(600).fill(1), t5, [{ ms: 1500, pos: 0 }]);
  assert.ok(Math.abs(w5[(1500 + ANCHOR_MS + ANCHOR_FADE_MS / 2) / 5] - 0.5) < 1e-6);
  assert.ok(Math.abs(w5[(1500 + ANCHOR_MS + ANCHOR_FADE_MS / 4) / 5] - 0.25) < 1e-6);
});

test('Blend weight is linear in the quiet ratio (splice smooths it once): 0.4 -> 0.5, 0.35 -> 0.75 at 0.3 / 0.5', () => {
  // a base stroking every sample: full (1) to 40 s, 0.4 to 43 s, 0.35 after; each window wholly inside one part, so its range
  // against the scene's (90th percentile: a full part's away from the edges, which are few) is exactly the ratio
  const t = Array.from({ length: 4600 }, (_, j) => j * 10), amp = (x) => (x < 40000 ? 1 : x < 43000 ? 0.4 : 0.35);
  const w = quietWeight({ t, v: t.map((x, j) => (j % 2 ? -1 : 1) * amp(x)) }, t);
  assert.equal(QUIET_LO, 0.3); assert.equal(QUIET_HI, 0.5);
  assert.ok(Math.abs(w[4150] - 0.5) < 1e-5, `ratio 0.4: ${w[4150]}`);
  assert.ok(Math.abs(w[4450] - 0.75) < 1e-5, `ratio 0.35: ${w[4450]}`);
  assert.equal(w[2000], 0);
});

test('paw-g4lel: Blend weighs the base against the secondary too: small under a big stroke fills, about as big leads; the larger weight wins', () => {
  // a steady 1.2 Hz base all through (never quiet against itself) against a 1.9 Hz secondary of amplitude 1
  const t = Array.from({ length: 1000 }, (_, j) => j * 10), mid = t.map((x, j) => j).filter((j) => t[j] > 1500 && t[j] < 8500);
  const sine = (a, hz) => ({ t, v: t.map((x) => a * Math.sin((2 * Math.PI * hz * x) / 1000)) }), sec = sine(1, 1.9);
  const at = (a) => { const w = quietWeight(sine(a, 1.2), t, -Infinity, Infinity, sec); return mid.map((j) => w[j]); };
  assert.ok(at(0.2).every((x) => x === 1), 'a fifth of the secondary: it fills');
  assert.ok(at(1).every((x) => x === 0), 'as big: the base keeps its strokes');
  assert.ok(at(0.4).every((x) => x > 0.2 && x < 0.8), 'between QUIET_LO and QUIET_HI: part way');
  assert.ok(Array.from(quietWeight(sine(0.2, 1.2), t)).every((x) => x === 0), 'no secondary given: only the base against itself');
  // a base that stops still fills under a secondary smaller than it was
  const stops = { t, v: t.map((x) => (x > 4000 && x < 7000 ? 0 : Math.sin((2 * Math.PI * 1.2 * x) / 1000))) }, w = quietWeight(stops, t, -Infinity, Infinity, sine(0.1, 1.9));
  assert.ok(w[550] > 0.99 && w[200] === 0, `stopped ${w[550]}, stroking ${w[200]}`);
});

test('a span across a cut is not faded at the cut (each run scene separately); its own ends are', () => {
  const t = Array.from({ length: 1000 }, (_, j) => j * 10), base0 = { t, v: Float32Array.from(t, (x) => Math.sin(x / 300)) }, alt = { t, v: Float32Array.from(t, (x) => Math.cos(x / 170)) };
  const ov = [{ t0: 2000, t1: 8000, ch: alt, sec: true }];
  const A = splice(base0, ov, { lo: -Infinity, hi: 5000 }), B = splice(base0, ov, { lo: 5000, hi: Infinity });
  const whole = (o) => splice(base0, [{ t0: -1e9, t1: 1e9, ch: alt, sec: true }], o);   // the override at full weight in that scene
  assert.equal(B.v[500], whole({ lo: 5000, hi: Infinity }).v[500], 'the next scene starts on the override, not faded in from the base');
  assert.equal(A.v[499], whole({ lo: -Infinity, hi: 5000 }).v[499], 'the scene before runs to the cut on it');
  assert.equal(A.v[200], base0.v[200], 'its own start still fades in');
  // paw-4507m: nor is a camera move, a turntable or a modifier's depth: the picture changes at the cut, so there is nothing to fade from
  const his = splice(base0, [{ t0: 2000, t1: 8000, ch: alt }], { lo: 5000, hi: Infinity }), one = splice(base0, [{ t0: 2000, t1: 8000, ch: alt }], { lo: 5000, hi: Infinity, blendMs: 1 });
  assert.equal(his.v[501], one.v[501], 'his range starts on itself at the cut');
});

test("a secondary keeps its own sign; his own range override is still turned to agree with the base", () => {
  const t = Array.from({ length: 600 }, (_, j) => j * 10), base0 = { t, v: Float32Array.from(t, (x) => Math.sin(x / 400)) }, anti = { t, v: Float32Array.from(t, (x) => -Math.sin(x / 400)) };
  const at = 3000 / 10, sec = splice(base0, [{ t0: 1000, t1: 5000, ch: anti, sec: true }], {}), his = splice(base0, [{ t0: 1000, t1: 5000, ch: anti }], {});
  assert.ok(Math.abs(his.v[at] - base0.v[at]) < 1e-4, 'his override, anti-correlated, is flipped onto the base');
  assert.ok(Math.abs(sec.v[at] - (-base0.v[at])) < 1e-4, "the secondary plays its own way up");
});

test("a secondary blends fusion's timing by its weight, as the stroke: no step at a ramp", () => {
  // the base's timing sits well away from both strokes, so a switch at any weight would step by about 1 (paw-719pb re-review)
  const t = Array.from({ length: 600 }, (_, j) => j * 10), b = { t, v: Float32Array.from(t, (x) => Math.sin(x / 400)), timing: Float32Array.from(t, () => 2) };
  const w = Float32Array.from(t, (x) => Math.min(1, Math.max(0, (x - 2000) / 1000))), alt = { t, v: Float32Array.from(t, (x) => Math.sin(x / 90)), w };
  const out = splice(b, [{ t0: 1000, t1: 5000, ch: alt, sec: true }], {});
  assert.equal(out.timing[150], b.timing[150], 'weight 0: the base keeps its timing');
  assert.ok(Math.abs(out.timing[350] - out.v[350]) < 1e-6, 'weight 1: the spliced signal times itself');
  let natural = 0, worst = 0;
  for (let j = 1; j < t.length; j++) { natural = Math.max(natural, Math.abs(out.v[j] - out.v[j - 1])); worst = Math.max(worst, Math.abs(out.timing[j] - out.timing[j - 1])); }
  assert.ok(worst < 3 * natural, `timing steps at most ${worst.toFixed(3)} (the stroke's own ${natural.toFixed(3)})`);
});
