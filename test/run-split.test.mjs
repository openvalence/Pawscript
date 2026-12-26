// paw-m477k (the owner: "a way to split a run is also a req"): Split cuts a run in two at a point. The first half keeps what plays
// before the cut, a new run (the next number, a free color, '#1' -> '#1a' + '#1b') everything from it on, with a copy of each
// shot setting, link and direction stretch it had: every shot plays exactly what it played (the played script is identical, also
// after both are composed again from their own settings and after a save and reopen). One undo step; undo / redo bring it back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';
import { splitRanges, snapUse } from '../src/lib/run-ranges.js';
import { runName, nextColor, PALETTE } from '../src/lib/runs.js';
import { composeLive } from '../src/lib/script-of.js';
import { MICRO } from '../src/lib/core/script.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const PROJ = 'C:/videos/split.pawproj';
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const SHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: 19968, tags: ['handjob'] }];
// a stroke every ~260 ms with a little jitter (micro moves a join cleanup could take)
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260 + (k % 3) * 7, pos: k % 2 ? 85 - (k % 5) : 12 + (k % 4) }));

function open(be = M.mockBackend(), doc = null, blocks = {}, pts = PTS) {
  const app = M.createMockApp({ backend: be, doc: doc ?? { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SHOTS), ghosts: [], project: { path: PROJ } }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks(blocks);
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: pts, scenes: SHOTS.map(({ start_ms, end_ms }) => ({ start_ms, end_ms, sign: 1 })), channels: CH, notes: [] } } : { canceled: true });
  const toasts = [];
  app.toast = (m, kind, o) => toasts.push({ m: String(m), o });
  return { app, tr, toasts };
}
const played = (a) => JSON.stringify(a.tr.liveOf('stroke')?.script ?? []);
const plays = (a) => a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]);
/** Every run composed again from its own settings (the compose keys dropped, as a preview's drop does). */
const recompose = (a) => { a.tr.flipPreview = { run: '-', list: [] }; a.tr.dropPreviews(); };

test('splitRanges / snapUse', () => {
  const L = [{ id: 'a', run: 'r1', t0: 0, t1: 5000 }, { id: 'b', run: 'r2', t0: 5000, t1: 6000 }, { id: 'c', run: 'r1', t0: 6000, t1: 9000 }];
  assert.deepEqual(splitRanges(L, 'r1', 'r9', 3000).map((r) => [r.run, r.t0, r.t1]), [['r1', 0, 3000], ['r9', 3000, 5000], ['r2', 5000, 6000], ['r9', 6000, 9000]]);
  assert.equal(splitRanges(L, 'r1', 'r9', 9000), L, 'nothing of it past the cut');
  assert.deepEqual(snapUse(0, 3301, 0, 3333), { t0: 0, t1: 3333 }, 'a frame short of the cut: no sliver left');
  assert.deepEqual(snapUse(1000, 2000, 0, 3333), { t0: 1000, t1: 2000 });
});

test('composeLive: the two halves of a split run meet with no join cleanup, as the one run played (a micro move at the cut stays)', () => {
  const S = [{ at: 0, pos: 0 }, { at: 400, pos: 100 }, { at: 800, pos: 0 }, { at: 1000, pos: 3 }, { at: 1040, pos: 1 }, { at: 1200, pos: 100 }, { at: 1600, pos: 0 }];
  const whole = composeLive([], [{ t0: 0, t1: 2000, script: S, kind: 'run', id: 'a' }], { ...MICRO }).script;
  const halves = (join) => composeLive([], [{ t0: 0, t1: 1000, script: S, kind: 'run', id: 'a', join }, { t0: 1000, t1: 2000, script: S, kind: 'run', id: 'b', join }], { ...MICRO }).script;
  assert.deepEqual(halves(1), whole);
  assert.notDeepEqual(halves(undefined), whole, 'two different runs meeting there are cleaned at the join');
});

test('names and colors: one name everywhere; a color nothing else uses, references and shelved runs counted', () => {
  assert.equal(runName({ n: 4, name: 'TAPNext++ (painted groups)' }), '#4 TAPNext++');
  assert.equal(runName({ n: 9, name: 'TAPNext++' }, { of: 4, part: 'b' }), '#4b TAPNext++');
  assert.equal(nextColor([{ color: PALETTE[0] }, { color: 'violet' }]), PALETTE[2], 'a reference\'s "violet" is var(--series-violet)');
});

