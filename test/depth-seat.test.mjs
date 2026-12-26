// paw-gy1r: the fused stroke's motion seated on a depth reference's level and size (lib/depth-seat.js), and what carries it
// downstream (fusion.js fusedChannel, strokes.js keepLevel, Where's level auto / off / knots, rederive fuseClean).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seatDepth, slowStats, bodyScale, leadDepth, sizeDepth, levelDrift, CAM, DEPTH } from '../src/lib/depth-seat.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { MARKS } from '../src/lib/anchors.js';
import { strokes } from '../src/lib/strokes.js';
import { pointsFromChannel, levelLine } from '../src/lib/runs-channel.js';
import { fuseClean, withDerive, runDerives } from '../src/lib/rederive.js';
import { T as tl } from './timeline-fixtures.mjs';
import { trackPin } from '../src/lib/flow-timing.js';
import { channelOf } from '../src/lib/runs.js';
import { DEPTH_CASES, CAM_CASES, T, N as SN, stroke, wander, runOf } from './fusion-synth.mjs';
import { channelOf as chOf } from '../src/lib/runs.js';

const fin = Number.isFinite;
const N = 900, t = Array.from({ length: N }, (_, i) => (i * 1000) / 30);
const ph = (i) => (2 * Math.PI * t[i]) / 800;   // a stroke every 0.8 s
/** truth: big strokes about 0.5 to 15 s, then small ones at the deep end */
const truth = (i) => (t[i] < 15000 ? 0.5 + 0.5 * Math.sin(ph(i)) : 0.1 + 0.08 * Math.sin(ph(i)));
/** the fused motion: the same timing, its level gone and every stroke the same size (what fusion makes of it) */
const fused = Float64Array.from({ length: N }, (_, i) => Math.sin(ph(i)));
const stat = (x, a, b) => { const s = Array.from(x).slice(a, b).filter(fin).sort((p, q) => p - q), q = (p) => s[Math.floor(p * (s.length - 1))]; return { mid: q(0.5), size: q(0.95) - q(0.05) }; };
const peaksOf = (x) => { const out = []; for (let i = 1; i + 1 < x.length; i++) if (x[i] > x[i - 1] && x[i] >= x[i + 1]) out.push(i); return out; };

test('seated: the level and size of the reference, the timing of the fused motion', () => {
  const ref = Float64Array.from({ length: N }, (_, i) => truth(i));
  const s = seatDepth(t, fused, ref, { periodMs: 800 });
  assert.ok(s.v && s.used > 0.95 && s.r > 0.7, `used ${s.used} r ${s.r}`);
  const late = stat(s.v, 600, 900), early = stat(s.v, 60, 360);
  assert.ok(Math.abs(late.mid - 0.1) < 0.03, `small strokes sit at the deep end: ${late.mid}`);
  assert.ok(Math.abs(late.size - 0.16) < 0.05, `and stay small: ${late.size}`);
  assert.ok(Math.abs(early.mid - 0.5) < 0.05 && Math.abs(early.size - 1) < 0.15, `big strokes keep theirs: ${early.mid} ${early.size}`);
  // the turns stay where the fused motion has them (a slow affine map), away from the change
  const a = peaksOf(fused).filter((i) => i < 400 || i > 520), b = new Set(peaksOf(s.v));
  assert.ok(a.every((i) => b.has(i) || b.has(i - 1) || b.has(i + 1)), 'turns kept within a frame');
});

