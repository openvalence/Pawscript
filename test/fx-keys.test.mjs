// paw-bmlb6.1: the keys every modifier may carry (env, only, drive, z, params.path) as the UI reads and writes them (lib/fx.js, the list
// at its top; lib/fx-keys.js). What they play: test/fx-play-keys.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FX_KINDS, FX_KIND_IDS, envOf, envDots, withEnv, envIsFlat, amountOf, withAmount, onlyOf, withOnly, canOnly, chosenIn, drivable, driveOf, withDrive, orderOf, moveInOrder, liveFx,
  pathDots, withPath, moveDot, addDot, removeDot, fxSchema, strength, fxParams, PATH_MAX } from '../src/lib/fx.js';

import { parse as parseProject, serialize } from '../src/lib/io/project.js';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { editFx, linkFx, duplicateFx, setFxParams } from '../src/features/timeline/fx-edit.js';
import { moveEnvDot } from '../src/lib/fx-handles.js';

const M = (kind, o = {}) => ({ id: 'a', kind, t0: 0, t1: 10000, params: {}, ...o });
const saw = (n, ms = 500, lo = 10, hi = 90) => Array.from({ length: n }, (_, i) => ({ at: i * ms, pos: i % 2 ? lo : hi }));
const JUNK = [undefined, null, 0, 'x', NaN, [], {}, [[0, 1]], [[NaN, 1], [1, 'a']], [null, 4, [0.5]], { dir: 'up', every: 'x', size: 3, chance: null }, { amount: { src: 'nope' }, x: 1 }, () => 1];

test('untrusted keys never throw and never act', () => {
  for (const kind of [...FX_KIND_IDS, 'patch', 'join', 'gone']) for (const j of JUNK) {
    const e = M(kind, { env: j, only: j, drive: j, z: j, params: { path: j } });
    assert.equal(onlyOf(e), null); assert.deepEqual(driveOf(e), {});
    assert.equal(envOf(e)(0.5), 1);
    if (FX_KINDS[kind]) { envDots(e); amountOf(e); assert.ok(Array.isArray(liveFx([e]))); pathDots(e, saw(20)); }
  }
});

test('env: keys sorted and held, the curve between them never past one, stronger than envFrom..envTo; no env reads as before', () => {
  const e = withEnv(M('offset', { params: { envPeak: 0.5, envIn: 0.3 } }), [[1, 0], [0, -3], [0.5, 7], [0.5, 1], [2, 0]]);
  assert.deepEqual(e.env, [[0, 0], [0.5, 1], [1, 0]]);
  const v = envOf(e);
  assert.equal(v(0), 0); assert.equal(v(0.5), 1); assert.equal(v(1), 0);
  for (let u = 0; u <= 1; u += 0.01) assert.ok(v(u) >= 0 && v(u) <= 1);
  assert.ok(!('env' in withEnv(e, null)));
  const old = M('offset', { params: { envFrom: 0.2, envIn: 0.3, envPeak: 0.7, envOut: 0.4, envTo: 0.5 } }), p = fxParams(old), w = envOf(old), D = envOf(withEnv(old, envDots(old)));
  for (let u = 0; u <= 1; u += 0.02) { assert.equal(w(u), strength(u, p)); assert.ok(Math.abs(D(u) - w(u)) < 0.02, `the drawn keys play it at ${u}`); }
  assert.equal(envIsFlat(M('offset')), true); assert.equal(envIsFlat(e), false); assert.equal(envIsFlat(M('offset', { env: [[0, 1], [1, 1]] })), true);
  assert.deepEqual(envDots(M('offset')), [[0, 1], [1, 1]]);
});

test('amount: one number whether the curve is drawn or not; its shape survives a trip to nothing', () => {
  assert.equal(amountOf(M('offset')), 1); assert.equal(amountOf(M('spurt')), null); assert.equal(amountOf(M('nudge')), null);
  assert.equal(withAmount(M('offset'), 0.4).params.envPeak, 0.4);
  const e = M('offset', { env: [[0, 0], [0.5, 0.8], [1, 0.4]] }), half = withAmount(e, 0.4);
  assert.equal(amountOf(e), 0.8); assert.deepEqual(half.env, [[0, 0], [0.5, 0.4], [1, 0.2]]);
  const back = withAmount(withAmount(e, 0), 0.8);
  assert.ok(back.env.every(([, v], i) => Math.abs(v - e.env[i][1]) < 0.05), JSON.stringify(back.env));
});

