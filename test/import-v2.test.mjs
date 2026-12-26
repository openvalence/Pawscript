// Import from v2 (importer.js): the conversion (renames, the merge into torso, entities, no-meaning regions kept unassigned, no overlaps),
// the browse view's selection, and the imported mark (set on import, cleared by an edit and save; v2 untouched). The sidecar side (an
// imported label trains nothing) is trackers/tests/test_seeder_images.py.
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
const I = await import('../src/features/labeling/importer.js');
const L = await import('../src/features/labeling/labels.js');
const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');
const { encodeMask, decodeMask } = await import('../src/features/tracking/groups.js');

const W = 80, H = 60;
const rect = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return a; };
const sq = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
const grp = (name, who, part, r, extra = {}) => ({ name, ...(who ? { who } : {}), ...(part ? { part } : {}), poly: sq(...r), pinned: true, t_ms: 0, source: 'user', mask: encodeMask({ w: W, h: H, a: rect(...r) }), ...extra });
const on = (g) => Array.from(decodeMask(g.mask).a, (v) => (v >= 0.5 ? 1 : 0));
const v2label = (groups, extra = {}) => ({ image: 'C:/pics/a.png', key: 'i00000000000001', w: 640, h: 480, groups, savedAt: 1, ...extra });

test('conversion: renames, the merge into one torso, the third character, no-meaning regions kept unassigned, nothing overlaps', () => {
  const src = v2label([
    grp('c1_torso', 'c1', 'torso', [20, 5, 40, 20]), grp('c1_hips', 'c1', 'hips', [20, 18, 40, 30]),
    grp('c1_shin_l', 'c1', 'shin', [20, 40, 25, 55], { side: 'l' }), grp('c2_paws_r', 'c2', 'paws', [60, 50, 70, 58], { side: 'r' }),
    grp('x_penis', 'x', 'penis', [50, 10, 55, 25]), grp('c1_wing', 'c1', 'wing', [0, 0, 10, 10]), grp('unassigned_1', null, null, [70, 0, 79, 8]),
  ], { complete: true, roster: { v: 1, added: ['x'] } });
  const before = JSON.stringify(src);
  const { label, unassigned } = I.fromV2(src, 'v2', 5);
  assert.equal(JSON.stringify(src), before, 'the v2 label is never modified');
  assert.deepEqual(label.groups.map((g) => g.name).sort(), ['c1_calf_l', 'c1_torso', 'c2_foot_r', 'unassigned_1', 'unassigned_2', 'y1_penis']);
  const t = on(label.groups.find((g) => g.name === 'c1_torso'));
  assert.ok(t[25 * W + 30] && t[8 * W + 30], 'the merged torso covers both old regions');
  assert.equal(label.groups.find((g) => g.name === 'unassigned_2').part, undefined, 'the unknown part keeps its paint, unassigned, no part');
  assert.equal(unassigned, 2);
  assert.ok(label.imported && label.copied === 'v2' && label.taxonomy === 3 && !label.complete, 'marked imported, provenance kept, complete dropped');
  assert.deepEqual(label.roster.added, ['y1'], 'the roster follows the entity');
  const sum = new Uint8Array(W * H);
  for (const g of label.groups) on(g).forEach((v, i) => { sum[i] += v; });
  assert.ok(sum.every((v) => v <= 1), 'no pixel in two regions');
});

test('no overlap: the smaller region keeps the contested pixels; a larger one fully covered goes', () => {
  const big = grp('c1_torso', 'c1', 'torso', [10, 10, 50, 50]), small = grp('c1_breast_l', 'c1', 'breast', [20, 20, 30, 30], { side: 'l' });
  const [b, s] = I.noOverlap([big, small]);
  assert.equal(on(s)[25 * W + 25], 1, 'the smaller keeps them'); assert.equal(on(b)[25 * W + 25], 0, 'the larger is cut there');
  assert.equal(on(b)[40 * W + 40], 1, 'and keeps the rest');
  assert.equal(I.noOverlap([small, grp('c1_head', 'c1', 'head', [20, 20, 30, 30])]).length, 1, 'an equal one cut to nothing goes');
  const apart = [grp('c1_head', 'c1', 'head', [0, 0, 5, 5]), grp('c2_head', 'c2', 'head', [10, 10, 15, 15])];
  assert.deepEqual(I.noOverlap(apart), apart, 'apart: unchanged');
});

test('selection: toggle, Shift range, all shown; pictures already in v3 are never selectable', () => {
  const present = new Set(['b']), shown = ['a', 'b', 'c', 'd'];
  let s = I.toggleSel(new Set(), 'a', present);
  assert.deepEqual([...s], ['a']); assert.deepEqual([...I.toggleSel(s, 'a', present)], [], 'again: off');
  assert.equal(I.toggleSel(s, 'b', present), s, 'present: not selectable');
  s = I.rangeSel(s, shown, 'a', 'd', present);
  assert.deepEqual([...s].sort(), ['a', 'c', 'd'], 'a range skips the present one');
  assert.deepEqual([...I.rangeSel(new Set(), shown, 'zz', 'c', present)], ['c'], 'no anchor shown: a toggle');
  const all = I.allShown(new Set(), shown, present);
  assert.deepEqual([...all].sort(), ['a', 'c', 'd']);
  assert.deepEqual([...I.allShown(all, shown, present)], [], 'all on: cleared');
  assert.equal(I.importText({ added: 12, skipped: 3, unassigned: 1 }), '12 added · 3 already in v3 · 1 region unassigned');
  assert.equal(I.importSourceOf({ active: 'v3', datasets: [{ id: 'v2' }, { id: 'v3', taxonomy: 3 }] }).id, 'v2');
  assert.equal(I.importSourceOf({ active: 'v2', datasets: [{ id: 'v2' }, { id: 'v3', taxonomy: 3 }] }), null, 'only while a v3 set is active');
  assert.equal(I.importSourceOf({ active: 'v3', datasets: [{ id: 'v3', taxonomy: 3 }] }), null, 'no v2: no entry');
});

