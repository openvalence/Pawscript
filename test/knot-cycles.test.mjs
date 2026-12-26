// paw-x11iy (owner: "if it's one knot I am gonna use tie or untie, knotting is knotting"): a Knotting is knot cycles on the
// real strokes; one knot in / out is a Tie / Untie; an old project's Knottings load as cycles, a hand-set one as a Tie / Untie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, baseTurns, knotMode, knotInKeys, fxParams } from '../src/lib/fx.js';
import { turnsIn } from '../src/lib/edit/strokes.js';
import { makeMod } from '../src/features/timeline/mods.js';
import { ownedFxFor, knotsAsCycles, spanOf, knotMoment } from '../src/features/timeline/owned-fx.js';
import { trackedBy } from '../src/features/timeline/mods-tracked.js';
import { measureOf } from '../src/features/timeline/mod-runs.js';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { serialize, parse } from '../src/lib/io/project.js';

const saw = (t1, per, lo = 15, hi = 85) => { const s = []; for (let t = 0, i = 0; t <= t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const FAST = saw(30000, 500);   // a stroke a second
/** A slow push 100 -> 10 over 10..20 s, a point every 250 ms; wig: times that jump up 6 (a tracker wiggle: 2 turns each). */
function push(wig = []) {
  const s = [{ at: 0, pos: 100 }, { at: 10000, pos: 100 }];
  for (let t = 10250; t < 20000; t += 250) s.push({ at: t, pos: Math.round(100 - (90 * (t - 10000)) / 10000) + (wig.includes(t) ? 6 : 0) });
  return [...s, { at: 20000, pos: 10 }, { at: 30000, pos: 10 }];
}
const inside = (s, a, b) => s.filter((p) => p.at > a && p.at < b);

test('a Knotting is knot cycles whatever its span; a Tie is one knot in, an Untie one knot out', () => {
  for (const [t0, t1] of [[10000, 13000], [10000, 18000], [10000, 20000]]) {
    const mark = { id: 'm', kind: 'mod', tag: 'knotting', t0, t1 }, e = ownedFxFor(mark, () => 'k');
    assert.equal(knotMode(e.params), 'cycles', `${t1 - t0} ms`);
    assert.ok(baseTurns(applyFx(FAST, [e]), t0, t1).length >= baseTurns(FAST, t0, t1).length, `${t1 - t0} ms: a knot cycle on every stroke`);
  }
  assert.deepEqual(makeMod('k', 'knotting', 0, 4000).params, {}, 'Shift+A, nothing tracked yet: cycles');
  const tie = ownedFxFor({ id: 't', kind: 'moment', tag: 'tie', t0: 12000 }, () => 'k'), untie = ownedFxFor({ id: 'u', kind: 'moment', tag: 'untie', t0: 12000 }, () => 'k');
  assert.deepEqual([knotMode(tie.params), knotMode(untie.params)], ['single', 'unknot']);
  assert.ok(baseTurns(applyFx(FAST, [tie]), tie.t0, tie.t1).length <= 3, 'a Tie over strokes: one knot');
});

test('only a Tie / Untie (or a push) takes its timing off the SAM shaft; a Knotting keeps its cycles', () => {
  const t = [], v = [], c = [];
  for (let ms = 0; ms <= 20000; ms += 33) { t.push(ms); v.push(ms < 6000 ? 0 : ms < 12000 ? (ms - 6000) / 6000 : 1); c.push(0.9); }
  const run = { id: 'r', channels: { sem_c1_penis_in: { t, v }, sem_c1_penis_in_conf: { t, v: c } } };
  const m = (params) => ({ id: 'k', kind: 'knotting', t0: 5000, t1: 15000, params, src: { run: 'r', ch: 'sem_c1_penis_in' } });
  assert.equal(trackedBy(m({}), run), null, 'Knotting: cycles, no fit');
  assert.equal(trackedBy(m({ mode: 'single' }), run).params.mode, 'single', 'Tie: fitted');
  assert.equal(measureOf(m({}), run), null, 'Knotting: its cycles stay, no measured depth');
  assert.ok(measureOf(m({ mode: 'single' }), run), 'Tie: the measured depth plays');
});

test('knot cycles follow real strokes: clean strokes as before, tracker wiggles on a slow push make no cycles of their own', () => {
  // clean strokes: the turns the cycles follow are every turn (what baseTurns gave them before), so the cycles are today's
  for (const s of [FAST, saw(30000, 1500), saw(30000, 300, 40, 60)]) assert.deepEqual(turnsIn(s, 7000, 23000), baseTurns(s, 7000, 23000));
  const k = { id: 'k', kind: 'knotting', t0: 10000, t1: 20000, params: {} };
  assert.ok(baseTurns(push([12000, 15000, 17500]), 7000, 23000).length >= 6, 'the wiggles are turns to the plain turn finder');
  const clean = applyFx(push(), [k]), noisy = applyFx(push([12000, 15000, 17500]), [k]);
  assert.deepEqual(inside(noisy, 10000, 20000), inside(clean, 10000, 20000), 'the wiggly push plays the clean push\'s cycles');
  // no strokes under it: the recipe's own rate, evenly (rate 1.85: a cycle every ~0.8 s)
  const tops = baseTurns(clean, 10500, 19500).filter((x) => x.kind === 'top').map((x) => x.at), gaps = tops.slice(1).map((x, i) => x - tops[i]);
  assert.ok(tops.length >= 9, `${tops.length} cycles`);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 100, `even: ${gaps}`);
});

test('knotsAsCycles: an old Knotting plays cycles; a hand-set One knot / Unknot becomes a Tie / Untie at its pop; pushes, Ties stay', () => {
  const marks = [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 14000, mode: 'blend' }, { id: 'm2', kind: 'mod', tag: 'knotting', t0: 20000, t1: 22000, mode: 'blend' },
    { id: 'm3', kind: 'mod', tag: 'knotting', t0: 30000, t1: 32000, mode: 'blend' }, { id: 'm4', kind: 'mod', tag: 'knotting', t0: 40000, t1: 41000, mode: 'blend' },
    { id: 'm5', kind: 'mod', tag: 'knotting', t0: 50000, t1: 60000, mode: 'blend' }, { id: 'tie', kind: 'moment', tag: 'tie', t0: 70000 }];
  const fx = [
    { id: 'a', kind: 'knotting', t0: 10000, t1: 14000, params: { mode: 'single' }, on: 'm1' },   // the old 8 s rule's
    { id: 'b', kind: 'knotting', t0: 20000, t1: 22000, params: { mode: 'single', popAt: 0.6, push: 0.4, settle: 0.2, popDepth: 34 }, on: 'm2', baked: true },   // Fit
    { id: 'c', kind: 'knotting', t0: 30000, t1: 32000, params: { mode: 'unknot' }, on: 'm3' },   // picked
    { id: 'd', kind: 'insertion', t0: 40000, t1: 41000, params: { to: 0 }, on: 'm4' },   // a Push in
    { id: 'e', kind: 'knotting', t0: 50000, t1: 60000, params: { mode: 'cycles', hi: 90 }, on: 'm5' },
    { id: 'f', kind: 'knotting', t0: 68500, t1: 71500, params: { mode: 'single', popAt: 0.5, knotIn: 40 }, on: 'tie' },
  ];
  const r = knotsAsCycles(marks, fx), by = (id) => r.fx.find((x) => x.id === id);
  assert.deepEqual([r.cycles, r.ties], [1, 2]);
  assert.deepEqual(by('a').params, {}, 'the 8 s rule\'s One knot: cycles');
  assert.deepEqual(by('d'), fx[3], 'a push stays');
  assert.deepEqual(by('e').params, { hi: 90 }, 'cycles stay cycles, their levels kept');
  assert.equal(by('f'), fx[5], 'a Tie stays');
  const tb = r.marks.find((m) => m.id === by('b').on), tc = r.marks.find((m) => m.id === by('c').on);
  assert.deepEqual([tb.kind, tb.tag, tb.t0], ['moment', 'tie', 21200], 'at its pop (20 s + 0.6 x 2 s)');
  assert.deepEqual([tc.tag, tc.t0], ['untie', 30980]);
  assert.deepEqual([by('b').t0, by('b').t1], spanOf(tb));
  assert.deepEqual(by('b').params, { mode: 'single', push: 0.267, pressTakes: 0.113, settle: 0.133, pullOut: 0.133, popAt: 0.5 }, 'every leg the same ms on the 3 s Tie; popDepth (no such param) dropped');
  assert.equal(by('b').baked, true, 'its flags kept');
  assert.ok(!r.marks.some((m) => ['m2', 'm3'].includes(m.id)), 'their Knotting marks go');
  assert.deepEqual(knotsAsCycles(r.marks, r.fx).fx, r.fx, 'once');
});

