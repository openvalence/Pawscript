// paw-68kqx: "half of the modifiers don't seem to do anything". A run used again over a baked-empty span plays there; an effect
// placed where nothing plays says so; Tremolo and Humanize defaults a device plays; the device-limit note; the tiles that changed
// nothing a device plays are no longer offered and still play in an old project.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyFx, fxParams, FX_KINDS, limitedShare } from '../src/lib/fx.js';
import { tremoloTop, resetParams } from '../src/lib/fx-kinds.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { LOOKS, looksFor } from '../src/lib/fx-looks.js';
import { runOp } from '../src/lib/edit/index.js';
import { getProfile, effectiveMaxSpeed } from '../src/lib/analyze/profiles.js';
import { limitSpeed } from '../src/lib/gen/util.js';
import { posAt } from '../src/lib/core/script.js';
import { clipEmpty } from '../src/lib/script-of.js';
import { CASES } from './fusion-synth.mjs';
import { docT } from './timeline-fixtures.mjs';

const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t <= t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const inS = (s, t0, t1) => s.filter((p) => p.at >= t0 && p.at < t1);
const ctxOf = (id) => { const p = getProfile(id); return { maxSpeed: effectiveMaxSpeed(p), minGapMs: p.minIntervalMs }; };
const reversals = (s, t0, t1) => { let r = 0; for (let i = 2; i < s.length; i++) if (s[i - 1].at > t0 && s[i - 1].at < t1 && Math.sign(s[i].pos - s[i - 1].pos) * Math.sign(s[i - 1].pos - s[i - 2].pos) < 0) r++; return r; };

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, F, CF, CA, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  F = await server.ssrLoadModule('/src/lib/finish.js');
  CF = await server.ssrLoadModule('/src/features/timeline/commands-fx.js');
  CA = await server.ssrLoadModule('/src/features/timeline/commands-add.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());

const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 10000 }];
const run = saw(0, 4000, 100, 30, 70);
function mk() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: run, source: { kind: 'tracker' } }], shots, fx: [], plan: [], loops: [] }, commands: CF.default, keys: false, backend: M.mockBackend() });
  app.settings.set('edit.asModifiers', false);
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  const tr = T.trackingFor(app);
  tr.links = shots.slice(0, 2).map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: 'run1', channel: 'primary' }));
  ST.bindApp(app);
  return { app, tr, toasts };
}

test('a run used again over a baked-empty span plays there, one undo step', () => {
  const { app, tr } = mk();
  app.edit('Cut', 'stroke', F.finalAxes(app).stroke.filter((p) => p.at >= 2000), { empty: true });   // Ctrl+X over every point of shot 1
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), [], 'baked empty: nothing plays');
  const n0 = app._history.entries.length;
  tr.useRun('run1', 0, 2000, 'Use #1 here');   // the run already plays there: only the baked-empty span goes   // the run already plays there: only the baked-empty span goes
  assert.equal(app._history.entries.length, n0 + 1, 'one undo step');
  assert.deepEqual(app.doc.bakedEmpty, []);
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), inS(run, 0, 2000), 'the run plays again');
  app.undo();
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), [], 'undo: baked empty again');
  app.redo();
  assert.deepEqual(inS(F.finalAxes(app).stroke, 0, 2000), inS(run, 0, 2000));
});

test('clipEmpty: only the ranges come out, only on the given axes', () => {
  const list = [{ axis: 'stroke', t0: 0, t1: 4000 }, { axis: 'roll', t0: 0, t1: 4000 }];
  assert.deepEqual(clipEmpty(list, new Set(['stroke']), [{ t0: 1000, t1: 3000 }]), [{ axis: 'stroke', t0: 0, t1: 1000 }, { axis: 'stroke', t0: 3000, t1: 4000 }, list[1]]);
  assert.deepEqual(clipEmpty(list, new Set(['stroke']), [{ t0: -5, t1: 5000 }]), [list[1]]);
  assert.equal(clipEmpty(list, new Set(['twist']), [{ t0: 0, t1: 4000 }]), list, 'nothing on that axis: the same list');
  assert.equal(clipEmpty(undefined, new Set(['stroke']), [{ t0: 0, t1: 1 }]), undefined);
});

