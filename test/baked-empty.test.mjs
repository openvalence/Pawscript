// paw-q8jh item 1: deleting every point of a live piece bakes it EMPTY (nothing plays there, shown baked, Unbake gives the run
// back), one undo step; the state rides in the .pawproj (extra bakedEmpty) and old projects load without it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { liveSpans, emptiedLive, composeLive, unmarkEmpty, normEmpty, followEmpty } from '../src/lib/script-of.js';

const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t < t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const inS = (s, t0, t1) => s.filter((p) => p.at >= t0 && p.at < t1);
const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }];
const run = { id: 'run1', name: '#1', script: saw(0, 4000, 100, 30, 70) };

test('pure: an emptied live span is reported, a baked-empty span plays nothing, unmark drops it', () => {
  const live = composeLive([], liveSpans({ shots, runOf: () => run }));
  const next = live.script.filter((p) => p.at >= 2000);
  assert.deepEqual(emptiedLive(live, next).map((s) => [s.t0, s.t1]), [[0, 2000]]);
  assert.deepEqual(emptiedLive(live, live.script.filter((p) => p.at !== 500)), [], 'one point gone: not empty');
  assert.deepEqual(liveSpans({ shots, runOf: () => run, empty: [{ t0: 0, t1: 2000 }] }).map((s) => s.shot), [1]);
  const list = [{ axis: 'stroke', t0: 0, t1: 2000 }, { axis: 'roll', t0: 0, t1: 2000 }];
  assert.deepEqual(unmarkEmpty(list, 'stroke', [{ t0: 100, t1: 200 }]), [list[1]]);
  assert.equal(unmarkEmpty(list, 'stroke', [{ t0: 3000, t1: 4000 }]), list, 'nothing there: same list');
  assert.deepEqual(normEmpty([{ axis: 'stroke', t0: 5, t1: 1 }, null, { axis: 'stroke', t0: 0, t1: 9, x: 1 }]), [{ axis: 'stroke', t0: 0, t1: 9 }]);
});

// paw-v5mu: a baked-empty span is stored at the piece bounds of its day; a cut edit moves its edges on that cut with the cut
// (one cut or both, any distance), so it never reaches into a neighbor's piece nor lets its own shot play again
test('followEmpty: a baked-empty span\'s edges on a moved cut move with it; a cut taken away leaves it; cap as cutMoves', () => {
  const S = (...c) => [0, ...c].map((t, k, a) => ({ start_ms: t, end_ms: a[k + 1] ?? 6000 })), E = [{ axis: 'stroke', t0: 2000, t1: 4000 }];
  const runs = { id: 'run1', name: '#1', script: saw(0, 6000, 100, 30, 70) };
  for (const d of [17, 33, -17, 500]) {
    const after = S(2000 + d, 4000 + d), e = followEmpty(E, S(2000, 4000), after);
    assert.deepEqual(e, [{ axis: 'stroke', t0: 2000 + d, t1: 4000 + d }], `both cuts ${d} ms`);
    assert.deepEqual(liveSpans({ shots: after, runOf: () => runs, empty: e }).map((x) => x.shot), [0, 2], `both cuts ${d} ms: B stays empty, A and C play`);
  }
  assert.deepEqual(followEmpty(E, S(2000, 4000), S(2033, 4000)), [{ axis: 'stroke', t0: 2033, t1: 4000 }], 'one cut');
  assert.deepEqual(followEmpty(E, S(2000, 4000), S(4000)), E, 'a cut taken away: the span stays where it was');
  assert.deepEqual(followEmpty(E, S(2000, 4000), S(3000, 4000), 100), E, 'over the cap: no move (Detect)');
  assert.equal(followEmpty(E, S(2000, 4000), S(2000, 4000)), E, 'no cut edit: the same list');
  assert.equal(followEmpty(E, S(1000, 4000), S(1033, 4000)), E, 'no edge on the moved cut: the same list');
});

// paw-v5mu review: his baked points always count for their piece (owner points win): a Delete down to a shot's first point
// next to a baked shot sticks, and an imported base's one point at a shot's start keeps the shot baked
test('liveSpans: one baked point at a piece\'s edge keeps the piece baked, next to a baked shot too', () => {
  const run3 = { id: 'run1', name: '#1', script: saw(0, 6000, 100, 30, 70) }, S3 = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000 }];
  const base = [{ at: 500, pos: 10 }, { at: 1500, pos: 90 }, { at: 2040, pos: 50 }, { at: 4500, pos: 10 }];
  assert.deepEqual(liveSpans({ shots: S3, base, runOf: (i) => (i === 1 ? run3 : null) }), [], 'the run never replaces his point at 2040');
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, F, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  F = await server.ssrLoadModule('/src/lib/finish.js');
  P = await server.ssrLoadModule('/src/app/project-logic.js');
});
after(() => server?.close());
function mk() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: run.script, source: { kind: 'tracker' } }], shots: shots, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
  app.settings.set('edit.asModifiers', false);   // paw-1292.4: these check the baking path; the modifier path is test/hand.test.mjs, script-of
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.links = shots.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
  return { app, tr };
}

