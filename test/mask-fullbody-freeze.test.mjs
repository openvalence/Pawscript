// The Full body mask flow (mask-templates.js: 24 parts, a SAM node with Passes 2 each) in the painter's mask chain view, on a
// taggerine-sized heat (64 x 48) and the 320-wide mask grid, with a fake sidecar on a virtual clock. Replays MaskPanel's effects
// (sources, evaluate, every card's status) after each event. Work is counted in node evaluations between two yields to the event
// loop, never in wall time. Synthetic data only. PAW_SPEED=1 prints wall-time measurements too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MT, MC, SS, G;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MT = await server.ssrLoadModule('/src/features/labeling/masktests.svelte.js');
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
  SS = await server.ssrLoadModule('/src/features/labeling/masksam.svelte.js');
  G = await server.ssrLoadModule('/src/features/tracking/groups.js');
});
after(() => server?.close());

const HW = 64, HH = 48, EMBED_MS = 300, DECODE_MS = 30;
function vclock() {
  const q = [];
  let now = 0, seq = 0;
  const at = (ms, fn) => { const id = ++seq; q.push({ t: now + Math.max(0, ms || 0), id, fn }); return id; };
  const settle = () => new Promise((r) => setImmediate(r));
  return {
    get now() { return now; },
    wait: (fn, ms) => at(ms, fn), clear: (id) => { const i = q.findIndex((e) => e.id === id); if (i >= 0) q.splice(i, 1); },
    tick: () => new Promise((r) => at(0, r)), sleep: (ms) => new Promise((r) => at(ms, r)),
    /** Fires events in time order (promises settled after each) until none is left or until() says stop. */
    async run(after, until = () => false) {
      await settle(); after();
      while (q.length && !until()) {
        q.sort((a, b) => a.t - b.t || a.id - b.id);
        const e = q.shift();
        now = e.t; e.fn();
        await settle(); after();
      }
    },
  };
}
/** Every part a soft cone of its own, spread over the picture; k shifts them per picture. */
function heatOf(parts, k = 0) {
  const out = {};
  parts.forEach((p, i) => {
    const cx = 6 + ((i * 11 + k * 3) % (HW - 12)), cy = 6 + ((i * 7 + k) % (HH - 12)), r = 4 + (i % 4), map = new Array(HW * HH).fill(0);
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) map[y * HW + x] = Math.round(255 * (1 - d / r)); }
    out[p] = { w: HW, h: HH, map, score: 0.9 };
  });
  return { source: 'taggerine', parts: out, tags: {} };
}
/** The fake sidecar: one request at a time, an embedding miss EMBED_MS, a decode DECODE_MS; three discs around the prompt. */
function sidecar(clock) {
  const lru = [], s = { sent: 0 };
  s.job = async (req) => {
    const k = lru.indexOf(req.image), ms = (k >= 0 ? 0 : EMBED_MS) + DECODE_MS;
    s.sent++;
    if (k >= 0) lru.splice(k, 1); lru.push(req.image);
    await clock.sleep(ms);
    const w = req.mask_w, h = Math.round((w * HH) / HW), pts = req.pos || [], [x0, y0, x1, y1] = req.box || [0, 0, 0, 0];
    const cx = (req.box ? (x0 + x1) / 2 : pts[0][0]) * w, cy = (req.box ? (y0 + y1) / 2 : pts[0][1]) * h;
    const disc = (rr) => { const a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = Math.hypot((i % w) - cx, Math.floor(i / w) - cy) <= rr ? 1 : 0; return G.encodeMask({ w, h, a }); };
    return { result: { masks: [12, 20, 30].map((r, i) => ({ mask: disc(r), score: 0.8 + i * 0.05, area: r / 100 })) } };
  };
  return s;
}
const fullBody = () => MC.TEMPLATES.find((t) => t.name === 'Full body').parts;
/** A stored Full body flow as the settings hold it (made by New flow, then saved). */
function storedFlow() {
  const s = {}, c = new MC.MaskChains({ settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } } });
  c.newTemplate('Full body');
  return s[MC.MASK_KEY];
}

