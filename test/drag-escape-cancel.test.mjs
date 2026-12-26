// paw-k8rq: Escape during a drag cleared the drag's state, but the gesture's move handler set it again on the next move and its
// release wrote it anyway: a shaft mark dragged on the shaft strip (the range overrides are gone, paw-o3o6t).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../src/features/tracking/${p}`, import.meta.url), 'utf8');
const shaft = read('ShaftStrip.svelte');
const escOf = (src) => src.match(/<svelte:window onkeydowncapture=\{[^\n]*\n/)?.[0] || '';

test('paw-k8rq: Escape ends a shaft mark drag whole', () => {
  const mark = shaft.slice(shaft.indexOf('function markDown'), shaft.indexOf('let markCancel = null;'));
  assert.ok(mark, 'markDown is there');
  assert.match(mark, /markCancel = \(\) => \{ stop\(true\); markCancel = null; markDrag = null; \}/);   // stop: lib/edge-scroll.js followDrag, no move or release after it (test/edge-scroll.test.mjs)
  assert.match(escOf(shaft), /if \(knotDrag \|\| markDrag\) \{ markCancel\?\.\(\);/);
});