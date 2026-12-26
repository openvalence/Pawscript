// The mask chain's compare row and the picture window's view layers (features/labeling/masktests.js, heat.js, masktests.svelte.js):
// which pictures, the regions of interest, the shared ROI view math, persistence, the layer rules. Synthetic data only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { normCompare, toggleCompare, randomRow, normLayout, regionsOf, roiRegions, roiAt, cellMatrix, zoomLinked, panLinked, wheelFactor, heldRegions,
  LINKED, WHOLE, ROI_MARGIN, COMPARE_MAX, tileCaption } from '../src/features/labeling/masktests.js';
import { normView, viewOfMode, viewLayers, viewRasters, stackRGBA, invertCells, viewPixels, VIEW_DEFAULT } from '../src/features/labeling/heat.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MT, MC;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MT = await server.ssrLoadModule('/src/features/labeling/masktests.svelte.js');
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
});
after(() => server?.close());

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

test('the row store: unique ids, capped at six, a full row refuses; the layout is one of three', () => {
  assert.deepEqual(normCompare({ ids: ['a', 'a', 3, '', 'b'] }).ids, ['a', 'b']);
  assert.equal(normCompare({ ids: 'abcdefgh'.split('') }).ids.length, COMPARE_MAX);
  assert.deepEqual(normCompare(null).ids, []);
  let ids = [];
  for (const k of 'abcdef') ids = toggleCompare(ids, k).ids;
  assert.match(toggleCompare(ids, 'g').reason, /6/);
  assert.deepEqual(toggleCompare(ids, 'c').ids, ['a', 'b', 'd', 'e', 'f']);
  assert.equal(normLayout('compare'), 'compare');
  assert.equal(normLayout('grid'), 'single');
});

