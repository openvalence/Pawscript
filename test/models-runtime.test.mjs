// paw-vdb3.3: the runtime choice in the models store: the GPU probe's pick, the user's override (models.runtime), an
// unpublished runtime refused, the chosen one fetched. The store is a .svelte.js module, loaded through vite's SSR transform.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, S, Settings;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  S = await server.ssrLoadModule('/src/features/models/store.svelte.js');
  Settings = (await server.ssrLoadModule('/src/app/settings.svelte.js')).Settings;
});
after(() => server?.close());

// the shipped manifest publishes runtime-rocm (uploaded 2026-11-19); these tests set it unpublished while they run
const unpublished = (fn) => async () => { const e = S.EMBEDDED.models.find((m) => m.id === 'runtime-rocm'), was = e.hosted; e.hosted = false; try { await fn(); } finally { e.hosted = was; } };
const RT = (id, o = {}) => ({ id, installed: null, python: false, zip: false, ...o });
const AMD = { adapters: [], runtime: 'runtime-rocm', name: 'AMD Radeon RX 9070 XT', vram: 16e9 };
const NV = { adapters: [], runtime: 'runtime', name: 'NVIDIA GeForce RTX 4090', vram: 24e9 };
function boot({ probe, runtimes }) {
  const mem = {};
  const calls = { download: [], unpack: 0, removed: [], changed: 0 };
  const backend = {
    gpuProbe: async () => probe,
    modelsInfo: async () => ({ defaultDir: 'C:/app/trackers', exists: false, free: 9e12 }),
    runtimeStatus: async () => ({ portable: true, dir: 'C:/app', runtimes }),
    modelsScan: async () => [],
    modelsDownload: async (id, base, dir, files) => { calls.download.push({ dir, files: files.map((f) => f.path) }); },
    runtimeUnpack: async () => { calls.unpack++; },
    portableStatus: async () => ({ state: 'ready' }),
    runtimeRemove: async (id) => { calls.removed.push(id); },
    modelsChanged: async () => { calls.changed++; },
  };
  const app = { backend, settings: new Settings({ getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } }) };
  S.models.gpu = null; S.models.error = ''; S.models.job = null;
  return { app, calls };
}

