// paw-x1gb: a loop that plays, nudged then undone: playback loops it where it is now (it kept the moved span, and the loop's
// indicator went off); a loop undone away stops looping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

test('undo / redo of a playing loop\'s nudge: the playback loop follows; undone away: looping stops', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), A = await server.ssrLoadModule('/src/features/timeline/loop-actions.js');
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), loops: [] }, keys: false });
    app.toast = () => {};
    app.transact('Add loop', () => { app.doc.loops = [{ id: 'lp1', t0: 3000, t1: 5000 }]; });
    A.togglePlayback(app, 'lp1');
    A.nudgeLoop(app, 'lp1', 't1', 1);
    const moved = A.getLoop(app, 'lp1');
    assert.ok(A.isLooping(app, moved) && moved.t1 !== 5000);
    app.undo();
    assert.deepEqual(app.player.loop, { t0: 3000, t1: 5000 });
    app.redo();
    assert.deepEqual(app.player.loop, { t0: moved.t0, t1: moved.t1 });
    app.undo(); app.undo();   // the nudge, then the Add
    assert.equal(app.player.loop, null);
    // the History panel's jump (app.history.goto) is the same undo / redo
    app.history.goto(app.history.entries.length);
    A.togglePlayback(app, 'lp1');
    app.history.goto(app.history.index - 1);
    assert.deepEqual(app.player.loop, { t0: 3000, t1: 5000 }, 'a History jump back keeps playback on the loop');
    app.history.goto(app.history.index + 1);
    assert.deepEqual(app.player.loop, { t0: moved.t0, t1: moved.t1 });
  } finally { await server.close(); }
});
