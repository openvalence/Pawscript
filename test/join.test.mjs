// The Join modifier on every cut (src/lib/join.js, paw-1292.9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValid } from '../src/lib/core/script.js';
import { baseTurns } from '../src/lib/fx.js';
import { applyFx } from '../src/lib/fx.js';
import { joinFx, joinParams, joinsOf, cutsOf, joinGeom, bakeJoins, liveJoinsAt, followCuts, cutMoves, DRIFT_MS, halves, gapTurns, withTidy } from '../src/lib/join.js';

const CUT = 10000;
/** Shot A: strokes 10..90 every 400 ms ending on a stub half-stroke; shot B: a warm-up wiggle (stray points) after
 *  the cut, then strokes 40..70 every 300 ms (a different band: the jump). */
function bad() {
  const out = [];
  let t = 0, k = 0;
  for (; t < CUT - 400; t += 400, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 });
  out.push({ at: CUT - 250, pos: 30 });                                                   // the stub: a half-stroke 20 deep
  out.push({ at: CUT - 30, pos: 22 });                                                    // the data edge
  for (const [dt, pos] of [[0, 55], [60, 58], [110, 54], [170, 57]]) out.push({ at: CUT + dt, pos });   // stray cluster
  for (t = CUT + 400, k = 0; t < 20000; t += 300, k++) out.push({ at: t, pos: k % 2 ? 70 : 40 });
  return out;
}
const S = Object.freeze(bad().map(Object.freeze));
const P = joinParams({ meet: 0.5, fadeL: 700, fadeR: 900 });

test('tidy: no stray points or stub half-strokes between the last full turn of A and the first of B', () => {
  const g = joinGeom(S, CUT, P), out = joinFx(S, CUT, P);
  assert.ok(isValid(out));
  assert.ok(g.lastA.at < CUT - 250 && g.firstB.at >= CUT + 400, `${g.lastA.at} ${g.firstB.at}`);
  // paw-l2we5: the motion in the gap (1.2 s) only falls (the stub, the edge, the stray cluster: wiggles, the cut's jump): one
  // half-stroke from A's top to B's bottom, no stray point survives and no stroke is made up at the shots' pace
  const between = out.filter((q) => q.at > g.lastA.at && q.at < g.firstB.at);
  assert.deepEqual(between, []);
  const T = baseTurns(out, CUT - 3000, CUT + 3000);
  for (let i = 1; i < T.length; i++) assert.notEqual(T[i].kind, T[i - 1].kind);
  // every half-stroke across the join is a real one (no shallow bump): at least half the smaller band
  const big = Math.min(80, 30) / 2;
  for (let i = 1; i < T.length; i++) assert.ok(Math.abs(T[i].pos - T[i - 1].pos) >= big, `${T[i - 1].at}->${T[i].at}`);
});

test('match: the two bands meet at the cut (meet 0.5 = the middle); outside the fades nothing moves', () => {
  const out = joinFx(S, CUT, P), g = joinGeom(S, CUT, P);
  assert.deepEqual(g.bandA, { lo: 10, hi: 90 }); assert.deepEqual(g.bandB, { lo: 40, hi: 70 });
  const T = baseTurns(out, CUT - 600, CUT + 1200), first = T.find((x) => x.at >= g.firstB.at);
  // B's first turn (400 ms after the cut) is on its way from the meeting band (25..80 at the cut) back to its own (40..70)
  assert.equal(first.kind, 'bottom'); assert.ok(first.pos > 25 && first.pos < 40, JSON.stringify(first));
  for (const q of out) if (q.at < CUT - P.fadeL || q.at > CUT + P.fadeR + 1) assert.ok(S.includes(q), `untouched at ${q.at}`);
  // meet 0 with a fade over the whole shot: B takes A's depth; match 0: each side keeps its own
  const toA = baseTurns(joinFx(S, CUT, joinParams({ meet: 0, fadeR: 60000 })), CUT + 300, CUT + 600)[0];
  assert.equal(toA.pos, toA.kind === 'top' ? 90 : 10);
  const own = baseTurns(joinFx(S, CUT, joinParams({ meet: 0.5, match: 0, fadeR: 60000 })), CUT + 300, CUT + 600)[0];
  assert.equal(own.pos, own.kind === 'top' ? 70 : 40);
});

