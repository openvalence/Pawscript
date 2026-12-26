// Entities (paw-uzzr; owner ruling 2026-11-21): who = kind + index. c1 / c2 = the first Bottom / Top (stored ids never change), b<n> / t<n>
// the other Bottoms / Tops, y<n> toys, e<n> tentacles; x (the retired Extra) is only read. People read one mapping (groups.js whoName).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHOS, whoName, whoShort, whoRole, nextWho, splitName, groupName, partLabel, swapWho, setGroups, entity, whoId, rosterOf, nextOfKind, stepKind, partsFor, isSplit, xToEntity } from '../src/features/tracking/groups.js';
import { groupColor, whoColor } from '../src/features/tracking/colors.js';
import { whoLabel, primaryHow } from '../src/lib/runs-channel.js';
import { makeLabel, parseLabel, restoreGroups } from '../src/features/labeling/labels.js';
import * as L from '../src/app/project-logic.js';
import { parse, serialize } from '../src/lib/io/index.js';

test('ids and names: kind + index; the first Bottom / Top show no number, toys and tentacles always do; x reads as Top 2', () => {
  assert.deepEqual(WHOS, ['c1', 'c2']);
  assert.deepEqual(['c1', 'c2', 'b2', 't3', 'y1', 'e2'].map(whoName), ['Bottom', 'Top', 'Bottom 2', 'Top 3', 'Toy 1', 'Tentacle 2']);
  assert.deepEqual(['c1', 'c2', 'b2', 'y1', 'e1'].map(whoShort), ['B', 'T', 'B2', 'To1', 'Te1']);
  assert.deepEqual(['c1', 't2', 'y3', 'e1'].map((w) => entity(w)), [{ kind: 'bottom', n: 1 }, { kind: 'top', n: 2 }, { kind: 'toy', n: 3 }, { kind: 'tentacle', n: 1 }]);
  assert.deepEqual([whoId('bottom', 1), whoId('top', 1), whoId('bottom', 2), whoId('toy', 1), whoId('tentacle', 4)], ['c1', 'c2', 'b2', 'y1', 'e4']);
  for (const bad of ['b1', 't1', 'y0', 'zz', 'c3']) assert.equal(entity(bad), null, bad + ': not an id (Bottom 1 is c1, Top 1 is c2)');
  assert.equal(whoName('x'), 'Top 2'); assert.equal(whoName(null), '');
  assert.match(whoRole('c1'), /receiving, or the only character/); assert.match(whoRole('y1'), /shaft/); assert.match(whoRole('e1'), /no sides/);
  assert.deepEqual(['c1', 'c2', 'y1'].map((w) => nextWho(w, ['c1', 'c2', 'y1'])), ['c2', 'y1', 'c1'], 'the who button cycles the roster');
  assert.deepEqual([whoLabel('who_c1_proj'), whoLabel('who_c2_proj'), whoLabel('who_y1_proj'), whoLabel('who_pair_proj'), whoLabel('who_p1h2_proj')],
    ['Bottom center', 'Top center', 'Toy 1 center', 'Bottom ↔ Top', 'Bottom penis ↔ Top hips']);
  assert.match(primaryHow('who_t2_proj'), /^Top 2's center/);
});

test('the display grammar: a space number = which one, a dot number = which visible piece', () => {
  const list = [{ name: 'c1_thigh_l' }, { name: 'c1_thigh_l2' }, { name: 'e2_tentacle' }, { name: 'e2_tentacle2' }];
  assert.equal(partLabel('c1_thigh_l'), 'Bottom L thigh');
  assert.equal(partLabel('c1_thigh_l', isSplit(list, 'c1_thigh_l')), 'Bottom L thigh.01'); assert.equal(partLabel('c1_thigh_l2'), 'Bottom L thigh.02');
  assert.equal(partLabel('t2_penis'), 'Top 2 penis'); assert.equal(partLabel('y1_penis'), 'Toy 1 penis');
  assert.equal(partLabel('e1_tentacle'), 'Tentacle 1');
  assert.equal(partLabel('e2_tentacle', isSplit(list, 'e2_tentacle')), 'Tentacle 2.01'); assert.equal(partLabel('e2_tentacle2'), 'Tentacle 2.02');
  assert.equal(isSplit(list, 'c1_thigh_l2'), true); assert.equal(isSplit([{ name: 'c1_head' }], 'c1_head'), false);
});

test('the roster: Bottom and Top by default, every entity painted, the plus control added; keys 1-4 step through a kind', () => {
  assert.deepEqual(rosterOf([]), ['c1', 'c2']);
  const r = rosterOf([{ name: 'y1_penis' }, { name: 'e1_tentacle' }, { name: 't2_hand_l', who: 't2' }], ['b2']);
  assert.deepEqual(r, ['c1', 'b2', 'c2', 't2', 'y1', 'e1'], 'by kind, then index');
  assert.deepEqual([nextOfKind(r, 'bottom'), nextOfKind(r, 'top'), nextOfKind(r, 'toy'), nextOfKind(['c1', 'c2'], 'tentacle')], ['b3', 't3', 'y2', 'e1']);
  assert.deepEqual([stepKind(r, 'bottom', 'c2'), stepKind(r, 'bottom', 'c1'), stepKind(r, 'bottom', 'b2'), stepKind(r, 'toy', 'c1'), stepKind(['c1', 'c2'], 'toy', 'c1')], ['c1', 'b2', 'c1', 'y1', null]);
  assert.deepEqual(partsFor('y1'), ['penis', 'balls', 'sheath', 'knot']); assert.deepEqual(partsFor('e2'), ['tentacle']);
  assert.ok(partsFor('c1').includes('clit') && !partsFor('c1').includes('tentacle'));
});

test('name parsing: entity ids are never a part or a side; pieces keep their digits', () => {
  assert.deepEqual(splitName('y1_penis2'), { who: 'y1', part: 'penis', side: null });
  assert.deepEqual(splitName('b12_hand_r'), { who: 'b12', part: 'hand', side: 'r' });
  assert.deepEqual(splitName('x_paws_l'), { who: 'x', part: 'paws', side: 'l' }, 'an old run x still reads');
  for (const n of ['xpenis', 'x', 'x_', 'extra_penis', 'penis_x', 'x2_penis', 'b1_penis', 'y_penis']) assert.equal(splitName(n).who, null, n);
  assert.equal(groupName({ who: 'y1', part: 'penis' }), 'y1_penis'); assert.equal(groupName({ who: 'b2', part: 'thigh', side: 'l' }), 'b2_thigh_l');
});

test('swap is Bottom n <-> Top n; toys, tentacles and unassigned are untouched', () => {
  const g = (name, who) => ({ name, ...(who ? { who } : {}), part: splitName(name).part });
  assert.deepEqual(swapWho([g('c1_penis', 'c1'), g('c2_hips', 'c2'), g('b2_hand_l', 'b2'), g('y1_penis', 'y1'), g('hips')]).map((q) => [q.name, q.who]),
    [['c2_penis', 'c2'], ['c1_hips', 'c1'], ['t2_hand_l', 't2'], ['y1_penis', 'y1'], ['hips', undefined]]);
});

test('color families: each kind its own, a 2nd of a kind apart from the 1st, every part its own shade', () => {
  const ws = ['c1', 'c2', 'y1', 'e1', 'b2', 't2'];
  assert.equal(new Set(ws.map(whoColor)).size, ws.length);
  const fam = Object.fromEntries(ws.map((w) => [w, ['penis', 'torso', 'balls', 'head'].map((p) => groupColor(`${w}_${p}`))]));
  for (const a of ws) for (const b of ws) if (a < b) assert.ok(fam[a].every((c) => !fam[b].includes(c)), `${a} / ${b} share no color`);
});

test('an old Extra converts on load: only shaft parts -> Toy 1, anything else -> Top 2', () => {
  const sh = (gs) => [{ start_ms: 0, end_ms: 1000, groups: gs }];
  const toy = xToEntity(sh([{ name: 'x_penis', who: 'x', part: 'penis' }, { name: 'x_balls', who: 'x', part: 'balls' }, { name: 'c1_anus', who: 'c1', part: 'anus' }]));
  assert.equal(toy.to, 'y1'); assert.deepEqual(toy.shots[0].groups.map((g) => [g.name, g.who]), [['y1_penis', 'y1'], ['y1_balls', 'y1'], ['c1_anus', 'c1']]);
  const top = xToEntity(sh([{ name: 'x_penis', who: 'x', part: 'penis' }, { name: 'x_hand_l', who: 'x', part: 'hand', side: 'l' }]));
  assert.equal(top.to, 't2'); assert.equal(top.shots[0].groups[1].name, 't2_hand_l');
  assert.equal(xToEntity(sh([{ name: 'c1_anus', who: 'c1' }])), null);
});

// -------- no raw "C1" / "C2" in what people read
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const SKIP = ['lib/valence', 'features/machine', 'lib/analyze', 'ui/kit/icons.js'];
function files(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, out); else if (/\.(js|svelte|md)$/.test(f)) out.push(p);
  }
  return out;
}
const uncomment = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

