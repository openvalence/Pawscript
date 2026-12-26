// paw-l3ec: each re-track of the same shot added a run and a ghost (#1 … #5). The panel's Track (replace) over an earlier run
// of the same tracker family replaces it, carrying its shot settings (paw-83sq) and discarding it the normal way; Track as a
// new run (replace off) keeps both; a run of another tracker, or one reaching past the new span, stays.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { replacedBy } from '../src/lib/runs.js';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH.who_pair_proj.map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++', params: [] }, CO = { id: 'cotracker_points', name: 'CoTracker3', params: [] };

function open() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT([{ start_ms: 0, end_ms: 20000, tags: ['handjob'] }]), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }], channels: CH, notes: [] } } : { canceled: true });
  const toasts = [];
  app.toast = (m) => toasts.push(String(m));
  return { app, tr, toasts };
}
const own = (a) => a.tr.runs.filter((r) => !r.tag).map((r) => r.id);
const track = async (a, { t = TAP, replace = true, range = { start: 0, end: 20000 } } = {}) => (await a.tr.runTrack(t, range, { axis: 'auto' }, null, [], { replace })).run.id;

// paw-nh8yc: undo.json kept the re-track's step, which names the earlier run: gone from the runs file, so Ctrl+Z after a reopen
// brought back ranges of nothing and the stretch went silent.
test('paw-nh8yc: tracked twice, saved, closed, reopened: Ctrl+Z never leaves the stretch to a run that is gone', async () => {
  const P = await server.ssrLoadModule('/src/app/project.svelte.js'), be = M.mockBackend(), V = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj';
  be.files.set(V, 'v');
  be.files.set(PROJ, JSON.stringify({ format: 'pawproj', version: 3, media: { path: V, name: 'gen.mp4', durationMs: 20000, fps: 30 }, axes: { stroke: [] }, ...docT([{ start_ms: 0, end_ms: 20000, tags: ['handjob'] }]) }));
  const m = new Map(), storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const start = async () => {
    const app = M.createMockApp({ backend: be, storage, doc: {}, keys: false }), tr = T.trackingFor(app);
    app.toast = (m, k) => { if (k === 'error' || k === 'warn') console.log(m); }; app.project = P.createProject(app);
    tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }], channels: CH, notes: [] } } : { canceled: true });
    assert.equal(await app.project.openProject(PROJ), true);
    tr.openVideo(app.doc.media.path);
    await tr.runsLoad;
    return { app, tr };
  };
  const mark = (a, id) => a.app.transact('Bookmark ' + id, () => { a.app.doc.bookmarks = [...(a.app.doc.bookmarks || []), { id, at: 5, name: id }]; });
  const a = await start();
  mark(a, 'one');
  await track(a);
  const id2 = await track(a);
  mark(a, 'two');
  assert.ok(a.app.history.entries.some((e) => /^Re-track/.test(e.label)), 'a step while the program is open');
  assert.equal(await a.app.project.flush(), true);
  await a.app.project.close();
  const b = await start(), labels = b.app.history.entries.map((e) => e.label);
  assert.deepEqual(labels.filter((l) => /^Bookmark/.test(l)), ['Bookmark one', 'Bookmark two'], 'the steps around it come back');
  for (;;) {
    assert.deepEqual(b.tr.runRanges.map((r) => r.run), [id2], `after ${b.app.history.index} of ${labels}`);
    assert.ok(b.tr.run(id2), 'and it is there');
    if (!b.app.undo()) break;
    b.tr.syncShelf();
  }
});

test('replacedBy: same family inside the span only', () => {
  const r = (id, tracker, s, e, x = {}) => ({ id, tracker, range: { start: s, end: e }, params: {}, ...x });
  const runs = [r('a', 'tap', 0, 5000), r('b', 'tap', 0, 9000), r('c', 'co', 0, 5000), r('d', 'tap', 0, 5000, { tag: 'camera' }), r('e', 'tap', 0, 5000, { params: { box_seed: 'grid' } })];
  assert.deepEqual(replacedBy(r('n', 'tap', 0, 5000), runs, 33), ['a']);
});

