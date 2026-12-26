// The owner, Dec 19: "run changes aren't undone, and deleting a run is permanent". Every edit he makes to a run is one undo step:
// Remove (its ranges, links, ghosts, axes ghosts, settings, place in the lists, color), a flip (F), a channel / link pick, a
// source pick with its link, a color. Ctrl+Z / Ctrl+Y and a History jump walk them; a removed run stays recoverable after a save.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';
import { colorKey } from '../src/lib/runs.js';
import { decodeRuns } from '../src/lib/runs-file.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const SHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: 19968, tags: ['handjob'] }];
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260 + (k % 3) * 7, pos: k % 2 ? 85 - (k % 5) : 12 + (k % 4) }));
const PROJ = 'C:/videos/undo.pawproj', RUNS = 'C:/videos/undo.pawruns';

async function twoRuns() {
  const be = M.mockBackend();
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SHOTS), ghosts: [], project: { path: PROJ } }, keys: false, commands: C, backend: be }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: PTS, scenes: SHOTS.map(({ start_ms, end_ms }) => ({ start_ms, end_ms, sign: 1 })), channels: CH, notes: [] } } : { canceled: true });
  const toasts = [];
  app.toast = (m, kind, o) => toasts.push({ m: String(m), o });
  await tr.runsLoad;
  const A = (await tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  const B = (await tr.runTrack(TAP, { start: 6000, end: 19968 }, { axis: 'auto' }, null, [])).run.id;
  return { app, tr, be, toasts, A, B };
}
const played = (a) => JSON.stringify(a.tr.liveOf('stroke')?.script ?? []);
const plays = (a) => a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]);
/** Everything a run is, as the owner sees and saves it: its record, its ghosts (axes ones too, their order), its links. */
const snap = (a, id) => JSON.stringify({ run: a.tr.run(id), ghosts: a.app.doc.ghosts.map((g) => g.id), mine: a.app.doc.ghosts.filter((g) => g.id === id || g.source?.runId === id),
  links: a.tr.links.filter((l) => l.run === id), runs: a.tr.runs.map((r) => r.id), ranges: plays(a), played: played(a) });
const undo = (a) => { const e = a.app.undo(); a.tr.syncShelf(); return e; };
const redo = (a) => { const e = a.app.redo(); a.tr.syncShelf(); return e; };

test('Remove is one undo step: Ctrl+Z brings the run back exactly (ranges, links, ghosts, its axes line, its place, its color), Ctrl+Y removes it again', async () => {
  const a = await twoRuns(), { tr, app, A, B } = a;
  tr.useRun(A, 6000, 13000, 'Use #1 here');
  app.doc.ghosts = [...app.doc.ghosts, { id: A + ':roll', axis: 'roll', color: tr.run(A).color, script: [{ at: 0, pos: 50 }], source: { kind: 'axes', runId: A } }];
  tr.links = [...tr.links, { t0: 0, t1: 6000, run: A, channel: 'primary' }].sort((x, y) => x.t0 - y.t0);
  const was = snap(a, A), n = app.history.index;
  assert.ok(tr.removeRun(A));
  assert.equal(app.history.index, n + 1, 'one step');
  assert.equal(app.history.undoLabel, `Remove ${'#1 TAPNext++'}`);
  assert.equal(tr.run(A), null); assert.equal(tr.ghost(A), null);
  assert.ok(!app.doc.ghosts.some((g) => g.source?.runId === A), 'its axes line goes with it');
  assert.ok(!tr.links.some((l) => l.run === A), 'its links too');
  assert.ok(!plays(a).some((r) => r[0] === A), 'and its ranges');
  assert.ok(!tr.freeColors(B).every((c) => colorKey(c) !== colorKey(JSON.parse(was).run.color)), 'its color is free while it is removed');
  assert.equal(undo(a)?.label, 'Remove #1 TAPNext++');
  assert.equal(snap(a, A), was, 'Ctrl+Z: as it was');
  redo(a);
  assert.equal(tr.run(A), null, 'Ctrl+Y: removed again');
  app.history.goto(n); tr.syncShelf();
  assert.equal(snap(a, A), was, 'a History jump back over it: as it was');
});

test('Remove, save, Ctrl+Z: the run is back and the next save writes it again (the .pawruns never loses what the history can reach)', async () => {
  const a = await twoRuns(), { tr, app, be, B } = a;
  await app.blocksSaved(PROJ);
  assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((r) => r.id).sort(), ['run1', 'run2']);
  const was = snap(a, B), frames = tr.run(B).frames;
  tr.removeRun(B);
  await app.blocksSaved(PROJ);   // the .pawproj written without it: the runs file drops it
  assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((r) => r.id), ['run1']);
  undo(a);
  assert.equal(snap(a, B), was, 'back from memory, frames and all');
  assert.equal(tr.run(B).frames, frames, 'its tracked frames');
  assert.ok(tr.runsDirty, 'the runs changed: the next autosave writes them');
  await app.blocksSaved(PROJ);
  assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((r) => r.id).sort(), ['run1', 'run2'], 'the next save writes it again');
});

