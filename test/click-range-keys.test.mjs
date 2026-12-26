// paw-suvv9: the owner clicked a Reshape over the whole video (the click set the I-O range, paw-qkji), pressed Ctrl+X with no point
// selected, and every point of the live run under it went (baked empty, paw-q8jh). The point keys now take only a range he set
// himself (timeline/selection.js pointSpan); a Cut / Delete that empties a live piece says so and how to get it back; Ctrl+Z takes
// the Cut and the baked-empty mark back in one step, from either tab.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, F, ST, SEL, SH, IA, SC, RU, DL, lanesCmds, lanesMod;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  F = await server.ssrLoadModule('/src/lib/finish.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  SEL = await server.ssrLoadModule('/src/features/timeline/selection.js');
  SH = await server.ssrLoadModule('/src/lib/shown.svelte.js');
  IA = await server.ssrLoadModule('/src/features/timeline/interact.js');
  SC = await server.ssrLoadModule('/src/features/timeline/commands-scenes.js');
  RU = await server.ssrLoadModule('/src/features/timeline/ruler.js');
  DL = await server.ssrLoadModule('/src/features/inspector/dialogs.js');
  lanesMod = await server.ssrLoadModule('/src/features/lanes/commands.js');
  lanesCmds = lanesMod.default;
});
after(() => server?.close());

const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t < t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }];
const run = { id: 'run1', name: '#1', script: saw(0, 4000, 100, 30, 70) };
const reshape = { id: 'f1', kind: 'shape', t0: 0, t1: 4000, params: {} };
const key = (code, k, ctrl = true) => ({ code, key: k, ctrlKey: ctrl, shiftKey: false, altKey: false, metaKey: false, target: null, timeStamp: Date.now(), preventDefault() {} });
const CTRL_X = () => key('KeyX', 'x'), CTRL_C = () => key('KeyC', 'c'), CTRL_Z = () => key('KeyZ', 'z');

function mk(commands = lanesCmds) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: run.script, source: { kind: 'tracker' } }], shots, fx: [reshape], plan: [], loops: [] },
    commands, keys: false, backend: M.mockBackend() });
  app.doc.media = { ...app.doc.media, durationMs: 4000 };
  const said = [];
  app.toast = (text, level) => { said.push([app.commands.fill(text), level]); };   // as the real toast
  const tr = T.trackingFor(app);
  tr.links = shots.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
  ST.bindApp(app); SEL.bindSelection(app);
  SH.shown.app = app;   // `tl` is the shown app's
  ST.tl.fx = null; ST.tl.fxSel = []; ST.tl.loop = null; ST.tl.mark = null; ST.setSel();
  return { app, tr, said, plays: () => F.finalAxes(app).stroke };
}

test('a click on an effect sets the range for Track; Ctrl+X / Ctrl+C then leave every point alone and say why', () => {
  const { app, said, plays } = mk(), before = plays(), n0 = app._history.entries.length;
  assert.ok(before.length >= 39, 'the run plays');
  ST.tl.fx = 'f1'; IA.clickItem(app, reshape);   // FxLane: a plain click on the effect
  assert.deepEqual([app.doc.range.t0, app.doc.range.t1, SEL.trackSpan(app).kind], [0, 4000, 'range'], 'Track still takes the clicked span (paw-qkji)');
  assert.equal(SEL.pointSpan(app), null);
  app.commands.handleKey(CTRL_X());
  app.commands.handleKey(CTRL_C());
  assert.deepEqual(plays(), before, 'nothing cut');
  assert.deepEqual([app.doc.bakedEmpty || [], app._history.entries.length], [[], n0], 'no step, nothing baked empty');
  assert.deepEqual(said.map((x) => x[0]), ['No points to cut with Reshape selected. Select points (Ctrl+Shift+A takes the ones under the selection), or set a range with I and O',
    'No points to copy with Reshape selected. Select points (Ctrl+Shift+A takes the ones under the selection), or set a range with I and O']);
  // the click's range alone (the effect dropped another way): the point keys still do not take it
  ST.tl.fx = null;
  said.length = 0;
  app.commands.handleKey(CTRL_X());
  assert.deepEqual(plays(), before);
  assert.deepEqual(said.map((x) => x[0]), ['The range is from a click, so there are no points to cut. Select points (Ctrl+Shift+A takes the ones under the selection), or set a range with I and O']);
  // owner call 4 (UI audit 2): one Esc after the click leaves nothing, the range it made goes with it
  app.commands.run('edit.escape');
  assert.equal(app.doc.range, null);
  assert.deepEqual(plays(), before);
});

