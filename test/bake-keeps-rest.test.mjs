// paw-vz02u: Bake over a range changes nothing outside it. Autorange measures a whole action, so the points as they were before
// the bake stay beside it (doc.finish.baked, lib/autorange-env.js) and what is not baked is ranged as if nothing had been.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { keptBaked } from '../src/lib/autorange-env.js';
import { serialize, parse } from '../src/lib/io/project.js';

let server, M, R, T, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  M = await L('/dev/mock-app.js'); R = await L('/src/features/timeline/commands-range.js'); T = await L('/src/features/timeline/state.svelte.js'); F = await L('/src/lib/finish.js');
});
after(() => server?.close());

// five shots of 12 s under one action, each with its own depth and pace, so each weighs in the measure
const N = 5, LEN = 12000, shots = Array.from({ length: N }, (_, i) => ({ start_ms: i * LEN, end_ms: (i + 1) * LEN }));
const SHAPE = [[25, 70, 400], [5, 95, 300], [35, 60, 500], [15, 80, 350], [30, 85, 450]];
const shot = (i, [lo, hi, half] = SHAPE[i]) => { const s = []; for (let t = i * LEN, k = 0; t < (i + 1) * LEN; t += half, k++) s.push({ at: t, pos: k % 2 ? hi - (k % 5) * 2 : lo + (k % 7) * 2 }); return s; };
const base = shots.flatMap((_, i) => shot(i));
const mk = (o = {}) => {
  const app = M.createMockApp({ doc: { axes: { stroke: base }, activeAxis: 'stroke', shots, marks: [{ id: 'b', kind: 'base', tag: 'anal', t0: 0 }], fx: [], finish: { autorange: true, joins: {} }, ...o }, keys: false });
  app.toast = () => {}; T.bindApp(app); return app;
};
const plays = (app) => F.finalOf(app).map((p) => `${p.at}:${p.pos}`);
const outside = (list, a, b) => list.filter((x) => { const t = parseInt(x, 10); return t < a * LEN || t >= b * LEN; });
const bake = (app, i, j = i) => R.flatten(app, { t0: i * LEN + 3000, t1: j * LEN + 5000 });

test('a bake at the start, in the middle, at the end, two in a row: every point outside plays as before, and undo puts all back', () => {
  for (const list of [[[0]], [[2]], [[4]], [[1, 3]], [[1], [2]], [[2], [1]], [[1], [3]], [[0], [4]]]) {
    const app = mk(), was = plays(app);
    assert.notDeepEqual(was, base.map((p) => `${p.at}:${p.pos}`), 'Autorange moves them');
    for (const [i, j] of list) {
      const now = plays(app);
      bake(app, i, j);
      assert.deepEqual(outside(plays(app), i, (j ?? i) + 1), outside(now, i, (j ?? i) + 1), `bake ${JSON.stringify(list)}`);
    }
    for (const _ of list) app.undo();
    assert.deepEqual(plays(app), was);
    assert.equal(app.doc.finish.baked, undefined);
  }
});

test('with a hand-moved band, keys and modifiers up to the edge of the baked shot', () => {
  const app = mk({ fx: [{ id: 'o', kind: 'orgasm', t0: 2 * LEN + 2000, t1: 2 * LEN + 9000, params: {} }, { id: 's', kind: 'smooth', t0: 2 * LEN + 9500, t1: 3 * LEN - 100, params: {} }] });
  R.setBandPiece(app, R.pieceAt(R.envOf(app), 100), { strength: 0.7 });
  R.editOv(app, 'key', (ov) => ({ ...ov, keys: [{ t: LEN * 1.5, edge: 'hi', d: -20 }] }));
  const was = plays(app);
  bake(app, 2);
  assert.deepEqual(outside(plays(app), 2, 3), outside(was, 2, 3));
});

test('save and reopen: it plays the same', () => {
  const app = mk(), T0 = app.doc;
  bake(app, 2);
  const want = plays(app), text = serialize(projectDoc({ project: null, axes: T0.axes, activeAxis: 'stroke', bookmarks: [], loops: [], ghosts: [], fx: [], shots: T0.shots, marks: T0.marks, finish: T0.finish })), d = appDocFrom(parse(text));
  assert.deepEqual(JSON.parse(JSON.stringify(d.finish.baked)), JSON.parse(JSON.stringify(T0.finish.baked)));
  const back = mk({ axes: { stroke: d.axes.stroke }, finish: d.finish });
  assert.deepEqual(plays(back), want);
});

