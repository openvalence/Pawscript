// Task 3.4: the Actions row (action-rail.js): one row collapsed, a lane per kind expanded, hit-testing, x never rounded.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { RAIL, railDepth, railLayout, railLanes, railHit, railHeight, dragPlan, snapPlan, railText, railTarget, markSpan, amountCurve } from '../src/features/timeline/action-rail.js';
import { normMarks, baseSpans } from '../src/features/timeline/marks.js';
import { NAMED, kindOfTag } from '../src/features/timeline/families.js';
import { FX_KINDS } from '../src/lib/fx.js';
import { frameStep } from '../src/lib/lane.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { ownedFxFor, ownedBy, knotMoment } from '../src/features/timeline/owned-fx.js';
import { T, base, second, mod, moment, shots, appWith } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, IA, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, IA, ST] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/interact.js', '/src/features/timeline/state.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const view = { start: 0, span: 20000 }, w = 1000;
const AN1 = (t0, x = {}) => base('AN1', t0, { path: pathOfAct('AN1'), ...x });
const t = () => T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(4000, { t1: 9000 }), AN1(10000),
  second('HA1', 12000, 14000, 'blend', { path: pathOfAct('HA1') }), mod('wiggle', 5000, 6000), moment('tie', 15000)]) });
const of = (L, kind) => L.items.filter((i) => i.kind === kind);

test('collapsed: one row, insets inside the base, the reposition hatched, the split double-edged; railHit edge first', () => {
  const L = railLayout(t(), { view, w, expanded: false, hidden: new Set() });
  assert.equal(L.lanes.length, 1);
  assert.deepEqual(of(L, 'reposition').map((i) => [i.x0, i.x1, i.style]), [[450, 500, 'hatch']]);
  assert.deepEqual(of(L, 'base').map((i) => i.split), [false, false, true]);
  assert.deepEqual([of(L, 'second')[0].y0, of(L, 'second')[0].badge, of(L, 'mod')[0].style, of(L, 'moment')[0].style], [RAIL.BAND, 'Blend', 'stripes', 'diamond']);
  assert.equal(of(L, 'tied')[0].style, 'stripes', 'the derived tied span: stripes too');
  assert.deepEqual(railHit(L, 201, 22), { id: 'baseAN14000', part: 't0' });
  assert.deepEqual(railHit(L, 449, 22), { id: 'baseAN14000', part: 't1' }, 'its own end');
  assert.deepEqual(railHit(L, 520, 22), { id: 'baseAN110000', part: 'body' });
  assert.deepEqual(railHit(L, 751, 22), { id: 'momenttie15000', part: 'body' });
  assert.deepEqual(railHit(L, 270, 22), { id: 'modwiggle5000', part: 'body' }, 'an inset over its base');
});

test('expanded: a lane per kind; a hidden kind is a stub with its count', () => {
  const L = railLayout(t(), { view, w, expanded: true, hidden: new Set(['modifiers']) });
  assert.deepEqual(L.lanes.map((l) => [l.kind, l.h, l.stub?.count ?? null]), [['base', 44, null], ['secondary', 30, null], ['modifiers', 16, 1], ['moments', 30, null]]);
  assert.equal(of(L, 'mod').length + of(L, 'tied').length, 0);
  assert.equal(of(L, 'second')[0].y0, 44 + 3);
  assert.deepEqual([of(L, 'second')[0].style, of(L, 'second')[0].badge], ['solid', 'Blend'], 'expanded: a secondary is a base-style segment, badge kept');
  const mo = of(L, 'moment')[0], lane = L.lanes[3];
  assert.ok(mo.labelY === (mo.y0 + mo.y1) / 2 && mo.y0 > lane.y && mo.y1 <= lane.y + lane.h, 'the moment label beside its diamond, inside the lane');
  assert.equal(railHit(L, 751, (mo.y0 + mo.y1) / 2)?.id, 'momenttie15000');
  const C = railLayout(t(), { view, w, expanded: false, hidden: new Set() });
  assert.deepEqual([of(C, 'second')[0].style, of(C, 'moment')[0].labelY], ['inset', undefined], 'collapsed keeps the inset, no moment label');
});

test('expanded row height: a hidden base is a 16 px stub too, so the row shrinks by 28 px (lane.js extra)', () => {
  assert.equal(railHeight(false, new Set(['base'])), RAIL.ROW_H);
  assert.equal(railHeight(true, new Set()), 44 + 3 * 30);
  assert.equal(railHeight(true, new Set(['base'])), 16 + 3 * 30);
  const L = railLayout(t(), { view, w, expanded: true, hidden: new Set(['base', 'moments']) });
  assert.equal(L.lanes.at(-1).y + L.lanes.at(-1).h, railHeight(true, new Set(['base', 'moments'])));
});

