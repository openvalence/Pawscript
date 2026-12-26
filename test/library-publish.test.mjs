// paw-tghb8 (task 12): Publish in a library project writes one .paw into the Paw folder (paw.folder), as <name>.paw.part
// renamed over <name>.paw by the shell, and nothing beside the video. A .paw there that holds another video gets a
// " (2)" name; a stale .part is the shell's to overwrite. With no Paw folder, and from a beside project, the funscripts go beside the video.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
});
after(() => server?.close());

const V = 'C:/clips/clip.mp4', OSH = '003f7fc000436d43', LIB = `D:/lib/${OSH}`, OG = 'C:/clips/clip.OG.funscript';
const bytes = () => Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff);
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const fun = (n, creator) => JSON.stringify({ version: '1.0', inverted: false, range: 100, ...(creator ? { metadata: { creator } } : {}), actions: Array.from({ length: n }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 })) });
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const under = (be, dir) => [...be.files.keys()].filter((k) => k.replace(/\\/g, '/').toLowerCase().startsWith(dir.toLowerCase() + '/')).sort();
const snap = (be, dir) => under(be, dir).map((k) => [k, be.files.get(k)]);

/** A library project of clip.mp4 (Task 3's setup) with the files beside it answered as `picks` says (default: Reference). */
async function setup({ beside = { [OG]: fun(6, 'Scripter9') }, picks = {}, folder = 'D:/paw', newIn = 'appData' } = {}) {
  const be = M.mockBackend();
  be.files.set(V, bytes());
  for (const [p, t] of Object.entries(beside)) be.files.set(p, t);
  be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw Object.assign(new Error('not found: ' + p), { code: 'not_found' }); return { size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  const calls = [];
  be.packWrite = (dest, manifest, entries, opts = {}) => { calls.push({ dest, manifest, entries, opts }); be.files.set(dest, 'pack'); return { promise: Promise.resolve({ path: dest, size: 4242 }), cancel() {} }; };
  const fo = be.fileOshash.bind(be);   // the mock models no pack entries: 'pack' is a .paw of this video
  be.fileOshash = async (p, o = {}) => (o.entry != null && be.files.get(p) === 'pack' ? OSH : fo(p, o));
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => {
    if (!o.rows) return null;
    o.rows.forEach((r, i) => { const v = picks[r.label]; if (v) { r.value = v; o.onpick(o.rows, i, v); } });
    return 'open';
  };
  app.confirm = async () => false;
  app.project = P.createProject(app);
  app.settings.set('project.newIn', newIn);
  app.settings.set('paw.folder', folder);
  const project = app.project;
  assert.equal(await project.openPaths([V]), true, JSON.stringify(toasts));
  app.doc.media = { ...app.doc.media, durationMs: 60000, fps: 30 };   // the mock has no probe: the bean needs both
  add(app, 1000); add(app, 1500); add(app, 2000);
  assert.equal(await project.flush(), true);
  return { be, app, project, toasts, calls };
}

test('publish writes one .paw and nothing beside the video', async () => {
  const { be, app, project, toasts, calls } = await setup();
  assert.equal(project.isLibrary, true);
  const before = snap(be, 'C:/clips');
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(calls.length, 1);
  const { dest, manifest, entries, opts } = calls[0];
  assert.equal(dest, 'D:/paw/clip.paw');
  assert.equal(opts.part, true);
  assert.deepEqual(entries.map((e) => e.role), ['video', 'bean', 'bean', 'script', 'project', 'runs'].filter((r) => r !== 'runs' || entries.some((e) => e.role === 'runs')));
  assert.deepEqual(entries.filter((e) => e.role === 'bean').map((e) => e.name), ['clip.bean', 'clip.OG.bean']);
  assert.equal(entries[0].path, V);
  const script = JSON.parse(entries.find((e) => e.role === 'script').text);
  assert.equal(script.metadata.pawscript.publish.version, 1);
  assert.equal(manifest.published.version, 1);
  assert.deepEqual(snap(be, 'C:/clips'), before, 'nothing beside the video changed');
  assert.ok(project.checkpoints.some((c) => c.kind === 'publish' && c.version === 1), JSON.stringify(project.checkpoints));
  assert.equal(project.published.version, 1);
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).pack.path, 'D:/paw/clip.paw');
  assert.match(toasts.at(-1).msg, /^Published v1 as clip\.paw/);
  assert.equal(project.busy, '');
});

test('an ignored file stays out', async () => {
  const { project, calls, toasts } = await setup({ beside: { [OG]: fun(6), 'C:/clips/clip.Bad.funscript': fun(4) }, picks: { 'clip.Bad.funscript': 'ignore' } });
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.ok(calls[0].entries.every((e) => !/Bad/.test(`${e.name} ${e.text || ''}`)), calls[0].entries.map((e) => e.name).join(', '));
  assert.ok(calls[0].entries.some((e) => e.name === 'clip.OG.bean'));
});