test('store: Delete of every point of a live shot is one undo step; the shot plays nothing, reads baked, Unbake brings the run back', () => {
  const { app, tr } = mk();
  const n0 = app._history.entries.length;
  // a writer working from the baked points (a generator, a re-track) never empties a live piece: no Delete / Cut flag
  app.edit('Generate', 'stroke', [{ at: 5000, pos: 50 }]);
  assert.deepEqual(app.doc.bakedEmpty, [], 'not baked empty by a base write');
  app.undo();
  app.edit('Delete points', 'stroke', F.finalAxes(app).stroke.filter((p) => p.at >= 2000), { empty: true });   // what the Delete command passes
  assert.equal(app._history.entries.length, n0 + 1, 'an undo entry (it was a silent no-op)');
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), [], 'nothing plays in shot 1');
  assert.deepEqual(inS(F.finalAxes(app).stroke, 2000, 4000), inS(run.script, 2000, 4000), 'shot 2 still live');
  assert.deepEqual([tr.bakeState(0).state, tr.bakeState(0).canUnbake], ['baked', true]);
  assert.deepEqual(app.doc.axes.stroke, [], 'no point written');
  // saved and opened again: still baked empty; an old project (no bakedEmpty) opens with none
  const saved = P.projectDoc(app.doc);
  assert.deepEqual(saved.extra.bakedEmpty, [{ axis: 'stroke', t0: 0, t1: 2000 }]);
  assert.deepEqual(P.appDocFrom(saved).bakedEmpty, [{ axis: 'stroke', t0: 0, t1: 2000 }]);
  assert.equal('bakedEmpty' in (P.appDocFrom(saved).project.extra || {}), false, 'not kept twice in extra');
  assert.deepEqual(P.appDocFrom({ ...saved, extra: { ...saved.extra, bakedEmpty: undefined } }).bakedEmpty, []);
  // undo / redo
  app.undo(); assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), inS(run.script, 0, 2000));
  app.redo(); assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), []);
  // Unbake: the run plays there again
  assert.equal(tr.unbake({ shots: [0] }), 1);
  assert.deepEqual(app.doc.bakedEmpty, []);
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), inS(run.script, 0, 2000));
  assert.equal(tr.bakeState(0).state, 'live');
});

// paw-v5mu: a cut re-timed a frame (re-Detect, frame snap, a nudge) carries its neighbor's baked-empty span's edge with it, so
// the span never silences the live piece
test('store: a one-frame cut nudge next to a baked-empty shot leaves the live shot playing', async () => {
  const SL = await server.ssrLoadModule('/src/features/timeline/shotlist.js'), ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  const S2 = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }], fm = 1000 / 30;
  const mk2 = () => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: saw(0, 10000, 250, 20, 80), source: { kind: 'tracker' } }], shots: S2, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
    app.settings.set('edit.asModifiers', false); app.toast = () => {};
    const tr = T.trackingFor(app);
    tr.links = S2.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
    return { app, tr };
  };
  const nudge = (app, dir) => { const r = SL.nudgeCut(app.doc.shots, 1, dir, fm); app.transact('Nudge cut', () => ST.setShots(app, r)); return app.doc.shots[1].start_ms; };
  // B baked empty, the cut a frame later: A still plays
  const a = mk2(), before = inS(F.finalAxes(a.app).stroke, 0, 5000).length;
  assert.ok(before >= 19);
  a.app.edit('Delete points', 'stroke', F.finalAxes(a.app).stroke.filter((p) => p.at < 5000), { empty: true });
  assert.deepEqual(a.app.doc.bakedEmpty, [{ axis: 'stroke', t0: 5000, t1: 10000 }]);
  const c1 = nudge(a.app, 1);
  assert.ok(c1 > 5000);
  assert.ok(inS(F.finalAxes(a.app).stroke, 0, c1).length >= before, 'shot A keeps playing its run');
  assert.deepEqual(inS(F.finalAxes(a.app).stroke, c1, 10000), [], 'B still plays nothing');
  assert.equal(a.tr.bakeState(0).state, 'live');
});

