// paw-j5tlo: the chip's content check passes the project's details to publishKey, as the publish writers do. With details set,
// a publish and a reopen, the chip is not "changed since".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  S = await server.ssrLoadModule('/src/features/history/publish-state.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const projectText = () => JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'gen.mp4', durationMs: 8000, fps: 30 },
  axes: { stroke: [[500, 0], [1000, 100], [2500, 0], [3000, 100], [5000, 0], [6000, 100]] } }, null, 2);

test('details set, publish: the chip reads published, not changed since', async () => {
  const be = M.mockBackend(); be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText());
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => false;
  app.project = P.createProject(app);
  await app.project.openProject(PROJ);
  app.doc.project.extra = { ...app.doc.project.extra, details: { title: 'A title', tags: ['one'] } };
  assert.equal(await app.project.publish(), true);
  const st = S.publishState(app);
  assert.equal(st.changed, false);
  assert.equal(st.text, 'v1 published');
});
