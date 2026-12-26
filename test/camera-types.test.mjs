// paw-d0cd8: one camera type per shot (Static, Moving, Turntable, POV, Rides the stroke) in place of camera ranges. An older project's
// ranges convert on load, and what plays did not change: test/fixtures/camera-types.json holds the points the app composed before
// (commit 4f9bd15e: the whole-shot ranges, Handheld, Live action's), over the rederive fixture's channels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RC from '../src/lib/runs-channel.js';
import * as RD from '../src/lib/rederive.js';
import { makeRun } from '../src/lib/runs.js';
import { normShots, shotCamera, splitShotAt, removeCutAt, setShotType, SHOT_TYPES } from '../src/features/timeline/shotlist.js';
import { TAG } from '../src/features/timeline/acts.js';
import { typeShown } from '../src/features/timeline/shot-insets.js';
import { T } from './timeline-fixtures.mjs';

const json = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
const fx = json('rederive-run.json'), before = json('camera-types.json'), CUT = fx.scenes[0].end_ms;
/** The points the composing code plays for a video whose first shot has `facts`: a grid track, or one with both hips painted. */
function play(facts, painted) {
  const ch = painted ? { ...fx.auto.channels, ...Object.fromEntries(['c1', 'c2'].flatMap((w) => ['x', 'y', 'proj'].map((k) => [`sem_${w}_hips_${k}`, fx.auto.channels[`who_${w}_${k}`]]))) } : fx.auto.channels;
  const end = Math.ceil(ch.proj.at(-1)[0]) + 1, points = Array.from({ length: 28 }, (_, k) => ({ at: 250 + 500 * k, pos: k % 2 ? 10 : 90 }));
  const run = { ...makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'T' }, params: fx.auto.params, range: { start: 0, end }, roi: null, result: { samples: ch.proj, points, scenes: fx.scenes, channels: ch, notes: [] }, frames: null, runs: [] }), painted: painted ? ['c1_hips', 'c2_hips'] : [] };
  const shots = normShots([{ start_ms: 0, end_ms: CUT, ...facts }, { start_ms: CUT, end_ms: end }]);
  const links = shots.flatMap((s) => { const c = RC.defaultSignal(s, run, s.start_ms, s.end_ms); return c ? [{ t0: s.start_ms, t1: s.end_ms, run: run.id, channel: c }] : []; });
  const p = RC.channelPatch(run, run.channel, {}, links, { aspect: fx.aspect, derives: RD.runDerives(run, T({ shots })), spans: [] });
  return { links: links.map((l) => l.channel), pts: Array.from(p.points0.at, (t, i) => [Math.round(t), Math.round(p.points0.pos[i] * 10) / 10]) };
}
const range = (kind, x = {}) => ({ id: 'w', kind, t0: 0, t1: CUT, whole: true, ...x }), seen = (kind) => [{ t0: 0, t1: CUT, kind }];

test('what plays did not change: no mark, a POV and a detected pan as before; Moving = the whole Camera move, Turntable = the whole Turntable; an old file converts to the same', () => {
  const cases = [['none', {}], ['pov', { type: 'povTop' }], ['seenPan', { camera: seen('pan') }],
    ['move', { type: 'moving' }], ['move', { moves: [range('move')] }], ['turntable', { type: 'turntable' }], ['turntable', { moves: [range('turntable')] }],
    ['live', { typeBeforeLive: null, moves: [range('move', { live: true })] }], ['handheld', { type: 'handheld' }], ['moveSeenOrbit', { type: 'moving', camera: seen('orbit') }], ['moveSeenOrbit', { moves: [range('move')], camera: seen('orbit') }]];
  for (const [was, facts] of cases) for (const painted of [false, true]) assert.deepEqual(play(facts, painted), before[`${was}/${painted ? 'painted' : 'grid'}`], `${was}, ${painted ? 'painted' : 'grid'}: ${JSON.stringify(facts)}`);
  for (const [a, b] of [['none/grid', 'move/grid'], ['move/grid', 'turntable/grid'], ['move/painted', 'turntable/painted']]) assert.notDeepEqual(before[a].pts, before[b].pts, `${a} and ${b} do play differently, so the cases above say something`);
});

