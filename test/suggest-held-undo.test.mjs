// paw-1hju: the suggestions Suggest holds below the shown confidence belong to its undo step. After Ctrl+Z of Suggest the confidence
// control must not write them into the take (outside history); Ctrl+Y brings them back; Ctrl+Z of Decline too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { takeGroups } from '../src/features/tracking/groups.js';

const box = (x) => [[x, 0.4], [x + 0.08, 0.4], [x + 0.08, 0.6], [x, 0.6]];
const found = [['c1', 'hips', 0.97], ['c1', 'penis', 0.9], ['c1', 'tail', 0.6], ['c2', 'head', 0.6], ['c2', 'tail', 0.55]]
  .map(([who, part, score], i) => ({ name: `${who}_${part}`, who, part, side: null, poly: box(0.05 + i * 0.15), score, source: 'tagger', pinned: true }));

async function tool() {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
  const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 10000 }], ghosts: [] };
  doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4' };
  const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
  const tr = app.tracking = T.trackingFor(app); app.mode = 'track';
  app.player.timeMs = 1000;
  const G = GS.groupsFor(app);
  app.toast = () => {};
  G.toggle(true);
  tr.job = async (label, req) => ({ result: { t_ms: req.t_ms, frame: 'given', frame_wh: [1920, 1080], groups: found } });
  const names = () => takeGroups(app.doc.timeline, 0).map((g) => g.name).sort();
  return { server, app, G, names };
}

test('Ctrl+Z of Suggest, then the confidence: nothing goes in the take; Ctrl+Y brings the held ones back; Ctrl+Z of Decline too', async () => {
  const { server, app, G, names } = await tool();
  try {
    await G.suggest();
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3);
    app.undo();
    assert.deepEqual(names(), []); assert.equal(G.heldCount, 0, 'its Suggest is undone: nothing held');
    const steps = app.history.entries.length;
    G.setSuggestConf(0.5);
    assert.deepEqual(names(), [], 'the confidence does not put the held ones in the take');
    assert.equal(app.history.entries.length, steps);
    app.redo();
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3, 'the redo brings them back');
    G.setSuggestConf(0.5);
    assert.equal(names().length, 5);
    G.setSuggestConf(0.8);
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3);
    G.declineAll();
    assert.deepEqual(names(), []); assert.equal(G.heldCount, 0);
    G.setSuggestConf(0.3);
    assert.deepEqual(names(), [], 'declined: the held ones never come back');
    app.undo();
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3, 'Ctrl+Z of Decline brings the held ones back');
  } finally { await server.close(); }
});

test('Suggest, confidence up, Ctrl+Z, Ctrl+Y: a suggestion is never both in the take and held (no second copy of a part)', async () => {
  const { server, app, G, names } = await tool();
  try {
    await G.suggest();
    G.setSuggestConf(0.95);
    assert.deepEqual(names(), ['c1_hips']); assert.equal(G.heldCount, 4);
    app.undo(); app.redo();   // the confidence step undone and redone
    assert.deepEqual(names(), ['c1_hips']); assert.equal(G.heldCount, 4);
    app.undo(); app.undo(); app.redo();   // the take as Suggest left it
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']);
    assert.equal(G.heldCount, 3);
    G.setSuggestConf(0.5);
    assert.deepEqual(names(), ['c1_hips', 'c1_penis', 'c1_tail', 'c2_head', 'c2_tail']);
  } finally { await server.close(); }
});

test('paw-g8xrf: the confidence is an undo step: unsaved, and Ctrl+Z / Ctrl+Y of it and of Suggest never lose the weaker suggestions', async () => {
  const { server, app, G, names } = await tool();
  try {
    await G.suggest();
    app.history.markSaved();
    const steps = app.history.entries.length;
    G.setSuggestConf(0.5);
    assert.equal(names().length, 5); assert.equal(G.heldCount, 0);
    assert.equal(app.history.entries.length, steps + 1, 'the confidence change is an undo step');
    assert.ok(app.doc.dirty, 'the take changed: unsaved');
    G.setSuggestConf(0.45);
    assert.equal(app.history.entries.length, steps + 1, 'a drag / key run is one step');
    app.undo();
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3, 'Ctrl+Z of the confidence holds them again');
    app.undo(); app.redo(); app.redo();
    assert.equal(names().length, 5, 'Ctrl+Y brings the confidence back'); assert.equal(G.heldCount, 0);
    G.setSuggestConf(0.8);
    assert.deepEqual(names(), ['c1_hips', 'c1_penis']); assert.equal(G.heldCount, 3);
    app.undo(); app.redo();
    G.setSuggestConf(0.3);
    assert.equal(names().length, 5, 'the 3 weaker suggestions are still there');
  } finally { await server.close(); }
});
