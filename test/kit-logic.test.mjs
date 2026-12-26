// The kit's pure parts: placement, keyboard navigation, typeahead, shortcut display, number math, the
// virtual-list window, split clamping and the param schema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeClear, place, tabRun, toastSpot } from '../src/ui/kit/position.js';
import { nextIndex, createTypeahead } from '../src/ui/kit/focus.js';
import { formatShortcut, shortcutText, parseShortcut } from '../src/ui/kit/keys.js';
import { snap, nudge, scrub, parseNumber, formatNumber, decimalsOf, windowRange, scrollToRow, fraction } from '../src/ui/kit/math.js';
import { coerce, defaultsOf, normalizeValues, groupsOf, stepOf, isDefault } from '../src/ui/kit/params.js';
import { SERIES } from '../src/ui/kit/tokens.js';
import { mayShowTip, keepTip, MAX_HOVER_MS } from '../src/ui/kit/tooltip.js';

const VP = { width: 1000, height: 800 };
const box = (x, y, width = 100, height = 24) => ({ x, y, width, height });

test('place: below, aligned to the anchor start', () => {
  const p = place({ anchor: box(100, 100), float: { width: 200, height: 150 }, viewport: VP, placement: 'bottom-start', offset: 4 });
  assert.deepEqual([p.x, p.y, p.placement], [100, 128, 'bottom-start']);
  assert.equal(p.maxHeight, 800 - 124 - 4 - 8);
});

test('place: flips to the top when the bottom is short and the top has more room', () => {
  const p = place({ anchor: box(100, 700), float: { width: 200, height: 150 }, viewport: VP, placement: 'bottom-start', offset: 4 });
  assert.equal(p.side, 'top');
  assert.equal(p.y, 700 - 4 - 150);
});

test('place: stays on its side when neither side fits and it has more room', () => {
  const p = place({ anchor: box(100, 300), float: { width: 200, height: 700 }, viewport: VP, placement: 'bottom-start' });
  assert.equal(p.side, 'bottom');
  assert.ok(p.maxHeight < 700, 'reports the room so the caller can cap it');
});

test('place: shifts along the cross axis to stay inside the viewport', () => {
  const p = place({ anchor: box(950, 100, 40), float: { width: 200, height: 100 }, viewport: VP, placement: 'bottom-start', padding: 8 });
  assert.equal(p.x, 1000 - 200 - 8);
  const q = place({ anchor: box(-50, 100, 40), float: { width: 200, height: 100 }, viewport: VP, placement: 'bottom-end', padding: 8 });
  assert.equal(q.x, 8);
});

test('place: right side for submenus, flipping left at the edge; centered tooltips', () => {
  const sub = place({ anchor: box(850, 200, 140, 24), float: { width: 180, height: 200 }, viewport: VP, placement: 'right-start', offset: 0 });
  assert.equal(sub.side, 'left');
  assert.equal(sub.x, 850 - 180);
  assert.equal(sub.y, 200);
  const tip = place({ anchor: box(400, 400, 24, 24), float: { width: 80, height: 20 }, viewport: VP, placement: 'top', offset: 6 });
  assert.deepEqual([tip.x, tip.y, tip.placement], [372, 374, 'top']);
});

test('place: a point anchor (context menu) opens down-right, up-left near the corner', () => {
  const p = place({ anchor: { x: 990, y: 790, width: 0, height: 0 }, float: { width: 200, height: 300 }, viewport: VP, placement: 'bottom-start', offset: 0 });
  assert.equal(p.side, 'top');
  assert.equal(p.x, 792);
});

