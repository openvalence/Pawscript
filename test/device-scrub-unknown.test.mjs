// BUG: the first paused command with no known device position (playback turned on while paused, a new device picked,
// a device back after it left, a Valence link re-made) is a 100 ms 'scrub' straight to the playhead's position, and the
// hard-profile speed clamp is skipped because there is no `from`. The scheduler's own rule for an unknown position is a
// SLOW_MS (1000 ms) transition.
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

const { createScheduler, SLOW_MS } = await import('../src/features/playback/scheduler.js');
const STROKES = Array.from({ length: 41 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 100 : 0 }));

test('scheduler: unknown position + paused -> first command is >= SLOW_MS (or speed-limited)', () => {
  const sent = [];
  const s = createScheduler({ send: (c) => sent.push(c) });
  s.configure({ maxSpeed: 250, minIntervalMs: 80 });   // Generic (conservative) hard profile
  s.tick(0, { script: STROKES, playing: false, rate: 1, mediaMs: 500 });   // paused on a pos-100 knot
  const c = sent[0];
  console.log('first command:', c);
  // the device may be anywhere (0): a full stroke in c.durMs ms
  const worst = (1 * 100 * 1000) / c.durMs;
  console.log(`worst-case speed ${worst} u/s vs the profile cap 250 u/s`);
  assert.ok(c.durMs >= SLOW_MS, `unknown position moved in ${c.durMs} ms (${c.why}), worst case ${worst} u/s`);
});

test('app: turning device playback on while the video is paused sends a 100 ms full-stroke command to a real (fake) device', async (ctx) => {
  const { fakeBridge } = await import('../src/features/playback/bridge.js');
  const v = { 'review.profile': 'generic' };
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast() {},
    player: { timeMs: 500, playing: false, rate: 1, now() { return this.timeMs; } },
    doc: { axes: { stroke: STROKES }, activeAxis: 'stroke', range: null, selection: null }, backend: { isTauri: false } };
  const bridge = fakeBridge({ scanDelayMs: 5 }), P = playbackFor(app, { bridge });
  ctx.after(() => P.destroy());
  await P.connect();
  await wait(() => P.device, 1000, 'device');
  P.setEnabled(true);
  await wait(() => bridge.log.length, 1000, 'a command');
  const c = bridge.log[0];
  console.log('first wire command:', c, '(range 0..10000 steps)');
  assert.ok(c.ms >= SLOW_MS, `first command after enabling: position ${c.position} in ${c.ms} ms from an unknown position`);
});

// Same root: an unknown-start command is recorded with from = its own target (emit: `from: from ?? p`), so for its whole
// duration posAt() and the hard clamp believe the device is already there. Pause inside the 1 s slow transition: the stop
// segment is clamped against that belief.
test('scheduler: pause 300 ms into the first (slow) transition: the stop segment is clamped from where the device really is', () => {
  const sent = [];
  let now = 0;
  const s = createScheduler({ send: (c) => sent.push({ ...c, t: now }) });
  s.configure({ maxSpeed: 250 });
  const sc = [{ at: 0, pos: 100 }, { at: 1180, pos: 100 }, { at: 1250, pos: 0 }, { at: 5000, pos: 0 }];
  for (now = 0; now <= 300; now += 5) s.tick(now, { script: sc, playing: true, rate: 1, mediaMs: now });
  s.tick(now, { script: sc, playing: false, rate: 1, mediaMs: now });   // pause at 305
  const [tr, stop] = sent;
  console.log({ transition: tr, stop, believedAtPause: s.posAt(stop.t) });
  // the device started somewhere unknown; at worst at 0, 30% through a 1 s move to tr.pos
  const real = 0 + (tr.pos - 0) * ((stop.t - tr.t) / tr.durMs);
  const v = (Math.abs(stop.pos - real) * 100 * 1000) / stop.durMs;
  console.log(`real position ~${real.toFixed(2)}, stop to ${stop.pos.toFixed(2)} in ${stop.durMs} ms: ${v.toFixed(0)} u/s (cap 250)`);
  assert.ok(v <= 250, `${v.toFixed(0)} u/s`);
});
