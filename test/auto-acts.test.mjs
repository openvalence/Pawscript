// Describe's sections on the Actions row (auto-acts.js): timing first, an unsure stretch a "?" over its exact span, the owner's marks kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSections, applyAutoActs, autoIds, shotAct } from '../src/features/timeline/auto-acts.js';
import { setTag, moveBoundary, baseSpans, normMarks } from '../src/features/timeline/marks.js';
import { railLayout } from '../src/features/timeline/action-rail.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { T, base, shots } from './timeline-fixtures.mjs';

const d = (acts, rating = 'explicit') => ({ tags: [], summary: { acts, positions: [], views: [], rating } });
const ANAL = d(['anal_penetration']), ORAL = d(['fellatio']), UNSURE = d([]), SAFE = d([], 'safe');
/** shots from [[t0, t1, describe, extra?]] */
const sh = (...l) => l.map(([start_ms, end_ms, describe, x]) => ({ start_ms, end_ms, ...(describe && { describe }), ...x }));
const spans = (secs) => secs.map((s) => [s.t0, s.t1, s.tags ? s.tags.join('+') : '?']);

test('an unsure shot is a "?" over exactly its span; it never merges with the confident shot beside it', () => {
  assert.deepEqual(spans(autoSections(sh([0, 4000, ANAL], [4000, 6500, UNSURE]))), [[0, 4000, 'anal+penetration'], [4000, 6500, '?']]);
  assert.deepEqual(spans(autoSections(sh([0, 4000, ANAL], [4000, 6500, UNSURE], [6500, 9000, ANAL]))), [[0, 4000, 'anal+penetration'], [4000, 6500, '?'], [6500, 9000, 'anal+penetration']]);
  assert.deepEqual(spans(autoSections(sh([0, 2000, UNSURE], [2000, 3000, UNSURE]))), [[0, 3000, '?']], 'a run of unsure shots is one "?"');
});

test('same act over touching shots is one section; another act starts its own at the cut', () => {
  assert.deepEqual(spans(autoSections(sh([0, 3000, ANAL], [3000, 7000, ANAL], [7000, 9000, ORAL]))), [[0, 7000, 'anal+penetration'], [7000, 9000, 'oral+penetration']]);
});

test('no act on a safe picture, a blank, an undescribed shot: no section; a blank or an undescribed shot stops a run', () => {
  assert.equal(shotAct({ start_ms: 0, end_ms: 1, describe: SAFE }), null);
  assert.equal(shotAct({ start_ms: 0, end_ms: 1, describe: ANAL, kind: 'blank' }), null);
  assert.deepEqual(spans(autoSections(sh([0, 3000, ANAL], [3000, 4000, null], [4000, 6000, ANAL], [6000, 6500, ANAL, { kind: 'blank' }], [6500, 9000, ANAL], [9000, 9500, SAFE]))),
    [[0, 3000, 'anal+penetration'], [4000, 6000, 'anal+penetration'], [6500, 9000, 'anal+penetration']]);
});

// paw-ndd9: the owner's edits (fix log, Dec 13: 6 of Describe's 9 sections deleted and their neighbors dragged over them) and his
// projects: a sex act runs on through its cutaways.
const EXPOSED = d([], 'explicit'), XRAY = d(['penetration', 'sex']);
EXPOSED.tags = [{ tag: 'penis', score: 0.99 }];
test('a sex act runs on through its cutaways (no act named, bodies only) when it comes back; a "?" still stops it', () => {
  assert.deepEqual(spans(autoSections(sh([0, 3000, ORAL], [3000, 4000, SAFE], [4000, 5000, EXPOSED], [5000, 8000, ORAL]))), [[0, 8000, 'oral+penetration']]);
  assert.deepEqual(spans(autoSections(sh([0, 3000, ORAL], [3000, 4000, SAFE], [4000, 8000, ANAL]))), [[0, 3000, 'oral+penetration'], [4000, 8000, 'anal+penetration']],
    'another act after the cutaway: the no-act shot is no one\'s');
  assert.deepEqual(spans(autoSections(sh([0, 3000, ANAL], [3000, 4000, UNSURE], [4000, 6000, ANAL]))), [[0, 3000, 'anal+penetration'], [3000, 4000, '?'], [4000, 6000, 'anal+penetration']]);
});

