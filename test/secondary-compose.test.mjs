// paw-719pb: a secondary's mode in the compose (runs-channel.js channelPatch with the store's spans, secondary-spans.js), on the
// synthetic rimming base with a handjob span (test/secondary-synth.mjs): inside and outside the span, the quiet gap, no source,
// his pins, his anchors, the chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelPatch } from '../src/lib/runs-channel.js';
import { secondarySpans } from '../src/features/tracking/secondary-spans.js';
import { actSpans, chipsOf, quietChips, chipLabel } from '../src/features/tracking/act-chips.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { secRun, truthOf, turnsOf, scoreIn, S0, S1, Q0, Q1, T, N } from './secondary-synth.mjs';

const ASPECT = 16 / 9, END = T[N - 1] + 1, BASE = { id: 'b', kind: 'base', tag: 'AN17', path: pathOfAct('AN17'), t0: 0 };
const marks = (mode) => [BASE, { id: 's', kind: 'second', tag: 'HA1', path: pathOfAct('HA1'), t0: S0, t1: S1, mode }];
const D = { smart: true, acts: ['anal', 'licking'] };
function play(mode, { run = secRun(), d = D, flow = false, quiet = false } = {}) {
  if (flow) { run.painted = []; run.flow = turnsOf(truthOf('ignore', { quiet })).map(([x, y]) => [x, 50 + 50 * y]); }   // flow follows the head
  const p = channelPatch(run, 'fused', {}, [], { aspect: ASPECT, derives: [d], spans: secondarySpans(marks(mode)) });
  return Array.from(p.points0.at, (x, k) => [x, p.points0.pos[k]]);
}
const outside = (P) => P.filter(([x]) => x < S0 - 400 || x >= S1 + 400);
const turns = (mode, o) => turnsOf(truthOf(mode, o));

test('Override: the hand drives the stroke inside its span; outside, the base exactly', () => {
  const ign = play('ignore'), ov = play('override');
  const inO = scoreIn(ov, turns('override'), S0 + 300, S1 - 300), inI = scoreIn(ign, turns('override'), S0 + 300, S1 - 300);
  assert.ok(inO.f1 > 0.95 && inO.f1 > inI.f1 + 0.15, `hand turns inside: override ${inO.f1.toFixed(3)} vs ignore ${inI.f1.toFixed(3)}`);
  // outside the span (and its cross-fades) the same turns; their depth moves a few pos (the scene's depth scale reads the span too)
  assert.deepEqual(outside(ov).map(([x]) => x), outside(ign).map(([x]) => x));
  assert.ok(outside(ov).every(([, y], k) => Math.abs(y - outside(ign)[k][1]) <= 6));
});

test('Blend: the base keeps its strokes where it moves and the hand fills where it goes quiet', () => {
  const run = () => secRun({ quiet: true });
  const ign = play('ignore', { run: run() }), bl = play('blend', { run: run() });
  const g = (P) => scoreIn(P, turns('blend', { quiet: true }), Q0 + 300, Q1 - 300).f1;
  assert.ok(g(bl) > g(ign) + 0.1, `the quiet gap follows the hand: blend ${g(bl).toFixed(3)} vs ignore ${g(ign).toFixed(3)}`);
  assert.deepEqual(outside(bl), outside(ign));
  // no gap: the base strokes through the span, so Blend plays exactly as Ignore
  assert.deepEqual(play('blend'), play('ignore'), 'with the head stroking the whole span, Blend changes nothing');
});

test('Blend where flow plays: flow keeps its points except in the quiet gap', () => {
  const ign = play('ignore', { run: secRun({ quiet: true }), flow: true, quiet: true }), bl = play('blend', { run: secRun({ quiet: true }), flow: true, quiet: true });
  const g = (P) => scoreIn(P, turns('blend', { quiet: true }), Q0 + 300, Q1 - 300).f1;
  assert.ok(g(bl) > g(ign) + 0.3, `gap: blend ${g(bl).toFixed(3)} vs ignore ${g(ign).toFixed(3)}`);
  const keep = (P) => P.filter(([x]) => (x >= S0 && x < Q0 - 1500) || (x >= Q1 + 1500 && x < S1));
  assert.deepEqual(keep(bl), keep(ign), "flow's own points where the head strokes");
});

test('no source: the hand is not tracked, the base plays and the act chip asks for the hand', () => {
  const run = () => secRun({ handTracked: false });
  for (const mode of ['override', 'blend']) assert.deepEqual(play(mode, { run: run() }), play('ignore', { run: run() }), mode);
  const r = run(), chips = chipsOf(actSpans(marks('override'), END).filter((a) => a.kind === 'second'), [{ kind: 'run', id: r.id, t0: 0, t1: END }], () => r);
  assert.deepEqual(chips.map(chipLabel), ['Track the hand']);
});

