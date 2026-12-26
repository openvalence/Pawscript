// The painter's live heat: the legend, the tinted layer (real model output only), and the request: debounced after the picture settles,
// one at a time (a newer picture cancels the one out), asked again after a stroke only when what the models read changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, mkdtempSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import { heatChips, heatLayers, ditherHeat, densityOf, rankAt, tagColors, TAG_HUES, heatAt, ditherRGBA, heatText, heatKey, HEAT_MS, LAYERS, shownLayers, coveragePixels, layerChips } from '../src/features/labeling/heat.js';
import { seedHeatRequest } from '../src/lib/protocol.js';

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
const { LabelWorkspace } = await import('../src/features/labeling/workspace.svelte.js');

const grid = (vals) => ({ w: 2, h: 1, map: vals });
const H = { parts: { torso: { ...grid([255, 20]), score: 0.9 }, head: { ...grid([10, 200]), score: 0.7 } }, tags: { abs: { ...grid([128, 0]), p: 0.6 } } };

test('legend chips: parts by score, then tags by probability; a chip solos its layer; no head: the tags are the layers', () => {
  assert.deepEqual(heatChips(H).map((c) => [c.id, c.value]), [['p:torso', 0.9], ['p:head', 0.7], ['t:abs', 0.6]]);
  assert.deepEqual(heatLayers(H).map((l) => l.name), ['torso', 'head'], 'all: the head\'s parts');
  assert.deepEqual(heatLayers(H, 't:abs').map((l) => l.name), ['abs'], 'solo');
  assert.deepEqual(heatLayers({ parts: {}, tags: H.tags }).map((l) => l.name), ['abs'], 'no head trained: the tagger');
  assert.equal(ditherHeat([], () => [0, 0, 0]), null);
  assert.equal(heatText(null, true, ''), 'reading the models'); assert.equal(heatText({ ms: 140, parts: {} }, false, ''), 'heat 140 ms · tagger only: no head trained');
  assert.deepEqual(seedHeatRequest({ image: 'x.png', seed: { dir: 'S', dataset: 'D', features: 'auto' } }), { cmd: 'seed_heat', image: 'x.png', seed: { dir: 'S', dataset: 'D' } });
  assert.notEqual(heatKey('k', [], 'f1'), heatKey('k', [{ rle: [0, 4] }], 'f1')); assert.notEqual(heatKey('k', [], 'f1'), heatKey('k', [], 'f2'));
});

test('dither: the value is the share of filled cells, the color is the identity, each cell shows one identity, never a blend', () => {
  assert.equal(densityOf(0.1), 0, 'under the floor: nothing'); assert.equal(densityOf(0.2), 0.2); assert.equal(densityOf(0.9), 0.9); assert.equal(densityOf(0.5, 1.6), 0.8); assert.equal(densityOf(0.9, 1.6), 1, 'solo caps at solid');
  const flat = (v) => ({ name: 'p', kind: 'part', w: 1, h: 1, map: [Math.round(v * 255)] }), share = (v, boost = 1) => { const px = ditherHeat([flat(v)], () => [10, 20, 30], { w: 64, h: 64 }, boost); let n = 0; for (let i = 0; i < 64 * 64; i++) n += px.data[i * 4 + 3] ? 1 : 0; return n / 4096; };
  for (const v of [0.2, 0.5, 0.9]) assert.ok(Math.abs(share(v) - v) < 0.04, `heat ${v}: about that share of cells (${share(v)})`);
  assert.ok(share(0.9) > share(0.5) && share(0.5) > share(0.2), 'denser with heat'); assert.ok(share(0.3, 1.6) > share(0.3), 'solo is denser');
  assert.equal(share(0.1), 0);
  // two overlapping identities at the same value: interleaved dots of exactly two colors, no cell with a mixed color, each present
  const A = { name: 'a', kind: 'part', w: 1, h: 1, map: [180] }, B = { name: 'b', kind: 'part', w: 1, h: 1, map: [180] }, col = { a: [255, 0, 0], b: [0, 0, 255] };
  const px = ditherHeat([A, B], (l) => col[l.name], { w: 32, h: 32 }), seen = new Set(); let onA = 0, onB = 0, filled = 0;
  for (let i = 0; i < 32 * 32; i++) { const o = i * 4; if (!px.data[o + 3]) continue; filled++; assert.equal(px.data[o + 3], 255, 'opaque: no alpha blend'); const k = `${px.data[o]},${px.data[o + 1]},${px.data[o + 2]}`; seen.add(k); if (px.data[o] === 255) onA++; else onB++; }
  assert.deepEqual([...seen].sort(), ['0,0,255', '255,0,0'], 'only the two identity colors'); assert.ok(onA > filled * 0.3 && onB > filled * 0.3, `both visible (${onA}/${onB})`);
  assert.notEqual(rankAt(0, 0, 0), rankAt(0, 0, 1), 'each identity has its own phase');
  assert.deepEqual(ditherHeat([A, B], (l) => col[l.name], { w: 32, h: 32 }).data, px.data, 'stable: the same input, the same cells');
  // a soloed identity alone, and the pointer readout
  assert.deepEqual(heatAt([A, { ...B, map: [250] }], 0.5, 0.5), { name: 'b', kind: 'part', value: 250 / 255 }); assert.equal(heatAt([flat(0.05)], 0.5, 0.5), null);
  const rgba = ditherRGBA({ w: 1, h: 1, data: Uint8ClampedArray.from([9, 8, 7, 128]) }, { w: 16, h: 16 }); let on = 0; for (let i = 0; i < 256; i++) on += rgba.data[i * 4 + 3] ? 1 : 0;
  assert.ok(Math.abs(on / 256 - 0.5) < 0.05, 'a layer alpha is its density');
});

