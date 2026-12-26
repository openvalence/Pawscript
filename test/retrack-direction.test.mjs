// A re-track keeps what he set on the shot, judged by what plays (the live script), never by a flag of the new run: F, a flipped
// stretch, a split run with one side flipped or on another source, a re-normalize marker. The new run's points as the tracker sent
// them are not what plays (flow's timing, fusion), so its direction is settled on the composed ones.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { docT } from './timeline-fixtures.mjs';
import { carryDirection } from '../src/lib/polarity.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const TAP = { id: 'tapnext_points', name: 'TAPNext++', params: [] }, CO = { id: 'cotracker_points', name: 'CoTracker3', params: [] }, FLOW = { id: 'flow_field', name: 'Flow field', params: [] };
const END = 20000, wave = (t) => Math.sin((2 * Math.PI * t) / 1000);
const turns = (sign, lead = 0) => Array.from({ length: END / 500 }, (_, i) => ({ at: 250 + i * 500 + lead, pos: 50 + 40 * sign * (i % 2 ? -1 : 1) }));
/** One tracker answer: its own points in direction `sign`, flow's points in direction `flow` (null: none). */
const answer = (sign, flow = null, lead = 0) => ({ samples: Array.from({ length: END / 40 }, (_, i) => [i * 40, 0.5 + 0.4 * sign * wave(i * 40 - lead)]), points: turns(sign, lead), scenes: [{ start_ms: 0, end_ms: END, sign: 1 }],
  channels: { sig: Array.from({ length: END / 40 }, (_, i) => [i * 40, sign * wave(i * 40 - lead)]) }, notes: [], ...(flow ? { flow: turns(flow, lead) } : {}) });

function open(shots = [{ start_ms: 0, end_ms: END }]) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT(shots), axes: { stroke: [] }, ghosts: [], runRanges: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  app.toast = () => {};
  const a = { app, tr, next: answer(1) };
  tr.job = async (label) => (label === 'track' ? { result: structuredClone(a.next) } : { canceled: true });
  return a;
}
const track = async (a, sign, flow = null, { t = TAP, range = { start: 0, end: END }, replace = true, lead = 0 } = {}) => { a.next = answer(sign, flow, lead); const r = await a.tr.runTrack(t, range, {}, null, [], { replace }); a.tr.syncShelf(); return r.run.id; };
/** The direction heard over [t0, t1): 1 = with the wave, -1 = against it, 0 = neither. */
function heard(a, t0 = 0, t1 = END) {
  const p = a.tr.liveOf('stroke').script.filter((q) => q.at >= t0 && q.at < t1), r = p.reduce((s, q) => s + (q.pos - 50) * wave(q.at), 0) / Math.max(1, p.length);
  return Math.abs(r) < 10 ? 0 : Math.sign(r);
}
const at = (a, t) => { a.app.player.seek(t); };
const F = (a, t = 1000) => { at(a, t); assert.ok(a.tr.flipAtPlayhead()); };
const remove = (a, id) => { a.tr.removeRun(id); a.tr.syncShelf(); };

const halves = (a) => [heard(a, 0, 9500), heard(a, 10500)];
// what the new run can bring: the same tracker or another, its own points and flow's either way up
const ARRIVALS = [TAP, CO].flatMap((t) => [[1, null], [-1, null], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sign, flow]) => ({ t, sign, flow, name: `${t.name}, points ${sign}, flow ${flow}` })));
/** set(a, first run's id) = his work on the shot; it must sound the same after each re-track. */
async function keeps(set, { shots } = {}) {
  for (const x of ARRIVALS) {
    const a = open(shots), id = await track(a, 1);
    await set(a, id);
    const was = a.was ?? halves(a), new1 = await track(a, x.sign, x.flow, { t: x.t });
    assert.deepEqual(halves(a), was, x.name);
    assert.ok(a.tr.runRanges.some((r) => r.run === new1), `${x.name}: the new run plays`);
  }
}

test('F: the shot plays the way he turned it, also where flow or the new points run the other way', () => keeps((a) => F(a)));
test('F twice (he tried the other way and went back): his choice too', () => keeps((a) => { F(a); F(a); }));
test('F, then the run removed before he tracks again: still his choice', () => keeps((a, id) => { F(a); a.was = halves(a); remove(a, id); }));
test('a flipped stretch', () => keeps((a, id) => { a.tr.setRunFlips(id, [[9750, END]]); a.tr.setChannel(id, 'primary'); assert.deepEqual(halves(a), [1, -1]); }));
test('a split run with one side flipped', () => keeps((a, id) => { a.tr.splitRun(id, 9750); F(a, 15000); assert.deepEqual(halves(a), [1, -1]); }));
test('F, a split, then one side back', () => keeps((a, id) => { F(a); a.tr.splitRun(id, 9750); F(a, 15000); assert.deepEqual(halves(a), [-1, 1]); }));
test('a re-track of the re-track: carried again, not only from the run he flipped', () => keeps(async (a) => { F(a); await track(a, -1); }));

