// paw-fdryc: lines drawn as the device moves. PCHIP (lib/analyze/device-model.js), each built-in profile's motion model,
// the Straight lines setting and the lanes' tiles (features/lanes/device-lines.svelte.js), the Capstan unchanged (plan and
// commands hashed against the code before this change), and playback sending what the lanes draw. No audio, no device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8'), noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'client' }).js.code) };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
const A = await import('../src/lib/analyze/index.js');
const { pchipSlopes, pchipAt, commandScript, playScript, planSlice, windowSlice, deviceLimits, commandStepMs, getProfile, BUILTIN_PROFILES, simulateDevice } = A;
const { createScheduler, knotVel, DEFAULT_CONFIG } = await import('../src/features/playback/scheduler.js');
const { configFor } = await import('../src/features/playback/config.js');
const { SCHEMA } = await import('../src/app/settings.svelte.js');
const { migrateSettings } = await import('../src/app/us-migrate.js');
const { deviceLineOf, deviceSampler, clearDeviceLines, stats, TILE, MAX_TILES } = await import('../src/features/lanes/device-lines.svelte.js');
const { playedAxis } = await import('../src/lib/script-of.js');
const { drawBase, readTheme } = await import('../src/features/lanes/render.js');

const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const randomScript = (n, r = rnd(7)) => { let t = 0; return Array.from({ length: n }, () => ({ at: (t += 60 + Math.round(r() * 400)), pos: Math.round(r() * 100) })); };
const HARD = BUILTIN_PROFILES.filter((p) => p.limits !== 'planner');

test('PCHIP slopes are the scheduler\'s knot tangents (Fritsch-Carlson harmonic mean) and a hand-worked value', () => {
  const s = randomScript(300), m = pchipSlopes(s);
  for (let k = 0; k < s.length; k++) assert.ok(Math.abs(m[k] * 10 - knotVel(s, k, 1, DEFAULT_CONFIG)) < 1e-9, `knot ${k}`);
  // h1 100, h2 200, d1 0.5, d2 0.25: w1 500, w2 400 -> 900 / (500 / 0.5 + 400 / 0.25)
  assert.ok(Math.abs(pchipSlopes([{ at: 0, pos: 0 }, { at: 100, pos: 50 }, { at: 300, pos: 100 }])[1] - 900 / 2600) < 1e-12);
});

test('PCHIP passes through every point, never past its two neighbors, flat at reversals and holds', () => {
  const s = randomScript(200), m = pchipSlopes(s);
  for (const p of s) assert.equal(pchipAt(s, p.at, m), p.pos);
  for (let k = 1; k < s.length; k++) {
    const lo = Math.min(s[k - 1].pos, s[k].pos), hi = Math.max(s[k - 1].pos, s[k].pos);
    for (let t = s[k - 1].at; t <= s[k].at; t += 3) { const v = pchipAt(s, t, m); assert.ok(v >= lo - 1e-9 && v <= hi + 1e-9, `${t}: ${v} outside ${lo}..${hi}`); }
  }
  const rev = [{ at: 0, pos: 10 }, { at: 200, pos: 90 }, { at: 400, pos: 10 }, { at: 600, pos: 10 }, { at: 800, pos: 50 }];
  assert.deepEqual([...pchipSlopes(rev)], [0, 0, 0, 0, 0]);
});

test('command script: PCHIP sub-steps at the command interval, the knots kept; Linear and the Capstan get the points as they are', () => {
  const s = randomScript(100), c = commandScript(s, 'pchip', 50), m = pchipSlopes(s), ats = new Set(c.map((p) => p.at));
  for (const p of s) assert.ok(ats.has(p.at), 'knot kept');
  for (let i = 1; i < c.length; i++) assert.ok(c[i].at > c[i - 1].at && (c[i].at - c[i - 1].at < 100 || c[i].pos === c[i - 1].pos), 'a step under two intervals (a hold stays one)');
  for (const p of c) assert.ok(Math.abs(p.pos - pchipAt(s, p.at, m)) < 1e-9, 'on the curve');
  assert.ok(c.length > s.length * 2);
  assert.equal(commandScript(s, 'linear', 50), s);
  assert.equal(playScript(s, getProfile('nucleus-capstan')), s, 'the Capstan: raw points to Kinetic2');
  assert.equal(playScript(s, { ...getProfile('handy'), interpolation: 'linear' }), s);
  for (const p of c) assert.equal(!!p.sub, !s.some((q) => q.at === p.at), 'sub-steps are tagged, knots are not');
  assert.equal(commandStepMs(getProfile('osr2')), 60); assert.equal(commandStepMs(getProfile('handy'), 90), 90, 'the device\'s own gap wins');
  assert.equal(commandStepMs({ minIntervalMs: 10 }), 16, 'never under 16 ms (MultiFunPlayer\'s Buttplug floor)');
  assert.equal(commandStepMs({}), 50, 'no min interval: 50 ms (MultiFunPlayer\'s Buttplug default)');
  assert.equal(A.feedStepMs(getProfile('handy'), 0, 1), 65, 'one timer tick over the interval');
  assert.equal(A.feedStepMs(getProfile('handy'), 0, 1.5), 98, 'longer at 1.5x: 65 ms of wall time');
});