// ---- paw-bmlb6.3: overlapping modifiers ----
const six = (z = {}) => { const marks = normMarks([base('presenting', 0), ...['humanize', 'smooth', 'tremolo', 'slap', 'offset', 'double'].map((k, i) => mod(k, k === 'humanize' ? 0 : i * 500, k === 'humanize' ? 20000 : 12000))]);
  return T({ shots: shots([20000]), marks, fx: marks.filter((m) => m.kind === 'mod').map((m) => ({ id: `e${m.tag}`, kind: m.tag, t0: m.t0, t1: m.t1, on: m.id, params: {}, ...(z[m.tag] != null && { z: z[m.tag] }) })) }); };
const lay = (t, o = {}) => railLayout(t, { view: { start: 0, span: 20000 }, w: 1000, ...o });
const rows = (l) => l.items.filter((i) => i.kind === 'mod').sort((a, b) => a.y0 - b.y0).map((i) => i.label);

test('collapsed: at most three stacked modifiers in play order, the rest under a +N; the base keeps its name strip', () => {
  const t = six(), l = lay(t);
  assert.deepEqual(rows(l), ['Humanize', 'Smooth', 'Tremolo']);
  assert.equal(l.more.length, 1);
  assert.deepEqual([l.more[0].ids.length, l.buried.length], [3, 3]);
  for (const i of l.items.filter((x) => x.kind === 'mod')) assert.ok(i.y0 >= RAIL.BAND && i.y1 <= RAIL.ROW_H - 4, `${i.label} is in the band under the name, a whole-video one too`);
  const ys = l.items.filter((x) => x.kind === 'mod').map((i) => [i.y0, i.y1]).sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < ys.length; k++) assert.ok(ys[k][0] > ys[k - 1][1], 'no two touch');
  assert.deepEqual(rows(lay(six({ double: -1 }))), ['Double strokes', 'Humanize', 'Smooth'], 'z orders them, before the start');
});

test('collapsed: what a low row has no room for is folded, never cut; a diamond sits on the bar it belongs to', () => {
  const marks = normMarks([base('presenting', 0), moment('tie', 4000), moment('untie', 16000), mod('orgasm', 6000, 12000), moment('spurt', 7000)]);
  const L = (room) => railLayout(T({ shots: shots([20000]), marks }), { view, w, expanded: false, hidden: new Set(), room }), mid = (i) => (i.y0 + i.y1) / 2;
  for (const room of [RAIL.ROW_H, 45, 34, 24, 16]) {
    const l = L(room), bars = l.items.filter((i) => i.kind === 'tied' || i.kind === 'mod');
    for (const i of [...bars, ...of(l, 'base')]) assert.ok(i.y1 <= room, `${room} px: ${i.label} is whole`);
    for (const i of bars) assert.ok(i.y1 - i.y0 >= RAIL.MIN_ROW - 1, `${room} px: ${i.label} is high enough to read`);
    assert.equal(bars.length + l.buried.length, 2, `${room} px: each is drawn or folded`);
    assert.equal(l.more.reduce((n, m) => n + m.ids.length, 0), l.buried.length, 'and counted');
    for (const d of of(l, 'moment')) { const bar = bars.find((b) => (d.label === 'Spurt' ? b.kind === 'mod' : b.kind === 'tied')); if (bar) assert.equal(mid(d), mid(bar), `${room} px: ${d.label} on its bar`); }
  }
  assert.deepEqual([RAIL.ROW_H, 45, 34, 24].map((room) => L(room).buried.length), [0, 0, 1, 2]);
});

test('collapsed: a selected modifier is never under the +N', () => {
  const t = six(), id = t.marks.find((m) => m.tag === 'double').id, l = lay(t, { selected: id });
  assert.ok(rows(l).includes('Double strokes'));
  assert.ok(l.more[0].ids.length === 3 && !l.more[0].ids.includes(id));
});

test('expanded: one lane per overlap, none hidden, the lane as high as the deepest overlap anywhere', () => {
  const t = six(), l = lay(t, { expanded: true });
  assert.equal(railDepth(t), 6);
  assert.deepEqual([rows(l).length, l.more.length], [6, 0]);
  assert.ok(railHeight(true, new Set(), 6) > railHeight(true, new Set(), 1));
  assert.equal(railHeight(false, new Set(), 6), RAIL.ROW_H, 'collapsed: the row never grows');
});

test('x is never rounded', () => {
  const L = railLayout(T({ shots: shots([3000]), marks: normMarks([base('presenting', 0), AN1(1001)]) }), { view: { start: 0, span: 3000 }, w: 1000, expanded: false, hidden: new Set() });
  assert.equal(L.items.find((i) => i.id === 'baseAN11001').x0, 1001 / 3);
});