test('Flow track again, a shot turned over by the picture model now or not any more (paw-7v261): his F stays, without one the new reading plays', async () => {
  for (const [first, then] of [[1, -1], [-1, 1], [1, 1]]) for (const flips of [0, 1, 2]) {
    const a = open(); await track(a, first, null, { t: FLOW });
    for (let k = 0; k < flips; k++) F(a);
    const was = halves(a);
    await track(a, then, null, { t: FLOW });
    assert.deepEqual(halves(a), flips ? was : [then, then], `${first} then ${then}, F ${flips} times`);
  }
});

test('nobody set a direction: the new run plays as it comes', async () => {
  for (const x of ARRIVALS) {
    const a = open(); await track(a, 1);
    await track(a, x.sign, x.flow, { t: x.t });
    assert.deepEqual(halves(a), [x.flow ?? x.sign, x.flow ?? x.sign], x.name);
    assert.equal(a.tr.runs.at(-1).dirs, undefined);
  }
});

test('half the shot tracked again: that half as he turned it, the other half untouched', async () => {
  const a = open(), id = await track(a, 1);
  F(a);
  const id2 = await track(a, 1, -1, { range: { start: 10000, end: END } });
  assert.deepEqual(halves(a), [-1, -1]);
  assert.deepEqual(a.tr.runRanges.map((r) => r.run), [id, id2]);
});

test('a split with another source on one side: the re-track is split there again, each side on its source; one undo step', async () => {
  const a = open(), id = await track(a, 1), b = a.tr.splitRun(id, 9750).id;
  at(a, 15000);
  a.tr.setSource('sig', b);
  const src = (t) => { const r = a.tr.runAtTime(t); return [r.id, a.app.doc.shots[0].derives?.[r.id]?.source ?? null]; };
  assert.deepEqual([src(1000)[1], src(15000)[1]], [null, 'sig']);
  const n = a.app.history.entries.length, id2 = await track(a, 1);
  assert.equal(src(1000)[0], id2);
  assert.notEqual(src(15000)[0], id2, 'the second half is a run of its own again');
  assert.deepEqual([src(1000)[1], src(15000)[1]], [null, 'sig']);
  assert.deepEqual(a.tr.runRanges.map((r) => [r.t0, r.t1]), [[0, 9750], [9750, END]]);
  assert.equal(a.app.history.entries.length, n + 1, 'one undo step');
  a.app.undo(); a.tr.syncShelf();
  assert.deepEqual([src(1000), src(15000)], [[id, null], [b, 'sig']], 'undo: his halves back');
  a.app.redo(); a.tr.syncShelf();
  assert.deepEqual([src(1000)[1], src(15000)[1]], [null, 'sig'], 'redo');
});

test('a split shot tracked again and again: the halves it replaced stay out of the runs, through undo and redo too', async () => {
  const a = open(), id = await track(a, 1), ids = () => a.tr.runs.map((r) => r.id), plays = () => a.tr.runRanges.map((r) => r.run);
  a.tr.splitRun(id, 9750); F(a, 15000);
  for (let k = 0; k < 4; k++) { await track(a, 1); assert.deepEqual(ids(), plays(), `re-track ${k + 1}`); }
  const was = plays();
  for (let k = 0; k < 4; k++) a.app.undo(), a.tr.syncShelf();
  assert.ok(plays().every((x) => ids().includes(x)));
  for (let k = 0; k < 4; k++) a.app.redo(), a.tr.syncShelf();
  assert.deepEqual([ids(), plays()], [was, was], 'redone');
});

test('a split whose sides are set alike is not made again', async () => {
  const a = open(), id = await track(a, 1);
  a.tr.splitRun(id, 9750);
  const id2 = await track(a, 1);
  assert.deepEqual(a.tr.runRanges.map((r) => [r.run, r.t0, r.t1]), [[id2, 0, END]]);
});

test('re-normalize markers stay where he put them', async () => {
  const a = open(); await track(a, 1);
  a.tr.addRenorm(8000);
  await track(a, 1, -1);
  assert.deepEqual(a.app.doc.renorm, [8000]);
});

test('F is undone with the scene it set: the next re-track carries nothing', async () => {
  const a = open(); await track(a, 1);
  F(a); a.app.undo(); a.tr.syncShelf();
  assert.ok(!a.tr.runs[0].dirs?.length && !a.tr.runs[0].flips.length);
  await track(a, -1);
  assert.deepEqual(halves(a), [-1, -1]);
});

