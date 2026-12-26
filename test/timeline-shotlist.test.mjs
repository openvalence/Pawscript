import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW_ONLY, normShots, setShotType, setShotTag, setCutaway, splitShotAt, whyNoSplit, removeCutAt, moveCut, nudgeCut, shotsFromSaved, shotCamera, shotAngle } from '../src/features/timeline/shotlist.js';
import { shots } from './timeline-fixtures.mjs';
import { shotSkip } from '../src/features/timeline/read.js';
import { applyDetected } from '../src/features/timeline/shots.js';
import { mergeOne } from '../src/features/tracking/live-action.js';
import { withDissolves, landingOf } from '../src/features/timeline/transitions.js';

const mv = (kind, t0, t1) => ({ id: `${kind}${t0}`, kind, t0, t1 });

test('shotCamera: the type, else the detected camera', () => {
  const seg = [{ kind: 'pan', t0: 0, t1: 900 }];
  const list = [{ type: 'povBottom' }, { type: 'reciprocal' }, { type: 'moving' }, { type: 'turntable' }, { type: 'static' }, {}, { camera: seg }, { type: 'static', camera: seg }]
    .map((f) => ({ start_ms: 0, end_ms: 1000, ...f }));
  assert.deepEqual(list.map(shotCamera), ['pov', 'reciprocal', 'move', 'orbit', null, null, 'pan', null]);
  assert.equal(shotCamera({ start_ms: 0, end_ms: 1000, camera: [{ kind: 'static', t0: 0, t1: 900 }] }), null);   // not a CAMERA_SIGNAL key
  assert.equal(shotAngle({ type: 'povBottom', tags: ['side'] }), 'bottom');
  assert.equal(shotAngle({ tags: ['internal', 'rear'] }), 'rear');
  assert.equal(shotAngle({ start_ms: 0, end_ms: 1000, describe: { summary: { views: ['side_view'] } } }), 'side');
  assert.equal(shotAngle({}), null);
});




test('shotsFromSaved: cuts and shot facts kept, a camera split merged, scene facts and camera tags dropped', () => {
  const old = [{ start_ms: 0, end_ms: 12000, tags: ['anal', 'penetration'], range: { lo: 10, hi: 90 }, groups: [{ name: 'Top', t_ms: 6000 }], shots: [
    { start_ms: 0, end_ms: 4000, tags: ['pan', 'internal'], describe: { summary: { views: ['side_view'] } } },
    { start_ms: 4000, end_ms: 9000, fill: 'timing', verdict: 'exact' },
    { start_ms: 9000, end_ms: 12000, split: 'camera' }] }];
  const out = shotsFromSaved(old);
  assert.deepEqual(out.map((s) => [s.start_ms, s.end_ms, s.tags ?? null, s.cutaway ?? null, s.verdict ?? null, (s.groups || []).length]),
    [[0, 4000, ['internal'], null, null, 0], [4000, 12000, null, 'timing', 'exact', 1]]);
  for (const s of out) for (const k of VIEW_ONLY) assert.equal(k in s, false, k);
  assert.ok(out[0].describe);
  // a stale group goes to the scene's first shot; an old flat list (each entry a shot) reads too
  const stale = shotsFromSaved([{ ...old[0], groups: [{ name: 'Top' }] }]);
  assert.deepEqual(stale.map((s) => (s.groups || []).length), [1, 0]);
  const flat = shotsFromSaved([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 6000, fill: 'both' }, { start_ms: 6000, end_ms: 8000, tags: ['cutaway'] }]);
  assert.deepEqual(flat.map((s) => s.cutaway ?? null), [null, 'scene', 'scene']);
  assert.deepEqual(shotsFromSaved('x'), []);
});

test('cut edits carry the camera type, cutaway and groups', () => {
  const L = normShots(shots([4000, 2000], [{ type: 'povTop', groups: [{ name: 'Top', t_ms: 500 }] }, { cutaway: 'scene' }]));
  const a = splitShotAt(L, 2000);
  assert.deepEqual([a[0].type, a[1].type], ['povTop', 'povTop']);
  assert.deepEqual(a.map((s) => (s.groups || []).length), [1, 0, 0]);
  const b = removeCutAt(L, 1);
  assert.deepEqual([b.length, b[0].type, b[0].cutaway ?? null, b[0].groups.length], [1, 'povTop', null, 1]);
  const c = splitShotAt(L, 5000);
  assert.deepEqual([c[1].cutaway, c[2].cutaway], ['scene', 'scene']);
  // two different stale groups with one name both survive a merge
  const st = removeCutAt([{ start_ms: 0, end_ms: 1000, groups: [{ name: 'Top', poly: 'A' }] }, { start_ms: 1000, end_ms: 2000, groups: [{ name: 'Top', poly: 'B' }] }], 1);
  assert.deepEqual(st[0].groups.map((g) => g.poly), ['A', 'B']);
  // K there says why
  assert.equal(whyNoSplit(L, 4000, 33), 'Already a cut: shot 2 starts on this frame');
  assert.equal(whyNoSplit(L, 4020, 33), 'Already a cut: shot 2 starts on this frame');
  assert.equal(whyNoSplit(L, 0, 33), 'No cut on the first frame of the video');
  assert.equal(whyNoSplit(L, 5990, 33), 'No cut here: less than one frame of shot 2 is left');
  assert.equal(whyNoSplit([], 7000, 33), 'No shot at the playhead');
  assert.equal(whyNoSplit(L, 2000, 33), '');
  // refused: on a cut, under minLen, past the end, no cut before shot 0
  for (const r of [splitShotAt(L, 4000), splitShotAt(L, 4500, 600), splitShotAt(L, 7000), removeCutAt(L, 0), removeCutAt(L, 2)]) assert.equal(r, null);
});

