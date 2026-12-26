// Drags while something else edits the doc (paw-700l). A cut drag, a loop drag and an Effects-row drag plan on the doc as it is at
// each move and at release, so an edit that lands mid-drag (a Describe result, a loop the search found, Detect) stays. Esc on an
// Effects-row drag puts the playhead back. Ctrl+Z in the middle of a drag that writes live (ModHandles) still leaves the released
// value in history.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { shots, appWith } from './timeline-fixtures.mjs';
import { handlePatch } from '../src/features/timeline/fx-edit.js';
import * as SL from '../src/features/timeline/shotlist.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = (f) => readFileSync(new URL('../src/features/timeline/' + f, import.meta.url), 'utf8');
let server, M, IA, T, ST, CF, RD;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, IA, T, ST, CF, RD] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/interact.js', '/src/features/tracking/tracking.svelte.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/commands-fx.js', '/src/features/timeline/row-drags.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

// ---- a cut drag ----
test('cut drag: planned on the shots as they are, a describe that lands mid-drag stays; a Detect that took the cut drops the drag', () => {
  const app = appWith(M, { shots: shots([10000, 10000, 10000]), fx: [], loops: [], marks: [] });
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media.path);
  const c0 = app.doc.shots[1].start_ms;   // pointerdown on cut 1's grip
  tr.patchScene(2, { busy: '', describe: { summary: { acts: ['oral'] }, tags: ['oral'] } });   // Describe all's result for shot 2, mid-drag
  const p = SL.dragCutAt(app.doc.shots, c0, 11000, 33);   // pointerup: on the shots as they are now
  app.transact('Move cut', () => ST.setShots(app, p.list));
  assert.equal(p.i, 1);
  assert.deepEqual(app.doc.shots.map((s) => [s.start_ms, s.end_ms]), [[0, 11000], [11000, 20000], [20000, 30000]]);
  assert.ok(app.doc.shots[2].describe, 'shot 2 keeps its describe');
  assert.equal(SL.dragCutAt(shots([15000, 15000]), c0, 11000, 33), null, 'Detect moved the cuts: the pressed one is gone, nothing commits');
  assert.equal(SL.dragCutAt(shots([5000, 5000, 10000, 10000]), 10000, 11000, 33).i, 2, 'a cut Detect added before it: found again by its time');
});

test('cut drag: the cut he holds put on its frame or nudged a frame mid-drag is still his; one further away is another cut', () => {
  const snapped = shots([10000, 10000]);   // edgesToFrames put the pressed cut (10010) on its frame start (10000) mid-drag
  const p = SL.dragCutAt(snapped, 10010, 12000, 33);
  assert.equal(p?.i, 1, 'found again a hair off');
  assert.deepEqual(p.list.map((s) => [s.start_ms, s.end_ms]), [[0, 12000], [12000, 20000]], 'his drag lands');
  assert.equal(SL.dragCutAt(shots([10034, 10000]), 10000, 12000, 33)?.i, 1, 'nudged one frame (34 ms: rounded starts)');
  assert.equal(SL.dragCutAt(shots([10067, 10000]), 10000, 12000, 33), null, 'two frames away: not the cut he pressed');
  assert.equal(SL.dragCutAt(shots([5000, 20, 10000]), 5015, 7000, 33)?.i, 2, 'two cuts within a frame: the nearest one');
});

test('every cut drag (Shots row, cut lines, filmstrip) is the shared one: planned on the shots as they are at each move and at release', () => {
  for (const f of ['ScenesLane.svelte', 'CutLinesLane.svelte', 'FilmstripLane.svelte']) assert.match(src(f), /cutDrag\(app, /, f);
  const app = appWith(M, { shots: shots([10000, 10000, 10000]), fx: [], loops: [], marks: [] }), d = RD.cutDrag(app, el, px(10000), 10000);
  app.setView({ start: 0, span: 20000 });
  d.move(px(11000));
  app.doc.shots = app.doc.shots.map((s, k) => (k === 2 ? { ...s, kind: 'still' } : s));   // lands mid-drag
  d.end();
  assert.equal(app.doc.shots[2].kind, 'still');
  assert.ok(Math.abs(app.doc.shots[1].start_ms - 11000) < 34);
});

// ---- a loop drag (row-drags.js loopDrag) ----
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) };   // 0..20 s over 1000 px
const px = (ms) => ({ clientX: ms / 20, shiftKey: true });