test('bodies-only shots right after a sex act are its end; after a no-act shot they are Presenting again', () => {
  assert.deepEqual(spans(autoSections(sh([0, 3000, ANAL], [3000, 4000, EXPOSED], [4000, 5000, EXPOSED], [5000, 6000, SAFE], [6000, 7000, EXPOSED]))),
    [[0, 5000, 'anal+penetration'], [6000, 7000, 'exposed']]);
});

test('an x-ray "penetration" beside "anal penetration" is the same act, named by the fuller one', () => {
  assert.deepEqual(spans(autoSections(sh([0, 2000, XRAY], [2000, 5000, ANAL], [5000, 6000, SAFE], [6000, 7000, XRAY]))), [[0, 7000, 'anal+penetration']]);
  assert.deepEqual(spans(autoSections(sh([0, 2000, ORAL], [2000, 5000, ANAL]))), [[0, 2000, 'oral+penetration'], [2000, 5000, 'anal+penetration']], 'two acts stay two');
});

test('Presenting runs never bridge: a safe shot between two bodies-only shots is a real change', () => {
  assert.deepEqual(spans(autoSections(sh([0, 3000, EXPOSED], [3000, 4000, SAFE], [4000, 6000, EXPOSED]))), [[0, 3000, 'exposed'], [4000, 6000, 'exposed']]);
});

test('applied: bases with their own edges, the "?" an unnamed base, each marked as Describe made it', () => {
  const S = sh([0, 4000, ANAL], [4000, 6500, UNSURE], [6500, 9000, null]);
  const m = applyAutoActs([], S, 9000), sp = baseSpans(m, 9000);
  assert.deepEqual(sp.map((s) => [s.t0, s.t1, s.tag]), [[0, 4000, 'AN1'], [4000, 6500, 'act']]);
  assert.equal(autoIds(m, 9000).size, 2);
  assert.equal(m.find((x) => x.tag === 'act').path, undefined, 'the "?" has no path: nothing named');
  assert.equal(applyAutoActs(m, S, 9000), null, 'again with the same describes: nothing changes');
});

test('the owner\'s marks are never changed: Describe fills only the time no base of his covers', () => {
  const mine = base('presenting', 0, { t1: 2000 }), open = base('AN1', 7000);   // his: one with an end, one open-ended to the video end
  const S = sh([0, 3000, ORAL], [3000, 5000, UNSURE], [5000, 9000, ANAL]);
  const m = applyAutoActs([mine, open], S, 9000);
  assert.ok(m.includes(open), 'his open-ended mark is the very same object');
  assert.equal(m.find((x) => x.id === mine.id).tag, 'presenting');
  const ids = autoIds(m, 9000);
  assert.deepEqual(baseSpans(m, 9000).map((s) => [s.t0, s.t1, ids.has(s.id) ? 'auto' : 'his']), [[0, 2000, 'his'], [2000, 3000, 'auto'], [3000, 5000, 'auto'], [5000, 7000, 'auto'], [7000, 9000, 'his']]);
});

test('picking the act on a "?" names it and makes it the owner\'s: a re-describe keeps it', () => {
  const S = sh([0, 4000, ANAL], [4000, 6500, UNSURE]);
  const m = applyAutoActs([], S, 6500), q = m.find((x) => x.tag === 'act');
  const named = setTag(m, q.id, { tag: 'presenting' }), n = named.find((x) => x.id === q.id);
  assert.equal(m.find((x) => x.t0 === 0).tag, 'AN1', 'a confident act keeps its name');
  assert.equal(n.tag, 'presenting');
  assert.equal(autoIds(named, 6500).has(n.id), false);
  const again = applyAutoActs(named, S, 6500);
  assert.equal(again, null, 'nothing to redo: his pick stays, the untouched anal section is the same');
});