test("the reference's spikes, clipped floor and jitter do not come through (slow, robust statistics)", () => {
  const clean = Float64Array.from({ length: N }, (_, i) => truth(i));
  const rough = Float64Array.from(clean, (x, i) => Math.max(0.06, x) + (i % 21 === 0 ? 0.3 : 0) + 0.01 * Math.sin(i * 2.7));
  const a = seatDepth(t, fused, clean, { periodMs: 800 }), b = seatDepth(t, fused, rough, { periodMs: 800 });
  let worst = 0;
  for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(a.v[i] - b.v[i]));
  assert.ok(worst < 0.12, `a spike every 0.7 s moves the seated signal by at most ${worst.toFixed(3)}`);
  // and the seated signal has no spike of its own: its frame-to-frame step stays the fused motion's
  const step = (x) => { let m = 0; for (let i = 1; i < N; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
  assert.ok(step(b.v) < step(a.v) + 0.02, `largest step ${step(b.v).toFixed(3)} vs ${step(a.v).toFixed(3)} on the clean reference`);
});

test('a reference that does not move with the stroke is not used, and says why; one that drops out is cross-faded', () => {
  const noise = Float64Array.from({ length: N }, (_, i) => 0.5 + 0.3 * Math.sin(i * 0.013) + 0.05 * Math.sin(i * 1.3));
  const s = seatDepth(t, fused, noise, { periodMs: 800 });
  assert.ok(!s.v && /does not move with the stroke/.test(s.why));
  assert.match(seatDepth(t, fused, new Float64Array(N).fill(NaN)).why, /seen on 0 %/);
  const gap = Float64Array.from({ length: N }, (_, i) => (i >= 300 && i < 500 ? NaN : truth(i)));
  const g = seatDepth(t, fused, gap, { periodMs: 800 });
  assert.ok(g.v.every(fin), 'no hole where the reference is gone');
  assert.ok(g.used > 0.6 && g.used < 0.9, `used ${g.used}`);
});

test('slowStats: median / p90-p10 / coverage, slow', () => {
  const x = Float64Array.from({ length: 600 }, (_, i) => (i < 300 ? 2 : 5) + Math.sin(i / 2));
  const s = slowStats(x, 90);
  assert.ok(Math.abs(s.mid[100] - 2) < 0.2 && Math.abs(s.mid[500] - 5) < 0.2);
  assert.ok(Math.abs(s.size[100] - 1.9) < 0.3 && s.cov[100] > 0.99);
});

/** level and size of points (pos, larger = out) per 4 s window against the truth (D -1..1 -> pos 0..100) */
function errVsTruth(P, D) {
  const w = [], at = Array.from(P.at), pos = Array.from(P.pos);
  const ip = (x) => { let k = 0; while (k + 1 < at.length && at[k + 1] <= x) k++; return k + 1 < at.length ? pos[k] + ((pos[k + 1] - pos[k]) * (x - at[k])) / (at[k + 1] - at[k] || 1) : NaN; };
  for (let a = 1000; a + 4000 <= T[T.length - 1]; a += 1000) {
    const g = [], h = [];
    for (let i = 0; i < T.length; i++) if (T[i] >= a && T[i] < a + 4000) { g.push(ip(T[i])); h.push(50 + 50 * D(i)); }
    const A = stat(g, 0, g.length), B = stat(h, 0, h.length);
    if (fin(A.mid)) w.push([Math.abs(A.mid - B.mid), Math.abs(A.size - B.size)]);
  }
  return { level: w.reduce((s, x) => s + x[0], 0) / w.length, size: w.reduce((s, x) => s + x[1], 0) / w.length };
}
const turnsOf = (P) => { const out = []; for (let i = 1; i + 1 < P.pos.length; i++) if ((P.pos[i] - P.pos[i - 1]) * (P.pos[i + 1] - P.pos[i]) < 0) out.push(P.at[i]); return out; };
function smart(s, depth) {
  const derives = [{ acts: ['anal', 'penetration'], ...(depth ? { fuse: { depth } } : {}) }];
  const f = fusedChannel(s.run, { aspect: s.aspect, derives });
  return { f, P: pointsFromChannel({ ...s.run, channels: { ...s.run.channels, fused: f } }, 'fused', { strokes: {} }) };
}

test('synthetic depth cases (fusion-synth DEPTH_CASES): level and size from the pair, the turns from fusion', () => {
  const C = Object.fromEntries(DEPTH_CASES.map((c) => [c.id, c.make()]));
  for (const id of ['d-knot-depth', 'd-drift', 'd-dropout']) {
    const s = C[id], a = smart(s, null), b = smart(s, 'pair'), ea = errVsTruth(a.P, s.truth), eb = errVsTruth(b.P, s.truth);
    assert.ok(b.f.depth[0].used > (id === 'd-dropout' ? 0.6 : 0.95), `${id}: used ${b.f.depth[0].used}`);
    assert.ok(eb.level < 0.6 * ea.level, `${id}: level error ${ea.level.toFixed(1)} -> ${eb.level.toFixed(1)}`);
    assert.ok(eb.size <= ea.size + (id === 'd-dropout' ? 3 : 1), `${id}: size error ${ea.size.toFixed(1)} -> ${eb.size.toFixed(1)}`);   // d-dropout: seated on 60 % of its frames
    // the turns: as many (or nearer the truth's count: the seat lifts small strokes at depth past the strokes step's minimum),
    // each within 50 ms of the fused one
    const ta = turnsOf(a.P), tb = turnsOf(b.P), near = ta.filter((x) => tb.some((y) => Math.abs(x - y) <= 50)).length;
    const tt = T.slice(1, -1).filter((_, j) => (s.truth(j + 1) - s.truth(j)) * (s.truth(j + 2) - s.truth(j + 1)) < 0).length;
    assert.ok((Math.abs(ta.length - tb.length) <= 2 || Math.abs(tb.length - tt) < Math.abs(ta.length - tt)) && near >= ta.length - 2, `${id}: turns ${ta.length} / ${tb.length} (truth ${tt}), ${near} kept`);
  }
  const k = errVsTruth(smart(C['d-knot-depth'], 'pair').P, C['d-knot-depth'].truth);
  assert.ok(k.level < 6, `knot scene level within ${k.level.toFixed(1)} pos`);
  // nothing to seat on: fusion's own, bit for bit, and the reason in the info
  const r = C['d-relative-only'], a = smart(r, null), b = smart(r, 'pair');
  assert.deepEqual(Array.from(b.P.pos), Array.from(a.P.pos));
  assert.match(b.f.info[0].depth.why, /no pair tracked/);
  assert.equal(b.f.depth[0].used, undefined);
});

test('strokes: a level step stays in the depth (keepLevel, and the default since paw-dnrv); undrift takes it out as drift', () => {
  const tt = Array.from({ length: 600 }, (_, i) => (i * 1000) / 30), v = tt.map((x, i) => (i < 300 ? 0.6 : 0.15) + (i < 300 ? 0.35 : 0.08) * Math.sin((2 * Math.PI * x) / 900));
  const lv = (P, a, b) => { const q = P.points.filter((p) => p.at >= a && p.at < b).map((p) => p.pos); return q.reduce((s, x) => s + x, 0) / q.length; };
  const keep = strokes(tt, v, { keepLevel: true, undrift: true }), plain = strokes(tt, v), drift = strokes(tt, v, { undrift: true });
  assert.ok(lv(keep, 12000, 19000) < 25, `kept deep: ${lv(keep, 12000, 19000)}`);
  assert.ok(lv(plain, 12000, 19000) < 25, `default keeps it: ${lv(plain, 12000, 19000)}`);
  assert.ok(lv(drift, 12000, 19000) > 35, `undrift re-centers: ${lv(drift, 12000, 19000)}`);
});

test("paw-f498 Where's level on a seated scene: auto keeps the reference's level, off takes it out, knots move the strokes", () => {
  const s = DEPTH_CASES[0].make(), f = smart(s, 'pair').f, run = { ...s.run, channels: { ...s.run.channels, fused: f } };
  const P0 = pointsFromChannel(run, 'fused', { strokes: {} }), A = pointsFromChannel(run, 'fused', { strokes: { level: 'auto' } });
  const mean = (Q, a, b) => { const q = Array.from(Q.pos).filter((_, j) => Q.at[j] > a && Q.at[j] < b); return q.reduce((x, y) => x + y, 0) / q.length; };
  assert.deepEqual(Array.from(A.pos), Array.from(P0.pos), 'auto is the default where seated');
  const L = levelLine(P0.at, P0.pos, 0, 20000), late = L.filter(([ms]) => ms > 12000).map((k) => k[1]), early = L.filter(([ms]) => ms < 8000).map((k) => k[1]);
  assert.ok(L.length >= 5 && Math.max(...late) < Math.min(...early), 'the level line: the deep stretch lower');
  const off = pointsFromChannel(run, 'fused', { strokes: { level: 'off' } });
  assert.ok(Math.abs(mean(off, 12000, 20000) - mean(off, 1000, 8000)) < 0.5 * Math.abs(mean(P0, 12000, 20000) - mean(P0, 1000, 8000)), 'off: the level step mostly gone');
  const K = pointsFromChannel(run, 'fused', { strokes: { level: 'knots', knots: [[0, 75], [20000, 75]] } });
  assert.ok(mean(P0, 12000, 20000) < 35 && mean(K, 12000, 20000) > 60, `knots at 75: level ${mean(P0, 12000, 20000).toFixed(0)} -> ${mean(K, 12000, 20000).toFixed(0)}`);
  assert.ok(Math.min(...K.pos) >= 0 && Math.max(...K.pos) <= 100);
});

test('fuseClean keeps derive.fuse.depth (pick / pair / shaft), drops anything else', () => {
  assert.deepEqual(fuseClean({ depth: 'pair' }), { depth: 'pair' });
  assert.deepEqual(fuseClean({ depth: 'shaft', jit: { dir: true } }), { jit: { dir: true }, depth: 'shaft' });
  assert.deepEqual(fuseClean({ depth: 'fusion' }), { depth: 'fusion' });   // paw-miltm: fusion's own, kept over an automatic seat
  assert.equal(fuseClean({ depth: 7 }), null);
  void channelOf;
});

// ---- camera moves (owner: "during camera moves relativity and core needs to kinda re-calibrate") ----
/** level (median) and swing (p95 - p5) of points over [a, b), sampled at 30 Hz */
function stretchOf(P, a, b) {
  const at = Array.from(P.at), pos = Array.from(P.pos), x = [];
  for (let t2 = a; t2 < b; t2 += 1000 / 30) { let k = 0; while (k + 1 < at.length && at[k + 1] <= t2) k++; if (k + 1 < at.length) x.push(pos[k] + ((pos[k + 1] - pos[k]) * (t2 - at[k])) / (at[k + 1] - at[k] || 1)); }
  const s = stat(x, 0, x.length);
  return { level: s.mid, swing: s.size };
}
const around = (c, s, P) => [stretchOf(P, 1000, c.move[0] - 500), stretchOf(P, c.move[1] + 500, T[T.length - 1] - 1000)];

test('camera moves: a push-in changes neither the level nor the swing; a pan nothing; a zoom at depth stays at depth', () => {
  const C = Object.fromEntries(CAM_CASES.map((c) => [c.id, c]));
  const z = C['c-zoom'], s = z.make();
  const bs = bodyScale(s.run, T.map((_, i) => i), T, s.aspect);
  assert.ok(bs.s && bs.zoom > 1.35 && bs.zoom < 1.65, `body unit sees the 1.5x push-in: ${bs.zoom.toFixed(2)}`);
  assert.ok(bs.move.some((x) => x > 0.9) && bs.move.slice(0, 200).every((x) => x < 0.1), 'move = the push-in only');
  const [fa, fb] = around(z, s, smart(s, null).P);
  assert.ok(Math.abs(fb.swing / fa.swing - 1) < 0.15, `fused swing across the push-in ${fa.swing.toFixed(0)} -> ${fb.swing.toFixed(0)}`);
  const [la, lb] = around(z, s, smart(s, 'pair').P);
  assert.ok(Math.abs(lb.level - la.level) < 8 && Math.abs(lb.swing / la.swing - 1) < 0.2, `seated on the pair: level ${la.level.toFixed(0)} -> ${lb.level.toFixed(0)}, swing ${la.swing.toFixed(0)} -> ${lb.swing.toFixed(0)}`);
  // without the body units (the push-in read as the bodies moving apart): what it was
  const keep = { ...CAM }; CAM.ZOOM = Infinity; CAM.ABS_MOVE = 0;
  try { const [oa, ob] = around(z, s, smart(z.make(), 'pair').P); assert.ok(Math.abs(ob.level - oa.level) > 40, `old: ${oa.level.toFixed(0)} -> ${ob.level.toFixed(0)}`); } finally { Object.assign(CAM, keep); }
  const p = C['c-pan'], ps = p.make(), [pa, pb] = around(p, ps, smart(ps, 'pair').P);
  assert.ok(Math.abs(pb.level - pa.level) < 8 && Math.abs(pb.swing / pa.swing - 1) < 0.15, `pan: level ${pa.level.toFixed(0)} -> ${pb.level.toFixed(0)}, swing ${pa.swing.toFixed(0)} -> ${pb.swing.toFixed(0)}`);
  const d = C['c-zoom-depth'], ds = d.make(), [, db] = around(d, ds, smart(ds, 'pair').P);
  assert.ok(db.level < 35 && db.swing < 30, `zoom during the small strokes: they stay deep and small (level ${db.level.toFixed(0)}, swing ${db.swing.toFixed(0)})`);
  // nothing moves the camera in the depth cases: no body unit, nothing changes
  assert.equal(bodyScale(DEPTH_CASES[0].make().run, T.map((_, i) => i), T, 16 / 9).s, null);
});

// paw-o23z: the mask-measured shaft leads the fused output wherever it is confidently measured, stretch by stretch
function leadRun({ from = 'mask', sign = 1 } = {}) {
  const truth = Array.from({ length: SN }, (_, i) => 0.5 + 0.5 * stroke(i)), amp = wander(6, 2500).map((x) => 1 + 0.45 * x), drift = wander(10, 3000);
  const body = (i) => (T[i] >= 9500 && T[i] < 11000 ? 0.15 : amp[i]) * stroke(Math.max(0, i - 4)) + 0.35 * drift[i];   // the points wander, miss, lag
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.5 - 0.02 * body(i)] }, c2_hips: { at: (i) => [0.55, 0.45 + 0.03 * body(i)] }, c2_torso: { at: (i) => [0.62, 0.32 + 0.025 * body(i)] } });
  const hid = (ms) => (ms >= 5000 && ms < 8000) || (ms >= 13000 && ms < 15500);
  const len = T.map((ms, i) => [ms, hid(ms) ? null : truth[i]]);
  run.channels.sem_c2_penis_len = channelOf(len);
  run.channels.sem_c2_penis_in = channelOf(len.map(([ms, v]) => [ms, v == null ? null : 1 - v]));
  run.channels.sem_c2_penis_in_conf = channelOf(T.map((ms) => [ms, hid(ms) ? 0 : 0.95]));
  run.scenes = [{ start_ms: 0, end_ms: T[SN - 1] + 1, sign, shaft: { c2_penis: { source: 'sam', ...(from ? { from } : {}), full: 'seen', l_full_w: 8 } } }];
  return { run, truth, hid };
}
test('paw-o23z the mask-measured shaft is the fused depth where it is seen, fusion carries the rest seated on it, no step at a handover', () => {
  const { run, truth, hid } = leadRun(), f = fusedChannel(run, { signs: () => 1 }), old = fusedChannel(leadRun({ from: null }).run, { signs: () => 1 });
  const mae = (v, sel) => { let s = 0, n = 0; for (let i = 0; i < SN; i++) if (fin(v[i]) && sel(i)) { s += Math.abs(v[i] - truth[i]); n++; } return s / n; };
  const seen = (i) => !hid(T[i]) && !hid(T[i] - 300) && !hid(T[i] + 300);
  assert.ok(f.info[0].lead.share > 0.6 && f.info[0].lead.from === 'fit', JSON.stringify(f.info[0].lead));
  assert.ok(mae(f.v, seen) < 0.025, `seen ${mae(f.v, seen)}`);   // (paw-8i5g: where the body misses a stretch the fit no longer hands it to the reading)
  assert.ok(mae(old.v, seen) > 0.15 && old.info[0].lead === undefined, 'a crop-pass shaft (no from: mask) changes nothing');
  assert.ok(mae(f.v, (i) => hid(T[i])) < mae(old.v, (i) => hid(T[i])) + 0.06, 'the hidden stretches stay with fusion');
  let step = 0;   // at the handovers (the shaft hidden or seen again)
  for (let i = 1; i < SN; i++) if (hid(T[i] - 300) !== hid(T[i] + 300)) step = Math.max(step, Math.abs(f.v[i] - f.v[i - 1] - (truth[i] - truth[i - 1])));
  assert.ok(step < 0.2, `step ${step}`);
  const down = fusedChannel(leadRun({ sign: -1 }).run, { signs: () => -1 });
  assert.ok(mae(Float32Array.from(down.v, (y) => 1 - y), seen) < 0.025, 'the scene sign maps the shaft into the signal: it plays the right way');
  // paw-8i5g: a mark and the reading are evidence in one fit: the reading still teaches, the mark holds on its frame
  const a = fusedChannel(run, { signs: () => 1, derives: [{ anchors: [{ ms: 2000, pos: 50 }] }] }), q = a.t.findIndex((t) => t >= 2000);
  assert.ok(a.info[0].lead?.share > 0.6, 'the reading still teaches with a mark on the scene');
  assert.ok(Math.abs(a.v[q] - 0.5) <= MARKS.AGREE, `the middle mark reads ${a.v[q]}`);
});

