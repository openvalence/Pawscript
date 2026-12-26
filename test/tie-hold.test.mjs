// Owner: "when tied the range needs to stay tied, and it needs to be autorange aware". After a Tie the stroke is held in the
// tied band (deep end .. the tie) until the Untie / a Knotting / the action's end, across cuts, Autorange on or off
// (read.js tiedSpans, autorange.js tieBand / tiePlan, finish.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript, fxCtxOf, actingJoins } from '../src/lib/finish.js';
import { rangePlan } from '../src/lib/autorange.js';
import { applyFx } from '../src/lib/fx.js';
import { posAt } from '../src/lib/core/script.js';
import { joinsOf, cutsOf, capSeams } from '../src/lib/join.js';
import { railLayout } from '../src/features/timeline/action-rail.js';
import { pawDocument, pawCheck, keysOf } from '../src/lib/paw/export.js';
import { tiedSpans } from '../src/features/timeline/read.js';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { base, moment, mod, shots, T, fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? 100 : 0 }); return s; };
const S = strokes(0, 30000);
const SHOTS = shots([10000, 10000, 10000]);   // cuts at 10 s and 20 s
let n = 0;
const own = (m, x = {}) => ({ ...ownedFxFor(m, () => `fx${n++}`), ...x });
const TIE = moment('tie', 5000), UNTIE = moment('untie', 15000);   // knots over 3.5..6.5 s and 13.5..16.5 s
/** finalScript over S with these marks / fx; autorange on or off. */
const docOf = (marks, fx, finish = {}) => ({ axes: { stroke: S }, fx, timeline: T({ shots: SHOTS, marks: normMarks(marks) }), finish });
const fin = (marks, fx, autorange = false, env = {}) => finalScript(docOf(marks, fx, { autorange }), 'stroke', env);
const inS = (s, a, b) => s.filter((p) => p.at > a && p.at < b);
const spread = (s) => Math.max(...s.map((p) => p.pos)) - Math.min(...s.map((p) => p.pos));

test('Autorange off: a Tie holds until the Untie, across a cut; small tugs, never a line; full strokes again after', () => {
  const out = fin([base('AN1', 0), TIE, UNTIE], [own(TIE), own(UNTIE)]);
  const tied = inS(out, 6500, 13500);
  assert.deepEqual(tied.map((p) => p.at), inS(S, 6500, 13500).map((p) => p.at), 'its rhythm kept (and the cut at 10 s crossed)');
  assert.ok(tied.every((p) => p.pos <= 15), `held in the tied band: ${tied.map((p) => p.pos)}`);
  assert.ok(spread(tied) >= 10, 'tugs, not a line');
  assert.ok(spread(inS(out, 16500, 30000)) >= 90, 'untied: the full range again');
  assert.ok(spread(inS(out, 0, 3500)) >= 90, 'before the Tie: untouched');
});

test('an Untie starts from the tied band: no jump into its pull', () => {
  const out = fin([base('AN1', 0), TIE, UNTIE], [own(TIE), own(UNTIE)]);
  const last = out.filter((p) => p.at <= 13500).at(-1), next = out.find((p) => p.at > 13500);
  assert.ok(last.pos <= 15, `the Untie starts in the band: ${last.pos}`);
  assert.ok(Math.abs(next.pos - last.pos) <= 2, `then held there before the pull, no jump to the tie level: ${last.pos} -> ${next.pos}`);
});

test('Autorange on: a Tie holds across a cut (the band no longer opens at the first cut after it)', () => {
  const PEN = ['anal', 'penetration'], scenes = [0, 1, 2].map((i) => ({ start_ms: i * 10000, end_ms: (i + 1) * 10000, tags: PEN }));
  const fx = [{ id: 'k', kind: 'knotting', t0: 7000, t1: 9000, params: { mode: 'single' } }];
  const tl = fromScenes(scenes, fx), plan = rangePlan(tl, S, { policy: { buildUp: 0 } });
  for (const i of [1, 2]) assert.ok(plan[i].pieces.length && plan[i].pieces.every((p) => p.tie && p.lo === 0 && p.hi === 15), `S${i + 1}: tied the whole shot`);
  assert.match(plan[1].reason, /tied: held at 0–15/);
  const out = finalScript({ axes: { stroke: S }, fx: tl.fx, timeline: { ...tl, fx: undefined }, finish: { autorange: true } });
  const after = inS(out, 9500, 30000);
  assert.ok(after.every((p) => p.pos <= 15 + 8) && spread(after) >= 8, `ranged and tied past both cuts: ${spread(after)}`);
});

