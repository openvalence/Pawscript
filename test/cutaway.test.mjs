// paw-b4iv.4, the owner: "cutaway implies it's elsewhere in the scene but happening". Task 2.4: the document stores shot.cutaway
// ('scene' | 'timing', shotlist.js setCutaway; Alt+C is the one toggle). A cutaway the action is marked over continues: not tracked,
// bridged from the shots around it (lib/scenes-continue.js bridgeRuns, read.js shotCarried); with no action under it, it goes
// quiet. The bridge's one option is 'timing' (the shot's own turn times). Old projects: a before / after / both fill or an
// off-screen tag reads as a cutaway on load (shotlist.js shotsFromSaved). Staleness: the bridge is derived, so a moved cut /
// re-tracked neighbor recomputes it. Linked-shot fill never reads or writes a cutaway.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setCutaway, nudgeCut, shotsFromSaved } from '../src/features/timeline/shotlist.js';
import { base, T } from './timeline-fixtures.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { bridgeRuns, bridgeScript, continuations, fillSpans } from '../src/lib/scenes-continue.js';
import { planTracks } from '../src/lib/track-plan.js';
import { rangePlan } from '../src/lib/autorange.js';
import { fillTargets } from '../src/lib/link-fill.js';

const P = ['anal', 'penetration'], O = ['oral', 'penetration'];
const strokes = (t0, t1, half = 400, lo = 15, hi = 85) => { const o = []; for (let t = t0, k = 0; t < t1; t += half, k++) o.push({ at: t, pos: k % 2 ? hi : lo }); return o; };
/** Shots from lengths (ms) and per-shot facts. */
const shots = (lens, facts = []) => { let t = 0; return lens.map((n, i) => { const s = { start_ms: t, end_ms: t + n, ...(facts[i] || {}) }; t += n; return s; }); };
/** Task 5.5: the bridges read the timeline: shots from lengths and facts, the marks given. */
const tl = (lens, facts, marks = []) => T({ shots: shots(lens, facts), marks: normMarks(marks) });
const runsOf = (t) => bridgeRuns(t).map(({ a, b0, b1, c }) => [a, b0, b1, c]);

test('kinds and flow: a cutaway continues (bridged) with or without an action over it; a quiet kind rests either way', () => {
  // A (0-4 s) | B (4-6 s) | A' (6-10 s)
  const cut = (marks) => tl([4000, 2000, 4000], [{}, { cutaway: 'scene' }, {}], marks);
  assert.deepEqual(runsOf(cut([base('AN1', 0)])), [[0, 1, 1, 2]], 'a cutaway under the action: bridged from both sides');
  assert.deepEqual(runsOf(cut([base('AN1', 0, { t1: 4000 }), base('AN1', 6000)])), [], 'Task 2.4: with no action under it, it goes quiet: nothing carried');
});

test('every continuing run is bridged from the shots around it that exist: one-sided only at the video\'s edge (paw-ef73.8)', () => {
  const C = { cutaway: 'scene' };
  assert.deepEqual(runsOf(tl([3000, 4000], [], [base('AN1', 0)])), []);
  assert.deepEqual(runsOf(tl([3000, 4000], [C], [base('AN1', 0)])), [[-1, 0, 0, 1]], 'starts the video: the shot after');
  assert.deepEqual(runsOf(tl([3000, 4000], [{}, C], [base('AN1', 0)])), [[0, 1, 1, -1]], 'ends it: the shot before');
  // at the end of one action, another after it: both sides still (reading one side lost on his shots)
  assert.deepEqual(runsOf(tl([3000, 2000, 3000], [{}, C, {}], [base('AN1', 0), base('MO1', 5000)])), [[0, 1, 1, 2]]);
  // a cutaway that starts the action of the shot after it: both sides
  assert.deepEqual(runsOf(tl([3000, 2000, 3000], [{}, C, {}], [base('MO1', 0), base('AN1', 3000)])), [[0, 1, 1, 2]]);
  // no action anywhere (a bare cutaway): Task 2.4, it goes quiet
  assert.deepEqual(runsOf(tl([3000, 2000, 3000], [{}, C, {}])), []);
  // the one-sided script carries the side's rate
  const s = bridgeScript(strokes(0, 3000, 300), [], 3000, 5000, { from: 0 });
  assert.ok(s.length >= 5 && s.slice(1).every((p, k) => Math.abs(p.at - s[k].at - 300) <= 2), JSON.stringify(s));
});

