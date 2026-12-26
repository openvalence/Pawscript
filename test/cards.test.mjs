// Character cards (owner ruling 2026-11-21): presets, the three-state toggles, the describer never overwriting the owner, the
// request Suggest sends, the absent parts dropped from suggestions and coverage, and the project's roster block round trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && !url.includes('node_modules') && url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    return next(url, ctx);
  },
});
const K = await import('../src/features/tracking/cards.js');
const { Roster } = await import('../src/features/tracking/roster.svelte.js');
const { coveragePixels } = await import('../src/features/labeling/heat.js');
const L = await import('../src/features/tracking/cardlog.js');

test('presets set toggles only: Male, Female, Both, None', () => {
  const an = (n) => K.preset({}, n).anatomy;
  assert.deepEqual(an('male'), { penis: 'present', balls: 'present', slit: 'absent', clit: 'absent', breast: 'absent' });
  assert.deepEqual(an('female'), { penis: 'absent', balls: 'absent', slit: 'present', clit: 'present', breast: 'present' });
  assert.deepEqual(an('both'), { penis: 'present', balls: 'present', slit: 'present', clit: 'absent', breast: 'present' });
  assert.deepEqual(an('none'), { penis: 'absent', balls: 'absent', slit: 'absent', clit: 'absent', breast: 'absent', sheath: 'absent', knot: 'absent' });
  assert.deepEqual(K.preset({ anatomy: { knot: 'present' }, body: 'feral' }, 'male').anatomy.knot, 'present', 'sheath / knot untouched by Male');
  assert.equal(K.preset({ body: 'feral' }, 'female').body, 'feral', 'a preset never touches body / family / stance');
});

test('which toggles a card has: characters all, a toy its shaft parts, a tentacle none', () => {
  assert.deepEqual(K.anatomyFor('t2'), K.ANATOMY); assert.deepEqual(K.anatomyFor('y1'), ['penis', 'balls', 'sheath', 'knot']); assert.deepEqual(K.anatomyFor('e1'), []);
  assert.ok(K.isCharacter('c1') && K.isCharacter('b3') && !K.isCharacter('y1') && !K.isCharacter('e2'));
});

test('chips: click applies what is shown, click again un-applies; right click is absent; a choice un-applies its siblings', () => {
  let c = {};
  assert.equal(K.valueOf(c, 'anatomy.penis'), undefined);
  c = K.tap(c, 'anatomy.penis'); assert.equal(K.valueOf(c, 'anatomy.penis'), 'present', 'a blank chip becomes present');
  c = K.tap(c, 'anatomy.penis'); assert.equal(K.valueOf(c, 'anatomy.penis'), undefined); assert.deepEqual(c.anatomy, {}, 'un-applied is not stored');
  c = K.tap(c, 'anatomy.penis', { absent: true }); assert.equal(K.valueOf(c, 'anatomy.penis'), 'absent', 'right click: absent');
  c = K.tap(c, 'anatomy.penis'); assert.deepEqual(c.anatomy, {}, 'click on an absent chip un-applies it');
  c = K.tap(c, 'anatomy.penis', { absent: true }); c = K.tap(c, 'anatomy.penis', { absent: true }); assert.deepEqual(c.anatomy, {}, 'right click again un-applies');
  const g = K.withDetected({}, { 'anatomy.knot': { value: 'present', score: 0.6 }, stance: { value: 'plantigrade', score: 0.7 } });
  let d = K.tap(g, 'anatomy.knot'); assert.equal(K.ownOf(d, 'anatomy.knot'), 'present', 'a guess is accepted as shown');
  d = K.tap(d, 'anatomy.knot'); assert.equal(K.ownOf(d, 'anatomy.knot'), undefined); assert.equal(K.valueOf(d, 'anatomy.knot'), 'present', 'the guess shows again');
  assert.equal(K.valueOf(K.tap(g, 'anatomy.sheath', { implied: 'absent' }), 'anatomy.sheath'), 'present', 'an implied absent steps to present');
  let h = K.tap(g, 'stance', { value: 'plantigrade' }); assert.equal(K.ownOf(h, 'stance'), 'plantigrade');
  h = K.tap(h, 'stance', { value: 'digitigrade' }); assert.equal(K.ownOf(h, 'stance'), 'digitigrade', 'applying one un-applies its sibling');
  h = K.tap(h, 'stance', { value: 'digitigrade' }); assert.equal(K.ownOf(h, 'stance'), undefined, 'click on the applied one un-applies');
  assert.ok(!('stance' in h));
});