test('each built-in profile\'s model follows a slow script on its PCHIP curve and keeps to its limits on a fast one', () => {
  const slow = Array.from({ length: 40 }, (_, i) => ({ at: 1000 + i * 900, pos: i % 2 ? 80 : 20 }));
  const fast = Array.from({ length: 80 }, (_, i) => ({ at: 1000 + i * 90, pos: i % 2 ? 100 : 0 }));
  for (const p of HARD) {
    const pl = planSlice(slow, p, 0, slow.at(-1).at), m = pchipSlopes(slow);
    let worst = 0;
    for (let t = 3000; t < slow.at(-1).at; t += 7) worst = Math.max(worst, Math.abs(pl.pos[t - pl.base] - pchipAt(slow, t, m)));
    assert.ok(worst < 4, `${p.id}: ${worst.toFixed(2)} units off the slow curve`);
    const f = planSlice(fast, p, 0, fast.at(-1).at), L = deviceLimits(p);
    let v = 0, lo = 100, hi = 0;
    for (let i = 1; i < f.pos.length; i++) { v = Math.max(v, Math.abs(f.pos[i] - f.pos[i - 1]) * 1000); if (i > f.pos.length - 2000) { lo = Math.min(lo, f.pos[i]); hi = Math.max(hi, f.pos[i]); } }
    assert.ok(v <= L.v * 1.02, `${p.id}: ${v.toFixed(0)} u/s over ${L.v.toFixed(0)}`);
    const miss = A.planMisses(fast, { t0: f.base, dtMs: 1, pos: f.pos }, 10).length;
    assert.ok(miss > fast.length / 2, `${p.id}: 90 ms full strokes are out of reach, ${miss} of ${fast.length} points missed`);
  }
  // Linear: the same device through straight commands, so a different line
  const h = getProfile('handy'), a = planSlice(slow, h, 0, 20000), b = planSlice(slow, { ...h, interpolation: 'linear' }, 0, 20000);
  let d = 0; for (let i = 0; i < a.pos.length; i++) d = Math.max(d, Math.abs(a.pos[i] - b.pos[i]));
  assert.ok(d > 1, 'PCHIP and Linear differ: ' + d);
});

test('window slices: a hard device from 2 s before, the Capstan from its last rest (a hold or a gap over 500 ms), at most 20 s back', () => {
  const s = [{ at: 0, pos: 0 }, { at: 60000, pos: 0 }, ...Array.from({ length: 200 }, (_, i) => ({ at: 61000 + i * 200, pos: i % 2 ? 90 : 10 }))];
  const cap = getProfile('nucleus-capstan'), [c0] = windowSlice(s, cap, 70000, 78000), [c1] = windowSlice(s, cap, 95000, 103000), [h0] = windowSlice(s, getProfile('handy'), 70000, 78000);
  assert.equal(s[c0].at, 61000, 'the Capstan starts at the point after the 1 s gap (a rest), not across the minute before it');
  assert.ok(s[c1].at <= 75000 && s[c1].at > 74000, 'at most 20 s back: ' + s[c1].at);
  assert.ok(s[h0].at < 68000 && s[h0].at >= 67000, 'a hard device: 2 s and two points back: ' + s[h0].at);
});

