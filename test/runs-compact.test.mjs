// paw-j5fa: a frame's overlay is packed as it arrives from the sidecar (lib/sidecar.js -> runs-file.js compactOv), not kept as
// nested arrays until the first save. Every reader must get the same overlay (values, keys, JSON), the run must encode to the
// same bytes without decoding anything, and a frame must cost a few KB, not the ~60-90 KB of its nested arrays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { compactOv, unpackOv, encodeRuns, decodeRuns, lightenFrames, lazyFrames } from '../src/lib/runs-file.js';
import { newFrames, appendFrames } from '../src/lib/runs.js';
import { synthRuns } from '../dev/perf/synth-runs.mjs';

const D = 0.006, r4 = (x) => Math.round(x * 1e4) / 1e4;
/** pawtrack/points.py overlay(): visible points, occluded ones as boxes, pts in every shape it sends. */
function sidecarOv(i, n = 512) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const x = r4(((j % 23) + 0.5) / 23 + 0.001 * Math.sin(i + j)), y = r4(((j / 23) | 0) / 23 + 0.02), v = (i + j) % 9 ? 1 : 0;
    pts.push(j % 50 === 0 ? [x, y, v] : j < 120 ? [x, y, v, -1, 0, 1 + (j % 7)] : j % 4 === 0 ? [x, y, v, j % 5, 1 + (j % 3)] : [x, y, v, (j % 6) - 1]);
  }
  return { points: pts.filter((q) => q[2]).map((q) => [q[0], q[1]]), boxes: pts.filter((q) => !q[2]).map((q) => [r4(q[0] - D), r4(q[1] - D), 2 * D, 2 * D]), pts };
}
const rec = (ov) => ov[Object.getOwnPropertySymbols(ov)[0]];

test('compactOv: the same overlay to every reader (values, key order, JSON, spread), its points / boxes derived', () => {
  for (let i = 0; i < 20; i++) {
    const ov = sidecarOv(i), c = compactOv(structuredClone(ov));
    assert.notEqual(c, ov);
    assert.equal(typeof Object.getOwnPropertyDescriptor(c, 'pts').get, 'function', 'packed');
    assert.deepEqual(c, ov);
    assert.deepEqual(Object.keys(c), Object.keys(ov));
    assert.equal(JSON.stringify(c), JSON.stringify(ov));
    assert.deepEqual({ ...c }, ov);
  }
  // other keys stay as they are; points / boxes the sidecar did not derive from pts (a retired point has no box) stay too
  const ov = sidecarOv(3), extra = compactOv({ ...structuredClone(ov), mask_of: [1, 2] });
  assert.deepEqual(extra, { ...ov, mask_of: [1, 2] });
  const own = { ...structuredClone(ov), boxes: ov.boxes.slice(1) }, kept = compactOv(own);
  assert.deepEqual(kept, own);
  assert.equal(Object.getOwnPropertyDescriptor(kept, 'boxes').value, own.boxes, 'not derivable: kept as given');
  // anything that would not come back exactly is left alone: finer coordinates, ids out of range, odd shapes, no pts
  for (const bad of [[0.12345, 0.5, 1], [0.1, 0.5, 1, 200], [0.1, 0.5, 1, 0, 0], [0.1, 0.5, 1, 0, 1, 0], [0.1, 0.5], [0.1, 0.5, true], [-0, 0.5, 1]]) {
    const o = { points: [], boxes: [], pts: [[0.2, 0.2, 1], bad] };
    assert.equal(compactOv(o), o, JSON.stringify(bad));
  }
  for (const o of [null, { boxes: [[0.1, 0.1, 0.2, 0.2]] }, { points: [[0.5, 0.5]], pts: [] }]) assert.equal(compactOv(o), o);
  const c = compactOv(sidecarOv(1));
  assert.equal(compactOv(c), c, 'already packed');
});