test('Suggest: the request carries the cards; parts a card marks absent are never offered; coverage skips parts absent for all', () => {
  const cards = { c1: { anatomy: { penis: 'absent', slit: 'present' } }, c2: { anatomy: { penis: 'present' }, body: 'anthro' }, y1: {} };
  assert.deepEqual(K.cardsRequest(cards), { c1: { present: ['slit'], absent: ['penis'] }, c2: { present: ['penis'] } });
  const sug = [{ name: 'c1_penis' }, { name: 'c2_penis', who: 'c2', part: 'penis' }, { name: 'c1_breast_l' }, { name: 'c1_penis2', unconfirmed: true }, { name: 'tail' }];
  assert.deepEqual(K.withoutAbsent(sug, cards).map((g) => g.name), ['c2_penis', 'c1_breast_l', 'c1_penis2', 'tail']);
  assert.deepEqual(K.withoutAbsent(sug, { c1: { anatomy: { breast: 'absent' } } }).map((g) => g.name), ['c1_penis', 'c2_penis', 'c1_penis2', 'tail'], 'breast covers both sides');
  assert.deepEqual([...K.absentForAll(['c1', 'c2'], { c1: K.preset({}, 'female'), c2: { anatomy: { penis: 'absent' } } })], ['penis']);
  assert.deepEqual([...K.absentForAll(['c1', 'c2'], cards)], [], 'absent on one only: still a hole for the other');
  const heat = { parts: { penis: { w: 1, h: 1, map: [255] } } };
  assert.equal(coveragePixels([], heat, [1, 2, 3]).data[3], 255, 'unpainted body: a hole');
  assert.equal(coveragePixels([], heat, [1, 2, 3], new Set(['penis']))?.data[3] ?? 0, 0, 'absent for all: not missing');
});

test('genital housing sets its toggles; the owner flips any afterwards; slit + penis is valid', () => {
  const an = (h) => K.withHousing({}, h).anatomy;
  assert.deepEqual(an('sheath'), { sheath: 'present', balls: 'present', slit: 'absent' });
  assert.deepEqual(an('slit'), { slit: 'present', balls: 'absent', sheath: 'absent' });
  assert.equal(K.withHousing({ anatomy: { slit: 'present' } }, 'sheath').anatomy.slit, 'present', 'a slit the owner applied stays (a sheath and a vulva)');
  assert.equal(K.withHousing({ anatomy: { sheath: 'present' } }, 'slit').anatomy.sheath, 'present', 'so does a sheath');
  assert.deepEqual(an('none'), { sheath: 'absent', slit: 'absent', balls: 'present' });
  let c = K.withHousing({ anatomy: { penis: 'present' } }, 'slit');
  assert.equal(c.housing, 'slit'); assert.equal(K.valueOf(c, 'anatomy.penis'), 'present', 'a male genital slit: slit and penis');
  c = K.tap(c, 'anatomy.balls'); assert.equal(K.valueOf(c, 'anatomy.balls'), undefined, 'absent -> unapplied: the owner overrides');
  assert.equal(K.withHousing(c, '').housing, undefined);
});

test('shaft table: canine expects the knot, the others no knot unless painted; none has no penis; pegging links a Toy', () => {
  assert.deepEqual(Object.keys(K.SHAFT), ['humanoid', 'canine', 'tapered', 'equine', 'pegging', 'other', 'none']);
  for (const s of Object.values(K.SHAFT)) assert.ok(Array.isArray(s.secondaries) && Array.isArray(s.landmarks) && Array.isArray(s.slots));
  assert.deepEqual(K.SHAFT.canine.secondaries, ['knot']);
  const canine = K.withShaft({}, 'canine'), equine = K.withShaft({}, 'equine');
  assert.equal(K.anatomyOf(canine, 'knot'), 'present'); assert.equal(K.anatomyOf(equine, 'knot'), 'absent'); assert.equal(K.anatomyOf(equine, 'knot', true), undefined, 'painted: yields');
  assert.equal(K.anatomyOf(K.withShaft({}, 'other', 'barbed'), 'knot'), undefined);
  assert.equal(K.withShaft({}, 'other', 'barbed').shaftOther, 'barbed', 'stored as typed');
  assert.equal(K.anatomyOf(K.withShaft({}, 'none'), 'penis'), 'absent');
  assert.equal(K.anatomyOf({ shaft: 'equine', anatomy: { knot: 'present' } }, 'knot'), 'present', 'the owner wins');
  const req = K.cardsRequest({ c1: equine, c2: canine }, ['c2_penis']);
  assert.deepEqual([req.c1.absent, req.c1.shaft, req.c2.present], [['knot'], 'equine', ['knot']]);
  assert.deepEqual(K.cardsRequest({ c1: equine }, ['c1_penis', 'c1_knot']).c1.absent, undefined, 'a painted knot stays');
  assert.deepEqual(K.paintedNames([{ name: 'c1_penis', knot: { w: 1, h: 1, rle: [15, 1] } }, { name: 'c2_thigh_l2' }]), ['c1_penis', 'c1_knot', 'c2_thigh']);
  assert.deepEqual([...K.absentForAll(['c1', 'c2'], { c1: equine, c2: K.withShaft({}, 'tapered') })], ['knot'], 'coverage: no knot expected');
  assert.deepEqual([...K.absentForAll(['c1', 'c2'], { c1: equine, c2: canine })], [], 'coverage: a canine expects one');
  // pegging: a Toy linked (created when none is), no balls / sheath on it unless painted
  let r = K.linkToy({ c1: {} }, ['c1', 'c2', 'y1'], 'c1');
  assert.equal(r.toy, 'y2'); assert.deepEqual([r.cards.c1.shaft, r.cards.c1.toy], ['pegging', 'y2']);
  assert.deepEqual(r.cards.y2.anatomy, { balls: 'absent', sheath: 'absent' });
  r = K.linkToy(r.cards, ['c1', 'c2', 'y1', 'y2'], 'c1', ['y2_balls']);
  assert.equal(r.toy, 'y2', 'linked already: the same Toy');
  assert.equal(K.withShaft(r.cards.c1, 'canine').toy, undefined, 'leaving pegging unlinks');
  assert.deepEqual(K.linkToy({}, ['c1', 'c2', 'y1'], 'c2', ['y2_balls']).cards.y2.anatomy, { sheath: 'absent' }, 'painted balls on the new Toy stay unknown');
});