test('a re-describe refreshes only the untouched automatic sections', () => {
  const S = sh([0, 3000, ANAL], [3000, 6000, ORAL], [6000, 9000, UNSURE]);
  let m = applyAutoActs([], S, 9000);
  const oral = baseSpans(m, 9000).find((s) => s.t0 === 3000).mark;
  m = moveBoundary(m, oral.id, 't1', 5000);   // the owner ends the oral earlier: his from now on
  const S2 = sh([0, 3000, ORAL], [3000, 6000, ANAL], [6000, 9000, ANAL]);   // Describe again says other things
  const next = applyAutoActs(m, S2, 9000), sp = baseSpans(next, 9000), ids = autoIds(next, 9000);
  assert.deepEqual(sp.filter((s) => s.id === oral.id).map((s) => [s.t0, s.t1, s.tag]), [[3000, 5000, 'MO1']], 'his edited section is kept as he left it');
  assert.deepEqual(sp.map((s) => [s.t0, s.t1, ids.has(s.id) ? 'auto' : 'his', s.tag]), [[0, 3000, 'auto', 'MO1'], [3000, 5000, 'his', 'MO1'], [5000, 9000, 'auto', 'AN1']]);
});

test('a section he deleted stays deleted where its neighbor now runs on; Describe again on one shot redoes only what meets it', () => {
  const S = sh([0, 3000, ANAL], [3000, 6000, ORAL], [6000, 9000, ANAL], [9000, 9500, null], [9500, 12000, ORAL]);
  const m = applyAutoActs([], S, 12000), [a, o] = baseSpans(m, 12000);
  const del = m.filter((x) => x.id !== o.id);   // he deletes the oral: the anal before it runs on to the next base (joined)
  assert.equal(autoIds(del, 12000).has(a.id), false, 'the anal now ends somewhere else: his');
  assert.equal(applyAutoActs(del, S, 12000)?.some((x) => x.tag === 'MO1' && x.t0 === 3000) ?? false, false, 'the oral does not come back');
  const S2 = S.map((s) => (s.start_ms === 9500 ? { ...s, describe: ANAL } : s));   // Describe again on the last shot only
  const next = applyAutoActs(m, S2, 12000, [{ t0: 9500, t1: 12000 }]);
  assert.deepEqual(baseSpans(next, 12000).map((s) => [s.t0, s.t1, s.tag]), [[0, 3000, 'AN1'], [3000, 6000, 'MO1'], [6000, 9000, 'AN1'], [9500, 12000, 'AN1']]);
  assert.ok(next.some((x) => x.id === a.id) && next.some((x) => x.id === o.id), 'the sections away from that shot are the same marks');
});

test('Describe again on the middle shot of one merged section keeps the neighbors\' sections', () => {
  const S = sh([0, 3000, ANAL], [3000, 6000, ANAL], [6000, 9000, ANAL]);
  const m = applyAutoActs([], S, 9000);
  assert.deepEqual(baseSpans(m, 9000).map((s) => [s.t0, s.t1, s.tag]), [[0, 9000, 'AN1']], 'one section over all three');
  const S2 = S.map((s) => (s.start_ms === 3000 ? { ...s, describe: ORAL } : s));
  const next = applyAutoActs(m, S2, 9000, [{ t0: 3000, t1: 6000 }]);
  assert.deepEqual(baseSpans(next, 9000).map((s) => [s.t0, s.t1, s.tag]), [[0, 3000, 'AN1'], [3000, 6000, 'MO1'], [6000, 9000, 'AN1']]);
  assert.equal(autoIds(next, 9000).size, 3, 'all still Describe\'s');
});

