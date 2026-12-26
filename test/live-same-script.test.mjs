// The live script is the same array while nothing it is made of changes, also on an axis with nothing baked (a fresh video: no
// doc.axes.stroke). Grab, Scale, Rotate and Extrude place only on the script they started from (lanes/commands.js xform): with a new
// array on every key press, Enter and a click dropped the edit without a word.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  P = await server.ssrLoadModule('/src/features/tracking/plays-store.js');
});
after(() => server?.close());

for (const [name, axes] of [['nothing baked', {}], ['baked points', { stroke: [{ at: 9000, pos: 5 }] }]]) {
  test(`the live script stays the same array while its inputs stay equal: ${name}`, () => {
    const span = () => ({ t0: 0, t1: 2000, kind: 'run', id: 'r', script: [{ at: 0, pos: 0 }, { at: 500, pos: 90 }, { at: 1000, pos: 10 }] });
    const tr = { app: { settings: { get: () => undefined }, doc: { axes } }, liveSpansOn: () => [span()], _liveMemo: new Map() };
    const a = P.liveAll(tr).get('stroke'), b = P.liveAll(tr).get('stroke');
    assert.ok(a.script.length >= 3);
    assert.equal(b.script, a.script);
  });
}
