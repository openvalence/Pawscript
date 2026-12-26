// paw-m477k: Split against the undo history. A half's cut is document state (undoable), so any walk through the history plays what
// that step played when it was first reached, and every run box / Runs row that says a run plays matches what plays. A seeded fuzz
// (split, remove a half and its toast's Undo, re-track over a half, Use here, Ctrl+Z, Ctrl+Y, a History panel jump) plus the
// reviews' repros by name (P1, P4, probe4b / 4c, review4 r4c / r4d / r4e, review5 p1 / p2); the fuzz runs on two seed sets and checks a toast
// Undo's script before settling (settle recomposes everything, which hid a run that came back stale).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';
import { rangesIn } from '../src/lib/run-ranges.js';
import { playsText, panelGhosts } from '../src/features/tracking/runs-panel.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
});
after(() => server?.close());

const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const END = 19968;
const SHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: END, tags: ['handjob'] }];
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260 + (k % 3) * 7, pos: k % 2 ? 85 - (k % 5) : 12 + (k % 4) }));

function open() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SHOTS), ghosts: [], project: { path: 'C:/videos/fuzz.pawproj' } }, keys: false, commands: C }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  // a tracker answers the range it was asked for: what it tracked lies inside it
  tr.job = async (label, q) => {
    if (label !== 'track') return { canceled: true };
    const a0 = q.start_ms, b0 = q.end_ms, inR = (t) => t >= a0 && t <= b0;
    return { result: { samples: TS.filter(inR).map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: PTS.filter((p) => inR(p.at)),
      scenes: SHOTS.filter((s) => s.end_ms > a0 && s.start_ms < b0).map((s) => ({ start_ms: Math.max(a0, s.start_ms), end_ms: Math.min(b0, s.end_ms), sign: 1 })),
      channels: Object.fromEntries(Object.entries(CH).map(([k, v]) => [k, v.filter(([t]) => inR(t))])), notes: [] } };
  };
  const toasts = [];
  app.toast = (m, kind, o) => toasts.push({ m: String(m), o });
  return { app, tr, toasts };
}
const played = (a) => JSON.stringify(a.tr.liveOf('stroke')?.script ?? []);
const plays = (a) => a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]);
/** What the app's effects do after a change, in their declared order (tracking.svelte.js: the rederive effect, then syncShelf):
 *  every run composed again (a shot's derive changed: an undo of a split drops the half's copy), then the shelf follows the ranges. */
const settle = (a) => { a.tr.flipPreview = { run: '-', list: [] }; a.tr.dropPreviews(); a.tr.syncShelf(); };
const track = async (a, start = 0, end = END) => (await a.tr.runTrack(TAP, { start, end }, { axis: 'auto' }, null, [], { replace: true })).run.id;
const listed = (a) => panelGhosts(a.tr.ghosts).filter((g) => g.source?.kind === 'tracker' && a.tr.run(g.id));
const isHalf = (a, id) => /^#\d+[a-z]\b/.test(a.tr.nameOf(id));

/** Every run box and Runs row that says a run plays matches what plays (liveSpans); a listed run that plays nowhere says so. A box
 *  never hides its run's own points (P1: a cut left on the run after an undo silenced it there); a piece of a box with none of
 *  them in it (a cut on the first point after a shot cut) plays the line between its neighbors, as the whole run did. */
function checkSays(a, where) {
  const { tr } = a, spans = tr.liveSpansOn('stroke').filter((s) => s.kind === 'run'), ids = new Set(listed(a).map((g) => g.id));
  const own = (id, a0, b0) => new Set(tr.run(id).points.at.filter((t) => t >= a0 && t < b0).map(Math.round)).size;
  const drawn = (id, a0, b0) => new Set(tr.ghost(id).script.filter((p) => p.at >= a0 && p.at < b0).map((p) => Math.round(p.at))).size;
  for (const s of SHOTS) for (const r of rangesIn(tr.runRanges, s.start_ms, s.end_ms)) {
    assert.ok(ids.has(r.run), `${where}: a box for ${r.run}, which is not listed`);
    const a0 = Math.round(r.a), b0 = Math.round(r.b), n = drawn(r.run, a0, b0);
    assert.equal(n, own(r.run, a0, b0), `${where}: the box of ${tr.nameOf(r.run)} at ${a0}-${b0} hides some of its points`);
    if (n) assert.ok(spans.some((p) => p.id === r.run && p.t0 <= a0 && p.t1 >= b0), `${where}: the box says ${tr.nameOf(r.run)} plays ${a0}-${b0}, nothing of it plays there`);
  }
  for (const g of listed(a)) {
    SHOTS.forEach((s, i) => {
      const says = playsText(tr.runRanges, g.id, s, tr.runExtent(g.id), String, !g.script?.length).state !== 'none';
      const is = spans.some((p) => p.id === g.id && p.t1 > s.start_ms && p.t0 < s.end_ms);
      if (is) assert.ok(says, `${where}: ${tr.nameOf(g.id)} plays in shot ${i + 1}, its row says it does not`);
      else if (says) assert.ok(rangesIn(tr.runRanges, s.start_ms, s.end_ms).filter((r) => r.run === g.id).every((r) => !drawn(g.id, Math.round(r.a), Math.round(r.b))), `${where}: ${tr.nameOf(g.id)}'s row says it plays in shot ${i + 1}, nothing of it does`);
    });
  }
}

