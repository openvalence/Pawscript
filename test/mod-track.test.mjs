// A modifier's own runs through the real store (tracking/mod-track.js trackMod, the sidecar job stubbed) and the one gate
// for its measured depth (mod-runs.js measureSpans / mods-tracked.js resolveTracked).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { measureSpans, setSeed, ownRuns } from '../src/features/timeline/mod-runs.js';
import { trackedBy, resolveTracked } from '../src/features/timeline/mods-tracked.js';
import { CASES } from './fusion-synth.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, MOD, FX, R, FIN;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, MOD, FX, R, FIN] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/mod-track.js', '/src/features/timeline/commands-fx.js',
    '/src/features/timeline/commands-range.js', '/src/lib/finish.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const SAM = { id: 'sam2_mask', name: 'SAM 2 (mask)', roi: 'box_or_points', params: [] };
const G = (name, t) => { const [who, part] = name.split('_'); return { name, who, part, poly: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3]], t_ms: t, source: 'user' }; };
function mk(doc) {
  const dur = doc.shots.at(-1).end_ms;
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [], ghosts: [], loops: [], plan: [], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: dur, fps: 30, width: 640, height: 360 }, ...doc }, keys: false });
  app.toast = () => {};
  app.mode = 'track';
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media.path);
  tr.listed = true;
  tr.trackers = [SAM];
  return { app, tr };
}

test('a modifier\'s Track seeded on an earlier shot of its action run is told the hard cuts it crosses', async () => {
  const shots = [0, 2000, 4000, 6000, 8000].map((t) => ({ start_ms: t, end_ms: t + 2000 }));
  shots[2].groups = [{ name: 'c2_balls', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], t_ms: 4500 }];
  const { app, tr } = mk({ shots, marks: [{ id: 'b1', kind: 'base', tag: 'oral', t0: 4000, t1: 10000 }], fx: [{ id: 'o1', kind: 'orgasm', t0: 8200, t1: 9800, params: {} }] });
  const reqs = [];
  tr.job = async (label, req) => { reqs.push({ label, req }); return { canceled: true }; };
  await MOD.trackMod(app, 'o1');
  const tk = reqs.find((x) => x.label === 'track')?.req;
  assert.ok(tk, 'a track job');
  assert.deepEqual([tk.start_ms, tk.end_ms, tk.roi?.t_ms], [4500, 9800, 4500], 'seeded on the shot-3 frame, the range reaching it');
  assert.deepEqual((tk.cuts || []).map((c) => [c.t_ms, c.kind]), [[6000, 'hard'], [8000, 'hard']], 'the hard cuts inside its range are sent');
});

// a knotting whose own SAM run goes in and out under it (strokes: no knot-in fit), the run its src names
const strokes = () => {
  const t = [], v = [], c = [];
  for (let ms = 0; ms <= 6000; ms += 33) { t.push(ms); v.push(0.5 + 0.3 * Math.sin(ms / 250)); c.push(0.9); }
  return { id: 'r1', mod: 'k', tracker: 'sam2_mask', range: { start: 0, end: 6000 }, channels: { sem_c2_penis_in: { t: Float64Array.from(t), v: Float32Array.from(v) }, sem_c2_penis_in_conf: { t: Float64Array.from(t), v: Float32Array.from(c) } } };
};
test('the measured depth spliced into the points means the modifier\'s generated curve stays out, fit or not', () => {
  const run = strokes(), m = { id: 'k', kind: 'knotting', t0: 1000, t1: 5000, params: { mode: 'single' }, src: { run: 'r1' } };
  assert.equal(trackedBy(m, run), null, 'strokes, not a push: no knot-in fit');
  assert.equal(measureSpans([m], [run]).length, 1, 'its depth is spliced into the shot run\'s signal');
  const res = resolveTracked([m], () => null, () => [run]);
  assert.ok(res.list.find((x) => x.id === 'k').muted, 'so its generated curve stays out');
  assert.deepEqual([res.by.get('k')?.run, res.by.get('k')?.measured, res.by.get('k')?.own], ['r1', true, true], 'labeled as tracked by its own run\'s depth');
  // a Push in over the same in-and-out (no push fit): spliced, so its generated push stays out (muted, or following the motion)
  const m2 = { ...m, kind: 'insertion', params: { to: 0 }, src: { run: 'r1', ch: 'sem_c2_penis_in' } };
  assert.equal(measureSpans([m2], [run]).length, 1);
  const x2 = resolveTracked([m2], () => null, () => [run]).list.find((x) => x.id === 'k');
  assert.ok(x2.muted || x2.follow, JSON.stringify(x2));
  // the gates agree the other way too: nothing spliced (cycles, the owner's own curve), the curve plays
  for (const p of [{}, { mode: 'single', depth: 40 }]) {
    const m3 = { ...m, params: p };
    assert.equal(measureSpans([m3], [run]).length, 0);
    assert.ok(!resolveTracked([m3], () => null, () => [run]).list.find((x) => x.id === 'k').muted, JSON.stringify(p));
  }
});