// paw-v5mu review: his own baked points count for their piece (Bake, Delete, a moved point), however near its edge
test('store: a quick shot\'s Bake (alone or with its neighbors), a Delete down to a shot\'s first point and a moved point all stick', () => {
  const S3 = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 2300 }, { start_ms: 2300, end_ms: 4000 }];
  const mk3 = (sh, script) => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script, source: { kind: 'tracker' } }], shots: sh, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
    app.settings.set('edit.asModifiers', false); app.toast = () => {};
    const tr = T.trackingFor(app);
    tr.links = sh.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
    return { app, tr };
  };
  // Bake of a 0.3 s shot whose one run point is its first frame
  const a = mk3(S3, saw(0, 4000, 400, 30, 70));
  assert.equal(a.tr.bake({ shots: [1] }), 1);
  assert.deepEqual(a.app.doc.axes.stroke, [{ at: 2000, pos: 70 }]);
  assert.deepEqual([a.tr.bakeState(1).state, a.tr.bakeState(1).canUnbake], ['baked', true]);
  // Bake of the whole script: the quick shot between two baked ones reads baked too
  const d = mk3(S3, saw(0, 4000, 400, 30, 70));
  d.tr.bake({ all: true });
  assert.deepEqual([0, 1, 2].map((i) => [d.tr.bakeState(i).state, d.tr.bakeState(i).canUnbake]), [['baked', true], ['baked', true], ['baked', true]]);
  // Delete every point of B but its first
  const b = mk3(shots, saw(0, 4000, 100, 30, 70));
  b.app.edit('Delete points', 'stroke', F.finalAxes(b.app).stroke.filter((p) => !(p.at > 2000 && p.at < 4000)), { empty: true });
  assert.deepEqual(inS(F.finalAxes(b.app).stroke, 2000, 4000).map((p) => p.at), [2000], 'his delete sticks');
  assert.equal(b.tr.bakeState(1).state, 'baked');
  // the one point of the 0.3 s shot moved
  const c = mk3(S3, saw(0, 4000, 400, 30, 70));
  c.app.edit('Move points', 'stroke', F.finalAxes(c.app).stroke.map((p) => (p.at === 2000 ? { at: 2000, pos: 95 } : p)));
  assert.deepEqual(c.app.doc.axes.stroke, [{ at: 2000, pos: 95 }]);
  assert.deepEqual(inS(c.tr.liveOf('stroke')?.script ?? c.app.doc.axes.stroke, 2000, 2300), [{ at: 2000, pos: 95 }], 'his move plays');
});

test('store: a cut moved four frames next to a baked-empty shot leaves the live shot playing', async () => {
  const ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js'), SL = await server.ssrLoadModule('/src/features/timeline/shotlist.js');
  const { app, tr } = mk(), before = inS(F.finalAxes(app).stroke, 0, 2000).length;
  app.edit('Delete points', 'stroke', F.finalAxes(app).stroke.filter((p) => p.at < 2000), { empty: true });
  let l = app.doc.shots;
  for (let k = 0; k < 4; k++) l = SL.nudgeCut(l, 1, 1, 1000 / 30);
  app.transact('Nudge cut', () => ST.setShots(app, l));
  const c = app.doc.shots[1].start_ms;
  assert.ok(c - 2000 > 100, `moved ${c - 2000} ms`);
  assert.ok(inS(F.finalAxes(app).stroke, 0, c).length >= before, 'shot A keeps playing its run');
  assert.deepEqual(inS(F.finalAxes(app).stroke, c, 4000), [], 'B still plays nothing');
  assert.deepEqual([tr.bakeState(0).state, tr.bakeState(1).state], ['live', 'baked']);
});

test('store: a baked-empty shot whose two cuts both move a frame stays empty; a Delete down to a shot\'s first point next to a baked shot sticks', async () => {
  const ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js'), SL = await server.ssrLoadModule('/src/features/timeline/shotlist.js');
  const S3 = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000 }];
  const mk3 = (sh) => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: saw(0, 6000, 100, 30, 70), source: { kind: 'tracker' } }], shots: sh, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
    app.settings.set('edit.asModifiers', false); app.toast = () => {};
    const tr = T.trackingFor(app);
    tr.links = sh.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
    return { app, tr };
  };
  const composed = (app, tr, t0, t1) => inS(tr.liveOf('stroke')?.script ?? app.doc.axes.stroke, t0, t1);
  const a = mk3(S3);
  a.app.edit('Delete points', 'stroke', F.finalAxes(a.app).stroke.filter((p) => !(p.at >= 2000 && p.at < 4000)), { empty: true });
  for (const k of [1, 2]) a.app.transact('Nudge cut', () => ST.setShots(a.app, SL.nudgeCut(a.app.doc.shots, k, 1, 1000 / 30)));
  const [b0, b1] = [a.app.doc.shots[1].start_ms, a.app.doc.shots[1].end_ms];
  assert.ok(b0 > 2000 && b1 > 4000);
  assert.deepEqual(a.app.doc.bakedEmpty, [{ axis: 'stroke', t0: b0, t1: b1 }]);
  assert.deepEqual(composed(a.app, a.tr, b0, b1), [], 'B still plays nothing');
  assert.deepEqual([0, 1, 2].map((i) => a.tr.bakeState(i).state), ['live', 'baked', 'live']);
  a.app.undo();
  assert.deepEqual(a.app.doc.bakedEmpty, [{ axis: 'stroke', t0: 2000 + (b0 - 2000), t1: 4000 }], 'undo of the second nudge takes its edge back too');
  // A baked by his edit, then every point of B but its first deleted: B plays that one point
  const b = mk3(S3.slice(0, 2));
  b.app.edit('Move points', 'stroke', F.finalAxes(b.app).stroke.map((p) => (p.at === 1000 ? { at: 1000, pos: 95 } : p)));
  b.app.edit('Delete points', 'stroke', F.finalAxes(b.app).stroke.filter((p) => !(p.at > 2000 && p.at < 4000)), { empty: true });
  assert.deepEqual(composed(b.app, b.tr, 2000, 4000).map((p) => p.at), [2000], 'his delete sticks');
  assert.deepEqual([b.tr.bakeState(0).state, b.tr.bakeState(1).state], ['baked', 'baked']);
});

