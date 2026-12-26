// The Stroker's stimulation number (src/features/machine/stim.js) and its runner (strokerrun.js): one solution for playback, a seek
// and the totals; monotone where a person expects it; what a hold, a tremor and a missed zone read; an edit costs its own chunks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/features/machine/stroker.js';
import * as Q from '../src/features/machine/stim.js';
import { SleeveRunner, takeRunner, threads } from '../src/features/machine/strokerrun.js';

const body = K.BODY_DEFAULT, W = K.WEIGHTS_DEFAULT;
const strokes = (n, T, lo = 0, hi = 100) => { const s = []; for (let k = 0; k < n; k++) s.push({ at: k * T, pos: hi }, { at: k * T + T / 2, pos: lo }); return s; };
const setup = (id, rig, o = {}) => ({ body, rig, ...o, sleeve: { ...K.sleeveFor(id), ...(o.sleeve || {}) } });
const read = (id, rig, sc, o) => Q.totals(Q.solveAll(Q.setupOf(setup(id, rig, o)), sc), sc[0].at, sc.at(-1).at, { weights: W, strokes: Q.strokesOf(sc, rig) });
const rising = (xs, why) => xs.forEach((x, i) => { if (i) assert.ok(x > xs[i - 1] * 1.02, `${why}: ${xs.map((v) => v.toFixed(3)).join(' ')}`); });
const rig = { downMm: 50, upMm: 125 }, sc1 = strokes(4, 800);

test('stim: more for a tighter sleeve, a faster stroke, a harder grip, a closer fit to the rod', () => {
  const sl = K.sleeveFor('open-short');
  rising([2, 0, -2].map((d) => read('open-short', rig, sc1, { sleeve: { profile: sl.profile.map(([x, r]) => [x, r + d]) } }).mean), 'tighter');
  rising([3000, 1200, 500].map((T) => read('open-short', rig, strokes(Math.ceil(3600 / T) + 1, T)).mean), 'faster');
  rising([0, 0.5, 1].map((grip) => read('open-short', rig, sc1, { grip }).mean), 'gripped harder');
  // a softer wall conforms: it touches more of the uneven rod under the same hand (the pressure itself falls with stiffness)
  const area = (soft) => { const su = Q.setupOf(setup('ring', { downMm: 100, upMm: 100 }, { grip: 1, sleeve: { soft, profile: [[0, 17], [25, 17]] } })), r = new Q.Run(su, [{ at: 0, pos: 50 }], 0); for (let i = 0; i < 100; i++) r.next(); return [...su.soft.qp].reduce((a, p, i) => a + (p > 0.2 ? su.soft.qA[i] : 0), 0); };
  rising([0, 0.5, 1].map(area), 'softer conforms');
  const t = read('fl-quickshot', rig, sc1);
  assert.ok(t.press[3] > 0 && t.peak[3] >= t.press[3] && t.slip[3] > 0, 'the rim has its own pressure and slip');
});

test('stim: a hold reads low and steady, a tremor a little, a stroke mostly rubbing and catching; the feel shares say which', () => {
  const r = { downMm: 0, upMm: 120 }, hold = read('closed-long', r, [{ at: 0, pos: 20 }, { at: 3500, pos: 20 }]), trem = read('closed-long', r, strokes(28, 125, 48, 52)), full = read('closed-long', r, strokes(4, 1000));
  assert.ok(hold.mean > 0.05 && hold.mean < 0.4 * full.mean && hold.feel[0] > 0.95, `hold ${hold.mean}, ${hold.feel}`);
  assert.ok(trem.mean < 0.5 * full.mean && trem.feel[2] > 2 * hold.feel[2], `tremor ${trem.mean}`);
  assert.ok(full.mean > 0.8 && full.mean < 1.25 && full.feel[1] + full.feel[2] > 0.7, `one full stroke a second is about 100: ${full.mean}`);
  // the feel weights and the zone weights are only a readout: nothing is solved again
  const res = Q.solveAll(Q.setupOf(setup('open-short', rig)), sc1), a = Q.totals(res, 0, 2800, { weights: W }), b = Q.totals(res, 0, 2800, { weights: { ...W, glans: 0 }, feel: { steady: 0, rub: 1, catch: 0 } });
  assert.ok(b.sum[0] === 0 && Math.abs(b.feel[1] - 1) < 1e-9 && a.sum[0] > 0);
});

test('stim: the rim against speed: rises; the ridged channel catches more than the smooth one', () => {
  const at = (id) => { const su = Q.setupOf(setup(id, rig)); return [80, 260, 650].map((v) => Q.rimAt(su, v)); };
  const smooth = at('open-short'), ridged = at('fl-quickshot');
  rising(smooth.map((x) => x[1]), 'rubbing'); rising(ridged.map((x) => x[2]), 'catching');
  ridged.forEach((x, i) => assert.ok(x[2] > 1.3 * smooth[i][2], `ridges catch: ${x[2]} vs ${smooth[i][2]}`));
  assert.ok(Math.abs(Q.speedOf(strokes(4, 1000), { downMm: 0, upMm: 100 }, 0, 3500) - 200) < 1);
});

