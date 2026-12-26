// The key map follows the stored key bindings however they changed: another tab's Shortcuts editor (each tab has its own
// registry over one settings object), an imported settings file, the Settings panel's reset. The menus read the setting, so
// they showed the new key while the old one still ran.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Registry } from '../src/app/commands.js';

const ev = (key, code, o = {}) => ({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, defaultPrevented: false, target: { closest: () => null }, preventDefault() {}, stopPropagation() {}, ...o });
const tab = (store, ran, name) => {
  const r = new Registry({ getOverrides: () => store.keys, setOverrides: (o) => { store.keys = o; } });
  r.register([{ id: 'a.x', title: 'X', keys: ['X'], run: () => ran.push(name) }, { id: 'a.gg', title: 'GG', keys: ['G G'], run: () => ran.push('gg') }]);
  return r;
};

test('a key bound in one tab runs in the other open tab too, and the old one does not', () => {
  const store = { keys: {} }, ran = [], one = tab(store, ran, 'one'), two = tab(store, ran, 'two');
  one.setKeys('a.x', ['M']);
  assert.deepEqual(two.keysFor('a.x'), ['M'], 'the menus of the other tab show the new key');
  assert.equal(two.handleKey(ev('m', 'KeyM')), true);
  assert.deepEqual(ran, ['two']);
  assert.equal(two.handleKey(ev('x', 'KeyX')), false, 'the old key is free');
});

test('bindings that were imported or reset in Settings run at once', () => {
  const store = { keys: { 'a.x': ['M'] } }, ran = [], r = tab(store, ran, 'r');
  store.keys = {};   // the reset beside Key bindings
  assert.equal(r.handleKey(ev('x', 'KeyX')), true);
  store.keys = { 'a.x': ['K'] };   // an imported file
  assert.equal(r.handleKey(ev('k', 'KeyK')), true);
  assert.deepEqual(ran, ['r', 'r']);
});

test('a two-key sequence survives a settings write between its keys (same bindings, a new object)', () => {
  const store = { keys: { 'a.x': ['M'] } }, ran = [], r = tab(store, ran, 'r');
  r.handleKey(ev('g', 'KeyG'));
  store.keys = { 'a.x': ['M'] };
  r.handleKey(ev('g', 'KeyG'));
  assert.deepEqual(ran, ['gg']);
});
