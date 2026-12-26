// A v4 project whose `modifiers` list holds a null and whose scene tags hold a modifier tag crashes on open (modsFromV2), in spite of
// "loading never crashes". Pre-existing code path (project-logic.js ~411), garbage input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = '../';
const { appDocFrom } = await import(R + 'src/app/project-logic.js');
const { parse } = await import(R + 'src/lib/io/index.js');
test('null in modifiers + a modifier scene tag does not throw', () => {
  const text = JSON.stringify({ format: 'pawproj', version: 4, media: { path: 'C:/x.mp4', name: 'x.mp4', durationMs: 30000, fps: 30 }, axes: { stroke: [] },
    scenes: [{ start_ms: 0, end_ms: 30000, tags: ['knotting'], shots: [{ start_ms: 0, end_ms: 30000 }] }], modifiers: [null] });
  assert.doesNotThrow(() => appDocFrom(parse(text, { lenient: true })));
});
