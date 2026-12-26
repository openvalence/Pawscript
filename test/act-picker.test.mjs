// The act picker opened from a "?" (ActPicker.svelte). QA walk: the prompt asked "Who takes it?" but the first chips were the
// foreplay "other" tags and the Who row sat at the bottom; Enter named the act and left the picker open; the undo step said "Change".
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && url.endsWith('.svelte') && !url.includes('node_modules')) {
      const file = fileURLToPath(url);
      return { format: 'module', shortCircuit: true, source: compile(readFileSync(file, 'utf8'), { filename: file, generate: 'server' }).js.code };
    }
    return next(url, ctx);
  },
});
const { render } = await import('svelte/server');
const { default: ActPicker } = await import('../src/features/timeline/ActPicker.svelte');
const { pathOfAct, enterCloses } = await import('../src/features/timeline/paths.js');

const app = { doc: { shots: [] }, settings: { get: (_k, d) => d } };
const rows = (path) => [...render(ActPicker, { props: { app, path, tag: 'act' } }).body.matchAll(/aria-label="(Who|Where|What|More actions|Act|Matches)"|data-testid="act-type"/g)].map((m) => m[1] ?? 'field');

test('the Who / Where / What rows come first under the prompt, the field next, the other tags last', () => {
  assert.deepEqual(rows(null), ['Act', 'Who', 'field', 'More actions']);
  assert.deepEqual(rows({ rw: 'c1', rp: 'anus' }), ['Act', 'Who', 'Where', 'What', 'field', 'More actions']);
});

test('Enter closes the picker once the act is complete (a named entry, a whole path), not on a step', () => {
  assert.equal(enterCloses(pathOfAct('AN1')), true, 'anal penetration typed and Enter: named, closed');
  assert.equal(enterCloses({ rw: 'c1' }), false, 'a who picked: the next step');
  assert.equal(enterCloses({ named: 'presenting' }), true);
});
