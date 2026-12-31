// paw-o74b, the tracking store with the fake sidecar (test/fake-pawtrack.mjs fake.groups): T on a tracked shot tracks only the
// groups painted since (groups_only, from their own frame) and merges them into the run; a fresh Track seeds each group on its
// own frame; a changed outline re-tracks that part only (paw-oqwb3); a failed add leaves the run as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FAKE = fileURLToPath(new URL('./fake-pawtrack.mjs', import.meta.url));
const SQ = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const G = (who, part, t_ms, box) => ({ name: `${who}_${part}`, who, part, poly: SQ(...box), pinned: true, t_ms, source: 'user' });

/** A backend.sidecar running the fake as a process (one request each), its requests kept; fail(req) -> an error instead. */
// the real points tracker's seed layout params (points.py common_params: box_seed, box_points), for a T through gridFrame
const BOX = [{ key: 'box_seed', label: 'Seed layout', type: 'choice', default: 'grid' }, { key: 'box_points', label: 'Points in the box', type: 'int', default: 64, min: 4, max: 4096 }];
function fakeSidecar(log, fail = () => false, { box = false } = {}) {
  return (request, { onEvent, onFrames }) => new Promise((resolve) => {
    log.push(request);
    if (fail(request)) { resolve({ result: null, error: 'fake: the add failed', canceled: false }); return; }
    const p = spawn(process.execPath, [FAKE], { env: { ...process.env, FAKE_DURATION_MS: '6000', FAKE_FPS: '30', FAKE_DELAY_MS: '0', FAKE_FLOW: '1' }, windowsHide: true });
    let buf = '', result = null, error = null;
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (e.type === 'frame') onFrames?.([e]);
        else onEvent?.(e);
        if (e.type === 'result') result = e;
        if (e.type === 'error') error = e.message;
      }
    });
    p.on('close', () => {
      if (box && request.cmd === 'list') for (const t of result?.trackers || []) if (t.id === 'fake.groups') t.params = [...BOX, ...t.params];
      resolve({ result: result && (({ type, ...r }) => r)(result), error, canceled: false });   // eslint-disable-line no-unused-vars
    });
    p.stdin.end(JSON.stringify(request) + '\n');
  });
}

async function setup(groups, fail, { shots = null, box = false } = {}) {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const doc = { ...M.sampleDoc(), shots: shots || [{ start_ms: 0, end_ms: 6000, groups }], ghosts: [], runRanges: [], media: { ...M.sampleDoc().media, path: 'C:/v/clip.mp4', fps: 30, width: 640, height: 360 } };
  const log = [], backend = { ...M.mockBackend(), sidecar: fakeSidecar(log, fail, { box }), __log: log };
  const app = M.createMockApp({ doc, keys: false, backend });
  app.mode = 'track';
  const tr = T.trackingFor(app);
  app.tracking = tr;
  tr.path = doc.media.path;   // the store's video-change effect does not run under SSR
  await tr.list();
  tr.selectTracker('fake.groups');
  app.doc.range = { t0: 0, t1: 6000 };
  return { server, app, tr, log };
}
const tracks = (log) => log.filter((r) => r.cmd === 'track');
// a run whose fake script is empty (one part) takes no range (paw-m477k); an add goes only into the run PLAYING there: let it play its span
// a run of every group of its own, whatever plays there (track() would add to the run)
const newRun = (tr, o = { take: false }) => tr.runTrack(tr.tracker, { start: tr.span.t0, end: tr.span.t1 }, tr.withAxis(tr.tracker, { ...tr.params }), tr.trackRoi, tr.spansFor(tr.span.t0, tr.span.t1), { scenes: tr.scenesMode, ...o });
const plays = (tr) => { for (const r of tr.runs.filter((x) => !x.tag)) if (!tr.runRanges.some((x) => x.run === r.id)) tr.takeRange(r.id, r.range.start, r.range.end); };

test('the run removed while T adds to it: the job ends quietly, Ctrl+Z brings the run back as it was', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track(); plays(tr);
    const id = tr.runs[0].id, chans = Object.keys(tr.run(id).channels).sort(), side = app.backend.sidecar;
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8]), G('c2', 'tail', 4000, [0.5, 0.6, 0.6, 0.8])] }];
    app.backend.sidecar = async (q, h) => { const r = await side(q, h); if (q.cmd === 'track' && tr.run(id)) tr.removeRun(id); return r; };
    await tr.track();
    assert.equal(tr.run(id), null);
    app.backend.sidecar = side;
    app.undo(); tr.syncShelf();
    assert.deepEqual(Object.keys(tr.run(id)?.channels || {}).sort(), chans);
    await tr.track();
    assert.ok(tr.run(id).channels.sem_c2_penis_x, 'T again adds them');
  } finally { await server.close(); }
});

test('a part added to a run, then the run removed: a History jump back over both and forward again, Ctrl+Z on the Remove: the run is back with the part', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track(); plays(tr);
    const id = tr.runs[0].id, n = app.history.index, seen = { a: null }, sync = () => { tr.syncShelf(); if (seen.a !== app.doc.runAdds) { seen.a = app.doc.runAdds; tr.syncAdds(); } };   // the store's effects, in their order, each when its value changed
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])] }];
    await tr.track();
    const chans = Object.keys(tr.run(id).channels).sort();
    assert.ok(chans.includes('sem_c2_penis_x'));
    tr.removeRun(id);
    const top = app.history.index;
    app.history.goto(n); sync();
    assert.ok(tr.run(id) && !tr.run(id).channels.sem_c2_penis_x, 'before the add');
    app.history.goto(top); sync();
    assert.equal(tr.run(id), null);
    app.undo(); sync();
    assert.deepEqual(Object.keys(tr.run(id).channels).sort(), chans);
  } finally { await server.close(); }
});

test('T on a tracked shot: only the new group, from its own frame, merged into the run; the run is the same run', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track(); plays(tr);
    assert.equal(tr.runs.length, 1, tr.error);
    const run0 = tr.runs[0], torso = run0.channels.sem_c1_torso_x, bytes = Float32Array.from(torso.v);
    assert.deepEqual(run0.groupSeeds.map((s) => [s.name, s.t_ms]), [['c1_torso', 500]]);
    assert.ok(!tracks(log)[0].groups_only && tracks(log)[0].groups.length === 1);
    // the camera tilts: a part comes into view at 2.5 s; painted there, T
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])] }];
    assert.deepEqual(tr.addPlan().items.map((x) => [x.run.id, x.groups.map((g) => g.name)]), [[run0.id, ['c2_penis']]]);
    await tr.track();
    const req = tracks(log).at(-1);
    assert.equal(req.groups_only, true);
    assert.deepEqual(req.groups.map((g) => [g.name, g.t_ms]), [['c2_penis', 2500]], 'only the new group, its own frame');
    assert.equal(req.roi.t_ms, 2500);
    assert.equal(tr.runs.length, 1, 'no new run');
    const run = tr.runs[0];
    assert.equal(run.id, run0.id);
    assert.equal(run.channels.sem_c1_torso_x, torso, 'the first group\'s channel: the same object');
    assert.deepEqual(Array.from(run.channels.sem_c1_torso_x.v), Array.from(bytes), '... bit for bit');
    const pen = run.channels.sem_c2_penis_x, T = Array.from(pen.t);
    assert.deepEqual(T, Array.from(torso.t), 'aligned to the run frames');
    T.forEach((t, j) => assert.equal(Number.isFinite(pen.v[j]), t >= 1000 && t < 4000, `${t}`));   // the fake loses it 1.5 s either side
    assert.equal(run.scenes[0].groups.sem_c2_penis.id, 5);
    assert.deepEqual(run.groupSeeds.map((s) => s.name), ['c1_torso', 'c2_penis']);
    const k = run.frames.t.findIndex((t) => t >= 2500);
    assert.deepEqual(run.frames.ov[k].pts.filter((q) => q.length === 6).map((q) => q[5]), [4, 4, 4, 5, 5, 5]);
    assert.match(tr.notice, /Added Top penis/);
    // paw-oqwb3: nothing new: T says so and tracks nothing (it pointed at a whole new run before)
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'nothing new any more');
    const nReq = tracks(log).length;
    await tr.track();
    assert.equal(tracks(log).length, nReq, 'T with nothing new: no sidecar call');
    assert.match(tr.notice, /Nothing new to track/);
    assert.equal(tr.runs[0], run, 'the run untouched');
    // a repainted outline: only that part is tracked again, into the same run; the other part stays the very same channels
    app.doc.shots = [{ ...app.doc.shots[0], groups: app.doc.shots[0].groups.map((g) => (g.name === 'c1_torso' ? { ...g, poly: SQ(0.3, 0.2, 0.55, 0.45) } : g)) }];
    assert.deepEqual(tr.addPlan().items.map((x) => [x.run.id, x.groups.map((g) => g.name), x.redo]), [[run0.id, ['c1_torso'], ['c1_torso@0']]]);
    await tr.track();
    const rq = tracks(log).at(-1);
    assert.deepEqual([rq.groups_only, rq.groups.map((g) => [g.name, g.t_ms])], [true, [['c1_torso', 500]]], 'only the repainted part');
    assert.equal(tr.runs.length, 1);
    const run1 = tr.runs[0];
    assert.equal(run1.id, run0.id, 'the same run');
    assert.equal(run1.channels.sem_c2_penis_x, pen, 'the other part: the same channel object');
    assert.notEqual(run1.channels.sem_c1_torso_x, torso, 'the repainted part: tracked again');
    const tx = run1.channels.sem_c1_torso_x;
    Array.from(tx.t).forEach((t, j) => assert.equal(Number.isFinite(tx.v[j]), t < 2000, `the new track only (the fake keeps 1.5 s after the seed): ${t}`));
    assert.deepEqual(run1.groupSeeds.map((s) => s.name), ['c2_penis', 'c1_torso'], 'one seed of it: the new one');
    const ids = new Set(run1.frames.ov.flatMap((o) => (o?.pts || []).filter((q) => q.length === 6).map((q) => q[5])));
    assert.ok(!ids.has(4) && ids.has(5) && ids.has(6), `its old points (id 4) gone, the new ones in: ${[...ids]}`);
    assert.equal(run1.scenes[0].groups.sem_c1_torso.id, 6);
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'tracked: nothing new');
  } finally { await server.close(); }
});