test('Split: the played script is identical (also composed again and reopened); one undo step; undo / redo; names, colors, .pawruns', async () => {
  const be = M.mockBackend(), a = open(be);
  await a.tr.runsLoad;
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const A = run.id;
  // settings a split must carry: shot 3's Smart stroke off, a flipped stretch in shot 2
  a.tr.setSmart(2, false);
  a.tr.setRunFlips(A, [[8000, 10000]]);
  recompose(a);
  const want = played(a);
  assert.ok(JSON.parse(want).length > 40, 'a run plays');
  const steps = a.app.history.entries.length;

  const B = a.tr.splitRun(A, 9140)?.id;
  assert.ok(B, 'split');
  const at = a.tr.runRanges.find((r) => r.run === B).t0;
  assert.ok(PTS.some((p) => Math.abs(p.at - at) < 400), 'cut on a point near the pointer');
  assert.deepEqual(plays(a), [[A, 0, at], [B, at, 19968]]);
  assert.equal(a.app.history.entries.length, steps + 1, 'one undo step');
  assert.equal(a.tr.titleOf(a.tr.run(A)), '#1a TAPNext++');
  assert.equal(a.tr.titleOf(a.tr.run(B)), '#1b TAPNext++');
  assert.equal(a.tr.ghost(B).name, '#1b TAPNext++');
  assert.notEqual(a.tr.run(B).color, a.tr.run(A).color, 'its own color');
  const toast = a.toasts.at(-1);
  assert.match(a.toasts.at(-1).m, /^Split #1 TAPNext\+\+ at .* into #1a and #1b$/);
  assert.equal(a.toasts.at(-1).o.action.label, 'Undo');
  assert.equal(played(a), want, 'every shot plays what it played');
  recompose(a);
  assert.equal(played(a), want, 'also composed again from its own settings');
  assert.ok(a.tr.ghost(A).script.every((p) => p.at <= at) && a.tr.ghost(B).script.every((p) => p.at >= at), 'each ghost draws its half');
  assert.equal(a.tr.shotDerive(2, B)?.smart, false, 'shot 3\'s setting on the second half');
  assert.deepEqual(a.tr.flipsOf(a.tr.run(B)), a.tr.flipsOf(a.tr.run(A)), 'the direction stretch too');

  // undo: one run again; redo: both
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[A, 0, 19968]]);
  assert.equal(a.tr.run(B), null, 'the second half is gone');
  assert.equal(a.tr.titleOf(a.tr.run(A)), '#1 TAPNext++', 'the first is whole again');
  assert.equal(played(a), want);
  a.app.redo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[A, 0, at], [B, at, 19968]]);
  assert.equal(a.tr.titleOf(a.tr.run(B)), '#1b TAPNext++');
  recompose(a);
  assert.equal(played(a), want, 'redo');

  // the toast's Undo is that step
  toast.o.action.run(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[A, 0, 19968]], 'the toast\'s Undo');
  a.app.redo(); a.tr.syncShelf();

  // a half split again takes the next letter
  const C = a.tr.splitRun(B, 15000)?.id;
  assert.equal(a.tr.titleOf(a.tr.run(C)), '#1c TAPNext++');
  assert.equal(new Set([A, B, C].map((id) => a.tr.run(id).color)).size, 3);
  assert.equal(played(a), want);

  // saved in the .pawproj + .pawruns, and back
  const P = await server.ssrLoadModule('/src/app/project-logic.js');
  const pd = { ...JSON.parse(JSON.stringify(P.projectDoc(a.app.doc, { blocks: a.app.saveBlocks(), blockKeys: [...a.app.blocks.keys()] }))), meta: { version: 5 } };
  await a.app.blocksSaved(PROJ);
  const b = open(be, P.appDocFrom(pd, { path: PROJ }), pd.extra);
  await b.tr.runsLoad;
  assert.deepEqual([A, B, C].map((id) => b.tr.titleOf(b.tr.run(id))), ['#1a TAPNext++', '#1b TAPNext++', '#1c TAPNext++']);
  assert.ok(!b.tr.run(B).restored, 'a real run, from the .pawruns');
  recompose(b);
  assert.equal(played(b), want, 'reopened');
});