// paw-o23z: the area reading leads; the length reading calibrates it (the owner's hand-set full length included), stands in where
// the area is flagged, and a strong disagreement of the two leaves the stretch to fusion
function areaRun({ areaOff = 0.35 } = {}) {
  const { run, truth, hid } = leadRun(), P = 'sem_c2_penis_', A = 16 / 9, LF = 0.3, b = [0.3, 0.5];
  const flag = (ms) => ms >= 2500 && ms < 4000, wrong = (ms) => ms >= 16500 && ms < 18000;
  const geo = (f) => channelOf(T.map((ms, i) => [ms, hid(ms) ? null : f(truth[i])]));
  Object.assign(run.channels, { [P + 'bx']: geo(() => b[0]), [P + 'by']: geo(() => b[1]), [P + 'ex']: geo((v) => b[0] + (v * LF) / A), [P + 'ey']: geo(() => b[1]), [P + 'w']: geo(() => 0.05) });
  // the area: a little smaller-scaled than the length (its own full), wrong under an occluder (flagged), wrong but sure in `wrong`
  run.channels[P + 'ain'] = channelOf(T.map((ms, i) => [ms, hid(ms) ? null : 1 - (0.1 + 0.8 * truth[i]) + (flag(ms) ? 0.4 : 0) + (wrong(ms) ? areaOff : 0)]));
  run.channels[P + 'ain_conf'] = channelOf(T.map((ms) => [ms, hid(ms) || flag(ms) ? 0 : 0.95]));
  return { run, truth, hid, flag, wrong };
}
test('paw-o23z the area reading leads, on the length reading\'s scale; the length stands in where the area is flagged; a disagreement is left to fusion', () => {
  const { run, truth, hid, flag, wrong } = areaRun(), f = fusedChannel(run, { signs: () => 1 }), L = f.info[0].lead;
  const mae = (v, sel) => { let s = 0, n = 0; for (let i = 0; i < SN; i++) if (fin(v[i]) && sel(i)) { s += Math.abs(v[i] - truth[i]); n++; } return s / n; };
  const away = (ms, p) => !p(ms) && !p(ms - 300) && !p(ms + 300);
  assert.ok(L.area > 0.5 && L.length > 0.05 && L.disagree > 0.05, JSON.stringify(L));
  assert.ok(mae(f.v, (i) => away(T[i], hid) && away(T[i], flag) && away(T[i], wrong)) < 0.03, 'area-led, in the length reading\'s units');
  assert.ok(mae(f.v, (i) => flag(T[i]) && away(T[i], (ms) => !flag(ms))) < 0.03, 'flagged area: the length reading leads');
  const ld = leadDepth(run, 0, T.slice(0, SN));
  assert.ok(ld.d.every((x, i) => !(wrong(T[i]) && fin(x))), 'the disagreeing stretch is not led');
  // the owner's full length (lib/shaft-fix.js, anchor units = frame heights here): twice the real one -> the depth reads half out
  const fixed = fusedChannel(run, { signs: () => 1, derives: [{ shaft: { fix: [{ t: 0, L: 0.6 }] } }] });
  const seen = (i) => away(T[i], hid) && away(T[i], flag) && away(T[i], wrong);
  let s = 0, n = 0;
  for (let i = 0; i < SN; i++) if (seen(i) && fin(fixed.v[i])) { s += Math.abs(fixed.v[i] - truth[i] / 2); n++; }
  assert.ok(s / n < 0.04, `a hand-set full length rescales the lead: ${s / n}`);
});

