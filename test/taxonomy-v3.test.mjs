// Taxonomy v3 (owner rulings 2026-11-21): projects saved before it convert on load (hips + torso -> one torso, the leg parts renamed,
// bulges and the tongue -> their owner's section), label sets never convert, the datasets carry their taxonomy, fusion reads a v3 torso
// in the hips' place only in runs tracked from v3 groups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toTaxonomy3, renamedV3, sectionOf, encodeMask, decodeMask, inPoly, PICK_PARTS, INNER, TAXONOMY } from '../src/features/tracking/groups.js';
import { groupsV3, appDocFrom, projectDoc } from '../src/app/project-logic.js';
import { parse as parseProject } from '../src/lib/io/index.js';
import { withV3, withCreated, isCurrent, namerScope, parseRegistry } from '../src/features/labeling/datasets.js';
import { makeLabel } from '../src/features/labeling/labels.js';

const W = 80, H = 45, size = { w: W, h: H };
const rect = (x0, y0, x1, y1) => { const a = new Float32Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * W + x] = 1; return a; };
const sq = (x0, y0, x1, y1) => [[x0 / W, y0 / H], [x1 / W, y0 / H], [x1 / W, y1 / H], [x0 / W, y1 / H]];
const grp = (name, who, part, r, t = 1000, extra = {}) => ({ name, who, part, poly: sq(...r), pinned: true, t_ms: t, source: 'user', mask: encodeMask({ w: W, h: H, a: rect(...r) }), ...extra });
const at = (g, x, y) => decodeMask(g.mask).a[y * W + x] >= 0.5;

test('v3 parts: torso is the whole trunk, hips / thighs / shin / paws retired, the secondaries can be named too', () => {
  for (const p of ['torso', 'breast', 'taint', 'neck', 'thigh', 'calf', 'foot', 'hand', 'head']) assert.ok(PICK_PARTS.includes(p), p);
  for (const p of ['hips', 'thighs', 'shin', 'paws']) assert.ok(!PICK_PARTS.includes(p), p);
  for (const p of Object.values(INNER)) assert.ok(PICK_PARTS.includes(p), p + ': A can name a stand-alone one');
  assert.deepEqual(INNER, { penis: 'knot', torso: 'stomachbulge', neck: 'neckbulge', hand: 'fingers', foot: 'toes', breast: 'nipple', head: 'tongue' });
});

test('toTaxonomy3: hips + torso of one character and frame -> one torso (union, outline refitted); others kept apart', () => {
  const r = toTaxonomy3([grp('c1_torso', 'c1', 'torso', [20, 5, 40, 20]), grp('c1_hips', 'c1', 'hips', [20, 20, 40, 30]), grp('c2_hips', 'c2', 'hips', [50, 20, 70, 30]), grp('c1_hips', 'c1', 'hips', [20, 20, 40, 30], 5000)]);
  assert.equal(r.merged, 1);
  const t = r.list.find((g) => g.name === 'c1_torso' && g.t_ms === 1000);
  assert.ok(at(t, 30, 10) && at(t, 30, 25), 'the union'); assert.ok(inPoly(t.poly, 30 / W, 25 / H) && inPoly(t.poly, 30 / W, 10 / H), 'the outline refitted');
  assert.deepEqual(r.list.map((g) => [g.name, g.part, g.t_ms]), [['c1_torso', 'torso', 1000], ['c2_torso', 'torso', 1000], ['c1_torso', 'torso', 5000]], 'a hips alone (another character, another frame) is renamed torso');
});

