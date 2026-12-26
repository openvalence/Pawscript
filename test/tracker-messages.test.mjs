// What a failed tracker job says: the tracker's raw errors in words that name the way out (src/features/tracking/errors.js), and
// the refusals before a job starts (a model that is not there, a card the trackers cannot use).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

let server, M, T, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  S = await server.ssrLoadModule('/src/features/models/store.svelte.js');
});
after(() => server?.close());
beforeEach(() => Object.assign(S.models, { info: null, facts: {}, verified: {}, gpu: null, rt: null, ready: true }));

/** Every model on the disk but the files `gone` matches. */
const disk = (gone = /^$/) => Object.assign(S.models, { info: { fake: false }, facts: Object.fromEntries(S.EMBEDDED.models.flatMap((m) => m.files).filter((f) => !gone.test(f.path)).map((f) => [f.path, { exists: true, bytes: f.bytes }])) });
/** An app with a video whose tracker answers `error`. */
function setup(error = '') {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 20000 }], ghosts: [] }, keys: false }), tr = T.trackingFor(app), said = [], sent = [];
  tr.path = tr.videoPath;
  app.toast = (m, kind, o) => { said.push({ m: String(m), kind, button: o?.action?.label, o }); };
  app.backend.sidecar = async (q) => { sent.push(q); return { result: error ? null : { type: 'result' }, error: error || null, canceled: false }; };
  return { app, tr, said, sent };
}

test('a SAM size that is not downloaded: named before the tracker starts, with the button to Settings > Models', async () => {
  disk(/hiera_large/);
  const { tr, said, sent } = setup();
  const q = (model) => ({ cmd: 'track', tracker: 'sam2_mask', params: { model } });
  const r = await tr.job('track', q('large'));
  assert.equal(r.error, 'SAM 2.1 large is not downloaded. Get it in Settings > Models, or pick another model size');
  assert.deepEqual([said[0].m, said[0].button, sent.length], [r.error, 'Models…', 0]);
  assert.equal((await tr.job('track', { cmd: 'track', tracker: 'tapnext_points', params: { shaft_model: 'large' }, groups: [{ shaft: true }] })).error, r.error);
  assert.equal((await tr.job('track', q('small'))).error, null);
  assert.equal((await tr.job('track', { cmd: 'track', tracker: 'tapnext_points', params: { shaft_model: 'large' } })).error, null, 'no shaft measured: the size is not used');
});

test('a file he copied into the models folder himself is seen at the next click', async () => {
  disk(/hiera_large/);
  const { app, tr, sent } = setup(), B = app.backend, q = { cmd: 'track', tracker: 'sam2_mask', params: { model: 'large' } };
  Object.assign(B, { modelsInfo: async () => ({ fake: false }), runtimeStatus: async () => null, modelsScan: async (_d, paths) => paths.map((path) => ({ path, exists: true, bytes: S.EMBEDDED.models.flatMap((m) => m.files).find((f) => f.path === path).bytes })) });
  assert.ok((await tr.job('track', q)).error);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await tr.job('track', q)).error, null); assert.equal(sent.length, 1);
});

test('what the process printed before an error does not name the error', async () => {
  const E = await server.ssrLoadModule('/src/features/tracking/errors.js'), raw = 'ValueError: end_ms must be > start_ms\nsafetensors: unexpected EOF\nurlopen error';
  assert.deepEqual(E.explain(raw), { text: raw, action: null });
});

test('a model file the tracker would fetch: no server name, the way to Settings > Models', async () => {
  const { tr, said } = setup('URLError: <urlopen error Pawscript (shared build) never goes online; blocked a connection to dl.fbaipublicfiles.com. A model file is probably missing>\ntail');
  const r = await tr.job('track', { cmd: 'track' });
  assert.equal(r.error, 'A model file is missing. Download the model in Settings > Models, then try again');
  assert.deepEqual([said[0].m, said[0].button], ['Tracking failed: ' + r.error, 'Models…']);
});

