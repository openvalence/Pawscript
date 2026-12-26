// paw-fjpp3: Open in PawPlayer hands over the bean a publish of the same document writes (every axis, the modifiers, Autorange),
// writes nothing itself (no file, no project change, nothing published), and says how to go on when PawPlayer is not there.
// The shell's half (finding, the folder, the arguments): src-tauri/src/pawplayer.rs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, PK, O, PW, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const load = (p) => server.ssrLoadModule(p);
  [M, P, PK, O, PW, C] = [await load('/dev/mock-app.js'), await load('/src/app/project.svelte.js'), await load('/src/app/pack.js'), await load('/src/app/pawplayer.js'), await load('/src/lib/paw/vendor/paw.js'), (await load('/src/app/project-commands.js')).default.find((c) => c.id === 'file.openInPawPlayer')];
});
after(() => server?.close());

const V = "C:/clips/Tom's ♥ 🐾 100%.mp4", EXE = 'D:/tools/pawplayer.exe';
/** shell(call) answers pawplayerOpen: a throw refuses. */
function setup(shell = () => 'C:/preview/x.bean') {
  const be = M.mockBackend(), calls = [], toasts = [], asked = [];
  const doc = M.sampleDoc({ minutes: 1 });
  doc.media = { ...doc.media, path: V };
  doc.fx = [{ id: 'th', kind: 'throbbing', t0: 10000, t1: 14000, params: {} }, { id: 'o', kind: 'orgasm', t0: 40000, t1: 52000, params: {} }];
  doc.finish = { ...doc.finish, autorange: true };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache' });
  be.pawplayerOpen = async (o) => { calls.push(o); return shell(o); };
  const app = M.createMockApp({ backend: be, doc, keys: false });
  app.toast = (msg, kind) => toasts.push({ msg, kind });
  app.choose = async (o) => { asked.push(o); return app.pick ?? null; };
  app.project = P.createProject(app);
  return { be, app, calls, toasts, asked };
}
const refuse = (code, message = code) => { throw Object.assign(new Error(message), { code }); };

test('the bean is the one Publish packs for the same document, modifiers and Autorange in it; nothing else is written', async () => {
  const { be, app, calls, toasts } = setup();
  const files = JSON.stringify([...be.files]), dirty = app.doc.dirty, project = JSON.stringify(app.doc.project ?? null);
  let paused = 0;
  app.player.pause = () => { paused++; };
  assert.equal(await O.openInPawPlayer(app), true, JSON.stringify(toasts));
  assert.equal(JSON.stringify([...be.files]), files, 'no file written by the front end');
  assert.deepEqual([app.doc.dirty, JSON.stringify(app.doc.project ?? null), app.project.published ?? null], [dirty, project, null]);
  assert.equal(paused, 1);
  assert.deepEqual([calls.length, calls[0].video, calls[0].exe], [1, V, null]);
  assert.ok(Number.isInteger(calls[0].atMs) && calls[0].atMs >= 0);

  const got = PW.parseBean(calls[0].bean);
  const publish = { version: 1, commit: 'c1', date: new Date().toISOString(), build: null };
  const packed = PW.parseBean((await PK.buildPack(app, { be, publish })).entries.find((e) => e.role === 'bean').text);
  delete packed.fingerprint.shots;   // only for finding a trimmed copy; left out, they take a tracker run
  assert.deepEqual(got, packed);
  const paw = got.documents[0].paw;
  assert.ok(Object.keys(paw.channels).length > 1, 'every axis');
  assert.ok(paw.layers.some((l) => l.label === 'throbbing') && paw.layers.some((l) => l.label === 'orgasm') && paw.layers.some((l) => l.id === 'autorange'), JSON.stringify(paw.layers.map((l) => l.id + l.label)));
});

test('not installed: one dialog, no invented link; Find it starts the picked program and only then remembers it', async () => {
  const { be, app, calls, toasts, asked } = setup(({ exe }) => (exe === EXE ? 'ok' : refuse('not_installed')));
  let paused = 0;
  app.player.pause = () => { paused++; };
  assert.equal(await O.openInPawPlayer(app), false);   // dismissed
  assert.deepEqual([asked.length, paused, toasts.length], [1, 0, 0]);
  assert.deepEqual(asked[0].choices.map((c) => c.id), ['find'], 'no download yet: only Find it');
  assert.match(asked[0].detail, /not out yet/);
  assert.ok(O.PAWPLAYER_URL === '' && !/https?:/.test(JSON.stringify(asked[0])));
  assert.deepEqual(O.notFoundDialog('https://example.com').choices.map((c) => c.id), ['get', 'find']);

  app.pick = 'find';
  be.openDialog = async () => 'C:/Windows/notepad.exe';
  assert.equal(await O.openInPawPlayer(app), false);
  assert.match(toasts.at(-1).msg, /notepad\.exe is not PawPlayer/);
  assert.equal(app.settings.get('pawplayer.path'), '');
  be.openDialog = async () => EXE;
  assert.equal(await O.openInPawPlayer(app), true);
  assert.deepEqual([app.settings.get('pawplayer.path'), paused], [EXE, 1]);
  assert.equal(await O.openInPawPlayer(app), true);
  assert.equal(calls.at(-1).exe, EXE, 'remembered');
});

test('another failure is said, and playback goes on', async () => {
  const { app, toasts, asked } = setup(() => refuse('not_found', V + ': does not exist'));
  app.player.pause = () => assert.fail('paused');
  assert.equal(await O.openInPawPlayer(app), false);
  assert.deepEqual([asked.length, toasts.length, toasts[0].kind], [0, 1, 'error']);
  assert.match(toasts[0].msg, /does not exist/);
});

test('the command is off with the reason: no video, a missing one, no script', () => {
  const app = (o = {}) => ({ project: { busy: '' }, doc: { axes: { stroke: [{ at: 0, pos: 0 }] }, media: { path: V } }, player: { missing: false }, ...o });
  const why = (a) => (C.when(a) ? '' : typeof C.why === 'function' ? C.why(a) : C.when.why(a));
  assert.equal(why(app()), '');
  assert.match(why(app({ doc: { axes: { stroke: [{ at: 0, pos: 0 }] }, media: null } })), /Open a video/);
  assert.match(why(app({ player: { missing: true } })), /missing/);
  assert.match(why(app({ doc: { axes: {}, media: { path: V }, fx: [] } })), /No script/);
});
