// Stitching a composed run's scenes (runs-channel.js stitchPoints): level carry inside an action run (the timeline, T), clean
// joins at real cuts, turn merges at the cut, off = untouched; the cutaway bridge lands on the carried level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stitchPoints } from '../src/lib/runs-channel.js';
import { bridgeScript } from '../src/lib/scenes-continue.js';
import { T, shots, base } from './timeline-fixtures.mjs';

/** Turns every `half` ms between t0 and t1 alternating lo / hi (first = `first`), plus the scene's data ends at the cut
 *  (what the strokes step emits: an 'end' point on the first and last frame). */
function strokes(t0, t1, lo, hi, { half = 500, first = 'top', ends = true } = {}) {
  const out = [], mid = (lo + hi) / 2;
  if (ends) out.push({ at: t0, pos: Math.round(mid) });
  for (let t = t0 + half / 2, k = 0; t < t1 - 40; t += half, k++) out.push({ at: Math.round(t), pos: (k % 2 === 0) === (first === 'top') ? hi : lo });
  if (ends) out.push({ at: t1 - 33, pos: Math.round(mid) });
  return out;
}
const P = (...parts) => { const a = parts.flat(); return { at: Float64Array.from(a, (q) => q.at), pos: Float64Array.from(a, (q) => q.pos) }; };
const rows = (p) => Array.from(p.at, (at, i) => ({ at, pos: p.pos[i] }));
const inSpan = (p, a, b) => rows(p).filter((q) => q.at >= a && q.at < b);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const run = (cuts) => ({ scenes: cuts.slice(0, -1).map((t, i) => ({ start_ms: t, end_ms: cuts[i + 1] })), channels: {} });
const minStep = (p) => { let m = Infinity; for (let i = 1; i < p.at.length; i++) m = Math.min(m, p.at[i] - p.at[i - 1]); return m; };

test('stitch smart reads the action line: two shots under one base carry the level; a split resets it', () => {
  const r = run([0, 5000, 10000]), sh = shots([5000, 5000]);
  const pts = P(strokes(0, 5000, 10, 50), strokes(5000, 10000, 55, 95));
  const lvl = (p) => mean(inSpan(p, 5300, 10000).map((q) => q.pos));
  const one = stitchPoints(pts, r, [], {}, { T: T({ shots: sh, marks: [base('anal', 0)] }) });
  const split = stitchPoints(pts, r, [], {}, { T: T({ shots: sh, marks: [base('anal', 0), base('anal', 5000)] }) });
  assert.ok(Math.abs(lvl(one.points) - 30) < 8, `one base: carried to the level before (${lvl(one.points)})`);
  assert.ok(Math.abs(lvl(split.points) - 75) < 8, `a split: its own center (${lvl(split.points)})`);
  assert.ok(one.stitches[0].carry && !split.stitches[0].carry);
  // no base over them: each shot its own run, a real cut
  assert.ok(!stitchPoints(pts, r, [], {}, { T: T({ shots: sh }) }).stitches[0].carry);
});

test('level carry: an internal view and the shot after it under the same base start on the level the action ended on, their sizes kept', () => {
  const r = run([0, 5000, 8000, 13000]), sh = shots([5000, 3000, 5000], [{}, { tags: ['internal'] }]);
  const pts = P(strokes(0, 5000, 10, 50), strokes(5000, 8000, 60, 80), strokes(8000, 13000, 20, 80));
  const { points, stitches } = stitchPoints(pts, r, [], {}, { T: T({ shots: sh, marks: [base('anal', 0)] }) });
  const lvl = (a, b) => mean(inSpan(points, a, b).map((q) => q.pos));
  assert.ok(Math.abs(lvl(5300, 8000) - 30) < 4, `internal view on the action's level: ${lvl(5300, 8000)}`);
  assert.ok(Math.abs(lvl(8300, 13000) - 30) < 4, `continuing scene too: ${lvl(8300, 13000)}`);
  const amp = (a, b) => { const s = inSpan(points, a, b).map((q) => q.pos); return Math.max(...s) - Math.min(...s); };
  assert.ok(amp(8300, 13000) >= 55, 'the size stays');
  assert.equal(stitches.length, 2); assert.ok(stitches.every((s) => s.carry));
  // no action marked: real cuts, every center kept
  const cut = stitchPoints(pts, r, [], {}, { T: T({ shots: sh }) }).points;
  assert.ok(Math.abs(mean(inSpan(cut, 8300, 13000).map((q) => q.pos)) - 50) < 4);
});

