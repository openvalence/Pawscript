// A device never moves unasked (0.3.0 bug bash, findings 25-29): the exact commands a fake toy and a fake hub get.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';
import { createFakeHub } from './valence-fake-hub.mjs';

// the Playback store compiled the way test/playback-lost.test.mjs does it
const srcUrl = new URL('../src/features/playback/playback.svelte.js', import.meta.url);
const code = compileModule(readFileSync(srcUrl, 'utf8'), { filename: 'playback.svelte.js', generate: 'server' }).js.code
  .replace(/from '(\.{1,2}\/[^']+)'/g, (_, s) => `from '${new URL(s, srcUrl).href}'`)
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`);
const { playbackFor } = await import('data:text/javascript,' + encodeURIComponent(code));
const { fakeBridge } = await import('../src/features/playback/bridge.js');
const { createScheduler } = await import('../src/features/playback/scheduler.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = async (cond, ms = 3000, what = '') => {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out ' + what); await sleep(5); }
};
const strokes = (gap, lo, hi) => Array.from({ length: 80 }, (_, i) => ({ at: i * gap, pos: i % 2 ? hi : lo }));
const HUB = { 'playback.valence.host': 'fake', 'playback.valence.port': 1, 'playback.valence.tokens': { 'fake:1': '0f'.repeat(16) } };

function mkApp(script, v = {}) {
  const toasts = [];
  const player = { timeMs: 0, playing: false, rate: 1, t0: 0, now() { return this.playing ? performance.now() - this.t0 : this.timeMs; },
    play() { this.t0 = performance.now() - this.timeMs; this.playing = true; }, pause() { this.timeMs = this.now(); this.playing = false; } };
  return { loads: 1, toasts, player, settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast: (m) => toasts.push(m),
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
}
async function toy(ctx, app, F = fakeBridge({ scanDelayMs: 5 }), hub = null) {
  const P = playbackFor(app, { bridge: F, WebSocketImpl: hub?.WebSocket });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  return { F, P };
}

test('25: a hub that becomes ready while a toy plays gets nothing; the toy is stopped', async (ctx) => {
  const hub = createFakeHub(), app = mkApp(strokes(1000, 85, 95), { ...HUB }), { F, P } = await toy(ctx, app, undefined, hub);
  P.setEnabled(true); app.player.play();
  await wait(() => F.log.length > 1, 5000, 'the toy moves');
  P.connectValence();
  await wait(() => P.valenceReady, 5000, 'the hub, known by its token');
  await sleep(300);
  assert.deepEqual(hub.segments.map((s) => s.rec), [], 'the toy\'s stop is not the hub\'s');
  assert.deepEqual([F.stops, P.enabled, app.toasts], [1, false, ['Device playback off: the output changed']]);
});

test('26: the document closes while the device moves: stopped, the switch off, and the next one opened moves nothing', async (ctx) => {
  const script = strokes(4000, 0, 100), app = mkApp(script), { F, P } = await toy(ctx, app);
  P.setEnabled(true); app.player.play();
  await wait(() => F.log.length === 1, 1000, 'the eased start');
  await sleep(300);
  app.doc = { ...app.doc, axes: {} }; app.loads++; app.player.pause(); app.player.timeMs = 0;   // project.close: app.load({})
  await sleep(100);
  assert.deepEqual([F.stops, F.log.length, P.enabled, app.toasts], [1, 1, false, ['Device playback off: the project changed']]);
  app.doc = { ...app.doc, axes: { stroke: strokes(4000, 100, 0) } }; app.loads++; app.player.timeMs = 9000;
  await sleep(200);
  assert.equal(F.log.length, 1, 'opened: nobody pressed play');
});

test('26: a hub gets its stop when the document closes in a slow stroke', async (ctx) => {
  const hub = createFakeHub(), app = mkApp(strokes(5000, 0, 100), { ...HUB });
  const P = playbackFor(app, { bridge: fakeBridge(), WebSocketImpl: hub.WebSocket });
  ctx.after(() => P.destroy());
  P.connectValence();
  await wait(() => P.valenceReady, 5000, 'ready');
  P.setEnabled(true); app.player.play();
  await wait(() => hub.segments.length === 2, 4000, 'the first stroke');
  await sleep(300);
  app.doc = { ...app.doc, axes: {} }; app.loads++; app.player.pause(); app.player.timeMs = 0;
  await wait(() => hub.segments.length === 3, 500, 'the stop');
  await sleep(300);
  const [stroke, stop] = hub.segments.slice(1).map((s) => s.rec);
  assert.equal(stroke.target_norm, 1);
  assert.deepEqual([stop.duration_ms, stop.end_vel_norm, hub.segments.length], [200, 0, 3]);
  assert.ok(stop.target_norm > 0.4 && stop.target_norm < 0.75, `on its way, not at an end: ${stop.target_norm}`);
});

test('26: every point deleted while it plays, or before the pause: the stop goes out once; a script that appears later moves nothing', () => {
  const A = strokes(4000, 0, 100);
  for (const together of [true, false]) {
    const sent = [], s = createScheduler({ send: (c) => sent.push(c) });
    let t = 0;
    const run = (to, st) => { for (; t < to; t += 5) s.tick(t, { rate: 1, mediaMs: Math.min(t, 6000), ...st }); };
    run(6000, { script: A, playing: true });
    const n = sent.length;
    run(6100, { script: [], playing: !together });
    run(8000, { script: [], playing: false });
    assert.deepEqual(sent.slice(n).map((c) => [c.why, c.durMs]), [['stop', 200]]);
    run(9000, { script: A, playing: false });
    assert.equal(sent.length, n + 1, 'the playhead did not move');
    run(9200, { script: A, playing: false, mediaMs: 3000 });
    assert.equal(sent.at(-1).why, 'scrub', 'a scrub is followed');
  }
});

test('a page that hung while the video is paused moves nothing when it is back', async (ctx) => {
  const app = mkApp(strokes(1000, 10, 90)), { F, P } = await toy(ctx, app);
  P.setEnabled(true);
  await wait(() => F.log.length === 1, 1000, 'the move to the playhead');
  for (const t = performance.now(); performance.now() - t < 1000;);
  await sleep(1300);
  assert.deepEqual([F.stops, F.log.length], [1, 1]);
  app.player.timeMs = 1500;
  await wait(() => F.log.length === 2, 500, 'a scrub is followed');
  assert.ok(F.log[1].ms >= 1000, 'from an unknown place: eased');
});

test('27: paused with another script at nearly the same time: the stop stays on the move the device is making', () => {
  const A = strokes(500, 80, 100), B = strokes(500, 5, 0), sent = [], s = createScheduler({ send: (c) => sent.push(c) });
  for (let t = 0; t < 3700; t += 5) s.tick(t, { script: A, playing: true, rate: 1, mediaMs: t });
  const run = sent.at(-1);   // 3500 -> 4000: to 0.8
  assert.deepEqual([run.why, run.pos, run.durMs], ['span', 0.8, 500]);
  s.tick(3700, { script: B, playing: false, rate: 1, mediaMs: 3600 });
  const stop = sent.at(-1);
  assert.deepEqual([stop.why, stop.durMs, +stop.pos.toFixed(4)], ['stop', 200, 0.84]);
  // an edit in the ticks before the pause: the device is still on the move it was sent
  const sent2 = [], s2 = createScheduler({ send: (c) => sent2.push(c) });
  for (let t = 0; t < 3700; t += 5) s2.tick(t, { script: t < 3690 ? A : A.map((p) => ({ ...p, pos: p.pos - 30 })), playing: true, rate: 1, mediaMs: t });
  s2.tick(3700, { script: A, playing: false, rate: 1, mediaMs: 3700 });
  assert.equal(+sent2.at(-1).pos.toFixed(4), 0.84);
});

test('27: another script under it while it plays (a new track, a version) is met with an eased move, a small edit as before', () => {
  const A = strokes(500, 80, 100);
  const swap = (B) => {
    const sent = [], s = createScheduler({ send: (c) => sent.push(c) });
    for (let t = 0; t < 5000; t += 5) s.tick(t, { script: t < 3950 ? A : B, playing: true, rate: 1, mediaMs: t });
    return sent.slice(sent.findIndex((c) => c.why === 'span' && c.pos === 0.8 && c.durMs === 500));
  };
  const far = swap(strokes(500, 0, 20)), i = far.findIndex((c) => c.why === 'transition');
  assert.ok(i > 0 && !far.slice(0, i).some((c) => c.pos < 0.8), 'no span onto the new line before the eased move');
  assert.ok((far[i - 1].pos - far[i].pos) * 100 / (far[i].durMs / 1000) <= 40.5, `${far[i - 1].pos} -> ${far[i].pos} in ${far[i].durMs} ms`);
  assert.ok(!swap(strokes(500, 60, 100)).some((c) => c.why === 'transition'));
});

/** The player's stepped play (player.svelte.js #startShuttle): the clock stands on a frame until the next one. */
function step(app, speed, frameMs = 33.37) {
  const p = app.player, m0 = p.timeMs, t0 = performance.now();
  Object.assign(p, { playing: true, shuttle: speed, frameMs, now: () => Math.floor((m0 + (performance.now() - t0) * speed) / frameMs + 1e-6) * frameMs });
}

test('28: at 0.025x the device moves on between the frames, 1.3 s apart, without a stop', async (ctx) => {
  const app = mkApp(strokes(50, 20, 80)), { F, P } = await toy(ctx, app);
  app.player.rate = 0.025;
  P.setEnabled(true); step(app, 0.025);
  await sleep(6500);
  const L = F.log.slice(1);
  assert.ok(L.length >= 2 && L.length <= 4, `${L.length} commands`);
  assert.ok(L.every((c) => c.ms > 600), `one a stroke, 2 s long: ${L.map((c) => c.ms)}`);
});

test('28: L at 0.025x doubles the stepped speed, and the strokes with it', async (ctx) => {
  const app = mkApp(strokes(200, 20, 80)), { F, P } = await toy(ctx, app);
  app.player.rate = 0.025;
  P.setEnabled(true); step(app, 0.4);
  await wait(() => F.log.length > 3, 5000, 'strokes');
  assert.ok(F.log.slice(2).every((c) => c.ms <= 510), `200 ms at 0.4x: ${F.log.map((c) => c.ms)}`);
});

test('29: reverse play is followed as a scrub, and not at all with that setting off', async (ctx) => {
  for (const scrub of [true, false]) {
    const app = mkApp(strokes(2000, 0, 100), { 'playback.scrub': scrub }), { F, P } = await toy(ctx, app);
    app.player.timeMs = 9000;
    P.setEnabled(true);
    if (scrub) await wait(() => F.log.length === 1, 500, 'the move to the playhead');
    await sleep(2600);
    const n = F.log.length;
    step(app, -1);   // J: 9000 -> 6000, down to 0 at 8000 and up to 100 at 6000, 50 units/s
    await sleep(3000);
    const L = F.log.slice(n);
    if (!scrub) { assert.equal(L.length, 0); continue; }
    assert.ok(L.length > 20, `${L.length} commands`);
    const low = L.reduce((a, c, i) => (c.position < L[a].position ? i : a), 0);
    assert.ok(L[low].position < 600 && L.at(-1).position > 8500, `${L.map((c) => c.position)}`);
    for (let i = 1; i < L.length; i++) assert.ok(Math.abs(L[i].position - L[i - 1].position) <= 15 * L[i].ms + 1, '150 units/s at most');
  }
});

test('29: reverse play that stops brings the device to rest like a pause, and L goes on forward eased', () => {
  const A = strokes(400, 0, 100);
  for (const after of ['pause', 'forward', 'emptied']) {
    const sent = [], s = createScheduler({ send: (c) => sent.push({ ...c, t }) });
    let t = 0;
    for (; t < 3000; t += 5) s.tick(t, { script: A, playing: true, rate: 1, mediaMs: 5000 + t });
    for (; t < 5030; t += 5) s.tick(t, { script: A, playing: false, back: true, rate: 1, mediaMs: 8000 - (t - 3000) });
    const n = sent.length, L = sent.at(-1), at = s.posAt(t);
    assert.ok(L.why === 'scrub' && L.t + L.durMs > t + 100, 'in the middle of a move');
    for (; t < 8000; t += 5) s.tick(t, { script: after === 'emptied' ? [] : A, playing: after === 'forward', back: after === 'emptied', rate: 1, mediaMs: 5970 + (after === 'forward' ? t - 5030 : 0) });
    const [first, ...rest] = sent.slice(n);
    if (after === 'forward') { assert.equal(first.why, 'transition'); continue; }
    assert.deepEqual([first.why, first.durMs, rest.length], ['stop', 200, 0], after);
    assert.ok(Math.abs(first.pos - at) < 0.02, `where it is: ${at} -> ${first.pos}`);
  }
});
