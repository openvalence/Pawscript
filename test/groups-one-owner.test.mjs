// One owner per pixel on a label picture (owner ruling 2026-11-21): every pixel belongs to at most one region across every character, toy
// and tentacle; ignore regions and a secondary inside its owner are exempt. groups.js resolveOwners decides every contest; the dataset
// painter runs it at its one write point (the label document's scenes), so a stroke, grow, smooth, move, suggestion or load never leaves
// two owners. Synthetic masks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, mkdtempSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.js') && readFileSync(fileURLToPath(url), 'utf8').includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: readFileSync(fileURLToPath(url), 'utf8').replace(/import\.meta\.glob\([^)]*\)/g, '({})') };
    return next(url, ctx);
  },
});
const L = await import('../src/features/labeling/labels.js');
const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');
const GJ = await import('../src/features/tracking/groups.js');
const { adoptTracking } = await import('../src/features/tracking/tracking.svelte.js');
const { encodeMask, decodeMask, maskOf, sectionOf, withSection, secKeyOf, clipsTo, isIgnore } = GJ;

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});

/** Every pixel claimed (>= 0.5) by two regions: primaries, plus secondaries that may leave their owner (ESCAPES, pending), never a region
 *  against its own secondary; ignore regions skipped. -> [{i, a, b}] (first few). */
function overlaps(groups, size) {
  const cl = [];
  groups.forEach((g, k) => {
    if (isIgnore(g)) return;
    cl.push({ k, name: g.name, a: maskOf(g, size).a });
    const key = secKeyOf(g), s = key && !clipsTo(key) ? sectionOf(g, size) : null;
    if (s) cl.push({ k, name: g.name + '.' + key, a: s });
  });
  const out = [];
  for (let i = 0; i < size.w * size.h && out.length < 5; i++) {
    const on = cl.filter((c) => c.a[i] >= 0.5);
    for (let p = 0; p < on.length; p++) for (let q = p + 1; q < on.length; q++) if (on[p].k !== on[q].k) out.push({ i, a: on[p].name, b: on[q].name });
  }
  return out;
}
const noOverlap = (groups, size, what) => { const o = overlaps(groups, size); assert.deepEqual(o, [], `${what}: two owners at ${o.map((x) => `${x.i % size.w},${(x.i / size.w) | 0} ${x.a}/${x.b}`).join('; ')}`); };

/** A workspace on two blank pictures (640 x 480: mask 320 x 240), SAM answered by `seg(req)`. */
async function workspace({ seg = null, settings = {} } = {}) {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'lbl-own-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (const n of ['a.png', 'b.png']) writeFileSync(join(imgs, n), 'not decoded');
  const be = { ...fsBackend(), async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p };
  const vals = { 'labeling.shuffle': false, ...settings };
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { shots: [] }, labeling: null, mode: 'edit',
    commands: { keysFor: () => [], setGate: () => {} }, toast: () => {}, player: { pause() {}, timeMs: 0 } };
  adoptTracking(real, { busy: '', owner: '', aspect: 4 / 3, runs: [], cancelOwner() {}, dropQueued() {}, job: async (kind, req) => (kind === 'segment' && seg ? { result: seg(req) } : { error: 'no sidecar' }) });
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  const G = ws.G, size = G.size;
  const rect = (x0, y0, x1, y1) => { const a = new Float32Array(size.w * size.h); for (let y = Math.round(y0 * size.h); y < Math.round(y1 * size.h); y++) for (let x = Math.round(x0 * size.w); x < Math.round(x1 * size.w); x++) a[y * size.w + x] = 1; return a; };
  const line = (x0, y0, x1, y1, n = 20) => { for (let i = 1; i <= n; i++) G.move(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); };
  const paint = (part, x0, y0, x1, y1, { force = false } = {}) => { G.pickPart(part); assert.ok(G.begin(x0, y0, false, 1, force)); line(x0, y0, x1, y1); G.end(); };
  return { ws, G, size, real, vals, data, rect, line, paint };
}
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const named = (ws, n) => ws.groups.find((g) => g.name === n);
const px = (a) => a.reduce((s, v) => s + (v >= 0.5 ? 1 : 0), 0);