test('types: hard = tidy only; hold = level held until B moves; bridge = strokes through a long gap', () => {
  const hard = joinFx(S, CUT, joinParams({ type: 'hard', meet: 0.5 }));
  assert.equal(baseTurns(hard, CUT, CUT + 600)[0].pos % 10, 0);
  const g = joinGeom(S, CUT, P), hold = joinFx(S, CUT, joinParams({ type: 'hold', meet: 0.5 }));
  const L = hold.filter((q) => q.at <= g.lastA.at).pop(), next = hold.find((q) => q.at > g.lastA.at);
  assert.equal(next.pos, L.pos, 'held');
  const wide = [...S.filter((q) => q.at < CUT - 250), ...S.filter((q) => q.at > CUT + 3000)];   // a 3 s hole across the cut
  const br = joinFx(wide, CUT, joinParams({ type: 'bridge' }));
  assert.ok(br.filter((q) => q.at > CUT - 600 && q.at < CUT + 3000).length >= 6, 'strokes fill the gap');
  const T = baseTurns(br, CUT - 3000, CUT + 5000);
  for (let i = 1; i < T.length; i++) assert.notEqual(T[i].kind, T[i - 1].kind);
});

test('one join per cut; an override follows its cut within a second; a lost cut keeps its override dormant', () => {
  const sc = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 }];
  assert.deepEqual(cutsOf(sc), [10000, 20000]);
  const j = joinsOf(sc, { all: { fadeL: 300 }, at: { 10033: { type: 'hold' }, 40000: { type: 'bridge' } } });
  assert.deepEqual(j.map((x) => [x.at, x.params.type, x.params.fadeL, x.key]), [[10000, 'hold', 300, 10033], [20000, 'crossfade', 300, null]]);
  assert.deepEqual(joinsOf(sc, { off: true }), []);
  // re-run: the cut snapped 2 frames later; the override still applies
  const moved = [{ start_ms: 0, end_ms: 10066 }, { start_ms: 10066, end_ms: 30000 }];
  assert.equal(joinsOf(moved, { at: { 10033: { type: 'hold' } } })[0].params.type, 'hold');
});

test('a join runs through applyFx like any modifier', () => {
  const [e] = joinsOf([{ start_ms: 0, end_ms: CUT }, { start_ms: CUT, end_ms: 20000 }], {});
  const out = applyFx(S, [e]);
  assert.ok(isValid(out));
  assert.equal(out.filter((q) => q.at >= CUT && q.at < CUT + 300 && S.includes(q)).length, 0, 'the stray cluster is gone');
});

test('a cut that needs nothing gives back the points themselves; Flatten bakes the joins wholly inside its range, the edge ones stay live', () => {
  const even = []; for (let t = 0, k = 0; t < 60000; t += 400) even.push({ at: t, pos: k++ % 2 ? 80 : 20 });
  assert.equal(joinFx(even, 20000, joinParams()), even);
  const S = [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 40000 }, { start_ms: 40000, end_ms: 60000 }];
  assert.deepEqual(joinsOf(S, {}).map((j) => j.at), [20000, 40000]);
  assert.equal(bakeJoins(S, {}, { t0: 0, t1: 20000 }).baked, undefined, 'the cut at 20000 is the edge: its join reaches across, stays live');
  assert.deepEqual(liveJoinsAt(S, {}, { t0: 0, t1: 20000 }), [20000]);
  const part = bakeJoins(S, {}, { t0: 0, t1: 40000 });
  assert.deepEqual(part.baked, [20000], 'wholly inside: baked');
  assert.deepEqual(liveJoinsAt(S, {}, { t0: 0, t1: 40000 }), [40000]);
  assert.deepEqual(joinsOf(S, part).map((j) => j.at), [40000]);
  assert.deepEqual(joinsOf(S, bakeJoins(S, part)).map((j) => j.at), [], 'the whole stroke: every join baked');
});

