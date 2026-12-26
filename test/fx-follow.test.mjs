// paw-5q927, Strength follows (lib/fx-follow.js through lib/fx.js applyFx, lib/fx-handles.js): a modifier's strength from
// Thrust, a tracked part or a mask, between the weakest and strongest pills. Flat (no source) plays as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, baseTurns, FX_KINDS } from '../src/lib/fx.js';
import { followOf, thrustStrokes, mapper, FOLLOW_LO, FOLLOW_HI } from '../src/lib/fx-follow.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { fxParams } from '../src/lib/fx.js';
import { posAt } from '../src/lib/core/script.js';

const T0 = 1000, T1 = 9000, PER = 1000;
/** Strokes every PER ms from a top at 90 (bottoms at PER/2 + k PER), sampled every 20 ms: even strokes soft (down to 55),
 *  odd ones hard (down to 5): more travel in the same time, so faster into the bottom too. */
function strokes(end = 10000) {
  const out = [];
  for (let t = 0; t <= end; t += 20) {
    const k = Math.floor(t / PER), u = (t % PER) / PER, lo = k % 2 === 1 ? 5 : 55;
    out.push({ at: t, pos: Math.round(lo + (90 - lo) * (0.5 + 0.5 * Math.cos(2 * Math.PI * u))) });
  }
  return out;
}
const base = strokes();
/** The same strokes as their turns only (what a hand-made script has: Tremolo and Wriggle add points between them). */
const sparse = [base[0], ...baseTurns(base, 1, 9999).map(({ at, pos }) => ({ at, pos })), base[base.length - 1]];
const bumpMod = (params = {}, o = {}) => ({ id: 'b', kind: 'bumping', t0: T0, t1: T1, params: { bounce: 10, count: 1, ...params }, ...o });
/** The rebound per deep turn in the span: the highest point within 150 ms after the floor, over the floor. */
function rebounds(out) {
  return baseTurns(base, T0 + 200, T1 - 200).filter((x) => x.kind === 'bottom').map((b) => {
    const near = out.filter((q) => q.at > b.at - 250 && q.at < b.at + 150), floor = Math.min(...near.map((q) => q.pos)), k = out.findIndex((q) => q.at > b.at - 250 && q.pos === floor);
    const n = Math.round((b.at - PER / 2) / PER);   // the stroke's number (its bottom at n PER + PER / 2)
    return { at: b.at, n, hard: n % 2 === 1, size: Math.max(...out.slice(k, k + 3).map((q) => q.pos)) - floor };
  });
}

test('Flat: no source, an unknown one or a kind without a strength plays byte-identically', () => {
  const flat = applyFx(base, [bumpMod()]);
  for (const s of [undefined, null, 'flat', 'nonsense', 'part:', 'mask:Bad Name']) assert.deepEqual(applyFx(base, [bumpMod({ strengthFrom: s })]), flat, String(s));
  const nudge = { id: 'n', kind: 'nudge', t0: T0, t1: T1, params: { at: 1500, dms: 30, dpos: 0, strengthFrom: 'thrust' } };
  assert.deepEqual(applyFx(base, [nudge]), applyFx(base, [{ ...nudge, params: { at: 1500, dms: 30, dpos: 0 } }]));
  assert.equal(followOf(nudge, fxParams(nudge), FX_KINDS.nudge, base, T0, T1), null);
});

test('the kinds with a strength name it', () => {
  const S = Object.fromEntries(Object.entries(FX_KINDS).filter(([, k]) => k.strength).map(([id, k]) => [id, k.strength.key]));
  assert.deepEqual(S, { bumping: 'bounce', flick: 'bounce', slap: 'bounce', throbbing: 'amount', winking: 'amount', amplitude: 'factor', offset: 'amount', tremolo: 'depth', wriggle: 'slip', shudder: 'size', grind: 'size', humanize: 'amount' });   // paw-bdcy2: Amplitude, Depth shift and Humanize follow too
  assert.deepEqual(['bumping', 'flick', 'slap', 'throbbing'].map((k) => FX_KINDS[k].strength.hit), ['bottom', 'top', 'bottom', undefined], 'a bump reads its hits');
});