test('tag hues: a small fixed palette, stable by name, distinct within a set; the chips use the same', () => {
  const a = tagColors(['canine', 'penis', 'knot']), b = tagColors(['knot', 'canine', 'penis']);
  assert.deepEqual(a, b, 'the order of the names does not matter'); assert.equal(new Set(Object.values(a)).size, 3, 'three tags, three hues'); assert.ok(Object.values(a).every((c) => TAG_HUES.includes(c)));
  assert.deepEqual(tagColors(['canine', 'penis', 'knot']), a, 'stable between calls'); assert.equal(tagColors(['canine'])['canine'], tagColors(['canine', 'zzz'])['canine'] === a.canine ? a.canine : tagColors(['canine']).canine);
  assert.equal(new Set(Object.values(tagColors(TAG_HUES.map((_, i) => 't' + i)))).size, TAG_HUES.length, 'up to the palette size all distinct');
});

test('the layer strip: a plain list (one entry per layer); the reserved skeleton entry draws nothing and is not shown; coverage marks unpainted body', () => {
  assert.deepEqual(LAYERS.map((l) => l.id), ['heat', 'tags', 'cover', 'color', 'skeleton']);
  assert.deepEqual(shownLayers().map((l) => [l.id, l.label]), [['heat', 'Heat'], ['tags', 'Tags'], ['cover', 'Coverage'], ['color', 'Color']], 'no placeholder cell for the skeleton');
  assert.deepEqual(shownLayers([...LAYERS, { id: 'x', label: 'X', pixels: () => null }]).map((l) => l.id).at(-1), 'x', 'adding a layer is one entry');
  const x = { heat: H, solo: '', painted: [], rgbOf: () => [9, 9, 9], holeRgb: [1, 1, 1] };
  assert.ok(LAYERS[0].pixels({ ...x, grid: { w: 8, h: 4 } }) && LAYERS[1].pixels({ ...x, grid: { w: 8, h: 4 } }), 'heat and tags draw from the one answer');
  assert.deepEqual(layerChips('heat', H).map((c) => c.id), ['p:torso', 'p:head']); assert.deepEqual(layerChips('tags', H).map((c) => c.id), ['t:abs']); assert.deepEqual(layerChips('cover', H), []);
  // coverage: painted cell 0 (its part color), body found by the head at cell 1 with no paint (the hole color)
  const body = { parts: { torso: { w: 2, h: 1, map: [255, 255], score: 1 } } };
  const c = coveragePixels([{ w: 2, h: 1, a: Float32Array.from([1, 0]), rgb: [5, 6, 7] }], body, [200, 0, 100]);
  assert.deepEqual([...c.data], [5, 6, 7, 255, 200, 0, 100, 255]); assert.equal(c.body, true);
  const dc = LAYERS[2].pixels({ painted: [{ w: 2, h: 1, a: Float32Array.from([1, 0]), rgb: [5, 6, 7] }], heat: body, holeRgb: [200, 0, 100], absent: new Set(), grid: { w: 32, h: 16 } }), tally = {};
  for (let i = 0; i < 32 * 16; i++) { const k = dc.data.slice(i * 4, i * 4 + 4).join(','); tally[k] = (tally[k] || 0) + 1; }
  assert.deepEqual(Object.keys(tally).sort(), ['0,0,0,0', '200,0,100,255', '5,6,7,255'], 'coverage: painted dots, the hole solid, nothing mixed'); assert.equal(tally['200,0,100,255'], 256, 'the hole is solid');
  const only = coveragePixels([{ w: 2, h: 1, a: Float32Array.from([1, 0]), rgb: [5, 6, 7] }], { parts: {} }, [200, 0, 100]);
  assert.deepEqual([...only.data], [5, 6, 7, 255, 0, 0, 0, 0]); assert.equal(only.body, false, 'no head: painted regions only');
});