test('real cut: each scene keeps its center; the join is one stroke-long move, never a jump or two points under the min gap', () => {
  const r = run([0, 5000, 10000]), doc = T({ shots: shots([5000, 5000]) });
  const pts = P(strokes(0, 5000, 10, 40), strokes(5000, 10000, 60, 95, { first: 'bottom' }));
  const { points, stitches } = stitchPoints(pts, r, [], {}, { T: doc });
  assert.ok(Math.abs(mean(inSpan(points, 5300, 10000).map((q) => q.pos)) - 77.5) < 3, 'the incoming center stays');
  assert.ok(!rows(points).some((q) => q.at === 4967 || q.at === 5000), 'the data ends at the cut are gone');
  assert.ok(minStep(points) >= 60);
  assert.equal(stitches.length, 1);
  const s = stitches[0];
  assert.ok(s.t1 - s.t0 >= 250 && !s.carry, `join over a half-stroke: ${JSON.stringify(s)}`);
  // turns keep alternating across the cut
  const near = inSpan(points, 4000, 6000);
  for (let i = 2; i < near.length; i++) assert.ok((near[i].pos - near[i - 1].pos) * (near[i - 1].pos - near[i - 2].pos) < 0, 'alternating turns at ' + near[i].at);
});

test('phase: turns either side of the cut the same way merge into one; a stroke cut by the boundary is completed', () => {
  const r = run([0, 5000, 10000]), doc = T({ shots: shots([5000, 5000]) });
  // a top 10 ms before the cut and one 10 ms after
  const A = [...strokes(0, 4800, 10, 90, { ends: false }), { at: 4990, pos: 92 }], B = [{ at: 5010, pos: 88 }, ...strokes(5000, 10000, 10, 90, { first: 'bottom', ends: false }).filter((q) => q.at > 5100)];
  const m = stitchPoints(P(A, B), r, [], {}, { T: doc }).points;
  const tops = inSpan(m, 4800, 5200).filter((q) => q.pos >= 85);
  assert.equal(tops.length, 1, 'one top at the cut: ' + JSON.stringify(inSpan(m, 4500, 5800)));
  assert.equal(tops[0].pos, 92, 'the more extreme one');
  assert.ok(minStep(m) >= 60);
  // the last turn before is a bottom at 4750, the first after a bottom at 5750: the top between them is put back
  const C = strokes(0, 5000, 10, 90, { ends: false }), D = strokes(5500, 10000, 10, 90, { first: 'bottom', ends: false });
  const c = stitchPoints(P(C, D), run([0, 5500, 10000]), [], {}, { T: T() }).points;
  const mid = inSpan(c, 4700, 5800);
  assert.equal(mid.length, 3, 'bottom, the completed top, bottom: ' + JSON.stringify(mid));
  assert.ok(mid[1].pos > 80 && mid[1].at > mid[0].at && mid[1].at < mid[2].at);
});

test('stitch off, one scene, or a single point: untouched', () => {
  const r = run([0, 5000, 10000]), pts = P(strokes(0, 5000, 10, 40), strokes(5000, 10000, 60, 95));
  assert.equal(stitchPoints(pts, r, [], { stitch: 'off' }).points, pts);
  assert.equal(stitchPoints(pts, run([0, 10000])).points, pts);
  assert.deepEqual(stitchPoints(pts, r, [], { stitch: 'off' }).stitches, []);
});

