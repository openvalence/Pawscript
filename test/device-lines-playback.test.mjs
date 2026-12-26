// paw-fdryc: the real Playback store feeds the device the profile's command script: PCHIP sub-steps for a stroker
// profile, the raw points for the Capstan (its Kinetic2 plans them). Fake bridge, no device, no audio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';

// the Playback store compiled the way test/device-panic-preview.test.mjs does it
const srcUrl = new URL('../src/features/playback/playback.svelte.js', import.meta.url);
const code = compileModule(readFileSync(srcUrl, 'utf8'), { filename: 'playback.svelte.js', generate: 'server' }).js.code
  .replace(/from '(\.{1,2}\/[^']+)'/g, (_, s) => `from '${new URL(s, srcUrl).href}'`)
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`);
const { playbackFor } = await import('data:text/javascript,' + encodeURIComponent(code));
const { fakeBridge } = await import('../src/features/playback/bridge.js');
const wait = async (cond, ms = 3000, what = '') => {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out ' + what); await new Promise((r) => setTimeout(r, 5)); }
};
const script = Array.from({ length: 40 }, (_, i) => ({ at: i * 400, pos: i % 2 ? 80 : 20 }));

async function positions(profile, ctx) {
  const v = { 'review.profile': profile }, player = { timeMs: 0, playing: false, rate: 1, t0: 0, el: null,
    now() { return this.playing ? performance.now() - this.t0 : this.timeMs; }, play() { this.t0 = performance.now() - this.timeMs; this.playing = true; },
    pause() { this.timeMs = this.now(); this.playing = false; }, seek(ms) { this.timeMs = ms; } };
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast() {}, player,
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
  const F = fakeBridge({ scanDelayMs: 5 }), P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  P.setEnabled(true);
  player.play();
  await new Promise((r) => setTimeout(r, 2600));
  player.pause();
  return F.log.map((c) => c.position / 100);   // the fake stroker's steps are 0..10000
}

test('the Capstan is sent its raw points; The Handy its PCHIP sub-steps', async (ctx) => {
  const knots = new Set(script.map((p) => p.pos));
  const cap = await positions('nucleus-capstan', ctx), handy = await positions('handy', ctx);
  const off = (l) => l.slice(1, -1).filter((p) => !knots.has(Math.round(p))).length;   // past the start's transition, before the stop
  assert.ok(cap.length > 4 && off(cap) === 0, `Capstan: only knot positions (${cap.join(' ')})`);
  assert.ok(handy.length > cap.length * 3 && off(handy) > handy.length / 2, `Handy: sub-steps between the knots (${handy.length} commands)`);
});
