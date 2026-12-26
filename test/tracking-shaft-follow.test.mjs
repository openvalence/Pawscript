// paw-rxr3: while a track's shaft pass runs (sidecar v4.44: stage "shaft" progress with t_ms + outline) the video shows
// the frame being worked on through the player's scrub path, the lanes' band sits at that frame, the label counts the
// pass, and the playhead goes back to where it was when the stage ends (or the job does: cancel, error).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineAt } from '../src/features/tracking/activity.js';

test('stageFollow: scrubs to each shown frame (rate-capped), slower without a scrubber, and puts the playhead back', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const { stageFollow } = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    let clock = 0;
    const calls = [], rests = [], player = { playing: false, timeMs: 4200, scrubStats: null, scrub: (ms, o) => { calls.push(ms); rests.push(o?.rest ?? 0); } };
    const f = stageFollow(player, { now: () => clock });
    const sh = (t) => ({ type: 'progress', stage: 'shaft', done: 1, total: 1000, t_ms: t, outline: [[0, 0], [1, 0], [1, 1]] });
    f.event({ type: 'progress', stage: 'points', done: 9, total: 9 });   // before the pass: nothing
    f.event(sh(100)); clock += 130; f.event(sh(133)); clock += 140; f.event(sh(166));   // 4 a second at most (the video decoder)
    f.event({ type: 'progress', stage: 'shaft', done: 500, total: 1000 });   // a fraction without a frame: still the pass
    assert.deepEqual(calls, [100, 166]);
    assert.ok(rests.every((r) => r > 2 * 250), 'the <video> does not land between two followed frames');
    f.event({ type: 'progress', stage: 'points', done: 9, total: 9 });
    assert.deepEqual(calls, [100, 166, 4200], 'the stage ended: back to where the playhead was');
    f.end(); assert.equal(calls.length, 3, 'once');
    player.scrubStats = { error: 'no WebCodecs' }; clock += 1000;
    f.event(sh(300)); clock += 200; f.event(sh(333)); clock += 300; f.event(sh(366));
    assert.deepEqual(calls.slice(3), [300, 366], 'each call would seek the <video>: a few a second');
    f.end(); assert.equal(calls.at(-1), 4200, 'a cancel puts it back too');
    // a pass whose rows go out at its end (a points scene, a backward half) is followed the same way; the next pass starts before
    // the scrub back has landed: the playhead still comes back to where it was at first
    clock += 1000; f.event({ type: 'progress', stage: 'tracking backward', done: 3, total: 9, t_ms: 700, overlay: { masks: [] } });
    player.timeMs = 700; f.event({ type: 'progress', stage: 'tracking', done: 4, total: 9 });
    assert.deepEqual(calls.slice(-2), [700, 4200]);
    clock += 1000; f.event(sh(800)); f.end(); assert.deepEqual(calls.slice(-2), [800, 4200]); player.timeMs = 4200;
    player.playing = true; f.event(sh(500)); assert.equal(calls.at(-1), 4200, 'never while playing');
  } finally { await server.close(); }
});

test('the store: a track\'s shaft pass drives the label, the band and the outline, and the playhead comes back', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [], shots: [] }, keys: false }), tr = T.trackingFor(app);
    tr.path = tr.videoPath;
    const scrubs = [], seen = [];
    app.player.scrub = (ms) => scrubs.push(ms);
    const t = Array.from({ length: 90 }, (_, i) => Math.round((i * 1000) / 30));
    app.backend.sidecar = async (q, h) => {
      if (q.cmd !== 'track') return { result: null, error: null, canceled: true };
      h.onFrames(t.map((ms) => ({ t_ms: ms, value: 0.5, overlay: null })));
      const home = app.player.timeMs;
      h.onEvent({ type: 'progress', done: 90, total: 90, stage: 'points' });
      for (const [k, ms] of [[0, 1000], [1, 1500], [2, 2000]]) {
        h.onEvent({ type: 'progress', done: 250 * (k + 1), total: 1000, stage: 'shaft', t_ms: ms, outline: [[0.4, 0.4], [0.5, 0.4], [0.5, 0.6]] });
        seen.push({ label: tr.progressLabel, frac: tr.progressFrac, at: tr.progress.at, outline: outlineAt(tr.live, ms)?.length });
        await new Promise((r) => setTimeout(r, 270));   // past the 4 / s cap (FOLLOW_MS)
      }
      h.onEvent({ type: 'progress', done: 90, total: 90, stage: 'points' });
      seen.push({ label: tr.progressLabel, at: tr.progress.at, home });
      const result = { type: 'result', samples: t.map((ms) => [ms, 0.5]), points: [{ at: 0, pos: 10 }, { at: 2900, pos: 90 }], scenes: [{ start_ms: 0, end_ms: 3000, sign: 1 }], notes: [], channels: {} };
      h.onEvent(result);
      return { result, error: null, canceled: false };
    };
    const r = await tr.runTrack({ id: 'fake.box', name: 'Fake box', params: [] }, { start: 0, end: 3000 }, {}, { kind: 'box', x: 0.2, y: 0.2, w: 0.3, h: 0.3 }, [], { check: false });
    assert.ok(r.run);
    assert.deepEqual(seen.slice(0, 3).map((s) => s.label.replace(/ · [\d:]+ left$/, '')), ['25 % · shaft pass', '50 % · shaft pass', '75 % · shaft pass']);
    assert.deepEqual(seen.slice(0, 3).map((s) => [s.frac, s.at, s.outline]), [[1000 / 3000, 1000, 3], [0.5, 1500, 3], [2000 / 3000, 2000, 3]], 'the band sits at the frame shown');
    assert.deepEqual(seen[3].at, null);
    assert.deepEqual(scrubs, [t.at(-1), 1000, 1500, 2000, seen[3].home], 'the rows, the frames of the pass, then back to the playhead before the pass');
  } finally { await server.close(); }
});