test('a Knotting ends the tied state; the strokes after it are free again', () => {
  const K = mod('knotting', 12000, 14000), marks = [base('AN1', 0), TIE, K];
  const [s] = tiedSpans(T({ shots: SHOTS, marks: normMarks(marks), fx: [own(TIE), own(K)] }));
  assert.deepEqual([s.t0, s.t1, s.holds], [5000, 12000, [[6500, 12000]]]);
  const out = fin(marks, [own(TIE), own(K)]);
  assert.ok(inS(out, 6500, 12000).every((p) => p.pos <= 15));
  assert.ok(spread(inS(out, 14500, 30000)) >= 90);
});

test('the action changing ends it; the same action split at a cut carries it', () => {
  const changed = [base('AN1', 0), base('HA1', 10000), TIE], out = fin(changed, [own(TIE)]);
  assert.deepEqual(tiedSpans(T({ shots: SHOTS, marks: normMarks(changed), fx: [own(TIE)] })).map((s) => [s.t1, s.holds]), [[10000, [[6500, 10000]]]]);
  assert.ok(inS(out, 6500, 10000).every((p) => p.pos <= 15));
  assert.ok(spread(inS(out, 10500, 30000)) >= 90, 'a new action: free');
  const split = [base('AN1', 0), base('AN1', 10000), TIE];
  assert.deepEqual(tiedSpans(T({ shots: SHOTS, marks: normMarks(split), fx: [own(TIE)] })).map((s) => s.holds), [[[6500, 30000]]], 'the same action: tied on');
});

test('his range override on the action wins over the hold; a muted Tie does nothing', () => {
  for (const range of [{ lo: 40, hi: 90 }, { off: true }]) {
    const marks = [base('AN1', 0, { range }), TIE];
    assert.deepEqual(tiedSpans(T({ shots: SHOTS, marks: normMarks(marks), fx: [own(TIE)] }))[0].holds, [], JSON.stringify(range));
    assert.ok(spread(inS(fin(marks, [own(TIE)]), 6500, 30000)) >= 90, `his band, not the hold: ${JSON.stringify(range)}`);
  }
  const muted = fin([base('AN1', 0), TIE, UNTIE], [own(TIE, { muted: true }), own(UNTIE)]);
  assert.deepEqual(tiedSpans(T({ shots: SHOTS, marks: normMarks([base('AN1', 0), TIE]), fx: [own(TIE, { muted: true })] })), []);
  assert.ok(spread(inS(muted, 6500, 13500)) >= 90, 'a muted Tie: no hold');
});

// ---- the review's findings (paw-b7rl9) ----

/** The chain as it was before the hold (Autorange off): base -> joins + modifiers -> the cap at every cut. */
const before = (d) => { const sh = d.timeline.shots, c = fxCtxOf({}); return capSeams(applyFx(S, joinsOf(sh, d.finish.joins), c, d.fx), cutsOf(sh), c, null).out; };
const outside = (s, spans) => s.filter((p) => !spans.some(([a, b]) => p.at >= a && p.at <= b));

test('outside a tied stretch nothing changes: no hold = the chain as before, byte for byte; with one, only the hold and its knots', () => {
  const U = moment('untie', 15000), U2 = moment('untie', 15100), OFF = { joins: { off: true } };
  const none = {
    'an Untie with no Tie (joins off)': [[base('AN1', 0), U], [own(U)], OFF],
    'an Untie with no Tie (joins on)': [[base('AN1', 0), U], [own(U)], {}],
    'an Untie with no Tie, a bottom before it': [[base('AN1', 0), U2], [own(U2)], OFF],
    'a Tie under his range, then an Untie': [[base('AN1', 0, { range: { lo: 40, hi: 90 } }), TIE, U], [own(TIE), own(U)], OFF],
    'a muted Tie, then an Untie': [[base('AN1', 0), TIE, U2], [own(TIE, { muted: true }), own(U2)], OFF],
  };
  for (const [name, [marks, fx, f]] of Object.entries(none)) {
    const d = docOf(marks, fx, f);
    assert.deepEqual(finalScript(d), before(d), name);
  }
  const some = {
    'a Tie, the action changes, an Untie later': [[base('AN1', 0), base('HA1', 10000), TIE, U], [own(TIE), own(U)]],
    'a Tie and an Untie': [[base('AN1', 0), TIE, U], [own(TIE), own(U)]],
    'a Tie at the end of the video': [[base('AN1', 0), moment('tie', 29000)], [own(moment('tie', 29000))]],
  };
  for (const [name, [marks, fx]] of Object.entries(some)) {
    const d = docOf(marks, fx, OFF), sp = tiedSpans({ ...d.timeline, fx });
    const knots = fx.filter((e) => sp.some((x) => x.edges.in === e.id || x.edges.out === e.id)).map((e) => [e.t0, e.t1]);
    const skip = [...sp.flatMap((x) => x.holds), ...knots];
    assert.deepEqual(outside(finalScript(d), skip), outside(before(d), skip), name);
  }
});

