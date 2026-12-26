// Blank shots, fades / dissolves and the endings (intro / idle / after / outro): read.js, the plan skip, the hold bridge
// (lib/scenes-continue.js) and the tracking store's ghosts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotView, shotSkip } from '../src/features/timeline/read.js';
import { transitionText } from '../src/features/timeline/scenes.js';
import { planTracks } from '../src/lib/track-plan.js';
import { bridgeScript, holdScript, afterScript, REST } from '../src/lib/scenes-continue.js';
import { docT, fromScenes, T, shots, base } from './timeline-fixtures.mjs';

const sc = (...xs) => { let t = 0; return xs.map((x) => { const s = { start_ms: t, end_ms: t + 1000, ...x }; t += 1000; return s; }); };

test('blank: from the Detect shot kind; it beats a detected internal view, a cutaway under the action or an internal set by hand beats it', () => {
  const b = { kind: 'blank' }, xray = { tags: [{ tag: 'x-ray_view', score: 0.9 }], summary: { acts: [], views: ['x-ray_view'] } };
  const view = (facts, marks = []) => shotView(T({ shots: shots([1000, 1000, 1000], [{}, facts, {}]), marks }), 1);
  assert.equal(view(b), 'blank');
  assert.equal(view({ ...b, describe: xray }), 'blank', 'a black screen shows no x-ray');
  assert.equal(view({ describe: xray }), 'internal');
  assert.equal(view({ ...b, cutaway: 'scene' }, [base('AN1', 0)]), 'offscreen', 'a cutaway under the action continues: bridged');
  assert.equal(view({ ...b, tags: ['internal'] }), 'internal', 'set by hand');
  assert.equal(view({ kind: 'still' }), null, 'a still is a shot, not a view');
});

test('plan: blank -> skip "blank: hold", structure -> skip "…: nothing to track, generated"; a blank cutaway stays out of the action item', () => {
  const trackers = [{ id: 'lk_box', name: 'LK', roi: 'none' }], opts = { trackers, trackerId: 'lk_box' };
  const p = planTracks(fromScenes(sc({ kind: 'still' }, { tags: ['anal'] }, { kind: 'blank', join: true }, { tags: ['anal'], join: true }, { kind: 'still' })), opts);   // the stills at the ends: guessed endings, left holding still
  assert.deepEqual(p.map((x) => [x.label, x.action, x.reason]), [
    ['S1', 'skip', 'intro: a guess, holds still'],
    ['S2 + S4', 'track', 'continues across S3 (blank)'],
    ['S3', 'skip', 'blank: hold'],
    ['S5', 'skip', 'outro: a guess, holds still']]);
  assert.deepEqual(p[1].segments, [[1000, 2000], [3000, 4000]]);
  const skip = (facts, marks) => shotSkip(T({ shots: shots([1000, 1000, 1000], [{}, facts, {}]), marks }), 1);
  assert.equal(skip({ cutaway: 'scene' }, [base('AN1', 0)]), 'cutaway: bridged from the shots around it');
  assert.equal(skip({ cutaway: 'scene' }, []), 'cutaway: muted, nothing carried');
  assert.equal(skip({}, [base('AN1', 0)]), '');
});

test('bridge hold: eases to the level before, stays, eases into the level after; holdScript / afterScript shapes', () => {
  const before = [{ at: 0, pos: 10 }, { at: 400, pos: 90 }, { at: 800, pos: 30 }], after = [{ at: 3000, pos: 70 }, { at: 3400, pos: 10 }];
  const h = bridgeScript(before, after, 1000, 3000, { mode: 'hold' });
  assert.ok(h.every((p) => p.at > 1000 && p.at < 3000));
  assert.equal(h[0].pos, 30); assert.equal(h.at(-1).pos, 70);
  assert.ok(h.slice(0, -1).every((p) => p.pos === 30));                          // no carried strokes
  assert.deepEqual(bridgeScript([], [], 1000, 3000, { mode: 'hold' }), []);
  const intro = holdScript(0, 5000, { level: REST, end: 20 });
  assert.equal(intro[0].pos, REST); assert.equal(intro.at(-1).pos, 20); assert.ok(intro.at(-1).at < 5000);
  const outro = holdScript(0, 5000, { start: 40, level: REST });
  assert.deepEqual([outro[0].pos, outro.at(-1).pos], [40, REST]);
  assert.deepEqual(holdScript(0, 30), []);
  const ag = afterScript(10000, 50000);
  assert.ok(ag.length > 4 && ag.every((p) => p.at > 10000 && p.at < 50000));
  const tail = ag.filter((p) => p.at > 40000);                                   // past the recipe's 30 s: a hold
  assert.ok(tail.length >= 1 && tail.every((p) => p.pos === tail[0].pos));
});

test('transition text', () => {
  assert.deepEqual(transitionText({ transition: { in: 'cut', out: 'fade', out_ms: 600 } }), ['fade out 0.6 s']);
  assert.deepEqual(transitionText({ transition: { in: 'dissolve', out: null, in_ms: 480 } }), ['dissolve in 0.5 s']);
  assert.deepEqual(transitionText({ kind: 'blank', transition: { in: 'fade', out: 'fade', in_ms: 600, out_ms: 800 } }),
    ['faded out of the shot before 0.6 s', 'fades into the next shot 0.8 s']);
  assert.deepEqual(transitionText({}), []);
});

test('tracking store: hold ghosts over a blank cutaway and the intro / outro, live like a bridge, Bake makes it permanent (paw-x7w7)', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const strokes = (t0, t1) => { const out = []; for (let t = t0, k = 0; t <= t1; t += 400, k++) out.push({ at: t, pos: k % 2 ? 90 : 10 }); return out; };
    const doc = { ...M.sampleDoc(), axes: { stroke: [...strokes(3000, 10000), ...strokes(12000, 20000)] }, activeAxis: 'stroke', ghosts: [],
      ...docT([{ start_ms: 0, end_ms: 3000, kind: 'still' }, { start_ms: 3000, end_ms: 10100, tags: ['anal', 'penetration'] }, { start_ms: 10100, end_ms: 11900, kind: 'blank', join: true },
        { start_ms: 11900, end_ms: 20100, tags: ['anal', 'penetration'], join: true }, { start_ms: 20100, end_ms: 24000, kind: 'still' }]) };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() }), tr = T.trackingFor(app);
    assert.deepEqual(tr.bridges.map((b) => [b.t0, b.t1, b.mode]), [[0, 3000, 'intro'], [10100, 11900, 'hold'], [20100, 24000, 'outro']]);
    const [intro, hold, outro] = tr.bridges;
    assert.equal(intro.script[0].pos, 100); assert.equal(intro.script.at(-1).pos, 10);   // rest, then into the first point after
    const last = doc.axes.stroke.filter((p) => p.at <= 10100).at(-1).pos;
    assert.ok(hold.script.slice(0, -1).every((p) => p.pos === last));
    assert.equal(outro.script.at(-1).pos, 100);
    assert.ok(tr.liveOf('stroke').script.some((p) => p.at > 0 && p.at < 3000), 'the intro plays live');
    assert.ok(tr.bake({ shots: [0] }) > 0);
    assert.ok(app.doc.axes.stroke.some((p) => p.at > 0 && p.at < 3000));
    assert.deepEqual(tr.bridges.map((b) => b.mode), ['hold', 'outro']);
    assert.deepEqual(tr.plan().map((x) => x.action), ['skip', 'track', 'skip', 'skip']);
  } finally { await server.close(); }
});