test('an old project loads with its Knottings as cycles and its hand-set knot as a Tie (appDocFrom), and says so', () => {
  const d = { media: null, axes: { stroke: FAST }, bookmarks: [], loops: [], ghosts: [], shots: [{ start_ms: 0, end_ms: 30000 }],
    marks: [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 13000, mode: 'blend' }, { id: 'm2', kind: 'mod', tag: 'knotting', t0: 20000, t1: 22000, mode: 'blend' }],
    fx: [{ id: 'a', kind: 'knotting', t0: 10000, t1: 13000, params: { mode: 'single' }, on: 'm1' }, { id: 'b', kind: 'knotting', t0: 20000, t1: 22000, params: { mode: 'single', push: 0.3 }, on: 'm2' }] };
  const back = appDocFrom(parse(serialize(projectDoc(d))).doc ?? parse(serialize(projectDoc(d))));
  assert.deepEqual(back.fx.find((e) => e.id === 'a').params, {});
  const b = back.fx.find((e) => e.id === 'b'), m = back.marks.find((x) => x.id === b.on);
  assert.deepEqual([m.kind, m.tag, m.t0], ['moment', 'tie', 20980]);
  const again = appDocFrom(parse(serialize(projectDoc({ ...d, fx: back.fx, marks: back.marks }))).doc ?? parse(serialize(projectDoc({ ...d, fx: back.fx, marks: back.marks }))));
  assert.doesNotMatch(again.project.converted ?? '', /Knotting/, 'saved since: its Knottings (no mode) are not counted again');
  assert.match(back.project.converted, /1 Knotting modifier plays a knot cycle on every stroke now; 1 Knotting modifier with a hand-set knot is a 3 s Tie or Untie at its pop now/);
});