test('a fresh Track with groups on two frames seeds each on its own frame (the later one added to the run)', async () => {
  const { server, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 3000, [0.5, 0.6, 0.6, 0.8])]);
  try {
    await tr.track();
    const [main, add] = tracks(log);
    assert.deepEqual(main.groups.map((g) => g.name), ['c1_torso'], 'the run seeds on the earliest frame');
    assert.ok(!main.groups_only);
    assert.deepEqual([add.groups_only, add.roi.t_ms, add.groups.map((g) => g.name)], [true, 3000, ['c2_penis']]);
    assert.equal(tr.runs.length, 1);
    assert.ok(tr.runs[0].channels.sem_c1_torso_x && tr.runs[0].channels.sem_c2_penis_x);
  } finally { await server.close(); }
});

test('paw-o74b.1: a take whose frames repeat a part (an older fill beside the owner\'s): the part seeded twice, one group, stitched', async () => {
  // an owner clip, shot 28: an auto-fill on one frame, a copy of 8 on a later frame, three parts on both
  const gs = [G('c2', 'balls', 500, [0.3, 0.2, 0.5, 0.4]), G('c1', 'tail', 500, [0.1, 0.1, 0.2, 0.2]), G('c2', 'balls', 2500, [0.32, 0.22, 0.52, 0.42]), G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])];
  const { server, tr, log } = await setup(gs);
  try {
    await tr.track();
    const [main, add, more] = tracks(log);
    assert.deepEqual(main.groups.map((g) => [g.name, g.t_ms]), [['c2_balls', 500], ['c1_tail', 500]], 'the run seeds on the earliest frame');
    assert.deepEqual([add.groups_only, add.groups.map((g) => [g.name, g.t_ms])], [true, [['c2_balls', 2500], ['c2_penis', 2500]]], 'one groups-only call for the later frame');
    assert.equal(more, undefined);
    assert.equal(tr.runs.length, 1, tr.error);
    assert.equal(tr.error, '');
    const run = tr.runs[0];
    assert.deepEqual(run.groupSeeds.filter((s) => s.name === 'c2_balls').map((s) => [s.t_ms, !!s.track, Array.isArray(s.own)]), [[500, true, true], [2500, true, true]]);
    assert.ok(!Object.keys(run.channels).some((k) => k.startsWith('sem_c2_balls2')), 'one balls group');
    // the fake's two paintings sit 0.02 apart: the stitched center has no step at the handover (1500 ms)
    const x = run.channels.sem_c2_balls_x.v, T = run.channels.sem_c2_balls_x.t, j = Array.from(T).findIndex((t) => t >= 1500);
    const d = (i) => Math.abs(x[i + 1] - x[i]);
    let rest = 0;
    for (let i = 0; i + 1 < x.length; i++) if (Math.abs(T[i] - 1500) > 600 && Number.isFinite(d(i))) rest = Math.max(rest, d(i));
    for (let i = j - 10; i < j + 10; i++) assert.ok(d(i) <= rest * 1.05 + 1e-6, `step at ${T[i]}: ${d(i)} vs ${rest}`);
    assert.ok(run.channels.sem_c2_penis_x);
  } finally { await server.close(); }
});

test('deleting a seed in the document re-stitches the run from its kept tracks, no tracking; undo brings it back', async () => {
  const gs = [G('c1', 'hips', 500, [0.3, 0.2, 0.5, 0.4])];
  const { server, app, tr, log } = await setup(gs);
  try {
    await tr.track(); plays(tr);
    const single = Float32Array.from(tr.runs[0].channels.sem_c1_hips_x.v);
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...gs, G('c1', 'hips', 4000, [0.33, 0.21, 0.52, 0.43])] }];
    assert.deepEqual(tr.addPlan().items.map((x) => x.groups.map((g) => [g.name, g.t_ms])), [[['c1_hips', 4000]]], 'the second seed is new for the run');
    await tr.track();
    assert.equal(tracks(log).length, 2, 'exactly one groups-only request for the seed');
    assert.equal(tracks(log)[1].groups_only, true);
    assert.equal(tr.runs.length, 1);
    assert.match(tr.notice, /re-anchored at frame 120/);
    const stitched = Float32Array.from(tr.runs[0].channels.sem_c1_hips_x.v);
    const own = () => tr.runs[0].groupSeeds.filter((s) => s.name === 'c1_hips').map((s) => s.own && s.own.map((r) => r.map((v) => Math.round(v / 100))));
    assert.deepEqual(own(), [[[0, 28], [52, 60]], [[28, 52]]], 'paw-2ydu: each seed draws where it weighs most (the second fades in from where its track starts, 2.5 s: the fake keeps 1.5 s either side, and out before it ends), the first takes the end again');
    const Tx = Array.from(tr.runs[0].channels.sem_c1_hips_x.t), at = (t) => Tx.findIndex((x) => Math.abs(x - t) < 20), d = Array.from(stitched, (x, i) => x - single[i]);
    assert.ok(Math.abs(d[at(500)]) < 1e-5 && Math.abs(d[at(4000)] - 0.025) < 1e-4, 'paw-2ydu: each painting at its own frame (the fake moves both alike; the second is painted 0.025 to the right)');
    assert.ok(d.every((x, i) => !i || !Number.isFinite(x) || !Number.isFinite(d[i - 1]) || Math.abs(x - d[i - 1]) < 0.005), 'the offset between the paintings ramps in and out: no step');
    const n = log.length;
    app.doc.shots = [{ ...app.doc.shots[0], groups: gs }];   // the second seed deleted
    tr.restitchSeeds();   // the store's scene effect (it does not run under SSR)
    tr.runs[0].channels.sem_c1_hips_x.v.forEach((x, i) => assert.ok(Math.abs(x - single[i]) < 1e-5 * Math.max(1, Math.abs(single[i])) || (x !== x && single[i] !== single[i]), `back to the single-seed signal at ${i}`));
    assert.equal(log.length, n, 'no sidecar call');
    assert.deepEqual(own(), [[[0, 60]], null], 'the deleted seed: not used, its track kept');
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...gs, G('c1', 'hips', 4000, [0.33, 0.21, 0.52, 0.43])] }];   // undo
    tr.restitchSeeds();
    tr.runs[0].channels.sem_c1_hips_x.v.forEach((x, i) => assert.ok(Math.abs(x - stitched[i]) < 1e-5 || (x !== x && stitched[i] !== stitched[i])));
    assert.deepEqual(own(), [[[0, 28], [52, 60]], [[28, 52]]], 'undo: stitched again');
  } finally { await server.close(); }
});

