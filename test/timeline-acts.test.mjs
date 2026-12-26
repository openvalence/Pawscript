import assert from 'node:assert/strict';
import test from 'node:test';
import { tagsOf, sceneTags, hasTag, toggleTag, actKind, actWords, TAG, TAG_CATEGORIES, ACT_TAG_NAMES } from '../src/features/timeline/acts.js';
import { splitAt } from '../src/features/timeline/scenes.js';
import { KIND } from '../src/features/timeline/kinds.js';
import { grepSrc } from './timeline-fixtures.mjs';

const D = (acts, tags = [], positions = []) => ({ tags, summary: { acts, positions, views: [], count: 'duo', knot: false, rating: 'explicit' } });
const T = (...acts) => tagsOf(D(acts));

test('tagsOf: e621 names -> where x what, the umbrella names only when nothing specific gave that category', () => {
  assert.deepEqual(T('anal_penetration'), ['anal', 'penetration']);
  assert.deepEqual(T('anal', 'anal_fingering'), ['anal', 'fingering']);
  assert.deepEqual(T('anal', 'rimming'), ['anal', 'licking']);                                   // rimming = anal licking
  assert.deepEqual(T('cunnilingus'), ['vaginal', 'licking']);
  for (const n of ['fellatio', 'irrumatio', 'deep_throat', 'oral_penetration']) assert.deepEqual(T(n), ['oral', 'penetration'], n);
  assert.deepEqual(T('oral_penetration', 'tongue_in_ass'), ['anal', 'tonguefucking']);            // the tongue, not a mouth penetration
  assert.deepEqual(T('tongue_in_pussy'), ['vaginal', 'tonguefucking']);
  assert.deepEqual(T('tongue_in_mouth'), ['kissing']);
  assert.deepEqual(T('french_kiss'), ['kissing']);
  assert.deepEqual(T('vaginal_fisting'), ['vaginal', 'fisting']);
  assert.deepEqual(T('anal_dildo'), ['anal', 'toy']);
  assert.deepEqual(T('dildo_insertion'), ['toy']);
  assert.deepEqual(T('sex', 'penetration', 'double_penetration'), ['anal', 'vaginal', 'penetration']);
  assert.deepEqual(T('spitroast', 'vaginal_penetration'), ['vaginal', 'oral', 'penetration']);
  assert.deepEqual(T('anal', 'vaginal_penetration'), ['vaginal', 'penetration']);               // bare anal: only without a specific where
  assert.deepEqual(T('anal'), ['anal']);
  assert.deepEqual(T('sex'), ['penetration']);
  assert.deepEqual(T('thrusting', 'anal_fingering'), ['anal', 'fingering']);
  // knotting / orgasm: never a tag (paw-8b4h), never guessed (paw-ix6c): the owner marks them
  assert.deepEqual(T('anal_knotting', 'knotting'), ['anal', 'penetration']);
  assert.deepEqual(tagsOf(D([], [], ['knot_sitting'])), []);
  assert.deepEqual(tagsOf(D(['fellatio'], [{ tag: 'cumshot', score: 0.8 }])), ['oral', 'penetration']);
  assert.ok(!TAG.orgasm.names.length && !TAG.knotting.names.length, 'no Describe names: nothing guesses them');
  assert.deepEqual(T('ball_lick', 'kissing'), ['licking', 'kissing']);
  assert.deepEqual(T('thigh_sex', 'handjob', 'footjob', 'titfuck'), ['handjob', 'footjob', 'titfuck', 'thighjob']);
  assert.deepEqual(tagsOf({ tags: [{ tag: 'x-ray_view', score: 0.9 }, { tag: 'anal_penetration', score: 0.7 }] }), ['internal', 'anal', 'penetration']);   // no summary: the tags
  assert.deepEqual(tagsOf(null), []);
  assert.deepEqual(T('unknown_act'), []);
});

test('labels, aliases, color: "anal penetration", "rimming", "double penetration + fellatio"; penetration takes its where\'s color', () => {
  const s = (...tags) => ({ tags });
  assert.deepEqual(actWords(s('anal', 'licking', 'fingering')), { aliases: ['rimming'], wheres: [], whats: ['fingering'] });
  assert.equal(actKind(s('oral', 'penetration')), 'oral'); assert.equal(actKind(s('anal', 'penetration')), 'penetration');
  assert.equal(actKind(s('penetration')), 'penetration'); assert.equal(actKind(s('anal', 'fingering')), 'foreplay');
  for (const t of TAG_CATEGORIES.flatMap((c) => c.tags)) if (t.kind) assert.ok(KIND[t.kind], t.id);
});

