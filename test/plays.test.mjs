// What plays here, from which run, and why (src/lib/plays.js; docs/superpowers/specs/2026-12-22-what-plays-here-design.md).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { segmentsOf, heardOf, whyOf, shapersAt, shapersText } from '../src/lib/plays.js';
import { channelPatch } from '../src/lib/runs-channel.js';
import { secondarySpans, modeWhy } from '../src/features/tracking/secondary-spans.js';
import { normRanges } from '../src/lib/run-ranges.js';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { secRun, S0, S1, T, N } from './secondary-synth.mjs';

const shot = { start_ms: 0, end_ms: 10000 };
const saw = (t0, t1) => { const s = []; for (let t = t0, i = 0; t < t1; t += 250, i++) s.push({ at: t, pos: i % 2 ? 90 : 10 }); return s; };
const ghost = { id: 'a', script: saw(0, 10000) };
const turns = (s) => { let n = 0; for (let k = 1; k + 1 < s.length; k++) if ((s[k].pos - s[k - 1].pos) * (s[k + 1].pos - s[k].pos) < 0) n++; return n; };
const range = (t0, t1, x = {}) => ({ id: `r${t0}`, run: 'a', t0, t1, layer: 0, ...x });
const segs = (o) => segmentsOf(o.shot ?? shot, { ranges: [range(0, 10000)], base: [], empty: [], ghostOf: (id) => (id === 'a' ? ghost : null), ...o });
const says = (list) => list.map((x) => [x.t0, x.t1, x.by]);

test('segments: a run plays; no range; two ranges with a hole between them', () => {
  assert.deepEqual(says(segs({})), [[0, 10000, 'run']]);
  assert.deepEqual(says(segs({ ranges: [] })), [[0, 10000, 'none']]);
  assert.deepEqual(says(segs({ ranges: [range(1000, 4000), range(6000, 9000)] })), [[0, 1000, 'none'], [1000, 4000, 'run'], [4000, 6000, 'none'], [6000, 9000, 'run'], [9000, 10000, 'none']]);
});

test('held: the held stretches are cut out of a range; his pick of the range or of the source on the shot plays through', () => {
  const held = [[1000, 2000], [5000, 7000]];
  assert.deepEqual(says(segs({ held })), [[0, 1000, 'run'], [1000, 2000, 'held'], [2000, 5000, 'run'], [5000, 7000, 'held'], [7000, 10000, 'run']]);
  assert.deepEqual(says(segs({ held, ranges: [range(500, 6000)] })), [[0, 500, 'none'], [500, 1000, 'run'], [1000, 2000, 'held'], [2000, 5000, 'run'], [5000, 6000, 'held'], [6000, 10000, 'none']]);
  assert.deepEqual(says(segs({ held, ranges: [range(0, 10000, { pick: true })] })), [[0, 10000, 'run']]);
  assert.deepEqual(says(segs({ held, chosen: (r) => r.run === 'a' })), [[0, 10000, 'run']]);
});

test('no points, baked, baked empty, another axis: the whole piece, by name', () => {
  assert.deepEqual(says(segs({ ghostOf: () => ({ id: 'a', script: saw(6000, 10000) }), ranges: [range(0, 5000), range(5000, 10000, { id: 'x' })] })), [[0, 5000, 'nopoints'], [5000, 10000, 'run']]);
  assert.deepEqual(says(segs({ base: [{ at: 9000, pos: 50 }] })), [[0, 10000, 'baked']]);
  assert.deepEqual(says(segs({ empty: [{ t0: 0, t1: 500 }] })), [[0, 10000, 'empty']]);
  assert.deepEqual(says(segs({ ghostOf: () => null })), [[0, 10000, 'axis']]);
});