test('the toast\'s Undo is Ctrl+Z (only while its step is the top one)', async () => {
  const a = await twoRuns(), { tr, app, B } = a;
  const was = snap(a, B);
  tr.removeRun(B);
  const t = a.toasts.at(-1);
  assert.equal(t.m, 'Removed #2 TAPNext++');
  t.o.action.run();
  assert.equal(snap(a, B), was);
  assert.ok(app.history.canRedo, 'a redo removes it again');
  tr.removeRun(B);
  tr.useRun(a.A, 6000, 13000, 'Use #1 here');
  const n = app.history.index;
  a.toasts.at(-1).o.action.run();
  assert.equal(app.history.index, n, 'a later step on top: the old toast does nothing');
});

test('F (a flip) is an undo step: Ctrl+Z puts the direction and the points back, Ctrl+Y flips again', async () => {
  const a = await twoRuns(), { tr, app, B } = a;
  const r = tr.run(B), s0 = played(a), was = snap(a, B), n = app.history.index;
  tr.flipScene(1, r);   // shot 2: where it plays
  assert.equal(app.history.index, n + 1);
  assert.deepEqual(tr.run(B).flips, [1]);
  const s1 = played(a);
  assert.notEqual(s1, s0, 'the script flips');
  undo(a);
  assert.deepEqual(tr.run(B).flips, []);
  assert.equal(played(a), s0);
  assert.equal(snap(a, B), was);
  redo(a);
  assert.deepEqual(tr.run(B).flips, [1]);
  assert.equal(played(a), s1);
});

test('a channel pick (What it plays, the API\'s linkScene) is one undo step: its links and the composed points back', async () => {
  const a = await twoRuns(), { tr, app, B } = a;
  const r = tr.run(B), ch = Object.keys(r.channels).find((c) => c !== 'primary' && c.endsWith('_proj')), was = snap(a, B), s0 = played(a), n = app.history.index;
  assert.ok(tr.linkScene(2, B, ch));
  assert.equal(app.history.index, n + 1);
  assert.equal(tr.channelFor(tr.run(B), 2), ch);
  const s1 = played(a);
  undo(a);
  assert.equal(snap(a, B), was);
  assert.equal(played(a), s0);
  redo(a);
  assert.equal(tr.channelFor(tr.run(B), 2), ch);
  assert.equal(played(a), s1);
  // the shot menu's own step around it: still one
  app.transact('Shot plays #2', () => tr.linkScene(1, B, ch));
  assert.equal(app.history.undoLabel, 'Shot plays #2');
  assert.equal(app.history.index, n + 2);
});

test('a source pick and the link it makes are one undo step', async () => {
  const a = await twoRuns(), { tr, app, B } = a;
  tr.select(B); app.player.seek(15000);
  const links0 = JSON.stringify(tr.links), shots0 = app.doc.shots, n = app.history.index;
  assert.ok(tr.setSource('sem_c2_head_y', B, 'row'));
  assert.equal(app.history.index, n + 1, 'one step');
  assert.notEqual(JSON.stringify(tr.links), links0, 'the shot is linked to the run');
  undo(a);
  assert.equal(JSON.stringify(tr.links), links0, 'Ctrl+Z: the link back too');
  assert.equal(app.doc.shots, shots0);
});