// paw-bi9gx: run.painted takes the channels the added groups went into, his only (groups.js isHis), never a proposal's
test('T adds his group and a proposal painted later: run.painted gets his group\'s channel, not the proposal\'s', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track();
    assert.deepEqual(tr.runs[0].painted, ['c1_torso']);
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8]), { ...G('c1', 'hips', 2500, [0.1, 0.6, 0.2, 0.8]), source: 'tagger', score: 0.9 }] }];
    await tr.track();
    assert.equal(tr.runs.length, 1, 'added to the run');
    assert.ok(tr.runs[0].channels.sem_c1_hips_x && tr.runs[0].channels.sem_c2_penis_x, 'both tracked');
    assert.deepEqual(tr.runs[0].painted, ['c1_torso', 'c2_penis']);
  } finally { await server.close(); }
});

// the seed goes into a channel named apart from it: shot 1's c1_penis is a proposal (channel c1_penis), his c1_penis on shot 2 is
// channel c1_penis2 (the sidecar's per-scene groups; the fake keeps one scene, so the run is split at the cut as the sidecar does)
test('T adds another seed of his part on a later shot: run.painted names the channel it went into (c1_penis2), never its name', async () => {
  const prop = { ...G('c1', 'penis', 500, [0.5, 0.6, 0.6, 0.8]), source: 'tagger', score: 0.9 }, mine = G('c1', 'penis', 3500, [0.5, 0.6, 0.6, 0.8]);
  const { server, app, tr } = await setup([]);
  try {
    app.doc.shots = [{ start_ms: 0, end_ms: 3000, groups: [prop] }, { start_ms: 3000, end_ms: 6000, groups: [mine] }];
    await tr.track();
    const run0 = tr.runs[0], gr = run0.scenes[0].groups;
    assert.deepEqual(run0.painted, ['c1_penis2']);
    tr.patchRun(run0.id, { scenes: [{ ...run0.scenes[0], end_ms: 3000, groups: { sem_c1_penis: gr.sem_c1_penis } }, { ...run0.scenes[0], start_ms: 3000, groups: { sem_c1_penis2: gr.sem_c1_penis2 } }] });
    app.doc.shots = [app.doc.shots[0], { ...app.doc.shots[1], groups: [mine, G('c1', 'penis', 4500, [0.52, 0.6, 0.62, 0.8])] }];
    await tr.track();
    assert.equal(tr.runs.length, 1, tr.error);
    assert.equal(tr.error, '');
    assert.deepEqual(tr.runs[0].groupSeeds.map((x) => [x.name, x.t_ms]), [['c1_penis', 500], ['c1_penis', 3500], ['c1_penis', 4500]]);
    assert.deepEqual(tr.runs[0].painted, ['c1_penis2']);
  } finally { await server.close(); }
});

// a fresh Track holds a later seed back (splitSeeds) and adds it after: run.painted is named from what the first call sent
test('a fresh Track with his seed held back behind a proposal of the same part: run.painted is the channel both went into', async () => {
  const { server, tr, log } = await setup([{ ...G('c1', 'hips', 500, [0.3, 0.2, 0.5, 0.4]), source: 'tagger', score: 0.9 }, G('c1', 'hips', 2500, [0.32, 0.22, 0.52, 0.42])]);
  try {
    await tr.track();
    assert.deepEqual(tracks(log).map((r) => [!!r.groups_only, r.groups.map((g) => g.t_ms)]), [[false, [500]], [true, [2500]]]);
    assert.equal(tr.runs.length, 1, tr.error);
    assert.ok(!Object.keys(tr.runs[0].channels).some((k) => k.startsWith('sem_c1_hips2')), 'one hips channel');
    assert.deepEqual(tr.runs[0].painted, ['c1_hips']);
  } finally { await server.close(); }
});

test('a failed add leaves the run as it was', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])], (r) => r.cmd === 'track' && r.groups_only);
  try {
    await tr.track(); plays(tr);
    const run0 = tr.runs[0];
    app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])] }];
    await tr.track();
    assert.equal(tr.runs.length, 1);
    assert.equal(tr.runs[0], run0, 'the very same record');
    assert.match(tr.error, /the run is as it was/);
  } finally { await server.close(); }
});

// ---- paw-oqwb3: tracks accumulate ----
const S1 = (app, fn) => { app.doc.shots = [{ ...app.doc.shots[0], groups: fn(app.doc.shots[0].groups) }, ...app.doc.shots.slice(1)]; };
const linkOf = (tr, id) => tr.links.filter((l) => l.run === id);

test('a repainted part that is found nowhere: its last track stays, one message says so, and T tries it again', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c1', 'hips', 500, [0.3, 0.4, 0.5, 0.6])]);
  try {
    await tr.track(); plays(tr);
    const id = tr.runs[0].id, was = tr.run(id), steps = app.history.entries.length, side = app.backend.sidecar, toasts = [];
    app.toast = (m) => toasts.push(m);
    S1(app, (gs) => gs.map((g) => (g.part === 'torso' ? { ...g, poly: SQ(0.32, 0.22, 0.52, 0.42) } : g)));
    app.backend.sidecar = async (q, h) => { const r = await side(q, h); if (q.cmd === 'track') for (const [k, v] of Object.entries(r.result.channels)) if (k.startsWith('sem_c1_torso_')) r.result.channels[k] = v.map(([t]) => [t, null]); return r; };
    await tr.track();
    assert.equal(tr.run(id).channels.sem_c1_torso_y, was.channels.sem_c1_torso_y, 'the very track it had');
    assert.deepEqual([toasts.length, app.history.entries.length], [1, steps], JSON.stringify(toasts));
    assert.match(toasts[0], /torso was not found in this shot, so its last track stays\. Paint it on a frame/);
    assert.deepEqual(tr.addPlan().items.map((x) => x.redo), [['c1_torso@0']]);
    app.backend.sidecar = side;
    await tr.track();
    assert.notEqual(tr.run(id).channels.sem_c1_torso_y, was.channels.sem_c1_torso_y, 'found this time: it goes in');
  } finally { await server.close(); }
});

test('Track ROI over a grid run: the part is tracked alone with SAM and added; the grid parts keep playing, the same channels', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    await tr.track();
    const run0 = tr.runs[0], torso = run0.channels.sem_c1_torso_x, ranges = JSON.stringify(tr.runRanges), links = JSON.stringify(linkOf(tr, run0.id));
    S1(app, (gs) => [...gs, G('c1', 'hips', 2500, [0.2, 0.5, 0.4, 0.7])]);
    const got = await tr.trackPart('c1_hips');
    const req = tracks(log).at(-1);
    assert.deepEqual([req.tracker, req.groups.filter((g) => !g.rival).map((g) => g.name), req.roi.t_ms], ['sam2_mask', ['c1_hips'], 2500], 'SAM on the part alone, from its frame');
    assert.equal(tr.runs.length, 1, 'no run of its own');
    const run = tr.runs[0];
    assert.equal(got?.id, run0.id);
    assert.equal(run.id, run0.id);
    assert.equal(run.channels.sem_c1_torso_x, torso, 'the grid parts: the same objects');
    assert.ok(run.channels.sem_c1_hips_x && run.channels.sem_c1_hips_area, 'SAM\'s channels for the part');
    // SAM gives picture positions; the run keeps centers against its camera
    const T = Array.from(run.channels.sem_c1_hips_x.t), j = T.findIndex((t) => t >= 2500);
    assert.ok(Math.abs(run.channels.sem_c1_hips_x.v[j] + run.channels.cam_x.v[j] - 0.3) < 1e-3, 'the part\'s picture center, against the run\'s camera');
    assert.equal(JSON.stringify(tr.runRanges), ranges, 'the run plays where it played');
    assert.equal(JSON.stringify(linkOf(tr, run0.id)).includes(run0.id), JSON.parse(links).length > 0, 'still linked');
    assert.deepEqual(run.groupSeeds.map((s) => s.name), ['c1_torso', 'c2_penis', 'c1_hips']);
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'T sees the part as tracked');
  } finally { await server.close(); }
});

