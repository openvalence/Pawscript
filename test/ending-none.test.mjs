// Owner picks None on an intro shot (the advice Track gives: "click its intro word and pick None") so it is tracked: his None is
// busy, so the quiet shot after it is no intro either. Once None is picked the shot shows no ending word, so the ending menu is also
// on the shot's right-click (Ending submenu), Back to the guess included.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const R = '../';
const { T, shots, base } = await import(R + 'test/timeline-fixtures.mjs');
const { normMarks } = await import(R + 'src/features/timeline/marks.js');
const { pathOfAct } = await import(R + 'src/features/timeline/paths.js');
const { shotEnding, shotKind } = await import(R + 'src/features/timeline/read.js');
const { setShotEnding } = await import(R + 'src/features/timeline/shotlist.js');
const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } };
const L = shots([3000, 3000, 3000, 6000], [quiet, quiet, quiet, {}]);
const marks = normMarks([base('AN1', 9000, { path: pathOfAct('AN1') })]);
test('None on intro shot 1 makes it tracked; shot 2 (after it) should not stay a generated intro', () => {
  assert.deepEqual([0, 1, 2].map((i) => shotEnding(T({ shots: L, marks }), i)), ['intro', 'intro', 'intro'], 'precondition');
  const t = T({ shots: setShotEnding(L, 1, 'none'), marks });
  assert.deepEqual([0, 1, 2].map((i) => shotEnding(t, i)), ['intro', null, null]);
});
const { shotMenu, menuRows } = await import(R + 'src/features/timeline/scenes-menu.js');
test('after None the shot shows no ending word, and its right-click still has Ending (None checked, Back to the guess)', () => {
  const S = setShotEnding(L, 1, 'none'), t = T({ shots: S, marks });
  assert.equal(shotKind(t, 1), null, 'no word to click');
  const calls = [], m = menuRows(shotMenu(S, 1, { ending: 'none' }, { ending: (v) => calls.push(v) }));
  const sub = m.find((r) => r.id === 'ending')?.items.filter((x) => !x.separator);
  assert.ok(sub, 'the shot menu has an Ending submenu');
  assert.deepEqual(sub.map((r) => [r.label, !!r.checked]), [['Intro', false], ['Outro', false], ['After', false], ['None', true], ['Back to the guess', false]]);
  sub[0].run(); sub.at(-1).run();
  assert.deepEqual(calls, ['intro', null]);
  const plain = menuRows(shotMenu(L, 3, { ending: 'none' }, {})).find((r) => r.id === 'ending').items;
  assert.ok(!plain.some((r) => r.id === 'ending-guess'), 'no pick of his: no Back to the guess');
});

test('a guessed ending is only a word: Track takes the shot, no label holds it, no strokes are made up; his pick still ends it', async () => {
  const { shotSkip, tagSpansOf, restEnding } = await import(R + 'src/features/timeline/read.js'), { shotFacts } = await import(R + 'src/lib/autorange.js');
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } };
  const of = (ending) => T({ shots: shots([3000, 3000, 3000], [quiet, {}, { ...quiet, ...(ending ? { ending } : {}) }]), marks: normMarks([base('AN1', 3000, { path: pathOfAct('AN1'), t1: 6000 })]) });
  const t = of();
  assert.deepEqual([0, 1, 2].map((i) => shotKind(t, i)), ['intro', null, 'after'], 'the words show');
  assert.deepEqual([0, 1, 2].map((i) => shotSkip(t, i)), ['', '', ''], 'T takes them all');
  assert.deepEqual(tagSpansOf(t), []);
  assert.deepEqual([0, 1, 2].map((i) => restEnding(t, i)), ['intro', null, null], 'only a hold at rest, never strokes');
  assert.deepEqual([0, 2].map((i) => shotFacts(t, i, t.fx, true).st), [null, null], 'tracked: ranged as any other shot');
  const his = of('after');
  assert.match(shotSkip(his, 2), /^after/); assert.equal(restEnding(his, 2), 'after'); assert.equal(shotFacts(his, 2, his.fx, true).st, 'after');
});
