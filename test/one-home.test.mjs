// The modifiers' one home (paw-bmlb6.3): a project's script edits open as modifier marks that own them, playing what they played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FX_KINDS, FX_KIND_IDS, applyFx, envOf, driveOf, chosenIn, orderOf, moveInOrder } from '../src/lib/fx.js';
import { railLayout } from '../src/features/timeline/action-rail.js';
import { freshParams } from '../src/lib/fx-kinds.js';
import { NAMED, isModKind, kindOfTag, tagOfKind } from '../src/features/timeline/families.js';
import { ownedFxFor, markScripts, splitMod, clipOf, pasteMarks } from '../src/features/timeline/owned-fx.js';
import { appDocFrom } from '../src/app/project-logic.js';
import { endingAuto } from '../src/features/timeline/read.js';
import { parse } from '../src/lib/io/index.js';

/** 6 s of strokes, 300 to 420 ms each, a wobble point inside some. */
function sampleStroke() {
  const out = [];
  for (let t = 0, k = 0; t <= 6000; t += 300 + ((k * 37) % 120), k++) {
    const top = k % 2 === 1, wob = [0, 4, -3, 2, -5, 3][k % 6];
    out.push({ at: t, pos: top ? 86 + (wob > 0 ? 4 : wob) : 14 + wob });
    if (k % 3 === 0 && t < 6000) out.push({ at: t + 150, pos: top ? 62 : 40 });
  }
  return out;
}

const long = () => Array.from({ length: 6 }, (_, k) => sampleStroke().map((q) => ({ at: q.at + k * 6400, pos: q.pos }))).flat();
const n = () => { let k = 0; return () => `n${++k}`; };
const SCRIPT = FX_KIND_IDS.filter((k) => !FX_KINDS[k].event && !FX_KINDS[k].point && !FX_KINDS[k].system && k !== 'nudge');
const file = (modifiers, marks = []) => parse(JSON.stringify({ format: 'pawproj', version: 5, knots: 'cycles', media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 38000, fps: 30 }, axes: { stroke: long().map((q) => [q.at, q.pos]) }, chapters: [],
  shots: [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 38000 }], marks: { v: 1, list: marks }, modifiers }));

test('every kind a person places is a modifier mark, and its mark brings that kind', () => {
  for (const k of SCRIPT) {
    assert.ok(isModKind(k), k);
    const e = ownedFxFor({ id: 'm', kind: 'mod', tag: tagOfKind(k), t0: 1000, t1: 5000 }, () => 'x', { minGapMs: 20 });
    assert.deepEqual([e.kind, e.on, e.t0, e.t1], [k, 'm', 1000, 5000]);
    assert.equal(kindOfTag(tagOfKind(k)), k);
    assert.equal(NAMED[tagOfKind(k)].label, FX_KINDS[k].label, 'one name');
    assert.equal(!!NAMED[tagOfKind(k)].retired, !!FX_KINDS[k].retired, 'offered or not, as the engine says');
  }
  for (const k of ['nudge', 'patch', 'join', 'spurt', 'nosuch']) assert.ok(!isModKind(k), k);
});

