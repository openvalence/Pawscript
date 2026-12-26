// paw-hw9b: hover scrub falling back to seeks said only "Hover scrub: video seeks" and put the reason in the console, so a
// failure in his sessions could not be told apart afterwards. The reason now goes to the usage log too (as the shot links'
// tracking:framesFailed does). Node has no WebCodecs, so the real createScrubber fails with its own reason here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

test('hover scrub that falls back to seeks logs why in the usage log', async () => {
  const notes = [], toasts = [];
  const app = { settings: { get: (_k, d) => d }, backend: {}, usage: { note: (k, d) => notes.push([k, d]) }, toast: (t) => toasts.push(t) };
  const p = new Player(app), { el, on } = fakeVideo();
  p.attach(el); p.load({ path: 'C:/v/clip.mp4', url: 'http://fake/clip.mp4', fps: 30, durationMs: 10000, width: 640, height: 360 }); await settle(); on.loadedmetadata?.();
  p.scrub(1000);
  for (let i = 0; i < 100 && !notes.some(([k]) => k === 'video:scrubSeeks'); i++) await settle(2);
  const n = notes.find(([k]) => k === 'video:scrubSeeks');
  assert.ok(n, 'no usage note; notes: ' + JSON.stringify(notes));
  assert.match(n[1].why, /WebCodecs/);
  assert.ok(toasts.includes('Hover scrub: video seeks'));
});
