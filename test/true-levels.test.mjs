// paw-bu73p: a result whose positions are true (result.levels, flow-timing.js trueLevels) reaches the script as it is, whichever way
// it comes in; what he sets on it still applies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRun } from '../src/lib/runs.js';
import { arrivalShots, runDerives } from '../src/lib/rederive.js';
import { channelPatch, stitchPoints, defaultSignal, ownPass, keepOf, runFromGhost, CHANNEL_FIT } from '../src/lib/runs-channel.js';
import { canFuse } from '../src/lib/fusion.js';
import { canSource } from '../src/lib/signal-source.js';
import { finalScript } from '../src/lib/finish.js';
import { quietScript } from '../src/features/tracking/motion.js';
import { decodeRuns, encodeRuns } from '../src/lib/runs-file.js';

// three shots, each with a band of its own (shallow, deep, whole), a turn every 400 ms whose depth changes from stroke to stroke
const CUTS = [[0, 8000, 55, 95], [8000, 16000, 5, 40], [16000, 24000, 0, 100]], END = 24000;
const SIG = CUTS.flatMap(([a, b, lo, hi]) => Array.from({ length: Math.floor((b - a - 200) / 400) + 1 }, (_, k) => {
  const w = (hi - lo) * 0.2 * (0.5 + 0.5 * Math.sin(k * 1.3));
  return [a + 200 + 400 * k, Math.round(k % 2 ? hi - w : lo + w)];
}));
const valAt = (t, pts = SIG) => { const j = pts.findIndex((p) => p[0] >= t); if (j <= 0) return pts[j < 0 ? pts.length - 1 : 0][1]; const [a, u] = pts[j - 1], [b, v] = pts[j]; return u + ((v - u) * (t - a)) / (b - a); };
const TS = Array.from({ length: END / 40 }, (_, i) => i * 40), series = (f) => TS.map((t) => [t, f(t)]);
// what else the run measured: two painted parts that beat at another pace, other way up; a tracker's own reading that is wrong the same way
const WRONG = Array.from({ length: 34 }, (_, k) => ({ at: 100 + 700 * k, pos: k % 2 ? 10 : 90 }));
const parts = Object.fromEntries(['sem_c1_penis', 'sem_c1_hips'].flatMap((g, j) => [[g + '_x', series(() => 0.5)], [g + '_y', series((t) => 0.5 + 0.1 * Math.cos((t - 100) / 700 * Math.PI + j / 5))], [g + '_n', series(() => 40)]]));
const scenes = CUTS.map(([start_ms, end_ms]) => ({ start_ms, end_ms, sign: 1, camera: { move: true } }));
const objs = (l) => l.map(([at, pos]) => ({ at, pos }));

function mk(kind, marked = true) {   // 'flow': its shots' flow timing is true (scenes[].levels), a run's own points are run.levels
  const own = { samples: series((t) => valAt(t) / 100), points: objs(SIG) }, wrong = { samples: series((t) => 0.5 + 0.4 * Math.cos((t - 100) / 700 * Math.PI)), points: WRONG };
  const result = { scenes: marked && kind === 'flow' ? scenes.map((s) => ({ ...s, levels: 'flow' })) : scenes, channels: kind === 'quick' ? {} : parts, ...(kind === 'flow' ? wrong : own), ...(kind === 'track' ? { flow: WRONG } : kind === 'flow' ? { flow: objs(SIG) } : {}), ...(marked && kind !== 'flow' ? { levels: 'points' } : {}) };
  const run = makeRun({ n: 1, tracker: { id: kind === 'quick' ? 'flow_field' : 'tapnext_points', name: 'x' }, params: { box_seed: 'grid' }, range: { start: 0, end: END }, roi: null, result, frames: null, runs: [] });
  return { ...run, painted: kind === 'track' ? ['c1_penis', 'c1_hips'] : [] };   // (a shot he painted plays his parts: only an unpainted one asks for the model's strokes)
}
/** The app's way: it arrives (with what the shots carry from an earlier run), is composed, stitched at the cuts, plays. Joins off: they
 *  are the script's own step at a cut, whatever tracked it (lib/join.js), and bend the strokes beside one. */