test('no raw "C1" / "C2" / "character 1" left in UI source outside the one mapping (comments aside)', () => {
  const bad = [];
  for (const p of files(SRC)) {
    const rel = relative(SRC, p).replace(/\\/g, '/');
    if (SKIP.some((s) => rel.startsWith(s))) continue;
    uncomment(readFileSync(p, 'utf8')).split(/\r?\n/).forEach((l, i) => {
      if (rel === 'features/tracking/groups.js' && /legacyWho = /.test(l)) return;   // the mapping itself: reads old stored text
      if (rel === 'app/fixlog.js' && /swap \(\?:C1 and C2\|Bottom and Top\)/.test(l)) return;   // an old log's phrase
      if (/\b[Cc]haracter [12]\b|\bC[12]\b/.test(l)) bad.push(`${rel}:${i + 1}: ${l.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(bad, []);
});

// -------- nothing saved breaks
const SQ = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]];
const mask = { w: 4, h: 2, rle: [0, 4, 15, 4] };
const rows = [['c1_penis', 'c1', 'penis'], ['c2_hand_l', 'c2', 'hand', 'l'], ['y1_penis', 'y1', 'penis'], ['t2_foot_r', 't2', 'foot', 'r'], ['y1_penis2', 'y1', 'penis'], ['e1_tentacle', 'e1', 'tentacle'], ['unassigned_1']];
const groups = rows.map(([name, who, part, side]) => ({ name, ...(who ? { who, part } : {}), ...(side ? { side } : {}), poly: SQ, mask, t_ms: 5, pinned: true, source: 'user' }));
const view = (gs) => gs.map((g) => [g.name, g.who, g.part, g.side]);

test('a label file with entity groups reads back unchanged (and an old one, written before Extra, too)', () => {
  const lab = makeLabel({ image: 'C:/i/a.png', key: 'i1', w: 8, h: 4, groups, now: 1 });
  const back = parseLabel(JSON.stringify(lab));
  assert.deepEqual(view(back.groups), view(groups), 'names and ids kept');
  assert.deepEqual(restoreGroups(back).map((g) => g.name), groups.map((g) => g.name));
  const old = parseLabel(JSON.stringify({ image: 'x.png', key: 'i2', groups: [{ name: 'c1_hips', who: 'c1', part: 'hips', poly: SQ, mask }, { name: 'c2_hips', who: 'c2', part: 'hips', poly: SQ, mask }] }));
  assert.deepEqual(old.groups.map((g) => g.name), ['c1_hips', 'c2_hips']);
});

test('a project with entity groups saves and loads with the same names and whos', () => {
  const scenes = setGroups([{ start_ms: 0, end_ms: 10000 }], 0, groups.map((g) => ({ ...g })));
  const d = { media: null, axes: { stroke: [] }, activeAxis: 'stroke', bookmarks: [], loops: [], ghosts: [], shots: scenes, fx: [], settings: {}, project: {} };   // pawproj v5
  const at = '2026-11-13T00:00:00.000Z', text = serialize(L.projectDoc(d), { savedAt: at });
  const back = L.appDocFrom(parse(text));
  assert.deepEqual(view(back.shots[0].groups), view(groups));
  assert.ok(!/Bottom|Top|Toy|Tentacle|Extra/.test(text), 'only the ids are stored');
  assert.equal(serialize(L.projectDoc({ ...d, shots: back.shots }), { savedAt: at }), text, 'a fixed point');
});

test('stepText: the undo list names a part as people read it, never by its id; any other step is unchanged (paw-7445y)', async () => {
  const { stepText } = await import('../src/features/tracking/groups.js');
  for (const [label, text] of [
    ['Groups: assign unassigned_1 → c1_torso', 'Name Bottom torso'],
    ['Groups: unassigned_12 → c2_hand_l', 'Name Top L hand'],
    ['Groups: assign c1_hips → c1_head2', 'Rename Bottom hips to Bottom head.02'],
    ['Groups: c1_penis → c2_penis', 'Rename Bottom penis to Top penis'],
    ['Groups: swap c1_torso ↔ c1_torso2', 'Swap Bottom torso and Bottom torso.02'],
    ['Groups: paint unassigned_1', 'Paint an unnamed part'],
    ['Groups: delete c1_tail', 'Delete Bottom tail'],
    ['Modifier seed: paint b2_hips', 'Paint Bottom 2 hips'],
    ['Groups: suggest', 'Groups: suggest'],
    ['Groups: 3 groups → Bottom', 'Groups: 3 groups → Bottom'],
    ['Bookmark c1_hips', 'Bookmark c1_hips'],
    ['', ''], [undefined, ''],
  ]) assert.equal(stepText(label), text);
});
