// D11 (paw-mwzp.1): a run box's handle words step down with its width; the full words stay in the tooltip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleWords, TIERS, snapEnd, nudgedEnd } from '../src/features/tracking/run-box.js';
import { sceneSpan } from '../src/lib/runs.js';

const f = { shot: 'S58', k: 1, tracker: 'Flow field', flipped: true, sections: 1, fusion: { edited: false } };

test('handle words by width', () => {
  const w = handleWords(f, TIERS.full);
  assert.equal(w.text, 'S58 · #1 Flow field');
  assert.deepEqual(w.dir, { text: '↕ flipped +1', on: true });
  assert.deepEqual(w.fuse, { text: 'mix auto', on: false });
  assert.match(w.tip, /plays flipped · 1 flipped section · mix auto/);
  const s = handleWords(f, TIERS.short);
  assert.equal(s.text, w.text); assert.equal(s.dir.text, '↕'); assert.equal(s.fuse.text, 'mix');
  const n = handleWords(f, TIERS.name);
  assert.equal(n.text, '#1 Flow field'); assert.equal(n.dir, null); assert.equal(n.fuse, null);
  assert.equal(handleWords(f, TIERS.num).text, '#1');
  assert.equal(handleWords(f, TIERS.num - 1).text, '');
  assert.equal(handleWords({ ...f, fusion: null }, TIERS.full).fuse, null, 'no fusion chip when the shot is not fused');
  assert.deepEqual(handleWords({ ...f, fusion: { edited: true, own: false } }, TIERS.full).fuse, { text: 'mix edited', on: false }, 'edited on the shot: outlined (inherited)');
  assert.equal(handleWords({ ...f, fusion: { edited: true, own: true } }, TIERS.full).fuse.on, true, 'set on this run: bright');
  assert.equal(handleWords({ ...f, shot: '' }, TIERS.full).text, '#1 Flow field');
  const plain = handleWords({ ...f, flipped: false, sections: 0 }, TIERS.full);   // UI audit 2 A9: never "normal"
  assert.deepEqual([plain.dir.text, plain.tip], ['↕ as tracked', 'S58 · #1 Flow field: plays as tracked · mix auto']);
});

test('sceneSpan names a run by its scenes', () => {
  const scenes = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }];
  const b = { n: 2, range: { start: 200, end: 800 } };
  assert.equal(sceneSpan(b, scenes), 'S1');
  assert.equal(sceneSpan({ range: { start: 500, end: 1500 } }, scenes), 'S1–S2');
  // paw-4ltiq: a piece cut on a frame of the neighboring shot (30 fps: 33 ms over each edge) is that shot's piece, not S1–S3's
  const three = [...scenes, { start_ms: 2000, end_ms: 3000 }];
  assert.equal(sceneSpan({ range: { start: 967, end: 2033 } }, three), 'S2');
  assert.equal(sceneSpan({ range: { start: 980, end: 1010 } }, three), 'S1', 'a piece of a frame still says a shot');
});

// paw-o3o6t: a run piece's ends snap and nudge as the shot and action rows' edges do
test('snapEnd: to the cuts / playhead (the rows\' snap context) and the other pieces\' ends; Shift: frames only; never past what the run tracked', () => {
  const R = [{ id: 'a', run: 'r1', t0: 0, t1: 5000 }, { id: 'b', run: 'r2', t0: 5000, t1: 9000 }, { id: 'c', run: 'r1', t0: 9000, t1: 12000 }];
  const sc = { targets: [{ t: 4000, label: 'cut' }, { t: 7000, label: 'playhead' }], tol: 100, frameMs: 1000 / 30 };
  assert.equal(snapEnd(R, R[0], 1, 4060, sc).t, 4000, 'to a cut');
  assert.equal(snapEnd(R, R[1], 1, 7080, sc).t, 7000, 'to the playhead');
  assert.equal(snapEnd(R, R[1], 0, 9500, { ...sc, targets: [] }).t, 8999, 'a start never reaches its own end');
  assert.equal(snapEnd(R, R[0], 1, 8960, sc).t, 9000, 'to another piece\'s end');
  assert.equal(snapEnd(R, R[0], 1, 4060, sc, null, false).t, Math.round(Math.floor(4060 / (1000 / 30)) * (1000 / 30)), 'Shift: no targets, on the frame grid');
  assert.equal(snapEnd(R, R[0], 1, 4060, sc, { t0: 0, t1: 3500 }).t, 3500, 'not past what the run tracked');
  assert.equal(snapEnd(R, R[0], 0, -300, sc, { t0: 0, t1: 12000 }).t, 0);
});

test('nudgedEnd: one frame per arrow on the grid', () => {
  const g = 1000 / 30, r = { t0: 1000, t1: 2000 };
  assert.equal(nudgedEnd(r, 1, 1, g), 2033);
  assert.equal(nudgedEnd(r, 1, -1, g), 1967);
  assert.equal(nudgedEnd(r, 0, -1, g), 967);
});

test('a run end names what it landed on, unless what the run tracked keeps it off (the strip passes every row target: strip-drags.test.mjs)', () => {
  const r = { id: 'a', t0: 0, t1: 9600 };
  assert.deepEqual(snapEnd([r], r, 1, 9600, { targets: [{ t: 9700, label: 'action' }], tol: 200, frameMs: 0 }), { t: 9700, target: { t: 9700, label: 'action' } }, 'the guide names what it landed on');
  assert.equal(snapEnd([r], r, 1, 9600, { targets: [{ t: 9700, label: 'action' }], tol: 200, frameMs: 0 }, { t0: 0, t1: 9650 }).target, null, 'kept off it by what the run tracked: no guide');
});
