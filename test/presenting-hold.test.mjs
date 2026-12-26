// owner Dec 18 ("hold them but give me an alternative I'd track"): Presenting / Spreading / Sniffing (the presenting family's
// acts, his tags in it) hold in Track like an Idle: no tracked strokes play there, the modifiers over them still do (Throbbing
// over a held Presenting is the normal case). A run he picks there (Use here, a source pick) plays. Teasing (the tip at the
// hole, not going in) is tracked, in a shallow band.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { normRanges } from '../src/lib/run-ranges.js';
import { heldSpansIn, silentSpansIn, shotCarried } from '../src/features/timeline/read.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { rangePlan } from '../src/lib/autorange.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t < t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const shots = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }, { start_ms: 8000, end_ms: 12000 }];
const run = { id: 'run1', script: saw(0, 12000, 250, 10, 90) };
const inS = (s, t0, t1) => s.filter((p) => p.at >= t0 && p.at < t1);
const turns = (s) => { let n = 0; for (let k = 1; k + 1 < s.length; k++) if ((s[k].pos - s[k - 1].pos) * (s[k + 1].pos - s[k].pos) < 0) n++; return n; };
const an1 = { tag: 'AN1', path: pathOfAct('AN1') };
const marks = (tag) => normMarks([{ id: 'a', kind: 'base', t0: 0, ...an1 }, { id: 'p', kind: 'base', t0: 4000, tag }, { id: 'b', kind: 'base', t0: 8000, ...an1 }]);

test('heldSpansIn: the held bases clipped; a pick of the run is saved (what plays over them: plays.test.mjs)', () => {
  const T = { shots, marks: marks('presenting'), fx: [], dur: 12000 };
  assert.deepEqual(heldSpansIn(T, 0, 12000), [[4000, 8000]]);
  assert.deepEqual(heldSpansIn(T, 5000, 6000), [[5000, 6000]]);
  assert.deepEqual(heldSpansIn({ ...T, marks: marks('teasing') }, 0, 12000), [], 'Teasing is tracked');
  const rr = [{ id: 'r', run: 'run1', t0: 0, t1: 12000, layer: 0 }];
  assert.equal(normRanges([{ ...rr[0], pick: true }])[0].pick, true, 'the pick is saved');
  assert.equal('pick' in normRanges(rr)[0], false);
});

test('a cutaway inside a held Presenting is not carried (nothing to carry, as under an Idle)', () => {
  const T = { shots: [shots[0], { ...shots[1], cutaway: 'scene' }, shots[2]], marks: marks('presenting'), fx: [], dur: 12000 };
  assert.equal(shotCarried(T, 1), false);
  assert.equal(shotCarried({ ...T, marks: marks('teasing') }, 1), true);
});

test('Teasing: its own run, a shallow band (out near the top, never deep)', () => {
  const T = { shots, marks: marks('teasing'), fx: [], dur: 12000 };
  const row = rangePlan(T, run.script)[1];
  assert.equal(row.family, 'tease');
  assert.ok(row.lo >= 60 && row.lo1 >= 60 && row.hi1 >= 95, `shallow: ${row.lo}..${row.hi} -> ${row.lo1}..${row.hi1}`);
  assert.notEqual(rangePlan(T, run.script)[0].run.id, row.run.id, 'not the penetration run around it');
});

test('a run is silent under a bridged cutaway, not under a tracked one', () => {
  const T = { shots: [shots[0], { ...shots[1], cutaway: 'scene' }, shots[2]], marks: [], fx: [], dur: 12000 };
  assert.deepEqual(silentSpansIn(T, 0, 12000), [[4000, 8000]]);
  assert.deepEqual(silentSpansIn(T, 5000, 9000), [[5000, 8000]]);
  assert.deepEqual(silentSpansIn({ ...T, shots: [shots[0], { ...shots[1], cutaway: 'timing' }, shots[2]] }, 0, 12000), []);
  assert.deepEqual(heldSpansIn(T, 0, 12000), [], 'and no action holds there');
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, TR, S, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  TR = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  S = await server.ssrLoadModule('/src/lib/script-of.js');
  F = await server.ssrLoadModule('/src/lib/finish.js');
});
after(() => server?.close());

function mk(tag, { fx = [], ranges = [{ id: 'rr1', run: 'run1', t0: 0, t1: 12000, layer: 0 }], shotsAs = shots } = {}) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1 fake', color: 'red', visible: true, script: run.script, source: { kind: 'tracker' } }], shots: shotsAs, marks: marks(tag), fx, plan: [], loops: [], runRanges: ranges, finish: { autorange: true } }, keys: false, backend: M.mockBackend() });
  app.toast = () => {};
  return { app, tr: TR.trackingFor(app) };
}