// ---- Task 4.5: drags ----
const spans = (marks) => baseSpans(marks, 20000).map((x) => [x.t0, x.t1]);

test('dragPlan: dragging a base marker moves the one boundary between its neighbors', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(4000), base('idle', 9000)]) });
  assert.deepEqual(spans(dragPlan(tt, { id: 'baseAN14000', part: 't0' }, 6000, 40)), [[0, 6000], [6000, 9000], [9000, 20000]]);
  assert.deepEqual(spans(dragPlan(tt, { id: 'baseAN14000', part: 't0' }, 9500, 40)), [[0, 8720], [8720, 9000], [9000, 20000]], 'it keeps 250 ms before the next one, as a shot does (the frame before 8750)');
  assert.deepEqual(spans(dragPlan(tt, { id: 'baseAN14000', part: 't0' }, -300, 40)), [[0, 280], [280, 9000], [9000, 20000]], 'and the previous one keeps as much');
  assert.deepEqual(spans(dragPlan(tt, { id: 'baseAN14000', part: 't0' }, 6013, 40)), [[0, 6000], [6000, 9000], [9000, 20000]], 'on the frame grid');
  assert.equal(dragPlan(tt, { id: 'baseAN14000', part: 't0' }, 4010, 40), null, 'back on its own frame: nothing to commit');
  assert.deepEqual(spans(dragPlan(tt, { id: 'baseAN14000', part: 'body', at: 5000 }, 7000, 40)), [[0, 6000], [6000, 9000], [9000, 20000]], 'a body without its own end: its start moves');
});

test('paw-efgsx: no drag squeezes an action or its neighbor under 250 ms, by body or by edge; a shorter one keeps its length; nothing jumps', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(4000), base('idle', 9000)]) });
  const go = (t, id, part, to, at) => { const r = dragPlan(t, { id, part, at }, to, 40); return r && spans(r); };
  assert.deepEqual(go(tt, 'baseAN14000', 'body', 19000, 5000), [[0, 8720], [8720, 9000], [9000, 20000]], 'its body right, into the next one');
  assert.deepEqual(go(tt, 'baseAN14000', 'body', -9000, 5000), [[0, 280], [280, 9000], [9000, 20000]], 'its body left, over the one before');
  assert.deepEqual(go(tt, 'baseAN14000', 't1', 0), [[0, 4000], [4000, 4280], [9000, 20000]], 'its end');
  assert.deepEqual(go(tt, 'baseidle9000', 't0', 0), [[0, 4000], [4000, 4280], [4280, 20000]], "the next one's start");
  assert.deepEqual(go(tt, 'baseidle9000', 'body', 99999, 9500), [[0, 4000], [4000, 19720], [19720, 20000]], 'the last one, to the end of the video');
  // one with its own end and a gap after it: it stops at the next start, whole
  const gap = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), { ...AN1(4000), t1: 6000 }, base('idle', 9000)]) });
  assert.deepEqual(go(gap, 'baseAN14000', 'body', 19000, 5000), [[0, 7000], [7000, 9000], [9000, 20000]]);
  // already shorter: never shorter still, and a drag back and forth starts from where it is
  const tiny = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(4000), base('idle', 4080)]) });
  for (const [id, part, to] of [['baseAN14000', 'body', 9000], ['baseAN14000', 't0', 9000], ['baseAN14000', 't1', 0], ['baseidle4080', 't0', 0], ['baseidle4080', 'body', 0]]) assert.equal(go(tiny, id, part, to, 4000), null, `${id} ${part}`);
  assert.deepEqual(go(tiny, 'baseidle4080', 't0', 4200), [[0, 4000], [4000, 4200], [4200, 20000]], 'longer is fine');
  // a second action's edges too; a modifier may be a frame long (a wink is)
  const sec = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), second('HA1', 12000, 14000, 'blend', { path: pathOfAct('HA1') })]) });
  assert.equal(dragPlan(sec, { id: 'secondHA112000', part: 't1' }, 0, 40).find((m) => m.kind === 'second').t1, 12280);
  assert.equal(dragPlan(sec, { id: 'secondHA112000', part: 't0' }, 19000, 40).find((m) => m.kind === 'second').t0, 13720);
});