// the owner 2026-12-17: "when splitting a run, I cant go past the split": a half's end drags past the cut; the cut follows it
// (one undo step), the half next to it gives way, and what plays is what the one run played
test('Split: a half\'s end drags past the cut, the cut follows, the other half gives way', async () => {
  const a = open();
  await a.tr.runsLoad;
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const A = run.id, want = played(a);
  const B = a.tr.splitRun(A, 9140).id, at = a.tr.runRanges.find((r) => r.run === B).t0;
  const rangeOf = (id) => a.tr.runRanges.find((r) => r.run === id);
  const ats = (id) => a.tr.ghost(id).script.map((p) => p.at);
  for (const to of [at + 2000, at + 2003]) {   // on a point's side and between points
    const cuts = a.app.doc.runCuts;
    a.tr.moveRangeEnd(rangeOf(A).id, 1, to);
    assert.deepEqual(plays(a), [[A, 0, to], [B, to, 19968]], 'past the cut');
    assert.notEqual(a.app.doc.runCuts, cuts, 'the cut moved');
    assert.ok(Math.max(...ats(A)) >= to && Math.min(...ats(B)) <= to, 'each line covers where its half plays');
    assert.equal(played(a), want, 'it plays what the one run played');
    a.app.undo(); a.tr.syncShelf();   // (the app's effect does this on an undo)
    assert.deepEqual([plays(a), a.app.doc.runCuts], [[[A, 0, at], [B, at, 19968]], cuts], 'one undo step puts the range and the cut back');
    assert.ok(Math.max(...ats(A)) === at && Math.min(...ats(B)) === at, 'and each line');
  }
  a.tr.moveRangeEnd(rangeOf(B).id, 0, at - 2000);
  assert.deepEqual(plays(a), [[A, 0, at - 2000], [B, at - 2000, 19968]], 'the second half\'s start too');
  assert.ok(Math.max(...ats(A)) >= at - 2000 && Math.min(...ats(B)) <= at - 2000);
  assert.equal(played(a), want);
  a.tr.moveRangeEnd(rangeOf(A).id, 1, 30000);
  assert.ok(rangeOf(B) && rangeOf(B).t1 - rangeOf(B).t0 > 0 && a.tr.ghost(B).script.length, 'never past the far end of the half next to it');
  assert.ok(a.tr.editExtent(A).t1 < 19968 && a.tr.editExtent(B).t0 > 0);
});

test('Split at the playhead: why it cannot', async () => {
  const a = open();
  await a.tr.runsLoad;
  assert.equal(a.tr.splitBlock(5000), 'No run plays at the playhead');
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  assert.equal(a.tr.splitBlock(5000), '');
  assert.equal(a.tr.splitPoint(run.id, 25000).why, '#1 TAPNext++ does not play here');
});

test('paw-o3o6t: the control row acts on the selected piece, else the one at the playhead (split pieces too)', async () => {
  const a = open();
  await a.tr.runsLoad;
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  a.app.player.seek(3000);
  assert.equal(a.tr.piece?.run, run.id, 'nothing selected: the piece playing at the playhead');
  a.tr.splitRun(run.id, 10000);
  const [p1, p2] = a.tr.runRanges;
  assert.ok(p1 && p2 && p1.run !== p2.run, 'two pieces');
  assert.equal(a.tr.piece.id, p1.id);
  a.app.player.seek(15000);
  assert.equal(a.tr.piece.id, p2.id, 'the playhead in the second');
  a.tr.rangeSel = p1.id;
  assert.equal(a.tr.piece.id, p1.id, 'a selected piece wins over the playhead');
  a.tr.rangeSel = '';
  a.app.player.seek(25000);
  assert.equal(a.tr.piece, null, 'no run plays: none (the row says so)');
});

test('paw-o3o6t: the row edits the shot of the piece it acts on (split or trimmed run), and Pair / camera write the piece\'s run', async () => {
  const a = open();
  await a.tr.runsLoad;
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const A = run.id, src = (i, id) => a.tr.shotDerive(i, id)?.source ?? null;
  a.tr.splitRun(A, 6000);
  const [pa, pb] = a.tr.runRanges, B = pb.run;
  // the playhead in shot 2, piece #a (shot 1) selected: the run's record still spans the video, the edit goes to shot 1
  a.app.player.seek(8000); a.tr.rangeSel = pa.id;
  assert.equal(a.tr.sceneOf(a.tr.run(A)), 0);
  assert.ok(a.tr.setSource('fused', A));
  assert.equal(src(0, A), 'fused', 'shot 1 (the piece\'s) got it');
  assert.equal(src(1, A), null, 'shot 2 did not');
  // #a still selected as a run, nothing selected on the strip, #b plays at the playhead: Pair / camera act on #b
  a.tr.rangeSel = ''; a.tr.select(A);
  assert.equal(a.tr.signalRun?.id, B);
  assert.ok(a.tr.setSignalCam({ mode: 'off' }));
  assert.equal(a.tr.shotDerive(1, B)?.cam?.mode, 'off', '#b got the camera');
  assert.equal(a.tr.shotDerive(1, A)?.cam, undefined, '#a did not');
  // a trimmed run (one piece, its end moved in to shot 1): selected with the playhead in shot 3, it edits shot 1
  const b = open();
  await b.tr.runsLoad;
  const { run: r2 } = await b.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const p = b.tr.runRanges[0];
  b.tr.moveRangeEnd(p.id, 1, 5000);
  b.app.player.seek(15000); b.tr.rangeSel = b.tr.runRanges[0].id;
  assert.ok(b.tr.setSource('fused', r2.id));
  assert.equal(b.tr.shotDerive(0, r2.id)?.source, 'fused');
  assert.equal(b.tr.shotDerive(2, r2.id)?.source ?? null, null);
});

