// Task 2.3: the loader reads the v5 timeline shape ({shots, marks, detail, signal}, owned fx); an older project keeps its cuts, shot
// facts, groups, runs and effects and drops its scene data. Owner 2026-12-14: chapters are gone; a saved Climax loads as an Orgasm
// modifier (its orgasm effect and params on it), a Finish as a Finish modifier, the rest are dropped; one load note says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';
import { finalScript } from '../src/lib/finish.js';

const OLD_V4_TEXT = `{
  "format": "pawproj", "version": 4,
  "media": { "path": "C:/x/clip.mp4", "name": "clip.mp4", "durationMs": 12000, "fps": 30 },
  "axes": { "stroke": [[0, 10], [1000, 90], [2000, 10]] },
  "chapters": [],
  "scenes": [
    { "start_ms": 0, "end_ms": 4000, "tags": ["anal", "penetration"], "shots": [{ "start_ms": 0, "end_ms": 4000 }] },
    { "start_ms": 4000, "end_ms": 12000, "tags": ["handjob"], "groups": [{ "name": "c2_hips", "t_ms": 10000, "poly": [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]] }],
      "shots": [{ "start_ms": 4000, "end_ms": 9000 }, { "start_ms": 9000, "end_ms": 12000, "split": "camera" }] }
  ],
  "acts": [
    { "id": "act0_0", "kind": "act", "t0": 0, "t1": 4000, "layer": 0, "tags": ["anal", "penetration"] },
    { "id": "act0_4000", "kind": "act", "t0": 4000, "t1": 12000, "layer": 0, "tags": ["handjob"] }
  ],
  "modifiers": [
    { "id": "sh1", "kind": "shape", "t0": 1000, "t1": 3000, "params": {} },
    { "id": "or1", "kind": "orgasm", "t0": 9500, "t1": 11500, "params": {} }
  ],
  "taxonomy": 3, "shotKinds": 2, "finish": { "autorange": false, "joins": {} }
}`;

const v5With = (extra, core = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 12000, fps: 30 }, axes: { stroke: [] }, chapters: [], ...core, ...extra });
const v4With = (extra, core = {}) => OLD_V4_TEXT.replace('"chapters": [],', `"chapters": ${JSON.stringify(core.chapters ?? [])},`).replace(/"modifiers": \[[\s\S]*?\],\n/, `"modifiers": ${JSON.stringify(extra.modifiers)},\n`);
const load = (text) => appDocFrom(parse(text), { path: 'C:/x/clip.pawproj' });
/** The Orgasm / Finish modifiers: [id, tag, t0, t1] */
const ends = (d) => d.marks.filter((m) => m.kind === 'mod' && (m.tag === 'orgasm' || m.tag === 'finish')).map((m) => [m.id, m.tag, m.t0, m.t1]);

test('v4 project: regions become marks over their spans; cuts / shot facts / groups / runs / effects kept', () => {
  const d = appDocFrom(parse(OLD_V4_TEXT), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual(d.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 4000], [4000, 12000]]);   // the camera split at 9000 merged
  // paw-ywgc: the two regions are the owner's two actions (normMarks drops the first one's end: it touches the next)
  assert.deepEqual(d.marks.filter((m) => m.kind === 'base').map((m) => [m.kind, m.tag, m.t0, m.t1, 'auto' in m]), [['base', 'AN1', 0, undefined, false], ['base', 'HA1', 4000, 12000, false]]);
  assert.ok(d.fx.some((e) => e.kind === 'shape'), 'a script edit survives');
  assert.match(d.project.converted, /opened with its 2 old actions on the Actions row/i);
  // the rest of the new shape: groups on their shot, the orgasm on an Orgasm modifier that owns it, empty detail / signal
  assert.deepEqual(d.shots.map((s) => (s.groups || []).map((g) => g.name)), [[], ['c2_hips']]);
  const [og] = ends(d), org = d.fx.find((e) => e.kind === 'orgasm');
  assert.deepEqual(og.slice(1), ['orgasm', 9500, 11500]);
  assert.deepEqual([org.on, org.t0, org.t1], [og[0], 9500, 11500]);
  assert.equal('chapters' in d, false);
  assert.deepEqual([d.detail, d.signal], [{ spans: [] }, undefined]);
  assert.ok(!/dropped|unnamed/.test(d.project.converted), 'nothing said dropped, no "?"');
  assert.match(d.project.converted, /old modifiers: 1 now on the action line/);
  // Task 2.4, the flip: the loaded document has no old keys (Task 6.3: no scenes view either)
  assert.equal('scenes' in d, false);
  assert.equal('acts' in d, false);
  for (const k of ['shots', 'marks', 'detail', 'signal']) assert.equal(k in d.project.extra, false, k + ' not kept twice in extra');
});

