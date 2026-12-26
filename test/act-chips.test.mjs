// paw-s1mb9: the act chips (features/tracking/act-chips.js): when an action gets "Track the hand", on synthetic runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actSpans, sidesOf, chipsOf, followOf, chipLabel, chipTip, chipFit, dismissChip, chipDismissed, onlyPart, paintAt, MIN_MS } from '../src/features/tracking/act-chips.js';
import { normCleared } from '../src/lib/cleared.js';
import { series } from '../src/lib/runs.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

const T = Array.from({ length: 600 }, (_, k) => k * 33);   // 19.8 s
const ch = (f) => series(T.map((t) => [t, f(t)]));
const run = (id, names, f = () => 0.1) => ({ id, channels: Object.fromEntries(names.map((n) => [`sem_${n}_n`, ch(f)])) });
const base = (id, t0, act, more = {}) => ({ id, kind: 'base', t0, ...(act ? { tag: act, path: pathOfAct(act) } : {}), ...more });
const plays = (id, t0 = 0, t1 = 19800) => ({ kind: 'run', id, t0, t1 });
const chips = (marks, pieces, runs, o = {}) => chipsOf(actSpans(marks, 19800), pieces, (id) => runs.find((r) => r.id === id), o.base, o.cleared);

test('the sides: what the act moves with, the one he must paint first', () => {
  assert.deepEqual(sidesOf(pathOfAct('HA1')).map((s) => [s.part, s.who]), [['hand', 'c2'], ['penis', 'c1']]);
  assert.deepEqual(sidesOf(pathOfAct('MO1')).map((s) => [s.part, s.who]), [['penis', 'c2'], ['head', 'c1']]);   // in a mouth: the shaft first
  assert.deepEqual(sidesOf(pathOfAct('AN1')).map((s) => s.part), ['torso', 'penis'], 'the hole is hidden by what is in it');
  assert.deepEqual(sidesOf(null), []);
});

test('act spans: bases to the next base, secondaries their own; idle, lineup and presenting have no parts', () => {
  const marks = [base('a', 0, 'HA1'), base('b', 5000, null, { tag: 'idle' }), base('c', 8000, null, { tag: 'presenting' }), base('d', 12000, 'MO1'),
    { id: 's', kind: 'second', t0: 13000, t1: 17000, tag: 'AN17', path: pathOfAct('AN17'), mode: 'blend' }, { id: 'm', kind: 'mod', t0: 1000, t1: 4000, tag: 'throbbing', mode: 'blend' }];
  assert.deepEqual(actSpans(marks, 19800).map((s) => [s.id, s.t0, s.t1, s.family]), [['a', 0, 5000, 'manual'], ['d', 12000, 19800, 'oral'], ['s', 13000, 17000, 'oral']]);
});

test('an old project with no paths: its tags say the parts', () => {
  const marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'stroking' }, { id: 'b', kind: 'base', t0: 6000, tag: 'custom:jerk', label: 'Jerk', family: 'manual' }];
  const S = actSpans(marks, 19800);
  assert.deepEqual(S.map((s) => s.sides.map((x) => x.part).join('+')), ['hand+penis', 'hand+penis']);
  assert.deepEqual(chips(marks, [], []).map((c) => [c.t0, chipLabel(c)]), [[0, 'Track the hand'], [6000, 'Track the hand']]);
});

test('a chip where nothing follows the hand: no run, the Flow pass, a Track with no hand or its hand lost', () => {
  const marks = [base('a', 0, 'HA1')];
  assert.equal(chips(marks, [], []).length, 1, 'never tracked');
  assert.equal(chips(marks, [plays('flow')], [{ id: 'flow', channels: {} }]).length, 1, 'the Flow pass plays it');
  assert.equal(chips(marks, [plays('r')], [run('r', ['penis', 'balls', 'hips'])]).length, 1, "the tagger's parts only");
  const lost = run('r', ['c2_hand_r', 'c1_penis']);
  lost.channels.sem_c2_hand_r_n = ch((t) => (t < 2000 ? 0.1 : 0));
  assert.equal(chips(marks, [plays('r')], [lost]).length, 1, 'the hand lost after 2 s');
  const c = chips(marks, [plays('r')], [run('r', ['penis', 'balls', 'hips'])])[0];
  assert.deepEqual([c.part, c.who, c.family, c.t0, c.t1], ['hand', 'c2', 'manual', 0, 19800]);
});