test('Random row: the test set and scratch first, the folder tops it up with unlabeled pictures first', () => {
  const images = Array.from({ length: 20 }, (_, i) => ({ key: 'k' + i }));
  const full = randomRow({ pool: ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'], images, rand: seeded() });
  assert.equal(full.length, 5); assert.ok(full.every((k) => ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].includes(k)), 'enough in the pool: no folder pick');
  const labeled = new Set(images.slice(0, 18).map((im) => im.key));
  const few = randomRow({ pool: ['k1', 'img:C:/x.png'], images, labeled, rand: seeded(3) });
  assert.equal(few.length, 5); assert.equal(new Set(few).size, 5);
  assert.deepEqual(few.slice(0, 2).sort(), ['img:C:/x.png', 'k1']);
  assert.ok(few.includes('k18') && few.includes('k19'), 'the two unlabeled ones come before labeled ones');
});

test('regions of interest: painted part first, then the result, then the heat; largest region first', () => {
  const W = 8, H = 4, grid = (cells) => { const a = new Float32Array(W * H); for (const [x, y] of cells) a[y * W + x] = 1; return a; };
  const big = [[0, 0], [1, 0], [0, 1], [1, 1]], small = [[6, 3]];
  const painted = [{ part: 'penis', w: W, h: H, a: grid([...small, ...big]) }, { part: 'torso', w: W, h: H, a: grid([[4, 2]]) }];
  const mask = { w: W, h: H, v: grid([[5, 0]]) }, heat = { w: 4, h: 2, map: [0, 200, 90, 0, 0, 0, 0, 0] };
  const p = roiRegions({ painted, mask, heat }, 'penis');
  assert.equal(p.source, 'painted');
  assert.deepEqual(p.regions.map((r) => r.n), [4, 1], 'the bigger one first');
  assert.deepEqual([p.regions[0].x0, p.regions[0].y0, p.regions[0].x1, p.regions[0].y1], [0, 0, 2 / W, 2 / H]);
  const r = roiRegions({ painted, mask, heat }, 'hand');
  assert.equal(r.source, 'result'); assert.equal(r.regions[0].x0, 5 / W);
  const h = roiRegions({ painted: [], mask: { w: W, h: H, v: new Float32Array(W * H) }, heat }, 'hand');
  assert.equal(h.source, 'heat'); assert.deepEqual(h.regions.map((x) => [x.x0, x.x1]), [[0.25, 0.5]], 'cells at half the peak or more');
  assert.deepEqual(roiRegions({}, 'hand'), { source: '', regions: [] });
  assert.equal(roiAt([], 0), WHOLE, 'no ROI: the whole picture');
  assert.equal(roiAt(p.regions, 3), p.regions[1], 'stepping wraps');
  assert.equal(roiAt(p.regions, 0, 'picture'), WHOLE);
  assert.equal(regionsOf(3, 1, (i) => i !== 1).length, 2, '4-connected');
});

test('the ROI holds still during an edit unless painted; it moves again once the edit settles', () => {
  const prev = { source: 'result', regions: [{ x0: 0 }] }, next = { source: 'result', regions: [{ x0: 0.5 }] };
  assert.equal(heldRegions(prev, next, true), prev);
  assert.equal(heldRegions(prev, next, false), next);
  assert.equal(heldRegions({ source: 'heat', regions: [] }, next, true).source, 'heat', 'a result landing mid edit does not reframe');
  assert.equal(heldRegions({ source: 'painted', regions: [] }, next, true), next);
  assert.equal(heldRegions(null, next, true), next);
});

test('the shared view: each cell frames its ROI with the margin, zoom is the ROI share, a pan moves every cell the same ROI share', () => {
  const roiA = { x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.6 }, roiB = { x0: 0.5, y0: 0.1, x1: 0.9, y1: 0.3 };
  const A = [200, 150, 1600, 900], B = [200, 150, 800, 800];   // cell w, h, picture w, h
  const center = (roi, [, , vw, vh]) => [((roi.x0 + roi.x1) / 2) * vw, ((roi.y0 + roi.y1) / 2) * vh];
  const at = (m, [x, y]) => [m.a * x + m.e, m.d * y + m.f];
  const m0 = cellMatrix(LINKED, roiA, ...A);
  const [cx, cy] = at(m0, center(roiA, A));
  near(cx, 100); near(cy, 75);
  near(Math.max(m0.rw * m0.s / 200, m0.rh * m0.s / 150), 1 / (1 + 2 * ROI_MARGIN), 1e-9);   // the ROI fills the cell but the margin
  const z2 = { ...LINKED, z: 2 }, ma = cellMatrix(z2, roiA, ...A), mb = cellMatrix(z2, roiB, ...B), fb = cellMatrix(LINKED, roiB, ...B);
  near(ma.s / m0.s, 2); near(mb.s / fb.s, 2, 1e-9);
  // zoom about a point keeps that picture point under the pointer
  const zoomed = zoomLinked(LINKED, roiA, ...A, 30, 40, 1.7), m1 = cellMatrix(zoomed, roiA, ...A);
  const px = [(30 - m0.e) / m0.s, (40 - m0.f) / m0.s];
  const back = at(m1, px);
  near(back[0], 30, 1e-6); near(back[1], 40, 1e-6); near(zoomed.z, 1.7);
  // a pan in cell A moves cell B by the same share of its own ROI
  const panned = panLinked(LINKED, roiA, ...A, 20, -10), pa = cellMatrix(panned, roiA, ...A), pb = cellMatrix(panned, roiB, ...B);
  near((pa.e - m0.e) / (m0.s * m0.rw), (pb.e - fb.e) / (fb.s * fb.rw), 1e-9);
  near(pa.e - m0.e, 20, 1e-9); near(pa.f - m0.f, -10, 1e-9);
  // no ROI: the whole picture fits, no margin
  const mw = cellMatrix(LINKED, WHOLE, ...A);
  near(mw.s, Math.min(200 / 1600, 150 / 900));
});

test('the wheel: Shift fine, Ctrl snaps to the next power of two', () => {
  assert.ok(Math.abs(Math.log(wheelFactor(1, -100, { shift: true }))) < Math.abs(Math.log(wheelFactor(1, -100))));
  near(1.3 * wheelFactor(1.3, -100, { ctrl: true }), 2);
  near(3 * wheelFactor(3, 100, { ctrl: true }), 2);
  near(0.5 * wheelFactor(0.5, -1, { ctrl: true }), 1);
});

test('view layers: every old mode is a combination, the stored mode rewritten as one; overlay opacity; stack; invert', () => {
  assert.deepEqual(normView(null), { ...VIEW_DEFAULT });
  assert.deepEqual(viewLayers(viewOfMode('dither')), ['dither']);
  assert.deepEqual(viewLayers(viewOfMode('overlay')), ['overlay']);
  assert.deepEqual(viewOfMode('overlay'), { ...VIEW_DEFAULT }, 'the usual pick becomes the refined default');
  assert.ok(viewOfMode('outline').edge && !viewLayers(viewOfMode('outline')).length);
  assert.deepEqual(viewLayers(viewOfMode('mask')), ['mask']);
  assert.deepEqual(viewLayers(viewOfMode('over')), ['over']);
  assert.deepEqual(viewLayers(viewOfMode('heat')), ['heat']);
  assert.deepEqual(viewLayers({ base: 'heat', dim: true, fill: 'dither' }), ['heat', 'over', 'dither'], 'bottom first');
  assert.equal(normView({ opacity: 7, fill: 'zebra', edge: 'yes' }).opacity, 1);
  assert.equal(normView({ fill: 'zebra' }).fill, VIEW_DEFAULT.fill);
  const v = new Float32Array(4); v[1] = 1; v[2] = 1;
  const m = { w: 2, h: 2, v };
  assert.equal(viewPixels(m, 'overlay', [9, 9, 9], null, null, null, 0.25).data[7], Math.round(255 * 0.25));
  assert.equal(viewPixels(m, 'none', [9, 9, 9]).data.every((x) => x === 0), true);
  const rs = viewRasters(m, normView({ fill: 'overlay', opacity: 0.5, dim: true }), [200, 0, 0]);
  assert.equal(rs.length, 2);
  const s = stackRGBA(rs);
  assert.deepEqual([...s.data.slice(4, 8)], [200, 0, 0, 128], 'inside: the tint only');
  assert.deepEqual([...s.data.slice(0, 4)], [0, 0, 0, 255], 'outside: dimmed');
  const big = { w: 4, h: 2, data: new Uint8ClampedArray(32) }, small = { w: 2, h: 1, data: Uint8ClampedArray.from([0, 0, 255, 255, 0, 0, 0, 0]) };
  const st = stackRGBA([big, small]);
  assert.equal(st.w, 4); assert.deepEqual([...st.data.slice(4, 8)], [0, 0, 255, 255], 'nearest sampled up'); assert.equal(st.data[11], 0);
  assert.equal(stackRGBA([]), null);
  const inv = invertCells(m);
  assert.deepEqual([...inv.data.slice(4, 8)], [255, 255, 255, 255]); assert.deepEqual([...inv.data.slice(0, 4)], [0, 0, 0, 0]);
  assert.equal(viewRasters(m, normView({ fill: 'none', edge: true }), [1, 1, 1]).length, 0, 'edge alone: no raster');
  assert.equal(tileCaption(null), 'waiting');
});

// ---- the row through the sheet's machinery ----
const cone = (cx) => { const map = new Array(16 * 9).fill(0); for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - cx, y - 4); if (d < 4) map[y * 16 + x] = Math.round(255 * (1 - d / 4)); } return map; };
function fakeWs() {
  const s = {};
  const real = { settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } }, toast: () => {} };
  const ws = { real, maskOn: true, maskScratch: false, asked: [], shown: -1,
    images: ['a', 'b', 'c'].map((key) => ({ key, name: key + '.jpg', path: key.toUpperCase() })),
    readLabel: async () => null,
    testHeat: async (im) => { ws.asked.push(im.key); return { parts: { torso: { w: 16, h: 9, map: cone(6), score: 1 } }, tags: {} }; },
    picturePixels: async (path) => ({ w: 2, h: 1, data: new Uint8ClampedArray(8), path }),
    scratchFrame: async () => null, show(i) { ws.shown = i; } };
  ws.masks = new MC.MaskChains(real);
  ws.masks.setPart('torso');
  return ws;
}
const clock = () => { const t = new Map(); let id = 0; return { wait: (fn) => { t.set(++id, fn); return id; }, clear: (k) => t.delete(k), tick: () => Promise.resolve(), async fire(T) { while (t.size) { const f = [...t.values()]; t.clear(); for (const fn of f) fn(); await T.running; } } }; };