test('a shot made a cutaway after a Flow track over the whole video: the strokes around it go on through it, the run under it is silent until it is picked there', async () => {
  const cut = shots.map((s, i) => (i === 1 ? { ...s, cutaway: 'scene' } : s)), flat = { ...run, script: [...saw(0, 4000, 250, 10, 90), { at: 4500, pos: 50 }, { at: 7500, pos: 45 }, ...saw(8000, 12000, 250, 10, 90)] };
  const over = (marks, ranges) => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1 fake', color: 'red', visible: true, script: flat.script, source: { kind: 'tracker' } }], shots: cut, marks, fx: [], runRanges: ranges }, keys: false, backend: M.mockBackend() });
    app.toast = () => {}; const tr = TR.trackingFor(app); app.tracking = tr;
    return { app, tr, mid: inS(S.scriptOf(app), 4000, 8000) };
  };
  const all = [{ id: 'rr1', run: 'run1', t0: 0, t1: 12000, layer: 0 }], act = normMarks([{ id: 'a', kind: 'base', t0: 0, t1: 12000, ...an1 }]);
  const a = over(act, all);
  assert.ok(turns(a.mid) >= 12, `the beat of the shots around it: ${a.mid.length} points, ${turns(a.mid)} turns`);
  assert.ok(a.tr.bridges.some((b) => b.mode === 'carry' && b.t0 === 4000 && b.t1 === 8000));
  const none = over([], all);
  assert.equal(turns(none.mid), 0, 'no action under it: quiet');
  assert.ok(!none.mid.some((p) => p.at === 4500 || p.at === 7500), 'and not the run\'s points');
  assert.match(none.tr.whyHere(none.tr.heard[1][0], 1)[0], /^Nothing plays because this cutaway has no action under it$/);
  const mine = over(act, [{ ...all[0], t1: 4000 }, { id: 'rr2', run: 'run1', t0: 4000, t1: 8000, layer: 0, pick: true }, { ...all[0], id: 'rr3', t0: 8000 }]);
  assert.deepEqual(mine.mid.filter((p) => p.at === 4500 || p.at === 7500).length, 2, 'picked there: the run plays');
});

for (const tag of ['presenting', 'spreading', 'sniffing']) {
  test(`${tag} over a tracked run (an old project: no pick): held, no strokes play there; the run plays around it`, () => {
    const { app, tr } = mk(tag);
    const sc = S.scriptOf(app), mid = inS(sc, 4000, 8000);
    assert.equal(turns(mid), 0, `no strokes: ${mid.map((p) => p.pos)}`);
    assert.ok(mid.slice(1, -1).every((p) => p.pos === 100), `a hold at rest, eased from / to the run at its edges: ${mid.map((p) => p.pos)}`);
    assert.deepEqual(inS(sc, 0, 3500), inS(run.script, 0, 3500), 'the run plays before it');
    assert.deepEqual(inS(sc, 8500, 12000), inS(run.script, 8500, 12000), 'and after it');
    assert.ok(tr.bridges.some((b) => b.mode === 'held' && b.t0 === 4000 && b.t1 === 8000), 'the hold is a bridge, as an Idle\'s');
    assert.equal(tr.bakeState(1, 'stroke').state, 'live', 'the hold is live (nothing baked)');
  });
}

test('Throbbing over a held Presenting still pulses on the hold', () => {
  const { app } = mk('presenting', { fx: [{ id: 't', kind: 'throbbing', t0: 4000, t1: 8000, params: { period: 700, amount: 20 } }] });
  const fin = inS(F.finalOf(app), 4100, 7900), pos = fin.map((p) => p.pos);
  assert.ok(Math.max(...pos) - Math.min(...pos) >= 8 && turns(fin) >= 4, `pulses: ${pos}`);
  assert.ok(Math.max(...pos) >= 85, `on the hold near the top: ${pos}`);
});

test('a Throbbing that swells (his rabur3su one) has room on the hold: the hold sits its amount lower, the swells reach the top', () => {
  const { app } = mk('presenting', { fx: [{ id: 't', kind: 'throbbing', t0: 4000, t1: 8000, params: { period: 700, amount: 16, dir: 'swell' } }] });
  const fin = inS(F.finalOf(app), 4700, 7300), pos = fin.map((p) => p.pos);
  assert.ok(Math.max(...pos) - Math.min(...pos) >= 8 && turns(fin) >= 4, `swells: ${pos}`);
});