test('Ctrl+Z of "tracked by its own run" after a correction re-track gives back the run it replaced', async () => {
  const push = (a, b) => { const t = []; for (let x = 0; x < 10000; x += 33) t.push(x); return { in: t.map((x) => [x, x < a ? 0 : x > b ? 1 : (x - a) / (b - a)]), conf: t.map((x) => [x, 1]) }; };
  const p = push(2000, 4000);
  const m = setSeed({ id: 'i', kind: 'insertion', t0: 1000, t1: 5000, params: { to: 0 } }, 0, [G('c2_penis', 2000), G('c1_anus', 2000)], 2000);
  const { app, tr } = mk({ shots: [{ start_ms: 0, end_ms: 10000 }], fx: [m] });
  tr.job = async (label) => (label === 'track' ? { result: { samples: p.in.map(([t]) => [t, 0.5]), points: [{ at: 1000, pos: 0 }, { at: 5000, pos: 100 }], scenes: [{ start_ms: 1000, end_ms: 5000, sign: 1 }],
    channels: { sem_c2_penis_in: p.in, sem_c2_penis_in_conf: p.conf }, notes: [] } } : { canceled: true });
  const state = () => {
    const r = resolveTracked(app.doc.fx, () => null, (x) => ownRuns(tr.runs, x)), b = r.by.get('i');
    return { src: app.doc.fx[0].src?.run, by: b ? { run: b.run, auto: !!b.auto, measured: !!b.measured } : null, measure: measureSpans(app.doc.fx, tr.runs).map((s) => s.toJSON().run) };
  };
  const run1 = await MOD.trackMod(app, 'i', 'sam2_mask');
  assert.ok(run1?.id, 'its own run');
  const pre = state();
  assert.deepEqual(pre, { src: run1.id, by: { run: run1.id, auto: false, measured: true }, measure: [run1.id] });
  const run2 = await MOD.trackMod(app, 'i', 'sam2_mask', { replace: run1.id });
  assert.ok(run2 && run2.id !== run1.id);
  assert.deepEqual(tr.runs.filter((r) => r.mod === 'i').map((r) => r.id), [run2.id], 'the re-track replaces the run');
  assert.equal(app.history.undoLabel, 'Modifier: Push in tracked by its own run');
  app.undo(); tr.syncShelf();
  assert.deepEqual(state(), pre, 'the undo gives back the measured knot depth of before');
  assert.ok(tr.run(run1.id) && app.doc.ghosts.some((g) => g.id === run1.id), 'its run and ghost back');
  app.redo(); tr.syncShelf();
  assert.equal(state().src, run2.id);
  assert.deepEqual(tr.runs.filter((r) => r.mod === 'i').map((r) => r.id), [run2.id], 'redo replaces it again');
});

test('paw-14ueq: a modifier\'s Track on a document with no cuts is one scene, never the sidecar\'s own cut detector', async () => {
  const balls = { name: 'c2_balls', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], t_ms: 4500 };
  const track = async (shots, mode) => {
    const { app, tr } = mk({ shots, marks: [{ id: 'b1', kind: 'base', tag: 'oral', t0: 0, t1: 10000 }], fx: [{ id: 'o1', kind: 'orgasm', t0: 3000, t1: 9800, params: {} }] });
    if (mode) app.settings.set('tracking.scenes', mode);
    let tk = null;
    tr.job = async (label, req) => { if (label === 'track') tk = req; return { canceled: true }; };
    await MOD.trackMod(app, 'o1');
    return tk.cuts;
  };
  assert.deepEqual(await track([{ start_ms: 0, end_ms: 10000, groups: [balls] }]), [], 'one shot: no cuts key would let the sidecar scan the range');
  const two = [{ start_ms: 0, end_ms: 6000, groups: [balls] }, { start_ms: 6000, end_ms: 10000 }];
  assert.deepEqual((await track(two, 'detect')).map((c) => c.t_ms), [6000], 'Detect set for the shots\' runs: still the document\'s cuts');
  assert.deepEqual(await track(two, 'one'), []);
});