test('a quick Untie (its knot overlapping the Tie\'s) still ends the tied state', () => {
  const U = moment('untie', 6000), marks = [base('AN1', 0), TIE, U], fx = [own(TIE), own(U)];
  const [s] = tiedSpans(T({ shots: SHOTS, marks: normMarks(marks), fx }));
  assert.deepEqual([s.t1, s.holds], [6000, []]);
  assert.ok(spread(inS(fin(marks, fx), 8000, 30000)) >= 90, 'free after it');
});

test('a Tie under no action holds until the next action starts', () => {
  const A = moment('tie', 9000), marks = [base('AN1', 0, { t1: 8000 }), A, base('HA1', 15000)];
  assert.deepEqual(tiedSpans(T({ shots: SHOTS, marks: normMarks(marks), fx: [own(A)] })).map((s) => [s.t1, s.holds]), [[15000, [[10500, 15000]]]]);
});

test('Joins: none on a cut within a tied stretch, its edges included; the stroke after it plays at full range', () => {
  const marks = [base('AN1', 0), base('HA1', 10000), TIE], fx = [own(TIE)], d = docOf(marks, fx);   // tied 6.5..10 s, a cut at 10 s
  assert.deepEqual(actingJoins(d).map((j) => j.at), [20000], 'the Join at the hold\'s end goes');
  const out = finalScript(d);
  assert.ok(inS(out, 6500, 10000).every((p) => p.pos <= 15));
  assert.ok(Math.max(...inS(out, 10000, 11300).map((p) => p.pos)) >= 90, 'the first stroke after it: full range');
});

test('a shaft-measured Tie (muted as a curve in the acting list) holds with Autorange off as with it on', () => {
  const marks = [base('AN1', 0), TIE, UNTIE], fx = [own(TIE), own(UNTIE)];
  const out = fin(marks, fx, false, { mods: { of: fx, list: [{ ...fx[0], muted: true }, fx[1]] } });
  assert.ok(inS(out, 6500, 13500).every((p) => p.pos <= 15));
});

test('every hold gets its Tied band on the Actions row, an old knot with no Tie mark too (keyed by its knot)', () => {
  const t = T({ shots: SHOTS, marks: normMarks([base('AN1', 0)]), fx: [{ id: 'k', kind: 'knotting', t0: 3500, t1: 6500, params: { mode: 'single' } }] });
  const L = railLayout(t, { view: { start: 0, span: 30000 }, w: 1000 });
  assert.deepEqual(L.items.filter((i) => i.kind === 'tied').map((i) => [i.id, i.tie]), [['tiedk', null]]);
});

test('no Tie, Autorange off: the pass is skipped (the base itself back)', () => {
  assert.equal(finalScript(docOf([base('AN1', 0)], [], { joins: { off: true } })), S);
});

test('on a machine floor the Untie starts from the band (Autorange on), no drop to the tie level', () => {
  const PEN = ['anal', 'penetration'], scenes = [0, 1, 2].map((i) => ({ start_ms: i * 10000, end_ms: (i + 1) * 10000, tags: PEN }));
  const fx = [{ id: 'k', kind: 'knotting', t0: 3500, t1: 6500, params: { mode: 'single', popAt: 0.5 } }, { id: 'u', kind: 'knotting', t0: 13500, t1: 16500, params: { mode: 'unknot', popAt: 0.5 } }];
  const tl = fromScenes(scenes, fx), out = finalScript({ axes: { stroke: S }, fx, timeline: { ...tl, fx: undefined }, finish: { autorange: true, joins: { off: true }, policy: { device: 'machine', floor: 20 } } });
  const last = out.filter((p) => p.at <= 13500).at(-1), next = out.find((p) => p.at > 13500);
  assert.ok(last.pos >= 20 && Math.abs(next.pos - last.pos) <= 2, `${last.pos} -> ${next.pos}`);
});

test('an orgasm while still tied plays in the tied band, and the paw export still adds up', () => {
  const marks = [base('AN1', 0), TIE], fx = [own(TIE), { id: 'o', kind: 'orgasm', t0: 15000, t1: 25000, params: {} }, { id: 's', kind: 'spurt', t0: 20000, t1: 20000 }];
  for (const autorange of [false, true]) {
    const d = { ...docOf(marks, fx, { autorange, joins: { off: true } }), loops: [], media: { durationMs: 30000 } }, out = finalScript(d);
    // paw-mxn5j: the spurt's kicks (20000..20480) ride on the band, up to its first kick (25) over it
    const kick = (p) => p.at >= 20000 && p.at <= 20480;
    assert.ok(inS(out, 15000, 25000).every((p) => p.pos <= (kick(p) ? 50 : 25)), `in the band: ${inS(out, 15000, 25000).map((p) => p.pos)}`);
    const { doc } = pawDocument(d), want = keysOf(out);
    assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length }, `autorange ${autorange}`);
  }
});

