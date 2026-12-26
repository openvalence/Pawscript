// paw-vtztd: Remove this stroke (stroke lane right-click, Shift+X). The stroke's turn goes, the line holds from the turn before
// to the turn after; inside a live piece it is a Patch (lib/hand.js): one undo step, a re-track keeps it; the fix log gets it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { strokeAt } from '../src/lib/edit/strokes.js';
import { handScript } from '../src/lib/hand.js';
import { baseTurns } from '../src/lib/fx.js';
import { withTidy } from '../src/lib/join.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, C, F, S, finalOf;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/lanes/commands.js');
  F = await server.ssrLoadModule('/src/features/timeline/from-scenes.js');
  S = await server.ssrLoadModule('/src/features/lanes/state.svelte.js');
  ({ finalOf } = await server.ssrLoadModule('/src/lib/finish.js'));
});
after(() => server?.close());

// bottoms at 0, 600, 1200 ...; tops between; a Detail point on the way up to the top at 1500
const live0 = (dt = 0) => { const s = []; for (let t = 0, up = false; t <= 6000; t += 300, up = !up) s.push({ at: t + dt, pos: up ? 90 : 10 }); s.splice(5, 0, { at: 1350 + dt, pos: 40 }); return s; };

const P = (a) => a.map(([at, pos]) => ({ at, pos }));
test('strokeAt: the turn under t with its Detail points, the plateau ends kept; none at the ends', () => {
  const s = live0(), k = strokeAt(s, 1450);
  assert.deepEqual([k.t0, k.t1, k.at, k.pos, k.kind], [1200, 1800, 1500, 90, 'top']);
  assert.deepEqual(k.ats, [1350, 1500]);
  assert.equal(strokeAt(s, 7000), null, 'past the last stroke');
  assert.equal(strokeAt([{ at: 0, pos: 50 }, { at: 1000, pos: 50 }], 500), null, 'flat: no stroke');
});

// the review's probes (paw-vtztd round 2): only a stroke under the pointer, never a hold, a gap, an end
test('strokeAt: a long hold, a trailing hold and an empty shot between two shots are no stroke', () => {
  const hold = P([[0, 10], [300, 90], [600, 10], [900, 90], [1200, 10], [11200, 10], [11500, 90], [11800, 10]]);
  assert.equal(strokeAt(hold, 6000), null, 'a 10 s rest at the bottom');
  assert.equal(strokeAt(hold, 1100).at, 900, 'the stroke before it still goes');
  const tail = P([[0, 10], [300, 90], [600, 10], [900, 90], [5000, 90]]);
  assert.equal(strokeAt(tail, 2000), null, 'the held end is no turn: no 4 s ramp');
  const gap = P([[2400, 10], [2700, 90], [3000, 10], [9000, 10], [9300, 90], [9600, 10]]);
  assert.equal(strokeAt(gap, 6000), null);
  const ramp = P([[2400, 10], [2700, 90], [3000, 10], [9000, 90], [9300, 10]]);   // an empty shot the line ramps across
  assert.equal(strokeAt(ramp, 6000), null, 'a leg over 3x the other counts only near its turn');
});

test('strokeAt: a Detail wiggle on the way is part of its stroke, one press takes it all', () => {
  const wig = P([[0, 10], [150, 50], [200, 45], [300, 90], [600, 10], [900, 90], [1200, 10]]);
  for (const t of [170, 280]) assert.deepEqual(strokeAt(wig, t)?.ats, [150, 200, 300], String(t));
});

function liveApp() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', fx: [], media: { name: 'clip.mp4', path: 'C:/v/clip.mp4', durationMs: 6000 } }, keys: false });
  app.toast = () => {};
  let live = { script: live0(), spans: [{ t0: 0, t1: 6001, kind: 'run', id: 'r1' }] };
  app.liveOf = (axis) => (axis === 'stroke' ? live : null);
  return { app, retrack: (dt) => { live = { ...live, script: live0(dt) }; } };
}