const halfRange = (r, c) => ({ t0: Math.max(r.range.start, c?.t0 ?? -Infinity), t1: Math.min(r.range.end, c?.t1 ?? Infinity) });
/** Every listed run's line is its tracked points inside its cut, no more and no fewer, and what it tracked (runExtent: Use here,
 *  range ends) lies inside the part its cut plays. */
function checkLines(a, where) {
  const { tr } = a;
  for (const g of listed(a)) {
    const r = tr.run(g.id), c = tr.cutOf(g.id), h = halfRange(r, c), name = tr.nameOf(g.id);
    const want = [...new Set(Array.from(r.points.at, Math.round))].filter((t) => (c?.t0 == null || t >= c.t0) && (c?.t1 == null || t <= c.t1));
    assert.deepEqual(g.script.map((p) => p.at), want, `${where}: ${name}'s line is its points inside its cut ${c ? `${c.t0}-${c.t1}` : '(whole)'}`);
    const e = tr.runExtent(g.id);
    assert.ok(e.t0 >= h.t0 && e.t1 <= h.t1 + 1, `${where}: ${name} tracked ${e.t0}-${e.t1}, outside the part it plays ${h.t0}-${h.t1}`);
    assert.deepEqual([g.source.range.t0, g.source.range.t1], [h.t0, h.t1], `${where}: ${name}'s source.range is its cut's`);
  }
}

function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test("a half whose depth a modifier plays, removed: redo of the Remove plays what the Remove played (the other half composes without it)", async () => {
  const a = open(), job = a.tr.job;
  a.tr.job = async (l, q) => { const r = await job(l, q); if (r.result) Object.assign(r.result.channels, { sem_c2_penis_in: TS.map((t) => [t, 0.5 + 0.5 * Math.cos(t / 400)]), sem_c2_penis_in_conf: TS.map((t) => [t, 0.95]) }); return r; };
  await a.tr.runsLoad;
  const A = await track(a);
  a.tr.setSource('sem_c1_penis_y', A, 'test', 2); settle(a);
  a.app.transact('Add Knotting', () => { a.app.doc.fx = [{ id: 'k', kind: 'knotting', t0: 14000, t1: 17000, params: { mode: 'single' }, src: { run: A, ch: 'sem_c2_penis_in' } }]; }); settle(a);
  a.tr.splitRun(A, 9140); settle(a);
  const s1 = played(a);
  assert.ok(a.tr.liveOf('stroke').script.length && a.app.doc.fx[0].src.run === A);
  a.tr.removeRun(A); settle(a); settle(a);
  const gone = played(a);
  assert.notEqual(gone, s1, 'the measure went with its run');
  a.app.undo(); settle(a); assert.equal(played(a), s1);
  a.app.redo(); settle(a); assert.equal(played(a), gone);
});

test('P1: split, remove the second half, Ctrl+Z twice: the half is back, then the run is whole again and plays all of it', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a), want = played(a);
  const B = a.tr.splitRun(A, 9140).id, split = plays(a), s1 = played(a);
  a.tr.removeRun(B); settle(a);
  a.app.undo(); settle(a);
  assert.deepEqual(plays(a), split, 'Ctrl+Z: the Remove is undone, the half plays where it played');
  assert.equal(played(a), s1);
  checkSays(a, 'P1 remove undone');
  a.app.undo(); settle(a);
  assert.deepEqual(plays(a), [[A, 0, END]]);
  assert.equal(a.tr.nameOf(A), '#1 TAPNext++');
  assert.equal(played(a), want);
  checkSays(a, 'P1');
  a.app.redo(); settle(a);
  assert.equal(a.tr.nameOf(A), '#1a TAPNext++', 'redo: the cut is back');
  checkSays(a, 'P1 redo');
});

