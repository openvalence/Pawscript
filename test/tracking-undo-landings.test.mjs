// Bug hunt (cross-1 f4, f5): a background job's landing never drops the redo branch (the loop search after Detect, Describe's
// sections); undo waits while Detect or a groups job runs (they land a step, as a track does: paw-zu4h); the groups re-found
// before a Track go on the shot they were found for, by its span, never on whatever shot now has its index.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, T, SL, P, G, MK;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, SL, P, G, MK] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/timeline/shotlist.js', '/src/features/timeline/paths.js', '/src/features/tracking/groups.js', '/src/features/timeline/marks.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const media = (dur) => ({ path: 'C:/v/t.mp4', name: 't.mp4', durationMs: dur, fps: 30, isVfr: false, width: 640, height: 360 });
const gate = () => { let release; const p = new Promise((r) => { release = r; }); return { p, release }; };

test('Ctrl+Z of Detect while the loop search runs: Ctrl+Y can still bring Detect back', async () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(10000), shots: SL.normShots([{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }]) }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path; tr.loopParams = [{ key: 'loop_min_confidence', default: 0.5 }];
  const g = gate();
  let calls = 0;
  tr.job = async (kind) => { calls++; tr.busy = kind; if (calls === 1) await g.p; tr.busy = ''; return { result: { confidence: 0.9, period_ms: 500, cycles: 6 } }; };
  const group = 'det-test';
  app.transact('Detect shots', () => { app.doc.shots = SL.normShots([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }]); }, { group });
  const search = tr.searchLoops(group);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.undo()?.label, 'Detect shots');
  g.release();
  await search;
  assert.ok(app.history.canRedo, 'Ctrl+Y still brings Detect back');
  assert.equal(app.redo()?.label, 'Detect shots');
});

test('a describe landing after an undo keeps its tags on the shot and the redo branch', async () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(6000), shots: SL.normShots([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 6000 }]) }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path; tr.describeParams = [];
  const g = gate();
  tr.job = async () => { await g.p; return { result: { tags: [{ tag: 'oral', score: 0.95 }] } }; };
  app.transact('Add bookmark', () => { app.doc.bookmarks = [...(app.doc.bookmarks || []), { id: 'c1', at: 1000, note: 'x' }]; });
  const p = tr.describeScene(0);
  app.undo();
  g.release();
  await p;
  assert.ok(app.doc.shots[0].describe, 'the tags are on the shot');
  assert.ok(app.history.canRedo, 'the undone step can still be redone');
});

test('undo waits while shots are detected or groups are found (they land a step)', () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(6000) }, keys: false });
  const tr = T.trackingFor(app);
  for (const b of ['scenes', 'groups', 'track']) { tr.busy = b; assert.ok(app.undoBlock(), `undo waits while ${b} runs`); }
  for (const b of ['', 'loop', 'describe', 'camera']) { tr.busy = b; assert.equal(app.undoBlock(), '', `undo works while ${b || 'nothing'} runs`); }
  app.toast = () => {};
  app.transact('Add bookmark', () => { app.doc.bookmarks = [{ id: 'c1', at: 1000, note: 'x' }]; });
  tr.busy = 'track';
  app.history.goto(0);   // a row of the History panel
  assert.equal(app.history.index, 1, 'the History panel waits too');
  tr.busy = '';
  app.history.goto(0);
  assert.equal(app.history.index, 0);
});

