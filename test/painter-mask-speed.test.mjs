// The mask chain sheet and compare row under SAM (masktests.svelte.js, masksam.svelte.js): 5 compare pictures and 10 hidden test
// pictures, a Seed and grow chain (one SAM node, Passes 2, Correct 1), one knob edit, on a virtual clock with a fake sidecar (a fixed
// decode time per request, an embedding LRU like segment.py's). The effects of watchSheet and MaskPanel are replayed after each event.
// Synthetic data only. PAW_SPEED=1 prints the measurements.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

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

const EMBED_MS = 300, DECODE_MS = 30;
/** Virtual time: timers and the fake sidecar's delays; run() fires events in time order, settling promises after each. */
function vclock() {
  const q = [];
  let now = 0, seq = 0;
  const at = (ms, fn) => { const id = ++seq; q.push({ t: now + Math.max(0, ms || 0), id, fn }); return id; };
  const settle = () => new Promise((r) => setImmediate(r));
  return {
    get now() { return now; },
    wait: (fn, ms) => at(ms, fn), clear: (id) => { const i = q.findIndex((e) => e.id === id); if (i >= 0) q.splice(i, 1); },
    tick: () => new Promise((r) => at(0, r)), sleep: (ms) => new Promise((r) => at(ms, r)),
    async run(after) {
      await settle(); after();
      while (q.length) {
        q.sort((a, b) => a.t - b.t || a.id - b.id);
        const e = q.shift();
        now = e.t; e.fn();
        await settle(); after();
      }
    },
  };
}
const cone = (cx, cy) => { const map = new Array(16 * 9).fill(0); for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - cx, y - cy); if (d < 3.5) map[y * 16 + x] = Math.round(255 * (1 - d / 3.5)); } return map; };
/** The fake sidecar: one request at a time (the service sends one at a time), discs at the prompt short of it (Correct retries
 *  them), negatives pull them in; an embedding miss costs EMBED_MS, a decode DECODE_MS. */
function sidecar(clock, cacheMax) {
  const lru = [], s = { sent: [], hits: 0, misses: 0 };
  s.job = async (req) => {
    const k = lru.indexOf(req.image), hit = k >= 0, ms = (hit ? 0 : EMBED_MS) + DECODE_MS;
    s.sent.push({ ...req, at: clock.now, ms });
    if (hit) lru.splice(k, 1); lru.push(req.image); while (lru.length > cacheMax) lru.shift();
    if (hit) s.hits++; else s.misses++;
    await clock.sleep(ms);
    const w = req.mask_w, h = Math.round(w * 9 / 16), [x0, y0, x1, y1] = req.box || [0, 0, 0, 0];
    const pts = req.pos || [], cx = (req.box ? (x0 + x1) / 2 : pts[0][0]) * w, cy = (req.box ? (y0 + y1) / 2 : pts[0][1]) * h;
    let r = Math.max(((x1 - x0) * w) / 2, ((y1 - y0) * h) / 2, 4) * 1.6;
    for (const [nx, ny] of req.neg || []) r = Math.min(r, Math.hypot(nx * w - cx, ny * h - cy) - 1);
    const disc = (rr) => { const a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = Math.hypot((i % w) - cx, Math.floor(i / w) - cy) <= rr ? 1 : 0; return G.encodeMask({ w, h, a }); };
    return { result: { masks: [0.3, 0.45].map((f) => ({ mask: disc(Math.max(1, r * f)), score: 0.9, area: 0.1 * f })) } };
  };
  return s;
}
const COMPARE = ['c0', 'c1', 'c2', 'c3', 'c4'], SHEET = Array.from({ length: 10 }, (_, i) => 't' + i);
/** The workspace, a Seed and grow torso chain on the SAM line, the sheet; replays the effects after each event. */
function rig({ cacheMax = 48, layout = 'compare' } = {}) {
  const clock = vclock(), side = sidecar(clock, cacheMax), s = { 'labeling.maskTests': { keys: SHEET }, 'labeling.maskCompare': { ids: COMPARE } };
  const real = { settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } }, toast: () => {} };
  const keys = [...COMPARE, ...SHEET];
  const ws = { real, maskOn: true, maskScratch: false, maskLayout: layout, images: keys.map((key) => ({ key, name: key, path: key.toUpperCase() + '.png' })),
    readLabel: async () => null, picturePixels: async () => null, scratchFrame: async () => null, show() {},
    testHeat: async (im) => { const i = keys.indexOf(im.key); return { parts: { torso: { w: 16, h: 9, map: cone(3 + (i % 10), 3 + (i % 3)), score: 1 } }, tags: {} }; } };
  ws.current = ws.images[0];
  const ctl = (ws.masks = new MC.MaskChains(real));
  ctl.setPart('torso');
  ctl.newFlow('solo', ['torso'], { seed: true });
  ctl.sam = new SS.SamService(side.job, clock);
  ctl.pause = clock.tick;
  ws.maskTests = new MT.MaskTests(ws, clock);
  ctl.sam.rank = (id) => MT.priorityOf(ws, id);
  const T = ws.maskTests, m = { evals: 0, by: {}, sets: 0, blanks: 0, hist: [] };
  // node evaluations (cache hits do not run a node's eval), by the picture being resolved
  const reg = ctl.registry, get = reg.get.bind(reg), wrapped = new Map(), resolverFor = ctl.resolverFor.bind(ctl);
  let on = '';
  reg.get = (t) => { const d = get(t); if (!d) return d; if (!wrapped.has(t)) wrapped.set(t, { ...d, eval: (...a) => { m.evals++; m.by[on] = (m.by[on] || 0) + 1; return d.eval(...a); } }); return wrapped.get(t); };
  ctl.resolverFor = (args, memo) => {
    const r = resolverFor(args, memo), at = (f) => (...a) => { const was = on; on = args.picture?.id; try { return f(...a); } finally { on = was; } };
    const steps = (f) => function* (...a) { const it = f(...a); for (;;) { const was = on; on = args.picture?.id; let x; try { x = it.next(); } finally { on = was; } if (x.done) return x.value; yield; } };
    return Object.assign(at(r), { nested: at(r.nested), steps: steps(r.steps), nestedSteps: steps(r.nestedSteps) });
  };
  let tiles = T.tiles;
  Object.defineProperty(T, 'tiles', { configurable: true, get: () => tiles, set: (v) => {
    m.sets++;
    for (const [id, t] of tiles) if (!v.has(id) && T.ids.includes(id) && (t.mask || t.failed)) m.blanks++;
    for (const id of COMPARE) if (v.get(id) !== tiles.get(id)) m.hist.push([clock.now, id, hashOf(v.get(id)?.mask)]);
    tiles = v;
  } });
  // the on-screen picture (MaskPanel): its sources follow the SAM version, then it evaluates
  let heat0 = null;
  const size = G.maskSize(16 / 9), painted = [], parts = ['torso'];
  const panel = () => { if (!heat0) return; ctl.setSources({ heat: heat0, size, painted, parts, picture: { id: ws.current.key, image: ws.current.path }, pixels: null }); ctl.evaluate(); };
  let ver = ctl.sam.version, graph = ctl.graph;
  const effects = () => {
    if (ctl.graph !== graph) { graph = ctl.graph; T.refresh(); panel(); }
    if (ctl.sam.version !== ver) { ver = ctl.sam.version; if (ver) T.refresh(0); panel(); }
  };
  return { clock, side, ws, ctl, T, m, effects,
    async start() { heat0 = await ws.testHeat(ws.current); panel(); await T.fetch(); await clock.run(effects); },
    edit(level) { const id = ctl.graph.nodes.find((n) => n.type === 'map.hotspot').id; ctl.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, level } } : n)) })); },
    reset() { Object.assign(m, { evals: 0, by: {}, sets: 0, blanks: 0, hist: [] }); side.sent.length = 0; side.hits = side.misses = 0; } };
}
function hashOf(mask) { if (!mask) return 'none'; let h = 0; for (let i = 0; i < mask.v.length; i++) if (mask.v[i] >= 0.5) h = (h * 31 + i) % 1000000007; return h; }
/** When each compare picture showed its final mask for good (ms after t0; start: the hashes at t0). */
function finalAt(m, T, t0, start) {
  return COMPARE.map((id) => {
    const want = hashOf(T.tiles.get(id)?.mask);
    let at = start[id] === want ? t0 : null;
    for (const [t, k, h] of m.hist) if (k === id) at = h !== want ? null : at ?? t;
    return at - t0;
  });
}