test('P1 mirror: split, remove the first half, Ctrl+Z / Ctrl+Y: nothing listed plays nowhere without saying so', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a);
  const B = a.tr.splitRun(A, 9140).id;
  a.tr.removeRun(A); settle(a);
  a.app.undo(); settle(a); checkSays(a, 'undo');
  a.app.redo(); settle(a); checkSays(a, 'redo');
  assert.equal(a.tr.nameOf(B), '#1b TAPNext++');
});

test('P4: a History jump over two splits of one run: whole again, as before both', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a), want = played(a), n = a.app.history.index;
  const B = a.tr.splitRun(A, 9140).id;
  settle(a);
  const C = a.tr.splitRun(A, 4000).id;
  settle(a);
  const both = played(a);
  a.app.history.goto(n); settle(a);
  assert.deepEqual(plays(a), [[A, 0, END]]);
  assert.equal(a.tr.nameOf(A), '#1 TAPNext++');
  assert.equal(played(a), want);
  assert.equal(a.tr.run(B), null); assert.equal(a.tr.run(C), null);
  checkSays(a, 'P4');
  a.app.history.goto(n + 2); settle(a);
  assert.deepEqual([A, B, C].map((id) => a.tr.nameOf(id)), ['#1a TAPNext++', '#1b TAPNext++', '#1c TAPNext++']);
  assert.equal(played(a), both);
  checkSays(a, 'P4 forward');
});

test('P4 nested: split #1 -> #1b, split #1b -> #1c, jump back over both, then forward', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a), want = played(a), n = a.app.history.index;
  const B = a.tr.splitRun(A, 9140).id;
  const C = a.tr.splitRun(B, 15000).id;
  settle(a);
  a.app.history.goto(n); settle(a);
  assert.equal(played(a), want);
  assert.deepEqual(listed(a).map((g) => g.id), [A], 'the halves are gone from every list');
  a.app.history.goto(n + 2); settle(a);
  assert.deepEqual([A, B, C].map((id) => a.tr.nameOf(id)), ['#1a TAPNext++', '#1b TAPNext++', '#1c TAPNext++']);
  assert.equal(played(a), want);
});

test('an undone split clears a range selection that names a range no longer there', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a);
  const B = a.tr.splitRun(A, 9140).id;
  a.tr.rangeSel = a.tr.runRanges.find((r) => r.run === B).id;
  a.app.undo(); settle(a);
  assert.equal(a.tr.rangeSel, '');
});

test('a project reopened without its .pawruns: the halves still meet as the one run (the cut is in the .pawproj)', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a);
  // a micro move right at the cut: a join between two other runs there would be cleaned
  const S = [...a.tr.ghost(A).script.filter((p) => p.at < 8900 || p.at > 9400), { at: 9000, pos: 0 }, { at: 9100, pos: 3 }, { at: 9140, pos: 1 }, { at: 9300, pos: 100 }].sort((x, y) => x.at - y.at);
  a.tr.patchRun(A, { points: { at: S.map((p) => p.at), pos: S.map((p) => p.pos) } });
  a.tr.patchGhost(A, { script: S });
  const want = played(a), rr0 = a.app.doc.runRanges, shots0 = a.app.doc.shots;
  assert.ok(JSON.parse(want).some((p) => p.at === 9140), 'the micro move plays');
  const B = a.tr.splitRun(A, 9100).id;
  assert.equal(played(a), want);
  const P = await server.ssrLoadModule('/src/app/project-logic.js');
  const pd = { ...JSON.parse(JSON.stringify(P.projectDoc(a.app.doc, { blocks: a.app.saveBlocks(), blockKeys: [...a.app.blocks.keys()] }))), meta: { version: 5 } };
  const app = M.createMockApp({ doc: P.appDocFrom(pd, { path: 'C:/videos/fuzz.pawproj' }), keys: false, commands: C }), tr = T.trackingFor(app);
  app.loadBlocks(pd.extra);
  tr.openVideo(app.doc.media?.path || null);
  await tr.runsLoad;
  assert.equal(JSON.stringify(tr.liveOf('stroke')?.script ?? []), want, 'no .pawruns: the same script');
  assert.deepEqual([A, B].map((id) => tr.nameOf(id)), ['#1a TAPNext++', '#1b TAPNext++'], 'the halves keep their names (not "#1a a")');
  // the undo history kept on disk (undo.json): the step before the split, as an undo there writes it
  app.transact('before the split', () => { app.doc.runRanges = rr0; app.doc.runCuts = null; app.doc.shots = shots0; });
  tr.flipPreview = { run: '-', list: [] }; tr.dropPreviews(); tr.syncShelf();
  assert.equal(JSON.stringify(tr.liveOf('stroke')?.script ?? []), want, 'no .pawruns, back before the split: the whole run plays');
  assert.deepEqual(panelGhosts(tr.ghosts).filter((g) => tr.run(g.id)).map((g) => tr.nameOf(g.id)), ['#1 TAPNext++'], 'the second half is gone with its cut');
});

