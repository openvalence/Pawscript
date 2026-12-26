// paw-t09g: a shot with two actions plays one way up. Each action is fused on its own span and orients itself by what it reads there, so
// lib/fusion.js turns each to the whole scene's fusion before it is faded in: the direction never changes where the action does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, shots, base } from './timeline-fixtures.mjs';
import { runOf, ASPECT, N, T as MS, stroke, wander } from './fusion-synth.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { runDerives } from '../src/lib/rederive.js';
import { fusedChannel } from '../src/lib/fusion.js';
import { channelPatch } from '../src/lib/runs-channel.js';

const CUT = 9000, END = 20000, SEEDS = [1, 2, 3, 4, 5, 6], S = Array.from({ length: N }, (_, i) => stroke(i));
const act = (id, t0) => base(id, t0, { path: pathOfAct(id) });
const t2 = T({ shots: shots([END]), marks: normMarks([act('MO1', 0), act('AN1', CUT)]) });
const corr = (x, y, a, b) => { let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; for (let i = 0; i < N; i++) if (MS[i] >= a && MS[i] < b && x[i] === x[i] && y[i] === y[i]) { const p = x[i], q = y[i]; n++; sx += p; sy += q; xx += p * p; yy += q * q; xy += p * q; } return (n * xy - sx * sy) / Math.sqrt((n * xx - sx * sx) * (n * yy - sy * sy)); };
/** The mouth on the penis (a1, a2: how much the head strokes before / after CUT), the hips behind it (b1, b2). */
function run(seed, [a1, a2], [b1, b2]) {
  const [r1, r2, h, z] = [1, 2, 3, 4].map((k) => wander(seed * 100 + k, 1300)), amp = (i, x, y) => 0.05 * (MS[i] < CUT ? x : y) * S[i];
  return { ...runOf({
    c1_head: { at: (i) => [0.45 + 0.01 * r1[i], 0.4 + 0.006 * r1[i] - amp(i, a1, a2)] }, c1_hips: { at: (i) => [0.3 + 0.01 * r1[i], 0.62 + 0.006 * h[i]] },
    c2_penis: { at: (i) => [0.5 + 0.008 * r2[i], 0.52 + 0.006 * r2[i] + amp(i, 0, b2)] }, c2_hips: { at: (i) => [0.55 + 0.008 * r2[i], 0.72 + 0.006 * z[i] + amp(i, b1, b2)] },
  }, { seed }), id: 'r', channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() }, scenes: [{ start_ms: 0, end_ms: END, sign: 1 }] };
}
/** -> the shot's fused channel with its parts, and the whole scene's (as if one action held it). */
function fuse(r, x = {}) {
  const d = runDerives(r, t2).map((q) => ({ ...q, ...x }));
  assert.equal(d[0].parts.length, 2);
  return { got: fusedChannel(r, { aspect: ASPECT, derives: d }).v, whole: fusedChannel(r, { aspect: ASPECT, derives: [{ ...d[0], parts: undefined }] }).v };
}
const SPANS = [[0, CUT], [CUT, END], [CUT - 2500, CUT], [CUT, CUT + 2500]];   // each action, and the strokes on either side of the change

test('two actions, the same parts moving: the direction never changes where the action does', () => {
  for (const seed of SEEDS) {
    const { got } = fuse(run(seed, [1, 1], [1, 1])), r = SPANS.map(([a, b]) => corr(got, S, a, b));
    assert.ok(r.every((x) => x > 0.6) || r.every((x) => x < -0.6), `seed ${seed}: ${r.map((x) => x.toFixed(2))}`);
  }
});

test('the mouth, then the hips, their raw signs against each other: each part goes on the way the whole scene plays', () => {
  for (const seed of SEEDS) for (const rest of [-0.15, 0.4]) {   // what the resting part still does: against the stroke, or with it
    const { got, whole } = fuse(run(seed, [1, rest], [rest, 1])), r = SPANS.map(([a, b]) => corr(got, whole, a, b));
    assert.ok(r.every((x) => x > 0.3), `seed ${seed}, rest ${rest}: ${r.map((x) => x.toFixed(2))}`);
    if (rest > 0) { const s = SPANS.map(([a, b]) => corr(got, S, a, b)); assert.ok(s.every((x) => x * s[0] > 0), `seed ${seed}: the true stroke ${s.map((x) => x.toFixed(2))}`); }
  }
});