// paw-bznr4: the default Join at a cut next to a shot he emptied never fills that shot with strokes (its sides stop at the
// shots either side of its cut, so side B was shot C's points before)
test('store: the Join at a cut next to a baked-empty shot plays nothing there', () => {
  const S3 = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000 }];
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: saw(0, 6000, 100, 30, 70), source: { kind: 'tracker' } }], shots: S3, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
  app.settings.set('edit.asModifiers', false); app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.links = S3.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
  app.edit('Delete points', 'stroke', F.finalAxes(app).stroke.filter((p) => !(p.at >= 2000 && p.at < 4000)), { empty: true });
  assert.equal(tr.bakeState(1).state, 'baked');
  assert.deepEqual(inS(F.finalAxes(app).stroke, 2001, 4000), [], 'nothing plays in the emptied shot');
  assert.ok(inS(F.finalAxes(app).stroke, 0, 2000).length >= 15 && inS(F.finalAxes(app).stroke, 4000, 6000).length >= 15, 'A and C still play');
});

// paw-nln3e: baked is per run piece, so a cut edit that puts baked points on the other side of a cut (or joins a baked and a live shot)
// must not bake what was live: the run's range is cut where the cut was
test('store: a cut moved into a baked shot, moved out of it, or taken away leaves the live shot next to it playing; one undo step', async () => {
  const ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js'), SL = await server.ssrLoadModule('/src/features/timeline/shotlist.js');
  const two = (bakedShot) => {
    const { app, tr } = mk();
    app.doc.runRanges = [{ id: 'r1', run: 'run1', t0: 0, t1: 4000, layer: 0 }];
    tr.bake({ shots: [bakedShot] });
    return { app, tr, was: F.finalAxes(app).stroke };
  };
  const move = (app, n) => { let l = app.doc.shots; for (let k = 0; k < Math.abs(n); k++) l = SL.nudgeCut(l, 1, Math.sign(n), 1000 / 30); app.transact('Move cut', () => ST.setShots(app, l)); };
  for (const bakedShot of [0, 1]) for (const n of [-4, 4]) {
    const { app, tr, was } = two(bakedShot), name = `shot ${bakedShot} baked, the cut ${n} frames`, base = app.doc.axes.stroke, ranges = app.doc.runRanges;
    move(app, n);
    assert.equal(app.doc.axes.stroke, base, `${name}: no point touched`);
    assert.equal(tr.bakeState(1 - bakedShot).pieces.some((p) => p.state === 'live'), true, `${name}: the live one stays live`);
    assert.deepEqual(F.finalAxes(app).stroke.length, was.length, `${name}: the same strokes play`);
    move(app, n);   // again, and back: nothing more is cut
    assert.equal(app.doc.runRanges.length, 2, name);
    app.history.undo(); app.history.undo();
    assert.equal(app.doc.runRanges, ranges, `${name}: undone with the cut`);
  }
  // the cut taken away: one shot, the baked half baked, the other live
  const { app, tr, was } = two(0);
  app.transact('Merge shots', () => ST.setShots(app, SL.removeCutAt(app.doc.shots, 1)));
  assert.equal(app.doc.shots.length, 1);
  assert.deepEqual(tr.bakeState(0).pieces.map((p) => p.state), ['baked', 'live']);
  assert.equal(F.finalAxes(app).stroke.length, was.length);
  // two live shots: a cut edit leaves the run's range whole
  const l = mk(); l.app.doc.runRanges = [{ id: 'r1', run: 'run1', t0: 0, t1: 4000, layer: 0 }];
  move(l.app, 3);
  assert.equal(l.app.doc.runRanges.length, 1);
});
