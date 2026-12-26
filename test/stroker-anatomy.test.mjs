// The Stroker's anatomy (docs/superpowers/specs/2026-12-23-stroker-anatomy-design.md; src/features/machine/stroker.js, stim.js):
// the glans and shaft totals. Made-up sizes only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import * as K from '../src/features/machine/stroker.js';
import * as Q from '../src/features/machine/stim.js';

const strokes = (n, T, lo = 0, hi = 100) => { const s = []; for (let k = 0; k < n; k++) s.push({ at: k * T, pos: hi }, { at: k * T + T / 2, pos: lo }); return s; };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

test('regions: every zone is in one; a total is the sum of its parts; the named one is the larger one', () => {
  assert.deepEqual(K.REGIONS.flatMap((r) => r.zones).sort(), [0, 1, 2, 3]);
  assert.deepEqual(K.REGIONS.map((r) => r.zones.map((i) => K.ZONE_LABEL[K.ZONES[i]])), [['tip', 'corona'], ['shaft', 'base']]);
  assert.deepEqual(K.ZONES, ['glans', 'upper', 'base', 'corona'], 'the stored keys stay');
  const at = (id, rig) => Q.totals(Q.solveAll(Q.setupOf({ body: K.BODY_DEFAULT, sleeve: K.sleeveFor(id), rig }), strokes(3, 900)), 0, 2200, { weights: K.WEIGHTS_DEFAULT });
  const high = at('ring', { downMm: 95, upMm: 135 }), low = at('ring', { downMm: 5, upMm: 45 });
  for (const t of [high, low]) {
    const [g, s] = Q.regionsOf(t.sum);
    near(g, t.sum[0] + t.sum[3], 1e-12, 'glans'); near(s, t.sum[1] + t.sum[2], 1e-12, 'shaft'); near(g + s, t.all, 1e-9, 'both');
    const m = Q.mostOf(t.sum); assert.equal(m.i, g > s ? 0 : 1); near(m.share, Math.max(g, s) / t.all, 1e-12, 'its share');
  }
  assert.deepEqual([Q.mostOf(high.sum).i, Q.mostOf(low.sum).i], [0, 1], 'a ring at the glans, a ring at the base');
  assert.equal(Q.mostOf([0, 0, 0, 0]), null);
  assert.deepEqual([Q.mostOf([1, 2, 0, 1]).even, Q.mostOf([1, 1, 0, 1]).even], [true, false]);
});

// ---- the lane's Zones view ----
test('zones on the lane: the line is where the entrance passes the corona, by hand; inverted and out of reach', () => {
  const body = K.validBody({ lengthMm: 150, girthMm: 120, glansMm: 30 });   // the corona 120 mm from the base
  assert.deepEqual(K.glansLine({ downMm: 20, upMm: 145 }, body), { pos: 80, up: true, only: null });
  assert.deepEqual(K.glansLine({ downMm: 145, upMm: 20 }, body), { pos: 20, up: false, only: null });
  assert.equal(K.glansLine({ downMm: 0, upMm: 110 }, body).only, 'shaft');
  assert.equal(K.glansLine({ downMm: 110, upMm: 0 }, body).only, 'shaft');
  assert.equal(K.glansLine({ downMm: 125, upMm: 150 }, body).only, 'glans');
  assert.equal(K.glansLine({ downMm: 60, upMm: 60 }, body).only, 'shaft');
  for (const rig of [{ downMm: 20, upMm: 145 }, { downMm: 145, upMm: 20 }]) near(K.entranceOf(rig, K.glansLine(rig, body).pos), 120, 1e-9, 'the entrance there');
});

test('zones on the lane: a column takes the region that gets more; none where nothing is solved', async () => {
  const { zoneRuns } = await import('../src/features/lanes/render.js');
  const v = new Float32Array(80).fill(1); v.fill(-1, 20, 40); v.fill(0, 40, 60); v.fill(NaN, 60, 80);   // 4 s of 50 ms buckets
  const runs = zoneRuns({ t0: 0, bucket: 50, v }, { start: 0, span: 4000 }, 400);
  assert.deepEqual(runs.map((r) => r[2]), [1, -1]);
  near(runs[0][1], 100, 6, 'glans until 1 s'); near(runs[1][1], 200, 10, 'shaft until 2 s');
  assert.deepEqual(zoneRuns(null, { start: 0, span: 4000 }, 400), []);
  assert.deepEqual(zoneRuns({ t0: 0, bucket: 50, v }, { start: -9000, span: 4000 }, 400), [], 'before the script');
  const su = Q.setupOf({ body: K.BODY_DEFAULT, sleeve: K.sleeveFor('ring'), rig: { downMm: 95, upMm: 135 } }), res = Q.solveAll(su, strokes(3, 900)), lead = Q.leadOf(res, K.WEIGHTS_DEFAULT);
  const [g, s] = Q.regionsOf(Q.totals(res, 0, 1e9, { weights: K.WEIGHTS_DEFAULT }).sum);
  near(lead.v.reduce((a, x) => a + x * 0.05, 0), g - s, 1e-4 * (g + s), 'the leads add up to the totals');
});

