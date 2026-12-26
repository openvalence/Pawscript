// "What Suggest sees" (features/hydra/finder.js): a traced suggest_groups answer -> the panel's rows and the outlines drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slim, finderRows, whyText, outlineText, errText } from '../src/features/hydra/finder.js';
import { suggestGroupsRequest } from '../src/lib/protocol.js';

const box = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]];
const heat = (score, source = 'seeder') => ({ w: 2, h: 1, map: [0, Math.round(score * 255)], score, source });
const group = (name, part, score, x = {}) => ({ name, who: name.slice(0, 2), part, score, poly: box, source: 'seeder', pinned: true, ...x });
const RES = {
  ms: 300,
  groups: [group('c1_head', 'head', 0.95), group('c2_head', 'head', 0.6, { sam_why: 'drift' }), group('c1_penis', 'penis', 0.9, { sam: { mask: {} }, sam_why: 'policy', section: { part: 'knot', poly: box, score: 0.66 } }), group('c1_torso', 'torso', 0.85, { sam_why: 'swallow', isolated: true })],
  trace: {
    bar: 0.5,
    heat: { head: heat(0.95), penis: heat(0.9), torso: heat(0.85), knot: heat(0.7), hand: heat(0.62), neck: heat(0.3), foot: heat(0.05), broken: { w: 9, h: 9, map: [1], score: 0.9 } },
    dropped: [{ part: 'hand', who: null, score: 0.62, why: 'hotter', by: 'torso', poly: box }, { part: 'head', who: 'c1', side: null, score: 0.55, why: 'second', by: 'head', poly: box }],
  },
};

test('one row per part, strongest first; each proposal says offered, held back or dropped, and why', () => {
  const rows = finderRows(slim(RES), 0.8), by = Object.fromEntries(rows.map((r) => [r.part, r]));
  assert.deepEqual(rows.map((r) => r.part), ['head', 'penis', 'torso', 'knot', 'hand', 'neck'], 'no row for a part with next to no heat, or a broken map');
  assert.deepEqual(by.head.items.map((i) => [i.label, i.state, i.note]), [['Bottom head', 'kept', ''], ['Top head', 'held', 'Held back, under 80 %'], ['Bottom head', 'out', 'This character has a better head']]);
  assert.deepEqual(by.hand.items.map((i) => [i.label, i.state, i.note]), [['hand', 'out', 'Reads more like the torso']]);
  assert.deepEqual(rows.map((r) => r.faint), [false, false, false, false, false, true], 'the faint ones last');
  assert.deepEqual(by.knot.items.map((i) => [i.label, i.state, i.score]), [['On Bottom penis', 'kept', 0.66]], 'a knot rides on its penis, with its own confidence');
  assert.equal(by.torso.items[0].note, 'Far from the rest of its body. Rough outline: SAM took in another part');
  assert.equal(by.penis.items[0].note, '', 'SAM not asked is no fault');
  assert.equal(new Set(rows.flatMap((r) => r.items.map((i) => i.id))).size, 7, 'ids are unique');
  assert.equal(finderRows(slim(RES), 0.5)[0].items[1].state, 'kept', 'the shown confidence decides, live');
});

test('what a real frame gives: spots dropped for one reason share a line, a reason is said once, two parts of one name are told apart', () => {
  const drop = (score, why) => ({ part: 'hand', who: null, side: null, score, why, by: null, poly: box });
  const res = { groups: [group('c1_hand_l', 'hand', 0.78, { side: 'l' }), group('c1_hand_r', 'hand', 0.75, { side: 'r' })],
    trace: { bar: 0.5, heat: { hand: heat(0.9), paws: heat(0.6, 'tagger'), foot: heat(0.7) }, dropped: [drop(0.76, 'count'), drop(0.6, 'tiny'), drop(0.59, 'count'), drop(0.52, 'tiny')] } };
  const rows = finderRows(slim(res), 0.8), hand = rows[0];
  assert.deepEqual(hand.items.map((i) => [i.state, i.n, i.score, i.note, i.polys.length]), [['held', 1, 0.78, '', 1], ['held', 1, 0.75, 'Held back, under 80 %', 1],
    ['out', 2, 0.76, 'Other hand spots are bigger or surer', 2], ['out', 2, 0.6, 'Too small', 2]]);
  assert.equal(new Set(rows.map((r) => r.label)).size, 3, rows.map((r) => r.label).join());
  assert.equal(whyText({ why: 'overlap', by: 'thigh', part: 'thigh' }), 'Mostly covered by another thigh');
});

test('no answer, an answer without a trace: no rows, no throw', () => {
  assert.deepEqual(finderRows(null, 0.8), []);
  assert.deepEqual(finderRows(slim({}), 0.8), []);
  assert.ok(slim(RES).groups.every((g) => !('sam' in g)), 'the outline masks are not kept per frame');
});

test('every reason the tracker gives has its own words', async () => {
  const { readFileSync } = await import('node:fs');
  const src = ['seedsam', 'tidy', 'seeder', 'anatomy', 'partlabel'].map((f) => readFileSync(new URL(`../trackers/pawtrack/${f}.py`, import.meta.url), 'utf8')).join('\n');
  const whys = new Set([...src.matchAll(/dropped\([^\n]*?, "(\w+)"[,)]/g)].map((m) => m[1]));
  assert.ok(whys.size >= 10, [...whys].join());
  for (const why of whys) assert.notEqual(whyText({ why, by: 'torso', part: 'hand' }), 'Dropped', why);
  for (const why of ['size', 'swallow', 'none', 'empty', 'drift']) assert.ok(outlineText(why), why);
  assert.equal(errText('RuntimeError: no tagger weights'), 'The tagger is missing: Settings > Models');
});

test('the trace is asked for only by the view', () => {
  assert.equal(suggestGroupsRequest({ video: 'v', t_ms: 5, trace: true }).trace, true);
  assert.ok(!('trace' in suggestGroupsRequest({ video: 'v', t_ms: 5 })));
});