test('alias round trip: picking rimming toggles anal + licking, picking it again removes both; a shared part stays', () => {
  const a = { tags: toggleTag({}, 'rimming') };
  assert.deepEqual(sceneTags(a), ['anal', 'licking']);
  assert.deepEqual(sceneTags({ tags: toggleTag(a, 'rimming') }), []);
  assert.deepEqual(sceneTags({ tags: toggleTag(a, 'analingus') }), []);                          // a synonym
  const both = { tags: toggleTag(a, 'cunnilingus') };
  assert.deepEqual(sceneTags(both), ['anal', 'vaginal', 'licking']);
  assert.deepEqual(sceneTags({ tags: toggleTag(both, 'rimming') }), ['vaginal', 'licking']);     // licking still serves cunnilingus
  const d = { describe: D(['anal_penetration']) };                                               // half of it from the describe
  assert.deepEqual(sceneTags({ ...d, tags: toggleTag(d, 'double penetration') }), ['anal', 'vaginal', 'penetration']);
});

test('paw-8b4h: a modifier is never a scene tag: toggleTag refuses it, a bare id or a removal counts for nothing, a projected span counts where it meets', () => {
  assert.equal(toggleTag({}, 'knotting'), undefined);
  const a = { tags: ['anal'] };
  assert.equal(toggleTag(a, 'orgasm'), a.tags);
  assert.deepEqual(sceneTags({ tags: ['anal', 'penetration', 'knotting', '-orgasm'] }), ['anal', 'penetration']);
  assert.deepEqual(sceneTags({ start_ms: 0, end_ms: 10, tags: ['anal', { id: 'orgasm', t0: 5, t1: 20 }] }), ['anal', 'orgasm'], 'a span counts where it meets');
  assert.deepEqual(sceneTags({ start_ms: 0, end_ms: 10, tags: ['anal', { id: 'orgasm', t0: 10, t1: 20 }] }), ['anal'], 'only where it meets the scene');
  assert.deepEqual(toggleTag({ tags: ['anal', 'penetration'] }, 'penetration'), ['anal', '-penetration'], 'dropping penetration drops nothing else');
});

test('a split carries the tags', () => {
  const a = [{ start_ms: 0, end_ms: 1000, tags: ['knotting'] }, { start_ms: 1000, end_ms: 2000 }];
  assert.equal(splitAt(a, 500).filter((s) => s.tags?.[0] === 'knotting').length, 2);
});

test('paw-n00h dancing: from the describe tags (not in describe.py ACTS), a what of its own, solo-capable, foreplay family, busy, no where asked', async () => {
  const { TWO_ACTS, ACT_ROWS } = await import('../src/lib/fusion.js');
  const tg = (...n) => n.map((tag) => ({ tag, score: 0.9 }));
  for (const n of ['dancing', 'pole_dancing', 'twerking', 'shaking_butt']) assert.deepEqual(tagsOf(D([], tg(n))), ['dancing'], n);
  assert.deepEqual(tagsOf(D([], tg('erection', 'twerking'))), ['dancing'], 'a dance with the penis out is dancing, not exposed');
  assert.deepEqual(tagsOf(D(['anal_penetration'], tg('twerking'))), ['anal', 'penetration', 'dancing']);
  assert.deepEqual(tagsOf(D([], [{ tag: 'dancing', score: 0.3 }])), [], 'under MIN_SCORE');
  assert.deepEqual(tagsOf(D(['dancing'])), [], 'the summary acts never carry it: only the tags');
  const s = { start_ms: 0, end_ms: 1000, describe: D([], tg('dancing')) };
  assert.equal(actKind(s), 'foreplay');
  assert.equal(TAG.dancing.cat, 'what');
  assert.ok(!TWO_ACTS.includes('dancing') && ACT_ROWS.some((e) => e.acts.join() === 'dancing'));
});

