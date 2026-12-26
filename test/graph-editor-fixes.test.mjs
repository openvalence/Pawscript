// Regressions on the real (mask chain) catalog: search ranking, inspector value types, repeated paste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMaskCatalog } from '../src/lib/graph/nodes/map.js';
import { rank } from '../src/features/graph/editor/fuzzy.js';
import { paletteItems } from '../src/features/graph/editor/cards.js';
import { pasteSpot, plural } from '../src/features/graph/editor/clipboard.js';

const reg = createMaskCatalog();
const items = paletteItems(reg.list());

test('typing a node\'s exact title places that node first', () => {
  assert.equal(rank('islands', items)[0].type, 'map.islands');
  assert.equal(rank('Islands', items)[0].type, 'map.islands');
  for (const it of items.filter((x) => !x.variant).slice(0, 400)) {
    if (it.title.trim().split(/\s+/).length < 2) continue;
    const top = rank(it.title, items)[0];
    assert.equal(top.title.toLowerCase(), it.title.toLowerCase(), `"${it.title}" ranked "${top.title}" first`);
  }
});

test('repeated paste at one spot steps down-right; moving the pointer starts over', () => {
  let a = pasteSpot(null, 520, 540, 40);
  assert.deepEqual([a.x, a.y], [520, 540]);
  a = pasteSpot(a.state, 520, 540, 40);
  assert.deepEqual([a.x, a.y], [560, 580]);
  a = pasteSpot(a.state, 520, 540, 40);
  assert.deepEqual([a.x, a.y], [600, 620]);
  a = pasteSpot(a.state, 100, 100, 40);
  assert.deepEqual([a.x, a.y], [100, 100]);
  assert.equal(plural(1, 'node'), '1 node');
  assert.equal(plural(3, 'node'), '3 nodes');
});