test('a project saved before Joins (no joins key) gets the default joins too (owner 2026-12-03); off turns them off', () => {
  const S = [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 40000 }];
  assert.equal(joinsOf(S).length, 1);
  assert.equal(joinsOf(S, undefined).length, 1);
  assert.deepEqual(joinsOf(S, { off: true }), []);
});

// paw-v5mu: what hangs on a cut (a Join override, a baked join, a fade edit) follows a cut edit: onto the moved cut, put aside
// with a removed one (back when a cut comes back there), never onto a neighbor cut
test('followCuts: a merged-away cut takes its override, baked mark and fade edit with it; the neighbor 600 ms away keeps the default', async () => {
  const { removeCutAt } = await import('../src/features/timeline/shotlist.js');
  const shots = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 10600 }, { start_ms: 10600, end_ms: 20000 }];
  const finish = { joins: { all: { fadeR: 900 }, at: { 10000: { type: 'hard' } }, baked: [10000] }, fades: { 'in:10000': { off: true }, 'out:20000': { share: 0.5 } } };
  const merged = removeCutAt(shots, 1);   // Merge shots
  const f = followCuts(finish, shots, merged);
  assert.deepEqual(f.joins, { all: { fadeR: 900 }, at: {}, baked: [] });
  assert.deepEqual(joinsOf(merged, f.joins).map((j) => [j.at, j.params.type]), [[10600, 'crossfade']], 'the 10600 cut keeps the default join and is live');
  assert.deepEqual(f.fades, { 'out:20000': { share: 0.5 } }, 'a fade edit off any cut stays');
  assert.deepEqual(f.gone, { 10000: { at: { type: 'hard' }, baked: true, fades: { in: { off: true } } } }, 'put aside, on no cut');
  assert.equal(followCuts(finish, shots, shots), finish, 'no cut edit: the same object');
  assert.equal(followCuts(finish, shots, [...shots]), finish);
});

test('followCuts: a cut he moves half a second (Cut at the fade\'s first clean frame / start) keeps its override, baked mark and fade edit', async () => {
  const { snapCut } = await import('../src/features/timeline/transitions.js');
  const { fadeEnvelopes } = await import('../src/lib/autorange-env.js');
  const fm = 1000 / 30, dur = 60000, x = { kind: 'through-black', f0: 1215, f1: 1245, t0: 40500, ts: 40533, tm: 41017, t1: 41500, b0: 40900, b1: 41100 };
  const shots = [{ start_ms: 0, end_ms: 41017 }, { start_ms: 41017, end_ms: dur }];
  const moved = snapCut(shots, 1, x, 'clean', fm);
  assert.equal(moved[1].start_ms, 41500);
  const f = followCuts({ joins: { at: { 41017: { type: 'hard' } } } }, shots, moved);
  assert.deepEqual(joinsOf(moved, f.joins).map((j) => [j.at, j.params.type, j.key]), [[41500, 'hard', 41500]]);
  const early = snapCut(shots, 1, x, 'start', fm), g = followCuts({ fades: { 'in:41017': { off: true } } }, shots, early);
  assert.equal(early[1].start_ms, 40533);
  assert.deepEqual(fadeEnvelopes(early, [x], fm, dur, g.fades).map((e) => [e.key, e.off]), [['out:40533', false], ['in:40533', true]], 'his "off" still applies to the fade-in');
  const b = followCuts({ joins: { baked: [41017] } }, shots, moved);
  assert.deepEqual(b.joins.baked, [41500]);
  assert.deepEqual(joinsOf(moved, b.joins), [], 'a baked join stays baked: it never acts twice');
});