/** The view on picture p0 with the Full body flow (created, or stored and loaded); slice budget 0: a yield after every node. */
function rig({ part = 'penis', stored = null, create = false, sheet = [], sliceMs = 0 } = {}) {
  const clock = vclock(), side = sidecar(clock), parts = fullBody();
  const s = { 'labeling.maskTests': { keys: sheet }, 'labeling.maskCompare': { ids: [] }, ...(stored ? { [MC.MASK_KEY]: stored } : {}) };
  const real = { settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } }, toast: () => {} };
  const keys = ['p0', ...sheet];
  const ws = { real, maskOn: true, maskScratch: false, maskLayout: 'sheet', images: keys.map((key) => ({ key, name: key, path: key.toUpperCase() + '.png' })),
    readLabel: async () => null, picturePixels: async () => null, scratchFrame: async () => null, show() {}, testHeat: async (im) => heatOf(parts, keys.indexOf(im.key)) };
  ws.current = ws.images[0];
  const ctl = (ws.masks = new MC.MaskChains(real));
  ctl.sam = new SS.SamService(side.job, clock);
  ws.maskTests = new MT.MaskTests(ws, clock);
  ctl.sam.rank = (id) => MT.priorityOf(ws, id);
  ctl.sliceMs = sliceMs;
  if (create) ctl.newTemplate('Full body');
  // work since the last yield to the event loop: node evaluations (a cache hit runs none); a yield is a pause or a clock event
  const m = { evals: 0, run: 0, worst: 0, samSlots: [], cardEvals: 0, wall: [], t: performance.now() };
  const yielded = () => { m.worst = Math.max(m.worst, m.run); m.run = 0; m.wall.push(performance.now() - m.t); m.t = performance.now(); };
  const pause = clock.tick, tick = ws.maskTests.tick;
  ctl.pause = () => { yielded(); return pause(); };
  ws.maskTests.tick = () => { yielded(); return tick(); };
  const reg = ctl.registry, get = reg.get.bind(reg), wrapped = new Map();
  reg.get = (t) => {
    const d = get(t);
    if (!d) return d;
    if (!wrapped.has(t)) wrapped.set(t, { ...d, eval: (ins, p, ctx) => { m.evals++; m.run++; if (t === 'map.sam') m.samSlots.push(p.slot); return d.eval(ins, p, ctx); } });
    return wrapped.get(t);
  };
  // the panel's memo for the picture on screen
  const resolverFor = ctl.resolverFor.bind(ctl);
  ctl.resolverFor = (args, memo) => { if (args.picture?.id === 'p0' && memo) m.memo = memo; return resolverFor(args, memo); };
  const heat0 = heatOf(parts, 0), size = G.maskSize(HW / HH);
  ctl.setPart(part);
  const panel = () => {
    ctl.setSources({ heat: heat0, size, painted: [], parts: Object.keys(heat0.parts), picture: { id: 'p0', image: 'P0.png' }, pixels: null });
    const run = ctl.evaluate();
    const e0 = m.evals;
    for (const n of ctl.graph.nodes) { ctl.statusOf(n.id); ctl.valueOf(n.id); }
    m.cardEvals += m.evals - e0;
    return run;
  };
  let ver = ctl.sam.version, graph = ctl.graph;
  const effects = () => {
    yielded();
    if (ctl.graph !== graph) { graph = ctl.graph; ws.maskTests.refresh(); panel(); }
    if (ctl.sam.version !== ver) { ver = ctl.sam.version; if (ver) ws.maskTests.refresh(0); panel(); }
  };
  return { clock, side, ws, ctl, m, panel, effects, parts };
}
/** The first evaluation, the clock run until it is done (no SAM answer lands before: the slices' ticks come first). */
async function firstRun(R) { let done = false; R.panel().then(() => { done = true; }); await R.clock.run(R.effects, () => done); assert.ok(done); }
const slotPart = (g) => Object.fromEntries(g.nodes.filter((n) => n.type === 'map.sam').map((n) => [n.params.slot, g.priority.indexOf(g.parts[(n.params.slot - 1000) / 2])]));

test('Full body, created: the first evaluation never runs more than one node between yields; the cards evaluate nothing', { timeout: 300000 }, async () => {
  const R = rig({ create: true });
  await firstRun(R);
  assert.equal(R.m.worst, 1, 'one node per slice');
  assert.equal(R.m.cardEvals, 0, "a card's footer reads the last results, never evaluates");
  for (const p of R.parts) assert.ok(R.m.memo.get(p)?.r?.out, `${p} computed`);
  if (process.env.PAW_SPEED) console.log('first evaluation', JSON.stringify({ evals: R.m.evals, slices: R.m.wall.length, worstSliceMs: Math.round(Math.max(...R.m.wall)) }));
});