test('no chip where a run already follows the part: the Top\'s hand (or the tagger\'s unnamed one) and the penis', () => {
  const marks = [base('a', 0, 'HA1')];
  assert.deepEqual(chips(marks, [plays('r')], [run('r', ['c2_hand_r', 'c1_penis'])]), []);
  assert.deepEqual(chips(marks, [plays('r')], [run('r', ['hand', 'penis'])]), []);
  // the wrong character's hand: the Bottom's own hand is not the handjob's
  assert.equal(chips(marks, [plays('r')], [run('r', ['c1_hand_r', 'c1_penis'])])[0].who, 'c2');
  // one group cannot be both sides
  assert.equal(chips(marks, [plays('r')], [run('r', ['c2_hand_r'])])[0].part, 'penis');
  const f = followOf(actSpans(marks, 19800)[0], [plays('r')], () => run('r', ['c2_hand_r', 'c1_penis', 'c1_tail']));
  assert.deepEqual([f.ms, f.groups], [19800, ['c2_hand_r', 'c1_penis']]);
});

test('fellatio: the shaft alone follows it, or the head alone; the chip asks for the shaft, for the head once the shaft was lost (owner 2026-12-24)', () => {
  const marks = [base('a', 0, 'MO1')], one = (r) => chips(marks, [plays('r')], [r]);
  assert.deepEqual(chips(marks, [], []).map((c) => [c.part, c.who, chipLabel(c)]), [['penis', 'c2', 'Track the penis']]);
  assert.deepEqual(one(run('r', ['c2_penis'])), []);
  assert.deepEqual(one(run('r', ['c1_head'])), []);
  assert.equal(one(run('r', ['c2_balls']))[0].part, 'penis', 'the balls are not the shaft');
  const lost = run('r', ['c2_penis']); lost.channels.sem_c2_penis_n = ch((t) => (t < 2000 ? 0.1 : 0));
  assert.equal(chipLabel(one(lost)[0]), 'Track the head');
  // Track part: SAM alone, no points. Sure of the shaft over 60 % of the frames, or not
  const sam = (f) => ({ id: 'r', channels: { sem_c2_penis_in: ch(() => 0.5), sem_c2_penis_in_conf: ch(f) } });
  assert.deepEqual(one(sam(() => 0.9)), []);
  assert.equal(one(sam((t) => (t % 800 < 400 ? 0.9 : 0)))[0].part, 'head');
  // a handjob still needs its hand
  assert.equal(chips([base('a', 0, 'HA1')], [plays('r')], [run('r', ['c1_penis'])])[0].part, 'hand');
});

test('a toy in a hole: the toy alone follows it, points or SAM; lost, the chip asks for the torso, never the hole (owner 2026-12-24)', () => {
  const path = { rw: 'c1', gw: 'y1', rp: 'anus', gp: 'toy', act: 'AN4' }, marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'AN4', path }], one = (r) => chips(marks, [plays('r')], [r]);
  const sam = (f) => ({ id: 'r', channels: { sem_y1_penis_in: ch(() => 0.5), sem_y1_penis_in_conf: ch(f) } });
  assert.equal(chipLabel(chips(marks, [], [])[0]), 'Track the toy');
  assert.deepEqual(one(sam(() => 0.9)), []);
  assert.deepEqual(one(run('r', ['y1_penis'])), []);
  assert.equal(chipLabel(one(run('r', ['c1_taint']))[0]), 'Track the toy', 'the body alone: the toy was never tried');
  const lost = sam((t) => (t % 800 < 400 ? 0.9 : 0)); lost.channels.sem_c1_taint_n = ch(() => 0.1);
  assert.deepEqual(one(lost), [], 'the toy was lost: the body does');
  assert.equal(chipLabel(one(sam((t) => (t % 800 < 400 ? 0.9 : 0)))[0]), 'Track the torso');
  assert.equal(chipLabel(one(run('r', ['c1_penis']))[0]), 'Track the toy', 'his own penis is not the toy');
  // a penis in a hole still wants both sides
  assert.equal(chipLabel(chips([base('a', 0, 'AN1')], [plays('r')], [run('r', ['c2_penis'])])[0]), 'Track the torso');
});