test('a project from before opens with its script edits as marks: nothing dropped, every one plays the same, the same ids each time', () => {
  const mods = SCRIPT.map((k, i) => ({ id: `e${i}`, kind: k, t0: 1000 + i * 700 + (i % 3) * 0.3, t1: 9000 + i * 900, params: { ...freshParams(k, { minGapMs: 20 }), ...(k === 'offset' ? { amount: -18 } : {}) }, ...(i % 4 === 1 && { muted: true }), ...(i % 5 === 2 && { baked: true }), ...(i === 3 && { label: 'Mine' }) }));
  mods.push({ id: 'nd', kind: 'nudge', t0: 4000, t1: 6000, params: { at: 5000, dpos: -10 } });
  const d = appDocFrom(file(mods)), again = appDocFrom(file(mods));
  assert.deepEqual(d.fx.map((e) => e.id), mods.map((e) => e.id).sort((a, b) => mods.find((e) => e.id === a).t0 - mods.find((e) => e.id === b).t0), 'all there, in order');
  assert.deepEqual(d.marks, again.marks);
  assert.deepEqual(d.fx.filter((e) => !e.on).map((e) => e.id), ['nd'], 'only the hand edit has no mark');
  for (const e of d.fx.filter((x) => x.on)) { const m = d.marks.find((x) => x.id === e.on); assert.deepEqual([m.kind, kindOfTag(m.tag), m.t0, m.t1], ['mod', e.kind, e.t0, e.t1]); }
  for (const w of mods) { const { on: _, t0: _a, t1: _b, ...e } = d.fx.find((x) => x.id === w.id), { t0: _c, t1: _d, ...was } = w; assert.deepEqual(e, was); }
  const base = long();
  for (const w of mods) assert.deepEqual(applyFx(base, [d.fx.find((x) => x.id === w.id)]), applyFx(base, [w]), w.kind);
  assert.deepEqual(applyFx(base, d.fx), applyFx(base, mods), 'all together');
  // the shots read as they did: a Smooth or a Wriggle over one says nothing about what happens in it
  const T = (x) => ({ shots: x.shots, marks: x.marks, fx: x.fx, dur: 38000 });
  assert.deepEqual(endingAuto(T(d)), endingAuto(T(appDocFrom(file([])))));
});

test('a saved mark keeps its own effect: opening what this version saved changes nothing', () => {
  const d = appDocFrom(file([{ id: 'a', kind: 'smooth', t0: 1000, t1: 5000, params: {} }]));
  const r = appDocFrom(file(d.fx, d.marks));
  assert.deepEqual([r.marks, r.fx], [d.marks, d.fx]);
  assert.deepEqual(markScripts(d.marks, d.fx).ids, []);
});

test('split: both halves play what the whole did, away from the cut', () => {
  const base = long(), m = { id: 'm', kind: 'mod', tag: 'amplitude', t0: 2000, t1: 22000, mode: 'blend' };
  const ids = { mark: n(), fx: n() };
  for (const [kind, params] of [['amplitude', { factor: 0.4, envFrom: 0, envIn: 0.3, envPeak: 1, envOut: 0.4, envTo: 0.2 }], ['amplitude', { factor: 0.4 }], ['shape', { lo: 25, hi: 70, loEnd: 0, hiEnd: 100 }]]) {
    const e = { id: 'e', kind, t0: 2000, t1: 22000, params, on: 'm' }, whole = applyFx(base, [e]);
    for (const t of [4000, 12000, 19000]) {
      const r = splitMod([{ ...m, tag: kind }], [e], 'm', t, ids), out = applyFx(base, r.fx), at = new Map(whole.map((q) => [q.at, q.pos]));
      const far = out.filter((q) => at.has(q.at) && Math.abs(q.at - t) > 1500 && q.at > 3500 && q.at < 20500);
      assert.ok(far.length > 20);
      const worst = Math.max(...far.map((q) => Math.abs(q.pos - at.get(q.at))));
      assert.ok(worst <= (kind === 'shape' ? 12 : 8), `${kind} ${JSON.stringify(params)} at ${t}: ${worst}`);
      assert.deepEqual([r.marks.length, r.marks.map((x) => [x.t0, x.t1])], [2, [[2000, t], [t, 22000]]]);
    }
  }
  assert.equal(splitMod([{ ...m, tag: 'insertion' }], [{ id: 'e', kind: 'insertion', t0: 2000, t1: 22000, params: {}, on: 'm' }], 'm', 9000, ids), null, 'half a push is another push');
});

