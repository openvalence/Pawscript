// "Loop cycle edited: its tiles are out of date" is there only while it is true: re-tiled, undone or removed, it goes (it stayed its 8 s,
// over a loop that was tiled again).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

test('the toast of an edited loop goes when its tiles are up to date again; two loops share one until both are', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), A = await server.ssrLoadModule('/src/features/timeline/loop-actions.js');
    const { toasts } = await server.ssrLoadModule('/src/ui/kit/toast.svelte.js');
    const cyc = (t) => [{ at: t, pos: 10 }, { at: t + 500, pos: 90 }, { at: t + 1000, pos: 10 }];
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [...cyc(1000), ...cyc(11000)] }, activeAxis: 'stroke', loops: [{ id: 'a', t0: 1000, t1: 2000 }, { id: 'b', t0: 11000, t1: 12000 }] }, keys: false });
    app.hosts = true;   // toasts on screen
    const notes = A.staleNotes(app), look = () => { notes(app.doc.loops.filter((l) => A.isStale(app, l)).map((l) => l.id)); return toasts.filter((t) => /out of date/.test(t.message)).length; };
    A.setTiledEnd(app, 'a', 6000); A.setTiledEnd(app, 'b', 16000);
    const edit = (at) => app.edit('Move', 'stroke', app.doc.axes.stroke.map((p) => (p.at === at ? { ...p, pos: 60 } : p)));
    assert.equal(look(), 0, 'tiled');
    edit(1500);
    assert.equal(look(), 1, 'its cycle edited');
    await A.retileLoop(app, 'a');
    assert.equal(look(), 0, 're-tiled: gone');
    app.undo();
    assert.equal(look(), 1, 'that undone: out of date again');
    app.undo();
    assert.equal(look(), 0, 'the edit undone: gone');
    edit(1500); edit(11500);
    assert.equal(look(), 1);
    await A.retileLoop(app, 'a');
    assert.equal(look(), 1, 'the other one is still out of date');
    await A.retileLoop(app, 'b');
    assert.equal(look(), 0);
  } finally { await server.close(); }
});