test('half the span followed is enough; under half is a chip; his baked points count as followed', () => {
  const marks = [base('a', 0, 'HA1')], r = [run('r', ['c2_hand_r', 'c1_penis']), { id: 'flow', channels: {} }];
  assert.deepEqual(chips(marks, [plays('r', 0, 10000), plays('flow', 10000, 19800)], r), [], '10 of 19.8 s');
  assert.equal(chips(marks, [plays('r', 0, 9000), plays('flow', 9000, 19800)], r)[0].ms, 9000);
  assert.deepEqual(chips(marks, [plays('r', 0, 5000)], r, { base: [{ at: 6000, pos: 0 }, { at: 19000, pos: 100 }] }), [], 'baked after 5 s');
});

test('no chip on a span shorter than two slow strokes, nor on one he dismissed (kept in the project)', () => {
  assert.deepEqual(chips([base('a', 0, 'HA1'), base('b', MIN_MS - 1, null, { tag: 'idle' })], [], []), []);
  assert.equal(chips([base('a', 0, 'HA1'), base('b', MIN_MS, null, { tag: 'idle' })], [], []).length, 1);
  const marks = [base('a', 0, 'HA1')], [c] = chips(marks, [], []);
  const cleared = dismissChip([], c.act, c.t0, c.t1);
  assert.deepEqual(chips(marks, [], [], { cleared }), []);
  assert.equal(dismissChip(cleared, c.act, c.t0, c.t1), cleared, 'already: the same list');
  assert.deepEqual(normCleared(JSON.parse(JSON.stringify(cleared))), cleared, 'survives a save and reopen');
  assert.equal(chipDismissed(cleared, 'base', 0, 19800 * 3), false, 'a span three times longer is another span');
  assert.equal(chipDismissed([{ kind: 'chip', t0: c.t0, t1: c.t1 }], 'base', c.t0, c.t1), true, 'one saved before it had act is a base\'s');
});

test('dismissing a base chip leaves the chip of a secondary inside it, and the other way round', () => {
  const marks = [base('a', 0, 'HA1'), { id: 's', kind: 'second', t0: 2000, t1: 8000, tag: 'MO1', path: pathOfAct('MO1'), mode: 'blend' }, base('b', 10000, null, { tag: 'idle' })];
  const all = chips(marks, [], []), [b, s] = all;
  assert.deepEqual(all.map((c) => [c.act, c.t0, c.t1]), [['base', 0, 10000], ['second', 2000, 8000]]);
  const left = (cleared) => chips(marks, [], [], { cleared: normCleared(JSON.parse(JSON.stringify(cleared))) }).map((c) => c.act);
  assert.deepEqual(left(dismissChip([], s.act, s.t0, s.t1)), ['base'], 'the secondary dismissed: the base keeps its chip');
  assert.deepEqual(left(dismissChip([], b.act, b.t0, b.t1)), ['second'], 'the base dismissed: the secondary keeps its chip');
  assert.deepEqual(normCleared([{ kind: 'chip', act: 'mod', t0: 0, t1: 5000 }]), [], 'an act kind that is not base or second is dropped');
});

