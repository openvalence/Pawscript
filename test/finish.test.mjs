// The finishing stack (paw-j6e, src/lib/finish.js): base -> Autorange (a live pass) -> live effects = what plays and
// exports; nothing is baked. Flatten is the one write of the final into the points (undoable, what plays does not
// change). The app half runs through vite's SSR transform.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { finalScript, layersOf, fxCtxOf, CEILING } from '../src/lib/finish.js';
import { rangePlan, rangePass } from '../src/lib/autorange.js';
import { moveLevel } from '../src/lib/autorange-env.js';
import { applyFx, fxParams } from '../src/lib/fx.js';
import { joinsOf } from '../src/lib/join.js';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { serialize, parse } from '../src/lib/io/project.js';
import { docT, fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const sc = (a, b, tags, extra = {}) => ({ start_ms: a, end_ms: b, tags, ...extra });
const PEN = ['anal', 'penetration'];
const scenes = [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 60000, PEN)];
const base = strokes(0, 60000);
// the Fleshlight Launch profile is gone (paw-fdryc): a custom profile with its old figures stands in
const SLOW = { id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 };
const spurt = { id: 's1', kind: 'spurt', t0: 50000, t1: 50000 };
const doc = (o = {}) => ({ axes: { stroke: base }, scenes, timeline: fromScenes(scenes), fx: [], finish: null, ...o });   // the timeline: what the plan reads

// owner Dec 18 ("the script is for a realistic ceiling, not for a device, the player handles that"): paw-xu4v's device limits
// are gone from the editor; every profile gets the one ceiling (test/realistic-ceiling.test.mjs)
test('the modifiers get the realistic ceiling, never the device profile nor the lanes speed color top', async () => {
  const { getProfile } = await import('../src/lib/analyze/profiles.js');
  for (const p of [getProfile('handy'), SLOW, getProfile('generic'), getProfile('nucleus-capstan'), undefined]) assert.deepEqual([fxCtxOf({ profile: p, maxSpeed: 400 }).maxSpeed, fxCtxOf({ profile: p }).minGapMs], [CEILING.maxSpeed, CEILING.minGapMs]);
  // a spurt under a slow device plays at most the ceiling, and as it would with no device at all
  const out = finalScript(doc({ fx: [spurt] }), 'stroke', { profile: SLOW, maxSpeed: 400 });
  assert.deepEqual(out, finalScript(doc({ fx: [spurt] }), 'stroke', {}));
  for (let i = 1; i < out.length; i++) if (out[i].at > 49000 && out[i].at < 51000) assert.ok((Math.abs(out[i].pos - out[i - 1].pos) * 1000) / (out[i].at - out[i - 1].at) <= CEILING.maxSpeed + 1);
});

test('no layer: the final IS the points (same array); other axes never have layers', () => {
  const d = doc({ axes: { stroke: base, roll: strokes(0, 1000) } });
  assert.equal(finalScript(d), base);
  assert.equal(finalScript(d, 'roll'), d.axes.roll);
  assert.deepEqual(layersOf(d), { autorange: false, effects: 0 });
});

test('order: base -> autorange -> joins -> effects; memoized on the inputs, recomputed when one changes', () => {
  const d = doc({ fx: [spurt], finish: { autorange: true, joins: {} } });
  const plan = rangePlan(d.timeline, base, { fx: [spurt], maxSpeed: CEILING.maxSpeed }), want = applyFx(rangePass(base, plan), joinsOf(scenes, {}), fxCtxOf({}), [spurt]);   // paw-1292.9: a Join on each cut
  const out = finalScript(d);
  assert.deepEqual(out, want);
  assert.equal(finalScript(d), out, 'same inputs: the same array');
  assert.notEqual(finalScript({ ...d, finish: { autorange: false } }), out);
  assert.deepEqual(finalScript({ ...d, finish: { autorange: false } }), applyFx(base, [spurt], fxCtxOf({})), 'off: the effects on the raw points');
  // an edited point re-evaluates (the pass is never stale)
  const moved = base.map((p) => (p.at === 10000 ? { ...p, pos: 50 } : p));
  assert.notDeepEqual(finalScript({ ...d, axes: { stroke: moved } }), out);
});

