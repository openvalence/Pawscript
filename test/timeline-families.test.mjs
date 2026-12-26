import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMILIES, FAMILY_IDS, NAMED, familyOfPath, familyOf, markLabel, markTags, behaviorOf, customTagId, familySeries, sameAction, SPURT_SERIES } from '../src/features/timeline/families.js';
import { ROWS, COMBOS, pathOfAct, tagsOfPath } from '../src/features/timeline/paths.js';
import { TAG } from '../src/features/timeline/acts.js';

test('families: nine families on series tokens', () => {
  assert.deepEqual(FAMILY_IDS, ['presenting', 'oral', 'manual', 'rubbing', 'vaginal', 'anal', 'knot', 'toy', 'moving']);
  assert.deepEqual(['presenting', 'knot', 'anal'].map(familySeries), ['blue', 'pink', 'anal']);
  assert.equal(familySeries(null), SPURT_SERIES);
  assert.equal(FAMILIES.vaginal.label, 'Vaginal / slit');
});

test('familyOfPath: AN1 anal, AN3 toy, HA1 manual, rimming oral, titfuck rubbing, a vaginal row vaginal', () => {
  const row = (rp, gp, action) => ROWS.find((r) => r.rp === rp && r.gp === gp && r.action === action && !r.self).id;
  const ids = ['AN1', 'AN3', 'HA1', row('anus', 'tongue', 'lick'), row('breasts', 'penis', 'stroke'), row('vagina', 'penis', 'penetrate')];
  assert.deepEqual(ids.map((id) => familyOfPath(pathOfAct(id))), ['anal', 'toy', 'manual', 'oral', 'rubbing', 'vaginal']);
});

test('named entries, custom tags, path marks', () => {
  assert.deepEqual(markTags({ tag: 'presenting' }), ['exposed']);
  assert.equal(behaviorOf({ tag: 'lookdown' }), 'positioning');
  assert.equal(behaviorOf({ tag: 'idle' }), 'idle');
  // owner Dec 18: the presenting family holds in Track (no strokes) but Teasing, which is tracked
  for (const tag of ['presenting', 'spreading', 'sniffing']) assert.equal(behaviorOf({ tag }), 'held', tag);
  assert.equal(behaviorOf({ tag: 'custom:tail-wag', label: 'Tail wag', family: 'presenting' }), 'held', 'his own tag in the family');
  assert.equal(behaviorOf({ tag: 'teasing' }), null, 'Teasing is tracked');
  assert.equal(behaviorOf({ tag: 'winking' }), null, 'an old Winking action is no base act of the family');
  assert.equal(behaviorOf({ path: pathOfAct('AN1') }), null);
  assert.equal(NAMED.teasing.family, 'presenting');
  assert.deepEqual(markTags({ tag: 'teasing' }), ['penetration'], 'tracked with the penetration rows: penis / hips against the hole');
  assert.ok(NAMED.tied.derived);
  const id = customTagId('Tail wag');
  assert.equal(id, 'custom:tail-wag');
  const c = { tag: id, label: 'Tail wag', family: 'presenting' };
  assert.equal(markLabel(c), 'Tail wag');
  assert.equal(familyOf(c), 'presenting');
  assert.deepEqual(markTags(c), ['exposed']);
  assert.equal(familyOf({ tag: 'custom:x' }), null);
  const path = pathOfAct('AN1'), m = { path };
  assert.deepEqual(markTags(m), tagsOfPath(path));
  assert.equal(familyOf(m), 'anal');
  assert.equal(sameAction(m, { path: { ...path } }), true);
  assert.equal(sameAction(m, { tag: 'presenting' }), false);
  for (const n of Object.values(NAMED)) for (const t of n.tags) assert.ok(TAG[t], t);
});

test('one rule for a name: every action, modifier and moment starts with a capital wherever it shows, his own too; what is stored stays', () => {
  const m = { tag: 'custom:tail-wag', label: 'tail wag', family: 'presenting' };
  const names = [...ROWS.map((r) => markLabel({ path: pathOfAct(r.id) })), ...COMBOS.map((c) => c.label), ...Object.keys(NAMED).map((tag) => markLabel({ tag })), ...['where', 'what', 'modifier'].flatMap((c) => Object.values(TAG).filter((t) => t.cat === c).map((t) => t.label)),
    markLabel({ path: { rw: 'c1', rp: 'belly', gw: 'c2', gp: 'tail' } }), markLabel(m)];
  assert.deepEqual(names.filter((n) => !n || n[0] !== n[0].toUpperCase()), []);
  assert.equal(m.label, 'tail wag');
  assert.equal(markLabel({}), '');
});