test('a Knotting over a sparse base (a hold, a baked script: under 2 points in its span) still plays its cycles', () => {
  const sparse = [{ at: 0, pos: 100 }, { at: 9000, pos: 90 }, { at: 15000, pos: 10 }, { at: 30000, pos: 10 }];
  for (const s of [sparse, [...sparse.slice(0, 2), { at: 12000, pos: 50 }, ...sparse.slice(2)]]) {
    const o = applyFx(s, [{ id: 'k', kind: 'knotting', t0: 10000, t1: 14000, params: {} }]);
    const tops = baseTurns(o, 10000, 14000).filter((x) => x.kind === 'top').length;
    assert.ok(tops >= 4, `${s.length} points: ${tops} cycles over 4 s at the default rate`);
  }
});

test('small real strokes next to big ones keep their cycles: the stroke threshold is the span\'s own travel', () => {
  const mix = [...saw(10000, 500, 10, 90), ...saw(10000, 400, 47, 53).map((p) => ({ at: p.at + 10400, pos: p.pos })), ...saw(10000, 500, 10, 90).map((p) => ({ at: p.at + 21000, pos: p.pos }))];
  const tops = (s) => baseTurns(s, 10400, 20400).filter((x) => x.kind === 'top').length;
  // master's cycles (on every base turn) gave 14 tops here; the old 3 s context dropped the 47 <-> 53 strokes to the default rate (12)
  assert.equal(tops(applyFx(mix, [{ id: 'k', kind: 'knotting', t0: 10400, t1: 20400, params: {} }])), 14);
});

