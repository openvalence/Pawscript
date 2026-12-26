import test from 'node:test';
import assert from 'node:assert/strict';
import { observeDevice, deviceSize } from '../src/ui/kit/device-size.js';

test('device pixels: the exact box where the browser has it, else the CSS size times the scale', () => {
  assert.deepEqual(deviceSize({ devicePixelContentBoxSize: [{ inlineSize: 151, blockSize: 38 }], contentRect: { width: 100.4, height: 25 } }, 1.5), [151, 38]);
  assert.deepEqual(deviceSize({ contentRect: { width: 100.4, height: 25 } }, 1.5), [151, 38]);
  const asked = [], webkit = { observe(el, o) { if (o) throw new TypeError('Type error'); asked.push(el); } };
  observeDevice(webkit, 'a');
  assert.deepEqual(asked, ['a']);
});