test('nextIndex: arrows, wrap, Home/End, disabled items skipped', () => {
  const dis = (i) => i === 2;
  assert.equal(nextIndex(5, 1, 'ArrowDown', { disabled: dis }), 3);
  assert.equal(nextIndex(5, 4, 'ArrowDown'), 0);
  assert.equal(nextIndex(5, 4, 'ArrowDown', { loop: false }), 4);
  assert.equal(nextIndex(5, 0, 'ArrowUp'), 4);
  assert.equal(nextIndex(5, -1, 'ArrowDown'), 0);
  assert.equal(nextIndex(5, -1, 'ArrowUp'), 4);
  assert.equal(nextIndex(5, 3, 'Home', { disabled: (i) => i === 0 }), 1);
  assert.equal(nextIndex(5, 0, 'End', { disabled: (i) => i === 4 }), 3);
  assert.equal(nextIndex(5, 0, 'ArrowRight'), null, 'horizontal keys ignored by a vertical list');
  assert.equal(nextIndex(5, 0, 'ArrowRight', { orientation: 'horizontal' }), 1);
  assert.equal(nextIndex(50, 5, 'PageDown'), 15);
  assert.equal(nextIndex(50, 45, 'PageDown'), 49);
  assert.equal(nextIndex(3, 0, 'ArrowDown', { disabled: () => true }), 0, 'all disabled: stays');
});

test('typeahead: prefix search, repeated letter cycles, buffer resets after the timeout', () => {
  let t = 0;
  const ta = createTypeahead({ now: () => t, timeout: 500 });
  const L = ['Apple', 'Banana', 'Blueberry', 'Cherry', 'Bean'];
  assert.equal(ta('b', L, 0), 1);
  t += 100; assert.equal(ta('l', L, 1), 2, '"bl" -> Blueberry');
  t += 1000; assert.equal(ta('b', L, 2), 4, 'fresh "b" after Blueberry -> Bean');
  t += 100; assert.equal(ta('b', L, 4), 1, '"bb" cycles to the next b');
  t += 1000; assert.equal(ta('z', L, 0), null);
  t += 1000; assert.equal(ta(' ', L, 0), null, 'a lone space is not a search');
  assert.equal(ta('ArrowDown', L, 0), null);
});

test('shortcuts: platform display, order, chords, aliases', () => {
  assert.deepEqual(formatShortcut('Ctrl+Shift+Z', 'pc'), [['Ctrl', 'Shift', 'Z']]);
  assert.deepEqual(formatShortcut('Shift+Ctrl+z', 'pc'), [['Ctrl', 'Shift', 'Z']]);
  assert.deepEqual(formatShortcut('Ctrl+Shift+Z', 'mac'), [['⇧', '⌘', 'Z']]);
  assert.deepEqual(formatShortcut('Alt+Control+Mod+K', 'mac'), [['⌃', '⌥', '⌘', 'K']]);
  assert.deepEqual(formatShortcut('Shift+ArrowLeft', 'pc'), [['Shift', '←']]);
  assert.deepEqual(formatShortcut('Ctrl+K Ctrl+S', 'pc'), [['Ctrl', 'K'], ['Ctrl', 'S']]);
  assert.deepEqual(formatShortcut('Ctrl++', 'pc'), [['Ctrl', '+']]);
  assert.deepEqual(formatShortcut('Space', 'pc'), [['Space']]);
  assert.deepEqual(formatShortcut('Delete', 'mac'), [['⌦']]);
  assert.equal(shortcutText('Ctrl+Shift+Z', 'pc'), 'Ctrl+Shift+Z');
  assert.equal(shortcutText('Ctrl+Shift+Z', 'mac'), '⇧⌘Z');
  assert.deepEqual(parseShortcut('Cmd+Option+F1'), [{ mods: ['Ctrl', 'Alt'], key: 'F1' }]);
});

test('numbers: snap to the grid from min, clamp, no float noise', () => {
  assert.equal(snap(0.30000000000000004, { step: 0.1 }), 0.3);
  assert.equal(snap(7, { min: 1, step: 2 }), 7);
  assert.equal(snap(6, { min: 1, step: 2 }), 7, 'grid starts at min (6 is halfway, rounds up)');
  assert.equal(snap(100, { min: 0, max: 9, step: 2 }), 8, 'last grid point inside max');
  assert.equal(snap(-5, { min: 0, max: 10 }), 0);
  assert.equal(decimalsOf(0.25), 2);
  assert.equal(decimalsOf(1e-7), 7);
  assert.equal(decimalsOf(5), 0);
});

