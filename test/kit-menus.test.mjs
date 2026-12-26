// The menus family's pure parts: option flattening, ComboBox filtering and match emphasis, alignment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flatOptions, filterOptions, splitMatch, isRow, autoAlign, searchItems, searchKey, menuColumns, headsFor, trailHeads } from '../src/ui/kit/menus.js';

const opts = [{ value: 1, label: 'Smooth' }, { value: 2, label: 'Simplify' }, { value: 3, label: 'Remove smooth' }];

test('flatOptions: groups flatten, plain options pass', () => {
  assert.deepEqual(flatOptions([{ label: 'A', options: [opts[0]] }, opts[1]]).map((o) => o.value), [1, 2]);
});

test('filterOptions: prefix matches first, then contains, case-insensitive; empty keeps all', () => {
  assert.deepEqual(filterOptions(opts, 'SMOO').map((o) => o.value), [1, 3]);
  assert.deepEqual(filterOptions(opts, 'oth').map((o) => o.value), [1, 3]);
  assert.equal(filterOptions(opts, '  ').length, 3);
  assert.deepEqual(filterOptions(opts, 'x', () => true).map((o) => o.value), [1, 2, 3]);
});

test('splitMatch: emphasizes the first occurrence', () => {
  assert.deepEqual(splitMatch('Remove smooth', 'SMO'), ['Remove ', 'smo', 'oth']);
  assert.deepEqual(splitMatch('Smooth', 'zz'), ['Smooth', '', '']);
  assert.deepEqual(splitMatch('Smooth', ''), ['Smooth', '', '']);
});

test('isRow', () => {
  assert.equal(isRow({ separator: true }), false);
  assert.equal(isRow({ section: 'View' }), false);
  assert.equal(isRow({ label: 'Cut' }), true);
});

test('autoAlign: flips start/end at the viewport edge only when the other side fits', () => {
  assert.equal(autoAlign('bottom-start', { x: 900, width: 0 }, 200, 1000), 'bottom-end');
  assert.equal(autoAlign('bottom-start', { x: 100, width: 0 }, 200, 1000), 'bottom-start');
  assert.equal(autoAlign('bottom-end', { x: 50, width: 40 }, 200, 1000), 'bottom-start');
  assert.equal(autoAlign('bottom-start', { x: 100, width: 0 }, 2000, 1000), 'bottom-start', 'neither fits: keep');
  assert.equal(autoAlign('right-start', { x: 900, width: 0 }, 200, 1000), 'right-start');
});

test('searchItems: one search across every submenu, with where each entry lives', () => {
  const items = [{ label: 'Action', items: [{ label: 'Anal', items: [{ label: 'anal penetration', run() {} }] }, { label: 'Presenting', items: [{ label: 'Wiggle', run() {} }] }] }, { label: 'Camera move', items: [{ label: 'Pan', run() {} }] }];
  assert.deepEqual(searchItems(items, 'anal').map((i) => [i.label, i.detail]), [['anal penetration', 'Action › Anal']]);
  assert.deepEqual(searchItems(items, 'pan').map((i) => i.label), ['Pan']);   // substring match: "penetration" has no "pan"
  assert.deepEqual(searchItems(items, ''), []);
  // a whole keyword ranks above one that only contains it (SYNONYMS sex -> vaginal penetration, thighjob's label "thigh sex")
  const kw = [{ label: 'Thighjob', keywords: 'thigh sex', run() {} }, { label: 'Vaginal penetration', keywords: 'vaginal sex, sex', run() {} }, { label: 'Sexy', run() {} }];
  assert.deepEqual(searchItems(kw, 'sex').map((i) => i.label), ['Sexy', 'Vaginal penetration', 'Thighjob']);
});

