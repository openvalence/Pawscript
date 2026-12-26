// The card guesses' per-character cache (cards.js allGuesses `cache`): a character's From paint and attention are computed again only when
// its own regions, the picture, its card or the tag evidence From paint reads change; a stroke on one character leaves the other's results
// the same objects, a stroke on an unnamed group recomputes none, and the answers equal the uncached ones. Generated pictures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const C = await import('../src/features/tracking/cards.js');
const GJ = await import('../src/features/tracking/groups.js');

const size = { w: 32, h: 24 };
/** A picture 64 x 48: four colored quarters. */
function picture() {
  const w = 64, h = 48, data = new Uint8ClampedArray(w * h * 4), cols = [[150, 88, 42], [235, 220, 190], [138, 143, 152], [210, 80, 110]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = cols[(x < w / 2 ? 0 : 1) + (y < h / 2 ? 0 : 2)], i = (y * w + x) * 4; data.set([...c, 255], i); }
  return { w, h, data };
}
const box = (name, x0, y0, x1, y1) => { const a = new Float32Array(size.w * size.h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * size.w + x] = 1; return { name, mask: GJ.encodeMask({ ...size, a }) }; };
const regions = (groups) => Object.fromEntries(['c1', 'c2'].map((w) => [w, C.regionsOf(groups, w, size, GJ.maskOf, GJ.decodeMask)]).filter(([, r]) => r.length));
const cams = { anthro: { w: 8, h: 6, map: Array.from({ length: 48 }, (_, k) => ((k % 8) < 4 ? 220 : 40)), p: 0.8 } };
const args = (groups, img, cache, extra = {}) => ({ roster: ['c1', 'c2'], cards: {}, swaps: [], scores: { anthro: 0.8 }, cams, regions: regions(groups), img, cache, ...extra });

test('regionsOf gives the same mask objects for the same group objects (the cache keys on them)', () => {
  const g = [box('c1_torso', 2, 2, 12, 10), box('c2_torso', 18, 2, 30, 10)];
  const a = C.regionsOf(g, 'c1', size, GJ.maskOf, GJ.decodeMask), b = C.regionsOf(g, 'c1', size, GJ.maskOf, GJ.decodeMask);
  assert.equal(a[0].mask, b[0].mask);
  assert.notEqual(C.regionsOf([{ ...g[0] }], 'c1', size, GJ.maskOf, GJ.decodeMask)[0].mask, a[0].mask, 'a new group object: decoded again');
});

test('same regions: nothing recomputed; one character\'s stroke recomputes only its own; an unnamed stroke none; answers as uncached', () => {
  const img = picture(), cache = {};
  let groups = [box('c1_torso', 2, 2, 12, 10), box('c1_thigh_l', 2, 13, 12, 22), box('c2_torso', 18, 2, 30, 10), box('c2_thigh_l', 18, 13, 30, 22)];
  const first = C.allGuesses(args(groups, img, cache)), p1 = cache.paint.c1.out, p2 = cache.paint.c2.out, a1 = cache.att.c1.means, a2 = cache.att.c2.means;
  assert.deepEqual(first, C.allGuesses(args(groups, img, null)), 'the cache changes no answer');
  C.allGuesses(args(groups, img, cache));
  assert.equal(cache.paint.c1.out, p1); assert.equal(cache.paint.c2.out, p2); assert.equal(cache.att.c1.means, a1); assert.equal(cache.att.c2.means, a2);
  groups = [...groups, box('unassigned_1', 13, 11, 17, 13)];   // a stroke on an unnamed group
  C.allGuesses(args(groups, img, cache));
  assert.equal(cache.paint.c1.out, p1); assert.equal(cache.paint.c2.out, p2, 'an unnamed group: neither recomputed');
  groups = [...groups, box('c1_tail', 26, 16, 31, 23)];   // a stroke on Bottom, over Top's colors
  const after = C.allGuesses(args(groups, img, cache));
  assert.notEqual(cache.paint.c1.out, p1, 'Bottom recomputed'); assert.notEqual(cache.att.c1.means, a1);
  assert.equal(cache.paint.c2.out, p2, 'Top\'s From paint: the same object'); assert.equal(cache.att.c2.means, a2, 'Top\'s attention means: the same object');
  assert.deepEqual(after, C.allGuesses(args(groups, img, null)), 'still the uncached answer (the attention shares re-normalized)');
});

test('the picture, the card and the tag evidence From paint reads invalidate; other tags do not', () => {
  const img = picture(), cache = {}, groups = [box('c1_torso', 2, 2, 12, 10), box('c1_hand_l', 2, 13, 6, 18)];
  C.allGuesses(args(groups, img, cache)); const p = cache.paint.c1.out;
  C.allGuesses(args(groups, img, cache, { scores: { anthro: 0.8, feral: 0.3 } }));
  assert.equal(cache.paint.c1.out, p, 'a tag From paint does not read: kept');
  C.allGuesses(args(groups, img, cache, { scores: { anthro: 0.8, gloves: 0.9 } }));
  assert.notEqual(cache.paint.c1.out, p, 'gloves cover the hand: recomputed');
  const q = cache.paint.c1.out;
  C.allGuesses(args(groups, img, cache, { scores: { anthro: 0.8, gloves: 0.9 }, cards: { c1: { shaft: 'tapered' } } }));
  assert.notEqual(cache.paint.c1.out, q, 'its card changed: recomputed');
  C.allGuesses(args(groups, picture(), cache, { scores: { anthro: 0.8, gloves: 0.9 }, cards: { c1: { shaft: 'tapered' } } }));
  assert.notEqual(cache.paint.c1.out, q, 'another picture: recomputed');
});