// the owner 2026-12-18: "run changes made on a split version of a run apply to more than one": the pieces of a split act like
// separate runs. Every control of the row on one piece, in the shot the cut is in, leaves the other piece as it was; one undo step each
test('Split: a change on one piece leaves the other as it was (the shot the cut is in too); one undo step each', async () => {
  const a = open();
  await a.tr.runsLoad;
  const { run } = await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const A = run.id;
  a.app.player.seek(8000); a.tr.setSmart(1, false);   // shot 2 plays its link's channel, not Smart's fused
  const B = a.tr.splitRun(A, 9140).id, [pa, pb] = a.tr.runRanges;
  const state = (id) => JSON.stringify({ d: [0, 1, 2].map((i) => a.tr.shotDerive(i, id)), src: [0, 1, 2].map((i) => a.tr.shotSource(a.tr.run(id), i)), ch: [0, 1, 2].map((i) => a.tr.channelFor(a.tr.run(id), i)), flips: a.tr.run(id).flips, st: a.tr.flipsOf(a.tr.run(id)), script: a.tr.ghost(id).script });
  const edits = [
    ['source', (X) => a.tr.setSource('sem_c2_head_y', X, 'row')],
    ['Smart stroke', () => a.tr.setSmart(1, true)],
    ['fusion pad', (X) => a.tr.setFuse(1, { pad: { x: 0.5, y: 0.2 } }, { run: X })],
    ['size', (X) => a.tr.setStrokes(1, { range: 'ott', ott: 0.5 }, { id: X })],
    ['where', (X) => a.tr.setStrokes(1, { level: 'knots', dc: 70 }, { id: X })],
    ['measured against', (X) => a.tr.setAgainst('none', X)],
    ['camera', () => a.tr.setSignalCam({ mode: 'off' })],
    ['direction', () => { const f = a.tr.flipTarget; a.tr.flipScene(f.i, f.r); }],
    ['flipped stretch', (X) => a.tr.setRunFlips(X, [[pa.t0 === 0 ? 8200 : 9600, pa.t0 === 0 ? 8800 : 10200]])],
  ];
  const undoable = edits.length;   // F's flip too (Dec 19)
  let aDone = '', bStart = '';
  for (const [p, X, Y, t] of [[pa, A, B, 8000], [pb, B, A, 10000]]) {
    if (X === B) { aDone = state(A); bStart = state(B); }
    for (const [what, edit] of edits) {
      a.tr.rangeSel = p.id; a.app.player.seek(t); a.tr.select(X);
      assert.equal(a.tr.sceneOf(a.tr.run(X)), 1, 'the row edits the shot the cut is in');
      const x0 = state(X), y0 = state(Y), n = a.app.history.entries.length;
      edit(X);
      recompose(a);
      assert.notEqual(state(X), x0, `${what}: the piece changed`);
      assert.equal(state(Y), y0, `${what} on #1${X === A ? 'a' : 'b'}: the other piece is as it was`);
      assert.equal(a.app.history.entries.length, n + 1, `${what}: one undo step`);
    }
  }
  // undo takes back the piece b edits one by one; piece a keeps its own
  a.tr.rangeSel = '';
  for (let k = 0; k < undoable; k++) a.app.undo();
  a.tr.syncShelf(); recompose(a);
  assert.equal(state(B), bStart, 'piece b as it was');
  assert.equal(state(A), aDone, 'piece a keeps its edits');
});