test('only: cleaned to what restricts; not offered where there are no strokes to pick', () => {
  assert.deepEqual(onlyOf(M('bumping', { only: { dir: 'in', every: 99, first: 40, size: 'big', chance: -1, seed: 3.6, x: 1 } })), { dir: 'in', every: 16, first: 15, size: 'big', chance: 0, seed: 4 });
  assert.equal(onlyOf(M('bumping', { only: { every: 1, chance: 1 } })), null);
  assert.ok(!('only' in withOnly(M('bumping', { only: { dir: 'in' } }), {})));
  assert.deepEqual(FX_KIND_IDS.filter((k) => !canOnly(k)).sort(), ['grind', 'insertion', 'nudge', 'orgasm', 'pullout', 'spurt', 'throb', 'timeShift', 'wink']);
  assert.equal(canOnly(M('knotting')), true); assert.equal(canOnly(M('knotting', { params: { mode: 'single' } })), false); assert.equal(canOnly('join'), false);
  assert.equal(onlyOf(M('insertion', { only: { dir: 'in' } })), null);
  assert.deepEqual(chosenIn(M('offset', { t0: 1000, t1: 5000, only: { every: 2 } }), saw(30)), [[1000, 2000], [3000, 4000]]);
  assert.deepEqual(chosenIn(M('offset', { t0: 1000, t1: 3000, only: { dir: 'out' } }), saw(30)), [[1500, 2000], [2500, 3000]]);
});

test('drive: every listed number is one of its kind; an old strength reads as the strength key, a new one wins', () => {
  for (const k of FX_KIND_IDS) for (const d of drivable(k)) {
    const s = fxSchema(k).find((x) => x.key === d.key);
    assert.ok(s && ['number', 'int'].includes(s.type) && d.label && d.min < d.max, `${k}.${d.key}`);
  }
  for (const k of FX_KIND_IDS) if (FX_KINDS[k].strength) assert.equal(drivable(k)[0]?.main, true, k);
  assert.deepEqual(drivable('insertion'), []); assert.deepEqual(drivable('gone'), []);
  const old = M('bumping', { params: { strengthFrom: 'thrust', strengthLo: 0.2 } });
  assert.deepEqual(driveOf(old), { bounce: { src: 'thrust', lo: 0.2, hi: 1.75, old: true } });
  const e = withDrive(old, 'bounce', { src: 'size', lo: 2, hi: 0 });
  assert.deepEqual(e.params, {}); assert.deepEqual(driveOf(e), { bounce: { src: 'size', lo: 2, hi: 0 } });
  const two = withDrive(e, 'count', { src: 'random', lo: -1, hi: 99, seed: 5 });
  assert.deepEqual(driveOf(two).count, { src: 'random', lo: 0, hi: 3, seed: 5 });
  assert.deepEqual(withDrive(withDrive(two, 'count', null), 'bounce', null), M('bumping'));
  assert.deepEqual(withDrive(M('bumping'), 'nope', { src: 'size' }), M('bumping'));
});

test('order: the ones over it, muted too, in the order they play; moved with a z only where the times say otherwise', () => {
  const fx = [M('offset', { id: 'a', t0: 0, t1: 5000 }), M('smooth', { id: 'b', t0: 1000, t1: 6000, muted: true }), M('shape', { id: 'c', t0: 2000, t1: 3000 }), M('shape', { id: 'far', t0: 20000, t1: 30000 }), M('spurt', { id: 's', t0: 2500, t1: 2500 })];
  const ids = (l, id = 'c') => orderOf(l, id).map((e) => e.id).join('');
  assert.equal(ids(fx), 'abc');
  const up = moveInOrder(fx, 'c', 0);
  assert.equal(ids(up), 'cab'); assert.equal(up[3], fx[3]); assert.equal(up[4], fx[4]);
  assert.deepEqual(up.map((e) => e.z), [1, 1, undefined, undefined, undefined]);
  const back = moveInOrder(up, 'c', 2);
  assert.deepEqual(back, fx, 'back in place: no z left'); assert.equal(moveInOrder(fx, 'c', 2), fx); assert.equal(moveInOrder(fx, 'gone', 1), fx);
  assert.equal(ids(moveInOrder(fx, 'a', 1), 'a'), 'bac');
});

