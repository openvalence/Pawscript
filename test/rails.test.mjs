// UI audit 2 batch A: the run strip behaves as the Actions row does (one rule for both rails): its ends are snap targets of
// both, its snap names what it landed on, a diamond wins over an edge, a selected mark nudges a frame, a run piece is one of the
// timeline's exclusive selections (T never takes it), and the piece menu's order.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { T, base, mod, moment, shots, appWith } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { railLayout, railHit } from '../src/features/timeline/action-rail.js';
import { snapEnd } from '../src/features/tracking/run-box.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, CMD, ST, IA, CM, SEL, SH, STRIP;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, CMD, ST, IA, CM, SEL, SH, STRIP] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/commands.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/interact.js',
    '/src/features/timeline/commands-marks.js', '/src/features/timeline/selection.js', '/src/lib/shown.svelte.js', '/src/features/tracking/RunRangeStrip.svelte'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const piece = { id: 'p1', run: 'r1', t0: 3000, t1: 7000 };

test('rowSnap: every live run piece end is a target of both rails; the dragged piece leaves its own out; Shift: none', () => {
  const app = appWith(M, { shots: shots([10000, 10000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') })] });
  app.setView({ start: 0, span: 20000 });
  app.tracking = { runRanges: [piece] };
  const runs = (sc) => sc.targets.filter((x) => x.label === 'run').map((x) => x.t);
  assert.deepEqual(runs(IA.rowSnap(app, 1000, {})), [3000, 7000]);
  assert.deepEqual(runs(IA.rowSnap(app, 1000, {}, (x) => x.label === 'run' && x.o?.id === 'p1')), []);
  assert.deepEqual(IA.rowSnap(app, 1000, { shiftKey: true }).targets, [], 'Shift: frames only');
});

test('snapEnd returns the target it landed on (the dashed guide names it), none when a clamp kept it off', () => {
  const r = { id: 'a', t0: 0, t1: 9600 }, sc = { targets: [{ t: 9700, label: 'cut' }], tol: 200, frameMs: 0 };
  assert.deepEqual(snapEnd([r], r, 1, 9620, sc), { t: 9700, target: { t: 9700, label: 'cut' } });
  assert.deepEqual(snapEnd([r], r, 1, 9620, sc, { t0: 0, t1: 9650 }), { t: 9650, target: null });
});

test('railHit: a spurt on its Orgasm\'s start is grabbed, never the bar\'s edge', () => {
  const og = mod('orgasm', 10000, 18000), sp = moment('spurt', 10000);
  const L = railLayout(T({ shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), og, sp] }), { view: { start: 0, span: 20000 }, w: 1000 });
  const d = L.items.find((i) => i.kind === 'moment'), bar = L.items.find((i) => i.id === og.id), y = (d.y0 + d.y1) / 2;
  assert.ok(y >= bar.y0 && y <= bar.y1 && Math.abs(bar.x0 - d.x0) < 1, 'the diamond sits on the bar\'s start edge');
  assert.deepEqual(railHit(L, d.x0 + 1, y), { id: sp.id, part: 'body' });
});

test('nudgeMarks: the selected mark moves one frame, both edges; rapid presses are one undo step', () => {
  const app = appWith(M, { shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), mod('wiggle', 12000, 13000)] }, CMD.default);
  const id = 'modwiggle12000', m = () => app.doc.marks.find((x) => x.id === id), n0 = app.history.entries.length;
  assert.equal(CM.nudgeMarks(app, [id], 1), true);
  const a = [m().t0, m().t1];
  assert.ok(a[0] > 12000 && a[0] <= 12034 && a[1] - a[0] === 1000, a.join());
  CM.nudgeMarks(app, [id], 1);
  assert.equal(app.history.entries.length, n0 + 1, 'coalesced');
  CM.nudgeMarks(app, [id], -1); CM.nudgeMarks(app, [id], -1);
  assert.deepEqual([m().t0, m().t1], [12000, 13000]);
});

test('a run piece is a timeline selection: the pill names it, T never takes it, a click-made range goes when it is picked', () => {
  const app = appWith(M, { shots: shots([10000, 10000]) });
  ST.bindApp(app); SEL.bindSelection(app); SH.shown.app = app;
  app.tracking = { rangeSel: 'p1', polSel: null, runRanges: [piece], nameOf: () => '#4 TAPNext++' };
  const s = SEL.selectionSpan(app);
  assert.deepEqual([s.t0, s.t1, s.kind, s.label], [3000, 7000, 'run', 'Run #4 TAPNext++']);
  assert.notEqual(SEL.targetSpan(app)?.kind, 'run');
  app.doc.range = { t0: 0, t1: 10000 }; ST.byClick.add(app.doc.range);
  ST.tl.mark = 'x';
  ST.selectRun();
  assert.deepEqual([ST.tl.mark, app.doc.range], [null, null], 'picking a piece drops the marks and the range a click made');
  app.doc.range = { t0: 0, t1: 10000 };   // set with I / O: never in byClick
  SEL.clearSelection(app);
  assert.deepEqual([app.tracking.rangeSel, app.doc.range], ['', { t0: 0, t1: 10000 }], 'Esc drops the piece; his range stays');
});

