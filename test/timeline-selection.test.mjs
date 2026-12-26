// paw-168y.6: one selection at a time and "the selection is what commands act on" (features/timeline/selection.js, state.svelte.js
// selectOnly): the selection's span and words, targetSpan (selection, else the I-O range), clearSelection, a click on a shot
// leaving the points alone (paw-qkji: it sets the range to the shot), what Track takes (trackSpan: the range first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { base } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, ST, SEL, SH, SC;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  SEL = await server.ssrLoadModule('/src/features/timeline/selection.js');
  SH = await server.ssrLoadModule('/src/lib/shown.svelte.js');
  SC = await server.ssrLoadModule('/src/features/timeline/commands-scenes.js');
});
after(() => server?.close());

const S = (a, b) => ({ start_ms: a, end_ms: b });
const mk = () => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [{ at: 1000, pos: 10 }, { at: 6000, pos: 90 }, { at: 12000, pos: 20 }] }, shots: [S(0, 5000), S(5000, 10000), S(10000, 20000)],
    marks: [base('AN1', 2000, { path: pathOfAct('AN1'), t1: 8000 })], fx: [{ id: 'f1', kind: 'orgasm', t0: 12000, t1: 15000, params: {} }, { id: 'f2', kind: 'knotting', t0: 16000, t1: 18000, params: {} }],
    loops: [{ id: 'l1', t0: 3000, t1: 4000 }] }, keys: false });
  app.doc.media = { durationMs: 20000 };
  app.toast = () => {};
  ST.bindApp(app); SEL.bindSelection(app);
  SH.shown.app = app;   // `tl` is the shown app's
  return app;
};

test('selectionSpan: shots hull, modifiers, loop, cut; null with nothing', () => {
  const app = mk(), T = ST.tlFor(app);
  assert.equal(SEL.selectionSpan(app), null);
  ST.setSel({ active: 1, shots: [1, 2] });
  assert.deepEqual((({ t0, t1, kind, label }) => ({ t0, t1, kind, label }))(SEL.selectionSpan(app)), { t0: 5000, t1: 20000, kind: 'shots', label: 'Shots 2 to 3' });
  ST.tl.fxSel = ['f1', 'f2']; ST.tl.fx = 'f1';
  assert.deepEqual((({ t0, t1, kind, label }) => ({ t0, t1, kind, label }))(SEL.selectionSpan(app)), { t0: 12000, t1: 18000, kind: 'fx', label: '2 hand edits' });
  ST.tl.fxSel = []; ST.tl.fx = 'f2';
  assert.equal(SEL.selectionSpan(app).label, 'Knotting');
  ST.tl.loop = 'l1';
  assert.deepEqual([SEL.selectionSpan(app).kind, SEL.selectionSpan(app).t0], ['loop', 3000]);
  ST.tl.cut = 5000;
  assert.deepEqual((({ t0, t1, kind }) => ({ t0, t1, kind }))(SEL.selectionSpan(app)), { t0: 5000, t1: 5000, kind: 'cut' });
  assert.deepEqual(SEL.describe(SEL.selectionSpan(app)), { label: 'Cut', when: '0:05.0', len: '' });
});

test('one selection at a time: each kind drops the others and the points', () => {
  const app = mk(), T = ST.tlFor(app);
  app.select([1000, 6000]);
  ST.setSel({ active: 0, shots: [0] });
  assert.deepEqual([...T.shots], [0]); assert.equal(app.doc.selection.ats.size, 0, 'points cleared by a shot');
  ST.tl.fx = 'f1';
  assert.deepEqual([T.fx, [...T.shots]], ['f1', []], 'a modifier drops the shots');
  ST.tl.loop = 'l1';
  assert.deepEqual([T.loop, T.fx, [...T.fxSel]], ['l1', null, []]);
  ST.tl.cut = 5000;
  assert.deepEqual([T.cut, T.loop], [5000, null]);
  ST.setSel({ active: 2, shots: [2] });
  assert.deepEqual([[...T.shots], T.cut], [[2], null], 'shots drop the cut');
  app.select([6000]);   // points picked replace the timeline's selection
  assert.equal(SEL.selectionSpan(app), null); assert.deepEqual([...T.shots], []);
});

test('targetSpan: the selection, else the I-O range; a selected modifier is not a place (mods: false)', () => {
  const app = mk();
  assert.equal(SEL.targetSpan(app), null);
  app.doc.range = { t0: 100, t1: 900 };
  assert.deepEqual(SEL.targetSpan(app), { t0: 100, t1: 900, kind: 'range', label: 'Range' });
  ST.setSel({ active: 1, shots: [1] });
  assert.deepEqual([SEL.targetSpan(app).t0, SEL.targetSpan(app).t1, SEL.targetSpan(app).kind], [5000, 10000, 'shots']);
  ST.tl.fx = 'f1';
  assert.equal(SEL.targetSpan(app).kind, 'fx');
  assert.equal(SEL.targetSpan(app, { mods: false }).kind, 'range');
  ST.tl.cut = 5000;   // zero width: the range
  assert.equal(SEL.targetSpan(app).kind, 'range');
});

