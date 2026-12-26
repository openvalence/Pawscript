// paw-h7tw7 / paw-yoy51: a finished run follows the document's cuts. Owner: "the flow track doesn't update from scene changes, you
// have to re-flow track". On the real store (mock app), the sidecar stood in for by a pass that measures each scene on its own, as
// the real one does (size and direction per scene): what plays after a cut is added / moved / deleted must be what a Flow track on
// the new cuts gives, without another pass.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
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

const END = 20000, STEP = 40, FLOW = { id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }, TAP = { id: 'tapnext_points', name: 'TAPNext++', params: [] };
// the picture: strokes of 1 s, small until 7 s, large after; which way up a scene comes out depends on where it starts (a PCA sign)
const move = (t) => Math.sin((2 * Math.PI * t) / 1000) * (t < 7000 ? 0.3 : 1), up = (a) => (Math.round(a / 1000) % 3 === 1 ? -1 : 1);
function measure(a, b, cuts, end = b) {
  const frame = (c) => Math.ceil(c / STEP) * STEP, starts = [a, ...cuts.map((c) => frame(c.t_ms ?? c))], out = { samples: [], points: [], confidence: [], scenes: [], notes: [], channels: {} };
  starts.forEach((s, k) => {
    const e = starts[k + 1] ?? end, ts = []; for (let t = frame(s); t < e; t += STEP) ts.push(t);
    const top = Math.max(...ts.map((t) => Math.abs(move(t)))), v = (t) => 0.5 + (0.5 * up(s) * move(t)) / top;
    for (const t of ts) { out.samples.push([t, v(t)]); out.confidence.push([t, top]); if (t % 1000 === 240 || t % 1000 === 760) out.points.push({ at: t, pos: Math.round(100 * v(t)) }); }
    out.scenes.push({ start_ms: s, end_ms: e, sign: 1, camera: [{ t0: s, t1: e, kind: 'static' }] });
    out.notes.push({ code: 'primary', message: `from ${s}`, scene_index: k });
  });
  return out;
}
const shotsOf = (cuts) => [0, ...cuts].map((s, k) => ({ start_ms: s, end_ms: cuts[k] ?? END, camera: [] }));

function open(cuts, { field = true } = {}) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT(shotsOf(cuts)), axes: { stroke: [] }, ghosts: [], runRanges: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  tr.trackers = [TAP, FLOW];
  const a = { app, tr, asked: [], said: [], keep: field, wait: [] };
  app.toast = (m) => a.said.push(m);
  tr.job = async (label, req) => (label !== 'track' ? { canceled: true } : { result: { ...measure(req.start_ms, req.end_ms, req.cuts || []), ...(a.keep ? { field: 'kept' } : {}),
    ...(req.tracker === TAP.id ? { flow: measure(req.start_ms, req.end_ms, req.cuts || []).points } : {}) } });
  app.backend.sidecar = async (req) => {
    if (!req.field) return { result: null, error: 'no', canceled: false };
    a.asked.push(req);
    if (a.gone) return { result: { missing: true } };
    const r = measure(req.start_ms, req.end_ms, req.cuts || []);
    return { result: req.timing ? { flow: r.points } : r };
  };
  return a;
}
const rest = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const flow = async (a, t = FLOW) => { const r = await a.tr.runTrack(t, { start: 0, end: END }, {}, null, [], { replace: true, scenes: 'document' }); assert.ok(r.run, r.error); look(a); return r.run.id; };
/** The effects by hand (SSR runs none). */
const look = async (a) => { a.sig.rederive(a.tr); a.tr.syncShelf(); a.tr.syncAdds(); await rest(); };
const cutTo = async (a, cuts, label = 'Cut') => {
  a.app.transact(label, () => { const old = a.app.doc.shots; a.app.doc.shots = shotsOf(cuts).map((s) => { const o = old.find((x) => x.start_ms <= s.start_ms && x.end_ms > s.start_ms) || old[0]; return { ...o, ...s, polarity: undefined, ...(a.pol?.(s, old) || {}) }; }); }, { apart: true });
  await look(a);
};
const undo = async (a) => { a.app.undo(); await look(a); }, redo = async (a) => { a.app.redo(); await look(a); };
const plays = (a) => a.tr.liveOf('stroke').script.map((p) => [p.at, Math.round(p.pos)]);
const heard = (a, t0, t1) => Math.sign(a.tr.liveOf('stroke').script.filter((q) => q.at >= t0 && q.at < t1).reduce((s, q) => s + (q.pos - 50) * move(q.at), 0));
const fresh = async (cuts, t = FLOW) => { const a = await start(cuts); await flow(a, t); return a; };
async function start(cuts, o) { const a = open(cuts, o); a.sig = await server.ssrLoadModule('/src/features/tracking/signal-store.js'); return a; }
const F = async (a, t) => { a.app.player.seek(t); a.tr.flipAtPlayhead(); await look(a); };

