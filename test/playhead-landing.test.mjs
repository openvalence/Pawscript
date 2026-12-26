// The playhead while a seek is still landing. player.timeMs is the frame ON SCREEN: after a click, a step or a jump it stays the old
// frame's until the new picture is presented (tens of ms; far longer on a big file, a long GOP or a network share). A command given
// meanwhile acted at the OLD place: a step then K cut a frame early, a click then Shift+Q put the modifier where the playhead had
// been. So: every command here is run with the seek held back, on the real app store, commands and video Player.
// The last test is the guard: a new read of player.timeMs outside the ones listed has to say which of the two it means.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fakeVideo, settle, wait } from './player-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, A, V, L, S, commands;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const load = (p) => server.ssrLoadModule(p), doc = globalThis.document;
  delete globalThis.document;   // the harness's stand-in is for the Player only: the kit takes a document for a browser as it loads
  A = await load('/src/app/app.svelte.js'); V = await load('/src/features/video/player.svelte.js'); L = await load('/src/lib/lane.js'); S = await load('/src/features/timeline/selection.js');
  const { coreFor } = await load('/src/app/core-commands.js');
  commands = [(await load('/src/features/timeline/commands.js')).default, (await load('/src/features/lanes/commands.js')).default, (await load('/src/features/video/commands.js')).default, coreFor(['lanes'])];
  globalThis.document = doc;
});
after(() => server?.close());

const FM = 1000 / 30, T = (k) => Math.round(k * FM);
/** The app on a 60 s, 30 fps clip with cuts at 10, 20, 30, 40 s, resting on 30 s. land(): the seek under way arrives. */
async function open() {
  const app = A.createApp({ commands, PlayerClass: V.Player, backend: {} }), { el, on } = fakeVideo(), p = app.player;
  p.attach(el);
  const cut = [0, 10000, 20000, 30000, 40000, 60000];
  app.load({ media: { path: 'C:/v/a.mp4', name: 'a.mp4', url: 'http://fake/a.mp4', fps: 30, durationMs: 60000 }, activeAxis: 'stroke',
    axes: { stroke: Array.from({ length: 100 }, (_, k) => ({ at: k * 600, pos: k % 2 ? 90 : 10 })) }, shots: cut.slice(1).map((t, k) => ({ start_ms: cut[k], end_ms: t })) });
  await settle(); on.loadedmetadata();
  const land = async () => { for (let k = 0; k < 6 && p.seeking; k++) { on.seeked(); await wait(130); } };
  p.seek(30000); await land();
  assert.equal(p.timeMs, 30000);
  const run = (id, a) => app.commands.run(id, a);
  return { app, p, el, on, land, run };
}

test('the playhead is where the seek goes; the picture stays the frame on screen', async () => {
  const { p, land } = await open();
  p.seek(12000);
  assert.equal(p.timeMs, 30000, 'the picture: still the old frame');
  assert.equal(p.shownMs, 30000);
  assert.equal(p.playheadMs, 12000, 'points');
  assert.equal(L.playheadFrameStart(p), 12000, 'structure');
  assert.equal(L.headMs(p), 12000, 'the line');
  p.seek(45010, { exact: true });   // a click on empty timeline: between frames
  assert.equal(p.playheadMs, 45010);
  assert.equal(L.playheadFrameStart(p), T(1350));
  await land();
  assert.deepEqual([p.timeMs, L.playheadFrameStart(p), p.playheadMs], [T(1350), T(1350), 45010], 'landed: the same places');
  p.step(1); p.step(1);
  assert.equal(L.playheadFrameStart(p), T(1352), 'two steps, neither shown yet');
  await land();
  assert.equal(p.timeMs, T(1352));
  p.scrub(12010);   // a hover / drag scrub (no decoder here: its picture is a seek)
  assert.deepEqual([p.timeMs, p.playheadMs, L.playheadFrameStart(p)], [T(1352), 12010, 12000]);
  p.scrubEnd(); await land();
  assert.equal(p.landing, null);
  assert.equal(p.timeMs, 12000);
});

test('what Track takes with nothing selected: the shot clicked, not the one still on screen', async () => {
  const { app, p } = await open();
  p.seek(12000);
  assert.deepEqual([S.trackSpan(app).t0, S.trackSpan(app).t1], [10000, 20000]);
});

test('add, cut, mark, point keys right after a click act there, not where the playhead was', async () => {
  const at = {
    'timeline.shot.split': (app) => app.doc.shots.map((s) => s.start_ms).find((t) => t % 10000),
    'range.in': (app) => app.doc.range?.t0,
    'range.out': (app) => app.doc.range?.t1,
    'timeline.add.spurt': (app) => app.doc.marks.at(-1)?.t0,
    'lanes.point5': (app) => [...app.doc.selection.ats][0],
  };
  for (const [id, read] of Object.entries(at)) {
    const { app, p, run } = await open();
    if (!app.commands.list().some((c) => c.id === id)) assert.fail(`no command ${id}`);
    p.seek(12500);
    run(id);
    assert.equal(read(app), 12500, id);
  }
});

test('a step then K cuts on the frame stepped to', async () => {
  const { app, p, run } = await open();
  p.seek(35000);
  run('player.stepFwd'); run('timeline.shot.split');
  assert.ok(app.doc.shots.some((s) => s.start_ms === T(1051)), JSON.stringify(app.doc.shots.map((s) => s.start_ms)));
});

