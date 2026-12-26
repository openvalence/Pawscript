import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalize } from '../src/lib/core/script.js';
import { GENERIC, findProblems, compare, statistics } from '../src/lib/analyze/index.js';
import * as P from '../src/features/review/logic/problems.js';
import * as C from '../src/features/review/logic/charts.js';
import * as K from '../src/features/review/logic/compare.js';
import * as D from '../src/features/review/logic/profiles.js';

const prof = { ...GENERIC, maxSpeed: 300, minIntervalMs: 80, range: [0, 100] };
const stroke = (n, step = 400, t = 0) => Array.from({ length: n }, (_, i) => ({ at: t + i * step, pos: i % 2 ? 10 : 90 }));
const find = (s) => findProblems(s, prof);
const norm = (s) => P.normalizeProblems(find(s), 'stroke');
const seeded = () => normalize([...stroke(10), { at: 4000, pos: 0 }, { at: 4050, pos: 100 }, ...stroke(10, 400, 6000),
  { at: 10000, pos: 50 }, { at: 10300, pos: 50 }, { at: 10600, pos: 50 }, { at: 11000, pos: 90 }, ...stroke(10, 400, 20000)]);

test('real finder sees speed, closeness, gaps, redundancy', () => {
  const k = norm(seeded()).map((p) => p.kind);
  for (const x of ['speed-limit', 'too-close', 'long-gap', 'redundant']) assert.ok(k.includes(x), x + ' in ' + k);
});

test('ids are stable under edits elsewhere and unique for same start', () => {
  const s = seeded(), a = norm(s);
  const b = norm(normalize([...s, { at: 99000, pos: 50 }, { at: 99400, pos: 5 }]));
  const old = a.filter((p) => p.kind !== 'long-gap').map((p) => p.id), now = b.filter((p) => p.kind !== 'long-gap');
  assert.ok(old.every((id) => now.some((p) => p.id === id)));
  assert.ok(now.filter((p) => !old.includes(p.id)).every((p) => p.t0 >= 20000));
  const dup = P.normalizeProblems([{ kind: 'x', t0: 5 }, { kind: 'x', t0: 5 }], 'a');
  assert.notEqual(dup[0].id, dup[1].id);
});

test('changedRange: equal, insert, delete, edit', () => {
  const s = stroke(50);
  assert.equal(P.changedRange(s, s.slice()), null);
  const [a, b] = P.changedRange(s, normalize([...s, { at: 1000, pos: 55 }]));
  assert.ok(a <= 1000 && b >= 1000 && b - a < 1500);
  const r = P.changedRange(s, s.filter((x) => x.at !== 4000)); assert.ok(r[0] <= 4000 && r[1] >= 4000);
  assert.deepEqual(P.changedRange(s, s.map((x, i) => (i === 7 ? { ...x, pos: 55 } : x))), [2400, 3200]);
});

test('incremental update equals a full recompute', () => {
  const big = []; for (let i = 0; i < 6000; i++) big.push({ at: i * 300, pos: i % 2 ? 5 : 95 });
  const idx = new P.ProblemIndex(find, { minPartial: 100 });
  idx.update('stroke', big, prof, 'k');
  let cur = big;
  const edits = [(s) => s.map((a, i) => (i === 3000 ? { at: a.at, pos: 50 } : a)), (s) => s.filter((a) => a.at < 900000 || a.at > 900100),
    (s) => normalize([...s, { at: 1000001, pos: 0 }, { at: 1000030, pos: 100 }]), (s) => s.filter((a) => a.at < 1500000 || a.at > 1503000)];
  for (const edit of edits) {
    cur = edit(cur);
    const inc = idx.update('stroke', cur, prof, 'k'), full = norm(cur);
    assert.deepEqual(inc.map((p) => p.id), full.map((p) => p.id));
  }
  assert.ok(idx.stats.partial >= 3, JSON.stringify(idx.stats));
  assert.ok(idx.update('stroke', cur, { ...prof, maxSpeed: 50 }, 'k2').length > 0);
});