test('loop drag: a loop the loop search finds while another one is resized survives the release', () => {
  const app = appWith(M, { shots: shots([20000]), loops: [{ id: 'L1', t0: 2000, t1: 4000 }] });
  app.setView({ start: 0, span: 20000 });
  const d = RD.loopDrag(app, el, px(4000), app.doc.loops[0], 't1');
  d.move(px(5000));
  const found = { id: 'L2', t0: 12000, t1: 14000, auto: { end: 16000, n: 2, confidence: 0.8 } };
  app.transact('Loop found by the loop search', () => { app.doc.loops = [...app.doc.loops, found].sort((a, b) => a.t0 - b.t0); });
  d.move(px(5500));
  assert.equal(d.end(px(6000)), true);
  assert.deepEqual(app.doc.loops.map((l) => [l.id, l.t0, l.t1]), [['L1', 2000, 6000], ['L2', 12000, 14000]], 'the found loop is still there');
  app.undo();
  assert.deepEqual(app.doc.loops.map((l) => [l.id, l.t1]), [['L1', 4000], ['L2', 14000]], 'undo takes back the resize only');
});

test('loop drag: a found loop that lands after the last move and before the release survives too', () => {
  const app = appWith(M, { shots: shots([20000]), loops: [{ id: 'L1', t0: 2000, t1: 4000 }] });
  app.setView({ start: 0, span: 20000 });
  const d = RD.loopDrag(app, el, px(4000), app.doc.loops[0], 't1');
  d.move(px(6000));
  app.transact('Loop found by the loop search', () => { app.doc.loops = [...app.doc.loops, { id: 'L2', t0: 12000, t1: 14000 }]; });
  assert.equal(d.end(), true);
  assert.deepEqual(app.doc.loops.map((l) => [l.id, l.t1]), [['L1', 6000], ['L2', 14000]]);
});

