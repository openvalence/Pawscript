// The command palette opens on the real app and lists its commands: every app.commands call it makes is on the app's facade
// (app.svelte.js), not only on the registry (checkedOf for the toggles threw on open).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, S, P, R;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  S = await server.ssrLoadModule('/src/features/palette/state.svelte.js');
  P = (await server.ssrLoadModule('/src/features/palette/Palette.svelte')).default;
  R = await server.ssrLoadModule('svelte/server');
});
after(() => server?.close());

test('the palette opens and lists commands, the toggles with their check', () => {
  const app = M.createMockApp({ keys: false });
  assert.equal(typeof app.commands.checkedOf, 'function', 'the facade has checkedOf');
  S.ui.open = 'palette';
  const { body } = R.render(P, { props: { app } });
  const some = app.commands.list({ enabled: true }).filter((c) => !c.hidden).slice(0, 3);
  assert.ok(some.length, 'the app has commands');
  assert.ok(some.some((c) => body.includes(c.title.replace(/&/g, '&amp;'))), 'a command title is listed');
});