test('an add goes into the run PLAYING at its frame, never a selected run whose range only covers it; none plays: a new run', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    await tr.track();
    const a = tr.runs[0];
    await newRun(tr);
    const b = tr.runs.find((r) => !r.tag && r.id !== a.id);
    assert.ok(tr.useRun(b.id, 3000, 6000), 'B plays the second half, A the first');
    tr.selectedId = a.id;   // the selection follows every add: sticky
    S1(app, (gs) => [...gs, G('c1', 'hips', 4000, [0.2, 0.5, 0.4, 0.7])]);
    assert.deepEqual(tr.addPlan().items.map((x) => [x.run.id, x.groups.map((g) => g.name)]), [[b.id, ['c1_hips']]], 'into B, where it plays');
    // nothing plays at 4 s: Track ROI makes a run of its own instead of adding to A (its range covers 4 s)
    const { putRange } = await server.ssrLoadModule('/src/lib/run-ranges.js');
    tr.setRanges(putRange([], { run: a.id, t0: 0, t1: 3000, layer: 0 }));
    assert.equal(tr.addPlan(), null, 'T: a new run');
    const n = tr.runs.filter((r) => !r.tag).length;
    await tr.trackPart('c1_hips');
    assert.ok(!tracks(log).at(-1).groups_only, 'a track of its own');
    assert.equal(tr.runs.filter((r) => !r.tag).length, n + 1, 'a new run');
    assert.ok(!tr.run(a.id).channels.sem_c1_hips_x, 'A as it was');
  } finally { await server.close(); }
});

test('T re-tracks as before once the params or the cuts changed; "Nothing new" only when nothing did', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    await tr.track();
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'nothing changed: nothing new');
    tr.paramsBy = { ...tr.paramsBy, 'fake.groups': { ...(tr.paramsBy['fake.groups'] || {}), group_points: 32 } };
    assert.equal(tr.addPlan(), null, 'other params: a re-track');
    let n = tracks(log).length;
    await tr.track();
    assert.ok(tracks(log).length === n + 1 && !tracks(log).at(-1).groups_only, 'a full Track');
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'tracked with them: nothing new');
    app.doc.shots = [{ ...app.doc.shots[0], end_ms: 3000 }, { start_ms: 3000, end_ms: 6000, groups: [] }];   // a cut put in
    assert.equal(tr.addPlan(), null, 'the run\'s scenes are stale: a re-track');
    n = tracks(log).length;
    await tr.track();
    assert.ok(tracks(log).length === n + 1 && !tracks(log).at(-1).groups_only);
  } finally { await server.close(); }
});

test('a shaft painted later: T adds it with its shaft pass (groups_only, as cli.py), the parts painted with it sent as context, never merged', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'anus', 500, [0.4, 0.4, 0.5, 0.5]), G('c1', 'hips', 500, [0.3, 0.3, 0.6, 0.6])]);
  try {
    await tr.track();
    const run0 = tr.runs[0], anus = run0.channels.sem_c1_anus_x, hips = run0.channels.sem_c1_hips_x;
    S1(app, (gs) => [...gs, { ...G('c2', 'penis', 500, [0.6, 0.5, 0.7, 0.7]), shaft: true }]);
    await tr.track();
    const req = tracks(log).at(-1);
    assert.deepEqual([req.groups_only, req.groups.map((g) => [g.name, !!g.shaft])], [true, [['c2_penis', true], ['c1_anus', false], ['c1_hips', false]]], 'the shaft, its receiving parts along');
    const run = tr.runs[0];
    assert.equal(run.id, run0.id);
    assert.equal(run.channels.sem_c1_anus_x, anus, 'context: not merged');
    assert.equal(run.channels.sem_c1_hips_x, hips);
    assert.ok(run.channels.sem_c2_penis_in && run.channels.sem_c2_penis_len, 'the shaft pass\' channels');
    assert.equal(run.scenes[0].shaft?.c2_penis?.source, 'sam', 'its record');
    assert.deepEqual(run.groupSeeds.map((s) => [s.name, !!s.d]), [['c1_anus', false], ['c1_hips', false], ['c2_penis', true]]);
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 });
  } finally { await server.close(); }
});

test('context parts: a SAM Track ROI of a shaft tracks none (SAM would track each); a TAPNext depth add still sends its receivers', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'anus', 500, [0.4, 0.4, 0.5, 0.5]), G('c1', 'hips', 500, [0.3, 0.3, 0.6, 0.6])]);
  try {
    await tr.track();
    S1(app, (gs) => [...gs, { ...G('c2', 'penis', 500, [0.6, 0.5, 0.7, 0.7]), shaft: true }]);
    await tr.trackPart('c2_penis');
    let req = tracks(log).at(-1);
    assert.deepEqual([req.tracker, req.groups_only, req.groups.map((g) => [g.name, !!g.rival])], ['sam2_mask', true, [['c2_penis', false], ['c1_anus', true], ['c1_hips', true]]], 'SAM: the part alone, the others named as rivals (paw-q8we2)');
    S1(app, (gs) => [...gs, { ...G('c2', 'tail', 500, [0.7, 0.2, 0.8, 0.4]), depth: true }]);
    await tr.track();
    req = tracks(log).at(-1);
    assert.equal(req.tracker, 'fake.groups');
    assert.deepEqual(req.groups.map((g) => g.name).sort(), ['c1_anus', 'c1_hips', 'c2_penis', 'c2_tail'], 'TAPNext: the depth part with the parts painted with it');
    assert.equal(req.groups[0].name, 'c2_tail');
  } finally { await server.close(); }
});

// ---- the review of 6f922de2 ----
test('T through gridFrame (box_seed grid, box_points N: what T sends) adds a part painted since, into the same run', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])], undefined, { box: true });
  try {
    const gt = tr.trackers.find((x) => x.id === 'fake.groups');
    assert.ok(gt.params.some((p) => p.key === 'box_points'));
    await tr.gridFrame({ tracker: gt }); plays(tr);
    const run0 = tr.runs.find((r) => !r.tag);
    assert.equal(run0.params.box_seed, 'grid');
    S1(app, (gs) => [...gs, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])]);
    await tr.gridFrame({ tracker: gt });
    assert.deepEqual(tracks(log).slice(1).map((r) => `${r.groups_only ? 'add' : 'full'}:${r.groups.map((g) => g.name)}`), ['add:c2_penis'], 'the second T adds');
    assert.ok(tr.run(run0.id).channels.sem_c2_penis_x);
    await tr.gridFrame({ tracker: gt });
    assert.equal(tracks(log).length, 2, 'nothing new: no call');
  } finally { await server.close(); }
});

test('a repaint in one run scene re-tracks it there only: a new seed of that part in another run scene joins its seed there', async () => {
  const shots = [{ start_ms: 0, end_ms: 3000, groups: [G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])] }, { start_ms: 3000, end_ms: 6000, groups: [G('c1', 'torso', 3500, [0.3, 0.2, 0.5, 0.4])] }];
  const { server, app, tr } = await setup(null, undefined, { shots });
  try {
    await tr.track(); plays(tr);
    const id = tr.runs.find((r) => !r.tag).id;
    assert.equal(tr.run(id).scenes.length, 2);
    app.doc.shots = [{ ...app.doc.shots[0], groups: [G('c1', 'torso', 500, [0.31, 0.2, 0.5, 0.41])] }, { ...app.doc.shots[1], groups: [...app.doc.shots[1].groups, G('c1', 'torso', 4500, [0.35, 0.2, 0.55, 0.4])] }];
    assert.deepEqual(tr.addPlan().items.map((x) => x.redo), [['c1_torso@0']], 'the redo is the first run scene\'s');
    await tr.track();
    const seeds = tr.run(id).groupSeeds.map((s) => `${s.name}@${s.t_ms}`).sort();
    assert.deepEqual(seeds, ['c1_torso@3500', 'c1_torso@4500', 'c1_torso@500'], 'the second scene\'s old seed stays, stitched with the new one');
    assert.equal(tr.error, '');
  } finally { await server.close(); }
});

test('Track ROI over a picked range across two run scenes: a run of its own (an add would track only the first)', async () => {
  const shots = [{ start_ms: 0, end_ms: 3000, groups: [G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])] }, { start_ms: 3000, end_ms: 6000, groups: [G('c1', 'torso', 3500, [0.3, 0.2, 0.5, 0.4])] }];
  const { server, app, tr, log } = await setup(null, undefined, { shots });
  try {
    await tr.track(); plays(tr);
    const id = tr.runs.find((r) => !r.tag).id;
    S1(app, (gs) => [...gs, G('c1', 'hips', 1000, [0.2, 0.5, 0.4, 0.7])]);
    const n = tr.runs.filter((r) => !r.tag).length;
    await tr.trackPart('c1_hips', { t0: 0, t1: 6000, kind: 'range' });
    assert.ok(!tracks(log).at(-1).groups_only, 'not an add');
    assert.equal(tr.runs.filter((r) => !r.tag).length, n + 1, 'a run of its own');
    assert.ok(!tr.run(id).channels.sem_c1_hips_x);
  } finally { await server.close(); }
});

