// Workspace state that outlived what it belonged to (bug hunt 2026-12-14): Undo commit after a dataset switch or a later edit, the
// read-ahead index after a re-arrange, leave() with the mask view open, and the dirty flag after a failed write.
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
const { stage } = await import('../src/features/labeling/pool.js');
const { adoptTracking } = await import('../src/features/tracking/tracking.svelte.js');
const { encodeMask, maskSize, rasterPoly } = await import('../src/features/tracking/groups.js');

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});
const appOf = (be, data, toasts = []) => {
  const vals = { 'labeling.shuffle': false };
  return { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: { ...be, async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p },
    doc: { media: null, scenes: [] }, labeling: null, commands: { keysFor: () => [], setGate() {} }, toast: (m) => toasts.push(m), player: { pause() {}, timeMs: 0 } };
};
const sq = (w, h, x0, y0, x1, y1) => { const a = new Float32Array(w * h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 1; return encodeMask({ w, h, a }); };
const poly = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.5], [0.1, 0.5]];
const hips = () => ({ name: 'c1_hips', who: 'c1', part: 'hips', poly, pinned: true, t_ms: 0, source: 'user', mask: encodeMask(rasterPoly(poly, maskSize(4 / 3))) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** a.png, b.png, c.png; datasets v1 (older taxonomy: view-only) and v3 (active). */
async function threePics({ v1Label = false, v3Imported = false, be = null } = {}) {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'lw-stale-')), imgs = join(root, 'images'), data = join(root, 'data'), seed = join(data, 'seeder');
  mkdirSync(imgs); mkdirSync(seed, { recursive: true });
  for (const n of ['a.png', 'b.png', 'c.png']) writeFileSync(join(imgs, n), 'stub');
  const keys = L.listImages(['a.png', 'b.png', 'c.png'].map((n) => ({ name: n, path: join(imgs, n), is_dir: false, size: 4, mtime_ms: Math.round(statSync(join(imgs, n)).mtimeMs) })));
  const v1l = join(seed, 'datasets', 'v1', 'labels'), v3l = join(seed, 'datasets', 'v3', 'labels');
  mkdirSync(v1l, { recursive: true }); mkdirSync(v3l, { recursive: true });
  if (v1Label) writeFileSync(join(v1l, keys[0].key + '.json'), JSON.stringify(L.makeLabel({ image: keys[0].path, key: keys[0].key, w: 640, h: 480, groups: [hips()], now: 1, taxonomy: null })));
  if (v3Imported) writeFileSync(join(v3l, keys[1].key + '.json'), JSON.stringify(L.makeLabel({ image: keys[1].path, key: keys[1].key, w: 640, h: 480, groups: [hips()], copied: 'v2', imported: true, now: 1 })));
  writeFileSync(join(seed, 'datasets.json'), JSON.stringify({ version: 1, active: 'v3', datasets: [{ id: 'v1', name: 'v1', projects: true }, { id: 'v3', name: 'v3', projects: false, taxonomy: 3 }] }));
  const toasts = [], ws = new LabelWorkspace(appOf(be ? be(keys) : fsBackend(), data, toasts));
  assert.ok(await ws.enter(imgs));
  return { ws, v1l, v3l, keys, toasts };
}
async function commitOnA(ws, keys) {
  const a = ws.images.find((im) => im.key === keys[0].key);
  ws.pool = stage([], { dataset: 'v3', key: a.key, image: a.path, part: 'balls', name: 'c1_balls', mask: sq(32, 18, 20, 10, 28, 16), recipe: 'r', features: null, at: 1 });
  await ws.commitPool([ws.pool[0].id]);
  return a;
}

test('Undo commit after switching to a view-only older set writes nothing there', async () => {
  const { ws, v1l, v3l, keys } = await threePics({ v1Label: true });
  const a = await commitOnA(ws, keys);
  assert.ok(existsSync(join(v3l, a.key + '.json')), 'committed into v3');
  assert.ok(ws.lastCommit, 'Undo commit is offered');
  assert.ok(await ws.switchDataset('v1'));
  assert.ok(ws.readOnly, 'v1 is view-only');
  assert.equal(ws.lastCommit, null, 'the switch drops the commit (it belongs to v3), so Undo commit is not offered here');
  const v1Before = readFileSync(join(v1l, a.key + '.json'), 'utf8');
  await ws.undoCommit();
  assert.ok(existsSync(join(v1l, a.key + '.json')), 'the view-only v1 label of a.png must not be deleted by Undo commit');
  assert.equal(readFileSync(join(v1l, a.key + '.json'), 'utf8'), v1Before);
  await ws.leave();
});