const hostDoc = () => { const h = { doc: { roster: null }, steps: [], registerBlock: (k, b) => { if (k === 'roster') h.block = b; } }; h.transact = (label, fn) => { const before = h.doc.roster; fn(); h.steps.push({ label, before, after: h.doc.roster }); }; h.undo = () => { const s = h.steps.pop(); h.doc.roster = s.before; }; return h; };

test('the detectors: every guess above the floor shows with its score and source; the owner wins; a near tie still shows its best', () => {
  const det = K.detect({ anthro: 0.9, feral: 0.1, canid: 0.8, digitigrade: 0.2, penis: 0.7, vulva: 0.1 }, true);
  assert.deepEqual(det.body, { value: 'anthro', score: 0.9, by: 'picture-tag' });
  assert.deepEqual(det.stance, { value: 'digitigrade', score: 0.2, by: 'picture-tag' }, 'uncertain is shown, not hidden');
  assert.deepEqual(det['anatomy.penis'], { value: 'present', score: 0.7, by: 'picture-tag' });
  assert.ok(!('anatomy.slit' in det), 'under the floor: no opinion');
  assert.equal(K.detect({ canid: 0.8, felid: 0.78 }).family.value, 'canine', 'a near tie shows its best');
  assert.ok(!('anatomy.penis' in K.detect({ penis: 0.7 }, false)), 'picture-wide anatomy only with one character');
  const c = K.withDetected({ body: 'feral', anatomy: { penis: 'absent' } }, det);
  assert.equal(K.valueOf(c, 'body'), 'feral'); assert.equal(K.detectedScore(c, 'body'), null);
  assert.equal(K.valueOf(c, 'anatomy.penis'), 'absent', 'a guess never overrides the owner');
  assert.equal(K.detectedScore(c, 'family'), 0.8);
  assert.deepEqual(K.cardsRequest({ c1: c }).c1, { absent: ['penis'] }, 'only owner values constrain: the guesses are not sent');
  assert.deepEqual(K.familyOf({ wolf: 0.7, fox: 0.66 }), { value: 'canine', score: 0.7 }, 'a species tag is its family');
  assert.deepEqual(K.familyOf({ mammal: 0.95, canid: 0.9 }), { value: 'canine', score: 0.9 }, 'a bare mammal has no family');
  assert.equal(K.familyOf({ mammal: 0.95 }), null); assert.equal(K.familyOf({ wolf: 0.1 }), null, 'under the floor');
});

test('per character: attention averaged inside each painted body; the leader gets the score, a tie halves it on both; painted parts are present', () => {
  const W = 8, H = 4, cam = (fill) => ({ w: W, h: H, map: Array.from({ length: W * H }, (_, k) => fill(k % W)), p: 0.8 });
  const half = (x0, x1) => { const m = { w: W, h: H, a: new Float32Array(W * H) }; for (let k = 0; k < W * H; k++) if (k % W >= x0 && k % W < x1) m.a[k] = 1; return m; };
  const regions = { c1: [{ part: 'torso', mask: half(0, 4) }, { part: 'penis', mask: half(1, 2) }], c2: [{ part: 'torso', mask: half(4, 8) }] };
  const cams = { feral: cam((x) => (x < 4 ? 255 : 0)), anthro: cam((x) => (x < 4 ? 0 : 255)), breasts: cam(() => 128) };
  const g = K.allGuesses({ roster: ['c1', 'c2'], cams, regions });
  assert.deepEqual([g.c1.body.value, g.c1.body.by, g.c2.body.value], ['feral', 'body-attention', 'anthro'], 'two characters told apart by where the tags look');
  assert.equal(g.c1.body.score, 0.8);
  assert.deepEqual([g.c1['anatomy.breast'].score, g.c2['anatomy.breast'].score], [0.4, 0.4], 'a tie: the best guess on each card, half the score');
  assert.deepEqual(g.c1['anatomy.penis'], { value: 'present', score: 1, by: 'painted-part' });
  // the owner keeps the guesses: Accept
  const kept = K.acceptGuesses({ body: 'anthro' }, g.c1);
  assert.deepEqual([kept.body, kept.anatomy.penis, kept.anatomy.breast], ['anthro', 'present', 'present']);
});

test('roster on a document: every change is one undo step; plus-added entities and cards round trip; nothing stored when empty', () => {
  const h = hostDoc(), R = new Roster(h);
  assert.equal(h.block.save(), null, 'an untouched roster writes no block');
  R.add('t2'); R.add('t2'); R.add('bogus'); R.setCard('c1', K.preset({}, 'male'));
  assert.deepEqual(R.added, ['t2']); assert.equal(h.steps.length, 2);
  const saved = JSON.parse(JSON.stringify(h.block.save()));
  assert.deepEqual(saved, { v: 1, added: ['t2'], cards: { c1: K.preset({}, 'male') } });
  h.undo(); assert.deepEqual(R.cards, {}, 'undo');
  h.block.load(null, { ...saved, cards: { ...saved.cards, zz: {} }, added: ['t2', 'nope'] });
  assert.deepEqual(R.added, ['t2']); assert.deepEqual(Object.keys(R.cards), ['c1']);
  h.block.load(null, null); assert.deepEqual([R.added, R.cards], [[], {}]);
});