// the review's case: run2 used over part of run1's emptied shot plays there; the rest of the shot stays empty (run1 does not come back)
test('Use run here over part of a baked-empty span cuts only that part out; a range end dragged over it too', () => {
  const run2 = saw(1000, 3000, 150, 20, 80), S = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 10000 }];
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [
    { id: 'run1', name: '#1', color: 'red', visible: true, script: run, source: { kind: 'tracker' } },
    { id: 'run2', name: '#2', color: 'blue', visible: true, script: run2, source: { kind: 'tracker' } }], shots: S, fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
  app.settings.set('edit.asModifiers', false); app.toast = () => {};
  const tr = T.trackingFor(app);
  tr.links = [{ t0: 0, t1: 4000, run: 'run1', channel: 'primary' }];
  app.edit('Cut', 'stroke', F.finalAxes(app).stroke.filter((p) => p.at >= 4000), { empty: true });
  app.doc.bakedEmpty = [...app.doc.bakedEmpty, { axis: 'roll', t0: 0, t1: 4000 }];   // another axis run2 has no script for
  const r = tr.useRun('run2', 1500, 2500, 'Use #2 here');
  assert.deepEqual(app.doc.bakedEmpty, [{ axis: 'stroke', t0: 0, t1: 1500 }, { axis: 'stroke', t0: 2500, t1: 4000 }, { axis: 'roll', t0: 0, t1: 4000 }]);
  const out = F.finalAxes(app).stroke;
  assert.deepEqual([inS(out, 0, 1500).length, inS(out, 2600, 4000).length], [0, 0], 'run1 does not come back');
  assert.ok(inS(out, 1500, 2500).length >= 5, 'run2 plays');
  tr.moveRangeEnd(r.id, 1, 2900);   // its end dragged out over more of the empty span: that part plays too
  const end = tr.runRanges.find((x) => x.run === 'run2').t1;
  assert.ok(end > 2500);
  assert.deepEqual(app.doc.bakedEmpty.filter((m) => m.axis === 'stroke'), [{ axis: 'stroke', t0: 0, t1: 1500 }, { axis: 'stroke', t0: end, t1: 4000 }]);
  app.undo();
  assert.deepEqual(app.doc.bakedEmpty.filter((m) => m.axis === 'stroke'), [{ axis: 'stroke', t0: 0, t1: 1500 }, { axis: 'stroke', t0: 2500, t1: 4000 }], 'one undo step each');
});

// a track (fake sidecar, as retrack-replace.test.mjs): a re-track over the whole emptied span replaces the run and plays (ONE undo
// step), a shorter one replaces it where they overlap; a track of another tracker takes its range with no undo step and is folded
// into the history, so an undo or a redo never brings the emptied span back over it
const hj = CASES.find((c) => c.id === 'handjob').make();
const HCH = Object.fromEntries(Object.entries(hj.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TAP = { id: 'tapnext_points', name: 'TAPNext++', params: [] };
// last: the sidecar stops there
function openTrack({ last = Infinity } = {}) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT([{ start_ms: 0, end_ms: 20000, tags: ['handjob'] }]), axes: { stroke: [] }, ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  const upTo = (l) => l.filter(([t]) => t <= last), ch = Object.fromEntries(Object.entries(HCH).map(([k, v]) => [k, upTo(v)]));
  tr.job = async (label) => (label === 'track' ? { result: { samples: upTo(HCH.who_pair_proj).map(([t]) => [t, 0.5]), points: saw(100, Math.min(19900, last), 400, 0, 100), scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }], channels: ch, notes: [] } } : { canceled: true });
  app.toast = () => {}; app.settings.set('edit.asModifiers', false);
  return { app, tr };
}
const CO = { id: 'cotracker_points', name: 'CoTracker3', params: [] };   // another tracker family: it takes its range beside the run, no undo step
const trackOver = async (tr, start, end, t = TAP) => (await tr.runTrack(t, { start, end }, { axis: 'auto' }, null, [], { replace: true })).run.id;
const cutAll = (app) => app.edit('Cut', 'stroke', [], { empty: true });
const strokeEmpty = (app) => (app.doc.bakedEmpty || []).filter((m) => m.axis === 'stroke').map((m) => [m.t0, m.t1]);

