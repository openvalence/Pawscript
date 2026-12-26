// Closing a tab or the window while a track runs asks one question: keep what is tracked so far (it lands and is written before the
// document goes), drop it, or stay. Before, the close threw the track away without a word.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, A, P, PC, TB, TK, KB, W;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, A, P, PC, TB, TK, KB, W] = await Promise.all(['/dev/mock-app.js', '/src/app/app.svelte.js', '/src/app/project.svelte.js', '/src/app/project-commands.js', '/src/features/timeline/boot.js',
    '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/boot.js', '/src/app/writing.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const V = 'C:/clips/a.mp4', PR = 'C:/clips/a.pawproj', wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A project open with a track running. answer: what he picks; the sidecar gives the first 2.5 s when it is asked to keep. */
async function tracking(answer, ...stages) {
  const asked = [], stops = [], shell = [];
  let end = null;
  const result = () => { const t = Array.from({ length: 25 }, (_, k) => k * 100); return { samples: t.map((x) => [x, 0.5]), points: t.map((x, k) => ({ at: x, pos: k % 2 ? 90 : 10 })), events: [], channels: {}, confidence: t.map((x) => [x, 0.9]), scenes: [{ start_ms: 0, end_ms: 2500, sign: 1 }], notes: [], partial: true }; };
  const be = { ...M.mockBackend(), isTauri: false,
    sidecar: (req, o) => (req.cmd === 'track' ? new Promise((res) => { end = res; for (const stage of ['scenes', ...(stages.length ? stages : ['tracking'])]) o?.onEvent?.({ type: 'progress', done: 5, total: 60, stage }); }) : Promise.resolve({ result: null, error: null, canceled: true })),
    keepSidecar: async () => { stops.push('keep'); setTimeout(() => end({ result: result(), error: null, canceled: false }), 30); return true; },
    cancelSidecar: async () => { stops.push('cancel'); end?.({ result: null, error: null, canceled: true }); },
    windowCloseNow: async () => { shell.push('closed'); }, closeCancel: async () => { shell.push('let go'); } };
  be.files.set(V, 'video');
  be.files.set(PR, JSON.stringify({ format: 'pawproj', version: 5, media: { path: V, name: 'a.mp4', durationMs: 6000, fps: 30, width: 640, height: 360 }, axes: {}, shots: [{ start_ms: 0, end_ms: 6000 }] }));
  const mk = (opts) => {
    const app = A.createApp({ backend: be, storage: null, ...opts });
    app.toast = () => {};
    app.choose = async (q) => { asked.push(q); return typeof answer === 'function' ? answer(q) : answer; };
    app.commands.register(PC.default, 'project');
    KB.default(app); app.project = P.createProject(app); TB.default(app);
    return app;
  };
  const first = mk({});
  first.tabs.make = () => mk({ settings: first.settings, usage: first.usage, tabs: first.tabs });
  assert.ok(await first.tabs.open([PR]));
  const app = first.tabs.current, tr = TK.trackingFor(app);
  tr.path = V; tr.listed = true;   // the store's video effect does not run under SSR
  tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++', roi: 'box', params: [] }];
  tr.runTrack(tr.trackers[0], { start: 0, end: 6000 }, {}, { kind: 'box', x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, [], { check: false });
  for (let i = 0; i < 200 && !(end && tr.busy === 'track'); i++) await wait(5);
  return { first, app, tr, be, asked, stops, shell, runs: () => JSON.parse(be.files.get(PR)).ghosts?.filter((g) => g.source?.kind === 'tracker').length || 0 };
}

test('Ctrl+W asks once; Keep and close writes the run it tracked, Drop and close does not, Cancel stays and tracks on', async () => {
  let x = await tracking('keep');
  assert.equal(await x.app.project.close(), true);
  assert.deepEqual([x.asked.length, x.stops, x.runs(), x.first.tabs.list.length], [1, ['keep'], 1, 0]);
  x = await tracking('drop');
  assert.equal(await x.app.project.close(), true);
  assert.deepEqual([x.asked.length, x.runs(), x.first.tabs.list.length], [1, 0, 0]);
  assert.ok(x.stops.every((s) => s === 'cancel'));
  x = await tracking('cancel');
  assert.equal(await x.app.project.close(), false);
  assert.deepEqual([x.asked.length, x.stops, x.tr.busy, x.app.doc.media?.path], [1, [], 'track', V]);
  x.tr.cancel(true);
});

test('the window: one question, a second close request while it is up leaves it there', async () => {
  let pick;
  let x = await tracking(() => new Promise((r) => { pick = r; }));
  const closing = W.closeApp(x.first);
  await wait(20);
  await W.closeApp(x.first);
  assert.deepEqual(x.shell, ['let go', 'let go'], 'the shell never ends the app under the question');
  pick('keep');
  await closing;
  assert.deepEqual([x.asked.length, x.stops, x.runs(), x.shell.at(-1)], [1, ['keep'], 1, 'closed']);
  x = await tracking('cancel');
  await W.closeApp(x.first);
  assert.deepEqual([x.asked.length, x.stops, x.tr.busy, x.shell], [1, [], 'track', ['let go']]);
  assert.equal(W.writing.closing, false);
  x.tr.cancel(true);
});

test('before the first tracked frame (cuts, models) there is nothing to keep, and the question does not offer it', async () => {
  let x = await tracking('drop', 'reading', 'model load');
  assert.equal(await x.app.project.close(), true);
  assert.deepEqual([x.asked[0].choices.map((c) => c.id), x.runs()], [['drop', 'cancel'], 0]);
  x = await tracking('keep', 'inference', 'model load');   // another model loads after the first tracked frames
  assert.equal(await x.app.project.close(), true);
  assert.deepEqual([x.asked[0].choices.map((c) => c.id), x.runs()], [['keep', 'drop', 'cancel'], 1]);
});

test('a background job asks nothing', async () => {
  const x = await tracking('cancel');
  x.tr.owner = 'throb';
  assert.equal(await x.app.project.close(), true);
  assert.equal(x.asked.length, 0);
});
