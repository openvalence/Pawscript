// Average the passes could be switched on for a loop of one pass, where it does nothing and nothing said so.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('a loop with one pass: off with its reason; with more passes, or already on, it can be switched', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), A = await server.ssrLoadModule('/src/features/timeline/loop-actions.js');
    const app = M.createMockApp({ keys: false }), l = { id: 'a', t0: 0, t1: 1000 };
    assert.match(A.avgWhy(app, l), /one pass/);
    assert.equal(A.avgWhy(app, { ...l, tiledTo: 4000 }), '');
    assert.equal(A.avgWhy(app, { ...l, avg: true }), '', 'it can be switched off');
    assert.equal(A.avgWhy(app, { ...l, auto: { key: 'k', t0: 0, t1: 1000, end: 4000, n: 4 } }), '');
  } finally { await server.close(); }
});