test('zones on the lane: the panel and the lane share one solution', async () => {
  const { SleeveRunner } = await import('../src/features/machine/strokerrun.js');
  let jobs = 0, wake = () => {}; const r = new SleeveRunner({ workers: 0, changed: () => { jobs++; wake(); } }), sc = strokes(2, 900), setup = { body: K.BODY_DEFAULT, sleeve: K.sleeveFor('ring'), rig: { downMm: 95, upMm: 135 } };
  r.set('main', setup, sc); r.set('lane', setup, sc, { frames: false });
  for (const t0 = Date.now(); r.result('main').left || r.result('lane').left;) { assert.ok(Date.now() - t0 < 60000); await new Promise((ok) => { wake = ok; setTimeout(ok, 50); }); }
  assert.equal(jobs, r.result('main').n, 'each stretch solved once'); assert.deepEqual(r.result('lane').rows, r.result('main').rows); r.close();
});

// ---- the shape you can match ----
const rng = (seed) => (a = 0, b = 1) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (b - a) * (seed / 2 ** 32); };
const okProfile = (b, msg) => {
  const v = K.validBody(b), pen = K.rodProfile(b), r = pen.profile.map((p) => p[1]), n = r.length;
  assert.equal(n, Math.floor(v.lengthMm + v.padMm) + 1, msg); assert.equal(r[0], 0, msg);
  for (let s = 1; s < n; s++) assert.ok(r[s] > (s < 8 ? 0.2 * s : 2) && r[s] < 65, `${msg}: r(${s}) = ${r[s]}`);
  for (let s = 1; s <= pen.crown; s++) assert.ok(r[s] >= r[s - 1] - 1e-9, `${msg}: the glans only widens (${s})`);
  for (let s = 1; s + 1 <= pen.crown; s++) assert.ok(r[s + 1] - 2 * r[s] + r[s - 1] <= 0.01, `${msg}: the glans has no dent (${s})`);
  for (let s = Math.ceil(pen.crown); s < n - 1; s++) assert.ok(Math.abs(r[s + 1] - r[s]) <= 2.6 && Math.abs(r[s + 1] - 2 * r[s] + r[s - 1]) <= 1.6, `${msg}: smooth at ${s}: ${r.slice(s - 1, s + 2)}`);
  assert.deepEqual(K.validBody(v), v, msg + ': a held body stays as it is');
  return { v, pen, r };
};
test('shape: every combination of limits is a smooth, valid lathe profile', () => {
  const keys = Object.keys(K.BODY_LIMITS);
  for (let m = 0; m < 2 ** keys.length; m++) okProfile(Object.fromEntries(keys.map((k, i) => [k, K.BODY_LIMITS[k][(m >> i) & 1]])), 'limits ' + m);
  const R = rng(7); for (let i = 0; i < 500; i++) okProfile(Object.fromEntries(keys.map((k) => [k, R(...K.BODY_LIMITS[k])])), 'random ' + i);
});

test('shape: a tape and a ruler on the drawn rod read back what was typed', () => {
  const b = { lengthMm: 160, girthMm: 130, baseGirthMm: 140, glansMm: 34, glansGirthMm: 124, tipRound: 0.4, coronaMm: 4, coronaSharp: 0.9, tuckMm: 2, tuckLenMm: 18, skinMm: 1.5, skinLooseMm: 8, skinReachMm: 0, padMm: 10, knot: false };
  const { v, pen, r } = okProfile(b, 'known'), at = (s) => r[Math.floor(s)] + (r[Math.floor(s) + 1] - r[Math.floor(s)]) * (s - Math.floor(s)), tau = 2 * Math.PI;
  assert.deepEqual(v, b, 'nothing held back');
  near(at(97) * tau, 130, 0.5, 'girth, mid shaft'); near(at(160) * tau, 140, 0.5, 'at the base');
  near(at(pen.crown / 2) * tau, 124, 1, 'girth, mid glans');
  const shaft = r[Math.ceil(pen.tuck + 18)]; near(Math.max(...r.slice(0, 40)) - shaft, 4, 0.5, 'the corona stands out'); near(shaft - at(pen.tuck), 2, 0.3, 'the tuck');
  assert.ok((pen.crown + pen.tuck) / 2 === 34, 'the back edge is the glans length');
  const width = (c) => { const q = K.rodProfile({ ...b, coronaSharp: c }); return q.tuck - q.crown; }; assert.ok(width(0) > 2 * width(1), 'a sharp edge falls off sooner');
  const early = (t) => K.rodProfile({ ...b, tipRound: t }).profile[3][1]; assert.ok(early(1) > early(0) * 1.3, 'a blunt tip is wide sooner');
  const flat = K.rodProfile({ ...b, coronaMm: 0, tuckMm: 0 }).profile.map((p) => p[1]); assert.ok(Math.max(...flat.slice(30, 60)) - Math.min(...flat.slice(30, 60)) < 0.6, 'a flat corona has no step');
});

