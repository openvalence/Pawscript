// paw-8cr0 (bug hunt #81): Remove axis while that lane is active, then Undo and Redo: the active axis is a lane that exists,
// so the next point key does not bring the removed lane back. The real lanes commands on the mock app, through vite's SSR.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
});
after(() => server?.close());

test('redo of Remove axis leaves the active axis on a lane that exists', async () => {
  const cmds = C.default, run = (id, args) => cmds.find((c) => c.id === id).run(app, args);
  const app = M.createMockApp({ commands: cmds, keys: false, doc: { axes: { stroke: [{ at: 0, pos: 0 }, { at: 1000, pos: 100 }], twist: [{ at: 500, pos: 40 }] }, activeAxis: 'twist',
    media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } } });
  app.toast = () => {}; app.confirm = async () => true;
  await run('lanes.removeAxis', { axis: 'twist' });
  assert.deepEqual(Object.keys(app.doc.axes), ['stroke']);
  assert.equal(app.doc.activeAxis, 'stroke');
  app.undo();
  assert.equal(app.doc.activeAxis, 'twist', 'undo: back on the lane that came back');
  app.redo();
  assert.equal(app.doc.activeAxis, 'stroke', 'redo: on a lane that exists');
  assert.equal(app.doc.selection.axis, 'stroke');
  await app.player.seek?.(2000);
  run('lanes.point5');
  assert.deepEqual(Object.keys(app.doc.axes), ['stroke'], 'a point key does not bring the removed lane back');
});
