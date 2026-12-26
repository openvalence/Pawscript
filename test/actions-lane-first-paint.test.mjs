// The Actions lane's chips are placed before its first paint: a project opened with an action no run follows showed "Lane crashed".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

test('the Actions lane renders with a chip before anything is painted', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const { render } = await server.ssrLoadModule('svelte/server');
    const [M, L] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/ActionsLane.svelte'].map((p) => server.ssrLoadModule(p)));
    const app = M.createMockApp({ keys: false, doc: { ...M.sampleDoc(), marks: [{ id: 'a', kind: 'base', tag: 'teasing', t0: 0 }] } });
    app.tracking = { actChips: [{ key: 'k', id: 'a', act: 'base', part: 'penis', label: 'Track', t0: 0, t1: 60000 }], noteChips() {} };
    assert.match(render(L.default, { props: { app } }).body, /data-tl-lane="actions"/);   // it threw here
  } finally { await server.close(); }
});
