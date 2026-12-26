// paw-tghb8 (task 3): placement and lookup by oshash. With a library root in appPaths, a video finds its library project by
// oshash (beside project first), and project.newIn 'appData' (or openVideo's library: true) places a new project in
// <library>/<oshash>/ with source.json, writing nothing beside the video. A failed oshash read stops the open.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const V = 'C:/clips/clip.mp4', OSH = '003f7fc000436d43', LIB = `D:/lib/${OSH}`;
const bytes = () => Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff);
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const fun = (n) => JSON.stringify({ version: '1.0', inverted: false, range: 100, actions: Array.from({ length: n }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 })) });
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const under = (be, dir) => [...be.files.keys()].filter((k) => k.replace(/\\/g, '/').toLowerCase().startsWith(dir.toLowerCase() + '/')).sort();

function setup({ library = true, newIn = 'appData', answer = () => null, be = null } = {}) {
  const fresh = !be;
  be ??= M.mockBackend();
  if (fresh) be.files.set(V, bytes());
  // the mock's q1 hash reads strings only; a video's bytes get a fixed one (its length is real)
  if (fresh) be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw Object.assign(new Error('not found: ' + p), { code: 'not_found' }); return { size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', ...(library ? { library: 'D:/lib' } : {}) });
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => answer(o);
  app.confirm = async () => false;
  app.project = P.createProject(app);
  app.settings.set('project.newIn', newIn);
  return { be, app, project: app.project, toasts };
}

test('Library setting: the project goes into the library', async () => {
  const { be, app, project, toasts } = setup();
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.equal(project.isLibrary, true);
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)), { v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'local', path: V } });
  assert.deepEqual(under(be, 'C:/clips'), [V], 'nothing beside the video');
  assert.ok(toasts.some((t) => /in the library/.test(t.msg)), JSON.stringify(toasts));
});

test('a video named in Japanese, Russian or with 240 letters: its project has the name, not underscores, and room for its endings', async () => {
  for (const [name, want] of [['夏の思い出 ё', '夏の思い出 ё'], ['Größe #1', 'Größe _1'], ['n'.repeat(240), 'n'.repeat(200)]]) {
    const { be, app, project } = setup({ library: false });
    const v = `C:/clips/${name}.mp4`;
    be.files.set(v, bytes());
    assert.equal(await project.openPaths([v]), true);
    add(app, 1000);
    assert.equal(await project.flush(), true);
    const at = project.path, id = /-[^-]{8}\.pawproj$/.exec(at)?.[0];
    assert.equal(at, `D:/data/projects/${want}${id}`);
    // off the recent list it is found by its name, also under the one 0.2 gave it
    const old = `D:/data/projects/${name.replace(/[^\w .()-]+/g, '_')}${id}`;
    for (const p of [at, old]) {
      if (p !== at) { be.files.set(p, be.files.get(at)); be.files.delete(at); }
      await project.close();
      const again = setup({ library: false, be });
      assert.equal(await again.project.openPaths([v]), true);
      assert.equal(again.project.path, p);
      await again.project.close();
    }
  }
});

test('renamed video finds its project', async () => {
  const a = setup();
  assert.equal(await a.project.openPaths([V]), true);
  add(a.app, 1000);
  assert.equal(await a.project.flush(), true);
  await a.project.close();
  a.be.files.set('C:/other/renamed.mp4', a.be.files.get(V));
  a.be.files.delete(V);
  assert.equal(await a.project.openPaths(['C:/other/renamed.mp4']), true);
  assert.equal(a.project.path, `${LIB}/clip.pawproj`);
  assert.equal(a.app.doc.media.path, 'C:/other/renamed.mp4', 'the video it was found by');
});

