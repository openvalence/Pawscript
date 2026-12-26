// paw QA walk (2026-12-13): re-Detect replaces only Detect's untouched cuts (his added / moved / merged ones stay his), a cut
// drag clamps the camera moves that touch it, a move's edge on a cut is reachable, Detect is one undo step (its frame snap and
// loop finds in it), snapping on open is no edit, a new project says nothing on reopen, the I-O range is not kept per document.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyDetected } from '../src/features/timeline/shots.js';
import { shotsFromSaved, removeCutAt, splitShotAt, moveCut, dragCut, untouchedCut } from '../src/features/timeline/shotlist.js';
import { edgesOnFrames } from '../src/features/timeline/scenes.js';
import { History } from '../src/app/history.js';
import { makeClock } from '../src/features/video/frames.js';
import { frameStartOf } from '../src/lib/lane.js';
import { parse, serialize } from '../src/lib/io/index.js';

const DUR = 36000;
const det = (...cuts) => shotsFromSaved([0, ...cuts, DUR].slice(0, -1).map((t, k, a) => ({ start_ms: t, end_ms: a[k + 1] ?? DUR, kind: null, transition: { in: null, out: null } })));
const cutsOf = (l) => l.slice(1).map((s) => s.start_ms);
const whole = [{ start_ms: 0, end_ms: DUR }];

test('Detect signs its cuts; a less sensitive re-Detect removes its untouched ones', () => {
  const a = applyDetected(whole, det(5000, 10000, 15000));
  assert.deepEqual(cutsOf(a), [5000, 10000, 15000]);
  assert.ok(a.slice(1).every(untouchedCut), 'every Detect cut is untouched');
  const b = applyDetected(a, det(10000));
  assert.deepEqual(cutsOf(b), [10000], 'the cuts Detect no longer sees go');
});

test('re-Detect keeps the cuts he added or moved; an old project\'s unsigned cuts are his', () => {
  let a = applyDetected(whole, det(5000, 10000));
  a = splitShotAt(a, 20000);                      // his
  a = moveCut(a, 1, 6000);                        // Detect's, moved: his now
  assert.ok(!untouchedCut(a[1]) && !untouchedCut(a.find((s) => s.start_ms === 20000)));
  const b = applyDetected(a, det(30000));
  assert.deepEqual(cutsOf(b), [6000, 20000, 30000]);
  const old = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: DUR }];   // saved before signatures
  assert.deepEqual(cutsOf(applyDetected(old, det(8000))), [4000, 8000]);
});

test('a cut he merged never comes back; a matched untouched cut keeps both shots\' work', () => {
  const grid = makeClock({ times: Array.from({ length: 1080 }, (_, i) => Math.round(i * 1000 / 30 + 10 * (i >= 450 ? -1 : 0))), durationMs: DUR });
  const snap = (t) => frameStartOf(t, grid);
  let a = applyDetected(whole, det(5000, 15000), { snap });
  const c15 = a[2].start_ms;
  assert.equal(c15, snap(15000));
  a = removeCutAt(a, 2);                          // double-click: merged
  const b = applyDetected(a, det(5000, 15000), { snap });
  assert.deepEqual(cutsOf(b), [5000], 'the merged cut stays merged, no sliver');
  assert.deepEqual(cutsOf(applyDetected(splitShotAt(b, 25000), det(5000, 15000), { snap })), [5000, 25000], 'still merged after other edits');
  // a matched untouched cut 10 ms off: moved to the new time, the shot's work kept
  const w = applyDetected(whole, det(5000)).map((s, k) => (k ? { ...s, describe: { tags: ['x'] }, type: 'moving' } : s));
  const r = applyDetected(w, det(5010));
  assert.deepEqual(cutsOf(r), [5010]);
  assert.ok(untouchedCut(r[1]) && r[1].describe && r[1].type === 'moving');
});

test('re-Detect snaps its cuts in the same step; the frame snap re-signs an untouched cut', () => {
  const grid = makeClock({ times: Array.from({ length: 1080 }, (_, i) => Math.round(66 + i * 1000 / 30)), durationMs: DUR });
  const snap = (t) => frameStartOf(t + 1000 / 60, grid);
  const a = applyDetected(whole, det(15000), { snap });
  assert.equal(frameStartOf(a[1].start_ms, grid), a[1].start_ms, 'on a frame');
  assert.ok(untouchedCut(a[1]));
  const raw = applyDetected(whole, det(15000));
  const r = edgesOnFrames({ shots: raw }, grid);
  assert.ok(untouchedCut(r.shots[1]), 'snapping is no edit of his');
});



