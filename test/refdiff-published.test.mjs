// paw-k88v: the project's own published file, dropped back in as a reference and diffed on the stroke lane, diffs clean. Publish
// writes the final (lib/finish.js finalOf: effects applied); the lane diffs that same line (lanes/state.svelte.js laneDiff), not the
// points under the effects.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, S, R, O;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
  R = await server.ssrLoadModule('/src/lib/analyze/refdiff.js');
  O = await server.ssrLoadModule('/src/lib/script-of.js');
});
after(() => server?.close());

const VIDEO = 'C:/gold/clip.mp4', FUN = 'C:/gold/clip.funscript';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('a Knotting span: the published file diffed as a reference shows 0 missing / 0 extra (the lane diffs the final, not the points)', async () => {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v');
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => false;
  app.project = P.createProject(app);
  assert.equal(await app.project.openVideo(VIDEO), true);
  const stroke = Array.from({ length: 73 }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 }));
  app.edit('Add points', 'stroke', stroke);
  app.transact('Add Knotting', () => { app.doc.fx = [{ id: 'k', kind: 'knotting', t0: 12000, t1: 16000, params: { mode: 'single' } }]; });
  assert.equal(await app.project.publish(), true);
  const ref = { id: 'ref', name: 'Reference clip.funscript', visible: true, diff: true, source: { kind: 'reference', path: FUN, axis: 'stroke' }, script: JSON.parse(be.files.get(FUN)).actions };
  const sum = (d) => R.diffCounts(d, 0, 40000);
  // the points under the Knotting are not what was written: diffing them is what the lane did (1 missing / 7 extra on the walk)
  const under = sum(R.refDiff(O.scriptOf(app, 'stroke'), ref.script));
  assert.ok(under.missing + under.extra > 0, `the knotting changes the turns: ${JSON.stringify(under)}`);
  const d = S.laneDiff(app, 'stroke', ref), s = sum(d);
  assert.deepEqual([s.missing, s.extra, s.medianMs], [0, 0, 0], R.countsText(s));
  assert.ok(s.matched > 30, R.countsText(s));
  assert.equal(S.laneDiff(app, 'stroke', null), null);
});