// ---- review round (paw-m477k): Split never changes what plays ----
const MS = [{ at: 0, pos: 0 }, { at: 400, pos: 100 }, { at: 800, pos: 0 }, { at: 1000, pos: 3 }, { at: 1040, pos: 1 }, { at: 1200, pos: 100 }, { at: 1600, pos: 0 },
  { at: 2000, pos: 3 }, { at: 2040, pos: 1 }, { at: 2200, pos: 100 }, { at: 2600, pos: 0 }, { at: 2900, pos: 90 }];
const span = (t0, t1, id, shot, join) => ({ t0, t1, script: MS, kind: 'run', id, shot, ...(join != null ? { join } : {}) });

test('composeLive: a half\'s two pieces in neighboring shots are still cleaned at the shot cut (the join key is not enough)', () => {
  const whole = composeLive([], [span(0, 1000, 'a', 0), span(1000, 3000, 'a', 1)], { ...MICRO }).script;
  assert.ok(!whole.some((p) => p.at === 1040), 'the one run: cleaned at the shot cut (1000)');
  // split at 2000 inside shot 2: a over shots 1-2 up to the cut, b after it
  const halves = composeLive([], [span(0, 1000, 'a', 0, 1), span(1000, 2000, 'a', 1, 1), span(2000, 3000, 'b', 1, 1)], { ...MICRO }).script;
  assert.deepEqual(halves, whole);
  // a cut on a shot cut: the halves meet there as the one run met itself (cleaned)
  assert.deepEqual(composeLive([], [span(0, 1000, 'a', 0, 1), span(1000, 3000, 'b', 1, 1)], { ...MICRO }).script, whole);
});

test('composeLive: a fill over a split run (the overlapping path) keeps the cut as the one run did', () => {
  const fill = { t0: 2450, t1: 2750, script: [{ at: 2450, pos: 50 }, { at: 2600, pos: 60 }, { at: 2749, pos: 50 }], kind: 'fill', name: 'hold' };
  const whole = composeLive([], [span(0, 3000, 'a', 0), fill], { ...MICRO });
  assert.ok(whole.script.some((p) => p.at === 1040), 'the micro move inside the one run stays');
  const halves = composeLive([], [span(0, 1000, 'a', 0, 1), span(1000, 3000, 'b', 0, 1), fill], { ...MICRO });
  assert.deepEqual(halves.script, whole.script);
  assert.deepEqual(halves.spans.filter((s) => s.kind === 'run').map((s) => s.id), ['a', 'b'], 'each half reported as its own piece (an edit bakes per piece)');
});

test('Split: a half spanning a shot cut with a micro move there plays as before', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  // its points with a micro move at the 6000 shot cut (as a hand-made or older run has: the compose here resamples it away)
  const S = [...a.tr.ghost(A).script.filter((p) => p.at < 5700 || p.at > 6300), { at: 5800, pos: 0 }, { at: 6000, pos: 3 }, { at: 6040, pos: 1 }, { at: 6200, pos: 100 }].sort((x, y) => x.at - y.at);
  a.tr.patchRun(A, { points: { at: S.map((p) => p.at), pos: S.map((p) => p.pos) } });
  a.tr.patchGhost(A, { script: S });
  const want = played(a);
  assert.ok(JSON.parse(want).some((p) => p.at === 6000) && !JSON.parse(want).some((p) => p.at === 6040), 'the one run is cleaned at the 6000 cut');
  assert.ok(a.tr.splitRun(A, 15000));
  assert.equal(played(a), want);
});

test('Split inside a baked piece: the side with none of its baked points stays baked (empty), not live again', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  a.tr.bake({ range: { t0: 6000, t1: 13000 } });
  a.app.transact('Delete points', () => { a.app.doc.axes.stroke = a.app.doc.axes.stroke.filter((p) => p.at < 8000 || p.at >= 13000); });
  const want = played(a);
  assert.ok(!JSON.parse(want).some((p) => p.at >= 8000 && p.at < 13000), 'nothing plays 8000-13000');
  const B = a.tr.splitRun(A, 9140)?.id;
  assert.ok(B);
  assert.equal(played(a), want, 'the second half does not play there');
  const at = a.tr.runRanges.find((r) => r.run === B).t0;
  assert.deepEqual(a.app.doc.bakedEmpty, [{ axis: 'stroke', t0: at, t1: 13000 }]);
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(a.app.doc.bakedEmpty || [], [], 'one step: its undo takes it away');
  assert.equal(played(a), want);
  // Unbake after a split = Unbake with no split
  a.tr.unbake({ range: { t0: 6000, t1: 13000 } });
  const whole = played(a);
  a.app.undo();
  a.tr.splitRun(A, 9140);
  a.tr.unbake({ range: { t0: 6000, t1: 13000 } });
  recompose(a);
  assert.equal(played(a), whole);
});

