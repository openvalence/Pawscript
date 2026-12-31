// A video dropped with a funscript beside it, opened as Edit in a library project. Its file has no save path
// (project.svelte.js #load clears it, nothing is written beside the video), and the status bar's origin line split that path:
// "Cannot read properties of null (reading 'split')".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, Bar, render;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  Bar = (await server.ssrLoadModule('/src/app/StatusBar.svelte')).default;
  ({ render } = await server.ssrLoadModule('svelte/server'));
});
after(() => server?.close());

const V = 'C:/clips/clip.mp4', S = 'C:/clips/clip.funscript';
const fun = JSON.stringify({ version: '1.0', inverted: false, range: 100, actions: Array.from({ length: 6 }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 })) });

for (const newIn of ['appData', 'beside']) test(`a script beside the video opened as Edit: the status bar draws (${newIn})`, async () => {
  const be = M.mockBackend(), m = new Map();
  be.files.set(V, Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff)); be.files.set(S, fun);
  be.fileFingerprint = async (p) => ({ size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` });
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  const app = M.createMockApp({ backend: be, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }, doc: {}, keys: false });
  app.choose = async (o) => { if (!o.rows) return null; o.rows[0].value = 'edit'; o.onpick(o.rows, 0, 'edit'); return 'open'; };
  app.project = P.createProject(app);
  app.settings.set('project.newIn', newIn);
  assert.equal(await app.project.openPaths([V]), true);
  assert.equal(app.doc.axes.stroke.length, 6);
  assert.equal(app.doc.files.stroke.path, newIn === 'appData' ? null : S);
  assert.match(render(Bar, { props: { app } }).body, /status-origin/);
});