test('Remove this stroke on a live shot: a Patch, the line holds through it, one undo step, a re-track keeps it, logged', () => {
  const { app, retrack } = liveApp(), facts = [], note0 = app.fixes.note;
  app.fixes.note = (k, d) => { facts.push([k, d]); return note0(k, d); };
  const steps = app._history.entries.length;
  assert.ok(C.removeStrokeAt(app, 1450));
  assert.deepEqual(app.script.filter((p) => p.at >= 1200 && p.at <= 1800), [{ at: 1200, pos: 10 }, { at: 1800, pos: 10 }], 'bottom to bottom: a hold');
  const fx = app.doc.fx.filter((e) => e.kind === 'patch');
  assert.equal(fx.length, 1, 'a Patch, no new modifier kind');
  assert.equal(app._history.entries.length, steps + 1, 'one undo step');
  assert.deepEqual(app._history.entries.at(-1).patches.map((p) => p.path), ['fx'], 'no point written: the piece stays live');
  // the fix log: a removed false stroke, not a points edit
  const f = facts.find(([k]) => k === 'fix:strokes.falseStroke');
  assert.ok(f, JSON.stringify(facts.map(([k]) => k)));
  assert.ok(!facts.some(([k]) => k === 'fix:strokes.points'), 'not also a points edit');
  // a re-track 20 ms later: the patch still takes the stroke out
  retrack(20);
  const s = handScript(app.liveOf('stroke').script, app.doc.fx);
  assert.ok(!s.some((p) => p.at > 1230 && p.at < 1810 && p.pos > 15), JSON.stringify(s.slice(3, 9)));
  retrack(0);
  app.undo();
  assert.equal(app.doc.fx.length, 0, 'undo: the patch goes');
  assert.equal(app.script.find((p) => p.at === 1500)?.pos, 90, 'and the stroke is back');
});

test('the usage event carries the stroke, its turns and the shot it is in', () => {
  const { app } = liveApp(), seen = [];
  const note0 = app.usage.note.bind(app.usage);
  app.usage.note = (k, d) => { seen.push([k, d]); return note0(k, d); };
  C.removeStrokeAt(app, 1450);
  const e = seen.find(([k]) => k === 'strokes:removeStroke')?.[1];
  assert.deepEqual([e.t0, e.t1, e.at, e.pos, e.turn, e.n], [1200, 1800, 1500, 90, 'top', 2]);
  assert.ok('shot' in e, 'the shot (and run / source when the tracking store has them)');
});

// the Final (what plays: the pink line) differs from the points: the Join at a cut draws a stroke there
function joinApp() {
  const A = [[52083, 99], [52317, 2], [52593, 0], [52883, 97], [53114, 2], [53394, 0], [53691, 99], [54000, 0]];
  const B = [[54033, 37], [54800, 23], [55100, 32], [55503, 100], [55566, 83], [56446, 55], [56650, 0], [57010, 99], [57132, 99], [58354, 0], [58741, 62]];
  const app = M.createMockApp({ doc: { axes: { stroke: P([...A, ...B]) }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 60000, fps: 30 } }, keys: false });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 48000, end_ms: 54033 }, { start_ms: 54033, end_ms: 60000 }]));
  app.doc.finish = { ...(app.doc.finish || {}), joins: { at: { 54033: { meet: 1 } } } };
  return { app, toasts };
}

test('paw-l2we5: a stroke only the Join draws: Remove this stroke turns that cut\'s fill off (tidy: false), one undo step, his points untouched, logged', () => {
  const { app, toasts } = joinApp(), seen = [], note0 = app.usage.note.bind(app.usage);
  app.usage.note = (k, d) => { seen.push([k, d]); return note0(k, d); };
  const pts = app.doc.axes.stroke, steps = app._history.entries.length;
  const u = C.strokeUnder(app, 54400);
  assert.equal(u.why, 'The Join at this cut makes this stroke');
  assert.equal(u.join?.at, 54033);
  assert.equal(C.removeStrokeAt(app, 54400), true);
  assert.deepEqual(toasts, ['Join at 54.0 s: your points play here']);
  assert.deepEqual(app.doc.finish.joins.at, { 54033: { meet: 1, tidy: false, tidyWas: null } }, 'the cut\'s own override, its meet kept, what it was beside it');
  assert.equal(app.doc.axes.stroke, pts, 'the points untouched');
  assert.equal(app._history.entries.length, steps + 1, 'one undo step');
  const e = seen.find(([k]) => k === 'strokes:removeStroke')?.[1];
  assert.deepEqual([e?.source, e?.cut, e?.n], ['join', 54033, 0]);
  // tidy off is what takes the fill away: the Final's turns there are his points' turns now
  const fin = finalOf(app), his = new Set(pts.map((p) => p.at));
  assert.ok(baseTurns(fin, 53691, 55503).every((x) => his.has(x.at)), JSON.stringify(baseTurns(fin, 53691, 55503)));
  assert.ok(!C.strokeUnder(app, 54400).join, 'no Join stroke there now');
  assert.ok(C.strokeUnder(app, 57000).k, 'a stroke in both the points and the Final still goes');
  app.undo();
  assert.deepEqual(app.doc.finish.joins.at, { 54033: { meet: 1 } }, 'undo: filled again');
  // the way back: Fill this cut again (the Join marker's menu) drops tidy: false, the rest of the override stays
  app.doc.finish = withTidy(withTidy(app.doc.finish, { at: 54033, key: 54033 }, false), { at: 54033, key: 54033 }, true);
  assert.deepEqual(app.doc.finish.joins.at, { 54033: { meet: 1 } });
  assert.deepEqual(withTidy({ joins: {} }, { at: 1000, key: null }, true).joins.at, {}, 'no override left behind');
});