function plays(run, { carry = null, derive = null, ctx = {}, finish = {}, low = null } = {}) {
  let shots = CUTS.map(([start_ms, end_ms]) => ({ start_ms, end_ms, ...(carry ? { derives: { old: carry } } : {}) }));
  shots = arrivalShots(shots, run, { prev: () => (carry ? 'old' : null), fuse: canFuse(run), own: run.levels === 'points', source: (x) => canSource(run, x, canFuse) });
  if (derive) shots = shots.map((s) => ({ ...s, derives: { ...s.derives, [run.id]: { ...s.derives?.[run.id], ...derive } } }));
  const T = { shots, marks: [{ kind: 'base', id: 'm', tag: 'vaginal', t0: 0, t1: END }], chapters: [], detail: { spans: [] }, signal: { spans: [] }, fx: [], dur: END };
  const p = channelPatch(run, run.channel, CHANNEL_FIT, [], { aspect: 16 / 9, derives: runDerives(run, T), ...ctx }), r = { ...run, ...p };
  const at = stitchPoints(p.points0, r, [], CHANNEL_FIT, { T, clean: { gapMs: 60, posTol: 6 } }).points;
  const line = quietScript(Array.from(at.at, (t, i) => ({ at: t, pos: at.pos[i] })), low, r.levels || r.scenes.some((s) => s.levels) ? (t) => ownPass(r, CUTS.findIndex((c) => t < c[1])) : undefined);
  return finalScript({ axes: { stroke: line }, fx: [], timeline: T, finish: { joins: { off: true }, ...finish } }, 'stroke', {}).map((q) => [q.at, q.pos]);
}
/** Is every turn of want in got, at its time and within tol of its level? -> the worst miss. */
const worst = (got, want = SIG) => Math.max(...want.map(([t, v]) => Math.min(...got.filter((q) => Math.abs(q[0] - t) <= 45).map((q) => Math.abs(q[1] - v)), 999)));
const same = (got, want = SIG, tol = 2) => { assert.ok(worst(got, want) <= tol, `off by ${worst(got, want)}`); assert.ok(Math.abs(got.length - want.length) <= 6, `${got.length} points for ${want.length}`); };
const mirror = SIG.map(([t, v]) => [t, 100 - v]);

for (const kind of ['track', 'quick', 'flow']) {
  const run = mk(kind);
  test(`${kind}: the same turns and levels come out`, () => {
    same(plays(run));
    same(plays(run, { carry: { smart: true, match: true } }), SIG);
    same(plays(run, { low: { low: true, px: 0.4 } }), SIG);
    if (kind === 'flow') assert.ok(worst(plays({ ...run, painted: ['c1_penis', 'c1_hips'] })) > 10, 'a shot he painted plays his parts');
    assert.ok(worst(plays(mk(kind, null), { low: kind === 'quick' ? { low: true, px: 0.4 } : null })) > 10, 'without the mark the app moves them');
  });
  test(`${kind}: F and a turned stretch mirror it, no more`, () => {
    same(plays({ ...run, flips: [0, 1, 2] }), mirror);
    same(plays(run, { ctx: { flips: [[8000, 16000]] } }), SIG.map(([t, v]) => (t >= 8000 && t < 16000 ? [t, 100 - v] : [t, v])));
    // part of a shot (his Reverse): mirrored inside, as it was outside (the joins blend)
    const q = plays(run, { ctx: { flips: [[18000, 21000]] } }), inner = (l, a, b) => l.filter(([t]) => t > a + 450 && t < b - 450);
    assert.ok(worst(q, inner(mirror, 18000, 21000)) <= 2 && worst(q, [...inner(SIG, 0, 18000), ...inner(SIG, 21000, 24000)]) <= 2);
  });
  test(`${kind}: an Autorange he turns on and a re-normalize mark apply`, () => {
    const span = (l) => { const v = l.filter(([t]) => t > 8000 && t < 16000).map((q) => q[1]); return Math.max(...v) - Math.min(...v); };
    assert.ok(span(plays(run)) < 40);
    assert.ok(span(plays(run, { finish: { autorange: true } })) > 60, 'Autorange');
    assert.ok(span(plays(run, { ctx: { renorm: [12000] } })) > 90, 'a mark');
  });
}
test('a Size he sets ranges a run of true levels', () => {
  const v = plays(mk('track'), { derive: { smart: false, strokes: { range: 'scene' } } }).filter(([t]) => t > 8000 && t < 16000).map((q) => q[1]);
  assert.ok(Math.max(...v) - Math.min(...v) > 80);
});
test('the app picks no other signal for it; Fused and Flow timing he picks play', () => {
  const run = mk('track'), old = mk('track', null);
  assert.equal(defaultSignal({ start_ms: 0, end_ms: 8000 }, run, 0, 8000), null);
  assert.ok(worst(plays(run, { derive: { source: 'flow' } })) > 10, 'Flow timing');
  const pts = (r) => plays(r, { derive: { source: 'fused', smart: true } });
  assert.ok(worst(pts(run)) > 10 && pts(old).length === pts(run).length, 'Fused');
});
test('the mark is kept in the runs file and on a ghost; a result without one makes no such field', () => {
  const run = mk('track');
  assert.equal(decodeRuns(encodeRuns([run]))[0].levels, 'points');
  assert.equal(keepOf(run, ['sem_c1_hips_y']).levels, 'points');
  assert.ok(decodeRuns(encodeRuns([mk('flow')]))[0].scenes.every((s) => s.levels === 'flow'), 'a shot whose flow is true says so after a save');
  assert.ok(!('levels' in mk('track', null)) && !('levels' in keepOf(mk('track', null), ['sem_c1_hips_y'])));
  assert.equal(typeof runFromGhost, 'function');
});