test('numbers: nudge, Shift fine x0.1, Ctrl to the next line of the snap grid, PageUp coarse x10 (Blender logic)', () => {
  const o = { min: 0, max: 100, step: 1 };
  assert.equal(nudge(5, 1, o), 6);
  assert.equal(nudge(5, -1, o, { shiftKey: true }), 4.9);
  assert.equal(nudge(5, 1, o, { coarse: true }), 15);
  assert.equal(nudge(99, 1, o, { coarse: true }), 100);
  assert.equal(nudge(5, 1, o, { ctrlKey: true }), 10, 'range 100: grid 10');
  assert.equal(nudge(10, 1, o, { ctrlKey: true }), 20);
  assert.equal(nudge(10, -1, o, { ctrlKey: true }), 0);
  assert.equal(nudge(12, 1, { min: 0, max: 50, step: 1 }, { ctrlKey: true }), 20, 'range 50: grid 10');
  assert.equal(nudge(120, 1, { min: 0, max: 1000, step: 1 }, { ctrlKey: true }), 200, 'range 1000: grid 100');
  assert.equal(nudge(5, 1, { step: 1 }, { ctrlKey: true }), 6, 'no finite range: a plain step');
  assert.equal(nudge(0.2, 1, { step: 0.1 }), 0.3);
  assert.equal(nudge(NaN, 1, o), 1);
});

test('numbers: scrub follows the pointer, coarse and fine, clamped', () => {
  const o = { min: 0, max: 100, step: 1, pxPerStep: 4 };
  assert.equal(scrub(50, 40, o), 60);
  assert.equal(scrub(50, 40, o, { shiftKey: true }), 51, 'Shift: a tenth of the rate');
  assert.equal(scrub(50, 28, o, { ctrlKey: true }), 60, 'Ctrl: onto the grid of 10');
  assert.equal(scrub(50, 2, o), 51, 'half a step rounds');
  assert.equal(scrub(0.5, 4, { step: 0.05, pxPerStep: 4 }), 0.55);
});

test('numbers: parse what people type, format for display', () => {
  assert.equal(parseNumber('12'), 12);
  assert.equal(parseNumber(' -3.5 '), -3.5);
  assert.equal(parseNumber('1,5'), 1.5);
  assert.equal(parseNumber('−2'), -2);
  assert.equal(parseNumber('40 ms'), 40);
  assert.equal(parseNumber('.5'), 0.5);
  assert.equal(parseNumber('+7'), 7);
  assert.ok(Number.isNaN(parseNumber('2+2')), 'no expressions');
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.equal(formatNumber(1.5, { step: 0.01 }), '1.50');
  assert.equal(formatNumber(-0.0001, { step: 0.1 }), '0.0');
  assert.equal(formatNumber(NaN), '');
  assert.equal(fraction(25, 0, 100), 0.25);
  assert.equal(fraction(5, 5, 5), 0);
});

test('virtual window: only visible rows plus overscan, 100 000 rows', () => {
  assert.deepEqual(windowRange(0, 240, 24, 100000, 5), { start: 0, end: 16 });
  const r = windowRange(24 * 50000, 240, 24, 100000, 5);
  assert.deepEqual(r, { start: 49995, end: 50016 });
  assert.deepEqual(windowRange(24 * 99995, 240, 24, 100000, 5), { start: 99990, end: 100000 });
  assert.deepEqual(windowRange(0, 240, 24, 0), { start: 0, end: 0 });
  assert.equal(scrollToRow(20, 0, 240, 24), 24 * 21 - 240);
  assert.equal(scrollToRow(2, 240, 240, 24), 48);
  assert.equal(scrollToRow(12, 240, 240, 24), 240);
});

const SCHEMA = [
  { key: 'speed', label: 'Speed', type: 'float', default: 1.25, min: 0.25, max: 4, step: 0.05, unit: '×', group: 'Timing' },
  { key: 'count', label: 'Count', type: 'int', default: 4, min: 1, max: 16, group: 'Timing' },
  { key: 'invert', label: 'Invert', type: 'bool', default: false },
  { key: 'shape', label: 'Shape', type: 'choice', default: 'sine', choices: ['sine', 'saw', { value: 'sq', label: 'Square' }], group: 'Shape' },
  { key: 'depth', label: 'Depth', type: 'number', default: 50, min: 0, max: 100 },
];

