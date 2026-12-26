// The Stroker's moving skin (src/features/machine/skin.js, solved with the wall in softbody.js; design section 3): none of it is
// today's numbers exactly, it stays within its travel, goes the stroke's way, never makes energy, and playback, a seek and the
// totals show one solution. Made-up sizes only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/features/machine/stroker.js';
import * as Q from '../src/features/machine/stim.js';
import * as B from '../src/features/machine/softbody.js';
import { SkinLayer } from '../src/features/machine/skin.js';

const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);
const strokes = (n, T, lo = 0, hi = 100) => { const s = []; for (let k = 0; k < n; k++) s.push({ at: k * T, pos: hi }, { at: k * T + T / 2, pos: lo }); return s; };
const BODY = (o) => K.validBody({ ...K.BODY_DEFAULT, skinLooseMm: 0, skinReachMm: 0, ...o });
const setup = (o, id = 'open-short', rig = { downMm: 40, upMm: 125 }, more = {}) => Q.setupOf({ body: BODY(o), sleeve: K.sleeveFor(id), rig, ...more });

test('skin: none (looseness 0, reach 0) is the solver as it was before, number for number', () => {
  // the rod as it was then, written out, and the sums the solver of 96f624ac gave on it
  const rp = Array.from({ length: 156 }, (_, s) => { const R = 120 / (2 * Math.PI), rod = (x) => R * (1 - 0.06 * (1 - Math.min(x, 140) / 140)), sm = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }, hi = rod(30) * 1.06, lo = rod(30) * 0.93; return +(s <= 25.8 ? hi * (1 - (1 - s / 25.8) ** 2.5) ** 0.4 : s <= 35 ? hi + (lo - hi) * sm((s - 25.8) / 9.2) : lo + (rod(s) - lo) * sm((s - 35) / 13)).toFixed(3); });
  const was = { 'closed-long': [4245.500444826397, 242148.95343121415, 2826381.616998391, 61972.72589388922], 'open-short': [4243.6544933858795, 322934.476342608, 4757255.111281247, 26072.408679659813], 'fl-quickshot': [4121.344996550368, 239510.75974552194, 3891658.2560497136, 26145.20059683519] };
  for (const id of Object.keys(was)) {
    const s = new B.SoftSleeve(K.sleeveFor(id), new B.Rod(rp, 140), { soft: 0.5 }), st = s.state(100); let F = 0, P = 0, V = 0;
    for (let i = 1; i <= 300; i++) { s.step(st, 60 + 40 * Math.cos((i / 100) * Math.PI), 5); F += Math.abs(s.axialForce()); for (let q = 0; q < s.nq; q++) { P += s.qp[q]; V += Math.abs(s.qs[q]); } }
    [F, P, V, st.x.reduce((a, b) => a + b, 0)].forEach((v, i) => near(v, was[id][i], 1e-6, `${id} ${i}`));
  }
  // the skin's thickness alone changes nothing: without looseness or reach there is no layer to solve
  const sc = strokes(2, 900), row = (o) => Q.solveAll(setup(o), sc).rows;
  assert.equal(setup({}).soft.skin, null); assert.deepEqual(row({ skinMm: 1 }), row({ skinMm: 3 }));
});

test('skin: almost none is almost that: the numbers come to it without a jump', () => {
  const sc = strokes(3, 900), all = (o) => Q.totals(Q.solveAll(setup(o), sc), 0, 2600, { weights: K.WEIGHTS_DEFAULT }).all;
  near(all({ skinLooseMm: 0.1 }), all({}), 0.04, 'looseness 0.1 mm');
});