test('rangeItems: the piece menu in the plan\'s order, keys on the rows commands back, the delete rows last', () => {
  const keys = { 'track.flipAtPlayhead': ['F'], 'track.splitRun': ['K'], 'track.renormHere': ['Shift+N'], 'tracking.bake': ['Shift+B'], 'lanes.delete': ['Delete'] };
  const run = { id: 'r1', n: 4, scenes: [{ start_ms: 0, end_ms: 40000 }], flips: [] };
  const tr = { app: { player: { timeMs: 0 }, commands: { keysFor: (id) => keys[id] ?? [] } }, scenes: [{ start_ms: 0, end_ms: 40000 }], ghosts: [], renormMarks: [],
    run: () => run, nameOf: () => '#4 TAPNext++', noOf: () => 4, splitPoint: () => ({ why: '' }), bakeState: () => ({ pieces: [] }),
    // what G's run-pickers.js reads for the Source / Measured against submenus
    shotSource: () => 'primary', shaftOffer: () => ({ ok: false, why: 'no shaft read' }), shotDerive: () => null, againstFixed: () => null };
  const r = { id: 'p1', run: 'r1', t0: 12000, t1: 31500 }, list = STRIP.rangeItems(tr, r, 20000);
  assert.deepEqual(list.map((i) => (i.section ? `§ ${i.section}` : i.separator ? '-' : i.label)), [
    '§ #4 TAPNext++ · 0:12.0 to 0:31.5', 'Open controls in the Inspector', 'Source', 'Measured against', 'Use a run here', '-',
    'Flip this shot', 'Flip this piece', '-', 'Split the run here', 'Re-normalize here', '-', 'Bake this piece', '-', 'Delete this piece', 'Delete run #4']);
  const by = (l) => list.find((i) => i.label === l);
  assert.deepEqual(['Flip this shot', 'Split the run here', 'Re-normalize here', 'Bake this piece', 'Delete this piece'].map((l) => by(l).shortcut), ['F', 'K', 'Shift+N', 'Shift+B', 'Delete']);
  assert.equal(by('Open controls in the Inspector').detail, 'Double-click');
  tr.renormMarks = [20000];
  assert.ok(STRIP.rangeItems(tr, r, 20000).some((i) => i.label === 'Remove the marker here' && !i.disabled), 'a marker on that frame: the row takes it off');
  tr.bakeState = () => ({ pieces: [{ run: 'r1', t0: 12000, t1: 20000, state: 'baked' }] });
  assert.ok(STRIP.rangeItems(tr, r, 20000).some((i) => i.label === 'Unbake this piece'));
});

test('rangeItems: Source lists the run\'s parts (the run object, not its id) and a pick sets that run\'s source; a pinned run is not deleted', () => {
  const ch = (v) => ({ v: [v, v, v] }), set = [];
  const run = { id: 'r1', n: 4, scenes: [{ start_ms: 0, end_ms: 40000 }], flips: [], channels: { sem_penis_proj: ch(0.5), sem_penis_x: ch(0.4), sem_penis_y: ch(0.6), sem_penis_n: ch(1) } };
  const tr = { app: { player: { timeMs: 0 }, commands: { keysFor: () => [] } }, scenes: [{ start_ms: 0, end_ms: 40000 }], ghosts: [], renormMarks: [],
    run: (id) => (id === 'r1' ? run : null), nameOf: () => '#4', noOf: () => 4, splitPoint: () => ({ why: '' }), bakeState: () => ({ pieces: [] }),
    shotSource: () => 'primary', shaftOffer: () => ({ ok: false, why: 'no shaft read' }), shotDerive: () => null, againstFixed: () => null,
    setSource: (c, id, how) => set.push([c, id, how]), ghost: () => ({ pinned: false }) };
  const r = { id: 'p1', run: 'r1', t0: 12000, t1: 31500 }, list = STRIP.rangeItems(tr, r, 20000);
  const src = list.find((i) => i.label === 'Source');
  assert.equal(src.disabled, false);
  const flat = (its) => its.flatMap((i) => [i, ...(i.items ? flat(i.items) : [])]);
  const part = flat(src.items).find((i) => i.run && /penis/i.test(i.label) && !i.disabled);
  assert.ok(part, `a part row: ${flat(src.items).map((i) => i.label).join(', ')}`);
  part.run();
  assert.equal(set.at(-1)[1], 'r1', 'the pick writes the run\'s own source (its id)');
  tr.ghost = () => ({ pinned: true });
  const del = STRIP.rangeItems(tr, r, 20000).find((i) => i.label === 'Delete run #4');
  assert.equal(del.disabled, true); assert.match(del.tip, /pinned/);
});

test('run strip: at a shared edge each piece keeps its own end handle (inside it), so the first piece\'s end still drags', () => {
  const a = { id: 'a', t0: 0, t1: 3333 }, b = { id: 'b', t0: 3333, t1: 10000 }, c = { id: 'c', t0: 12000, t1: 15000 }, L = [a, b, c];
  assert.equal(STRIP.meets(L, a, 1), true, "a's end meets b's start: inside a");
  assert.equal(STRIP.meets(L, b, 0), true, "b's start meets a's end: inside b");
  assert.equal(STRIP.meets(L, a, 0), false, 'a free start straddles its edge');
  assert.equal(STRIP.meets(L, b, 1), false, 'a gap after b: its end straddles');
  assert.equal(STRIP.meets(L, c, 0), false);
});