test('no usable card: an old driver, an old card, another runtime and no card at all are told apart', async () => {
  const E = await server.ssrLoadModule('/src/features/tracking/errors.js'), none = { state: 'none' };
  const say = (name, driver, runtime = 'runtime', used = '') => E.gpuWhy(none, { probe: { name, driver, runtime }, runtime: used });
  assert.equal(say('NVIDIA GeForce RTX 4090', '32.0.15.6636'), 'The driver of this graphics card (RTX 4090) is too old (566.36). Install NVIDIA driver 580 or newer, then restart the PC.');
  assert.match(say('NVIDIA GeForce GTX 1660 Ti', '31.0.15.636'), /too old \(506\.36\)/, 'a short last part');
  assert.match(say('NVIDIA GeForce RTX 3060', ''), /too old or not working\. Install NVIDIA driver 580/);
  assert.match(say('NVIDIA GeForce RTX 3060', '32.0.15.8180'), /although its driver \(581\.80\) is new enough\. Restart the PC/);
  assert.match(say('AMD Radeon RX 9070 XT', '32.0.21025.1', 'runtime-rocm'), /\(Radeon RX 9070 XT\) is too old or not working\. Install AMD Adrenalin 26\.11\.2 or newer/);
  for (const n of ['NVIDIA GeForce GTX 1060 6GB', 'NVIDIA GeForce GTX 980', 'NVIDIA TITAN V', 'AMD Radeon RX 6800 XT', 'Radeon RX 580 Series', 'NVIDIA GeForce GTX 1060M', 'AMD Radeon RX 6800M', 'AMD Radeon PRO W6800']) assert.match(say(n, ''), /is too old for the trackers\.$/, n);
  assert.match(say('AMD Radeon RX 9070 XT', '', 'runtime-rocm', 'runtime'), /needs the AMD \(ROCm\) runtime, and another one is in use\. Change it in Settings > Models/);
  for (const n of ['NVIDIA GeForce GTX 1650 Ti', 'NVIDIA GeForce RTX 5060 Ti', 'AMD Radeon RX 7600M XT', 'NVIDIA RTX 6000 Ada Generation', 'AMD Radeon PRO W7800']) assert.doesNotMatch(say(n, ''), /is too old for the trackers/, n);
  assert.equal(say('AMD Radeon(TM) 890M Graphics', '32.0.21025.1'), 'The trackers do not run on this graphics card (Radeon 890M Graphics). They need a Radeon RX 7000 or RX 9000, or an NVIDIA GTX 16 or RTX card.', 'no word of an NVIDIA driver');
  assert.match(E.gpuWhy(none, {}), /^No graphics card the trackers can use was found\.$/);
  const apu = { name: null, runtime: 'runtime', adapters: [{ name: 'AMD Radeon 780M Graphics', driver: '' }] };
  assert.match(E.gpuWhy(none, { probe: apu, runtime: 'runtime' }), /\(Radeon 780M Graphics\) needs the AMD \(ROCm\) runtime/);
  assert.match(E.gpuWhy(none, { probe: apu, runtime: 'runtime-rocm' }), /Install AMD Adrenalin/);

  // in the app: the panel's note and T name the driver
  const { tr } = setup(), Q = await server.ssrLoadModule('/src/features/tracking/commands.js');
  Object.assign(tr, { gpu: none, trackers: [{ id: 'tapnext_points', gpu: true, params: [] }, { id: 'lk_box', params: [] }] });
  S.models.gpu = { name: 'NVIDIA GeForce RTX 4090', driver: '32.0.15.6636', runtime: 'runtime', adapters: [] };
  assert.match(tr.gpuNote, /RTX 4090\) is too old \(566\.36\)/);
  assert.match(Q.gridBlock(tr), /^Fusion track is off\. The driver of this graphics card/);
});

test('without a usable card nothing asks for a model download: T, Describe and Suggest give the reason', async () => {
  const B = await server.ssrLoadModule('/src/features/models/boot.js'), H = (await server.ssrLoadModule('/src/features/models/health.js')).default;
  const { app, tr, said, sent } = setup();
  disk(/./); S.models.ready = false;
  Object.assign(app.backend, { modelsInfo: async () => ({ fake: false }), runtimeStatus: async () => null, modelsScan: async () => [] });
  const T1 = B.needModels(() => 'ran');
  assert.equal(T1(app), false); assert.equal(said.at(-1).m, B.SAY); assert.ok(H[0].read(app));
  assert.equal(B.needsTagger(app), B.SAY_TAGGER);
  Object.assign(tr, { gpu: { state: 'none' }, describeParams: [] });
  const n = said.length;
  assert.equal(T1(app), 'ran', 'the command says why itself (gridBlock)'); assert.equal(H[0].read(app), null, 'no Download in the status bar');
  assert.equal(said.length, n);
  const r = await tr.sceneJob(0, 'describe');
  assert.equal(r.error, 'Describe and Suggest need the graphics card. No graphics card the trackers can use was found.');
  assert.deepEqual([said.at(-1).m, said.at(-1).button, sent.length], [r.error, undefined, 0]);
  assert.equal((await tr.sceneJob(0, 'describe', { write: false })).error, r.error, 'another feature gets the words, no toast');
  assert.equal(said.length, n + 1);
});

test('a job that needs CUDA on a PC without it: in words, and the features that stop asking after it still do', async () => {
  const E = await server.ssrLoadModule('/src/features/tracking/errors.js');
  const { PERMANENT } = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
  assert.match(E.explain('RuntimeError: throb needs a CUDA GPU (SAM on the CPU takes minutes)').text, PERMANENT);
  for (const raw of ['RuntimeError: describe needs a CUDA GPU (no CPU fallback)', 'RuntimeError: suggest_groups needs a CUDA GPU (the describe tagger; no CPU fallback)']) assert.equal(E.explain(raw).text, 'This job needs an NVIDIA or AMD graphics card that the trackers can use');
});