test('a shot click sets the range too: Ctrl+X cuts nothing; Shift+I (a transform) changes nothing', () => {
  const { app, plays } = mk(), before = plays();
  SC.applySel(app, { active: 0, shots: [0] }, 'click');
  assert.deepEqual([app.doc.range.t0, app.doc.range.t1], [0, 2000]);
  app.commands.handleKey(CTRL_X());
  app.commands.run('lanes.invert');
  assert.deepEqual(plays(), before);
});

test('a range he set himself (I / O, a drag) is still what Ctrl+X cuts; emptying a live piece says so; one Ctrl+Z takes it all back, in either tab', () => {
  for (const mode of ['refine', 'track']) {
    const { app, said, plays } = mk(), before = plays(), n0 = app._history.entries.length;
    app.setMode(mode);
    ST.tl.fx = 'f1'; IA.clickItem(app, reshape);
    app.player.timeMs = 0; app.commands.run('range.in');   // I at 0: clears the effect, the range is his now
    app.player.timeMs = 2000; app.commands.run('range.out');
    assert.deepEqual([app.doc.range.t0, app.doc.range.t1, ST.tl.fx], [0, 2000, null]);
    said.length = 0;
    app.commands.handleKey(CTRL_X());
    const n = before.filter((p) => p.at <= 2000).length;
    assert.deepEqual(plays().filter((p) => p.at < 2000), [], `${mode}: shot 1 cut`);
    assert.deepEqual(app.doc.bakedEmpty, [{ axis: 'stroke', t0: 0, t1: 2000 }]);
    assert.deepEqual(said, [[`Cut ${n} points, so the run no longer plays here. Ctrl+Z or Track > Unbake brings it back`, 'warn']]);
    assert.equal(app._history.entries.length, n0 + 1, 'one step');
    app.commands.handleKey(CTRL_Z());
    assert.deepEqual([plays(), app.doc.bakedEmpty], [before, []], `${mode}: one Ctrl+Z, the points and the run back`);
  }
});

test('Delete of the selected points of a whole live piece toasts the same way; a partial Delete keeps its quiet toast', () => {
  const { app, said } = mk();
  app.select([0, 100]);
  app.commands.run('lanes.delete');
  assert.deepEqual(said.at(-1), ['Deleted 2 points', 'quiet']);
  app.undo();
  app.select(run.script.filter((p) => p.at < 2000).map((p) => p.at));
  app.commands.run('lanes.delete');
  assert.deepEqual(said.at(-1), ['Deleted 20 points, so the run no longer plays here. Ctrl+Z or Track > Unbake brings it back', 'warn']);
});

// review round 1
// inside the span (a partial cut inside a live piece is a Patch, lib/hand.js: its edges hold the line)
const before0 = (plays, t1) => plays().filter((p) => p.at > 0 && p.at < t1);
test('Re-track over a clicked range keeps it a click range: Esc, Ctrl+X still cuts nothing', () => {
  const { app, tr, plays } = mk(), before = plays();
  ST.tl.fx = 'f1'; IA.clickItem(app, reshape);
  const r = app.doc.range;
  tr.retrack(app.doc.range);   // tracking.retrack with no args: the range as it is
  assert.equal(app.doc.range, r, 'the same object');
  app.commands.run('edit.escape');
  app.commands.handleKey(CTRL_X());
  assert.deepEqual(plays(), before);
  tr.retrack({ t0: 0, t1: 2000 });   // another span: a new range
  assert.deepEqual(SEL.pointSpan(app), { t0: 0, t1: 2000, kind: 'range', label: 'Range' });
});

test('the Track plan\'s "Go there" sets a click range', () => {
  const { app, tr } = mk();
  tr.goToItem({ sceneIdx: [0], seekMs: 500, label: 'Shot 1', reason: 'paint the part' });
  assert.deepEqual([app.doc.range.t0, app.doc.range.t1, SEL.pointSpan(app)], [0, 2000, null]);
});