test('Track again replaces the earlier run and keeps its settings; without replace both stay', async () => {
  const a = open(), id1 = await track(a);
  a.tr.setSmart(0, false);
  const id2 = await track(a);
  assert.deepEqual(own(a), [id2], 'one run');
  assert.deepEqual(a.app.doc.ghosts.filter((g) => g.source?.kind === 'tracker' && !g.source.tag).map((g) => g.id), [id2], 'one ghost');
  assert.notEqual(id2, id1);
  assert.equal(a.tr.shotDerive(0, id2)?.smart, false, 'the replaced run\'s Smart stroke off carried over');
  assert.ok(a.tr.links.every((l) => l.run !== id1), 'its links went with it');
  assert.equal(a.app.doc.ghosts.find((g) => g.id === id2).name, a.tr.nameOf(id2), 'paw-m477k: the line has the run\'s one name (the panel\'s)');
  assert.match(a.toasts.at(-1), /replaces #1 TAPNext\+\+ \(\{edit\.undo\} brings it back\)/, 'paw-m477k: the toast names the run it shelves');
  const id3 = await track(a, { replace: false });
  assert.deepEqual(own(a), [id2, id3], 'no replace: beside it');
  const id4 = await track(a, { t: CO });
  assert.deepEqual(own(a), [id2, id3, id4], 'another tracker: beside');
  await track(a, { range: { start: 0, end: 10000 } });
  assert.equal(own(a).length, 4, 'a shorter span replaces nothing that reaches past it');
});

// paw-p07s (owner: "if you adjust a shot and then re-track, and you have two overlapping"): a re-track of the same kind (tracker
// family: replacedBy's) takes the overlap from the older run as ONE undo step; the older run keeps what lies outside it, a sliver
// under half a second left beside the new run goes, and an older run left playing nowhere is discarded until an undo brings its
// range back (it comes back with it; redo replaces it again). Another kind keeps everything it plays outside the new range.
const plays = (a) => a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]);
test('paw-p07s: re-track after a cut moved: the sliver of the old run goes, one undo step brings it back', async () => {
  const a = open(), id1 = await track(a);
  const steps = a.app.history.entries.length;
  const id2 = await track(a, { range: { start: 300, end: 20000 } });   // the cut moved 300 ms later, the shot re-tracked
  assert.deepEqual(plays(a), [[id2, 300, 20000]], 'the 300 ms left of the old run at the front goes');
  assert.deepEqual(own(a), [id2], 'the old run plays nowhere: not listed');
  assert.equal(a.app.history.entries.length, steps + 1, 'one undo step');
  assert.equal(a.app.history.entries.at(-1).label, 'Re-track replaces the earlier run', 'the old run is gone: replaced');
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[id1, 0, 20000]], 'undo: the old run plays again');
  assert.deepEqual(own(a).sort(), [id1, id2].sort(), 'and is back in the list (the new one not in use)');
  assert.ok(a.app.doc.ghosts.some((g) => g.id === id1), 'its ghost too');
  a.app.redo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[id2, 300, 20000]], 'redo');
  assert.deepEqual(own(a), [id2]);
});

test('paw-7v13r: a first Track beside a tracked shot replaces nothing: no undo step, and Ctrl+Z leaves it playing', async () => {
  const a = open(), id1 = await track(a, { range: { start: 0, end: 10000 } }), n = a.app.history.index;
  a.app.transact('An edit', () => { a.app.doc.bookmarks = [{ id: 'b', at: 5 }]; });
  const id2 = await track(a, { range: { start: 10000, end: 20000 } });
  assert.deepEqual(plays(a), [[id1, 0, 10000], [id2, 10000, 20000]]);
  assert.equal(a.app.history.index, n + 1, 'as with no tracked neighbor: a Track is no step');
  assert.doesNotMatch(a.toasts.at(-1), /replaces/);
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual(plays(a), [[id1, 0, 10000], [id2, 10000, 20000]], 'Ctrl+Z undoes the edit before it; both runs play on');
  const id3 = await track(a, { range: { start: 0, end: 10000 } });
  assert.equal(a.app.history.entries.at(-1).label, 'Re-track replaces the earlier run', 'the neighbor left alone is no overlap');
  assert.deepEqual(plays(a), [[id3, 0, 10000], [id2, 10000, 20000]]);
});