test('Actions row: an unnamed base is a neutral "?", not a family color', () => {
  const tl = T({ shots: shots([9000]), marks: normMarks([base('act', 0, { t1: 4000 }), base('AN1', 4000, { path: pathOfAct('AN1') })]) });
  const L = railLayout(tl, { view: { start: 0, span: 9000 }, w: 900 }), [q, a] = L.items.filter((i) => i.kind === 'base');
  assert.equal(q.unnamed, true);
  assert.equal(q.label, '?');
  assert.ok(!a.unnamed && a.label && a.label !== '?');
});

test('dev/describe-report.mjs: his edges Describe misses, its extra edges, its marks untouched / moved / renamed', async () => {
  const { tally } = await import('../dev/describe-report.mjs');
  const S = sh([0, 3000, ORAL], [3000, 4000, SAFE], [4000, 8000, ORAL], [8000, 9000, null]);
  const m = applyAutoActs([], S, 9000);
  assert.deepEqual(tally(S, m, 9000), { sections: 1, actions: 1, edges: 2, missed: 0, extra: 0, auto: 1, untouched: 1, moved: 0, renamed: [], dt: [] });
  const his = [...moveBoundary(m, m[0].id, 't1', 6000), base('AN1', 6000, { t1: 9000, path: pathOfAct('AN1') })];
  const r = tally(S, his, 9000);
  assert.deepEqual([r.missed, r.extra, r.moved, r.dt], [2, 1, 1, [0, -2000]], 'his 6000 and 9000 edges are not Describe\'s, its 8000 is not his');
  assert.equal(tally(S, [], 9000), null, 'no actions: nothing to score');
});

// paw-dan2: he deleted Describe's "?" over the last shot and Describe all laid it back. A section he deletes is remembered by its
// signature in doc.cleared (as Detect's cuts in cutsGone): Describe again never lays it, undo / redo take the memory with the
// mark, a project round trip keeps it, and an old project (no such entries) loads as before.
test('a Describe section he deleted is not laid again; undo / redo keep the memory with the mark; projects keep it', async () => {
  const { createServer } = await import('vite');
  const { fileURLToPath } = await import('node:url');
  const { projectDoc, appDocFrom } = await import('../src/app/project-logic.js');
  const { parse, serialize } = await import('../src/lib/io/index.js');
  const { normCleared } = await import('../src/lib/cleared.js');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), TR = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const CM = (await server.ssrLoadModule('/src/features/timeline/commands-marks.js')).default;
    // anal, an undescribed shot (a stop), then the "?" over the last shot: deleting it leaves its time uncovered
    const S = sh([0, 4000, ANAL], [4000, 5000, null], [5000, 8000, UNSURE]);
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), media: { path: 'C:/v/a.mp4', durationMs: 8000 }, shots: S, marks: [], ghosts: [] }, commands: CM, keys: false }), tr = TR.trackingFor(app);
    const tags = () => baseSpans(app.doc.marks, 8000).map((s) => [s.t0, s.t1, s.tag]);
    tr.describeActs();
    assert.deepEqual(tags(), [[0, 4000, 'AN1'], [5000, 8000, 'act']]);
    const q = app.doc.marks.find((m) => m.tag === 'act');
    assert.ok(app.commands.run('timeline.marks.delete', { id: q.id }));
    assert.deepEqual(app.doc.cleared, [{ kind: 'act', auto: q.auto }]);
    const n = app.history.index;
    tr.describeActs();
    assert.deepEqual([tags(), app.history.index], [[[0, 4000, 'AN1']], n], 'Describe again: not laid back, no step');
    app.undo();
    assert.deepEqual([tags(), app.doc.cleared], [[[0, 4000, 'AN1'], [5000, 8000, 'act']], []], 'undo: the mark and no memory');
    tr.describeActs();
    assert.equal(tags().length, 2, 'undone: Describe keeps it as it is');
    app.redo();
    assert.deepEqual([tags(), app.doc.cleared.length], [[[0, 4000, 'AN1']], 1], 'redo: deleted and remembered again');
    tr.describeActs();
    assert.deepEqual(tags(), [[0, 4000, 'AN1']]);
    // only what Describe laid is remembered: his own mark deleted leaves no entry
    const his = normMarks([...app.doc.marks, base('MO1', 5000, { t1: 6000 })]);
    app.transact('his', () => { app.doc.marks = his; });
    assert.ok(app.commands.run('timeline.marks.delete', { id: his.find((m) => m.tag === 'MO1').id }));
    assert.equal(app.doc.cleared.length, 1);
    // the .pawproj keeps it; an old project's cleared (hatches only, or none) loads as it was
    const d = app.doc, back = appDocFrom(parse(serialize(projectDoc({ media: d.media, axes: d.axes, shots: d.shots, marks: d.marks, cleared: d.cleared, ghosts: [], project: d.project }))), { path: 'C:/v/a.pawproj' });
    assert.deepEqual(back.cleared, d.cleared);
    assert.deepEqual(normCleared(null), []);
    const hatch = { kind: 'unsure', t0: 0, t1: 9, run: 'r' };
    assert.deepEqual(normCleared([hatch, { kind: 'act' }, { kind: 'act', auto: q.auto }]), [hatch, { kind: 'act', auto: q.auto }]);
    // Describe all that recognizes nothing says so; one that does says nothing
    const said = []; tr.path = tr.videoPath; app.toast = (t) => said.push(t); tr.describeParams = []; tr.job = async () => ({ result: {} });
    await tr.describeAll();
    assert.deepEqual(said, [], 'sections are there');
    app.transact('blank', () => { app.doc.marks = []; app.doc.shots = sh([0, 8000, null]); });
    await tr.describeAll();
    assert.deepEqual(said, ['Describe recognized no action. Add the actions by hand.']);
  } finally { await server.close(); }
});