test('Full body, stored: opening the view on a later part evaluates no part after it (but its section) before its own result shows; every part after', { timeout: 300000 }, async () => {
  const R = rig({ part: 'head', stored: storedFlow() });
  const g = R.ctl.graph, at = slotPart(g), shown = g.priority.indexOf('head');
  assert.ok(R.ctl.flowOf('head') && shown > 0, 'the stored flow loaded');
  let samBefore = null, result = null;
  Object.defineProperty(R.ctl, 'result', { configurable: true, get: () => result, set: (v) => { result = v; samBefore ??= [...R.m.samSlots]; } });
  await firstRun(R);
  assert.ok(samBefore.length >= 1);
  const sec = g.priority.indexOf(G.INNER.head);   // the shown part's result carries its section
  assert.ok(sec > shown && samBefore.every((s) => at[s] <= shown || at[s] === sec), 'no SAM node of a part after the shown one (but its section) ran before it');
  assert.ok(Object.values(at).some((i) => i > sec), 'parts after it exist');
  assert.equal(R.m.worst, 1);
  for (const p of R.parts) assert.ok(R.m.memo.get(p)?.r?.out, `${p} computed after the shown part`);
});

test('Full body: a SAM answer reruns only its part (from its SAM node on) and the parts its claim feeds; the parts before stay', { timeout: 300000 }, async () => {
  const R = rig({ create: true });
  const g = R.ctl.graph, at = slotPart(g), type = new Map(g.nodes.map((n) => [n.id, n.type]));
  const samDown = new Set(['map.sam', 'map.check', 'map.smooth_edge', 'map.mask']);
  const lines = () => Object.fromEntries(Object.keys(at).map((s) => [s, R.ctl.sam.view({ id: 'p0', image: 'P0.png' })?.line(+s)]));
  const rs = () => R.parts.map((p) => R.m.memo?.get(p)?.r);
  await firstRun(R);
  let prevLines = lines(), prevR = rs(), answered = null, checked = 0;
  const check = () => {
    if (answered == null) return;
    const now = rs(), first = Math.min(...answered);
    now.forEach((r, i) => {
      if (r === prevR[i]) return;
      assert.ok(i >= first, `part ${R.parts[i]} (#${i}) reran after an answer for #${first}`);
      if (i === first && prevR[i]) for (const [id, st] of r.result.stats) if (!st.hit) assert.ok(samDown.has(type.get(id)), `${type.get(id)} of the answered part ran again`);
    });
    checked++;
  };
  await R.clock.run(() => {
    R.effects();
    const l = lines(), got = Object.keys(l).filter((s) => l[s] !== prevLines[s]).map((s) => at[s]);
    if (got.length) { check(); prevR = rs(); answered = got; prevLines = l; }
  }, () => checked >= 6);
  check();
  assert.ok(checked >= 6, 'answers landed');
  assert.equal(R.m.worst, 1);
});

test('Full body measured: wall time per slice, the panel alone and with a 10-picture sheet', { timeout: 600000 }, async () => {
  if (!process.env.PAW_SPEED) return;
  for (const [name, sheet] of [['panel', []], ['sheet 10', Array.from({ length: 10 }, (_, i) => 't' + i)]]) {
    const R = rig({ sheet, sliceMs: 8, create: true });
    const t0 = performance.now();
    R.panel();
    await R.ws.maskTests.fetch();
    let answers = 0, ver = 0;
    await R.clock.run(() => { R.effects(); if (R.ctl.sam.version !== ver) { ver = R.ctl.sam.version; answers++; } }, () => answers >= 40);
    const w = R.m.wall.slice(1).sort((a, b) => b - a);
    console.log(name, JSON.stringify({ wallMs: Math.round(performance.now() - t0), slices: w.length, worstMs: Math.round(w[0]), p99Ms: Math.round(w[Math.floor(w.length / 100)]), over50: w.filter((x) => x > 50).length, evals: R.m.evals, sam: R.side.sent, answers }));
  }
});