test('moveCut / nudgeCut: groups follow their frame; an old camera split loads joined', () => {
  const L = normShots(shots([4000, 2000], [{ groups: [{ name: 'Top', t_ms: 500 }, { name: 'Top', t_ms: 3500 }] }, { camera: [{ kind: 'zoom', t0: 4000, t1: 6000 }] }]));
  const m = moveCut(L, 1, 2500);
  assert.deepEqual([m[0].end_ms, m[1].start_ms], [2500, 2500]);
  assert.deepEqual(m.map((s) => s.groups.map((g) => g.t_ms)), [[500], [3500]]);
  assert.deepEqual(removeCutAt(m, 1).map((s) => [s.groups.length, s.camera.length]), [[2, 1]]);
  for (const t of [4000, 0, 6000, 'x']) assert.equal(moveCut(L, 1, t), null);
  assert.equal(moveCut(L, 0, 100), null);
  assert.deepEqual(nudgeCut(L, 1, -1, 40).map((s) => s.start_ms), [0, 3960]);
  assert.equal(nudgeCut(L, 1, 1, 0), null);
  const cam = shots([1000, 1000, 1000, 1000], [{}, { split: 'camera' }, { split: 'camera' }, {}]);
  const j = shotsFromSaved(cam);
  assert.deepEqual(j.map((s) => [s.start_ms, s.end_ms]), [[0, 3000], [3000, 4000]]);
  assert.deepEqual(shotsFromSaved([null, ...cam]).map((s) => [s.start_ms, s.end_ms]), [[0, 3000], [3000, 4000]]);
});

test('shot edits: type, cutaway; null when refused or unchanged', () => {
  const L = normShots(shots([1000, 1000]));
  const s = setShotType(L, 0, 'static');
  assert.equal(s[0].type, 'static');
  assert.equal('type' in setShotType(s, 0, null)[0], false);
  for (const r of [setShotType(s, 0, 'static'), setShotType(L, 0, 'bogus'), setShotType(L, 5, 'static'), setShotType(L, 0, null), setShotType(L, 0, 'handheld'), setShotType(L, 0, 'sway')]) assert.equal(r, null);
  assert.equal(setShotType(L, 0, 'reciprocal')[0].type, 'reciprocal', 'paw-nb8tg: Rides the stroke is a type he sets');
  const c = setCutaway(L, 0, 'timing');
  assert.equal(c[0].cutaway, 'timing');
  assert.equal('cutaway' in setCutaway(c, 0, null)[0], false);
  for (const r of [setCutaway(c, 0, 'timing'), setCutaway(L, 0, 'maybe'), setCutaway(L, 0, null)]) assert.equal(r, null);
});

test('Task 4.4: setShotTag (X-ray, one angle); null when refused or unchanged', () => {
  const L = normShots(shots([1000, 1000]));
  const x = setShotTag(L, 0, 'internal', true);
  assert.deepEqual(x[0].tags, ['internal']);
  assert.equal('tags' in setShotTag(x, 0, 'internal', false)[0], false);
  const a = setShotTag(setShotTag(x, 0, 'side', true), 0, 'rear', true);
  assert.deepEqual(a[0].tags, ['internal', 'rear'], 'one angle: a new one replaces the old, X-ray kept');
  assert.deepEqual(setShotTag(normShots([{ ...a[0], tags: [{ id: 'rear', t0: 0, t1: 9 }] }]), 0, 'rear', false)[0].tags, undefined, 'an {id} tag too');
  for (const r of [setShotTag(x, 0, 'internal', true), setShotTag(L, 0, 'internal', false), setShotTag(L, 0, 'pan', true), setShotTag(L, 5, 'side', true)]) assert.equal(r, null);
});