// paw-xxzad: a shot with no act between two of Describe's sections was a gap between two actions, where no strokes play; on drawn
// animation the human strokes 76 % of that time.
const row = (marks, dur) => baseSpans(marks, dur).map((s) => [s.t0, s.t1, s.tag === 'act' && !s.path ? '?' : s.tag]);
const gapsOf = (shots, dur, { marks = [], scope = null, deleted } = {}) => applyAutoActs(marks, shots, dur, scope, deleted, true) || marks;
const oral = row(applyAutoActs([], sh([0, 9, ORAL]), 9), 9)[0][2], anal = row(applyAutoActs([], sh([0, 9, ANAL]), 9), 9)[0][2];

test('animation: a no-act shot between two sections is a "?" over exactly that shot; before the first and after the last there is none', () => {
  const L = sh([0, 1000, SAFE], [1000, 3000, ORAL], [3000, 4000, SAFE], [4000, 8000, ANAL], [8000, 9000, SAFE]);
  assert.deepEqual(row(gapsOf(L, 9000), 9000), [[1000, 3000, oral], [3000, 4000, '?'], [4000, 8000, anal]]);
  assert.deepEqual(row(applyAutoActs([], L, 9000), 9000), [[1000, 3000, oral], [4000, 8000, anal]], 'live action: the gap stays');
  assert.deepEqual(gapsOf(L, 9000, { marks: gapsOf(L, 9000) }).length, 3, 'Describe again: the same');
});
test('animation: a run of "?" is one; a blank, an undescribed shot, a cutaway shot and a cutaway inside an act stay as they are', () => {
  assert.deepEqual(row(gapsOf(sh([0, 2000, ORAL], [2000, 3000, SAFE], [3000, 4000, SAFE], [4000, 5000, UNSURE], [5000, 6000, SAFE], [6000, 9000, ANAL]), 9000), 9000), [[0, 2000, oral], [2000, 6000, '?'], [6000, 9000, anal]]);
  for (const [t, x] of [[SAFE, { kind: 'blank' }], [null], [SAFE, { cutaway: 'scene' }]])
    assert.deepEqual(row(gapsOf(sh([0, 2000, ORAL], [2000, 3000, t, x], [3000, 9000, ANAL]), 9000), 9000), [[0, 2000, oral], [3000, 9000, anal]]);
  assert.deepEqual(row(gapsOf(sh([0, 2000, ORAL], [2000, 3000, SAFE], [3000, 4000, SAFE, { kind: 'blank' }], [4000, 9000, ANAL]), 9000), 9000), [[0, 2000, oral], [2000, 3000, '?'], [4000, 9000, anal]], 'the shot beside a blank only');
  assert.deepEqual(row(gapsOf(sh([0, 2000, ORAL], [2000, 3000, SAFE], [3000, 9000, ORAL]), 9000), 9000), [[0, 9000, oral]]);
});
test('animation: a gap between two marks he drew stays; so does time he deleted or cut off a section of Describe\'s', () => {
  const L = sh([0, 2000, ORAL], [2000, 4000, SAFE], [4000, 9000, ANAL]), his = normMarks([{ id: 'x', kind: 'base', tag: 'MO1', t0: 0, t1: 2000 }, { id: 'y', kind: 'base', tag: 'AN1', t0: 4000, t1: 9000 }]);
  assert.equal(applyAutoActs(his, L, 9000, null, new Set(), true), null);
  assert.deepEqual(row(gapsOf(L, 9000, { marks: his.slice(0, 1) }), 9000)[1], [2000, 4000, '?'], 'only one of the two is his: Describe left it');
  const laid = gapsOf(L, 9000), q = laid.find((m) => m.tag === 'act');
  assert.deepEqual(row(gapsOf(L, 9000, { marks: normMarks([{ ...laid[0], t1: 2000 }, laid[2]]), deleted: new Set([q.auto]) }), 9000), [[0, 2000, oral], [4000, 9000, anal]], 'the "?" he deleted');
  // a named one he deleted, its shot now seen with no act, or unsure
  const was = applyAutoActs([], sh([0, 2000, ORAL], [2000, 4000, d(['handjob'])], [4000, 9000, ANAL]), 9000), gone = new Set([was[1].auto]);
  for (const now of [SAFE, UNSURE]) assert.deepEqual(row(gapsOf(sh([0, 2000, ORAL], [2000, 4000, now], [4000, 9000, ANAL]), 9000, { deleted: gone }), 9000), [[0, 2000, oral], [4000, 9000, anal]]);
  const oldP = JSON.stringify([['kind', 'base'], ['t0', 0], ['t1', 2000], ['tag', 'presenting']]);
  assert.deepEqual(row(gapsOf(sh([0, 2000, EXPOSED], [2000, 9000, ANAL]), 9000, { deleted: new Set([oldP]) }), 9000), [[2000, 9000, anal]], 'a Presenting he deleted before bodies only were a "?"');
  // End here on a section that ran over the shot
  const long = applyAutoActs([], sh([0, 4000, ORAL], [4000, 9000, ANAL]), 9000), cut = normMarks([{ ...long[0], t1: 2000 }, long[1]]);
  assert.deepEqual(row(gapsOf(L, 9000, { marks: cut }), 9000), [[0, 2000, oral], [4000, 9000, anal]]);
});
test('animation: one shot described fills the gaps beside it, and no other', () => {
  const L = sh([0, 2000, ORAL], [2000, 3000, SAFE], [3000, 5000, ANAL], [5000, 6000, SAFE], [6000, 8000, ORAL], [8000, 9000, SAFE], [9000, 12000, ANAL]);
  const old = applyAutoActs([], L, 12000);
  assert.deepEqual(row(gapsOf(L, 12000, { marks: old, scope: [{ t0: 0, t1: 2000 }] }), 12000).filter((r) => r[2] === '?'), [[2000, 3000, '?']]);
  assert.deepEqual(row(gapsOf(L, 12000, { marks: old, scope: [{ t0: 5000, t1: 6000 }] }), 12000).filter((r) => r[2] === '?'), [[5000, 6000, '?']]);
});
