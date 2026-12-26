// The final (lib/finish.js: the points through Autorange and the effects, what plays) is drawn on the stroke lane even with
// Ghosts off: Ghosts off hides reference scripts and runs, never the line that plays (owner 2026-12-18).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
});
after(() => server?.close());

test('Ghosts off keeps the final on the stroke lane, and hides a reference', () => {
  const stroke = Array.from({ length: 21 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));
  const ref = { id: 'r', name: 'Reference', visible: true, axis: 'stroke', script: stroke.map((p) => ({ ...p, pos: 50 })), source: { kind: 'reference', axis: 'stroke' } };
  const app = M.createMockApp({ doc: { axes: { stroke }, ghosts: [ref], fx: [{ id: 'a', kind: 'amplitude', t0: 0, t1: 10000, params: { factor: 0.5 } }] }, keys: false });
  const L = S.lanes(app), ids = () => L.ghostsFor('stroke').map((g) => g.id);
  assert.ok(ids().includes('final'), 'an effect acts: the final shows');
  app.settings.set('lanes.ghosts', false);
  assert.deepEqual(ids(), ['final'], 'Ghosts off: the reference goes, the final stays');
});