test('params: coerce types, ranges and choices', () => {
  const [speed, count, invert, shape] = SCHEMA;
  assert.equal(coerce(speed, 9), 4);
  assert.equal(coerce(speed, '0.5'), 0.5);
  assert.equal(coerce(speed, 'x'), 1.25);
  assert.equal(coerce(count, 3.6), 4);
  assert.equal(coerce(count, 0), 1);
  assert.equal(coerce(invert, 'true'), true);
  assert.equal(coerce(invert, undefined), false);
  assert.equal(coerce(shape, 'sq'), 'sq');
  assert.equal(coerce(shape, 'triangle'), 'sine');
  assert.equal(stepOf(SCHEMA[4]), 1);
  assert.equal(stepOf({ type: 'float', min: 0, max: 1 }), 0.01);
  assert.equal(stepOf(count), 1);
});

test('params: defaults, normalization keeps unknown keys, grouping in order', () => {
  assert.deepEqual(defaultsOf(SCHEMA), { speed: 1.25, count: 4, invert: false, shape: 'sine', depth: 50 });
  assert.deepEqual(normalizeValues(SCHEMA, { count: 99, extra: 'kept' }), { speed: 1.25, count: 16, invert: false, shape: 'sine', depth: 50, extra: 'kept' });
  assert.deepEqual(groupsOf(SCHEMA).map((g) => [g.name, g.params.length]), [['Timing', 2], ['', 2], ['Shape', 1]]);
  assert.equal(isDefault(SCHEMA[0], 1.25), true);
  assert.equal(isDefault(SCHEMA[0], 1.3), false);
});

test('series: eight solid', () => {
  assert.equal(SERIES.slice(0, 8).every((s) => !s.dash), true);
});

test('tooltip: never for touch or a held button; kept only while connected, rendered and hovered/focused', () => {
  assert.equal(mayShowTip({ pointerType: 'mouse' }), true);
  assert.equal(mayShowTip({ pointerType: 'pen' }), true);
  assert.equal(mayShowTip({ pointerType: 'touch' }), false);
  assert.equal(mayShowTip({ pointerType: 'mouse', buttons: 1 }), false);
  assert.equal(mayShowTip({ pointerType: 'mouse', pressed: true }), false);
  const ok = { connected: true, visible: true, via: 'hover', hovered: true, focused: false };
  assert.equal(keepTip(ok), true);
  assert.equal(keepTip({ ...ok, connected: false }), false, 'trigger removed');
  assert.equal(keepTip({ ...ok, visible: false }), false, 'trigger hidden');
  assert.equal(keepTip({ ...ok, hovered: false }), false, 'pointer left without a pointerleave');
  assert.equal(keepTip({ ...ok, via: 'focus', hovered: false, focused: true }), true, 'keyboard tip stays while focused');
  assert.equal(keepTip({ ...ok, via: 'focus', focused: false }), false);
  assert.equal(keepTip({ ...ok, expanded: true }), false, 'its menu or popover is open');
  assert.equal(keepTip({ ...ok, disabled: true }), false, 'the trigger became disabled (no pointerleave comes)');
  assert.equal(keepTip({ ...ok, inside: false }), false, 'the pointer is not over the trigger although :hover stuck');
  assert.equal(keepTip({ ...ok, via: 'focus', hovered: false, focused: true, inside: false }), true, 'a keyboard tip ignores the pointer');
  assert.equal(keepTip({ ...ok, idle: MAX_HOVER_MS - 1 }), true);
  assert.equal(keepTip({ ...ok, idle: MAX_HOVER_MS }), false, 'hard cap: no pointer move inside the trigger for MAX_HOVER_MS');
  assert.equal(keepTip({ ...ok, via: 'focus', hovered: false, focused: true, idle: 1e9 }), true, 'the cap is for hover tips only');
});

test('tabRun: whole tabs in order, the active one always among them, no room left unused', () => {
  const w = [50, 60, 40, 70, 30];
  assert.deepEqual(tabRun(w, 160, 0), [0, 2]);
  assert.deepEqual(tabRun(w, 160, 3), [2, 4], 'moved right only as far as the active tab needs, then filled');
  assert.deepEqual(tabRun(w, 160, 2, 2), [2, 4], 'a run that still holds the active tab stays put');
  assert.deepEqual(tabRun(w, 160, 0, 2), [0, 2], 'back to the left');
  assert.deepEqual(tabRun(w, 160, -1, 4), [2, 4], 'the end is filled from the left');
  assert.deepEqual(tabRun(w, 45, 1), [1, 1], 'narrower than the active tab: that tab alone');
  assert.deepEqual(tabRun(w, 250, 4), [0, 4]);
  assert.deepEqual(tabRun([], 100, -1), [0, 0]);
});

