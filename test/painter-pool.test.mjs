// The mask chain's train pool (features/labeling/pool.js): staged items, the partial label a commit writes (merged, refused over the
// owner's painting, never complete), its provenance through the label file's own round trip, the counts. Synthetic masks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normPool, stage, unstage, staged, stagedIds, poolGroup, mergeIntoLabel, islandItems, planAdds, commitItems, undoItems, POOL_FROM } from '../src/features/labeling/pool.js';
import { parseLabel, makeLabel } from '../src/features/labeling/labels.js';
import { encodeMask } from '../src/features/tracking/groups.js';

const sq = (w, h, x0, y0, x1, y1) => { const a = new Float32Array(w * h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 1; return encodeMask({ w, h, a }); };
const item = (part, key = 'k1', extra = {}) => ({ dataset: 'v3', key, image: 'C:/d/' + key + '.png', part, mask: sq(32, 18, 4, 4, 12, 12), recipe: 'abc', features: 'taggerine', at: 5, ...extra });

test('staging: one item per picture and part (a new one replaces it), removed by id', () => {
  let p = stage([], item('balls'));
  p = stage(p, item('balls', 'k1', { recipe: 'new' }));
  assert.equal(p.length, 1); assert.equal(p[0].recipe, 'new');
  p = stage(p, item('penis')); p = stage(p, item('balls', 'k2')); p = stage(p, { ...item('balls', 'k3'), dataset: 'v2' });
  assert.ok(staged(p, 'v3', 'k2', 'balls')); assert.ok(!staged(p, 'v3', 'k2', 'penis'));
  assert.equal(unstage(p, ['v3|k1|balls']).length, 3);
  assert.deepEqual(normPool([{ key: 'x' }, null, item('tail')]).map((x) => x.part), ['tail']);
});

test('commit: merged into the label (its groups kept), refused over the owner\'s painting, never complete, provenance kept on save', () => {
  const painted = { name: 'c1_penis', who: 'c1', part: 'penis', mask: sq(32, 18, 0, 0, 4, 4), source: 'user', t_ms: 0 };
  const before = makeLabel({ image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180, groups: [painted] });
  const r = mergeIntoLabel(before, item('balls'), { image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180 });
  assert.equal(r.reason, '');
  assert.deepEqual(r.label.groups.map((g) => g.name), ['c1_penis', 'c1_balls'], 'the painted group kept, the new one added');
  assert.ok(!r.label.complete, 'a partial label: the rest of the picture says nothing');
  const back = parseLabel(JSON.stringify(r.label)), g = back.groups.find((x) => x.part === 'balls');
  assert.equal(g.source, 'user', 'trained on (seeder.py takes source user or none)');
  assert.equal(g.from, POOL_FROM); assert.deepEqual(g.chain, { recipe: 'abc', features: 'taggerine', at: 5 });
  assert.ok(g.poly?.length >= 3 && g.mask.rle.length);
  assert.equal(mergeIntoLabel(back, item('penis'), {}).reason, '', 'a penis painted elsewhere does not block this island');
  const again = mergeIntoLabel(back, item('penis', 'k1', { mask: sq(32, 18, 0, 0, 5, 5) }), {});
  assert.match(again.reason, /c1_penis is already painted there/, 'refused where it lies in the painted penis');
  assert.equal(again.label, back, 'refused: the label untouched');
  const fresh = mergeIntoLabel(null, item('tail', 'k9'), { image: 'C:/d/k9.png', key: 'k9', w: 640, h: 360 });
  assert.deepEqual([fresh.label.key, fresh.label.w, fresh.label.groups.length], ['k9', 640, 1], 'an unlabeled picture gets a label of its own');
  const was = makeLabel({ image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180, groups: [painted], complete: true });
  assert.equal(mergeIntoLabel(was, item('balls'), {}).label.complete, true, "his own 'fully labeled' stays his");
  assert.equal(poolGroup(item('hand')).side, 'l', 'a paired part: its side');
});

test('undo of a commit restores the label file exactly (the label read before is written back)', () => {
  const before = makeLabel({ image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180, groups: [{ name: 'c2_head', part: 'head', who: 'c2', mask: sq(32, 18, 0, 0, 2, 2) }], now: 7 });
  const text = JSON.stringify(before);
  mergeIntoLabel(before, item('balls'), {});
  assert.equal(JSON.stringify(before), text, 'merging never mutates the label it read');
});

test('a staged section commits on its owner as the Alt brush stores it: clipped to the owner\'s mask', async () => {
  const { sectionOf, maskOf } = await import('../src/features/tracking/groups.js');
  const g = poolGroup(item('penis', 'k1', { section: { id: 'knot', ...sq(32, 18, 10, 6, 16, 10) } })), size = { w: 32, h: 18 };
  const sec = sectionOf(g, size), own = maskOf(g, size).a;
  assert.ok(sec.some((x) => x >= 0.5), 'the knot is on the group');
  assert.ok(sec.every((x, i) => x < 0.5 || own[i] >= 0.5), 'nothing outside its owner');
  assert.equal(poolGroup(item('tail', 'k1', { section: { id: 'knot', ...sq(32, 18, 4, 4, 6, 6) } })).knot, undefined, 'a part without that section: none');
});

const maskOf2 = (w, h, boxes) => { const v = new Float32Array(w * h); for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) v[y * w + x] = 1; return { w, h, v, cell: 1 }; };
const base = (part) => ({ dataset: 'v3', key: 'k1', image: 'C:/d/k1.png', part, recipe: 'r', features: null, at: 1 });