const poly = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]];
const grp = (name, t, x = {}) => ({ name, poly, pinned: true, t_ms: t, ...x });
test('re-find after a cut: the shots changed during the job (a cut removed): the groups go on no other shot', async () => {
  const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000, groups: [grp('c1_penis', 5000, { who: 'c1', part: 'penis', source: 'user' }), grp('c2_head', 5000, { who: 'c2', part: 'head', source: 'user' })] }];
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(6000), shots, marks: [{ id: 'baseAN10', kind: 'base', tag: 'AN1', t0: 0, path: P.pathOfAct('AN1') }] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  app.transact('Add cut', () => { const s = app.doc.shots; app.doc.shots = [{ ...s[0], end_ms: 1000 }, { ...s[0], start_ms: 1000 }, ...s.slice(1)]; });
  assert.ok(G.priorFor(app.doc.timeline, 2).length > 0, 'C has a prior from D');
  const g = gate();
  tr.job = async (kind, req) => { await g.p; return { result: { t_ms: req.start_ms, groups: [{ name: 'c1_penis', poly, unconfirmed: true, prior: true }] } }; };
  const job = tr.refindGroups(2000, 4000);
  await new Promise((r) => setTimeout(r, 20));
  app.history.undo();   // the cut goes (history directly: the app's undo waits while a groups job runs); D is now index 2
  g.release();
  await job;
  const D = app.doc.shots.find((s) => s.start_ms === 4000);
  assert.deepEqual(D.groups?.map((x) => x.name), ['c1_penis', 'c2_head'], "D keeps the owner's painted groups");
  assert.ok(D.groups.every((x) => x.t_ms >= D.start_ms && x.t_ms < D.end_ms), 'no group of D is stamped outside D');
});

test('re-find after a cut: a shot that kept its span gets its groups at its new index', async () => {
  const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000, groups: [grp('c1_penis', 5000, { who: 'c1', part: 'penis', source: 'user' })] }];
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(6000), shots, marks: [{ id: 'baseAN10', kind: 'base', tag: 'AN1', t0: 0, path: P.pathOfAct('AN1') }] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  const g = gate();
  tr.job = async (kind, req) => { await g.p; return { result: { t_ms: req.start_ms, groups: [{ name: 'c1_penis', poly, unconfirmed: true, prior: true }] } }; };
  const job = tr.refindGroups(2000, 4000);
  await new Promise((r) => setTimeout(r, 20));
  app.doc.shots = (() => { const s = app.doc.shots; return [{ ...s[0], end_ms: 1000 }, { ...s[0], start_ms: 1000 }, ...s.slice(1)]; })();   // a cut added before it meanwhile
  g.release();
  assert.equal(await job, 1);
  const C = app.doc.shots.find((s) => s.start_ms === 2000);
  assert.deepEqual(C.groups?.map((x) => x.name), ['c1_penis'], 'C got its re-found group');
  assert.ok(!app.doc.shots.find((s) => s.start_ms === 1000).groups?.length, 'the shot now at its old index got none');
});

test('paw-ge4x: re-find over several shots: no moment between its jobs where an undo gets in (the next job starts in the same task)', async () => {
  const D = { start_ms: 6000, end_ms: 8000, groups: [grp('c1_penis', 7000, { who: 'c1', part: 'penis', source: 'user' })] };
  const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000 }, D];
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(8000), shots, marks: [{ id: 'baseAN10', kind: 'base', tag: 'AN1', t0: 0, path: P.pathOfAct('AN1') }] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path;
  const seen = [];   // app.undoBlock() at every macrotask (a key press is one) from the first job on
  let sampling = false;
  const sample = () => { if (!sampling) return; seen.push(app.undoBlock()); setImmediate(sample); };
  app.backend.sidecar = async (req) => {
    if (!sampling) { sampling = true; sample(); }
    await new Promise((r) => setTimeout(r, 5));
    return { result: { t_ms: req.start_ms, groups: [{ name: 'c1_penis', poly, unconfirmed: true, prior: true }] }, error: null, canceled: false };
  };
  assert.equal(await tr.refindGroups(0, 6000), 3, 'three shots re-found, three steps');
  sampling = false;
  assert.ok(seen.length >= 3, 'sampled while it ran: ' + seen.length);
  assert.ok(seen.every(Boolean), `undo waited the whole time: ${seen.filter((w) => !w).length} of ${seen.length} samples let it in`);
});

// review of paw-bgj1: the gate is "he undid while it ran", not "something can be redone" (an undo from before the job)
const ANAL = { tags: [], summary: { acts: ['anal_penetration'], positions: [], views: [], rating: 'explicit' } };
const acts = (app) => MK.baseSpans(app.doc.marks, 8000).map((s) => [s.t0, s.t1, s.tag]);
const twoShots = () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(8000), shots: SL.normShots([{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }]), marks: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path; tr.describeParams = [];
  app.transact('Add bookmark', () => { app.doc.bookmarks = [{ id: 'c1', at: 1000, note: 'x' }]; });
  return { app, tr };
};

