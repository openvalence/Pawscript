// Bug hunt (cross-5 f1): the stroke axis drawn in a project is the project's: opening it where these settings never saw the
// video (moved, another drive letter, the other PC) keeps it, and opening project B in the same window never writes B's axis
// under A's video. The store's $effect on app.doc.media.path is called by hand (SSR runs no effects).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, P, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, P, T] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const AX = { x0: 0.4, y0: 0.4, x1: 0.6, y1: 0.65 }, AXB = { x0: 0.2, y0: 0.3, x1: 0.7, y1: 0.8 };
const projectText = (video, tracking) => JSON.stringify({ format: 'pawproj', version: 3, media: { path: video, name: 'v.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100], [2000, 0]] }, ...(tracking ? { tracking } : {}) }, null, 2);
function start(be, storage) {
  const app = M.createMockApp({ backend: be, storage, doc: {}, keys: false });
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => false;
  const tr = T.trackingFor(app); app.tracking = tr;
  app.project = P.createProject(app);
  return { app, tr, project: app.project };
}
const effect = (app, tr) => tr.openVideo(app.doc.media?.path || null);   // the store's $effect on app.doc.media.path

test('a project whose video is at a path these settings never saw keeps its own axis', async () => {
  const be = M.mockBackend();
  be.files.set('D:/moved/v.mp4', 'v');
  be.files.set('D:/moved/v.pawproj', projectText('D:/moved/v.mp4', { axis: AX, axisMode: 'custom' }));
  const { app, tr, project } = start(be, memStorage());
  assert.equal(await project.openProject('D:/moved/v.pawproj'), true);
  effect(app, tr);
  assert.deepEqual([tr.axis, tr.axisMode], [AX, 'custom'], 'the project axis survives opening');
  assert.deepEqual(app.settings.get('tracking.axis:D:/moved/v.mp4', null)?.axis, AX, 'and is the video\'s from now on');
});

test('opening project B in the same app keeps A\'s video key and gives B its own axis', async () => {
  const be = M.mockBackend(), storage = memStorage();
  be.files.set('C:/a/a.mp4', 'v'); be.files.set('C:/a/a.pawproj', projectText('C:/a/a.mp4', { axis: AX, axisMode: 'custom' }));
  be.files.set('C:/b/b.mp4', 'v'); be.files.set('C:/b/b.pawproj', projectText('C:/b/b.mp4', { axis: AXB, axisMode: 'custom' }));
  const { app, tr, project } = start(be, storage);
  assert.equal(await project.openProject('C:/a/a.pawproj'), true); effect(app, tr);
  tr.setAxis(AX);
  assert.deepEqual(app.settings.get('tracking.axis:C:/a/a.mp4', null)?.axis, AX);
  assert.equal(await project.openProject('C:/b/b.pawproj', { force: true }), true); effect(app, tr);
  assert.deepEqual(app.settings.get('tracking.axis:C:/a/a.mp4', null)?.axis, AX, "A's video key still holds A's axis");
  assert.deepEqual(tr.axis, AXB, 'B has its own axis');
});

test('a project with no tracking block: the video\'s axis from the settings, as before', async () => {
  const be = M.mockBackend(), storage = memStorage();
  be.files.set('C:/c/c.mp4', 'v'); be.files.set('C:/c/c.pawproj', projectText('C:/c/c.mp4', null));
  const { app, tr, project } = start(be, storage);
  app.settings.set('tracking.axis:C:/c/c.mp4', { axis: AXB, mode: 'custom' });
  assert.equal(await project.openProject('C:/c/c.pawproj'), true); effect(app, tr);
  assert.deepEqual([tr.axis, tr.axisMode], [AXB, 'custom']);
});

// paw-rwp3t: Locate video / Replace the video (player.relink) points the same document at another file after its load; the
// project's axis goes with it (and is that file's from now on), it is not swapped for the new path's settings (none)
test('Locate video on a project whose video moved keeps the project axis', async () => {
  const be = M.mockBackend(), storage = memStorage();
  be.files.set('D:/new/v.mp4', 'v');
  be.files.set('D:/p/v.pawproj', projectText('C:/gone/v.mp4', { axis: AX, axisMode: 'custom' }));
  const { app, tr, project } = start(be, storage);
  assert.equal(await project.openProject('D:/p/v.pawproj'), true); effect(app, tr);
  assert.deepEqual(tr.axis, AX);
  app.doc.media = { ...app.doc.media, path: 'D:/new/v.mp4' }; effect(app, tr);   // what player.relink() does
  assert.deepEqual([tr.axis, tr.axisMode], [AX, 'custom'], 'the axis survives the relink');
  assert.deepEqual(app.settings.get('tracking.axis:D:/new/v.mp4', null)?.axis, AX, 'and is the new file\'s');
  // a later document load still takes its own video's axis, not the carried one
  be.files.set('C:/c/c.mp4', 'v'); be.files.set('C:/c/c.pawproj', projectText('C:/c/c.mp4', null));
  assert.equal(await project.openProject('C:/c/c.pawproj', { force: true }), true); effect(app, tr);
  assert.equal(tr.axis, null);
});