test('a re-track over a baked-empty span plays there, one undo step; a shorter track cuts out only its range', async () => {
  const { app, tr } = openTrack();
  await trackOver(tr, 0, 20000);
  cutAll(app);
  assert.equal(strokeEmpty(app).length, 1, 'baked empty');
  const n0 = app._history.entries.length;
  await trackOver(tr, 0, 20000);
  assert.deepEqual(strokeEmpty(app), []);
  assert.ok(F.finalAxes(app).stroke.length > 20, 'the new run plays');
  assert.equal(app._history.entries.length, n0 + 1, 'one undo step');
  app.undo();
  assert.equal(strokeEmpty(app).length, 1, 'undo: empty again');
  app.redo();
  const [[a, b]] = (cutAll(app), strokeEmpty(app));
  const id = await trackOver(tr, 5000, 15000);   // replaces the run where they overlap
  assert.ok(tr.runRanges.some((x) => x.run === id));
  assert.deepEqual(strokeEmpty(app), [[a, 5000], [15000, b]]);
});

test('a track folds its range into the history: a baked-empty span an undo or a redo still holds never comes back over it', async () => {
  {   // Cut, Ctrl+Z, Track, Ctrl+Y
    const { app, tr } = openTrack();
    await trackOver(tr, 0, 20000);
    cutAll(app); const [[a, b]] = strokeEmpty(app);
    app.undo();
    assert.deepEqual(strokeEmpty(app), []);
    await trackOver(tr, 5000, 15000, CO);
    assert.equal(app._history.entries.length, 1, 'no undo step: the redo is still there');
    app.redo();
    assert.deepEqual(strokeEmpty(app), [[a, 5000], [15000, b]]);
  }
  {   // Cut, Unbake, Track, Ctrl+Z
    const { app, tr } = openTrack();
    await trackOver(tr, 0, 20000);
    cutAll(app); const [[a, b]] = strokeEmpty(app);
    tr.unbake({ all: true });
    assert.deepEqual(strokeEmpty(app), []);
    await trackOver(tr, 5000, 15000, CO);
    app.undo();
    assert.deepEqual(strokeEmpty(app), [[a, 5000], [15000, b]]);
  }
});

// bug hunt: a run's end can be a fraction of a ms; clipped raw, a sliver of the empty span was
// left inside the range it wrote on whole ms, and that kept the whole new piece silent (24 fps: x.667 rounds up)
test('a re-track whose end is a fraction of a ms over an emptied shot plays, and the empty spans are whole ms', async () => {
  const { app, tr } = openTrack({ last: 14958 });
  app.player.frameMs = 1000 / 24;
  await trackOver(tr, 0, 20000);
  cutAll(app);
  const r = await tr.runTrack(TAP, { start: 0, end: 14958 + 1000 / 24 }, { axis: 'auto' }, null, [], { replace: true });
  const end = r.run.range.end;
  assert.ok(end % 1 > 0.5, `a fraction that rounds up: ${end}`);
  assert.deepEqual(strokeEmpty(app), [[Math.round(end), 20000]]);
  assert.ok(inS(F.finalAxes(app).stroke, 0, 15000).length > 20, 'the new run plays');
});

// bug hunt: the axes ghosts were derived after the range was taken, so only the stroke's empty span came out
test('a track over emptied axes plays on every axis it has (a re-track and a track of another tracker alike)', async () => {
  const { app, tr } = openTrack();
  await trackOver(tr, 0, 20000);
  const axes = app.doc.ghosts.filter((g) => g.source?.runId && g.axis).map((g) => g.axis);
  assert.ok(axes.length, 'the run has axes ghosts');
  const all = () => ['stroke', ...axes].map((axis) => ({ axis, t0: 0, t1: 20000 }));
  for (const t of [TAP, CO]) {
    app.doc.bakedEmpty = all();
    await trackOver(tr, 0, 20000, t);
    assert.deepEqual(app.doc.bakedEmpty, [], t.name);
  }
});