test('Split: the second half is listed where it plays; undo / redo keeps the lists in order; an undone split frees its letter and color', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  const X = (await a.tr.runTrack({ ...TAP, id: 'fake_points', name: 'Fake points' }, { start: 13000, end: 19968 }, { axis: 'auto' }, null, [])).run.id;
  const B = a.tr.splitRun(A, 4000)?.id, at = a.tr.runRanges.find((r) => r.run === B).t0, colB = a.tr.run(B).color;
  assert.deepEqual(a.tr.ghost(B).source.range, { t0: at, t1: 19968 });
  assert.deepEqual(a.tr.ghost(A).source.range, { t0: 0, t1: at });
  assert.deepEqual(a.tr.runs.map((r) => r.id), [A, B, X]);
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(a.tr.ghost(A).source.range, { t0: 0, t1: 19968 }, 'whole again');
  a.app.redo(); a.tr.syncShelf();
  assert.deepEqual(a.tr.runs.map((r) => r.id), [A, B, X], 'the half back beside its first, not at the end');
  assert.deepEqual(a.tr.ghosts.filter((g) => [A, B, X].includes(g.id)).map((g) => g.id), [A, B, X]);
  a.app.undo(); a.tr.syncShelf();
  const C = a.tr.splitRun(A, 4000)?.id;
  assert.equal(a.tr.titleOf(a.tr.run(C)), '#1b TAPNext++', 'the undone half\'s letter is free');
  assert.equal(a.tr.run(C).color, colB, 'and its color');
});

// review round (paw-m477k): a timing fill reads the run that plays its shots and the shots around it. Each half's ghost is
// clipped at the cut, so a reader that takes one half lost the other half's turns (a cut inside the fill shot: 6-9 s with
// no strokes; a cut late in the shot before: the fill's level moved; a cut near its end: the last stroke gone).
for (const cut of [5000, 9140, 12500]) test(`Split at ${cut}: a timing fill over the cutaway between plays what it played`, async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  a.app.transact('cutaway', () => { a.app.doc.shots = a.app.doc.shots.map((s, i) => (i === 1 ? { ...s, cutaway: 'timing' } : s)); });
  const fills = JSON.stringify(a.tr.fills), want = played(a);
  assert.ok(a.tr.fills.some((f) => f.script.length > 10), 'a timing fill plays in shot 2');
  assert.ok(a.tr.splitRun(A, cut));
  assert.equal(JSON.stringify(a.tr.fills), fills, 'the fill is the same');
  assert.equal(played(a), want);
});

test('Split: a carry bridge over a cutaway between two shots of the run reads both halves (it plays what it played)', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  a.app.transact('cutaway', () => {
    a.app.doc.shots = a.app.doc.shots.map((s, i) => (i === 1 ? { ...s, cutaway: 'scene' } : s));
    const r = a.app.doc.runRanges[0];
    a.app.doc.runRanges = [{ ...r, t1: 6000 }, { ...r, id: 'x2', t0: 13000 }];
  });
  const bridges = JSON.stringify(a.tr.bridges), want = played(a);
  assert.ok(a.tr.bridges.some((b) => b.mode === 'carry' && b.script.length > 10), 'a carry bridge over shot 2');
  for (const cut of [5000, 15000]) {
    assert.ok(a.tr.splitRun(A, cut));
    assert.equal(JSON.stringify(a.tr.bridges), bridges, `cut ${cut}: the bridge is the same`);
    assert.equal(played(a), want);
    a.app.undo(); a.tr.syncShelf();
  }
});

test('the piece menu of a real run: it opens (againstFixed reads the run, not its id), Source and Measured against list rows', async () => {
  const a = open();
  await a.tr.runsLoad;
  await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true });
  const S = await server.ssrLoadModule('/src/features/tracking/RunRangeStrip.svelte');
  const r = a.tr.runRanges[0], items = S.rangeItems(a.tr, r, r.t0 + 1000), by = (l) => items.find((i) => i.label === l);
  assert.ok(by('Source').items.length > 0 && !by('Source').disabled, 'Source lists the run\'s rows');
  assert.ok(by('Measured against').items.some((i) => i.label === 'Camera'), 'Measured against lists Camera');
});