test('the row: stored, read first, evaluated with the sheet, every picture with its pixels; a click shows it', async () => {
  const ws = fakeWs(), c = clock(), T = new MT.MaskTests(ws, c);
  T.toggleCompare('c');
  T.toggle('a');
  assert.deepEqual(ws.real.settings.get('labeling.maskCompare'), { ids: ['c'] });
  await T.fetch(); await c.fire(T);
  assert.equal(ws.asked[0], 'c', 'the row is read first');
  assert.deepEqual(T.ids.slice(0, 2), ['c', 'a']);
  assert.ok(T.tiles.get('c')?.mask, 'a folder picture in the row runs with the sheet');
  assert.ok(T.hasPixels('c') && T.hasPixels('a'), 'pixels for every picture');
  const src = T.roiSources('c', 'torso');
  assert.ok(src.mask && src.heat);
  assert.equal(roiRegions(src, 'torso').source, 'result');
  T.open('c');
  assert.equal(ws.shown, 2);
  const again = new MT.MaskTests(ws, clock());
  assert.deepEqual(again.compare.ids, ['c'], 'the row comes back from settings');
  T.randomCompare(seeded());
  assert.equal(T.compare.ids.length, 3, 'only three pictures in this folder');
  T.clear();
});

test('a Picture source chain reads each picture\'s own pixels on the sheet', async () => {
  const ws = fakeWs(), c = clock(), T = new MT.MaskTests(ws, c);
  T.addPaths(['C:/x/one.png']);
  await T.fetch(); await c.fire(T);
  assert.equal(T.currentArgs.pixels?.path, 'C:/x/one.png', 'the scratch picture on screen has its pixels too');
  T.clear();
});