test('followCuts: a merged cut cut again at the same frame gets its override, baked mark and fade edit back', async () => {
  const { removeCutAt, splitShotAt } = await import('../src/features/timeline/shotlist.js');
  const a = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 60000 }];
  const fin = { joins: { at: { 10000: { type: 'hard' } }, baked: [10000] }, fades: { 'in:10000': { off: true } } };
  const m = removeCutAt(a, 1), f1 = followCuts(fin, a, m), s = splitShotAt(m, 10000), f2 = followCuts(f1, m, s);
  assert.deepEqual(f2, { joins: { at: { 10000: { type: 'hard' } }, baked: [10000] }, fades: { 'in:10000': { off: true } } });
  assert.deepEqual(joinsOf(s, f2.joins), [], 'still baked: the join never acts twice on what Flatten joined');
  const far = splitShotAt(m, 10500), f3 = followCuts(f1, m, far);
  assert.equal(f3, f1, 'a cut half a second off is another cut: it takes nothing');
  assert.deepEqual(joinsOf(far, f3.joins).map((j) => [j.at, j.params.type]), [[10500, 'crossfade']]);
});

test('followCuts on Detect (cap DRIFT_MS): a cut taken away and another found far off is no move', async () => {
  const { applyDetected } = await import('../src/features/timeline/shots.js');
  const { shotsFromSaved } = await import('../src/features/timeline/shotlist.js');
  const det = (...c) => shotsFromSaved([0, ...c].map((t, k, l) => ({ start_ms: t, end_ms: l[k + 1] ?? 60000, kind: null, transition: { in: null, out: null } })));
  const a = applyDetected([{ start_ms: 0, end_ms: 60000 }], det(10000, 50000)), b = applyDetected(a, det(30000, 50000));
  const fin = { joins: { at: { 10000: { type: 'hard' } }, baked: [10000] }, fades: { 'in:10000': { off: true } } };
  const f = followCuts(fin, a, b, DRIFT_MS);
  assert.deepEqual([f.joins.at, f.joins.baked, f.fades], [{}, [], {}]);
  assert.deepEqual(joinsOf(b, f.joins).map((j) => [j.at, j.params.type]), [[30000, 'crossfade'], [50000, 'crossfade']], 'the cut at 30000 gets the default join');
  const c = applyDetected(b, det(10010, 30000, 50000));   // found again
  assert.deepEqual(followCuts(f, b, c, DRIFT_MS).joins.at, { 10010: { type: 'hard' } });
  assert.deepEqual(followCuts(fin, a, applyDetected(a, det(10015, 50000)), DRIFT_MS).joins.at, { 10015: { type: 'hard' } }, 're-timed: it follows');
});

test('cutMoves: nearest first, one to one, never across a cut that stayed', () => {
  assert.deepEqual([...cutMoves([5000, 10000, 15000], [5000, 10015, 15000])], [[10000, 10015]], 'a re-time');
  assert.deepEqual([...cutMoves([5000, 10000, 10500], [5000, 10010])], [[10000, 10010], [10500, null]], 're-timed and taken away');
  assert.deepEqual([...cutMoves([10000, 20000, 30000], [20000, 30000, 50000])], [[10000, null]], 'taken away and added far off: no move');
  assert.deepEqual([...cutMoves([1000, 2000, 3000], [1010, 2020, 2990])], [[1000, 1010], [2000, 2020], [3000, 2990]], 'the frame grid: all a little');
  assert.deepEqual([...cutMoves([1000], [])], [[1000, null]]);
  assert.deepEqual([...cutMoves([], [1000])], []);
  assert.deepEqual([...cutMoves([10000, 50000], [30000, 50000], 100)], [[10000, null]], 'over the cap: taken away, not moved');
  assert.deepEqual([...cutMoves([10000, 50000], [10015, 50000], 100)], [[10000, 10015]]);
});