test('Undo commit later keeps strokes saved after the commit', async () => {
  const { ws, v3l, keys } = await threePics();
  const a = await commitOnA(ws, keys);
  assert.equal(ws.current.key, a.key);
  const G = ws.G; G.pickPart('head'); G.begin(0.2, 0.2, false); G.move(0.25, 0.22); G.end();
  await ws.flush();
  assert.ok(JSON.parse(readFileSync(join(v3l, a.key + '.json'), 'utf8')).groups.some((g) => g.part === 'head'), 'his head stroke is on disk');
  await ws.undoCommit();
  assert.ok(existsSync(join(v3l, a.key + '.json')), 'his head stroke (saved after the commit) must survive Undo commit');
  assert.ok(JSON.parse(readFileSync(join(v3l, a.key + '.json'), 'utf8')).groups.some((g) => g.part === 'head'));
  await ws.leave();
});

test('Undo commit when his unsaved strokes cannot be saved: nothing undone, the strokes stay, the commit stays offered', async () => {
  let fail = 0;
  const { ws, v3l, keys, toasts } = await threePics({ be: (keys) => { const base = fsBackend(); return { ...base, async writeText(p, t) { if (fail && p.endsWith(keys[0].key + '.json')) { fail--; throw new Error('the file is locked'); } return base.writeText(p, t); } }; } });
  const a = await commitOnA(ws, keys), committed = readFileSync(join(v3l, a.key + '.json'), 'utf8');
  const G = ws.G; G.pickPart('head'); G.begin(0.2, 0.2, false); G.move(0.25, 0.22); G.end();
  fail = 1;
  await ws.undoCommit();
  assert.ok(toasts.some((t) => /Could not save/.test(t)), 'the failure was said');
  assert.ok(ws.groups.some((g) => g.part === 'head'), 'his unsaved head stroke is still on screen');
  assert.equal(readFileSync(join(v3l, a.key + '.json'), 'utf8'), committed, 'nothing undone');
  assert.ok(ws.lastCommit, 'Undo commit is still offered');
  await ws.undoCommit();   // the save works now: his stroke is saved, so the label counts as edited since and stays
  assert.ok(JSON.parse(readFileSync(join(v3l, a.key + '.json'), 'utf8')).groups.some((g) => g.part === 'head'));
  await ws.leave();
});

test('control: Undo commit right after the commit removes what it wrote', async () => {
  const { ws, v3l, keys } = await threePics();
  const a = await commitOnA(ws, keys);
  await ws.undoCommit();
  assert.ok(!existsSync(join(v3l, a.key + '.json')), 'the committed label is gone');
  assert.ok(!ws.labeled.has(a.key));
  await ws.leave();
});

test('paw-o3a22: a commit toast\'s Undo undoes its own commit, never a later one', async () => {
  const { ws, v3l, keys, toasts } = await threePics();
  const acts = [], real = ws.real.toast;
  ws.real.toast = (m, kind, o) => { if (o?.action) acts.push(o.action); return real(m, kind, o); };
  const a = await commitOnA(ws, keys), b = ws.images.find((im) => im.key === keys[1].key);
  ws.pool = stage([], { dataset: 'v3', key: b.key, image: b.path, part: 'balls', name: 'c1_balls', mask: sq(32, 18, 20, 10, 28, 16), recipe: 'r', features: null, at: 2 });
  await ws.commitPool([ws.pool[0].id]);
  assert.equal(acts.length, 2, 'two commit toasts with Undo');
  await acts[0].run();   // Undo on the first commit's toast
  assert.ok(existsSync(join(v3l, b.key + '.json')), 'the later commit stays');
  assert.ok(ws.lastCommit, 'the later commit can still be undone');
  assert.ok(toasts.some((t) => /last commit/.test(t)), 'said why nothing was undone');
  await acts[1].run();
  assert.ok(!existsSync(join(v3l, b.key + '.json')), 'its own toast undoes the later commit');
  assert.ok(existsSync(join(v3l, a.key + '.json')));
  await ws.leave();
});

async function twelve() {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'lw-want-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (let i = 0; i < 12; i++) writeFileSync(join(imgs, `img${i}.png`), 'x');
  const ws = new LabelWorkspace(appOf(fsBackend(), data));
  assert.ok(await ws.enter(imgs));
  assert.equal(ws.index, 0);
  ws.setShuffle(true);   // Shift+O: the picture on screen moves to its slot in the shuffled order
  // paw-8hge9: the seed is random (and the keys carry the files' times), so the picture can land last (about 1 in 11): then Next has
  // nowhere to go. Reshuffle until it sits in the middle: moved, with a picture after it
  const mid = () => ws.index > 0 && ws.index < ws.images.length - 1;
  for (let n = 0; !mid() && n < 200; n++) ws.reshuffle();
  assert.ok(mid(), `the picture on screen moved, not to the end (index ${ws.index} of ${ws.images.length})`);
  return ws;
}

test('L after Shift+O skips the picture on screen', async () => {
  const ws = await twelve();
  const shown = ws.current.key;
  await ws.skip();
  assert.ok(ws.skipped.has(shown), `L must skip the picture on screen (${shown}); skipped: ${[...ws.skipped]}`);
  await ws.leave();
});