test('skin: energy: a stopped stroke only loses it; the skin springs back', () => {
  for (const o of [{ skinLooseMm: 10 }, { skinLooseMm: 25, skinMm: 2 }, { skinLooseMm: 15, skinReachMm: 20 }, { skinLooseMm: 12, coronaMm: 5, tuckMm: 3, coronaSharp: 0.8 }]) for (const way of [1, -1]) {
    const { soft: s } = setup(o, 'fl-quickshot', undefined, { lube: 0.5 }), st = s.state(way > 0 ? 45 : 105); let top = 0;
    for (let i = 1; i <= 40; i++) { s.step(st, (way > 0 ? 45 : 105) + way * i * 1.2, 5); top = Math.max(top, Math.abs(s.skin.moved(st.a, 85))); }
    let E = s.energy(st); const E0 = E; for (let i = 0; i < 200; i++) { s.step(st, st.e, 5); const x = s.energy(st); assert.ok(x <= E + 2e-3 * E0, `${JSON.stringify(o)} ${way}: step ${i}: ${x} after ${E}`); E = x; }
    assert.ok(top > 2, `it moved: ${top}`);
  }
  // let go (the sleeve far off): back to rest
  const { skin } = setup({ skinLooseMm: 12 }).soft, a = new Float64Array(skin.r), v = new Float64Array(skin.r); a[0] = 9; let E = skin.energy(a);
  for (let i = 0; i < 400; i++) { skin.free(a, v, 0.005); const x = skin.energy(a) + skin.kinetic(v); assert.ok(x <= E * (1 + 1e-9) + 1e-9, `free ${i}`); E = x; }
  assert.ok(Math.abs(skin.moved(a, 85)) < 0.5, 'home again');
});

test('skin: it goes the way of the stroke, within its travel, most at mid shaft and nothing at its ends', () => {
  const T = 10, su = setup({ skinLooseMm: T }, 'closed-long', { downMm: 0, upMm: 125 }), s = su.soft, k = s.skin, st = s.state(125);
  const dir = {}; for (let i = 1; i <= 400; i++) { const e = 62.5 + 62.5 * Math.cos((i / 100) * Math.PI); s.step(st, e, 5); const w = k.moved(st.a, 90); if (i > 200) { if (i <= 300) dir.in = Math.min(dir.in ?? 0, w); else dir.out = Math.max(dir.out ?? 0, w); for (let x = 0; x <= 150; x += 5) assert.ok(Math.abs(k.moved(st.a, x)) < T + 4, `at ${x}: ${k.moved(st.a, x)}`); } }
  assert.ok(dir.in < -1 && dir.out > 1, `down toward the base ${dir.in}, up toward the tip ${dir.out}`);
  assert.ok(Math.abs(k.moved(st.a, 20)) + Math.abs(k.moved(st.a, 140)) < 1e-9, 'held at the tuck and at the base');
});

test('skin: pushed up it bunches behind the corona and fills the tuck; drawn back it thins', () => {
  const s = setup({ skinLooseMm: 12, tuckMm: 3 }).soft.skin, a = new Float64Array(s.r), tuck = s.s0 + 8;
  a[0] = 9; const up = s.extra(a, tuck); a[0] = -9; const back = s.extra(a, tuck);
  assert.ok(up > 0.15 && back < -0.15, `${up} ${back}`); a[0] = 0; assert.equal(s.extra(a, tuck), 0);
  // over the glans at rest: covered there, bare once drawn back
  const c = setup({ skinLooseMm: 25, skinReachMm: 18 }).soft.skin, z = new Float64Array(c.r), at = 30 - 18 + 6;
  assert.ok(c.extra(z, at) > 1 && c.extra(z, 5) === 0); z.fill(0); z[0] = -14; assert.ok(c.extra(z, at) < 0.3, 'bare');
});

test('skin: looser skin rides along: less slip and rubbing, the drag it takes stays; the catch softens', () => {
  const sc = strokes(4, 900), at = (o) => Q.totals(Q.solveAll(setup(o, 'closed-long', { downMm: 0, upMm: 125 }), sc), 0, 3500, { weights: { glans: 1, upper: 1, base: 1, corona: 1 }, feel: { steady: 0, rub: 1, catch: 0 } }).sum[1];
  const none = at({}), some = at({ skinLooseMm: 10 }), much = at({ skinLooseMm: 25 });
  assert.ok(some < 0.97 * none && much < some, `rubbing on the shaft ${none} ${some} ${much}`);
});

