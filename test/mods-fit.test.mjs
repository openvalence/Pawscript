// paw-r9nh (the fit and the timing of modifiers): the
// audit's numbers as assertions (dev/audit-mods.mjs prints them). Generated strokes, edges mid-stroke (not on turns).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValid, posAt } from '../src/lib/core/script.js';
import { applyFx, baseTurns, singleThrob, strength, envFlat, fxParams, ENV_PRESETS } from '../src/lib/fx.js';
import { finalScript, CEILING } from '../src/lib/finish.js';
import { frameStartOf } from '../src/lib/lane.js';

function tracked() {   // as fx.test: 0..20 s half-strokes ~500 ms, 20..40 s ~180 ms; bottoms ~5, tops ~90
  const out = []; let t = 0, top = false, k = 0;
  while (t <= 40000) { out.push({ at: Math.round(t), pos: top ? 88 + (k % 3) : 4 + (k % 2) }); t += t < 20000 ? 500 + (k % 4) * 10 : 180 + (k % 3) * 5; top = !top; k++; }
  return out;
}
const BASE = Object.freeze(tracked().map(Object.freeze));
const speed = (s, a, b) => { let m = 0; for (let i = 1; i < s.length; i++) if (s[i].at >= a && s[i - 1].at <= b) m = Math.max(m, (Math.abs(s[i].pos - s[i - 1].pos) * 1000) / (s[i].at - s[i - 1].at)); return m; };
const gap = (out, t) => Math.abs(posAt(out, t) - posAt(BASE, t));
const SLOW = [3250, 13250], FAST = [22090, 32000];
const FRAME = 1000 / 30;

// the edges' own ease, without the limiter (paw-xu4v: under a cap the limiter also slows FAST's own 470 pos/s strokes)
const FREE = { maxSpeed: 0 };
test('knotting cycles and Reshape ease in from the trace: no step at a mid-stroke edge (was 23 pos / +396 pos/s, 15 pos)', () => {
  for (const [t0, t1] of [SLOW, FAST]) {
    const k = applyFx(BASE, [{ id: 'k', kind: 'knotting', t0, t1 }], FREE);
    assert.ok(isValid(k));
    assert.ok(gap(k, t0) <= 1 && gap(k, t1) <= 1, `knot gaps ${gap(k, t0)} / ${gap(k, t1)}`);
    assert.ok(speed(k, t0 - 150, t0 + 150) - speed(BASE, t0 - 150, t0 + 150) <= 100, 'no jerk at the edge');
    const s = applyFx(BASE, [{ id: 's', kind: 'shape', t0, t1, params: { lo: 20, hi: 70 } }], FREE);
    assert.ok(isValid(s) && gap(s, t0) <= 1 && gap(s, t1) <= 1, `reshape gaps ${gap(s, t0)} / ${gap(s, t1)}`);
    // the turns stay the base's (time): every tracked turn well inside has a turn of the result on it
    const turns = baseTurns(s, t0, t1).map((x) => x.at);
    for (const x of baseTurns(BASE, t0 + 800, t1 - 800)) assert.ok(turns.includes(x.at), `turn ${x.at} kept`);
  }
  // inside, past the ease, the knot cycles are exactly what they were (levels on the tracked turns)
  const at = new Map(applyFx(BASE, [{ id: 'k', kind: 'knotting', t0: 4000, t1: 16000 }]).map((a) => [a.at, a.pos]));
  for (const x of baseTurns(BASE, 5000, 15000)) assert.equal(at.get(x.at), x.kind === 'top' ? 80 : 0);
});

test('insertion / pull-out start from the trace AT their edge (was its last turn: 29..80 pos off; Task 6.1: no idle effect)', () => {
  for (const [kind, params] of [['insertion', {}], ['pullout', {}]]) for (const [t0, t1] of [SLOW, FAST]) {
    const out = applyFx(BASE, [{ id: 'e', kind, t0, t1, params }], FREE);
    assert.ok(isValid(out));
    assert.ok(gap(out, t0) <= 1, `${kind} ${t0}: ${gap(out, t0)}`);
    assert.ok(out.some((a) => a.at === t0), `${kind}: its first point is on the edge`);
  }
  assert.equal(applyFx(BASE, [{ id: 'i', kind: 'idle', t0: FAST[0], t1: FAST[1] }]), BASE, 'an old idle effect is no kind: nothing applied');
});