test('knotsAsCycles on a file from before: auto Knottings are counted, one with its knot-in set by hand is a Tie', () => {
  const marks = [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 12000, mode: 'blend' }, { id: 'm2', kind: 'mod', tag: 'knotting', t0: 20000, t1: 30000, mode: 'blend' }];
  const fx = [{ id: 'a', kind: 'knotting', t0: 10000, t1: 12000, params: { push: 0.3, popAt: 0.7 }, on: 'm1' }, { id: 'b', kind: 'knotting', t0: 20000, t1: 30000, params: { hi: 90 }, on: 'm2' }];
  const r = knotsAsCycles(marks, fx, { auto: true }), a = r.fx.find((e) => e.id === 'a'), t = r.marks.find((m) => m.id === a.on);
  assert.deepEqual([r.cycles, r.ties], [1, 1]);
  assert.deepEqual([t.kind, t.tag, t.t0, a.params.mode], ['moment', 'tie', 11400, 'single'], 'at its pop (10 s + 0.7 x 2 s)');
  assert.equal(r.fx.find((e) => e.id === 'b'), fx[1], 'a level set by hand: the cycles use it too, it stays a Knotting');
  assert.deepEqual(knotsAsCycles(marks, fx), { marks, fx, cycles: 0, ties: 0 }, 'a file saved since: a Knotting with no mode is cycles, nothing to say');
});

test('knotsAsCycles on a file from before: a no-mode Knotting the old rule played as cycles stays a Knotting, knot-in set or not', () => {
  // marked before tracking (stored no mode), a knot-in handle dragged while it showed One knot, then tracked: 20 s of strokes
  const marks = [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 30000, mode: 'blend' }];
  const fx = [{ id: 'a', kind: 'knotting', t0: 10000, t1: 30000, params: { push: 0.3 }, on: 'm1' }];
  const r = knotsAsCycles(marks, fx, { auto: true, base: FAST });
  assert.deepEqual([r.cycles, r.ties], [1, 0]);
  assert.equal(r.fx[0], fx[0], 'it played cycles: it stays, its push kept');
  assert.equal(r.marks, marks, 'its Knotting mark stays');
  // through the load: a file saved before the `knots` key
  const d = { media: null, axes: { stroke: FAST }, bookmarks: [], loops: [], ghosts: [], shots: [{ start_ms: 0, end_ms: 30000 }], marks, fx };
  let pd = parse(serialize(projectDoc(d))); pd = pd.doc ?? pd; delete pd.extra.knots;
  const back = appDocFrom(pd);
  assert.ok(back.marks.some((m) => m.id === 'm1' && m.tag === 'knotting'), 'its Knotting mark is kept on load');
  assert.deepEqual([back.fx[0].t0, back.fx[0].t1, back.fx[0].params], [10000, 30000, { push: 0.3 }]);
  assert.doesNotMatch(back.project.converted, /Tie/);
});