// paw-qkji, owner: "Track takes the range": every shot selection makes its span the range, not only a click (a click on shot 1, then
// Ctrl+A, tracked shot 1 only; a split of a selected shot tracked the whole old shot).
test('every shot selection is the I-O range: a click, a box, Ctrl+A, Ctrl+I, a split; no shot left drops it, Esc does not', () => {
  const app = mk(), cmd = (id) => SC.default.find((c) => c.id === id).run(app), track = () => (({ t0, t1, kind }) => [t0, t1, kind])(SEL.trackSpan(app));
  app.doc.range = { t0: 100, t1: 900 };
  SC.applySel(app, { active: -1, shots: [] }, 'box', { seek: false });
  assert.deepEqual(app.doc.range, { t0: 100, t1: 900 }, 'no shot selected before or after: his range stays');
  SC.applySel(app, { active: 0, shots: [0] }, 'click');
  assert.deepEqual(track(), [0, 5000, 'shots'], 'a click: the shot');
  cmd('timeline.scene.selectAll');
  assert.deepEqual(track(), [0, 20000, 'shots'], 'Ctrl+A after it: every shot, not the shot clicked before');
  SC.applySel(app, { active: 1, shots: [1] }, 'box', { seek: false });
  assert.deepEqual(track(), [5000, 10000, 'shots'], 'a box');
  cmd('timeline.scene.invertSelection');
  assert.deepEqual(app.doc.range, { t0: 0, t1: 20000 }, 'Ctrl+I: the hull of shots 1 and 3');
  SC.applySel(app, { active: 1, shots: [1] }, 'shift', { seek: false, range: true });
  SC.structure.splitShot(app, 7000);
  assert.deepEqual(track(), [7000, 10000, 'shots'], 'a split: the piece left selected, not the whole old shot');
  cmd('timeline.scene.selectNone');
  assert.deepEqual([app.doc.range, track()[2]], [null, 'playhead'], 'Alt+A: the range was the shots\', it goes with them');
  SC.applySel(app, { active: 2, shots: [2] }, 'click', { seek: false });
  SEL.clearSelection(app);
  assert.equal(app.doc.range, null, 'owner call 4: one Esc after a click leaves nothing, the range the click made goes with it');
  SC.applySel(app, { active: 2, shots: [2] }, 'ctrl', { seek: false });
  SC.applySel(app, { active: -1, shots: [] }, 'ctrl', { seek: false });
  assert.equal(app.doc.range, null, 'the last shot Ctrl+clicked off: no range');
});

test('clearSelection: every kind and the points go, the range stays; hasSelection; the app hook', () => {
  const app = mk(), T = ST.tlFor(app);
  app.doc.range = { t0: 100, t1: 900 };
  assert.equal(SEL.hasSelection(app), false);
  ST.setSel({ active: 0, shots: [0] }); T.match = { spans: [] };
  assert.equal(app.timelineSel.has(), true);
  app.timelineSel.clear();
  assert.equal(SEL.hasSelection(app), false);
  assert.deepEqual(app.doc.range, { t0: 100, t1: 900 });
  app.doc.selection = { axis: app.doc.activeAxis, ats: new Set([1000]) };
  SEL.clearSelection(app, { points: false }); assert.equal(app.doc.selection.ats.size, 1);
  SEL.clearSelection(app); assert.equal(app.doc.selection.ats.size, 0);
});

// paw-p07s, paw-qkji (owner: "tracking seems to completely ignore the selected range"): one rule for what Track takes, the same
// from every entry point (T, the buttons, the panel's span): the I-O range when one is set, over any selection (a click on any
// timeline item, a shot too, sets the range); no range: the selected shots, else the action run under the playhead, else the video.
test('paw-qkji: Track takes the I-O range over every selection; no range: the selected shots, else the run under the playhead', () => {
  const app = mk(), span = () => (({ t0, t1, kind, label }) => ({ t0, t1, kind, label }))(app.timelineSel.track());
  app.player.seek(6000);   // shot 2 (5000-10000), in the scene of shots 1-2 (the action a1 joins them)
  assert.deepEqual(span(), { t0: 0, t1: 10000, kind: 'playhead', label: 'Shots 1 to 2' }, 'nothing selected, no range: the run under the playhead');
  app.doc.range = { t0: 100, t1: 900 };
  assert.deepEqual(span(), { t0: 100, t1: 900, kind: 'range', label: 'the I-O range' }, 'nothing selected: the I-O range you set');
  for (const [k, v] of [['shots', [2]], ['fx', 'f1'], ['loop', 'l1'], ['cut', 5000], ['match', { spans: [] }]]) {
    ST.tl[k] = v;
    assert.deepEqual(span(), { t0: 100, t1: 900, kind: 'range', label: 'the I-O range' }, `a selected ${k}: still the range`);
    SEL.clearSelection(app, { points: false });
  }
  SC.applySel(app, { active: 2, shots: [2] }, 'click', { seek: false, range: true });
  assert.deepEqual(span(), { t0: 10000, t1: 20000, kind: 'shots', label: 'Shot 3' }, 'a clicked shot: the range is the shot, named so');
  app.doc.range = { t0: 12000, t1: 14000 };
  assert.deepEqual(span(), { t0: 12000, t1: 14000, kind: 'range', label: 'the I-O range' }, 'a range set after it (I / O, a ruler drag) wins');
  app.doc.range = null;
  assert.deepEqual(span(), { t0: 10000, t1: 20000, kind: 'shots', label: 'Shot 3' }, 'shots selected with no range (a box, Select all)');
  SEL.clearSelection(app, { points: false });
  app.doc.shots = [];
  assert.deepEqual(span(), { t0: 0, t1: 20000, kind: 'video', label: 'the whole video' }, 'no shots and no range: the video is one piece');
});

// QA walk: after undoing a cut drag the pill still said "Cut · 0:08.9" though the cut was back at 9.99. A selected cut is a time;
// with no cut there any more (undone, merged) it is no selection, as a dangling mark id is none.
test('a selected cut that is gone (an undo moved it back) is no selection', () => {
  const app = mk();
  ST.tl.cut = 4000;   // the cut was dragged here, then the drag undone: the cut is at 5000 again
  assert.equal(SEL.selectionSpan(app), null);
  ST.tl.cut = 5000;
  assert.equal(SEL.selectionSpan(app).kind, 'cut');
  SEL.clearSelection(app);
});
