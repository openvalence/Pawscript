// paw-yt8q: T / Ctrl+T (track.gridFrame / track.run) and the Track / Track ROI buttons (tracking/TrackButtons.svelte) are one
// path: the command. It tracks what selection.js trackSpan names: the I-O range (paw-qkji: over any selection), else the
// selected shots / the scene at the playhead. A stand-in tracking store records the span it was handed. Before: the buttons set that
// range, the keys tracked the I-O range or the whole video; paw-168y.6: Track passes the span, doc.range is never written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: noGlob(compile(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});

const root = new URL('../src/', import.meta.url);
const { default: list } = await import(new URL('features/tracking/commands.js', root));
const { adoptTracking } = await import(new URL('features/tracking/tracking.svelte.js', root));
const { setSel } = await import(new URL('features/timeline/state.svelte.js', root));
const { shown } = await import(new URL('lib/shown.svelte.js', root));
const { whyOf } = await import(new URL('app/commands.js', root));
const byId = Object.fromEntries(list.map((c) => [c.id, c]));

// paw-x8we: Ctrl+T tracks one painted part (parts: the names painted in the range); none painted, a box set by code (box) is tracked
function setup({ mode = 'track', range = null, t = 5000, parts = [], box = true, sel = null } = {}) {
  const ran = [];
  const app = {
    mode, durationMs: 10000, doc: { media: { path: 'x.mp4', durationMs: 10000 }, range, fx: [], shots: [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 10000 }] },
    player: { timeMs: t }, settings: { get: (k, d) => d, set() {} }, toast: (m, k, o) => ran.push(['toast', m, o?.action?.label]), commands: { keysFor: () => [], winner: () => null, run: (id) => ran.push(['cmd', id]) },
  };
  const span = (sp) => (sp ? { t0: sp.t0, t1: sp.t1 } : 'whole video');   // the span the command handed over (none: the store's own span; its kind: track-roi-playhead-span.test)
  const s = { videoPath: 'x.mp4', canGrid: true, canTrack: true, canPart: true, trackers: [], trackRoi: box ? { kind: 'box', x: 0.1, y: 0.1, w: 0.2, h: 0.2 } : null, selected: null,
    paintedParts: () => parts.map((name) => ({ name, group: { name, t_ms: 4500, poly: [] } })), trackPart: (n, sp) => ran.push(['part', n, span(sp)]),
    gridFrame: (o) => ran.push(['grid', span(o?.span)]), track: (_, o) => ran.push(['roi', span(o?.span)]), trackShots: (s) => ran.push(['shots', s]) };
  adoptTracking(app, s);
  shown.app = app; setSel(sel ?? undefined);   // paw-p07s: Track reads the app's own selection (selection.js trackSpan); `tl` is the shown app's
  return { app, ran, s, run: (id, a) => { assert.ok(byId[id].when(app), `${id} enabled`); return byId[id].run(app, a); } };
}

test('Ctrl+T, one part painted: that part, over the scene at the playhead (the range first)', () => {
  setSel();
  const { run, ran } = setup({ parts: ['c2_penis'] });
  run('track.run');
  assert.deepEqual(ran, [['part', 'c2_penis', { t0: 4000, t1: 10000 }]]);
});

test('Ctrl+T with a part named (the pick menu\'s row) tracks it; {all} is the old panel Track', () => {
  setSel();
  const { run, ran } = setup({ parts: ['c2_penis', 'c1_anus'] });
  run('track.run', { part: 'c1_anus' });
  run('track.run', { all: true });
  assert.deepEqual(ran, [['part', 'c1_anus', { t0: 4000, t1: 10000 }], ['roi', { t0: 4000, t1: 10000 }]]);
});

test('Ctrl+T with nothing painted and no box: opens the Groups tool on the video and says to paint the part; nothing tracked (paw-bunr)', () => {
  setSel();
  const { run, ran } = setup({ box: false });
  run('track.run');
  assert.deepEqual(ran, [['cmd', 'tracking.groups'], ['toast', 'Paint the part to track on the video', undefined]]);
});