test('modifiers in the pass: an Orgasm modifier is the orgasm band where it is (mods.js withMods), muted too; the curve only when live', () => {
  const PEN3 = [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 60000, PEN)], timeline = fromScenes(PEN3);
  const org = { id: 'o', kind: 'orgasm', t0: 40000, t1: 60000, params: {}, muted: true };
  const off = finalScript({ axes: { stroke: base }, scenes: PEN3, timeline, fx: [], finish: { autorange: true } });
  const on = finalScript({ axes: { stroke: base }, scenes: PEN3, timeline, fx: [org], finish: { autorange: true } });
  const deepest = (s) => Math.min(...s.filter((p) => p.at >= 41000 && p.at < 59000).map((p) => p.pos));
  assert.ok(deepest(on) < deepest(off), 'the orgasm band goes deeper over the modifier');
  assert.deepEqual(on.filter((p) => p.at < 39000), off.filter((p) => p.at < 39000), 'nothing changes before it');
  const live = finalScript({ axes: { stroke: base }, scenes: PEN3, timeline, fx: [{ ...org, muted: false }], finish: { autorange: false } });
  assert.notDeepEqual(live, base, 'live: its curve acts on the points');
  assert.equal(finalScript({ axes: { stroke: base }, scenes: PEN3, timeline, fx: [org], finish: { autorange: false } }), base, 'muted, pass off: the points');
});

test('save / load round trip: modifiers are the `modifiers` block (format 3) and come back as they were; shots and marks never carry them', () => {
  const mods = [{ id: 'k', kind: 'knotting', t0: 30000, t1: 34000, params: {} }, { id: 'o', kind: 'orgasm', t0: 41000, t1: 59000, params: {}, muted: true }, spurt];
  const d = { media: null, axes: { stroke: base }, bookmarks: [], loops: [], plan: [], ghosts: [], ...docT([sc(0, 60000, PEN)]), fx: mods, finish: { autorange: false } };
  const text = serialize(projectDoc(d)), raw = JSON.parse(text);
  assert.equal(raw.version, 5);
  assert.deepEqual(raw.modifiers, mods);
  assert.equal(raw.fx, undefined);
  const back = appDocFrom(parse(text).doc ?? parse(text));
  assert.deepEqual(back.fx, mods);
  assert.equal(back.project.converted, undefined, 'a format-3 project is not converted');
  const again = JSON.parse(serialize(projectDoc({ ...d, ...back })));
  assert.deepEqual([again.modifiers, again.shots, again.marks], [raw.modifiers, raw.shots, raw.marks], 'saves back the same');
});

test('an older project (format 2): its effects and modifier spans become modifiers once; the scenes lose the spans and the insertion tag', () => {
  const v2 = { format: 'pawproj', version: 2, axes: { stroke: [] }, scenes: [
    { start_ms: 0, end_ms: 10000, tags: ['anal', 'insertion'] },
    { start_ms: 10000, end_ms: 30000, tags: ['anal', 'penetration', '-orgasm', { id: 'orgasm', t0: 20000, t1: 25000 }, { id: 'knotting', t0: 11000, t1: 15000 }, { id: 'throbbing', t0: 26000, t1: 28000 }] }],
    fx: [{ id: 'k1', kind: 'knotting', t0: 11000, t1: 15000, params: { mode: 'single' } }, { id: 's1', kind: 'spurt', t0: 21000, t1: 21000 }, { id: 't1', kind: 'throb', t0: 27000, t1: 27000 }] };
  const d = appDocFrom(parse(JSON.stringify(v2)).doc ?? parse(JSON.stringify(v2)));
  const by = (k) => d.fx.filter((e) => e.kind === k);
  assert.deepEqual(by('knotting').map((e) => [e.id, e.t0, e.t1]), [['k1', 11460, 14460]], 'a span with its tied effect IS that modifier (one, not two); a One knot is a 3 s Tie at its pop');
  assert.deepEqual(by('orgasm').map((e) => [e.t0, e.t1, !!e.muted]), [[20000, 25000, true]], 'a span with no effect: a muted modifier (it plays as before)');
  assert.deepEqual(by('insertion').map((e) => [e.t0, e.t1, !!e.muted, fxParams(e).to]), [[0, 10000, false, 0]], 'the insertion tag: a Push in over its span');
  assert.equal(by('spurt').length, 1);
  assert.ok(by('throbbing').some((e) => e.t1 > e.t0 && e.t1 - e.t0 < 1000), 'a throb one-shot: a throbbing range one beat long');
  assert.ok(by('throbbing').some((e) => e.t0 === 26000 && e.muted), 'the throbbing span: a muted modifier');
  const tags = d.shots.flatMap((s) => s.tags || []);   // Task 2.3: an old file's scene data is dropped; its shots carry no tag
  assert.ok(!tags.some((t) => typeof t === 'object' || t === 'insertion'), JSON.stringify(tags));
  assert.ok(!tags.includes('-orgasm'), "the detection's removal goes: the detection is a suggestion now, never a tag (paw-8b4h)");
  assert.match(d.project.converted, /its 6 effects and modifier spans are effects now/i);
});