test('an AMD card with the AMD runtime unpublished: the CUDA runtime is the pick, and is the one to download', unpublished(async () => {
  const { app } = boot({ probe: AMD, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  await S.refresh(app);
  const c = S.choice(app);
  assert.deepEqual([c.id, c.why, c.note], ['runtime', 'AMD Radeon RX 9070 XT found', 'AMD (ROCm) runtime not published yet']);
  assert.equal(S.needsRuntime(app), true);
}));

test('an AMD card with the AMD runtime published: the AMD runtime is the pick, and is the one to download', async () => {
  const { app } = boot({ probe: AMD, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  await S.refresh(app);
  assert.equal(S.choice(app).id, 'runtime-rocm');
  assert.equal(S.needsRuntime(app), true);
});

test('an AMD runtime that is on the disk is the pick for an AMD card, and nothing is downloaded', unpublished(async () => {
  const { app } = boot({ probe: AMD, runtimes: [RT('runtime'), RT('runtime-rocm', { python: true, installed: 'runtime-rocm pending' })] });
  await S.refresh(app);
  assert.equal(S.choice(app).id, 'runtime-rocm');
  assert.equal(S.needsRuntime(app), false, 'unpublished: never needed');
}));

test('choosing an unpublished runtime that is not on the disk is refused and the setting goes back', unpublished(async () => {
  const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime', { python: true, installed: 'x' }), RT('runtime-rocm')] });
  await S.refresh(app);
  app.settings.set('models.runtime', 'runtime-rocm');
  assert.equal(await S.runtimeChosen(app), false);
  assert.equal(app.settings.get('models.runtime'), '');
  assert.match(S.models.error, /AMD \(ROCm\) runtime is not published yet/);
  assert.deepEqual(calls.download, []);
}));

test('choosing the CUDA runtime on an AMD PC downloads runtime.zip beside the exe and unpacks it', async () => {
  const { app, calls } = boot({ probe: AMD, runtimes: [RT('runtime-rocm', { python: true }), RT('runtime')] });
  await S.refresh(app);
  app.settings.set('models.runtime', 'runtime');
  assert.equal(await S.runtimeChosen(app), true);
  assert.deepEqual(calls.download, [{ dir: 'C:/app', files: ['runtime.zip'] }]);
  assert.equal(calls.unpack, 1);
  assert.ok(calls.changed >= 1, 'the shell drops its idle tracker');
  assert.equal(S.models.job, null);
});

test('a finished model shows as installed while the next one still downloads', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime', { zip: true }), RT('runtime-rocm')] });
  const got = new Set(), seen = [];
  app.backend.modelsScan = async (dir, paths) => paths.map((path) => ({ path, exists: got.has(path), bytes: got.has(path) ? S.EMBEDDED.models.flatMap((m) => m.files).find((f) => f.path === path).bytes : 0 }));
  app.backend.modelsDownload = async (id, base, dir, files) => { seen.push(Object.values(S.models.facts).filter((f) => f.exists).length); for (const f of files) got.add(f.path); };
  await S.refresh(app);
  const ids = S.EMBEDDED.models.filter((m) => m.required && m.kind !== 'runtime').map((m) => m.id);
  assert.equal(await S.download(app, ids), true);
  assert.deepEqual(seen, ids.map((_, k) => k), 'one more on the disk at each model');
});

test('the room for everything picked is asked for before the first file comes', async () => {
  const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  const asked = [];
  app.backend.modelsRoom = async (items) => { asked.push(items); throw Object.assign(new Error('The download needs 8.4 GB'), { code: 'disk_full' }); };
  await S.refresh(app);
  const ids = S.EMBEDDED.models.filter((m) => m.required && m.id !== 'runtime-rocm').map((m) => m.id);
  assert.equal(await S.download(app, ids), false);
  assert.equal(S.models.error, 'The download needs 8.4 GB');
  assert.deepEqual([calls.download, calls.unpack, asked.length], [[], 0, 1]);
  assert.deepEqual([asked[0][0].dir, asked[0][0].files[0].path, asked[0].length], ['C:/app', 'runtime.zip', ids.length]);
  assert.ok(asked[0].slice(1).every((x) => x.dir === 'C:/app/trackers' && x.files.every((f) => f.bytes > 0 && f.sha256)));
});

test('after an update the older runtime is enough to go on with: Not now opens the app, the next start asks again', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime', { python: true, installed: 'runtime 2026-11-18' }), RT('runtime-rocm')] });
  const { firstStartDone } = await server.ssrLoadModule('/src/features/models/first-start.js');
  const mem = { 'pawscript.settings': JSON.stringify({ 'models.setupDone': true }) }, session = {};
  const start = () => firstStartDone({ backend: app.backend, storage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } } }, null);
  app.settings.set('models.setupDone', true);
  await S.refresh(app);
  assert.equal(S.olderRuntime(app), true);
  globalThis.sessionStorage = { getItem: (k) => session[k] ?? null };
  try {
    await assert.rejects(start, 'no answer yet: the screen is put up (no document here)');
    session[S.LATER] = '1';
    assert.equal(await start(), true);
  } finally { delete globalThis.sessionStorage; }
});

test('the first-start screen only records the choice (fetch: false), and the other runtime on disk can be removed', async () => {
  const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime'), RT('runtime-rocm', { python: true })] });
  await S.refresh(app);
  assert.equal(await S.runtimeChosen(app, { fetch: false }), true);
  assert.deepEqual(calls.download, []);
  assert.equal(await S.removeRuntime(app, 'runtime'), false, 'never the chosen one');
  assert.equal(await S.removeRuntime(app, 'runtime-rocm'), true);
  assert.deepEqual(calls.removed, ['runtime-rocm']);
});