test('context parts go without their own passes (an already tracked shaft is not measured again)', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'anus', 500, [0.4, 0.4, 0.5, 0.5]), G('c1', 'hips', 500, [0.3, 0.3, 0.6, 0.6]), { ...G('c2', 'penis', 500, [0.6, 0.5, 0.7, 0.7]), shaft: true, knot: [SQ(0.6, 0.5, 0.62, 0.7)] }]);
  try {
    await tr.track(); plays(tr);
    S1(app, (gs) => [...gs, { ...G('c2', 'tail', 500, [0.7, 0.2, 0.8, 0.4]), depth: true }]);
    await tr.track();
    const req = tracks(log).at(-1);
    assert.equal(req.groups[0].name, 'c2_tail');
    assert.ok(req.groups.length === 4 && !req.groups.slice(1).some((g) => g.shaft || g.depth || g.key || g.knot || g.fixes), JSON.stringify(req.groups.slice(1).map((g) => Object.keys(g))));
  } finally { await server.close(); }
});

test('the stale check: only the runs that receive count; a cut moved by less than 3 frames is the same cut', async () => {
  const shots = [{ start_ms: 0, end_ms: 3000, groups: [G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])] }, { start_ms: 3000, end_ms: 6000, groups: [] }];
  const { server, app, tr } = await setup(null, undefined, { shots });
  try {
    await tr.track(); plays(tr);
    const a = tr.runs.find((r) => !r.tag);
    tr.paramsBy = { ...tr.paramsBy, 'fake.groups': { ...(tr.paramsBy['fake.groups'] || {}), group_points: 32 } };
    await newRun(tr);
    const b = tr.runs.find((r) => !r.tag && r.id !== a.id);
    assert.ok(tr.useRun(b.id, 3000, 6000));
    tr.paramsBy = { ...tr.paramsBy, 'fake.groups': { ...tr.paramsBy['fake.groups'], group_points: 0 } };
    S1(app, (gs) => [...gs, G('c1', 'hips', 1000, [0.2, 0.5, 0.4, 0.7])]);
    const plan = tr.addPlan({ t0: 0, t1: 3000 });
    assert.deepEqual(plan?.items.map((x) => [x.run.id, x.groups.map((g) => g.name)]), [[a.id, ['c1_hips']]], 'B (other params) overlaps but receives nothing: an add into A');
    const cut = (t) => { app.doc.shots = [{ ...app.doc.shots[0], end_ms: t }, { ...app.doc.shots[1], start_ms: t }]; };
    cut(3060);   // 60 ms: rounded to 100 ms groups it was 30 vs 31
    assert.ok(tr.addPlan({ t0: 0, t1: 6000 }), 'a cut 60 ms off (within 3 frames): no re-track');
    cut(3400);
    assert.equal(tr.addPlan({ t0: 0, t1: 6000 }), null, 'a cut moved by 400 ms: a re-track');
  } finally { await server.close(); }
});

test('Track ROI over a part whose SAM track was stopped early tracks the whole shot, not the kept stretch again', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    const own = () => tr.runs.filter((r) => !r.tag), side = app.backend.sidecar;
    app.backend.sidecar = async (q, h) => { const r = await side(q.cmd === 'track' && !q.tag ? { ...q, end_ms: 2500 } : q, h); if (q.cmd === 'track') r.result.partial = true; return r; };
    const a = await tr.trackPart('c1_torso');
    assert.deepEqual([a.partial, a.range.end], [true, 2500], tr.error);
    app.backend.sidecar = side; plays(tr); app.doc.range = null;   // nothing picked: the part's shot
    const b = await tr.trackPart('c1_torso'), q = tracks(log).filter((r) => r.tracker === 'sam2_mask').at(-1);
    assert.deepEqual([!!q.groups_only, q.start_ms, q.end_ms], [false, 0, 6000]);
    assert.deepEqual([own().map((r) => r.id), !!b.partial, b.range.end], [[b.id], false, 6000], 'and it takes the place of the stopped one');
  } finally { await server.close(); }
});

test('a second Track ROI keeps the first part: added to the first part\'s run', async () => {
  const { server, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    const own = () => tr.runs.filter((r) => !r.tag);   // (not the camera check's hidden run)
    const a = await tr.trackPart('c1_torso');
    assert.ok(a && own().length === 1, tr.error);
    assert.deepEqual(a.groupSeeds?.map((s) => s.name), ['c1_torso'], 'its seed kept');
    const torso = tr.runs[0].channels.sem_c1_torso_x;
    const b = await tr.trackPart('c2_penis');
    assert.equal(own().length, 1, 'the second part goes into the first run');
    assert.equal(b.id, a.id);
    assert.deepEqual([tracks(log).at(-1).tracker, tracks(log).at(-1).groups_only], ['sam2_mask', true]);
    assert.equal(tr.run(a.id).channels.sem_c1_torso_x, torso, 'the first part as it was');
    const pen = tr.run(a.id).channels.sem_c2_penis_x;
    assert.ok(pen);
    // Track ROI on a part the run has: tracked again, the other part untouched
    await tr.trackPart('c1_torso');
    assert.equal(own().length, 1);
    assert.notEqual(tr.run(a.id).channels.sem_c1_torso_x, torso, 're-tracked');
    assert.equal(tr.run(a.id).channels.sem_c2_penis_x, pen);
    assert.deepEqual(tr.run(a.id).groupSeeds.map((s) => s.name), ['c2_penis', 'c1_torso']);
  } finally { await server.close(); }
});

test('paw-elw91: Depth turned on for a part adds its depth pass (sem_<name>_in) to the run; the other parts are not tracked again', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'hips', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'tail', 500, [0.6, 0.5, 0.7, 0.7])]);
  try {
    await tr.track();
    const run0 = tr.runs[0], hips = run0.channels.sem_c1_hips_x;
    assert.ok(!run0.channels.sem_c2_tail_in, 'no depth yet');
    S1(app, (gs) => gs.map((g) => (g.name === 'c2_tail' ? { ...g, depth: true } : g)));
    assert.deepEqual(tr.addPlan().items.map((x) => [x.groups.map((g) => g.name), x.redo]), [[['c2_tail'], ['c2_tail@0']]]);
    await tr.track();
    const req = tracks(log).at(-1);
    assert.deepEqual([req.groups_only, req.groups.map((g) => [g.name, !!g.depth])], [true, [['c2_tail', true], ['c1_hips', false]]], 'the part, with the receiving part along (not merged)');
    const run = tr.runs[0];
    assert.equal(run.id, run0.id);
    assert.equal(run.channels.sem_c1_hips_x, hips, 'the receiving part: the same channel, not re-merged');
    assert.ok(run.channels.sem_c2_tail_in && run.channels.sem_c2_tail_len, 'its depth channels');
    assert.equal(run.scenes[0].shaft?.c2_tail?.role, 'part', 'the pass\' record');
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'depth there: nothing to do');
  } finally { await server.close(); }
});

test('paw-xlse7: a run from before the key-part default, on a toy act with the toy painted: T adds the toy\'s depth only', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'anus', 500, [0.4, 0.4, 0.5, 0.5]), G('y1', 'penis', 500, [0.6, 0.5, 0.7, 0.7])]);
  try {
    const { pathOfAct } = await server.ssrLoadModule('/src/features/timeline/paths.js');
    app.doc.marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'AN4', path: pathOfAct('AN4') }];   // dildo sitting: the toy is the key part
    await tr.track();
    const sent = tracks(log).at(-1).groups.find((g) => g.name === 'y1_penis');
    assert.ok(sent.shaft && sent.key, 'the toy goes with SAM depth by default (no flag of his)');
    // the run as Track made it before paw-xlse7: the toy tracked as a plain part (no depth channels, no record, its seed sent without depth)
    const r0 = tr.runs[0], channels = Object.fromEntries(Object.entries(r0.channels).filter(([k]) => !/^sem_y1_penis_(in|len|knot|bx|by|ex|ey|w)/.test(k)));
    tr.patchRun(r0.id, { channels, scenes: r0.scenes.map(({ shaft: _, ...s }) => s), groupSeeds: r0.groupSeeds.map(({ d: _, ...s }) => s) });   // eslint-disable-line no-unused-vars
    const run0 = tr.runs[0], anus = run0.channels.sem_c1_anus_x;
    assert.ok(!run0.channels.sem_y1_penis_in && !run0.scenes[0].shaft, 'an old run: no depth');
    assert.deepEqual(tr.addPlan().items.map((x) => [x.groups.map((g) => g.name), x.redo]), [[['y1_penis'], ['y1_penis@0']]]);
    const n = tracks(log).length;
    await tr.track();
    assert.equal(tracks(log).length, n + 1, 'one call');
    const req = tracks(log).at(-1);
    assert.deepEqual([req.groups_only, req.groups.map((g) => g.name)], [true, ['y1_penis', 'c1_anus']], 'the toy, the receiving part along');
    const run = tr.runs[0];
    assert.equal(run.id, run0.id);
    assert.equal(run.channels.sem_c1_anus_x, anus, 'the rest: not tracked again');
    assert.ok(run.channels.sem_y1_penis_in, 'the toy\'s depth');
    assert.ok(run.scenes[0].shaft?.y1_penis, 'its record');
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'depth there: nothing to do');
    // a depth pass that found nothing (no record, no _in) is not run again on every T: its seed says it was sent with depth
    tr.patchRun(run.id, { channels: Object.fromEntries(Object.entries(run.channels).filter(([k]) => !k.startsWith('sem_y1_penis_in'))), scenes: run.scenes.map(({ shaft: _, ...s }) => s) });   // eslint-disable-line no-unused-vars
    assert.deepEqual(tr.addPlan(), { items: [], n: 0 }, 'sent with depth before: not again');
  } finally { await server.close(); }
});

