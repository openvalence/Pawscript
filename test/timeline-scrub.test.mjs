// paw-5r5s, the owner: "when dragging ranges or regions or anything the timeline should always scrub; clicking on an action or really
// any region should take the playhead there" (and select its time range). The rule, in the drag helpers the rows route through
// (interact.js draftDrag / follower, row-drags.js loopDrag / clickItem): the playhead follows the edge dragged, or a body's start; release
// lands it once; Esc puts it back; a plain click goes to the item's start and makes a ranged item the I / O range.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dragPlan, markSpan, snapPlan } from '../src/features/timeline/action-rail.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { ownedFxFor, ownedBy } from '../src/features/timeline/owned-fx.js';
import { base, mod, moment, shots, appWith } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, IA, ST, RD;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, IA, ST, RD] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/interact.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/row-drags.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

/** A canvas stand-in: 1000 px wide at x 0; the view 0..20 s, so 50 px a second. */
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) };
const px = (ms, o = {}) => ({ clientX: ms / 20, ...o });
/** The player's moves, in order: ['drag', t, snap] (dragTo: decoded frames while paused), ['end'] (scrubEnd), ['seek', t]. */
function spy(app) {
  const log = [];
  app.player.dragTo = (t, o) => log.push(['drag', t, !!o?.snap]);
  app.player.scrubEnd = () => log.push(['end']);
  const seek = app.player.seek.bind(app.player);
  app.player.seek = (t, o) => { log.push(['seek', t]); return seek(t, o); };
  return log;
}
function knotApp() {
  const k = mod('knotting', 2000, 6000), app = appWith(M, { shots: shots([20000]), marks: [base('presenting', 0), k], fx: [ownedFxFor(k, () => 'k')] });
  app.setView({ start: 0, span: 20000 });
  return { app, k };
}

test('markSpan: a base runs to the next start when it has no end of its own; a moment has no end', () => {
  const marks = normMarks([base('presenting', 0), base('AN1', 4000, { t1: 9000 }), base('HA1', 10000), moment('tie', 15000)]);
  const id = (t0) => marks.find((m) => m.t0 === t0).id;
  assert.deepEqual([0, 4000, 10000, 15000].map((t) => markSpan(marks, 20000, id(t))),
    [{ t0: 0, t1: 4000 }, { t0: 4000, t1: 9000 }, { t0: 10000, t1: 20000 }, { t0: 15000, t1: undefined }]);
  assert.equal(markSpan(marks, 20000, 'nope'), null);
});

test("an action's drag scrubs: the edge dragged, or a body's start; release lands it once; Esc puts it back", () => {
  const { app, k } = knotApp(), log = spy(app), dur = app.doc.timeline.dur;
  const drag = (hit, part) => IA.draftDrag({ app, key: 'marks', el, e: px(hit.at ?? 6000), label: 'Move Knotting', plan: (t) => dragPlan(app.doc.timeline, hit, t, 40),
    at: (l) => markSpan(l, dur, k.id)?.[part], item: markSpan(app.doc.marks, dur, k.id) });
  const b = drag({ id: k.id, part: 'body', at: 3000 }, 't0');
  b.move(px(4000));
  assert.deepEqual(log.at(-1), ['drag', 3000, true], 'body: the playhead on its start (2 s + 1 s)');
  b.end(px(5000));
  assert.deepEqual(log.slice(-2), [['drag', 4000, true], ['end']], 'release: one landing');
  const r = drag({ id: k.id, part: 't1' }, 't1');
  r.move(px(9000));
  assert.deepEqual(log.at(-1), ['drag', 9000, true], 'end edge: the playhead on the edge');
  r.cancel();
  assert.deepEqual(log.slice(-2), [['end'], ['seek', 0]], 'Esc: the playhead back where it was');
});

test("a dragged edge does not snap to the playhead its own drag is moving (the playhead target stays at the press)", () => {
  // ActionsLane.down's drag on a 30 s clip, 1500 px (20 ms a px); the playhead parked at 25 s; stroking's start dragged right 1 px a move.
  // The mock player's seek really moves timeMs (the spy above does not), as the real one does.
  const app = appWith(M, { shots: shots([30000]), marks: [base('presenting', 0), base('stroking', 10000)] });
  app.setView({ start: 0, span: 30000 });
  app.player.seek(25000, { exact: true });
  const W = 1500, el = { clientWidth: W, getBoundingClientRect: () => ({ left: 0 }) }, dur = app.doc.timeline.dur;
  const id = app.doc.marks.find((m) => m.t0 === 10000).id, hit = { id, part: 't0' }, x0 = 500, at = 10000, lit = [];
  const plan = (t, ev) => { const r = snapPlan(app.doc.timeline, { ...hit, at }, t, 0, IA.rowSnap(app, W, ev, (x) => x.o.id === id)); lit.push(r.snap?.label); return r.marks; };
  const d = IA.draftDrag({ app, key: 'marks', el, e: { clientX: x0 }, label: 'Move', plan, at: (l) => markSpan(l, dur, id)?.t0 });
  for (let k = 1; k <= 40; k++) d.move({ clientX: x0 + k });
  assert.equal(lit.filter((x) => x === 'playhead').length, 0, 'the playhead guide never lights');
  d.end({ clientX: x0 + 40 });
  assert.equal(app.doc.marks.find((m) => m.id === id).t0, 10800, '40 px = 800 ms, not held back in SNAP_PX jumps');
  const sc = IA.rowSnap(app, W);   // released: the playhead target is the playhead again
  assert.equal(sc.targets.find((x) => x.label === 'playhead').t, app.player.timeMs);
});

