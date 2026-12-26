// The Color layer's background (owner ruling 2026-11-21): learned from the pixels the owner did not paint, as palette-form ranges, and
// kept only where the unpainted pixels explain a color far better than the pixels painted as a character. Generated pictures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const K = await import('../src/features/tracking/cards.js');
const GJ = await import('../src/features/tracking/groups.js');

const W = 320, H = 180, size = { w: 80, h: 45 };
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const FUR = [180, 120, 70], FUR_LAB = K.oklab(FUR);
const BACK = K.srgb([FUR_LAB[0], FUR_LAB[1] + 0.02, FUR_LAB[2] - 0.02]);   // ~0.028 OKLab from the fur: inside COLOR_TOL
/** A 320 x 180 picture: a flat backdrop (slight noise), the body a fur rectangle with a darker lower half, a green prop at the right. */
function picture() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const body = x >= 80 && x < 200 && y >= 20 && y < 160, prop = x >= 260 && x < 300 && y >= 60 && y < 100;
    const c = prop ? [40, 170, 60] : body ? (y < 90 ? FUR : FUR.map((v) => v * 0.8)) : BACK, n = Math.round((rnd() - 0.5) * 4);
    data.set([...c.map((v) => v + n), 255], (y * W + x) * 4);
  }
  return { w: W, h: H, data };
}
/** A group over picture pixels [x0, x1) x [y0, y1), stored at `size`. */
const box = (name, x0, y0, x1, y1) => { const a = new Float32Array(size.w * size.h); for (let y = y0 / 4; y < y1 / 4; y++) for (let x = x0 / 4; x < x1 / 4; x++) a[y * size.w + x] = 1; return { name, mask: GJ.encodeMask({ ...size, a }) }; };
const at = (px, x, y) => px.data[(y * px.w + x) * 4 + 3] > 0;
const img = picture();
const topPalette = (groups) => [{ rgb: [255, 0, 0], slots: Object.values(K.fromPaint(img, K.regionsOf(groups, 'c2', size, GJ.maskOf, GJ.decodeMask))).filter((s) => s.c) }];

test('a backdrop a few OKLab units from the Top\'s fur is background; the painted and the unpainted body stay the Top\'s', () => {
  const groups = [box('c2_torso', 80, 20, 140, 160)];   // the left half of the body painted, the right half not
  const pal = topPalette(groups), bg = K.backgroundOf(img, groups, [], size, GJ.maskOf, {});
  const before = K.colorPixels(img, pal);
  assert.ok(at(before, 20, 20), 'without the background model the backdrop is drawn as the Top (the owner\'s screenshot)');
  assert.ok(bg.length >= 1 && bg.length <= K.BG_K);
  const out = K.colorPixels(img, pal, bg);
  for (const [x, y] of [[10, 10], [300, 170], [230, 40], [60, 120]]) assert.ok(!at(out, x, y), `backdrop ${x},${y} is background`);
  for (const [x, y] of [[100, 40], [100, 140], [170, 40], [170, 140], [195, 150]]) assert.ok(at(out, x, y), `body ${x},${y} stays the Top's`);
  let lost = 0;
  for (let y = 20; y < 160; y++) for (let x = 140; x < 200; x++) if (!at(out, x, y)) lost++;
  assert.ok(lost / (60 * 140) < 0.02, `the unpainted half keeps its pixels (${lost} lost)`);
});

test('three quarters of the body unpainted: no background range covers the fur, so the unpainted part is not lost', () => {
  const groups = [box('c2_torso', 80, 20, 112, 160)], bg = K.backgroundOf(img, groups, [], size, GJ.maskOf, {});
  const furIn = (lab) => bg.some((r) => K.rangeDist(lab, r) <= K.BG_TOL);
  assert.ok(!furIn(FUR_LAB) && !furIn(K.oklab(FUR.map((v) => v * 0.8))), 'neither the lit nor the shaded fur is background');
  const out = K.colorPixels(img, topPalette(groups), bg);
  let lost = 0;
  for (let y = 20; y < 160; y++) for (let x = 112; x < 200; x++) if (!at(out, x, y)) lost++;
  assert.ok(lost / (88 * 140) < 0.02, `${lost} lost`);
});

test('a tie goes to the character: a color nobody painted yet that the Top\'s own range holds stays the Top\'s', () => {
  const shade = K.oklab(FUR.map((v) => v * 0.8)), bg = K.backgroundOf(img, [box('c2_torso', 80, 20, 200, 88)], [], size, GJ.maskOf, {});   // the shaded half unpainted
  assert.ok(bg.some((r) => K.rangeDist(shade, r) <= K.BG_TOL), 'no painted evidence for the shade: the model calls it background');
  const out = K.colorPixels(img, [{ rgb: [255, 0, 0], slots: [K.rangeOf([FUR_LAB, shade])] }], bg);
  assert.ok(at(out, 150, 130) && !at(out, 10, 10), 'inside the owner\'s range: the Top\'s; the backdrop: clear');
});

test('no unpainted pixels: no background ranges; nothing painted as a character: none either (a tie goes to the character)', () => {
  assert.deepEqual(K.backgroundOf(img, [box('c2_torso', 0, 0, W, H)], [], size, GJ.maskOf, {}), []);
  assert.deepEqual(K.backgroundOf(img, [], [], size, GJ.maskOf, {}), []);
  assert.deepEqual(K.backgroundOf(img, [box('unassigned_1', 80, 20, 200, 160)], [], size, GJ.maskOf, {}), [], 'an unnamed group is not a character');
});