test('paw-210e tailjob / tail penetration / facesitting: Hydra names, kinds, wheres, the hidden penetration, no shaft, fusion rows', async () => {
  const { isShaft } = await import('../src/features/tracking/groups.js');
  const { TWO_ACTS, ACT_ROWS } = await import('../src/lib/fusion.js');
  const tg = (...n) => n.map((tag) => ({ tag, score: 0.9 }));
  // tailjob: its own what now, never handjob's
  assert.deepEqual(tagsOf(D(['tailjob'], tg('tailjob'))), ['tailjob']);
  assert.deepEqual(tagsOf(D([], tg('tail_around_penis'))), ['tailjob']);
  assert.deepEqual(tagsOf(D(['handjob'], tg('handjob', 'tailjob'))), ['handjob', 'tailjob'], 'a hand and a tail: both');
  assert.ok(!TAG.handjob.names.includes('tailjob'));
  // tail penetration: the implied anal_penetration / penetration go (no penis), the where stays
  assert.deepEqual(tagsOf(D(['anal', 'anal_penetration'], tg('tail_in_ass', 'tail_insertion', 'anal_penetration'))), ['anal', 'tailpen']);
  assert.deepEqual(tagsOf(D(['vaginal_penetration'], tg('tail_in_vagina', 'vaginal_penetration'))), ['vaginal', 'tailpen']);
  assert.deepEqual(tagsOf(D(['sex', 'penetration'], tg('tail_insertion', 'sex', 'penetration'))), ['tailpen'], 'no umbrella penetration either');
  assert.deepEqual(tagsOf(D(['anal_penetration'])), ['anal', 'penetration'], 'plain penetration unchanged');
  // self penetration (paw-ix6c): Hydra's autopenetration, from the tags (not a describe.py act)
  assert.deepEqual(tagsOf(D(['anal_penetration'], tg('autopenetration', 'anal_penetration'))), ['anal', 'penetration', 'selfpen']);
  // a detected self penetration carries the penetration it implies, as the hand toggle does (the umbrella can't: selfpen is a what hit)
  assert.deepEqual(tagsOf(D(['masturbation', 'oral', 'penetration'], tg('autopenetration', 'masturbation'))), ['oral', 'penetration', 'selfpen', 'masturbation']);
  assert.deepEqual(tagsOf(D(['masturbation'], tg('autopenetration', 'masturbation'))), ['penetration', 'selfpen', 'masturbation']);
  assert.deepEqual(tagsOf(D(['tail_insertion'], tg('tail_insertion', 'autopenetration'))), ['penetration', 'tailpen', 'selfpen'], 'its own penis: the tail does not hide it');
  assert.deepEqual(tagsOf(D(['oral'], tg('autofellatio'))), ['oral', 'penetration', 'selfpen']);
  assert.deepEqual(sceneTags({ describe: D(['oral'], tg('autofellatio')), tags: ['-penetration'] }), ['oral', 'selfpen'], 'the owner can still drop it');
  assert.deepEqual(tagsOf(D(['anal_penetration'], [{ tag: 'autopenetration', score: 0.3 }])), ['anal', 'penetration'], 'under MIN_SCORE: no');
  assert.ok(ACT_TAG_NAMES.includes('autopenetration'));
  // autofellatio: self penetration in its own mouth (from the tags), its oral from the summary (a describe.py act), even beside another where
  assert.deepEqual(tagsOf(D([], tg('autofellatio'))), ['penetration', 'selfpen']);
  assert.deepEqual(tagsOf(D(['autofellatio', 'anal_penetration'], tg('autofellatio', 'anal_penetration'))), ['anal', 'oral', 'penetration', 'selfpen']);
  assert.ok(ACT_TAG_NAMES.includes('autofellatio'));
  // facesitting: from the tags (it is a describe POSITION), with the licking that comes with it
  for (const n of ['facesitting', 'butt_smother']) assert.deepEqual(tagsOf(D([], tg(n))), ['facesitting'], n);
  assert.deepEqual(tagsOf(D(['cunnilingus'], tg('facesitting', 'cunnilingus'))), ['vaginal', 'licking', 'facesitting']);
  assert.deepEqual(tagsOf(D(['anal_penetration'])).includes('facesitting'), false);
  const sc = (tags) => ({ start_ms: 0, end_ms: 1000, tags });
  const tj = sc(['tailjob']), tp = sc(['anal', 'tailpen']), tp0 = sc(['tailpen']), fs = sc(['facesitting']);
  assert.deepEqual([actKind(tj), actKind(tp), actKind(fs)], ['foreplay', 'penetration', 'foreplay']);
  const pen = { name: 'c1_penis', who: 'c1', part: 'penis', poly: [[0, 0], [0.1, 0], [0.1, 0.1]], t_ms: 100 };
  assert.ok(!isShaft(pen, tp) && isShaft(pen, sc(['anal', 'penetration'])), 'no shaft reading on a tail penetration');
  assert.ok(!TWO_ACTS.includes('tailjob') && !TWO_ACTS.includes('tailpen') && TWO_ACTS.includes('facesitting'));
  for (const a of ['tailjob', 'tailpen', 'facesitting']) assert.ok(ACT_ROWS.some((e) => e.acts.join() === a), a);
});