test("another video's pack gets a suffix", async () => {
  const { be, app, project, calls } = await setup();
  be.files.set('D:/paw/clip.paw', 'an older pack');
  const asked = [];
  let answer = 'ffffffffffffffff';
  be.fileOshash = async (p, { entry } = {}) => { if (entry == null) return OSH; asked.push([p, entry]); return answer; };
  assert.equal(await project.publish(), true);
  assert.equal(calls[0].dest, 'D:/paw/clip (2).paw');
  assert.deepEqual(asked[0], ['D:/paw/clip.paw', 'clip.mp4']);
  answer = OSH;   // our earlier publish
  add(app, 2500);
  assert.equal(await project.publish(), true);
  assert.equal(calls[1].dest, 'D:/paw/clip.paw');
});

test('stale .part does not block publish', async () => {
  const { be, project, calls } = await setup();
  be.files.set('D:/paw/clip.paw.part', 'junk');
  assert.equal(await project.publish(), true);
  assert.equal(calls[0].dest, 'D:/paw/clip.paw');
  assert.equal(calls[0].opts.part, true);
});

test('no Paw folder: the scripts go beside the video, and a republish knows them as its own', async () => {
  const { be, app, project, toasts, calls } = await setup({ folder: '' }), FS = 'C:/clips/clip.funscript';
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(calls.length, 0);
  assert.equal(JSON.parse(be.files.get(FS)).metadata.pawscript.publish.version, 1);
  assert.deepEqual(under(be, 'C:/clips'), [FS, OG, V].sort(), 'and nothing else');
  assert.equal(project.isLibrary, true);
  add(app, 2500);
  await project.flush(); await project.close();
  assert.equal(await project.openPaths([V]), true);
  add(app, 3000);
  const n = toasts.length;
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(JSON.parse(be.files.get(FS)).metadata.pawscript.publish.version, 2);
  assert.ok(!toasts.slice(n).some((t) => t.kind === 'warn' || t.kind === 'error'), JSON.stringify(toasts.slice(n)));
});

test('a project moved into the library by the setup publishes on over its own script', async () => {
  const { be, app, project, toasts } = await setup({ folder: '', newIn: 'beside' }), FS = 'C:/clips/clip.funscript', { moveProjects } = await server.ssrLoadModule('/src/app/library-fold.js');
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  await project.close();
  assert.deepEqual(await moveProjects(app, ['C:/clips/clip.pawproj']), { moved: 1, stayed: [], left: [] });
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.equal(project.published.version, 1);
  add(app, 2500);
  const n = toasts.length;
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(JSON.parse(be.files.get(FS)).metadata.pawscript.publish.version, 2);
  assert.ok(!toasts.slice(n).some((t) => t.kind === 'warn' || t.kind === 'error'), JSON.stringify(toasts.slice(n)));
});

test('no Paw folder and a video that lies in the library itself: said, nothing written', async () => {
  const { be, app, project, toasts, calls } = await setup({ folder: '' }), IN = `${LIB}/media/clip.mp4`;
  be.files.set(IN, be.files.get(V));
  app.doc.media = { ...app.doc.media, path: IN };
  assert.equal(await project.publish(), false);
  const t = toasts.at(-1);
  assert.match(t.msg, /set the Paw folder/);
  assert.equal(t.opts.action?.label, 'Open settings');
  assert.equal(calls.length, 0);
  assert.equal(project.published, null);
});

test('refused folder', async () => {
  const { be, project, toasts, calls } = await setup();
  be.writeRefusal = async (p) => (p.startsWith('D:/paw/') ? 'protected' : null);
  assert.equal(await project.publish(), false);
  assert.match(toasts.at(-1).msg, /protected/);
  assert.equal(calls.length, 0);
});

test('republish of the same work is vN again', async () => {
  const { project, calls } = await setup();
  assert.equal(await project.publish(), true);
  assert.equal(await project.publish(), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].dest, calls[0].dest);
  assert.equal(calls[1].manifest.published.version, 1);
  assert.equal(project.published.version, 1);
  assert.equal(project.checkpoints.filter((c) => c.kind === 'publish').length, 1);
});

test('beside project publishes as today: no .paw', async () => {
  const be0 = M.mockBackend();
  be0.files.set('C:/clips/clip.pawproj', JSON.stringify({ format: 'pawproj', version: 3, media: { path: V, name: 'clip.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100]] } }));
  const { be, project, calls } = await setup({ beside: { 'C:/clips/clip.pawproj': be0.files.get('C:/clips/clip.pawproj') } });
  assert.equal(project.isLibrary, false);
  assert.equal(await project.publish(), true);
  assert.equal(calls.length, 0);
  assert.ok(be.files.has('C:/clips/clip.funscript'));
});