test('Thrust: each stroke is its travel x its arrival speed; a hard thrust gets a bigger bump, bounded by the pills', () => {
  const S = thrustStrokes(base, T0, T1);
  const soft = S.find((s) => Math.abs(s.at - 2500) < 60), hard = S.find((s) => Math.abs(s.at - 1500) < 60);
  assert.ok(hard.v > 4 * soft.v, `hard ${hard.v} soft ${soft.v}`);
  const R = rebounds(applyFx(base, [bumpMod({ strengthFrom: 'thrust' })])), hs = R.filter((r) => r.hard).map((r) => r.size), ss = R.filter((r) => !r.hard).map((r) => r.size);
  console.log(`thrust: soft bumps ${ss}, hard bumps ${hs} (flat: ${rebounds(applyFx(base, [bumpMod()])).map((r) => r.size)})`);
  assert.ok(hs.length >= 3 && ss.length >= 3);
  for (const h of hs) assert.ok(Math.abs(h - 10 * FOLLOW_HI) <= 1, `hard ${h}`);
  for (const s of ss) assert.ok(Math.abs(s - 10 * FOLLOW_LO) <= 1, `soft ${s}`);
  // the pills bound them
  const R2 = rebounds(applyFx(base, [bumpMod({ strengthFrom: 'thrust', strengthLo: 1, strengthHi: 1.2 })]));
  for (const r of R2) assert.ok(Math.abs(r.size - (r.hard ? 12 : 10)) <= 1, `${r.at}: ${r.size}`);
});

test('Thrust that does not change over the span plays flat and says so', () => {
  const even = []; for (let t = 0; t <= 10000; t += 20) even.push({ at: t, pos: Math.round(50 + 40 * Math.cos((2 * Math.PI * t) / PER)) });
  const e = bumpMod({ strengthFrom: 'thrust' });
  assert.equal(followOf(e, fxParams(e), FX_KINDS.bumping, even, T0, T1).why, 'still');
  assert.deepEqual(applyFx(even, [e]), applyFx(even, [bumpMod()]));
});

/** A part's speed: still, with a jolt at each deep turn, big on the odd turns listed. */
const jolts = (big) => { const t = [], v = []; for (let x = 0; x <= 10000; x += 33) { t.push(x); const b = Math.round((x - PER / 2) / PER), near = Math.abs(x - (b * PER + PER / 2)) < 40; v.push(near ? (big.includes(b) ? 9 : 2) : 0.5); } return { t: Float64Array.from(t), v: Float32Array.from(v) }; };

test('A tracked part: a part that jolts more at the hit gives a bigger bump; untracked plays flat', () => {
  const asked = [], partMotion = (name, a, b) => { asked.push([name, a, b]); return name === 'c1_penis' ? jolts([2, 5, 7]) : null; };
  const out = applyFx(base, [bumpMod({ strengthFrom: 'part:c1_penis' })], { partMotion });
  assert.deepEqual(asked[0], ['c1_penis', T0, T1]);
  const R = rebounds(out), big = R.filter((r) => [2, 5, 7].includes(r.n)), small = R.filter((r) => ![2, 5, 7].includes(r.n));
  console.log(`part: bumps at the big jolts ${big.map((r) => r.size)}, the small ${small.map((r) => r.size)}`);
  for (const r of big) assert.ok(r.size >= 17, `${r.at}: ${r.size}`);
  for (const r of small) assert.ok(r.size <= 4, `${r.at}: ${r.size}`);
  const e = bumpMod({ strengthFrom: 'part:c2_hips' });
  assert.equal(followOf(e, fxParams(e), FX_KINDS.bumping, base, T0, T1, { partMotion }).why, 'untracked');
  assert.deepEqual(applyFx(base, [e], { partMotion }), applyFx(base, [bumpMod()]));
  assert.deepEqual(applyFx(base, [e]), applyFx(base, [bumpMod()]), 'no partMotion at all: flat');
});

test('A mask: a part that stretches more gives a bigger bump; no answer for this span or part plays flat', () => {
  const s = jolts([3, 6]), mask = { t0: T0, t1: T1, part: 'stomachbulge', t: Array.from(s.t), v: Array.from(s.v) };
  const out = applyFx(base, [bumpMod({ strengthFrom: 'mask:stomachbulge' }, { strengthMask: mask })]);
  const R = rebounds(out), big = R.filter((r) => [3, 6].includes(r.n));
  console.log(`mask: bumps at the big stretches ${big.map((r) => r.size)}, the rest ${R.filter((r) => !big.includes(r)).map((r) => r.size)}`);
  for (const r of R) assert.ok(big.includes(r) ? r.size >= 17 : r.size <= 4, `${r.at}: ${r.size}`);
  const flat = applyFx(base, [bumpMod()]);
  for (const m of [undefined, { ...mask, t1: T1 + 1 }, { ...mask, part: 'penis' }]) {
    const e = bumpMod({ strengthFrom: 'mask:stomachbulge' }, { strengthMask: m });
    assert.deepEqual(applyFx(base, [e]), flat);
    assert.equal(followOf(e, fxParams(e), FX_KINDS.bumping, base, T0, T1).why, 'nomask');
  }
});