test('swap: cards, genitals, colors between a Bottom and its Top; one undo step each; the guesses travel; no counterpart: nothing', () => {
  const h = hostDoc(), R = new Roster(h);
  const red = { c: K.labOfHex('#c04040') }, blue = { c: K.labOfHex('#4040c0') };
  R.setCards({ c1: { family: 'canine', housing: 'slit', anatomy: { slit: 'present', breast: 'present' }, palette: { main: red, penis: red } }, c2: { family: 'feline', shaft: 'canine', anatomy: { penis: 'present' }, palette: { main: blue } } });
  const n = h.steps.length;
  R.swap('c1', 'genitals');
  assert.deepEqual([R.card('c1').shaft, R.card('c1').housing, R.card('c2').housing, R.card('c1').anatomy, R.card('c2').anatomy], ['canine', undefined, 'slit', { breast: 'present', penis: 'present' }, { slit: 'present' }]);
  assert.deepEqual([R.card('c1').family, R.card('c2').palette.penis, R.card('c1').palette.main], ['canine', red, red], 'family and body colors stay; the genital slot moves');
  h.undo(); assert.equal(R.card('c1').housing, 'slit', 'one undo step'); assert.equal(h.steps.length, n);
  R.swap('c1', 'colors');
  assert.deepEqual([R.card('c1').palette, R.card('c2').palette, R.card('c1').family], [{ main: blue }, { main: red, penis: red }, 'canine']);
  h.undo();
  R.swap('c2', 'cards');
  assert.deepEqual([R.card('c1').family, R.card('c2').family], ['feline', 'canine']);
  assert.deepEqual(R.swaps, [{ a: 'c2', b: 'c1', level: 'cards' }]);
  const g = K.allGuesses({ roster: ['c1', 'c2'], swaps: R.swaps, regions: { c1: [{ part: 'penis', mask: { w: 1, h: 1, a: [1] } }] } });
  assert.ok(g.c2['anatomy.penis'] && !g.c1['anatomy.penis'], 'the painted-part guess travels with the swapped card');
  R.swap('c2', 'cards'); assert.deepEqual(R.swaps, [], 'the same swap again swaps back');
  assert.equal(R.swap('b2', 'cards') && R.card('t2').family, undefined);
  assert.deepEqual([K.counterpart('c1'), K.counterpart('t3'), K.counterpart('y1')], ['c2', 'b3', '']);
});

test('fix log records: accepted / changed / cleared / untouched per field, palette distance, the swap record, no names', () => {
  const g = { body: { value: 'anthro', score: 0.6, by: 'body-attention' }, family: { value: 'canine', score: 0.4, by: 'picture-tag' }, stance: { value: 'digitigrade', score: 0.3, by: 'picture-tag' },
    'palette.main': { value: { c: [0.6, 0.05, 0.08] }, score: 1, by: 'from-paint' }, 'palette.counter': { value: { c: [0.9, 0, 0.02] }, score: 0.3, by: 'from-paint' } };
  let seen = L.noteSeen({}, { c1: g }, {});
  const final = { c1: { body: 'anthro', family: 'feline', stance: 'unknown', palette: { main: { c: [0.62, 0.05, 0.08], samples: [[0.62, 0.05, 0.08]] }, counter: null } } };
  seen = L.noteSeen(seen, { c1: { ...g, body: { value: 'feral', score: 0.9, by: 'body-attention' } } }, final);
  assert.equal(seen.c1.body.value, 'anthro', 'a field the owner set keeps the guess it had then');
  const recs = L.autofillRecords({ key: 'i0123456789abcd', taxonomy: 3, seen, cards: final, painted: new Set(['c1']) });
  const by = Object.fromEntries(recs.map((r) => [r.field, r]));
  assert.deepEqual([by.body.outcome, by.family.outcome, by.family.to, by.stance.outcome], ['accepted', 'changed', 'feline', 'cleared']);
  assert.deepEqual([by['palette.main'].outcome, by['palette.main'].dist, by['palette.main'].samples, by['palette.counter'].outcome], ['changed', 0.02, 1, 'cleared']);
  assert.ok(recs.every((r) => r.kind === 'card.autofill' && r.key === 'i0123456789abcd' && r.taxonomy === 3 && r.painted === true && r.by));
  const sw = L.swapRecord({ key: 'n00ff00ff:3', taxonomy: 3, who: 'c1', level: 'genitals' });
  assert.deepEqual(sw, { kind: 'card.swap', key: 'n00ff00ff:3', taxonomy: 3, who: 'c1', level: 'genitals' });
  const text = JSON.stringify([...recs, sw]);
  assert.ok(!/[\\/]|\.(png|jpe?g|mp4|webm|mkv|pawproj)\b|data:|rle/i.test(text), 'no paths, file names or pixels');
});

