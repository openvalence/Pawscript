// paw-m477k (the owner: "the run selection needs the same polish" as the references rows): one source for the run that plays a
// shot (its ranges, never a stale link), one name everywhere, a color no other run uses, Remove with an Undo tied to its
// document, a run with no script points takes nothing, the lane's Runs submenu, the K key, "every shot" kept.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';
import { colorKey } from '../src/lib/runs.js';
import { playsText, playsShots, runChipTip } from '../src/features/tracking/runs-panel.js';
import { readFileSync } from 'node:fs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, S, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  S = await server.ssrLoadModule('/src/app/settings.svelte.js');
  C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const SHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: 19968, tags: ['handjob'] }];
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260 + (k % 3) * 7, pos: k % 2 ? 85 - (k % 5) : 12 + (k % 4) }));

function open({ shots = SHOTS, ch = CH } = {}) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(shots), ghosts: [], project: { path: 'C:/videos/sel.pawproj' } }, keys: false, commands: C }), tr = T.trackingFor(app);
  tr.openVideo(app.doc.media?.path || null);
  let pts = PTS, raw = true;   // raw false: the sidecar sends no points of its own, its channels still compose some
  tr.job = async (label) => (label === 'track' ? { result: { samples: pts.length ? TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]) : [], points: raw ? pts : [], scenes: shots.map(({ start_ms, end_ms }) => ({ start_ms, end_ms, sign: 1 })), channels: pts.length ? ch : {}, notes: [] } } : { canceled: true });
  const toasts = [];
  app.toast = (m, kind, o) => toasts.push({ m: String(m), o });
  return { app, tr, toasts, points: (p) => (pts = p), raw: (b) => (raw = b) };
}
const played = (a) => JSON.stringify(a.tr.liveOf('stroke')?.script ?? []);
const plays = (a) => a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]);

/** #1 over the whole video, then #2 over shots 2-3 (it takes them: the shot links still name #1 there). */
async function twoRuns() {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  const B = (await a.tr.runTrack(TAP, { start: 6000, end: 19968 }, { axis: 'auto' }, null, [])).run.id;
  return { a, A, B };
}

test('the run in a shot is the one that plays it: shot click, the video trackers, the Shots row, the Inspector\'s run piece', async () => {
  const { a, A, B } = await twoRuns();
  assert.deepEqual(plays(a).map((r) => r[0]), [A, B], '#2 plays shots 2-3');
  assert.equal(a.tr.shotRun(0)?.id, A);
  assert.equal(a.tr.shotRun(2)?.id, B);
  a.tr.select('');
  assert.equal(a.tr.selectSceneRun(2), B, 'a click on shot 3 selects #2, not the stale link\'s #1');
  assert.equal(a.tr.runAtTime(8000)?.id, B, 'the trackers at 8 s are those of the run that plays');
  assert.equal(a.tr.runAtTime(1000)?.id, A);
});

test('one name everywhere: #n and a short tracker word; distinct colors; recolor keeps them apart', async () => {
  const { a, A, B } = await twoRuns();
  assert.equal(a.tr.nameOf(A), '#1 TAPNext++');
  assert.equal(a.tr.nameOf(B), '#2 TAPNext++');
  assert.equal(a.tr.ghost(B).name, '#2 TAPNext++', 'the line\'s name is the same');
  assert.ok(a.toasts.some((t) => t.m.startsWith('#2 TAPNext++')), 'the arrival toast names it the same');
  assert.notEqual(colorKey(a.tr.ghost(A).color), colorKey(a.tr.ghost(B).color));
  const free = a.tr.freeColors(B).map(colorKey);
  assert.ok(!free.includes(colorKey(a.tr.ghost(A).color)), 'another run\'s color is not offered');
  assert.ok(free.includes(colorKey(a.tr.ghost(B).color)), 'its own is');
  a.tr.recolor(B, a.tr.freeColors(B).find((c) => colorKey(c) !== colorKey(a.tr.ghost(B).color)));
  assert.equal(a.tr.run(B).color, a.tr.ghost(B).color, 'the run and its line change together');
});

test('Remove: gone with its ranges, a toast with Undo brings it back as it was (ranges and what plays)', async () => {
  const { a, A, B } = await twoRuns();
  const before = played(a), ranges = plays(a);
  assert.equal(a.tr.removeRun(B), true);
  assert.equal(a.tr.run(B), null);
  assert.ok(!a.tr.runRanges.some((r) => r.run === B));
  const t = a.toasts.at(-1);
  assert.equal(t.m, 'Removed #2 TAPNext++');
  assert.equal(t.o?.action?.label, 'Undo');
  t.o.action.run();
  assert.ok(a.tr.run(B) && a.tr.ghost(B), 'back');
  assert.deepEqual(plays(a), ranges, 'its ranges back');
  a.tr.flipPreview = { run: '-', list: [] }; a.tr.dropPreviews();
  assert.equal(played(a), before, 'it plays as it did');
});