/** The real window (pass3, "two splits, history jump"): a shot's derive the split copied for the half is undone with it, so the
 *  half composes again while no cut names it, then is shelved; the redo brings it back with its line over its cut. */
test('probe4b: a derive on a shot, split, History jump back and forward / Ctrl+Z, Ctrl+Y: the second half\'s line is its own', async () => {
  for (const how of ['goto', 'undo']) {
    const a = open();
    await a.tr.runsLoad;
    const A = await track(a); settle(a);
    a.tr.setSmart(1, false); settle(a);
    const n = a.app.history.index;
    const B = a.tr.splitRun(A, 9140).id; settle(a);
    assert.ok(a.app.doc.shots[1].derives?.[B], 'the split copied the shot\'s derive for the half');
    const s1 = played(a);
    checkLines(a, `${how}: split`);
    if (how === 'goto') { a.app.history.goto(n); settle(a); } else { a.app.undo(); settle(a); }
    checkLines(a, `${how}: back`);
    if (how === 'goto') { a.app.history.goto(n + 1); settle(a); } else { a.app.redo(); settle(a); }
    checkLines(a, `${how}: forward`);
    const g = a.tr.ghost(B), c = a.tr.cutOf(B);
    assert.ok(g.script[0].at >= c.t0, `${how}: #1b's line starts at its cut, not ${g.script[0].at}`);
    assert.ok(a.tr.runExtent(B).t0 >= c.t0, `${how}: #1b's extent starts at its cut`);
    assert.equal(played(a), s1);
    checkSays(a, how);
  }
});

test('probe4c: after that jump, Use here of the second half is off in a shot before its cut', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a); settle(a);
  a.tr.setSmart(1, false); settle(a);
  const n = a.app.history.index;
  const B = a.tr.splitRun(A, 9140).id; settle(a);
  a.app.history.goto(n); settle(a);
  a.app.history.goto(n + 1); settle(a);
  a.app.player.seek(100);
  const items = a.app.laneRunItems('stroke').find((x) => x.label === 'Runs')?.items || [];
  const row = items.find((x) => x.label.startsWith(a.tr.nameOf(B))), use = row?.items.find((y) => y.label === 'Use here');
  assert.ok(row && use, 'the half is in the Runs menu');
  assert.ok(use.disabled, '#1b tracked nothing in shot 1: Use here is off there');
  assert.deepEqual(a.tr.runRanges.filter((r) => r.run === B).map((r) => [r.t0, r.t1]).every(([t0]) => t0 >= a.tr.cutOf(B).t0), true);
});

/** Review 4: the second half's points are composed again when a redo / jump brings it back (the rederive effect runs while it is
 *  still shelved; the stale points it was shelved with must not play). setStrokes, not setSmart: it changes the points here. */
test('review4 r4c: strokes on the shot the second half plays, split, Ctrl+Z / Ctrl+Y (and a jump back and forward): the split step plays again', async () => {
  for (const how of ['undo', 'goto']) {
    const a = open();
    await a.tr.runsLoad;
    const A = await track(a); settle(a);
    a.tr.setStrokes(2, { dc: 70 }); settle(a);
    const n = a.app.history.index, whole = played(a);
    a.tr.splitRun(A, 9140); settle(a);
    const split = played(a);
    if (how === 'undo') a.app.undo(); else a.app.history.goto(n);
    settle(a);
    assert.equal(played(a), whole, `${how}: back, the whole run plays as before`);
    if (how === 'undo') a.app.redo(); else a.app.history.goto(n + 1);
    settle(a);
    assert.equal(played(a), split, `${how}: forward, the second half plays what the split step played`);
    checkLines(a, how);
  }
});

