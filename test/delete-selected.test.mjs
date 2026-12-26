// One Delete for the whole timeline: Delete, Backspace and X remove the one thing that is selected (a shot's cut, a cut, a loop, an
// effect, an action or moment, a run piece, points), in every tab and whatever row has the keyboard, and never anything else. With
// nothing selected they delete nothing and say so (Track: X is then the stroke-axis tool).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, ST, SEL, SH, IA, SC, BOOT, cmds;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const load = (p) => server.ssrLoadModule(p);
  M = await load('/dev/mock-app.js');
  T = await load('/src/features/tracking/tracking.svelte.js');
  ST = await load('/src/features/timeline/state.svelte.js');
  SEL = await load('/src/features/timeline/selection.js');
  SH = await load('/src/lib/shown.svelte.js');
  IA = await load('/src/features/timeline/interact.js');
  SC = await load('/src/features/timeline/commands-scenes.js');
  BOOT = (await load('/src/features/timeline/boot.js')).default;
  // boot.js order: tracking, timeline, lanes
  cmds = [(await load('/src/features/tracking/commands.js')).default, (await load('/src/features/timeline/commands.js')).default, (await load('/src/features/lanes/commands.js')).default];
});
after(() => server?.close());

const CODE = { X: ['KeyX', 'x'], Delete: ['Delete', 'Delete'], Backspace: ['Backspace', 'Backspace'] };
const press = (app, k) => app.commands.handleKey({ code: CODE[k][0], key: CODE[k][1], ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, timeStamp: Date.now(), preventDefault() {} });
const saw = (t0, t1, per) => { const s = []; for (let t = t0, i = 0; t < t1; t += per, i++) s.push({ at: t, pos: i % 2 ? 70 : 30 }); return s; };

function mk() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: saw(0, 4000, 100) }, activeAxis: 'stroke', ghosts: [], loops: [{ id: 'l1', t0: 500, t1: 900 }],
    shots: [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }],
    marks: [{ id: 'a1', kind: 'base', tag: 'act', t0: 0 }, { id: 's1', kind: 'moment', tag: 'spurt', t0: 1000 }, { id: 'm1', kind: 'mod', tag: 'shape', t0: 0, t1: 1500 }],
    fx: [{ id: 'f1', kind: 'patch', t0: 3000, t1: 3500, params: {} }, { id: 'f2', kind: 'shape', t0: 0, t1: 1500, params: {}, on: 'm1' }],
    renorm: [1500], finish: { autorange: true, keys: [{ edge: 'hi', t: 1200, d: -10 }] } },
    commands: cmds, keys: false, backend: M.mockBackend() });
  app.doc.media = { ...app.doc.media, durationMs: 4000 };
  const said = [];
  app.toast = (t) => said.push(t);
  const tr = T.trackingFor(app);
  SH.shown.app = app;
  BOOT(app);
  ST.tl.fx = null; ST.tl.fxSel = []; ST.tl.loop = null; ST.tl.mark = null; ST.tl.cut = null; ST.tl.focus = null; ST.setSel();
  const steps = () => app._history.entries.length, label = () => app._history.entries.at(-1)?.label;
  const state = () => JSON.stringify([app.doc.shots, app.doc.marks, app.doc.fx, app.doc.loops, app.doc.axes.stroke, app.doc.renorm, app.doc.finish?.keys]);
  return { app, tr, said, steps, label, state };
}
const KINDS = {
  shots: [(app) => SC.applySel(app, { active: 1, shots: [1] }, 'click'), (d) => d.shots.length === 1],
  cut: [() => { ST.tl.cut = 2000; }, (d) => d.shots.length === 1],
  loop: [() => { ST.tl.loop = 'l1'; }, (d) => !d.loops.length],
  'hand edit': [() => { ST.tl.fx = 'f1'; }, (d) => !d.fx.some((e) => e.id === 'f1')],
  modifier: [() => { ST.tl.mark = 'm1'; }, (d) => !d.marks.some((m) => m.id === 'm1') && !d.fx.some((e) => e.id === 'f2')],
  action: [() => { ST.tl.mark = 'a1'; }, (d) => !d.marks.some((m) => m.id === 'a1')],
  spurt: [() => { ST.tl.mark = 's1'; }, (d) => !d.marks.some((m) => m.id === 's1')],
  'a re-normalize marker': [() => { ST.tl.renorm = 1500; }, (d) => !d.renorm.length],
  'an Autorange key': [() => { ST.tl.rangeKey = 'hi:1200'; }, (d) => !d.finish.keys.length],
  points: [(app) => app.select([300]), (d) => !d.axes.stroke.some((p) => p.at === 300)],
};

test('Delete, Backspace and X remove what is selected: every kind, every tab, whatever has the keyboard; one undo step', () => {
  for (const mode of ['scenes', 'track', 'refine']) for (const k of ['Delete', 'Backspace', 'X']) for (const [kind, [sel, gone]] of Object.entries(KINDS)) {
    const { app, steps, state } = mk(), was = state(), n = steps();
    app.mode = mode;
    sel(app);
    press(app, k);
    assert.ok(gone(app.doc), `${mode}, ${k}: the ${kind} goes`);
    assert.equal(steps(), n + 1, `${mode}, ${k}, ${kind}: one step`);
    app.undo();
    assert.equal(state(), was, `${mode}, ${k}, ${kind}: only that went, and undo brings it back`);
  }
});