test('dragPlan: a secondary / modifier edge resizes inside [0, dur], at least a frame; a body and a moment move whole', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), second('HA1', 12000, 14000, 'blend', { path: pathOfAct('HA1') }), mod('wiggle', 5000, 6000), moment('tie', 15000)]) });
  const at = (r, id) => { const m = r.find((x) => x.id === id); return [m.t0, m.t1]; };
  assert.deepEqual(at(dragPlan(tt, { id: 'modwiggle5000', part: 't1' }, 7020, 40), 'modwiggle5000'), [5000, 7000]);
  assert.deepEqual(at(dragPlan(tt, { id: 'modwiggle5000', part: 't1' }, 1000, 40), 'modwiggle5000'), [5000, 5040], 'at least a frame');
  assert.deepEqual(at(dragPlan(tt, { id: 'second' + 'HA112000', part: 't0' }, -500, 40), 'secondHA112000'), [0, 14000], 'not before 0');
  assert.deepEqual(at(dragPlan(tt, { id: 'secondHA112000', part: 't1' }, 25000, 40), 'secondHA112000'), [12000, 20000], 'not past the end');
  assert.deepEqual(at(dragPlan(tt, { id: 'modwiggle5000', part: 'body', at: 5500 }, 8510, 40), 'modwiggle5000'), [8000, 9000], 'a body moves on frames');
  assert.deepEqual(at(dragPlan(tt, { id: 'modwiggle5000', part: 'body', at: 5500 }, 30000, 40), 'modwiggle5000'), [19000, 20000], 'and stays inside');
  assert.deepEqual(dragPlan(tt, { id: 'momenttie15000', part: 'body', at: 15000 }, 16000, 40).find((x) => x.kind === 'moment').t0, 16000);
  assert.equal(dragPlan(tt, { id: 'nope', part: 'body', at: 0 }, 100, 40), null);
});

/** A canvas stand-in: 1000 px wide at x 0; the view 0..20 s, so 50 px a second. */
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) };
const px = (ms) => ({ clientX: ms / 20 });
function knotApp() {
  const k = mod('knotting', 2000, 6000), app = appWith(M, { shots: shots([20000]), marks: [base('presenting', 0), k], fx: [ownedFxFor(k, () => 'k')] });
  app.setView({ start: 0, span: 20000 });
  return { app, k };
}
const plan = (app, hit) => (t) => dragPlan(app.doc.timeline, hit, t, 40);

test('a drag of a mark that owns an effect moves the effect with it: one undo step "Move <label>"', () => {
  const { app, k } = knotApp(), n0 = app.history.entries.length, fx0 = app.doc.fx;
  const d = IA.draftDrag({ app, key: 'marks', el, e: px(3000), label: 'Move Knotting', plan: plan(app, { id: k.id, part: 'body', at: 3000 }) });
  d.move(px(4000)); d.move(px(5000));
  assert.deepEqual(app.doc.marks.find((m) => m.id === k.id).t0, 2000, 'during the drag only the draft changes');
  assert.equal(ST.tl.draft.marks.find((m) => m.id === k.id).t0, 4000, 'the draft shows it');
  d.end(px(5000));
  assert.equal('marks' in ST.tl.draft, false, 'end() drops the draft');
  assert.deepEqual([app.doc.marks.find((m) => m.id === k.id).t0, app.doc.fx[0].t0, app.doc.fx[0].t1], [4000, 4000, 8000]);
  assert.equal(app.history.entries.length, n0 + 1);
  assert.equal(app.undo().label, 'Move Knotting');
  assert.deepEqual([app.doc.marks.find((m) => m.id === k.id).t0, app.doc.fx], [2000, fx0], 'one undo puts the mark and its effect back');
});

test('a plain click writes no draft and no undo step; Esc (cancel) leaves the doc as it was', () => {
  const { app, k } = knotApp(), n0 = app.history.entries.length, marks0 = app.doc.marks;
  const c = IA.draftDrag({ app, key: 'marks', el, e: px(3000), label: 'Move Knotting', plan: plan(app, { id: k.id, part: 'body', at: 3000 }) });
  c.move({ clientX: 152 });   // 2 px: under the click threshold
  assert.equal(c.end({ clientX: 152 }), false, 'a click');
  const d = IA.draftDrag({ app, key: 'marks', el, e: px(3000), label: 'Move Knotting', plan: plan(app, { id: k.id, part: 't1' }) });
  d.move(px(9000));
  assert.ok(ST.tl.draft.marks);
  d.cancel();
  assert.equal('marks' in ST.tl.draft, false, 'cancel() drops the draft');
  assert.deepEqual([app.doc.marks, app.history.entries.length], [marks0, n0]);
});