// bug hunt: baked goes per piece, so a baked-empty range grown over a live one silenced what it grew over
test('a baked-empty range dragged out over a live one: the part it reaches over plays, the emptied part stays empty', () => {
  const A = saw(0, 9900, 100, 30, 70), B = saw(0, 9900, 150, 20, 80);
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [
    { id: 'A', name: '#1', color: 'red', visible: true, script: A, source: { kind: 'tracker' } },
    { id: 'B', name: '#2', color: 'blue', visible: true, script: B, source: { kind: 'tracker' } }], shots: [{ start_ms: 0, end_ms: 10000 }], fx: [], plan: [], loops: [] }, keys: false, backend: M.mockBackend() });
  app.settings.set('edit.asModifiers', false); app.toast = () => {};
  const tr = T.trackingFor(app);
  app.doc.runRanges = [{ id: 'ra', run: 'A', t0: 0, t1: 5000, layer: 0 }, { id: 'rb', run: 'B', t0: 5000, t1: 10000, layer: 0 }];
  app.doc.bakedEmpty = [{ axis: 'stroke', t0: 5000, t1: 10000 }];
  tr.moveRangeEnd('rb', 0, 3000);
  assert.deepEqual(tr.runRanges.map((x) => [x.run, x.t0, x.t1]), [['A', 0, 3000], ['B', 3000, 5000], ['B', 5000, 10000]]);
  assert.deepEqual(tr.runRanges.filter((x) => x.id === 'rb').map((x) => [x.t0, x.t1]), [[3000, 5000]], 'the dragged range starts where he dropped it');
  const out = F.finalAxes(app).stroke;
  assert.deepEqual(inS(out, 3000, 5000), inS(B, 3000, 5000), 'B plays where it reaches');
  assert.deepEqual(inS(out, 5000, 10000), [], 'the emptied part stays empty');
  assert.deepEqual(inS(out, 0, 3000), inS(A, 0, 3000));
  // review: a second drag of the same handle moves it on (it snapped back to 5000 and a drag from there left a hole)
  tr.moveRangeEnd('rb', 0, 2000);
  assert.deepEqual(tr.runRanges.map((x) => [x.id === 'rb', x.run, x.t0, x.t1]), [[false, 'A', 0, 2000], [true, 'B', 2000, 5000], [false, 'B', 5000, 10000]]);
  const out2 = F.finalAxes(app).stroke;
  assert.deepEqual(inS(out2, 2000, 5000), inS(B, 2000, 5000));
  assert.deepEqual(inS(out2, 5000, 10000), []);
  app.undo(); app.undo();
  assert.deepEqual(tr.runRanges.map((x) => [x.run, x.t0, x.t1]), [['A', 0, 5000], ['B', 5000, 10000]], 'one undo step each');
});