// a Tie (1-5 s) over the shot's own run (a synthetic hand job, fusion-synth.mjs: what the measured depth is spliced into); the
// sidecar's next track (the modifier's) answers with the shaft's inside fraction: in from 2 to 4 s, or in and out (no knot fits)
async function tieOverShotRun({ strokes = false, kind = 'knotting' } = {}) {
  const ts = Array.from({ length: 303 }, (_, i) => i * 33), IN = strokes ? ts.map((x) => [x, 0.5 + 0.3 * Math.sin(x / 250)]) : ts.map((x) => [x, Math.min(1, Math.max(0, (x - 2000) / 2000))]);
  const m = setSeed({ id: 'i', kind, t0: 1000, t1: 5000, params: kind === 'knotting' ? { mode: 'single', popAt: 0.5 } : { to: 0 } }, 0, [G('c2_penis', 2000), G('c1_anus', 2000)], 2000);
  const { app, tr } = mk({ shots: [{ start_ms: 0, end_ms: 20000 }], fx: [m] });
  app.finishEnv = () => R.finishEnv(app);   // as the timeline registers it (state.svelte.js)
  const hj = CASES.find((c) => c.id === 'handjob').make().run.channels, CH = Object.fromEntries(Object.entries(hj).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
  const answer = (channels, range, samples, points) => async (label) => (label === 'track' ? { result: { samples, points, scenes: [{ start_ms: range[0], end_ms: range[1], sign: 1 }], channels, notes: [] } } : { canceled: true });
  tr.job = answer(CH, [0, 20000], CH.who_pair_proj, [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }]);
  const shot = (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [] }, { start: 0, end: 20000 }, { axis: 'auto' }, null, [], { scenes: 'one' })).run;
  tr.job = answer({ sem_c2_penis_in: IN, sem_c2_penis_in_conf: IN.map(([t]) => [t, 0.95]) }, [1000, 5000], IN.map(([t]) => [t, 0.5]), [{ at: 1000, pos: 0 }, { at: 5000, pos: 100 }]);
  return { app, tr, shot };
}
const finalUnder = (app) => FIN.finalOf(app).filter((q) => q.at >= 1000 && q.at < 5000).map((q) => [q.at, q.pos]);
const stOf = (app) => { const r = FX.trackedOf(app), e = r.list.find((x) => x.id === 'i'); return { muted: !!e.muted, measured: !!r.by.get('i')?.measured }; };
const OUT = { muted: true, measured: true }, PLAYS = { muted: false, measured: false };
const HAND = Array.from({ length: 81 }, (_, i) => ({ at: i * 250, pos: i % 2 ? 90 : 10 }));