// ---- the resolver (pure) ----
const W = 64, H = 40, S = { w: W, h: H };
const box = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return a; };
const grp = (name, a, extra = {}) => ({ name, poly: GJ.fitPoly({ ...S, a }).poly, t_ms: 0, source: 'user', mask: encodeMask({ ...S, a }), ...extra });
const resolve = (list, o = {}) => GJ.resolveOwners(list, { size: S, ...o });

test('resolveOwners: nothing contested -> the very same list; ignore regions and a secondary inside its owner are no contest', () => {
  const list = [grp('c1_torso', box(0, 0, 20, 20)), grp('c1_head', box(20, 0, 40, 20)), grp('ignore', box(0, 0, 64, 40))];
  list[1] = withSection(list[1], box(22, 2, 30, 10), S);
  assert.equal(resolve(list), list);
});

test('resolveOwners: equal standing -> the smaller region keeps the contested pixels; the larger is cut there, its polygon refitted', () => {
  const big = grp('c1_torso', box(0, 0, 40, 30)), small = grp('c1_balls', box(30, 20, 50, 35));
  const out = resolve([big, small]);
  assert.notEqual(out, [big, small]);
  noOverlap(out, S, 'equal standing');
  assert.equal(out[1], small, 'the smaller one is untouched');
  assert.equal(px(maskOf(out[0], S).a), 40 * 30 - 10 * 10);
  assert.ok(out[0].poly && out[0].poly !== big.poly);
});

test('resolveOwners: a stored region beats a changed one (a plain stroke never takes), the forced one beats everything', () => {
  const stored = grp('c1_torso', box(0, 0, 20, 20)), fresh = grp('c2_hand_l', box(10, 10, 60, 30));   // the fresh one is larger: size alone would cut it too
  const out = resolve([stored, fresh], { prev: new Set([stored]) });
  assert.equal(out[0], stored, 'the existing owner keeps its pixels');
  noOverlap(out, S, 'plain');
  const tiny = grp('c2_hand_l', box(15, 15, 18, 18)), out2 = resolve([stored, tiny], { prev: new Set([stored]) });
  assert.deepEqual(out2.map((g) => g.name), ['c1_torso'], 'a fresh region inside a stored one loses every pixel: removed, never an empty group');
  const out3 = resolve([stored, fresh], { prev: new Set([stored]), win: fresh });
  assert.equal(out3[1], fresh, 'forced: the stroke keeps all it painted');
  assert.equal(px(maskOf(out3[0], S).a), 400 - 100, 'the loser cut back in the same write');
});

test('resolveOwners: a painted region beats an unconfirmed suggestion, whatever their sizes', () => {
  const painted = grp('c1_torso', box(0, 0, 40, 40)), sug = grp('c1_breast_l', box(30, 10, 36, 16), { source: 'seeder', score: 0.9 });
  const out = resolve([painted, sug]);
  assert.equal(out[0], painted);
  assert.equal(out.length, 1, 'a suggestion inside a painted region goes');
  const half = grp('c1_breast_l', box(36, 10, 46, 16), { source: 'tagger' }), o2 = resolve([painted, half]);
  assert.equal(o2[0], painted); assert.equal(px(maskOf(o2[1], S).a), 6 * 6, 'only the outside part stays');
});

test('resolveOwners: three claimants on one pixel: the best ranked keeps it, both others lose it', () => {
  const a = grp('c1_torso', box(0, 0, 30, 30)), b = grp('c2_torso', box(10, 10, 40, 40)), c = grp('y1_penis', box(12, 12, 20, 20));
  const out = resolve([a, b, c]);
  noOverlap(out, S, 'three');
  assert.equal(out[2], c, 'the smallest keeps');
});