test('a result with several islands stages one item per island, named as the painter names proposals; each its own tile and id', () => {
  const two = maskOf2(32, 18, [[2, 2, 8, 8], [20, 2, 26, 8]]);
  const t = islandItems(base('thigh'), { mask: two });
  assert.deepEqual(t.items.map((x) => x.name), ['c1_thigh_l', 'c1_thigh_r'], 'a paired part: the other side for the second');
  assert.deepEqual(islandItems(base('tail'), { mask: maskOf2(32, 18, [[2, 2, 8, 8], [20, 2, 26, 8], [2, 12, 6, 16]]) }).items.map((x) => x.name), ['c1_tail', 'c1_tail2', 'c1_tail3'], 'several instances: numbered');
  let p = stage([], t.items);
  assert.equal(p.length, 2); assert.equal(new Set(p.map((x) => x.id)).size, 2);
  assert.ok(staged(p, 'v3', 'k1', 'thigh')); assert.equal(stagedIds(p, 'v3', 'k1', 'thigh').length, 2);
  p = stage(p, islandItems(base('thigh'), { mask: maskOf2(32, 18, [[2, 2, 8, 8]]) }).items);
  assert.equal(p.length, 1, 'restaging the picture and part replaces its islands');
  const m = mergeIntoLabel(null, t.items[1], { image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180 });
  assert.equal(m.label.groups[0].name, 'c1_thigh_r');
});

test('refusal per island: a painted left thigh refuses the island it covers, never the right one', () => {
  const two = maskOf2(32, 18, [[2, 2, 8, 8], [20, 2, 26, 8]]), left = { name: 'c1_thigh_l', part: 'thigh', w: 32, h: 18, a: maskOf2(32, 18, [[1, 1, 9, 9]]).v };
  const t = islandItems(base('thigh'), { mask: two }, [left]);
  assert.deepEqual(t.refused, ['c1_thigh_l']);
  assert.deepEqual(t.items.map((x) => x.name), ['c1_thigh_r'], 'the right one stages, named past the painted left');
  const label = makeLabel({ image: 'C:/d/k1.png', key: 'k1', w: 320, h: 180, groups: [{ name: 'c1_thigh_l', who: 'c1', part: 'thigh', side: 'l', mask: encodeMask({ w: 32, h: 18, a: left.a }) }] });
  const r = mergeIntoLabel(label, t.items[0], {});
  assert.equal(r.reason, ''); assert.deepEqual(r.label.groups.map((g) => g.name), ['c1_thigh_l', 'c1_thigh_r']);
});