for (const o of [{}, { strokes: true }, { kind: 'insertion' }, { kind: 'insertion', strokes: true }]) {
  test(`paw-14ueq: a tracked ${o.kind ? 'Push in' : 'Tie'}${o.strokes ? ' (no fit)' : ''} plays over hand-placed points, not nothing`, async () => {
    const { app, tr, shot } = await tieOverShotRun(o);
    app.doc.runRanges = []; app.doc.axes = { ...app.doc.axes, stroke: HAND };   // the shot's run plays nowhere (its line still shows); his points do
    assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
    assert.equal(measureSpans(app.doc.fx, tr.runs).length, 1, 'measured');
    assert.ok(!app.liveOf('stroke'), 'nothing live to take the depth');
    assert.deepEqual(stOf(app), PLAYS);
    assert.notDeepEqual(finalUnder(app), HAND.filter((q) => q.at >= 1000 && q.at < 5000).map((q) => [q.at, q.pos]), 'it changes what plays');
    if (!o.strokes) assert.ok(FX.trackedOf(app).list.find((x) => x.id === 'i').params.push > 0, 'with the tracked timing');
    assert.ok(tr.run(shot.id));
  });
}
test('paw-14ueq: over a shot\'s run the depth is in the points: the curve stays out, the run\'s line hidden or not', async () => {
  const { app, shot } = await tieOverShotRun();
  assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
  assert.deepEqual(stOf(app), OUT);
  app.doc.ghosts = app.doc.ghosts.map((g) => (g.id === shot.id ? { ...g, visible: false } : g));
  assert.deepEqual(stOf(app), OUT);
});
test('paw-a3hd4: the shot\'s run plays under part of it only: one move stays one move, the whole curve plays and none is silent', async () => {
  for (const kind of ['knotting', 'insertion']) {
    const { app, shot } = await tieOverShotRun({ kind });
    assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
    app.doc.runRanges = app.doc.runRanges.map((r) => (r.run === shot.id ? { ...r, t1: 3000 } : r)); app.doc.axes = { ...app.doc.axes, stroke: HAND.filter((q) => q.at >= 3000) };
    assert.deepEqual(stOf(app), PLAYS, kind);
    const late = finalUnder(app).filter(([t]) => t > 3200 && t < 4800);
    assert.ok(late.every(([, pos], i) => !i || pos <= late[i - 1][1] + 20), `${kind}: the push, not his strokes: ${late}`);
  }
});
// what the review of finish3b / finish3c failed on: points that hold the depth stay as they play, whichever way they were made permanent
for (const [how, make] of [['Bake', ({ tr }) => tr.bake({ all: true })],
  ['a point edit', ({ app }) => { const s = FIN.finalOf(app).filter((q) => q.at !== 0); app.edit('Move', 'stroke', s.map((q, i) => (i === s.length - 1 ? { ...q, pos: q.pos > 50 ? 20 : 80 } : q)), { bake: true }); }]]) {
  for (const strokes of [false, true]) test(`paw-14ueq: the shot made permanent by ${how}${strokes ? ' (no fit)' : ''}, then its range or its run removed: what plays does not change`, async () => {
    for (const then of ['range', 'run']) {
      const x = await tieOverShotRun({ strokes }), { app, tr, shot } = x;
      const plain = finalUnder(app);
      assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
      tr.flipPreview = []; tr.dropPreviews();   // a preview dropped composes every run again: the app's timeline effect does, node runs none
      const f0 = finalUnder(app);
      assert.notDeepEqual(f0, plain, 'the depth is in what plays');
      make(x);
      assert.ok(!app.liveOf('stroke'), 'nothing live');
      assert.deepEqual(finalUnder(app), f0, how);
      if (then === 'range') tr.removeRange(tr.runRanges.find((r) => r.run === shot.id).id); else tr.remove(shot.id);
      assert.deepEqual(finalUnder(app), f0, `then its ${then} removed`);
    }
  });
}

// paw-dv5b3: tracked after the shot was baked, the depth goes nowhere (the baked points play): the curve plays till he unbakes
for (const o of [{}, { strokes: true }, { kind: 'insertion' }]) test(`paw-dv5b3: a tracked ${o.kind ? 'Push in' : 'Tie'}${o.strokes ? ' (no fit)' : ''} over a shot baked before it plays its curve, the toast offers Unbake, Unbake plays the depth`, async () => {
  const { app, tr } = await tieOverShotRun(o), said = [];
  tr.bake({ all: true });
  const baked = app.doc.axes.stroke.filter((q) => q.at >= 1000 && q.at < 5000).map((q) => [q.at, q.pos]);
  app.toast = (m, kind, x) => said.push({ m: String(m), x });
  assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
  assert.equal(measureSpans(app.doc.fx, tr.runs).length, 1, 'measured');
  assert.deepEqual(stOf(app), PLAYS);
  assert.notDeepEqual(finalUnder(app), baked, 'the curve changes what plays');
  const t = said.at(-1);
  assert.match(t.m, /baked/);
  assert.equal(t.x.action.label, 'Unbake');
  t.x.action.run();
  assert.deepEqual(stOf(app), { muted: !o.kind, measured: true });   // a Push in follows the depth one way
  assert.ok(app.liveOf('stroke'), 'the run plays live with the depth in it');
});
// one of the two shots under it baked after the track: the depth is in both, nothing changes
test('paw-dv5b3: a Bake of one of the two shots under a tracked Tie changes nothing that plays', async () => {
  const { app, tr } = await tieOverShotRun();
  app.doc.shots = [{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 20000 }];
  assert.ok(await MOD.trackMod(app, 'i', 'sam2_mask'));
  assert.deepEqual(stOf(app), OUT);
  tr.bake({ shots: [0] });
  assert.deepEqual(stOf(app), OUT);
});