test('a fade is selected like anything else: picking it drops the shot, Delete and X remove the fade and never merge the shot; Esc drops it', async () => {
  const TR = await server.ssrLoadModule('/src/features/timeline/transitions.svelte.js');
  for (const k of ['Delete', 'X']) {
    const { app, label } = mk();
    SC.applySel(app, { active: 1, shots: [1] }, 'click');
    const f = TR.addFade(app, app.doc.shots, 1, 'in');
    SC.applySel(app, { active: 1, shots: [1] }, 'click');
    assert.equal(TR.selectedFade(app), null, 'a shot picked: the fade is not selected');
    ST.tl.fade = f.ts;
    assert.deepEqual([ST.tl.shots, SEL.selectionSpan(app).kind, SEL.selectionSpan(app).label], [[], 'fade', 'Fade in']);
    press(app, k);
    assert.deepEqual([label(), app.doc.shots.length, TR.fadesOfShot(app, app.doc.shots, 1).in, SEL.hasSelection(app)], ['Remove fade', 2, null, false], k);
    app.undo();
    ST.tl.fade = f.ts;
    SEL.clearSelection(app);
    assert.equal(TR.selectedFade(app), null);
  }
});
test('the undo step names what went', () => {
  for (const [kind, want] of [['modifier', 'Delete Reshape'], ['hand edit', 'Delete Patch'], ['spurt', 'Delete Spurt'], ['loop', 'Delete loop']]) {
    const { app, label } = mk();
    KINDS[kind][0](app); press(app, 'Delete');
    assert.equal(label(), want);
  }
});

test('nothing selected: nothing is deleted, not the point or the spurt under the playhead; it says so', () => {
  for (const mode of ['scenes', 'track', 'refine']) for (const k of ['Delete', 'Backspace', 'X']) for (const focus of [null, 'scenes', 'actions', 'fx']) {
    const { app, tr, steps, state, said } = mk(), was = state(), n = steps();
    app.mode = mode; app.player.timeMs = 1000; tr.laneFocused = true; ST.tl.focus = focus;
    press(app, k);
    assert.deepEqual([state(), steps()], [was, n], `${mode}, ${k}, focus ${focus}`);
    if (mode === 'track' && k === 'X') assert.equal(tr.axisOn, true, 'Track: X is the stroke-axis tool');
    else assert.match(app.note || '', /Nothing is selected/, `${mode}, ${k}: the status bar says why`);
    assert.deepEqual(said, []);
  }
});


test('a flipped stretch of a run: the status bar names it, Delete and X remove it; one that is gone is not selected (Delete used to flip it back on)', () => {
  const { app, tr } = mk(), run = { id: 'run1', scenes: [] };
  let flips = [[500, 900], [1200, 1500]];
  Object.defineProperty(tr, 'runRanges', { value: [{ id: 'r1', run: 'run1', t0: 0, t1: 2000 }] });
  tr.run = (id) => (id === 'run1' ? run : null); tr.flipsOf = () => flips; tr.setRunFlips = (id, list) => { flips = list; };
  const pick = () => { ST.selectRun(); tr.rangeSel = ''; tr.polSel = { rid: 'r1', st: [500, 900, 500, 900] }; };
  for (const k of ['Delete', 'X']) {
    flips = [[500, 900], [1200, 1500]]; pick();
    const s = SEL.selectionSpan(app);
    assert.deepEqual([s?.kind, s?.label, s?.t0, s?.t1, SEL.hasSelection(app)], ['flip', 'Flipped stretch', 500, 900, true]);
    press(app, k);
    assert.deepEqual([flips, SEL.hasSelection(app)], [[[1200, 1500]], false], k);
  }
  pick();   // an undo of the flip left the strip's pick behind
  assert.equal(SEL.hasSelection(app), false);
  press(app, 'Delete');
  assert.deepEqual(flips, [[1200, 1500]]);
});

test('the run piece the strip has selected, wherever the keyboard is', () => {
  const { app, tr } = mk(), gone = [];
  Object.defineProperty(tr, 'runRanges', { value: [{ id: 'r1', run: 'run1', t0: 0, t1: 2000 }] });
  tr.removeRange = (id) => gone.push(id);
  ST.selectRun(); tr.rangeSel = 'r1';
  press(app, 'X');
  assert.deepEqual(gone, ['r1']);
});

test('a dissolve by hand (owner 2026-12-24): from the shot\'s menu or the cut\'s, selected, a click on the shot lands past it, one undo', async () => {
  const TR = await server.ssrLoadModule('/src/features/timeline/transitions.svelte.js'), ACTS = await server.ssrLoadModule('/src/features/timeline/shot-acts.js');
  const { app, label } = mk(), row = (items) => items.find((r) => r.label === 'Dissolve');
  assert.equal(row(ACTS.shotMenuItems(app, { i: 0, t: 500 })), undefined, 'nothing before the first shot');
  for (const items of [() => ACTS.shotMenuItems(app, { i: 1, t: 2200 }), () => ACTS.cutMenuItems(app, 1)]) {
    row(items()).run();
    const x = TR.selectedFade(app);
    assert.deepEqual([label(), x.kind], ['Dissolve', 'dissolve']);
    assert.ok(Math.abs(TR.landAt(app, 2000, 4000) - 2500) <= app.player.frameMs, String(TR.landAt(app, 2000, 4000)));
    assert.equal(TR.landAt(app, 0, 2000), 0);
    assert.equal(row(items()), undefined, 'one per cut');
    assert.ok(ACTS.shotMenuItems(app, { i: 1, t: 2200 }).some((r) => r.label === 'Remove dissolve'));
    app.undo();
    assert.equal(TR.landAt(app, 2000, 4000), 2000);
  }
  assert.ok(app.commands.enabled('timeline.fade.addDissolve') === false, 'the playhead is on the first shot');
});