// an in-memory file API (readBytes, exists, writeBytes, stat, remove) and label store
function fakeFiles(init = {}) {
  const files = new Map(Object.entries(init)), t = { now: 1000 };
  return { files, be: {
    readBytes: async (p) => { if (!files.has(p)) throw new Error('no file'); return files.get(p).bytes; },
    exists: async (p) => files.has(p),
    writeBytes: async (p, bytes) => { files.set(p, { bytes, mtime_ms: ++t.now }); },
    stat: async (p) => ({ exists: files.has(p), size: files.get(p)?.bytes.length ?? 0, mtime_ms: files.get(p)?.mtime_ms ?? 0 }),
    remove: async (p) => { files.delete(p); },
  } };
}
const fakeStore = () => { const m = new Map(); return { m, read: async (k) => m.get(k) ?? null, write: async (l) => { m.set(l.key, l); }, remove: async (k) => { m.delete(k); } }; };

test('a scratch picture: staging writes nothing; commit copies it into the folder under its content hash and labels it; undo removes exactly those', async () => {
  const { files, be } = fakeFiles({ 'C:/scratch/a.PNG': { bytes: new Uint8Array([1, 2, 3]), mtime_ms: 5 }, 'D:/set/old.png': { bytes: new Uint8Array([9]), mtime_ms: 6 } });
  const store = fakeStore(), its = islandItems({ ...base('tail'), key: 'img:a', image: 'C:/scratch/a.PNG', scratch: true }, { mask: maskOf2(32, 18, [[2, 2, 8, 8], [20, 2, 26, 8]]) }).items;
  const pool = stage([], its);
  assert.equal(files.size, 2, 'staged: nothing written');
  const plan = await planAdds(be, 'D:/set', pool);
  const p = plan.get('C:/scratch/a.PNG');
  assert.match(p.name, /^scratch_[0-9a-f]{16}\.png$/); assert.equal(p.dest, 'D:/set/' + p.name); assert.equal(p.have, false);
  const r = await commitItems(pool, { be, store, plan, imageOf: () => null, sizeOf: async () => ({ w: 320, h: 180 }), labeled: new Set(['iold']) });
  assert.deepEqual(r.refused, []); assert.deepEqual(r.added, [p.dest], 'one copy for both islands');
  assert.deepEqual([...files.get(p.dest).bytes], [1, 2, 3]);
  const key = r.listed[0] && (await import('../src/features/labeling/labels.js')).imageKey(r.listed[0]);
  assert.deepEqual(store.m.get(key).groups.map((g) => g.name), ['c1_tail', 'c1_tail2'], 'its partial label, as a dataset picture\'s');
  assert.equal(store.m.get(key).image, p.dest);
  assert.ok(r.labeled.has(key) && r.labeled.has('iold'));
  const again = await planAdds(be, 'D:/set', pool);
  assert.equal(again.get('C:/scratch/a.PNG').have, true, 'the same picture is never copied twice');
  const { gone } = await undoItems({ entries: r.entries, added: r.added }, { be, store });
  assert.deepEqual(gone, [key]); assert.equal(store.m.size, 0);
  assert.deepEqual([...files.keys()].sort(), ['C:/scratch/a.PNG', 'D:/set/old.png'], 'only the added picture is removed');
});

test('undo after the owner saved a committed picture again: his label and its copied picture stay', async () => {
  const { files, be } = fakeFiles({ 'C:/scratch/a.PNG': { bytes: new Uint8Array([1, 2, 3]), mtime_ms: 5 } });
  const store = fakeStore(), pool = stage([], islandItems({ ...base('tail'), key: 'img:a', image: 'C:/scratch/a.PNG', scratch: true }, { mask: maskOf2(32, 18, [[2, 2, 8, 8]]) }).items);
  const plan = await planAdds(be, 'D:/set', pool), dest = plan.get('C:/scratch/a.PNG').dest;
  const r = await commitItems(pool, { be, store, plan, imageOf: () => null, sizeOf: async () => ({ w: 320, h: 180 }) });
  const key = r.entries[0].key, his = { ...store.m.get(key), groups: [], savedAt: 2 };
  store.m.set(key, his);   // he edited and saved it since
  const u = await undoItems({ entries: r.entries, added: r.added }, { be, store });
  assert.deepEqual(u, { gone: [], kept: [key], removed: [] });
  assert.equal(store.m.get(key), his);
  assert.ok(files.has(dest), 'the copied picture stays with his label');
});
