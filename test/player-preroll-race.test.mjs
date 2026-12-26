// paw-8cr0 (bug hunt #50): preroll (playAround) whose seek is still landing when the owner clicks elsewhere: the click wins. No
// playback starts at the click with the old range's stop, so nothing snaps back to the old playhead. Without a click the
// preroll still plays its range. The real Player, a fake <video> (document.hidden: seeks settle on the 120 ms fallback).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

async function setup() {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo();
  p.attach(el); p.load({ path: 'C:/v/a.mp4', url: 'http://fake/a.mp4', fps: 30, durationMs: 60000 }); await settle(); on.loadedmetadata();
  p.seek(5000); on.seeked(); await wait(150);
  assert.equal(p.timeMs, 5000);
  return { p, el, on };
}

test('a click during the preroll seek: the playhead ends at the click, nothing plays', async () => {
  const { p, el, on } = await setup();
  p.playAround(1500, 1500);              // seek to 3500 in flight, then play 3500..6500 and come back to 5000
  p.seek(9000, { exact: true });         // the owner clicks the ruler / a lane at 9 s meanwhile (queued behind the preroll seek)
  on.seeked(); await wait(150);          // the preroll seek lands; the click's seek goes out
  on.seeked(); await wait(150);          // the click's seek lands
  await settle();
  assert.equal(el.plays, 0, `played from ${Math.round(el.currentTime * 1000)} ms with the old range's stop`);
  assert.ok(Math.abs(p.timeMs - 9000) < 40, `the playhead ends at ${p.timeMs}, not at the click (9000)`);
});

test('no click: the preroll plays from its start', async () => {
  const { p, el, on } = await setup();
  p.playAround(1500, 1500);
  on.seeked(); await wait(150); await settle();
  assert.equal(el.plays, 1);
  assert.ok(Math.abs(el.currentTime * 1000 - 3500) < 40, `plays from ${el.currentTime * 1000}`);
});

test('a device preview whose start loses to a click ends', async (ctx) => {
  const { playbackFor } = await import('../src/features/playback/playback.svelte.js');
  const { fakeBridge } = await import('../src/features/playback/bridge.js');
  const v = { 'review.profile': 'generic' }, script = [];
  for (let t = 0; t < 20000; t += 500) script.push({ at: t, pos: (t / 500) % 2 ? 100 : 0 });
  const app = { settings: { values: v, get: (k, d) => (k in v ? v[k] : d), set: (k, x) => { v[k] = x; } }, toast() {}, backend: { isTauri: false },
    doc: { axes: { stroke: script }, activeAxis: 'stroke', range: { t0: 3000, t1: 6000 }, selection: null } };
  const p = (app.player = new Player(app)), { el, on } = fakeVideo();
  p.attach(el); p.load({ path: 'C:/v/a.mp4', url: 'http://fake/a.mp4', fps: 30, durationMs: 60000 }); await settle(); on.loadedmetadata();
  p.seek(5000); on.seeked(); await wait(150);
  const P = playbackFor(app, { bridge: fakeBridge({ scanDelayMs: 5 }) }); ctx.after(() => P.destroy());
  await P.connect();
  for (let t = Date.now(); !P.device && Date.now() - t < 3000;) await wait(5);
  assert.equal(P.enabled, false);
  assert.equal(P.preview(), false, 'nothing moves while the switch is off (paw-wjpsx)');
  P.setEnabled(true);
  assert.ok(P.preview());
  p.seek(9000, { exact: true });         // the click, while the preview's seek is landing
  on.seeked(); await wait(150); on.seeked(); await wait(150); await settle(); await wait(100);
  assert.equal(el.plays, 0);
  assert.equal(P.previewing, false, 'the preview never started: it is over');
});