test('label and tooltip: his part names, 60 characters or fewer', () => {
  const [c] = chips([base('a', 0, 'HA1')], [], []);
  assert.equal(chipLabel(c), 'Track the hand');
  assert.equal(chipTip(c), "Paint the Top's hand, then T tracks only this action");
  for (const act of ['MO1', 'AN1', 'VA1', 'FT1', 'TL1', 'HA2']) { const [x] = chips([base('a', 0, act)], [], []); assert.ok(chipTip(x, 'Shift+T').length <= 60, chipTip(x, 'Shift+T')); }
});

test("Suggest kept to the chip's part: the character's own, else the best one given that character", () => {
  const g = (name, part, score, who = name.split('_')[0]) => ({ name, who, part, side: null, poly: [[0, 0], [0.1, 0], [0.1, 0.1]], score, source: 'tagger' });
  const all = [g('c1_head', 'head', 0.9), g('c1_hand_r', 'hand', 0.6), g('c1_hand_l', 'hand', 0.8), g('c1_penis', 'penis', 0.9)];
  assert.deepEqual(onlyPart(all, { part: 'hand', who: 'c2' }).map((x) => x.name), ['c2_hand_l']);
  assert.deepEqual(onlyPart([...all, g('c2_hand_r', 'hand', 0.4)], { part: 'hand', who: 'c2' }).map((x) => x.name), ['c2_hand_r']);
  assert.deepEqual(onlyPart(all, { part: 'tail', who: 'c2' }), []);
});

test('the paint frame: the longest stretch of a shot no run follows, never a shot already followed (review: 5 / 4 / 4 / 7 s shots)', () => {
  const marks = [base('a', 0, 'HA1')], shots = [[0, 5000], [5000, 9000], [9000, 13000], [13000, 19800]].map(([start_ms, end_ms]) => ({ start_ms, end_ms }));
  const r = [run('r', ['c2_hand_r', 'c1_penis']), { id: 'flow', channels: {} }];
  const [c] = chips(marks, [plays('flow', 0, 13000), plays('r', 13000, 19800)], r);
  assert.deepEqual(c.gaps, [[0, 13000]]);
  assert.deepEqual(paintAt(shots, c), { k: 0, t: 2500 }, 'the 5 s shot, not the followed 6.8 s one');
  assert.deepEqual(paintAt(shots, chips(marks, [], [])[0]), { k: 3, t: 16400 }, 'nothing followed: the longest shot');
  assert.deepEqual(paintAt([], c), { k: -1, t: 6500 }, 'no shots: the middle of the longest gap');
  const f = followOf(actSpans(marks, 19800)[0], [plays('r', 2000, 4000)], () => r[0], [{ at: 10000, pos: 0 }, { at: 12000, pos: 100 }]);
  assert.deepEqual([f.ms, f.gaps], [17800, [[0, 2000]]], 'a run and an uncovered stretch with baked points both close a gap');
  assert.equal(f.runMs, 2000, "followed by a run: his two points at 10 s are no run's (the Inspector said 90 %)");
});

test("a dismissed chip from a hand-edited project: t0 / t1 must be numbers", () => {
  assert.deepEqual(normCleared([{ kind: 'chip', t0: '1000', t1: '5000' }, { kind: 'chip', t0: 1000 }, { kind: 'chip', t0: 1000, t1: 5000 }]), [{ kind: 'chip', t0: 1000, t1: 5000 }]);
});

test('the chip shrinks to its icon where its words would cover more than a third of the action (the owner grabs and double-clicks the action there)', () => {
  const full = 140;   // "Track the hand" with its icon and x
  assert.deepEqual(chipFit([[50, 600]], full, 600), { left: 50, max: 546, small: false }, 'normal zoom: as before');
  assert.deepEqual(chipFit([[50, 300]], full, 300), { left: 50, max: 246, small: true }, '140 of 300 px');
  assert.deepEqual(chipFit([[50, 150], [200, 700]], full, 600), { left: 200, max: 496, small: false }, 'the first room its words fit in');
  assert.equal(chipFit([[50, 150]], full, 150).small, true, 'cut short: still over a third');
  assert.equal(chipFit([[50, 100]], full, 900), null, 'no clear room');
});