test('an action click, then Ctrl+X / Ctrl+C: nothing cut, and the key says why', () => {
  const { app, said, plays } = mk(), before = plays();
  const m = { id: 'm1', kind: 'base', tag: 'stroking', t0: 0, t1: 2000 };   // a tracked act (a Presenting holds: the run would stop playing under it)
  app.doc.marks = [m];
  ST.tl.mark = 'm1'; IA.clickItem(app, m);
  assert.equal(SEL.selectionSpan(app)?.kind, 'mark');
  app.commands.handleKey(CTRL_X()); app.commands.handleKey(CTRL_C());
  assert.deepEqual(plays(), before);
  assert.equal(said.length, 2);
  assert.match(said[0][0], /^No points to cut with .+ selected\. Select points \(Ctrl\+Shift\+A takes the ones under the selection\), or set a range with I and O$/);
  assert.match(said[1][0], /^No points to copy with /);
});

test('his own range wins over a selected item: "Select its range" on an effect, a ruler drag over a shot, a lane drag, Range from selection', () => {
  const cut = (app) => { app.commands.handleKey(CTRL_X()); };
  // FxLane "Select its range": the right-click selected the effect (tl.fx), the menu sets the range to it
  { const { app, plays } = mk(); ST.tl.fx = 'f1'; app.doc.range = { t0: reshape.t0, t1: 2000 };
    cut(app); assert.deepEqual(before0(plays, 2000), [], 'Select its range'); }
  // a ruler drag (Ruler.svelte: dragRange) of the end of a shot's click range, the shot still selected
  { const { app, plays } = mk(); SC.applySel(app, { active: 0, shots: [0] }, 'click');
    const r = RU.dragRange('t1', app.doc.range, 2000, 1000, { targets: [], tol: 0, frameMs: 0 }, 4000);
    app.doc.range = r.range;
    assert.equal(SEL.selectionSpan(app)?.kind, 'shots');
    cut(app); assert.deepEqual(before0(plays, 1000), [], 'ruler drag');
    assert.ok(plays().some((p) => p.at > 1000 && p.at < 2000), 'only the dragged range'); }
  // a lane's time drag (LaneView.svelte: a new {t0, t1}) with an effect selected
  { const { app, plays } = mk(); ST.tl.fx = 'f1'; IA.clickItem(app, reshape); app.doc.range = { t0: 0, t1: 1000 };
    cut(app); assert.deepEqual(before0(plays, 1000), [], 'lane drag'); }
  // Range from selection (inspector), then the points let go
  { const { app, plays } = mk(); app.select([0, 1000]); DL.rangeFromSelection(app); app.select([]);
    assert.deepEqual(SEL.pointSpan(app), { t0: 0, t1: 1000, kind: 'range', label: 'Range' });
    cut(app); assert.deepEqual(before0(plays, 1000), [], 'Range from selection'); }
});

test('paw-s0ix5: a range from the Set range dialog or from the picked points lets go of the shot or effect that was selected (its pill named the old span)', () => {
  for (const [name, set] of [['Set range', (app) => DL.setRange(app, 2500, 500)], ['Range from selection', (app) => { app.select([500, 2500]); DL.rangeFromSelection(app); }]])
    for (const sel of [(app) => SC.applySel(app, { active: 0, shots: [0] }, 'click'), (app) => { ST.tl.fx = 'f1'; IA.clickItem(app, reshape); }]) {
      const { app } = mk(); sel(app);
      assert.ok(SEL.selectionSpan(app), 'something is selected');
      set(app);
      assert.deepEqual(app.doc.range, { t0: 500, t1: 2500 }, name);
      assert.equal(SEL.selectionSpan(app), null, `${name}: nothing else is named`);
    }
});

test('a selected loop is still what Ctrl+X cuts (a span he made)', () => {
  const { app, plays } = mk();
  app.doc.loops = [{ id: 'l1', t0: 0, t1: 1000 }];
  ST.tl.loop = 'l1';
  app.commands.handleKey(CTRL_X());
  assert.deepEqual(before0(plays, 1000), []);
  assert.ok(plays().some((p) => p.at > 1000 && p.at < 2000));
});

test('the lane menu keeps Zoom to selection on over a clicked range', () => {
  const { app } = mk();
  ST.tl.fx = 'f1'; IA.clickItem(app, reshape);
  const items = lanesMod.contextItems(app).flatMap((x) => x.items || [x]);
  assert.equal(items.find((x) => x.label === 'Zoom to selection')?.disabled, false);
  assert.equal(items.find((x) => x.label === 'Invert')?.disabled, true, 'a transform is off');
});