test('a tile after a long hold: simulated from 2 s before it at most, kept from its start (5 min hold, Handy and Capstan)', () => {
  const s = [{ at: 0, pos: 30 }, { at: 300000, pos: 30 }, ...Array.from({ length: 60 }, (_, i) => ({ at: 300400 + i * 400, pos: i % 2 ? 90 : 10 }))];
  for (const p of [getProfile('handy'), getProfile('nucleus-capstan')]) {
    // the fastest of 3 plans: a single wall-clock reading missed 50 ms at 52.8 on the rig's 24 parallel test files
    const ta = 304000, [i0, i1] = windowSlice(s, p, ta, ta + TILE);
    let g, ms = Infinity;
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); g = planSlice(s.slice(i0, i1), p, ta, ta + TILE + 1, false); ms = Math.min(ms, performance.now() - t0); }
    assert.equal(g.base, ta, p.id + ': kept from the tile\'s start');
    assert.ok(g.pos.length <= TILE + 2, `${p.id}: ${g.pos.length} samples`);
    assert.ok(ms < 50, `${p.id}: ${ms.toFixed(1)} ms`);
    const whole = planSlice(s.slice(1, i1), p, ta, ta + TILE + 1, false);   // the hold's own start dropped: the same line
    let d = 0; for (let i = 0; i < g.pos.length; i++) d = Math.max(d, Math.abs(g.pos[i] - whole.pos[i]));
    assert.ok(d < 0.5, `${p.id}: ${d.toFixed(3)} units from the plan without the hold`);
    let kb = 0, all = Infinity;   // every tile of the 5 min (paw-fdryc review: 22.7 MB / 228 ms before); the fastest of 3 rounds, as above
    for (let k = 0; k < 3; k++) {
      kb = 0; const t1 = performance.now();
      for (let a = 0; a < 320000; a += TILE) {
        const [j0, j1] = windowSlice(s, p, a, a + TILE); if (j1 - j0 < 2) continue;
        const q = planSlice(s.slice(j0, j1), p, a, a + TILE + 1, false); kb += q.pos.length * 4 / 1024;
        assert.ok(q.base >= a && q.pos.length <= TILE + 2, `${p.id} tile ${a}: from ${q.base}, ${q.pos.length} samples`);
        if (a + TILE <= 300000) assert.ok(Math.max(...q.pos) - Math.min(...q.pos) < 0.01 && Math.abs(q.pos[0] - 30) < 0.01, `${p.id} tile ${a}: still at 30 in the hold`);
      }
      all = Math.min(all, performance.now() - t1);
    }
    assert.ok(kb < 2048 && all < 200, `${p.id}: 40 tiles ${(kb / 1024).toFixed(1)} MB, ${all.toFixed(0)} ms`);
  }
});

test('Capstan unchanged: its whole-script plan (both engines) and its playback commands hash as before this change', async () => {
  assert.ok(await A.loadKinetic());
  // the hashes were taken from the sources before paw-fdryc (git archive of a37852a6) with this exact script
  const s = [];
  for (let i = 0; i < 300; i++) s.push({ at: i * (i < 100 ? 110 : i < 200 ? 400 : 260), pos: i % 2 ? 95 : (i % 7) * 3 });
  for (let i = 1; i < s.length; i++) s[i].at = s[i - 1].at + (i < 100 ? 110 : i < 200 ? 400 : 260) + (i % 50 === 0 ? 900 : 0);
  const P = getProfile('nucleus-capstan'), lim = A.toUnits(A.withStroke(P, 200));
  const h = (a) => createHash('sha256').update(Buffer.from(Float64Array.from(a).buffer)).digest('hex').slice(0, 16);
  const got = {};
  for (const engine of ['kinetic', 'scurve']) { const it = A.planDevice(s, lim, { engine }); let r; while (!(r = it.next()).done); got[engine] = h(r.value.pos); }
  const sent = []; let clock = 0;
  // behind its hub (no limits of ours: playback.svelte.js config), from 5 s on: how the first move starts is not its plan (paw-wjpsx)
  const sch = createScheduler({ send: (c) => { if (clock >= 5000) sent.push(c.pos, c.durMs, c.endVel, clock); } });
  sch.configure({ ...configFor({ get: (k, d) => d }, P, { gap_ms: 0 }), maxSpeed: 0, minIntervalMs: 0 });
  const fed = playScript(s, P);
  for (let now = 0; now < 60000; now += 5) { clock = now; sch.tick(now, { script: fed, playing: true, rate: 1, mediaMs: now }); }
  assert.deepEqual({ ...got, commands: h(sent), n: sent.length / 4 }, { kinetic: '1162cd66587903dd', scurve: '7329598559676f7d', commands: 'addfb4e8da78b5ac', n: 175 });
});