test('unpackOv: an overlay the sidecar packed reads and saves as the same one sent as JSON (paw-txgrc)', () => {
  // trackers/tests/test_long_track.py holds pack_pts to these very lines; the fourth point is not alive (no box)
  const cases = [
    [{ pk: '6APQBwH/ECcGDQECiBOIEwAAxAlMHQD/KCNZAgEBAAQBAAAAAAAAAA==', n: 5, x: 1, occ: 'BA==' },
      { points: [[0.1, 0.2], [1, 0.3334], [0.9, 0.0601]], boxes: [[0.494, 0.494, 0.012, 0.012]], pts: [[0.1, 0.2, 1, -1, 0, 4], [1, 0.3334, 1, 2, 1], [0.5, 0.5, 0, 0], [0.25, 0.75, 0, -1], [0.9, 0.0601, 1, 1]] }],
    [{ pk: '6APQBwGAECcGDQGAiBOIEwCAxAlMHQCAKCNZAgGA', n: 5 },
      { points: [[0.1, 0.2], [1, 0.3334], [0.9, 0.0601]], boxes: [[0.494, 0.494, 0.012, 0.012], [0.244, 0.744, 0.012, 0.012]], pts: [[0.1, 0.2, 1], [1, 0.3334, 1], [0.5, 0.5, 0], [0.25, 0.75, 0], [0.9, 0.0601, 1]] }]];
  const run = (ov) => [{ id: 'r', tracker: 'tapnext_points', samples: { t: [0], v: [0.5] }, channels: {}, points: { at: [], pos: [] }, frames: { t: [0], v: [0.5], ov: [ov] } }];
  for (const [wire, ov] of cases) for (const more of [{}, { mask_of: [1] }]) {
    const u = unpackOv({ ...wire, ...more }), want = { ...ov, ...more };
    assert.equal(rec(u).p, null, 'nothing decoded on arrival');
    assert.deepEqual(encodeRuns(run(u)), encodeRuns(run(want)));
    assert.deepEqual(u, want);
    assert.equal(unpackOv(u), u, 'already packed');
  }
  assert.deepEqual(unpackOv(sidecarOv(2)), sidecarOv(2), 'an older sidecar: JSON');
  assert.equal(unpackOv(null), null);
});

test('compact frames encode to the same bytes as nested ones, without decoding a point; lightenFrames has nothing left to do', async () => {
  const runs = synthRuns({ runs: 2, frames: 120, points: 64, groups: 3 });
  const ov = runs[1].frames.ov;
  ov[5] = null; ov[6] = { boxes: [[0.1, 0.1, 0.2, 0.2]] }; ov[7] = { ...ov[7], points: [[0.5, 0.5]] }; ov[8] = { ...ov[8], tag: 'x' };
  ov[9] = sidecarOv(9, 40); ov[10] = { ...sidecarOv(10, 40), mask_of: [0] };
  const ref = encodeRuns(runs);
  const packed = runs.map((r) => ({ ...r, frames: { t: r.frames.t, v: r.frames.v, ov: r.frames.ov.map((o) => compactOv(o && structuredClone(o))) } }));
  assert.ok(packed.every((r) => lazyFrames(r.frames)));
  assert.deepEqual(encodeRuns(packed), ref);
  // (a frame with keys beside its points stores its points / boxes with them, as before: those two decode)
  assert.ok(packed[0].frames.ov.every((o) => rec(o).p === null && rec(o).d === null), 'nothing decoded by the save');
  assert.equal(await lightenFrames(packed[0].frames), 0);
  const back = decodeRuns(ref);
  for (let k = 0; k < runs.length; k++) assert.deepEqual(packed[k].frames.ov, back[k].frames.ov);   // (values: f32 in the file)
});

test('a 512-point frame appended compact costs a few KB, not its nested arrays', () => {
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  const N = 1500, heap = () => { gc(); gc(); return process.memoryUsage(); };
  const fill = (pack) => {
    const fr = newFrames(), m0 = heap();
    for (let i = 0; i < N; i++) { const e = { t_ms: Math.round(i * 33.33), value: 0.5, overlay: sidecarOv(i) }; if (pack) e.overlay = compactOv(e.overlay); appendFrames(fr, [e]); }
    const m1 = heap();
    return { fr, heap: (m1.heapUsed - m0.heapUsed) / N, buf: (m1.arrayBuffers - m0.arrayBuffers) / N };
  };
  const nested = fill(false), compact = fill(true);
  assert.deepEqual(compact.fr.ov[700], nested.fr.ov[700]);
  console.log(`per frame: nested ${(nested.heap / 1e3).toFixed(1)} KB heap; compact ${(compact.heap / 1e3).toFixed(2)} KB heap + ${(compact.buf / 1e3).toFixed(2)} KB bytes`);
  assert.ok(compact.heap < 1500, `heap per frame ${compact.heap.toFixed(0)} B`);
  assert.ok(compact.buf <= 8 * 512 + 256, `bytes per frame ${compact.buf.toFixed(0)} B`);
  assert.ok(nested.heap > 20 * (compact.heap + compact.buf));
});
