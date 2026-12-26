// The shared build's setup screen (src/app/setup-screen.js, paw-i7s): its words, and that a dev build starts at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupText, setupDone } from '../src/app/setup-screen.js';

test('setup words: each step is named, one the page does not know is a check of the files; a refusal shows the shell message', () => {
  assert.equal(setupText({ state: 'unpacking', what: 'runtime' }), 'Unpacking the runtime');
  assert.equal(setupText({ state: 'unpacking', what: 'runtime-rocm' }), 'Unpacking the AMD runtime');
  assert.equal(setupText({ state: 'unpacking', what: 'whatever' }), setupText({ state: 'unpacking', what: 'checking' }));
  assert.equal(setupText({ state: 'refused', message: 'Copy this folder to your own drive first: x' }), 'Copy this folder to your own drive first: x');
});

test('a dev build (ready) and a shell without the command start the app at once, without touching the page', async () => {
  assert.equal(await setupDone(async () => ({ state: 'ready' }), null), true);
  assert.equal(await setupDone(async () => { throw new Error('unknown command'); }, null), true);
});

test('paw-mn92: a later start checking its files for a moment starts the app without flashing the setup screen', async () => {
  const seq = [{ state: 'unpacking', what: 'checking' }, { state: 'unpacking', what: 'checking' }, { state: 'ready' }];
  let i = 0;
  // target null: touching the page would throw
  assert.equal(await setupDone(async () => seq[Math.min(i++, seq.length - 1)], null, 1000), true);
  assert.equal(i, 3);
});

test('after an update the tracker code (1 MB) is unpacked without a screen: it was a page that came and went in a blink', async () => {
  const seq = [{ state: 'unpacking', what: 'checking' }, { state: 'unpacking', what: 'code' }, { state: 'ready' }];
  let i = 0;
  assert.equal(await setupDone(async () => seq[Math.min(i++, seq.length - 1)], null, 1000), true);
});

test('no screen of the start reloads the page: each one stays until the next is drawn over it', () => {
  for (const f of ['src/app/setup-screen.js', 'src/features/models/first-start.js', 'src/features/models/FirstStart.svelte', 'src/start.js']) assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), /location\.reload/, f);
  const start = readFileSync(new URL('../src/start.js', import.meta.url), 'utf8');
  assert.ok(start.indexOf('mount(App') < start.indexOf('screenGone();'), 'the app first, then the page goes');
});
