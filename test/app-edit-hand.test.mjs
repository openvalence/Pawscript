// paw-x1gb: app.edit inside a live (tracked) piece with edit.asModifiers on (the default): the edit becomes a Nudge / Patch.
// The fix log learns from it as from a baked hand edit, and two modifiers made in one millisecond never share an id.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
});
after(() => server?.close());

const live0 = () => { const s = []; for (let t = 0, up = false; t <= 6000; t += 300, up = !up) s.push({ at: t, pos: up ? 90 : 10 }); return s; };
function liveApp() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', fx: [], media: { name: 'clip.mp4', path: 'C:/v/clip.mp4', durationMs: 6000 } }, keys: false });
  app.toast = () => {};
  const script = live0(), live = { script, spans: [{ t0: 0, t1: 3000, kind: 'run', id: 'r1' }, { t0: 3000, t1: 6001, kind: 'run', id: 'r1' }] };
  app.liveOf = (axis) => (axis === 'stroke' ? live : null);   // what the tracking store registers for tracked shots
  return { app, script };
}
const bump = (lo, hi) => (s) => s.map((p) => (p.at >= lo && p.at < hi ? { at: p.at, pos: p.pos === 90 ? 70 : 30 } : p));

test('a hand edit made a modifier is a fix fact, measured against the run at the episode close', () => {
  const { app, script } = liveApp(), facts = [], note0 = app.fixes.note;
  app.fixes.note = (k, d) => { facts.push(k); return note0(k, d); };
  app.edit('Move 3 points', 'stroke', bump(1500, 2400)(script));
  assert.ok(app.doc.fx.some((e) => e.kind === 'nudge' || e.kind === 'patch'), 'it became a modifier');
  assert.deepEqual(app._history.entries.at(-1).patches.map((p) => p.path), ['fx']);
  assert.ok(facts.includes('fix:strokes.points'), JSON.stringify(facts));
  app.fixes.closeAll();
  assert.ok(facts.includes('fix:strokes.pointsSummary'), 'the episode says what moved');
});

test('two hand edits in the same millisecond make modifiers with their own ids', () => {
  const { app, script } = liveApp(), now = Date.now;
  Date.now = () => 1_700_000_000_000;
  try {
    app.edit('Move 3 points', 'stroke', bump(600, 1500)(script));
    app.edit('Move 3 points', 'stroke', bump(3600, 4500)(app.script));   // on top of the first
  } finally { Date.now = now; }
  const ids = app.doc.fx.map((e) => e.id);
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2, JSON.stringify(ids));
});

test('Delete of every point over live pieces with a modifier on them: baked empty in one step, the next Delete changes nothing (paw-q8jh)', () => {
  const { app, script } = liveApp();
  app.edit('Move 3 points', 'stroke', bump(1500, 2400)(script));
  assert.ok(app.doc.fx.some((e) => e.kind === 'nudge' || e.kind === 'patch'), 'a modifier on the piece first');
  app.doc.selection = { axis: 'stroke', ats: new Set(app.script.map((p) => p.at)) };
  app.edit('Delete 21 points', 'stroke', [], { empty: true });
  assert.deepEqual(app.doc.bakedEmpty.map((m) => [m.axis, m.t0, m.t1]), [['stroke', 0, 3000], ['stroke', 3000, 6001]]);
  assert.equal(app.doc.selection.ats.size, 0, 'the modifier step prunes the selection too: no Delete of 21 ghosts next (paw-uvmpw)');
  assert.ok(!app.doc.fx.some((e) => e.kind === 'patch' && !e.baked), 'no live Patch left');
  const live = app.liveOf('stroke'), spans = live.spans.filter((s) => !app.doc.bakedEmpty.some((m) => m.t0 === s.t0 && m.t1 === s.t1));
  app.liveOf = (axis) => (axis === 'stroke' && spans.length ? { ...live, spans } : null);   // the tracking store drops baked-empty pieces
  assert.deepEqual(app.script, [], 'no point left');
  const fx = app.doc.fx, empty = app.doc.bakedEmpty;
  app.edit('Delete 0 points', 'stroke', [], { empty: true });
  assert.deepEqual([app.doc.fx, app.doc.bakedEmpty, app.script], [fx, empty, []], 'nothing left to delete: no new modifier, no new mark');
});

test('Delete of every point of piece A keeps the nudge at the start of piece B, and the selection drops the deleted points', () => {
  const { app, script } = liveApp();
  app.edit('Move point', 'stroke', script.map((p) => (p.at === 3300 ? { ...p, pos: 60 } : p)));
  assert.equal(app.script.find((p) => p.at === 3300).pos, 60);
  const a = script.filter((p) => p.at < 3000);
  app.doc.selection = { axis: 'stroke', ats: new Set(a.map((p) => p.at)) };
  app.edit(`Delete ${a.length} points`, 'stroke', app.script.filter((p) => p.at >= 3000), { empty: true });
  assert.deepEqual(app.doc.bakedEmpty.map((m) => [m.t0, m.t1]), [[0, 3000]]);
  assert.ok(!app._history.entries.at(-1).patches.some((p) => p.path === 'fx'), 'no modifier changed');
  assert.ok(app.doc.fx.some((e) => e.kind === 'nudge' && !e.baked), 'the nudge in piece B stays live');
  assert.equal(app.script.find((p) => p.at === 3300).pos, 60, 'and plays');
  assert.equal(app.doc.selection.ats.size, 0, 'no selection left over an empty piece (paw-uvmpw)');
});

test('a drag shows what the release will play (finish.js finalIf): tracked or own points, with Autorange, a modifier and an earlier hand edit', async () => {
  const { finalIf, finalOf } = await server.ssrLoadModule('/src/lib/finish.js');
  const shots = [{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 6000 }], marks = [{ id: 'm', kind: 'base', tag: 'tease', t0: 0, t1: 6000 }];
  const slap = { id: 'fxslap', kind: 'slap', t0: 3000, t1: 5400, params: {} };
  for (const tracked of [true, false]) for (const autorange of [false, true]) for (const fx of [[], [slap]]) for (const before of [false, true]) {
    const { app, script } = liveApp(), what = JSON.stringify({ tracked, autorange, fx: fx.length, before });
    if (!tracked) { app.liveOf = () => null; app.doc.axes = { stroke: script }; }
    app.doc.shots = shots; app.doc.marks = marks; app.doc.fx = fx; app.doc.finish = { ...app.doc.finish, autorange };
    if (before) app.edit('Move', 'stroke', bump(3600, 4500)(app.script));
    const was = app.script, played = finalOf(app), next = bump(1500, 4200)(was).map((q) => (q.at === 2100 ? { ...q, at: 2150 } : q));
    const shown = finalIf(app, next);
    assert.equal(app.script, was, `${what}: nothing is written, the script is the same array`); assert.equal(finalOf(app), played, what);
    app.edit('Move', 'stroke', next);
    assert.deepEqual(shown, finalOf(app), what); assert.notDeepEqual(shown, played, `${what}: and it follows`);
  }
});
