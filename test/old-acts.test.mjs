// paw-ywgc: an older project's actions (pawproj < 5: action regions `acts`, else the scene act tags) come across as Actions-row
// marks over their old spans on load; a label with no named act today is the "?". The fixtures follow the old shapes as the code
// wrote them (git: regions.js before Task 6.3, shots.js toSaved; docs/formats/pawproj.md Versions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';
import { actOfOld, oldActions } from '../src/features/timeline/old-acts.js';

const media = { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 30000, fps: 30 };
const load = (version, extra) => appDocFrom(parse(JSON.stringify({ format: 'pawproj', version, media, axes: { stroke: [] }, chapters: [], ...extra })), { path: 'C:/x/clip.pawproj' });
const row = (m) => [m.kind, m.tag, m.t0, m.t1, ...(m.mode ? [m.mode] : [])];

test('the old labels: a named act or entry when they name one, else the "?"', () => {
  const T = (tags, path) => actOfOld(tags, path).tag;
  assert.deepEqual([T(['exposed']), T(['masturbation']), T(['anal', 'penetration']), T(['handjob']), T(['oral', 'penetration']), T(['footjob']), T(['slit', 'fingering'])],
    ['presenting', 'stroking', 'AN1', 'HA1', 'MO1', 'FT1', 'SL4']);
  assert.deepEqual([T(['anal']), T(['penetration']), T(['oral', 'licking']), T([]), T(null), T(['orbit', 'internal'])], ['act', 'act', 'act', 'act', 'act', 'act']);
  // a region's own path wins (its roles too); a path with parts but no named act is still the "?"
  assert.deepEqual(actOfOld(['handjob'], { rw: 'c2', gw: 'c1', rp: 'penis', gp: 'hand' }), { tag: 'HA1', path: { rw: 'c2', gw: 'c1', rp: 'penis', gp: 'hand' } });
  assert.deepEqual(actOfOld(['anal'], { rw: 'c2', rp: 'anus' }), { tag: 'act' });
  assert.equal('path' in actOfOld(['penetration'], { rw: 'c1', gw: 'c2', gp: 'penis' }), false, 'a "?" carries no path');
});

test('v3 / v4 regions: each over its exact span; secondaries keep ignore; positioning interrupts the act; proposals and intro dropped', () => {
  const d = load(4, { scenes: [{ start_ms: 0, end_ms: 30000, shots: [{ start_ms: 0, end_ms: 30000 }] }], acts: [
    { id: 'a', kind: 'act', t0: 1000, t1: 9000, layer: 0, tags: ['exposed'], path: { extra: ['exposed'] }, roles: [] },
    { id: 'b', kind: 'act', t0: 9000, t1: 25000, layer: 0, tags: ['anal', 'penetration'], range: { lo: 10, hi: 90 }, roles: [] },
    { id: 'p', kind: 'positioning', t0: 12000, t1: 14000, layer: 0, tags: [], roles: [] },
    { id: 's1', kind: 'act', t0: 10000, t1: 11000, layer: 1, tags: ['handjob'], mix: 'ignore', roles: [] },
    { id: 's2', kind: 'act', t0: 15000, t1: 16000, layer: 2, tags: ['penetration'], mix: 'layer', roles: [] },
    { id: 'pr', kind: 'act', t0: 26000, t1: 28000, layer: 0, tags: ['oral', 'penetration'], auto: true, roles: [] },
    { id: 'io', kind: 'intro', t0: 0, t1: 1000, layer: 0, tags: [], roles: [] },
  ] });
  assert.deepEqual(d.marks.map(row), [
    ['base', 'presenting', 1000, undefined], ['base', 'AN1', 9000, undefined], ['base', 'lineup', 12000, undefined], ['base', 'AN1', 14000, 25000],
    ['second', 'HA1', 10000, 11000, 'ignore'], ['second', 'act', 15000, 16000, 'blend'],
  ]);
  assert.deepEqual(d.marks.filter((m) => m.tag === 'AN1').map((m) => m.range), [{ lo: 10, hi: 90 }, { lo: 10, hi: 90 }], 'the band stays on both pieces');
  assert.ok(d.marks.every((m) => !('auto' in m)), 'the owner\'s marks, never Describe\'s');
  assert.match(d.project.converted, /opened with its 5 old actions on the Actions row \(1 unnamed, shown as "\?"\)/i);
});