test('a cutaway inside one action run: the shot after it carries the level from the action before, so the bridge lands on that level', () => {
  const r = run([0, 5000, 7000, 12000]), doc = T({ shots: shots([5000, 2000, 5000], [{}, { cutaway: 'scene' }]), marks: [base('anal', 0)] });
  const pts = P(strokes(0, 5000, 20, 60), strokes(7000, 12000, 55, 95));   // nothing tracked in the cutaway
  const { points } = stitchPoints(pts, r, [], {}, { T: doc });
  const C = inSpan(points, 7300, 12000).map((q) => q.pos);
  assert.ok(Math.abs(mean(C) - 40) < 4, `carried over the cutaway: ${mean(C)}`);
  const br = bridgeScript(inSpan(points, 0, 5000), inSpan(points, 7000, 12000), 5000, 7000);
  assert.ok(br.length >= 2);
  assert.ok(br.every((q) => q.pos >= 15 && q.pos <= 65), 'bridge strokes on the carried level: ' + JSON.stringify(br));
});

test('on real composed points (channelPatch, two scenes on two scales): no point pair under the min gap, turns alternate at the cut', async () => {
  const { makeRun, newFrames } = await import('../src/lib/runs.js');
  const { channelPatch } = await import('../src/lib/runs-channel.js');
  const dt = 1000 / 30, pr = [];
  for (let t = 0; t < 8000; t += dt) pr.push([Math.round(t), t < 4000 ? 0.4 + 0.2 * Math.sin((2 * Math.PI * t) / 900) : 20 + 10 * Math.sin((2 * Math.PI * t) / 700)]);
  const scenes = [{ start_ms: 0, end_ms: 4000, sign: 1 }, { start_ms: 4000, end_ms: 8000, sign: 1 }];
  const r = makeRun({ n: 1, tracker: { id: 'x', name: 'x' }, params: {}, range: { start: 0, end: 8000 }, roi: null,
    result: { samples: pr.map(([t]) => [t, 0.5]), points: [{ at: 0, pos: 50 }], scenes, channels: { g2_proj: pr } }, frames: newFrames(), runs: [] });
  const c = channelPatch(r, 'g2_proj', { fit: 'scene' });
  const { points, stitches } = stitchPoints(c.points0, { ...r, ...c }, [], { fit: 'scene' }, { T: T({ shots: shots([4000, 4000]) }) });
  assert.ok(minStep(points) >= 60, 'min gap ' + minStep(points));
  assert.equal(stitches.length, 1);
  const near = inSpan(points, 3000, 5000);
  for (let i = 2; i < near.length; i++) assert.ok((near[i].pos - near[i - 1].pos) * (near[i - 1].pos - near[i - 2].pos) < 0, 'alternating at ' + near[i].at + ' ' + JSON.stringify(near));
});

test('ctx.clean: a micro back-step the stitch leaves at the join goes (the owner screenshot); off / no clean = as before', () => {
  const r = run([0, 337300, 340000]), doc = T({ shots: r.scenes });
  const L = [[335900, 95], [336400, 5], [336900, 90], [337150, 2]], R = [[337400, 20], [337430, 17], [337900, 95], [338400, 5], [338900, 95], [339400, 5]];
  const pts = P([...L, ...R].map(([at, pos]) => ({ at, pos })));
  const raw = stitchPoints(pts, r, [], {}, { T: doc });
  assert.ok(rows(raw.points).some((q) => q.at === 337430), 'without the cleanup the glitch is there');
  const { points, stitches } = stitchPoints(pts, r, [], {}, { T: doc, clean: { gapMs: 60, posTol: 6 } });
  assert.deepEqual(rows(points).map((q) => q.at), [335900, 336400, 336900, 337150, 337400, 337900, 338400, 338900, 339400]);
  assert.deepEqual(stitches, raw.stitches);
  // away from the join (beyond blendMs) the same wiggle is the tracker's own and stays
  const far = P([...L, ...R, [339700, 20], [339730, 17], [339990, 60]].map(([at, pos]) => ({ at, pos })));
  assert.ok(rows(stitchPoints(far, r, [], {}, { T: doc, clean: { gapMs: 60, posTol: 6 } }).points).some((q) => q.at === 339730));
});