test('split: each half has its own part of a drawn curve, of a number that follows the progress, and of every 2nd stroke', () => {
  const base = long(), m = { id: 'm', kind: 'mod', tag: 'wiggle', t0: 2000, t1: 22000, mode: 'blend' }, ids = { mark: n(), fx: n() };
  const e = { id: 'e', kind: 'wriggle', t0: 2000, t1: 22000, on: 'm', look: 'wriggle/tongue', z: 2, params: {}, env: [[0, 0], [0.3, 1], [0.6, 0.2], [1, 0.8]],
    only: { every: 3, first: 1 }, drive: { rate: { src: 'progress', lo: 0.5, hi: 1.5 }, slip: { src: 'size', lo: 0.3, hi: 1.7 } } };
  for (const t of [4000, 9000, 12000, 19000]) {
    const { fx: [L, R] } = splitMod([m], [e], 'm', t, ids, base), c = (t - 2000) / 20000, whole = envOf(e), f = envOf(L), g = envOf(R);
    for (let u = 0; u <= 1; u += 0.02) assert.ok(Math.abs((u <= c ? f(u / c) : g((u - c) / (1 - c))) - whole(u)) < 0.03, `the curve at ${u}, cut at ${c}`);
    assert.deepEqual([driveOf(L).rate.lo, driveOf(L).rate.hi, driveOf(R).rate.lo, driveOf(R).rate.hi].map((v) => +v.toFixed(3)), [0.5, 0.5 + c, 0.5 + c, 1.5].map((v) => +v.toFixed(3)));
    for (const h of [L, R]) assert.deepEqual([h.look, h.z, h.drive.slip, h.only.every], [e.look, 2, e.drive.slip, 3]);
    const inside = (l) => l.flatMap(([a, b]) => (a > t + 1500 && b < 21000 ? [a, b] : []));
    assert.deepEqual(inside(chosenIn(R, base)), inside(chosenIn(e, base)), `the same strokes after a cut at ${t}`);
  }
});

test('the rows are in the order they play, and Earlier / Later moves them', () => {
  const tags = ['smooth', 'tremolo', 'offset', 'flick'], marks = tags.map((tag, i) => ({ id: `m${i}`, kind: 'mod', tag, t0: 1000 * (i % 2), t1: 9000, mode: 'blend' }));
  let fx = [3, 1, 0, 2].map((i) => ({ id: `e${i}`, kind: tags[i], on: `m${i}`, t0: marks[i].t0, t1: 9000, params: {}, ...(i === 2 && { z: 1 }) }));
  const rows = () => railLayout({ marks, fx, shots: [], dur: 10000 }, { view: { start: 0, span: 10000 }, w: 1000, expanded: true, depth: 4 }).items.filter((i) => i.kind === 'mod').sort((a, b) => a.y0 - b.y0).map((i) => i.id);
  const plays = () => orderOf(fx, 'e0').map((e) => e.on);
  assert.deepEqual(rows(), plays());
  fx = moveInOrder(fx, 'e2', 0);
  assert.equal(plays()[0], 'm2');
  assert.deepEqual(rows(), plays());
});

test('copy, paste: a modifier with its settings, on its own', () => {
  const m = { id: 'm', kind: 'mod', tag: 'tremolo', t0: 2000, t1: 6000, mode: 'blend' };
  const e = { id: 'e', kind: 'tremolo', t0: 2000, t1: 6000, params: { depth: 7 }, on: 'm', link: 'L', muted: true, baked: true, only: { dir: 'in' }, env: [[0, 0], [1, 1]], look: 'tremolo/buzz', z: 2, drive: { depth: { src: 'size', lo: 0, hi: 2 } }, src: { run: 'r1' }, driveMasks: { balls: {} } };
  const r = pasteMarks([m], [e], clipOf([e], [m]), 10000, { fx: n(), dur: 13000 });
  const { id: _, on, ...got } = r.fx[1];
  assert.deepEqual(got, { kind: 'tremolo', t0: 10000, t1: 13000, params: { depth: 7 }, muted: true, only: { dir: 'in' }, env: [[0, 0], [1, 1]], look: 'tremolo/buzz', z: 2, drive: { depth: { src: 'size', lo: 0, hi: 2 } } });
  assert.deepEqual([r.ids, r.marks.find((x) => x.id === on).t1], [[on], 13000]);
});
