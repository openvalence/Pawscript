// The mask chains in a worker (src/features/labeling/chainworker.js), its two sides joined by a real MessageChannel (structured
// clones and transfers, as between a window and its worker): the same masks as inline, bit for bit; an unchanged map is the same
// object; a newer edit ends an older run; a worker that dies loses nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MC, SS, CW, G;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
  SS = await server.ssrLoadModule('/src/features/labeling/masksam.svelte.js');
  CW = await server.ssrLoadModule('/src/features/labeling/chainworker.js');
  G = await server.ssrLoadModule('/src/features/tracking/groups.js');
});
after(() => server?.close());

const HW = 64, HH = 36, parts = () => MC.TEMPLATES.find((t) => t.name === 'Full body').parts;
function heatOf(names) {
  const P = {};
  names.forEach((p, i) => {
    const cx = 6 + ((i * 11) % (HW - 12)), cy = 6 + ((i * 7) % (HH - 12)), r = 4 + (i % 4), map = new Array(HW * HH).fill(0);
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) map[y * HW + x] = Math.round(255 * (1 - d / r)); }
    P[p] = { w: HW, h: HH, map, score: 0.9 };
  });
  return { source: 'taggerine', parts: P, tags: {} };
}
/** The sidecar's answer to a segment request: three discs around the prompt. */
const answer = async (req) => {
  const w = req.mask_w, h = Math.round((w * HH) / HW), [x0, y0, x1, y1] = req.box || [0, 0, 0, 0], cx = (req.box ? (x0 + x1) / 2 : req.pos[0][0]) * w, cy = (req.box ? (y0 + y1) / 2 : req.pos[0][1]) * h;
  return { result: { masks: [12, 20, 30].map((r, i) => { const a = new Float32Array(w * h); for (let k = 0; k < a.length; k++) a[k] = Math.hypot((k % w) - cx, Math.floor(k / w) - cy) <= r ? 1 : 0; return { mask: G.encodeMask({ w, h, a }), score: 0.8 + i * 0.05, area: r / 100 }; }) } };
};
/** A Worker over a MessageChannel; w.log: the messages it got. */
function fakeWorker() {
  const c = new MessageChannel(), w = { log: [], sent: [], postMessage: (m, t) => c.port1.postMessage(m, t), terminate: () => { c.port1.close(); c.port2.close(); } };
  const serve = CW.serveChains((m, t) => { w.sent.push(m); c.port2.postMessage(m, t); });
  c.port2.onmessage = ({ data }) => { w.log.push(data); serve(data); };
  c.port1.onmessage = (e) => w.onmessage?.(e);
  return w;
}
/** A controller on one picture; worker: its chains run across the channel. */
function rig(worker) {
  const s = {}, ctl = new MC.MaskChains({ settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = v; } } }), made = [];
  if (worker) ctl.runner = CW.createRunner(ctl, () => { const w = fakeWorker(); made.push(w); return w; });
  ctl.sam = new SS.SamService(answer);
  const names = parts(), heat = heatOf(names), size = G.maskSize(HW / HH), painted = [], picture = { id: 'p0', image: 'P0.png' };
  const sources = () => ctl.setSources({ heat, size, painted, parts: names, picture, pixels: null });
  /** Evaluated until no SAM answer is out. */
  const settle = async () => {
    for (let v = -1; v !== ctl.sam.version || ctl.sam.pending || ctl.sam.waiting.length;) { v = ctl.sam.version; sources(); await ctl.evaluate(); await new Promise((r) => setTimeout(r, 20)); }
  };
  return { ctl, made, sources, settle, close: () => ctl.runner.close() };
}
const param = (type, key, v) => (g) => { const id = g.nodes.find((n) => n.type === type).id; return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, [key]: v } } : n)) }; };

/** Everything the window shows of an evaluation, in plain values. */
const shown = (ctl) => ({ out: ctl.finalOut, values: [...ctl.result.values], status: [...ctl.result.status.keys()], check: ctl.check, footers: ctl.graph.nodes.map((n) => ctl.statusOf(n.id).summary), claimed: ctl.priority.map((p) => ctl.claimedBy(p)) });