test('palette slots are ranges: samples accumulate with Shift and are replaced by a plain click; one sample has no spread', () => {
  const lit = [0.8, 0.05, 0.1], shade = [0.5, 0.05, 0.1];
  let c = K.withSample({}, 'main', lit);
  assert.deepEqual(K.slotOf(c, 'main'), { c: lit, samples: [lit] }, 'one sample: no spread');
  c = K.withSample(c, 'main', shade, true);
  assert.deepEqual(K.slotOf(c, 'main').spread, [0.15, 0, 0]); assert.equal(K.slotOf(c, 'main').samples.length, 2);
  assert.deepEqual(K.endsOf(K.slotOf(c, 'main')).map((e) => e[0]), [K.slotOf(c, 'main').c[0] + 0.15, K.slotOf(c, 'main').c[0] - 0.15]);
  c = K.withSample(c, 'main', shade);
  assert.deepEqual(K.slotOf(c, 'main'), { c: shade, samples: [shade] }, 'a plain click replaces');
  for (let i = 0; i < 12; i++) c = K.withSample(c, 'main', [0.5 + i / 100, 0, 0], true);
  assert.equal(K.slotOf(c, 'main').samples.length, K.SAMPLES_MAX);
  assert.deepEqual(K.slotOf({ palette: { main: [0.5, 0, 0] } }, 'main'), { c: [0.5, 0, 0] }, 'a slot saved before ranges reads as one color');
  assert.equal(K.rangeDist([0.7, 0.05, 0.1], K.rangeOf([lit, shade])), 0, 'inside the range');
  let a = K.withSlot({}, 'accent', { c: lit, name: 'socks' }); a = K.withSlot(a, 'accent', { c: shade });
  assert.deepEqual(K.paletteSlots(a).slice(2, 4), ['accent.0', 'accent.1']); assert.equal(K.slotName('accent.0', a), 'socks');
  a = K.moveAccent(a, 0, 1); assert.equal(K.slotName('accent.1', a), 'socks', 'reordered');
  assert.equal(K.hexOf(K.labOfHex('#c8b18a')), '#c8b18a');
  for (const rgb of [[0, 0, 0], [255, 255, 255], [200, 120, 40], [12, 200, 90]]) assert.deepEqual(K.srgb(K.oklab(rgb)), rgb);
});

test('eyedropper: the circle is a share of the shorter side (same relative area at two resolutions), wheel steps and limits, median inside', () => {
  const pic = (w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data.set([200, 120, 40, 255], i * 4); return { w, h, data }; };
  const a = pic(400, 300), b = pic(1600, 1200);
  assert.equal(K.eyeRadius(b, 0.03) / K.eyeRadius(a, 0.03), 4, 'scales with the picture');
  assert.equal((Math.PI * K.eyeRadius(a, 0.03) ** 2) / (a.w * a.h), (Math.PI * K.eyeRadius(b, 0.03) ** 2) / (b.w * b.h));
  assert.ok(K.eyeStep(K.EYE.def, 1) > K.EYE.def && K.eyeStep(K.EYE.def, -1) < K.EYE.def);
  assert.ok(K.eyeStep(K.EYE.def, 1, true) - K.EYE.def < K.eyeStep(K.EYE.def, 1) - K.EYE.def, 'Shift: finer');
  let d = K.EYE.def; for (let i = 0; i < 100; i++) d = K.eyeStep(d, 1); assert.equal(d, K.EYE.max);
  for (let i = 0; i < 200; i++) d = K.eyeStep(d, -1); assert.equal(d, K.EYE.min);
  a.data.set([255, 255, 255, 255], (150 * 400 + 200) * 4);   // a highlight under the click
  assert.deepEqual(K.srgb(K.circleMedian(a, 0.5, 0.5, 0.03)), [200, 120, 40]);
  assert.deepEqual(K.srgb(K.circleMedian(a, 0, 0, 0.03)), [200, 120, 40], 'clipped at the edge');
});

test('from paint: lit and shaded fur of one hue is one range; a hue change is body + countershade; penis and pawpads from their regions', () => {
  const W = 120, H = 80, data = new Uint8ClampedArray(W * H * 4);
  const fillRect = (x0, y0, x1, y1, rgb) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...rgb, 255], (y * W + x) * 4); };
  fillRect(0, 0, W, H, [70, 90, 110]);
  fillRect(30, 10, 70, 60, [150, 90, 40]);          // torso: brown
  fillRect(45, 30, 70, 60, [235, 220, 190]);        // its belly: cream (another hue: countershade)
  fillRect(80, 40, 86, 60, [210, 80, 110]);         // penis: pink
  fillRect(30, 60, 40, 70, [40, 30, 35]);           // pawpads: dark
  fillRect(90, 0, 120, 20, [150, 90, 40]); fillRect(90, 20, 120, 40, [75, 45, 20]);   // a limb: brown lit and shaded
  const mask = (x0, y0, x1, y1) => { const m = { w: 60, h: 40, a: new Float32Array(60 * 40) }; for (let y = y0 / 2; y < y1 / 2; y++) for (let x = x0 / 2; x < x1 / 2; x++) m.a[y * 60 + x] = 1; return m; };
  const img = { w: W, h: H, data };
  const got = K.fromPaint(img, [{ part: 'torso', mask: mask(30, 10, 70, 60) }, { part: 'penis', mask: mask(80, 40, 86, 60) }, { part: 'toes', mask: mask(30, 60, 40, 70) }]);
  assert.deepEqual(Object.keys(got).sort(), ['counter', 'main', 'pawpads', 'penis']);
  assert.deepEqual([K.srgb(got.main.c), K.srgb(got.counter.c), K.srgb(got.penis.c), K.srgb(got.pawpads.c)], [[150, 90, 40], [235, 220, 190], [210, 80, 110], [40, 30, 35]]);
  const limb = K.fromPaint(img, [{ part: 'thigh', mask: mask(90, 0, 120, 40) }]);
  assert.ok(!('counter' in limb) && limb.main.spread?.[0] > 0.05, 'one hue lit and shaded: one slot with a lightness range');
  assert.ok(!('penis' in K.fromPaint(img, [{ part: 'penis', mask: mask(80, 40, 86, 60) }], { shaft: 'equine' })), 'equine: its own slots, filled by hand');
});

