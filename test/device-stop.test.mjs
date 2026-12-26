// paw-wjpsx: the device stops when told to, and the app says so only when it did. Fake bridge and fake hub only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';
import { createFakeHub } from './valence-fake-hub.mjs';
import { createScheduler } from '../src/features/playback/scheduler.js';

// the Playback store compiled the way test/playback-lost.test.mjs does it
const srcUrl = new URL('../src/features/playback/playback.svelte.js', import.meta.url);
const code = compileModule(readFileSync(srcUrl, 'utf8'), { filename: 'playback.svelte.js', generate: 'server' }).js.code
  .replace(/from '(\.{1,2}\/[^']+)'/g, (_, s) => `from '${new URL(s, srcUrl).href}'`)
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`);
const { playbackFor } = await import('data:text/javascript,' + encodeURIComponent(code));
const { fakeBridge } = await import('../src/features/playback/bridge.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = async (cond, ms = 3000, what = '') => {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out ' + what); await sleep(5); }
};
const script = Array.from({ length: 200 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 90 : 10 }));

function fakeApp(v = {}) {
  const player = { timeMs: 0, playing: false, rate: 1, t0: 0,
    now() { return this.playing ? performance.now() - this.t0 : this.timeMs; }, play() { this.t0 = performance.now() - this.timeMs; this.playing = true; },
    pause() { this.timeMs = this.now(); this.playing = false; } };
  const toasts = [];
  return { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast: (m) => toasts.push(m), toasts, player,
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
}
async function toy(ctx) {
  const app = fakeApp(), F = fakeBridge({ scanDelayMs: 5 }), P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  P.setEnabled(true); app.player.play();
  await wait(() => F.log.length > 2, 5000, 'moving');
  return { app, F, P };
}

test('panic: "Device stopped" only when the stop went out; else it says so', async (ctx) => {
  const { app, F, P } = await toy(ctx), said = () => app.toasts.splice(0);
  said();
  await P.panic();
  assert.deepEqual([said(), P.enabled, app.player.playing], [['Device stopped'], false, false]);
  const n = F.log.length;
  await sleep(50);
  assert.equal(F.log.length, n, 'no position command races the stop');
  F.stopAll = async () => { throw new Error('write timed out'); };
  await P.panic();
  assert.deepEqual(said(), ['Could not stop the device: write timed out. Turn it off']);
  P.setEnabled(true); P.setEnabled(false);
  await sleep(10);
  assert.deepEqual(said(), ['Could not stop the device: write timed out. Turn it off'], 'the switch too');
  F.stopAll = () => new Promise(() => {});
  await P.panic();
  assert.deepEqual(said(), ['Could not stop the device: no answer. Turn it off']);
  F.stopAll = async () => {};
  F.drop(0); said();
  await P.panic();
  assert.deepEqual(said(), ['Could not stop the device: Fake stroker left. Turn it off']);
});

const block = (ms) => { for (const t = performance.now(); performance.now() - t < ms;); };

test('the page hangs while the device moves: stopped, and nothing more until it has been on time for a while, then eased', async (ctx) => {
  const { app, F, P } = await toy(ctx);
  await sleep(500);
  assert.ok(F.beats >= 2 && F.stops === 0, `beats ${F.beats}, stops ${F.stops}`);
  const n = F.log.length;
  block(1000);
  await wait(() => F.stops === 1, 100, 'stopped at once');
  const t = performance.now();
  await sleep(700);
  assert.equal(F.log.length, n, 'still held');
  await wait(() => F.log.length > n, 1000, 'on time again');
  assert.ok(performance.now() - t > 800);
  assert.ok(F.log[n].ms >= 1000, `eased: ${F.log[n].ms} ms`);
  assert.deepEqual([P.enabled, app.player.playing], [true, true], 'the switch stays on');
  const k = F.stops; F.beat = async () => { F.beat = async () => false; return true; };
  await wait(() => F.stops > k, 1000, 'the server had stopped it: the page starts over');
  const q = F.log.length;
  await sleep(600);
  assert.equal(F.log.length, q);
  const every = setInterval(() => block(950), 0); ctx.after(() => clearInterval(every));   // slowed to one tick a second for good
  await sleep(1000);
  const m = F.log.length;
  await sleep(3000);
  clearInterval(every);
  assert.equal(F.log.length, m, 'late ticks never move it');
});

test('the video\'s clock stands still while it plays: the device stops, and eases in when it runs on', async (ctx) => {
  const { app, F } = await toy(ctx), now = app.player.now, at = app.player.now();
  app.player.now = () => at;
  await sleep(1100);
  const n = F.log.length;
  await sleep(700);
  assert.equal(F.log.length, n, 'nothing sent on a frozen clock');
  app.player.now = now;
  await wait(() => F.log.length > n, 1000, 'runs on');
});

test('the Pause key is held for the whole PC while the switch is on, and only then', async (ctx) => {
  const app = fakeApp(), F = fakeBridge({ scanDelayMs: 5 }), asked = [];
  let free = true, press;
  F.stopKey = async (on) => { asked.push(on); return on && free; };
  F.onStopKey = (cb) => { press = cb; };
  app.commands = { keysFor: () => keys };
  let keys = ['Shift+Escape', 'Pause'];
  const P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  assert.deepEqual(asked.splice(0), [false], 'one left by a crashed page is let go');
  P.setEnabled(true); app.player.play();
  assert.deepEqual(asked.splice(0), [true]);
  await wait(() => F.log.length, 3000);
  press();
  await sleep(20);
  assert.deepEqual([P.enabled, app.player.playing, asked.splice(0), app.toasts.splice(0)], [false, false, [false], ['Device stopped']]);
  P.setEnabled(true);
  F.drop(0);   // the device leaves: playback goes off by itself
  assert.deepEqual(asked.splice(0), [true, false]);
  await P.scan(true);
  await wait(() => P.device, 1000, 'back');
  free = false; app.toasts.length = 0;
  P.setEnabled(true);
  await sleep(5);
  assert.match(app.toasts.join(), /^Another program holds the Pause key/);
  P.setEnabled(false);
  globalThis.__PAW_OS__ = 'linux'; app.toasts.length = 0; ctx.after(() => { delete globalThis.__PAW_OS__; });   // no key for the whole PC there: its own words, once
  for (let i = 0; i < 2; i++) { P.setEnabled(true); await sleep(5); P.setEnabled(false); }
  assert.deepEqual(app.toasts, ['On Linux, the Pause key stops the device only while Pawscript is in front']);
  delete globalThis.__PAW_OS__;
  keys = ['Shift+Escape']; asked.length = 0; app.toasts.length = 0;
  P.setEnabled(true);
  await sleep(5);
  assert.deepEqual([asked, app.toasts], [[false], []], 'the user took Pause off the command: the key stays theirs');
});

test('panic with nothing connected claims no stop', async (ctx) => {
  const app = fakeApp(), P = playbackFor(app, { bridge: fakeBridge() });
  ctx.after(() => P.destroy());
  await P.panic();
  assert.deepEqual(app.toasts, ['No device is connected']);
});

test('a command still on its way when the stop goes out is stopped as well', async (ctx) => {
  const { F, P } = await toy(ctx), linear = F.linear;
  let land;
  F.linear = (...a) => new Promise((r) => { land = r; }).then(() => linear(...a));
  await wait(() => land, 2000, 'a command in flight');
  const n = F.stops, r = P.panic();
  await sleep(20);
  assert.equal(F.stops, n + 1);
  land(); await r;
  assert.equal(F.stops, n + 2, 'once more after it landed');
});

test('a hub gets a stop segment when the switch goes off, paused in a scrub or playing', async (ctx) => {
  const hub = createFakeHub(), app = fakeApp({ 'playback.valence.host': 'fake', 'playback.valence.port': 1 });
  const P = playbackFor(app, { bridge: fakeBridge(), WebSocketImpl: hub.WebSocket });
  ctx.after(() => P.destroy());
  P.connectValence();
  await wait(() => P.valence?.phase === 'live', 3000, 'live');
  P.pairValence();
  await wait(() => P.valenceReady, 3000, 'grant');
  P.setEnabled(true);
  await wait(() => hub.segments.length, 2000, 'the eased move to the playhead');
  await sleep(100);
  let n = hub.segments.length;
  P.setEnabled(false);
  await wait(() => hub.segments.length > n, 1000, 'a stop inside the scrub');
  const [move, stop] = hub.segments.slice(-2).map((s) => s.rec);
  assert.equal(stop.end_vel_norm, 0);
  assert.deepEqual([stop.target_norm, stop.duration_ms > 30000], [move.target_norm, true], 'first move, position unknown: a crawl');
  P.setEnabled(true); app.player.play();
  await wait(() => hub.segments.length > n + 5, 6000, 'playing');
  n = hub.segments.length;
  P.setEnabled(false);
  await wait(() => hub.segments.length === n + 1, 1000, 'a stop');
  await sleep(100);
  assert.equal(hub.segments.length, n + 1, 'and nothing after it');
  assert.equal(hub.segments.at(-1).rec.end_vel_norm, 0);
});

test('scheduler.stop: a known position is held there, at rest nothing is sent', () => {
  const sent = [], s = createScheduler({ send: (c) => sent.push(c) }), at = (t, mediaMs) => s.tick(t, { script, playing: false, rate: 1, mediaMs });
  at(0, 0); at(2600, 400); at(2700, 100000);   // rest at 0.1; a small scrub; a jump
  at(6000, 400); at(9000, 400);
  const n = sent.length;
  s.stop(9500, { script, rate: 1, mediaMs: 400 });
  assert.equal(sent.length, n, 'at rest');
  at(9600, 30000);
  const L = { ...s.last };
  s.stop(9600 + L.durMs / 2, { script, rate: 1, mediaMs: 30000 });
  assert.equal(sent.at(-1).why, 'stop');
  assert.ok(Math.abs(sent.at(-1).pos - (L.lo + L.pos) / 2) < 1e-9, 'halfway: held halfway');
});

test('Disconnect while it plays: nothing is sent once the stop is on its way, and a stop that failed is said', async (ctx) => {
  const { app, F, P } = await toy(ctx);
  let n = -1;
  F.stopAll = async () => { if (n < 0) n = F.log.length; await sleep(150); throw new Error('write timed out'); };
  app.toasts.length = 0;
  await P.disconnect();
  assert.equal(F.log.length, n, 'no move after the stop');
  assert.deepEqual([P.enabled, P.status, app.toasts], [false, 'off', ['Could not stop the device: write timed out. Turn it off']]);
});

test('Disconnect while the server still starts: it stays disconnected', async (ctx) => {
  const app = fakeApp(), F = fakeBridge({ scanDelayMs: 5 }), P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  const start = F.start;
  F.start = async () => { await sleep(60); return start(); };
  const c = P.connect();
  await sleep(10);
  await P.toggleConnection();
  await c; await sleep(30);
  assert.deepEqual([P.status, P.connected, F.running, P.devices.length], ['off', false, false, 0]);
});

test('two strokers: the one picked last is taken when it shows up second; never while playback is on', async (ctx) => {
  const lin = [{ feature: 0, range: [0, 100], ms: null }], A = { index: 0, name: 'A', gap_ms: 0, linear: lin, other: [] }, B = { ...A, index: 1, name: 'B' };
  const app = fakeApp({ 'playback.device': 'B' }), F = fakeBridge({ devices: [A], scanDelayMs: 5 });
  let say; const on = F.onDevices; F.onDevices = (cb) => { say = cb; return on(cb); };
  const P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  assert.equal(P.device.name, 'A');
  say([A, B]);
  assert.equal(P.device.name, 'B', 'the one the user picked last time');
  say([A]); P.setEnabled(true);
  say([A, B]);
  assert.deepEqual([P.device.name, P.enabled], ['A', true], 'what plays stays');
});

test('a device that answers again takes its error off the panel', async (ctx) => {
  const { app, F, P } = await toy(ctx), linear = F.linear;
  F.linear = async () => { throw new Error('write timed out'); };
  await wait(() => !P.enabled, 3000, 'off');
  assert.equal(P.error, 'write timed out');
  F.linear = linear;
  P.setEnabled(true);
  await wait(() => !P.lost, 3000, 'answers');
  assert.equal(P.error, '');
});

test('a device that does not answer its stop: the switch says so and Disconnect goes on; Connect waits for the old server to go', async (ctx) => {
  const { app, F, P } = await toy(ctx), no = 'Could not stop the device: no answer. Turn it off';
  F.stopAll = () => new Promise(() => {});
  app.toasts.length = 0;
  P.setEnabled(false);
  await wait(() => app.toasts.length, 2500, 'told');
  assert.deepEqual(app.toasts.splice(0), [no]);
  const shutdown = F.shutdown;
  let gone;
  F.shutdown = () => new Promise((r) => { gone = r; }).then(shutdown);
  P.disconnect();
  await wait(() => P.status === 'off', 2500, 'disconnected');
  P.connect();
  await sleep(50);
  assert.equal(P.status, 'starting');
  gone();
  await wait(() => P.device, 1000, 'connected to the new server');
  assert.deepEqual([P.status, F.running], ['on', true]);
});