test('the same masks as inline, bit for bit: one part, then Full body with its SAM answers, then after an edit', { timeout: 300000 }, async () => {
  const A = rig(false), B = rig(true);
  try {
    for (const R of [A, B]) { R.ctl.setPart('torso'); await R.settle(); }
    assert.equal(B.made.length, 1, 'the worker ran');
    assert.ok(A.ctl.finalOut.mask.v.some((x) => x > 0));
    // the default chains get node ids of their own: compared by the mask here, node by node on the shared flow below
    assert.deepEqual(B.ctl.finalOut.mask, A.ctl.finalOut.mask);
    A.ctl.newTemplate('Full body');
    B.ctl.stored = A.ctl.stored;
    for (const R of [A, B]) { R.ctl.setPart(A.ctl.priority[2]); await R.settle(); }
    assert.ok(A.ctl.result.values.size >= 10 && A.ctl.result.values.size === B.ctl.result.values.size);
    assert.deepEqual(shown(B.ctl), shown(A.ctl));
    A.ctl.mutate('edit', param('map.hotspot', 'level', 0.4)); B.ctl.stored = A.ctl.stored;
    for (const R of [A, B]) await R.settle();
    assert.deepEqual(shown(B.ctl), shown(A.ctl));
    const args = { heat: heatOf(parts()), size: G.maskSize(HW / HH), painted: [] };
    assert.deepEqual(await B.ctl.propose({ groups: [] }, args), await A.ctl.propose({ groups: [] }, args), 'Suggest');
  } finally { B.close(); }
});

test('evaluated again with nothing changed: the same objects, no map sent twice', { timeout: 120000 }, async () => {
  const B = rig(true);
  try {
    B.ctl.setPart('torso'); await B.settle();
    const r = B.ctl.result, n = B.made[0].sent.length;
    B.sources(); await B.ctl.evaluate();
    assert.equal(B.ctl.result, r);
    assert.ok(!JSON.stringify(B.made[0].sent.slice(n)).includes('$new'));
  } finally { B.close(); }
});

test('a newer edit ends the older run: its result never shows, and the worker stops it before its last node', { timeout: 120000 }, async () => {
  const B = rig(true), seen = [];
  try {
    B.ctl.newTemplate('Full body'); B.ctl.setPart(B.ctl.priority.at(-1));   // the last part: every part before it runs first
    let result = null;
    Object.defineProperty(B.ctl, 'result', { configurable: true, get: () => result, set: (v) => { result = v; seen.push(v); } });
    B.sources();
    const old = B.ctl.evaluate();
    await new Promise((r) => setTimeout(r, 5));
    B.ctl.mutate('edit', param('map.hotspot', 'level', 0.4)); B.sources();
    await Promise.all([old, B.ctl.evaluate()]);
    assert.equal(seen.length, 1, 'only the newer result');
    const w = B.made[0], first = w.log.find((m) => m.run).run;
    assert.equal(w.sent.find((m) => m.done === first)?.stopped, true, 'the older run ended early');
  } finally { B.close(); }
});

test('a value dragged on a short chain: the results on the way show too, the last one last', { timeout: 120000 }, async () => {
  const A = rig(false), B = rig(true), seen = [];
  try {
    B.ctl.setPart('torso'); await B.settle();
    let result = B.ctl.result;
    Object.defineProperty(B.ctl, 'result', { configurable: true, get: () => result, set: (v) => { result = v; seen.push(v); } });
    const runs = [];
    for (const v of [0.2, 0.3, 0.4, 0.5]) { B.ctl.mutate('drag', param('map.threshold', 'level', v)); B.sources(); runs.push(B.ctl.evaluate()); }
    await Promise.all(runs);
    assert.ok(seen.length >= 2, `${seen.length} shown`);
    A.ctl.stored = B.ctl.stored; A.ctl.setPart('torso'); await A.settle();
    assert.deepEqual(B.ctl.finalOut, A.ctl.finalOut);
  } finally { B.close(); }
});

test('a worker that dies: what was asked runs inline', { timeout: 120000 }, async () => {
  const B = rig(true);
  B.ctl.setPart('torso'); B.sources();
  const p = B.ctl.evaluate();
  B.made[0].onerror({ message: 'gone' });
  await p;
  assert.ok(B.ctl.finalOut.mask.v.some((x) => x > 0));
  assert.equal(B.ctl.sam.remote, null);
});

test('the view closes while Suggest runs: its chains still answer (inline), the view\'s own runs just end', { timeout: 120000 }, async () => {
  const A = rig(false), B = rig(true), args = { heat: heatOf(parts()), size: G.maskSize(HW / HH), painted: [] };
  A.ctl.setPart('torso'); A.ctl.mutate('edit', param('map.threshold', 'level', 0.4)); B.ctl.stored = A.ctl.stored;
  const want = await A.ctl.propose({ groups: [] }, args);
  assert.ok(want.groups.length, 'the chain proposes something');
  B.ctl.setPart('torso'); B.sources();
  const view = B.ctl.evaluate(), got = B.ctl.propose({ groups: [] }, args);
  B.close();
  await view;
  assert.deepEqual(await got, want);
  B.close();
});
