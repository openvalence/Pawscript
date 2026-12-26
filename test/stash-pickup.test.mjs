// paw-tghb8 (task 13): after Publish writes a library project's .paw, Stash is asked to scan the Paw folder as it sees it
// (paw.viewPath, through pawview), the job is polled, and the view's file is looked up by path: it has to join the
// original's Stash scene when Stash had the video before, and a new Stash scene is right when it didn't. Against the Node
// fake Stash; `sleep` resolves at once and records its argument.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startFakeStash, graphqlOver } from './fake-stash.mjs';
import { stashClient } from '../src/lib/stash.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, K;
const fakes = [];
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  K = await server.ssrLoadModule('/src/app/stash-pickup.js');
});
after(async () => { await Promise.all(fakes.map((f) => f.close())); await server?.close(); });

const V = 'C:/clips/clip.mp4', OSH = '003f7fc000436d43', VIEW = '/pawview/clip/clip.mp4';
const ORIGINAL = { id: '11', path: '/data/clip.mp4', size: 200003, oshash: OSH, sceneId: '7' };
const bytes = () => Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff);
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const viewFile = (sceneId, oshash = OSH) => ({ id: '90', path: VIEW, size: 200003, oshash, sceneId });
const ops = (f, name) => f.seen.filter((r) => new RegExp(`\\b${name}\\b`).test(r.query || ''));

async function start({ had = true, onScan } = {}) {
  const f = await startFakeStash({ key: 'k1', roots: ['/data', '/pawview'], scenes: had ? [{ id: '7', title: 'clip' }] : [], files: had ? [ORIGINAL] : [], onScan });
  fakes.push(f);
  return f;
}
const client = (f) => stashClient({ stashGraphql: graphqlOver('k1') }, f.url);
const sleeper = (onSleep = () => {}) => { const slept = []; return { slept, sleep: async (ms) => { slept.push(ms); onSleep(ms, slept.length); } }; };
const fakeApp = () => ({ task: () => ({ update() {}, end() {} }) });

test('joins the original\'s scene', async () => {
  // the job runs until the first poll's sleep, and the file is there once it finished
  const f = await start({ onScan: (job) => { job.status = 'RUNNING'; } });
  const { slept, sleep } = sleeper(() => { f.state.jobs.at(-1).status = 'FINISHED'; f.state.files.push(viewFile('7')); });
  const c = client(f), { defaults } = await c.config();
  const expectScene = await K.expectedScene(c, OSH, '/pawview');
  assert.equal(expectScene, '7');
  const r = await K.awaitPickup(fakeApp(), { client: c, scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene, defaults, sleep });
  assert.deepEqual(r, { fileId: '90', sceneId: '7', joined: true, newScene: false });
  const scans = ops(f, 'metadataScan');
  assert.equal(scans.length, 1);
  assert.deepEqual(scans[0].variables.input, { ...defaults, paths: ['/pawview'] });
  assert.equal(scans[0].variables.input.scanGenerateCovers, true);
  assert.deepEqual(slept, [1000]);
  assert.equal(ops(f, 'findJob').length, 2);
});

test('a republish still expects the original\'s scene, not the view file\'s', async () => {
  const f = await start();
  f.state.files.push(viewFile('7'));
  assert.equal(await K.expectedScene(client(f), OSH, '/pawview'), '7');
});

test('new scene expected', async () => {
  const f = await start({ had: false, onScan: (job, s) => { s.scenes.push({ id: '9', tags: [] }); s.files.push(viewFile('9')); } });
  const c = client(f), { sleep, slept } = sleeper();
  const expectScene = await K.expectedScene(c, OSH, '/pawview');
  assert.equal(expectScene, null);
  const r = await K.awaitPickup(fakeApp(), { client: c, scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene, sleep });
  assert.deepEqual(r, { fileId: '90', sceneId: '9', joined: false, newScene: true });
  assert.deepEqual(slept, []);
});

test('pawview not caught up yet', async () => {
  const f = await start({ onScan: (job, s) => { if (s.jobs.length === 2) s.files.push(viewFile('7')); } });
  const { sleep, slept } = sleeper();
  const r = await K.awaitPickup(fakeApp(), { client: client(f), scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene: '7', sleep });
  assert.equal(r.joined, true);
  assert.equal(ops(f, 'metadataScan').length, 2);
  assert.deepEqual(slept, [6000]);
});