for (const [name, from, to] of [['added', [10000], [4000, 10000]], ['moved', [4000, 10000], [5000, 10000]], ['moved a little', [4000, 10000], [4500, 10000]], ['deleted', [4000, 10000], [10000]], ['all deleted', [4000, 10000], []],
  ['between two frames', [10000], [4013, 10000]], ['several at once', [4000, 10000], [2000, 8000, 13000]]]) {
  test(`a cut ${name}: the Flow track plays what a Flow track on the new cuts plays; undo and redo bring each back exactly`, async () => {
    const a = await start(from), id = await flow(a), was = plays(a);
    await cutTo(a, to);
    const b = await fresh(to);
    assert.deepEqual(plays(a), plays(b));
    assert.notDeepEqual(plays(a), was);
    const r = a.tr.run(id), w = b.tr.runs[0];
    assert.deepEqual(r.scenes, w.scenes); assert.deepEqual(r.notes, w.notes);
    assert.deepEqual([r.samples, r.confidence], [w.samples, w.confidence]);
    const n = a.asked.length;
    assert.ok(a.asked.every((q) => q.field === 'kept' && q.cuts), 'from the kept flow');
    await undo(a); assert.deepEqual(plays(a), was, 'undo');
    await redo(a); assert.deepEqual(plays(a), plays(b), 'redo');
    assert.equal(a.asked.length, n, 'nothing measured twice');
    assert.equal(a.app.doc.runEdits?.length || 0, 0, 'no step of its own');
  });
}

test('until the measurement is back the new shots play the old one; only the changed stretch is asked for', async () => {
  const a = await start([10000]), id = await flow(a), was = plays(a);
  const side = a.app.backend.sidecar; let go; const gate = new Promise((r) => { go = r; });
  a.app.backend.sidecar = async (q) => { await gate; return side(q); };
  await cutTo(a, [4000, 10000]);
  assert.deepEqual(a.tr.run(id).scenes.map((s) => s.start_ms), [0, 4000, 10000]);
  assert.deepEqual(plays(a), was);
  go(); await rest();
  assert.notDeepEqual(plays(a), was);
  assert.deepEqual(a.asked.map((q) => [q.start_ms, q.end_ms, q.cuts.map((c) => c.t_ms)]), [[0, 10000, [4000]]]);
});

test('his flip stays with the time he set it on; the shots he never touched come as measured', async () => {
  const a = await start([10000]); await flow(a);
  await F(a, 1000);
  const was = [heard(a, 0, 4000), heard(a, 4000, 10000), heard(a, 10000, END)];
  await cutTo(a, [4000, 10000]);   // the piece from 4 s is measured the other way up
  assert.deepEqual([heard(a, 0, 4000), heard(a, 4000, 10000), heard(a, 10000, END)], was);
  await F(a, 5000);
  assert.deepEqual([heard(a, 0, 4000), heard(a, 4000, 10000)], [was[0], -was[1]], 'each side flips alone');
  await undo(a); await undo(a);
  assert.deepEqual([heard(a, 0, 4000), heard(a, 4000, 10000)], [was[0], was[1]]);
  await undo(a);
  assert.deepEqual(heard(a, 0, 10000), -was[0], 'the flip undone');
  await redo(a); await redo(a); await redo(a);
  assert.deepEqual([heard(a, 0, 4000), heard(a, 4000, 10000)], [was[0], -was[1]]);
});

test('a flip on one side, then the cut deleted and undone: the flip is back where it was', async () => {
  const a = await start([4000, 10000]); await flow(a); await F(a, 5000);
  const was = plays(a);
  await cutTo(a, [10000]);
  await undo(a);
  assert.deepEqual(plays(a), was);
});