test('the store: a track shows its seed frame, then the frame each pass works on, with what it said of that frame; then the playhead comes back', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), A = await server.ssrLoadModule('/src/features/tracking/activity.js');
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [], shots: [] }, keys: false }), tr = T.trackingFor(app), p = app.player;
    tr.path = tr.videoPath;
    const went = [], go = (ms) => { went.push(ms); p.timeMs = ms; };
    const seeks = [];
    p.seek = (ms) => { seeks.push(ms); go(ms); }; p.scrub = go; p.timeMs = 400;
    const poly = [[0.4, 0.4], [0.5, 0.4], [0.5, 0.6]], t = Array.from({ length: 90 }, (_, i) => Math.round((i * 1000) / 30)), drawn = [];
    app.backend.sidecar = async (q, h) => {
      if (q.cmd !== 'track') return { result: null, error: null, canceled: true };
      const D = () => A.liveData(tr.live, p.timeMs);
      drawn.push([p.timeMs, D().seeds.length]);   // loading: the painting over its own frame
      for (const ms of [1500, 1000]) {
        h.onEvent({ type: 'progress', done: 10, total: 90, stage: 'tracking backward', t_ms: ms, overlay: { masks: [poly] } });
        drawn.push([p.timeMs, D().masks.length, tr.progress.at]);
        await new Promise((r) => setTimeout(r, 270));
      }
      h.onEvent({ type: 'progress', done: 60, total: 90, stage: 'tracking' });
      h.onFrames(t.map((ms) => ({ t_ms: ms, value: 0.5, overlay: { masks: [poly] } })));
      drawn.push([p.timeMs, D().masks.length]);
      const result = { type: 'result', samples: t.map((ms) => [ms, 0.5]), points: [{ at: 0, pos: 10 }, { at: 2900, pos: 90 }], scenes: [{ start_ms: 0, end_ms: 3000, sign: 1 }], notes: [], channels: {} };
      h.onEvent(result);
      return { result, error: null, canceled: false };
    };
    const r = await tr.runTrack({ id: 'sam2_mask', name: 'SAM', params: [] }, { start: 0, end: 3000 }, {}, { kind: 'box', x: 0, y: 0, w: 1, h: 1, t_ms: 2000 }, [], { check: false, groups: [{ name: 'penis', poly, t_ms: 2000 }] });
    assert.ok(r.run);
    assert.deepEqual(drawn, [[2000, 1], [1500, 1, null], [1000, 1, null], [t.at(-1), 1]]);
    assert.deepEqual(went, [2000, 1500, 1000, 2000, t.at(-1), 400], 'the seed frame, the backward half as it goes, the seed frame, the rows, back');
    assert.deepEqual(seeks, [2000, 400], 'the <video> itself moves to the seed and back only: a seek per followed frame slowed the tracker');
    assert.equal(tr.live, null);
  } finally { await server.close(); }
});

test('paw-pg24a: the ruler\'s bar in a backward half: the frames done are painted from the seed leftward, its edge on the frame worked on', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), D = await server.ssrLoadModule('/src/features/timeline/draw.js');
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), ghosts: [], shots: [] }, keys: false }), tr = T.trackingFor(app), bars = [];
    tr.path = tr.videoPath;
    const paint = () => {
      const out = { fill: [], edge: null }, ctx = { globalAlpha: 1, fillStyle: '', fillRect(x, y, w) { if (this.globalAlpha < 1) out.fill.push([x, x + w]); else out.edge = x + 1; } };
      D.drawProgress(ctx, { start: 0, span: 3000 }, 300, { ...tr.busyRange, frac: tr.progressFrac, where: tr.progress.at == null ? tr.progress.where : null, text: '' }, 'c', 0, 5);
      bars.push(out);
    };
    app.backend.sidecar = async (q, h) => {
      if (q.cmd !== 'track') return { result: null, error: null, canceled: true };
      h.onEvent({ type: 'progress', done: 30, total: 90, stage: 'scenes' }); paint();
      for (const ms of [1400, 1200, 1000]) h.onEvent({ type: 'progress', done: 5, total: 90, stage: 'tracking backward', t_ms: ms, overlay: { masks: [] } });
      paint();
      return { result: null, error: null, canceled: true };
    };
    await tr.runTrack({ id: 'fake.box', name: 'Fake box', params: [] }, { start: 0, end: 3000 }, {}, { kind: 'box', x: 0.2, y: 0.2, w: 0.3, h: 0.3 }, [], { check: false });
    assert.deepEqual(bars, [{ fill: [[0, 100]], edge: 100 }, { fill: [[100, 140]], edge: 100 }]);
  } finally { await server.close(); }
});