test('an effect added where no strokes play says so, quietly; over strokes it does not', () => {
  const { app, toasts } = mk();
  app.mode = 'refine';
  CA.addModifierOver(app, 'tremolo', { t0: 5000, t1: 8000 });   // shot 3: no run, no points
  assert.deepEqual(toasts, [CF.NO_STROKES]);
  assert.equal(CF.NO_STROKES, 'No strokes play here, so this modifier has nothing to change');
  toasts.length = 0;
  CA.addModifierOver(app, 'tremolo', { t0: 500, t1: 1800 });
  assert.deepEqual(toasts, []);
  // an owned effect, its mark placed on the action line (commands-add.js): a spurt reads the second around its frame
  CF.noStrokesNote(app, [{ id: 'k', kind: 'knotting', t0: 6000, t1: 8000, params: {}, on: 'm1' }]);
  assert.deepEqual(toasts, [CF.NO_STROKES]);
  toasts.length = 0;
  app.doc.axes = { stroke: [{ at: 0, pos: 50 }, { at: 3000, pos: 50 }, { at: 9000, pos: 50 }] };   // the review's case: a hold
  CF.noStrokesNote(app, [{ id: 't', kind: 'knotting', t0: 4500, t1: 7500, params: { mode: 'single', popAt: 0.5 }, on: 'm4' }]);
  assert.deepEqual(toasts, [], 'a Tie over a hold makes its own move: no note');
  app.doc.axes = { stroke: [] };
  CF.noStrokesNote(app, [{ id: 'k', kind: 'knotting', t0: 6000, t1: 8000, params: {}, on: 'm1' }]);
  assert.deepEqual(toasts, [CF.NO_STROKES]);
  CF.noStrokesNote(app, [{ id: 's', kind: 'spurt', t0: 1000, t1: 1000, params: {}, on: 'm2' }, { id: 'o', kind: 'orgasm', t0: 6000, t1: 8000, muted: true, on: 'm3' }]);
  assert.deepEqual(toasts, [CF.NO_STROKES], 'a spurt on strokes, a muted orgasm: no note');
  // paw-v214m: an Orgasm and its spurts past the last point are silent until a later shot has points: the note gives that reason
  toasts.length = 0;
  const o = { id: 'o', kind: 'orgasm', t0: 6000, t1: 8000, params: {}, on: 'm3' }, sp = { id: 's', kind: 'spurt', t0: 7000, t1: 7000, params: {}, on: 'm5' };
  const ends = [{ at: 0, pos: 20 }, { at: 3000, pos: 20 }], goesOn = [...ends, { at: 9000, pos: 20 }];
  app.doc.axes = { stroke: ends };
  assert.equal(applyFx(ends, [o, sp]), ends, 'silent');
  CF.noStrokesNote(app, [o]); CF.noStrokesNote(app, [sp]);
  assert.deepEqual(toasts, [CF.NO_REACH, CF.NO_REACH]);
  app.doc.axes = { stroke: goesOn };
  assert.ok(applyFx(goesOn, [o, sp]).length > 3, 'both play once it goes on');
  CF.noStrokesNote(app, [o]); CF.noStrokesNote(app, [sp]);
  assert.equal(toasts.length, 2, 'no note then');
});

test('a new Tremolo is heard on the generic profile (and on the Capstan): depth 20, one shake a second under the top rate; no limit note', async () => {
  const { entryFx } = await server.ssrLoadModule('/src/features/timeline/library.js');
  const base = saw(0, 20000, 600, 20, 80), tile = looksFor('tremolo')[0];
  for (const id of ['generic', 'nucleus-capstan']) {
    const ctx = ctxOf(id), e = entryFx(tile, 'm', { t0: 2000, t1: 18000 }, ctx), out = applyFx(base, [e], ctx), d0 = limitSpeed(base, ctx.maxSpeed), d1 = limitSpeed(out, ctx.maxSpeed);
    assert.deepEqual(e.params, { depth: 20, rate: id === 'generic' ? 5 : 8 });
    // bug hunt: depth 25 at the top rate (6/s) read "The device's limits take most of this back" at once (0.87 taken back)
    const { app } = mk();
    app.doc.axes = { stroke: base };
    app.finishEnv = () => ({ profile: getProfile(id) });
    assert.equal(CF.limitNote(app, e), '', `${id}: a fresh Tremolo shows no limit note (${limitedShare(base, e, ctx).toFixed(2)} taken back)`);
    let m = 0, n = 0;
    for (let t = 2000; t <= 18000; t += 10, n++) m += Math.abs(posAt(d1, t) - posAt(d0, t));
    assert.ok(m / n >= 3, `${id}: mean change ${(m / n).toFixed(2)}`);
    assert.ok(reversals(d1, 2000, 18000) >= 4 * reversals(d0, 2000, 18000), `${id}: the shake reverses the stroke`);
  }
  assert.deepEqual([tremoloTop(80), tremoloTop(20), tremoloTop(undefined), tremoloTop(1e6)], [6, 25, 30, 1]);
  // its rate handle stops at the device's top rate
  const e = { id: 'm', kind: 'tremolo', t0: 2000, t1: 18000, params: { rate: 6 } }, h = handlesOf(e, fxParams(e), { base, rateMax: 6 }).find((q) => q.id === 'rate');
  assert.equal(h.set({ t: 2000 + 0.55 * 16000 + 100, pos: 6 }, {}).rate, 6, 'dragged toward 40/s: held at 6');
});