test('stim: playback, a seek and the totals are one solution; a chunk needs only its own points', () => {
  let sd = 5; const R = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, sc = []; for (let t = 0; t < 11000; t += 100 + R() * 500) sc.push({ at: Math.round(t), pos: Math.round(R() * 100) });
  const su = Q.setupOf(setup('closed-long', { downMm: 0, upMm: 125 })), a = Q.chunkOf(su, sc, 1), b = Q.chunkOf(su, Q.pointsOf(sc, 1), 1);
  assert.deepEqual(a.row, b.row); assert.deepEqual(a.frames.X, b.frames.X);
  // the buckets are the frames' own readings
  const all = Q.solveAll(su, sc); assert.deepEqual(all.rows.slice(80 * Q.ROW, 160 * Q.ROW), a.row);
  // a moment solved alone, and the previous chunk run on, agree with the chunk's section there: well under what the eye sees
  const off = (F, G, t) => { const p = Q.sectionAt(F, t, {}), q = Q.sectionAt(G, t, {}); let w = 0; for (let i = 0; i < p.X.length; i++) w += (p.X[i] - q.X[i]) ** 2; return Math.sqrt(w / p.X.length); };
  for (const t of [4600, 5700, 7300]) assert.ok(off(a.frames, Q.momentOf(su, sc, t), t) < 0.8, `at ${t}: ${off(a.frames, Q.momentOf(su, sc, t), t)} mm`);
  const run = new Q.Run(su, sc, 0), rows = new Float64Array(Q.ROW); let S = 0; const n = Q.numberOf;
  while (run.t < 8000) { rows.fill(0); run.next(rows); S += n(rows, 0, W).flat().reduce((x, y) => x + y, 0) * 0.005; }
  const T = Q.totals(all, 0, 7999, { weights: W }).all; assert.ok(Math.abs(T / S - 1) < 0.02, `chunks ${T}, one long run ${S}`);
});

test('strokerrun: solves the playhead first, keeps what an edit does not touch, answers a seek with the state for that moment', async () => {
  let wake = () => {}; const r = new SleeveRunner({ workers: 0, changed: () => wake() }), until = async (f) => { const t0 = Date.now(); while (!f()) { assert.ok(Date.now() - t0 < 30000, 'in time'); await new Promise((ok) => { wake = ok; setTimeout(ok, 50); }); } };
  const sc = strokes(12, 1500), su = setup('ring', rig), order = [], put = r.cache.set.bind(r.cache); r.cache.set = (k, v) => { order.push(v.k); return put(k, v); };
  r.at(9000); r.set('main', su, sc);
  const out = {}; await until(() => r.section('main', 9000, out)?.state !== undefined); assert.ok(out.nc > 5 && out.X.length === out.nc * out.m * 2);
  await until(() => r.result('main').left === 0); assert.equal(order[0], 2, 'the playhead\'s chunk first');
  assert.equal(r.section('main', 9000, out).state, 'solved');
  // one point moved near the end: only the chunks it reaches are solved again
  const n = order.length, sc2 = sc.map((p) => (p.at === 16500 ? { at: 16500, pos: 60 } : p)); r.set('main', su, sc2);
  assert.ok(r.result('main').left <= 2, `${r.result('main').left} to do`); await until(() => r.result('main').left === 0); assert.ok(order.length - n <= 2);
  // frames gone (memory): the number stays, the section comes back as this moment's own
  for (const c of r.cache.values()) c.frames = null;
  await until(() => ['moment', 'solved'].includes(r.section('main', 1234, out)?.state));
  assert.equal(r.result('main').left, 0);
  const rim = []; await until(() => { rim.splice(0, 99, ...r.rim('main')); return rim.length === Q.SPEEDS.length; });
  r.close(); assert.deepEqual([threads(32), threads(8), threads(2)], [6, 2, 1]);
});

test('takeRunner: with no view of it on screen (the Projects page over the editor) nothing more is solved, back on screen it goes on', async () => {
  const panel = takeRunner(() => {}), strip = takeRunner(() => {}), r = panel.r, busy = () => r.pool.filter((p) => p.job).length, rest = async () => { while (busy()) await new Promise((ok) => setTimeout(ok, 20)); };
  r.set('main', setup('ring', rig), strokes(40, 1500));
  assert.equal(busy(), 1);
  panel.show(false); assert.equal(r.resting, false, 'the strip shows it still');
  strip.show(false); await rest();
  const left = r.result('main').left; assert.ok(left > 0);
  r.at(20000); await new Promise((ok) => setTimeout(ok, 60)); assert.deepEqual([busy(), r.result('main').left], [0, left]);
  strip.show(true); assert.equal(busy(), 1);
  strip.release(); assert.equal(r.resting, true, 'the one left is hidden'); panel.release();
});

test('missedZones: a window or a script that never comes to a zone: the smallest move of one marker that does it', () => {
  const sl = K.sleeveFor('fl-quickshot'), own = K.rigFor(body, sl), sc = strokes(6, 800);
  assert.deepEqual(Q.missedZones(body, sl, own, sc, own, W), [], 'the sleeve\'s own window misses nothing it should reach');
  const low = { downMm: -20, upMm: 20 }, m = Q.missedZones(body, sl, low, sc, own, W);
  assert.ok(m.length && ['glans', 'corona'].includes(m[0].zone) && m[0].key === 'up' && m[0].byMm > 0, JSON.stringify(m));
  let r = low; for (let i = 0; i < 4; i++) { const x = Q.missedZones(body, sl, r, sc, own, W)[0]; if (!x) break; r = { ...r, [x.key + 'Mm']: x.toMm }; }
  assert.deepEqual(Q.missedZones(body, sl, r, sc, own, W), [], 'applied, nothing is missed');
  assert.deepEqual(Q.missedZones(body, sl, low, [], own, W), []);
});