test('carryDirection: two runs he set the opposite way under one new scene: the longer decides, the other is a stretch; an unreadable one decides nothing', () => {
  const T0 = turns(1), pts = (f) => ({ at: T0.map((p) => p.at), pos: T0.map(f) });
  const run = (f, x = {}) => ({ id: 'n', range: { start: 0, end: END }, scenes: [{ start_ms: 0, end_ms: END }], flips: [], points: pts(f), ...x });
  const A = run((p) => p.pos, { id: 'a', dirs: [0] }), B = run((p) => 100 - p.pos, { id: 'b', dirs: [0] }), flat = run(() => 50, { id: 'f', dirs: [0] });
  const was = (x, y) => () => [{ run: x, stretches: [], t0: 0, t1: 13000 }, { run: y, stretches: [], t0: 13000, t1: END }];
  assert.deepEqual(carryDirection(run((p) => p.pos), was(A, B)), { flips: [], stretches: [[13000, END]], decided: [0] });
  assert.deepEqual(carryDirection(run((p) => 100 - p.pos), was(A, B)), { flips: [0], stretches: [[13000, END]], decided: [0] });
  assert.deepEqual(carryDirection(run((p) => p.pos), was(flat, B)), { flips: [0], stretches: [], decided: [0] });
  assert.deepEqual(carryDirection(run((p) => p.pos), was(flat, flat)), { flips: [], stretches: [], decided: [] });
});

test('a click on the right side of a split, then F: that side turns, also where the cut lies inside a frame', async () => {
  const a = open(), id = await track(a, 1), { seekInto } = await server.ssrLoadModule('/src/features/tracking/run-pickers.js');
  a.tr.splitRun(id, 9750);
  const right = a.tr.runRanges.find((r) => r.t0 > 0);
  assert.notEqual(right.t0 % 100, 0, 'the cut is on a script point inside a frame');
  seekInto(a.tr, right.t0);   // the strip's click (RunRangeStrip pick)
  assert.ok(a.tr.flipAtPlayhead());
  assert.deepEqual(halves(a), [1, -1]);
});

// Flow gives the turn times, never a direction of its own once the shot is Track's: every path that can put one against the other.
// parts: how many healthy penis / balls / hips parts the run keeps (two or more signed flow before, fewer never did).
const partsOf = (n) => Object.fromEntries(['penis', 'hips'].slice(0, n).flatMap((p) => ['x', 'y', 'n'].map((c) => [`sem_${p}_${c}`, Array.from({ length: END / 40 }, (_, i) => [i * 40, c === 'n' ? 20 : c === 'y' && p === 'penis' ? 0.5 + 0.1 * wave(i * 40) : 0.5])])));
for (const parts of [0, 1, 2]) for (const flow of [1, -1]) {
  test(`flow's timing plays Track's direction on every path (${parts} parts, flow ${flow})`, async () => {
    const a = open(), id = (a.next = { ...answer(1, flow), channels: { ...answer(1).channels, ...partsOf(parts) } }, (await a.tr.runTrack(TAP, { start: 0, end: END }, {}, null, [], { replace: true })).run.id);
    a.tr.syncShelf();
    const pick = (src, t = 1000) => { at(a, t); a.tr.setSource(src, a.tr.runAtTime(t).id); a.tr.flipPreview = []; a.tr.dropPreviews(); };   // (effects do not run here: composed as the app's would)
    const steady = (what) => { const was = halves(a); assert.ok(was.every(Boolean), what); for (const s of ['primary', 'flow', 'sig', 'flow']) { for (const t of [1000, 15000]) pick(s, t); assert.deepEqual(halves(a), was, `${what}: ${s}`); } };
    steady('first T');
    const was = halves(a);
    F(a); assert.deepEqual(halves(a), was.map((x) => -x), 'F turns what plays'); steady('F');
    if (parts === 2) { pick('fused'); const now = halves(a); assert.ok(a.tr.anchorAt(heard(a) > 0 ? 100 : 0, 3250)); a.tr.dropPreviews(); assert.deepEqual(halves(a), now, 'an anchor'); steady('an anchor'); }
    a.tr.splitRun(id, 9750); steady('split');
    const [l] = halves(a);
    F(a, 15000); assert.deepEqual(halves(a), [l, -l], 'one half'); steady('one half flipped');
    const set = halves(a);
    a.app.undo(); a.tr.syncShelf(); a.app.redo(); a.tr.syncShelf();
    assert.deepEqual(halves(a), set, 'undo and redo');
    // closed and opened again: the runs as the file has them
    const { encodeRuns, decodeRuns } = await server.ssrLoadModule('/src/lib/runs-file.js');
    a.tr.runs = decodeRuns(encodeRuns(a.tr.runs)); a.tr._deriveKeys.clear(); a.tr.dropPreviews();
    assert.deepEqual(halves(a), set, 'reopened'); steady('reopened');
    await track(a, -1, -flow);
    assert.deepEqual(halves(a), set, 're-track'); steady('re-track');
  });
}