test('a color is an undo step (its axes lines too)', async () => {
  const a = await twoRuns(), { tr, app, B } = a;
  app.doc.ghosts = [...app.doc.ghosts, { id: B + ':roll', axis: 'roll', color: tr.run(B).color, script: [{ at: 0, pos: 50 }], source: { kind: 'axes', runId: B } }];
  const c0 = tr.run(B).color, c = tr.freeColors(B).find((x) => colorKey(x) !== colorKey(c0));
  tr.recolor(B, c);
  assert.match(app.history.undoLabel, /^Color of #2/);
  undo(a);
  assert.equal(tr.run(B).color, c0);
  assert.equal(tr.ghost(B).color, c0);
  assert.equal(app.doc.ghosts.find((g) => g.id === B + ':roll').color, c0);
  redo(a);
  assert.equal(tr.ghost(B).color, c);
});

test('edits and a Remove walked together: a History jump back over flip + Remove + flip, and forward again', async () => {
  const a = await twoRuns(), { tr, app, A, B } = a;
  const n = app.history.index, s0 = played(a), wasA = snap(a, A);
  tr.flipScene(0, tr.run(A));
  tr.removeRun(B);
  tr.flipScene(1, tr.run(A));
  const s3 = played(a), top = app.history.index;
  app.history.goto(n); tr.syncShelf();
  assert.equal(played(a), s0);
  assert.equal(snap(a, A), wasA);
  assert.ok(tr.run(B), 'the removed run is back');
  app.history.goto(top); tr.syncShelf();
  assert.equal(played(a), s3);
  assert.equal(tr.run(B), null);
  assert.deepEqual(tr.run(A).flips, [0, 1]);
});

// ---- the independent review of Dec 22 ----
test('Remove of a run a re-track replaced (undone since, and it plays nowhere): Ctrl+Z still brings it back', async () => {
  const a = await twoRuns(), { tr, app, A } = a;
  const C2 = (await tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;   // replaces both
  assert.equal(tr.run(A), null, 'replaced: shelved');
  undo(a);
  assert.ok(tr.run(A), 'the re-track undone: back');
  app.transact('Clear ranges', () => { app.doc.runRanges = app.doc.runRanges.filter((r) => r.run !== A && r.run !== C2); }); tr.syncShelf();
  assert.ok(tr.run(A), 'it plays nowhere, nor does its replacer: still listed');
  const was = snap(a, A);
  tr.removeRun(A);
  assert.equal(tr.run(A), null);
  undo(a);
  assert.ok(tr.run(A), 'Ctrl+Z brings it back');
  assert.equal(snap(a, A), was);
});

test('Remove while the project\'s runs are still being read, Ctrl+Z after they landed: the run is back whole, its frames too, and the next save keeps them', async () => {
  const a = await twoRuns(), { app, be, A, B } = a;
  await app.blocksSaved(PROJ);
  let go; const gate = new Promise((r) => { go = r; }), read = be.readBytes.bind(be);
  be.readBytes = async (...x) => { await gate; return read(...x); };
  const app2 = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SHOTS), ghosts: app.doc.ghosts, runRanges: app.doc.runRanges, project: { path: PROJ } }, keys: false, commands: C, backend: be }), tr = T.trackingFor(app2);
  app2.toast = () => {};
  app2.loadBlocks({});
  tr.openVideo(app2.doc.media?.path || null);
  assert.ok(tr.ghost(B)); assert.ok(!tr.run(B)?.frames?.t?.length, 'not read yet');
  assert.ok(tr.removeRun(B));
  go(); await tr.runsLoad;
  assert.equal(tr.run(B), null, 'removed: what the read brings stays out');
  assert.ok(tr.run(A).frames.t.length || tr.run(A).samples.t.length);
  app2.undo(); tr.syncShelf();
  assert.equal(tr.run(B)?.samples?.t?.length, a.tr.run(B).samples.t.length, 'the record the file has, not one rebuilt from its line');
  assert.ok(!tr.run(B).restored);
  await app2.blocksSaved(PROJ);
  const kept = decodeRuns(be.files.get(RUNS)).find((r) => r.id === B);
  assert.equal(kept?.samples?.t?.length, a.tr.run(B).samples.t.length, 'and the save has it');
});

test('a History jump back over a split and a pick on both halves, then the split alone again: no half plays the undone pick', async () => {
  const a = await twoRuns(), { tr, app, A } = a;
  tr.useRun(A, 0, 19968, 'Use #1');
  const n = app.history.index, half = tr.splitRun(A, 6500).id, afterSplit = JSON.stringify([A, half].map((id) => tr.links.filter((l) => l.run === id)));
  const ch = Object.keys(tr.run(A).channels).find((c) => c !== 'primary' && c.endsWith('_proj'));
  app.transact('Both halves', () => { tr.linkScene(0, A, ch); tr.linkScene(2, half, ch); });
  app.history.goto(n); tr.syncShelf();
  redo(a);
  assert.equal(JSON.stringify([A, half].map((id) => tr.links.filter((l) => l.run === id))), afterSplit, 'the split as it was');
  assert.notEqual(tr.channelFor(tr.run(half), 2), ch, 'the pick on the half is a step further');
  redo(a);
  assert.equal(tr.channelFor(tr.run(half), 2), ch, 'and there it is');
  assert.equal(tr.channelFor(tr.run(A), 0), ch);
});