// paw-l2we5: At 79.8 s the Join drew a bottom at 79784 between his bottom at 79221 (a flat stretch 79116-79866) and B's
// top at 80066; their plateaus met, so Remove this stroke matched the Join's bottom to his and deleted 79116, 79221 and 79866
// (and the Join filled the gap again). The same Final here from a bridge at the shots' pace (k = 3: 79503 top, 79784 bottom).
function red79() {
  const A = [[76900, 45], [77180, 100], [77460, 45], [77740, 100], [78020, 45], [78300, 100], [78580, 45], [78863, 100], [79116, 50], [79221, 45], [79866, 48]];
  const B = [[79900, 77], [80066, 96], [80127, 86], [80346, 0], [80626, 96], [80906, 0], [81186, 96], [81466, 0], [81746, 96], [82026, 0]];
  const app = M.createMockApp({ doc: { axes: { stroke: P([...A, ...B]) }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 90000, fps: 30 } }, keys: false });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 70000, end_ms: 79900 }, { start_ms: 79900, end_ms: 90000 }]));
  app.doc.finish = { ...(app.doc.finish || {}), joins: { at: { 79900: { type: 'bridge' } } } };
  return { app, toasts };
}
test('paw-l2we5: a bottom the Join drew over his flat bottom (79.8 s) is never matched to his: his points stay, the Join\'s fill goes', () => {
  const { app, toasts } = red79(), pts = app.doc.axes.stroke;
  const ft = strokeAt(finalOf(app), 79784);
  assert.deepEqual([ft?.at, ft?.kind], [79784, 'bottom'], 'the Join\'s bottom');
  assert.equal(strokeAt(pts, ft.at)?.at, 79221, 'his bottom: their flat stretches meet');
  const u = C.strokeUnder(app, 79784);
  assert.ok(!u.k && u.join?.at === 79900, JSON.stringify(u));
  assert.ok(C.removeStrokeAt(app, 79784));
  assert.equal(app.doc.axes.stroke, pts, '79116, 79221 and 79866 stay');
  assert.deepEqual(app.doc.finish.joins.at, { 79900: { type: 'bridge', tidy: false, tidyWas: null } });
  assert.deepEqual(toasts, ['Join at 79.9 s: your points play here']);
  // his own bottom still goes when he points at it with the fill off
  assert.equal(C.strokeUnder(app, 79221).k?.at, 79221);
});

test('paw-l2we5: a fill turn before the cut (outside the Join\'s fades) is named as the Join\'s, not "the Final draws this stroke"', () => {
  const { app } = red79();
  app.doc.finish = { ...app.doc.finish, joins: { at: { 79900: { type: 'bridge', fadeR: 0 } } } };
  assert.equal(C.strokeUnder(app, 79503).why, 'The Join at this cut makes this stroke');
});

test('Shift+X under the pointer: the stroke goes; over a hold it says so; on a locked lane it says the lane is locked', () => {
  const app = M.createMockApp({ commands: C.default, doc: { axes: { stroke: P([[0, 10], [300, 90], [600, 10], [900, 90], [1200, 10], [11200, 10], [11500, 90], [11800, 10]]) }, activeAxis: 'stroke',
    media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 12000, fps: 30 } }, keys: false });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  app.view.start = 0; app.view.span = 12000;
  const st = S.lanes(app);
  st.els.stroke = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 200 }) };
  const press = (ms) => { st.hover = { axis: 'stroke', x: ms / 10, y: 50 }; return app.commands.handleKey({ code: 'KeyX', key: 'X', shiftKey: true, preventDefault() {}, stopPropagation() {}, target: null }); };
  press(6000);
  assert.equal(toasts.at(-1), 'No stroke under the pointer');
  assert.equal(app.doc.axes.stroke.length, 8, 'the hold untouched');
  st.toggleFlag('locked', 'stroke', true);
  press(850);
  assert.equal(toasts.at(-1), 'stroke is locked');
  assert.equal(app.doc.axes.stroke.length, 8);
  st.toggleFlag('locked', 'stroke', false);
  press(850);
  assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [0, 300, 600, 1200, 11200, 11500, 11800], 'the stroke 600 -> 900 -> 1200 gone');
});