test('resolveOwners: a tongue escaping its head competes like a region; two tongues never share; the head keeps its own tongue', () => {
  let head = grp('c1_head', box(0, 0, 20, 20));
  head = withSection(head, box(10, 5, 30, 10), S);   // out of the head into the neighbor
  const nb = grp('c2_torso', box(20, 0, 64, 40));
  const out = resolve([head, nb], { prev: new Set([nb]) });
  noOverlap(out, S, 'tongue vs stored neighbor');
  assert.equal(out[1], nb, 'the stored neighbor keeps');
  assert.ok(sectionOf(out[0], S)[7 * W + 15] >= 0.5, 'the tongue inside its head stays');
  const out2 = resolve([head, nb], { prev: new Set([nb]), win: head });
  assert.ok(sectionOf(out2[0], S)[7 * W + 25] >= 0.5 && maskOf(out2[1], S).a[7 * W + 25] === 0, 'forced: the tongue takes, the neighbor is cut');
  let h2 = grp('c2_head', box(30, 0, 50, 20));
  h2 = withSection(h2, box(15, 6, 35, 9), S);
  noOverlap(resolve([head, h2]), S, 'two tongues');
});

test('resolveOwners: an owner cut back keeps its clipped secondary inside it', () => {
  let pen = grp('c1_penis', box(0, 10, 40, 20));
  pen = withSection(pen, box(30, 10, 40, 20), S);   // the knot at the tip
  const hand = grp('c2_hand_l', box(28, 5, 45, 25));
  const out = resolve([pen, hand], { prev: new Set([hand]) });
  noOverlap(out, S, 'owner cut');
  const own = maskOf(out[0], S).a, knot = sectionOf(out[0], S);
  for (let i = 0; i < W * H; i++) if (knot?.[i] >= 0.5) assert.ok(own[i] >= 0.5, 'the knot stays inside the penis');
  assert.ok(!knot || px(knot) <= 2 * 10, 'the knot lost what the penis lost');
});

test('resolveOwners: cost on a 320 x 180 mask with 16 regions (the time per put is reported)', () => {
  const s = { w: 320, h: 180 }, list = [];
  for (let k = 0; k < 16; k++) { const a = new Float32Array(s.w * s.h), x0 = (k % 4) * 80, y0 = Math.floor(k / 4) * 45; for (let y = y0; y < y0 + 45; y++) for (let x = x0; x < x0 + 80; x++) a[y * s.w + x] = 1; list.push({ name: `c1_other${k || ''}`, poly: [[0, 0], [1, 0], [1, 1]], t_ms: 0, source: 'user', mask: encodeMask({ ...s, a }) }); }
  const cache = new Map(), mOf = (g) => { let m = cache.get(g); if (!m) { m = decodeMask(g.mask); cache.set(g, m); } return m; };
  const prev = new Set(list), strokeA = new Float32Array(s.w * s.h);
  for (let y = 30; y < 70; y++) for (let x = 60; x < 110; x++) strokeA[y * s.w + x] = 1;   // a fresh region over four tiles
  const fresh = { name: 'c2_hand_l', poly: [[0, 0], [1, 0], [1, 1]], t_ms: 0, source: 'user', mask: encodeMask({ ...s, a: strokeA }) };
  GJ.resolveOwners([...list, fresh], { size: s, maskOf: mOf, prev });   // warm: the stored masks decoded once, as the tool caches them
  const N = 40, t0 = performance.now();
  for (let n = 0; n < N; n++) { cache.delete(fresh); GJ.resolveOwners([...list, fresh], { size: s, maskOf: mOf, prev }); }
  const contested = (performance.now() - t0) / N, t1 = performance.now();
  for (let n = 0; n < N; n++) GJ.resolveOwners(list, { size: s, maskOf: mOf, prev });
  const clean = (performance.now() - t1) / N;
  console.log(`resolveOwners 320x180, 16 regions: ${contested.toFixed(2)} ms per put with a fresh region over four, ${clean.toFixed(3)} ms with nothing contested`);
  assert.ok(contested < 50, `${contested} ms`);
});

