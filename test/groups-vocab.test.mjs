// The part vocabulary is one list on two sides (paw-714j): the app's groups.js PARTS / PAIRED and the sidecar's seeder.PARTS /
// partlabel.PAIRED. This fails when they drift (a part the app can paint that the seeder cannot learn, or the reverse).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARTS, PAIRED, RETIRED, WHOS, WHO_RE, ON_PART, sitsOn, mayOverlap, splitName, groupName, partLabel, partWord, partHit } from '../src/features/tracking/groups.js';
import { groupColor } from '../src/features/tracking/colors.js';

const py = (f) => readFileSync(new URL('../trackers/pawtrack/' + f, import.meta.url), 'utf8');
/** The quoted words of `NAME = [...]` / `NAME = (...)` in a python file (comments after a # are ignored). */
function list(src, name) {
  const all = src.split(/\r?\n/), at = all.findIndex((l) => l.startsWith(name + ' = '));
  assert.ok(at >= 0, name + ' not found');
  let text = '';
  for (const l of all.slice(at)) { const code = l.split('#')[0]; text += code; if (/[\])]\s*$/.test(code)) break; }
  return [...text.matchAll(/"([a-z0-9]+)"/g)].map((x) => x[1]);
}
// parts the seeder head does not learn (no class): the app paints them, the tracker pins them
const NOT_LEARNED = ['slit', 'anus', 'body', 'other'];
const NEW = ['knot', 'thigh', 'tongue', 'stomachbulge', 'neckbulge', 'shoulder', 'forearm', 'calf', 'foot', 'breast', 'taint', 'neck', 'fingers', 'toes', 'nipple', 'clit', 'tentacle'];
const LIMBS = ['shoulder', 'forearm', 'calf'];   // paw-5r1
const V3 = ['breast', 'thigh', 'calf', 'foot', 'taint', 'neck', 'fingers', 'toes', 'nipple', 'clit', 'tentacle'];   // taxonomy v3, appended to the seeder's classes

test('the app and the sidecar name the same parts', () => {
  const seeder = list(py('seeder.py'), 'PARTS');
  assert.deepEqual([...seeder].sort(), [...PARTS, ...Object.keys(RETIRED)].filter((p) => !NOT_LEARNED.includes(p)).sort(), 'seeder.PARTS = groups.js PARTS (and the retired ones, for older heads) minus the unlearned ones');
  assert.deepEqual(list(py('partlabel.py'), 'PAIRED'), PAIRED, 'paired parts (L / R) agree');
  for (const f of ['autoname.py', 'bodies.py']) assert.deepEqual(list(py(f), 'PAIRED'), PAIRED, f + ' PAIRED = partlabel.PAIRED');
  assert.ok(PAIRED.includes('thigh') && PAIRED.includes('breast') && LIMBS.every((p) => PAIRED.includes(p)), 'the limb segments and the breasts have sides');
  assert.deepEqual(seeder.slice(-V3.length), V3, 'new seeder classes go at the end (an older head keeps its indices by name anyway)');
  assert.deepEqual(NEW.filter((p) => !PARTS.includes(p)), []);
  for (const p of PARTS) assert.match(p, /^[a-z0-9]+$/, `${p}: no underscore (a group name is who_part_side)`);
  const cam = py('partlabel.py');
  for (const p of ['knot', 'tongue', 'stomachbulge', 'neckbulge']) assert.ok(new RegExp(`"${p}": "${p}"`).test(cam), `${p} has a tagger CAM label`);
  assert.ok(!/"thigh": "/.test(cam), 'thigh has no tagger tag of its own: seeder only');
  assert.ok(/"taint": \("perineum",\)/.test(cam), 'taint is the tagger perineum tag');
  for (const p of LIMBS) assert.ok(!new RegExp(`"${p}": "`).test(cam), `${p}: seeder only (no tagger CAM label)`);
});

test('the characters (who ids) are the same list on both sides (paw-uzzr)', () => {
  assert.deepEqual(list(py('partlabel.py'), 'WHOS'), WHOS, 'partlabel.WHOS = groups.js WHOS');
  assert.equal(/^WHO_RE = r"([^"]*)"/m.exec(py('partlabel.py'))[1], WHO_RE.replace(/\\\\/g, '\\'), 'partlabel.WHO_RE = groups.js WHO_RE');
  // both sidecar name readers take exactly these ids: x_paws_l can never be a part or a side
  for (const f of ['seeder.py', 'partlabel.py']) assert.ok(py(f).includes('^({WHO_RE})_'), f + ' splits who with partlabel.WHO_RE');
  for (const who of WHOS) for (const n of [`${who}_penis`, `${who}_paws_l`, `${who}_penis2`]) assert.equal(splitName(n).who, who, n);
});