test('Task 5.5: the same act marked again around a blank or an internal view is a tracker split: never one plan item, no continuation, no bridge joining them', () => {
  const opts = { trackerId: 'cotracker_points', trackers: [{ id: 'cotracker_points', roi: 'none' }] };
  const together = (t) => planTracks(t, opts).some((x) => x.sceneIdx.includes(0) && x.sceneIdx.includes(2));   // the shots on both sides in one item
  for (const facts of [{ kind: 'blank' }, { tags: ['internal'] }]) {
    const k = JSON.stringify(facts), sh = [3000, 1500, 3000], f = [{}, facts, {}];
    for (const marks of [[base('AN1', 0), base('AN1', 4500)], [base('AN1', 0, { t1: 3000 }), base('AN1', 4500)], [base('AN1', 0), base('AN1', 3000)]]) {
      const t = tl(sh, f, marks);
      assert.equal(together(t), false, `${k} ${JSON.stringify(marks.map((m) => [m.t0, m.t1]))}: a tracker split`);
      assert.deepEqual([continuations(t), bridgeRuns(t)], [[], []], `${k}: nothing joins them`);
    }
    // one action held across it: one item, the shot between a member of its continuation
    const one = tl(sh, f, [base('AN1', 0)]);
    assert.equal(together(one), true, k);
    assert.deepEqual(continuations(one).map(({ a, b0, b1, c, internal }) => [a, b0, b1, c, internal]), [[0, 1, 1, 2, facts.tags ? [1] : []]], k);
  }
});

test('marking (Task 2.4: shot.cutaway): Alt+C sets a cutaway, its one option tracked; none = back in the action', () => {
  const l = shots([3000, 2000, 3000]);
  const c = setCutaway(l, 1, 'scene');
  assert.equal(c[1].cutaway, 'scene');
  assert.equal(setCutaway(c, 1, 'scene'), null, 'already so');
  for (const k of ['filler', 'intermission', 'internal', 'continue']) assert.equal(setCutaway(l, 1, k), null, `${k}: not a cutaway choice`);
  const t = setCutaway(c, 1, 'timing');
  assert.equal(t[1].cutaway, 'timing');
  assert.equal(setCutaway(t, 1, null)[1].cutaway, undefined, 'plain again: tracked, the option gone');
  assert.equal(setCutaway(l, 1, null), null, 'a plain shot is plain already');
});

test('old projects: before / after / both fills and off-screen read as cutaways, timing stays; camera splits join the shot before', () => {
  const sh = (fill, tags) => ({ start_ms: 1000, end_ms: 2000, ...(fill ? { fill } : {}), ...(tags ? { tags } : {}) });
  for (const [fill, tags, want] of [['both', null, 'scene'], ['before', null, 'scene'], ['after', null, 'scene'], ['timing', null, 'timing'], [null, ['offscreen'], 'scene'], ['timing', ['offscreen'], 'timing'], [null, null, undefined]])
    assert.equal(shotsFromSaved([{ start_ms: 0, end_ms: 1000 }, sh(fill, tags)])[1].cutaway, want, JSON.stringify([fill, tags]));
  // the owner's shapes (one of his clips): an off-screen + timing shot, 'both' and 'before' fills on camera-split shots
  const old = [
    { start_ms: 0, end_ms: 7500, shots: [{ start_ms: 0, end_ms: 7500 }] },
    { start_ms: 7500, end_ms: 40000, tags: [...P], shots: [
      { start_ms: 7500, end_ms: 12900, fill: 'timing', tags: ['offscreen'] }, { start_ms: 12900, end_ms: 23792 },
      { start_ms: 23792, end_ms: 24500, split: 'camera', fill: 'both' }, { start_ms: 24500, end_ms: 32533, split: 'camera' },
      { start_ms: 32533, end_ms: 34867, split: 'camera', fill: 'before' }, { start_ms: 36067 - 1200, end_ms: 36067, split: 'camera', fill: 'before' },
      { start_ms: 36067, end_ms: 40000 }] },
    { start_ms: 40000, end_ms: 44000, fill: 'after', tags: ['oral', 'penetration'], shots: [{ start_ms: 40000, end_ms: 44000 }] },
  ];
  assert.deepEqual(shotsFromSaved(old), [{ start_ms: 0, end_ms: 7500 }, { start_ms: 7500, end_ms: 12900, cutaway: 'timing' }, { start_ms: 12900, end_ms: 36067 },
    { start_ms: 36067, end_ms: 40000 }, { start_ms: 40000, end_ms: 44000, cutaway: 'scene' }], 'nothing old is kept: no fill, no tags, no split');
});