test('the Color layer tints a pixel by the character whose palette range it falls in (plus the tolerance), else leaves it clear', () => {
  const px = (rgbs) => ({ w: rgbs.length, h: 1, data: Uint8ClampedArray.from(rgbs.flatMap((c) => [...c, 255])) });
  const lit = K.oklab([200, 120, 60]), shade = K.oklab([100, 60, 30]);
  const img = px([[200, 120, 60], [150, 90, 45], [100, 60, 30], [40, 40, 200], [20, 200, 20]]);
  const out = K.colorPixels(img, [{ rgb: [255, 0, 0], slots: [K.rangeOf([lit, shade])] }, { rgb: [0, 0, 255], slots: [{ c: K.oklab([40, 40, 200]) }] }]);
  const tint = (i) => (out.data[i * 4 + 3] ? (out.data[i * 4] ? 'A' : 'B') : '-');
  assert.deepEqual([0, 1, 2, 3, 4].map(tint), ['A', 'A', 'A', 'B', '-'], 'the range covers lit to shaded; green is nobody');
  const single = K.colorPixels(img, [{ rgb: [255, 0, 0], slots: [{ c: lit }] }]);
  assert.equal(single.data[2 * 4 + 3], 0, 'one color: the shaded fur is outside it');
});

// ---- From paint per character (owner ruling 2026-11-21: clothing is painted over): generated paper dolls, one rect per part ----
const FUR = [200, 110, 50], CREAM = [240, 225, 200], SUIT = [40, 60, 160], TRIM = [230, 200, 40], GRAY = [128, 128, 128];
const DOLL = { head: [[40, 0, 60, 20]], torso: [[35, 22, 65, 62]], hand: [[22, 50, 32, 60], [68, 50, 78, 60]], thigh: [[36, 64, 49, 94], [51, 64, 64, 94]], foot: [[34, 100, 48, 108], [52, 100, 66, 108]] };
/** A picture of dolls side by side (100 px each): dolls [{parts: {part: rgb}, extra: [[x0, y0, x1, y1, rgb]]}] -> {img, regions: [[{part, mask}]]}. */
function dolls(list) {
  const W = 100 * list.length, H = 120, data = new Uint8ClampedArray(W * H * 4);
  const rect = (x0, y0, x1, y1, rgb) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...rgb, 255], (y * W + x) * 4); };
  rect(0, 0, W, H, [70, 90, 110]);
  const regions = list.map((d, k) => {
    const dx = 100 * k, out = [];
    for (const [part, rgb] of Object.entries(d.parts)) for (const [x0, y0, x1, y1] of DOLL[part]) {
      rect(x0 + dx, y0, x1 + dx, y1, rgb);
      const m = { w: W, h: H, a: new Float32Array(W * H) };
      for (let y = y0; y < y1; y++) for (let x = x0 + dx; x < x1 + dx; x++) m.a[y * W + x] = 1;
      out.push({ part, mask: m });
    }
    for (const [x0, y0, x1, y1, rgb] of d.extra || []) rect(x0 + dx, y0, x1 + dx, y1, rgb);
    return out;
  });
  return { img: { w: W, h: H, data }, regions };
}
const suited = (bare = FUR, suit = SUIT) => ({ head: bare, hand: bare, foot: bare, torso: suit, thigh: suit });
const rgbOf = (s) => K.srgb(s.c);

test('from paint, nude: a two-tone character with a nude tag keeps body + countershade, no accents', () => {
  const { img, regions } = dolls([{ parts: { head: FUR, hand: FUR, foot: FUR, torso: FUR, thigh: FUR }, extra: [[45, 35, 65, 62, CREAM]] }]);
  const got = K.fromPaint(img, regions[0], {}, { nude: 0.9, clothed: 0.1 });
  assert.deepEqual([rgbOf(got.main), rgbOf(got.counter), got.main.by, Object.keys(got).filter((k) => k.startsWith('accent.'))], [FUR, CREAM, 'paint-nude-tag', []]);
  assert.ok(got.main.score > got.counter.score && got.main.score + got.counter.score > 0.99, 'scores: each color\'s share of the painted area');
  assert.ok(K.CARD_TAGS.includes('nude') && K.CARD_TAGS.includes('clothed') && K.CARD_TAGS.includes('handwear'), 'the sidecar is asked for the clothing tags');
});