// bug hunt: a handle's double-click and a kind change gave the schema's (rate 8 past the rate handle's cap of 6, depth 12, subtle)
test('back to default: a new effect\'s values, under the device\'s top rate', () => {
  assert.deepEqual(resetParams('tremolo', ['rate'], { minGapMs: 80 }), { rate: 5 });
  assert.ok(resetParams('tremolo', ['rate'], { minGapMs: 80 }).rate <= tremoloTop(80), 'the rate handle\'s own cap');
  assert.deepEqual(resetParams('tremolo', ['depth'], {}), { depth: 20 });
  assert.deepEqual(resetParams('smooth', ['window'], {}), { window: undefined }, 'another kind: its schema default');
});

// bug hunt: a drag of the effect's handles on the stroke lane wrote it every frame, and the editor read the note every frame
test('the limit note is read once after the effect stops changing; another effect clears it at once', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { app } = mk(), shown = [];
    app.doc.axes = { stroke: saw(0, 20000, 130, 0, 100) };   // ~770 pos/s: a dwell would go past the ceiling
    app.finishEnv = () => ({ profile: getProfile('generic') });
    let e = { id: 'd', kind: 'shape', t0: 2000, t1: 18000, params: { dwellTop: 0.35 } };
    const r = CF.limitReader(app, (v) => shown.push(v));
    for (let k = 0; k < 30; k++) { e = { ...e, t1: 18000 - k }; r.read(() => e); mock.timers.tick(16); }   // a drag at 60 fps
    assert.deepEqual(shown, [''], 'nothing read during the drag');
    mock.timers.tick(250);
    assert.deepEqual(shown, ['', CF.LIMITED], 'read once when it stops');
    r.read(() => ({ id: 'x', kind: 'amplitude', t0: 0, t1: 1000, params: {} }));
    assert.equal(shown.at(-1), '', 'another effect: the old line goes at once');
    r.stop(); mock.timers.tick(1000);
    assert.equal(shown.length, 3, 'stopped: no read');
  } finally { mock.timers.reset(); }
});

test('a new Humanize is natural (20 ms, 3 pos); the Feel can be changed', async () => {
  const { entryFx } = await server.ssrLoadModule('/src/features/timeline/library.js');
  const base = saw(0, 10000, 400, 10, 90), e = entryFx(looksFor('humanize')[0], 'h', { t0: 0, t1: 10000 });
  assert.deepEqual(e.params, { preset: 'natural' });
  const want = runOp('humanize', base, { t0: 0, t1: 10000 }, { preset: 'natural', amount: 1, seed: 1, keepEnds: true }).script;
  assert.deepEqual(FX_KINDS.humanize.apply(base, 0, 10000, fxParams(e)), want);
});

// computed with master (7e3475d9) lib/fx.js applyFx on this base and these two effects: a saved Humanize (the old tile, amount 2.5,
// no preset) plays exactly as it did. A saved Tremolo changed on purpose on Dec 23 (paw-bmlb6.1): it shakes on the line itself, sized under
// the ceiling; its numbers are that day's
test('an old project\'s Humanize plays exactly as on master, its Tremolo as since Dec 23', () => {
  const base = saw(0, 20000, 600, 20, 80);
  const old = [{ id: 'h', kind: 'humanize', t0: 2000, t1: 9000, params: { amount: 2.5 } }, { id: 't', kind: 'tremolo', t0: 11000, t1: 18000, params: {} }];
  const print = (ctx, l = old) => { const r = applyFx(base, l, ctx); return { n: r.length, sum: r.reduce((s, p) => s + p.at * 7 + p.pos * 13, 0) }; };
  assert.deepEqual(print({ maxSpeed: 250, minGapMs: 80 }), { n: 98, sum: 8893723 }, 'generic');
  assert.deepEqual(print({ maxSpeed: 1200, minGapMs: 20 }), { n: 135, sum: 12680321 }, 'Capstan');
  assert.deepEqual(print({ maxSpeed: 1200, minGapMs: 20 }, [old[0]]), { n: 34, sum: 2378574 }, 'Humanize alone');
});

