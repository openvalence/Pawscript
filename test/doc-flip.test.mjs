// Task 2.4, the flip: the Doc stores shots, marks, detail and signal (Task 6.3: the one-way `scenes` view is gone); a shots write
// keeps only shot facts; owned effects follow their owner; the save is pawproj v5.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { shots, base, mod, moment, appWith } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { projectDoc, appDocFrom } from '../src/app/project-logic.js';
import { parse, serialize } from '../src/lib/io/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, D, M, CMD;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [D, M, CMD] = await Promise.all(['/src/app/doc.svelte.js', '/dev/mock-app.js', '/src/features/timeline/commands.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const AN1 = () => base('AN1', 0, { path: pathOfAct('AN1') });
/** A Doc loaded with shots([4000, 4000]), an AN1 base at 0 and o. */
function doc(o = {}) {
  const d = new D.Doc();
  d.load({ shots: shots([4000, 4000]), marks: [AN1()], ...o });
  return d;
}

test('the Doc has no scenes view (Task 6.3): the shots and the timeline', () => {
  const d = doc();
  assert.equal(d.scenes, undefined);
  assert.equal(d.shots.length, 2);
  assert.equal(d.timeline.shots, d.shots);
});

test('a shots write keeps only shot facts, type and cutaway included', () => {
  const d = doc({ shots: shots([4000, 4000], [{ type: 'povTop', cutaway: 'scene' }]) });
  d.shots = [{ ...d.shots[0], verdict: 'exact', range: { lo: 20, hi: 70 }, tags: ['anal', 'internal'], join: true }];
  assert.deepEqual(Object.keys(d.shots[0]).sort(), ['cutaway', 'end_ms', 'start_ms', 'tags', 'type', 'verdict']);
  assert.deepEqual(d.shots[0].tags, ['internal']);
  assert.deepEqual([d.shots[0].type, d.shots[0].cutaway], ['povTop', 'scene']);
});

test('groups: each shot of a run keeps its own groups (Task 5.7); one deleted stays deleted', () => {
  const d = doc({ shots: shots([4000, 4000], [{ groups: [{ name: 'c1_hips', t_ms: 1000 }] }, { groups: [{ name: 'c2_penis', t_ms: 5000 }] }]) });
  assert.deepEqual(d.shots.map((s) => s.groups.length), [1, 1]);
  d.shots = d.shots.map((s, i) => (i === 0 ? { ...s, groups: s.groups.filter((g) => g.t_ms !== 1000) } : s));
  assert.deepEqual(d.shots.map((s) => (s.groups || []).map((g) => g.t_ms)), [[], [5000]]);
});

test('a merge keeps both shots\' groups (shotlist.js removeCutAt)', async () => {
  const { removeCutAt } = await import('../src/features/timeline/shotlist.js');
  const d = doc({ shots: shots([4000, 4000], [{ groups: [{ name: 'c1_hips', t_ms: 1000 }] }, { groups: [{ name: 'c2_penis', t_ms: 5000 }] }]) });
  d.shots = removeCutAt(d.shots, 1);
  assert.deepEqual(d.shots.map((s) => s.groups.map((g) => g.t_ms)), [[1000, 5000]]);
});

test('a deleted owner takes its effect; old history paths are ignored', () => {
  const sp = moment('spurt', 3000), d = doc({ marks: [AN1(), sp], fx: [{ id: 'f1', kind: 'spurt', t0: 3000, t1: 3000, params: {}, on: sp.id }] });
  const was = d.shots;
  assert.doesNotThrow(() => { d.write('scenes', [{ start_ms: 0, end_ms: 1 }]); d.write('acts', []); });
  assert.equal(d.shots, was);
  assert.equal(d.fx.length, 1);
  d.marks = [];
  assert.deepEqual(d.fx, []);
  // an Orgasm modifier owns its orgasm the same way, and a moved owner retimes it
  const og = mod('orgasm', 1000, 3000), c = doc({ marks: [AN1(), og], fx: [{ id: 'o1', kind: 'orgasm', t0: 1000, t1: 3000, params: {}, muted: true, on: og.id }] });
  c.marks = c.marks.map((m) => (m.id === og.id ? { ...m, t1: 3500 } : m));
  assert.deepEqual([c.fx[0].t0, c.fx[0].t1], [1000, 3500]);
});

test('Alt+C writes shot.cutaway', () => {
  const app = appWith(M, { shots: shots([4000]) }, CMD.default);
  app.commands.run('timeline.shot.cutaway', { shots: [0], on: true });
  assert.equal(app.doc.shots[0].cutaway, 'scene');
  app.commands.run('timeline.shot.bridge.timing', { shots: [0], on: true });
  assert.equal(app.doc.shots[0].cutaway, 'timing', 'its other choice: tracked');
  app.commands.run('timeline.shot.cutaway', { shots: [0], on: false });
  assert.equal(app.doc.shots[0].cutaway, undefined);
  assert.deepEqual(app.commands.list({ enabled: false }).filter((c) => c.id.startsWith('timeline.shot.kind.')), [], 'those kinds no longer save: no commands');
});

