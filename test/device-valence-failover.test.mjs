// BUG: a Valence hub AND a buttplug stroker connected. The hub's link drops mid-play: playback stays on (this.ready is still
// true through the buttplug device), so motion silently moves to the stroker with no transition; the hub then reconnects
// and gets segments again by itself -- "a reconnect never resumes motion (SPEC 6.8)" only holds with no second device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';

// the Playback store compiled the way test/playback-lost.test.mjs does it
const srcUrl = new URL('../src/features/playback/playback.svelte.js', import.meta.url);
const code = compileModule(readFileSync(srcUrl, 'utf8'), { filename: 'playback.svelte.js', generate: 'server' }).js.code
  .replace(/from '(\.{1,2}\/[^']+)'/g, (_, s) => `from '${new URL(s, srcUrl).href}'`)
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`);
const { playbackFor } = await import('data:text/javascript,' + encodeURIComponent(code));
const wait = async (cond, ms = 3000, what = '') => {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out ' + what); await new Promise((r) => setTimeout(r, 5)); }
};
const { fakeBridge } = await import('../src/features/playback/bridge.js');
const { createFakeHub } = await import('./valence-fake-hub.mjs');

const script = Array.from({ length: 400 }, (_, i) => ({ at: i * 100, pos: i % 2 ? 80 : 20 }));
function mockApp(values) {
  const v = { ...values }, toasts = [];
  const player = { timeMs: 0, playing: false, rate: 1, t0: 0,
    now() { return this.playing ? performance.now() - this.t0 : this.timeMs; },
    play() { this.t0 = performance.now() - this.timeMs; this.playing = true; }, pause() { this.timeMs = this.now(); this.playing = false; }, seek(ms) { this.timeMs = ms; } };
  return { v, toasts, player, settings: { get values() { return v; }, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } },
    toast: (m, kind) => toasts.push([m, kind]), doc: { axes: { stroke: script }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
}

test('hub drop with a stroker also connected: playback must turn off, and the reconnected hub must not move', async (ctx) => {
  const hub = createFakeHub(), app = mockApp({ 'playback.valence.host': 'fake', 'playback.valence.port': 1 });
  const bridge = fakeBridge({ scanDelayMs: 5 });
  const P = playbackFor(app, { bridge, WebSocketImpl: hub.WebSocket });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 2000, 'buttplug device');
  P.connectValence();
  await wait(() => P.valence?.phase === 'live', 3000, 'live');
  P.pairValence();
  await wait(() => P.valenceReady, 3000, 'control + grant');
  P.setEnabled(true);
  app.player.play();
  await wait(() => hub.segments.length >= 8, 3000, 'segments while playing');
  assert.equal(bridge.log.length, 0, 'the hub is the output, the stroker idle');

  hub.drop();
  await wait(() => !P.valenceReady, 2000, 'link down');
  await new Promise((r) => setTimeout(r, 300));
  const toStroker = bridge.log.length;
  console.log({ enabledAfterDrop: P.enabled, strokerCommandsAfterDrop: toStroker, firstToStroker: bridge.log[0], toasts: app.toasts });
  await wait(() => P.valenceReady, 3000, 'reconnected');
  const n = hub.segments.length;
  await new Promise((r) => setTimeout(r, 300));
  console.log({ hubSegmentsWithin300msOfReconnect: hub.segments.length - n });
  assert.equal(P.enabled, false, 'a dropped hub link turns playback off');
  assert.equal(toStroker, 0, 'no motion handed to another device');
  assert.equal(hub.segments.length, n, 'reconnecting never resumes motion');
});