test('a damaged model file: the way to Verify files, no PyTorch text', async () => {
  const { app, tr, said } = setup('RuntimeError: PytorchStreamReader failed reading zip archive: failed finding central directory. This is an internal miniz error. If you are seeing this error, there is a high likelihood that your checkpoint file is corrupted.\ntail');
  const r = await tr.job('track', { cmd: 'track' }), ran = [];
  assert.equal(r.error, 'A model file is damaged. Press Verify files in Settings > Models, then Re-download at the one it marks');
  app.commands.run = (id) => ran.push(id);
  assert.equal(said[0].button, 'Verify files'); said[0].o.action.run(); assert.deepEqual(ran, ['models.verify']);
});

test('a job refused for graphics memory: only advice that changes something', async () => {
  const E = await server.ssrLoadModule('/src/features/tracking/errors.js');
  const raw = "This needs about 4 GB of graphics memory and only 2.4 GB is free. Set the tracker's Model input size to 256, or lower Frames per forward call or the points, then track again.";
  const say = (tracker, params) => E.explain(raw, { cmd: 'track', tracker, params }).text, head = 'This needs about 4 GB of graphics memory, and only 2.4 GB can be used now. Close other programs that use the graphics card';
  assert.equal(say('tapnext_points', { model: '256', chunk: 8 }), head + ', or set Frames per forward call to 4 in the cog beside Fusion track, then try again');
  assert.equal(say('tapnext_points', { model: 'auto', chunk: 8 }), say('tapnext_points', { model: '256', chunk: 8 }), 'Auto is at 256 already when a job is refused');
  assert.equal(say('tapnext_points', { model: '256', chunk: 4 }), head + ', then try again');
  assert.equal(say('sam2_mask', { model: 'small' }), head + ', then try again');
});

test('a tracker that crashed: what happened and what to do, the exit code only in the bug report', async () => {
  const src = readFileSync(new URL('../src/lib/sidecar.js', import.meta.url), 'utf8');
  for (const raw of ['The tracker stopped with code -1073741819', 'The tracker was closed before it finished', 'The tracker finished without a result']) {
    assert.ok(src.includes(raw.replace(/-?\d+$/, '')), 'the words lib/sidecar.js gives: ' + raw);
    const { tr, said } = setup(raw + '\nlast line it printed'), r = await tr.job('track', { cmd: 'track' });
    assert.equal(r.error, 'The tracker stopped unexpectedly. Try again, it starts by itself. If it stops again, restart Pawscript\nlast line it printed');
    assert.deepEqual([said[0].m, said[0].button], ['Tracking failed: ' + r.error.split('\n')[0], 'Show']);
  }
});

test('a timeout names the setting by its label and the time that was really waited', async () => {
  const { SCHEMA } = await server.ssrLoadModule('/src/app/settings.svelte.js'), P = await server.ssrLoadModule('/src/lib/progress.js');
  assert.deepEqual([30, 60, 90, 120, 150, 600].map((s) => P.timeWords(s * 1000)), ['30 seconds', '1 minute', '90 seconds', '2 minutes', '2.5 minutes', '10 minutes']);
  const { app, tr } = setup();
  app.backend.sidecar = () => new Promise(() => {}); app.backend.cancelSidecar = () => {};
  app.settings.set('tracking.stallTimeoutS', 0.05);
  for (const [key, r] of [['tracking.stallTimeoutS', await tr.job('track', { cmd: 'track' })], ['tracking.describeTimeoutS', await tr.job('describe', { cmd: 'describe' }, { timeoutMs: 50 })]]) {
    assert.ok(r.error.includes(`The limit is ${SCHEMA[key].label} in Settings > ${SCHEMA[key].group}`), r.error);
    assert.doesNotMatch(r.error, /tracking\.|sidecar/);
  }
});

test('T without a card: the reason stays as long as an error, and names Flow track', async () => {
  const { app, tr, said } = setup(), T1 = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default.find((c) => c.id === 'track.gridFrame');
  Object.assign(tr, { listed: true, gpu: { state: 'none' }, trackers: [{ id: 'tapnext_points', gpu: true, params: [] }, { id: 'lk_box', params: [] }] });
  await T1.run(app);
  assert.match(said[0].m, /^Fusion track is off\. No graphics card the trackers can use was found\. Flow track works without the card, and so does Track part/);
  assert.deepEqual([said[0].kind, said[0].o.timeout], ['warn', 1000 * app.settings.get('ui.toastErrorS')]);
});