test('from paint, a one-color suit over torso and thighs: body from the bare head / hands / feet, the suit an "outfit" accent, logged', () => {
  const { img, regions } = dolls([{ parts: suited() }]);
  const got = K.fromPaint(img, regions[0]);
  assert.deepEqual([rgbOf(got.main), got.main.by, 'counter' in got, rgbOf(got['accent.0']), got['accent.0'].name, 'accent.1' in got], [FUR, 'paint-exposed', false, SUIT, 'outfit', false]);
  assert.ok(got['accent.0'].score > 0.6 && got['accent.0'].score < 0.8, 'score: the suit\'s share of the painted area');
  const g = K.allGuesses({ roster: ['c1'], regions: { c1: regions[0] }, img });
  assert.equal(g.c1['palette.accent.0'].by, 'paint-exposed');
  assert.deepEqual(K.paletteSlots({}, g.c1).slice(0, 3), ['main', 'counter', 'accent.0'], 'a detected accent gets a chip');
  assert.equal(K.slotName('accent.0', {}, g.c1), 'outfit');
  const card = K.acceptGuesses({}, g.c1);
  assert.deepEqual([card.palette.accents.length, card.palette.accents[0].name], [1, 'outfit']);
  const recs = L.autofillRecords({ key: 'i0123456789abcd', taxonomy: 3, seen: L.noteSeen({}, g, {}), cards: { c1: card }, painted: new Set(['c1']) });
  const acc = recs.find((r) => r.field === 'palette.accent.0');
  assert.deepEqual([acc.by, acc.outcome, acc.score], ['paint-exposed', 'accepted', g.c1['palette.accent.0'].score]);
});

test('from paint: a suit with a trim color is two accents, "outfit" then "outfit 2"', () => {
  const { img, regions } = dolls([{ parts: suited(), extra: [[35, 40, 65, 48, TRIM]] }]);
  const got = K.fromPaint(img, regions[0]);
  assert.deepEqual([rgbOf(got.main), rgbOf(got['accent.0']), got['accent.0'].name, rgbOf(got['accent.1']), got['accent.1'].name], [FUR, SUIT, 'outfit', TRIM, 'outfit 2']);
});

test('from paint: fully covered but the head (gloves and boots in the suit color) still takes the body from the head', () => {
  const { img, regions } = dolls([{ parts: { head: FUR, hand: SUIT, foot: SUIT, torso: SUIT, thigh: SUIT } }]);
  const got = K.fromPaint(img, regions[0]);
  assert.deepEqual([rgbOf(got.main), 'counter' in got, rgbOf(got['accent.0']), got['accent.0'].name], [FUR, false, SUIT, 'outfit']);
  const masked = K.fromPaint(img, regions[0], {}, { mask: 0.8 });
  assert.equal(rgbOf(masked.main).join(), SUIT.join(), 'a mask tag: the hands decide (here wrongly: suit-colored gloves)');
});

test('from paint: two characters whose outfits share a color keep their own bodies; the Color layer uses an outfit like a fur color', () => {
  const { img, regions } = dolls([{ parts: suited(FUR) }, { parts: suited(GRAY) }]);
  const g = K.allGuesses({ roster: ['c1', 'c2'], regions: { c1: regions[0], c2: regions[1] }, img });
  assert.deepEqual([rgbOf(g.c1['palette.main'].value), rgbOf(g.c2['palette.main'].value)], [FUR, GRAY]);
  assert.deepEqual([rgbOf(g.c1['palette.accent.0'].value), rgbOf(g.c2['palette.accent.0'].value), g.c2['palette.accent.0'].value.name], [SUIT, SUIT, 'outfit']);
  const px = { w: 3, h: 1, data: Uint8ClampedArray.from([FUR, GRAY, SUIT].flatMap((c) => [...c, 255])) };
  const out = K.colorPixels(px, [{ rgb: [255, 0, 0], slots: K.paletteOf({}, g.c1) }, { rgb: [0, 0, 255], slots: K.paletteOf({ palette: { accents: [null] } }, g.c2) }]);
  const tint = (i) => (out.data[i * 4 + 3] ? (out.data[i * 4] ? 'A' : 'B') : '-');
  assert.deepEqual([0, 1, 2].map(tint), ['A', 'B', 'A'], 'the suit is c1\'s detected outfit; c2 cleared its accent (no guess there)');
});

test('from paint: lit and shaded fabric is one accent with a lightness range', () => {
  const lit = [60, 90, 220], shade = K.srgb(K.oklab(lit).map((x) => x * 0.6));
  const { img, regions } = dolls([{ parts: { head: FUR, hand: FUR, foot: FUR, torso: lit, thigh: shade }, extra: [[35, 42, 65, 62, shade]] }]);
  const got = K.fromPaint(img, regions[0]);
  assert.deepEqual([got['accent.0'].name, 'accent.1' in got], ['outfit', false]);
  assert.ok(got['accent.0'].spread?.[0] > 0.05 && K.rangeDist(K.oklab(lit), got['accent.0']) < 1e-3 && K.rangeDist(K.oklab(shade), got['accent.0']) < 1e-3, 'the range spans lit to shaded');
});

test('from paint: clothed tags with nothing bare painted leave body / countershade unguessed; owner swatches survive a refresh', () => {
  const { img, regions } = dolls([{ parts: suited() }]);
  const covered = regions[0].filter((r) => ['torso', 'thigh'].includes(r.part));
  const g0 = K.allGuesses({ roster: ['c1'], regions: { c1: covered }, img, scores: { clothed: 0.8 } });
  assert.deepEqual(['palette.main' in g0.c1, g0.c1['palette.accent.0'].by, g0.c1['palette.accent.0'].value.name], [false, 'paint-clothed-tag', undefined]);
  const green = K.oklab([10, 200, 10]), card = { palette: { main: { c: green }, accents: [{ c: K.oklab(SUIT), name: 'jumpsuit' }] } };
  for (let i = 0; i < 2; i++) {
    const g = K.allGuesses({ roster: ['c1'], cards: { c1: card }, regions: { c1: regions[0] }, img });
    assert.ok(g.c1['palette.main'] && !('palette.accent.0' in g.c1) && !('palette.accent.1' in g.c1), 'the owner\'s jumpsuit covers the suit: no duplicate');
    const kept = K.acceptGuesses(card, g.c1);
    assert.deepEqual([kept.palette.main, kept.palette.accents], [card.palette.main, card.palette.accents]);
    assert.deepEqual(K.paletteOf(card, g.c1)[0], { c: green });
    assert.equal(K.slotName('accent.0', card, g.c1), 'jumpsuit');
  }
});