test('searchKey: which keys the search takes', () => {
  assert.equal(searchKey('an', 'a', true), 'ana');            // printable keys append
  assert.equal(searchKey('', ' ', true), null);               // space with no query still activates
  assert.equal(searchKey('a', ' ', true), 'a ');
  assert.equal(searchKey('ab', 'Backspace', true), 'a');      // Backspace edits
  assert.equal(searchKey('', 'Backspace', true), null);
  assert.equal(searchKey('ab', 'Escape', true), '');          // Escape clears a query...
  assert.equal(searchKey('', 'Escape', true), null);          // ...and with none the menu closes
  assert.equal(searchKey('ab', 'a', false), null);            // a modified key is not ours
  assert.equal(searchKey('ab', 'Enter', true), null);
});

test('MenuList: a menu without search keeps its typeahead', () => {
  const src = readFileSync(new URL('../src/ui/kit/MenuList.svelte', import.meta.url), 'utf8');
  assert.match(src, /if \(!search && plain[\s\S]{0,80}typeahead\(k,/);
});

test('menuColumns: a gutter only when a row of that panel has something in it', () => {
  assert.deepEqual(menuColumns([{ label: 'a' }, { section: 'S' }, { separator: true }]), { gutters: 0, subs: false });
  assert.deepEqual(menuColumns([{ label: 'a', checked: false }]), { gutters: 1, subs: false }, 'an unchecked row keeps the gutter');
  assert.deepEqual(menuColumns([{ label: 'a', items: [{ label: 'b', icon: 'cut', checked: true }] }]), { gutters: 0, subs: true }, 'a submenu\'s icons are its own');
  assert.equal(menuColumns([{ label: 'a', color: 'red' }, { label: 'b', checked: true }]).gutters, 1, 'checks and icons on different rows share a column');
  assert.equal(menuColumns([{ label: 'a', icon: 'cut', checked: false }]).gutters, 2, 'one row with both needs two');
});

test('headsFor: a diagonal move into an open submenu, on either side', () => {
  const box = { left: 200, right: 400, top: 100, bottom: 300 };
  const a = { x: 100, y: 110 };
  assert.equal(headsFor(a, { x: 120, y: 130 }, box), true, 'down and right, inside the triangle');
  assert.equal(headsFor(a, { x: 104, y: 150 }, box), false, 'nearly straight down: the next row');
  assert.equal(headsFor(a, { x: 90, y: 112 }, box), false, 'away from it');
  assert.equal(headsFor(a, { x: 100, y: 112 }, box), false, 'no sideways move');
  const left = { left: 0, right: 50, top: 100, bottom: 300 };
  assert.equal(headsFor(a, { x: 80, y: 130 }, left), true, 'a submenu that opened to the left');
  assert.equal(headsFor(a, { x: 120, y: 130 }, left), false);
});

test('paw-c37q2: trailHeads reads the way over a stretch of travel, so a slow steep diagonal counts as much as a fast one', () => {
  // a list to the left of the row at (731, 608), as tall as the window: up to an entry near its top, a whole pixel at a time
  const box = { left: 444, right: 636, top: 89, bottom: 842 }, from = { x: 731, y: 608 }, to = { x: 560, y: 130 };
  for (const [name, b] of [['left', box], ['right', { left: 826, right: 1018, top: 89, bottom: 842 }]]) for (const steps of [500, 20]) {
    const end = name === 'left' ? to : { x: 902, y: 130 }, trail = [], seen = new Set();
    for (let i = 0; i <= steps; i++) {
      const p = { x: Math.round(from.x + ((end.x - from.x) * i) / steps), y: Math.round(from.y + ((end.y - from.y) * i) / steps) };
      if (name === 'left' ? p.x <= b.right : p.x >= b.left) break;
      trail.push(p); seen.add(trailHeads(trail, b));
    }
    assert.ok(seen.has(true) && !seen.has(false), `${name}, ${steps} steps: ${[...seen]}`);
    assert.ok(trail.length < 24, 'what lies behind is dropped');
  }
  const up = []; let i = 0;
  while (trailHeads(up, box) !== false) up.push({ x: 731, y: 608 - i++ });
  assert.ok(i <= 12, `straight up is told within ${i} px`);
  assert.equal(trailHeads([from], box), null, 'one place says nothing');
});
