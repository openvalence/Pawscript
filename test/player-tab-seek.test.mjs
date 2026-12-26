// A seek still under way when the tab is hidden (its pane unmounts, the <video> goes): the player ends it there, so the picture
// follows again once the tab is back (it stayed on one frame for good: the queue waited for a seek of the old element).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

test('hidden in the middle of a seek, shown again: starts where it was going, the next seek goes out', async () => {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), a = fakeVideo(), b = fakeVideo();
  p.attach(a.el); p.load({ path: 'C:/v/a.mp4', url: 'http://fake/a.mp4', fps: 30, durationMs: 60000 }); await settle(); a.on.loadedmetadata();
  let landed = null;
  p.seek(12000); p.seek(9000).then((t) => (landed = t));   // one under way, one behind it
  p.detach(); await settle();
  assert.equal(p.seeking, false);
  assert.equal(landed, 9000, 'who waited for it goes on');
  p.attach(b.el); b.on.loadedmetadata();
  assert.ok(Math.abs(b.el.currentTime * 1000 - 9000) < 40, `starts at ${b.el.currentTime}`);
  p.seek(15000);
  assert.ok(Math.abs(b.el.currentTime * 1000 - 15000) < 40, `the next seek went out: ${b.el.currentTime}`);
  b.on.seeked(); await wait(150);
  assert.equal(p.timeMs, 15000); assert.equal(p.seeking, false);
});