test('ignore regions are left out of the unpainted pixels', () => {
  const groups = [box('c2_torso', 80, 20, 200, 160)], green = K.oklab([40, 170, 60]), greenIn = (bg) => bg.some((r) => K.rangeDist(green, r) <= K.BG_TOL);
  assert.ok(greenIn(K.backgroundOf(img, groups, [], size, GJ.maskOf, {})), 'the prop unpainted: background');
  assert.ok(!greenIn(K.backgroundOf(img, groups, [box('ignore', 256, 56, 304, 104)], size, GJ.maskOf, {})), 'under an ignore region: never read');
  assert.deepEqual(K.backgroundOf(img, groups, [box('ignore', 0, 0, W, H)], size, GJ.maskOf, {}), [], 'everything ignored: nothing unpainted');
});

test('the dataset summary merges near ranges (counting them) and stays bounded', () => {
  const r = (L, a, b, s = 0.005) => ({ c: [L, a, b], spread: [s, s, s] });
  const merged = K.mergeBackgrounds([[r(0.5, 0, 0)], [r(0.505, 0.002, 0)], [r(0.9, 0.1, 0.1)]]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].n, 2, 'two overlapping ranges: one, n 2');
  assert.ok(K.rangeDist([0.5, 0, 0], merged[0]) === 0 && K.rangeDist([0.505, 0.002, 0], merged[0]) === 0, 'the union holds both');
  const many = Array.from({ length: 60 }, (_, i) => [r((i % 10) / 10, ((i * 7) % 11) / 30 - 0.15, ((i * 3) % 13) / 30 - 0.2, 0.002)]);
  assert.ok(K.mergeBackgrounds(many).length <= K.BG_DATASET_K);
  assert.deepEqual(K.mergeBackgrounds([]), []);
});

test('the memo key: the same picture and group objects (a pointer move) never recompute; a new group object or ignore region does', () => {
  const cache = {}, groups = [box('c2_torso', 80, 20, 140, 160)], ignore = [box('ignore', 256, 56, 304, 104)];
  const a = K.backgroundOf(img, groups, ignore, size, GJ.maskOf, cache);
  assert.equal(K.backgroundOf(img, [...groups], [...ignore], size, GJ.maskOf, cache), a, 'same objects in new arrays: the same result object');
  assert.notEqual(K.backgroundOf(img, [{ ...groups[0] }], ignore, size, GJ.maskOf, cache), a, 'a stroke (a new group object): recomputed');
  const b = K.backgroundOf(img, groups, ignore, size, GJ.maskOf, cache);
  assert.notEqual(K.backgroundOf(img, groups, [], size, GJ.maskOf, cache), b, 'an ignore region removed: recomputed');
});

test('time to build the background model on a 320 x 180 picture', (t) => {
  const groups = [box('c2_torso', 80, 20, 140, 160)], n = 20;
  K.backgroundOf(img, groups, [], size, GJ.maskOf, {});
  const t0 = performance.now();
  for (let i = 0; i < n; i++) K.backgroundOf(img, groups, [], size, GJ.maskOf, {});
  const ms = (performance.now() - t0) / n;
  t.diagnostic(`background model 320x180: ${ms.toFixed(2)} ms`);
  assert.ok(ms < 200);
});

// ---- the dataset's summary in the workspace: <dataset>/background.json read on entering, written after a picture's ranges change ----
const { registerHooks } = await import('node:module');
const fs = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), { fileURLToPath } = await import('node:url'), { compileModule } = await import('svelte/compiler');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.js') && fs.readFileSync(fileURLToPath(url), 'utf8').includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace(/import\.meta\.glob\([^)]*\)/g, '({})') };
    return next(url, ctx);
  },
});
const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');

test('workspace: the dataset background is read on entering, kept per picture, merged by datasetBackground and written back', async () => {
  globalThis.createImageBitmap = async () => ({ width: 64, height: 48, close() {} });
  const root = fs.mkdtempSync(join(tmpdir(), 'lbl-bg-')), dir = join(root, 'images'), data = join(root, 'data');
  fs.mkdirSync(dir); fs.mkdirSync(data);
  for (let i = 0; i < 2; i++) fs.writeFileSync(join(dir, `p${i}.png`), 'x'.repeat(i + 1));
  const be = {
    async listDir(d) { return fs.readdirSync(d).map((name) => { const p = join(d, name), s = fs.statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
    async readText(p) { return fs.readFileSync(p, 'utf8'); }, async writeText(p, t) { fs.writeFileSync(p, t); }, async makeDir(p) { fs.mkdirSync(p, { recursive: true }); }, async remove() {},
    async readBytes(p) { return new Uint8Array(fs.readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p,
  };
  const vals = { 'labeling.shuffle': false }, ws = new LabelWorkspace({ settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: {}, labeling: null, commands: { keysFor: () => [], setGate() {} }, toast() {}, player: { pause() {} } });
  const r = (L) => ({ c: [L, 0, 0], spread: [0.004, 0.004, 0.004] });
  const dsDir = join(data, 'seeder', 'datasets', 'v3'), file = join(dsDir, 'background.json');
  fs.mkdirSync(dsDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ version: 1, pictures: { other: [r(0.3)] } }));
  assert.ok(await ws.enter(dir));
  assert.deepEqual(ws.datasetBackground().map((x) => x.n), [1], 'read on entering');
  ws.noteBackground([r(0.302), r(0.8)]);
  assert.deepEqual(ws.datasetBackground().map((x) => x.n), [2, 1], 'the near range merged with the stored one');
  ws.noteBackground(null);
  assert.equal(ws.datasetBackground().length, 2, 'null (painting not rested yet) changes nothing');
  await new Promise((res) => setTimeout(res, 2300));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).pictures).sort(), ['other', ws.current.key].sort(), 'written back');
  ws.noteBackground([]);
  assert.equal(ws.datasetBackground().length, 1, 'no background any more: the picture leaves the summary');
  await ws.leave();
});
