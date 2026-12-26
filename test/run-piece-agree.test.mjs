// The run controls and the selection disagreed: shot 11 selected in the Scenes
// lane, the playhead two frames before its cut (in shot 10): the row's fusion pad wrote shot 10's run while Adjust, the Inspector
// and the next Size / Where clicks acted on shot 11. One rule now: with no piece selected the controls read the playhead held
// inside the selected shot, so the run strip's outline, the row, Adjust and the flip name the same shot and run. Also the run's
// own scene index in the flip words ("Flipped shot 1 of #18" on shot 11), and a source pick logging a channel override that was
// only the shot's link to the run ("from primary to primary").
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';
import { readFileSync } from 'node:fs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  S = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const SHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: 19968, tags: ['handjob'] }];
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260, pos: k % 2 ? 85 : 12 }));

// a run tracked over shots 2 and 3 as ONE run scene, the first shot played by another run: two pieces meeting at the cut at 6 s
async function open() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SHOTS), ghosts: [], project: { path: 'C:/videos/agree.pawproj' } }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  let scenes = SHOTS.map(({ start_ms, end_ms }) => ({ start_ms, end_ms, sign: 1 }));
  tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: PTS, scenes, channels: CH, notes: [] } } : { canceled: true });
  const toasts = [], notes = [];
  app.toast = (m) => toasts.push(String(m));
  const note0 = app.usage?.note?.bind(app.usage);
  if (app.usage) app.usage.note = (k, d) => { notes.push([k, d]); return note0?.(k, d); };
  await tr.runsLoad;
  const A = (await tr.runTrack(TAP, { start: 0, end: 6000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  scenes = [{ start_ms: 6000, end_ms: 19968, sign: 1 }];
  const B = (await tr.runTrack(TAP, { start: 6000, end: 19968 }, { axis: 'auto' }, null, [])).run.id;
  tr.useRun(A, 0, 6000); tr.useRun(B, 6000, 19968);
  return { app, tr, A, B, toasts, notes, tl: S.tlFor(app) };
}

test('shot 2 selected, the playhead just before its cut: the row, Adjust, the outline and the flip all act on shot 2', async () => {
  const a = await open();
  a.tl.shots = [1]; a.tl.scene = 1;
  a.app.player.seek(5950);   // in shot 1, two frames before the cut
  assert.equal(a.tr.currentScene, 1);
  assert.equal(a.tr.piece?.run, a.B, "the piece is the one playing in the selected shot, not shot 1's");
  assert.equal(a.tr.sceneOf(a.tr.run(a.tr.piece.run)), 1, 'the row edits shot 2');
  assert.equal(a.tr.editScene, 1, 'Adjust edits shot 2');
  assert.equal(a.tr.signalRun?.id, a.B);
  assert.equal(a.tr.flipTarget?.r.id, a.B, 'the flip button flips the run in shot 2');
  assert.equal(a.tr.deriveRun(1)?.id, a.B);
  // the row's fusion pad: tr.setFuse(pickScene, ..., {run: pickRun.id}) as TrackingLane writes it
  a.tr.setFuse(a.tr.sceneOf(a.tr.run(a.tr.piece.run)), { pad: { x: 0.5, y: 0 } }, { run: a.tr.piece.run, label: 'Fusion: pad' });
  assert.equal(a.tr.shotDerive(1, a.B)?.fuse?.pad?.x, 0.5, "shot 2's run got the pad");
  assert.equal(a.tr.shotDerive(0, a.A)?.fuse, undefined, "shot 1's run did not");
  // nothing selected: the playhead decides again
  a.tl.shots = []; a.tl.scene = -1;
  assert.equal(a.tr.piece?.run, a.A);
  assert.equal(a.tr.editScene, 0);
});

test("the flip words name the document's shots, not the run's own scene index", async () => {
  const a = await open();
  a.app.player.seek(8000);
  a.tr.flipScene(0, a.tr.run(a.B));
  assert.match(a.toasts.at(-1), /^Flipped shots 2 to 3 of #2 /, a.toasts.at(-1));
  assert.equal(a.tr.runShotText(a.tr.run(a.A), 0), 'shot 1');
});

test("a source pick links the shot to its run without logging a channel override (the fix log's 'from primary to primary')", async () => {
  const a = await open();
  a.app.player.seek(8000);
  assert.ok(a.tr.linkScene(1, a.A, 'primary'), "shot 2 linked to the other run (as a re-track leaves it)");
  a.notes.length = 0;
  assert.ok(a.tr.setSource('primary', a.B, 'row'));
  assert.equal(a.tr.sceneLink(1)?.runId, a.B, 'linked');
  assert.deepEqual(a.notes.filter(([k]) => k === 'tracking:setChannel'), [], 'no channel override logged');
  assert.ok(a.tr.linkScene(1, a.B, 'primary'));
  assert.equal(a.notes.filter(([k]) => k === 'tracking:setChannel').length, 1, 'a channel pick (the API) still logs');
});

test("an anchor's toast reads the source of the run playing at its frame, not the selected piece's", async () => {
  const a = await open();
  a.tr.useRun(a.A, 6000, 8000);   // shot 2: A over 6-8 s, B after
  a.tr.setDerive(1, { source: 'primary' }, { run: a.A });
  a.tr.setDerive(1, { source: 'fused' }, { run: a.B });
  a.tr.rangeSel = a.tr.runRanges.find((x) => x.run === a.B && x.t0 >= 6000).id;
  a.tr.anchorAt(0, 7000);
  assert.doesNotMatch(a.toasts.at(-1), /already fits|no data/, `Fused has no say here: ${a.toasts.at(-1)}`);
});

test("the fusion pad's ring shows the pad's own run (pickRun), not the range under the playhead", () => {
  const lane = readFileSync(new URL('../src/features/tracking/TrackingLane.svelte', import.meta.url), 'utf8');
  assert.match(lane, /const padAuto = \$derived\(padOn \? tr\.fuseInfo\(pickScene, pickRun\)\?\.auto/);
});