test('his picks win: Smart off, a source he picked, the act turned off keep the base; his stroke settings do not', () => {
  for (const d of [{ ...D, smart: false }, { ...D, source: 'proj' }, { ...D, fuse: { actsOff: ['handjob'] } }]) assert.deepEqual(play('override', { d }), play('ignore', { d }), JSON.stringify(d));
  // paw-g4lel: Fused picked (the chip already playing, or Track's timing back from flow's) is Smart stroke's own stroke: the mode plays
  const f = { ...D, source: 'fused' };
  assert.deepEqual(play('override', { d: f }), play('override'), 'Fused picked: Override as without the pick');
  assert.deepEqual(play('blend', { run: secRun({ quiet: true }), d: f }), play('blend', { run: secRun({ quiet: true }) }), 'Fused picked: Blend as without the pick');
  const d = { ...D, strokes: { minMs: 90 } }, inO = scoreIn(play('override', { d }), turns('override'), S0 + 300, S1 - 300).f1;
  assert.ok(inO > 0.9, `a Size / stroke setting: the hand still drives the span (${inO.toFixed(3)})`);
});

test("the secondary's direction is its own: an anchor outside the span does not turn it over", () => {
  // each turn of the span: a top (over 50) or a bottom, matched within 100 ms
  for (const seed of [1, 2, 3]) {
    const plain = play('override', { run: secRun({ seed }) }), P = plain.filter(([x]) => x >= S0 + 600 && x < S1 - 600);
    assert.ok(P.length > 6);
    for (const an of [{ ms: 3000, pos: 0 }, { ms: 16000, pos: 100 }]) {
      const anch = play('override', { run: secRun({ seed }), d: { ...D, anchors: [an] } }), pairs = P.map(([x, y]) => [y > 50, anch.find(([u]) => Math.abs(u - x) <= 100)]).filter(([, q]) => q);
      assert.ok(pairs.length >= 0.8 * P.length, `seed ${seed}, anchor at ${an.ms}: turns matched`);
      assert.deepEqual(pairs.map(([k, q]) => k === q[1] > 50), pairs.map(() => true), `seed ${seed}, anchor at ${an.ms}: the same tops and bottoms`);
    }
  }
});

test('his anchors inside the span hold: around each the base plays', () => {
  const at = S0 + 2500, d = { ...D, anchors: [{ ms: at, pos: 0 }] };
  const ov = play('override', { d }), ign = play('ignore', { d });
  const posAt = (P) => { const k = P.findIndex(([x]) => x > at); const [[x0, y0], [x1, y1]] = [P[k - 1], P[k]]; return y0 + ((y1 - y0) * (at - x0)) / (x1 - x0); };
  assert.ok(posAt(ign) < 10, 'the base meets his anchor (pos 0)');
  assert.ok(Math.abs(posAt(ov) - posAt(ign)) <= 10, `at his anchor: override ${posAt(ov).toFixed(0)} vs the base ${posAt(ign).toFixed(0)}`);
  assert.ok(scoreIn(ov, turns('override'), at + 800, S1 - 300).f1 > 0.9, 'the hand away from it');
});

test('paw-g4lel: a Blend whose base strokes all through (as big as the hand or more) fills nothing, and its chip says so; a quiet gap fills and has none', () => {
  const idle = (quiet) => { const r = secRun({ quiet }), sp = secondarySpans(marks('blend')); return { r: { ...r, ...channelPatch(r, 'fused', {}, [], { aspect: ASPECT, derives: [D], spans: sp }) } }; };
  const piece = (r) => [{ kind: 'run', id: r.id, t0: 0, t1: END }];
  const still = idle(false).r, gap = idle(true).r;
  assert.deepEqual(still.blendIdle, [[S0, S1]]);
  assert.equal(gap.blendIdle, null);
  const q = quietChips(marks('blend'), piece(still), () => still);
  assert.deepEqual(q.map(chipLabel), ['Base strokes all through']);
  assert.equal(quietChips(marks('blend'), piece(gap), () => gap).length, 0);
  assert.equal(quietChips(marks('override'), piece(still), () => still).length, 0, 'only a Blend');
  assert.equal(quietChips(marks('blend'), piece(still), () => still, [{ kind: 'chip', act: 'blend', t0: S0, t1: S1 }]).length, 0, 'dismissed');
});