test('Verify after Check for updates: an intact older file with an update is not called damaged', async () => {
  const { rowState, isRuntime, isManual, isHosted } = await server.ssrLoadModule('/src/features/models/logic.js');
  const m = S.EMBEDDED.models.find((x) => !isRuntime(x) && !isManual(x) && isHosted(x) && x.files.length && x.files.every((f) => f.sha256));
  const newer = { ...m, files: m.files.map((f) => ({ ...f, sha256: 'f'.repeat(64) })) };   // the server's manifest: same paths, newer hashes
  Object.assign(S.models, { fetched: { ...S.EMBEDDED, models: S.EMBEDDED.models.map((x) => (x.id === m.id ? newer : x)) }, facts: Object.fromEntries(m.files.map((f) => [f.path, { path: f.path, exists: true, bytes: f.bytes }])), verified: {}, job: null, message: '', error: '' });
  const app = { settings: { get: () => '' }, backend: { modelsVerify: async (id, dir, paths) => Object.fromEntries(paths.map((p) => [p, m.files.find((f) => f.path === p).sha256])) } };
  try {
    await S.verify(app);
    assert.equal(rowState(S.list().find((r) => r.model.id === m.id), S.models.facts, S.models.verified), 'update');
    assert.equal(S.models.message, 'Every file checks out');
    S.models.verified = { ...S.models.verified, [m.files[0].path]: '0'.repeat(64) };   // control: a file matching neither is damaged
    app.backend.modelsVerify = async (id, dir, paths) => ({ ...Object.fromEntries(paths.map((p) => [p, m.files.find((f) => f.path === p).sha256])), [m.files[0].path]: '0'.repeat(64) });
    await S.verify(app);
    assert.equal(S.models.message, `Damaged: ${m.title} (Re-download)`);
  } finally { Object.assign(S.models, { fetched: null, facts: {}, verified: {}, message: '', error: '' }); }
});

test('removing a runtime is a job while it runs (26,000 files): the list is busy, a second Remove waits', async () => {
  const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime'), RT('runtime-rocm', { python: true })] });
  await S.refresh(app);
  let seen = null, release;
  app.backend.runtimeRemove = (id) => { seen = S.models.job; calls.removed.push(id); return new Promise((r) => (release = r)); };
  const first = S.removeRuntime(app, 'runtime-rocm');
  assert.equal(seen?.title, 'Removing the AMD (ROCm) runtime');
  assert.equal(await S.removeRuntime(app, 'runtime-rocm'), false, 'one removal at a time');
  release();
  assert.equal(await first, true);
  assert.equal(S.models.job, null);
  assert.deepEqual(calls.removed, ['runtime-rocm']);
});

test('paw-628y: a runtime half downloaded: the total before Download counts what is there; the message goes with the next action', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  const zip = S.EMBEDDED.models.find((m) => m.id === 'runtime').files[0], asked = [];
  app.backend.modelsScan = async (dir, paths) => { asked.push(dir); return dir === 'C:/app' ? paths.map((path) => ({ path, exists: false, bytes: 0, part: path === zip.path ? 178e6 : 0 })) : []; };
  await S.refresh(app);
  assert.ok(asked.includes('C:/app'), 'the runtime is looked for beside the exe, not in the models folder');
  assert.equal(S.plan(['runtime'], app).bytes, zip.bytes - 178e6);
  S.models.message = 'SAM 2.1 base+: 1 file removed';
  await S.setFolder(app, 'D:/models');
  assert.equal(S.models.message, '', 'another folder: the last message was about the old one');
});

test('paw-bu73p: a model that is not on the server yet is never fetched; its files can be brought, and a row says so', async () => {
  const m = S.EMBEDDED.models.find((x) => x.id === 'vjepa2.1-b'), was = m.hosted;
  try {
    m.hosted = false;
    const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime', { python: true })] });
    await S.download(app, [m.id]);
    assert.deepEqual(calls.download, []);
    const { render } = await server.ssrLoadModule('svelte/server');
    const row = async () => { await S.refresh(app); const h = render((await server.ssrLoadModule('/src/features/models/ModelsList.svelte')).default, { props: { app } }).body; return h.slice(h.indexOf(`data-model-id="${m.id}"`)).split('data-testid="model-row"')[1]; };
    let r = await row();
    assert.match(r, /Not published yet/); assert.match(r, /Choose files/); assert.doesNotMatch(r, /model-download/);
    delete m.hosted;
    r = await row();
    assert.match(r, /model-download/); assert.doesNotMatch(r, /Not published yet/);
    await S.download(app, [m.id]);
    assert.deepEqual(calls.download.flatMap((d) => d.files), m.files.map((f) => f.path));
  } finally { m.hosted = was; }
});