test('an older project (format 3) opens: Insertion / Pull-out are Push in / Pull out (their timing kept), Climax run-in is dropped, a note says so', () => {
  const v3 = { format: 'pawproj', version: 3, axes: { stroke: [[0, 50], [40000, 50]] }, modifiers: [
    { id: 'i', kind: 'insertion', t0: 1000, t1: 5000, params: { to: 12, arrive: 0.7, easeIn: 0.3 } },
    { id: 'p', kind: 'pullout', t0: 6000, t1: 9000 },
    { id: 'c', kind: 'climax', t0: 10000, t1: 20000, params: { lo: 10 } },
    { id: 'o', kind: 'orgasm', t0: 21000, t1: 30000, params: { rampIn: 0.4, edgeMs: 2000 } }] };
  const d = appDocFrom(parse(JSON.stringify(v3)));
  assert.deepEqual(d.fx.map((e) => [e.id, e.kind]), [['i', 'insertion'], ['p', 'pullout'], ['o', 'orgasm']]);
  assert.deepEqual(d.fx[0].params, { to: 12, popAt: 0.7 }, 'its own depth and arrival; the eases are gone');
  assert.equal(fxParams(d.fx[1]).to, 100);
  assert.deepEqual(d.marks.filter((m) => m.kind === 'mod').map((m) => [m.tag, d.fx.find((e) => e.on === m.id)?.id]), [['insertion', 'i'], ['pullout', 'p'], ['orgasm', 'o']], 'on the Actions row');
  assert.match(d.project.converted, /1 Climax run-in modifier dropped/);
  assert.ok(isFinite(applyFx(d.axes.stroke, d.fx).length), 'it plays');
  assert.equal(JSON.parse(serialize(d, { savedAt: '2026-11-19T00:00:00.000Z' })).version, 5, 'saved as format 5');
});

// ---- the app half: Accept writes the base only, the toggle and Flatten are single undo steps ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, R, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  R = await server.ssrLoadModule('/src/features/timeline/commands-range.js');
  T = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());
const mkApp = ({ scenes: sc0 = scenes, ...d } = {}) => {
  // the three scenes are the same action kept apart: one base mark each (Task 2.4: test/timeline-fixtures.mjs docT)
  const app = M.createMockApp({ doc: { axes: { stroke: base }, ...docT(sc0), fx: [spurt], ...d }, keys: false });
  app.toast = () => {};
  T.bindApp(app);
  return app;
};

test('Autorange on / off: one undo step each, the final follows, off = the effects on the raw points', () => {
  const app = mkApp(), F = () => app.finishEnv && finalScript(app.doc, 'stroke', app.finishEnv());
  const raw = F();
  assert.deepEqual(raw, applyFx(base, [spurt], fxCtxOf(app.finishEnv())), 'the modifiers under the app\'s speed limit and frames (paw-r9nh)');
  assert.equal(R.setAutorange(app, true), true);
  assert.equal(app.doc.finish.autorange, true);
  assert.ok(app.doc.finish.policy, 'the policy it started with is kept in the project');
  assert.notDeepEqual(F(), raw);
  assert.equal(app.doc.axes.stroke, base, 'the points are untouched');
  app.undo();
  assert.ok(!app.doc.finish?.autorange);
  assert.deepEqual(F(), raw);
});

test('a band drag edits scene data only (the pass follows); steering a band turns the pass on', () => {
  const app = mkApp();
  const g = app.begin('drag');
  R.writeSceneRange(app, 0, { lo: 50, hi: 60 });
  g.commit();
  assert.equal(app.doc.finish.autorange, true);
  assert.deepEqual(app.doc.marks.find((m) => m.kind === 'base').range, { lo: 50, hi: 60, lo1: 50, hi1: 60 }, 'on the base mark under shot 1');
  assert.equal(app.doc.axes.stroke, base);
  const out = finalScript(app.doc, 'stroke', app.finishEnv()).filter((p) => p.at > 500 && p.at < 19000);
  assert.ok(out.every((p) => p.pos >= 50 && p.pos <= 60), 'S1 inside its band');
});