// ---- the dataset painter: every path that writes a region ----
test('painter: a plain stroke across a neighbor never takes its pixels; a forced one (Ctrl) takes them and cuts it in the same undo step', async () => {
  const { ws, G, size, paint } = await workspace();
  paint('torso', 0.2, 0.5, 0.45, 0.5);
  paint('hand', 0.6, 0.5, 0.3, 0.5);   // a new region painted from outside across the torso
  noOverlap(ws.groups, size, 'plain stroke');
  const torso0 = named(ws, 'c1_torso');
  assert.ok(px(maskOf(torso0, size).a) > 0);
  G.pickPart('foot');
  assert.ok(G.begin(0.25, 0.5, false, 1, true)); for (let i = 1; i <= 20; i++) G.move(0.25 + (0.15 * i) / 20, 0.5); G.end();
  noOverlap(ws.groups, size, 'forced stroke');
  const torso1 = named(ws, 'c1_torso'), foot = named(ws, 'c1_foot_l');
  assert.ok(foot && px(maskOf(foot, size).a) > 0, 'the forced region keeps what it painted');
  assert.ok(px(maskOf(torso1, size).a) < px(maskOf(torso0, size).a), 'the torso was cut back');
  ws.undo();
  assert.equal(named(ws, 'c1_torso'), torso0, 'one undo brings the torso back whole: the cut was in the same step');
  assert.ok(!named(ws, 'c1_foot_l'));
  await ws.leave();
});

test('painter: two characters\' regions never share a pixel', async () => {
  const { ws, G, size, paint } = await workspace();
  paint('torso', 0.3, 0.5, 0.6, 0.5);
  G.setWho('c2');   // the armed torso follows to Top's torso
  assert.ok(G.begin(0.5, 0.45, false)); for (let i = 1; i <= 20; i++) G.move(0.5 + (0.3 * i) / 20, 0.45 + (0.1 * i) / 20); G.end();
  assert.ok(named(ws, 'c2_torso'));
  noOverlap(ws.groups, size, 'two characters');
  await ws.leave();
});

test('painter: a grow result next to a region it may sit on (thigh on torso) never takes its pixels', async () => {
  let ask = null;
  const seg = () => ({ mask_wh: [ask.w, ask.h], masks: [{ mask: encodeMask({ w: ask.w, h: ask.h, a: ask.a }), score: 0.9 }] });
  const { ws, G, size, paint, rect } = await workspace({ seg, settings: { 'tracking.groups.grow': false } });
  paint('torso', 0.3, 0.5, 0.6, 0.5);
  ask = { ...size, a: rect(0.4, 0.4, 0.8, 0.6) };   // SAM's answer reaches well into the torso
  G.app.settings.set('tracking.groups.grow', true);
  G.pickPart('thigh'); assert.ok(G.begin(0.7, 0.5, false)); G.end(); await tick(30);
  assert.ok(named(ws, 'c1_thigh_l'), 'the grow made the thigh');
  noOverlap(ws.groups, size, 'grow');
  await ws.leave();
});

test('painter: smoothing (Tab) never moves an edge onto a neighbor, a skipped one included', async () => {
  const { ws, G, size } = await workspace();
  const { w, h } = size, torso = new Float32Array(w * h), head = new Float32Array(w * h);   // two regions meeting along a jagged seam
  for (let y = 40; y < 200; y++) { const seam = 150 + ((y * 7) % 5) - 2; for (let x = 60; x < 260; x++) (x < seam ? torso : head)[y * w + x] = 1; }
  const g = (name, a) => ({ name, who: 'c1', part: name.slice(3), poly: GJ.fitPoly({ ...size, a }).poly, pinned: true, t_ms: 0, source: 'user', mask: encodeMask({ ...size, a }) });
  ws.doc.shots = [{ start_ms: 0, end_ms: 1000, groups: [g('c1_torso', torso), g('c1_head', head)] }];
  noOverlap(ws.groups, size, 'set');
  G.toggleOff(0);
  G.active = ws.groups.findIndex((x) => x.name === 'c1_head');
  for (let n = 0; n < 4; n++) G.smoothActive();
  noOverlap(ws.groups, size, 'smooth');
  await ws.leave();
});

