// paw-1hju: the Groups tool's shot is an index into doc.shots; an undo / redo that adds or removes a cut (the playhead still, so
// GroupsOverlay's follow() never runs) must leave the tool on the shot under the playhead. GroupsOverlay's effect on doc.shots calls
// refollow(); these call it where that effect would (SSR: no effects).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { shots, appWith } from './timeline-fixtures.mjs';
import { splitShotAt } from '../src/features/timeline/shotlist.js';
import { sceneIndexAt } from '../src/features/timeline/scenes.js';

let server, M, GS;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, GS] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/groups.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const grp = (name, t) => { const [who, part] = name.split('_'); return { name, who, part, poly: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3]], t_ms: t, source: 'user' }; };

test('Ctrl+Z / Ctrl+Y of a split of an earlier shot: the tool stays on the shot under the playhead, its groups shown', () => {
  const s = shots([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
  s[5] = { ...s[5], groups: [grp('c2_penis', 5500)] };
  const app = appWith(M, { shots: s });
  app.transact('Split shot', () => { app.doc.shots = splitShotAt(app.doc.shots, 3500); });
  app.player.seek(5500);
  const G = GS.groupsFor(app);
  G.on = true;
  try {
    G.follow(app.player.timeMs);   // GroupsOverlay's $effect on player.timeMs
    assert.equal(G.scene, 6);
    assert.equal(G.groups.length, 1);
    app.undo();                    // the playhead never moves: follow() does not run
    G.refollow();
    assert.equal(G.scene, sceneIndexAt(app.doc.shots, 5500), 'on the shot under the playhead');
    assert.equal(G.groups.length, 1, 'the painted group still shows');
    app.redo();
    G.refollow();
    assert.equal(G.scene, 6);
    assert.equal(G.groups.length, 1);
  } finally { G.on = false; }
});

test('an undo that merges the tool\'s own shot back: the merged shot under the playhead', () => {
  const s = shots([1000, 1000, 1000]);
  s[1] = { ...s[1], groups: [grp('c1_hips', 1700)] };
  const app = appWith(M, { shots: s });
  app.transact('Split shot', () => { app.doc.shots = splitShotAt(app.doc.shots, 1500); });
  app.player.seek(1700);
  const G = GS.groupsFor(app);
  G.on = true;
  try {
    G.follow(app.player.timeMs);
    assert.equal(G.scene, 2);
    app.undo();
    G.refollow();
    assert.equal(G.scene, 1, 'the shot holding the playhead');
    assert.equal(G.groups.length, 1);
  } finally { G.on = false; }
});

test('a redo that splits the tool\'s own shot before the playhead: onto the half holding the playhead, its group shown', () => {
  const s = shots([1000, 1000, 1000]);
  s[1] = { ...s[1], groups: [grp('c1_hips', 1700)] };
  const app = appWith(M, { shots: s });
  app.transact('Split shot', () => { app.doc.shots = splitShotAt(app.doc.shots, 1500); });
  app.undo();
  app.player.seek(1700);
  const G = GS.groupsFor(app);
  G.on = true;
  try {
    G.follow(app.player.timeMs);
    assert.equal(G.scene, 1);
    app.redo();
    G.refollow();
    assert.equal(G.scene, sceneIndexAt(app.doc.shots, 1700));
    assert.equal(G.groups.length, 1);
    assert.ok(G.onFrame);
  } finally { G.on = false; }
});

test('held suggestions stay with their take when a cut before it shifts its index', () => {
  const s = shots([1000, 1000, 1000]);
  const app = appWith(M, { shots: s });
  app.player.seek(2500);
  const G = GS.groupsFor(app);
  G.on = true;
  try {
    G.follow(app.player.timeMs);
    assert.equal(G.scene, 2);
    app.transact('Groups: suggest', () => { app.doc.shots = s.map((x, i) => (i === 2 ? { ...x, groups: [grp('c1_hips', 2500)] } : x)); });
    G.holdSuggestions([{ ...grp('c2_tail', 2500), source: 'tagger', score: 0.5 }]);
    assert.equal(G.heldCount, 1);
    app.transact('Split shot', () => { app.doc.shots = splitShotAt(app.doc.shots, 500); });
    G.refollow();
    assert.equal(G.scene, 3);
    assert.equal(G.heldCount, 1, 'still its take');
  } finally { G.on = false; }
});