test('an anchor put on one half of a split run says nothing to the other half, whatever was flipped before and after the split', async () => {
  for (const flips of [['F', 'K', 1, 2], ['K', 1], ['K', 2], ['K', 1, 2], ['K']]) for (const agrees of [true, false]) {
    const a = open(), where = `${flips} ${agrees}`;
    a.next = { ...answer(1), channels: { ...answer(1).channels, ...partsOf(2) } };
    const id = (await a.tr.runTrack(TAP, { start: 0, end: END }, {}, null, [], { replace: true })).run.id; a.tr.syncShelf();
    at(a, 1000); a.tr.setSource('fused', id); a.tr.dropPreviews();
    for (const f of flips) { if (f === 'F') F(a); else if (f === 'K') a.tr.splitRun(id, 9750); else F(a, f === 1 ? 1000 : 15000); a.tr.dropPreviews(); }
    const [l, r] = halves(a);
    a.tr.anchorAt((r > 0) === agrees ? 100 : 0, 13250); a.tr._deriveKeys.clear(); a.tr.dropPreviews();
    assert.deepEqual(halves(a), [l, agrees ? r : -r], where);
  }
});

test('an anchor on a piece shorter than half a second between two splits is read by that piece, by no neighbor', async () => {
  const { runDerives } = await server.ssrLoadModule('/src/lib/rederive.js');
  const run = { id: 'r', range: { start: 0, end: 3000 }, scenes: [{ start_ms: 0, end_ms: 3000 }] }, shots = [{ start_ms: 0, end_ms: 3000, anchors: [{ ms: 1100, pos: 0, cut: [1000, 1300] }] }];
  const read = (t0, t1) => runDerives(run, { shots, cuts: { r: { t0, t1, flipAt: [] } } })[0]?.anchors?.length || 0;
  assert.deepEqual([read(null, 1000), read(1000, 1300), read(1300, null), read(1010, 1290)], [0, 1, 0, 1]);
});

test('F in Fused with an anchor (paw-cam28): the half he clicked turns whatever the other half has; an anchor of its own holds it, and the message says so', async () => {
  for (const wrong of [false, true]) {   // the anchor agrees with the automatic mix, or turned the shot over
    const a = open(), said = []; a.app.toast = (m) => said.push(m);
    a.next = { ...answer(1), channels: { ...answer(1).channels, ...partsOf(2) } };
    const id = (await a.tr.runTrack(TAP, { start: 0, end: END }, {}, null, [], { replace: true })).run.id; a.tr.syncShelf();
    at(a, 1000); a.tr.setSource('fused', id); a.tr.dropPreviews();
    const depth = heard(a) > 0 !== wrong ? 100 : 0, [auto] = halves(a);
    a.tr.anchorAt(depth, 3250); a.tr.dropPreviews();
    const [s] = halves(a);
    assert.equal(s, wrong ? -auto : auto, 'precondition: the anchor decides');
    F(a); assert.deepEqual(halves(a), [s, s]); assert.match(said.at(-1), /anchors decide/); F(a);
    a.tr.splitRun(id, 9750); a.tr._deriveKeys.clear(); a.tr.dropPreviews();
    assert.deepEqual(halves(a), [s, s], 'the split turns nothing');
    F(a, 15000); assert.deepEqual(halves(a), [s, -s], 'the half without the anchor'); assert.match(said.at(-1), /flip again/);
    a.tr._deriveKeys.clear(); a.tr.dropPreviews(); assert.deepEqual(halves(a), [s, -s], 'composed again');
    F(a); assert.deepEqual(halves(a), [s, -s], 'the half with it'); assert.match(said.at(-1), /anchors decide/); F(a);
    a.app.undo(); a.app.undo(); a.app.undo(); a.tr.syncShelf(); a.tr.dropPreviews(); assert.deepEqual(halves(a), [s, s], 'undone');
    a.app.redo(); a.tr.syncShelf(); a.tr.dropPreviews(); assert.deepEqual(halves(a), [s, -s], 'redone');
    await track(a, 1); a.tr.dropPreviews(); assert.deepEqual(halves(a), [s, -s], 'a re-track keeps both');
  }
});
