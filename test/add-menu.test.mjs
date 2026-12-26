// Task 4.2: the Shift+A add menu's tree (add-menu.js, pure). The key and applyPick: app-keys-scopes.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addEntries } from '../src/features/timeline/add-menu.js';
import { FAMILIES, FAMILY_IDS } from '../src/features/timeline/families.js';

test('addEntries: a submenu per type; the Action tree by family then tag; an open range offers to end it first', () => {
  const names = { c1: 'Bottom', c2: 'Top' }, M = addEntries({ custom: [{ id: 'custom:tail-wag', label: 'Tail wag', family: 'presenting' }], names, open: null });
  // paw-bdcy2: a family with nothing in it (Knot) is left out; one New action… ends each tree, after a separator
  const fams = (t) => t.items.filter((i) => i.items).map((i) => i.label);
  assert.deepEqual([M.map((i) => i.label), fams(M[0])], [['Action', 'Secondary action', 'Modifier', 'Moment', 'Camera', 'Cutaway'], FAMILY_IDS.filter((f) => f !== 'knot').map((f) => FAMILIES[f].label)]);
  for (const t of [M[0], M[1]]) assert.deepEqual([t.items.at(-2).separator, t.items.at(-1).label, t.items.filter((i) => i.label === 'New action…').length], [true, 'New action…', 1]);
  const pres = M[0].items.find((i) => i.label === 'Presenting').items.map((i) => i.label);
  assert.ok(pres.includes('Presenting') && pres.at(-1) === 'Tail wag' && M[4].items.some((i) => i.label === 'POV bottom · Bottom'));
  assert.equal(addEntries({ custom: [], names, open: { label: 'Handjob' } })[0].label, 'End Handjob here');
});

test('addEntries: every leaf carries its pick; labels are unique inside each submenu', () => {
  const M = addEntries({ custom: [], names: { c1: 'Bottom', c2: 'Top' }, open: null });
  const walk = (items, path) => {
    const labels = items.filter((i) => i.label).map((i) => i.label);
    assert.equal(new Set(labels).size, labels.length, `${path}: ${labels}`);
    for (const i of items) if (i.items) walk(i.items, `${path} › ${i.label}`); else if (i.label) assert.ok(i.pick?.type, `${path} › ${i.label}`);
  };
  walk(M, '');
  const leaf = (path) => path.reduce((l, k) => l.find((i) => i.label === k).items ?? l.find((i) => i.label === k), M);
  assert.deepEqual(leaf(['Modifier', 'Knotting']).pick, { type: 'mod', tag: 'knotting' });
  assert.deepEqual(M.find((i) => i.label === 'Camera').items.map((i) => i.label), ['Static', 'Moving', 'Turntable', 'POV top · Top', 'POV bottom · Bottom', 'Rides the stroke']);
  assert.deepEqual(leaf(['Camera', 'Moving']).pick, { type: 'shotType', shotType: 'moving' });
  assert.equal(leaf(['Secondary action', 'Anal', 'Anal penetration']).pick.path.act, 'AN1');
  assert.deepEqual(leaf(['Cutaway', 'Tracked']).pick, { type: 'cutaway', mode: 'timing' });
});

test('paw-zwgg: the search finds Orgasm by "orgasm", "cum", "climax" (the Spurt too) and Finish by "finish", "after", "sitting"', async () => {
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const live = (items) => items.map((it) => (it.items ? { ...it, items: live(it.items) } : it.pick ? { ...it, run: () => {} } : it));   // as commands-add.js openMenu
  const M = live(addEntries({ custom: [], names: { c1: 'Bottom', c2: 'Top' }, open: null }));
  const hits = (q) => searchItems(M, q).map((i) => [i.detail, i.label, i.pick.type]);
  assert.deepEqual(hits('orgasm').slice(0, 2), [['Modifier', 'Orgasm', 'mod'], ['Moment', 'Spurt', 'moment']]);
  assert.deepEqual(hits('cum').slice(0, 2), [['Modifier', 'Orgasm', 'mod'], ['Moment', 'Spurt', 'moment']]);
  assert.deepEqual(hits('climax'), [['Modifier', 'Orgasm', 'mod']]);
  assert.deepEqual(hits('finish')[0], ['Modifier', 'Finish', 'mod']);
  for (const q of ['after', 'sitting']) assert.ok(hits(q).some((h) => h.join() === 'Modifier,Finish,mod'), q);   // a label match (Facesitting) ranks first
  assert.equal(searchItems(M, 'chapter').length, 0, 'no chapters left to add');
});

test('the search finds an act by its tagger labels and common words: "blowjob" finds Fellatio, "rimjob" Rimming', async () => {
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const live = (items) => items.map((it) => (it.items ? { ...it, items: live(it.items) } : it.pick ? { ...it, run: () => {} } : it));
  const M = live(addEntries({ custom: [], names: {}, open: null }));
  const acts = (q) => searchItems(M, q, { max: 99 }).filter((i) => i.detail.startsWith('Action')).map((i) => i.pick.tag);
  assert.ok(acts('blowjob').includes('MO1'), 'blowjob');
  assert.ok(acts('deep throat').includes('MO1'), 'a tagger label, underscores as spaces');
  assert.ok(acts('rimjob').includes('AN17'), 'rimjob');
  assert.ok(acts('jerking').includes('HA2'), 'jerking');
  for (const w of ['talk', 'talking', 'dialogue']) assert.ok(acts(w).includes('idle'), w);
  assert.equal(acts('sex')[0], 'VA1', 'sex is vaginal penetration first (SYNONYMS), thighjob after');
  const mo1 = searchItems(M, 'blowjob').find((i) => i.pick?.tag === 'MO1').keywords.split(', ');
  assert.equal(mo1.length, new Set(mo1).size, 'each word once (face fucking, irrumatio, deep throat are labels and synonyms)');
});

test('owner Dec 18: Teasing sits next to Presenting, as an action and a secondary, and the search finds it by tease / tip / rubbing the hole', () => {
  const M = addEntries({ custom: [], names: { c1: 'Bottom', c2: 'Top' }, open: null });
  for (const k of [0, 1]) {
    const pres = M[k].items.find((i) => i.label === 'Presenting').items;
    assert.deepEqual(pres.slice(0, 2).map((i) => i.label), ['Presenting', 'Teasing'], M[k].label);
    const t = pres[1];
    assert.equal(t.pick.tag, 'teasing');
    for (const w of ['tease', 'tip', 'rubbing the hole']) assert.ok(t.keywords.includes(w), w);
  }
});

test('paw-d0cd8: "moving" and the older camera words find the camera types, and their second line says Camera', async () => {
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const live = (items) => items.map((it) => (it.items ? { ...it, items: live(it.items) } : it.pick ? { ...it, run: () => {} } : it));
  const M = live(addEntries({ custom: [], names: { c1: 'Bottom', c2: 'Top' }, open: null }));
  const cam = (q) => searchItems(M, q).filter((i) => i.pick.type === 'shotType').map((i) => [i.detail, i.label]);
  for (const q of ['moving', 'camera move', 'pan', 'zoom', 'handheld']) assert.deepEqual(cam(q)[0], ['Camera', 'Moving'], q);
  assert.deepEqual(cam('orbit')[0], ['Camera', 'Turntable']);
});