test('segments lie end to end on whole ms, whatever the cuts', () => {
  const list = segs({ shot: { start_ms: 1000.4, end_ms: 8000.6 }, ranges: [range(0, 4000), range(4000, 10000, { id: 'b' })], held: [[1000.4, 2500.5]] });
  assert.deepEqual(says(list), [[1000, 2501, 'held'], [2501, 4000, 'run'], [4000, 8001, 'run']]);
  assert.deepEqual(list.map((x) => x.rid), ['r0', 'r0', 'b']);
});

// ---- the reasons, in the real store: what the strip, the Inspector and the Runs panel say about each shot ----
const root = fileURLToPath(new URL('..', import.meta.url)), AN1 = { tag: 'AN1', path: pathOfAct('AN1') };
let server, M, TR, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, TR, F] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/lib/finish.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());
const S3 = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }, { start_ms: 8000, end_ms: 12000 }];
/** Three shots, one run over all of them; marks: the bases; script: the run's points. */
function open({ marks = [{ id: 'a', kind: 'base', t0: 0, ...AN1 }], shots = S3, script = saw(0, 12000), ranges = [{ id: 'r', run: 'run1', t0: 0, t1: 12000, layer: 0 }], ...doc } = {}) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1 fake', color: 'red', visible: true, script, source: { kind: 'tracker' } }], shots, marks: normMarks(marks), fx: [], plan: [], loops: [], runRanges: ranges, finish: { joins: { off: true } }, ...doc } });
  app.toast = () => {};
  const tr = TR.trackingFor(app);
  tr.syncFills();
  return { app, tr, why: (t) => { const i = shots.findIndex((s) => t >= s.start_ms && t < s.end_ms), x = tr.heard[i].find((q) => t >= q.t0 && t < q.t1); return tr.whyHere(x, i); } };
}
const tagged = (tag) => [{ id: 'a', kind: 'base', t0: 0, ...AN1 }, { id: 'p', kind: 'base', t0: 4000, tag }, { id: 'b', kind: 'base', t0: 8000, ...AN1 }];

test('why: a run that plays has no reason; a held shot, the gap between two actions and a Line up say what plays instead', () => {
  const held = open({ marks: tagged('spreading') });
  assert.equal(held.why(1000), null);
  assert.deepEqual(held.why(5000), ['Held at the top because this shot is tagged Spreading', 'Use a run here to play it']);
  assert.deepEqual([...held.tr.silent.keys()], ['r'], 'the strip draws it on the range');
  assert.deepEqual(held.tr.playing.map((x) => [x.t0, x.t1]), [[0, 4000], [8000, 12000]], 'and the Runs panel lists what plays');
  const gap = open({ marks: [{ id: 'a', kind: 'base', t0: 0, t1: 5000, ...AN1 }, { id: 'b', kind: 'base', t0: 6000, ...AN1 }] });
  assert.equal(gap.why(5500)[0], 'One slow move plays in the gap between two actions');
  assert.equal(gap.why(4500), null);
  assert.equal(open({ marks: tagged('lineup') }).why(5000)[0], 'One slow move plays because this shot is tagged Line up');
  assert.equal(open({ marks: [{ id: 'p', kind: 'base', t0: 0, tag: 'lineup' }], shots: [S3[0]], ranges: [{ id: 'r', run: 'run1', t0: 0, t1: 4000, layer: 0 }] }).why(1000)[0], 'No strokes play because this shot is tagged Line up', 'the whole video: nothing to move between');
});

test('why: no points, baked, deleted points, no run, his own points', () => {
  const none = open({ script: [...saw(0, 4000), ...saw(8000, 12000)] });
  assert.deepEqual(none.why(5000), ['#1 fake has no points here, so it plays nothing', 'Track it again, or use another run here']);
  const baked = open({ axes: { stroke: saw(4000, 8000) } });
  assert.deepEqual(baked.why(5000), ['Baked points play here, not #1 fake', 'Unbake this piece to play the run']);
  assert.deepEqual(open({ bakedEmpty: [{ axis: 'stroke', t0: 4000, t1: 8000 }] }).why(5000), ['Nothing plays because the points here were deleted', 'Unbake this piece to play the run']);
  const free = [{ id: 'r', run: 'run1', t0: 0, t1: 4000, layer: 0 }];
  assert.deepEqual(open({ ranges: free }).why(5000), ['Nothing plays because no run is set here', 'Track the shot, or use a run here']);
  assert.deepEqual(open({ ranges: free, axes: { stroke: saw(4000, 8000) } }).why(5000), ['Your own points play here', '']);
});