// owner Dec 18: the editor's final is held to the realistic ceiling (lib/finish.js CEILING), never a device's or the env's cap
test('the final plays the modifiers under the realistic ceiling (a spurt swung at 435 pos/s plays in full, a 150 cap in the env or not)', () => {
  const doc = { axes: { stroke: [{ at: 0, pos: 50 }, { at: 40000, pos: 50 }] }, scenes: [], finish: null,
    fx: [{ id: 's', kind: 'spurt', t0: 25000, t1: 25000, params: { amount: 40 } }, { id: 't', kind: 'throbbing', t0: 5000, t1: 9000, params: { amount: 30 } }] };
  const fin = finalScript(doc, 'stroke', { maxSpeed: 150 });
  assert.ok(speed(fin, 0, 40000) <= CEILING.maxSpeed, String(speed(fin, 0, 40000)));
  assert.deepEqual(fin, finalScript(doc, 'stroke', {}), 'the env\'s cap is not read');
  // paw-nhxuq: the frame stays on the deep end (the flat trace's 50), the kicks go out of it
  const ring = fin.filter((a) => a.at >= 24900 && a.at <= 25600);
  assert.equal(fin.find((a) => a.at === 25000).pos, 50, 'on the deep end on its frame');
  assert.equal(Math.max(...ring.map((a) => a.pos)), 90, 'kicks, in full: 435 pos/s is under the ceiling');
});

test('a single throb keeps its dip on the frame under a cap (a big one used to vanish); throb dips and a knot pop land on frames with a grid', () => {
  const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }], s = singleThrob(2000, { amount: 30 });
  const out = applyFx(flat, [{ id: 'th', kind: 'throbbing', ...s }], { maxSpeed: 300 }), deep = Math.min(...out.map((a) => a.pos));
  assert.ok(deep < 100 && out.find((a) => a.pos === deep).at === 2000, 'the dip, smaller under the cap, still on its frame');
  const beats = applyFx(flat, [{ id: 'b', kind: 'throbbing', t0: 1000, t1: 9000 }], { grid: FRAME }).filter((a) => a.pos === 90).map((a) => a.at);
  assert.ok(beats.length >= 10 && beats.every((t) => frameStartOf(t, FRAME) === t), JSON.stringify(beats));
  const slow = [{ at: 0, pos: 90 }, { at: 1000, pos: 20 }, { at: 2000, pos: 85 }, { at: 3000, pos: 60 }, { at: 9000, pos: 55 }];
  const knot = applyFx(slow, [{ id: 'k', kind: 'knotting', t0: 3000, t1: 8000, params: { mode: 'single', popAt: 0.777 } }], { grid: FRAME });
  const pop = knot.find((a) => a.pos === 20).at;   // the knot depth (press 20): the pop starts there
  assert.equal(frameStartOf(pop, FRAME), pop);
});

test('tracked spurts land on the start of their frame, as a hand-placed one', async () => {
  const { resolveTracked } = await import('../src/features/timeline/mods-tracked.js');
  const t = [], v = [];   // as mods-tracked.test's pulses: a balls scale that contracts every 900 ms, sampled every 33 ms (off the 30 fps frames)
  for (let x = 0; x < 10000; x += 33) { const p = x % 900; t.push(x); v.push(1 - 0.2 * Math.exp(-(((p - 60) / 40) ** 2)) + 0.004 * Math.sin(x * 0.37)); }
  const r = resolveTracked([{ id: 'o', kind: 'orgasm', t0: 2000, t1: 6000, params: {} }], () => ({ channels: { sem_balls_scale: { t, v } } }), () => [], (x) => frameStartOf(x, FRAME));
  const sp = r.list.filter((e) => e.kind === 'spurt');
  assert.ok(sp.length >= 3 && sp.every((e) => frameStartOf(e.t0, FRAME) === e.t0 && e.t1 === e.t0), JSON.stringify(sp.map((e) => e.t0)));
});