// review round 3
test('strokeAt: a 0.7 s pause at the top between 0.3 s legs is that stroke\'s, not a hold; a 10 s rest still is', () => {
  const pause = P([[0, 10], [300, 90], [600, 10], [900, 90], [1600, 90], [1900, 10], [2200, 90], [2500, 10]]);
  for (const t of [1250, 800, 1700]) assert.deepEqual([strokeAt(pause, t)?.at, strokeAt(pause, t)?.kind], [900, 'top'], String(t));
  assert.deepEqual(strokeAt(pause, 1250).ats, [900, 1600], 'the pause goes with it');
  const rest = P([[0, 10], [300, 90], [600, 10], [900, 90], [1200, 10], [11200, 10], [11500, 90], [11800, 10]]);
  assert.equal(strokeAt(rest, 6000), null);
});

/** Two shots on different bands (noisy, clipped tops: plateaus) with Autorange on: the Final's plateaus move and squeeze. */
function autorangeApp(fps) {
  let seed = 3;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), pts = [];
  for (let t = 0; t < 12000; t += 50) {
    const [lo, hi] = t < 6000 ? [30, 60] : [10, 95], ph = Math.max(-0.9, Math.min(0.9, 1.3 * Math.sin((2 * Math.PI * t) / 700)));
    pts.push({ at: t, pos: Math.max(0, Math.min(100, Math.round(lo + (hi - lo) * (0.5 + (0.5 * ph) / 0.9) + (rnd() - 0.5) * 3))) });
  }
  const app = M.createMockApp({ doc: { axes: { stroke: pts }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 12000, fps } }, keys: false });
  app.toast = () => {};
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 0, end_ms: 6000 }, { start_ms: 6000, end_ms: 12000 }]));
  app.doc.finish = { ...(app.doc.finish || {}), autorange: true, joins: { off: true } };
  return app;
}
for (const fps of [30, 24]) test(`Autorange on (${fps} fps): every pointer on a stroke of the points can remove it (asked at the points' turn, plateaus compared)`, () => {
  const app = autorangeApp(fps), refused = [];
  let n = 0;
  for (let t = 300; t < 11700; t += 13) { if (!strokeAt(app.script, t)) continue; n++; const u = C.strokeUnder(app, t); if (!u.k) refused.push([t, u.why]); }
  assert.ok(n > 700, String(n));
  assert.deepEqual(refused, []);
});

test('the points have a stroke the Final does not (the Join\'s tidy took a warm-up): the toast says the Join removes it', () => {
  const A = [[52083, 99], [52317, 2], [52593, 0], [52883, 97], [53114, 2], [53394, 0], [53691, 99], [54000, 0]];
  const B = [[54033, 45], [54120, 15], [54700, 100], [55250, 0], [55800, 100], [56350, 0], [56900, 100], [57450, 0]];
  const app = M.createMockApp({ doc: { axes: { stroke: P([...A, ...B]) }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 60000, fps: 30 } }, keys: false });
  app.toast = () => {};
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 48000, end_ms: 54033 }, { start_ms: 54033, end_ms: 60000 }]));
  assert.equal(strokeAt(app.script, 54040).at, 54033, 'the points have the warm-up top');
  assert.equal(C.strokeUnder(app, 54040).why, 'The Join at this cut removes this stroke');
  assert.ok(C.strokeUnder(app, 55800).k, 'a stroke away from the cut goes');
});