// paw-bznr4 review: a Join's result depends on its two shots' bounds (a0 / b1), so the cluster memo must not hand back the
// Join measured with shot B ending elsewhere when only that far end moved (same points, same cut, same fades)
test('applyFx: a Join whose shot B end moved is measured again, not taken from the memo', () => {
  const saw = (t0, t1, half, lo, hi) => { const s = []; for (let t = t0, i = 0; t < t1; t += half, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
  const base = [...saw(0, 2000, 100, 10, 40), ...saw(2000, 2600, 100, 60, 90), ...saw(2600, 9000, 100, 20, 95)];
  const shots = (e) => [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: e }];
  applyFx(base, joinsOf(shots(9000)), {});
  const fresh = applyFx([...base], joinsOf(shots(2150)), {});
  assert.deepEqual(applyFx(base, joinsOf(shots(2150)), {}), fresh);
});

test('paw-vtztd: a shot that only drifts after the cut gets no stroke from the Join (same-kind turns under a half-stroke apart hold)', () => {
  // the owner's shot 11 (54.0 s): A strokes 0..99 and ends on a bottom just before the cut; B drifts 37 -> 23 -> 32
  // for 0.9 s, then strokes 0..100 at ~670 ms a half
  const cut = 54033, A = [[52083, 99], [52317, 2], [52593, 0], [52883, 97], [53114, 2], [53394, 0], [53691, 99], [54000, 0]];
  const B = [[54033, 37], [54575, 23], [54912, 32], [55503, 100], [55566, 83], [56446, 55], [56650, 0], [57010, 99], [57132, 99], [58354, 0], [58741, 62]];
  const s = [...A, ...B].map(([at, pos]) => ({ at, pos }));
  for (const meet of [0, 1]) {
    const p = joinParams({ meet }), g = joinGeom(s, cut, p), out = joinFx(s, cut, p, 48733, 58866);
    assert.equal(g.lastA.kind, g.firstB.kind);
    assert.ok(g.firstB.at - g.lastA.at < g.halfMs, `${g.firstB.at - g.lastA.at} ${g.halfMs}`);
    const between = out.filter((q) => q.at > g.lastA.at && q.at < g.firstB.at);
    assert.deepEqual(between, [], JSON.stringify(between));   // the line goes straight from A's last bottom to B's first: no top at 54288
    assert.ok(out.filter((q) => q.at > cut && q.at < 55000).every((q) => q.pos <= 40), JSON.stringify(out));
  }
  // the same two bottoms a full stroke apart (room for one at the shots' pace) still get the top between them
  const far = [...A, ...B.map(([at, pos]) => [at + 700, pos])].map(([at, pos]) => ({ at, pos }));
  const g = joinGeom(far, cut, joinParams()), out = joinFx(far, cut, joinParams(), 48733, 60000);
  assert.ok(g.firstB.at - g.lastA.at >= g.halfMs);
  assert.equal(out.filter((q) => q.at > g.lastA.at && q.at < g.firstB.at && q.pos >= 90).length, 1);
});

// paw-l2we5: four cuts (the owner's points, 77.7 s / 79.9 s / 58.9 s / 48.7 s): the crossfade's turns go where the two shots turn
const pts = (a) => a.map(([at, pos]) => ({ at, pos }));
const strokes = (t0, t1, half, lo, hi, up = true) => { const o = []; for (let t = t0; t <= t1; t += half, up = !up) o.push([t, up ? hi : lo]); return o; };
const fillOf = (s, cut, p = joinParams()) => { const g = joinGeom(s, cut, p); return baseTurns(joinFx(s, cut, p), g.lastA.at + 1, g.firstB.at - 1).map((x) => [x.at, x.kind[0]]); };

test('paw-l2we5: A ramps up into the cut, B ramps down from it: one top there, not three at a faster pace (77.7 s)', () => {
  const s = pts([...strokes(74800, 76647, 370, 0, 100), [77142, 24], [77666, 52], [77700, 22], [78078, 0], ...strokes(78434, 81000, 320, 0, 100)]);
  const g = joinGeom(s, 77700, joinParams());
  assert.deepEqual([g.lastA.at, g.firstB.at], [77142, 78078]);
  assert.ok((g.firstB.at - g.lastA.at) / g.halfMs > 2.5, 'the old fill rounded this up to 4 half-strokes');
  assert.deepEqual(fillOf(s, 77700), [[77666, 't']]);
});

test('paw-l2we5: a ramp across the cut gets no turn (79.9 s); a top over a hold gets one, at the top (58.9 s)', () => {
  const ramp = pts([...strokes(77000, 78863, 450, 45, 100, false), [79221, 45], [79866, 48], [79900, 77], [80066, 96], ...strokes(80666, 84000, 570, 0, 100, false)]);
  assert.deepEqual(fillOf(ramp, 79900), []);
  const hold = pts([...strokes(54000, 57500, 700, 22, 100, false).slice(0, -1), [58209, 0], [58318, 0], [58787, 61], [58866, 48], [59883, 0], ...strokes(60384, 64000, 450, 0, 97)]);
  assert.deepEqual(fillOf(hold, 58866), [[58787, 't']]);
});

test('paw-l2we5: real turns in the gap keep their count and sit on his turns (48.7 s: the good fill)', () => {
  const s = pts([...strokes(45500, 47889, 330, 20, 78, false), [48217, 21], [48733, 83], [48977, 24], [49306, 65], [49587, 49], [49769, 20], ...strokes(50176, 53000, 400, 20, 100)]);
  assert.deepEqual(fillOf(s, 48733), [[48733, 't'], [48977, 'b'], [49306, 't']]);
});

test('paw-l2we5: halves never draws a half-stroke shorter than the shots\' (a parity fix rounds down)', () => {
  assert.equal(halves(2.98, true), 2);   // was 4
  assert.equal(halves(1.83, false), 1);  // was 3
  assert.equal(halves(4.14, true), 4);
  assert.equal(halves(2.53, true), 2);
  assert.equal(halves(2.5, false), 1);
  assert.equal(halves(4.5, false), 3);
  assert.equal(halves(1.2, true), 1, 'same-kind ends under two half-strokes apart: a hold, no turn faster than the pace');
  assert.equal(halves(3.4, false), 3);
  for (let k0 = 0.5; k0 < 9; k0 += 0.07) for (const same of [true, false]) { const k = halves(k0, same); assert.ok(k === 1 || k <= k0 + 1e-6, `${k0} ${same} ${k}`); }
});

// paw-l2we5 review: the fill must not bring back what tidy removes (warm-up wiggles, stubs) even when they swing past its threshold
test('paw-l2we5: a warm-up wiggle and a stub that swing a full stroke but 80-100 ms apart give no fill turns faster than the pace', () => {
  const C2 = 10000;
  const wig = pts([...strokes(6000, 9600, 400, 10, 90), [9800, 50], [C2, 15], [10080, 90], [10160, 12], [10240, 88], [10320, 10], [10400, 90], [10480, 12], [10560, 92], [10640, 10], ...strokes(11000, 14000, 400, 10, 90, false)]);
  const stub = pts([...strokes(6000, 9200, 400, 10, 90), [9300, 15], [9400, 88], [9500, 12], [9600, 90], [9700, 10], [9800, 86], [9900, 14], ...strokes(C2, 14000, 400, 10, 90, false)]);
  for (const [name, s] of [['wiggle', wig], ['stub', stub]]) {
    const p = joinParams(), g = joinGeom(s, C2, p), out = joinFx(s, C2, p), T = baseTurns(out, g.lastA.at - 1, g.firstB.at + 1);
    for (let i = 1; i < T.length; i++) assert.ok(T[i].at - T[i - 1].at >= 0.6 * g.halfMs, `${name}: ${T[i - 1].at} -> ${T[i].at} (half ${g.halfMs})`);
  }
});

test('paw-l2we5: same-kind ends under a half-stroke apart hold, even over a deep dip between them (paw-vtztd)', () => {
  const s = pts([[0, 90], [100, 10], [200, 90]]);
  assert.deepEqual(gapTurns(s, { at: 0, kind: 'top' }, { at: 200, kind: 'top' }, 100, 20, 300), []);
  assert.deepEqual(gapTurns(pts([[0, 90], [350, 10], [700, 90]]), { at: 0, kind: 'top' }, { at: 700, kind: 'top' }, 350, 20, 300), [{ at: 350, kind: 'bottom' }], 'a half-stroke fits: the dip is the turn');
});

test('paw-l2we5: tidy off = no fill of any type (a bridge too): his points play there', () => {
  const s = pts([...strokes(5000, 9000, 400, 10, 90), ...strokes(11000, 15000, 400, 10, 90, false)]);
  for (const type of ['crossfade', 'bridge', 'hold']) {
    const out = joinFx(s, 10000, joinParams({ type, tidy: false }));
    assert.deepEqual(out.filter((q) => q.at > 9000 && q.at < 11000), [], type);
  }
  assert.ok(joinFx(s, 10000, joinParams({ type: 'bridge' })).some((q) => q.at > 9000 && q.at < 11000), 'tidy on: the bridge strokes through');
});

test('paw-l2we5: withTidy turns a cut\'s fill off and back to exactly what its override had', () => {
  const j = { at: 5000, key: 5000 }, all = (t) => ({ joins: { all: { tidy: t }, at: { 5000: { tidy: true, meet: 1 } } } });
  const off = withTidy(all(false), j, false);
  assert.equal(off.joins.at[5000].tidy, false);
  assert.deepEqual(withTidy(off, j, true).joins.at, { 5000: { tidy: true, meet: 1 } }, 'his tidy: true under a global false comes back');
  assert.deepEqual(withTidy(withTidy({ joins: {} }, j, false), j, true).joins.at, {}, 'no override left behind');
});

test('gapTurns on seeded random crossfades: kinds alternate, every half stands SPACE (0.6 half-stroke), all inside the gap (paw-l2we5)', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let n = 0;
  for (let it = 0; it < 3000; it++) {
    const s = []; let t = 5000, up = rnd() < 0.5; const per = 150 + rnd() * 500;
    while (t < CUT - 50 - rnd() * 1500) { s.push({ at: Math.round(t), pos: Math.round(up ? 70 + rnd() * 25 : 5 + rnd() * 25) }); up = !up; t += per * (0.6 + rnd() * 0.8); if (rnd() < 0.15) t += rnd() * 800; }
    t = CUT + 20 + rnd() * 1500; up = rnd() < 0.5; const per2 = 150 + rnd() * 500, start = t;
    while (t < 16000) {
      if (rnd() < 0.2 && t - start < 2500) { s.push({ at: Math.round(t), pos: Math.round(rnd() * 100) }); t += 60 + rnd() * 150; continue; }   // stray points
      s.push({ at: Math.round(t), pos: Math.round(up ? 70 + rnd() * 25 : 5 + rnd() * 25) }); up = !up; t += per2 * (0.6 + rnd() * 0.8);
    }
    for (let i = 1; i < s.length; i++) if (s[i].at <= s[i - 1].at) s[i].at = s[i - 1].at + 1;
    const g = joinGeom(s, CUT, joinParams({ type: 'crossfade' }));
    if (!g) continue;
    const T = gapTurns(s, g.lastA, g.firstB, CUT, Math.max(4, 0.5 * Math.min(g.ampA, g.ampB)), g.halfMs), all = [g.lastA, ...T, g.firstB];
    n += T.length;
    for (const x of T) assert.ok(x.at > g.lastA.at && x.at < g.firstB.at, `scene ${it}: a turn outside the gap`);
    if (!T.length && g.lastA.kind === g.firstB.kind) continue;   // same-kind ends with no room: a hold
    for (let i = 1; i < all.length; i++) {
      assert.notEqual(all[i].kind, all[i - 1].kind, `scene ${it}: two ${all[i].kind}s in a row`);
      assert.ok(all[i].at - all[i - 1].at >= 0.6 * g.halfMs - 1e-6, `scene ${it}: a half under 0.6 of the pace`);
    }
  }
  assert.ok(n > 500, 'the scenes do fill');
});

test('gapTurns: a wiggle too close to the last turn does not hide a later, lower real top (paw-l2we5)', () => {
  const s = pts([[0, 10], [100, 90], [180, 20], [450, 75], [800, 5], [1600, 80]]);
  // half-stroke 400: the wiggle at 100 is under 0.6 of it from 0; the real top is 75 at 450, then the stroke down to 800
  assert.deepEqual(gapTurns(s, { at: 0, kind: 'bottom' }, { at: 1600, kind: 'top' }, 1000, 30, 400), [{ at: 450, kind: 'top' }, { at: 800, kind: 'bottom' }]);
});