test('exposed: dick out, no act -- an umbrella over the describe tags, only when no other what hit; throbbing on a no-act scene', async () => {
  const tg = (...n) => n.map((tag) => ({ tag, score: 0.9 }));
  assert.deepEqual(tagsOf(D([], tg('erection'))), ['exposed']);
  for (const n of ['penis', 'genitals', 'exposed_penis', 'presenting', 'presenting_penis', 'knot', 'erect_penis']) assert.deepEqual(tagsOf(D([], tg(n))), ['exposed'], n);
  assert.deepEqual(tagsOf(D(['anal_penetration'], tg('erection', 'anal_penetration'))), ['anal', 'penetration']);   // a penetration scene never gets exposed too
  assert.deepEqual(tagsOf(D(['sex'], tg('erection'))), ['penetration']);   // a bare umbrella what still wins over exposed
  assert.deepEqual(tagsOf(D([], [{ tag: 'erection', score: 0.3 }])), []);   // under MIN_SCORE
  assert.deepEqual(tagsOf({ tags: tg('erection', 'handjob') }), ['handjob']);   // no summary: the tags are the acts pool, handjob hit
  // an x-ray view with no act named shows a penetration (paw-ix6c), never exposed; a named act keeps its own what
  assert.deepEqual(tagsOf({ ...D([], tg('penis', 'internal')), summary: { ...D([]).summary, views: ['internal'] } }), ['internal', 'penetration']);
  assert.deepEqual(tagsOf(D([], tg('x-ray_view'))), ['internal', 'penetration']);
  assert.deepEqual(tagsOf(D(['anal_fingering'], tg('x-ray_view'))), ['internal', 'anal', 'fingering']);
  assert.deepEqual(tagsOf(D([], tg('penis'))), ['exposed'], 'no x-ray: still exposed');
  assert.equal(TAG.exposed.cat, 'what');
  assert.equal(KIND.exposed.hex, '#B8695C');
  // a Throbbing modifier over a scene with no act (no implications, no where asked)
  const s = { start_ms: 0, end_ms: 1000, describe: D([], tg('erection')) };
  const t = { ...s, tags: [{ id: 'throbbing', t0: 0, t1: 1000 }] };   // a span over the whole shot
  assert.deepEqual(sceneTags(t), ['exposed', 'throbbing']);
});

test('penis where, thighjob, hotdogging: Hydra names, frottage word, colors, fusion rows', async () => {
  const { splitActs } = await import('../src/features/timeline/from-scenes.js');
  const { TWO_ACTS, ACT_ROWS } = await import('../src/lib/fusion.js');
  const tg = (...n) => n.map((tag) => ({ tag, score: 0.9 }));
  assert.deepEqual(tagsOf(D(['frottage'])), ['penis', 'grinding'], 'frottage = penis + grinding');
  assert.deepEqual(tagsOf(D(['grinding'])), ['grinding'], 'plain grinding has no where');
  assert.ok(!TAG.grinding.names.includes('thigh_sex'));
  assert.deepEqual(tagsOf(D(['thigh_sex'])), ['thighjob']);
  assert.deepEqual(tagsOf(D(['sex'], tg('penis_on_butt'))), ['hotdogging'], 'from the tags; sex gives no penetration beside it');
  assert.deepEqual(tagsOf(D(['thigh_sex'], tg('penis_on_butt'))), ['thighjob', 'hotdogging']);
  assert.equal(TAG.penis.kind, 'foreplay');
  assert.ok(!TAG.penis.needsWhere && TAG.hotdogging.from === 'tags' && !TAG.thighjob.from);
  assert.deepEqual(splitActs(['penis', 'grinding', 'handjob']), [['penis', 'grinding'], ['handjob']]);
  assert.ok(TWO_ACTS.includes('thighjob') && TWO_ACTS.includes('hotdogging'));
  for (const a of ['thighjob', 'hotdogging']) assert.ok(ACT_ROWS.some((e) => e.acts.join() === a), a);
});

test('paw-168y: an anal act draws in its own orange, apart from vaginal and from knotting; its kind stays penetration', async () => {
  const { KIND } = await import('../src/features/timeline/kinds.js');
  assert.notEqual(KIND.anal.color, KIND.penetration.color);
  assert.notEqual(KIND.anal.color, KIND.knotting.color);
  assert.equal(actKind({ tags: ['anal', 'penetration'] }), 'penetration', 'recipes, range families and track-plan read the kind');
});

test('no action-region UI writes regions or scene act tags any more', () => {
  // d.acts?.length / d.acts?.join: the tagger's act words on a Describe summary, not the regions.
  // scenes.js / state.svelte.js: the cut-move plumbing that keeps doc.acts on frames; goes in Task 2.4.
  const acts = grepSrc(/\bdoc\.acts\b|\bd\.acts\b(?!\?\.(length|join))/)
    .filter((f) => !/(regions|project-logic|live-action|timeline\/scenes)\.js$|(doc|tracking|project|timeline\/state)\.svelte\.js$/.test(f));
  assert.deepEqual(acts, []);
  // the tag writers have no allow-list: one coming back anywhere (state.svelte.js included) fails
  assert.deepEqual(grepSrc(/setSceneTags|toggleSceneTag|toggleTagOnShots/), []);
});
