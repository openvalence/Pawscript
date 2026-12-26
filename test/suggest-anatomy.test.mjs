// Suggestions respect the body (owner report 2026-11-21): a secondary is offered only as a section of an owner of its character, and
// names fit what they touch (the decode is the sidecar's, pawtrack/anatomy.py: its chain table is skeleton.js LINKS, checked here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suggestedGroups, sectionOf, encodeMask, rasterPoly, decodeMask, ESCAPES } from '../src/features/tracking/groups.js';
import { LINKS } from '../src/features/tracking/skeleton.js';
import { proposalOf, proposedSides } from '../src/features/tracking/autoname.js';

const W = 80, H = 40, size = { w: W, h: H };
const sq = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
const mask = (poly) => encodeMask(rasterPoly(poly, size));
const painted = (name, poly) => { const [who, part, side] = name.split('_'); return { name, who, part, ...(side ? { side } : {}), poly, mask: mask(poly), t_ms: 1000, source: 'user' }; };
const on = (g, x, y) => decodeMask(g.mask).a[y * W + x] >= 0.5;

test('the chain table is one table: anatomy.LINKS = skeleton.js LINKS (parent column), ESCAPES likewise', () => {
  const src = readFileSync(new URL('../trackers/pawtrack/anatomy.py', import.meta.url), 'utf8');
  const at = src.indexOf('LINKS = {'), body = src.slice(at, src.indexOf('}', at));
  const py = Object.fromEntries([...body.matchAll(/"([a-z0-9]+)": "([a-z0-9]+)"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(py, Object.fromEntries(Object.entries(LINKS).map(([c, [p]]) => [c, p])));
  assert.deepEqual([.../^ESCAPES = \(([^)]*)\)/m.exec(src)[1].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]), ESCAPES);
});

test('a loose secondary over a suggested owner of its character becomes that owner\'s section; the sidecar\'s section rides on its owner', () => {
  const res = { groups: [{ name: 'c1_torso', poly: sq(10, 5, 50, 35), score: 0.9, source: 'seeder' }, { name: 'c1_stomachbulge', poly: sq(20, 20, 60, 30), score: 0.8, source: 'seeder' },
    { name: 'c2_penis', poly: sq(60, 5, 78, 12), score: 0.9, source: 'seeder', section: { part: 'knot', poly: sq(62, 6, 66, 11) } }] };
  const out = suggestedGroups(res, 1000, [], mask);
  assert.deepEqual(out.map((g) => g.name), ['c1_torso', 'c2_penis']);
  const zone = sectionOf(out[0], size);
  assert.ok(zone[25 * W + 30] >= 0.5 && zone[25 * W + 55] < 0.5, 'the zone is the torso\'s, clipped to it');
  assert.ok(sectionOf(out[1], size)[8 * W + 64] >= 0.5, 'the sidecar\'s knot is the penis\' section');
});

test('a loose secondary on a painted owner stays inside it (Accept folds it); with no owner of its character it is dropped', () => {
  const used = [painted('c1_penis', sq(10, 10, 40, 20)), painted('c2_head', sq(50, 5, 70, 20))];
  const before = JSON.stringify(used);
  const res = { groups: [{ name: 'c1_knot', poly: sq(30, 8, 50, 22), score: 0.8, source: 'seeder' }, { name: 'c1_tongue', poly: sq(55, 18, 60, 30), score: 0.7, source: 'seeder' },
    { name: 'c2_neckbulge', poly: sq(5, 30, 20, 38), score: 0.9, source: 'seeder' }] };
  const out = suggestedGroups(res, 1000, used, mask);
  assert.deepEqual(out.map((g) => [g.name, g.on]), [['c1_knot', 'c1_penis']], 'the tongue touches only the other character\'s head; the zone has no neck');
  assert.ok(on(out[0], 35, 15) && !on(out[0], 45, 15), 'clipped to the painted penis');
  assert.equal(JSON.stringify(used), before, 'the owner\'s groups are never changed');
});

test('the limb a namer proposal continues gives its side; the owner\'s flip still wins', () => {
  const groups = [{ name: 'unassigned_1', poly: sq(1, 1, 5, 5) }, { name: 'unassigned_2', poly: sq(10, 1, 15, 5) }];
  const p = proposalOf({ part: [{ part: 'forearm', p: 0.95 }], conf: 0.95, auto: true, side: 'r' });
  const props = new Map([[groups[0], p], [groups[1], p]]);
  assert.deepEqual(proposedSides(groups, props, 'c1').get(0), { side: 'r', how: 'chain' }, 'touching the R shoulder: R, not the default L');
  assert.deepEqual(proposedSides(groups, props, 'c1', { whos: new Map(), sides: new Map([[groups[1], 'l']]) }).get(1), { side: 'l', how: 'own' });
  assert.equal(proposalOf({ part: [{ part: 'forearm', p: 0.9 }], side: 'x' }).side, null);
});
