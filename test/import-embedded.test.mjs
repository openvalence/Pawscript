// A multi-axis funscript (funscript 1.1 axes[] / 2.0 channels{}) brought in with Import, or with "Load the file" after it changed
// outside, gives the document every axis in it, as an open does. The next write of that file drops only the copies that were taken.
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

const VIDEO = 'C:/clips/gen.mp4', FUN = 'C:/clips/gen.funscript', A = (at, pos) => ({ at, pos });
const MULTI = JSON.stringify({ version: '1.1', actions: [A(0, 0), A(500, 100), A(1000, 0)], axes: [{ id: 'R1', actions: [A(0, 40), A(500, 60)] }, { id: 'R2', actions: [A(0, 10), A(500, 90)] }] });
async function open(files = {}) {
  const be = M.mockBackend(), m = new Map(), toasts = [];
  be.files.set(VIDEO, 'v');
  for (const [p, t] of Object.entries(files)) be.files.set(p, t);
  const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
  app.toast = (msg, kind, opts) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => (o.rows ? 'open' : 'axis');
  app.confirm = async () => true;
  app.project = P.createProject(app);
  await app.project.openVideo(VIDEO);
  return { app, be, project: app.project, toasts };
}
/** Every axis that is somewhere on disk or in the document after a write: nothing of the file is lost. */
const onDisk = (be) => { const f = JSON.parse(be.files.get(FUN)); return (f.axes || []).map((x) => x.id); };

test('Import of a multi-axis file loads its other axes too, in one undo step', async () => {
  const { app, be, project, toasts } = await open();
  be.files.set('C:/other/theirs.funscript', MULTI);
  assert.equal(await project.importFile('C:/other/theirs.funscript'), true);
  assert.deepEqual(app.doc.axes.roll, [A(0, 40), A(500, 60)]);
  assert.deepEqual(app.doc.axes.pitch, [A(0, 10), A(500, 90)]);
  assert.equal(app.doc.activeAxis, 'stroke');
  assert.match(toasts.at(-1).msg, /into stroke, roll, pitch/);
  app.undo();
  assert.deepEqual(app.doc.axes, {});
});

test('an axis that has points keeps them, and the file beside the video keeps its own copy of that one', async () => {
  const { app, be, project } = await open();
  app.edit('Add point', 'roll', [A(100, 5)]);
  be.files.set(FUN, MULTI);
  assert.equal(await project.importFile(FUN), true);
  assert.deepEqual(app.doc.axes.roll, [A(100, 5)]);
  assert.deepEqual(app.doc.axes.pitch, [A(0, 10), A(500, 90)]);
  assert.ok(await project.exportTo({ axes: ['stroke', 'pitch'] }));
  assert.deepEqual(onDisk(be), ['R1'], 'only the copy that was taken goes');
  assert.deepEqual(JSON.parse(be.files.get('C:/clips/gen.pitch.funscript')).actions, [A(0, 10), A(500, 90)]);
});

test('Load the file after it changed outside: its other axes come along', async () => {
  const { app, be, project } = await open();
  app.edit('Add point', 'stroke', [A(100, 0), A(600, 100)]);
  assert.equal(await project.save(), true);
  await project.close();
  be.files.set(FUN, MULTI);   // another tool wrote it, with two more axes in it
  const toasts = [];
  app.toast = (msg, kind, opts) => { toasts.push({ msg, opts }); };
  await project.openPaths([VIDEO]);
  await toasts.find((t) => t.opts?.action?.label === 'Load the file').opts.action.run();
  assert.deepEqual(Object.keys(app.doc.axes).sort(), ['pitch', 'roll', 'stroke']);
  app.undo();
  assert.deepEqual(app.doc.axes, { stroke: [A(100, 0), A(600, 100)] });
});
