// paw-8cr0 (bug hunt #43): on a video whose first frame is not at 0 (an owner clip: first frame 66.7 ms in, a dropped frame:
// the frame table is the clock, paw-kxz4), the hover scrub's overlay and still(n) draw the picture of the frame the transport
// names. A scrubber's sample table counts from 0 at the file's first frame (scrub.js buildTable), the app's clock from the
// file's start: createScrubber takes that first frame time (t0) and the scrubber is asked in app time. The real Player and the
// real Scrubber; only createScrubber's demux is replaced (a proxy's / scrub cache's samples: the source's frames from 0) and the
// VideoDecoder is a fake that outputs each chunk as a frame with the chunk's timestamp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { OFFGRID, fakeVideo, settle, wait } from './player-harness.mjs';

const REAL = new URL('../src/features/video/scrub.js', import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === './scrub.js' && ctx.parentURL?.endsWith('/features/video/player.svelte.js')) return { url: REAL + '?demux=fake', shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === REAL + '?demux=fake') return { format: 'module', shortCircuit: true, source: `export * from '${REAL}'; export const createScrubber = (o) => globalThis.__createScrubber(o);` };
    return next(url, ctx);
  },
});
const { Scrubber, buildTable } = await import('../src/features/video/scrub.js');
const { Player } = await import('../src/features/video/player.svelte.js');

class FakeDecoder {
  constructor({ output }) { this.output = output; this.decodeQueueSize = 0; }
  configure() {} reset() {} close() {}
  flush() { return Promise.resolve(); }
  decode(c) { const ts = c.timestamp; queueMicrotask(() => this.output({ timestamp: ts, displayWidth: 640, displayHeight: 360, close() {} })); }
}
// the proxy / scrub cache of the clip: every source frame at its own time, the video starting at 0 (media.rs setpts=PTS-STARTPTS)
const samples = OFFGRID.times.map((t, i) => ({ cts: Math.round((t - OFFGRID.times[0]) * 90), duration: 3000, timescale: 90000, is_sync: true, offset: i * 100, size: 100 }));
const made = [];
globalThis.__createScrubber = async (o) => { made.push(o); return new Scrubber({ table: buildTable(samples), config: {}, read: async () => new Uint8Array(1), waitMs: 2, t0: o.t0, Decoder: FakeDecoder, Chunk: class { constructor(x) { Object.assign(this, x); } } }); };
/** Presentation index of the frame a drawn VideoFrame is (its timestamp, µs from the file's first frame). */
const pictureOf = (f) => buildTable(samples).byTs.get(f.timestamp ?? f.ts);
const proxyMedia = { path: 'C:/cache/proxy-360/proxy.mp4', url: 'http://fake/proxy.mp4', proxyOf: 'C:/v/offgrid.mp4', proxyH: 360, name: 'offgrid.mp4', hasAudio: true, ...OFFGRID, times: undefined };

test('hover scrub on a 66 ms-start frame table: the overlay draws the picture of the frame the transport shows', async () => {
  const app = { settings: { get: (_k, d) => d }, backend: { frameTimes: async () => OFFGRID.times } };
  const p = new Player(app), { el, on } = fakeVideo(), drawn = [];
  p.attach(el); p.load({ ...proxyMedia }); await settle(); on.loadedmetadata();
  p.scrubCanvas = { width: 0, height: 0, getContext: () => ({ drawImage: (f) => drawn.push(f) }) };
  assert.equal(p.clock.kind, 'table');
  p.scrub(p.clock.timeOf(10) + 3);   // the first hover starts the scrubber (this one lands by a seek)
  for (let i = 0; i < 200 && !p.scrubStats; i++) await settle(2);
  assert.ok(p.scrubStats && !p.scrubStats.error, 'scrubber up: ' + JSON.stringify(p.scrubStats));
  for (const n of [1, 39, 40, 100, 250]) {
    drawn.length = 0;
    p.scrub(p.clock.timeOf(n) + 3);
    for (let i = 0; i < 200 && !drawn.length; i++) await settle(2);
    assert.equal(p.frame, n);
    assert.equal(pictureOf(drawn.at(-1)), n, `frame ${n}: the overlay draws picture ${pictureOf(drawn.at(-1))}`);
  }
  assert.equal(made.at(-1).t0, OFFGRID.times[0], 'made with the first frame time');
});

test('still(n) on the scrub cache (filmstrip, loop-pass thumbnails) returns the picture of frame n', async () => {
  globalThis.createImageBitmap = async (f) => ({ ts: f.timestamp });
  try {
    const app = { settings: { get: (_k, d) => d }, backend: { frameTimes: async () => OFFGRID.times, mediaUrl: (x) => 'http://fake/' + x,
      scrubCache: () => ({ promise: Promise.resolve('C:/cache/scrub-x/scrub.mp4'), cancel() {} }) } };
    const p = new Player(app), { el, on } = fakeVideo();
    p.attach(el); p.load({ ...proxyMedia }); await settle(); on.loadedmetadata();
    assert.equal(p.scrubCache?.state, 'ready');
    const got = {};
    for (const n of [0, 20, 40, 100, 200]) got[n] = pictureOf(await p.still(n, 90));
    assert.deepEqual(got, { 0: 0, 20: 20, 40: 40, 100: 100, 200: 200 });
  } finally { delete globalThis.createImageBitmap; }
});

test('frameSource (the tracker\'s readers) hands its scrubbers the same first frame time', async () => {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: { frameTimes: async () => OFFGRID.times } }), { el, on } = fakeVideo();
  p.attach(el); p.load({ ...proxyMedia }); await settle(); on.loadedmetadata();
  assert.equal(await p.frameSource('C:/v/offgrid.mp4').t0, OFFGRID.times[0]);
});

test('a reader made before the frame table arrives still gets the first frame time (not 0)', async () => {
  let give;
  const table = new Promise((r) => { give = r; });
  const p = new Player({ settings: { get: (_k, d) => d }, backend: { frameTimes: () => table } }), { el, on } = fakeVideo();
  p.attach(el); p.load({ ...proxyMedia }); await settle(); on.loadedmetadata();
  const fs = p.frameSource('C:/v/offgrid.mp4');   // tracking / groups make their decoder now and keep it for the session
  give(OFFGRID.times); await settle();
  assert.equal(await fs.t0, OFFGRID.times[0]);
});

test('a scrub that says how long it rests moves the <video> once, after the last one (a followed track: each landing decoded from its keyframe)', async () => {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: { frameTimes: async () => OFFGRID.times } }), { el, on } = fakeVideo();
  p.attach(el); p.load({ ...proxyMedia }); await settle(); on.loadedmetadata();
  const lands = [], seek = p.seek.bind(p);
  p.seek = (ms, o) => { lands.push(p.clock.frameAt(ms)); return seek(ms, o); };
  p.scrubCanvas = { width: 0, height: 0, getContext: () => ({ drawImage() {} }) };
  p.scrub(p.clock.timeOf(10)); for (let i = 0; i < 200 && !p.scrubStats; i++) await settle(2);
  await wait(200); lands.length = 0;   // the first one landed (no scrubber yet)
  for (const n of [20, 28, 36]) { p.scrub(p.clock.timeOf(n), { rest: 400 }); await wait(200); assert.equal(p.frame, n); }
  assert.deepEqual(lands, [], 'no landing between two of them');
  await wait(400);
  assert.deepEqual(lands, [36], 'then it lands');
});
