// Owner 2026-12-14: "the whole thing can go and orgasm and finish go to the modifiers". The chapter system is gone; Orgasm and Finish
// are modifiers on the Actions row (families.js), signals to Autorange and Track (read.js hisShot / climaxSpans). Here: the two
// kinds (add, drag, what the readers make of them), the 1:1 proof that projects whose chapters convert give every reader what the
// chapters gave (chapters-docs.mjs; fixtures/chapters-head.json was made by the chapter code), and that nothing in src still
// reads or writes chapters (an old file's are read once, by the loader, to convert them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { T, shots, base, mod, moment, grepSrc } from './timeline-fixtures.mjs';
import { digests } from './chapters-docs.mjs';
import { NAMED } from '../src/features/timeline/families.js';
import { normMarks, addRanged } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { dragPlan } from '../src/features/timeline/action-rail.js';
import { ownedFxFor, followOwners } from '../src/features/timeline/owned-fx.js';
import { endingAuto, shotSkip, tagSpansOf } from '../src/features/timeline/read.js';
import { rangePlan } from '../src/lib/autorange.js';
import { planTracks } from '../src/lib/track-plan.js';

const AN1 = (t0, x = {}) => base('AN1', t0, { path: pathOfAct('AN1'), ...x });
const quiet = { describe: { summary: { acts: [], positions: [], views: [], count: 'two', species: ['canine'] }, tags: [] } };
const strokes = (a, b) => { const out = []; for (let t = a + 50, k = 0; t < b - 50; t += 250, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; };
/** Track's plan for the piece holding shot i. */
const track = (t, i) => planTracks(t, { trackerId: 'cotracker_points', trackers: [{ id: 'cotracker_points', roi: 'none' }] }).find((p) => p.sceneIdx.includes(i));

test('Orgasm and Finish are modifier kinds on the Actions row; addRanged makes them like Knotting', () => {
  assert.deepEqual([NAMED.orgasm.label, NAMED.orgasm.as, NAMED.finish.label, NAMED.finish.as], ['Orgasm', 'mod', 'Finish', 'mod']);
  const m = addRanged(normMarks([AN1(0)]), { kind: 'mod', tag: 'orgasm', t0: 4000, t1: 6000 });
  assert.deepEqual(m.filter((x) => x.kind === 'mod').map((x) => [x.tag, x.t0, x.t1]), [['orgasm', 4000, 6000]]);
  assert.equal(addRanged(m, { kind: 'mod', tag: 'finish', t0: 6000, t1: 9000 }).filter((x) => x.tag === 'finish').length, 1);
});

test('a drag moves an Orgasm and its orgasm effect follows; a Finish drags on its own', () => {
  const og = mod('orgasm', 4000, 6000), fin = mod('finish', 6000, 9000), t = T({ shots: shots([12000]), marks: normMarks([AN1(0), og, fin]) });
  const fx = [ownedFxFor(og, () => 'o1')];
  const moved = dragPlan(t, { id: og.id, part: 'body', at: 5000 }, 6000, 0);
  const o = moved.find((x) => x.id === og.id);
  assert.deepEqual([o.t0, o.t1], [5000, 7000]);
  assert.deepEqual(followOwners(fx, moved).map((e) => [e.on, e.t0, e.t1, e.muted]), [[og.id, 5000, 7000, undefined]]);
  const f = dragPlan(t, { id: fin.id, part: 't1' }, 10000, 0).find((x) => x.id === fin.id);
  assert.deepEqual([f.t0, f.t1], [6000, 10000]);
});

test('Autorange and Track read them: an Orgasm sends no span label and its owned orgasm is the orgasm band; a Finish keeps quiet shots tracked', () => {
  const S = shots([4000, 4000, 4000], [{}, {}, quiet]), script = strokes(0, 12000);
  const plain = T({ shots: S, marks: normMarks([AN1(0, { t1: 8000 })]) });
  assert.deepEqual([endingAuto(plain)[2], shotSkip(plain, 2)], ['after', ''], 'without one: the quiet end is guessed after, tracked all the same');
  assert.equal(track(plain, 2).action, 'track');
  const fin = T({ shots: S, marks: normMarks([AN1(0, { t1: 8000 }), mod('finish', 8000, 12000)]) });
  assert.deepEqual([endingAuto(fin)[2], shotSkip(fin, 2), track(fin, 2).action], [null, '', 'track'], 'a Finish over it: tracked like normal');
  assert.deepEqual(tagSpansOf(fin), [], 'and no label');
  const og = mod('orgasm', 4000, 8000), fx = [ownedFxFor(og, () => 'o1')];
  const t = T({ shots: S, marks: normMarks([AN1(0, { t1: 8000 }), og]), fx });
  assert.deepEqual(tagSpansOf(t).filter((x) => x.state === 'climax'), [], 'no climax label: it only drew a band over the Orgasm');
  assert.equal(rangePlan(t, script)[1].rule, 'orgasm', "Autorange's orgasm band");
  assert.equal(track(t, 1).action, 'track');
});

test('a U spurt sits inside the Orgasm and keeps its own effect', () => {
  const og = mod('orgasm', 4000, 8000), sp = moment('spurt', 5000), marks = normMarks([AN1(0), og, sp]);
  const fx = [ownedFxFor(og, () => 'o1'), ownedFxFor(sp, () => 's1')];
  assert.deepEqual(fx.map((e) => [e.kind, e.on]), [['orgasm', og.id], ['spurt', sp.id]]);
  const m = marks.find((x) => x.tag === 'spurt');
  assert.ok(m.t0 >= og.t0 && m.t0 < og.t1);
});

test('the 1:1 proof: projects whose chapters convert give every reader what the chapters gave', () => {
  const head = JSON.parse(readFileSync(new URL('./fixtures/chapters-head.json', import.meta.url), 'utf8')), now = digests();
  assert.deepEqual(Object.keys(now), Object.keys(head));
  for (const k of Object.keys(head)) {
    assert.deepEqual(now[k].digest, head[k].digest, k);
    assert.match(now[k].converted, /^Chapters are gone, so its Climax is an Orgasm modifier now/, k);
  }
});

test('nothing in src reads or writes chapters; the row, its module and its proposals are gone', () => {
  for (const f of ['chapters.js', 'ChaptersLane.svelte']) assert.equal(existsSync(new URL('../src/features/timeline/' + f, import.meta.url)), false, f);
  const re = /chapters\.js|ChaptersLane|CHAPTER_KINDS|chapterKindOf|chapterProposals|chapterMenu|chapterAt|normChapters|selectChapter|\b(doc|d|T|t|timeline)\.chapters\b|['"]chapter['"]/;
  // the loader converts an old file's chapters; io/project.js parses them; the layout migration names the old row
  const allowed = ['app/project-logic.js', 'lib/io/project.js', 'app/layout.svelte.js', 'features/inspector/state.svelte.js'];
  assert.deepEqual(grepSrc(re).filter((f) => !allowed.includes(f) && !f.startsWith('ui/kit/')), []);
});
