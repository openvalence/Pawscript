// paw-54t0: kit position.js dismiss() with a stand-in DOM (node has no Node / document / window): a tree of nodes, keydown
// bubbling from the target up to the document, then the window (where the app's key map listens).
// The act card keeps itself open while the time ruler is scrubbed (Popover keep), and the scrub moves focus onto the ruler:
// Escape from a kept place must still close it, or the card can only be closed by a click outside.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { dismiss } from '../src/ui/kit/position.js';

class N {
  constructor(parent = null) { this.parent = parent; this.on = new Map(); }
  addEventListener(type, f) { this.on.set(type, [...(this.on.get(type) || []), f]); }
  removeEventListener(type, f) { this.on.set(type, (this.on.get(type) || []).filter((g) => g !== f)); }
  contains(t) { for (let n = t; n; n = n.parent) if (n === this) return true; return false; }
}
const had = { Node: globalThis.Node, document: globalThis.document, window: globalThis.window };
const doc = new N(), win = new N();
Object.assign(globalThis, { Node: N, document: doc, window: win });
after(() => Object.assign(globalThis, had));
const press = (target, key = 'Escape') => {
  let stop = false;
  const e = { type: 'keydown', key, target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stop = true; } };
  for (let n = target; n && !stop; n = n.parent ?? (n === doc ? win : null)) for (const f of n.on.get('keydown') || []) f(e);
  return e;
};

function setup(escOutside) {
  const body = new N(doc), pop = new N(body), field = new N(pop), ruler = new N(body), other = new N(body), anchor = new N(body);
  const why = [];
  const off = dismiss(pop, (e) => why.push(e.type), [anchor, (t) => t === ruler], escOutside);
  return { pop, field, ruler, other, anchor, why, off };
}

test('dismiss: Escape inside the popup closes it and is stopped there', () => {
  const s = setup();
  let mapped = 0; const k = () => mapped++; win.addEventListener('keydown', k);
  press(s.field);
  assert.deepEqual(s.why, ['keydown']);
  assert.equal(mapped, 0, 'the key map never sees it');
  win.removeEventListener('keydown', k); s.off();
});

test('dismiss: Escape from a place given as escOutside (the scrubbed ruler) closes it too; from anywhere else it does not', () => {
  const s = setup((t) => t === s.ruler);
  let mapped = 0; const k = () => mapped++; win.addEventListener('keydown', k);
  press(s.other);
  assert.deepEqual(s.why, [], 'focus elsewhere: the key is the key map\'s');
  assert.equal(mapped, 1);
  press(s.ruler);
  assert.deepEqual(s.why, ['keydown'], 'focus on the ruler after a scrub: Escape closes it');
  assert.equal(mapped, 1, 'and is not passed on');
  press(s.ruler, 'a');
  assert.deepEqual(s.why, ['keydown'], 'other keys from there are not its business');
  s.off();
  press(s.ruler);
  assert.deepEqual(s.why, ['keydown'], 'off() removes the listener');
});

test('dismiss: an Escape something closer already handled (defaultPrevented) is left alone', () => {
  const s = setup((t) => t === s.ruler);
  s.ruler.addEventListener('keydown', (e) => e.preventDefault());
  press(s.ruler);
  assert.deepEqual(s.why, []);
  s.off();
});

test('dismiss: without escOutside a kept place only keeps it open on a press (as before)', () => {
  const s = setup();
  press(s.ruler);
  assert.deepEqual(s.why, []);
  s.off();
});