test('path: dots of what a push plays, moved between their neighbors, 2 to 8 of them', () => {
  const cur = saw(30, 500, 60, 90), e = M('insertion', { t0: 1000, t1: 6000 });
  const D = pathDots(e, cur);
  assert.ok(D.length >= 2 && D.length <= 6); assert.equal(D[0][1], null); assert.ok(D[D.length - 1][1] <= 2);
  assert.equal(pathDots(M('offset'), cur), null);
  const P = withPath(M('insertion', { params: { push: 0.4, to: 3 } }), D);
  assert.deepEqual(P.params, { path: D }); assert.deepEqual(pathDots(P, cur), D); assert.deepEqual(withPath(P, null).params, {});
  let path = [[0, null], [0.5, 40], [1, 0]];
  assert.deepEqual(moveDot(path, 1, 2, 130), [[0, null], [0.99, 100], [1, 0]]); assert.deepEqual(moveDot(path, 0, 0.7, null)[0], [0.49, null]);
  assert.equal(addDot(path, 0.501, 3), path); assert.equal(removeDot(path.slice(1), 0).length, 2);
  for (let k = 1; k < 20; k++) path = addDot(path, k / 21, 50);
  assert.equal(path.length, PATH_MAX); assert.ok(path.every((d, i) => !i || d[0] > path[i - 1][0]));
});

test('the keys travel: a copy keeps them, linked ones share all but their place', () => {
  const keys = { look: 'offset/x', env: [[0, 0], [1, 1]], only: { dir: 'in' }, drive: { amount: { src: 'size', lo: 0, hi: 2 } } };
  const a = M('offset', { ...keys, z: 2, params: { amount: 5 } }), b = M('offset', { id: 'b', t0: 20000, t1: 30000 });
  const copy = duplicateFx([a], 'a', { newId: () => 'n' }).list.find((e) => e.id === 'n');
  assert.deepEqual({ ...copy, id: 'a', t0: a.t0, t1: a.t1 }, a);
  const L = linkFx([a, b], ['a', 'b'], { newLink: () => 'L' }), { z, ...rest } = a;
  assert.equal(z, 2); assert.deepEqual(L[1], { ...rest, id: 'b', t0: 20000, t1: 30000, link: 'L' });
  const M2 = editFx(L, 'b', (e) => withOnly(e, null));
  assert.ok(M2.every((e) => !('only' in e) && e.env)); assert.deepEqual(M2.map((e) => [e.id, e.t0, e.z]), [['a', 0, 2], ['b', 20000, undefined]]);
  assert.deepEqual(setFxParams([a], 'a', { amount: undefined })[0], { ...a, params: {} });
});

test('a project carries every key through save and open', () => {
  const fx = [M('wriggle', { look: 'wriggle/tongue', env: [[0, 0], [0.4, 1], [1, 0.2]], only: { dir: 'out', every: 3, first: 1 }, drive: { slip: { src: 'size', lo: 0.3, hi: 1.7 }, rate: { src: 'random', lo: 0.8, hi: 1.2 } }, z: 2, params: { count: 2 } }),
    M('insertion', { id: 'p', t0: 12000, t1: 15000, z: -1, params: { path: [[0, null], [0.5, 40], [1, 0]] } })];
  const file = serialize(projectDoc({ ...appDocFrom(parseProject(JSON.stringify({ format: 'pawproj', version: 5, axes: {}, shots: [], marks: { v: 1, list: [] } }))), axes: { stroke: saw(40) }, fx }));
  // opened, a script edit gets its mark on the Actions row (`on`, paw-bmlb6.3); nothing else about it changes
  assert.deepEqual(appDocFrom(parseProject(file)).fx.map(({ on: _, ...e }) => e), fx);
});

test('a dot nearer its neighbor than the usual gap (a build over 1 % of a long modifier) stays in its place in the row when it is dragged', () => {
  const e = { id: 'a', kind: 'offset', t0: 0, t1: 60000, params: { amount: -20, envIn: 0.01 } }, D = envDots(e);
  D.forEach(([u], i) => {
    const up = moveEnvDot(D, i, u, 0.4);
    assert.deepEqual(up.map((d) => d[0]), D.map((d) => d[0]), `dot ${i} dragged up only`);
    for (const to of [0, 1]) { const us = moveEnvDot(D, i, to, 0.4).map((d) => d[0]); assert.ok(us.every((x, j) => !j || x > us[j - 1]), `dot ${i} to ${to}: ${us}`); }
  });
});
