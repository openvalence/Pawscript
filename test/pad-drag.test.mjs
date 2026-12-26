// The fusion pad by the chip's face (features/tracking/pad-drag.js): "I miss just being able to drag right on the pad without opening it".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padDrag, padMoved, padRests, SIDE } from '../src/features/tracking/pad-drag.js';

/** A face to press: the attachment on a stand-in element. -> {fire(kind, x, y, more), log, off, clicks} */
function face(value = { x: 0, y: 0 }) {
  const el = new EventTarget(), log = [], win = new EventTarget(), frames = [];
  Object.assign(el, { style: {}, setPointerCapture() {} });
  Object.assign(globalThis, { addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame: () => { frames.length = 0; } });
  let on = true;
  const off = padDrag(() => (on ? { value, live: (v) => log.push(['live', v]), commit: (v) => log.push(['commit', v]), cancel: () => log.push(['cancel']) } : null))(el);
  const fire = (kind, x = 0, y = 0, more = {}, to = el) => { const e = Object.assign(new Event(kind, { cancelable: true }), { button: 0, clientX: x, clientY: y, shiftKey: false, pointerId: 1, ...more }); to.dispatchEvent(e); while (frames.length) frames.shift()(); return e; };
  return { fire, log, off, win, hide: () => { on = false; } };
}

test('from edge to edge of the open pad is the whole range; Shift a quarter; it stops at the edges', () => {
  assert.deepEqual(padMoved({ x: 0, y: 0 }, SIDE / 2, 0), { x: 1, y: 0 });
  assert.deepEqual(padMoved({ x: 0, y: 0 }, 0, -SIDE / 4), { x: 0, y: 0.5 }, 'up is up');
  assert.deepEqual(padMoved({ x: 0.5, y: 0 }, SIDE / 2, 0, true), { x: 0.75, y: 0 });
  assert.deepEqual(padMoved({ x: 0.9, y: -0.9 }, 500, 500), { x: 1, y: -1 });
});

test('on the ring, or a hair off it, the pad is not set', () => {
  assert.ok(padRests({ x: -0.9, y: -0.35 }, { x: -0.911, y: -0.36 }));
  assert.ok(!padRests({ x: 0, y: 0 }, { x: -0.911, y: -0.36 }));
  assert.ok(padRests({ x: 0, y: 0 }, null), 'no mix known yet: the middle');
});

test('a drag moves it live and writes once, and the click it ends with opens nothing', () => {
  const f = face({ x: 0.2, y: 0 });
  f.fire('pointerdown', 10, 10); f.fire('pointermove', 14, 10); f.fire('pointermove', 44, 10); f.fire('pointerup', 44, 10);
  assert.deepEqual(f.log.filter(([k]) => k === 'commit'), [['commit', { x: 0.7, y: 0 }]]);
  assert.ok(f.log.some(([k]) => k === 'live'));
  assert.equal(f.fire('click', 44, 10, {}, f.win).defaultPrevented, true);
  f.off();
});

test('a press that does not move stays the click that opens the pad', () => {
  const f = face();
  f.fire('pointerdown', 10, 10); f.fire('pointermove', 11, 11); f.fire('pointerup', 11, 11);
  assert.deepEqual(f.log, []);
  assert.equal(f.fire('click', 11, 11, {}, f.win).defaultPrevented, false);
  f.off();
});

test('Esc and a canceled pointer put it back; nothing on a shot without a pad, nor for the right button', () => {
  const f = face();
  f.fire('pointerdown', 0, 0); f.fire('pointermove', 20, 0); f.fire('keydown', 0, 0, { key: 'Escape' }, f.win); f.fire('pointermove', 40, 0); f.fire('pointerup', 40, 0);
  f.fire('pointerdown', 0, 0); f.fire('pointermove', 20, 0); f.fire('pointercancel');
  f.fire('pointerdown', 0, 0, { button: 2 }); f.fire('pointermove', 20, 0); f.fire('pointerup');
  f.hide(); f.fire('pointerdown', 0, 0); f.fire('pointermove', 20, 0); f.fire('pointerup');
  assert.deepEqual(f.log.filter(([k]) => k !== 'live').map(([k]) => k), ['cancel', 'cancel']);
  f.off();
});
