// Bean shots (OpenValence/Paw spec/bean.md "Shots"): the dct64 hash against the Paw vectors, the 2000-shot cap, the
// layer's shape, where the cuts come from, the cache, and no shots (never a failed export) without a video or tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { luma, frameHash, parseBean, SHOTS, shotTimes } from '../src/lib/paw/vendor/paw.js';
import { cutsOfShots, capCuts, hashFrames, shotsLayer, videoShots, withShots, SHOT_WIDTH } from '../src/lib/paw/shots.js';
import { beanText } from '../src/lib/paw/export.js';

const vec = (f) => JSON.parse(readFileSync(new URL(`./fixtures/paw-hash/${f}`, import.meta.url), 'utf8'));
const grayOfRgb = (v) => { const c = Buffer.from(v.rgb, 'hex'); return Uint8Array.from({ length: v.w * v.h }, (_, i) => luma(c[i * 3], c[i * 3 + 1], c[i * 3 + 2])); };
// trackers/tests/test_gray_frames.py asserts the sidecar's gray of the same RGB has this sha256: the two sides agree
const RGB_GRAY_SHA256 = '202601ee8889abc14f2766165a18a5978913e4f359a6839313fcf9ebfdce92bf';

test('the dct64 hash of the Paw vectors: an RGB frame through luma, a letterboxed gray one', () => {
  const rgb = vec('hash-rgb.json'), g = grayOfRgb(rgb);
  assert.equal(createHash('sha256').update(g).digest('hex'), RGB_GRAY_SHA256);
  assert.equal(frameHash(g, rgb.w, rgb.h), rgb.expect.hash);
  const lb = vec('hash-letterbox.json');
  assert.equal(frameHash(Buffer.from(lb.gray, 'hex'), lb.w, lb.h), lb.expect.hash);
  // the sidecar's answer, two frames back to back
  const two = Buffer.concat([Buffer.from(g), Buffer.from(g)]).toString('base64');
  assert.deepEqual(hashFrames({ w: rgb.w, h: rgb.h, gray: two }), [rgb.expect.hash, rgb.expect.hash]);
});

test('the project\'s shots give the cuts: from 0, ascending, below the length; none -> null', () => {
  assert.equal(cutsOfShots([], 9000), null);
  assert.deepEqual(cutsOfShots([{ start_ms: 0 }, { start_ms: 1200.4 }, { start_ms: 1200.6 }, { start_ms: 5000 }, { start_ms: 9000 }], 9000), [0, 1200, 1201, 5000]);
  assert.deepEqual(cutsOfShots([{ start_ms: 40 }, { start_ms: 3000 }], 9000), [0, 40, 3000]);
});

test('over 2000 shots: the cut ending the shortest shot goes first, until 2000 are left', () => {
  assert.deepEqual(capCuts([0, 100, 150, 400], 3), [0, 100, 400]);   // shot 100..150 is the shortest: its end goes
  assert.deepEqual(capCuts([0, 100, 200, 300], 3), [0, 200, 300]);   // a tie: the first
  const many = Array.from({ length: 2500 }, (_, i) => i * 1000 + (i % 7) * 10);
  const c = capCuts(many);
  assert.equal(c.length, SHOTS.max);
  assert.equal(c[0], 0);
  assert.ok(c.every((t, i) => !i || t > c[i - 1]));
  assert.deepEqual(capCuts([0, 5]), [0, 5], 'under the cap: as it is');
});

const frameOf = vec('hash-rgb.json');
const fakeApp = ({ shots = [{ start_ms: 0 }, { start_ms: 2000 }], media = { path: 'C:/v/clip.mp4', size: 99 }, busy = false } = {}) => {
  const calls = [];
  const g = Buffer.from(grayOfRgb(frameOf));
  return {
    calls,
    sidecar: busy ? 'busy' : 'idle',
    doc: { media, shots },
    backend: {
      async sidecar(req) {
        calls.push(req);
        if (req.cmd === 'scenes') return { result: { scenes: [{ start_ms: 0 }, { start_ms: 3000 }] } };
        return { result: { w: frameOf.w, h: frameOf.h, gray: Buffer.concat(req.times.map(() => g)).toString('base64') } };
      },
    },
  };
};
const mapCache = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } }; };

test('the open video\'s shots: the project\'s cuts, three hashes a shot, a valid bean; cached for the next export', async () => {
  const app = fakeApp(), cache = mapCache();
  const r = await videoShots(app, 6000, { cache });
  assert.deepEqual(Object.keys(r.shots), ['hash', 'cuts', 'h']);
  assert.equal(r.shots.hash, 'dct64');
  assert.deepEqual(r.shots.cuts, [0, 2000]);
  assert.deepEqual(r.shots.h, [Array(3).fill(frameOf.expect.hash), Array(3).fill(frameOf.expect.hash)]);
  assert.deepEqual(app.calls, [{ cmd: 'gray_frames', video: 'C:/v/clip.mp4', times: shotTimes([0, 2000], 6000).flat(), width: SHOT_WIDTH }]);
  const doc = { format: 'paw', version: 1, meta: { tool: 'Pawscript', title: 'Mine' }, channels: { stroke: [[0, 0], [1000, 1000]] } };
  const bean = parseBean(beanText(doc, { durationMs: 6000, fps: [30, 1], shots: r.shots }));
  assert.deepEqual(bean.fingerprint.shots, r.shots);
  assert.ok(!/Mine/.test(JSON.stringify(bean)), 'no title in a bean');
  // again: nothing decoded; one cut moved: only its shots' new times
  assert.deepEqual((await videoShots(app, 6000, { cache })).shots, r.shots);
  assert.equal(app.calls.length, 1);
  app.doc.shots = [{ start_ms: 0 }, { start_ms: 2000 }, { start_ms: 4000 }];
  await videoShots(app, 6000, { cache });
  assert.deepEqual(app.calls[1].times, [2500, 3500, 4500, 5500]);
});

test('no shots row: the sidecar\'s cut detector finds the cuts', async () => {
  const app = fakeApp({ shots: [] });
  const r = await videoShots(app, 6000, { cache: mapCache() });
  assert.equal(app.calls[0].cmd, 'scenes');
  assert.deepEqual(r.shots.cuts, [0, 3000]);
});

test('no video, no tracker, a busy tracker or a failed decode: no shots and a reason, never a throw', async () => {
  assert.deepEqual(await videoShots(fakeApp({ media: null }), 6000, { cache: mapCache() }), { why: 'no video' });
  assert.deepEqual(await videoShots(fakeApp({ busy: true }), 6000, { cache: mapCache() }), { why: 'the tracker is busy' });
  const bad = fakeApp();
  bad.backend.sidecar = async () => ({ result: null, error: 'av.error: could not open\nTraceback' });
  assert.deepEqual(await videoShots(bad, 6000, { cache: mapCache() }), { why: 'av.error: could not open' });
  const none = fakeApp();
  delete none.backend.sidecar;
  const w = await withShots(none, { durationMs: 6000, fps: [30, 1] });
  assert.deepEqual(w.fp, { durationMs: 6000, fps: [30, 1] });
  assert.equal(w.why, 'no tracker');
});