test('strength: one envelope per modifier; flat is the modifier as before, a build starts on the trace and ends in full, follow breathes with the strokes', () => {
  const p = fxParams({ kind: 'orgasm' });
  assert.ok(envFlat(p) && strength(0.5, p) === 1);
  const b = { ...p, ...ENV_PRESETS.build };
  assert.deepEqual([strength(0, b), strength(0.4, b) > 0.3 && strength(0.4, b) < 0.7, strength(0.9, b)], [0, true, 1]);
  const sw = { ...p, ...ENV_PRESETS.swell };
  assert.deepEqual([strength(0, sw), strength(0.5, sw), strength(1, sw)], [0, 1, 0]);
  const e = { id: 'o', kind: 'orgasm', t0: 10000, t1: 30000 }, full = applyFx(BASE, [e]);
  assert.deepEqual(applyFx(BASE, [{ ...e, params: { ...ENV_PRESETS.flat } }]), full, 'flat = as before');
  const built = applyFx(BASE, [{ ...e, params: ENV_PRESETS.build }]);
  assert.ok(isValid(built));
  const dev = (s, a, b2) => Math.max(...BASE.filter((x) => x.at > a && x.at < b2).map((x) => Math.abs(posAt(s, x.at) - x.pos)));
  assert.ok(dev(built, 10000, 12000) < 0.5 * dev(full, 10000, 12000) || dev(full, 10000, 12000) < 2, 'little at the start');
  assert.ok(Math.abs(dev(built, 27000, 29000) - dev(full, 27000, 29000)) <= 1, 'in full at the end');
  // follow: a throb on strokes of two sizes is deeper where the strokes are bigger
  const mixed = []; for (let t = 0, k = 0; t <= 20000; t += 500, k++) mixed.push({ at: t, pos: t < 10000 ? (k % 2 ? 60 : 40) : (k % 2 ? 95 : 5) });
  const th = { id: 't', kind: 'throbbing', t0: 1000, t1: 19000, params: { follow: 1, amount: 20 } }, o = applyFx(mixed, [th]), plain = applyFx(mixed, [{ ...th, params: { amount: 20 } }]);
  const depth = (s, a, b2) => Math.max(...s.filter((x) => x.at > a && x.at < b2).map((x) => Math.abs(x.pos - posAt(mixed, x.at))));
  assert.ok(depth(o, 2000, 9000) < 0.5 * depth(plain, 2000, 9000), `small strokes: ${depth(o, 2000, 9000)} vs ${depth(plain, 2000, 9000)}`);
  assert.ok(depth(o, 11000, 18000) >= 0.9 * depth(plain, 11000, 18000), 'big strokes: full');
});

test('the row: edges land on turns, a big hit size, default spans per kind, keys land on turns, Ctrl+arrows nudge', async () => {
  const { turnSnaps, defaultSpan, onTurns, FX_EDGE_PX } = await import('../src/features/timeline/fx-edit.js');
  const { snapTime } = await import('../src/features/timeline/intervals.js');
  // a drag released 40 ms off a turn (inside the 7 px snap at 100 px/s) lands ON it; before it landed 40 ms off (frames only)
  const turn = baseTurns(BASE, 5000, 6000)[0].at, tol = 70;
  assert.equal(snapTime(turn + 40, turnSnaps(BASE, 0, 40000), tol, FRAME).t, turn);
  // an edge / a spurt takes the pointer 9 px away (it was 6 / 7; interact.js needs the app: the row's source passes it)
  const { readFileSync } = await import('node:fs');
  const lane = readFileSync(new URL('../src/features/timeline/FxLane.svelte', import.meta.url), 'utf8');
  assert.equal(FX_EDGE_PX, 9);
  assert.match(lane, /hitInterval\([^;]*FX_EDGE_PX\)/); assert.match(lane, /bd = FX_EDGE_PX/);
  // double-click: an insertion = the half-stroke around t (turn to turn); an orgasm = the shot; no cuts: edges on turns
  const ins = defaultSpan('knotting', 5100, { script: BASE, cuts: [], push: true }), T = baseTurns(BASE, 4000, 7000).map((x) => x.at);
  assert.ok(T.includes(ins.t0) && T.includes(ins.t1) && ins.t0 <= 5100 && ins.t1 > 5100, JSON.stringify(ins));
  assert.deepEqual(defaultSpan('orgasm', 5100, { script: BASE, cuts: [3000, 9000], dur: 40000 }), { t0: 3000, t1: 9000 });
  const free = defaultSpan('orgasm', 25000, { script: BASE, cuts: [], dur: 40000 }), FT = baseTurns(BASE, 0, 40000).map((x) => x.at);
  assert.ok(FT.includes(free.t0) && FT.includes(free.t1), JSON.stringify(free));
  assert.equal(defaultSpan('spurt', 100, {}), null);
  assert.deepEqual(onTurns({ t0: 100, t1: 900 }, [], 400), { t0: 100, t1: 900 }, 'no turns: as it was');
  // paw-x11iy: a new Knotting is knot cycles whatever its span or the strokes under it, and a drag never gives it a mode
  const { makeMod } = await import('../src/features/timeline/mods.js');
  const { dragFx } = await import('../src/features/timeline/fx-edit.js');
  const { knotMode } = await import('../src/lib/fx.js');
  for (const [t0, t1] of [[22000, 29800], [3600, 4500], [3000, 30000]]) assert.deepEqual(makeMod('k', 'knotting', t0, t1).params, {}, `${t1 - t0} ms: cycles`);
  const one = [makeMod('k', 'knotting', 3600, 4500)];
  for (const [part, t] of [['t1', 12000], ['t0', 0]]) assert.equal(knotMode(dragFx(one, 'k', part, { t })[0].params), 'cycles', `${part} drag: still cycles`);
  // the nudge goes through the key map (commands-fx imports vite-only modules: read its source)
  const src = readFileSync(new URL('../src/features/timeline/commands-fx.js', import.meta.url), 'utf8');
  assert.match(src, /id: `timeline\.fx\.nudge\$\{d\}`.*keys: \[`Ctrl\+Arrow\$\{d\}`\]/);
});