test('skin: chunks, a seek and one long run are one solution', () => {
  const su = setup({ skinLooseMm: 12, skinReachMm: 10 }, 'open-short'), sc = strokes(9, 850), k = 1, a = Q.chunkOf(su, sc, k), b = Q.chunkOf(su, Q.pointsOf(sc, k), k);
  assert.deepEqual(a.row, b.row); assert.deepEqual(a.frames.A, b.frames.A);
  const run = new Q.Run(su, sc, 0); while (run.t < 5500) run.next();
  const m = Q.sectionAt(a.frames, 5500, {}), one = Q.momentOf(su, sc, 5500), n = Q.sectionAt(one, one.t0, {});
  for (const s of [30, 60, 90, 120]) { const w = su.soft.skin.moved(run.st.a, s); assert.ok(Math.abs(su.soft.skin.moved(m.A, s) - w) < 0.6, `chunk at ${s}`); assert.ok(Math.abs(su.soft.skin.moved(n.A, s) - w) < 0.6, `seek at ${s}`); }
  const all = Q.solveAll(su, sc), rows = new Float64Array(Q.ROW), r2 = new Q.Run(su, sc, 0); let S = 0; while (r2.t < 7500) { rows.fill(0); r2.next(rows); S += Q.numberOf(rows, 0, K.WEIGHTS_DEFAULT).flat().reduce((x, y) => x + y, 0) * 0.005; }
  near(Q.totals(all, 0, 7499, { weights: K.WEIGHTS_DEFAULT }).all, S, 0.03, 'chunks and one run');
});

test('skin: random sizes and skins do not blow up', () => {
  let sd = 11; const R = (a = 0, b = 1) => a + (b - a) * ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 12; i++) {
    const body = K.validBody(Object.fromEntries(Object.entries(K.BODY_LIMITS).map(([k, l]) => [k, R(...l)]))), su = Q.setupOf({ body, sleeve: K.SLEEVES[i % K.SLEEVES.length], rig: { downMm: 0, upMm: body.lengthMm }, lube: R(), grip: R() }), s = su.soft, st = s.state(body.lengthMm);
    for (let t = 0; t < 80; t++) { s.step(st, Math.max(0, body.lengthMm * (0.5 + 0.5 * Math.cos(t / R(6, 9)))), 5); assert.ok(st.x.every((x) => Math.abs(x) < 900) && (!s.skin || st.a.every((x) => Math.abs(x) < 3 * (body.skinLooseMm + 10))), `run ${i} step ${t}: ${JSON.stringify(body)}`); }
  }
});

test('skin: the drawing: a layer on the rod that adds up to the tape at rest, moves with the solve, and is none without skin', async () => {
  const D = await import('../src/features/machine/strokerdraw.js'), geo = (o) => { const b = BODY(o); return D.geoOf(K.rodProfile(b), b, K.sleeveFor('open-short')); };
  const g0 = geo({}); assert.equal(g0.core, g0.rp); assert.equal(D.placeSkin(g0), null);
  const g = geo({ skinLooseMm: 12, skinMm: 1.4 }), k = D.placeSkin(g); for (let i = 0; i < k.n; i++) { assert.ok(Math.abs(k.out[i] - g.rp[Math.round(g.L - k.z[i])]) < 1e-9); assert.ok(k.out[i] >= k.inn[i]); }
  assert.ok(Math.abs(k.out[60] - k.inn[60] - 1.4) < 0.01, 'as thick as typed');
  const a = new Float32Array(6); a[0] = 8; const m = D.placeSkin(g, a), at = (q, s) => q.mat[q.z.indexOf(g.L - s)]; assert.ok(at(m, 85) - at(k, 85) > 6, 'its marks move'); assert.ok(m.out.every((r, i) => r >= m.inn[i]));
});