test('linked-shot fill: a cutaway (either kind) is never a source or a target (make it plain first)', () => {
  const sh = shots([3000, 3000]), run = { id: 'r1', n: 1, range: { start: 0, end: 3000 }, channels: { primary: { t: [0], v: [0] } } };
  const ix = null;   // no repeats: the crop link carries the pair here
  const crops = [{ kind: 'crop', a: sh[0], b: sh[1], loops: [{ a: 'k1', b: 'k2', ratio: 1, periodA: 9, periodB: 9, shift: 0 }] }];
  const autos = [{ key: 'k1', t0: 0, t1: 3000, end: 3000, n: 1 }, { key: 'k2', t0: 3000, t1: 6000, end: 6000, n: 1 }];
  const plain = fillTargets({ shots: sh, ix, crops, autos, runs: [run] });
  assert.deepEqual(plain.map((x) => [x.i, x.j]), [[1, 0]], 'the plain pair fills');
  assert.deepEqual(fillTargets({ shots: [sh[0], { ...sh[1], cutaway: 'scene' }], ix, crops, autos, runs: [run] }), [], 'cutaway target: none');
  assert.deepEqual(fillTargets({ shots: [sh[0], { ...sh[1], cutaway: 'timing' }], ix, crops, autos, runs: [run] }), [], 'a timing cutaway target: none');
  assert.deepEqual(fillTargets({ shots: [{ ...sh[0], cutaway: 'scene' }, sh[1]], ix, crops, autos, runs: [run] }), [], 'cutaway source: none');
});

