// paw-a1vb (bug hunt #8): the shot right-click's Modifier and Zoom cover the selected shots, not their whole action run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lane = readFileSync(new URL('../src/features/timeline/shot-acts.js', import.meta.url), 'utf8');

test('the Shots right-click Modifier and Zoom use the selected shots\' own span', () => {
  assert.doesNotMatch(lane, /runOf\(tln, shots\[0\]\)/, 'no widening to the action run');
  assert.match(lane, /\[h0, h1\] = selHull\(list, shots\)/);
  assert.match(lane, /spanPicks\(app, modifierItems\([^)]*\)\.recent\), h0, h1\)/);
});