test('his pick over a Presenting plays: Use here, and a source pick on the shot', () => {
  const { app, tr } = mk('presenting');
  tr.useRun('run1', 4000, 8000, 'Use #1 here');
  assert.ok(app.doc.runRanges.some((r) => r.pick && r.t0 === 4000 && r.t1 === 8000), 'a pick is written even where the run already had a range');
  assert.deepEqual(inS(S.scriptOf(app), 4000, 8000), inS(run.script, 4000, 8000));
  const { app: b } = mk('presenting', { shotsAs: [shots[0], { ...shots[1], derives: { run1: { inherit: true, source: 'sem_c2_penis_ain' } } }, shots[2]] });
  assert.deepEqual(inS(S.scriptOf(b), 4000, 8000), inS(run.script, 4000, 8000), 'his source pick on the shot: the run plays');
});

test('Teasing over a run: the tracked strokes play, in its shallow band', () => {
  const { app } = mk('teasing');
  assert.deepEqual(inS(S.scriptOf(app), 4000, 8000), inS(run.script, 4000, 8000), 'tracked');
  const fin = inS(F.finalOf(app), 4600, 7700), pos = fin.map((p) => p.pos);   // past the pass's ease at the cut from the AN1 band
  assert.ok(turns(fin) >= 8, 'strokes');
  assert.ok(Math.min(...pos) >= 60 && Math.max(...pos) >= 90, `shallow, out near the top: ${Math.min(...pos)}..${Math.max(...pos)}`);
});

// Dec 19, his shot 11 ("Static", tagged Spreading): #15 and #16 tracked it and the script stayed flat (the strip hatched) until he
// picked the run with Use here; a Remove + Ctrl+Z (which took back the Use here, not the Remove) and a re-track left it flat again.
// His Track of a held shot is his pick there; a Track over more than the held shots still holds them.
function trackable(tag) {
  const { app, tr } = mk(tag, { ranges: [] });
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label, q) => {
    if (label !== 'track') return { canceled: true };
    const pts = run.script.filter((p) => p.at >= q.start_ms && p.at < q.end_ms);
    return { result: { samples: pts.map((p) => [p.at, p.pos / 100]), points: pts, scenes: shots.filter((s) => s.end_ms > q.start_ms && s.start_ms < q.end_ms).map((s) => ({ start_ms: Math.max(q.start_ms, s.start_ms), end_ms: Math.min(q.end_ms, s.end_ms), sign: 1 })), channels: {}, notes: [] } };
  };
  const track = async (t0, t1) => (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [] }, { start: t0, end: t1 }, {}, null, [], { replace: true })).run;
  return { app, tr, track };
}

test('his Track of a held shot (Spreading) plays there: the range it takes is his pick; a Track over more than it holds there', async () => {
  const a = trackable('spreading');
  await a.tr.runsLoad;
  const r = await a.track(4000, 8000);
  assert.ok(a.app.doc.runRanges.some((x) => x.run === r.id && x.pick && x.t0 === 4000 && x.t1 === 8000), 'a picked range');
  assert.ok(turns(inS(S.scriptOf(a.app), 4100, 7900)) >= 8, 'its strokes play');
  assert.equal(a.tr.silent.get(a.tr.runRanges.find((x) => x.run === r.id).id), undefined, 'no hatch on the strip');
  const b = trackable('spreading');
  await b.tr.runsLoad;
  const w = await b.track(0, 12000);
  assert.ok(b.app.doc.runRanges.filter((x) => x.run === w.id).every((x) => !x.pick), 'over all three shots: no pick');
  assert.equal(turns(inS(S.scriptOf(b.app), 4100, 7900)), 0, 'the Spreading still holds');
});

test('a run split on a held shot, one half flipped, tracked again: split again, and both halves keep the pick and play', async () => {
  const a = trackable('spreading');
  await a.tr.runsLoad;
  const r = await a.track(4000, 8000), B = a.tr.splitRun(r.id, 6000).id;
  a.tr.flipScene(0, a.tr.run(B));
  assert.ok(a.tr.run(B).flips.length && !a.tr.run(r.id).flips.length, 'one half flipped');
  await a.track(4000, 8000);
  const l = a.app.doc.runRanges;
  assert.deepEqual(l.map((x) => [x.t0, x.t1, x.pick]), [[4000, 6000, 'held'], [6000, 8000, 'held']]);
  assert.ok(l.every((x) => x.run !== r.id && x.run !== B), 'the new halves');
  assert.equal(a.tr.silent.size, 0, 'nothing is held');
  assert.ok(turns(inS(S.scriptOf(a.app), 4100, 5900)) >= 3 && turns(inS(S.scriptOf(a.app), 6100, 7900)) >= 3, 'both play');
});

