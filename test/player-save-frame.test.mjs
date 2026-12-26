// Save frame: the dialog opens beside the video, with a Windows path too, and never in the media cache while a proxy plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

test('the save dialog of a frame starts in the video\'s folder', async () => {
  for (const [media, dir] of [
    [{ path: 'D:\\clips #1\\a.mp4' }, 'D:\\clips #1\\'],
    [{ path: 'D:/clips/a.mp4' }, 'D:/clips/'],
    [{ path: 'C:\\cache\\x\\proxy.mp4', proxyOf: 'D:\\clips\\a.mp4', proxyH: 720 }, 'D:\\clips\\'],
  ]) {
    const asked = [], backend = { saveFrame: async () => null, saveDialog: async (o) => { asked.push(o.defaultPath); return null; } };
    const p = new Player({ settings: { get: (_k, d) => d }, backend });
    p.load({ ...media, url: 'http://fake/a.mp4', name: 'a.mp4', fps: 30, durationMs: 60000 });
    await p.saveFrame();
    assert.deepEqual(asked, [dir + 'a_f00000.png']);
  }
});