// UI audit 2 batch B: FxEditor's Fit moved into timeline.fx.fit (commands-fx.js fitFx); it dispatches per kind as Fit did
test('timeline.fx.fit: each kind its own fit, one undo step; nothing to fit: no step', async () => {
  const { createServer } = await import('vite');
  const root = (await import('node:url')).fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const MA = await server.ssrLoadModule('/dev/mock-app.js'), CF = await server.ssrLoadModule('/src/features/timeline/commands-fx.js'), ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
    // a tracker run over 0..40 s: its samples the strokes, its balls contracting every 700 ms
    const t = [], v = [], bt = [], bv = [];
    for (const a of BASE) { t.push(a.at); v.push(a.pos); }
    for (let x = 0; x < 40000; x += 33) { const p = x % 700; bt.push(x); bv.push(1 - 0.2 * Math.exp(-(((p - 60) / 40) ** 2))); }
    const run = { id: 'g1', samples: { t, v }, channels: { sem_balls_scale: { t: bt, v: bv } } };
    const fx = [{ id: 'th', kind: 'throbbing', t0: 2000, t1: 12000, params: { beat: 'even' } }, { id: 'sh', kind: 'shape', t0: 3250, t1: 13250 },
      { id: 'kn', kind: 'knotting', t0: 2000, t1: 12000 }];
    const app = MA.createMockApp({ doc: { axes: { stroke: [...BASE] }, fx, ghosts: [{ id: 'g1', axis: 'stroke', source: { kind: 'tracker' }, script: [...BASE] }] }, commands: CF.default, keys: false });
    app.toast = () => {};
    app.tracking = { runs: [run], run: (id) => (id === 'g1' ? run : null) };
    ST.bindApp(app);
    const want = { th: CF.fitThrob(app, 2000, 12000), sh: CF.fitShape(app, 3250, 13250) };
    assert.ok(want.th?.period > 600 && want.sh, JSON.stringify(want));
    for (const id of ['th', 'sh']) {
      const n = app.history.entries.length;
      app.commands.run('timeline.fx.fit', { id });
      assert.equal(app.history.entries.length, n + 1, id);
      const p = app.doc.fx.find((e) => e.id === id).params;
      for (const [k, x] of Object.entries(want[id])) assert.equal(p[k], x, `${id}.${k}`);
    }
    assert.match(app.history.undoLabel, /^Reshape: fit from motion$/);
    const n = app.history.entries.length;
    assert.equal(CF.fitFx(app, { id: 'kn' }), false, 'a Knotting (cycles) has no fit');
    assert.equal(app.history.entries.length, n);
  } finally { await server.close(); }
});
