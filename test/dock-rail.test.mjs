// The folded dock's rail (src/app/Area.svelte): on a 768 px screen its last icons were cut off, with no way to reach them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('a low screen: the icons of the rail shrink to fit, and what still does not fit scrolls', () => {
  const src = readFileSync(new URL('../src/app/Area.svelte', import.meta.url), 'utf8');
  assert.match(src, /\n  \.rail \{[^}]*overflow: auto;/);
  assert.match(src, /\.rail:is\(\.left, \.right\):global\(\.tight\) \.rtab \{ flex: 0 1 30px; padding: 2px 0;/);
});
