// kit dockwin.js: a window floating in a container, docking to its sides (the painter's picture window over the mask chain).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampRect, resizeRect, snapSide, dockLayout, undock, toggleDock, dropAt, normWin, DEFAULT_WIN, MIN_WIN } from '../src/ui/kit/dockwin.js';

test('clamp: never off screen, never under the minimum, never bigger than the container', () => {
  assert.deepEqual(clampRect({ x: -50, y: 900, w: 300, h: 200 }, 800, 600), { x: 0, y: 400, w: 300, h: 200 });
  assert.deepEqual(clampRect({ x: 700, y: 10, w: 50, h: 20 }, 800, 600), { x: 600, y: 10, w: MIN_WIN.w, h: MIN_WIN.h });
  assert.deepEqual(clampRect({ x: 10, y: 10, w: 2000, h: 2000 }, 800, 600), { x: 0, y: 0, w: 800, h: 600 });
  assert.deepEqual(clampRect({ x: 10, y: 10, w: 300, h: 300 }, 100, 80), { x: 0, y: 0, w: 100, h: 80 }, 'a tiny container: the window fits it');
});

test('resize from an edge or a corner keeps the opposite edge', () => {
  const r = { x: 100, y: 100, w: 300, h: 200 };
  assert.deepEqual(resizeRect(r, 'se', 20, 10), { x: 100, y: 100, w: 320, h: 210 });
  assert.deepEqual(resizeRect(r, 'nw', 20, 10), { x: 120, y: 110, w: 280, h: 190 });
  assert.deepEqual(resizeRect(r, 'w', 250, 0), { x: 400 - MIN_WIN.w, y: 100, w: MIN_WIN.w, h: 200 }, 'the right edge stays at 400');
});

test('snap zones: the nearest edge within the zone, else none', () => {
  assert.equal(snapSide(5, 300, 800, 600), 'left');
  assert.equal(snapSide(790, 300, 800, 600), 'right');
  assert.equal(snapSide(400, 10, 800, 600), 'top');
  assert.equal(snapSide(400, 595, 800, 600), 'bottom');
  assert.equal(snapSide(4, 10, 800, 600), 'left', 'a corner: the nearer edge');
  assert.equal(snapSide(400, 300, 800, 600), null);
});

test('dock layout: the pane, the 1 px divider and the rest cover the container; sizes kept sane', () => {
  const W = 1000, H = 600;
  const r = dockLayout({ ...DEFAULT_WIN, dock: 'right', size: 400 }, W, H);
  assert.deepEqual(r.win, { x: 600, y: 0, w: 400, h: 600 });
  assert.deepEqual(r.divider, { x: 599, y: 0, w: 1, h: 600, orient: 'v' });
  assert.deepEqual(r.rest, { x: 0, y: 0, w: 599, h: 600 });
  const t = dockLayout({ ...DEFAULT_WIN, dock: 'top', size: 250 }, W, H);
  assert.equal(t.win.h + t.divider.h + t.rest.h, H);
  assert.equal(t.rest.y, 251);
  assert.equal(dockLayout({ ...DEFAULT_WIN, dock: 'left', size: 5000 }, W, H).win.w, W - 240 - 1, 'the rest keeps its minimum');
  assert.equal(dockLayout({ ...DEFAULT_WIN, dock: 'bottom', size: 10 }, W, H).win.h, 160, 'the pane keeps its minimum');
  const f = dockLayout({ ...DEFAULT_WIN, x: 5000, y: -20 }, W, H);
  assert.equal(f.rest.w, W); assert.equal(f.divider, null);
  assert.ok(f.win.x + f.win.w <= W && f.win.y >= 0, 'a floating window is clamped');
});

test('docking gestures: drop at an edge docks, drag away floats under the pointer, double-click toggles', () => {
  const s = { ...DEFAULT_WIN, w: 400, h: 300 };
  const d = dropAt(s, 'left', 1000, 600);
  assert.equal(d.dock, 'left'); assert.equal(d.last, 'left');
  const u = undock(d, 500, 200, 0.25, 10);
  assert.equal(u.dock, 'float'); assert.equal(u.x, 400); assert.equal(u.y, 190);
  assert.equal(toggleDock(u).dock, 'left', 'back to the last side');
  assert.equal(toggleDock(d).dock, 'float');
  assert.deepEqual(dropAt({ ...s, x: 2000 }, null, 1000, 600).x, 600, 'a floating drop is clamped');
  assert.deepEqual(normWin({ dock: 'diagonal', x: 'a' }), { ...DEFAULT_WIN, dock: 'float' });
});
