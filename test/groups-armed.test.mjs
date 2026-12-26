// An armed part stays the part that is painted: after an undo, after another group is deleted or erased from.
import { test } from 'node:test';
import assert from 'node:assert/strict';

async function tool() {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 10000 }], ghosts: [] };
  doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4', durationMs: 10000 };
  const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
  app.tracking = T.trackingFor(app); app.mode = 'track'; app.toast = () => {};
  const G = GS.groupsFor(app);
  app.player.seek(2000); G.toggle(true);
  const dab = (x, y = 0.5, erase = false) => { const ok = G.begin(x, y, erase); if (ok) { G.move(x + 0.02, y); G.end(); } G.refollow(); return ok; };
  const names = () => G.groups.map((g) => g.name);
  return { server, app, G, dab, names };
}
const run = (name, f) => test(name, async () => { const t = await tool(); try { await f(t); } finally { await t.server.close(); } });

run('armed: paint, undo, paint again paints the armed part', ({ app, G, dab, names }) => {
  G.pickPart('penis'); dab(0.3);
  assert.deepEqual(names(), ['c1_penis']);
  app.undo(); G.refollow();
  assert.deepEqual(names(), []);
  dab(0.3);
  assert.deepEqual(names(), ['c1_penis']);
});
run('armed: another group deleted, the next stroke still paints the armed part', ({ G, dab, names }) => {
  G.pickPart('torso'); dab(0.2); G.pickPart('head'); dab(0.8); G.pickPart('penis'); dab(0.5);
  G.pickPart('torso');
  const [torso, head] = G.groups;
  G.remove(2); dab(0.35);
  assert.deepEqual(names(), ['c1_torso', 'c1_head']);
  assert.equal(G.groups[1], head, 'the head is as it was'); assert.notEqual(G.groups[0], torso);
});
run('armed: an undo that brings an earlier group back keeps the armed part', ({ app, G, dab, names }) => {
  G.pickPart('torso'); dab(0.2); G.pickPart('head'); dab(0.8);
  G.remove(0); G.pickPart('head'); if (!G.armed) G.pickPart('head');
  app.undo(); G.refollow();
  assert.deepEqual(names(), ['c1_torso', 'c1_head']);
  const torso = G.groups[0]; dab(0.7);
  assert.equal(G.groups[0], torso, 'the torso is as it was');
});
run('armed: a bit erased from another group, the next stroke still paints the armed part', ({ G, dab, names }) => {
  G.setRadius(0.08); G.pickPart('torso'); dab(0.2); G.pickPart('penis'); dab(0.5);
  G.setRadius(0.02); dab(0.2, 0.44, true);
  const torso = G.groups[0], penis = G.groups[1]; dab(0.55);
  assert.deepEqual(names(), ['c1_torso', 'c1_penis']);
  assert.equal(G.groups[0], torso); assert.notEqual(G.groups[1], penis);
});
run('the picker closes when an undo changes the list under it', ({ app, G, dab, names }) => {
  G.pickPart('torso'); dab(0.2); G.disarm(); dab(0.8);
  G.remove(0); G.openPicker(0);
  app.undo(); G.refollow();
  G.choose({ who: 'c1', part: 'head' });
  assert.deepEqual(names(), ['c1_torso', 'unassigned_1']);
});
run('move a painted frame onto one that has an ignore region too: both regions stay', ({ app, G, dab, names }) => {
  const kinds = () => app.doc.shots[0].groups.map((g) => g.name.replace(/\d+$/, '')).sort();
  G.pickPart('ignore'); dab(0.2); G.pickPart('torso'); dab(0.5);
  app.player.seek(5000); G.follow(5000);
  G.pickPart('ignore'); dab(0.8); G.pickPart('head'); dab(0.5);
  G.moveHere(2000);
  assert.deepEqual(kinds(), ['c1_head', 'c1_torso', 'ignore', 'ignore']);
  G.toggle(false); G.toggle(true);
  assert.deepEqual(kinds(), ['c1_head', 'c1_torso', 'ignore', 'ignore'], 'opening the tool again drops none');
  assert.equal(new Set(names()).size, 4, 'each its own name');
});