test('a long gap keeps its tick after an edit close to it', () => {
  const long = []; for (let i = 0; i < 6000; i++) long.push({ at: i * 300 + (i >= 3000 ? 20000 : 0), pos: i % 2 ? 5 : 95 });
  const idx = new P.ProblemIndex(find), gaps = (l) => l.filter((p) => p.kind === 'long-gap').map((p) => [p.t0, p.t1]);
  assert.deepEqual(gaps(idx.update('stroke', long, prof, 'k')), [[899700, 920000]]);
  for (const i of [3002, 2997, 3030]) {
    const cur = long.map((a, k) => (k === i ? { at: a.at, pos: 50 } : a));
    assert.deepEqual(gaps(idx.update('stroke', cur, prof, 'k')), [[899700, 920000]], `point ${i}`);
  }
  assert.ok(idx.stats.partial >= 3, JSON.stringify(idx.stats));
});

test('charts: speed histogram, amplitude series, spm resample', () => {
  const s = stroke(21, 400); // 80 pos in 400 ms = 200 u/s
  const h = C.speedHistogram(s, 0, 8000, { bins: 12, cap: 600, limit: 150 });
  assert.equal(h.n, 20); assert.equal(h.counts[4], 20); assert.equal(h.overShare, 1);
  assert.ok(C.amplitudeSeries(s, 0, 8000, 4).values.every((v) => v === 80));
  assert.deepEqual(C.spmSeries([{ t0: 0, t1: 500, spm: 60 }, { t0: 500, t1: 1000, spm: null }], 0, 1000, 4).values, [60, 60, null, null]);
  assert.equal(C.fmtDur(3725000), '1:02:05');
});

test('profiles: validation and duplication', () => {
  const ok = D.validateForm(D.toForm(D.GENERIC));
  assert.ok(ok.ok); assert.deepEqual(ok.value.range, [0, 100]);
  const bad = D.validateForm({ ...D.toForm(D.GENERIC), name: ' ', maxSpeed: 'abc', rangeLo: 60, rangeHi: 40, latencyMs: 99999 });
  assert.ok(!bad.ok); assert.ok(bad.errors.name && bad.errors.maxSpeed && bad.errors.rangeHi && bad.errors.latencyMs);
  assert.ok(bad.value.range[0] < bad.value.range[1]); assert.equal(bad.value.maxSpeed, D.GENERIC.maxSpeed); assert.equal(bad.value.latencyMs, 5000);
  const all = D.listProfiles([]), dup = D.duplicateProfile(D.GENERIC, all);
  assert.ok(!all.some((p) => p.id === dup.id));
  assert.ok(D.isBuiltin('handy') && !D.isBuiltin(dup.id));
  assert.notEqual(D.profileKey(D.GENERIC), D.profileKey({ ...D.GENERIC, maxSpeed: 1 }));
});

test('compare: shaping, mismatches, disagreements', () => {
  const rows = K.shapeScore({ f1: 0.8123, precision: 0.9, recall: 0.75, lag_ms: 40, dtMedianMs: 33.2, tp: 8, fp: 1, fn: 2 });
  assert.equal(rows.find((r) => r.key === 'f1').value, '81.2%'); assert.ok(rows.some((r) => r.key === 'dt_median_ms' && r.value === '33 ms'));
  assert.equal(rows[0].value, '8 / 1 / 2');
  assert.equal(K.grade(0.9), 'good'); assert.equal(K.grade(0.3), 'poor'); assert.equal(K.grade(null), 'none');
  const a = stroke(21, 400), b = a.map((x, i) => (i >= 10 ? { ...x, pos: 100 - x.pos } : x));
  const d = K.disagreements(a, b, 0, 8000, { binMs: 2000 });
  assert.ok(d.length && d.every((x) => x.t0 >= 3000));
  assert.deepEqual(K.disagreements(a, a, 0, 8000), []);
  const cmp = compare(a.filter((_, i) => i !== 6), a, { t0: 0, t1: 8000 });
  const m = K.mismatches(cmp);
  assert.ok(m.length > 0 && m.every((x) => x.what === 'missing' || x.what === 'extra'));
  assert.ok(m.every((x, i) => !i || x.at >= m[i - 1].at));
});

