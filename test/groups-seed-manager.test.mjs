// paw-s7lh: the seed frame manager (groups.svelte.js seedList, seedGo, seedHere, deleteSeed, copySeedHere) and the delete keys:
// X / Delete / Backspace stay the Groups tool's while it is open (nothing picked: no fall-through to the axis arrow, which closed it).
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('seed frames per take: list, step, seed here, copy one as a starting point, delete one (one undo step); deletes keep the tool open', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
    const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
    const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
    doc.media = { ...(doc.media || {}), path: 'C:\clip.mp4' };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
    app.tracking = T.trackingFor(app); app.mode = 'track'; app.toast = () => {};
    const at = (t) => { app.player.seek(t); app.player.timeMs = t; };
    const G = GS.groupsFor(app);
    at(1000);
    G.toggle(true);
    const paint = (x, y) => { G.disarm(); G.active = -1; G.begin(x, y, false); G.end(); };
    paint(0.3, 0.4); paint(0.7, 0.4);
    at(5000); paint(0.5, 0.5);
    assert.deepEqual(G.seedList.map((s) => [s.t, s.n, s.here, s.pending]), [[1000, 2, false, false], [5000, 1, true, false]], 'two seed frames, the one on screen marked');
    G.seedGo(-1);
    assert.equal(app.player.timeMs, 1000, 'previous seed frame');
    G.seedGo(-1);
    assert.equal(app.player.timeMs, 5000, 'round the take');
    // seed here: listed before the first stroke; the stroke makes it real
    at(9000);
    assert.equal(G.groups.length, 0);
    G.seedHere();
    const p = G.seedList.find((s) => s.pending);
    assert.ok(p && p.here && p.n === 0 && Math.abs(p.t - 9000) <= 34, JSON.stringify(G.seedList));
    // copy the nearest seed frame here: dotted copies seeded on this frame, one undo step, the source frame kept
    const h0 = app._history.index;
    assert.equal(G.copySeedHere(5000), true);
    assert.equal(app._history.index, h0 + 1, 'one undo step');
    assert.ok(G.groups.length === 1 && G.groups.every((g) => g.unconfirmed && Math.abs(g.t_ms - G.t) <= 1), 'the copies are this frame\'s, dotted');
    assert.deepEqual(G.seedList.map((s) => s.n), [2, 1, 1]);
    assert.ok(!G.seedList.some((s) => s.pending), 'the pending chip became a seed frame');
    assert.equal(G.copySeedHere(1000), false, 'never over a frame with groups');
    app.undo();
    assert.deepEqual(G.seedList.filter((s) => !s.pending).map((s) => s.t), [1000, 5000]);
    // delete a seed frame from elsewhere: only its groups, one undo step
    const h1 = app._history.index;
    assert.equal(G.deleteSeed(1000), true);
    assert.equal(app._history.index, h1 + 1);
    assert.deepEqual(G.seedFrames, [5000]);
    assert.equal(G.all.length, 1);
    app.undo();
    assert.equal(G.all.length, 3);
    // X / Delete with nothing picked (every group of the frame deleted) stay the tool's: it stays open
    at(5000);
    const del = C.find((c) => c.id === 'tracking.groupsDelete'), axis = C.find((c) => c.id === 'tracking.axisDraw');
    G.active = 0;
    del.run(app);
    assert.equal(G.groups.length, 0);
    assert.equal(G.active, -1);
    assert.ok(del.when(app), 'X still the tool\'s with nothing picked');
    assert.ok(C.indexOf(del) < C.indexOf(axis), 'ahead of the axis tool\'s X');
    del.run(app);
    assert.equal(G.on, true, 'the tool stays open');
    assert.ok(!app.tracking.axisOn, 'the axis arrow never opened');
    G.draft = { k: -1 };
    assert.ok(del.when(app), 'mid-stroke too');
    del.run(app);
    G.draft = null;
    assert.equal(G.on, true);
  } finally { await server.close(); }
});
