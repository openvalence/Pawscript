// paw-a1vb (bug hunt #99): a nested-scene project (Nov 9-18, no `acts`) keeps each scene's range / tease on its action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';

const media = { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 40000, fps: 30 };
const load = (extra) => appDocFrom(parse(JSON.stringify({ format: 'pawproj', version: 3, media, axes: { stroke: [] }, chapters: [], ...extra })), { path: 'C:/x/clip.pawproj' });

test('nested scenes keep their range / tease on the base; different bands stay two actions', () => {
  const d = load({ scenes: [
    { start_ms: 0, end_ms: 20000, tags: ['anal', 'penetration'], range: { lo: 10, hi: 90 }, tease: 0.5,
      shots: [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }] },
    { start_ms: 20000, end_ms: 40000, tags: ['anal', 'penetration'], range: { lo: 30, hi: 70 },
      shots: [{ start_ms: 20000, end_ms: 40000 }] },
  ] });
  const an = d.marks.filter((m) => m.tag === 'AN1').map((m) => [m.t0, m.range ?? null, m.tease ?? null]);
  assert.deepEqual(an, [[0, { lo: 10, hi: 90 }, 0.5], [20000, { lo: 30, hi: 70 }, null]]);
  assert.ok(d.shots.every((s) => !('range' in s) && !('tease' in s)), 'never on a shot');
});