// vNEXT: a tongue on the shaft (sidecar pair measure) leads, read along the corrected axis; licking has no insertion lead
function tongueRun({ off = false, gone = (ms) => ms >= 7000 && ms < 8500, acts = ['licking', 'penis'] } = {}) {
  const { run, truth } = leadRun(), P = 'sem_c2_penis_', A = 16 / 9, LF = 0.4, b = off ? [1.0, 0.7] : [0.6, 0.7], u = [-Math.cos(0.4), -Math.sin(0.4)];
  const pt = (s) => [b[0] + (s * u[0]) / A, b[1] + s * u[1]], ch = (f) => channelOf(T.map((ms, i) => [ms, f(i, ms)]));
  Object.assign(run.channels, { [P + 'bx']: ch(() => b[0]), [P + 'by']: ch(() => b[1]), [P + 'ex']: ch(() => pt(LF)[0]), [P + 'ey']: ch(() => pt(LF)[1]), [P + 'w']: ch(() => 0.05),
    [P + 'on_x']: ch((i, ms) => (gone(ms) ? null : pt(LF * (0.2 + 0.7 * truth[i]))[0] + 0.01 * u[1])), [P + 'on_y']: ch((i, ms) => (gone(ms) ? null : pt(LF * (0.2 + 0.7 * truth[i]))[1] - 0.01 * u[0])),
    [P + 'on_ct']: ch((i) => (truth[i] > 0.95 ? 0 : 0.4)), [P + 'on_conf']: ch((i, ms) => (gone(ms) ? 0 : 0.9)) });
  run.scenes[0].shaft.c2_penis.on = { name: 'c1_tongue' };
  return { run, truth: truth.map((x) => 0.2 + 0.7 * x), gone, derives: [{ acts }] };
}
test('vNEXT the tongue\'s place along the shaft leads (0 base .. 1 tip), lifted it still counts, licking drops the insertion lead', () => {
  const { run, truth, gone, derives } = tongueRun(), f = fusedChannel(run, { signs: () => 1, derives });
  const mae = (v, sel) => { let s = 0, n = 0; for (let i = 0; i < SN; i++) if (fin(v[i]) && sel(i)) { s += Math.abs(v[i] - truth[i]); n++; } return s / n; };
  const away = (i) => !gone(T[i]) && !gone(T[i] - 300) && !gone(T[i] + 300);
  assert.ok(f.info[0].pair?.share > 0.8 && f.info[0].pair.bounded && f.info[0].lead === undefined, JSON.stringify([f.info[0].pair, f.info[0].lead]));
  assert.ok(mae(f.v, away) < 0.02, `tongue-led ${mae(f.v, away)}`);
  const pen = fusedChannel(run, { signs: () => 1, derives: [{ acts: ['penetration', 'oral'] }] });
  assert.ok(pen.info[0].lead && pen.info[0].pair, 'with an opening the insertion leads where the tongue is not read');
});
test('vNEXT a shaft whose base is off the picture: the tongue reads from the tip (shaft widths); a hand-set full length gives the base scale back', () => {
  const { run, truth, gone, derives } = tongueRun({ off: true }), f = fusedChannel(run, { signs: () => 1, derives });
  assert.ok(f.info[0].pair && !f.info[0].pair.bounded, JSON.stringify(f.info[0].pair));
  const sel = T.slice(0, SN).map((ms, i) => i).filter((i) => !gone(T[i]) && fin(f.v[i]));
  const m = (a) => sel.reduce((s, i) => s + a(i), 0) / sel.length, mv = m((i) => f.v[i]), mt = m((i) => truth[i]);
  const r = m((i) => (f.v[i] - mv) * (truth[i] - mt)) / Math.sqrt(m((i) => (f.v[i] - mv) ** 2) * m((i) => (truth[i] - mt) ** 2));
  assert.ok(r > 0.98, `follows the tongue from the tip: r ${r}`);
  const fixed = fusedChannel(run, { signs: () => 1, derives: [{ ...derives[0], shaft: { fix: [{ t: 0, L: 0.4 }] } }] });
  assert.ok(fixed.info[0].pair.bounded, 'the owner\'s full length: 0 base .. 1 tip again');
});

