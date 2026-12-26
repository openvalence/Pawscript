import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hydraLayers, actsWhy, cellEdges, STRONG_A, FAINT_A } from '../src/features/hydra/view.js';

const grid = (w, h, on) => ({ w, h, map: Array.from({ length: w * h }, (_, i) => (on.includes(i) ? 255 : 0)) });
// hydra_view's answer for one frame (synthetic): penis seeds a region, anal_penetration names the act, wallpaper does neither
const RES = {
  device: 'cuda', ms: 80, grid: [4, 3],
  tags: [
    { tag: 'penis', p: 0.93, strong: true, part: 'penis', box: [0.25, 0, 0.5, 0.67], heat: grid(4, 3, [1, 2, 5]) },
    { tag: 'anal_penetration', p: 0.88, strong: true, part: null, box: [0, 0, 0.5, 0.5], heat: grid(4, 3, [0]) },
    { tag: 'wallpaper', p: 0.6, strong: true, part: null, box: [0.5, 0.5, 0.5, 0.5], heat: grid(4, 3, [11]) },
    { tag: 'solo', p: 0.8, strong: true, part: null, box: null },
    { tag: 'broken', p: 0.7, part: null, box: [0, 0], heat: { w: 4, h: 3, map: [1] } },
  ],
  parts: { penis: { ...grid(4, 3, [1, 2]), score: 0.93, peak: [0.4, 0.2], cells: 2 } },
};
const SHOT = { start_ms: 0, end_ms: 5000, describe: { tags: [{ tag: 'anal_penetration', score: 0.91 }, { tag: 'anal', score: 0.95 }, { tag: 'tail', score: 0.3 }], summary: { acts: ['anal_penetration'], positions: [], views: [] } } };

test('the act line names each act chip and the describe tags that gave it', () => {
  const acts = actsWhy(SHOT.describe, null);
  const by = Object.fromEntries(acts.map((a) => [a.id, a.by.map((b) => b.tag)]));
  assert.deepEqual(Object.keys(by), ['anal', 'penetration']);
  assert.deepEqual(by.anal, ['anal_penetration', 'anal']);
  assert.deepEqual(by.penetration, ['anal_penetration']);
  assert.ok(!acts.flatMap((a) => a.by).some((b) => b.tag === 'tail'), 'under MIN_SCORE names nothing');
  assert.deepEqual(actsWhy(null, null), []);
  assert.deepEqual(actsWhy(null, [{ t0: 0, t1: 10, kind: 'pan' }]), [], 'a camera kind from camera.py is not Hydra');
});

test('tags that name an act or seed a part are strong, the rest faint and drawn first', () => {
  const L = hydraLayers(RES, SHOT);
  assert.equal(L.described, true);
  assert.deepEqual(L.heats.map((h) => [h.tag, h.alpha]), [['wallpaper', FAINT_A], ['penis', STRONG_A], ['anal_penetration', STRONG_A]]);
  assert.equal(L.heats.find((h) => h.tag === 'penis').key, 'penis', 'tinted by its part');
  assert.equal(L.heats.find((h) => h.tag === 'anal_penetration').key, null, 'no part: the tag color');
  assert.deepEqual(L.boxes.map((b) => [b.tag, b.drive]), [['penis', true], ['anal_penetration', true], ['wallpaper', false]], 'no box, a bad box: none');
  assert.equal(L.regions.length, 1);
  assert.deepEqual(L.regions[0].peak, [0.4, 0.2]);
});

test('without a describe nothing names an act; without an answer nothing is drawn', () => {
  const L = hydraLayers(RES, { start_ms: 0, end_ms: 10 });
  assert.equal(L.described, false);
  assert.deepEqual(L.acts, []);
  assert.deepEqual(L.heats.filter((h) => h.alpha === STRONG_A).map((h) => h.tag), ['penis'], 'the seeding part still drives');
  const E = hydraLayers(null, SHOT);
  assert.deepEqual([E.heats, E.boxes, E.regions], [[], [], []]);
  assert.equal(E.acts.length, 2, 'the act line needs only the describe');
});

test('cell edges trace the outline of the on cells', () => {
  assert.deepEqual(cellEdges([255], 1, 1), [[0, 0, 1, 0], [0, 1, 1, 1], [0, 0, 0, 1], [1, 0, 1, 1]]);
  const two = cellEdges([255, 255, 0, 0], 2, 2);
  assert.equal(two.length, 6, 'the shared edge between two on cells is not drawn');
  assert.ok(!two.some(([a, , c]) => a === 0.5 && c === 0.5), 'no inner vertical edge');
  assert.deepEqual(cellEdges([0, 100], 2, 1), [], 'under the on level: nothing');
});