test('toTaxonomy3: legs renamed (paws is the foot), sides and repeats kept; plain names too', () => {
  assert.equal(renamedV3({ name: 'c2_thighs_l2', who: 'c2', part: 'thighs', side: 'l' }).name, 'c2_thigh_l2');
  assert.equal(renamedV3({ name: 'x_shin_r', who: 'x', part: 'shin', side: 'r' }).part, 'calf');
  assert.equal(renamedV3({ name: 'paws' }).name, 'foot');
  const g = { name: 'c1_hand_l', who: 'c1', part: 'hand', side: 'l' };
  assert.equal(renamedV3(g), g, 'a v3 part is left as it is');
  const r = toTaxonomy3([grp('c1_paws_r', 'c1', 'paws', [10, 35, 20, 44], 1000, { side: 'r' }), grp('c1_shoulder_r', 'c1', 'shoulder', [10, 25, 20, 35], 1000, { side: 'r' })]);
  assert.equal(r.list[0].name, 'c1_foot_r', 'paws always meant the foot, wherever it is');
});

test('toTaxonomy3: a stomach bulge / tongue group -> its owner\'s section (may reach outside it); one with no owner stays stand-alone', () => {
  const r = toTaxonomy3([grp('c1_torso', 'c1', 'torso', [20, 5, 40, 30]), grp('c1_stomachbulge', 'c1', 'stomachbulge', [25, 15, 35, 25]), grp('c1_head', 'c1', 'head', [20, 0, 40, 5]), grp('c1_tongue', 'c1', 'tongue', [38, 2, 50, 4]), grp('c2_neckbulge', 'c2', 'neckbulge', [60, 10, 66, 14])]);
  assert.deepEqual(r.list.map((g) => g.name), ['c1_torso', 'c1_head', 'c2_neckbulge']);
  assert.ok(sectionOf(r.list[0], size)[20 * W + 30] >= 0.5, 'the bulge zone on the torso');
  const head = r.list[1], tg = sectionOf(head, size);
  assert.ok(tg[3 * W + 45] >= 0.5 && !at(head, 45, 3), "the tongue reaches outside the head; the head's own mask is unchanged");
  assert.equal(r.list[2].part, 'neckbulge', 'no neck of its character: a stand-alone neck bulge');
  assert.equal(toTaxonomy3([grp('c1_torso', 'c1', 'torso', [20, 5, 40, 30])]), null, 'nothing to convert');
});

test('a project without `taxonomy` converts once on load (a note says what changed); the save writes the taxonomy; a v3 one is left alone', () => {
  const scenes = [{ start_ms: 0, end_ms: 4000, groups: [grp('c1_torso', 'c1', 'torso', [20, 5, 40, 20]), grp('c1_hips', 'c1', 'hips', [20, 20, 40, 30]), grp('c1_thighs_l', 'c1', 'thighs', [20, 30, 30, 40], 1000, { side: 'l' })] }];
  const file = { format: 'pawproj', version: 4, axes: { stroke: [] }, scenes };
  const d = appDocFrom(parseProject(JSON.stringify(file)));
  assert.deepEqual(d.shots[0].groups.map((g) => g.name), ['c1_torso', 'c1_thigh_l']);   // an old file's groups stay on its shots (Task 2.3)
  assert.match(d.project.converted, /1 hips joined to its torso, 1 part renamed/);
  assert.equal(projectDoc(d).extra.taxonomy, TAXONOMY);
  const again = appDocFrom(parseProject(JSON.stringify({ ...file, taxonomy: TAXONOMY })));
  assert.deepEqual(again.shots[0].groups.map((g) => g.name), ['c1_torso', 'c1_hips', 'c1_thighs_l'], 'a v3 file is read as it is');
  assert.equal(groupsV3([{ start_ms: 0, end_ms: 1, groups: [grp('c1_head', 'c1', 'head', [1, 1, 5, 5])] }]), null);
});