test('why: cutaways, a blank, the intro', () => {
  const cut = (c) => [S3[0], { ...S3[1], cutaway: c }, S3[2]], split = [{ id: 'r', run: 'run1', t0: 0, t1: 4000, layer: 0 }, { id: 'r2', run: 'run1', t0: 8000, t1: 12000, layer: 0 }];
  assert.deepEqual(open({ shots: cut('scene'), ranges: split }).why(5000), ['Strokes from the shots around it play because this shot is a cutaway', '']);
  const over = heardOf([{ t0: 4000, t1: 8000, by: 'run', run: 'a', rid: 'r' }], [{ t0: 4000, t1: 6000, name: 'fill' }], []);
  assert.deepEqual(says(over), [[4000, 6000, 'bridge'], [6000, 8000, 'run']], 'a bridge wins over the piece it covers, and only there');
  assert.deepEqual(whyOf(over[0], { run: '#1 fake', cut: 'timing' }), ['This cutaway takes its timing from #1 fake and its depth from the shots around it', 'Set it to Not a cutaway to play the run']);
  assert.equal(open({ shots: [S3[0], { ...S3[1], kind: 'blank' }, S3[2]], ranges: split }).why(5000)[0], 'Held because this shot is blank');
  assert.equal(open({ shots: [{ ...S3[0], ending: 'intro' }, S3[1], S3[2]], ranges: [{ id: 'r', run: 'run1', t0: 4000, t1: 12000, layer: 0 }] }).why(1000)[0], 'Held at the top because this shot is the intro');
});