test('gallery: the imported mark has its own filter', () => {
  const marks = new Map([['a', L.markOfLabel({ groups: [{}], imported: true, copied: 'v2', savedAt: 2 })], ['b', L.markOfLabel({ groups: [{}], savedAt: 1 })]]);
  assert.deepEqual(L.galleryList(['a', 'b'], marks, new Set(), 'imported').map((e) => [e.key, e.imported]), [['a', 'v2']]);
  assert.ok(L.GALLERY_FILTERS.some(([id]) => id === 'imported'));
});

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});

test('workspace: Done imports the selection into v3 marked, skips what v3 has, leaves v2 alone; an edit and save clears the mark', async () => {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'imp-ws-')), imgs = join(root, 'images'), data = join(root, 'data'), seed = join(data, 'seeder');
  mkdirSync(imgs); mkdirSync(seed, { recursive: true });
  for (const n of ['a.png', 'b.png', 'c.png']) writeFileSync(join(imgs, n), 'stub');
  const keys = L.listImages(['a.png', 'b.png', 'c.png'].map((n) => ({ name: n, path: join(imgs, n), is_dir: false, size: 4, mtime_ms: Math.round(statSync(join(imgs, n)).mtimeMs) })));
  const v2l = join(seed, 'datasets', 'v2', 'labels'), v3l = join(seed, 'datasets', 'v3', 'labels');
  mkdirSync(v2l, { recursive: true }); mkdirSync(v3l, { recursive: true });
  for (const im of keys) writeFileSync(join(v2l, im.key + '.json'), JSON.stringify({ image: im.path, key: im.key, w: 640, h: 480, groups: [grp('c1_hips', 'c1', 'hips', [10, 10, 30, 30])], savedAt: 1 }));
  writeFileSync(join(v3l, keys[2].key + '.json'), JSON.stringify(L.makeLabel({ image: keys[2].path, key: keys[2].key, w: 640, h: 480, groups: [grp('c1_head', 'c1', 'head', [0, 0, 9, 9])], now: 1 })));
  writeFileSync(join(seed, 'datasets.json'), JSON.stringify({ version: 1, active: 'v3', datasets: [{ id: 'v2', name: 'v2', projects: false }, { id: 'v3', name: 'v3', projects: false, taxonomy: 3 }] }));
  const v2before = readdirSync(v2l).map((f) => readFileSync(join(v2l, f), 'utf8'));
  const be = { ...fsBackend(), async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p };
  const vals = { 'labeling.shuffle': false };
  const ws = new LabelWorkspace({ settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { media: null, scenes: [] }, labeling: null, commands: { keysFor: () => [], setGate() {} }, toast: () => {}, player: { pause() {}, timeMs: 0 } });
  await ws.enter(imgs);
  assert.equal(ws.importFrom?.id, 'v2');
  await ws.loadImport();
  assert.equal(ws.importList.length, 3);
  const r = await ws.importSelected(keys.map((k) => k.key));
  assert.deepEqual(r, { added: 2, skipped: 1, unassigned: 0 });
  const got = JSON.parse(readFileSync(join(v3l, keys[0].key + '.json'), 'utf8'));
  assert.ok(got.imported && got.copied === 'v2'); assert.deepEqual(got.groups.map((g) => g.name), ['c1_torso'], 'converted');
  assert.equal(JSON.parse(readFileSync(join(v3l, keys[2].key + '.json'), 'utf8')).groups[0].name, 'c1_head', 'the one v3 had is untouched');
  assert.deepEqual(readdirSync(v2l).map((f) => readFileSync(join(v2l, f), 'utf8')), v2before, 'v2 untouched');
  assert.ok(ws.labeled.has(keys[0].key) && ws.marks.get(keys[0].key).imported);
  await ws.show(0);
  assert.deepEqual(ws.groups.map((g) => g.name), ['c1_torso']);
  await ws.flush();
  assert.ok(JSON.parse(readFileSync(join(v3l, keys[0].key + '.json'), 'utf8')).imported, 'viewing alone keeps the mark');
  ws.G.pickPart('head'); ws.G.begin(0.7, 0.7, false); ws.G.move(0.75, 0.7); ws.G.end();
  await ws.flush();
  const after = JSON.parse(readFileSync(join(v3l, keys[0].key + '.json'), 'utf8'));
  assert.equal(after.imported, undefined, 'an edit and save clears the mark'); assert.equal(after.copied, 'v2', 'provenance stays');
  assert.equal(ws.marks.get(keys[0].key).imported, undefined);
  await ws.leave();
});
