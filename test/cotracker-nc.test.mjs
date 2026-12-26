// paw-0ous: CoTracker3 (CC BY-NC 4.0) is flagged wherever it is listed: the Tracker panel's tracker list (tracking.svelte.js
// trackerChoices; Task 6.2: the quick bar's own list went with it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NC_BADGE, NC_LINE } from '../src/lib/protocol.js';

test('the CoTracker entry carries the non-commercial badge, others do not', () => {
  const store = readFileSync(new URL('../src/features/tracking/tracking.svelte.js', import.meta.url), 'utf8');
  assert.match(store, /get trackerChoices\(\) \{ return this\.trackers\.map\(\(x\) => \(\{ value: x\.id, label: x\.name, \.\.\.\(x\.id === 'cotracker_points' && \{ hint: NC_BADGE \}\)/);
  assert.ok(NC_LINE.length <= 60 && NC_BADGE.length <= 60);
});
