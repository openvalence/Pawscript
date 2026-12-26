// paw-ynh8 (timeline Task 1.6): the read layer (timeline/read.js) and the proof that every reader sees what
// test/fixtures/timeline-head.json recorded (Task 6.3: the adapter is gone, the digest reads T).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOCS, digest } from './timeline-snapshot.mjs';
import { T, shots, base, mod } from './timeline-fixtures.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { actionRuns, shotActs, repositionsIn, shotEnding, runDescribe } from '../src/features/timeline/read.js';
import { shotCamera } from '../src/features/timeline/shotlist.js';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const HEAD = json('./fixtures/timeline-head.json');
// Task 6.1: the comparison with regions-head.json went (it held the tagger's old modHints). Task 6.3: the digest reads T only and
// still equals HEAD.
test('the proof: every reader sees what HEAD recorded', () => {
  for (const [name, t] of Object.entries(DOCS)) assert.deepEqual(digest(t), HEAD[name], name);
});
test('read: a six-beat POV shot tracks as one piece under the base holding its middle', () => {
  const t = T({ shots: shots([30000], [{ type: 'povTop' }]), marks: normMarks([base('presenting', 0), base('lookdown', 4000), base('stroking', 5000), base('lineup', 7000), base('AN1', 8000, { path: pathOfAct('AN1') })]) });
  assert.deepEqual([actionRuns(t), shotActs(t, 0), repositionsIn(t, 0, 30000)], [[[0, 0]], ['anal', 'penetration'], [[4000, 5000], [7000, 8000]]]);
  assert.equal(shotCamera(t.shots[0]), 'pov');
});
test('read: his After on a shot ends, an Idle action holds, a split restarts the run', () => {
  const t = T({ shots: shots([4000, 4000, 4000, 4000], [{}, {}, {}, { ending: 'after' }]), marks: normMarks([base('AN1', 0), base('AN1', 4000), base('idle', 8000)]) });
  assert.deepEqual([actionRuns(t), [0, 1, 2, 3].map((i) => shotEnding(t, i))], [[[0, 0], [1, 1], [2, 3]], [null, null, 'idle', 'after']]);
});
test('read: a quiet end shot reads after until an action is marked on it', () => {
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } }, AN1 = { path: pathOfAct('AN1') };
  const t = (marks) => T({ shots: shots([4000, 4000], [{}, quiet]), marks: normMarks(marks) });
  assert.equal(shotEnding(t([base('AN1', 0, { ...AN1, t1: 4000 })]), 1), 'after');
  assert.equal(shotEnding(t([base('AN1', 0, { ...AN1, t1: 4000 }), base('AN1', 4000, AN1)]), 1), null);
});
test('read: runDescribe is the describe of the action run\'s first described shot (a split starts its own)', () => {
  const d = { tags: [{ tag: 'cum', score: 0.9 }] }, t = (marks) => T({ shots: shots([4000, 4000, 4000], [{}, { describe: d }, {}]), marks: normMarks(marks) });
  assert.deepEqual([0, 1, 2].map((i) => runDescribe(t([base('AN1', 0)]), i)), [d, d, d]);
  assert.deepEqual([0, 1, 2].map((i) => runDescribe(t([base('AN1', 0), base('AN1', 8000)]), i)), [d, d, undefined]);
  assert.deepEqual([0, 1, 2].map((i) => runDescribe(t([]), i)), [undefined, d, undefined]);
});
// Task 6.3: the scenes model is gone: the view (adapter.js), regions.js, the structure tags and the camera splits
test('scenes, regions, the shim, structure tags and camera splits are gone', async () => {
  const { grepSrc } = await import('./timeline-fixtures.mjs'), { existsSync } = await import('node:fs');
  assert.deepEqual(grepSrc(/\bscenesView\(|\bnormScenes\(|\bsyncActs\(|\bwithStructure\(|split === 'camera'|split: 'camera'|cat === 'structure'|\b(d|doc)\??\.scenes\b|scenesOf\(/).filter((f) => !/shotlist\.js$/.test(f)), []);   // shotlist.js reads old `split` on load
  assert.equal(existsSync('src/features/timeline/regions.js') || existsSync('src/features/timeline/adapter.js'), false);
});

// The owner: shots under a Presenting action showed "intro" and he could not get rid of it. His marks win (an action or a modifier
// of his over a shot, an Orgasm or a Finish too: no guess on it), and his pick on the shot (`ending`) is the ending.
test('endings: no guess on his shots (an action or a modifier of his); Describe\'s untouched "?" counts as one', async () => {
  const { endingAuto, shotKind } = await import('../src/features/timeline/read.js');
  const { applyAutoActs } = await import('../src/features/timeline/auto-acts.js');
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } }, AN1 = { path: pathOfAct('AN1') };
  const S = shots([3000, 3000, 3000, 3000], [quiet, quiet, quiet, {}]), act = base('AN1', 9000, AN1);
  const t = (marks) => T({ shots: S, marks: normMarks(marks) });
  assert.deepEqual(endingAuto(t([act])).slice(0, 3), ['intro', 'intro', 'intro'], 'nothing of his: the quiet shots before the act are the intro');
  assert.deepEqual(endingAuto(t([base('presenting', 3000), act])).slice(0, 3), ['intro', null, null], 'under his Presenting: no guess (and the intro ends before it)');
  assert.deepEqual(endingAuto(t([act, mod('finish', 0, 6000)])).slice(0, 3), [null, null, null], 'a Finish over them: none (the intro would end before it)');
  assert.deepEqual(endingAuto(t([act, mod('orgasm', 3000, 6000)])).slice(0, 3), ['intro', null, null], 'an Orgasm over the second');
  assert.deepEqual([0, 1].map((i) => shotKind(t([base('presenting', 0), act]), i)), [null, null], 'no "intro" word');
  const unsure = { describe: { summary: { acts: [], positions: [], views: [], rating: 'explicit' }, tags: [] } };
  const S2 = shots([3000, 3000, 3000], [unsure, quiet, {}]), dm = applyAutoActs([], S2, 9000);
  assert.equal(dm.length, 1, 'Describe laid one "?" over the unsure shot');
  assert.equal(endingAuto(T({ shots: S2, marks: normMarks([...dm, base('AN1', 6000, AN1)]) }))[0], null, 'its untouched "?" is busy: something happens there');
  const named = [{ ...dm[0], tag: 'presenting', auto: undefined }];
  assert.equal(endingAuto(T({ shots: S2, marks: normMarks([...named, base('AN1', 6000, AN1)]) }))[0], null, 'named by him: his');
});

test('endings: no guess on a shot he painted parts in, so Track takes it; a suggested part says nothing', async () => {
  const { endingAuto, shotSkip } = await import('../src/features/timeline/read.js');
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } }, part = (source) => ({ ...quiet, groups: [{ name: 'c2_penis', source }] });
  const t = (x) => T({ shots: shots([3000, 3000, 3000, 3000], [{}, quiet, x, quiet]), marks: normMarks([{ ...base('AN1', 0, { path: pathOfAct('AN1') }), t1: 3000 }]) });
  assert.deepEqual(endingAuto(t(part('seeder'))), [null, 'after', 'after', 'after']);
  assert.equal(shotSkip(t(part('seeder')), 2), '', 'a guess is only a word');
  assert.deepEqual(endingAuto(t(part('user'))), [null, null, null, 'after'], 'what follows the last shot of his is still the after');
  assert.equal(shotSkip(t(part('user')), 2), '');
});
test('endings: his pick on the shot wins, None sticks, Track and the word follow it; a bad value is dropped on load', async () => {
  const { endingAuto, shotKind, shotSkip, markEnding } = await import('../src/features/timeline/read.js');
  const { setShotEnding, normShots } = await import('../src/features/timeline/shotlist.js');
  const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } };
  let S = shots([3000, 3000, 3000], [quiet, quiet, {}]);
  const t = () => T({ shots: S, marks: normMarks([base('AN1', 6000, { path: pathOfAct('AN1') })]) });
  assert.deepEqual([shotKind(t(), 0), shotSkip(t(), 0)], ['intro', ''], 'a guess: tracked all the same');
  S = setShotEnding(S, 0, 'intro');
  assert.equal(shotSkip(t(), 0), 'intro: nothing to track, generated', 'his pick');
  S = setShotEnding(S, 0, 'none');
  assert.deepEqual([endingAuto(t())[0], markEnding(t(), 0), shotKind(t(), 0), shotSkip(t(), 0)], [null, null, null, ''], 'None: no ending, tracked');
  assert.equal(shotKind(t(), 1), null, 'his None is busy: the quiet shot after it is no intro (review 2, paw-cfkc)');
  S = setShotEnding(S, 1, 'outro');
  assert.deepEqual([shotKind(t(), 1), endingAuto(t())[1]], ['outro', null]);
  S = setShotEnding(S, 2, 'none');
  assert.equal(markEnding(t(), 2), null, 'his None on his action shot');
  S = setShotEnding(S, 1, null);
  assert.equal(S[1].ending, undefined, 'back to the guess');
  assert.equal(setShotEnding(S, 1, 'idle'), null, 'not a pick');
  assert.equal(normShots([{ start_ms: 0, end_ms: 1, ending: 'later' }])[0].ending, undefined);
});