test('playback sends what the lanes draw: the scheduler\'s targets are the command script, and the device on them is the drawn line', () => {
  const p = getProfile('handy'), s = Array.from({ length: 30 }, (_, i) => ({ at: 500 + i * 700, pos: i % 2 ? 85 : 15 }));
  const fed = playScript(s, p), sent = []; let clock = 0;
  const sch = createScheduler({ send: (c) => sent.push({ ...c, t: clock }) });
  sch.configure({ ...configFor({ get: (k, d) => d }, p, { gap_ms: 0 }), latencyMs: 0 });
  for (let now = 0; now < 20000; now += 5) { clock = now; sch.tick(now, { script: fed, playing: true, rate: 1, mediaMs: now }); }
  const spans = sent.filter((c) => c.why === 'span'), near = (t) => fed.find((q) => Math.abs(q.at - t) <= 10);   // a duration under 10 ms is sent as 10 (MIN_DUR_MS)
  assert.ok(spans.length > s.length * 3, 'sub-steps go out: ' + spans.length);
  const cmd = spans.map((c) => ({ at: Math.round(c.t + c.durMs), pos: c.pos * 100 }));
  // past the start's transition (its first spans are speed-capped from there)
  for (const c of cmd.filter((q) => q.at > 2500)) { const want = near(c.at)?.pos; assert.ok(want !== undefined && Math.abs(c.pos - want) < 1e-9, `${c.at}: ${c.pos} vs ${want}`); }
  // a device moving straight through each command (as LinearCmd runs) under the profile's limits draws the lanes' line
  const t0 = cmd[0].at, sim = simulateDevice(cmd.map((c) => ({ at: c.at - t0, pos: c.pos })), deviceLimits(p), { engine: 'scurve', shape: false, dtMs: 1 });
  const line = planSlice(s.filter((q) => q.at >= t0 - 1500), p, 0, cmd.at(-1).at);
  let worst = 0;
  for (let t = t0 + 1000; t < cmd.at(-1).at; t += 5) worst = Math.max(worst, Math.abs(sim.pos[t - t0] - line.pos[t - line.base]));
  assert.ok(worst < 1, `the device on the commands vs the drawn line: ${worst.toFixed(3)} units`);
});

test('Lines between points: the curve through every point by default, on every axis; straight plans nothing; the device keeps its limits; an old switch is carried over', () => {
  assert.equal(SCHEMA['view.lines'].default, 'curve');
  const v = {}, app = { settings: { get: (k, d) => (k in v ? v[k] : d) }, review: { profile: getProfile('generic') } };
  const s = Array.from({ length: 60 }, (_, i) => ({ at: i * 170, pos: i % 2 ? 100 : 0 }));   // 3 strokes a second, full length: no device follows it
  const off = (played) => { clearDeviceLines(); const f = deviceLineOf(app, played)(s, 0, 9000); return Math.max(...s.filter((q) => q.at < 9000).map((q) => Math.abs(f(q.at) - q.pos))); };
  assert.ok(off(true) < 0.01 && off(false) < 0.01, 'the curve meets every point');
  v['view.lines'] = 'device';
  assert.ok(off(true) > 20, 'the generic stroker falls short');
  assert.ok(off(false) < 0.01, 'an axis it does not play draws the curve');
  v['view.lines'] = 'straight';
  assert.equal(deviceLineOf(app), null);
  assert.deepEqual([false, true].map((x) => migrateSettings({ 'view.showLinear': x })), [{ 'view.lines': 'device' }, { 'view.lines': 'straight' }]);
});

test('the device: the lanes get a sampler; tiles re-plan only where an edit lands', () => {
  const v = {}, app = { settings: { get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, review: { profile: getProfile('handy') } };
  v['view.lines'] = 'device';
  const hook = deviceLineOf(app);
  assert.equal(typeof hook, 'function');
  clearDeviceLines();
  const s = Array.from({ length: 600 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));   // 5 min
  const n0 = stats.planned, f = deviceSampler(s, app.review.profile, 60000, 90000, Infinity), N = Math.floor(90000 / TILE) - Math.floor(60000 / TILE) + 1;
  assert.equal(stats.planned - n0, N, 'only the tiles on screen');
  assert.ok(Math.abs(f(70250) - pchipAt(s, 70250)) < 4, 'follows the curve');
  deviceSampler(s, app.review.profile, 60000, 90000, Infinity);
  assert.equal(stats.planned - n0, N, 'a repaint plans nothing');
  const e = s.map((q) => (q.at === 75000 ? { ...q, pos: 50 } : q));
  deviceSampler(e, app.review.profile, 60000, 90000, Infinity);
  assert.ok(stats.planned - n0 - N <= 2, 'an edit re-plans the one or two tiles it is in: ' + (stats.planned - n0 - N));
});

const settle = async () => { for (let i = 0; i < 400 && stats.queued; i++) await new Promise((r) => setTimeout(r, 1)); await new Promise((r) => setTimeout(r, 2)); };

test('tiles: a paint keeps its own (more lines than the cache holds), the pump ends, a line over MAX_TILES draws straight', async () => {
  clearDeviceLines();
  const p = getProfile('handy'), lines8 = Array.from({ length: 8 }, (_, g) => Array.from({ length: 400 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 - g : 10 + g })));
  const a = 0, b = MAX_TILES * TILE - 1;
  // one paint: 8 lines x 24 tiles = 192 > the cache's 160, all queued and left to the pump
  const n0 = stats.planned, id = 1e9 + Math.random();
  lines8.forEach((s) => deviceSampler(s, p, a, b, 0, id));
  assert.equal(stats.queued, 192);
  await settle();
  assert.equal(stats.planned - n0, 192, 'the pump plans each tile once');
  assert.equal(stats.queued, 0, 'and stops');
  assert.ok(stats.cached >= 192, 'nothing of the latest paint evicted: ' + stats.cached);
  const f = lines8.map((s) => deviceSampler(s, p, a, b, 0, id + 1));
  assert.equal(stats.queued, 0, 'the repaint finds every tile');
  assert.ok(f.every((g) => [100, 50000, 191000].every((t) => g(t) !== undefined)), 'every line drawn along the device');
  assert.equal(deviceSampler(lines8[0], p, 0, (MAX_TILES + 1) * TILE - 1, Infinity), null, 'over MAX_TILES: straight');
});