test('an older project\'s ranges: his over at least half the shot is its type when it has none, every other goes', () => {
  const typeOf = (moves, x = {}) => normShots([{ start_ms: 0, end_ms: 1000, moves, ...x }])[0].type ?? null, m = (kind, t0, t1, x) => ({ id: `${kind}${t0}`, kind, t0, t1, ...x }), sig = (...a) => JSON.stringify(a);
  assert.deepEqual([typeOf([m('move', 0, 500)]), typeOf([m('move', 0, 499)]), typeOf([m('turntable', 200, 900)])], ['moving', null, 'turntable']);
  for (const k of ['pan', 'tilt', 'zoom', 'roll', 'dolly', 'truck', 'pedestal', '?']) assert.equal(typeOf([m(k, 0, 1000)]), 'moving', k);
  assert.equal(typeOf([m('arc', 0, 1000)]), 'turntable');
  assert.equal(typeOf([m('move', -500, 400)]), null, 'only the part inside the shot counts');
  assert.equal(typeOf([m('move', 0, 600), m('turntable', 100, 900)]), 'turntable', 'two: the longer');
  // Detect's, untouched: dropped (0.2.1 signed them [kind, t0, t1], earlier files with a dir too); edited: his
  assert.equal(typeOf([m('move', 0, 1000, { auto: sig('move', 0, 1000) })]), null);
  assert.equal(typeOf([m('pan', 0, 1000, { dir: 'left', auto: sig('pan', 'left', 0, 1000) })]), null);
  assert.equal(typeOf([m('zoom', 0, 900, { auto: sig('zoom', 0, 1000) })]), 'moving');
  assert.equal(typeOf([m('turntable', 0, 1000, { auto: sig('move', 0, 1000) })]), 'turntable');
  assert.equal(typeOf([m('move', 0, 1000)], { type: 'povTop' }), 'povTop', 'a type set stays');
  for (const bad of [[m('defocus', 0, 1000)], [m('warp', 0, 1000)], [m('move', 'a', 1000)], [null, 7, {}], 'x', 7]) assert.equal(typeOf(bad), null, JSON.stringify(bad));
  for (const t of ['handheld', 'sway']) assert.equal(typeOf([], { type: t }), 'moving', t);
  const [s] = normShots([{ start_ms: 0, end_ms: 1000, moves: [m('move', 0, 1000)], cam_moves: [{ t0: 0, t1: 9, kind: 'move' }] }]), once = normShots([s]);
  assert.deepEqual(s, { start_ms: 0, end_ms: 1000, type: 'moving' });
  assert.equal(once[0], s, 'converted once');
});

test('an older project under Live action: its range is no camera of his, his own from before comes back when it goes off', () => {
  const at = (x) => { const [s] = normShots([{ start_ms: 0, end_ms: 1000, ...x }]); return [s.type ?? null, s.typeBeforeLive]; };
  const live = range('move', { t1: 1000, live: true }), his = { ...live, id: 'h', kind: 'turntable', live: undefined };
  assert.deepEqual(at({ typeBeforeLive: null, moves: [live] }), ['moving', null]);
  assert.deepEqual(at({ typeBeforeLive: 'povTop', moves: [live] }), ['moving', 'povTop']);
  assert.deepEqual(at({ typeBeforeLive: null, moves: [his] }), ['turntable', 'turntable']);
  assert.deepEqual(at({ typeBeforeLive: null, type: 'static', moves: [his] }), ['static', 'turntable']);
  assert.deepEqual(at({ typeBeforeLive: 'handheld', type: 'static' }), ['static', 'moving']);
});

test('a cut edit keeps the type: both halves of a split, the first shot\'s on a merge', () => {
  const L = setShotType([{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], 0, 'moving');
  assert.deepEqual(splitShotAt(L, 2000).map((s) => s.type ?? null), ['moving', 'moving', null]);
  assert.deepEqual(removeCutAt(L, 1).map((s) => s.type), ['moving']);
});

test('every camera shotCamera can return has a word, a glyph and a why line (the Shots panel, the filmstrip, the hover text), and reads as one of the types', () => {
  const kinds = readFileSync(new URL('../trackers/pawtrack/camera.py', import.meta.url), 'utf8').match(/^KINDS = \(([^)]*)\)/m)[1].match(/[a-z]+/g);   // Detect's camera segments
  const S = { start_ms: 0, end_ms: CUT };
  const shots = [S, ...Object.keys(SHOT_TYPES).map((type) => ({ ...S, type })), ...kinds.map((kind) => ({ ...S, camera: seen(kind) })), { ...S, describe: { tags: [{ tag: 'first_person_view', score: 0.9 }] } }];
  for (const s of shots) assert.ok(Object.hasOwn(SHOT_TYPES, typeShown(s)), JSON.stringify(s));
  const ids = new Set(shots.map(shotCamera).filter(Boolean));
  assert.deepEqual([...ids].sort(), ['handheld', 'move', 'orbit', 'pan', 'pov', 'reciprocal', 'zoom']);
  for (const id of ids) {
    assert.equal(TAG[id]?.cat, 'camera', id);
    assert.ok(TAG[id].icon && TAG[id].label && RC.cameraNote(id), `${id}: a glyph, a word and a why line`);
  }
});