test('Flatten (everything): the final into the points, layers cleared, what plays unchanged; one undo step', () => {
  const app = mkApp({ finish: { autorange: true } });
  const want = finalScript(app.doc, 'stroke', app.finishEnv());
  const n = app.history.entries.length;
  assert.ok(R.flatten(app, null) > 0);
  assert.equal(app.history.entries.length, n + 1);
  assert.deepEqual(app.doc.axes.stroke, want);
  assert.equal(app.doc.finish.autorange, false);
  assert.ok(app.doc.fx.every((e) => e.baked));
  assert.deepEqual(finalScript(app.doc, 'stroke', app.finishEnv()), want, 'plays the same');
  app.undo();
  assert.equal(app.doc.axes.stroke, base);
  assert.equal(app.doc.finish.autorange, true);
});

test('Flatten with Make loop on: the end joined to the start is in the points now, and is not joined a second time', () => {
  for (const range of [null, { t0: 45000, t1: 50000 }]) {
    const app = mkApp({ fx: [], finish: { autorange: true, loop: true } }), end = () => finalScript(app.doc, 'stroke', app.finishEnv()).filter((p) => p.at > 41000);
    const want = end();
    R.flatten(app, range);
    assert.deepEqual(end(), want, 'the end plays the same');
    assert.ok(!app.doc.finish.loop);
    app.undo();
    assert.equal(app.doc.finish.loop, true);
  }
  const app = mkApp({ fx: [], finish: { autorange: true, loop: true } });
  R.flatten(app, { t0: 25000, t1: 30000 });
  assert.equal(app.doc.finish.loop, true, 'a stretch before the end leaves it on');
});

test('Flatten a range: snapped to whole scenes, that stretch left as it is, the rest still live', () => {
  const app = mkApp({ fx: [], finish: { autorange: true } });
  const want = finalScript(app.doc, 'stroke', app.finishEnv());
  R.flatten(app, { t0: 25000, t1: 30000 });
  assert.deepEqual([app.doc.finish.bands, app.doc.finish.baked.map((b) => [b.t0, b.t1])], [[], [[20000, 40000]]], 'paw-vz02u: the pass leaves the stretch alone, the bands stay as they were');
  assert.equal(app.doc.finish.autorange, true);
  const now = finalScript(app.doc, 'stroke', app.finishEnv());
  // paw-1292.9: the Joins on the two edge cuts stay live (owner: parametric until baked) and act once: the span got the points
  // as they were before them
  assert.deepEqual(app.doc.finish.joins?.baked ?? [], [], 'the edge joins are not baked');
  assert.deepEqual(now, want, 'what plays is unchanged');
  assert.deepEqual(app.doc.axes.stroke.filter((p) => p.at < 20000), base.filter((p) => p.at < 20000), 'S1 points untouched (still ranged live)');
});

test('paw-2ud in the app: split at the playhead, merge back, reset; each one undo step; orphans dropped with an undo toast', () => {
  const app = mkApp({ fx: [], finish: { autorange: true } }), n0 = app.history.entries.length;
  assert.ok(R.splitBand(app, 10000));
  assert.deepEqual(app.doc.finish.bands.map((b) => [b.t0, b.t1]), [[0, 9999], [10000, 19999]]);
  assert.equal(app.history.entries.length, n0 + 1);
  const env = R.envOf(app), p = env.pieces.find((q) => q.t0 === 0);
  assert.ok(R.mergeBand(app, p, 't1'));
  assert.equal(R.envOf(app).pieces.filter((q) => q.t1 <= 20000).length, 1);
  assert.equal(app.history.entries.length, n0 + 2);
  R.resetBand(app, 'all');
  assert.deepEqual(app.doc.finish.bands, []);
  // a hand piece in a scene that goes away
  R.splitBand(app, 50000);
  const toasts = []; app.toast = (m, k, o) => toasts.push({ m, o });
  app.transact('delete scene', () => { app.doc.shots = app.doc.shots.slice(0, 2); });
  assert.equal(R.dropOrphans(app), 2);
  assert.deepEqual(app.doc.finish.bands, []);
  assert.match(toasts[0].m, /2 hand-made/);
  toasts[0].o.action.run();
  assert.equal(app.doc.finish.bands.length, 2, 'the toast undoes the drop');
});