test('jumps chain from where the last one goes', async () => {
  const { p, run, land } = await open();
  const goes = () => L.playheadFrameStart(p);
  p.seek(12000); run('timeline.cut.next'); assert.equal(goes(), 20000, 'the next cut after the click');
  run('timeline.cut.next'); assert.equal(goes(), 30000, 'pressed again: the one after');
  run('timeline.cut.prev'); assert.equal(goes(), 20000);
  run('video.fwd5s'); run('video.fwd5s'); assert.equal(goes(), 30000, '5 s twice');
  run('player.back'); run('player.back'); assert.equal(goes(), 28000, '1 s back twice');
  await land();
  assert.equal(p.timeMs, 28000);
});

test('play, the shuttle and the preroll start from the place asked for', async () => {
  const { p, el, land } = await open();
  p.setLoop({ t0: 10000, t1: 15000 });
  p.seek(12000); p.play();
  assert.equal(L.playheadFrameStart(p), 12000, 'inside the loop: no jump to its start');
  el.pause(); await wait(5); await land(); p.setLoop(null);
  p.seek(59999); await land();
  p.seek(12000); p.play();
  assert.equal(L.playheadFrameStart(p), 12000, 'from the end: a click then Space does not start over');
  p.step(1);
  await land();
  assert.equal(p.timeMs, T(361), 'and a step while that lands is from there');
  p.seek(20000); p.playAround(1000, 1000);
  assert.equal(L.playheadFrameStart(p), 19000);
});

test('playing: a loop going round does not move the playhead of a command before its picture does', async () => {
  const { p, el, on } = await open();
  p.setLoop({ t0: 29000, t1: 30100 });
  p.play();
  Object.assign(document, { hidden: true }); el._t = 30.09; on.timeupdate();   // the wrap: a seek to 29 s goes out
  assert.equal(p.pendingMs > 0, true, 'wrapping');
  assert.equal(L.playheadFrameStart(p), p.timeMs);
});

// ---- the guard ----
// Reads of player.timeMs that mean THE PICTURE (what is drawn over it, decoded from it, or runs with it), or a log. Everything else
// means the playhead: playheadFrameStart(player) (lib/lane.js: cuts, spans, jumps, "the shot here", the drawn lines) or
// player.playheadMs (points). A new read fails here: use one of those two, or add it below when it is about the frame on screen.
const PICTURE = {
  'app/FallbackLane.svelte': [2, 'the plain player of a page without the video feature: its seeks move timeMs at once'],
  'app/VideoArea.svelte': [1, 'the same'],
  'app/app.svelte.js': [3, 'the usage log (a seek, play / pause) and the view following while it plays'],
  'app/core-commands.js': [1, 'the plain player: no playheadMs'],
  'app/project.svelte.js': [1, 'the plain player: no displayMs'],
  'features/hydra/FinderOverlay.svelte': [1, 'drawn on the picture'],
  'features/hydra/frame-reader.svelte.js': [3, 'asks the tracker about the frame on screen, for the two views drawn on it'],
  'features/lanes/LaneView.svelte': [1, 'redraws with each frame shown'],
  'features/lanes/cmdlogic.js': [2, 'playheadMs itself: playing, and the plain player'],
  'features/machine/clock.js': [2, 'the simulated machine shows the picture\'s moment'],
  'features/onboard/tour/tour.svelte.js': [1, 'the frame to paint is the one on screen'],
  'features/playback/playback.svelte.js': [3, 'the device follows what plays'],
  'features/timeline/CanvasLane.svelte': [2, 'redraws with each frame shown'],
  'features/tracking/GroupsOverlay.svelte': [4, 'Groups paints on the frame on screen'],
  'features/tracking/ProjectCards.svelte': [1, 'the eyedropper reads the picture'],
  'features/tracking/TrackingOverlay.svelte': [5, 'drawn on the picture, and the handles on it'],
  'features/tracking/groups.svelte.js': [15, 'Groups paints on, decodes and lists the frame on screen (opening it, Paint here and the painted frame jumps: the playhead)'],
  'features/tracking/run-pickers.js': [1, 'the line in a menu row\'s small drawing'],
  'features/video/Transport.svelte': [1, 'example times in the format menu'],
  'features/video/VideoPane.svelte': [2, 'the overlays: drawn on the picture'],
  'features/video/transport.js': [1, 'a parameter: Transport passes the playhead'],
  'lib/edit/variation.js': [1, 'a jitter amount, not a player'],
  'lib/lane.js': [2, 'headMs and playheadFrameStart themselves'],
};
test('player.timeMs is read only where the frame on screen is meant', () => {
  const found = {}, walk = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  for (const f of walk('src')) {
    if (!/\.(js|svelte)$/.test(f) || /player\.svelte\.js$/.test(f)) continue;
    const n = readFileSync(root + f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n').match(/\b(player|p|pl|P\(app\))\??\.timeMs\b/g)?.length;
    if (n) found[f.slice(4)] = n;
  }
  const want = Object.fromEntries(Object.entries(PICTURE).map(([f, [n]]) => [f, n]));
  assert.deepEqual(found, want, 'a new read of player.timeMs: use playheadFrameStart(player) / player.playheadMs, or list it when the frame on screen is meant');
});
