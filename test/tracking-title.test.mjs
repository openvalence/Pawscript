import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runLabel } from '../src/features/timeline/tracker-runs.js';

test('runLabel: a run title keeps its times (cut only at ": ")', () => {
  assert.equal(runLabel({ name: 'S3 · 1:12.3–1:40.0 · #2' }), 'S3 · 1:12.3–1:40.0 · #2');
  assert.equal(runLabel({ name: '#3 TAPNext: a note' }), '#3 TAPNext');
});