test('normShots: garbage never throws', () => {
  assert.deepEqual(normShots('x'), []);
  assert.deepEqual(normShots([{ start_ms: 0, end_ms: 10, type: 'bogus', moves: [mv('warp', 0, 5), mv('pan', 50, 60)], cutaway: 'maybe', tags: ['anal', 'top'] }, { start_ms: 5, end_ms: 3 }]),
    [{ start_ms: 0, end_ms: 10, tags: ['top'] }]);
  assert.deepEqual(normShots([null, 7, { start_ms: 20, end_ms: 30, join: true, range: {} }, { start_ms: 0, end_ms: 10, moves: [{ kind: 'zoom', dir: 'in', t0: 2, t1: 4 }, { kind: 'zoom', dir: 'sideways', t0: 'a', t1: 4 }], cam_moves: [null, 5, { kind: 'warp' }] }])
    .map((s) => [s.start_ms, s.end_ms, Object.keys(s).length]), [[0, 10, 2], [10, 30, 2]]);
  // groups: onto the shot holding t_ms, a stale one stays put, duplicates dropped
  const g = normShots(shots([10, 10], [{ groups: [{ name: 'Top', t_ms: 15 }, { name: 'Top', t_ms: 15 }, { name: 'Bottom' }] }, { groups: [{ name: 'Top', t_ms: 15 }, { name: 'Tail', t_ms: 99 }] }]));
  assert.deepEqual(g.map((s) => s.groups.map((x) => `${x.name}${x.t_ms ?? ''}`)), [['Bottom'], ['Top15', 'Tail99']]);
  // a shot inside the one before it goes, its groups onto that shot; object-form internal / angle tags kept
  const sw = normShots([{ start_ms: 0, end_ms: 10, tags: [{ id: 'internal', t0: 0, t1: 10 }, { id: 'anal', t0: 0, t1: 5 }] }, { start_ms: 2, end_ms: 8, groups: [{ name: 'Tail', t_ms: 4 }, { name: 'Bottom' }] }]);
  assert.deepEqual(sw.map((s) => [s.start_ms, s.end_ms, s.tags, s.groups.map((x) => x.name)]), [[0, 10, [{ id: 'internal', t0: 0, t1: 10 }], ['Tail', 'Bottom']]]);
  assert.equal(shotAngle({ tags: [{ id: 'rear' }] }), 'rear');
  const ok = normShots(shots([10, 10], [{ type: 'sway', moves: [mv('pan', 2, 4)], tags: ['internal'] }]));   // converted (paw-d0cd8), then normal
  assert.equal(normShots(ok), ok);
});

test('an anchor stays on its frame through a cut edit: a merge, a cut moved past it, a split', () => {
  const at = (l) => l.map((s) => (s.anchors || []).map((a) => a.ms));
  const l = [{ start_ms: 0, end_ms: 1000, anchors: [{ ms: 200, pos: 0 }, { ms: 900, pos: 100 }] }, { start_ms: 1000, end_ms: 2000, anchors: [{ ms: 1500, pos: 100 }] }];
  assert.deepEqual(at(removeCutAt(l, 1)), [[200, 900, 1500]], 'merged');
  assert.deepEqual(at(moveCut(l, 1, 800)), [[200], [900, 1500]], 'the cut moved past one');
  const two = splitShotAt(l, 500);
  assert.deepEqual(at(two), [[200], [900], [1500]], 'split');
  assert.deepEqual(at(removeCutAt(two, 1)), [[200, 900], [1500]], 'and merged again: each once');
});

test('a merge into a black lead-in (or a still) is no blank: the picture merged in is tracked', () => {
  const L = shots([1000, 5000], [{ kind: 'blank' }, { kind: null }]);
  assert.equal(shotSkip({ shots: L, marks: [] }, 0), 'blank: hold');
  const m = removeCutAt(L, 1);
  assert.equal(m.length, 1);
  assert.equal(shotSkip({ shots: m, marks: [] }, 0), '');
  assert.equal(removeCutAt(shots([1000, 5000], [{ kind: 'blank' }, { kind: 'blank' }]), 1)[0].kind, 'blank', 'two blanks stay one');
  assert.equal(removeCutAt(shots([5000, 1000], [{ kind: null }, { kind: 'blank' }]), 1)[0].kind, null, 'a black end merged in changes nothing');
  const app = { doc: { shots: shots([1000, 5000, 4000], [{ kind: 'blank' }]) }, transact: (_, f) => f() };
  assert.ok(mergeOne(app));
  assert.equal(shotSkip({ shots: app.doc.shots, marks: [] }, 0), '', 'Merge to one shot: the video is no blank');
});

test('a cut inside a shot that dissolves in has no fade of its own; merged back, the shot has both edges again', () => {
  const tr = { in: 'dissolve', out: 'fade', in_ms: 800, out_ms: 500 }, L = shots([5000, 10000], [{}, { transition: tr }]);
  const cut = splitShotAt(L, 9000);
  assert.deepEqual(cut.map((s) => s.transition?.in ?? null), [null, 'dissolve', null]);
  assert.equal(withDissolves([], cut, 40, 15000).length, 1, 'one dissolve, not a second at his cut');
  assert.equal(landingOf(withDissolves([], cut, 40, 15000), 9000, 15000, 40, 15000), 9000, 'a click on the new shot goes to its start');
  assert.deepEqual(removeCutAt(cut, 2)[1].transition, tr);
  const again = applyDetected(cut, L);   // Detect again: his cut stays, still with no fade
  assert.deepEqual(again.map((s) => s.start_ms), [0, 5000, 9000]);
  assert.equal(withDissolves([], again, 40, 15000).length, 1);
});