test('an old no-mode Knotting over LIVE strokes (a run, nothing baked) that played cycles stays a Knotting on load', () => {
  // paw-x7w7: tracked strokes play from the run (scriptOf = baked + live); the old rule counted those turns
  const marks = [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 30000, mode: 'blend' }];
  const fx = [{ id: 'a', kind: 'knotting', t0: 10000, t1: 30000, params: { push: 0.3 }, on: 'm1' }];
  const shots = [{ start_ms: 0, end_ms: 30000 }], run = { id: 'run1', name: 'run 1', color: '#000', script: FAST, visible: true, source: { kind: 'tracker' } };
  const tooOld = (pd) => { pd = pd.doc ?? pd; delete pd.extra.knots; return pd; };
  const kept = (pd, why) => {
    const back = appDocFrom(pd);
    assert.ok(back.marks.some((m) => m.id === 'm1' && m.tag === 'knotting'), `${why}: its Knotting mark is kept on load`);
    assert.deepEqual([back.fx[0].t0, back.fx[0].t1, back.fx[0].params], [10000, 30000, { push: 0.3 }], why);
    assert.doesNotMatch(back.project.converted, /Tie/, why);
  };
  // nothing baked, and only an earlier piece baked (an edit before the span): the run plays the Knotting's span
  const rr = [{ id: 'rr0', run: 'run1', t0: 0, t1: 8000, layer: 0 }, { id: 'rr1', run: 'run1', t0: 8000, t1: 30000, layer: 0 }];
  for (const stroke of [[], FAST.filter((p) => p.at < 5000)]) {
    const d = { media: null, axes: { stroke }, bookmarks: [], loops: [], ghosts: [run], shots, marks, fx, runRanges: rr };
    kept(tooOld(parse(serialize(projectDoc(d), { ghostScripts: true }))), `${stroke.length} baked points`);
  }
  // a project before ranges: the shot's link says which run played
  const pd = tooOld(parse(serialize(projectDoc({ media: null, axes: { stroke: [] }, bookmarks: [], loops: [], ghosts: [run], shots, marks, fx }), { ghostScripts: true })));
  pd.extra.links = { v: 1, scenes: [{ t0: 0, t1: 30000, run: 'run1', channel: 'primary' }] };
  kept(pd, 'links');
  // the same span played by nothing: the knot-in he set says it was his one knot (a Tie, as before)
  const none = tooOld(parse(serialize(projectDoc({ media: null, axes: { stroke: [] }, bookmarks: [], loops: [], ghosts: [run], shots, marks, fx }), { ghostScripts: true })));
  assert.match(appDocFrom(none).project.converted, /Tie/, 'no range, no link: nothing played there');
});

test('knotsAsCycles: two hand-set knots on the same ms are two Ties; a long one too slow for the 3 s Tie takes its timing', () => {
  const marks = [{ id: 'm1', kind: 'mod', tag: 'knotting', t0: 10000, t1: 12000, mode: 'blend' }, { id: 'm2', kind: 'mod', tag: 'knotting', t0: 10000, t1: 12000, mode: 'blend' },
    { id: 'm3', kind: 'mod', tag: 'knotting', t0: 20000, t1: 44000, mode: 'blend' }];
  const fx = [{ id: 'a', kind: 'knotting', t0: 10000, t1: 12000, params: { mode: 'single', push: 0.3 }, on: 'm1' },
    { id: 'b', kind: 'knotting', t0: 10000, t1: 12000, params: { mode: 'single', push: 0.35 }, on: 'm2' },
    { id: 'c', kind: 'knotting', t0: 20000, t1: 44000, params: { mode: 'single', push: 0.3, settle: 0.2, popAt: 0.7, knotIn: 40 }, on: 'm3' }];
  const r = knotsAsCycles(marks, fx), by = (id) => r.fx.find((e) => e.id === id), at = (id) => r.marks.find((m) => m.id === by(id).on);
  assert.deepEqual([r.cycles, r.ties], [0, 3]);
  assert.deepEqual([at('a').tag, at('a').t0, at('b').tag, at('b').t0], ['tie', 10980, 'tie', 10981], 'the second a ms on');
  assert.ok(!r.fx.some((e) => e.kind === 'knotting' && !knotMoment(e, r.marks) && e.params.mode), 'no Knotting left on One knot');
  assert.deepEqual([at('c').t0, by('c').params], [36800, { mode: 'single', knotIn: 40, popAt: 0.5 }], '7.2 s of push does not fit in 3 s: the Tie\'s own timing, its levels kept');
});

/** A knot's legs in ms (knotInKeys over its span, a 33 ms pop): push start -> catch -> pop, the settle, the pull-out's two
 *  legs; and whether the catch key is there. */