test('body family: a dropdown of ten plus other; old build / species cards convert; the guess is a species tag mapped up its chain; the stance follows the family', async () => {
  assert.equal(Object.keys(K.FAMILIES).length, 11); assert.ok(K.FAMILIES.other && K.FAMILIES.canine.stance === 'digitigrade' && K.FAMILIES.human.wings === false);
  const { normRoster } = await import('../src/features/tracking/roster.svelte.js');
  const conv = (card) => normRoster({ cards: { c1: card } }).cards.c1;
  assert.deepEqual(conv({ build: 'draconic', stance: 'plantigrade' }), { family: 'dragon', stance: 'plantigrade' }, 'a build maps to its family');
  assert.deepEqual(conv({ species: 'wolf' }), { family: 'canine' }, 'a species text that is a mapped tag');
  assert.deepEqual(conv({ species: 'wumpus' }), { family: 'other', familyOther: 'wumpus' }, 'anything else: other, the text kept');
  assert.deepEqual(conv({ build: 'canine', species: 'wumpus' }), { family: 'canine' }, 'the build wins');
  assert.deepEqual(conv({ family: 'avian', species: 'x' }), { family: 'avian' }, 'a card with a family keeps it');
  assert.deepEqual(K.withFamilyValue({ family: 'other', familyOther: 'x' }, 'canine'), { family: 'canine' }, 'a family drops the typed word');
  assert.deepEqual(K.withFamilyValue({}, 'other', ' wumpus '), { family: 'other', familyOther: 'wumpus' });
  assert.deepEqual(K.withFamilyValue({ family: 'canine', body: 'anthro' }, ''), { body: 'anthro' }, 'empty clears it');
  assert.deepEqual(K.cardsRequest({ c1: { family: 'other', familyOther: 'wumpus' } }).c1, { family: 'other', familyOther: 'wumpus' });
  const st = K.withFamilyStance({ family: 'feline' });
  assert.deepEqual(st.detected.stance, { value: 'digitigrade', score: 0.5, by: 'family' }, 'a guess, never stored');
  assert.equal(K.withFamilyStance({ family: 'feline', stance: 'plantigrade' }).detected, undefined, 'the owner wins');
  assert.equal(K.withFamilyStance({ family: 'other' }).detected, undefined);
});

test('after a choice on a card the painter keys are not typed into the card: focus is released, Enter / Escape and a click on the picture too', async () => {
  const { isTextField } = await import('../src/app/commands.js');
  const body = { closest: () => null }, mk = (within) => { const el = { closest: (s) => (within && s.includes('.cardpane') ? el : null), blur() { doc.activeElement = body; } }; return el; };
  const doc = { body, activeElement: null };
  doc.activeElement = mk(true); K.releaseFocus(doc); assert.equal(doc.activeElement, body, 'the control let go');
  const outside = mk(false); doc.activeElement = outside; K.releaseFocus(doc); assert.equal(doc.activeElement, outside, 'a control outside the cards is left alone');
  assert.equal(isTextField(doc.activeElement === body ? body : null), false, 'with the focus on the page, the key map gets the key');
});

test('a folded card says what is set on it in words; a card with nothing set starts open and stays open while he sets it', () => {
  const card = { family: 'dragon', body: 'anthro', housing: 'sheath', shaft: 'canine', anatomy: { penis: 'present', sheath: 'present', breast: 'absent' } };
  assert.deepEqual(K.cardWords(card, { family: { value: 'canine' }, 'anatomy.knot': { value: 'present' }, 'palette.body': { value: {} } }),
    { is: ['dragon', 'anthro', 'canine shaft', 'penis', 'sheath'], not: ['breasts'], guess: ['knot'], empty: false });
  assert.deepEqual(K.cardWords({ housing: 'none', shaft: 'other', shaftOther: 'ovipositor', family: 'other', familyOther: 'moth', anatomy: { balls: 'unknown' } }).is, ['moth', 'ovipositor shaft', 'no housing']);
  assert.ok(K.cardWords({}).empty && K.cardWords(undefined).empty, 'nothing set');
  assert.ok(!K.cardWords({ palette: { body: { c: [0.5, 0, 0] } } }).empty, 'a color is something set');
  const blocks = {}, host = { doc: { roster: null }, registerBlock: (k, b) => { blocks[k] = b; } }, r = new Roster(host);
  assert.ok(r.isOpen('c1'), 'a new character starts open');
  r.setCard('c1', K.preset({}, 'male'));
  assert.ok(r.isOpen('c1'), 'and stays open after the first trait: nothing folds under the pointer');
  blocks.roster.load(null, { v: 1, cards: { c1: { body: 'feral' } } });
  assert.ok(!r.isOpen('c1') && r.isOpen('c2'), 'a project opens with the cards that say something folded');
});