// bug hunt: the Inspector's Quick-action keys (Range scope) are point edits too
const altKey = (code, k, shift = false) => ({ ...key(code, k, false), altKey: true, shiftKey: shift });
async function mkAll() {
  const INS = await server.ssrLoadModule('/src/features/inspector/state.svelte.js');
  const cmds = [lanesCmds, (await server.ssrLoadModule('/src/features/inspector/commands.js')).default];
  const o = mk(cmds);
  INS.inspector.app = null; INS.inspector.init(o.app);
  return { ...o, INS };
}
test('Quick-action keys in the Range scope leave the points under a clicked effect alone; a range he set still takes them', async () => {
  const { app, plays, INS } = await mkAll(), before = plays();
  INS.inspector.setScope('range');
  ST.tl.fx = 'f1'; IA.clickItem(app, reshape);
  app.commands.handleKey(altKey('Equal', '='));
  app.commands.handleKey(altKey('KeyI', 'i'));
  assert.deepEqual(plays(), before, 'nothing scaled or inverted');
  app.doc.range = { t0: 0, t1: 1000 };   // I / O
  app.commands.handleKey(altKey('KeyI', 'i'));
  assert.notDeepEqual(plays().filter((p) => p.at <= 1000), before.filter((p) => p.at <= 1000), 'his range is inverted');
  INS.inspector.setScope('selection');
});
// review: every point edit that read doc.range goes through lib/point-range.js
test('batch edits, a snippet fit and Adopt in range leave the points under a clicked effect alone and say why', async () => {
  const ACT = await server.ssrLoadModule('/src/features/inspector/actions.js');
  const review = (await server.ssrLoadModule('/src/features/review/commands.js')).default;
  const { app, said, plays } = mk([...lanesCmds, ...review]), before = plays();
  ST.tl.fx = 'f1'; IA.clickItem(app, reshape);
  assert.equal(ACT.applyBatch(app, 'set', 50), null);
  DL.DIALOGS.setPos(app); DL.DIALOGS.shift(app);
  assert.deepEqual(said.map((x) => x[0]), Array(2).fill('No points to edit with Reshape selected. Select points (Ctrl+Shift+A takes the ones under the selection), or set a range with I and O'));
  ACT.pasteSnippet(app, { name: 's', actions: [{ at: 0, pos: 0 }, { at: 100, pos: 100 }] }, { fit: true }, 3000);
  assert.deepEqual(plays().filter((p) => p.at < 2900), before.filter((p) => p.at < 2900), 'no fit over the clicked effect');
  app.undo();
  assert.equal(app.commands.enabled('review.compareAdoptRange'), false);
  assert.deepEqual(plays(), before);
  app.doc.range = { t0: 0, t1: 1000 };   // I / O: all on again
  assert.equal(app.commands.enabled('review.compareAdoptRange'), true);
  ACT.applyBatch(app, 'set', 50);
  assert.ok(plays().filter((p) => p.at <= 1000).every((p) => p.pos === 50));
});

test('Simplify and Invert with nothing to change say so, and add no step', () => {
  const { app, said } = mk(), n0 = app._history.entries.length;
  app.doc.axes = { ...app.doc.axes, stroke: [{ at: 100, pos: 50 }, { at: 600, pos: 50 }] };
  for (const [id, word] of [['lanes.simplify', 'Simplify'], ['lanes.invert', 'Invert']]) {
    app.select([100, 600]); said.length = 0;
    const n = app._history.entries.length;
    app.commands.run(id);
    assert.deepEqual(said, [[`${word}: nothing to change here`, 'quiet']]);
    assert.equal(app._history.entries.length, n);
  }
  app.doc.axes = { ...app.doc.axes, stroke: [{ at: 100, pos: 0 }, { at: 300, pos: 50 }, { at: 500, pos: 100 }] };
  app.select([100, 300, 500]); said.length = 0;
  app.commands.run('lanes.simplify');
  assert.deepEqual([app.doc.axes.stroke.map((p) => p.at), said], [[100, 500], []], 'a point taken away shows itself');
  assert.ok(app._history.entries.length > n0);
});