// owner Dec 18: the note is the realistic ceiling's (lib/finish.js CEILING), never the device profile's (the player fits the device)
test('the limit note: a dwell the ceiling takes back says so; one a body can play does not, whatever the device', () => {
  const { app } = mk();
  const e = { id: 'd', kind: 'shape', t0: 2000, t1: 18000, params: { dwellTop: 0.35 } };
  app.doc.axes = { stroke: saw(0, 20000, 417, 0, 100) };   // ~240 pos/s
  for (const id of ['generic', 'nucleus-capstan']) { app.finishEnv = () => ({ profile: getProfile(id) }); assert.equal(CF.limitNote(app, e), '', id); }
  assert.ok(limitedShare(app.doc.axes.stroke, { ...e, kind: 'amplitude', params: { factor: 0.55 } }, ctxOf('generic')) < 0.1, 'a smaller stroke fits: nothing taken back');
  app.doc.axes = { stroke: saw(0, 20000, 130, 0, 100) };   // ~770 pos/s: its dwells go past the ceiling
  assert.equal(CF.limitNote(app, e), CF.LIMITED);
  assert.equal(CF.LIMITED, 'Faster than a body moves: most of this is taken back');
});

test('Rounded turns, Punchier turns, Round the motion and Turns only are not offered; an old project\'s still play', () => {
  const ids = LOOKS.map((x) => x.id), kinds = LOOKS.map((x) => x.kind);
  for (const id of ['rounded', 'punchier', 'round-motion', 'turns-only']) assert.ok(!ids.includes(id), id);
  for (const k of ['extremes', 'midpoints', 'turnsOnly']) {
    assert.ok(!kinds.includes(k) && FX_KINDS[k].retired, k);
  }
  // an old project: its effects load and play as their appliers always did
  const base = saw(0, 10000, 300, 10, 90).flatMap((p, i) => [p, { at: p.at + 150, pos: i % 2 ? 45 : 55 }]);   // a point on every slope
  const old = [
    { id: 'a', kind: 'extremes', t0: 1000, t1: 3000, params: { amount: 10 } },
    { id: 'b', kind: 'midpoints', t0: 3500, t1: 5500, params: {} },
    { id: 'c', kind: 'turnsOnly', t0: 6000, t1: 8000, params: {} },
    { id: 'd', kind: 'shape', t0: 8500, t1: 9800, params: { accelIn: 0.7, accelOut: 0.7 } },
  ];
  const free = { maxSpeed: 0, minGapMs: 1 };
  for (const e of old) assert.notDeepEqual(applyFx(base, [e], free), base, `${e.kind} still changes the script`);
});

// paw-txcdg: the per-act textures (Wriggle, Flick, Slap) drop from the library and are heard on the generic profile and the
// Capstan: they reverse the stroke where it had no reversal, and the device's limits take little of them back (no limit note)
test('a new Wriggle, Flick and Slap are heard on the generic profile and the Capstan, with no limit note', async () => {
  const { entryFx } = await server.ssrLoadModule('/src/features/timeline/library.js');
  const base = saw(0, 20000, 1000, 20, 80);
  for (const id of ['wriggle', 'flick', 'slap']) {
    const tile = looksFor(id)[0];
    assert.ok(tile && tile.tip.length <= 60 && FX_KINDS[id].tip.length <= 60, `${id}: a tile, short tips`);
    for (const pid of ['generic', 'nucleus-capstan']) {
      const ctx = ctxOf(pid), e = entryFx(tile, 'm', { t0: 2000, t1: 18000 }, ctx), out = applyFx(base, [e], ctx);
      assert.ok(e, `${id} drops`);
      const { app } = mk();
      app.doc.axes = { stroke: base };
      app.finishEnv = () => ({ profile: getProfile(pid) });
      assert.equal(CF.limitNote(app, e), '', `${id} on ${pid}: no limit note (${limitedShare(base, e, ctx).toFixed(2)} taken back)`);
      assert.ok(reversals(out, 2000, 18000) >= reversals(base, 2000, 18000) + 15, `${id} on ${pid}: reversals ${reversals(base, 2000, 18000)} -> ${reversals(out, 2000, 18000)}`);
    }
  }
  assert.deepEqual(entryFx(looksFor('wriggle')[0], 'm', { t0: 0, t1: 1 }, { minGapMs: 80 }).params, { rate: 6 }, 'a new Wriggle under the device\'s top rate');
});
