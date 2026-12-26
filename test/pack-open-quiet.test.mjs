// paw-qf5o: a project this install never wrote (an unpacked pack, a copy) opens and is written without a false "changed
// outside Pawscript" warning; a project that really changed on disk still says so; two tabs of one name each name their
// folder; a pack of a published project carries its published version.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, PK, TB;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  PK = await server.ssrLoadModule('/src/app/pack.js');
  TB = await server.ssrLoadModule('/src/app/tabs.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/main.mp4', PROJ = 'C:/clips/main.pawproj';
const projectText = () => JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'main.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100], [2000, 0]] } });
async function opened() {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText());
  const app = M.createMockApp({ backend: be, doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg) => toasts.push(msg);
  app.project = P.createProject(app);
  assert.equal(await app.project.openProject(PROJ), true);
  return { be, app, toasts };
}
const addPoint = (app, at) => app.edit('Add point', 'stroke', [...app.doc.axes.stroke, { at, pos: 50 }]);

test('the first write of a project this install never wrote keeps its .bak quietly; one changed on disk is said', async () => {
  const { be, app, toasts } = await opened();
  addPoint(app, 3000);
  assert.equal(await app.project.flush(), true);
  assert.ok(be.files.has(PROJ + '.bak'), 'the shell kept the original');
  assert.ok(!toasts.some((m) => /changed outside Pawscript/.test(m)), toasts.join(' | '));
  // another program changes it: that is said
  be.files.set(PROJ, be.files.get(PROJ).replace('3000', '3100'));
  addPoint(app, 4000);
  assert.equal(await app.project.flush(), true);
  assert.ok(toasts.some((m) => /changed outside Pawscript/.test(m)));
});

test('two tabs of one name each name their folder', () => {
  const mk = (path) => ({ tabId: path, project: { name: 'main.pawproj', key: path }, doc: { project: { path }, axes: {} } });
  const a = mk('C:/clips/main.pawproj'), b = mk('C:/clips/main-unpacked/main.pawproj'), c = { tabId: 'c', project: { name: 'other.pawproj', key: 'C:/x/other.pawproj' }, doc: { project: { path: 'C:/x/other.pawproj' }, axes: {} } };
  const self = { list: [a, b, c].map((x) => ({ app: x })), parked: {} };
  assert.equal(TB.Tabs.prototype.nameOf.call(self, a), 'main.pawproj · clips');
  assert.equal(TB.Tabs.prototype.nameOf.call(self, b), 'main.pawproj · main-unpacked');
  assert.equal(TB.Tabs.prototype.nameOf.call(self, c), 'other.pawproj');
});

// the file beside the video as Publish wrote it (v1, stamped for its axis), and one from before Publish adopted as v1 at open
// (project.svelte.js #publishedFrom: written by Pawscript, no Publish stamp): both pack as v1; another axis's v1 stamp does not
for (const [name, publish, adopted, packs] of [
  ['stamped v1', { version: 1, axis: 'stroke' }, false, true],
  ['adopted v1 (no Publish stamp)', null, true, true],
  ['adopted v1, the file stamped as the roll\'s v1', { version: 1, axis: 'roll' }, true, false],
]) {
  test(`a pack of a published project: ${name}`, async () => {
    const { be, app } = await opened();
    const { stamp } = await server.ssrLoadModule('/src/lib/provenance.js');
    const disk = [{ at: 1000, pos: 0 }, { at: 1700, pos: 90 }];
    be.files.set('C:/clips/main.funscript', JSON.stringify(stamp({ actions: disk }, { publish })));
    app.doc.files = { stroke: { path: 'C:/clips/main.funscript' } };
    app.project.published = { version: 1, commit: null, at: 5, key: 'k', ...(adopted ? { adopted: true } : {}) };
    be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache' });
    let call = null;
    be.saveDialog = async () => 'C:/clips/main.pawpack';
    be.packWrite = (dest, manifest, entries) => { call = { manifest, entries }; return { promise: Promise.resolve({ path: dest, size: 1 }), cancel() {} }; };
    assert.equal(await PK.packProject(app), true);
    const proj = JSON.parse(call.entries.find((e) => e.role === 'project').text);
    const packed = JSON.parse(call.entries.find((e) => e.name === 'main.funscript').text).actions;
    assert.equal(proj.published?.version, packs ? 1 : undefined);
    if (packs) assert.deepEqual(packed, disk, 'the file beside the video');
    else assert.equal(packed.length, app.doc.axes.stroke.length, 'the current work');
  });
}

test('the same .paw again opens the project it was unpacked into, with the work done since; Unpack again and another pack of that name unpack', async () => {
  const be = M.mockBackend(), h = 'a'.repeat(64), PAW = 'C:/dl/friend.paw', toasts = [];
  const manifest = (video) => ({ format: PK.PACK_FORMAT, version: PK.PACK_MAJOR + '.0', created: '2026-12-25T10:00:00.000Z', app: { name: 'Pawscript', version: '0.3.0' }, video: { name: 'friend.mp4' }, project: 'friend.pawproj',
    files: [['friend.mp4', 'video', video], ['friend.bean', 'bean', h], ['friend.funscript', 'script', h], ['friend.pawproj', 'project', h]].map(([name, role, sha256]) => ({ name, role, size: 5, sha256 })) });
  let m = manifest(h), unpacked = [];
  be.packManifest = async () => m;
  be.packUnpack = (p, dir) => { unpacked.push(dir); be.files.set(dir + '/friend.mp4', 'video'); be.files.set(dir + '/friend.pawproj', projectText().replaceAll(VIDEO, 'friend.mp4')); return { promise: Promise.resolve(m.files), cancel() {} }; };
  const open = async (again) => {
    const app = M.createMockApp({ backend: be, doc: {}, keys: false });
    app.settings.set('packs', packs);
    app.toast = (msg, kind, o) => toasts.push({ msg, o });
    app.project = P.createProject(app);
    assert.equal(await PK.openPack(app, PAW, { again }), true, JSON.stringify(toasts));
    packs = app.settings.get('packs');
    return app;
  };
  let packs = {}, app = await open();
  addPoint(app, 3000);
  assert.equal(await app.project.flush(), true);
  await app.project.close();
  app = await open();
  assert.deepEqual(unpacked, ['C:/dl/friend'], 'not unpacked again');
  assert.deepEqual(app.doc.axes.stroke.map((x) => x.at), [1000, 1500, 2000, 3000]);
  assert.equal(toasts.at(-1).o.action.label, 'Unpack again');
  app = await open(true);
  assert.deepEqual([app.project.path, app.doc.axes.stroke.length], ['C:/dl/friend (2)/friend.pawproj', 3]);
  m = manifest('b'.repeat(64));   // the friend sent another one under the same name
  app = await open();
  assert.equal(app.project.path, 'C:/dl/friend (3)/friend.pawproj');
  for (const f of [...be.files.keys()]) if (f.startsWith('C:/dl/friend (3)/')) be.files.delete(f);   // its folder deleted: unpacked anew
  assert.equal((await open()).project.path, 'C:/dl/friend (3)/friend.pawproj');
  assert.equal(unpacked.length, 4);
});