test('v2 / v3 scenes (no regions): each run\'s act tags over its span; same act bridged; a span tag a secondary; idle an Idle', () => {
  const d = load(2, { scenes: [
    { start_ms: 0, end_ms: 5000, tags: ['anal', 'penetration'], shots: [{ start_ms: 0, end_ms: 5000 }] },
    { start_ms: 5000, end_ms: 9000, tags: ['anal', 'penetration'], shots: [{ start_ms: 5000, end_ms: 9000 }] },
    { start_ms: 9000, end_ms: 15000, tags: ['handjob', 'exposed', { id: 'licking', t0: 10000, t1: 12000 }], shots: [{ start_ms: 9000, end_ms: 12000 }, { start_ms: 12000, end_ms: 15000 }] },
    { start_ms: 15000, end_ms: 18000, tags: ['pan'], shots: [{ start_ms: 15000, end_ms: 18000 }] },
    { start_ms: 18000, end_ms: 21000, tags: ['anal'], shots: [{ start_ms: 18000, end_ms: 21000 }] },
    { start_ms: 21000, end_ms: 30000, tags: ['idle'], shots: [{ start_ms: 21000, end_ms: 30000 }] },
  ] });
  assert.deepEqual(d.marks.map(row), [
    ['base', 'AN1', 0, undefined], ['base', 'HA1', 9000, 15000], ['base', 'act', 18000, undefined], ['base', 'idle', 21000, 30000],
    ['second', 'presenting', 9000, 15000, 'blend'], ['second', 'act', 10000, 12000, 'blend'],
  ]);
  assert.match(d.project.converted, /opened with its 6 old actions on the Actions row \(2 unnamed, shown as "\?"\)/i);
});

test('an old project with no actions says nothing about them; garbage never throws', () => {
  assert.ok(!/old action/.test(load(4, { scenes: [{ start_ms: 0, end_ms: 1000, shots: [{ start_ms: 0, end_ms: 1000 }] }], acts: [] }).project.converted ?? ''));
  for (const acts of ['x', 5, [null, 1, 'a', { kind: 'act' }, { kind: 'act', t0: 5, t1: 2, tags: 'anal' }, { kind: 'act', t0: -50, t1: 10, tags: 7, path: 'p', layer: 'q' }]]) {
    const d = load(4, { scenes: [{ start_ms: 0, end_ms: 1000 }], acts });
    assert.ok(Array.isArray(d.marks));
  }
  assert.deepEqual(load(3, { scenes: [{ start_ms: 0, end_ms: 1000, tags: 'anal' }, { start_ms: 1000, end_ms: 2000, tags: [null, { id: 'licking', t0: 'x' }, 'anal'] }] }).marks.map(row), [['base', 'act', 1000, 2000]], 'tags not a list read as none');
  assert.deepEqual(oldActions(undefined, undefined), { marks: [], n: 0, q: 0 });
  const bad = load(3, { scenes: [{ start_ms: 0, end_ms: 1000, tags: { anal: true } }] });
  assert.ok(Array.isArray(bad.marks), 'a scene the readers choke on still opens');
});

test('a rest drawn over an action gives it back at its end; the Blank tag, set or taken off, is the kind of the shot', () => {
  const d = load(4, { scenes: [{ start_ms: 0, end_ms: 9000, shots: [{ start_ms: 0, end_ms: 9000 }] }, { start_ms: 9000, end_ms: 20000, shots: [{ start_ms: 9000, end_ms: 20000, tags: ['blank'] }] },
    { start_ms: 20000, end_ms: 30000, shots: [{ start_ms: 20000, end_ms: 30000, kind: 'blank', tags: ['-blank'] }] }], acts: [
    { id: 'a', kind: 'act', t0: 0, t1: 9000, layer: 0, tags: ['anal', 'penetration'] }, { id: 'r', kind: 'rest', t0: 3000, t1: 4000, layer: 1, tags: [] }] });
  assert.deepEqual(d.marks.map(row), [['base', 'AN1', 0, undefined], ['base', 'idle', 3000, undefined], ['base', 'AN1', 4000, 9000]]);
  assert.deepEqual(d.shots.map((s) => s.kind), [undefined, 'blank', undefined]);
});