test('paw-p07s: the older run keeps what lies past the new range; another kind keeps even a sliver', async () => {
  const a = open(), id1 = await track(a);
  const id2 = await track(a, { range: { start: 0, end: 12000 } });
  assert.deepEqual(plays(a), [[id2, 0, 12000], [id1, 12000, 20000]], 'newest wins over the overlap, the rest stays');
  assert.equal(a.app.history.entries.at(-1).label, 'Re-track replaces the earlier run where they overlap', 'the old run is kept past the overlap');
  const b = open(), t1 = await track(b);
  const c1 = await track(b, { t: CO, range: { start: 300, end: 20000 } });
  assert.deepEqual(plays(b), [[t1, 0, 300], [c1, 300, 20000]], 'a run of another tracker never takes a sliver');
  assert.deepEqual(own(b), [t1, c1]);
});

test('paw-v5mu: a leftover under half a second that is a whole shot is no sliver: it keeps playing', async () => {
  const { retake } = await import('../src/lib/run-ranges.js');
  const S = [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 25000 }, { start_ms: 25000, end_ms: 25400 }];
  const out = retake([{ id: 'a', run: 'run1', t0: 20000, t1: 25400, layer: 0 }], { run: 'run2', t0: 20000, t1: 25000, layer: 0 }, new Set(['run1']), S);
  assert.deepEqual(out.map((r) => [r.run, r.t0, r.t1]), [['run2', 20000, 25000], ['run1', 25000, 25400]], 'S6 [25000, 25400) still plays run1');
  const cut = retake([{ id: 'a', run: 'run1', t0: 0, t1: 25400, layer: 0 }], { run: 'run2', t0: 300, t1: 25400, layer: 0 }, new Set(['run1']), S);
  assert.deepEqual(cut.map((r) => [r.run, r.t0, r.t1]), [['run2', 300, 25400]], 'a moved cut\'s 300 ms is still a sliver');
  const B = [...S.slice(0, 2), { start_ms: 25000, end_ms: 25033, kind: 'blank' }, { start_ms: 25033, end_ms: 30000 }];
  const blank = retake([{ id: 'a', run: 'run1', t0: 20000, t1: 25300, layer: 0 }], { run: 'run2', t0: 20000, t1: 25000, layer: 0 }, new Set(['run1']), B);
  assert.deepEqual(blank.map((r) => [r.run, r.t0, r.t1]), [['run2', 20000, 25000]], 'a blank frame between fades is no quick cut: still a sliver');
  // the store: Track S5 + S6 (0.4 s), then re-track S5 alone
  const SH = [{ start_ms: 0, end_ms: 5000, tags: ['handjob'] }, { start_ms: 5000, end_ms: 5400, tags: ['handjob'] }];
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT(SH), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({}); tr.openVideo(app.doc.media?.path || null); app.toast = () => {};
  const ts = TS.filter((t) => t < 5400);
  tr.job = async (label) => (label === 'track' ? { result: { samples: ts.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: [{ at: 100, pos: 0 }, { at: 400, pos: 100 }],
    scenes: [{ start_ms: 0, end_ms: 5000, sign: 1 }, { start_ms: 5000, end_ms: 5400, sign: 1 }], channels: {}, notes: [] } } : { canceled: true });
  const a = { app, tr }, id1 = await track(a, { range: { start: 0, end: 5400 } }), id2 = await track(a, { range: { start: 0, end: 5000 } });
  assert.deepEqual(plays(a), [[id2, 0, 5000], [id1, 5000, 5400]], 'S6 (never re-tracked) still plays run1');
  assert.deepEqual(own(a), [id1, id2], 'run1 stays listed');
});