test('shape: an older size is read once into the two girths; impossible numbers are held', () => {
  const o = K.validBody({ lengthMm: 150, girthMm: 126, glansMm: 32, taper: 0.1, padMm: 12, knot: true });
  assert.deepEqual([o.baseGirthMm, o.knot, o.padMm, 'taper' in o], [126, true, 12, false]); near(o.girthMm, 119.7, 1e-9, 'mid shaft');
  near(K.validBody({ girthMm: 150 }).baseGirthMm, 155, 1e-9, 'no taper stored: the default proportion');
  const h = K.validBody({ lengthMm: 100, girthMm: 80, glansMm: 60, coronaMm: 12, tuckMm: 8, glansGirthMm: 260 }), r = K.rodProfile(h);
  assert.equal(h.glansMm, 45); assert.ok(h.tuckMm < 4 && h.glansGirthMm < Math.max(...r.profile.map((p) => p[1])) * 2 * Math.PI, JSON.stringify(h));
});

test('shape: a strong corona still solves: a stopped sleeve only loses energy', () => {
  for (const o of [{ coronaMm: 4, coronaSharp: 0.6, tuckMm: 2 }, { coronaMm: 5, coronaSharp: 1, tuckMm: 4 }]) for (const id of ['fl-quickshot', 'open-short']) {
    const { soft: s } = Q.setupOf({ body: K.validBody({ ...K.BODY_DEFAULT, ...o }), sleeve: K.sleeveFor(id), rig: { downMm: 0, upMm: 125 }, lube: 0.5 }), st = s.state(60);
    for (let i = 0; i < 40; i++) s.step(st, 60 + i * 1.2, 5);
    let E = s.energy(st); const E0 = E; for (let i = 0; i < 100; i++) { s.step(st, st.e, 5); const x = s.energy(st); assert.ok(x <= E + 5e-3 * E0, `${id} step ${i}: ${x} after ${E}`); E = x; }
  }
});

test('privacy: every size, and the zone line drawn from them, stay in the settings', async () => {
  registerHooks({
    load(url, ctx, next) {
      if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
      const file = fileURLToPath(url), glob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
      if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: glob(compileModule(readFileSync(file, 'utf8'), { filename: file, generate: 'server' }).js.code) };
      if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
      if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
      if (url.endsWith('.js') && readFileSync(file, 'utf8').includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: glob(readFileSync(file, 'utf8')) };
      return next(url, ctx);
    },
  });
  const { createApp } = await import('../src/app/app.svelte.js'), { projectDoc } = await import('../src/app/project-logic.js');
  const { reportText, privateNames, keptErrors } = await import('../src/app/bug-report.js'), { zoneLine } = await import('../src/features/machine/lane-zones.svelte.js');
  const app = createApp({ storage: null, commands: [] }); app.load({ axes: { stroke: strokes(3, 1000) }, activeAxis: 'stroke' }); app.settings.set('machine.units', 'mm');
  // made-up sizes, each a number that could come from nowhere else
  const body = K.validBody({ ...Object.fromEntries(Object.keys(K.BODY_LIMITS).map((k, i) => [k, k === 'tipRound' || k === 'coronaSharp' ? 0.4137 + i / 100 : K.BODY_DEFAULT[k] + 0.4137 + i / 100])), padMm: 15 });
  app.settings.set('stroker.body', body); app.settings.set('lanes.zones', 'lines');
  const line = zoneLine(app); assert.ok(line && line.pos % 1, 'there is a line'); app.edit('Add point', 'stroke', [...app.doc.axes.stroke, { at: 3500, pos: 40 }]); app.usage.flushAll?.();
  const nums = [...Object.entries(body).filter(([k, v]) => k !== 'padMm' && typeof v === 'number').map(([, v]) => v), line.pos].map((v) => String(v).slice(0, 6));
  const all = JSON.stringify([app.usage.log, app.usage.lines || [], projectDoc(app.doc), app.saveBlocks?.() ?? null, reportText({ m: { windows: 'w', gpus: ['g'], runtime: 'r' }, errs: keptErrors(), names: privateNames(app) })]);
  assert.match(all, /machine\.units/); for (const n of nums) assert.ok(!all.includes(n), n); assert.doesNotMatch(all, /stroker\.body|lanes\.zones/);
});