test('a jump over the flip and the cut in one go', async () => {
  const a = await start([10000]); await flow(a); const p0 = plays(a);
  await F(a, 1000); await cutTo(a, [4000, 10000]); await F(a, 5000);
  const p3 = plays(a);
  for (let i = 0; i < 3; i++) a.app.undo();
  await look(a); assert.deepEqual(plays(a), p0);
  for (let i = 0; i < 3; i++) a.app.redo();
  await look(a); assert.deepEqual(plays(a), p3);
});

test('a cut, then both halves flipped: a jump back over all of it and forward again plays the same (the order of the edits is lost to it)', async () => {
  const a = await start([10000]); await flow(a);
  await cutTo(a, [10000, 15000]); await F(a, 11765); await F(a, 19167);
  const was = plays(a);
  for (let i = 0; i < 3; i++) a.app.undo();
  await look(a);
  for (let i = 0; i < 3; i++) a.app.redo();
  await look(a); assert.deepEqual(plays(a), was);
});

test('a baked shot keeps its points', async () => {
  const a = await start([10000]); await flow(a);
  a.tr.bake({ shots: [0] }); await look(a);
  const was = plays(a);
  await cutTo(a, [4000, 10000]);
  assert.deepEqual(plays(a).filter(([t]) => t < 10000), was.filter(([t]) => t < 10000));
});

test("a grid Track's flow timing follows too, on its own scenes", async () => {
  const a = await start([10000]); await flow(a, TAP);
  await cutTo(a, [4000, 10000]);
  const b = await fresh([4000, 10000], TAP);
  assert.deepEqual(a.tr.runs[0].flow, b.tr.runs[0].flow);
  assert.ok(a.asked[0].timing);
  await cutTo(a, [10000]);   // its points were seeded on the shots as tracked: that cut was his own, so it goes again
  assert.deepEqual(a.tr.runs[0].scenes.map((s) => s.start_ms), [0, 10000]);
});

test('a cut deleted and undone: each shot has its own record, note and timing again, with its kept flow gone or not answered yet, and in the saved run', async () => {
  for (const t of [TAP, FLOW]) for (const how of ['kept', 'gone', 'waiting']) {
    const a = await start([4000, 10000]), side = a.app.backend.sidecar, id = await flow(a, t);
    a.tr.patchRun(id, { scenes: a.tr.run(id).scenes.map((s, k) => ({ ...s, groups: { ['part' + k]: 1 } })) }); await look(a);
    const rec = () => { const { scenes, notes, flow: F } = a.tr.run(id); return JSON.parse(JSON.stringify({ scenes, notes, F })); }, was = rec(), p0 = plays(a);
    a.gone = how === 'gone';
    if (how === 'waiting') a.app.backend.sidecar = (q) => (q.field ? new Promise(() => {}) : side(q));
    await cutTo(a, [4000]);
    if (t === TAP) a.tr._pieces.clear();   // a reopen: only what the run holds
    await undo(a);
    assert.deepEqual(rec(), was, `${t.id} ${how}`); assert.deepEqual(plays(a), p0, `${t.id} ${how}`);
  }
});

test('a cut deleted, a part tracked in the longer shot, the cut set again by hand: the part is named in each shot it has data in', async () => {
  const a = await start([4000, 10000]), id = await flow(a, TAP), rec = { id: 7, added: { t_ms: 5000 } };
  await cutTo(a, [10000]);
  const t = [1000, 5000], r = a.tr.run(id);
  a.tr.patchRun(id, { channels: { ...r.channels, sem_c1_hips_x: { t, v: [NaN, 0.5] } }, scenes: r.scenes.map((s, k) => (k ? s : { ...s, groups: { sem_c1_hips: rec } })) });
  await cutTo(a, [4000, 10000]);
  assert.deepEqual(a.tr.run(id).scenes.map((s) => s.groups?.sem_c1_hips ?? null), [null, rec, null]);
});

test('a run tracked before this, or whose kept flow is gone: its shots split, said once', async () => {
  for (const gone of [false, true]) {
    const a = await start([10000], { field: gone }); a.gone = gone;
    const id = await flow(a);
    a.said.length = 0;
    await cutTo(a, [4000, 10000]);
    await cutTo(a, [4000, 10000, 15000]);
    assert.deepEqual(a.tr.run(id).scenes.map((s) => s.start_ms), [0, 4000, 10000, 15000]);
    assert.equal(a.said.filter((m) => /Track it again/.test(m)).length, 1, a.said.join('|'));
  }
});