// The app scores one span, and score.py then sends `sign` and `f1_fixed_sign` (inverted_share comes from aggregate(), for scenes only)
test('compare: a tracker score says when the script is upside down, and what it scores as it is', () => {
  const val = (raw) => Object.fromEntries(K.shapeScore(raw).map((r) => [r.label, r.value]));
  const down = { f1: 0.95, f1_fixed_sign: 0.04, sign: -1, lag_ms: 10 }, up = { f1: 0.95, f1_fixed_sign: 0.95, sign: 1, lag_ms: 10 };
  assert.deepEqual(val(down), { Direction: 'Upside down', 'Turning-point F1': '95.0%', 'F1 as it is': '4.0%', 'Best lag': '10 ms' });
  assert.deepEqual(val(up), { Direction: 'Right way up', 'Turning-point F1': '95.0%', 'Best lag': '10 ms' });
  assert.ok(K.upsideDown(down) && !K.upsideDown(up) && !K.upsideDown(null));
  const a = stroke(21, 400), quick = compare(a, a, { t0: 0, t1: 8000 });
  assert.equal(quick.sign, 1); assert.ok(!('Direction' in val(quick)), 'the quick numbers never check the direction');
});

test('unit wording, counts', () => {
  const [p] = P.normalizeProblems([{ kind: 'speed-limit', t0: 0, message: 'Peak 900 units/s exceeds' }], 'stroke');
  assert.equal(p.message, 'Peak 900 pos/s exceeds');
  assert.equal(P.markerItems([p])[0].message, 'Peak 900 pos/s exceeds', 'the tick of a problem shows its sentence');
  assert.deepEqual(P.countBy([p, { ...p, severity: 'error' }]), { total: 2, error: 1, warn: 1, info: 0 });
});

test('stat labels match the inspector and counts group like the lane header', () => {
  assert.equal(C.fmtCount(2503), '2 503');
  assert.equal(C.fmtCount(999), '999');
  const labels = C.STAT_ROWS.map(([k]) => k);
  assert.ok(labels.includes('Strokes/min') && !labels.some((k) => k.includes('Strokes / min')));
  assert.equal(C.STAT_ROWS.find(([, fn]) => { try { return fn({ avgStrokeMs: 250 }) === '250 ms'; } catch { return false; } })[0], 'Mean move time', 'a time says so');
  assert.equal(C.STAT_ROWS.find(([k]) => k === 'Points that play')[1]({ actions: 12345 }), '12 345');
});

test('strokes per minute over an odd span: no drop to 0 after the last window', () => {
  const s = Array.from({ length: 9001 }, (_, i) => ({ at: 400 + i * 397, pos: i % 2 ? 90 : 10 })), t0 = s[0].at, t1 = s.at(-1).at + 0.3, win = (t1 - t0) / 40;
  for (const end of [t1, t1 + 1.1, t1 + 7.7]) {
    const w = (end - t0) / 40, st = statistics(s, { t0, t1: end, windowMs: w, stepMs: w });
    const v = C.spmSeries(st.strokesPerMinSeries, t0, end, 40).values;
    assert.ok(Math.min(...v) > 0.9 * Math.max(...v), `lowest ${Math.min(...v)} of ${Math.max(...v)}`);
  }
});

test('chart tops are round numbers, units come apart from their value', () => {
  assert.deepEqual([[86.7], [212], [100], [], [null, 7]].map(C.niceMax), [100, 250, 100, 1, 8]);
  assert.deepEqual(['830 pos/s', '12', '-', '4 – 97', '3% of segments', '1.2 s', '10 / 12 pos/s'].map(C.splitUnit),
    [['830', ' pos/s'], ['12', ''], ['-', ''], ['4 – 97', ''], ['3%', ' of segments'], ['1.2', ' s'], ['10 / 12', ' pos/s']]);
});