test('every reason is a plain sentence that fits a tooltip line, with no period of its own', () => {
  const by = ['held', 'moving', 'nopoints', 'axis', 'baked', 'empty', 'none'].map((by) => ({ by, run: 'a' })), modes = ['fill', 'carry', 'hold', 'after', 'insertion', 'intro', 'idle', 'outro'].map((mode) => ({ by: 'bridge', mode, run: 'a' }));
  for (const x of [...by, ...modes]) for (const cut of [null, 'timing']) for (const line of whyOf(x, { run: '#12b', tag: 'Presenting', cut }).filter(Boolean)) {
    assert.ok(/^[A-Z#]/.test(line) && !/[.;—]/.test(line) && line.length <= 82, `${line.length}: ${line}`);
  }
});

test('Knotting, a push and a Winking over a run that plays are named; a Winking that keeps the strokes is not', () => {
  const fx = [{ id: 'k', kind: 'knotting', t0: 1000, t1: 3000 }, { id: 'w', kind: 'winking', t0: 5000, t1: 6000 }, { id: 'w2', kind: 'winking', t0: 7000, t1: 7500, params: { mix: 100 } }, { id: 'k2', kind: 'knotting', t0: 9000, t1: 9500 }];
  assert.deepEqual(shapersText(shapersAt({ fx }, 0, 10000), String), ['Knotting replaces its strokes from 1000 to 3000 and at 1 more place.', 'Winking holds its strokes still from 5000 to 6000.']);
  assert.deepEqual(shapersAt({ fx }, 3000, 5000), []);
});

test('a secondary whose Override or Blend changes nothing says why; one that acts says nothing', () => {
  const run = (o) => ({ ...secRun(o), id: 'sec' }), END = T[N - 1] + 1, pieces = [{ kind: 'run', id: 'sec', t0: 0, t1: END }], HJ = { tag: 'HA1', path: pathOfAct('HA1') };
  const w = { run: () => '#1', shot: () => '', source: (d) => d.source, action: 'Handjob', part: (p) => p };
  const say = (mode, d = { smart: true }, r = run(), x = {}, ps = pieces) => modeWhy({ id: 's', kind: 'second', t0: S0, t1: S1, mode, ...HJ, ...x }, ps, () => r, () => d, w);
  assert.equal(say('override'), null, 'the hand drives it');
  assert.equal(say('ignore'), null, 'a label by choice');
  assert.deepEqual(say('override', { smart: true, source: 'proj' }), ['Override has no effect because the source is proj', 'Set the source to Fused to use the mode']);
  assert.equal(say('blend', { smart: false })[0], 'Blend has no effect because Smart stroke is off');
  assert.equal(say('override', { smart: true, fuse: { actsOff: ['handjob'] } })[0], 'Override has no effect because its tag is turned off in Adjust');
  assert.deepEqual(say('override', undefined, run({ handTracked: false })), ['Override has no effect because #1 does not follow the hand', 'Paint the hand, then track the action']);
  assert.deepEqual(say('blend', undefined, { ...run(), blendIdle: [[S0, S1]] }), ['Blend has no effect because the main action strokes all through', 'Set it to Override to use its motion']);
  assert.equal(say('override', undefined, undefined, {}, [])[0], 'Override has no effect because no run plays under it');
  assert.equal(say('override', undefined, undefined, { tag: 'spreading', path: undefined })[0], 'Override has no effect because Handjob names no moving part');
  // each of them really changes nothing in the compose, and the one that says nothing does change it
  const play = (mode, d, r = run()) => JSON.stringify(Array.from(channelPatch(r, 'fused', {}, [], { aspect: 16 / 9, derives: [d], spans: secondarySpans([{ id: 'b', kind: 'base', tag: 'AN17', path: pathOfAct('AN17'), t0: 0 }, { id: 's', kind: 'second', t0: S0, t1: S1, mode, ...HJ }]) }).points0.pos));
  assert.notEqual(play('override', { smart: true }), play('ignore', { smart: true }));
  for (const d of [{ smart: true, source: 'proj' }, { smart: false }, { smart: true, fuse: { actsOff: ['handjob'] } }]) assert.equal(play('override', d), play('ignore', d));
});

// ---- Use a run here: one row that makes a run play where it is silent, and only there ----
/** The stores with a tracked run (30 fps, a 2 Hz stroke, a gap between two actions at 4.0 to 6.0 s) and the strip's own menu. */
async function tracked(marks) {
  const strip = await server.ssrLoadModule('/src/features/tracking/RunRangeStrip.svelte'), { app, tr } = open({ marks, ranges: [], shots: [{ start_ms: 0, end_ms: 12000 }] });
  app.doc.ghosts = [];
  tr.openVideo(app.doc.media?.path || null);
  const ts = Array.from({ length: 360 }, (_, i) => Math.round((i * 1000) / 30)), pairs = ts.map((t) => [t, 0.5 + 0.4 * Math.sin((2 * Math.PI * 2 * t) / 1000)]);
  tr.job = async (label) => (label === 'track' ? { result: { samples: pairs, points: channelPoints(pairs), scenes: [{ start_ms: 0, end_ms: 12000, sign: 1 }], channels: { g1_proj: pairs } } } : { canceled: true });
  await tr.runsLoad;
  const run = (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [] }, { start: 0, end: 12000 }, {}, null, [], { replace: true })).run;
  const row = (t) => { const r = tr.runRanges.find((x) => t >= x.t0 && t < x.t1); return strip.rangeItems(tr, r, t).find((x) => x.label === 'Use a run here').items; };
  return { app, tr, run, row, at: (t0, t1) => F.finalAxes(app).stroke.filter((p) => p.at >= t0 && p.at < t1), live: (t0, t1) => tr.liveOf('stroke').script.filter((p) => p.at >= t0 && p.at < t1), why: (t) => { const x = tr.heard[0].find((q) => t >= q.t0 && t < q.t1); return tr.whyHere(x, 0); } };
}
const channelPoints = (pairs) => pairs.filter(([, v], i) => i && i < pairs.length - 1 && (v - pairs[i - 1][1]) * (pairs[i + 1][1] - v) <= 0).map(([at, v]) => ({ at, pos: Math.round(v * 100) }));
const GAP = [{ id: 'a', kind: 'base', t0: 0, t1: 4000, ...AN1 }, { id: 'b', kind: 'base', t0: 6000, ...AN1 }];

