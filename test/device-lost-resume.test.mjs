// A device that stops answering (bp_linear rejects: a BLE write timing out) but stays listed. Was: Playback marked it lost
// and kept streaming, the scheduler believing every refused command ran; when the device answered again the next command
// jumped (1031 u/s against a 250 cap). Now a refused command turns playback off and forgets the position, as for a device
// that left: a device that answers again never moves by itself, and turned on again its first move starts slow.
// Model: the device ends where the last command it accepted was going.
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

// deep strokes (0..100, 500 ms halves: 200 u/s) for 3 s, then fast shallow strokes near the top (80..100, 100 ms: 200 u/s)
const script = [];
for (let t = 0, k = 0; t < 3000; t += 500, k++) script.push({ at: t, pos: k % 2 ? 100 : 0 });
for (let t = 3000, k = 0; t < 20000; t += 100, k++) script.push({ at: t, pos: k % 2 ? 80 : 100 });

test('a refused command turns playback off; turned on again, the first accepted command keeps to the cap from where the device is', async (ctx) => {
  const v = { 'review.profile': 'generic' };   // hard, 250 u/s
  const player = { timeMs: 0, playing: false, rate: 1, t0: 0,
    now() { return this.playing ? performance.now() - this.t0 : this.timeMs; }, play() { this.t0 = performance.now() - this.timeMs; this.playing = true; }, pause() { this.timeMs = this.now(); this.playing = false; } };
  const toasts = [];
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast: (m) => toasts.push(m), player,
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
  const F = fakeBridge({ scanDelayMs: 5 }), lin = F.linear;
  let failing = false;
  const tried = [];
  F.linear = async (...a) => { tried.push({ t: performance.now(), a, failing }); if (failing) throw new Error('write timed out'); return lin(...a); };
  const P = playbackFor(app, { bridge: F });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  P.setEnabled(true);
  player.timeMs = 0; player.play();
  // let the slow transition + a few deep strokes run, then fail from ~1.8 s (the last accepted command: down to 0, knot 2000)
  await wait(() => player.now() >= 1800, 5000);
  failing = true;
  await wait(() => !P.enabled, 2000, 'a refused command turns playback off');
  assert.equal(P.lost, 'write timed out');
  assert.ok(toasts.some((m) => /not responding/.test(m)), 'the user is told');
  await wait(() => player.now() >= 4040, 5000);
  failing = false;
  const n = tried.length;
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(tried.length, n, 'the device answers again: nothing moves by itself');
  const tOn = performance.now();
  P.setEnabled(true);   // the user turns it on again, mid-play over the fast shallow strokes
  await wait(() => F.log.some((c) => c.t > tOn), 3000, 'accepted again');
  await new Promise((r) => setTimeout(r, 50));
  player.pause();
  const lastOk = [...F.log].reverse().find((c) => c.t < tried.find((x) => x.failing).t);
  const firstAfter = F.log.find((c) => c.t > tOn);
  const speed = (Math.abs(firstAfter.position - lastOk.position) / 10000) * 100 * 1000 / firstAfter.ms;
  console.log({ lost: P.lost, enabled: P.enabled, lastAccepted: lastOk, firstAcceptedAfter: firstAfter, impliedSpeed: Math.round(speed) + ' u/s', refused: tried.filter((x) => x.failing).length });
  assert.ok(speed <= 250, `first command after turning playback on again implies ${speed.toFixed(0)} u/s from where it stopped (cap 250)`);
  assert.equal(P.lost, '', 'an accepted command clears "not responding"');
});