test('review4 r4d: a derive, a re-track over the run, a History jump back over both: plays what it played before them', async () => {
  const a = open();
  await a.tr.runsLoad;
  await track(a); settle(a);
  const n = a.app.history.index, s0 = played(a);
  a.tr.setStrokes(1, { dc: 70 }); settle(a);
  assert.notEqual(played(a), s0, 'the derive changes the script');
  await track(a); settle(a);
  a.app.history.goto(n); settle(a);
  assert.equal(played(a), s0);
});

test('review4 r4e: split, remove the second half, Ctrl+Z twice, the toast\'s Undo: it does nothing more, no row for a half no cut names', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a);
  const B = a.tr.splitRun(A, 9140).id; settle(a);
  a.tr.removeRun(B); settle(a);
  const t = a.toasts.at(-1);
  a.app.undo(); settle(a);
  assert.deepEqual(listed(a).map((g) => g.id), [A, B], 'Ctrl+Z: the half is back');
  a.app.undo(); settle(a);
  const rr = a.app.doc.runRanges, rc = a.app.doc.runCuts, n = a.app.history.index;
  t.o.action.run();   // its step is no longer the top: nothing
  assert.equal(a.app.doc.runRanges, rr); assert.equal(a.app.doc.runCuts, rc); assert.equal(a.app.history.index, n);
  assert.deepEqual(listed(a).map((g) => g.id), [A], 'only the whole run is listed');
  a.tr.flipPreview = { run: '-', list: [] }; a.tr.dropPreviews();
  checkLines(a, 'after a recompose');
  checkSays(a, 'after a recompose');
});

test('review5 p1: strokes on the second half\'s shot, Remove it, toast Undo, Ctrl+Z (the strokes): it plays without the strokes', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a); settle(a);
  const B = a.tr.splitRun(A, 9140).id; settle(a);
  const s0 = played(a);
  a.tr.setStrokes(2, { dc: 70 }); settle(a);
  const s1 = played(a);
  a.tr.removeRun(B); settle(a);
  a.toasts.at(-1).o.action.run();   // no settle: the rederive effect does not watch runs, so the Undo itself must compose
  let s = played(a);
  settle(a);
  assert.equal(s, played(a), 'after the toast Undo it plays what a recompose plays');
  assert.equal(s, s1, 'with the strokes, as before the Remove');
  a.app.undo(); settle(a);
  assert.equal(played(a), s0, 'Ctrl+Z: without the strokes');
});

test('review5 p2: strokes on a shot, Remove the whole run, Ctrl+Z twice (the Remove, the strokes): it plays without the strokes', async () => {
  const a = open();
  await a.tr.runsLoad;
  const A = await track(a); settle(a);
  const s0 = played(a);
  a.tr.setStrokes(1, { dc: 70 }); settle(a);
  const s1 = played(a);
  a.tr.removeRun(A); settle(a);
  assert.equal(played(a), '[]', 'nothing plays');
  a.app.undo(); a.tr.syncShelf();
  let s = played(a);
  settle(a);
  assert.equal(s, played(a), 'after Ctrl+Z it plays what a recompose plays');
  assert.equal(s, s1, 'the run back, with the strokes');
  a.app.undo(); settle(a);
  assert.equal(played(a), s0, 'Ctrl+Z again: without the strokes');
});