test('no card the trackers run on: the runtime alone is ticked, and its models are neither needed nor missed', async () => {
  const { app } = boot({ probe: { adapters: [{ vendor: 0x8086, name: 'Intel(R) UHD Graphics', vram: 1e8, software: false }], runtime: 'runtime', name: null, vram: 0 }, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  S.models.picked = {};
  await S.refresh(app);
  assert.deepEqual(S.pickedIds(app), ['runtime']);
  assert.equal(S.models.ready, true, 'nothing asks for models that could not run');
  S.models.picked = { 'tapnext-256': true };
  assert.deepEqual(S.pickedIds(app), ['tapnext-256', 'runtime'], 'ticked by hand: fetched');
  S.models.picked = {};
  S.models.gpu = NV;
  await S.refresh(app);
  assert.equal(S.models.ready, false, 'the same PC with a card in it');
  const needed = S.EMBEDDED.models.filter((m) => m.required && m.id !== 'runtime-rocm').map((m) => m.id);
  assert.deepEqual(S.pickedIds(app).filter((id) => !S.RECOMMENDED.includes(id)), needed);
});

test('the picture model is ticked before anybody chose, and stays off once unticked', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime'), RT('runtime-rocm')] });
  const e = S.EMBEDDED.models.find((m) => m.id === 'vjepa2.1-b'), was = e.hosted;
  e.hosted = true;
  try {
    S.models.picked = {};
    await S.refresh(app);
    assert.ok(S.pickedIds(app).includes('vjepa2.1-b'));
    S.models.picked = { 'vjepa2.1-b': false };
    assert.ok(!S.pickedIds(app).includes('vjepa2.1-b'));
  } finally { e.hosted = was; S.models.picked = {}; }
});

test('a chosen runtime that never came: with the other one on the disk, Not now opens the app', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime', { python: true, installed: 'x' }), RT('runtime-rocm')] });
  const { firstStartDone } = await server.ssrLoadModule('/src/features/models/first-start.js');
  const mem = { 'pawscript.settings': JSON.stringify({ 'models.setupDone': true, 'models.runtime': 'runtime-rocm' }) }, session = { [S.LATER]: '1' };
  app.settings.set('models.runtime', 'runtime-rocm');
  await S.refresh(app);
  assert.equal(S.needsRuntime(app), true);
  assert.equal(S.olderRuntime(app), false, 'it is no older version');
  assert.equal(S.canGoOn(app), true);
  globalThis.sessionStorage = { getItem: (k) => session[k] ?? null };
  try {
    assert.equal(await firstStartDone({ backend: app.backend, storage: { getItem: (k) => mem[k] ?? null, setItem: () => {} } }, null), true);
  } finally { delete globalThis.sessionStorage; }
  models0(app);
  await S.refresh(app);
  assert.equal(S.canGoOn(app), false, 'no runtime at all: it has to come first');
});
const models0 = (app) => { app.backend.runtimeStatus = async () => ({ portable: true, dir: 'C:/app', runtimes: [RT('runtime'), RT('runtime-rocm')] }); };

test('switching the runtime in Settings: an unpack that failed says why', async () => {
  const { app } = boot({ probe: AMD, runtimes: [RT('runtime-rocm', { python: true }), RT('runtime')] });
  await S.refresh(app);
  app.settings.set('models.runtime', 'runtime');
  for (const state of ['failed', 'refused']) {
    app.backend.portableStatus = async () => ({ state, message: 'The drive is full' });
    assert.equal(await S.runtimeChosen(app), false);
    assert.equal(S.models.error, 'The drive is full');
    assert.equal(S.models.job, null);
  }
});

test('Cancel while a finished file is being checked: the next model is not started', async () => {
  const { app, calls } = boot({ probe: NV, runtimes: [RT('runtime', { zip: true }), RT('runtime-rocm')] });
  const get = app.backend.modelsDownload;
  app.backend.modelsCancel = async () => true;
  app.backend.modelsDownload = async (...a) => { await get(...a); S.cancel(app); };   // the shell checks the file to its end and keeps it
  await S.refresh(app);
  const ids = S.EMBEDDED.models.filter((m) => m.required && m.kind !== 'runtime').map((m) => m.id);
  assert.ok(ids.length > 1);
  assert.equal(await S.download(app, ids), false);
  assert.equal(calls.download.length, 1);
  assert.match(S.models.error, /^Canceled/);
});

test('Cancel in Verify files or Choose files says nothing about a download', async () => {
  const { app } = boot({ probe: NV, runtimes: [RT('runtime', { python: true }), RT('runtime-rocm')] });
  app.backend.modelsVerify = app.backend.modelsImport = async () => { throw { code: 'canceled', message: 'Canceled' }; };
  await S.refresh(app);
  await S.verify(app);
  assert.equal(S.models.error, 'Canceled');
  const f = S.EMBEDDED.models.find((m) => m.kind !== 'runtime').files[0].path.split('/').pop();
  await S.importFiles(app, [`D:/x/${f}`]);
  assert.equal(S.models.error, 'Canceled');
});