test('what is not baked stays live: new strokes and a moved cut beside the bake are measured as with no bake', () => {
  for (const change of [
    (app) => app.edit('re-track', 'stroke', [...app.doc.axes.stroke.filter((p) => p.at < 3 * LEN), ...shot(3, [40, 55, 250]), ...app.doc.axes.stroke.filter((p) => p.at >= 4 * LEN)]),
    (app) => { app.doc.shots = shots.map((s, i) => ({ start_ms: s.start_ms - (i === 4 ? 1500 : 0), end_ms: s.end_ms - (i === 3 ? 1500 : 0) })); },
  ]) {
    const a = mk(), b = mk(), was = plays(a);
    bake(a, 1);
    change(a); change(b);
    assert.notDeepEqual(plays(b), was, 'the change is heard');
    // but for the Join on the bake's end: it meets the baked stroke, which stays where it is
    const far = (l) => outside(l, 1, 2).filter((x) => Math.abs(parseInt(x, 10) - 2 * LEN) > 600);
    assert.deepEqual(far(plays(a)), far(plays(b)));
  }
});

test('the rest baked afterwards: nothing left to range, so the kept points go; what plays stays', () => {
  const app = mk(), was = plays(app);
  bake(app, 2);
  assert.ok(app.doc.finish.baked[0].was.length);
  bake(app, 3, 4); bake(app, 0, 1);
  assert.deepEqual(app.doc.finish.baked, [[0, 2], [2, 3], [3, 5]].map(([a, b]) => ({ t0: a * LEN, t1: b * LEN, ranged: true })));
  assert.deepEqual(plays(app), was);
  const whole = mk();
  bake(whole, 2); R.flatten(whole, null);
  assert.equal(whole.doc.finish.baked, undefined);
});

test('Accept on one gap of a shot with two fills that one; one accepted in a baked shot is not offered again', () => {
  const app = mk(), hole = (a) => (p) => p.at < a || p.at > a + 5000;
  app.doc.axes = { stroke: base.filter(hole(2 * LEN + 500)).filter(hole(2 * LEN + 6500)) };
  bake(app, 2);
  const two = R.gapsOf(app).filter((g) => g.row.i === 2);
  assert.equal(two.length, 2);
  R.acceptGaps(app, [2], two[1].row.t0);
  assert.deepEqual(R.gapsOf(app).filter((g) => g.row.i === 2).map((g) => g.row.t0), [two[0].row.t0]);
});

test('ranged again: the points as they are now are measured, and the stretch is live', () => {
  const app = mk();
  bake(app, 2);
  const env = R.envOf(app);
  assert.ok(!env.pieces[0].off, 'the piece round the bake is still live');
  R.rangeAgain(app, env.pieces[0], 2.5 * LEN);
  assert.deepEqual(app.doc.finish.baked, []);
});

test('its points gone (Unbake, a delete): the stretch goes with them, so what plays there next is ranged', () => {
  const app = mk();
  bake(app, 2);
  const f = app.doc.finish, s = app.doc.axes.stroke;
  assert.equal(keptBaked(f, s), f);
  assert.deepEqual(keptBaked(f, s.filter((p) => p.at < 2 * LEN || p.at >= 3 * LEN)).baked, []);
});

test('with Autorange off a modifier baked near a cut moves nothing past it; turned on later, Autorange ranges those points', () => {
  const app = mk({ fx: [{ id: 's', kind: 'smooth', t0: 2 * LEN + 500, t1: 3 * LEN - 100, params: {} }], finish: { joins: {} } }), was = plays(app);
  bake(app, 2);
  assert.deepEqual(outside(plays(app), 2, 3), outside(was, 2, 3));
  assert.ok(app.doc.fx[0].baked);
  R.setAutorange(app, true);
  assert.deepEqual(app.doc.finish.baked, []);
  assert.notDeepEqual(plays(app).filter((x) => !outside([x], 2, 3).length), was.filter((x) => !outside([x], 2, 3).length));
});

test('two bakes side by side with modifiers up to the cut between them: the first one stays as it was too', () => {
  const app = mk({ fx: [1, 2].map((i) => ({ id: `s${i}`, kind: 'smooth', t0: i * LEN + 100, t1: (i + 1) * LEN - 100, params: {} })) });
  bake(app, 1);
  const was = plays(app);
  bake(app, 2);
  assert.deepEqual(outside(plays(app), 2, 3), outside(was, 2, 3));
});
