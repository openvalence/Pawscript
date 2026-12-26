// The words on the Shots row never lie on one another: a running job's words go right of the shot's label and loop words, on an
// opaque backing; an inset's label ends before the hovered shot's "cutaway" button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawProgressText } from '../src/features/timeline/draw.js';

globalThis.document ??= { documentElement: { dataset: {} } };   // theme() reads the CSS variables: none here, so its fallbacks
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '' });

test('a job\'s words start after the words already there, and stay in the row', () => {
  const texts = [], alphas = [];
  const ctx = { measureText: (t) => ({ width: t.length * 6 }), fillRect() { alphas.push(this.globalAlpha ?? 1); }, fillText: (t, x) => texts.push(x) };
  const v = { start: 0, span: 10000 }, job = { t0: 0, t1: 10000, text: 'Flow track' };
  drawProgressText(ctx, v, 1000, job, 0, 30);
  drawProgressText(ctx, v, 1000, job, 0, 30, 180);
  drawProgressText(ctx, v, 1000, job, 0, 30, 990);
  assert.deepEqual(texts, [4, 180, 1000 - 60 - 8]);
  assert.deepEqual(alphas, [1, 1, 1], 'what is under the backing does not show through');
});

test('the Shots row hands both their room', () => {
  const lane = readFileSync(new URL('../src/features/timeline/ScenesLane.svelte', import.meta.url), 'utf8');
  assert.match(lane, /drawProgressText\(.*labEnd\[/);
  assert.match(lane, /last = labEnd\[i\] = /, 'the loop words count too');
  assert.match(lane, /paintInsets\(ctx, w, T, sc, ins, leads, buttonsOf\(L, h\)\)/);
});

test('the hover thumbnail goes while the action picker is open (it lay under it)', () => {
  assert.match(readFileSync(new URL('../src/features/timeline/HoverTip.svelte', import.meta.url), 'utf8'), /const hv = \$derived\(tl\.actCard \? null : tl\.hover\)/);
});
