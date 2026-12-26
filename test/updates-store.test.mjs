// paw-x1gb: Help > Check for updates is allowed once the update has downloaded; a re-check dropped it back to 'idle',
// so Restart to finish went away and installing needed a second download.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, U;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  U = await server.ssrLoadModule('/src/features/updates/store.svelte.js');
});
after(() => server?.close());

test('Check for updates after the update downloaded keeps it ready to restart, no second ask', async () => {
  const found = { configured: true, version: '0.2.0', current: '0.1.0' };
  let checks = 0;
  const app = { toast: () => {}, backend: { updateCheck: async () => { checks++; return { ...found, version: '0.3.0' }; }, updateDownload: async () => {} } };
  U.upd.found = found;
  assert.equal(await U.install(app), true);
  assert.equal(await U.check(app), found);
  assert.deepEqual([U.upd.phase, U.upd.found.version, checks], ['ready', '0.2.0', 0]);
});

test('Linux: a newer version is told of and never fetched, the page opens the site', async () => {
  let asked = 0;
  const app = { toast: () => {}, backend: { updateCheck: async () => ({ configured: true, version: '0.4.0', current: '0.3.1', byHand: true }), updateDownload: async () => { asked++; } } };
  Object.assign(U.upd, { phase: 'idle', found: null });
  await U.check(app);
  assert.match(U.words(), /0\.4\.0 is out/);
  assert.equal(await U.install(app), false);
  assert.deepEqual([asked, U.upd.phase], [0, 'idle']);
});