test('Ctrl+T over a painting with no part yet asks for its part, not for a painting', () => {
  setSel();
  const { app, run, ran } = setup({ box: false });
  app.doc.shots[1].groups = [{ name: 'unassigned_1', t_ms: 5000, poly: [] }];
  run('track.run');
  assert.deepEqual(ran.at(-1), ['toast', 'Pick the part of the painted group first: point at it, then {tracking.groupsAssign}', undefined]);
  app.doc.shots[1].groups = [];
});

test('T with nothing selected tracks the scene at the playhead (what the chips name), not the whole video', () => {
  setSel();
  const { run, ran } = setup();
  run('track.gridFrame');
  assert.deepEqual(ran, [['grid', { t0: 4000, t1: 10000 }]]);
});

test('Ctrl+T with nothing selected: Track ROI on the scene at the playhead', () => {
  setSel();
  const { run, ran } = setup();
  run('track.run');
  assert.deepEqual(ran, [['roi', { t0: 4000, t1: 10000 }]]);
});

test('an I-O range set with nothing selected is tracked as it is (T and the buttons)', () => {
  setSel();
  const { run, ran } = setup({ range: { t0: 1000, t1: 9000 } });
  run('track.gridFrame');
  run('track.run');
  assert.deepEqual(ran, [['grid', { t0: 1000, t1: 9000 }], ['roi', { t0: 1000, t1: 9000 }]]);
});

test('paw-qkji: a range set after the shots wins: Track tracks the range, not the selected shots; the range stays as it was', () => {
  const { run, ran, app } = setup({ range: { t0: 1000, t1: 9000 }, sel: { active: 0, shots: [0] } });
  run('track.gridFrame');
  run('track.run');
  assert.deepEqual(ran, [['grid', { t0: 1000, t1: 9000 }], ['roi', { t0: 1000, t1: 9000 }]]);
  assert.deepEqual(app.doc.range, { t0: 1000, t1: 9000 }, 'doc.range untouched');
  setSel();
});

test('paw-qkji: {all} with shots that are not one run tracks them shot by shot only while the range is theirs', () => {
  const shots = [{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 6000 }, { start_ms: 6000, end_ms: 10000 }];
  const { run, ran, app } = setup({ range: { t0: 0, t1: 10000 }, sel: { active: 0, shots: [0, 2] } });
  app.doc.shots = shots;
  run('track.run', { all: true });
  assert.deepEqual(ran, [['shots', [0, 2]]], 'range = the shots\' span: just those shots');
  ran.length = 0; app.doc.range = { t0: 1000, t1: 2000 };
  run('track.run', { all: true });
  assert.deepEqual(ran, [['roi', { t0: 1000, t1: 2000 }]], 'another range: the range');
  setSel();
});

test('paw-69n87: T and Ctrl+T with shots picked that are not side by side hand over just those shots, never the ones between', () => {
  const spans = [];
  const { run, app, s } = setup({ range: { t0: 0, t1: 10000 }, sel: { active: 0, shots: [0, 2, 3] } });
  app.doc.shots = [0, 3000, 6000, 8000].map((t, k, l) => ({ start_ms: t, end_ms: l[k + 1] ?? 10000 }));
  Object.assign(s, { gridFrame: (o) => spans.push(o.span), paintedParts: (s) => { spans.push(s); return [{ name: 'c2_penis' }]; }, trackPart: (n, s) => spans.push(s) });
  run('track.gridFrame');
  run('track.run');
  assert.equal(spans.length, 3);
  for (const s of spans) assert.deepEqual([s.shots, s.spans], [[0, 2, 3], [{ t0: 0, t1: 3000 }, { t0: 6000, t1: 10000 }]]);
  spans.length = 0; setSel({ active: 0, shots: [0, 1, 2, 3] });
  run('track.gridFrame');
  assert.equal(spans[0].shots, undefined, 'one unbroken run: its span');
  setSel();
});