// end-on: a stroke along the camera axis read from the anchor's size against the receivers' (lib/depth-seat.js sizeDepth / sizeLead)
function endOnRun({ side = false, zoom = 0, angle = null } = {}) {
  const n = 360, t = Array.from({ length: n }, (_, i) => (i * 1000) / 30), A = 16 / 9, ids = { c2_penis: 4, c2_balls: 5, c1_head: 6, t2_head: 7 };
  const s = (i) => 0.06 * Math.sin((2 * Math.PI * t[i]) / 950), Z = (i) => 1.5 - (side ? 0 : s(i)), cam = (i) => 1 + zoom * Math.sin((2 * Math.PI * t[i]) / 6000);
  const rng = ((x) => () => ((x = (x * 16807) % 2147483647) / 2147483647 - 0.5))(7);
  // world points (m): the anchor around its root, the heads beside the tip; projected with f = 1.2 frame heights
  const P = { c2_penis: Array.from({ length: 12 }, (_, j) => [0.03 * Math.cos(j), -0.02 + 0.03 * Math.sin(j), 0.3]), c2_balls: Array.from({ length: 12 }, (_, j) => [0.06 * Math.cos(j * 2.1), 0.1 + 0.05 * Math.sin(j * 2.1), 0]),
    c1_head: Array.from({ length: 12 }, (_, j) => [-0.18 + 0.08 * Math.cos(j), -0.05 + 0.07 * Math.sin(j), 0.35]), t2_head: Array.from({ length: 12 }, (_, j) => [0.18 + 0.08 * Math.cos(j), -0.05 + 0.07 * Math.sin(j), 0.35]) };
  let k = 0;
  const idx = {};
  for (const g of Object.keys(P)) idx[g] = P[g].map(() => k++);
  const ov = t.map((_, i) => {
    const pts = new Array(k);
    for (const [g, L] of Object.entries(P)) L.forEach((p, j) => {
      const own = g.startsWith('c2_'), x = p[0] + (own && side ? 0.25 * s(i) / 0.06 * 0.06 : 0), z = p[2] + (own ? Z(i) : 1.5), f = 1.2 * cam(i);
      pts[idx[g][j]] = [0.5 + (f * x) / z / A + 0.0004 * rng(), 0.45 + (f * (p[1] + 0.12)) / z + 0.0004 * rng(), 1, 0, 0, ids[g]];
    });
    return { pts };
  });
  const channels = {};
  for (const [g, L] of Object.entries(idx)) for (const [a, c] of [['x', 0], ['y', 1]]) channels[`sem_${g}_${a}`] = channelOf(t.map((ms, i) => [ms, L.reduce((q, j) => q + ov[i].pts[j][c], 0) / L.length]));
  const run = { id: 'e', channels, frames: { t: Float64Array.from(t), ov }, scenes: [{ start_ms: 0, end_ms: t[n - 1] + 1, groups: Object.fromEntries(Object.entries(ids).map(([g, id]) => [`sem_${g}`, { id }])) }] };
  return { run, t, truth: Float64Array.from(t, (_, i) => s(i)), view: angle ? { angle, hand: true } : null };
}
const r1 = (a, b) => { const m = (x) => Array.from(x).filter(fin).reduce((p, q) => p + q, 0) / Array.from(x).filter(fin).length; const ma = m(a), mb = m(b); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) if (fin(a[i]) && fin(b[i])) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb); };
test('end-on: the size reading follows a stroke along the lens, a zoom cancels, it leads; across the picture (side) it never does', () => {
  const e = endOnRun(), sd = sizeDepth(e.run, 0, e.t);
  assert.ok(sd && sd.owner === 'c2' && sd.receivers.length === 2, JSON.stringify(sd && { o: sd.owner, r: sd.receivers }));
  assert.ok(r1(sd.d, e.truth) > 0.97 && r1(sd.rad, e.truth) > 0.9, `size ${r1(sd.d, e.truth)} radial ${r1(sd.rad, e.truth)}`);
  assert.ok(sd.lead.filter(fin).length > 0.8 * e.t.length, `led ${sd.lead.filter(fin).length}`);
  const z = endOnRun({ zoom: 0.15 }), sz = sizeDepth(z.run, 0, z.t);
  assert.ok(r1(sz.d, z.truth) > 0.95, `under a zoom: ${r1(sz.d, z.truth)}`);
  const sd2 = endOnRun({ side: true }), ss = sizeDepth(sd2.run, 0, sd2.t);
  assert.ok(!ss || ss.lead.filter(fin).length < 0.1 * sd2.t.length, `side: led ${ss?.lead.filter(fin).length}`);
  const f = fusedChannel(e.run, { signs: () => 1 });
  assert.ok(f.info[0].size?.share > 0.7 && r1(Float64Array.from(f.v), e.truth) > 0.95, JSON.stringify(f.info[0].size));
  const cut = sizeDepth(e.run, 0, e.t, { view: { angle: 'side', hand: true } });
  assert.ok(cut.lead.filter(fin).length < sd.lead.filter(fin).length, 'a hand-set side view outranks the guess');
});