test('painter: a suggestion offered or accepted over a painted region never shares its pixels', async () => {
  const { ws, G, size, paint } = await workspace();
  paint('torso', 0.2, 0.5, 0.5, 0.5);
  ws.suggestJob = async () => ({ result: { groups: [{ name: 'c1_breast_l', poly: [[0.3, 0.4], [0.6, 0.4], [0.6, 0.6], [0.3, 0.6]], score: 0.95, source: 'seeder' }] } });
  await ws.suggest();
  assert.ok(ws.groups.some((g) => GJ.isSuggested(g)), 'offered');
  noOverlap(ws.groups, size, 'offered');
  G.accept();
  noOverlap(ws.groups, size, 'accepted');
  assert.ok(px(maskOf(named(ws, 'c1_torso'), size).a) > 0, 'the painted torso kept its pixels');
  await ws.leave();
});

test('painter: a tongue painted out of its head never shares a pixel with a foreign region; forced, it takes them', async () => {
  const { ws, G, size, paint } = await workspace();
  paint('head', 0.2, 0.5, 0.35, 0.5);
  paint('neck', 0.45, 0.5, 0.6, 0.5);
  G.active = ws.groups.findIndex((g) => g.name === 'c1_head');
  G.innerHeld = true;
  assert.ok(G.begin(0.3, 0.5, false)); for (let i = 1; i <= 20; i++) G.move(0.3 + (0.25 * i) / 20, 0.5); G.end();
  assert.ok(sectionOf(named(ws, 'c1_head'), size), 'the tongue is there');
  noOverlap(ws.groups, size, 'tongue');
  G.active = ws.groups.findIndex((g) => g.name === 'c1_head');
  assert.ok(G.begin(0.3, 0.5, false, 1, true)); for (let i = 1; i <= 20; i++) G.move(0.3 + (0.25 * i) / 20, 0.5); G.end();
  G.innerHeld = false;
  noOverlap(ws.groups, size, 'forced tongue');
  await ws.leave();
});

test('painter: moving a region (G) onto a neighbor never shares pixels', async () => {
  const { ws, G, size, paint } = await workspace();
  paint('torso', 0.2, 0.5, 0.4, 0.5);
  paint('head', 0.6, 0.5, 0.75, 0.5);
  G.active = ws.groups.findIndex((g) => g.name === 'c1_head');
  assert.ok(G.beginXf('grab')); G.previewXf({ dx: -0.25 }); G.endXf(true);
  noOverlap(ws.groups, size, 'move');
  await ws.leave();
});

test('painter: a label that already overlaps is repaired when opened (smaller keeps), and the file is rewritten only by an edit', async () => {
  const t = await workspace();
  const { ws, size, rect } = t;
  const img = ws.current, store = L.createLabelStore(fsBackend(), join(t.data, 'seeder', 'datasets', 'v3', 'labels'));
  const g = (name, a) => ({ name, who: name.split('_')[0], part: name.split('_')[1], poly: GJ.fitPoly({ ...size, a }).poly, pinned: true, mask: encodeMask({ ...size, a }) });
  await store.write(L.makeLabel({ image: img.path, key: img.key, w: 640, h: 480, groups: [g('c1_torso', rect(0.1, 0.2, 0.6, 0.8)), g('c1_balls', rect(0.5, 0.6, 0.7, 0.9))], now: 1 }));
  ws.labeled = new Set([...ws.labeled, img.key]);
  const file = store.file(img.key), before = readFileSync(file, 'utf8');
  await ws.next(); await ws.prev();
  assert.deepEqual(ws.groups.map((x) => x.name), ['c1_torso', 'c1_balls']);
  noOverlap(ws.groups, size, 'loaded');
  assert.equal(px(maskOf(named(ws, 'c1_balls'), size).a), px(rect(0.5, 0.6, 0.7, 0.9)), 'the smaller region kept the contested pixels');
  await ws.next();
  assert.equal(readFileSync(file, 'utf8'), before, 'opening and leaving never rewrites the file');
  await ws.leave();
});
