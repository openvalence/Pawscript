// A tracked video that was never baked keeps no stroke of its own (doc.axes is empty, the runs play it): its lane stays when
// another axis is added. The real lanes commands on the mock app, through vite's SSR.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
  S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
});
after(() => server?.close());

const start = () => {
  const cmds = C.default, app = M.createMockApp({ commands: cmds, keys: false, doc: { axes: {}, media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } } });
  app.doc.axes = {}; app.doc.activeAxis = 'stroke';
  app.toast = () => {}; app.confirm = async () => true;
  const live = [{ at: 0, pos: 0 }, { at: 1000, pos: 100 }];
  app.liveOf = (axis) => (axis === 'stroke' ? { script: live, spans: [{ t0: 0, t1: 1001, script: live, kind: 'run', id: 'r1' }] } : null);
  return { app, run: (id, args) => cmds.find((c) => c.id === id).run(app, args) };
};

test('the lane of a stroke only a run plays stays when an axis is added', async () => {
  const { app, run } = start();
  assert.deepEqual(S.lanes(app).ids(), ['stroke']);
  await run('lanes.addAxis', { axis: 'roll' });
  assert.deepEqual(S.lanes(app).ids(), ['stroke', 'roll']);
  assert.equal('stroke' in app.doc.axes, false, 'nothing is baked by it');
  await run('lanes.removeAxis', { axis: 'roll' });
  assert.deepEqual(S.lanes(app).ids(), ['stroke']);
  assert.equal(app.doc.activeAxis, 'stroke');
});