test('toastSpot: over the picture, clear of the docks, transport and timeline; a small picture: above the timeline; else the default corner', () => {
  const R = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  const at = { W: 1600, H: 900, stage: R(301, 34, 800, 384), transport: R(301, 418, 969, 30), timeline: R(0, 480, 1600, 398) };
  assert.deepEqual(toastSpot(at), { right: 515, bottom: 498, room: 352, width: 360 });
  assert.deepEqual(toastSpot({ ...at, stage: R(301, 34, 300, 384) }), { right: 1015, bottom: 498, room: 352, width: 268 }, 'a narrow picture: a narrower stack');
  assert.deepEqual(toastSpot({ ...at, stage: R(301, 34, 260, 384) }), { right: 16, bottom: 490, room: 362, width: 360 }, 'too narrow for the stack: above the transport it reaches');
  assert.deepEqual(toastSpot({ ...at, stage: null, transport: null }), { right: 16, bottom: 428, room: 424, width: 360 });
  assert.equal(toastSpot({ ...at, stage: null, timeline: R(0, 100, 1600, 300) }), null, 'a timeline that is not at the bottom');
  assert.equal(toastSpot({ W: 1600, H: 900, stage: null, timeline: null, transport: null }), null);
  // a button on the picture (the empty / missing video card) is never under the stack: the lowest free stretch of the picture
  const stage = R(301, 34, 1000, 400), under = (keep) => toastSpot({ ...at, stage, keep });   // the stack: x 925..1285, y 50..418
  const plain = under([]);
  assert.deepEqual(under([R(740, 250, 120, 28)]), plain, 'a button left of the stack changes nothing');
  assert.deepEqual(under([R(900, 250, 120, 28)]), { ...plain, room: 418 - 286 }, 'a centered card: the stack stays under its button');
  assert.deepEqual(under([R(1180, 396, 100, 24)]), { ...plain, bottom: 900 - 388, room: 388 - 50 }, "the missing bar's button at the bottom: the stack sits above it");
  assert.deepEqual(under([R(900, 380, 120, 28)]), { ...plain, bottom: 900 - 372, room: 372 - 50 }, 'no room under it: over it');
  assert.equal(under([R(900, 90, 120, 300)]).right, 16, 'no free stretch: above the timeline, as for a narrow picture');
});

test('placeClear: a tip covers no other control while a side is free', () => {
  const rects = [], over = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const covers = (r) => rects.reduce((n, q) => n + over(r, q), 0);
  const put = (anchor, placement) => placeClear({ anchor, float: { width: 120, height: 20 }, viewport: VP, placement, offset: 6, padding: 4, covers });
  assert.equal(put(box(40, 400, 22, 22), 'bottom').side, 'bottom', 'nothing around: the asked side');
  rects.push(box(40, 424, 22, 22));
  assert.equal(put(box(40, 400, 22, 22), 'bottom').side, 'top', 'a control below');
  rects.push(box(40, 376, 22, 22));
  assert.equal(put(box(40, 400, 22, 22), 'bottom').side, 'right', 'the middle of a stack at the left edge');
  rects.push(box(66, 400, 22, 22));
  assert.equal(put(box(40, 400, 22, 22), 'bottom').side, 'bottom', 'every side taken: the asked one');
  rects.splice(0, 9, box(90, 424, 60, 22), box(90, 376, 60, 22));
  assert.equal(put(box(150, 400, 22, 22), 'bottom').placement, 'bottom-start', 'the control below lies to the left: the tip starts at the trigger');
  assert.equal(put({ x: 0, y: 0, width: VP.width, height: VP.height }, 'bottom').side, place({ anchor: { x: 0, y: 0, width: VP.width, height: VP.height }, float: { width: 120, height: 20 }, viewport: VP, placement: 'bottom', offset: 6, padding: 4 }).side, 'no room anywhere: as place()');
});
