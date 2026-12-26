// Saving, after something went wrong: an undo, Save project as…, a second commit or a canceled close each leave the project as the person sees it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, W;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  W = await server.ssrLoadModule('/src/app/writing.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj', HIST = 'C:/clips/gen.pawhistory';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const projectText = (extra = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: VIDEO, name: 'gen.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100], [2000, 0]] }, ...extra }, null, 2);
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const KINDS = { 'read-only': 'permission_denied', 'disk full': 'io', locked: 'sharing_violation', 'path gone': 'not_found' };
const fail = (what) => { const e = new Error(what); e.code = KINDS[what] || 'io'; return e; };

function mkApp(be, storage = memStorage()) {
  const app = M.createMockApp({ backend: be, storage, doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind, opts) => { toasts.push({ msg, kind, opts }); return toasts.length; };
  app.project = P.createProject(app);
  return { app, toasts, project: app.project };
}
async function opened(be = M.mockBackend(), text = projectText()) {
  if (!be.files.has(VIDEO)) be.files.set(VIDEO, 'v');
  if (!be.files.has(PROJ)) be.files.set(PROJ, text);
  const x = mkApp(be);
  assert.equal(await x.project.openProject(PROJ), true);
  return { be, ...x };
}
const addPoint = (app, at = 3000) => app.edit('Add point', 'stroke', [...app.doc.axes.stroke, { at, pos: 50 }]);
const failProject = (be, what) => { const w = be.writeWithBackup.bind(be); be.writeWithBackup = async (p, ...x) => { if (p === PROJ) throw fail(what); return w(p, ...x); }; return () => { be.writeWithBackup = w; }; };
const pts = (app) => app.doc.axes.stroke.map((p) => p.at);
const LOCK = `${HIST}/lock.json`;

test('a write that failed, then Ctrl+Z back to what the file holds: no "Not written", and the undone edit does not come back at the next open', async () => {
  const { be, app, project } = await opened();
  const gone = [];
  app.dismiss = (id) => gone.push(id);
  failProject(be, 'locked');
  addPoint(app);
  assert.equal(await project.flush(), false);
  assert.ok(project.keptIn);
  app.history.undo();
  assert.equal(app.doc.dirty, false, 'the document is what the file holds');
  await project.flush();
  assert.equal(project.writeError, '');
  assert.ok(gone.length, 'the failure message goes');
  assert.equal(await project.close({ quit: true }), true);
  assert.equal((await be.autosaveList()).length, 0);
  const again = mkApp(be);
  assert.equal(await again.project.openProject(PROJ), true);
  assert.deepEqual(pts(again.app), [1000, 1500, 2000]);
});

test('the tick clears it too, with no edit after the undo', async () => {
  const { be, app, project } = await opened();
  failProject(be, 'locked');
  addPoint(app);
  await project.flush();
  app.history.undo();
  project.startAutosave();
  try { await tick(1300); } finally { project.stopAutosave(); }
  assert.equal(project.writeError, '');
  assert.equal((await be.autosaveList()).length, 0);
});

test('Save project as… after a failed write: the status and the failure message go, and a later failure is said again', async () => {
  const { be, app, toasts, project } = await opened();
  const gone = [];
  app.dismiss = (id) => gone.push(id);
  failProject(be, 'read-only');
  addPoint(app);
  await project.flush();
  const said = () => toasts.filter((t) => /^Could not write/.test(t.msg)).length;
  assert.equal(said(), 1);
  be.saveDialog = async () => 'D:/other/gen2.pawproj';
  assert.equal(await project.saveAs(), true);
  assert.equal(app.doc.dirty, false);
  assert.equal(project.writeError, '');
  assert.ok(gone.length);
  be.writeWithBackup = async () => { throw fail('disk full'); };
  addPoint(app, 4000);
  assert.equal(await project.flush(), false);
  assert.equal(said(), 2);
});
