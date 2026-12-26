// Panic during "Preview range" while device playback is on leaves it off (a preview once saved the switch and stop() put it
// back on: the next Play moved the device). With the switch off a preview moves nothing (paw-wjpsx).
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
const script = Array.from({ length: 200 }, (_, i) => ({ at: i * 250, pos: i % 2 ? 90 : 10 }));

test('panic in a preview leaves playback off', async (ctx) => {
  const v = {}, player = { timeMs: 0, playing: false, rate: 1, t0: 0, el: null,
    now() { return this.playing ? performance.now() - this.t0 : this.timeMs; }, play() { this.t0 = performance.now() - this.timeMs; this.playing = true; },
    pause() { this.timeMs = this.now(); this.playing = false; }, seek(ms) { this.timeMs = ms; } };
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast() {}, player,
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: { t0: 2000, t1: 8000 }, selection: null }, backend: { isTauri: false } };
  const F = fakeBridge({ scanDelayMs: 5 }), P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  assert.equal(P.preview(), false);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual([F.log.length, player.playing, P.active], [0, false, false], 'the switch is off: no preview');
  P.setEnabled(true);
  assert.equal(P.preview(), true);
  await wait(() => player.playing && F.log.length > 3, 5000, 'previewing');
  await P.panic();
  console.log({ enabledAfterPanic: P.enabled, playing: player.playing });
  const n = F.log.length;
  player.play();
  await new Promise((r) => setTimeout(r, 400));
  console.log({ commandsAfterPlay: F.log.length - n });
  assert.equal(P.enabled, false, 'panic: playback off');
});