test('save then load: the v5 shape round-trips', () => {
  const d = doc({
    shots: shots([4000, 2000], [{ type: 'povBottom' }, { cutaway: 'timing' }]),
    marks: [base('AN1', 0, { path: pathOfAct('AN1'), range: { lo: 20, hi: 70 } }), mod('wiggle', 500, 1500), mod('finish', 4000, 6000)],
  });
  const pd = projectDoc(d);
  assert.deepEqual(['scenes', 'acts', 'shotKinds', 'plan'].filter((k) => k in pd.extra), []);
  const back = appDocFrom(parse(serialize(pd)));
  assert.deepEqual(back.shots, d.shots);
  assert.deepEqual(back.marks, d.marks);
  assert.equal('chapters' in pd, false);
});

test('save then load: everything the document holds comes back, and the tracked view is the same', () => {
  const sp = moment('spurt', 5000);
  const o = {
    media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 },
    axes: { stroke: [{ at: 0, pos: 10 }, { at: 500, pos: 90 }] },
    shots: shots([4000, 4000], [{ type: 'handheld', describe: { tags: [] }, groups: [{ name: 'c1_hips', t_ms: 1000 }], anchors: [{ t: 1200, pos: 'in' }] }, { cutaway: 'scene', moves: [{ id: 'mv1', kind: 'zoom', t0: 4500, t1: 5000 }], verdict: 'exact' }]),
    marks: [base('AN1', 0, { path: pathOfAct('AN1'), tease: true }), mod('orgasm', 4000, 8000), sp],
    fx: [{ id: 'o1', kind: 'orgasm', t0: 4000, t1: 8000, params: {}, muted: true, on: 'modorgasm4000' }, { id: 'f1', kind: 'spurt', t0: 5000, t1: 5000, params: {}, on: sp.id }],   // in time order, as the load keeps them
    detail: { shape: 'mid', sens: 70, spans: [{ t0: 1000, t1: 2000, shape: 'turns', sens: 50 }] },
    loops: [{ id: 'lp1', t0: 1000, t1: 2000 }], bookmarks: [{ id: 'bm1', at: 300, note: 'x' }],
    liveAction: { camera: 'handheld' }, cleared: [{ kind: 'unsure', run: 'r', t0: 0, t1: 10 }],
  };
  const d = doc(o), again = new D.Doc();
  again.load(appDocFrom(parse(serialize(projectDoc(d)))));
  for (const k of [...D.UNDOABLE.filter((x) => x !== 'finish'), 'axes']) assert.deepEqual(again[k], d[k], k);
  assert.deepEqual(again.timeline, d.timeline, 'the readers see the same timeline');
});

// ---- fix round 1: the writers the rulings named ----
const store = async (p) => server.ssrLoadModule(p);

test('a null or undefined shots write is ignored (never a silent wipe); [] clears', () => {
  const d = doc(), was = d.shots;
  d.shots = null; assert.equal(d.shots, was);
  d.shots = undefined; assert.equal(d.shots, was);
  d.shots = []; assert.deepEqual(d.shots, []);
});

test('setDetailAt at the default, shot and area levels lands in doc.detail, each one undo step', async () => {
  const T = await store('/src/features/tracking/tracking.svelte.js');
  const app = appWith(M, { shots: shots([4000, 4000]), marks: [AN1()] }), tr = T.trackingFor(app);
  const n0 = app.history.entries.length;
  assert.ok(tr.setDetailAt(0, 'scene', { shape: 'mid', sens: 70 }));
  assert.deepEqual([app.doc.detail.shape, app.doc.detail.sens, app.doc.detail.spans], ['mid', 70, []], 'the default');
  assert.ok(tr.setDetailAt(1, 'shot', { shape: 'turns', sens: 40 }));
  assert.deepEqual(app.doc.detail.spans.map((s) => [s.t0, s.t1, s.shape]), [[4000, 8000, 'turns']], 'a shot override');
  app.doc.range = { t0: 1000, t1: 2000 };
  assert.ok(tr.setDetailAt(0, 'area', { shape: 'hold', sens: 50 }));
  assert.deepEqual(app.doc.detail.spans.map((s) => [s.t0, s.t1, s.shape]), [[1000, 2000, 'hold'], [4000, 8000, 'turns']], 'an area override');
  assert.equal(app.history.entries.length, n0 + 3, 'one undo step each');
  app.undo();
  assert.deepEqual(app.doc.detail.spans.map((s) => s.t0), [4000]);
  app.undo();
  assert.deepEqual(app.doc.detail.spans, []);
  app.undo();
  assert.equal(app.doc.detail.shape, undefined, 'back to no default of its own');
});