test('his shot 11 sequence: track, Use here, Remove, Ctrl+Z brings the run back playing; a re-track over it plays too', async () => {
  const a = trackable('spreading');
  await a.tr.runsLoad;
  const r = await a.track(4000, 8000);
  a.tr.useRun(r.id, 4000, 8000, `Use ${a.tr.nameOf(r.id)} here`);
  const s0 = JSON.stringify(inS(S.scriptOf(a.app), 4000, 8000));
  a.tr.removeRun(r.id);
  assert.equal(turns(inS(S.scriptOf(a.app), 4100, 7900)), 0, 'removed: nothing plays');
  a.app.undo(); a.tr.syncShelf();
  assert.equal(JSON.stringify(inS(S.scriptOf(a.app), 4000, 8000)), s0, 'Ctrl+Z: the run is back and plays as before');
  const r2 = await a.track(4000, 8000);
  assert.ok(a.tr.runRanges.some((x) => x.run === r2.id && x.pick), 'the re-track takes the shot as his pick');
  assert.ok(turns(inS(S.scriptOf(a.app), 4100, 7900)) >= 8, 'and plays');
});

test('Track every action over a held shot: it stays held; the shot tracked by his selection plays', async () => {
  const a = trackable('presenting'), { tr } = a;
  await tr.runsLoad;
  tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++', roi: 'none', params: [] }]; tr.trackerId = 'tapnext_points';
  const items = tr.plan({ force: true });
  assert.ok(items.some((x) => x.action === 'track' && x.t0 === 4000 && x.t1 === 8000), 'the plan tracks the held shot on its own');
  await tr.runPlanned(items);
  const at = (t) => tr.runRanges.find((r) => t >= r.t0 && t < r.t1);
  assert.ok(at(2000) && at(6000) && at(10000), 'every shot tracked');
  assert.equal(turns(inS(S.scriptOf(a.app), 4100, 7900)), 0, 'the Presenting holds');
  await tr.trackShots([1]);
  assert.ok(turns(inS(S.scriptOf(a.app), 4100, 7900)) >= 8, 'he picked that shot: it plays');
});

// paw-t09g: a shot idle at its middle reads as the action in it, so its idle part is held by itself
test('an Idle over part of a shot rests there; the action before it is left to Track', () => {
  const m = normMarks([{ id: 'a', kind: 'base', t0: 0, ...an1 }, { id: 'h', kind: 'base', t0: 4000, tag: 'HA1', path: pathOfAct('HA1') }, { id: 'i', kind: 'base', t0: 5500, tag: 'idle' }, { id: 'b', kind: 'base', t0: 8000, ...an1 }]);
  const at = (ranges) => { const { app, tr } = mk('presenting', { ranges }); app.doc.marks = m; return { sc: S.scriptOf(app), br: tr.bridges.map((b) => [b.mode, b.t0, b.t1]) }; };
  const R = (id, t0, t1) => ({ id, run: 'run1', t0, t1, layer: 0 });
  const bare = at([R('r1', 0, 4000), R('r2', 8000, 12000)]);
  assert.deepEqual(bare.br, [['idle', 5500, 8000]]);
  assert.ok(inS(bare.sc, 6500, 7000).every((p) => p.pos === 100), 'at rest');
  const tracked = at([R('r1', 0, 5500), R('r2', 8000, 12000)]);
  assert.deepEqual(tracked.br, [['idle', 5500, 8000]]);
  assert.deepEqual(inS(tracked.sc, 4000, 5000), inS(run.script, 4000, 5000), 'the tracked action plays');
});