test('snapPlan: an action mark snaps as the other rows: a cut, another mark, the playhead; within SNAP_PX only; Shift: frames', () => {
  // a cut at 8000, an Orgasm 0..6000, the playhead at 16000; 1000 px over 0..20 s: SNAP_PX 7 = 140 ms
  const app = appWith(M, { shots: shots([8000, 12000]), marks: normMarks([base('presenting', 0), AN1(4000), mod('wiggle', 12000, 13000), mod('orgasm', 0, 6000)]) });
  app.setView({ start: 0, span: 20000 });
  app.player.seek(16000);
  const W = 'modwiggle12000', A = 'baseAN14000', one = (r, id) => r.marks.find((m) => m.id === id);
  const sc = (id, e = {}) => IA.rowSnap(app, 1000, e, (x) => x.o.id === id), go = (hit, t, e) => snapPlan(app.doc.timeline, hit, t, 40, sc(hit.id, e));
  assert.equal(Math.round(app.player.timeMs), 16000, 'the playhead');
  assert.ok(!sc(W).targets.some((x) => x.o?.id === W), "the dragged mark's own edges are no targets");
  let r = go({ id: W, part: 't0' }, 8100);
  assert.deepEqual([one(r, W).t0, r.snap?.label], [8000, 'cut'], 'an edge onto a cut 100 ms off');
  r = go({ id: W, part: 't0' }, 8200);
  assert.deepEqual([one(r, W).t0, r.snap], [8200, null], '200 ms off: past the tolerance, on frames');
  r = go({ id: W, part: 'body', at: 12500 }, 16570);
  assert.deepEqual([one(r, W).t0, one(r, W).t1, r.snap?.label], [16000, 17000, 'playhead'], 'a body: its nearer edge onto the playhead');
  r = go({ id: W, part: 'body', at: 12500 }, 15570);
  assert.deepEqual([one(r, W).t0, one(r, W).t1, r.snap?.label], [15000, 16000, 'playhead'], 'its end edge too');
  r = go({ id: A, part: 't0' }, 12090);
  assert.deepEqual([one(r, A).t0, r.snap?.label], [12000, 'action'], "a base boundary onto another mark's edge");
  r = go({ id: A, part: 't0' }, 6060);
  assert.deepEqual([one(r, A).t0, r.snap?.label], [6000, 'action'], 'onto a modifier edge (the Orgasm)');
  r = go({ id: A, part: 't0' }, 60);
  assert.deepEqual([one(r, A).t0, r.snap], [280, null], 'a clamp keeps its neighbor 250 ms long: no snap line there');
  r = go({ id: W, part: 't0' }, 8100, { shiftKey: true });
  assert.deepEqual([one(r, W).t0, r.snap], [8080, null], 'Shift: no targets, still on frames');
});

test('every base has an end handle: its t1 inside a shared boundary, the next start past it; a drag of it leaves a gap or joins again', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(4000), base('idle', 9000)]) });
  const L = railLayout(tt, { view, w }), y = RAIL.ROW_H / 2;   // 50 px a second: the AN1 / idle boundary at x 450
  assert.deepEqual(railHit(L, 448, y), { id: 'baseAN14000', part: 't1' }, 'just inside AN1: its end');
  assert.deepEqual(railHit(L, 451, y), { id: 'baseidle9000', part: 't0' }, 'from the boundary on: the next start');
  assert.deepEqual(railHit(L, 998, y), { id: 'baseidle9000', part: 't1' }, 'the last base too, at the end of the video');
  const one = (r, id) => r.find((m) => m.id === id);
  let r = dragPlan(tt, { id: 'baseAN14000', part: 't1' }, 7010, 40);
  assert.deepEqual([one(r, 'baseAN14000').t1, spans(r)], [7000, [[0, 4000], [4000, 7000], [9000, 20000]]], 'short of the next start: it ends there, a gap');
  const tg = T({ ...tt, marks: r });
  const sc = { targets: [{ t: 9000, label: 'action' }], tol: 140 };
  const j = snapPlan(tg, { id: 'baseAN14000', part: 't1' }, 8920, 40, sc);
  assert.deepEqual([one(j.marks, 'baseAN14000').t1, spans(j.marks), j.snap?.label], [undefined, [[0, 4000], [4000, 9000], [9000, 20000]], 'action'], 'snapped onto the next start: joined again, the guide up');
  assert.equal(dragPlan(tt, { id: 'baseAN14000', part: 't1' }, 9990, 40), null, 'never past the next start');
  const e = railLayout(tg, { view, w }).items.find((i) => i.id === 'baseAN14000');
  assert.deepEqual([e.ownEnd, e.joined, railHit(railLayout(tg, { view, w }), 352, y)], [true, false, { id: 'baseAN14000', part: 't1' }], 'its own end: grabbed from either side');
});