// paw-l2we5 review round
// a fill turn that sits on his own turn (same time, same kind: the Join copies his stroke) is his, and the press takes it out
test('paw-l2we5: Autorange on: a Join turn inside the fill it really makes (on the ranged stroke) is never handed to his points', async () => {
  const J = await server.ssrLoadModule('/src/lib/join.js'), FIN = await server.ssrLoadModule('/src/lib/finish.js');
  let checked = 0, his = 0;
  for (let seed0 = 1; seed0 <= 40; seed0++) {
    let seed = seed0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), pts = [];
    const per = 500 + rnd() * 400, cut = 6000 + Math.round(rnd() * 300);
    for (let t = 0; t < 12000; t += 50) {
      const [lo, hi] = t < cut ? [30, 60] : [10, 95], ph = Math.max(-0.9, Math.min(0.9, 1.3 * Math.sin((2 * Math.PI * t) / per)));
      let pos = lo + (hi - lo) * (0.5 + (0.5 * ph) / 0.9) + (rnd() - 0.5) * 3;
      if (Math.abs(t - cut) < 600) pos = 50 + (rnd() - 0.5) * 30;   // a messy stretch at the cut
      pts.push({ at: t, pos: Math.max(0, Math.min(100, Math.round(pos))) });
    }
    const app = M.createMockApp({ doc: { axes: { stroke: pts }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 12000, fps: 30 } }, keys: false });
    app.toast = () => {};
    app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 0, end_ms: cut }, { start_ms: cut, end_ms: 12000 }]));
    app.doc.finish = { ...(app.doc.finish || {}), autorange: true };
    const j = J.joinsOf(app.doc.timeline.shots, FIN.finishOf(app.doc).joins)[0], g = j && J.joinGeom(FIN.joinInput(FIN.docOf(app), app.finishEnv?.() ?? {}), j.at, j.params, j.a0, j.b1);
    if (!g) continue;
    const fin = finalOf(app);
    let copy = null;
    for (let t = g.lastA.at - 400; t < g.firstB.at + 400; t += 20) {
      const ft = strokeAt(fin, t);
      if (!ft || !(ft.at > g.lastA.at && ft.at < g.firstB.at)) continue;
      const h = strokeAt(app.script, ft.at);
      if (h?.at === ft.at && h.kind === ft.kind) { copy ??= ft; continue; }
      checked++;
      assert.ok(!C.strokeUnder(app, t).k, `seed ${seed0}: the Join's turn at ${ft.at} matched to his points`);
    }
    if (!copy) continue;
    his++;
    const u = C.strokeUnder(app, copy.at);
    assert.equal(u.k?.at, copy.at, `seed ${seed0}: his turn at ${copy.at} is his`);
    assert.ok(C.removeStrokeAt(app, copy.at));
    const after = strokeAt(finalOf(app), copy.at);
    assert.ok(!(after?.at === copy.at && after.kind === copy.kind), `seed ${seed0}: the ${copy.kind} at ${copy.at} still plays`);
    assert.ok(!app.doc.finish.joins?.at, `seed ${seed0}: the cut's fill stays on`);
  }
  assert.ok(checked > 0 && his > 0, `${checked} ${his}`);
});

// Shift+X on a fill turn that copies his stub (a full-depth top at his 9600): his stub goes, the cut keeps its fill
test('a Join fill turn on his own turn: Remove this stroke takes his stroke out, the cut stays filled', () => {
  const A = []; for (let t = 6000, up = true; t <= 9300; t += 300, up = !up) A.push([t, up ? 90 : 10]);
  const B = [[10000, 50]]; for (let t = 10300, up = false; t <= 14000; t += 300, up = !up) B.push([t, up ? 90 : 10]);
  const app = M.createMockApp({ doc: { axes: { stroke: P([...A, [9600, 60], [9900, 15], ...B]) }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 20000, fps: 30 } }, keys: false });
  app.toast = () => {};
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }]));
  const ft = strokeAt(finalOf(app), 9600);
  assert.deepEqual([ft?.at, ft?.kind], [9600, 'top'], 'the Join draws his stub at full depth');
  assert.equal(C.strokeUnder(app, 9600).k?.at, 9600);
  assert.ok(C.removeStrokeAt(app, 9600));
  assert.ok(!app.doc.axes.stroke.some((p) => p.at === 9600), 'his stub gone');
  assert.ok(!app.doc.finish?.joins?.at, 'the cut keeps its fill');
  assert.ok(!finalOf(app).some((p) => p.at === 9600), 'nothing plays at 9600');
});