test('his marks set the direction of both parts as they do for the whole scene', () => {
  const r = run(3, [1, 0.4], [0.4, 1]), tops = [];
  for (let i = 5; i < N - 5 && MS[i] < CUT - 500; i++) if (S[i] === Math.max(...S.slice(i - 5, i + 6)) || S[i] === Math.min(...S.slice(i - 5, i + 6))) tops.push(i);
  for (const way of [1, -1]) {
    const m = fuse(r, { anchors: tops.map((i) => ({ ms: MS[i], pos: S[i] * way > 0 ? 100 : 0 })) }), sg = (v) => SPANS.map(([a, b]) => Math.sign(corr(v, S, a, b)));
    assert.equal(sg(m.got)[0], way, 'the marked action plays as he marked it');
    assert.deepEqual(sg(m.got), sg(m.whole));
  }
});

test('F turns the whole shot; a stretch, or the piece of a split run, only itself', () => {
  const r = run(2, [1, -0.15], [-0.15, 1]), d = runDerives(r, t2), pts = (x, ctx = {}) => { const p = channelPatch({ ...r, ...x }, 'fused', {}, [], { aspect: ASPECT, derives: d, ...ctx }).points0; return Array.from(p.at, (at, k) => [at, p.pos[k]]); };
  const was = pts({}), over = (a, b, L) => L.filter(([at]) => at > a && at < b), near = (x, y, turned, what, tol = 0.01) => { assert.equal(x.length, y.length, what); x.forEach(([at, p], k) => assert.ok(at === y[k][0] && Math.abs((turned ? 100 - p : p) - y[k][1]) < tol, `${what}, ${at}`)); };
  assert.ok(over(0, CUT, was).length > 10 && over(CUT, END, was).length > 10);
  near(pts({ flips: [0] }), was, true, 'F');
  // the two halves of a run split where the action changes: one record each over the same signal, F on the second
  const half = (t0, t1, flips) => pts({ range: { start: t0, end: t1 }, flips });
  near(over(400, CUT - 400, half(0, CUT, [])), over(400, CUT - 400, was), false, 'the piece he left');
  const B = over(CUT + 400, END - 400, half(CUT, END, [0])), W = over(CUT + 400, END - 400, was);
  near(B, W, true, 'the piece he flipped');
  const st = pts({}, { flips: [[12000, 16000]] });
  near(over(0, 11000, st), over(0, 11000, was), false, 'before a flipped stretch', 2); near(over(17000, END, st), over(17000, END, was), false, 'after it', 2);   // (the shot's scale moves by a hair)
  const inside = (L) => over(12500, 15500, L).reduce((n, [at, p]) => n + (p - 50) * S[Math.round((at * 30) / 1000)], 0);
  assert.ok(inside(st) * inside(was) < 0, 'the stretch itself plays the other way');
});

test('no jump in depth where the actions meet: no move there is larger, or clearly faster, than the strokes', () => {
  for (const seed of SEEDS) for (const rest of [-0.15, 0, 0.4]) {
    const r = run(seed, [1, rest], [rest, 1]), p = channelPatch(r, 'fused', {}, [], { aspect: ASPECT, derives: runDerives(r, t2) }).points0;
    const most = (inside) => { let d = 0, v = 0; for (let k = 1; k < p.at.length; k++) if ((p.at[k] > CUT - 350 && p.at[k - 1] < CUT + 350) === inside) { const y = Math.abs(p.pos[k] - p.pos[k - 1]); d = Math.max(d, y); v = Math.max(v, y / (p.at[k] - p.at[k - 1])); } return [d, v]; };
    const [d, v] = most(true), [D, V] = most(false);
    assert.ok(d <= D && v <= V * 1.2, `seed ${seed}, rest ${rest}: ${d.toFixed(0)} at ${v.toFixed(2)}/ms against ${D.toFixed(0)} at ${V.toFixed(2)}`);
  }
});