test("Track with shots selected and no range: the shots' span, doc.range never written (paw-168y.6)", () => {
  const { run, ran, app } = setup({ parts: ['c2_penis'], sel: { active: 1, shots: [1] } });
  run('track.gridFrame');
  run('track.run');
  assert.deepEqual(ran, [['grid', { t0: 4000, t1: 10000 }], ['part', 'c2_penis', { t0: 4000, t1: 10000 }]]);
  assert.equal(app.doc.range, null, 'no range written');
  setSel();
});

test('a live selection is tracked as it is', () => {
  const { run, ran } = setup({ range: { t0: 0, t1: 4000 }, sel: { active: 0, shots: [0] } });
  run('track.gridFrame');
  assert.deepEqual(ran, [['grid', { t0: 0, t1: 4000 }]]);
  setSel();
});

// paw-ws19: T right after start, the tracker list still loading: the press waits for the list, then tracks; never "needs a GPU"
function loading({ arrive }) {
  const ran = [];
  const app = { mode: 'track', durationMs: 10000, doc: { media: { path: 'x.mp4' }, range: null, fx: [], shots: [] }, player: { timeMs: 0 },
    settings: { get: (k, d) => d, set() {} }, toast: (m) => ran.push(['toast', m]), commands: { keysFor: () => [], winner: () => null } };
  let done;
  const s = { videoPath: 'x.mp4', busy: 'list', listed: false, trackers: [], error: '', queued: '', gridTracker: null, get canGrid() { return !!this.gridTracker && !this.busy; },
    ensureListed() {}, listingNow: () => new Promise((r) => { done = r; }), gridFrame: () => ran.push(['grid']) };
  adoptTracking(app, s);
  const land = () => { s.busy = ''; s.listed = true; s.trackers = arrive; s.gridTracker = arrive.find((t) => t.id === 'tapnext_points') ?? null; done(); };
  return { app, s, ran, land };
}

test('T while the tracker list loads waits for it, the button busy, then tracks', async () => {
  setSel();
  const { app, s, ran, land } = loading({ arrive: [{ id: 'tapnext_points' }] });
  const p = byId['track.gridFrame'].run(app);
  assert.equal(s.queued, 'grid', 'shown as waiting');
  assert.ok(!ran.some(([k, m]) => k === 'toast' && /needs/.test(m)), JSON.stringify(ran));
  land();
  await p;
  assert.equal(s.queued, '');
  assert.deepEqual(ran.filter(([k]) => k === 'grid'), [['grid']]);
});

test('the list came without a point tracker: then, and only then, "needs a point tracker"', async () => {
  const { app, ran, land } = loading({ arrive: [{ id: 'lk_box' }] });
  const p = byId['track.gridFrame'].run(app);
  land();
  await p;
  assert.match(ran.at(-1)[1], /needs a point tracker/);
  assert.equal(ran.filter(([k]) => k === 'grid').length, 0);
});

test('the Track buttons show in every tab but Scenes, and so do their commands; the keys stay in the Track tab', () => {
  setSel();
  for (const mode of ['refine', 'review']) {
    const { run, ran, app } = setup({ mode });
    run('track.gridFrame');
    assert.equal(ran[0][0], 'grid', mode);
    assert.equal(byId['track.gridFrame'].keyWhen(app) || byId['track.run'].keyWhen(app), false, `${mode}: T / Ctrl+T`);
  }
  assert.equal(byId['track.gridFrame'].keyWhen(setup().app), true);
  const { app } = setup({ mode: 'scenes' });
  assert.equal(byId['track.gridFrame'].when(app), false);
  assert.equal(byId['track.run'].when(app), false);
});

