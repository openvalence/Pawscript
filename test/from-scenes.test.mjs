// paw-zbgg: from-scenes.js setScenes (window.__pawDev.setScenes, the dev scripts' write of an old scene list) on the real Doc
// (dev/mock-app.js through vite): the shots, marks and fx fromScenes makes, one undo step inside a transact.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, F, R;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, F, R] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/from-scenes.js', '/src/features/timeline/read.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const G = { name: 'c1_hips', who: 'c1', part: 'hips', poly: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3]], t_ms: 5000 };
// a joined run tagged anal penetration (its groups on both shots), an untagged shot (a gap), an After shot with a second act
const SCENES = [{ start_ms: 0, end_ms: 4000, tags: ['anal', 'penetration'], groups: [G] }, { start_ms: 4000, end_ms: 8000, join: true, tags: ['anal', 'penetration'], groups: [G] },
  { start_ms: 8000, end_ms: 12000 }, { start_ms: 12000, end_ms: 16000, tags: ['oral', 'penetration', 'handjob', 'after'] }];
const app = () => { const a = M.createMockApp({ doc: { axes: { stroke: [] }, media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 16000, fps: 30 } }, keys: false }); a.toast = () => {}; return a; };

test('setScenes: an old scene list in, the shots / marks out (an old after: the shot\'s ending), one undo step', () => {
  const a = app(), h0 = a._history.entries.length;
  a.transact('scenes', () => F.setScenes(a.doc, SCENES));
  const d = a.doc;
  assert.deepEqual(d.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 4000], [4000, 8000], [8000, 12000], [12000, 16000]]);
  assert.deepEqual(d.shots.map((s) => s.groups?.length ?? 0), [0, 1, 0, 0], 'the group on the shot holding its frame');
  assert.deepEqual(d.marks.map((m) => [m.kind, m.t0, m.t1 ?? null, m.path?.rp, m.path?.gp]),
    [['base', 0, 8000, 'anus', 'penis'], ['base', 12000, null, 'mouth', 'penis'], ['second', 12000, 16000, 'penis', 'hand']], 'the untagged shot is a gap');
  assert.deepEqual([d.shots.map((s) => s.ending ?? null), 'chapters' in d], [[null, null, null, 'after'], false]);
  assert.deepEqual(R.actionRuns(d.timeline), [[0, 1], [2, 2], [3, 3]], 'the action runs read the joined run back');
  assert.equal(a._history.entries.length, h0 + 1);
  a.undo();
  assert.equal(d.marks.length, 0);
});

test('setScenes: fx when given are converted with the scenes (owned by their marks); without fx the free ones stay', () => {
  const a = app();
  F.setScenes(a.doc, SCENES.slice(0, 2), [{ id: 'k', kind: 'knotting', t0: 1000, t1: 3000, params: {} }, { id: 'i', kind: 'insertion', t0: 5000, t1: 6000, params: {} }]);
  const m = a.doc.marks.find((x) => x.kind === 'mod'), i = a.doc.marks.find((x) => x.tag === 'insertion');
  assert.equal(m?.tag, 'knotting');
  assert.deepEqual(a.doc.fx.map((e) => [e.id, e.kind, e.on]), [['k', 'knotting', m.id], ['i', 'insertion', i.id]], 'a Push in gets its mark too');
  a.doc.fx = [...a.doc.fx, { id: 's', kind: 'shape', t0: 5000, t1: 6000, params: {} }];
  F.setScenes(a.doc, [{ start_ms: 0, end_ms: 8000 }]);
  assert.deepEqual(a.doc.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 8000]]);
  assert.equal(a.doc.marks.length, 0);
  assert.deepEqual(a.doc.fx.map((e) => e.id), ['s'], 'the owned effects went with their marks, the free one stays');
});