test('the Capstan: its tiles are never planned inside a paint, the pump plans them', async () => {
  clearDeviceLines();
  const cap = getProfile('nucleus-capstan'), s = Array.from({ length: 200 }, (_, i) => ({ at: i * 300, pos: i % 2 ? 90 : 10 }));
  const n0 = stats.planned, f = deviceSampler(s, cap, 10000, 30000, Infinity);
  assert.equal(stats.planned, n0, 'nothing planned in the paint');
  assert.equal(f(20000), undefined, 'pending tiles draw straight');
  await settle();
  const g = deviceSampler(s, cap, 10000, 30000, Infinity);
  assert.ok(stats.planned > n0 && g(20000) !== undefined, 'planned by the pump');
});

test('only the axis the device plays goes through the device model: stroke when there is one, else the active axis', () => {
  assert.equal(playedAxis({ doc: { axes: { stroke: [], twist: [{ at: 0, pos: 1 }] }, activeAxis: 'twist' } }), 'stroke');
  assert.equal(playedAxis({ doc: { axes: { twist: [], roll: [] }, activeAxis: 'roll' } }), 'roll');
});

// a context that records the script line's vertices (the lane strokes it in the axis color)
function recorder() {
  let style = '', cur = [];
  const paths = [];
  const ctx = new Proxy({}, {
    get: (o, k) => k === 'getTransform' ? () => ({ a: 1 }) : k === 'measureText' ? () => ({ width: 40 })
      : k === 'moveTo' || k === 'lineTo' ? (x, y) => { if (style === '#00f') cur.push([x, y]); } : k === 'stroke' ? () => { if (cur.length) paths.push(cur); cur = []; } : k === 'beginPath' ? () => { cur = []; } : k in o ? o[k] : () => {},
    set: (o, k, v) => { if (k === 'strokeStyle') style = v; o[k] = v; return true; },
  });
  return { ctx, pts: () => paths.flat() };
}
test('the lane draws the script along the device\'s motion with Straight lines off (curved, per pixel) and straight with it on', () => {
  const T = readTheme(), s = Array.from({ length: 40 }, (_, i) => ({ at: i * 600, pos: i % 2 ? 90 : 10 }));
  const L = (device) => ({ theme: T, script: s, color: '#00f', ghosts: [], selIdx: [], loops: [], device });
  const view = { start: 3000, span: 6000 }, p = getProfile('handy');
  const a = recorder(); drawBase(a.ctx, 600, 120, view, L(null));
  const b = recorder(); drawBase(b.ctx, 600, 120, view, L((sc, x, y) => deviceSampler(sc, p, x, y, Infinity)));
  assert.ok(a.pts().length < 30, 'straight: one vertex per point ' + a.pts().length);
  assert.ok(b.pts().length > 400, 'curve: one vertex per pixel ' + b.pts().length);
  // the curve leaves the chord between two points: mid-span it is off the straight line
  const off = (pts, x0) => { const q = pts.filter(([x]) => x > x0 && x < x0 + 50); return Math.max(...q.map(([x, y], i) => i && Math.abs(y - (q[0][1] + ((q.at(-1)[1] - q[0][1]) * (x - q[0][0])) / (q.at(-1)[0] - q[0][0]))))); };
  assert.ok(off(b.pts(), 105) > 3, 'bends: ' + off(b.pts(), 105));
});