async function measure(opts) {
  const R = rig(opts);
  await R.start();
  R.reset();
  const t0 = R.clock.now, start = Object.fromEntries(COMPARE.map((id) => [id, hashOf(R.T.tiles.get(id)?.mask)]));
  R.edit(0.4); R.effects();
  await R.clock.run(R.effects);
  const fin = finalAt(R.m, R.T, t0, start);
  return { sam: R.side.sent.length, evals: R.m.evals, compareFinalMs: Math.max(...fin), allQuietMs: R.clock.now - t0, blanks: R.m.blanks, embedHit: R.side.hits / Math.max(1, R.side.hits + R.side.misses), R, t0 };
}

test('one knob edit over 5 compare and 10 hidden pictures: no blank tile, every picture computed, the compare row first', async () => {
  const r = await measure();
  if (process.env.PAW_SPEED) {
    console.log('cache 48', JSON.stringify({ ...r, R: undefined, t0: undefined }));
    const r4 = await measure({ cacheMax: 4 });
    console.log('cache 4', JSON.stringify({ ...r4, R: undefined, t0: undefined }));
  }
  const { T, side, m } = r.R;
  assert.equal(r.blanks, 0, 'a tile keeps its last result until the new one is ready');
  for (const id of [...COMPARE, ...SHEET]) assert.ok(T.tiles.get(id)?.mask, `${id} computed`);
  const order = side.sent.map((q) => q.image[0]);
  assert.ok(order.lastIndexOf('C') < order.indexOf('T'), 'every compare request (all its passes) goes before the first hidden one');
  assert.equal(side.sent[0].image, 'C0.png', 'the picture on screen first');
  // follow-up prompts skip the quiet period: the first request waits for the edit's quiet, each later one leaves when the last is answered
  assert.equal(side.sent[0].at - r.t0, SS.SAM_DEBOUNCE_MS);
  side.sent.slice(1).forEach((q, i) => assert.equal(q.at, side.sent[i].at + side.sent[i].ms, `request ${i + 1} left at once`));
  // an answer re-evaluates only its own picture: the edit's run (the chain's 6 nodes at most) and 3 nodes (SAM, Smooth edge, Mask)
  // per answer of that picture, each run with its section's Heat (no layer: never cached); the picture on screen runs twice (the
  // panel and the sheet each read their own heat)
  const asked = {};
  for (const q of side.sent) asked[q.image[0].toLowerCase() + q.image.slice(1, -4)] = (asked[q.image[0].toLowerCase() + q.image.slice(1, -4)] || 0) + 1;
  for (const id of [...COMPARE, ...SHEET]) assert.ok((m.by[id] || 0) <= (id === 'c0' ? 2 : 1) * (7 + 4 * (asked[id] || 0)), `${id}: ${m.by[id]} evaluations for ${asked[id]} answers`);
});