// ---- paw-miltm: the owner's knot shot (small bounces, a slow sink, the knot in): fusion's detrend took the sink out and made a rise ----
/** 20 s, one character's hips + balls barely moving (fusion's rows weak), the sidecar pick ('proj', its points / samples) carrying the
 *  truth: 0.8 s bounces of 0.15 over a level of 0.85, sinking to 0.15 between 8 and 14 s (sink = false: the level stays); scenes:
 *  run scenes [[start, end]] (none: one 20 s scene) */
function sinkRun(sink = true, scenes = null, yOf = null) {
  const lvl = (ms) => (!sink || ms < 8000 ? 0.85 : ms < 14000 ? 0.85 - (0.7 * (ms - 8000)) / 6000 : 0.15);
  const y = yOf || ((i) => lvl(T[i]) + 0.075 * Math.sin((2 * Math.PI * T[i]) / 800));
  const run = runOf({ c1_hips: { at: (i) => [0.4, 0.5 + 0.05 * (y(i) - 0.5)] }, c1_balls: { at: (i) => [0.42, 0.55 + 0.04 * (y(i) - 0.5)] } }, { pair: false, jitter: 0.004 });
  run.channels.proj = chOf(T.map((ms, i) => [ms, y(i)]));
  run.samples = { t: Float64Array.from(T), v: Float64Array.from(T, (_, i) => 100 * y(i)) };
  run.scenes = (scenes || []).map(([a, b]) => ({ start_ms: a, end_ms: b, sign: 1 }));
  run.notes = (scenes || [0]).map((_, k) => ({ code: 'primary', scene_index: k, data: { chosen: 'proj' } }));
  run.params.primary = 'proj';
  return { run, y };
}
const SHORT = [[0, 6000], [6000, 15000], [15000, T[T.length - 1] + 1]];   // the sink inside a 9 s scene