test('stroke window: Capstan max speed follows strokeMm, clamps to strokeRange, others unchanged', () => {
  const cap = D.getProfile('nucleus-capstan');
  assert.deepEqual(D.strokeRangeOf(cap), [100, 300]);
  assert.equal(D.withStrokeMm(cap, null), cap);
  assert.equal(D.withStrokeMm(cap, 300).maxSpeed, 400);
  assert.equal(D.withStrokeMm(cap, 100).maxSpeed, 1200);
  assert.equal(D.withStrokeMm(cap, 20).kinematics.strokeMm, 100);
  assert.notEqual(D.profileKey(D.withStrokeMm(cap, 150)), D.profileKey(cap));
  assert.equal(D.withStrokeMm(D.GENERIC, 150), D.GENERIC);
  const custom = { ...D.withStrokeMm(cap, 200), id: 'c', maxSpeed: 500, maxSpeedDerived: false };
  assert.equal(D.withStrokeMm(custom, 100).maxSpeed, 500, 'a typed max speed is kept');
  const settings = (o) => ({ get: (k, d) => (k in o ? o[k] : d) });
  assert.equal(D.activeProfile(settings({ 'review.profile': 'nucleus-capstan', 'review.strokeMm': { 'nucleus-capstan': 250 } })).maxSpeed, 480);
  assert.equal(D.activeProfile(settings({})).id, 'generic');
});

// paw-5fxv: no spans were ever sent to the scorer, so Compare's per-scene table could never show: it went, with its plumbing.
// The full score is the window's overall numbers only, even from a scorer that sends scenes back.
test('compare: the full score is the overall numbers only, no per-scene table', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  after(() => server.close());
  const M = await server.ssrLoadModule('/dev/mock-app.js'), { getCompare } = await server.ssrLoadModule('/src/features/review/compare.svelte.js');
  let sent = null;
  const backend = { ...M.mockBackend(), score: async (req) => { sent = req; return { result: { overall: { f1: 0.8, tp: 8, fp: 1, fn: 2 }, scenes: [{ start_ms: 0, end_ms: 1000, f1: 0.5 }] } }; } };
  const app = M.createMockApp({ backend, keys: false }), cmp = getCompare(app);
  await cmp.runScore();
  assert.ok(sent && !('scenes' in sent));
  assert.deepEqual(Object.keys(cmp.score), ['overall']);
  assert.equal(cmp.scenes, undefined);
  assert.equal(K.shapeScenes, undefined);
  assert.doesNotMatch(cmp.asText(), /Scenes/);
  assert.doesNotMatch(readFileSync(new URL('../src/features/review/ComparePanel.svelte', import.meta.url), 'utf8'), /label="Scenes"/);
});

// paw-x1gb: the score queues behind a Track for minutes; a ghost picked meanwhile must not show it as its own, and a finished
// score goes when the compared ghost changes
test('compare: a tracker score is never shown for another ghost', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  after(() => server.close());
  const M = await server.ssrLoadModule('/dev/mock-app.js'), { getCompare } = await server.ssrLoadModule('/src/features/review/compare.svelte.js');
  const stroke = (lo, hi, step) => Array.from({ length: 20 }, (_, i) => ({ at: i * step, pos: i % 2 ? lo : hi }));
  let release;
  const backend = { ...M.mockBackend(), score: () => new Promise((r) => { release = () => r({ result: { overall: { f1: 0.91, tp: 9, fp: 0, fn: 1 } } }); }) };
  const app = M.createMockApp({ backend, keys: false }), cmp = getCompare(app);
  app.doc.ghosts = [{ id: 'A', name: 'Ghost A', color: 'red', visible: true, script: stroke(10, 90, 400) }, { id: 'B', name: 'Ghost B', color: 'green', visible: true, script: stroke(40, 60, 700) }];
  cmp.ghostId = 'A';
  let p = cmp.runScore();
  cmp.ghostId = 'B';
  release(); await p;
  assert.equal(cmp.score, null, 'not A\'s score under B');
  assert.match(cmp.scoreErr, /changed while scoring/, 'the dropped score says why');
  p = cmp.runScore(); release(); await p;
  assert.equal(cmp.scoreErr, '');
  assert.equal(cmp.score?.overall?.f1, 0.91, 'B\'s own score shows');
  cmp.ghostId = 'A'; cmp.run();   // the panel's recompute on a ghost change
  assert.equal(cmp.score, null, 'B\'s score goes with B');
});