test('Next after Shift+O goes to the picture after the one on screen', async () => {
  const ws = await twelve();
  const at = ws.index;
  await ws.next();
  assert.equal(ws.index, at + 1, `Next from index ${at} must land on ${at + 1}`);
  await ws.leave();
});

test('a re-arrange while Next is saving: L skips the picture on screen', async () => {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'lw-race-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (let i = 0; i < 12; i++) writeFileSync(join(imgs, `img${i}.png`), 'x');
  let gate = null;
  const base = fsBackend(), ws = new LabelWorkspace(appOf({ ...base, async writeText(p, t) { if (gate) await gate; return base.writeText(p, t); } }, data));
  assert.ok(await ws.enter(imgs));
  assert.equal(ws.index, 0);
  const G = ws.G; G.pickPart('head'); G.begin(0.2, 0.2, false); G.move(0.25, 0.22); G.end();
  let release; gate = new Promise((r) => { release = r; });
  const heading = ws.images[1].key, p = ws.next();   // the save of img0 is out
  await sleep(10);
  ws.setShuffle(true);   // Shift+O lands during the save
  release(); gate = null;
  await p;
  assert.equal(ws.current.key, heading, 'Next lands on the picture it was heading for');
  await ws.skip();
  assert.ok(ws.skipped.has(heading), `L must skip the picture on screen (${heading}); skipped: ${[...ws.skipped]}`);
  await ws.leave();
});

async function withSam() {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'lw-mask-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (let i = 0; i < 6; i++) writeFileSync(join(imgs, `img${i}.png`), 'x');
  const real = appOf(fsBackend(), data), log = { segment: [], canceled: [] }, gate = [];
  adoptTracking(real, {
    busy: '', locked: false,
    cancelOwner(o) { log.canceled.push(o); },
    async job(kind, req) {
      if (kind !== 'segment') return { canceled: true };
      log.segment.push(req.pos);
      await new Promise((r) => gate.push(r));   // the GPU job runs until released
      return { result: { masks: [{ mask: encodeMask({ w: 4, h: 4, a: new Float32Array(16).fill(1) }), score: 0.9, area: 16 }] } };
    },
  });
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  return { ws, log, gate };
}
const askThree = (ws) => ws.masks.sam.view({ id: ws.current.key, image: ws.current.path }).line('n1').ask([1, 2, 3].map((k) => ({ pos: [[k / 10, k / 10]], neg: [], box: null, mask: null })), 0);

test('leave() with the mask view open: queued SAM prompts are dropped, its jobs canceled', async () => {
  const { ws, log, gate } = await withSam();
  ws.setMask(true);
  askThree(ws);
  await sleep(20);
  assert.equal(log.segment.length, 1, 'the first prompt is out');
  await ws.leave();
  assert.equal(ws.maskOn, false);
  gate.shift()();
  await sleep(20);
  assert.ok(log.canceled.includes('maskSam') && log.canceled.includes('maskTests'), `canceled: ${log.canceled.join(',')}`);
  assert.equal(log.segment.length, 1, `after leave() no more SAM prompts may be sent; sent ${log.segment.length}`);
});

test('leave() with the mask view open clears the sheet as closing the view does', async () => {
  const { ws } = await withSam();
  ws.testHeat = async (img) => ({ parts: { hips: { w: 1, h: 1, map: [200], score: 0.5 } }, tags: {}, key: img.key, w: 640, h: 480 });
  ws.setMask(true);
  ws.maskTests.drawRandom(() => 0.3);
  await ws.maskTests.fetch();
  assert.ok(ws.maskTests.random.length > 0);
  await ws.leave();
  assert.ok(await ws.enter(ws.folder));
  assert.deepEqual(ws.maskTests.random, []);
  await ws.leave();
});

test('a failed write of picture A, then Next: B (an unreviewed import) is not rewritten', async () => {
  let failA = 1;
  const { ws, v3l, keys, toasts } = await threePics({ v3Imported: true, be: (keys) => { const base = fsBackend(); return { ...base, async writeText(p, t) { if (failA && p.endsWith(keys[0].key + '.json')) { failA--; throw new Error('the file is locked'); } return base.writeText(p, t); } }; } });
  const bFile = join(v3l, keys[1].key + '.json');
  assert.equal(ws.current.key, keys[0].key, 'on a.png');
  const G = ws.G; G.pickPart('head'); G.begin(0.7, 0.6, false); G.move(0.72, 0.62); G.end();
  await ws.next();
  assert.equal(ws.current.key, keys[1].key, 'on b.png');
  assert.ok(toasts.some((t) => /Could not save/.test(t)), 'the failure was said');
  const before = readFileSync(bFile, 'utf8');
  await ws.flush();
  assert.equal(readFileSync(bFile, 'utf8'), before, `b.png's label must not be rewritten without an edit; imported now: ${JSON.parse(readFileSync(bFile, 'utf8')).imported}`);
  await ws.leave();
});