test('new parts: names round-trip, read as words, and have colors of their own', () => {
  for (const p of NEW) for (const who of ['c1', 'c2', 'x']) {
    const side = PAIRED.includes(p) ? 'r' : null, name = groupName({ who, part: p, side });
    assert.deepEqual(splitName(name), { who, part: p, side }, name);
    assert.deepEqual(splitName(name + '2'), { who, part: p, side }, 'a repeat keeps its part');
  }
  assert.equal(partLabel('c1_stomachbulge'), 'Bottom stomach bulge zone'); assert.equal(partLabel('c2_thigh_l'), 'Top L thigh'); assert.equal(partWord('knot'), 'knot');
  assert.equal(partLabel('c2_forearm_l'), 'Top L forearm'); assert.equal(partLabel('c1_calf_r2'), 'Bottom R calf.02'); assert.equal(partLabel('y1_penis'), 'Toy 1 penis');
  assert.deepEqual(splitName('c2_forearm_l'), { who: 'c2', part: 'forearm', side: 'l' });
  for (const p of LIMBS) assert.notEqual(groupColor(`c1_${p}_l`), groupColor(`c1_${p}_r`), `${p}: L and R differ`);
  const cols = PARTS.map((p) => groupColor('c1_' + p));
  assert.equal(new Set(cols).size, cols.length, 'every part of a character has its own color');
  for (const p of NEW) assert.notEqual(groupColor('c1_' + p), groupColor('c2_' + p), 'the two characters differ');
});

test('the parent -> child table (parts that live on another part) is the same on both sides', () => {
  const src = py('partlabel.py'), at = src.indexOf('ON_PART = {'), body = src.slice(at, src.indexOf('\n}', at)), table = {};
  for (const m of body.matchAll(/"([a-z0-9]+)": \(([^)]*)\)/g)) table[m[1]] = [...m[2].matchAll(/"([a-z0-9]+)"/g)].map((x) => x[1]);
  assert.deepEqual(table, ON_PART, 'groups.js ON_PART = partlabel.ON_PART');
  const known = [...PARTS, ...Object.keys(RETIRED)];
  for (const [c, ps] of Object.entries(ON_PART)) { assert.ok(known.includes(c), c); for (const p of ps) assert.ok(known.includes(p), p); assert.ok(!ps.includes(c)); }
  assert.ok(sitsOn('c1_knot', 'c1_penis') && !sitsOn('c1_knot', 'c2_penis') && !sitsOn('c1_penis', 'c1_knot') && mayOverlap('c1_penis', 'c1_knot'));
  assert.ok(!mayOverlap('c1_torso', 'c2_torso') && !mayOverlap('c1_penis', 'c1_foot_l') && mayOverlap('c1_breast_l', 'c1_torso') && mayOverlap('c1_taint', 'c1_torso'));
  // paw-5r1: the limb chain joints may overlap (a forearm painted against the hand / upper arm), across characters never
  assert.ok(mayOverlap('c1_forearm_l', 'c1_hand_l') && mayOverlap('c1_shoulder_r', 'c1_forearm_r') && mayOverlap('c1_calf_l', 'c1_foot_l') && mayOverlap('c2_thigh_l', 'c2_calf_l'));
  assert.ok(!mayOverlap('c1_forearm_l', 'c2_hand_l') && !mayOverlap('c1_calf_l', 'c1_hand_l'));
});

test('taxonomy v3: the secondaries table is the same on both sides (groups.js INNER = seeder.INNER)', async () => {
  const { INNER } = await import('../src/features/tracking/groups.js');
  const src = py('seeder.py'), m = /^INNER = \{([^}]*)\}/m.exec(src);
  assert.ok(m, 'seeder.INNER');
  assert.deepEqual(Object.fromEntries([...m[1].matchAll(/"([a-z0-9]+)": "([a-z0-9]+)"/g)].map((x) => [x[1], x[2]])), INNER);
});

// rig walk 2026-12-14: the first-run hint says "paint the penis, the hips ...", typing "hips" in the part picker found nothing
test('the picker filter: a retired name finds the part it became', () => {
  assert.ok(partHit('hips', 'torso', 'torso') && partHit('hi', 'torso', 'torso'), 'hips -> torso');
  assert.ok(partHit('paws', 'foot', 'foot') && partHit('ba', 'balls', 'balls') && partHit('', 'tail', 'tail'));
  assert.ok(!partHit('hips', 'thigh', 'L thigh') && !partHit('h', 'torso', 'torso'), 'one letter: the part or its label only');
  assert.ok(partHit('lthigh', 'thigh', 'L thigh'), 'a label typed without its space');
});