test('history: a step in a group folds into the group\'s top step; anything between keeps it apart', () => {
  const s = { a: 0, b: 0 }, h = new History({ read: () => ({ ...s }), write: (k, v) => { s[k] = v; } });
  h.transact('Detect scenes', () => { s.a = 1; }, { group: 'g1' });
  h.transact('Loop found', () => { s.b = 1; }, { group: 'g1' });
  assert.equal(h.entries.length, 1);
  h.undo();
  assert.deepEqual(s, { a: 0, b: 0 });
  h.redo();
  h.transact('Other', () => { s.a = 2; });
  h.transact('Loop found', () => { s.b = 2; }, { group: 'g1' });
  assert.equal(h.entries.length, 3);
});

// ---- the store ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, P, ST, PL;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  [M, T, P, ST, PL] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/app/project-logic.js', '/src/features/timeline/state.svelte.js', '/src/app/project.svelte.js'].map(L));
});
after(() => server?.close());

const tableClock = () => makeClock({ times: Array.from({ length: 1080 }, (_, i) => Math.round((66.016 + i * 1000 / 30) * 1000) / 1000), durationMs: DUR });
function mk() {
  const media = { path: 'C:/v/w1.mp4', name: 'w1.mp4', durationMs: DUR, fps: 30 };
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media, axes: { stroke: [] }, activeAxis: 'stroke', fx: [], plan: [], loops: [], ghosts: [], shots: whole }, keys: false });
  const toasts = [];
  app.toast = (t) => toasts.push(t);
  const tr = T.trackingFor(app);
  tr.openVideo(media.path);
  return { app, tr, toasts };
}
const scenes = (...cuts) => [0, ...cuts].map((t, k, a) => ({ start_ms: t, end_ms: a[k + 1] ?? DUR, kind: null, transition: { in: null, out: null } }));

test('store: Detect on a frame-table video is one undo step with its cuts on frames; a re-Detect after a merge adds no sliver', async () => {
  const { app, tr } = mk();
  app.player.clock = tableClock();
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(5000, 15000) } });
  const g = app.player.clock;
  assert.ok(cutsOf(app.doc.shots).every((t) => frameStartOf(t, g) === t), 'on frames');
  assert.deepEqual(app._history.entries.map((e) => e.label), ['Detect shots']);
  app.doc.shots = removeCutAt(app.doc.shots, 2);
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(5000, 15000) } });
  assert.equal(app.doc.shots.length, 2, 'the merged cut stays merged');
  app.undo();
  assert.equal(app.doc.shots.length, 2);
});

// paw-v5mu: a Join override and a fade edit ride on their cut through a re-Detect re-time and his drag, and go with a cut he
// merges (never onto the neighbor cut), in the same undo step as the cut edit
test('store: a Join override and a fade edit follow a re-timed or dragged cut and go with a merged one, in its undo step', async () => {
  const { app, tr } = mk(), J = await server.ssrLoadModule('/src/lib/join.js');
  const kinds = () => J.joinsOf(app.doc.shots, app.doc.finish.joins).map((j) => [j.at, j.params.type]);
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(10000, 10600, 20000) } });
  app.doc.finish = { ...app.doc.finish, joins: { at: { 10000: { type: 'hard' } } }, fades: { 'in:10000': { off: true } } };
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(10015, 10600, 20000) } });   // re-Detect: 15 ms later
  assert.deepEqual(cutsOf(app.doc.shots), [10015, 10600, 20000]);
  assert.deepEqual([app.doc.finish.joins.at, app.doc.finish.fades], [{ 10015: { type: 'hard' } }, { 'in:10015': { off: true } }]);
  app.transact('Move cut', () => ST.setShots(app, dragCut(app.doc.shots, 1, 9515)));
  assert.deepEqual([app.doc.finish.joins.at, app.doc.finish.fades], [{ 9515: { type: 'hard' } }, { 'in:9515': { off: true } }]);
  assert.deepEqual(kinds(), [[9515, 'hard'], [10600, 'crossfade'], [20000, 'crossfade']]);
  app.transact('Merge shots', () => ST.setShots(app, removeCutAt(app.doc.shots, 1)));
  assert.deepEqual(kinds(), [[10600, 'crossfade'], [20000, 'crossfade']], 'the neighbor cut keeps the default');
  assert.deepEqual([app.doc.finish.joins.at, app.doc.finish.fades], [{}, {}]);
  app.undo();
  assert.deepEqual(kinds(), [[9515, 'hard'], [10600, 'crossfade'], [20000, 'crossfade']], 'undo brings the cut and its override back');
  assert.deepEqual(app.doc.finish.fades, { 'in:9515': { off: true } });
});

