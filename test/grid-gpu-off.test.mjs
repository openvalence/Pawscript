// paw-l64q: with the GPU turned off (the sidecar's probe: the card cannot be used) T picks no GPU point tracker for its grid:
// canGrid is false, T's message names the CPU route (tracking/commands.js gridBlock), nothing is selected or remembered.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, Q;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  Q = await server.ssrLoadModule('/src/features/tracking/commands.js');
});
after(() => server?.close());

test('paw-rw84: Track (grid) says why it cannot run', () => {
  assert.equal(Q.gridBlock({ canGrid: true, gridTracker: {} }), '');
  assert.equal(Q.gridBlock({ canGrid: false, gridTracker: { id: 'tapnext_points' } }), 'Busy: wait for the current tracker job');
  assert.equal(Q.gridBlock({ canGrid: false, gridTracker: null }), 'Fusion track needs a point tracker (TAPNext++, which needs an NVIDIA or AMD graphics card).');
  // paw-u0ik: with the CPU tracker listed, how to use it instead
  assert.match(Q.gridBlock({ canGrid: false, gridTracker: null, trackers: [{ id: 'lk_box' }] }), / Flow track works without the card, and so does Track part \(\{track.run\}\) on a painted part$/);
});

test('GPU off: no grid tracker, T says why and names the CPU route, nothing remembered; GPU fine: TAPNext++', () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media: { ...M.sampleDoc().media, path: 'C:/v/clip.mp4' } }, keys: false, backend: M.mockBackend() });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.trackers = [{ id: 'lk_box', name: 'Optical flow (box)', roi: 'box', params: [] }, { id: 'tapnext_points', name: 'TAPNext++', roi: 'box', gpu: true, params: [] }];
  tr.trackerId = 'lk_box';
  tr.gpu = { state: 'unsupported', name: 'NVIDIA GeForce GTX 980', reason: 'old' };
  const was = app.settings.get('tracking.lastTracker');
  assert.equal(tr.gridTracker, null);
  assert.equal(tr.canGrid, false);
  assert.match(Q.gridBlock(tr), /^Fusion track is off\. This graphics card \(GTX 980\) is too old for this build\. Flow track works without/);
  tr.gridFrame();
  assert.equal(tr.trackerId, 'lk_box', 'not switched to TAPNext++');
  assert.equal(app.settings.get('tracking.lastTracker'), was, 'nothing remembered');
  tr.trackerId = 'tapnext_points';   // a grayed tracker left selected: not used either
  assert.equal(tr.gridTracker, null);
  tr.gpu = { state: 'ok' };
  assert.equal(tr.gridTracker?.id, 'tapnext_points', 'the GPU fine: TAPNext++');
  tr.destroy();
});

// paw-bunr: Track runs TAPNext++ with its own params and leaves the Tracker panel's pick (the custom tracks', Forward / Backward / Both) alone
test('Track with the pick on another tracker: TAPNext++ runs with its own params, trackerId unchanged', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media: { ...M.sampleDoc().media, path: 'C:/v/clip.mp4' } }, keys: false, backend: M.mockBackend() });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  const P = (key, d) => ({ key, label: key, type: 'int', default: d, min: null, max: null, choices: null });
  tr.trackers = [{ id: 'lk_box', name: 'Optical flow (box)', roi: 'box', params: [] }, { id: 'tapnext_points', name: 'TAPNext++', roi: 'box_or_points', gpu: true, params: [P('size', 512)] }];
  tr.paramsBy = { lk_box: {}, tapnext_points: { size: 777 } };
  tr.trackerId = 'lk_box';
  tr.gpu = { state: 'ok' };
  const got = [];
  tr.runTrack = async (t, range, params) => { got.push([t.id, params.size]); return { canceled: true }; };
  await tr.gridFrame();
  assert.deepEqual(got, [['tapnext_points', 777]]);
  assert.equal(tr.trackerId, 'lk_box', 'the pick did not move');
  tr.destroy();
});