test('Throbbing, Wriggle and Tremolo scale over time', () => {
  const hold = [{ at: 0, pos: 60 }, { at: 10000, pos: 60 }];
  const mask = { t0: T0, t1: T1, part: 'penis', t: [], v: [] };
  for (let t = 0; t <= 10000; t += 50) { mask.t.push(t); mask.v.push(t < 5000 ? 0 : 1); }
  const th = (p, o) => applyFx(hold, [{ id: 'th', kind: 'throbbing', t0: T0, t1: T1, params: { amount: 20, attack: 100, ...p }, ...o }]);
  const dips = (out, a, b) => Math.max(...out.filter((q) => q.at >= a && q.at < b).map((q) => 60 - q.pos));
  const was = th({}), now = th({ strengthFrom: 'mask:penis' }, { strengthMask: mask });
  assert.equal(dips(was, T0, 4500), 20);
  assert.equal(dips(now, T0, 4500), 5, 'the quiet half: 20 x 0.25');
  assert.ok(dips(now, 5500, T1) >= 34, `the stretched half: 20 x 1.75 (${dips(now, 5500, T1)})`);
  // Tremolo: the shake grows with the thrust
  const tr = (p) => applyFx(sparse, [{ id: 't', kind: 'tremolo', t0: T0, t1: T1, params: { rate: 6, depth: 16, ...p } }], { maxSpeed: 2000 });
  const dev = (out, k) => { const a = k * PER + 100, b = a + 800; return Math.max(...out.filter((q) => q.at > a && q.at < b).map((q) => Math.abs(q.pos - posAt(sparse, q.at)))); };
  const tf = tr({ strengthFrom: 'thrust' });
  assert.ok(dev(tf, 3) > 2 * dev(tf, 4), `tremolo hard ${dev(tf, 3)} soft ${dev(tf, 4)}`);
  // Wriggle: bigger slips on the hard strokes
  const wr = (p) => applyFx(sparse, [{ id: 'w', kind: 'wriggle', t0: T0, t1: T1, params: { rate: 5, slip: 6, slipEnd: 6, dir: 'up', ...p } }], { maxSpeed: 2000 });
  const wf = wr({ strengthFrom: 'thrust' }), wd = (out, k) => dev(out, k);
  assert.ok(wd(wf, 3) > wd(wf, 4), `wriggle hard ${wd(wf, 3)} soft ${wd(wf, 4)}`);
});

test('mapper: q10..q90 onto the pills, clamped; nothing that changes: null', () => {
  const m = mapper([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { lo: 0.5, hi: 1.5 });
  assert.equal(m(1), 0.5); assert.equal(m(9), 1.5); assert.equal(m(5), 1); assert.equal(m(-5), 0.5); assert.equal(m(50), 1.5);
  assert.equal(mapper([3, 3, 3], { lo: 0, hi: 1 }), null);
  assert.equal(mapper([3], { lo: 0, hi: 1 }), null);
});

test('the pills: following, the rebound pill gives way to the weakest and the strongest; a drag sets each', () => {
  const flatH = handlesOf(bumpMod(), fxParams(bumpMod()), { base });
  assert.ok(flatH.some((h) => h.id === 'bounce') && !flatH.some((h) => h.id === 'strengthLo'));
  const e = bumpMod({ strengthFrom: 'thrust' }), p = fxParams(e), H = handlesOf(e, p, { base, followWhy: '' });
  const lo = H.find((h) => h.id === 'strengthLo'), hi = H.find((h) => h.id === 'strengthHi'), b = flatH.find((h) => h.id === 'bounce');
  assert.ok(!H.some((h) => h.id === 'bounce'));
  assert.equal(lo.glyph, 'hpill'); assert.equal(hi.glyph, 'hpill');
  const hit = (lo, hi) => ({ $drive: { key: 'bounce', d: { src: 'thrust', lo, hi } } });   // paw-bmlb6.5: a drag writes the drive
  const s = b.pos - 10;   // the stop: the rebound pill sits 10 over it
  assert.ok(Math.abs(lo.pos - (s + 2.5)) < 0.01 && Math.abs(hi.pos - (s + 17.5)) < 0.01, `${lo.pos} ${hi.pos}`);
  assert.match(lo.label, /weakest/); assert.match(hi.label, /strongest/);
  assert.deepEqual(hi.set({ t: hi.t, pos: s + 20 }), hit(0.25, 2));
  assert.deepEqual(lo.set({ t: lo.t, pos: s + 5 }), hit(0.5, 1.75));
  assert.deepEqual(lo.set({ t: lo.t, pos: s + 50 }), hit(3, 1.75), 'past the strongest: the range is turned around');
  assert.deepEqual(hi.set({ t: hi.t, pos: s - 50 }), hit(0.25, 0), 'past the weakest: turned around');
  const why = handlesOf(e, p, { base, followWhy: 'Thrust does not change here, so it plays flat' }).find((h) => h.id === 'strengthHi');
  assert.match(why.label, /plays flat/);
  // Throbbing (the even beat's amount pill) the same
  const t = { id: 'th', kind: 'throbbing', t0: T0, t1: T1, params: { strengthFrom: 'thrust' } }, TH = handlesOf(t, fxParams(t), { base });
  assert.ok(TH.some((h) => h.id === 'strengthLo') && !TH.some((h) => h.id === 'amount'));
});