test('overlapping insets stack in rows of their band (no box over another); a lone one keeps the band; the rows hold while panning', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), second('spreading', 3000, 9000), second('sniffing', 4000, 8000), mod('wiggle', 5000, 7000), mod('knotting', 12000, 14000)]) });
  const boxes = (L) => L.items.filter((i) => ['second', 'mod', 'tied'].includes(i.kind));
  const apart = (a, b) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
  for (const expanded of [false, true]) {
    const B = boxes(railLayout(tt, { view, w, expanded }));
    for (const a of B) for (const b of B) if (a !== b) assert.ok(apart(a, b), `${expanded ? 'expanded' : 'collapsed'}: ${a.id} and ${b.id} do not overlap`);
  }
  const c = boxes(railLayout(tt, { view, w })), k = c.find((i) => i.id === 'modknotting12000');
  assert.deepEqual([k.y0, k.y1], [RAIL.BAND, RAIL.ROW_H - 4], 'collapsed: the lone modifier keeps the whole inset band');
  assert.equal(new Set(c.filter((i) => i.x0 < 500).map((i) => i.y0)).size, 3, 'collapsed: three overlapping insets, three rows');
  const e = railLayout(tt, { view, w, expanded: true }).items, wig = e.find((i) => i.id === 'modwiggle5000'), lane = railLanes(tt, true, new Set())[2];
  assert.deepEqual([wig.y1 - wig.y0], [lane.h - 6], 'expanded: the wiggle is alone in the modifiers lane, its full height');
  const panned = railLayout(tt, { view: { start: 4500, span: 2000 }, w }).items.find((i) => i.id === 'modwiggle5000');
  assert.deepEqual([panned.y0, panned.y1], [c.find((i) => i.id === 'modwiggle5000').y0, c.find((i) => i.id === 'modwiggle5000').y1], 'its row does not change when the others pan out of view');
});

test('color: a block label carries its family color (railText: toward the brightest text), so the action reads as colored', () => {
  assert.equal(railText('#6E84F0', '#ECEFF4'), 'rgb(167, 180, 242)', 'presenting blue, not the plain gray text');
  assert.equal(railText('rgb(1, 2, 3)', '#ECEFF4'), '#ECEFF4', 'a non-hex token: the plain text');
});

test('a snapped action drag sets tl.snap (the guide and its label) and end / cancel clear it', () => {
  const app = appWith(M, { shots: shots([8000, 12000]), marks: normMarks([base('presenting', 0), mod('wiggle', 12000, 13000)]) });
  app.setView({ start: 0, span: 20000 });
  const hit = { id: 'modwiggle12000', part: 't0' };
  const plan = (t, ev) => { const r = snapPlan(app.doc.timeline, hit, t, 40, IA.rowSnap(app, 1000, ev, (x) => x.o.id === hit.id)); ST.tl.snap = r.snap && { t: r.snap.t, label: r.snap.label }; return r.marks; };
  const d = IA.draftDrag({ app, key: 'marks', el, e: px(12000), label: 'Move Wiggle', plan });
  d.move(px(8100));
  assert.deepEqual(ST.tl.snap, { t: 8000, label: 'cut' });
  d.end(px(8100));
  assert.deepEqual([ST.tl.snap, app.doc.marks.find((m) => m.id === hit.id).t0], [null, 8000]);
  const c = IA.draftDrag({ app, key: 'marks', el, e: px(8000), label: 'Move Wiggle', plan });
  c.move(px(100)); c.cancel();
  assert.equal(ST.tl.snap, null);
});

test('at 30 fps every clamp limit is a real frame start (integer ms), never a neighbor ± 33.333…', () => {
  const fps30 = 1000 / 30, int = (v) => assert.ok(Number.isInteger(v), `${v} is integer ms`);
  assert.deepEqual([frameStep(0, fps30, 1), frameStep(3000, fps30, -1), frameStep(5000, fps30, 1), frameStep(33, fps30, -1)], [33, 2967, 5033, 0]);
  const tt = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), AN1(1000), base('idle', 3000), mod('wiggle', 5000, 6000), second('HA1', 12000, 14000, 'blend', { path: pathOfAct('HA1') })]) });
  const one = (r, id) => r.find((m) => m.id === id);
  const lo = one(dragPlan(tt, { id: 'baseAN11000', part: 't0' }, -500, fps30), 'baseAN11000').t0, hi = one(dragPlan(tt, { id: 'baseAN11000', part: 't0' }, 99999, fps30), 'baseAN11000').t0;
  const m1 = one(dragPlan(tt, { id: 'modwiggle5000', part: 't1' }, 100, fps30), 'modwiggle5000').t1, m0 = one(dragPlan(tt, { id: 'modwiggle5000', part: 't0' }, 9000, fps30), 'modwiggle5000').t0;
  const body = one(dragPlan(tt, { id: 'baseAN11000', part: 'body', at: 1000 }, 99999, fps30), 'baseAN11000').t0;
  assert.deepEqual([lo, hi, m1, m0, body], [267, 2733, 5033, 5967, 2733]);
  [lo, hi, m1, m0, body].forEach(int);
});