// paw-v5mu review: a re-Detect that takes a cut away and finds another far off moves nothing of his onto the new one
test('store: a re-Detect that drops a cut and finds another 10 s off leaves the new cut on the defaults', async () => {
  const { app, tr } = mk(), J = await server.ssrLoadModule('/src/lib/join.js');
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(5000, 25000) } });
  app.doc.finish = { ...app.doc.finish, joins: { at: { 5000: { type: 'hard' } } }, fades: { 'in:5000': { off: true } } };
  app.doc.bakedEmpty = [{ axis: 'stroke', t0: 5000, t1: 25000 }];
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(15000, 25000) } });
  assert.deepEqual(cutsOf(app.doc.shots), [15000, 25000]);
  assert.deepEqual(J.joinsOf(app.doc.shots, app.doc.finish.joins).map((j) => [j.at, j.params.type]), [[15000, 'crossfade'], [25000, 'crossfade']]);
  assert.deepEqual([app.doc.finish.fades, app.doc.bakedEmpty], [{}, [{ axis: 'stroke', t0: 5000, t1: 25000 }]], 'nothing moved onto 15000');
  await tr.detectScenes({ owner: 'test', result: { scenes: scenes(5000, 15000, 25000) } });   // found again
  assert.deepEqual([app.doc.finish.joins.at, app.doc.finish.fades], [{ 5000: { type: 'hard' } }, { 'in:5000': { off: true } }]);
});

test('store: snapping on open is no undo step and no toast; the steps there are kept on frames', () => {
  const { app, toasts } = mk();
  app.doc.shots = [{ start_ms: 0, end_ms: 13606 }, { start_ms: 13606, end_ms: DUR }];
  app.transact('Cut', () => { app.doc.shots = splitShotAt(app.doc.shots, 20000); });
  app.player.url = 'blob:x'; app.player.media = app.doc.media; app.player.clock = tableClock();
  const n = app._history.entries.length;
  assert.ok(ST.edgesToFrames(app) > 0);
  assert.equal(app._history.entries.length, n, 'no undo step');
  assert.deepEqual(toasts, [], 'no toast');
  const g = app.player.clock;
  app.undo();
  assert.ok(cutsOf(app.doc.shots).every((t) => frameStartOf(t, g) === t), 'the state before the cut is on frames too');
});

test('a new project reopens with no conversion note; a conversion note is whole sentences', () => {
  const { app } = mk();
  app.load({ media: app.doc.media, axes: { stroke: [] } });
  assert.deepEqual(app.doc.finish?.joins, {}, 'a new doc starts with the joins');
  app.doc.shots = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: DUR }];
  const back = P.appDocFrom(parse(serialize(P.projectDoc(app.doc))));
  assert.equal(back.project.converted, undefined, 'nothing converted');
  const pre = P.projectDoc(app.doc);
  delete pre.extra.finish;
  const conv = P.appDocFrom(parse(serialize(pre))).project.converted;
  assert.match(conv, /^A Join now smooths each of the 1 cut .*\.$/);
});

test('the I-O range is not kept for the document: not written, an old entry\'s ignored', async () => {
  const be = M.mockBackend(), VIDEO = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj', KEY = 'pawscript.resume';
  be.files.set(VIDEO, 'v');
  be.files.set(PROJ, JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'gen.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[0, 0], [1000, 100]] } }));
  const m = new Map(), st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  st.setItem(KEY, JSON.stringify({ last: PROJ, docs: { 'c:/clips/gen.pawproj': { at: 1, t: 0, range: { t0: 9990, t1: 36000 } } } }));
  const app = M.createMockApp({ backend: be, storage: st, doc: {}, keys: false });
  app.toast = () => {};
  app.project = PL.createProject(app);
  assert.equal(await app.project.openProject(PROJ), true);
  assert.equal(app.doc.range, null, 'an old entry\'s range is ignored');
  app.doc.range = { t0: 1000, t1: 2000 };
  await app.project.close({ quit: true });
  assert.equal(JSON.parse(st.getItem(KEY)).docs['c:/clips/gen.pawproj'].range, undefined, 'not written');
});