test('a run from a project of before opens as it was and follows from then on', async () => {
  const a = await start([4000, 10000], { field: false }), id = await flow(a);
  a.tr.patchRun(id, { cuts0: undefined, scenes: [{ start_ms: 0, end_ms: END, sign: 1 }] });
  await look(a);
  assert.equal(a.tr.run(id).scenes.length, 1);
  await cutTo(a, [4000, 10000, 15000]);
  assert.deepEqual(a.tr.run(id).scenes.map((s) => s.start_ms), [0, 15000]);
});

// paw-yoy51: "a pick on one half changes both"
const sig = (f) => { const l = []; for (let t = 0; t < END; t += STEP) l.push([t, f(t)]); return l; };
const twoSignals = async (cuts) => {
  const a = await start(cuts, { field: false }), job = a.tr.job;
  a.tr.job = async (l, q) => { const r = await job(l, q); if (r.result) { delete r.result.flow; r.result.channels = { one: sig((t) => move(t)), two: sig((t) => Math.cos((2 * Math.PI * t) / 1500)) }; } return r; };
  return { a, id: await flow(a, TAP) };
};
const srcAt = (a, id) => a.tr.scenes.map((s, i) => a.tr.shotSource(a.tr.run(id), i));

test('a cut added inside a tracked shot: a source picked on one side changes that side only; undo joins them again', async () => {
  const { a, id } = await twoSignals([]);
  await cutTo(a, [10000]);
  assert.deepEqual([a.tr.composedWith(0, id).shots, a.tr.composedWith(1, id).shots], [[0], [1]]);
  const was = plays(a);
  a.app.player.seek(15000); a.tr.setSource('two', id, 'test', 1); await look(a);
  assert.deepEqual(srcAt(a, id), ['primary', 'two']);
  const first = (l) => l.filter(([t]) => t < 9500);
  assert.deepEqual(first(plays(a)), first(was));
  assert.notDeepEqual(plays(a), was);
  await undo(a); await undo(a);
  assert.deepEqual(a.tr.composedWith(0, id).shots, [0]);
});

test('a shot with a signal of its own, cut in two: another signal on one half leaves it on the other', async () => {
  const { a, id } = await twoSignals([]);
  a.tr.setChannel(id, 'one', 0); await look(a);
  await cutTo(a, [10000]);
  assert.deepEqual(srcAt(a, id), ['one', 'one']);
  a.tr.setChannel(id, 'two', 1); await look(a);
  assert.deepEqual(srcAt(a, id), ['one', 'two']);
  await undo(a);
  assert.deepEqual(srcAt(a, id), ['one', 'one']);
});
test('the same on a Track whose flow runs the other way up: the jump turns nothing, and each half keeps its way on Track and on flow', async () => {
  const a = await start([10000]), over = (P) => P.map((p) => ({ ...p, pos: 100 - p.pos })), job = a.tr.job, side = a.app.backend.sidecar;
  a.tr.job = async (l, q) => { const r = await job(l, q); return r.result?.flow ? { result: { ...r.result, flow: over(r.result.flow) } } : r; };
  a.app.backend.sidecar = async (q) => { const r = await side(q); return r.result?.flow ? { result: { flow: over(r.result.flow) } } : r; };
  await flow(a, TAP);
  await cutTo(a, [10000, 15000]); await F(a, 11765); await F(a, 19167);
  const was = plays(a), way = () => [heard(a, 0, 9800), heard(a, 10300, 14800), heard(a, 15300, 19800)], h = way();
  assert.ok(h.every(Boolean));
  for (let i = 0; i < 3; i++) a.app.undo();
  await look(a);
  for (let i = 0; i < 3; i++) a.app.redo();
  await look(a); assert.deepEqual(plays(a), was);
  for (const src of ['primary', 'flow']) {
    for (const t of [5000, 12000, 17000]) { a.app.player.seek(t); a.tr.setSource(src, a.tr.runAtTime(t).id); await look(a); }
    assert.deepEqual(way(), h, src);
  }
});