test('a run with no script points takes no shot and says it plays nowhere', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  a.points([]);
  const { run } = await a.tr.runTrack(TAP, { start: 6000, end: 13000 }, { axis: 'auto' }, null, []);
  assert.deepEqual(plays(a).map((r) => r[0]), [A], 'shot 2 keeps #1');
  assert.match(a.toasts.at(-1).m, /plays nowhere/);
  assert.equal(playsText(a.tr.runRanges, run.id, SHOTS[1], { t0: 6000, t1: 13000 }, String, true).text, 'plays nowhere (no script points)');
});

// the part-depth / shaft-source checks: the fake sidecar on a 30 fps clip sends no points of its own, Smart stroke composes 18; the
// re-track did not take the shot (the gate read the sidecar's points, not the composed ones) and the shot kept playing #1
for (const smart of [true, false]) test(`a re-track whose sidecar sent no points but composes some takes the shot (Smart stroke ${smart ? 'on' : 'off'})`, async () => {
  const a = open();
  await a.tr.runsLoad;
  a.app.settings.set('tracking.smartStroke', smart);   // off: the points come from the shot's default signal (fused) alone
  a.raw(false);
  const A = (await a.tr.runTrack(TAP, { start: 6000, end: 13000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  assert.ok(a.tr.run(A).points.at.length, 'composed points');
  assert.deepEqual(plays(a).map((r) => r[0]), [A]);
  const B = (await a.tr.runTrack(TAP, { start: 6000, end: 13000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  assert.ok(a.tr.run(B).points.at.length, 'composed points');
  assert.deepEqual(plays(a).map((r) => r[0]), [B], 'the re-track plays the shot');
  assert.equal(a.tr.shotRun(1)?.id, B);
  assert.equal(a.app.history.entries.at(-1).label, 'Re-track replaces the earlier run');
});

// review of the fix above: what the gate asks must be what #cameraDefaults composes. A shot still held by a living older run
// (it keeps playing elsewhere) gives the re-track no link there, so no camera default: with no
// painted groups to fuse and no points of its own it composes nothing and must not silence the older run there
const CAM = Object.fromEntries(['proj_cam', 'proj'].map((k) => [k, TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)])]));
const HELD = SHOTS.map((s) => ({ ...s, type: 'handheld' }));   // handheld: the default signal is proj_cam
// (call 7 deleted the Keep the earlier run setting: a re-track always replaces its kind)
for (const [first, takes] of [[0, false], [6000, true]]) test(`a re-track with no points of its own over a handheld shot ${takes ? 'takes it when the older run is replaced' : 'plays nowhere where the older run keeps it (partial)'}`, async () => {
  const a = open({ shots: HELD, ch: CAM });
  await a.tr.runsLoad;
  const A = (await a.tr.runTrack(TAP, { start: first, end: 13000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  a.raw(false);
  const B = (await a.tr.runTrack(TAP, { start: 6000, end: 13000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  if (takes) {
    assert.ok(a.tr.run(B).points.at.length, 'the camera default composes it');
    assert.deepEqual(plays(a), [[B, 6000, 13000]]);
    return;
  }
  assert.equal(a.tr.run(B).points.at.length, 0);
  assert.deepEqual(plays(a), [[A, first, 13000]], 'the older run still plays the shot');
  assert.ok(a.toasts.at(-1).m.includes('plays nowhere'), a.toasts.at(-1).m);
});

test('by tracker: every shot a run plays; Use here takes a shot end within a sliver', () => {
  const R = [{ run: 'a', t0: 0, t1: 6000 }, { run: 'b', t0: 6000, t1: 19968 }];
  assert.equal(playsShots(R, 'b', SHOTS), '▶ plays S2–S3');
  assert.equal(playsShots(R, 'a', SHOTS), '▶ plays S1');
  assert.equal(playsShots(R, 'c', SHOTS), 'not playing');
  assert.deepEqual(playsText(R, 'c', SHOTS[0], { t0: 0, t1: 5980 }, String).use, { t0: 0, t1: 6000 }, 'no 20 ms sliver left to #1');
});

test('the lane\'s Runs submenu mirrors the rows; K splits at the playhead (Track tab), grayed with the reason', async () => {
  const { a, A, B } = await twoRuns();
  const items = a.app.laneRunItems('stroke'), runs = items.find((x) => x.label === 'Runs');
  assert.deepEqual(runs.items.map((x) => x.label), ['#1 TAPNext++', '#2 TAPNext++']);
  assert.deepEqual(runs.items[1].items.filter((x) => x.label).map((x) => x.label), ['Show', 'Color', 'Use here', 'Split here', 'Remove']);
  assert.equal(runs.items[0].color, a.tr.ghost(A).color);
  a.app.mode = 'track';
  a.app.player.seek(25000);
  assert.equal(a.app.commands.enabled('track.splitRun'), false);
  assert.equal(a.app.commands.why?.('track.splitRun') ?? a.tr.splitBlock(), 'No run plays at the playhead');
  a.app.player.seek(9000);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(a.tr.splitBlock(), '');
  await a.app.commands.run('track.splitRun');
  assert.equal(a.tr.runs.length, 3, 'K split #2');
  assert.equal(a.tr.nameOf(B), '#2a TAPNext++');
});

test('"every shot" is a setting (kept across reopen, like by shot / by tracker)', () => {
  assert.equal(S.SCHEMA['tracking.runsEvery']?.default, false);
});

// ---- review round (paw-m477k) ----
test('Remove, toast Undo, then Ctrl+Z: its ranges come back only in the states that had them (the step before still undoes)', async () => {
  const { a, A, B } = await twoRuns();
  a.tr.useRun(A, 6000, 19968, 'Use #1 here');
  const s1 = plays(a);
  assert.ok(s1.every((r) => r[0] === A), '#1 plays all of it');
  a.tr.useRun(B, 6000, 13000, 'Use #2 here');
  const s2 = plays(a);
  assert.ok(s2.some((r) => r[0] === B && r[1] === 6000 && r[2] === 13000));
  a.tr.removeRun(B);
  a.toasts.at(-1).o.action.run();
  assert.deepEqual(plays(a), s2, 'back as it was');
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), s1, 'Ctrl+Z undoes "Use #2 here"');
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a).map((r) => r[0]), [A, B], 'and the one before it');
});

test('Split, Remove the second half, toast Undo, Ctrl+Z: the split is undone', async () => {
  const { a, A, B } = await twoRuns();
  const C = a.tr.splitRun(B, 15000)?.id;
  a.tr.removeRun(C);
  a.toasts.at(-1).o.action.run();
  assert.ok(a.tr.runRanges.some((r) => r.run === C));
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a).map((r) => r[0]), [A, B]);
  assert.equal(a.tr.run(C), null, 'the half is gone again');
  assert.equal(a.tr.nameOf(B), '#2 TAPNext++');
});

test('recolor: the run\'s secondary-axis lines take the color too', async () => {
  const { a, B } = await twoRuns();
  a.app.doc.ghosts = [...a.app.doc.ghosts, { id: B + ':roll', axis: 'roll', color: a.tr.run(B).color, script: [{ at: 0, pos: 50 }], source: { kind: 'axes', runId: B } }];
  const c = a.tr.freeColors(B).find((x) => colorKey(x) !== colorKey(a.tr.run(B).color));
  a.tr.recolor(B, c);
  assert.equal(a.app.doc.ghosts.find((g) => g.id === B + ':roll').color, c);
});

test('readers of "the run in this shot" follow ranges, not the shot link: Use as a reference', async () => {
  const { a, B } = await twoRuns();
  assert.equal(a.tr.referenceStretch(15000).run?.id, B, 'shot 3 plays #2 (its link still names #1)');
  const src = ['src/features/timeline/commands-range.js', 'src/features/tracking/TrackingOverlay.svelte'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /sceneLink\(i\)/);
});

test('one-line tooltips of 60 characters or less: the run chip, the range bar, the handle chips are kit Buttons', () => {
  for (const s of ['plays', 'not']) {
    const t = runChipTip('#12b TAPNext++', s, true);
    assert.ok(t.length <= 60 && !t.includes('\n'), t);
  }
  const strip = readFileSync(new URL('../src/features/tracking/RunRangeStrip.svelte', import.meta.url), 'utf8');
  assert.match(strip, /\{@attach tooltip\(bodyTip\(r, f\)\)\}/, 'the bar: its range, how it plays, the double-click (A14: one line each)');
  assert.match(strip, /<Button size="sm" variant="ghost" class="hc [^"]*" data-testid="run-handle-dir"/);
  assert.match(strip, /<Button size="sm" variant="ghost" class="hc [^"]*" data-testid="run-handle-fusion"/);
  assert.doesNotMatch(strip, /class="hc" role="button"/);
});