test('Use a run here on the gap between two actions: the run plays through that gap and nothing else changes; undo brings the slow move back', async () => {
  const a = await tracked(GAP), before = a.live(0, 12000);
  assert.ok(turns(a.live(0, 3900)) >= 10 && turns(a.live(4100, 5900)) === 0, 'the run plays around the gap, a slow move in it');
  assert.deepEqual(a.why(5000), ['One slow move plays in the gap between two actions', 'Use a run here to play it']);
  const [own] = a.row(5000);
  assert.match(own.label, /^#1 TAPNext\+\+ · 0:04.*0:06/, 'the piece\'s own run, over the silent stretch only');
  assert.ok(!a.row(2000)[0].run, 'where it plays there is nothing to use');
  own.run();
  assert.deepEqual(a.tr.runRanges.map((r) => [r.t0, r.t1, r.pick]), [[0, 4000, undefined], [4000, 6000, true], [6000, 12000, undefined]]);
  assert.ok(turns(a.live(4100, 5900)) >= 5, `its strokes play in the gap: ${a.live(4000, 6000).map((p) => p.pos)}`);
  assert.equal(a.why(5000), null);
  assert.deepEqual([...a.live(0, 4000), ...a.live(6000, 12000)], before.filter((p) => p.at < 4000 || p.at >= 6000), 'the strokes around it keep their depth');
  a.app.undo(); a.tr.flipPreview = { run: '-', list: [] }; a.tr.dropPreviews();   // (the effect that recomposes on an undo runs in the app only)
  assert.deepEqual(a.live(0, 12000), before, 'Ctrl+Z: as before');
});

test('Use a run here on a held stretch and on a Line up; a run with no points there is gray and says why', async () => {
  for (const tag of ['spreading', 'lineup']) {
    const a = await tracked(tagged(tag));
    assert.ok(turns(a.live(4100, 7900)) === 0 && a.why(5000)[1] === 'Use a run here to play it', tag);
    a.row(5000)[0].run();
    assert.ok(turns(a.live(4100, 7900)) >= 10, `${tag}: plays`);
    assert.equal(a.why(5000), null);
  }
  const b = open({ script: saw(0, 4000) }), strip = await server.ssrLoadModule('/src/features/tracking/RunRangeStrip.svelte');
  const [row] = strip.rangeItems(b.tr, b.tr.runRanges[0], 5000).find((x) => x.label === 'Use a run here').items;
  assert.ok(row.disabled && row.tip === '#1 fake has no points here, so it plays nothing');
});

test("the pick Track sets by itself plays over a hold, never over a gap between two actions; it is saved as Track's", async () => {
  const pick = (p, marks) => { const o = open({ marks, ranges: [{ id: 'r', run: 'run1', t0: 0, t1: 12000, layer: 0, pick: p }] }); return o.why(5500); };
  const gap = [{ id: 'a', kind: 'base', t0: 0, t1: 5000, ...AN1 }, { id: 'b', kind: 'base', t0: 6000, ...AN1 }];
  assert.equal(pick('held', tagged('spreading')), null);
  assert.equal(pick('held', gap)[0], 'One slow move plays in the gap between two actions');
  assert.equal(pick(true, gap)?.[0] ?? null, null, 'his own pick plays through it');
  assert.deepEqual(normRanges([{ id: 'r', run: 'a', t0: 0, t1: 1, layer: 0, pick: 'held' }, { id: 'q', run: 'a', t0: 1, t1: 2, layer: 0, pick: 'x' }]).map((r) => r.pick), ['held', undefined]);
});
