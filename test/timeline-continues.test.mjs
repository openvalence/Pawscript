// The action continues behind a cutaway (lib/scenes-continue.js): fingerprints, the bridge, the internal-view tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTrackerFor, shaftBox } from '../src/lib/scenes-continue.js';
import { printDist, bridgeScript } from '../src/lib/scenes-continue.js';
import { turnsIn } from '../src/lib/edit/strokes.js';
import { base, docT } from './timeline-fixtures.mjs';

test('fingerprints: printDist; Task 2.2: no proposal rules from them; the old scene-list helpers are gone', async () => {
  const flat = (v) => new Float32Array(256).fill(v), A = flat(0.4), A2 = flat(0.41), W = flat(0.1);
  assert.ok(printDist(A, A2) < 0.02 && printDist(A, W) > 0.2);
  assert.ok(Number.isNaN(printDist(A, null)));
  const lib = await import('../src/lib/scenes-continue.js');
  for (const gone of ['gray16', 'proposeSpans', 'proposeContinues', 'CONTINUE_FIT', 'withProposals', 'setContinues', 'cutawaySpan', 'sceneContinuations']) assert.equal(lib[gone], undefined, gone);
});

test('bridgeScript: follow + carry fills the cutaway at the local rate, landing on the first turn after it', () => {
  const strokes = (t0, t1, half) => { const out = []; for (let t = t0, k = 0; t <= t1; t += half, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; };
  const s = [...strokes(0, 10000, 400), ...strokes(14000, 24000, 400)];
  assert.deepEqual(turnsIn(s, 9000, 10000).map((x) => x.kind), ['top', 'bottom', 'top']);   // 9200, 9600, 10000
  const b = bridgeScript(s, s, 10100, 13900, { from: 0, to: 24000 });
  assert.ok(b.length >= 8 && b.length <= 11, `${b.length} points`);
  assert.ok(b.every((p) => p.at > 10100 && p.at < 13900));
  assert.ok(b.every((p) => p.pos === 10 || p.pos === 90));                // depth = the neighbors' median top / bottom
  for (let i = 1; i < b.length; i++) { assert.notEqual(b[i].pos, b[i - 1].pos); assert.ok(Math.abs(b[i].at - b[i - 1].at - 400) < 60); }
  assert.equal(b[0].pos, 10);                                             // the last turn before (10000) was a top
  assert.equal(b.at(-1).pos, 90);                                         // and the first after (14000) is a bottom
  // only the action before: the rate is carried forward
  const f = bridgeScript(strokes(0, 10000, 300), [], 10000, 12000);
  assert.ok(f.length >= 5 && f.every((p) => p.at > 10000 && p.at < 12000));
  assert.deepEqual(bridgeScript([], [], 0, 1000), []);                   // nothing to follow
});

test('internal views track with SAM area, sign flipped (more pixels = deeper); the shaft box from describe when there is one', () => {
  const O = {};   // the default reads the stored 'internal' tag (the app passes read.js shotView)
  assert.equal(defaultTrackerFor({ start_ms: 0, end_ms: 10 }, O), null);
  const d = defaultTrackerFor({ tags: ['internal'] }, O);
  assert.deepEqual({ ...d, box: undefined }, { tracker: 'sam2_mask', params: { primary: 'area', pipe_invert: true }, label: 'SAM · area', box: undefined });
  assert.equal(d.box, null);
  const describe = { tags: [{ tag: 'x-ray_view', score: 0.9, box: [0.1, 0.1, 0.8, 0.8] }, { tag: 'canine_penis', score: 0.6, box: [0.4, 0.5, 0.2, 0.1] }, { tag: 'penis', score: 0.4, box: [0, 0, 1, 1] }] };
  assert.deepEqual(defaultTrackerFor({ describe }, { internal: () => true }).box, { kind: 'box', x: 0.4, y: 0.5, w: 0.2, h: 0.1 });   // the shaft over the view; 'penis' is below 0.5
  assert.deepEqual(shaftBox({ tags: [describe.tags[0]] }), { kind: 'box', x: 0.1, y: 0.1, w: 0.8, h: 0.8 });   // else the internal view's own box
  assert.equal(shaftBox({ tags: [{ tag: 'penis', score: 0.9, box: null }] }), null);
  defaultTrackerFor({ tags: ['internal'] }, O).params.primary = 'x';
  assert.equal(defaultTrackerFor({ tags: ['internal'] }, O).params.primary, 'area');   // a copy per call
});

test('tracking store: the bridge over a continuation (base points around it), it plays live and Bake puts it in (paw-x7w7), a linked cutaway gets none', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const L = await server.ssrLoadModule('/src/app/project-logic.js');
    const strokes = (t0, t1) => { const out = []; for (let t = t0, k = 0; t <= t1; t += 400, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; };
    const doc = { ...M.sampleDoc(), axes: { stroke: [...strokes(0, 10000), ...strokes(14000, 24000)] }, activeAxis: 'stroke', ghosts: [],
      // Task 2.4: one action marked over the three shots carries the cutaway between them
      shots: [{ start_ms: 0, end_ms: 10100 }, { start_ms: 10100, end_ms: 13900, cutaway: 'scene' }, { start_ms: 13900, end_ms: 24500 }], marks: [base('act', 0, { t1: 24500 })] };
    const be = M.mockBackend(), sent = [];
    be.sidecar = async (req) => { sent.push(req); return req.cmd === 'track' ? { result: { samples: [[10200, 0.5]], points: [{ at: 10200, pos: 50 }], scenes: [] }, error: null, canceled: false } : { result: null, error: 'no', canceled: false }; };
    const app = M.createMockApp({ doc, keys: false, backend: be }), tr = T.trackingFor(app);
    assert.equal(tr.bridges.length, 1);
    const b = tr.bridges[0];
    assert.equal(b.t0, 10100); assert.equal(b.t1, 13900); assert.ok(b.script.length >= 8);
    // a bridge ghost is a preview: never saved, never a run
    const g = { id: 'scene-bridge', script: b.script, source: { kind: 'bridge-preview' } };
    assert.deepEqual(L.savedGhosts([g]), []);
    assert.deepEqual(L.projectDoc({ ...doc, ghosts: [g] }).ghosts, []);
    app.doc.ghosts = [g];
    assert.deepEqual(tr.ghosts, []);
    app.doc.ghosts = [];
    assert.ok(tr.liveOf('stroke').script.some((p) => p.at > 10100 && p.at < 13900), 'live in the script');
    assert.ok(tr.bake({ shots: [1] }) > 0);
    assert.ok(app.doc.axes.stroke.some((p) => p.at > 10100 && p.at < 13900));
    assert.equal(tr.bridges.length, 0);                                  // the cutaway has points now
    app.undo();
    assert.equal(tr.bridges.length, 1);
    tr.links = [{ t0: 10100, t1: 13900, run: 'run1', channel: 'primary' }];
    app.doc.ghosts = [{ id: 'run1', script: [], source: { kind: 'tracker' } }];
    assert.equal(tr.bridges.length, 0);                                  // the cutaway has a linked run of its own
    // Task 2.2: a fingerprint-matched shot between two scenes is never made a cutaway (no proposals: shots 0 and 2 the same
    // footage, as the shot-link scan reports it, shot 1 untagged between them)
    tr.links = []; app.doc.ghosts = [];
    app.doc.shots = doc.shots.map(({ cutaway, ...s }) => s); app.doc.marks = [];   // eslint-disable-line no-unused-vars
    tr.shotLinks = { links: [{ a: { start_ms: 0, end_ms: 10100 }, b: { start_ms: 13900, end_ms: 24500 }, kind: 'crop', score: 0.98, scale: 1, tighter: 'a', box: { x: 0, y: 0, w: 1, h: 1 }, loops: [] }] };
    assert.equal('proposed' in tr, false, 'no proposals kept');
    const { shotView, runOf } = await import('../src/features/timeline/read.js');
    const lt = app.doc.timeline;
    assert.ok(!['cutaway', 'offscreen'].includes(shotView(lt, 1)), 'the shot between is not a cutaway');
    assert.notEqual(runOf(lt, 2), runOf(lt, 0), 'the shot after it does not continue');
    assert.equal(tr.bridges.length, 0);
    tr.shotLinks = { links: [] };
    // an internal view between them instead: one action, tracked, no bridge
    // Task 2.4: one anal action marked over the three shots (the internal view a shot tag)
    Object.assign(app.doc, docT([{ start_ms: 0, end_ms: 10100, tags: ['anal'] }, { start_ms: 10100, end_ms: 13900, tags: ['anal', 'internal'], join: true }, { start_ms: 13900, end_ms: 24500, tags: ['anal'], join: true }]));
    assert.equal(app.doc.marks.length, 1, 'one action mark');
    // paw-b4iv.1 (C7): one action over touching shots is one run, so the three shots are one scene (joined), not a continuation
    const { runOf: runOf2 } = await import('../src/features/timeline/read.js'), lt2 = app.doc.timeline;
    assert.deepEqual([0, 1, 2].map((i) => runOf2(lt2, i)), [[0, 2], [0, 2], [0, 2]]);
    assert.equal(tr.bridges.length, 0);
    // the internal-view default: SAM area over a range inside the internal scene, unless the user picked a tracker for it
    tr.trackers = [{ id: 'lk_box', name: 'LK', roi: 'box', params: [] }, { id: 'sam2_mask', name: 'SAM 2.1 mask', roi: 'box_or_points', params: [] }];
    tr.trackerId = 'lk_box';
    app.doc.range = { t0: 10100, t1: 13900 };
    assert.equal(tr.internalPlan?.label, 'SAM · area');
    tr.trackerId = 'sam2_mask';
    assert.equal(tr.trackBlock, 'Internal view: paint the inserted part with Groups ({tracking.groups}) first.');
    app.doc.range = { t0: 0, t1: 10100 };
    assert.equal(tr.internalPlan, null);                                 // a normal scene
    app.doc.range = { t0: 10100, t1: 13900 };
    tr.openVideo(app.doc.media.path);   // the effect that does this does not run under SSR
    tr.roi = { kind: 'box', x: 0.4, y: 0.4, w: 0.2, h: 0.2 };
    await tr.track();
    const req = sent.find((r) => r.cmd === 'track');
    assert.equal(req.tracker, 'sam2_mask');
    assert.equal(req.params.primary, 'area'); assert.equal(req.params.pipe_invert, true); assert.ok(!('pipe_sign' in req.params));
    assert.equal(tr.runs.at(-1).name, 'SAM · area');
    assert.equal(tr.ghost(tr.runs.at(-1).id).name, tr.titleOf(tr.runs.at(-1)));   // the ghost is named by the run's title
    tr.pickedFor = new Set([10100]);
    assert.equal(tr.internalPlan, null);                                 // the user's pick wins
  } finally { await server.close(); }
});
