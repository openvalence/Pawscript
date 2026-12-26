import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// draw() reads `order` when a group is active: declared later it throws there and the overlay stops repainting until a stroke starts
test('GroupsOverlay draw: order is declared before actK reads it', () => {
  const s = readFileSync(new URL('../src/features/tracking/GroupsOverlay.svelte', import.meta.url), 'utf8');
  const o = s.indexOf('const order = list.map'), a = s.indexOf('const actK = ');
  assert.ok(o > 0 && a > 0 && o < a);
});

// the peel's vertical axis reads lastY: never assigned, every move read as "down"
test('GroupsOverlay peel: the pointer move records both axes', () => {
  const s = readFileSync(new URL('../src/features/tracking/GroupsOverlay.svelte', import.meta.url), 'utf8');
  assert.match(s, /lastX = e\.clientX; lastY = e\.clientY;/);
});
