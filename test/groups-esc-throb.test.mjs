// Escape closes the Groups tool while a background Throbbing / Winking mask job runs (owner 'throb', which Escape does not
// cancel since 23af374e): it fell to edit.escape and wiped his selection, then his I-O range. Real key dispatch, mock app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, T, GS, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
  C = await server.ssrLoadModule('/src/features/tracking/commands.js');
});
after(() => server?.close());

function open() {
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: 20000, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ commands: C.default, doc: { axes: { stroke: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }] }, activeAxis: 'stroke', ghosts: [], shots: [{ start_ms: 0, end_ms: 20000 }], media }, keys: false, backend: M.mockBackend() });
  const tr = app.tracking = T.trackingFor(app);
  app.loadBlocks({}); app.toast = () => {};
  tr.openVideo(media.path);
  app.mode = 'track';
  const G = GS.groupsFor(app);
  G.toggle(true);
  return { app, tr, G };
}
const esc = (app) => app.commands.handleKey({ key: 'Escape', code: 'Escape', target: null, timeStamp: Date.now(), preventDefault() {}, stopPropagation() {} });

for (const owner of ['throb', 'api']) {
  test(`a background job (owner '${owner}'): one Escape closes Groups, the I-O range stays`, () => {
    const { app, tr, G } = open();
    const range = { start: 0, end: 500 };
    app.doc.range = range;
    tr.busy = owner; tr.owner = owner;
    let canceled = 0; tr.cancel = () => { canceled++; };
    esc(app);
    assert.equal(G.on, false, 'Groups closed');
    assert.equal(canceled, 0, 'the job is not canceled');
    assert.deepEqual(app.doc.range, range);
  });
}

test('his own Track running: Escape cancels it first, Groups stays open', () => {
  const { app, tr, G } = open();
  tr.busy = 'track'; tr.owner = ''; tr.taskJob = true;
  let canceled = 0; tr.cancel = () => { canceled++; };
  esc(app);
  assert.equal(canceled, 1);
  assert.equal(G.on, true);
});