test('store: the bridge ghost across a cutaway with an action marked under it, none where none is; it follows a moved cut and a re-tracked neighbor; Bake and the commands are one undo step each', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const C = await server.ssrLoadModule('/src/features/timeline/commands-scenes.js'), ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
    // shots: A 0-6 s | B 6-8 s | A' 8-14 s | D 14-16 s | E 16-22 s; one action over 0-14 s (it ends there), another over E
    const pts = [...strokes(0, 6000), ...strokes(8000, 14000), ...strokes(16000, 22000, 300)];
    const marks = [base('AN1', 0, { path: pathOfAct('AN1'), t1: 14000 }), base('MO1', 16000, { path: pathOfAct('MO1') })];
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: pts }, activeAxis: 'stroke', ghosts: [], shots: shots([6000, 2000, 6000, 2000, 6000]), marks }, commands: C.default, keys: false, backend: M.mockBackend() });
    app.toast = () => {};
    const tr = T.trackingFor(app);
    app.tracking = tr;
    ST.tl.focus = 'scenes';
    const n0 = app._history.entries.length;
    app.commands.run('timeline.shot.cutaway', { shots: [1] });
    assert.equal(app._history.entries.at(-1).label, 'Shot: cutaway');
    assert.equal(app.doc.shots[1].cutaway, 'scene');
    const b1 = tr.bridges.find((b) => b.t0 === 6000);
    assert.ok(b1 && b1.mode === 'carry' && b1.script.length >= 4, 'the cutaway is bridged');
    const gaps = b1.script.slice(1).map((p, k) => p.at - b1.script[k].at).filter((d) => d > 250);
    assert.ok(gaps.every((d) => Math.abs(d - 400) <= 60), `the neighbors' rhythm carried: ${gaps}`);
    // a cutaway with no action marked under it: quiet, nothing across it
    app.commands.run('timeline.shot.cutaway', { shots: [3] });
    assert.ok(C.kindWords(ST.timelineOf(app), 3).startsWith('Cutaway: quiet'));
    assert.ok(!tr.bridges.some((b) => b.mode === 'carry' && b.t0 < 16000 && b.t1 > 14000), 'nothing carried across a cutaway with no action under it');
    assert.deepEqual(tr.bridges.filter((b) => b.t0 < 16000 && b.t1 > 14000).map((b) => b.mode), ['positioning'], 'the gap between two actions eases, as it did before the cutaway');
    const n1 = app._history.entries.length;
    app.undo();
    assert.equal(app.doc.shots[3].cutaway, undefined);
    assert.equal(app._history.entries.length, n1, 'one undo step (the entry stays for redo)');
    // the bridge follows its neighbors: a cut moved, a neighbor re-tracked (new points); nothing stale left
    const before = tr.bridges.find((b) => b.t0 === 6000).script;
    app.transact('Nudge cut', () => { app.doc.shots = nudgeCut(app.doc.shots, 1, 1, 1000 / 30); });
    const moved = tr.bridges.find((b) => b.t0 > 6000 && b.t0 < 6100);
    assert.ok(moved && moved.script.every((p) => p.at > moved.t0), 'recomputed for the new span');
    app.undo();
    app.edit('Re-track', 'stroke', [...strokes(0, 6000, 250), ...strokes(8000, 14000, 250), ...strokes(16000, 22000, 300)]);
    const re = tr.bridges.find((b) => b.t0 === 6000).script;
    assert.notDeepEqual(re, before, 'the neighbors changed: the bridge too');
    // paw-x7w7: the bridge plays live (in the script, no Accept); Bake makes it permanent: one undo step
    const S = await server.ssrLoadModule('/src/lib/script-of.js');
    assert.deepEqual(S.scriptOf(app, 'stroke').filter((p) => p.at > 6000 && p.at < 8000), re, 'live in the script');
    assert.deepEqual(app.doc.axes.stroke.filter((p) => p.at > 6000 && p.at < 8000), [], 'not baked');
    const n2 = app._history.entries.length;
    assert.ok(tr.bake({ shots: [1] }) > 0);
    assert.equal(app._history.entries.length, n2 + 1);
    assert.deepEqual(app.doc.axes.stroke.filter((p) => p.at > 6000 && p.at < 8000), re);
    assert.ok(!tr.bridges.some((b) => b.t0 === 6000), 'baked: nothing live there');
    // the option, a mixed selection, back in the action: one step each
    const n3 = app._history.entries.length;
    app.commands.run('timeline.shot.bridge.timing', { shots: [2] });
    assert.equal(app._history.entries.length, n3, 'a plain shot has no bridge');
    app.commands.run('timeline.shot.bridge.timing', { shots: [1] });
    assert.equal(app.doc.shots[1].cutaway, 'timing'); assert.equal(app._history.entries.at(-1).label, 'Cutaway: tracked');
    app.commands.run('timeline.shot.cutaway', { shots: [0, 1] });
    assert.deepEqual(app.doc.shots.slice(0, 2).map((x) => x.cutaway), ['scene', 'timing'], 'a mixed selection: on, the timed one kept');
    app.undo();
    app.commands.run('timeline.shot.cutaway', { shots: [1] });
    assert.equal(app.doc.shots[1].cutaway, undefined);
    assert.equal(app._history.entries.at(-1).label, 'Shot: the act on screen (tracked)');
    assert.ok(app._history.entries.length > n0);
    assert.deepEqual(C.default.find((c) => c.id === 'timeline.shot.cutaway').keys, ['Alt+C']);
    assert.ok(!C.default.some((c) => /^timeline\.shot\.(offscreen|flow|kind\.)/.test(c.id)), 'no off-screen, continue / mute or kind commands any more');
  } finally { await server.close(); }
});
