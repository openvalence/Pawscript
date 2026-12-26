// An older project's intro / outro / after (its scene structure tags, or its `acts` block's intro / outro / after regions) are his
// marks: they come across as `shot.ending` on the shots they cover (read.js markEnding), never dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';

const media = { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 30000, fps: 30 };
const load = (extra) => appDocFrom(parse(JSON.stringify({ format: 'pawproj', version: 4, media, axes: { stroke: [] }, chapters: [], ...extra })), { path: 'C:/x/clip.pawproj' });
const sc = (t0, t1, tags = []) => ({ start_ms: t0, end_ms: t1, tags, shots: [{ start_ms: t0, end_ms: t1 }] });

test('old scene structure tags: intro / outro / after on their shots', () => {
  const d = load({ scenes: [sc(0, 5000, ['intro']), sc(5000, 20000, ['anal', 'penetration']), sc(20000, 25000, ['after']), sc(25000, 30000, ['outro'])] });
  assert.deepEqual(d.shots.map((s) => s.ending ?? null), ['intro', null, 'after', 'outro']);
});
test('old acts block: an intro / outro / after region marks the shots whose middle it holds', () => {
  const d = load({ scenes: [sc(0, 4000), sc(4000, 8000), sc(8000, 26000), sc(26000, 30000)], acts: [
    { id: 'io', kind: 'intro', t0: 0, t1: 7000, layer: 0, tags: [] },
    { id: 'a', kind: 'act', t0: 8000, t1: 26000, layer: 0, tags: ['anal', 'penetration'] },
    { id: 'oo', kind: 'outro', t0: 26000, t1: 30000, layer: 0, tags: [] },
    { id: 'px', kind: 'after', t0: 26000, t1: 30000, layer: 0, tags: [], auto: true },
  ] });
  assert.deepEqual(d.shots.map((s) => s.ending ?? null), ['intro', 'intro', null, 'outro']);
});