test('Task 4.7 fix: the press order (railTarget): own diamond, then a mark', () => {
  const T1 = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), moment('spurt', 15000)]) });
  const sp = T1.marks.find((m) => m.kind === 'moment').id;
  const L = railLayout(T1, { view, w, selected: sp }), it = L.items.find((i) => i.id === sp), cy = (it.y0 + it.y1) / 2;
  const o = { selected: sp };
  assert.deepEqual(railTarget(L, 750, cy, o), { kind: 'mark', hit: { id: sp, part: 'body' } }, "the selected spurt's diamond");
  assert.deepEqual(railTarget(L, 501, cy, o), { kind: 'mark', hit: { id: L.items[0].id, part: 'body' } }, 'elsewhere: the base under it');
});

test('the owner: "tie and untie can\'t be moved, they have no handle": a Tied band\'s ends grab its Tie and Untie, never the base under it', () => {
  const tt = T({ shots: shots([20000]), marks: normMarks([base('stroking', 0), moment('tie', 5000), moment('untie', 12000)]) });
  for (const expanded of [false, true]) {
    const L = railLayout(tt, { view, w, expanded }), band = of(L, 'tied')[0], y = band.y0 + 1;   // the band's top: clear of the diamonds
    assert.deepEqual(railHit(L, band.x0 + 4, y), { id: 'momenttie5000', part: 'body' }, `${expanded}: its start edge is the Tie`);
    assert.deepEqual(railHit(L, band.x1 - 4, y), { id: 'momentuntie12000', part: 'body' }, `${expanded}: its end edge is the Untie`);
    // the drag plan of either: the moment moves whole, on a frame (30 fps), its knot following (owned-fx.js spanOf)
    const r = snapPlan(tt, { ...railHit(L, band.x0 + 4, y), at: 5000 }, 6010, 1000 / 30).marks;
    assert.deepEqual([r.find((m) => m.tag === 'tie').t0, r.find((m) => m.tag === 'stroking').t0], [6000, 0], `${expanded}: the Tie moved, not the base`);
  }
  const open = railLayout(T({ shots: shots([20000]), marks: normMarks([base('stroking', 0), moment('tie', 5000)]) }), { view, w });
  assert.equal(railHit(open, of(open, 'tied')[0].x1 - 2, of(open, 'tied')[0].y0 + 1).id, 'basestroking0', 'a band with no Untie runs to the end: no mark there');
});

test('a Tie / Untie knot\'s pop handle on the stroke lane moves the moment (knotMoment); a spurt and a mark\'s Knotting do not', () => {
  const tie = moment('tie', 5000), untie = moment('untie', 9000), sp = moment('spurt', 7000), k = mod('knotting', 2000, 4000), marks = [tie, untie, sp, k];
  const fx = (o) => ownedFxFor(o, () => 'x' + o.id);
  assert.equal(knotMoment(fx(tie), marks), tie);
  assert.equal(knotMoment(fx(untie), marks), untie);
  assert.equal(knotMoment(fx(sp), marks), null);
  assert.equal(knotMoment(fx(k), marks), null);
  assert.equal(knotMoment({ kind: 'knotting', t0: 0, t1: 1 }, marks), null, 'not owned');
  // the drag's plan (ModHandles: snapPlan from the marks at the press): the knot follows its moment, centered
  const { app } = (() => { const app = appWith(M, { shots: shots([20000]), marks: [base('stroking', 0), tie], fx: [fx(tie)] }); return { app }; })();
  const T0 = app.doc.timeline, r = snapPlan(T0, { id: tie.id, part: 'body', at: 5000 }, 6510, 1000 / 30);
  app.doc.marks = r.marks;
  assert.deepEqual([app.doc.marks.find((m) => m.id === tie.id).t0, app.doc.fx[0].t0, app.doc.fx[0].t1], [6500, 5000, 8000]);
});

test('a spurt under an Orgasm (owner, Dec 18): its item names the parent bar (the dashed line\'s top); a loose one, or under a baked one, none', () => {
  const marks = normMarks([base('presenting', 0), mod('orgasm', 2000, 8000), moment('spurt', 3000), moment('spurt', 9000)]);
  const L = railLayout(T({ shots: shots([20000]), marks, fx: [] }), { view, w, expanded: true, hidden: new Set() });
  const sp = of(L, 'moment'), bar = of(L, 'mod')[0];
  assert.deepEqual(sp.map((i) => i.parent?.y ?? null), [bar.y1, null]);
  assert.ok(bar.y1 < sp[0].y0, 'the bar sits above the diamond');
  const B = railLayout(T({ shots: shots([20000]), marks, fx: [{ id: 'f', kind: 'orgasm', on: bar.id, t0: 2000, t1: 8000, baked: true }] }), { view, w, expanded: true, hidden: new Set() });
  assert.equal(of(B, 'moment')[0].parent, undefined);
});