test('levelDrift: a slow sink under small strokes travels several strokes; steady strokes on a held level do not', () => {
  const a = sinkRun(true), b = sinkRun(false);
  const da = levelDrift(T, T.map((_, i) => a.y(i))), db = levelDrift(T, T.map((_, i) => b.y(i)));
  assert.ok(da > DEPTH.AUTO_PICK, `sink: ${da}`);
  assert.ok(db < 0.5, `held: ${db}`);
  assert.ok(Number.isNaN(levelDrift(T.slice(0, 20), T.slice(0, 20).map(() => 0.5))), 'no strokes: no measure');
});

test('the pick carries and its level sinks in a short scene: the fused stroke sits on it by itself (auto); the fusion chip keeps fusion\'s own', () => {
  const { run } = sinkRun(true, SHORT), at = (c, ms) => c.v[Math.round((ms * 30) / 1000)];
  const ch = fusedChannel(run, { derives: [] }), d = ch.info[1].depth;
  assert.equal(ch.info[1].carrier?.id, 'primary');
  assert.ok(d?.auto && d.from === 'pick' && d.used > 0.9, JSON.stringify(d));
  assert.ok(at(ch, 7000) > 0.7 && at(ch, 14500) < 0.3, `the sink kept: ${at(ch, 7000)} -> ${at(ch, 14500)}`);
  assert.equal(ch.info[0].depth, undefined, 'a held level beside it: nothing seated');
  const own = fusedChannel(run, { derives: [null, { fuse: { depth: 'fusion' } }] });
  assert.equal(own.info[1].depth, undefined);
  assert.ok(at(own, 14500) > at(own, 7000) - 0.1, "fusion's own: the sink is gone (why the seat)");
  assert.equal(fusedChannel(sinkRun(false, SHORT).run, { derives: [] }).info[1].depth, undefined, 'a held level: nothing seated');
  assert.equal(fusedChannel(sinkRun(true).run, { derives: [] }).info[0].depth, undefined, `a scene over ${DEPTH.AUTO_MAX_MS} ms: never by itself`);
});