test('with Autorange off, a deleted shot or a reset of the bands leaves it off: what plays stays the points', () => {
  const off = () => { const app = mkApp({ fx: [], finish: { autorange: true, joins: { off: true } } }); R.splitBand(app, 50000); R.setAutorange(app, false); return app; };
  const app = off();
  app.transact('delete scene', () => { app.doc.shots = app.doc.shots.slice(0, 2); });
  assert.equal(R.dropOrphans(app), 2);
  assert.equal(app.doc.finish.autorange, false);
  assert.deepEqual(app.doc.finish.bands, []);
  const app2 = off(), was = finalScript(app2.doc, 'stroke', app2.finishEnv());
  R.resetBand(app2, 'all');
  assert.equal(app2.doc.finish.autorange, false);
  assert.deepEqual(app2.doc.finish.bands, []);
  assert.deepEqual(finalScript(app2.doc, 'stroke', app2.finishEnv()), was);
});

test('Back to auto: this action leaves the next action alone: its hand-shaped band and its Bake', () => {
  // two actions that touch at 20 s, the second with a band shaped by hand
  const two = [sc(0, 20000, PEN), sc(20000, 40000, ['oral', 'penetration'])];
  const mk = () => mkApp({ scenes: two, fx: [], finish: { autorange: true, joins: { off: true } } });
  const at = (app, t) => R.envOf(app).pieces.find((q) => t >= q.t0 && t <= q.t1);
  const app = mk();
  R.editOv(app, 'shape', (ov, env) => moveLevel(ov, env, at(app, 30000), 'hi', -30));
  const was = structuredClone(app.doc.finish.bands), final = finalScript(app.doc, 'stroke', app.finishEnv()).filter((p) => p.at >= 21000);
  assert.equal(was[0].t0, 20000);
  R.resetBand(app, 'scene', at(app, 10000));
  assert.deepEqual(app.doc.finish.bands, was);
  assert.deepEqual(finalScript(app.doc, 'stroke', app.finishEnv()).filter((p) => p.at >= 21000), final);
  // the second one baked
  const b = mk();
  R.flatten(b, { t0: 20000, t1: 40000 });
  assert.deepEqual(b.doc.finish.baked.map((x) => [x.t0, x.t1]), [[20000, 40000]]);
  R.resetBand(b, 'scene', at(b, 10000));
  assert.deepEqual((b.doc.finish.baked ?? []).map((x) => [x.t0, x.t1]), [[20000, 40000]]);
});

test('paw-2lp7.4: an old fill on an off-screen shot is the bridge now (not a fill); paw-x7w7: it plays live, and Flatten writes it with what plays', async () => {
  const TS = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const gapped = base.filter((p) => p.at < 20000 || p.at >= 26000);
  // Task 2.4: the off-screen shot is a cutaway (shotlist.js shotsFromSaved) with the action marked across it, so it carries on
  const app = mkApp({ axes: { stroke: gapped }, scenes: [sc(0, 20000, PEN), sc(20000, 26000, [...PEN, 'offscreen'], { fill: 'both', join: true }), sc(26000, 60000, PEN, { join: true })], fx: [], finish: { autorange: true } });
  const tr = TS.trackingFor(app);
  app.tracking = tr;
  assert.deepEqual([app.doc.shots[1].cutaway, app.doc.shots[1].fill], ['scene', undefined], 'the old fill is read as what it was for: the off-screen bridge (a cutaway)');
  assert.deepEqual(tr.fillsOn('stroke'), []);
  const b = tr.bridges.find((x) => x.t0 === 20000);
  assert.ok(b?.script.length >= 8 && b.mode === 'carry', 'the bridge waits, carried from both sides');
  const S = await server.ssrLoadModule('/src/lib/script-of.js'), F = await server.ssrLoadModule('/src/lib/finish.js');
  assert.ok(S.scriptOf(app, 'stroke').filter((p) => p.at > 20000 && p.at < 26000).length >= 8, 'the bridge is in the script (live)');
  const plays = F.finalOf(app);
  R.flatten(app, null);
  assert.ok(app.doc.axes.stroke.filter((p) => p.at > 20000 && p.at < 26000).length >= 8, 'Flatten writes what plays: the live bridge is baked with it');
  assert.deepEqual(app.doc.axes.stroke, plays, 'what plays does not change');
});