test('a removed run is let go once no undo step can bring it back', async () => {
  const v8 = await import('node:v8'), vm = await import('node:vm');
  v8.setFlagsFromString('--expose_gc'); const gc = vm.runInNewContext('gc');
  const a = await twoRuns(), { tr, app, A, B } = a;
  await app.blocksSaved(PROJ);
  const ref = (() => { const r = new WeakRef(tr.run(B).channels); tr.removeRun(B); return r; })();
  await app.blocksSaved(PROJ);
  a.toasts.length = 0;
  const free = async () => { for (let i = 0; i < 5; i++) { await new Promise((r) => setTimeout(r, 20)); gc(); } return !ref.deref(); };
  assert.equal(await free(), false, 'held while Ctrl+Z reaches it');
  app.history.reset();   // Edit > Clear undo history
  tr.flipScene(0, tr.run(A));
  await app.blocksSaved(PROJ);
  assert.equal(await free(), true, 'the history forgot it: gone from memory');
  assert.equal(tr.run(B), null); assert.equal(tr.ghost(B), null);
  undo(a);
  assert.deepEqual(tr.run(A).flips, [], 'the edits the history still reaches work');
});

test('a link moved from one run to another, then that run removed: a History jump back over both and forward again, Ctrl+Z on the Remove alone: the links as they were', async () => {
  const a = await twoRuns(), { tr, app, A, B } = a;
  tr.links = [{ t0: 13000, t1: 19968, run: A, channel: 'primary' }];
  const n = app.history.index, ch = Object.keys(tr.run(B).channels).find((c) => c !== 'primary' && c.endsWith('_proj'));
  assert.ok(tr.linkScene(2, B, ch));
  const was = JSON.stringify(tr.links), run = snap(a, A), top = n + 2;
  assert.ok(!tr.links.some((l) => l.run === A), 'the shot has one link, B\'s now');
  tr.removeRun(A);
  app.history.goto(n); tr.syncShelf();
  assert.deepEqual(tr.links.map((l) => l.run), [A]);
  app.history.goto(top); tr.syncShelf();
  undo(a);
  assert.equal(JSON.stringify(tr.links), was, 'the run comes back without the link it no longer had');
  assert.equal(snap(a, A), run);
});

test('any walk through a history of run edits lands on what each step had (flips, picks, colors, Use here, splits, Removes; Ctrl+Z, Ctrl+Y, jumps, a new step after an undo)', async () => {
  for (const seed of [3, 17, 91]) {
    let x = seed; const rnd = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    const a = await twoRuns(), { tr, app } = a, at = [];
    const state = () => JSON.stringify({ runs: tr.runs.map((r) => [r.id, r.color, r.flips]).sort(), ghosts: app.doc.ghosts.map((g) => [g.id, g.color, g.script.length]).sort(),
      links: tr.links.map((l) => [l.t0, l.run, l.channel].join()).sort(), ranges: plays(a), played: played(a) });
    const mark = () => { at.length = app.history.index; at[app.history.index] = state(); };
    mark();
    for (let k = 0; k < 40; k++) {
      const n = app.history.index, runs = tr.runs, r = runs[rnd(runs.length)], op = rnd(9), i = rnd(3);
      if (op < 6 && (!r || (op === 4 && runs.length > 5) || (op === 5 && runs.length < 2))) continue;
      if (op === 0) tr.flipScene(i, r);
      else if (op === 1) tr.linkScene(i, r.id, Object.keys(r.channels).filter((c) => c.endsWith('_proj'))[rnd(2)]);
      else if (op === 2) tr.recolor(r.id, tr.freeColors(r.id)[rnd(3)]);
      else if (op === 3) tr.useRun(r.id, SHOTS[i].start_ms, SHOTS[i].end_ms, 'Use');
      else if (op === 4) tr.splitRun(r.id, 1000 + rnd(18000));
      else if (op === 5) tr.removeRun(r.id);
      else if (op === 6) undo(a);
      else if (op === 7) redo(a);
      else { app.history.goto(rnd(app.history.entries.length + 1)); tr.syncShelf(); }
      const now = app.history.index;
      if (op < 6) { if (now !== n) mark(); } else assert.equal(state(), at[now], `seed ${seed}, op ${k}: step ${now} (${app.history.undoLabel})`);
    }
    app.history.goto(0); tr.syncShelf(); assert.equal(state(), at[0], `seed ${seed}: the start`);
    for (let k = 1; k < at.length; k++) { redo(a); assert.equal(state(), at[k], `seed ${seed}: forward to ${k} (${app.history.undoLabel})`); }
  }
});

test('a Push in over a run follows its motion whichever lane is active: a lane added or picked never changes what the stroke plays', async () => {
  const { app } = await twoRuns(), FX = await server.ssrLoadModule('/src/features/timeline/commands-fx.js');
  app.doc.fx = [{ id: 'i', kind: 'insertion', t0: 7000, t1: 9000, params: {} }];
  const follows = () => !!FX.trackedOf(app).list.find((e) => e.id === 'i').follow;
  assert.ok(follows());
  app.transact('Add surge axis', () => app.edit('Add surge axis', 'surge', []));
  app.setActiveAxis?.('surge'); app.doc.activeAxis = 'surge';
  app.doc.fx = [...app.doc.fx];   // worked out again
  assert.ok(follows());
});