// the owner 2026-12-17: "a normal t track over flow should create a new tapnext run" (paw-oqwb3 had T add the parts to the pass)
test('T over a Flow pass makes a new points run with the painted parts; the pass stays as it was', async () => {
  const { server, app, tr, log } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    app.doc.media = { ...app.doc.media, durationMs: 6000 };
    app.doc.axes = { ...app.doc.axes, stroke: [] };   // nothing baked: the pass plays the shot
    const flow = await tr.flowPass();
    assert.ok(flow, tr.error);
    const pass0 = tr.run(flow.id);
    assert.equal(tr.addPlan(), null, 'nothing to add to: T makes a run');
    await tr.track();
    assert.equal(tr.runs.length, 2, 'a new run');
    const run = tr.runs.find((r) => r.id !== flow.id);
    assert.equal(run.tracker, tracks(log).at(-1).tracker, 'of the points tracker');
    assert.ok(run.channels.sem_c1_torso_x && run.channels.sem_c2_penis_x, 'with the painted parts');
    assert.equal(tr.run(flow.id).channels, pass0.channels, 'the pass as it was');
    assert.ok(tr.runRanges.some((r) => r.run === run.id), 'the new run plays');
  } finally { await server.close(); }
});

test('undo takes an add back (the run as it was), redo puts it in again', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track(); plays(tr);
    const run0 = tr.runs[0];
    S1(app, (gs) => [...gs, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])]);
    await tr.track();
    const added = tr.runs[0];
    assert.ok(added.channels.sem_c2_penis_x);
    assert.match(app.undo()?.label || '', /^Add Top penis to /);
    tr.syncAdds();   // the store's effect (it does not run under SSR)
    const back = tr.runs[0];
    for (const k of ['frames', 'groupSeeds', 'notes']) assert.equal(back[k], run0[k], `undo: ${k} as before`);
    assert.deepEqual(Object.keys(back.channels).sort(), Object.keys(run0.channels).sort(), 'undo: its channels gone');
    for (const k of Object.keys(run0.channels)) assert.equal(back.channels[k], run0.channels[k], `undo: ${k} the same channel`);
    assert.deepEqual(back.scenes, run0.scenes, 'undo: the scenes\' records as before');
    assert.equal(back.id, run0.id);
    assert.equal(tr.addPlan().n, 1, 'the part is new for it again');
    app.redo();
    tr.syncAdds();
    for (const k of ['frames', 'groupSeeds']) assert.equal(tr.runs[0][k], added[k], `redo: ${k}`);
    assert.deepEqual(tr.runs[0].scenes, added.scenes, 'redo: the scenes\' records');
    assert.equal(tr.runs[0].channels.sem_c2_penis_x, added.channels.sem_c2_penis_x, 'redo: the part\'s channel');
  } finally { await server.close(); }
});

test('undo of an add takes back only what it changed: an edit made while it ran stays; a source pick made after it is its own step', async () => {
  let during = null;
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])], (r) => { if (r.groups_only) during?.(); return false; });
  try {
    await tr.track(); plays(tr);
    const id = tr.runs[0].id, sway = { t: Float64Array.of(0, 1000), v: Float32Array.of(0, 1), min: 0, max: 1 };
    during = () => tr.patchRun(id, { channels: { ...tr.run(id).channels, sem_c1_torso_sway: sway } });   // e.g. fixShaft's sway, while the add runs
    S1(app, (gs) => [...gs, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])]);
    await tr.track();
    assert.ok(tr.run(id).channels.sem_c2_penis_x && tr.run(id).channels.sem_c1_torso_sway === sway);
    assert.ok(tr.linkScene(0, id, 'sem_c1_torso_proj'), 'his source pick, after the add');
    const pick = JSON.stringify(linkOf(tr, id));
    assert.equal(app.undo()?.label, 'Signal: channel', 'Dec 19: his pick is an undo step of its own');
    tr.syncShelf();
    assert.notEqual(JSON.stringify(linkOf(tr, id)), pick, 'the pick taken back');
    app.undo(); tr.syncAdds(); tr.syncShelf();
    const back = tr.run(id);
    assert.ok(!back.channels.sem_c2_penis_x, 'the add is taken back');
    assert.equal(back.channels.sem_c1_torso_sway, sway, 'the edit made while it ran stays');
    app.redo(); tr.syncAdds(); tr.syncShelf();
    app.redo(); tr.syncShelf();
    assert.ok(tr.run(id).channels.sem_c2_penis_x && tr.run(id).channels.sem_c1_torso_sway === sway);
    assert.equal(JSON.stringify(linkOf(tr, id)), pick, 'his pick again, no stale link');
  } finally { await server.close(); }
});

test('a history jump forward over an add and a later erase: the erased part stays out (the add re-applied, then the seeds)', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])]);
  try {
    await tr.track(); plays(tr);
    const id = tr.runs[0].id;
    S1(app, (gs) => [...gs, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8])]);
    await tr.track();
    app.transact('Erase the penis', () => S1(app, (gs) => gs.filter((g) => g.name !== 'c2_penis')));
    tr.restitchSeeds();
    assert.ok(!tr.run(id).channels.sem_c2_penis_x, 'erased: out');
    app.undo(); app.undo();   // before the add (the effects: runAdds, then the seeds)
    tr.syncAdds(); tr.restitchSeeds();
    assert.ok(!tr.run(id).channels.sem_c2_penis_x);
    app.redo(); app.redo();   // one jump over both: the store's seeds effect may run first
    tr.restitchSeeds(); tr.syncAdds();
    assert.ok(!tr.run(id).channels.sem_c2_penis_x, 'the erase holds');
    app.undo(); tr.syncAdds(); tr.restitchSeeds();
    assert.ok(tr.run(id).channels.sem_c2_penis_x, 'undo of the erase: back');
  } finally { await server.close(); }
});

test('erasing a part\'s only painting drops its channels from the run; putting it back brings them back', async () => {
  const gs = [G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])];
  const { server, app, tr, log } = await setup(gs);
  try {
    await tr.track();
    const run0 = tr.runs[0], pen = Float32Array.from(run0.channels.sem_c2_penis_x.v), n = log.length;
    S1(app, () => [gs[0]]);
    tr.restitchSeeds();   // the store's effect
    const run = tr.runs[0];
    assert.ok(!run.channels.sem_c2_penis_x && !Object.keys(run.channels).some((k) => k.startsWith('sem_c2_penis_')), 'its channels gone');
    assert.ok(run.channels.sem_c1_torso_x, 'the other part stays');
    assert.equal(run.groupSeeds.find((s) => s.name === 'c2_penis').own, null);
    assert.equal(tr.addPlan().n, 0, 'nothing to track');
    S1(app, () => gs);
    tr.restitchSeeds();
    Array.from(tr.runs[0].channels.sem_c2_penis_x.v).forEach((x, i) => assert.ok(Math.abs(x - pen[i]) < 1e-5 || (x !== x && pen[i] !== pen[i]), `back at ${i}`));
    assert.equal(log.length, n, 'no sidecar call');
  } finally { await server.close(); }
});

