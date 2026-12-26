// paw-vwmo: the act picker's path model (src/features/timeline/paths.js) (regions.js, which stored it on action regions, went in Task 6.3).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ROWS, COMBOS, tagsOfPath, pathFromTags, pathLabel, actFor, whoOptions, whereOptions, whatOptions, giverOptions, pickStep, nextStep, findActs, suggest, describedActs, pathOfAct } from '../src/features/timeline/paths.js';
import { TAG } from '../src/features/timeline/acts.js';
import { ACT_ROWS } from '../src/lib/fusion.js';

const ORDER = Object.keys(TAG);
const sorted = (t) => [...t].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
const WHERE = ORDER.filter((id) => TAG[id].cat === 'where'), WHAT = ORDER.filter((id) => TAG[id].cat === 'what');
const steps = (ctx, ...s) => s.reduce((p, [k, v]) => pickStep(p, k, v, ctx), null);

test('the flow: Bottom -> anus -> penis is anal penetration, the Top filled in as the giver', () => {
  const p = steps({}, ['rw', 'c1'], ['rp', 'anus'], ['gp', 'penis']);
  assert.deepEqual(p, { rw: 'c1', gw: 'c2', rp: 'anus', gp: 'penis' });
  assert.equal(pathLabel(p), 'Anal penetration');
  assert.deepEqual(tagsOfPath(p), ['anal', 'penetration']);
  assert.equal(nextStep(p), null);
  // either order: who is explicit, so the Top can be picked first and the parts are still that character's
  const q = steps({}, ['rw', 'c2'], ['rp', 'anus'], ['gp', 'tongue']);
  assert.deepEqual([q.rw, q.gw], ['c2', 'c1']);   // the Bottom rims the Top
  assert.equal(nextStep(q), 'act');                // rimming or tongue fucking
  assert.equal(pathLabel(pickStep(q, 'act', 'AN17')), 'Rimming');
});

test('the penis giver can be overridden to the receiver (self penetration) or an extra', () => {
  const p = steps({}, ['rw', 'c1'], ['rp', 'anus'], ['gp', 'penis']);
  assert.deepEqual(giverOptions(p), ['c2', 'c1', 't2']);
  const self = pickStep(p, 'gw', 'c1');
  assert.equal(pathLabel(self), 'Self penetration');
  assert.deepEqual(tagsOfPath(self), ['anal', 'penetration', 'selfpen']);
  assert.equal(pathLabel(pickStep(p, 'gw', 't2')), 'Anal penetration');
});

test('narrowing: the character cards cut the parts; no giant list', () => {
  const absent = (w, part) => (w === 'c1' && ['penis', 'balls', 'knot', 'sheath'].includes(part)) || (w === 'c2' && part === 'slit');
  const where = whereOptions({ rw: 'c1' }, { absent });
  assert.ok(where.includes('anus') && where.includes('vagina') && where.includes('mouth') && where.at(-1) === 'Other');
  assert.ok(!where.includes('penis') && !where.includes('sheath'));
  assert.ok(where.length <= 14, `${where.length} parts`);
  assert.ok(!whereOptions({ rw: 'c2' }, { absent }).includes('vagina'));
  // what goes into an anus, from the default set only
  assert.deepEqual(whatOptions({ rw: 'c1', rp: 'anus' }, { absent }), ['penis', 'tongue', 'fingers', 'fist', 'toy', 'tail', 'tentacle']);
  // nobody has a penis: no penis giver
  const none = (w, part) => part === 'penis';
  assert.ok(!whatOptions({ rw: 'c1', rp: 'anus' }, { absent: none }).includes('penis'));
  // furry items off: no slit, sheath, tail
  assert.ok(!whereOptions({ rw: 'c1' }, { furry: false }).includes('slit'));
  assert.ok(!whatOptions({ rw: 'c1', rp: 'anus' }, { furry: false }).includes('tail'));
  // Solo: Actor and Toy; a Toy takes only a sleeve; the Actor gives to itself
  assert.deepEqual(whoOptions({ solo: true }), ['c1', 'y1']);
  assert.deepEqual(whereOptions({ rw: 'y1' }, { solo: true }), ['sleeve']);
  assert.equal(pathLabel(steps({ solo: true }, ['rw', 'y1'], ['rp', 'sleeve'], ['gp', 'penis'])), 'Fleshlight');
  const jerk = steps({ solo: true }, ['rw', 'c1'], ['rp', 'penis'], ['gp', 'hand']);
  assert.deepEqual([jerk.gw, pathLabel(jerk)], ['c1', 'Masturbation']);
});

test('a step that no longer fits clears what follows; picking a value again clears it', () => {
  const p = steps({}, ['rw', 'c1'], ['rp', 'anus'], ['gp', 'fist']);
  assert.equal(pickStep(p, 'rp', 'mouth').gp, undefined);   // no fisting a mouth
  assert.equal(pickStep(p, 'gp', 'fist').gp, undefined);
});