const fsBackend = () => ({
  async listDir(d) { return readdirSync(d).map((name) => { const p = join(d, name), s = statSync(p); return { name, path: p, is_dir: s.isDirectory(), size: s.size, mtime_ms: Math.round(s.mtimeMs) }; }); },
  async readText(p) { return readFileSync(p, 'utf8'); },
  async writeText(p, t) { if (!existsSync(join(p, '..'))) { const x = new Error('not_found'); x.code = 'not_found'; throw x; } writeFileSync(p, t); },
  async makeDir(p) { mkdirSync(p, { recursive: true }); },
  async remove(p) { rmSync(p); },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the request: debounced after the picture settles, a newer picture drops the older answer, a stroke asks again only when the models\' input changed', async () => {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  const root = mkdtempSync(join(tmpdir(), 'painter-heat-')), imgs = join(root, 'images'), data = join(root, 'data');
  mkdirSync(imgs); mkdirSync(data);
  for (const n of ['a.png', 'b.png', 'c.png']) writeFileSync(join(imgs, n), 'not decoded');
  const be = { ...fsBackend(), async readBytes(p) { return new Uint8Array(readFileSync(p)); }, async appPaths() { return { data_dir: data }; }, mediaUrl: (p) => p };
  const vals = { 'labeling.shuffle': false };
  const real = { settings: { get: (k, d) => (k in vals ? vals[k] : d), set: (k, v) => { vals[k] = v; } }, backend: be, doc: { scenes: [] }, labeling: null, mode: 'edit',
    commands: { keysFor: () => [], setGate() {} }, toast: () => {}, player: { pause() {}, timeMs: 0 } };
  const ws = new LabelWorkspace(real);
  assert.ok(await ws.enter(imgs));
  const asked = [];
  let answer = (req) => ({ result: { heat: { parts: {}, tags: { abs: { w: 1, h: 1, map: [200], p: 0.7 } } }, ms: 50 } });
  ws.heatJob = async (req) => { asked.push(req.image.split(/[\\/]/).pop()); await sleep(40); return answer(req); };
  ws.setLayers(true);
  await sleep(HEAT_MS / 3);
  await ws.next(); await ws.next();   // fast presses: only the picture the owner stops on is asked
  await sleep(HEAT_MS + 150);
  assert.deepEqual(asked, ['a.png', 'c.png'], 'on at once for the picture on screen, then one for the picture the owner stops on, none for the one passed: ' + asked);
  assert.equal(ws.heat.key, ws.current.key); assert.ok(ws.heat.tags.abs && Number.isFinite(ws.heat.ms));
  // a stroke that changes nothing the models read: no new request
  const G = ws.G; G.pickPart('torso'); G.begin(0.3, 0.3, false); G.move(0.4, 0.3); G.end();
  await sleep(1200);
  assert.deepEqual(asked, ['a.png', 'c.png'], 'painting a part: the models read the same picture');
  // a newer picture while a request is out: its answer is dropped
  answer = (req) => ({ result: { heat: { parts: { torso: { w: 1, h: 1, map: [255], score: 0.9 } }, tags: {} }, ms: 50 } });
  ws.heatJob = async (req) => { asked.push(req.image.split(/[\\/]/).pop()); await sleep(200); return answer(req); };
  await ws.prev(); await sleep(HEAT_MS + 30);
  await ws.prev(); await sleep(HEAT_MS + 400);
  assert.equal(ws.heat?.key, ws.current.key, 'the answer shown is the picture on screen\'s');
  ws.pickLayer('heat'); assert.equal(ws.layer, 'heat'); ws.pickLayer('heat'); assert.equal(ws.layer, '', 'click again: off');
  ws.pickLayer('tags'); ws.pickLayer('cover'); assert.equal(ws.layer, 'cover', 'one layer on the picture at a time');
  ws.setLayers(false); assert.equal(ws.heat, null);
  await ws.leave();
});

test('hover solo: a chip under the pointer or focus solos, leaving restores; the selected layer and the click solo never move', () => {
  const ws = new LabelWorkspace({ settings: { get: (k, d) => d, set() {} }, doc: { scenes: [] }, mode: 'edit', commands: { keysFor: () => [], setGate() {} }, toast() {} });
  ws.pickLayer('heat'); ws.heatSolo = 'p:head';
  ws.hoverChip('p:torso');
  assert.equal(ws.hoverSolo, 'p:torso'); assert.equal(ws.layer, 'heat'); assert.equal(ws.heatSolo, 'p:head');
  ws.leaveChip('p:head'); assert.equal(ws.hoverSolo, 'p:torso', 'another chip\'s leave does not clear it');
  ws.leaveChip('p:torso'); assert.equal(ws.hoverSolo, ''); assert.equal(ws.layer, 'heat'); assert.equal(ws.heatSolo, 'p:head');
  ws.hoverChip('p:torso'); ws.pickLayer('tags'); assert.equal(ws.hoverSolo, '', 'a layer change drops it');
});