test('a part added to a run whose direction he set: what plays keeps it, also where the part makes flow follow the parts; one undo step', async () => {
  const penis = G('c2', 'penis', 1500, [0.3, 0.2, 0.5, 0.4]), hips = G('c1', 'hips', 1500, [0.3, 0.5, 0.5, 0.7]);
  const { server, app, tr } = await setup([penis, hips], undefined, { shots: [{ start_ms: 0, end_ms: 3000, groups: [penis, hips] }] });
  app.doc.range = { t0: 0, t1: 3000 };
  try {
    await tr.track(); plays(tr);
    const pts = Array.from(tr.runs[0].points.at, (t, j) => [t, tr.runs[0].points.pos[j]]);   // the two parts' own stroke
    const like = (r, P) => { const Q = Array.from(r.points.at, (t, j) => [t, r.points.pos[j]]), near = (t) => P.reduce((m, p) => (Math.abs(p[0] - t) < Math.abs(m[0] - t) ? p : m))[1]; return Math.sign(Q.reduce((n, [t, y]) => n + (y - 50) * (near(t) - 50), 0)); };
    for (const up of [1, -1, 0]) for (const n of [1, 2]) {   // flow with or against the parts; he pressed F once, or there and back
      app.doc.shots = [{ start_ms: 0, end_ms: 3000, groups: [penis] }];
      await newRun(tr, { replace: true, take: true }); plays(tr);
      const id = tr.runs.at(-1).id;
      // one healthy part: flow plays, by itself; Track's own points (none: up 0) sign it once a second part is healthy
      tr.patchRun(id, { flow: pts.map(([t, p]) => [t, up < 0 ? 100 - p : p]), points0Primary: { at: Float64Array.from(up ? pts : [], (p) => p[0]), pos: Float64Array.from(up ? pts : [], (p) => p[1]) } });
      for (let k = 0; k < n; k++) tr.flipScene(0, tr.run(id));
      const was = like(tr.run(id), pts), flips = tr.run(id).flips;
      assert.ok(tr.run(id).flowScenes?.[0] && was, 'flow plays');
      app.doc.shots = [{ ...app.doc.shots[0], groups: [penis, hips] }];
      await tr.track();
      assert.deepEqual(tr.run(id).groupSeeds.map((s) => s.name), ['c2_penis', 'c1_hips'], tr.error);
      assert.equal(like(tr.run(id), pts), was, `flow ${up}, F ${n}x`);
      app.undo(); tr.syncAdds();
      assert.deepEqual([like(tr.run(id), pts), tr.run(id).flips], [was, flips], 'undo');
      app.redo(); tr.syncAdds();
      assert.equal(like(tr.run(id), pts), was, 'redo');
    }
  } finally { await server.close(); }
});

test('the missing part painted shot by shot, T after each: the second shot switches to Fused too', async () => {
  const at = (t) => [G('c2', 'penis', t, [0.3, 0.2, 0.5, 0.4]), G('c1', 'hips', t, [0.3, 0.5, 0.5, 0.7])], [p0, h0] = at(1500), [p1, h1] = at(4500);
  const { server, app, tr } = await setup([], undefined, { shots: [{ start_ms: 0, end_ms: 3000, groups: [p0] }, { start_ms: 3000, end_ms: 6000 }] });
  try {
    await tr.track(); plays(tr);
    // the real tracker follows a part in its own shot only (the fake one everywhere): nothing of it in the second shot yet
    const own = () => tr.patchRun(id, { channels: Object.fromEntries(Object.entries(tr.run(id).channels).map(([k, c]) => [k, k.startsWith('sem_') ? { ...c, v: c.v.map((x, j) => (c.t[j] < 3000 ? x : NaN)) } : c])), scenes: tr.run(id).scenes.map((x, k) => (k ? { ...x, groups: {} } : x)) });
    const id = tr.runs[0].id, put = (i, ...g) => { app.doc.shots = app.doc.shots.map((s, k) => (k === i ? { ...s, groups: [...(s.groups || []), ...g] } : s)); };
    tr.patchRun(id, { flow: Array.from({ length: 24 }, (_, i) => [i * 250, i % 2 ? 90 : 10]) }); tr.flipScene(0, tr.run(id)); tr.flipScene(0, tr.run(id));
    own(); assert.deepEqual(tr.run(id).flowScenes, [true, true]);
    put(0, h0); await tr.track(); assert.deepEqual(tr.run(id).flowScenes, [false, true], tr.error);
    own(); const first = Array.from(tr.run(id).channels.sem_c2_penis_x.v.slice(0, 80));
    put(1, p1, h1); await tr.track(); assert.equal(tr.error, ''); assert.ok(!tr.run(id).flowScenes?.some(Boolean));
    assert.deepEqual(Array.from(tr.run(id).channels.sem_c2_penis_x.v.slice(0, 80)), first, 'the first shot keeps its track');
    app.undo(); tr.syncAdds(); assert.deepEqual(tr.run(id).flowScenes, [false, true]);
  } finally { await server.close(); }
});

test('the missing part painted after a first T: the shot plays Fused, as if both were painted before; another shot, a source he picked and Smart stroke off stay; undo and redo', async () => {
  const penis = G('c2', 'penis', 1500, [0.3, 0.2, 0.5, 0.4]), hips = G('c1', 'hips', 1500, [0.3, 0.5, 0.5, 0.7]);
  for (const his of [null, { source: 'sem_c2_penis_y' }, { smart: false }]) {
    const { server, app, tr } = await setup([], undefined, { shots: [{ start_ms: 0, end_ms: 3000, groups: [penis] }, { start_ms: 3000, end_ms: 6000 }] });
    try {
      await tr.track(); plays(tr);
      const id = tr.runs[0].id, line = () => Array.from(tr.run(id).points.at, (t, j) => [t, tr.run(id).points.pos[j]]), late = () => line().filter(([t]) => t >= 3200);   // (a turn on the cut is stitched)
      tr.patchRun(id, { flow: Array.from({ length: 24 }, (_, i) => [i * 250, i % 2 ? 90 : 10]) }); tr.flipScene(0, tr.run(id)); tr.flipScene(0, tr.run(id));
      if (his) { app.player.seek(1000); tr.setDerive(0, his); }
      const was = line(), end = late(), set = [tr.shotDerive(0, id)?.smart, tr.shotDerive(0, id)?.source];
      if (his) assert.ok(set[0] === false || set[1], 'his pick is there');
      if (!his) assert.ok(tr.run(id).flowScenes?.every(Boolean), 'one part: flow plays');
      app.doc.shots = app.doc.shots.map((s, i) => (i ? s : { ...s, groups: [...s.groups, hips] }));
      await tr.track();
      assert.equal(tr.runs.length, 1); assert.ok(tr.run(id).channels.sem_c1_hips_x, tr.error);
      const d = tr.shotDerive(0, id);
      if (his) { assert.deepEqual([d.smart, d.source], set); continue; }
      assert.equal(d.smart, true); assert.equal(tr.shotDerive(1, id)?.smart, undefined);
      assert.deepEqual(tr.run(id).flowScenes, [false, true], 'the shot with both parts plays them, the other one flow');
      assert.notDeepEqual(line(), was); assert.deepEqual(late(), end);
      const now = line();
      app.undo(); tr.syncAdds(); assert.deepEqual(line(), was, 'undo');
      app.redo(); tr.syncAdds(); assert.deepEqual(line(), now, 'redo');
    } finally { await server.close(); }
  }
});

// paw-fzqpd: the part made the run a composed one, and every cut of it was stitched (levels carried, turns at the cuts merged),
// under a toast that says the rest is unchanged
test('a part added to a Flow pass in one shot: every point of the other shots stays, and their source reads as before', async () => {
  const shots = [0, 1, 2, 3, 4].map((k) => ({ start_ms: k * 5000, end_ms: (k + 1) * 5000 }));
  const { server, app, tr } = await setup([], undefined, { shots });
  try {
    app.doc.media = { ...app.doc.media, durationMs: 25000 };
    app.doc.axes = { ...app.doc.axes, stroke: [] };   // nothing baked: the pass plays
    app.doc.marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'stroking' }];   // one action over every cut: a stitch would carry the levels too
    const id = (await tr.flowPass()).id, src = () => [0, 1, 2, 3, 4].map((i) => tr.shotSource(tr.run(id), i));
    const pts = () => [...tr.run(id).points.at].map((t, k) => [t, tr.run(id).points.pos[k]]).filter(([t]) => t < 10000 || t >= 15000);
    const was = pts(), said = src();
    app.doc.shots = app.doc.shots.map((s, i) => (i === 2 ? { ...s, groups: [G('c2', 'penis', 11000, [0.5, 0.6, 0.6, 0.8])] } : s));
    await tr.trackPart('c2_penis', { t0: 10000, t1: 15000, kind: 'playhead' });
    assert.ok(tr.run(id).channels.sem_c2_penis_x, tr.error || 'the part is in the pass');
    assert.ok(was.length > 8, `points: ${was.length}`);
    assert.deepEqual(pts(), was);
    assert.deepEqual(src().filter((_, i) => i !== 2), said.filter((_, i) => i !== 2));
  } finally { await server.close(); }
});

