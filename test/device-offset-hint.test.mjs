// paw-8cr0 (bug hunt #97): the Device panel's Latency offset hint says what the code does. The lead is the latency minus the
// offset (playback.svelte.js leadMs, the scheduler), so + makes the device move later; the latency named is the one in use
// (P.config: the profile's, the hub's link latency on Valence), not always the profile's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';

const srcUrl = new URL('../src/features/playback/playback.svelte.js', import.meta.url);
const code = compileModule(readFileSync(srcUrl, 'utf8'), { filename: 'playback.svelte.js', generate: 'server' }).js.code
  .replace(/from '(\.{1,2}\/[^']+)'/g, (_, s) => `from '${new URL(s, srcUrl).href}'`)
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`);
const { playbackFor } = await import('data:text/javascript,' + encodeURIComponent(code));
const { fakeBridge } = await import('../src/features/playback/bridge.js');

test('one Latency offset in the panel: the profile\'s field is the device\'s own delay, Latency', async () => {
  const { PROFILE_FIELDS } = await import('../src/features/review/logic/profiles.js');
  assert.equal(PROFILE_FIELDS.find((f) => f.key === 'latencyMs').label, 'Latency');
  assert.ok(!PROFILE_FIELDS.some((f) => f.label === 'Latency offset'));
});

test('Handy (100 ms) + offset +50: the hint names the latency in use and the lead it gives matches the Lead readout', () => {
  const panel = readFileSync(new URL('../src/features/playback/DevicePanel.svelte', import.meta.url), 'utf8');
  const hint = /label="Latency offset" hint="([^"]+)"/.exec(panel)[1];
  assert.match(hint, /^Negative makes the device move earlier, positive later\./);
  assert.match(hint, /\{P\.config\.latencyMs \|\| 0\} ms latency minus the offset/, 'the latency in use (the hub\'s on Valence), taken off');
  const v = { 'review.profile': 'handy', 'playback.offsetMs': 50 };
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast() {}, player: { timeMs: 0, playing: false, rate: 1, now: () => 0 },
    doc: { axes: { stroke: [] }, activeAxis: 'stroke' }, backend: { isTauri: false } };
  const P = playbackFor(app, { bridge: fakeBridge({}) });
  try {
    assert.equal(P.config.latencyMs, 100);
    assert.equal(P.leadMs, P.config.latencyMs - 50, 'the lead is the latency minus the offset');
  } finally { P.destroy?.(); }
});