// ---- paw-lx3yf: whatever lies over a tied stretch, the line stays at the deep end until the knot pops out ----

const KINDS = {
  throbbing: [{}, { mix: 100 }, { dir: 'swell', mix: 60, amount: 25 }], winking: [{}], tremolo: [{}, { depth: 40 }], grind: [{}, { at: 60 }], shudder: [{}],
  orgasm: [{}, { lo: 30, hi: 30 }], smooth: [{}, { window: 1500 }], amplitude: [{ factor: 2.5 }, { factor: 2, pivot: 'mean' }], offset: [{ amount: 30 }],
  shape: [{ lo: 0, hi: 100 }, { lo: 20, hi: 70, accelIn: 0.5 }, { dwellTop: 0.3 }], slap: [{}], bumping: [{}], timeShift: [{ dt: -300 }, { dt: 300 }], humanize: [{}],
};
const SPANS = { 'inside the tie': [8000, 11000], 'into the Untie': [11000, 14500], 'to just past the pop': [11000, 15100], 'past the Untie': [11000, 18000],
  'from inside the Untie': [14000, 18000], 'from before the Tie': [2000, 9000], 'from inside the Tie': [5500, 9000], 'over all of it': [0, 29000] };
const outmost = (s, a, b) => { let m = 0; for (let t = a; t <= b; t += 10) m = Math.max(m, posAt(s, t)); return m; };
test('paw-lx3yf: no modifier over a tied stretch lifts the line before the knot pops out, over any edge of it, at any stroke length', () => {
  for (const half of [400, 830, 900]) for (const autorange of [false, true]) for (const untie of [true, false]) {
    // 900: a stroke turns right on the frame where the tied stretch ends (13.5 s)
    const marks = normMarks(untie ? [base('AN1', 0), TIE, UNTIE] : [base('AN1', 0), TIE]), knots = untie ? [own(TIE), own(UNTIE)] : [own(TIE)];
    const run = (fx) => finalScript({ axes: { stroke: strokes(0, 30000, half) }, fx, timeline: T({ shots: SHOTS, marks }), finish: { autorange, joins: { off: true } } });
    const alone = run(knots), pull = outmost(alone, 13500, 14950);
    assert.ok(outmost(alone, 6500, 13500) <= 15, 'the knots alone');
    for (const [kind, list] of Object.entries(KINDS)) for (const params of list) for (const [where, [t0, t1]] of Object.entries(SPANS)) {
      const out = run([...knots, { id: 'e', kind, t0, t1, params }]), name = `${kind} ${JSON.stringify(params)} ${where}, half ${half}, autorange ${autorange}, ${untie ? 'an' : 'no'} Untie`;
      assert.ok(outmost(out, 6500, 13500) <= 17, `${name}: ${outmost(out, 6500, 13500)}`);
      if (untie) {
        assert.ok(outmost(out, 13500, 14950) <= Math.max(pull, 30), `${name}, the pull before the pop: ${outmost(out, 13500, 14950)}`);
        assert.ok(outmost(out, 15000, 16500) >= 60 || t1 > 16500, `${name}: the pop still comes`);
      }
    }
  }
});
test('paw-lx3yf: a modifier over a tied stretch still shows: its strokes keep their shape in the band, never a line; outside it plays as it did', () => {
  const marks = [base('AN1', 0), TIE, UNTIE], knots = [own(TIE), own(UNTIE)], e = (kind, t0, t1, params = {}) => ({ id: 'e', kind, t0, t1, params });
  for (const x of [e('grind', 8000, 12000), e('offset', 8000, 12000, { amount: 30 }), e('shape', 8000, 12000, { lo: 0, hi: 100 }), e('tremolo', 8000, 12000)])
    assert.ok(spread(inS(fin(marks, [...knots, x]), 9000, 11000)) >= 10, `${x.kind}: ${JSON.stringify(inS(fin(marks, [...knots, x]), 9000, 11000).map((p) => p.pos))}`);
  // a Throbbing from the tied stretch on past the Untie: the free strokes after it are held at their own middle
  const after = inS(fin(marks, [...knots, e('throbbing', 11000, 24000)]), 18000, 22000);
  assert.ok(after.every((p) => p.pos >= 30 && p.pos <= 60), `${after.map((p) => p.pos)}`);
  // a modifier outside the tie: the same with the tie as the strokes alone give
  const far = e('amplitude', 20000, 26000, { factor: 0.5 });
  assert.deepEqual(inS(fin(marks, [...knots, far]), 19000, 29000), inS(fin([base('AN1', 0)], [far]), 19000, 29000));
});