// paw-4dli: the carry used to squeeze each shot about the carried level to fit 0..100, compounding down an action's
// shots (played range 78 -> 48 positions on the gold set). Now a shot only shifts, as far as it still fits.
const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };
const range = (xs) => pct(xs, 0.95) - pct(xs, 0.05);
test('level carry never squeezes: a chain of 7 shots under one action keeps each shot its own range', () => {
  const spans = [[0, 30], [10, 90], [60, 100], [5, 95], [0, 20], [10, 90], [50, 100]], n = spans.length, cuts = spans.map((_, i) => i * 5000).concat(n * 5000);
  const parts = spans.map(([lo, hi], i) => strokes(cuts[i], cuts[i + 1], lo, hi));
  const out = stitchPoints(P(...parts), run(cuts), [], {}, { T: T({ shots: shots(Array(n).fill(5000)), marks: [base('vaginal', 0)] }) });
  assert.ok(out.stitches.length === n - 1 && out.stitches.every((s) => s.carry));
  for (let i = 0; i < n; i++) {
    const a = cuts[i] + 600, b = cuts[i + 1] - 600, got = inSpan(out.points, a, b).map((q) => q.pos), want = parts[i].filter((q) => q.at >= a && q.at < b).map((q) => q.pos);
    assert.ok(Math.abs(range(got) - range(want)) <= 1, `shot ${i}: range ${range(got)} vs its own ${range(want)}`);
    assert.ok(Math.min(...got) >= 0 && Math.max(...got) <= 100);
  }
});

test('level carry: a shot that fits lands on the carried level; one that cannot shifts only to the edge', () => {
  const r = run([0, 5000, 10000]), Tm = T({ shots: shots([5000, 5000]), marks: [base('anal', 0)] });
  const lvl = (p) => mean(inSpan(p, 5300, 10000).map((q) => q.pos)), span = (p) => inSpan(p, 5300, 9900).map((q) => q.pos);
  // fits: 40..60 carried to the 10..30 level (20) -> about 10..30
  const fits = stitchPoints(P(strokes(0, 5000, 10, 30), strokes(5000, 10000, 40, 60)), r, [], {}, { T: Tm }).points;
  assert.ok(Math.abs(lvl(fits) - 20) < 4, `carried to 20 (${lvl(fits)})`);
  // cannot: 20..90 wants level 15 (shift -40) but only 20 fit -> 0..70, its 70 positions kept
  const edge = stitchPoints(P(strokes(0, 5000, 5, 25), strokes(5000, 10000, 20, 90)), r, [], {}, { T: Tm }).points;
  assert.equal(Math.min(...span(edge)), 0); assert.equal(Math.max(...span(edge)), 70);
});

// paw-fzqpd: a Flow pass with a part in one shot: the shots that play the pass' own points keep every one; the changed shot meets them
test('a Flow pass: only the shot a part took over is stitched, onto the points beside it', () => {
  const cuts = [0, 5000, 10000, 15000, 20000], doc = T({ shots: shots([5000, 5000, 5000, 5000]), marks: [base('vaginal', 0)] });
  // every shot ends and starts on a turn close to the cut, at levels of its own
  const parts = [strokes(0, 5000, 10, 60), strokes(5000, 10000, 40, 90), strokes(10000, 15000, 10, 60), strokes(15000, 20000, 40, 90)], pts = P(...parts);
  const r = { ...run(cuts), tracker: 'flow_field', flowScenes: [true, false, true, true], sceneChannels: ['primary', 'fused', 'primary', 'primary'] };
  const inS = (p, k) => rows(p).filter((q) => q.at >= k * 5000 && q.at < (k + 1) * 5000);
  const { points, stitches } = stitchPoints(pts, r, [], {}, { T: doc, clean: { gapMs: 60, posTol: 6 } });
  for (const k of [0, 2, 3]) assert.deepEqual(inS(points, k), inS(pts, k), `shot ${k + 1}`);
  assert.notDeepEqual(inS(points, 1), inS(pts, 1), 'the changed shot is joined to them');
  assert.equal(stitches.length, 2, 'its two cuts');
  assert.notDeepEqual(inS(stitchPoints(pts, { ...r, tracker: 'tapnext_points' }, [], {}, { T: doc }).points, 3), inS(pts, 3), 'any other run: as before');
});