test('no strokes to speak of, no seat: a hold drifting under jitter, a sink of tracker noise, two big strokes then a hold', () => {
  let q = 7; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647 - 0.5; };
  const cases = {
    'drift + jitter': (i) => 0.5 + (0.3 * (T[i] - 6000)) / 9000 + 0.02 * rnd(),
    'drift + wobble': (i) => 0.5 + (0.3 * (T[i] - 6000)) / 9000 + 0.01 * Math.sin((2 * Math.PI * T[i]) / 600),
    'noise-only sink': (i) => 0.8 - 0.4 * Math.min(1, Math.max(0, (T[i] - 8000) / 4000)) + 0.01 * rnd(),
    'strokes then a hold': (i) => (T[i] < 9000 ? 0.5 + 0.3 * Math.sin((2 * Math.PI * T[i]) / 3000) : 0.5 + 0.004 * Math.sin((2 * Math.PI * T[i]) / 500)),
  };
  for (const [nm, y] of Object.entries(cases)) {
    const I = T.map((_, i) => i).filter((i) => T[i] >= 6000 && T[i] < 15000);
    assert.ok(Number.isNaN(levelDrift(I.map((i) => T[i]), I.map(y))), `${nm}: no measure`);
    assert.equal(fusedChannel(sinkRun(true, SHORT, y).run, { derives: [] }).info[1].depth, undefined, `${nm}: not seated`);
  }
});

test("a stored 'fusion' round trip: fuseClean -> the shot's derive -> runDerives -> fusedChannel keeps fusion's own, and is no Track pin", () => {
  const { run } = sinkRun(true, SHORT), shots = SHORT.map(([a, b]) => ({ start_ms: a, end_ms: b }));
  const auto = fusedChannel(run, { derives: runDerives(run, tl({ shots })) });
  assert.ok(auto.info[1].depth?.auto, 'nothing stored: the automatic seat');
  const fuse = fuseClean({ depth: 'fusion' }), withF = shots.map((x, k) => (k === 1 ? withDerive(x, run.id, { fuse }) : x));
  const dv = runDerives(run, tl({ shots: withF }));
  assert.deepEqual(dv[1].fuse, { depth: 'fusion' });
  const own = fusedChannel(run, { derives: dv });
  assert.equal(own.info[1].depth, undefined, "fusion's own, and no stale word from the cached scene info");
  assert.equal(trackPin(dv[1]), null, "fusion's own depth alone keeps flow's timing");
  assert.equal(trackPin({ fuse: { depth: 'fusion', pin: ['x'] } }), 'fuse');
  assert.equal(trackPin({ fuse: { depth: 'pick' } }), 'fuse');
});
