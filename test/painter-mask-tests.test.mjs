// The mask chain's test set and scratch pictures (features/labeling/masktests.js, scratch.js, masktests.svelte.js): the store, the
// overlap, the drop and change marks, frame sampling, and the sheet's run on synthetic heat (no picture is ever read).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { normTests, toggleTest, snapshotRefs, snapshotScratch, dropNote, iouOf, maskMeasure, MAX_TESTS } from '../src/features/labeling/masktests.js';
import { normScratch, addScratch, sortDrop, sampleTimes, changeNote, imageItem, frameItem, itemName, MAX_SCRATCH } from '../src/features/labeling/scratch.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MT, MC;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MT = await server.ssrLoadModule('/src/features/labeling/masktests.svelte.js');
  MC = await server.ssrLoadModule('/src/features/labeling/maskchains.svelte.js');
});
after(() => server?.close());

test('the test set store: by key, capped, references per part kept only for pictures in the set', () => {
  let t = normTests(null);
  for (let i = 0; i < MAX_TESTS; i++) t = toggleTest(t, 'k' + i).tests;
  assert.equal(t.keys.length, MAX_TESTS);
  assert.match(toggleTest(t, 'more').reason, /24/);
  t = toggleTest(t, 'k3').tests;
  assert.ok(!t.keys.includes('k3'));
  t = snapshotRefs(t, 'torso', { k1: 0.7, k2: null, gone: 0.5 });
  assert.deepEqual(t.refs.torso, { k1: 0.7 });
  t = snapshotScratch(t, 'torso', { 'img:a.png': { islands: 2, area: 0.1 }, bad: { islands: 'x' } });
  assert.deepEqual(t.xrefs.torso, { 'img:a.png': { islands: 2, area: 0.1 } });
  assert.deepEqual(normTests(JSON.parse(JSON.stringify(t))), t, 'settings round trip');
  assert.deepEqual(normTests({ keys: ['a', 'a', 3, ''] }).keys, ['a']);
});

test('overlap and its marks: IoU against the painted part, none for an unlabeled picture; a drop under the reference', () => {
  const mask = { w: 4, h: 1, v: Float32Array.from([1, 1, 0, 0]) };
  assert.equal(iouOf(mask, [{ part: 'torso', w: 4, h: 1, a: Float32Array.from([0, 1, 1, 0]) }], 'torso'), 1 / 3);
  assert.equal(iouOf(mask, [{ part: 'hand', w: 4, h: 1, a: Float32Array.from([1, 1, 0, 0]) }], 'torso'), null);
  assert.equal(dropNote(0.55, 0.71), 'was 0.71, now 0.55');
  assert.equal(dropNote(0.70, 0.71), '', 'within the margin');
  assert.equal(dropNote(0.8, 0.71), '');
  assert.deepEqual(maskMeasure(mask, 1), { islands: 1, area: 0.5 });
});

test('scratch: images and frames by address, capped, drops sorted, frames sampled evenly, a change mark for unlabeled pictures', () => {
  const r = addScratch([], [imageItem('C:/x/a.png'), imageItem('C:/x/a.png'), frameItem('C:/v/c.mp4', 1234.4)]);
  assert.deepEqual(r.list.map((x) => x.id), ['img:C:/x/a.png', 'frm:C:/v/c.mp4@1234']);
  assert.equal(itemName(r.list[1]), 'c.mp4 @ 0:01.234');
  const many = addScratch([], Array.from({ length: MAX_SCRATCH + 3 }, (_, i) => imageItem(`p${i}.jpg`)));
  assert.equal(many.list.length, MAX_SCRATCH); assert.equal(many.refused, 3);
  const d = sortDrop(['a.PNG', 'b.mp4', 'c.txt', 'd.webp', 'e.MKV']);
  assert.deepEqual(d.images.map((x) => x.path), ['a.PNG', 'd.webp']); assert.deepEqual(d.videos, ['b.mp4', 'e.MKV']); assert.equal(d.ignored, 1);
  assert.deepEqual(sampleTimes(0, 8000, 4), [1000, 3000, 5000, 7000]);
  assert.deepEqual(sampleTimes(8000, 0, 2), [2000, 6000], 'a reversed range');
  assert.equal(sampleTimes(0, 1000, 999).length, MAX_SCRATCH);
  assert.deepEqual(sampleTimes(500, 500, 3), [500]);
  assert.equal(changeNote({ islands: 3, area: 0.1 }, { islands: 2, area: 0.1 }), 'islands were 2, now 3');
  assert.equal(changeNote({ islands: 2, area: 0.13 }, { islands: 2, area: 0.1 }), 'area +30% since the snapshot');
  assert.equal(changeNote({ islands: 2, area: 0.105 }, { islands: 2, area: 0.1 }), '');
  assert.equal(changeNote({ islands: 2, area: 0.1 }, undefined), '');
  assert.deepEqual(normScratch([{ kind: 'image', path: 'a.png' }, { kind: 'frame', video: 'v.mp4', t: 'x' }, null]).map((x) => x.id), ['img:a.png']);
});