test('typing: a named act, a synonym or a tagger label fills the whole path', () => {
  assert.equal(findActs('rim')[0].label, 'Rimming');
  assert.equal(findActs('blowjob')[0].id, 'MO1');
  assert.equal(findActs('bj')[0].id, 'MO1');
  assert.equal(findActs('sleeve')[0].id, 'SV1');
  assert.equal(findActs('deep rim')[0].id, 'AN16');   // the tagger's deep_rimming
  assert.deepEqual(pickStep(null, 'act', 'MO1'), { rw: 'c1', gw: 'c2', rp: 'mouth', gp: 'penis', act: 'MO1' });
  assert.deepEqual(tagsOfPath(pickStep(null, 'act', 'SPIT')), ['anal', 'oral', 'penetration']);
  // a receiver already picked is kept
  assert.equal(pickStep({ rw: 'c2' }, 'act', 'AN17').rw, 'c2');
  // at a step, the step's options first
  assert.deepEqual(suggest('an', { rw: 'c1' })[0], { step: 'rp', v: 'anus', label: 'anus' });
});

test('Other: anywhere else, tracked as the generic act', () => {
  assert.ok(whereOptions({ rw: 'c1' }).includes('Other'));
  const p = steps({}, ['rw', 'c1'], ['rp', 'Other'], ['gp', 'penis']);
  assert.deepEqual(tagsOfPath(p), ['penetration']);
  assert.equal(pathLabel(p), 'Penetration');
});

test('old tags map to a path and back without loss (every where x what, the singles, the extras)', () => {
  const sets = [...WHERE.map((w) => [w]), ...WHAT.map((w) => [w]), ...WHERE.flatMap((w) => WHAT.map((x) => [w, x])),
    ['anal', 'vaginal', 'penetration'], ['oral', 'anal', 'penetration'], ['oral', 'penetration', 'selfpen'], ['anal', 'penetration', 'dancing'], ['exposed'], ['oral', 'penetration', 'licking']];
  for (const T of sets) {
    const p = pathFromTags(T);
    assert.deepEqual(tagsOfPath(p), sorted(T), T.join('+'));
  }
  assert.equal(pathLabel(pathFromTags(['anal', 'licking'])), 'Rimming');
  assert.equal(pathLabel(pathFromTags(['anal', 'vaginal', 'penetration'])), 'Double penetration');
  assert.deepEqual(pathFromTags(['masturbation']), { rw: 'c1', gw: 'c1', rp: 'penis', gp: 'hand' });
});

test('fusion picks the same act rows for a mapped path as for the tags it came from', () => {
  const used = (tags) => {
    const t = new Set(tags), hit = ACT_ROWS.filter((e) => e.acts.every((a) => t.has(a)));
    return hit.filter((e) => !hit.some((o) => o !== e && o.acts.length > e.acts.length && e.acts.every((a) => o.acts.includes(a)))).map((e) => e.acts.join('+')).sort();
  };
  for (const T of [...WHERE.flatMap((w) => WHAT.map((x) => [w, x])), ...WHAT.map((x) => [x])]) assert.deepEqual(used(tagsOfPath(pathFromTags(T))), used(T), T.join('+'));
  // and every named act the picker offers gives tags fusion reads as before
  for (const r of ROWS.filter((x) => x.on)) assert.deepEqual(tagsOfPath(pathOfAct(r.id)), sorted(r.tags), r.id);
});

test('Solo: the roster says so; key 1 paints the Actor, key 2 the Toy (or the Tentacle), 3 / 4 nothing', async () => {
  const { keyKind, KEY_KIND } = await import('../src/features/tracking/groups.js');
  const { normRoster, Roster } = await import('../src/features/tracking/roster.svelte.js');
  assert.deepEqual([1, 2, 3, 4].map((n) => keyKind(n)), [1, 2, 3, 4].map((n) => KEY_KIND[n]));
  assert.deepEqual([1, 2, 3, 4].map((n) => keyKind(n, true, ['c1', 'c2'])), ['bottom', 'toy', null, null]);
  assert.equal(keyKind(2, true, ['c1', 'c2', 'e1']), 'tentacle');
  assert.equal(keyKind(2, true, ['c1', 'c2', 'e1', 'y1']), 'toy');
  assert.deepEqual(normRoster({ solo: true }), { v: 1, solo: true });
  assert.equal(normRoster({ solo: 'yes' }), null);
  const host = { doc: { roster: null } }, R = new Roster(host, { block: false });
  R.setSolo(true);
  assert.equal(R.solo, true);
  R.setSolo(false);
  assert.equal(R.solo, false);
});

// Task 4.6
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('the picker offers the named entries; character cards say Duo / Solo', () => {
  assert.match(src('src/features/timeline/ActPicker.svelte'), /data-step="named"/); assert.match(src('src/features/tracking/CharacterCards.svelte'), /label: 'Duo'/);
});
