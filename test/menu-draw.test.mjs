// paw-kdh5j: the drawings in a menu's rows (src/ui/kit/menus.js drawLater): one job a frame, in the order he reads them, none
// once the menu is closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawLater } from '../src/ui/kit/menus.js';

const clock = () => { const q = []; return { frame: (f) => q.push(f), step: () => { const l = q.splice(0); l.forEach((f) => f()); return l.length; } }; };

test('drawLater: nothing at once, one a frame, the playing row first, then top to bottom; an opened submenu goes before the rest', () => {
  const { frame, step } = clock(), seen = [], add = (n, o) => drawLater(() => seen.push(n), { frame, ...o });
  add('a'); add('b', { first: true }); add('c'); add('d');
  assert.deepEqual(seen, []);
  step(); assert.deepEqual(seen, ['b']);
  step(); assert.deepEqual(seen, ['b', 'a']);
  add('s1', { level: 1 }); add('s2', { level: 1, first: true });
  while (step());
  assert.deepEqual(seen, ['b', 'a', 's2', 's1', 'c', 'd']);
  add('again');
  assert.equal(step(), 1, 'idle, then one timer again');
  assert.equal(seen.at(-1), 'again');
  while (step());
});

test('drawLater: canceled (the menu closed) nothing more runs, and a menu opened right after still gets one a frame', () => {
  const { frame, step } = clock(), seen = [], stops = ['a', 'b', 'c'].map((n) => drawLater(() => seen.push(n), { frame }));
  step();
  stops.forEach((f) => f());
  drawLater(() => seen.push('d'), { frame }); drawLater(() => seen.push('e'), { frame });
  step(); assert.deepEqual(seen, ['a', 'd']);
  while (step());
  assert.deepEqual(seen, ['a', 'd', 'e']);
});

test('drawLater: a drawing that throws does not stop the others', () => {
  const { frame, step } = clock(), seen = [];
  drawLater(() => { throw new Error('x'); }, { frame }); drawLater(() => seen.push('b'), { frame });
  assert.throws(step);
  while (step());
  assert.deepEqual(seen, ['b']);
});