// ---- the Hand edits row (FxLane, fx-edit.js dragFx) ----
test('Hand-edits-row drag: plans on app.doc.fx at each move and at release; the playhead follows and Esc puts it back', () => {
  const s = src('FxLane.svelte');
  assert.match(s, /draftDrag\(\{ app, key: 'fx'/, 'the shared drag (interact.js): the playhead, Esc, one step');
  assert.match(s, /const doc = app\.doc\.fx \|\| \[\]/, 'planned on the doc as it is at each move and at release');
  assert.ok(!/player\.dragTo/.test(s), 'the playhead through the follower');
});

// ---- G and S on the Hand edits row (interact.js grabRow, commands-fx.js scaleSel: lib/xform.js run on window events) ----
/** A window to fire xform's pointer events at (no lane element: 1000 px wide, no edge follow); put back after. */
function xformWindow(t) {
  const had = { window: globalThis.window, document: globalThis.document }, win = new EventTarget();
  Object.assign(globalThis, { window: win, document: { querySelector: () => null } });
  t.after(() => Object.assign(globalThis, had));
  const fire = (type, o) => win.dispatchEvent(Object.assign(new Event(type), o));
  return { at: (x) => fire('pointermove', { clientX: x, clientY: 0 }), confirm: () => fire('pointerdown', { button: 0 }), esc: () => fire('keydown', { key: 'Escape', code: 'Escape' }) };
}
function fxRow() {
  const app = appWith(M, { shots: shots([20000]), fx: [{ id: 'a', kind: 'patch', t0: 1000, t1: 2000 }] });
  app.setView({ start: 0, span: 20000 });
  app.player.dragTo = (ms) => app.player.seek(ms);   // the real player's paused scrub (the mock's timer clock has none)
  Object.assign(ST.tl, { focus: 'fx', fx: 'a', fxSel: [] });
  const run = (id) => CF.default.find((c) => c.id === id).run(app);
  const land = () => app.transact('Add effect', () => { app.doc.fx = [...app.doc.fx, { id: 'b', kind: 'patch', t0: 8000, t1: 9000 }]; });
  const spans = () => app.doc.fx.map((e) => [e.id, e.t0, e.t1]);
  return { app, run, land, spans };
}

test('G on the Hand edits row: an effect that lands mid-grab stays; undo takes back the move only', (t) => {
  const { app, run, land, spans } = fxRow(), w = xformWindow(t);   // the app first: it is no browser app
  run('timeline.fx.grab');
  w.at(100); w.at(150);   // +50 px of 1000 = +1 s
  land();
  w.at(160); w.confirm();
  assert.deepEqual(spans(), [['a', 2200, 3200], ['b', 8000, 9000]]);
  app.undo();
  assert.deepEqual(spans(), [['a', 1000, 2000], ['b', 8000, 9000]]);
});

test('G on the Hand edits row: the playhead follows the effect; Esc puts it back', (t) => {
  const { app, run, spans } = fxRow(), w = xformWindow(t), t0 = app.player.timeMs;
  run('timeline.fx.grab');
  w.at(100); w.at(150);
  assert.equal(app.player.timeMs, 2000, "on the effect's start");
  w.esc();
  assert.equal(app.player.timeMs, t0, 'back where it was');
  assert.deepEqual(spans(), [['a', 1000, 2000]]);
});

test('S on the Hand edits row: an effect that lands mid-scale stays', (t) => {
  const { run, land, spans } = fxRow(), w = xformWindow(t);
  run('timeline.fx.scale');
  w.at(100); w.at(350);   // +250 px of 1000 / 4: x2 about its center
  land();
  w.confirm();
  assert.deepEqual(spans(), [['a', 500, 2500], ['b', 8000, 9000]]);
});

// ---- Ctrl+Z in the middle of a drag that writes live (ModHandles: app.begin on the first move, app.doc.fx = handlePatch(...)) ----
function knotDrag() {
  const app = appWith(M, { shots: shots([10000]), fx: [{ id: 'k', kind: 'knotting', t0: 1000, t1: 5000, params: { to: 10 } }] });
  const to = () => app.doc.fx.find((e) => e.id === 'k').params.to;
  app.transact('Effect: Knotting (earlier)', () => { app.doc.fx = handlePatch(app.doc.fx, 'k', { to: 20 }); });
  const d = { group: null };
  const move = (v) => { d.group ??= app.begin('Effect: Knotting'); app.doc.fx = handlePatch(app.doc.fx || [], 'k', { to: v }); };
  return { app, to, d, move };
}

test('Ctrl+Z mid-drag, then more moves and release: the released value is one undo step, Ctrl+Y does not overwrite it', () => {
  const { app, to, d, move } = knotDrag();
  move(30);
  app.undo();
  assert.equal(to(), 20, 'the undo jumped the effect back');
  move(40); move(50);
  d.group.commit();
  assert.equal(to(), 50);
  app.redo();
  assert.equal(to(), 50, 'Ctrl+Y does not bring back the partial value');
  app.undo(); assert.equal(to(), 20);
  app.undo(); assert.equal(to(), 10);
  app.redo(); app.redo(); assert.equal(to(), 50, 'the released value is reachable by redo');
});

test('Ctrl+Z mid-drag, then Esc: the writes after the undo go too', () => {
  const { app, to, d, move } = knotDrag();
  move(30); app.undo(); move(50);
  d.group.cancel();
  assert.equal(to(), 20);
  assert.equal(app.history.canRedo, true, 'the partial drag stays a redo step');
});
