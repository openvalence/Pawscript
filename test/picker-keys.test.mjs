// The part picker's keys: A opens it for clicking (type false), A again closes it; Shift+A opens it for typing (type true) or turns an
// open one to typing; an assign-all pass keeps its mode from group to group. The browser half: test/picker-keys-e2e.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('A / Shift+A: click mode, a toggle; type mode, or click mode turned to typing; the pass keeps its mode', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
    const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
    const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
    doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4' };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
    app.tracking = T.trackingFor(app); app.mode = 'track'; app.player.timeMs = 1000; app.toast = () => {};
    const G = GS.groupsFor(app);
    G.toggle(true);
    for (const [x, y] of [[0.3, 0.4], [0.7, 0.4]]) { G.disarm(); G.active = -1; G.begin(x, y, false); G.end(); }
    assert.equal(G.unassigned.length, 2);
    const cmd = (id) => C.find((c) => c.id === id), A = cmd('tracking.groupsAssign'), SA = cmd('tracking.groupsAssignType');
    assert.deepEqual(A.keys, ['A']); assert.deepEqual(SA.keys, ['Shift+A']);
    assert.ok(A.when(app) && SA.when(app));
    A.run(app);
    assert.equal(G.picker?.type, false, 'A: click mode');
    assert.ok(A.when(app), 'A still applies while it is open');
    A.run(app);
    assert.equal(G.picker, null, 'A again: closed');
    SA.run(app);
    assert.equal(G.picker?.type, true, 'Shift+A: type mode');
    G.closePicker(); A.run(app); SA.run(app);
    assert.ok(G.picker && G.picker.type === true, 'Shift+A on an open click-mode picker: typing, not closed');
    G.closePicker(); A.run(app);
    assert.ok(G.picker.pass);
    G.choose({ who: 'c1', part: 'head' });
    assert.equal(G.picker?.type, false, 'the pass moves on in click mode');
    G.closePicker();
    assert.equal(G.openPicker(0), true); assert.equal(G.picker.type, true, 'a right click (openPicker) types, as before');
  } finally { await server.close(); }
});