// ---- the sheet on synthetic heat ----
function cone(w, h, cx, cy, r) {
  const map = new Array(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) map[y * w + x] = Math.round(255 * (1 - d / r)); }
  return map;
}
const fakeHeat = (cx) => ({ parts: { torso: { w: 16, h: 9, map: cone(16, 9, cx, 4, 4), score: 1 } }, tags: {} });
function fakeWs() {
  const s = {}, toasts = [];
  const real = { settings: { get: (k, d) => (k in s ? s[k] : d), set: (k, v) => { s[k] = JSON.parse(JSON.stringify(v)); } }, toast: (m) => toasts.push(m) };
  const ws = { real, maskOn: true, maskScratch: false, toasts, asked: [],
    images: [{ key: 'a', name: 'a.jpg', path: 'A' }, { key: 'b', name: 'b.jpg', path: 'B' }],
    readLabel: async (k) => (k === 'a' ? { w: 160, h: 90, groups: [] } : null),
    testHeat: async (im) => { ws.asked.push(im.key); return fakeHeat(im.key === 'b' ? 11 : 5); },
    scratchFrame: async (it) => 'F:' + it.id };
  ws.masks = new MC.MaskChains(real);
  ws.masks.setPart('torso');
  return ws;
}
// a fake clock for the sheet: timers wait in a list until fire() runs them; fire() then awaits the run they started
function fakeClock() {
  const timers = new Map();
  let id = 0;
  return {
    wait: (fn) => { timers.set(++id, fn); return id; },
    clear: (k) => { timers.delete(k); },
    tick: () => Promise.resolve(),
    get pending() { return timers.size; },
    async fire(T) { while (timers.size) { const fns = [...timers.values()]; timers.clear(); for (const fn of fns) fn(); await T.running; } },
  };
}

test('the sheet: heat read once per picture, the chain on every picture, debounced; scratch tiles marked on a change', async () => {
  const ws = fakeWs(), clock = fakeClock(), T = new MT.MaskTests(ws, clock);
  T.toggle('a'); T.toggle('b');
  T.addPaths(['C:/x/scratch.png', 'C:/v/clip.mp4']);
  assert.deepEqual(T.videos, ['C:/v/clip.mp4'], 'a video waits for frames');
  T.addFrames('C:/v/clip.mp4', [500]);
  assert.equal(T.scratch.length, 2);
  await T.fetch();
  await clock.fire(T);
  assert.deepEqual([...new Set(ws.asked)].sort(), ['a', 'b', 'frm:C:/v/clip.mp4@500', 'img:C:/x/scratch.png'], 'each picture once');
  const n0 = ws.asked.length;
  await T.fetch(); await clock.fire(T);
  assert.equal(ws.asked.length, n0, 'cached while the view is open');
  assert.equal(T.tiles.size, 4);
  assert.equal(T.tiles.get('a').islands, 1);
  assert.equal(T.tiles.get('img:C:/x/scratch.png').islands, 1);
  assert.ok(T.tests.xrefs.torso, 'the first scratch reference is taken by itself');
  // a tweak that empties the mask: the scratch tile is marked
  const thr = ws.masks.graph.nodes.find((n) => n.type === 'map.threshold').id;
  ws.masks.mutate('level', (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === thr ? { ...n, params: { ...n.params, level: 0.99 } } : n)) }));
  T.refresh(); T.refresh(); T.refresh();   // a drag: many changes, one run after the quiet
  assert.equal(clock.pending, 1, 'debounced: one timer waits');
  await clock.fire(T);
  assert.match(T.tiles.get('img:C:/x/scratch.png').drop, /islands were 1, now 0/);
  assert.equal(T.tiles.get('a').iou, null, 'no painted torso on a: no overlap figure');
  T.clearScratch();
  assert.equal(T.scratch.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(ws.real.settings.get('labeling.scratch'))), []);
  T.clear();
});

import { drawRandom } from '../src/features/labeling/masktests.js';

test('Random draw: without replacement, never a test picture, unlabeled first when there are enough', () => {
  const images = Array.from({ length: 30 }, (_, i) => ({ key: 'k' + i }));
  const labeled = new Set(images.slice(0, 15).map((im) => im.key)), exclude = new Set(['k20', 'k21']);
  let s = 7;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const r = drawRandom(images, { exclude, labeled, n: 10, rand });
  assert.equal(r.keys.length, 10); assert.equal(new Set(r.keys).size, 10, 'no repeats');
  assert.ok(r.keys.every((k) => !exclude.has(k) && !labeled.has(k)), 'unlabeled only: 13 are free');
  assert.equal(r.unlabeled, 10);
  const few = drawRandom(images, { exclude, labeled: new Set(images.slice(0, 25).map((im) => im.key)), n: 10, rand });
  assert.equal(few.unlabeled, 5, 'only 5 unlabeled: all of them, then labeled ones'); assert.equal(few.keys.length, 10);
  assert.equal(drawRandom(images.slice(0, 3), { n: 10, rand }).keys.length, 3);
});

test('All parts: after the shown part, every other edited part on the sheet, each kept for the tiles', async () => {
  const ws = fakeWs(), clock = fakeClock(), T = new MT.MaskTests(ws, clock);
  ws.testHeat = async (im) => ({ parts: { torso: { w: 16, h: 9, map: cone(16, 9, 5, 4, 4), score: 1 }, hand: { w: 16, h: 9, map: cone(16, 9, 12, 4, 3), score: 1 } }, tags: {} });
  ws.masks.setPart('hand'); ws.masks.mutate('edit', (g) => ({ ...g, name: 'hand edited' }));
  ws.masks.setPart('torso'); ws.masks.mutate('edit', (g) => ({ ...g, name: 'torso edited' }));
  T.toggle('a');
  T.setAll(true);
  await T.fetch();
  await clock.fire(T);
  assert.ok(T.byPart.has('torso') && T.byPart.has('hand') && !T.allProgress);
  assert.ok(T.byPart.get('hand').get('a'), 'the hand chain ran on the test picture');
  T.drawRandom(() => 0);
  assert.deepEqual(T.random, ['b'], 'the one picture not in the test set');
  T.keep('b');
  assert.ok(T.has('b') && !T.random.length);
  T.clear();
});
