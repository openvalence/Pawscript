import test from 'node:test';
import assert from 'node:assert/strict';
import { ownedFxFor, followOwners, marksFromFx, handEdits, KNOT_LEAD_MS } from '../src/features/timeline/owned-fx.js';
import { mod, moment } from './timeline-fixtures.mjs';

const ids = () => { let n = 0; return () => `n${++n}`; };
const e = (id, kind, t0, t1, x = {}) => ({ id, kind, t0, t1, params: {}, ...x });

test('ownedFxFor: a tie brings the knot effect, popping on the tie; an Orgasm an orgasm that plays; Finish owns nothing, a Wriggle its wriggle', () => {
  const t = ownedFxFor(moment('tie', 10000), () => 'x');
  assert.deepEqual([t.kind, t.t0, t.t1, t.params.mode, t.params.popAt, t.on], ['knotting', 8500, 11500, 'single', 0.5, 'momenttie10000']);
  assert.equal(KNOT_LEAD_MS, 1500);
  assert.equal(ownedFxFor(moment('untie', 10000), () => 'x').params.mode, 'unknot');
  const s = ownedFxFor(moment('spurt', 900), () => 'x');
  assert.deepEqual([s.kind, s.t0, s.t1], ['spurt', 900, 900]);
  const f = ownedFxFor(mod('orgasm', 8000, 10500), () => 'o');
  assert.deepEqual([f.id, f.kind, f.t0, f.t1, f.muted, f.on], ['o', 'orgasm', 8000, 10500, undefined, 'modorgasm8000']);
  assert.equal(ownedFxFor(mod('finish', 8000, 10500), () => 'o'), null, 'Finish is after the cumming: a signal, no shaping');
  assert.equal(ownedFxFor(mod('knotting', 1, 5), () => 'k').kind, 'knotting');
  assert.equal(ownedFxFor(mod('throbbing', 1, 5), () => 't').kind, 'throbbing');
  assert.deepEqual(ownedFxFor(mod('wiggle', 1, 5), () => 'w'), { id: 'w', kind: 'wriggle', t0: 1, t1: 5, params: {}, on: 'modwiggle1' }, 'paw-txcdg: a Wriggle mark plays a Wriggle');
});

test('followOwners: an owned effect follows its owner; owner gone, owned effect gone', () => {
  const m = mod('knotting', 2000, 7000), fx = [e('k', 'knotting', 2000, 6000, { on: m.id }), e('s', 'shape', 0, 5)];
  assert.equal(followOwners(fx, [m])[0].t1, 7000);
  assert.deepEqual(followOwners(fx, []).map((x) => x.id), ['s']);
  const same = [e('k', 'knotting', 2000, 7000, { on: m.id })];
  assert.equal(followOwners(same, [m]), same);
  const tie = [e('k', 'knotting', 0, 0, { on: 'momenttie1000' })];
  assert.deepEqual([followOwners(tie, [moment('tie', 1000)])[0].t0, followOwners(tie, [moment('tie', 1000)])[0].t1], [0, 2000], 'centered on the moment (paw-7p1h)');
});

test('marksFromFx: old event effects move onto the action line, an orgasm onto an Orgasm modifier (owner 2026-12-14)', () => {
  const fx = [e('o', 'orgasm', 8000, 10500), e('i', 'idle', 15000, 18000), e('s', 'shape', 0, 5)];
  const r = marksFromFx(fx);
  const og = r.marks.find((m) => m.tag === 'orgasm');
  assert.deepEqual([og.kind, og.t0, og.t1], ['mod', 8000, 10500]);
  assert.equal(r.fx.find((x) => x.id === 'o').on, og.id);
  assert.deepEqual(r.marks.filter((m) => m.kind === 'base').map((m) => [m.tag, m.t0, m.t1]), [['idle', 15000, 18000]]);
  assert.ok(!r.fx.some((x) => x.kind === 'idle'));
  assert.deepEqual(handEdits(r.fx), [], 'an owned one and a script edit (its mark: markScripts) are no hand edits');
  assert.equal(r.note, 'old modifiers: 2 now on the action line');
});

test('marksFromFx: knotting, throbbing, spurt get marks; params and mute kept; nothing lost', () => {
  const fx = [e('k', 'knotting', 1000, 3000, { params: { mode: 'none' } }), e('t', 'throbbing', 4000, 6000), e('p', 'spurt', 7000, 7000), e('o', 'orgasm', 8000, 9000, { muted: false }), e('o2', 'orgasm', 8500, 9500)];
  const r = marksFromFx(fx, 20000, ids());
  assert.equal(r.fx.length, 5);
  assert.equal(r.fx.find((x) => x.id === 'k').params.mode, 'none');
  assert.deepEqual(r.marks.map((m) => [m.kind, m.tag]).sort(), [['mod', 'knotting'], ['mod', 'orgasm'], ['mod', 'orgasm'], ['mod', 'throbbing'], ['moment', 'spurt']]);
  for (const id of ['k', 't', 'p', 'o', 'o2']) assert.ok(r.fx.find((x) => x.id === id).on, id);   // modifiers may overlap: each orgasm its own Orgasm
  assert.equal(r.fx.find((x) => x.id === 'o').muted, false);
  assert.equal(marksFromFx([e('s', 'shape', 0, 5)], 100).note, '');
});

test('marksFromFx: a refused knotting stays in fx and on the Hand edits row', () => {
  const bad = e('b', 'knotting', 5000, 5000), r = marksFromFx([bad], 20000);
  assert.deepEqual(r.fx, [bad]);
  assert.deepEqual(r.marks, []);
  assert.deepEqual(handEdits(r.fx), [bad]);
});

test('followOwners: a fractional owner time settles, a second call returns the same array', () => {
  const m = mod('knotting', 2000.4, 6000.6), once = followOwners([e('k', 'knotting', 0, 1, { on: m.id })], [m]);
  assert.deepEqual([once[0].t0, once[0].t1], [2000, 6001]);
  assert.equal(followOwners(once, [m]), once);
});

test("a handle drag's playhead: the handle's new time when the drag moves it, none when it cannot (an owned effect's span)", async () => {
  const { handleTimeAfter } = await import('../src/features/timeline/fx-edit.js');
  const sp = { id: 's', kind: 'spurt', t0: 5000, t1: 5000, params: {} };
  assert.equal(handleTimeAfter(sp, 'at', { $t0: 6000, $t1: 6000, vel: 1 }), 6000, 'a spurt of the Effects row moves');
  assert.equal(handleTimeAfter({ ...sp, on: 'm1' }, 'at', { $t0: 6000, $t1: 6000, vel: 1.2 }), null, 'a spurt a moment owns: its frame is the moment\'s');
  const k = { id: 'k', kind: 'knotting', t0: 0, t1: 4000, params: { mode: 'single', popAt: 0.5 }, on: 'm2' };
  assert.equal(handleTimeAfter(k, 'popAt', { popAt: 0.75 }), 3000, 'an owned knot\'s pop handle still moves in time');
  assert.equal(handleTimeAfter(k, 'knotIn', { knotIn: 40 }), null, 'an up / down one does not');
});