test('beside project wins over the setting', async () => {
  const { be, app, project } = setup();
  be.files.set('C:/clips/clip.pawproj', JSON.stringify({ format: 'pawproj', version: 3, media: { path: V, name: 'clip.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100]] } }));
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, 'C:/clips/clip.pawproj');
  assert.equal(project.isLibrary, false);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.deepEqual(under(be, 'D:/lib'), []);
  assert.equal(await project.publish(), true);
  assert.ok(be.files.has('C:/clips/clip.funscript'));
});

test('oshash read fails: open stops, nothing written', async () => {
  const { be, project, toasts } = setup();
  be.fileOshash = async () => { throw Object.assign(new Error('The network path was not found'), { code: 'offline' }); };
  const keys = [...be.files.keys()].sort();
  assert.equal(await project.openPaths([V]), false);
  const err = toasts.find((t) => t.kind === 'error');
  assert.ok(err && /clip\.mp4/.test(err.msg) && /The network path was not found/.test(err.msg), JSON.stringify(toasts));
  assert.deepEqual([...be.files.keys()].sort(), keys);
  assert.equal(project.hasDoc, false);
});

test('library: true ignores the setting', async () => {
  const { be, app, project } = setup({ newIn: 'beside' });
  const source = { kind: 'stash', server: 'http://127.0.0.1:9', sceneId: '7', fileId: '11', stashPath: '/data/clip.mp4', path: V, downloaded: false };
  assert.equal(await project.openVideo(V, { library: true, source }), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, source);
});

test('no library in appPaths: today\'s behavior', async () => {
  const { app, project } = setup({ library: false });
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  assert.match(project.path, /^D:\/data[\\/]projects[\\/]clip-/);
  assert.equal(project.isLibrary, false);
});

test('library project: no save target beside the video', async () => {
  const FS = 'C:/clips/clip.funscript';
  const { be, app, project } = setup({ answer: (o) => { if (!o.rows) return null; o.rows[0].value = 'edit'; o.onpick(o.rows, 0, 'edit'); return 'open'; } });
  be.files.set(FS, fun(6));
  assert.equal(await project.openPaths([V]), true);
  assert.equal(app.doc.axes.stroke.length, 6);
  assert.equal(app.doc.files.stroke.path, null);
  add(app, 9000);
  assert.equal(await project.flush(), true);
  assert.equal(project.isLibrary, true);
  assert.deepEqual(under(be, 'C:/clips'), [FS, V]);
  assert.equal(be.files.get(FS), fun(6));
  await project.close();
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.equal(app.doc.files.stroke?.path ?? null, null, 'reopened: still no save target beside the video');
});

test('Track export asks in library mode', async () => {
  const { be, app, project } = setup();
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  const asked = [];
  be.saveDialog = async (o) => { asked.push(o); return null; };
  app.doc.ghosts = [...app.doc.ghosts, { id: 'run1', name: 'Run 1', script: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }], visible: true, source: { kind: 'tracker', tracker: 'flow' } }];
  assert.equal(await T.trackingFor(app).exportGhost('run1'), null);
  assert.equal(asked.length, 1);
  assert.match(asked[0].defaultPath, /C:\/clips[\\/]clip\.funscript$/);
  assert.deepEqual(under(be, 'C:/clips'), [V]);
  be.saveDialog = async () => 'D:/out/clip.funscript';
  assert.equal(await T.trackingFor(app).exportGhost('run1'), 'D:/out/clip.funscript');
  assert.deepEqual(JSON.parse(be.files.get('D:/out/clip.funscript')).actions, [{ at: 0, pos: 0 }, { at: 500, pos: 100 }]);
});

const STASH = { kind: 'stash', server: 'http://127.0.0.1:9', sceneId: '7', fileId: '11', stashPath: '/data/clip.mp4', path: V, downloaded: false };

test('library: true survives a revert', async () => {
  const { be, app, project } = setup({ newIn: 'beside' });
  app.confirm = async () => true;
  assert.equal(await project.openVideo(V, { library: true, source: STASH }), true);
  add(app, 1000);
  assert.equal(await project.revert(), true);
  add(app, 2000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, STASH);
  assert.deepEqual(under(be, 'C:/clips'), [V]);
});

test('library: true survives crash recovery of a document never written', async () => {
  for (const reopen of [(p) => p.openPaths([V]), async (p, be) => p.restoreAutosave((await be.autosaveList())[0].id)]) {
    const first = setup({ newIn: 'beside' });
    const w = first.be.writeText.bind(first.be);
    first.be.writeText = async (p, ...x) => { if (p.startsWith('D:/lib')) throw new Error('disk full'); return w(p, ...x); };
    assert.equal(await first.project.openVideo(V, { library: true, source: STASH }), true);
    add(first.app, 1000);
    assert.equal(await first.project.flush(), false);
    assert.ok(first.project.keptIn, 'kept in app data');
    assert.equal(await first.project.close({ quit: true }), true);
    first.be.writeText = w;
    const { be, app, project } = setup({ newIn: 'beside', be: first.be });
    assert.equal(await reopen(project, be), true);
    assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [1000]);
    assert.equal(await project.flush(), true);
    assert.equal(project.path, `${LIB}/clip.pawproj`);
    assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, STASH);
    assert.deepEqual(under(be, 'C:/clips'), [V]);
  }
});

// bughunt: the shell reads the Library folder setting live; an open tab places a new project in the new folder, not the old
test('Library folder changed: the same tab places in the new folder', async () => {
  const { be, app, project } = setup();
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  const W = 'C:/clips/other.mp4';
  be.files.set(W, Uint8Array.from({ length: 200003 }, (_, i) => (i * 17 + 7) & 0xff));
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'E:/lib2' });
  assert.equal(await project.openPaths([W], { force: true }), true);
  add(app, 1000);
  assert.equal(await project.flush(), true);
  assert.match(project.path, /^E:\/lib2\/[0-9a-f]{16}\/other\.pawproj$/);
  assert.equal(project.isLibrary, true);
});

test('source.json was damaged (a power cut): the project in that folder is not written over when its video is opened again', async () => {
  const { be, app, project } = setup();
  await project.openPaths([V]); add(app, 1000); await project.flush(); await project.close();
  const was = be.files.get(`${LIB}/clip.pawproj`);
  be.files.set(`${LIB}/source.json`, '\0\0\0\0');
  const again = setup({ be });
  again.app.settings.set('recent', []);
  await again.project.openPaths([V]); add(again.app, 2000); await again.project.flush();
  assert.equal(be.files.get(`${LIB}/clip.pawproj`), was);
  await again.project.close();
});

test('Remove from Recent keeps the still of a project that is tagged or in a folder: its card still shows it', () => {
  const { be, app, project } = setup();
  const P1 = 'C:/clips/clip.pawproj', P2 = 'C:/clips/b.pawproj', still = (n) => `D:/data/thumbs/${n}-1.jpg`, entry = (path, n) => ({ path, kind: 'project', openedAt: 1, thumb: still(n), thumbKey: n });
  for (const n of ['a', 'b']) be.files.set(still(n), 'jpg');
  app.settings.set('recent', [entry(P1, 'a'), entry(P2, 'b')]);
  app.settings.set('library', { folders: [], items: [{ ...entry(P1, 'a'), folder: null, tags: ['night'] }] });
  project.removeRecent(P1); project.removeRecent(P2);
  assert.deepEqual([...be.files.keys()].filter((p) => p.includes('/thumbs/')), [still('a')]);
});
