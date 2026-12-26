// A loop marked inside another loop's tiles owns its stretch: re-tiling the first one, changing its options or removing its tiles
// stops at the second (it wrote over, or deleted, the points scripted there).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

test('a loop marked inside the tiles of another keeps its points when the first is re-tiled, changed or untiled', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), A = await server.ssrLoadModule('/src/features/timeline/loop-actions.js');
    const own = [{ at: 6000, pos: 33 }, { at: 6300, pos: 77 }, { at: 6700, pos: 44 }];
    const mk = () => {
      const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [{ at: 1000, pos: 10 }, { at: 1500, pos: 90 }] }, activeAxis: 'stroke', loops: [{ id: 'a', t0: 1000, t1: 2000 }] }, keys: false });
      A.setTiledEnd(app, 'a', 9000);
      app.doc.loops = [...app.doc.loops, { id: 'b', t0: 6000, t1: 7000 }];
      app.edit('His own', 'stroke', [...app.doc.axes.stroke.filter((p) => p.at < 6000 || p.at >= 7000), ...own].sort((x, y) => x.at - y.at));
      return app;
    };
    const his = (app) => app.doc.axes.stroke.filter((p) => p.at >= 6000 && p.at < 7000);
    for (const [name, run] of [['Re-tile', (app) => A.retileLoop(app, 'a')], ['Close the join', (app) => A.setOptions(app, 'a', { join: 'meet' })], ['Remove the tiles', (app) => A.removeTiles(app, 'a')]]) {
      const app = mk();
      assert.deepEqual(his(app), own);
      await run(app);
      assert.deepEqual(his(app), own, name);
      const pts = app.doc.axes.stroke.filter((p) => p.at >= 2000 && p.at < 6000).length;
      if (name === 'Remove the tiles') assert.equal(pts, 0); else assert.equal(pts, 8, 'its tiles up to there');
    }
  } finally { await server.close(); }
});