test('Describe pressed while an older undo can be redone lays its section (his own press, as any edit)', async () => {
  const { app, tr } = twoShots();
  app.undo();
  tr.job = async () => ({ result: ANAL });
  await tr.describeScene(0);
  assert.ok(app.doc.shots[0].describe, 'tags landed');
  assert.deepEqual(acts(app), [[0, 4000, 'AN1']], 'Describe laid its section');
});

test('Describe he undid under: the section waits, then goes in once he redoes (no GPU rerun, no redo lost)', async () => {
  const { app, tr } = twoShots();
  const g = gate();
  tr.job = async () => { await g.p; return { result: ANAL }; };
  const p = tr.describeScene(0);
  app.undo();
  g.release();
  await p;
  assert.ok(app.doc.shots[0].describe, 'the tags are on the shot');
  assert.deepEqual(acts(app), [], 'no section yet');
  tr.landHeld();   // the history effect (SSR runs none)
  assert.equal(app.history.redoLabel, 'Add bookmark', 'still nothing he undid is dropped');
  assert.equal(app.redo()?.label, 'Add bookmark');
  tr.landHeld();
  assert.deepEqual(acts(app), [[0, 4000, 'AN1']], 'the section went in after the redo');
  assert.ok(app.doc.bookmarks.length, 'his redo is there');
});

const loopApp = () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: media(10000), shots: SL.normShots([{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }]) }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.path = app.doc.media.path; tr.loopParams = [{ key: 'loop_min_confidence', default: 0.5 }];
  return { app, tr };
};
const LOOP = { confidence: 0.9, period_ms: 500, cycles: 6 };

test('loop search: an undo of Detect pauses it; the redo picks it up again, the shot that was running searched again', async () => {
  const { app, tr } = loopApp();
  const g = gate();
  let calls = 0;
  tr.job = async () => { if (++calls === 1) await g.p; return { result: LOOP }; };
  app.transact('Detect shots', () => { app.doc.shots = SL.normShots([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }]); }, { group: 'det-1' });
  const search = tr.searchLoops('det-1');
  await new Promise((r) => setTimeout(r, 20));
  app.undo();
  g.release();
  await search;
  assert.equal(app.doc.loops.length, 0);
  assert.equal(app.redo()?.label, 'Detect shots');
  tr.landHeld();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(app.doc.loops.map((l) => l.t0), [0, 3000, 5000], 'every shot of the Detect got its loop');
});

test('loop search: a find that lands while he can redo waits and goes in with the rest after the redo', async () => {
  const { app, tr } = loopApp();
  const g = gate();
  let calls = 0;
  tr.job = async () => { if (++calls === 1) await g.p; return { result: LOOP }; };
  app.transact('Detect shots', () => { app.doc.shots = SL.normShots([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 10000 }]); }, { group: 'det-1' });
  const search = tr.searchLoops('det-1');
  await new Promise((r) => setTimeout(r, 20));
  app.transact('Add bookmark', () => { app.doc.bookmarks = [{ id: 'c1', at: 1000, note: 'x' }]; });
  app.undo();   // the shots stay: the running shot's result is put on it
  g.release();
  await search;
  assert.equal(app.doc.loops.length, 0, 'nothing went in over his redo');
  assert.equal(app.redo()?.label, 'Add bookmark');
  tr.landHeld();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(app.doc.loops.map((l) => l.t0), [0, 3000], 'the find that waited and the rest');
  assert.equal(calls, 2, 'the shot already searched is not searched again');
});

test('loop search from the menu while an older undo can be redone runs (his own press)', async () => {
  const { app, tr } = loopApp();
  app.transact('Add bookmark', () => { app.doc.bookmarks = [{ id: 'c1', at: 1000, note: 'x' }]; });
  app.undo();
  let calls = 0;
  tr.job = async () => { calls++; return { result: LOOP }; };
  await tr.searchLoops();
  assert.equal(calls, 2);
  assert.equal(app.doc.loops.length, 2);
});