function legsMs(e) {
  const span = e.t1 - e.t0, ms = knotInKeys(fxParams(e), 100, 33 / span).map(([u]) => Math.round(u * span)), d = (i) => ms[i + 1] - ms[i];
  const catchKey = ms.length === 9;   // [0, u0, uP, a, b, c, q, q', 1]: with no catch, 8
  return catchKey ? { catchKey, approach: d(1), press: d(2), settle: d(4), pullOut: ms[8] - ms[6] } : { catchKey, push: ms[3] - ms[1] };
}

test('review 2: a hand-set One knot keeps every leg\'s ms on its Tie, its defaults too (P1 #2\'s shape keeps its catch)', () => {
  // P1 #2: 0.97 s, push and settle stored, the rest (pressTakes, pullOut) default
  const k = { id: 'a', kind: 'knotting', t0: 368167, t1: 369133, params: { mode: 'single', popAt: 0.41, push: 0.38, settle: 0.1, popDepth: 34 }, on: 'm' };
  const r = knotsAsCycles([{ id: 'm', kind: 'mod', tag: 'knotting', t0: k.t0, t1: k.t1, mode: 'blend' }], [k]), tie = r.fx[0];
  assert.equal(tie.t1 - tie.t0, 3000);
  const was = legsMs(k), now = legsMs(tie);
  assert.equal(now.catchKey, true, 'the catch key stays');
  for (const leg of ['approach', 'press', 'settle', 'pullOut']) assert.ok(Math.abs(now[leg] - was[leg]) <= 3, `${leg}: ${was[leg]} -> ${now[leg]} ms`);
});

test('review 2: a tuned leg longer than the Tie\'s half before / after its pop: the Tie\'s own timing, levels kept, never cut', () => {
  const mk = (id, t0, t1, params) => ({ id, kind: 'knotting', t0, t1, params, on: 'm' + id });
  const fx = [mk('a', 10000, 16000, { mode: 'single', push: 0.4, popAt: 0.6, knotIn: 40 }),   // a 2.4 s push: past the 1.5 s before the pop
    mk('b', 20000, 24000, { mode: 'single', popAt: 0.3, settle: 0.3 }),   // 1.2 s settle + 0.8 s default pull-out: past the 1.5 s after
    mk('c', 30000, 35000, { mode: 'unknot', pull: 0.4 }),   // a 2 s pull
    mk('d', 40000, 42000, { mode: 'single', push: 0.4, popAt: 0.6 })];   // fits
  const marks = fx.map((e) => ({ id: e.on, kind: 'mod', tag: 'knotting', t0: e.t0, t1: e.t1, mode: 'blend' })), r = knotsAsCycles(marks, fx), by = (id) => r.fx.find((e) => e.id === id);
  assert.deepEqual(by('a').params, { mode: 'single', knotIn: 40, popAt: 0.5 });
  assert.deepEqual(by('b').params, { mode: 'single', popAt: 0.5 });
  assert.deepEqual(by('c').params, { mode: 'unknot', popAt: 0.5 });
  assert.equal(by('d').params.push, 0.267, 'one that fits keeps its 800 ms push');
});

test('review 2: small strokes after big ones in one Knotting play their own cycles, as master did on every base turn', () => {
  // 5 s of 10 <-> 90, then 5 s of 47 <-> 53 at 2 Hz, one 10.25 s Knotting over both
  const at = (s, off) => s.map((p) => ({ at: p.at + off, pos: p.pos }));
  const mix = [...saw(9500, 500, 10, 90), ...at(saw(5000, 500, 10, 90), 10000), ...at(saw(5000, 250, 47, 53), 15250), ...at(saw(9000, 500, 10, 90), 20500)];
  const out = applyFx(mix, [{ id: 'k', kind: 'knotting', t0: 10000, t1: 20250, params: {} }]);
  const tops = baseTurns(out, 15250, 20250).filter((x) => x.kind === 'top').map((x) => x.at);
  assert.equal(tops.length, 10, 'a cycle on each of the 10 small strokes');
  assert.deepEqual(tops.slice(1).map((x, i) => x - tops[i]), Array(9).fill(500));
});