test('label sets: a label carries the taxonomy; datasets carry theirs; useV3 makes or picks the v3 set; one namer per taxonomy', () => {
  assert.equal(makeLabel({ image: 'x', key: 'i1', w: 1, h: 1 }).taxonomy, TAXONOMY);
  let reg = parseRegistry(JSON.stringify({ version: 1, active: 'v2', datasets: [{ id: 'v1', name: 'v1', projects: true }, { id: 'v2', name: 'v2' }] }));
  assert.ok(!isCurrent(reg.datasets[1]), 'an older set is not v3 (view-only in the workspace)');
  const a = withV3(reg, 7);
  assert.equal(a.id, 'v3'); assert.equal(a.reg.active, 'v3'); assert.equal(a.reg.datasets.at(-1).taxonomy, TAXONOMY);
  assert.equal(parseRegistry(JSON.stringify(a.reg)).datasets.at(-1).taxonomy, TAXONOMY, 'kept through a save');
  const b = withV3({ ...a.reg, active: 'v1' });
  assert.equal(b.id, 'v3'); assert.equal(b.reg.datasets.length, 3, 'picked, not made again');
  assert.equal(withCreated(reg, 'mine').reg.datasets.at(-1).taxonomy, TAXONOMY, 'a new set is v3');
  const list = [{ id: 'v2', labels: 'L2' }, { id: 'v3', labels: 'L3', taxonomy: 3 }];
  assert.deepEqual(namerScope(list, { taxonomy: 3 }).labels, { v3: 'L3' }); assert.deepEqual(namerScope(list, { taxonomy: 0 }).labels, { v2: 'L2' });
});

test('fusion: in a run tracked from v3 groups the torso plays the hips\' part for a character with no hips; an older run is read as before', async () => {
  const { fuseScene, forwardOf } = await import('../src/lib/fusion.js');
  const { channelOf } = await import('../src/lib/runs.js');
  const T = Array.from({ length: 300 }, (_, i) => Math.round((i * 1000) / 30)), s = (ms) => Math.sin((2 * Math.PI * ms) / 1000), ch = {};
  const put = (name, f) => { ch[`sem_${name}_x`] = channelOf(T.map((ms) => [ms, f(ms)[0]])); ch[`sem_${name}_y`] = channelOf(T.map((ms) => [ms, f(ms)[1]])); };
  put('c1_torso', (ms) => [0.4, 0.5 - 0.02 * s(ms)]); put('c2_penis', (ms) => [0.5, 0.55 + 0.02 * s(ms)]); put('c2_torso', (ms) => [0.6, 0.45 + 0.01 * s(ms)]);
  const base = { id: 'r', channels: ch, samples: { t: Float64Array.from(T), v: new Float64Array(T.length) }, points0: { at: Float64Array.from(T), pos: new Float64Array(T.length) } };
  const ids = (run) => forwardOf(fuseScene(run, T.map((_, i) => i), { aspect: 16 / 9, acts: ['penetration'] }))?.A.rows.map((r) => r.id) || [];
  const v3 = ids({ ...base, taxonomy: TAXONOMY }), old = ids(base);
  assert.ok(v3.includes('c2:penis|hips~c1:hips|thigh'), 'v3: the penetration row finds the Bottom torso: ' + v3.join(' '));
  assert.ok(!old.includes('c2:penis|hips~c1:hips|thigh'), 'an older run: no hips, no row (as before): ' + old.join(' '));
});

test('Suggest: a proposed secondary touching its proposed owner of the same character arrives as its secondary; with no owner it is dropped', async () => {
  const { suggestedGroups } = await import('../src/features/tracking/groups.js');
  const mask = (poly) => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const nx = (x + 0.5) / W, ny = (y + 0.5) / H; if (nx >= poly[0][0] && nx <= poly[1][0] && ny >= poly[0][1] && ny <= poly[2][1]) a[y * W + x] = 1; } return encodeMask({ w: W, h: H, a }); };
  const res = { groups: [{ name: 'c2_penis', poly: sq(20, 10, 60, 20), score: 0.9, source: 'seeder' }, { name: 'c2_knot', poly: sq(22, 8, 30, 22), score: 0.8, source: 'seeder' }, { name: 'c1_tongue', poly: sq(60, 30, 70, 34), score: 0.7, source: 'seeder' }] };
  const out = suggestedGroups(res, 1000, [], mask);
  assert.deepEqual(out.map((g) => g.name), ['c2_penis'], 'the knot rides on its penis; a tongue with no head is never offered loose');
  assert.ok(out[0].knot && sectionOf(out[0], size)[15 * W + 25] >= 0.5);
});