// paw-yl9e2: Describe laid a Presenting over every shot where the tagger saw bodies and named no act, and the hold emptied it (two of
// seventeen live videos came out with 2 points; the human strokes through nearly all of that time). No act named is a "?": the run plays.
test('a shot Describe names no act on plays its run, also saved and opened again; a Presenting he picks there holds, undo plays it again', async () => {
  const { projectDoc, appDocFrom } = await import('../src/app/project-logic.js');
  const { parse, serialize } = await import('../src/lib/io/index.js');
  const { setTag, moveBoundary } = await import('../src/features/timeline/marks.js');
  const see = (acts, tags = []) => ({ tags, summary: { acts, positions: [], views: [], rating: 'explicit' } });
  const bodies = see([], [{ tag: 'penis', score: 0.99 }]);
  const { app, tr } = mk('presenting', { shotsAs: [shots[0], { ...shots[1], describe: bodies }, { ...shots[2], describe: see(['fellatio']) }] });
  const play = () => inS(S.scriptOf(app), 4000, 8000), at = () => app.doc.marks.find((m) => m.t0 === 4000), plays = inS(run.script, 4000, 8000);
  app.doc.marks = []; tr.describeActs();
  assert.deepEqual([at().tag, at().path], ['act', undefined], 'a "?" over exactly that shot');
  assert.deepEqual(play(), plays, 'its strokes play');
  assert.equal(tr.silent.size, 0, 'and the strip shows the run playing');
  const d = appDocFrom(parse(serialize(projectDoc(app.doc))));
  assert.deepEqual(d.marks, app.doc.marks, 'saved and opened: the same marks');
  // his pick on it
  app.transact('Presenting', () => { app.doc.marks = setTag(app.doc.marks, at().id, { tag: 'presenting' }); });
  assert.equal(turns(play()), 0, 'he says Presenting: it holds');
  assert.equal(tr.silent.size, 1, 'and the strip says so');
  tr.describeActs();
  assert.equal(at().tag, 'presenting', 'Describe again leaves it');
  assert.equal(turns(play()), 0);
  app.undo();
  assert.deepEqual(play(), plays, 'undo: it plays again');
  // a project from before: Describe's own Presenting, untouched, is a "?" at the next Describe; one whose end he moved is his and holds
  const old = { id: 'o', kind: 'base', tag: 'presenting', t0: 4000, t1: 8000 }, auto = JSON.stringify([['kind', 'base'], ['t0', 4000], ['t1', 8000], ['tag', 'presenting']]);
  app.doc.marks = normMarks([{ ...old, auto }]); tr.describeActs();
  assert.deepEqual([at().tag, play()], ['act', plays]);
  app.doc.marks = moveBoundary(normMarks([{ ...old, auto }]), 'o', 't1', 7000); tr.describeActs();
  assert.equal(at().tag, 'presenting');
  assert.equal(turns(inS(S.scriptOf(app), 4100, 6900)), 0, 'his: it holds');
});

// paw-xxzad: the same for a shot with no act at all between two sections, on animation. The Live action switch changes no mark: the next Describe does.
test('a no-act shot between two sections plays its run on animation, saved and opened again, undone and redone; on live action it stays a gap', async () => {
  const { projectDoc, appDocFrom } = await import('../src/app/project-logic.js');
  const { parse, serialize } = await import('../src/lib/io/index.js');
  const LA = await server.ssrLoadModule('/src/features/tracking/live-action.js');
  const see = (acts, rating = 'explicit') => ({ tags: [], summary: { acts, positions: [], views: [], rating } });
  const { app, tr } = mk('presenting', { shotsAs: [{ ...shots[0], describe: see(['anal_penetration']) }, { ...shots[1], describe: see([], 'safe') }, { ...shots[2], describe: see(['fellatio']) }] });
  const play = () => inS(S.scriptOf(app), 4000, 8000), plays = inS(run.script, 4000, 8000), at = () => app.doc.marks.find((m) => m.t0 === 4000), heard = () => tr.heard[1].map((x) => x.by);
  app.doc.marks = []; app.doc.liveAction = { camera: 'handheld' }; tr.describeActs();
  assert.equal(at(), undefined); assert.equal(turns(play()), 0, 'live action: a gap, as before'); assert.deepEqual(heard(), ['moving']);
  LA.setLive(app, false);
  assert.equal(at(), undefined, 'the switch alone changes nothing'); assert.equal(turns(play()), 0);
  tr.describeActs();
  assert.deepEqual([at().tag, at().path], ['act', undefined]); assert.deepEqual(play(), plays); assert.deepEqual(heard(), ['run'], 'the strip shows the run');
  const back = appDocFrom(parse(serialize(projectDoc(app.doc))));
  assert.deepEqual(back.marks, app.doc.marks, 'saved and opened: the same marks');
  app.undo(); assert.equal(at(), undefined); assert.equal(turns(play()), 0);
  app.redo(); assert.deepEqual(play(), plays);
  LA.setLive(app, true); assert.deepEqual(play(), plays, 'the switch alone changes nothing');
  tr.describeActs(); assert.equal(at(), undefined); assert.equal(turns(play()), 0);
});