test('Scenes row: every release of a tiled-loop drag ends its follower, the click that continues it included (else the press-time playhead stays the snap target)', () => {
  const src = readFileSync(new URL('../src/features/timeline/ScenesLane.svelte', import.meta.url), 'utf8');
  const up = src.slice(src.indexOf('function loopUp('), src.indexOf('function loopCancel('));
  const tileReleases = up.split(/\r?\n/).filter((l) => /if \(d\.tile\b/.test(l));
  assert.equal(tileReleases.length, 2, 'the continue offer and the tiled end');
  for (const l of tileReleases) assert.match(l, /d\.head\.end\(\)/, l.trim());
});

test('a click on an action goes to its start and selects its range; no scrub, no undo step', () => {
  const { app, k } = knotApp(), log = spy(app), dur = app.doc.timeline.dur, n0 = app.history.entries.length;
  const c = IA.draftDrag({ app, key: 'marks', el, e: px(3000), label: 'Move Knotting', plan: () => null, at: () => 0, item: markSpan(app.doc.marks, dur, k.id) });
  c.move(px(3020));   // 1 px: under the click threshold
  assert.equal(c.end(px(3020)), false, 'a click');
  assert.deepEqual([log, app.doc.range, app.history.entries.length], [[['seek', 2000]], { t0: 2000, t1: 6000 }, n0]);
});

test('a click on a moment (no end) seeks only and leaves the range alone; a ranged item past the end ranges to the end', () => {
  const app = appWith(M, { shots: shots([20000]) }), log = spy(app);
  app.doc.range = { t0: 100, t1: 200 };
  IA.clickItem(app, { t0: 15000 });
  assert.deepEqual([log, app.doc.range], [[['seek', 15000]], { t0: 100, t1: 200 }]);
  IA.clickItem(app, { t0: 18000, t1: 25000 });
  assert.deepEqual(app.doc.range, { t0: 18000, t1: 20000 });
});

test('a loop (loopDrag) scrubs the same way: edge, body start; a click goes to it and leaves the range (Ctrl+L tiles to it)', () => {
  const app = appWith(M, { shots: shots([20000]), loops: [{ id: 'L', t0: 2000, t1: 4000 }] });
  app.setView({ start: 0, span: 20000 });
  const log = spy(app), sh = { shiftKey: true };   // Shift: frames only, no snap targets
  const d = RD.loopDrag(app, el, px(3000), app.doc.loops[0], 'body');
  d.move(px(5000, sh));
  assert.deepEqual(log.at(-1), ['drag', ST.tl.draft.loops[0].t0, true], 'body: its start');
  assert.ok(Math.abs(ST.tl.draft.loops[0].t0 - 4000) <= 34);
  assert.equal(d.end(px(5000, sh)), true);
  assert.deepEqual(log.at(-1), ['end']);
  const e = RD.loopDrag(app, el, px(app.doc.loops[0].t1), app.doc.loops[0], 't1');
  e.move(px(9000, sh));
  assert.deepEqual(log.at(-1), ['drag', ST.tl.draft.loops[0].t1, true], 'edge: the edge');
  e.cancel();
  assert.deepEqual(log.at(-1)[0], 'seek', 'Esc: back');
  log.length = 0;
  app.doc.range = { t0: 1000, t1: 15000 };
  const L = app.doc.loops[0], c = RD.loopDrag(app, el, px(5000), L, 'body');
  assert.equal(c.end(px(5000)), false);
  assert.deepEqual([log, app.doc.range], [[['seek', L.t0]], { t0: 1000, t1: 15000 }]);
});

test("the selected action's own effect is found for the stroke lane's handles (ownedBy)", () => {
  const { app, k } = knotApp();
  assert.equal(ownedBy(app.doc.fx, k.id)?.kind, 'knotting');
  assert.equal(ownedBy(app.doc.fx, null), null);
  assert.equal(ownedBy(app.doc.fx, 'other'), null);
});

// the owner: a drag on a row's empty space opens that row's add menu for the span (interact.js regionDrag); a click is the row's own
test('a drag on empty space paints the span (snapped, scrubbing) and its picks span it; a click is no span; Esc adds nothing', () => {
  const app = appWith(M, { shots: shots([20000]) }), log = spy(app), runs = [];
  app.setView({ start: 0, span: 20000 });
  app.commands = { run: (id, a) => runs.push([id, a]) };
  const frames = (ev) => ({ targets: ev.shiftKey ? [] : [{ t: 6000, label: 'cut' }], tol: 200, frameMs: 40 });
  const c = IA.regionDrag({ app, lane: 'actions', el, e: px(3000), snap: frames, items: () => { throw new Error('no menu for a click'); } });
  c.move(px(3020));
  assert.equal(c.end(), false, 'a click: the row does what it does');
  assert.equal(ST.tl.region, null);
  const d = IA.regionDrag({ app, lane: 'actions', el, e: px(3010), snap: frames, items: () => [] });
  d.move(px(5900));
  assert.deepEqual(ST.tl.region, { lane: 'actions', t0: 3000, t1: 6000 }, 'its ends on frames, the far one snapped to the cut');
  assert.deepEqual([log.at(-1), ST.tl.snap?.label], [['drag', 6000, true], 'cut'], 'the playhead on the edge dragged');
  d.move(px(1000, { shiftKey: true }));
  assert.deepEqual(ST.tl.region, { lane: 'actions', t0: 1000, t1: 3000 }, 'back past the press: the span flips; Shift: no targets');
  d.cancel();
  assert.deepEqual([ST.tl.region, log.at(-1)[0]], [null, 'seek'], 'Esc: no span, the playhead back');
  const tree = [{ label: 'Action', items: [{ label: 'Anal', pick: { type: 'base', tag: 'AN1' } }, { label: 'New tag…', pick: { type: 'newTag', as: 'base' } }] },
    { label: 'Moment', items: [{ label: 'Spurt', pick: { type: 'moment', tag: 'spurt' } }] }];
  const items = IA.spanPicks(app, tree, 2000, 5000);
  assert.deepEqual(items.filter((i) => i.search !== 'only').map((i) => [i.label, i.items.map((x) => x.label)]), [['Action', ['Anal']]], 'only what can span it');
  items[0].items[0].run();
  assert.deepEqual(runs, [['timeline.add.pick', { pick: { type: 'base', tag: 'AN1', t1: 5000 }, t: 2000 }]]);
});

test('typed after the drag: every moment is found, an Untie at the span\'s end, the others at its start; the menu itself is no longer for them', async () => {
  const { addEntries } = await server.ssrLoadModule('/src/features/timeline/add-menu.js');
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const app = appWith(M, { shots: shots([20000]) }), runs = [];
  app.commands = { run: (id, a) => runs.push([id, a]) };
  const items = IA.spanPicks(app, addEntries().filter((it) => ['Action', 'Secondary action', 'Modifier', 'Moment'].includes(it.label)), 2000, 5000);
  assert.deepEqual(items.filter((i) => i.search !== 'only').map((i) => i.label), ['Action', 'Secondary action', 'Modifier']);
  for (const [tag, t] of [['tie', 2000], ['untie', 5000], ['spurt', 2000], ['throb', 2000], ['wink', 2000]]) {
    const row = searchItems(items, tag).find((x) => x.pick.type === 'moment' && x.pick.tag === tag);
    assert.ok(row, tag);
    assert.equal(row.detail, `Moment, at the ${t === 5000 ? 'end' : 'start'}`);
    row.run();
    assert.deepEqual(runs.at(-1), ['timeline.add.pick', { pick: { type: 'moment', tag }, t }]);
  }
  const lane = readFileSync(new URL('../src/features/timeline/ActionsLane.svelte', import.meta.url), 'utf8');
  assert.match(lane, /'Modifier', 'Moment'\]\.includes\(it\.label\)/, 'the drag\'s menu has them');
});

test('paw-ri1op: a modifier\'s edges snap to the turns of a tracked shot that is not baked; Shift does not', () => {
  const { app } = knotApp(), live = [[0, 10], [2430, 90], [4170, 10], [6090, 90], [8000, 10]].map(([at, pos]) => ({ at, pos }));
  app.player.seek(15000);
  app.liveOf = () => ({ script: live, spans: [{ t0: 0, t1: 8000, kind: 'run', id: 'r' }] });
  assert.equal(app.doc.axes.stroke.length, 0, 'nothing baked');
  const at = (ms, sc) => sc.targets.find((x) => Math.abs(x.t - ms) <= sc.tol)?.t;
  assert.equal(at(4130, IA.modSnap(app, 1000, px(4130))), 4170);
  assert.equal(at(4130, IA.modSnap(app, 1000, px(4130, { shiftKey: true }))), undefined);
  for (const f of ['ActionsLane', 'FxLane']) assert.match(readFileSync(new URL(`../src/features/timeline/${f}.svelte`, import.meta.url), 'utf8'), /modSnap\b.*\(app, /, f);
});