/** A seeded fuzz over two seed sets (the second is review 4's, which found the stale second half above). */
for (const [label, base, floor] of [['', 1, 30], [' (review 4 seeds)', 200001, 20]])
test(`fuzz${label}: random splits, removes (and their Undo), re-tracks, Use here, undo / redo / History jumps`, { timeout: 600_000 }, async () => {
  const SEQS = 300, done = {};
  for (let seq = 0; seq < SEQS; seq++) {
    const R = rng(seq * 7919 + base), pick = (l) => l[Math.floor(R() * l.length)];
    const a = open(), { app, tr } = a;
    await tr.runsLoad;
    await track(a);
    settle(a);
    tr.setSmart(1, false);   // a derive on a shot: a split copies it for the half, its undo drops that copy (the half composes again)
    settle(a);
    const exp = new Map(), log = [];
    let lastRemove = null;
    const key = () => app._history.topId;
    const see = (where) => {
      const k = key(), s = played(a);
      if (!exp.has(k)) exp.set(k, { s, playing: new Set(tr.runRanges.map((r) => r.run)) });
      else assert.equal(s, exp.get(k).s, `${where}: step ${k} plays what it played when first reached`);
      checkSays(a, where);
      checkLines(a, where);
    };
    see(`seq ${seq} start`);
    const ops = 6 + Math.floor(R() * 7);
    for (let o = 0; o < ops; o++) {
      const op = pick(['split', 'split', 'remove', 'remove', 'toastUndo', 'toastUndo', 'retrack', 'use', 'use', 'use', 'derive', 'undo', 'undo', 'redo', 'goto']);
      let note = op;
      if (op === 'split') {
        const t = Math.floor(R() * END), r = tr.runAtTime(t);
        if (r && !tr.splitBlock(t)) { tr.splitRun(r.id, t); note += ` ${tr.nameOf(r.id)}@${t}`; } else note += ' (none)';
      } else if (op === 'remove') {
        const hs = listed(a).filter((g) => isHalf(a, g.id));
        if (hs.length) {
          const id = pick(hs).id;
          note += ' ' + tr.nameOf(id);
          tr.removeRun(id);   // an undo step: every earlier state still plays what it played
          lastRemove = { id, toast: a.toasts.at(-1) };
        } else note += ' (none)';
      } else if (op === 'toastUndo') {
        if (lastRemove) {
          note += ' ' + lastRemove.id;
          lastRemove.toast.o.action.run();
          const s = played(a);   // the app's effects do not fire on a toast Undo: what it plays now must already be composed
          settle(a);
          assert.equal(s, played(a), `seq ${seq} op ${o}: the toast Undo plays what a recompose plays (${[...log, note].join(' > ')})`);
          lastRemove = null;
        } else note += ' (none)';
      } else if (op === 'retrack') {
        const hs = listed(a).filter((g) => tr.runRanges.some((r) => r.run === g.id)), half = hs.filter((g) => isHalf(a, g.id));
        if (hs.length) {
          const g = pick(half.length ? half : hs), r = pick(tr.runRanges.filter((x) => x.run === g.id)), n = app.history.entries.length;
          note += ` over ${tr.nameOf(g.id)} ${r.t0}-${r.t1}`;
          await track(a, r.t0, r.t1);
          if (app.history.entries.length === n) exp.clear();   // no undo step: its range folded into every state
        } else note += ' (none)';
      } else if (op === 'use') {
        const s = pick(SHOTS);
        app.player.seek(s.start_ms + 100);
        const items = app.laneRunItems('stroke').find((x) => x.label === 'Runs')?.items || [];
        const can = items.map((x) => ({ name: x.label, use: x.items.find((y) => y.label === 'Use here') })).filter((x) => x.use && !x.use.disabled);
        if (can.length) { const x = pick(can); note += ` ${x.name} in ${s.start_ms}`; x.use.run(); } else note += ' (none)';
      } else if (op === 'derive') {
        const i = Math.floor(R() * SHOTS.length), r = tr.deriveRun(i);
        if (r) {
          if (R() < 0.5) { const on = tr.shotDerive(i, r.id)?.smart === false; tr.setSmart(i, on); note += ` ${tr.nameOf(r.id)} shot ${i + 1} smart ${on ? 'on' : 'off'}`; }
          else { const dc = [null, 30, 70][Math.floor(R() * 3)]; tr.setStrokes(i, { dc }); note += ` ${tr.nameOf(r.id)} shot ${i + 1} dc ${dc}`; }
        } else note += ' (none)';
      } else if (op === 'undo') app.undo();
      else if (op === 'redo') app.redo();
      else if (op === 'goto') { const i = app.history.index ? Math.floor(R() * app.history.index) : 0; note += ' ' + i; app.history.goto(i); }
      settle(a);
      log.push(note);
      if (!/\((none|disabled)\)$/.test(note)) done[op] = (done[op] || 0) + 1;
      see(`seq ${seq} op ${o} (${log.join(' > ')})`);
    }
  }
  console.log('split fuzz: ops done', JSON.stringify(done));
  for (const op of ['split', 'remove', 'toastUndo', 'retrack', 'use', 'derive', 'undo', 'redo', 'goto']) assert.ok(done[op] >= floor, `${op} ran ${done[op] || 0} times`);
});
