// The Stroker's soft sleeve (src/features/machine/softbody.js) against known answers: the closed-form pressure of a thick
// neo-Hookean tube on a rod, constant volume, friction on a plain rod, energy never made (at rest, over the rim, by a snap), the
// same result at twice the resolution and half the step, the rim's catch, trapped air, and random setups that must not blow up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/features/machine/softbody.js';
import * as K from '../src/features/machine/stroker.js';
import * as Q from '../src/features/machine/stim.js';

const body = K.BODY_DEFAULT, near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a.toFixed(3)} vs ${b.toFixed(3)} (${((a / b - 1) * 100).toFixed(1)} %)`);
const plain = new B.Rod(new Array(400).fill(19), 260), rod = new B.Rod(K.rodProfile(body).profile.map((p) => p[1]), body.lengthMm);
const tube = (r = 8, L = 120) => ({ lengthMm: L, open: true, soft: 0.5, profile: [[0, r], [L, r]] });
/** The pressure a neo-Hookean tube (rest radii Ri, Ro, modulus G) puts on a rod of radius ri when stretched lz along its axis. */
function tubePressure(G, Ri, Ro, ri, lz, N = 4000) {
  const ro = Math.sqrt(ri * ri + (Ro * Ro - Ri * Ri) / lz); let P = 0;
  for (let k = 0; k < N; k++) { const r = ri + ((ro - ri) * (k + 0.5)) / N, R = Math.sqrt(Ri * Ri + (r * r - ri * ri) * lz); P += (((r / R) ** 2 - (R / (r * lz)) ** 2) * (ro - ri)) / N / r; }
  return G * P;
}
const settle = (s, st, n = 40, e = st.e) => { for (let i = 0; i < n; i++) s.step(st, e, 20); return st; };

test('softbody: a thick tube on a rod: the closed-form pressure, at several sizes, stiffnesses and meshes', () => {
  for (const [Ri, soft, opt] of [[8, 0.5, {}], [8, 0, {}], [12, 1, {}], [8, 0.5, { res: 2 }], [6, 0.5, { layers: 2 }]]) {
    const s = new B.SoftSleeve(tube(Ri), plain, { soft, mu: [0, 0], hold: { kind: 'none' } }, opt), st = settle(s, s.state(60)), { nc, m, X, ro } = s.mesh, i = nc >> 1, k = 2 * i * m;
    const lz = (st.x[k + 2 * m + 1] - st.x[k - 2 * m + 1]) / (X[k + 2 * m + 1] - X[k - 2 * m + 1]), p = (s.qp[2 * i - 2] + s.qp[2 * i - 1] + s.qp[2 * i] + s.qp[2 * i + 1]) / 4;
    near(p, tubePressure(s.G, Ri, ro, st.x[k], lz), 0.012, `channel ${Ri} mm, softness ${soft}, ${JSON.stringify(opt)}`);
    const ro1 = Math.sqrt(st.x[k] ** 2 + (ro * ro - Ri * Ri) / lz);
    near(st.x[k + 2 * m - 2], ro1, 0.003, 'the outside, from constant volume');
    const [v0, v1] = s.volume(st); near(v1, v0, 0.004, 'volume');
  }
});

test('softbody: the volume stays while it is stroked hard', () => {
  for (const id of ['open-short', 'fl-quickshot', 'closed-long']) {
    const s = new B.SoftSleeve(K.sleeveFor(id), rod, { soft: 0.7 }), st = s.state(50); let worst = 0;
    for (let i = 1; i <= 300; i++) { s.step(st, 50 + 40 * Math.sin(i * 0.05), 5); const [a, b] = s.volume(st); worst = Math.max(worst, Math.abs(b / a - 1)); }
    assert.ok(worst < 0.01, `${id}: ${(worst * 100).toFixed(2)} %`);
  }
});

test('softbody: pulled along a plain rod it takes the friction coefficient times the pressing force', () => {
  for (const mu of [0.1, 0.4]) {
    const s = new B.SoftSleeve(tube(10), plain, { soft: 0.3, mu: [mu, mu] }), st = s.state(40);
    for (let i = 1; i <= 200; i++) s.step(st, 40 + i * 0.5, 5);   // 100 mm/s
    let N = 0; for (let q = 0; q < s.nq; q++) N += s.qp[q] * s.qA[q];
    near(s.axialForce(), (mu + 0.005) * N / 1000, 0.02, `mu ${mu}: the pull (N)`);
    const Pc = tubePressure(s.G, 10, s.mesh.ro, 19, 0.92) * 2 * Math.PI * 19 * 110 / 1000;
    near(N / 1000, Pc, 0.15, 'the pressing force: about the closed form over its length');
  }
});

test('softbody: energy: at rest it only falls; nothing is made over the rim, by a ridge letting go or at a turn', () => {
  const s = new B.SoftSleeve(K.sleeveFor('fl-quickshot'), rod, { soft: 0.7, lube: 0.5 }), st = s.state(60);
  for (let i = 0; i < 40; i++) s.step(st, 60 + i * 1.2, 5);
  // stopped dead: the energy falls every step, the sleeve comes to rest
  let E = s.energy(st); const E0 = E;
  for (let i = 0; i < 200; i++) { s.step(st, st.e, 5); const x = s.energy(st); assert.ok(x <= E + 1e-3 * E0, `step ${i}: ${x} after ${E}`); E = x; }
  assert.ok(Math.max(...st.v.map(Math.abs)) < 6, 'at rest (a slow creep at most)');
  // driven: the stored energy never exceeds what the holder put in (its work at each step's start: exact for this scheme)
  const tie = (x, e) => { const { nc, m, X } = s.mesh, S2 = B.TIE.slip ** 2; let t = 0; for (let i = 0; i < nc; i++) { const I = 2 * (i * m + m - 1), d = x[I + 1] - X[I + 1] - e; t += s.tie[i] * 2 * Math.PI * X[I] * s.outLen[i] * S2 * (Math.sqrt(1 + (d * d) / S2) - 1); } return t; };
  let W = s.energy(st), over = 0, snaps = 0, F = s.axialForce();
  const top = W;
  for (let i = 1; i <= 600; i++) {
    const e1 = 80 + 40 * Math.cos(i * 0.06) + (108 - 120), e0 = st.e; W += tie(st.x, e1) - tie(st.x, e0); s.step(st, e1, 5); over = Math.max(over, s.energy(st) - W);
    const f = s.axialForce(); if (Math.abs(f - F) > 1.5) snaps++; F = f;
  }
  assert.ok(over < 0.02 * top, `no energy from nowhere (${over.toFixed(1)} of ${top.toFixed(0)})`);
  assert.ok(snaps > 5, `with ridges letting go along the way (${snaps} jumps of the force)`);
});

/** The mean absolute pull (N) and the peak while the mid channel of a plain tube travels past z = [a, b] at speed v (mm/s, sign = the way). */
function pull(sl, env, v, from, to) {
  const s = new B.SoftSleeve(sl, rod, env), sg = Math.sign(to - from), dt = Math.min(5, 1000 / Math.abs(v)), st = s.state(from - sg * 12); let e = st.e, peak = 0, sum = 0, n = 0;
  while ((to - e) * sg > 0) { e += (sg * v * dt) / 1000; s.step(st, e, dt); if ((e - from) * sg > 0) { const f = Math.abs(s.axialForce()); peak = Math.max(peak, f); sum += f; n++; } }
  return { peak, mean: sum / n };
}
test('softbody: the rim catches: more pull than the plain rod, another in than out, more when faster, softer and slicker less, gripped more', () => {
  const ring = { ...tube(9, 26), soft: 0.4 }, env = { soft: 0.4, mu: [0.12, 0.12] };   // (a constant coefficient: what speed adds is the material's own)
  const overRim = (v, e = env, sl = ring) => pull(sl, e, v, 84, 112), onRod = pull(ring, env, 100, 30, 58), out = overRim(100), back = pull(ring, env, 100, 116, 84);
  assert.ok(out.peak > 1.5 * onRod.peak, `over the rim ${out.peak.toFixed(2)} N, on the rod ${onRod.peak.toFixed(2)} N`);
  assert.ok(Math.abs(out.peak / back.peak - 1) > 0.1, `off the end ${out.peak.toFixed(2)} N, back on ${back.peak.toFixed(2)} N`);
  // viscoelastic sliding: the pull over a bump rises with speed (below the material's own rate)
  const slow = overRim(10), mid = overRim(60), fast = overRim(300);
  assert.ok(slow.peak < mid.peak && mid.peak < fast.peak, `10 / 60 / 300 mm/s: ${[slow, mid, fast].map((x) => x.peak.toFixed(2)).join(' / ')} N`);
  assert.ok(overRim(100, { ...env, soft: 0.8 }).peak < 0.7 * out.peak, 'softer: less');
  assert.ok(overRim(100, { ...env, mu: [0.5, 0.5] }).peak > 1.3 * out.peak, 'less slick: more');
  assert.ok(overRim(100, { ...env, grip: 10, hold: { kind: 'hand', half: 13 } }).peak > 1.2 * out.peak, 'gripped: more');
});

test('softbody: the wall leans with the stroke, one way in and the other out, further the softer it is, and rests on a hold', () => {
  const lean = (s, st) => { const { nc, m, X } = s.mesh; let a = 0; for (let i = 0; i < nc; i++) { const k = 2 * i * m, o = k + 2 * m - 2; a += st.x[k + 1] - X[k + 1] - st.x[o + 1] + X[o + 1]; } return a / nc; };
  const at = [0, 0.5, 1].map((soft) => { const s = new B.SoftSleeve(K.sleeveFor('open-short'), rod, { soft }), st = s.state(90); for (let e = 90; e > 40; e -= 1) s.step(st, e, 5); const into = lean(s, st); for (let e = 40; e < 90; e += 1) s.step(st, e, 5); const out = lean(s, st); for (let i = 0; i < 400; i++) s.step(st, 90, 5); return [into, out, lean(s, st)]; });
  const say = JSON.stringify(at.map((x) => x.map((v) => +v.toFixed(2))));
  for (const [into, out, rest] of at) assert.ok(into > 0.4 && out < -0.4 && Math.abs(rest) < 0.7 * Math.abs(out), say);
  assert.ok(at[2][0] > 1.3 * at[0][0] && at[2][1] < 1.3 * at[0][1], say);
});

test('softbody: twice the resolution and half the step give the same result within a few percent', () => {
  const rig = { downMm: 50, upMm: 125 }, sc = []; for (let k = 0; k < 4; k++) sc.push({ at: k * 900, pos: 100 }, { at: k * 900 + 450, pos: 0 });
  for (const id of ['open-short', 'fl-quickshot']) {
    const at = (opt) => Q.totals(Q.solveAll(Q.setupOf({ body, sleeve: K.sleeveFor(id), rig }, opt), sc), 0, 3150, { weights: K.WEIGHTS_DEFAULT }), a = at({}), b = at({ res: 2 });
    near(a.all, b.all, 0.05, `${id}: the number at twice the resolution`);
    [0, 1, 3].forEach((z) => near(a.press[z], b.press[z], 0.05, `${id}: mean pressure, zone ${z}`));
    // half the step: the wall and the force along a stroke
    const go = (dt) => { const s = new B.SoftSleeve(K.sleeveFor(id), rod, { soft: 0.5 }), st = s.state(60), F = []; let sum = 0, n = 0; for (let t = dt; t <= 1200; t += dt) { s.step(st, 60 + 40 * Math.sin((t / 600) * 2 * Math.PI), dt); if (t % 5 === 0) { F.push(s.axialForce()); } if (t > 600) { sum += Math.abs(s.axialForce()); n++; } } return { mean: sum / n, x: st.x }; };
    const c = go(2.5), d = go(1.25);
    near(c.mean, d.mean, 0.05, `${id}: the mean pull at half the step`);
    assert.ok(Math.max(...c.x.map((v, i) => Math.abs(v - d.x[i]))) < 0.6, 'the wall, node by node (mm)');
  }
});

test('softbody: a closed end sucks when drawn off and cushions when pushed on; a vent lets go; an open end holds nothing', () => {
  const at = (id, vent, way) => { const s = new B.SoftSleeve(K.sleeveFor(id), rod, { soft: 0.4, vent }), st = s.state(way > 0 ? 25 : 70); let lo = 0, hi = 0; for (let i = 1; i <= 60; i++) { s.step(st, (way > 0 ? 25 : 70) + way * i * 0.75, 5); lo = Math.min(lo, st.air); hi = Math.max(hi, st.air); } return [lo, hi]; };
  const off = at('closed-short', 0, 1), on = at('closed-short', 0, -1);
  assert.ok(off[0] < -1 && on[1] > 0.3, `drawn off ${off[0].toFixed(1)} kPa, pushed on ${on[1].toFixed(1)} kPa`);
  assert.ok(at('closed-short', 1, 1)[0] > 0.6 * off[0], 'vented: less');
  assert.deepEqual(at('open-short', 0, 1), [0, 0]);
});

test('softbody: random scripts, softness, sizes, sleeves and controls: finite and bounded, always', () => {
  let seed = 7; const R = (a = 0, b = 1) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return a + (b - a) * (seed / 0x7fffffff); };
  for (let c = 0; c < 28; c++) {
    const b = K.validBody({ lengthMm: R(60, 300), girthMm: R(60, 220), glansMm: R(10, 60), taper: R(0, 0.3), padMm: R(0, 40), knot: R() < 0.3 });
    const sl = { ...K.SLEEVES[Math.floor(R(0, K.SLEEVES.length))], soft: R() < 0.2 ? 1 : R() }, rig = { downMm: R(-60, b.lengthMm + 40), upMm: R(-60, b.lengthMm + 40) };
    const sc = []; for (let t = 0; t < 1600; t += R(18, 400)) sc.push({ at: Math.round(t), pos: Math.round(R(0, 100)) });
    const su = Q.setupOf({ body: b, sleeve: K.validSleeve(sl), rig, lube: R(), tau: R(20, 300), grip: R(), vent: R() }), run = new Q.Run(su, sc, 0), name = `case ${c}: ${sl.id} soft ${sl.soft.toFixed(2)} on ${b.lengthMm.toFixed(0)} x ${b.girthMm.toFixed(0)}, ${rig.downMm.toFixed(0)}..${rig.upMm.toFixed(0)}`;
    const row = new Float64Array(Q.ROW);
    while (run.t < 1600) {
      const st = run.next(row);
      for (let i = 0; i < st.x.length; i += 2) assert.ok(st.x[i] >= 0 && st.x[i] < 160 && Math.abs(st.x[i + 1] - run.d) < sl.lengthMm + 180, `${name} at ${run.t}: node ${i / 2} at ${st.x[i]}, ${st.x[i + 1] - run.d}`);
      assert.ok(Math.abs(st.air) <= 60);
    }
    assert.ok(row.every((x) => Number.isFinite(x) && x >= 0), name);
  }
});

test('paw-r41yo: a sleeve far too small for the rod stays on it, and steps that do not settle cost a bounded number of iterations', () => {
  const run = (id, o) => {
    const b = K.validBody({ ...K.BODY_DEFAULT, ...o }), s = K.sleeveFor(id), su = Q.setupOf({ body: b, sleeve: s, rig: K.rigFor(b, s), lube: 0 }), S = su.soft, M = S.mesh;
    const sc = Array.from({ length: 6 }, (_, i) => ({ at: i * 350, pos: i % 2 ? 0 : 100 })), r = new Q.Run(su, sc, 0); let off = 0, work = 0, its = 0;
    Object.defineProperty(S, 'iters', { get: () => its, set(v) { its = v; if (v) work++; } });
    while (r.t < 1800) {
      const st = r.next(), seat = M.open ? st.e : Math.max(st.e, b.lengthMm - M.L);
      for (const j of [0, M.m - 1]) for (let i = 0; i < M.channel; i++) { const k = 2 * (i * M.m + j) + 1; off = Math.max(off, Math.abs(st.x[k] - M.X[k] - seat)); }
    }
    return { off, work, reseats: r.reseats };
  };
  for (const [id, o] of [['closed-long', { lengthMm: 300, girthMm: 220 }], ['open-short', { lengthMm: 300, girthMm: 220 }]]) { const r = run(id, o); assert.ok(r.off < 120, `${id}: ${r.off.toFixed(0)} mm from where it is held`); assert.ok(r.reseats > 0, id); }
  const slow = run('closed-short', { lengthMm: 300, coronaMm: 12, glansGirthMm: 208 });
  assert.ok(slow.work < 22000, `${slow.work} iterations`);
  assert.equal(run('open-short', {}).reseats, 0, 'an ordinary sleeve is left alone');
});