test('a part painted on one half of a split run goes into both halves by one track; each keeps its source and its direction; undo and redo take both', async () => {
  const { server, app, tr, log } = await setup([G('c2', 'penis', 500, [0.3, 0.2, 0.5, 0.4]), G('c1', 'hips', 500, [0.3, 0.5, 0.5, 0.7])]);
  try {
    await tr.track(); plays(tr);
    const a = tr.runs[0].id;
    tr.splitRun(a, 3000);
    const b = tr.runs.find((r) => r.id !== a).id, has = (id) => !!tr.run(id).channels.sem_c1_torso_x;
    tr.flipScene(0, tr.run(b)); tr.setSource('sem_c1_hips_y', b); tr.syncShelf();
    const his = (id) => JSON.stringify([app.doc.shots[0].derives?.[id], tr.run(id).flips, tr.shotSource(tr.run(id), 0)]), was = [his(a), his(b)], n = tracks(log).length;
    S1(app, (gs) => [...gs, G('c1', 'torso', 4500, [0.5, 0.6, 0.6, 0.8])]);   // on the second half
    await tr.track();
    assert.equal(tr.error, '');
    assert.deepEqual([has(a), has(b), tracks(log).length - n], [true, true, 1]);
    assert.deepEqual(tr.run(a).channels.sem_c1_torso_x.v, tr.run(b).channels.sem_c1_torso_x.v, 'over the whole range, in both');
    assert.equal(his(b), was[1], 'his half as he set it');
    assert.equal(tr.selectedId, b, 'the half he painted on');
    assert.match(tr.notice, /#1a.* and #1b/);
    assert.equal(tr.addPlan().n, 0, 'nothing new for either half');
    app.undo(); tr.syncAdds();
    assert.deepEqual([has(a), has(b), his(a), his(b)], [false, false, ...was], 'undo');
    app.redo(); tr.syncAdds();
    assert.deepEqual([has(a), has(b), his(b)], [true, true, was[1]], 'redo');
    // a part only one half has (added before the halves were one receiver): T gives it to the other
    tr.patchRun(a, { groupSeeds: tr.run(a).groupSeeds.filter((s) => s.name !== 'c1_torso'), channels: Object.fromEntries(Object.entries(tr.run(a).channels).filter(([k]) => !k.startsWith('sem_c1_torso'))) });
    await tr.track();
    assert.deepEqual([tr.error, has(a), has(b), tr.run(b).groupSeeds.filter((s) => s.name === 'c1_torso').length], ['', true, true, 1]);
  } finally { await server.close(); }
});

test('while T works, its frames carry the painted parts\' names (what the live view and the dock say)', async () => {
  const { server, app, tr } = await setup([G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), G('c2', 'penis', 500, [0.5, 0.6, 0.6, 0.8])]);
  try {
    const side = app.backend.sidecar; let seen = null;
    app.backend.sidecar = (q, h) => { if (q.cmd === 'track') seen = tr.live.frames.names; return side(q, h); };
    await tr.track();
    assert.deepEqual(seen, ['penis', 'balls', 'hips', 'c1_torso', 'c2_penis']);
  } finally { await server.close(); }
});

// paw-69n87: shots 1 and 4 picked (Shift+click), T: those two, never 2 and 3 between them
const PICK = { t0: 0, t1: 6000, kind: 'shots', shots: [0, 3], spans: [{ t0: 0, t1: 1500 }, { t0: 4500, t1: 6000 }] };
const FOUR = (a = [], b = []) => [{ start_ms: 0, end_ms: 1500, groups: a }, { start_ms: 1500, end_ms: 3000, groups: b }, { start_ms: 3000, end_ms: 4500 }, { start_ms: 4500, end_ms: 6000, kind: 'still' }];
const spansOf = (l) => l.map((r) => [r.start_ms, r.end_ms, (r.groups || []).map((g) => g.name).join()]);

test('T on picked shots tracks exactly those, each with its own paintings, a guessed outro too; again: one undo step', async () => {
  const torso = G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]);
  const { server, app, tr, log } = await setup(null, undefined, { shots: FOUR([torso], [G('c1', 'hips', 2000, [0.3, 0.2, 0.5, 0.4])]), box: true });
  try {
    const gt = tr.trackers.find((x) => x.id === 'fake.groups'), said = [];
    app.toast = (m) => said.push(m);
    const side = app.backend.sidecar;   // the fake's runs have no points, and a run with none takes no range
    app.backend.sidecar = async (q, h) => {
      const r = await side(q, h), at = Array.from({ length: Math.floor((q.end_ms - q.start_ms) / 100) }, (_, k) => q.start_ms + 100 * k), v = at.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 95)]);
      return q.cmd === 'track' ? { ...r, result: { ...r.result, samples: v, points: at.map((t, k) => ({ at: t, pos: k % 2 ? 90 : 10 })), channels: { ...r.result.channels, primary: v } } } : r;
    };
    await tr.gridFrame({ tracker: gt, span: PICK });
    assert.deepEqual(spansOf(tracks(log)), [[0, 1500, 'c1_torso'], [4500, 6000, '']]);
    assert.ok(tracks(log).every((r) => r.params.box_seed === 'grid'), 'the grid, as T on one shot');
    assert.ok(!said.some((m) => /Not tracked/.test(m)), 'he picked the outro: tracked');
    const plays0 = JSON.stringify(app.doc.runRanges), n = app.history.index;
    assert.deepEqual(tr.runRanges.map((r) => [r.t0, r.t1]), [[0, 1500], [4500, 6000]]);
    tr.paramsBy = { ...tr.paramsBy, [gt.id]: { ...tr.paramsBy[gt.id], box_points: 32 } };
    app.settings.set('tracking.gridPoints', 256);   // other params: tracked again
    await tr.gridFrame({ tracker: gt, span: PICK });
    assert.equal(tracks(log).length, 4);
    assert.notEqual(JSON.stringify(app.doc.runRanges), plays0);
    assert.equal(app.history.index, n + 1, 'both shots re-tracked: one step');
    app.undo(); tr.syncShelf();
    assert.equal(JSON.stringify(app.doc.runRanges), plays0, 'both earlier runs back');
  } finally { await server.close(); }
});

test('T on picked shots that are tracked adds the part painted in one of them, not the one painted between', async () => {
  const torso = G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4]), late = G('c1', 'torso', 4800, [0.3, 0.2, 0.5, 0.4]), shots = FOUR([torso]);
  shots[3].groups = [late];
  const { server, app, tr, log } = await setup(null, undefined, { shots, box: true });
  try {
    const gt = tr.trackers.find((x) => x.id === 'fake.groups');
    await tr.gridFrame({ tracker: gt, span: PICK }); plays(tr);
    const n = tracks(log).length;
    app.doc.shots = app.doc.shots.map((s, i) => (i === 0 ? { ...s, groups: [...s.groups, G('c2', 'penis', 800, [0.5, 0.6, 0.6, 0.8])] } : i === 1 ? { ...s, groups: [G('c2', 'tail', 2000, [0.5, 0.6, 0.6, 0.8])] } : s));
    await tr.gridFrame({ tracker: gt, span: PICK });
    assert.deepEqual(tracks(log).slice(n).map((r) => [!!r.groups_only, r.groups.map((g) => g.name).join()]), [[true, 'c2_penis']]);
  } finally { await server.close(); }
});

test('Track part on picked shots: the part in each of them it is painted in, never over the shots between', async () => {
  const at = (t) => [G('c1', 'hips', t, [0.3, 0.2, 0.5, 0.4])], shots = FOUR(at(500), at(2000));
  shots[3].groups = at(5000);
  const { server, tr, log } = await setup(null, undefined, { shots });
  try {
    assert.deepEqual(tr.paintedParts({ ...PICK, spans: PICK.spans.slice(1) }).map((p) => p.group.t_ms), [5000]);
    await tr.trackPart('c1_hips', PICK);
    assert.deepEqual(spansOf(tracks(log).filter((r) => r.groups?.length)), [[0, 1500, 'c1_hips'], [4500, 6000, 'c1_hips']], 'the other calls are its camera checks');
    assert.ok(tracks(log).every((r) => r.end_ms <= 1500 || r.start_ms >= 4500));
  } finally { await server.close(); }
});