test('Detail area: only where the I-O range meets the action run of the shot (Task 5.9: an I-O range elsewhere turns on no area)', async () => {
  const T = await store('/src/features/tracking/tracking.svelte.js');
  const app = appWith(M, { shots: shots([4000, 4000]), marks: [AN1(), { ...AN1(), id: 'baseAN1b', t0: 4000 }] }), tr = T.trackingFor(app);   // two runs: one per shot
  app.doc.range = { t0: 1000, t1: 2000 };
  assert.deepEqual(tr.detailArea(0), { t0: 1000, t1: 2000 }, 'the range inside run 1');
  assert.equal(tr.detailArea(1), null, 'run 2 does not meet it');
  assert.equal(tr.setDetailAt(1, 'area', { shape: 'hold', sens: 50 }), false, 'nothing set there');
});

test('range / tease with no action marked: refused with a toast, the marks unchanged', async () => {
  const R = await store('/src/features/timeline/commands-range.js'), ST = await store('/src/features/timeline/state.svelte.js');
  const app = appWith(M, { shots: shots([4000, 4000]), marks: [base('AN1', 4000, { path: pathOfAct('AN1') })] }), toasts = [];
  app.toast = (m) => toasts.push(m); ST.bindApp(app);
  const marks = app.doc.marks, n0 = app.history.entries.length;
  const g = app.begin('band');
  assert.equal(R.writeSceneRange(app, 0, { lo: 20, hi: 60 }), false);
  g.commit();
  R.clearSceneRange(app, 0);
  assert.deepEqual(toasts, ['Mark an action here first', 'Mark an action here first']);
  assert.equal(app.doc.marks, marks, 'the marks unchanged');
  assert.equal(app.history.entries.length, n0, 'no undo step');
  // under the action it lands on its base mark
  assert.equal(R.writeSceneRange(app, 1, { lo: 20, hi: 60 }), true);
  assert.deepEqual(app.doc.marks[0].range, { lo: 20, hi: 60, lo1: 20, hi1: 60 });
});

test('acceptGaps: a whole-teased shot puts its span in its base mark\'s tease; with no action marked it is refused, nothing added', async () => {
  const R = await store('/src/features/timeline/commands-range.js'), ST = await store('/src/features/timeline/state.svelte.js');
  const stroke = []; for (let t = 4000; t < 8000; t += 400) stroke.push({ at: t, pos: (t / 400) % 2 ? 10 : 90 });
  const mk = (marks) => {
    const app = appWith(M, { shots: shots([4000, 4000]), marks, axes: { stroke }, finish: { autorange: true } }), toasts = [];
    app.toast = (m) => toasts.push(m); ST.bindApp(app);
    return { app, toasts };
  };
  const a = mk([base('act', 0)]);
  assert.deepEqual(R.gapsOf(a.app).map((g) => [g.row.i, g.row.whole]), [[0, true]], 'shot 1 has no act and no points: a whole tease');
  const shot2 = () => R.planOf(a.app).filter((r) => r.i === 1).map((r) => [r.rule, r.source, r.family]);
  const before = shot2();
  assert.ok(R.acceptGaps(a.app) > 0);
  assert.deepEqual(a.app.doc.marks[0].tease, [{ t0: 0, t1: 4000 }], 'its span on the action under it: not offered again');
  assert.deepEqual(R.gapsOf(a.app), []);
  assert.deepEqual(shot2(), before, 'paw-a1vb: shot 2 under the same action keeps its plan');
  const b = mk([]);
  assert.equal(R.gapsOf(b.app).length, 1);
  assert.equal(R.acceptGaps(b.app), 0);
  assert.deepEqual(b.toasts, ['Mark an action here first']);
  assert.equal(b.app.doc.axes.stroke, stroke, 'no points added');
  // paw-v45s: nothing tracked yet: nothing to fill between (the ghost read like a script over the whole video)
  const app0 = appWith(M, { shots: shots([4000, 4000]), marks: [base('act', 0)], axes: { stroke: [] }, finish: { autorange: true } });
  ST.bindApp(app0);
  assert.deepEqual(R.gapsOf(app0), [], 'no gap fill before any tracking');
});

test('restoreSection: a mark crossing the edge comes back with the effect it owns; no id twice', async () => {
  const { restoreSection } = await import('../src/app/history-diff.js');
  const kn = mod('knotting', 3000, 6000), fx = (t0, t1) => ({ id: 'k1', kind: 'knotting', t0, t1, params: {}, on: kn.id });
  // then: the knot 3-6 s with its effect; now: moved to 1-2 s (its effect with it)
  const then = { marks: [AN1(), kn], fx: [fx(3000, 6000)] }, now = { marks: [AN1(), { ...kn, t0: 1000, t1: 2000 }], fx: [fx(1000, 2000)] };
  const out = restoreSection(now, then, { t0: 2500, t1: 4000 });
  assert.deepEqual(out.marks.filter((m) => m.id === kn.id).map((m) => [m.t0, m.t1]), [[3000, 6000]], 'the mark as it was, once');
  assert.deepEqual(out.fx.map((e) => [e.id, e.t0, e.t1]), [['k1', 3000, 6000]], 'its effect with it (it reaches past the section), once');
  const ids = (l) => l.map((e) => e.id);
  assert.equal(new Set(ids(out.marks)).size, out.marks.length);
});