// paw-s9kq: the Scenes panel's Flow track button (track.flowPass): enabled with a video, the sidecar listing Flow field and no
// job running; a press runs the store's flowPass (Flow field over the whole video, the pick left alone) and opens the Track tab
function flowSetup(over = {}) {
  const ran = [];
  const app = { mode: 'scenes', durationMs: 10000, doc: { media: { path: "x.mp4" }, shots: [] }, player: { timeMs: 0, seek: (t) => ran.push(['seek', t]) }, settings: { get: (k, d) => d, set() {} },
    setMode: (m) => { app.mode = m; ran.push(['mode', m]); }, toast() {}, commands: { keysFor: () => [] } };
  adoptTracking(app, { videoPath: 'x.mp4', listed: true, locked: false, flowTracker: { id: 'flow_field' }, flowPass: () => ran.push(['flowPass']), lowConf: [], ...over });
  return { app, ran, cmd: byId['track.flowPass'] };
}

test('Flow track: a press runs the flow pass and opens the Track tab', () => {
  const { app, ran, cmd } = flowSetup();
  assert.ok(cmd.when(app));
  cmd.run(app);
  assert.deepEqual(ran, [['flowPass'], ['mode', 'track']]);
  assert.equal(app.mode, 'track');
});

test('Flow track: grayed with the reason when there is no video, no Flow field or a job running', () => {
  const why = (over) => { const { app, cmd } = flowSetup(over); return cmd.when(app) ? '' : whyOf(app, cmd.when); };
  assert.equal(why({ videoPath: '' }), 'Open a video first');
  assert.equal(why({ flowTracker: null }), 'Flow track is not installed');
  assert.equal(why({ listed: false, flowTracker: null }), 'Start the tracker first');
  assert.equal(why({ locked: true }), 'Wait for the tracker job to finish');
  assert.equal(why({}), '');
});

test('the next low-confidence stretch: the playhead goes to it, round to the first', () => {
  const lowConf = [{ t0: 1000, t1: 2000 }, { t0: 5000, t1: 6000 }];
  const { app, ran } = flowSetup({ lowConf });
  const next = byId['track.nextLowConf'];
  assert.ok(next.when(app));
  next.run(app); app.player.timeMs = 1000; next.run(app); app.player.timeMs = 5500; next.run(app);
  assert.deepEqual(ran, [['seek', 1000], ['seek', 5000], ['seek', 1000]]);
  assert.ok(!next.when(flowSetup().app), 'no hatch: grayed');
});

test('the next low-confidence stretch: grayed with the reason that fits the runs', () => {
  const next = byId['track.nextLowConf'];
  const why = (...runs) => { const { app } = flowSetup({ runs, run: (id) => runs.find((r) => r.id === id) || null, ghost: () => null }); return next.when(app) ? '' : whyOf(app, next.when); };
  const flow = { id: 'run1', tracker: 'flow_field', confidence: null };
  assert.equal(why(), 'No low-confidence stretch: run Flow track first');
  assert.equal(why({ id: 'run2', tracker: 'tapnext_points' }), 'No low-confidence stretch: run Flow track first');
  assert.equal(why({ ...flow, confidence: { t: [0], v: [0.9] } }), 'No low-confidence stretch left');
  assert.equal(why(flow), 'This Flow track does not mark low-confidence stretches');
});

test('Check the camera motion: only for a run of one part, with the reason', () => {
  const cmd = byId['tracking.checkCamera'], box = (x, y, w, h) => ({ kind: 'box', x, y, w, h });
  const why = (selected, over) => { const { app } = flowSetup({ selected, ...over }); return cmd.when(app) ? '' : whyOf(app, cmd.when); };
  const whole = 'Only for a Track part run: this run covers the whole frame';
  assert.equal(why(null), 'Select a run first');
  assert.equal(why({ tracker: 'flow_field', roi: null }), whole);
  assert.equal(why({ tracker: 'tapnext_points', roi: box(0, 0, 1, 1) }), whole);
  assert.equal(why({ tracker: 'sam2_mask', roi: box(0.2, 0.2, 0.3, 0.3) }), '');
  assert.equal(why({ tracker: 'sam2_mask', roi: box(0.2, 0.2, 0.3, 0.3) }, { locked: true }), 'Wait for the tracker job to finish');
});