// QA walk: Describe's "?" over the last shots made them "outro": a flat hold was generated and T sent no job. Owner (timing over
// labels): a "?" means something happens here, name it. It is busy, never an intro / outro / after, and Track tracks it.
test('a "?" from Describe at the end is busy: no outro, nothing generated, Track tracks it', async () => {
  const { endingAuto, shotSkip, tagSpansOf } = await import('../src/features/timeline/read.js');
  const { applyAutoActs } = await import('../src/features/timeline/auto-acts.js');
  const named = { describe: { summary: { acts: ['masturbation'], positions: [], views: [], rating: 'explicit' }, tags: [{ cat: 'what', id: 'masturbation' }] } };
  const unsure = { describe: { summary: { acts: [], positions: [], views: [], rating: 'explicit' }, tags: [] } };
  const S = shots([5000, 5000, 5000, 5000], [named, named, unsure, unsure]), marks = applyAutoActs([], S, 20000);
  assert.ok(marks.some((m) => m.tag === 'act' && m.t0 === 10000), 'Describe laid a "?" over the last two shots');
  const t = T({ shots: S, marks });
  assert.deepEqual(endingAuto(t).slice(2), [null, null], 'no outro / after under the "?"');
  assert.deepEqual([shotSkip(t, 2), shotSkip(t, 3)], ['', ''], 'Track tracks them');
  assert.deepEqual(tagSpansOf(t).filter((x) => x.start_ms >= 10000), [], 'no idle span: nothing generated');
});