// an effect that only moves his turns (Time offset, Humanize, Smooth, Reshape dwell) never makes his strokes the effect's
for (const [kind, params] of [['timeShift', { dt: 20 }], ['humanize', {}], ['smooth', {}], ['shape', { dwellTop: 0.3 }]]) test(`${kind} over his strokes: every pointer on one can remove it`, () => {
  const pts = []; for (let t = 0, up = false; t <= 10000; t += 300, up = !up) pts.push([t, up ? 90 : 10]);
  const app = M.createMockApp({ doc: { axes: { stroke: P(pts) }, activeAxis: 'stroke', fx: [{ id: 'e', kind, t0: 2000, t1: 8000, params }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 12000, fps: 30 } }, keys: false });
  app.toast = () => {};
  const refused = [];
  for (let t = 2600; t < 7400; t += 48) { if (!strokeAt(app.script, t)) continue; const u = C.strokeUnder(app, t); if (!u.k) refused.push([t, u.why]); }
  assert.deepEqual(refused, []);
  assert.ok(C.removeStrokeAt(app, 4650));
});

test('paw-l2we5: a Bridge Join\'s strokes go too (tidy: false is no fill of any type), and the menu item is gone after', () => {
  const A = [], B = [];
  for (let t = 5000, up = true; t <= 9000; t += 400, up = !up) A.push([t, up ? 90 : 10]);
  for (let t = 11000, up = false; t <= 15000; t += 400, up = !up) B.push([t, up ? 90 : 10]);
  const app = M.createMockApp({ doc: { axes: { stroke: P([...A, ...B]) }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 20000, fps: 30 } }, keys: false });
  const toasts = []; app.toast = (m) => toasts.push(m);
  app.transact('scenes', () => F.setScenes(app.doc, [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }]));
  app.doc.finish = { ...(app.doc.finish || {}), joins: { at: { 10000: { type: 'bridge' } } } };
  const t = baseTurns(finalOf(app), 9100, 10900)[0]?.at;
  assert.ok(t, 'the bridge strokes through the gap');
  assert.ok(C.removeStrokeAt(app, t));
  assert.deepEqual(baseTurns(finalOf(app), 9100, 10900), [], 'no stroke left in the gap');
  assert.ok(!C.strokeUnder(app, t).join);
});

test('paw-l2we5: Fill this cut again (the Join marker\'s menu) shows only where this cut\'s fill was turned off, and puts back exactly what was', async () => {
  const { joinMenu } = await server.ssrLoadModule('/src/features/timeline/cut-lines.js');
  const { app } = joinApp();
  app.doc.finish = { ...app.doc.finish, joins: { all: { tidy: false }, at: { 54033: { meet: 1, tidy: true } } } };
  assert.equal(joinMenu(app, 54033), null, 'filled: nothing to put back');
  assert.ok(C.removeStrokeAt(app, 54400));
  assert.equal(app.doc.finish.joins.at[54033].tidy, false);
  const [it] = joinMenu(app, 54033);
  assert.equal(it.label, 'Fill this cut again');
  it.run();
  assert.deepEqual(app.doc.finish.joins.at[54033], { meet: 1, tidy: true }, 'his tidy: true under the global false, back');
  assert.ok(C.strokeUnder(app, 54400).join, 'the Join fills it again');
  app.doc.finish = { ...app.doc.finish, joins: { all: { tidy: false } } };
  assert.equal(joinMenu(app, 54033), null, 'off for every cut: not this cut\'s doing, no item');
});

test('paw-l2we5: a turn an effect draws inside a Join\'s fill is named as the effect\'s; the Join\'s own turn there is the Join\'s', () => {
  const { app } = joinApp();
  app.doc.fx = [{ id: 'e', kind: 'spurt', t0: 54600, t1: 54600, params: {} }];
  assert.equal(C.strokeUnder(app, 54600).why, 'Spurt makes this stroke');
  assert.equal(C.strokeUnder(app, 54400).join?.at, 54033);
});

test('the fix log: a Join stroke removed takes no points out of his edits, and Fill this cut again logs it taken back', async () => {
  const { joinMenu } = await server.ssrLoadModule('/src/features/timeline/cut-lines.js');
  const { app } = joinApp(), facts = [], note0 = app.fixes.note;
  app.fixes.note = (k, d) => { facts.push([k, d]); return note0(k, d); };
  assert.ok(C.removeStrokeAt(app, 54400));
  assert.ok(facts.some(([k]) => k === 'fix:strokes.falseStroke'));
  assert.ok(!app.fixes.removed.some((m) => m.t0 != null), JSON.stringify(app.fixes.removed));
  joinMenu(app, 54033)[0].run();
  assert.deepEqual(facts.filter(([k]) => k === 'fix:strokes.fillAgain').map(([, d]) => d.manual), [{ cut: 54033 }]);
});