test('v5 by version: marks kept with no shots saved', () => {
  const d = appDocFrom(parse(v5With({ marks: { v: 1, list: [{ id: 'a', kind: 'base', tag: 'idle', t0: 0 }] } })), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual([d.marks.map((m) => m.tag), d.shots, d.project.converted ?? ''], [['idle'], [], '']);
});

test('final review M7: a v5 file\'s stale scenes block is never read for modifiers (no muted effects from its tags)', () => {
  const d = load(v5With({ scenes: [{ start_ms: 0, end_ms: 4000, tags: ['knotting', 'throbbing'] }], modifiers: [] }));
  assert.deepEqual([d.fx, d.project.converted ?? ''], [[], '']);
});

test('v5 load: the saved blocks and owned effects come back', () => {
  const d = load(v5With({
    shots: [{ start_ms: 0, end_ms: 4000, type: 'handheld' }, { start_ms: 4000, end_ms: 12000, cutaway: 'timing', moves: [{ id: 'm1', kind: 'pan', t0: 5000, t1: 6000 }] }],
    marks: { v: 1, list: [{ id: 'k', kind: 'mod', tag: 'knotting', t0: 2000, t1: 3000 }] },
    detail: { spans: [{ t0: 0, t1: 1000, shape: 'hold' }] }, signal: { spans: [{ t0: 0, t1: 1000, source: 'fused' }] },
    modifiers: [{ id: 'kn', kind: 'knotting', t0: 2000, t1: 3000, params: {}, on: 'k' }, { id: 'or', kind: 'orgasm', t0: 8000, t1: 10000, params: {}, muted: true, on: 'fin' }],
  }, { chapters: [{ id: 'fin', t0: 8000, t1: 10000, name: 'Finish', color: null, kind: 'finish' }] }));
  assert.deepEqual(d.shots.map((s) => [s.start_ms, s.end_ms, s.type ?? null, s.cutaway ?? null, 'moves' in s]),
    [[0, 4000, 'moving', null, false], [4000, 12000, null, 'timing', false]], 'paw-d0cd8: Handheld is Moving; a pan over an eighth of its shot goes');
  assert.deepEqual(d.marks.map((m) => m.id), ['k', 'fin']);
  assert.deepEqual(d.fx.map((e) => [e.id, e.on, !!e.muted]), [['kn', 'k', false], ['or', 'fin', true]], 'each owned effect keeps its owner, muted as saved; no second orgasm');
  assert.deepEqual(ends(d), [['fin', 'orgasm', 8000, 10000]], 'paw-ix6c: an old Finish that owns its orgasm is the cumming: an Orgasm');
  // paw-x11iy: a file saved before `knots` existed: its Knotting with no mode was the old auto rule's, now cycles
  assert.match(d.project.converted, / Chapters are gone, so its Climax is an Orgasm modifier now\. Made by an older version: 1 Knotting modifier plays a knot cycle on every stroke now\.$/);
  assert.equal(d.detail.spans.length, 1);
  assert.equal(d.signal, undefined, 'paw-o3o6t: range overrides are gone; an old file\'s block is dropped');
});

test('a Climax chapter is an Orgasm modifier (a muted orgasm of its own when it had none), a Finish a Finish modifier (no effect), the rest dropped', () => {
  const d = load(v5With({}, { chapters: [{ id: 'a', t0: 0, t1: 4000, name: 'Foreplay', color: null }, { id: 'b', t0: 4000, t1: 6000, name: 'my bit', color: null }, { id: 'c', t0: 8000, t1: 10000, name: 'Climax', color: null }, { id: 'f', t0: 10000, t1: 12000, name: 'Finish', color: null }] }));
  assert.deepEqual(ends(d), [['c', 'orgasm', 8000, 10000], ['f', 'finish', 10000, 12000]]);
  assert.deepEqual(d.fx.map((e) => [e.kind, e.on, e.t0, e.t1, !!e.muted]), [['orgasm', 'c', 8000, 10000, true]]);
  assert.equal(d.project.converted, 'Chapters are gone, so its Climax is an Orgasm modifier now, its Finish is a Finish modifier now and its 2 other chapters (Foreplay, my bit) are dropped.');
  // an old project too
  const o = load(v4With({ modifiers: [] }, { chapters: [{ id: 'c', t0: 8000, t1: 10000, name: 'Climax', color: null }] }));
  assert.deepEqual([ends(o), o.fx.map((e) => [e.kind, e.on])], [[['c', 'orgasm', 8000, 10000]], [['orgasm', 'c']]]);
  // two of a kind
  const two = load(v5With({}, { chapters: [{ id: 'c1', t0: 1000, t1: 2000, name: 'Climax', color: null }, { id: 'c2', t0: 5000, t1: 6000, name: 'x', color: null, kind: 'climax' }] }));
  assert.equal(two.project.converted, 'Chapters are gone, so its 2 Climax chapters are Orgasm modifiers now.');
});

test('Foreplay / Action (an old Buildup too) / After / Round n are dropped; nothing else in the project changes', () => {
  const marks = { v: 1, list: [{ id: 'k', kind: 'mod', tag: 'pullout', t0: 2000, t1: 3000 }] }, modifiers = [{ id: 'kn', kind: 'pullout', t0: 2000, t1: 3000, params: {}, on: 'k' }, { id: 's', kind: 'shape', t0: 0, t1: 500, params: {} }];
  const d = load(v5With({ marks, modifiers }, { chapters: [{ id: 'a', t0: 0, t1: 4000, name: 'Buildup', color: null, kind: 'buildup' }, { id: 'b', t0: 4000, t1: 6000, name: 'Foreplay', color: null }, { id: 'r', t0: 6000, t1: 8000, name: 'Round 2', color: null, kind: 'repeat' }, { id: 'af', t0: 8000, t1: 12000, name: 'After', color: null, kind: 'after' }] }));
  const plain = load(v5With({ marks, modifiers }));
  assert.deepEqual([d.marks, d.fx, d.shots, d.axes], [plain.marks, plain.fx, plain.shots, plain.axes]);
  assert.equal(d.project.converted, 'Chapters are gone, so its 4 chapters (Action, Foreplay, Round 2, After) are dropped.');
});

test('old project merge: an old orgasm effect with no Climax / Finish chapter over it gets its own Orgasm modifier', () => {
  const d = load(v4With({ modifiers: [{ id: 'or1', kind: 'orgasm', t0: 9000, t1: 11000, params: {} }] }, { chapters: [{ id: 'ch1', t0: 0, t1: 6000, name: 'Action', color: null }] }));
  const [og] = ends(d);
  assert.deepEqual(og.slice(1), ['orgasm', 9000, 11000]);
  assert.deepEqual(d.fx.map((e) => [e.id, e.on]), [['or1', og[0]]]);
  assert.match(d.project.converted, /old modifiers: 1 now on the action line; chapters are gone, so its chapter \(Action\) is dropped\. The file as it was is kept in the project's history folder\.$/);
  // an orgasm past the video's end is not retimed
  const o = load(v4With({ modifiers: [{ id: 'or1', kind: 'orgasm', t0: 10000, t1: 13000, params: {} }] }, { chapters: [{ id: 'ch1', t0: 6000, t1: 11000, name: 'Action', color: null }] }));
  assert.deepEqual(o.fx.map((e) => [e.on, e.t0, e.t1]), [[ends(o)[0][0], 10000, 13000]]);
});

test('old project merge: a loaded Finish chapter over the orgasm wins; the orgasm stays unowned with its timing, and no second orgasm is made', () => {
  const d = load(v4With({ modifiers: [{ id: 'or1', kind: 'orgasm', t0: 9000, t1: 11000, params: { rampIn: 0.4 } }] }, { chapters: [{ id: 'fin', t0: 8000, t1: 12000, name: 'Finish', color: null }] }));
  assert.deepEqual(ends(d), [['fin', 'finish', 8000, 12000]], 'no Orgasm made from it');
  assert.deepEqual(d.fx.map((e) => [e.id, e.kind, e.on ?? null, e.t0, e.t1, e.params.rampIn]), [['or1', 'orgasm', null, 9000, 11000, 0.4]], 'one orgasm, unowned (the Effects row lists it), timing and params kept');
  assert.doesNotMatch(d.project.converted, /old modifiers|Orgasm/, 'the load note does not claim the conversion it did not do');
});

test('old project merge: a loaded Climax chapter is its Orgasm; an old orgasm over it stays unowned, and no second one is made', () => {
  const d = load(v4With({ modifiers: [{ id: 'or1', kind: 'orgasm', t0: 8000, t1: 12000, params: {} }] }, { chapters: [{ id: 'cl', t0: 9000, t1: 10000, name: 'Climax', color: null }] }));
  assert.deepEqual(ends(d), [['cl', 'orgasm', 9000, 10000]]);
  assert.deepEqual(d.fx.map((e) => [e.id, e.on ?? null, e.t0, e.t1]), [['or1', null, 8000, 12000]]);
  // two that cover it together: both stay out, their orgasms unowned with their timing
  const two = load(v4With({ modifiers: [{ id: 'or1', kind: 'orgasm', t0: 8000, t1: 9500, params: {} }, { id: 'or2', kind: 'orgasm', t0: 9500, t1: 11000, params: {} }] }, { chapters: [{ id: 'mid', t0: 9000, t1: 10000, name: 'Climax', color: null }] }));
  assert.deepEqual(ends(two), [['mid', 'orgasm', 9000, 10000]]);
  assert.deepEqual(two.fx.map((e) => [e.id, e.on ?? null, e.t0, e.t1]), [['or1', null, 8000, 9500], ['or2', null, 9500, 11000]]);
});

test('an effect owned by a base mark is unowned (only second / mod / moment marks own effects)', () => {
  const d = load(v5With({ marks: { v: 1, list: [{ id: 'b', kind: 'base', tag: 'idle', t0: 1000 }] }, modifiers: [{ id: 'kn', kind: 'knotting', t0: 1000, t1: 2000, params: {}, on: 'b' }] }));
  assert.deepEqual(d.fx.map((e) => [e.id, e.on ?? null, e.t0, e.t1]), [['kn', null, 1000, 2000]]);
});

test('ids are unique across converted chapters, marks and fx; no owned effect points at the wrong owner or loses its owner', () => {
  // v5: a mark and a chapter share an id, and an effect's id is a chapter's id
  const d = load(v5With({
    marks: { v: 1, list: [{ id: 'x', kind: 'mod', tag: 'knotting', t0: 1000, t1: 2000 }] },
    modifiers: [{ id: 'kn', kind: 'knotting', t0: 1000, t1: 2000, params: {}, on: 'x' }, { id: 'or', kind: 'orgasm', t0: 8000, t1: 10000, params: {}, muted: true, on: 'x' }, { id: 'y', kind: 'shape', t0: 0, t1: 500, params: {} }],
  }, { chapters: [{ id: 'x', t0: 8000, t1: 10000, name: 'Finish', color: null, kind: 'finish' }, { id: 'y', t0: 0, t1: 4000, name: 'Foreplay', color: null }] }));
  const ids = [...d.marks, ...d.fx].map((o) => o.id);
  assert.equal(new Set(ids).size, ids.length, JSON.stringify(ids));
  const kn = d.fx.find((e) => e.id === 'kn'), or = d.fx.find((e) => e.id === 'or');
  assert.equal(d.marks.find((m) => m.id === kn.on)?.tag, 'knotting', 'the knotting follows its mark');
  assert.equal(d.marks.find((m) => m.id === or.on)?.tag, 'orgasm', 'the orgasm follows its chapter, now an Orgasm (an old Finish that owns it)');
  assert.deepEqual([kn.t0, kn.t1, or.t0, or.t1], [1000, 2000, 8000, 10000]);
  assert.equal(d.fx.filter((e) => e.kind === 'orgasm').length, 1);
  assert.ok(d.fx.some((e) => e.id === 'y'), 'an effect keeps its id (its run ghost points at it)');
  // old: a loaded chapter id that an effect also uses
  const o = load(v4With({ modifiers: [{ id: 'ch1', kind: 'shape', t0: 0, t1: 500, params: {} }, { id: 'or1', kind: 'orgasm', t0: 9000, t1: 11000, params: {} }] }, { chapters: [{ id: 'ch1', t0: 0, t1: 6000, name: 'Climax', color: null }] }));
  const oids = [...o.marks, ...o.fx].map((x) => x.id);
  assert.equal(new Set(oids).size, oids.length, JSON.stringify(oids));
  assert.ok(o.fx.some((e) => e.id === 'ch1' && e.kind === 'shape'), 'the effect keeps its id');
  assert.equal(o.marks.find((m) => m.id === o.fx.find((e) => e.id === 'or1').on)?.tag, 'orgasm');
  const cl = o.marks.find((m) => m.tag === 'orgasm' && m.t0 === 0);
  assert.equal(o.fx.find((e) => e.on === cl.id)?.muted, true, 'the Climax got its own muted orgasm under its new id');
});

test('a dropped chapter that shares its id with a mark does not un-own the effect that mark owns', () => {
  const d = load(v5With({
    marks: { v: 1, list: [{ id: 'x', kind: 'mod', tag: 'knotting', t0: 1000, t1: 2000 }] },
    modifiers: [{ id: 'kn', kind: 'knotting', t0: 1000, t1: 2000, params: {}, on: 'x' }],
  }, { chapters: [{ id: 'x', t0: 0, t1: 4000, name: 'Foreplay', color: null, kind: 'foreplay' }] }));
  const kn = d.fx.find((e) => e.id === 'kn');
  assert.equal(d.marks.find((m) => m.id === kn.on)?.tag, 'knotting', 'the knotting still follows its mark');
});

test('v5 load: garbage never throws', () => {
  for (const extra of [{ shots: 'x' }, { shots: [{ start_ms: 0, end_ms: 5, moves: [{ kind: 'pan', t0: 9, t1: 2 }] }], marks: { list: [{ kind: 'base', t0: 'a' }, { id: 'm', kind: 'base', tag: 'custom:x', t0: 0 }] }, detail: 7, signal: null }])
    assert.doesNotThrow(() => appDocFrom(parse(v5With(extra)), { path: 'C:/x/clip.pawproj' }));
});

test('v5 load: bad entries are dropped or clamped', () => {
  const d = load(v5With({
    shots: [{ start_ms: 0, end_ms: 4000, moves: [{ id: 'out', kind: 'pan', t0: 5000, t1: 6000 }, { id: 'in', kind: 'zoom', t0: 3000, t1: 5000 }] }, { start_ms: 3000, end_ms: 8000 }, null, { start_ms: 9000, end_ms: 9000 }],
    marks: { v: 1, list: [
      { id: 'b', kind: 'base', tag: 'idle', t0: 1000, t1: 500 },        // t1 <= t0 on a base: its end goes
      { id: 's', kind: 'second', tag: 'act', t0: 3000, t1: 3000 },      // t1 <= t0 on a ranged mark: dropped
      { id: 'd', kind: 'mod', tag: 'throbbing', t0: 2000, t1: 2500 },
      { id: 'd', kind: 'moment', tag: 'spurt', t0: 2200 },              // a duplicate id: made unique
      { id: 'n', kind: 'base', tag: 'idle', t0: -50 },                  // a negative time: clamped
      { id: 'u', kind: 'nope', t0: 0 },                                  // an unknown kind: dropped
    ] },
    detail: 'x', signal: { spans: 'y' },
  }));
  assert.deepEqual(d.shots.map((s) => [s.start_ms, s.end_ms, s.type ?? null]), [[0, 4000, null], [4000, 8000, null]], 'overlapping shots made contiguous');
  assert.deepEqual(d.marks.map((m) => [m.kind, m.t0, m.t1 ?? null]).sort(), [['base', 0, null], ['base', 1000, null], ['mod', 2000, 2500], ['moment', 2200, null]].sort());
  const ids = d.marks.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([d.detail, d.signal], [{ spans: [] }, undefined]);
});

// the Script effect (an effect written as JavaScript) was deleted: a project that holds one plays without it
test('v5 load: a deleted Script effect does nothing', () => {
  const pts = Array.from({ length: 20 }, (_, k) => ({ at: k * 200, pos: k % 2 ? 80 : 20 }));
  const d = load(v5With({ modifiers: [{ id: 's', kind: 'script', t0: 1000, t1: 1800, params: { src: 'function apply(p) { return []; }' } }] }));
  assert.deepEqual(finalScript({ ...d, axes: { stroke: pts }, scenes: [], finish: null }), pts);
});

// bug hunt F101: a hand-merged file with two marks on one id; each effect stays with the mark it sits on (an owned effect is saved on its owner's span)
test('v5 load: duplicate mark ids: each owned effect stays on the copy it sits on', () => {
  const d = load(v5With({
    marks: { v: 1, list: [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 1000, t1: 3000, mode: 'blend' }, { id: 'm1', kind: 'mod', tag: 'throbbing', t0: 6000, t1: 9000, mode: 'blend' }] },
    modifiers: [{ id: 'f1', kind: 'knotting', t0: 1000, t1: 3000, on: 'm1', params: {} }, { id: 'f2', kind: 'throbbing', t0: 6000, t1: 9000, on: 'm1', params: {} }],
  }));
  const tagOf = (e) => d.marks.find((m) => m.id === e.on)?.tag;
  assert.deepEqual(d.fx.map((e) => [e.id, e.t0, e.t1, tagOf(e)]), [['f1', 1000, 3000, 'knotting'], ['f2', 6000, 9000, 'throbbing']]);
});

// F101 review (a): two copies on one span; each takes the effect of its own kind (an owner brings one effect: ownedFxFor)
test('v5 load: duplicate mark ids on one span: each copy keeps the one effect of its own kind', () => {
  const mk = (id, tag) => ({ id, kind: 'mod', tag, t0: 1000, t1: 3000, mode: 'blend' }), fx = (id, kind) => ({ id, kind, t0: 1000, t1: 3000, on: 'm1', params: {} });
  const d = load(v5With({ marks: { v: 1, list: [mk('m1', 'knotting'), mk('m1', 'throbbing')] }, modifiers: [fx('f1', 'knotting'), fx('f2', 'throbbing')] }));
  const tagOf = (e) => d.marks.find((m) => m.id === e.on)?.tag;
  assert.deepEqual(d.fx.map((e) => [e.id, tagOf(e)]), [['f1', 'knotting'], ['f2', 'throbbing']]);
  const same = load(v5With({ marks: { v: 1, list: [mk('m1', 'knotting'), mk('m1', 'knotting')] }, modifiers: [fx('f1', 'knotting'), fx('f2', 'knotting')] }));
  assert.deepEqual(same.fx.map((e) => e.on).sort(), same.marks.map((m) => m.id).sort(), 'two identical copies: one effect each');
});

// F101 review (b): a copy that cannot load takes its effect with it, as a lone mark that cannot load does (followOwners)
test('v5 load: duplicate mark ids, one copy bad: its effect goes as it would alone, the good copy keeps its own', () => {
  const bad = { id: 'm1', kind: 'mod', tag: 'knotting', t0: 1000 }, f1 = { id: 'f1', kind: 'knotting', t0: 1000, t1: 3000, on: 'm1', params: {} };
  const alone = load(v5With({ marks: { v: 1, list: [bad] }, modifiers: [f1] }));
  assert.deepEqual([alone.marks.length, alone.fx.length], [0, 0]);
  const d = load(v5With({
    marks: { v: 1, list: [bad, { id: 'm1', kind: 'mod', tag: 'throbbing', t0: 6000, t1: 9000, mode: 'blend' }] },
    modifiers: [f1, { id: 'f2', kind: 'throbbing', t0: 6000, t1: 9000, on: 'm1', params: {} }],
  }));
  assert.deepEqual(d.fx.map((e) => [e.id, e.t0, e.t1, d.marks.find((m) => m.id === e.on)?.tag]), [['f2', 6000, 9000, 'throbbing']]);
});

// F101 review (c): a saved mark with no id gets one no effect holds (ids unique across marks and fx)
test('v5 load: a mark with no id never gets an effect\'s id', async () => {
  const { newMarkId } = await import('../src/features/timeline/marks.js'), rnd = Math.random;
  Math.random = () => 0.5;   // newMarkId's tail fixed: the next ids are known
  try {
    const s = parseInt(newMarkId().slice(2, -1), 36), taken = Array.from({ length: 30 }, (_, k) => `mk${(s + 1 + k).toString(36)}i`);
    const d = load(v5With({ marks: { v: 1, list: [{ kind: 'mod', tag: 'throbbing', t0: 6000, t1: 9000, mode: 'blend' }] }, modifiers: taken.map((id, k) => ({ id, kind: 'shape', t0: k * 100, t1: k * 100 + 50, params: {} })) }));
    assert.equal(d.marks.length, 31, 'and a mark for each Reshape (paw-bmlb6.3)');
    for (const m of d.marks) assert.ok(!taken.includes(m.id), `${m.id} is an effect's id`);
    assert.equal(new Set(d.marks.map((m) => m.id)).size, 31);
  } finally { Math.random = rnd; }
});

test('paw-o3o6t: an old project with range overrides opens without them: no note, nothing kept that reads them, the next save has none', async () => {
  const d = load(v5With({ shots: [{ start_ms: 0, end_ms: 12000 }], signal: { spans: [{ t0: 1000, t1: 4000, source: 'fused', against: 'none', fuse: { pad: { x: 1, y: 0 } } }] } }));
  assert.equal(d.signal, undefined);
  assert.equal(d.extra?.signal, undefined, 'not carried along as an unknown block either');
  assert.ok(!/overrid|signal/i.test(String(d.project?.converted ?? '')), 'no load note about it: ' + (d.project?.converted ?? ''));
  const { projectDoc } = await import('../src/app/project-logic.js'), { serialize } = await import('../src/lib/io/index.js');
  assert.ok(!/"signal"/.test(serialize(projectDoc(d))), 'saved again: no signal block');
});