test('a job that ages out', async () => {
  const f = await start({ onScan: (job, s) => { s.jobs.pop(); s.files.push(viewFile('7')); } });
  const { sleep, slept } = sleeper();
  const r = await K.awaitPickup(fakeApp(), { client: client(f), scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene: '7', sleep });
  assert.equal(r.joined, true);
  assert.deepEqual(slept, []);
  assert.equal(ops(f, 'findJob').length, 1);
});

test('stop waiting', async () => {
  const f = await start({ onScan: (job) => { job.status = 'RUNNING'; } });
  let cancel = null;
  const app = { task: (label, o) => { assert.equal(label, 'Waiting for Stash'); cancel = o.cancel; return { update() {}, end() {} }; } };
  const sleep = () => { cancel(); return new Promise(() => {}); };   // he stops it while it waits
  await assert.rejects(K.awaitPickup(app, { client: client(f), scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene: '7', sleep }), { code: 'canceled' });
});

/** A library project of clip.mp4 (library-publish.test.mjs's setup) with Stash at f, the view at /pawview. */
async function setup(f, { url = f.url, view = '/pawview' } = {}) {
  const be = M.mockBackend();
  be.files.set(V, bytes());
  be.fileFingerprint = async (p) => ({ size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` });
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  be.packWrite = (dest) => { be.files.set(dest, 'pack'); return { promise: Promise.resolve({ path: dest, size: 4242 }), cancel() {} }; };
  be.packVerify = () => ({ promise: Promise.resolve(), cancel() {} });
  const fo = be.fileOshash.bind(be);   // the mock models no pack entries: 'pack' is a .paw of this video
  be.fileOshash = async (p, o = {}) => (o.entry != null && be.files.get(p) === 'pack' ? OSH : fo(p, o));
  be.stashGraphql = graphqlOver('k1');
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => (o.rows ? 'open' : null);
  app.confirm = async () => false;
  app.project = P.createProject(app);
  app.settings.set('project.newIn', 'appData');
  app.settings.set('paw.folder', 'D:/paw');
  app.settings.set('stash.url', url);
  app.settings.set('paw.viewPath', view);
  assert.equal(await app.project.openPaths([V]), true, JSON.stringify(toasts));
  app.doc.media = { ...app.doc.media, durationMs: 60000, fps: 30 };
  add(app, 1000); add(app, 1500); add(app, 2000);
  assert.equal(await app.project.flush(), true);
  return { be, app, project: app.project, toasts };
}

test('stashInvolved', () => {
  const app = (url, view) => ({ settings: { get: (k) => ({ 'stash.url': url, 'paw.viewPath': view })[k] } });
  const local = { video: { kind: 'local', path: V } }, stash = { video: { kind: 'stash', server: 'x', sceneId: '7' } };
  assert.equal(K.stashInvolved(app('', '/pawview'), stash, ['/pawview']), false);
  assert.equal(K.stashInvolved(app('http://127.0.0.1:9', ''), stash, []), true);
  assert.equal(K.stashInvolved(app('http://127.0.0.1:9', '/pawview'), local, ['/data', '/pawview']), true);
  assert.equal(K.stashInvolved(app('http://127.0.0.1:9', '/pawview'), local, ['/data']), false);
  assert.equal(K.stashInvolved(app('http://127.0.0.1:9', ''), local, ['/data']), false);
});

test('publish: joined, no error', async () => {
  const f = await start({ onScan: (job, s) => s.files.push(viewFile('7')) });
  const { project, toasts } = await setup(f);
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.ok(!toasts.some((t) => t.kind === 'error'), JSON.stringify(toasts));
  assert.equal(ops(f, 'metadataScan').length, 1);
  assert.equal(project.busy, '');
});

test('publish: joined, the remove offer goes through Stash (paw-tghb8 task 14)', async () => {
  const f = await start({ onScan: (job, s) => s.files.push(viewFile('7')) });
  const { be, app, project, toasts } = await setup(f);
  const asked = [];
  app.choose = async (o) => { asked.push(o); return 'delete'; };
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 1);
  assert.match(asked[0].detail, /funscripts beside it stay/);
  assert.equal(ops(f, 'sceneUpdate')[0].variables.input.primary_file_id, '90');
  assert.deepEqual(ops(f, 'deleteFiles')[0].variables.ids, ['11']);
  assert.equal(be.files.has(V), true, 'the local file is not Stash\'s original');
});

test('new scene when Stash had it: stop', async () => {
  // real Stash joins same-fingerprint files to the scene, so a new scene means the bytes, and the oshash, differ
  const f = await start({ onScan: (job, s) => { s.scenes.push({ id: '8', tags: [] }); s.files.push(viewFile('8', 'aaaaaaaaaaaaaaaa')); } });
  const { project, toasts } = await setup(f);
  assert.equal(await project.publish(), true);
  const err = toasts.find((t) => t.kind === 'error');
  assert.ok(err && /clip\.paw/.test(err.msg) && /new Stash scene/.test(err.msg) && /Nothing else was changed/.test(err.msg), JSON.stringify(toasts));
  assert.deepEqual(ops(f, 'sceneUpdate'), []);
  assert.deepEqual(ops(f, 'deleteFiles'), []);
});

test('never picked up', async () => {
  const f = await start();
  const app = { task: () => ({ update() {}, end() {} }), toast: (msg, kind) => toasts.push({ msg, kind }) }, toasts = [];
  const { sleep, slept } = sleeper();
  const c = client(f), pre = { client: c, viewRoot: '/pawview', defaults: {}, expectScene: '7' };
  assert.equal(await K.stashPickup(app, { pre, video: 'clip.mp4', pawPath: 'D:/paw/clip.paw', sleep }), null);
  assert.equal(ops(f, 'metadataScan').length, 3);
  assert.deepEqual(slept, [6000, 6000]);
  const t = toasts.at(-1);
  assert.equal(t.kind, 'error');
  assert.match(t.msg, /Stash didn't add clip\.paw after 3 scans/);
  assert.match(t.msg, /Paw folder/);
  await assert.rejects(K.awaitPickup(app, { client: c, scanPath: '/pawview', viewRoot: '/pawview', name: 'clip.mp4', expectScene: '7', sleep }), { code: 'not_picked_up' });
});

test('an upper-case video extension is found as pawview shows it', async () => {
  const f = await start({ onScan: (job, s) => { s.files.push({ ...viewFile('7'), path: '/pawview/clip.MP4' }); } });
  const app = { task: () => ({ update() {}, end() {} }), toast: (msg, kind) => toasts.push({ msg, kind }) }, toasts = [];
  const pre = { client: client(f), viewRoot: '/pawview', defaults: {}, expectScene: '7' };
  const r = await K.stashPickup(app, { pre, video: 'C:/clips/clip.MP4', pawPath: 'D:/paw/clip.paw', sleep: async () => {} });
  assert.equal(r?.joined, true, JSON.stringify(toasts));
  assert.deepEqual(toasts, []);
});

test('not involved: no Stash server, no request', async () => {
  const f = await start();
  const { project, toasts } = await setup(f, { url: '' });
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.deepEqual(f.seen, []);
});

test('Stash offline before the write: published, and said', async () => {
  const f = await start();
  const { be, project, toasts } = await setup(f);
  be.stashGraphql = async () => { throw Object.assign(new Error('No connection to Stash'), { code: 'offline' }); };
  assert.equal(await project.publish(), true);
  assert.match(toasts.at(-1).msg, /^Published v1 as clip\.paw/);
  assert.match(toasts.at(-1).msg, /No connection to Stash/);
});

test('an empty Paw folder in Stash is found from pawview\'s library and kept, so Publish still asks Stash to add the .paw', async () => {
  const f = await start();
  const set = new Map([['stash.url', f.url], ['paw.viewPath', '']]);
  const app = { backend: { stashGraphql: graphqlOver('k1') }, settings: { get: (k) => set.get(k) ?? '', set: (k, v) => set.set(k, v) } };
  const pre = await K.stashBefore(app, { video: { kind: 'stash' }, oshash: OSH });
  assert.equal(pre?.viewRoot, '/pawview');
  assert.equal(set.get('paw.viewPath'), '/pawview', 'kept, so Settings and the other readers have it');
  assert.equal(pre.expectScene, '7');
});