test('one color per kind: every modifier and moment has its kind color on the row, as on the lane and the card (paw-bmlb6.6)', () => {
  const tags = Object.keys(NAMED).filter((k) => ['mod', 'moment'].includes(NAMED[k].as) && FX_KINDS[kindOfTag(k)]);
  assert.ok(tags.includes('wiggle') && tags.includes('throbbing') && tags.includes('spurt'));
  for (const tag of tags) {
    const m = NAMED[tag].as === 'mod' ? mod(tag, 1000, 2000) : moment(tag, 1000);
    const it = railLayout(T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), m]) }), { view, w }).items.find((i) => i.kind === NAMED[tag].as);
    assert.equal(it?.color, FX_KINDS[kindOfTag(tag)].color, tag);
  }
});
test('amountCurve: a build and a fade as levels, a full amount as none', () => {
  assert.equal(amountCurve({ id: 'a', kind: 'smooth', t0: 0, t1: 1000, params: {} }), null);
  const up = amountCurve({ id: 'b', kind: 'smooth', t0: 0, t1: 1000, params: {}, env: [[0, 0], [1, 1]] });
  assert.ok(up[0] === 0 && up.at(-1) === 1 && up.every((v, k) => !k || v >= up[k - 1]));
  const out = amountCurve({ id: 'c', kind: 'smooth', t0: 0, t1: 1000, params: { envOut: 0.5 } });
  assert.ok(out[0] === 1 && out.at(-1) === 0);
});
test('a low timeline: the expanded lanes give way evenly to the row\'s px, a text line each at the least; with room they are whole', () => {
  const lanes = (room) => railLanes(t(), true, new Set(), 6, room), sum = (l) => l.at(-1).y + l.at(-1).h, full = railHeight(true, new Set(), 6);
  assert.equal(sum(lanes(undefined)), full); assert.equal(sum(lanes(full + 50)), full);
  const low = lanes(full - 40);
  assert.ok(sum(low) <= full - 40, `${sum(low)} fits ${full - 40}`);
  assert.ok(lanes(60).every((l) => l.h >= 20), 'never under a line');
});
test('a timeline too low for a line each: an empty lane goes, so the moments below it are not cut; a lane with a mark keeps its line', () => {
  const T1 = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), mod('wiggle', 5000, 6000), moment('tie', 15000)]) });
  const lanes = (tl, room) => railLanes(tl, true, new Set(), 2, room), h = (tl, room) => Object.fromEntries(lanes(tl, room).map((l) => [l.kind, l.h]));
  const foot = (tl, room) => { const l = lanes(tl, room).at(-1); return l.y + l.h; };
  assert.equal(h(T1).secondary, RAIL.LANE_H, 'with room it stands, empty or not');
  const low = 80;
  assert.equal(h(T1, low).secondary, 0);
  assert.ok(h(T1, low).moments >= 20 && foot(T1, low) <= low, `foot ${foot(T1, low)}`);
  assert.ok(h(t(), low).secondary >= 20, 'one that holds a mark stays');
  const tie = T({ shots: shots([20000]), marks: normMarks([base('presenting', 0), moment('tie', 15000)]) });
  assert.ok(h(tie, 60).modifiers > 0, 'a Tie\'s Tied span is on it');
});

test('a press takes the block painted on top: no action edge under a modifier, and a narrow block can still be moved', () => {
  const T = { dur: 100000, shots: [], fx: [], marks: [{ id: 'A', kind: 'base', tag: 'handjob', t0: 0 }, { id: 'B', kind: 'base', tag: 'oral', t0: 50000 }, { id: 'M', kind: 'mod', tag: 'throbbing', t0: 40000, t1: 60000 }, { id: 'N', kind: 'mod', tag: 'throbbing', t0: 80000, t1: 80800 }] };
  const L = railLayout(T, { view: { start: 0, span: 100000 }, w: 1000 }), y = 30;
  for (const x of [496, 500, 504]) assert.deepEqual(railHit(L, x, y), { id: 'M', part: 'body' }, `x ${x}: over the boundary of A and B`);
  assert.deepEqual([railHit(L, 496, 8), railHit(L, 500, 8)], [{ id: 'A', part: 't1' }, { id: 'B', part: 't0' }], 'above the modifier the boundary is there to take');
  const next = { ...T, marks: [...T.marks, { id: 'O', kind: 'mod', tag: 'amplitude', t0: 60000, t1: 70000 }] }, L2 = railLayout(next, { view: { start: 0, span: 100000 }, w: 1000 });
  assert.deepEqual([598, 602].map((x) => railHit(L2, x, y)), [{ id: 'M', part: 't1' }, { id: 'O', part: 't0' }], 'two that meet: the edge of the one pressed');
  assert.deepEqual([798, 801, 804, 807, 811].map((x) => railHit(L, x, y).part), ['t0', 't0', 'body', 't1', 't1'], 'an 8 px modifier');
});
