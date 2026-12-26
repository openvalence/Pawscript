// paw-ef73.4: the repeated frames as evidence for the cuts and loops (src/features/timeline/repeat-scenes.js) on
// synthetic picture sequences, and the app side (repeat-offers.svelte.js) on the real shell store. Task 2.2: the loop join
// of camera moves (falseMoves, joinLoopMoves) and the same-footage scene offers (sameFootage, cropOffers) are gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexRepeats } from '../src/features/timeline/repeats.js';
import * as RSC from '../src/features/timeline/repeat-scenes.js';
import { docT } from './timeline-fixtures.mjs';

const { cutSnaps, autoLoops, shotPictures } = RSC;
import { loopPasses } from '../src/lib/loop-average.js';

const FM = 100;   // 10 fps
/** A picture string -> the backend's repeats ({frames, buckets}): one letter a picture, the same letter again later =
 *  the same picture, a run of one letter = a held picture (one occurrence), '.' = a picture seen once. */
function seq(s) {
  const occ = new Map();
  for (let f = 0; f < s.length; f++) {
    const c = s[f];
    if (c === '.') continue;
    const list = occ.get(c) || [];
    if (f > 0 && s[f - 1] === c) list.at(-1).f1 = f; else list.push({ f0: f, f1: f, t_ms: f * FM });
    occ.set(c, list);
  }
  return indexRepeats({ frames: s.length, exact: 1, buckets: [...occ.values()].filter((l) => l.length > 1) });
}
const S = (f0, f1, x = {}) => ({ start_ms: f0 * FM, end_ms: f1 * FM, ...x });

test('Task 2.2: no loop join and no same-footage offers; the cut snap (cut off by frames) stays', () => {
  for (const gone of ['falseMoves', 'sameFootage', 'cropOffers', 'SAME_MIN']) assert.equal(RSC[gone], undefined, gone);
  assert.equal(typeof cutSnaps, 'function');
});

test('a hard cut 1-2 frames off: the frames before it show the next shot (snap earlier), or the frames after it the previous one (later)', () => {
  // the next shot's cycle DEF starts 2 frames before the detected cut at frame 11
  const early = seq('ABCABCABC' + 'DE' + 'FDEFDEFDEF');
  assert.deepEqual(cutSnaps(early, [S(0, 11), S(11, 21)], FM).map((c) => [c.i, c.d, c.to]), [[1, -2, 900]]);
  // the previous shot's ABC goes on 2 frames after the detected cut at frame 9
  const late = seq('ABCABCABC' + 'AB' + 'DEFDEFDEF');
  assert.deepEqual(cutSnaps(late, [S(0, 9), S(9, 20)], FM).map((c) => [c.d, c.to]), [[2, 1100]]);
  // on the right frame: no snap
  const right = seq('ABCABCABC' + 'DEFDEFDEF');
  assert.deepEqual(cutSnaps(right, [S(0, 9), S(9, 18)], FM), []);
  // 3 frames off is beyond the rule (max 2)
  assert.deepEqual(cutSnaps(seq('ABCABCABC' + 'DEF' + 'DEFDEFDEF'), [S(0, 12), S(12, 21)], FM).map((c) => c.d), [-2]);
});

test('shotPictures: the repeated pictures that start inside each shot', () => {
  const ix = seq('ABCDABCD' + 'xyzw'.split('').join('.') + 'ABCDAB');
  assert.deepEqual(shotPictures(ix, [S(0, 8), S(8, 15), S(15, 21)], FM).map((s) => s.size), [4, 0, 4]);
});

test('loops marked: back-to-back passes (>= 3) at a steady period; two passes or a reuse far away are not; overlapping runs keep the richer loop', () => {
  assert.deepEqual(autoLoops(seq('ABCD'.repeat(5)), FM).map((l) => [l.t0, l.t1, l.end, l.n, l.members]), [[0, 400, 2000, 5, 4]]);
  assert.deepEqual(autoLoops(seq('ABCD'.repeat(2) + '......'), FM), []);   // twice: not a cycle yet
  // three passes, then the same pictures once more much later: the run is the three passes
  assert.deepEqual(autoLoops(seq('ABCD'.repeat(3) + '.'.repeat(40) + 'ABCD'), FM).map((l) => [l.t0, l.end, l.n]), [[0, 1200, 3]]);
  // J and K come back once more later (5 occurrences, another findLoops loop over the same passes): A..H's loop wins
  const ix = seq('ABCDEFGHJK'.repeat(4) + '.'.repeat(30) + 'JK');
  assert.equal(ix.loops.length, 2);
  assert.deepEqual(autoLoops(ix, FM).map((l) => [l.t0, l.n, l.members]), [[0, 4, 8]]);
  // a slowly changing tempo is still one run (each gap within 10 % / 2 frames of the one before)
  const drift = seq('ABCD' + 'ABCD.' + 'ABCD..' + 'ABCD..');
  assert.deepEqual(autoLoops(drift, FM).map((l) => l.n), [4]);
});

test('paw-fc0r: a marked loop ends where its pictures stop: a last pass cut short no longer reaches across the cut', () => {
  // ABCDEFGH x3, then the cycle cut after its 3rd picture (ABC) and new footage XYZ x4 from frame 27: the run ends where
  // C stops (frame 26), not one cycle after the last pass starts (3200)
  const [a, x] = autoLoops(seq('ABCDEFGH'.repeat(3) + 'ABC' + 'XYZ'.repeat(4)), FM);
  assert.deepEqual([a.t0, a.t1, a.end, a.n], [0, 800, 2700, 3]);   // paw-k52r: was [300, 1100, 2400, 3], D..H alone
  assert.deepEqual([x.t0, x.end], [2700, 3900]);
  // a whole last pass: unchanged
  assert.deepEqual(autoLoops(seq('ABCD'.repeat(5)), FM).map((l) => [l.t0, l.end]), [[0, 2000]]);
});

test('paw-k52r: a last pass cut short does not split the marked loop: it starts on the cycle\'s first picture', () => {
  // A B C occur once more than D..H, so findLoops splits the cycle in two loops (one family); the marked loop was D..H
  // alone, from frame 3. Its key stays D..H's ('3:0'): a removal he made under it still holds. n: the passes its first
  // picture shows (3 whole ones, then A B C)
  const ix = seq('ABCDEFGH'.repeat(3) + 'ABC' + '.'.repeat(10));
  assert.equal(ix.loops.length, 2);
  const [l] = autoLoops(ix, FM);
  assert.deepEqual([l.key, l.t0, l.t1, l.end, l.n], ['3:0', 0, 800, 2700, 3]);
  assert.deepEqual(loopPasses({ t0: l.t0, t1: l.t1, auto: l }, FM), [{ t0: 0, t1: 800 }, { t0: 800, t1: 1600 }, { t0: 1600, t1: 2400 }]);
  // D..H back to back later without A B C: still its own run
  const later = seq('ABCDEFGH'.repeat(3) + '.'.repeat(20) + 'DEFGH'.repeat(4));
  assert.deepEqual(autoLoops(later, FM).map((l) => [l.key, l.t0, l.t1, l.end, l.n]), [['3:0', 0, 800, 2400, 3], ['3:3', 4400, 4900, 6400, 4]]);
});

test('paw-k52r review: a loop that plays again after a short break keeps both runs, as before the fix', () => {
  const C = 'ABCDEFGHI';
  // a break of 5 frames (under one cycle of 9)
  assert.deepEqual(autoLoops(seq('....' + C.repeat(5) + '.....' + C.repeat(5) + '....'), FM).map((l) => [l.key, l.t0, l.t1, l.end, l.n]),
    [['0:0', 400, 1300, 4900, 5], ['0:5', 5400, 6300, 9900, 5]]);   // paw-3nkyx: was 4600, on the first run's last pictures
  // paw-3nkyx: a break of 3 frames: the second run was missing (its start pulled into the first run)
  assert.deepEqual(autoLoops(seq('....' + C.repeat(5) + '...' + C.repeat(5) + '....'), FM).map((l) => [l.key, l.t0, l.t1, l.end, l.n]),
    [['0:0', 400, 1300, 4900, 5], ['0:5', 5200, 6100, 9700, 5]]);
  // the second run begins mid-cycle after the break: from its own first picture
  assert.deepEqual(autoLoops(seq('....' + C.repeat(5) + '...' + 'FGHI' + C.repeat(5) + '....'), FM).map((l) => [l.t0, l.t1, l.end]), [[400, 1300, 4900], [5200, 6100, 10100]]);
  // a pass cut short and one other frame between the runs (the fix that searched every loop of a family lost the second)
  assert.deepEqual(autoLoops(seq('....' + C.repeat(5) + 'ABCDE' + '.' + C.repeat(5) + '....'), FM).map((l) => [l.key, l.t0, l.t1, l.end, l.n]),
    [['0:0', 400, 1300, 5400, 6], ['0:6', 5500, 6400, 10000, 5]]);   // paw-3nkyx: was to 5800, over the second run's A B C, which then started on F at 6000
});

test('paw-k52r review 2: a loop reaches only over frames that show its picture one cycle on; never over another loop', () => {
  const row = (s) => autoLoops(seq(s), FM).map((l) => [l.key, l.t0, l.t1, l.end, l.n]);
  // the loop's own first A (frame 84), not the stray E and the one-off frames before it (another findLoops loop of the
  // family started there)
  const C = 'ABCDEFGHI';
  assert.deepEqual(row('.....' + C.repeat(5) + 'ABC' + '.'.repeat(13) + 'DEFG'.repeat(3) + 'DE' + '....' + C.repeat(5) + 'ABC' + '.........').at(-1), ['0:6', 8400, 9300, 13200, 6]);
  // ends: the A B of a cut-short pass, not the one-off frame and the next loop after it; the G H of a cut-short pass, not
  // the G H after them
  const a = row('.' + 'ABCDEFGHIJ'.repeat(4) + 'AB..QR' + 'KLMNOPQR'.repeat(5) + '.' + 'OPQR'.repeat(5) + '....');
  assert.deepEqual(a.map((l) => [l[0], l[3]]), [['2:0', 4300], ['12:0', 8700], ['10:6', 10800]]);
  assert.ok(a.every((l, k) => k === 0 || l[1] >= a[k - 1][3]), JSON.stringify(a));
  assert.deepEqual(row('....' + 'ABCDEFGH'.repeat(4) + 'GHGH' + '....').map((l) => l[3]), [3600]);
});

test('app: automatic loops (marked once, removable in one press, never over the owner\'s); no Detect-time join', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js');
    const RS = await server.ssrLoadModule('/src/features/timeline/repeats.svelte.js');
    const O = await server.ssrLoadModule('/src/features/timeline/repeat-offers.svelte.js');
    const A = await server.ssrLoadModule('/src/features/timeline/loop-actions.js');
    // 'ABCD' x6 (2.4 s) then 'EFG' x4 (1.2 s); the owner's own loop at 2.6-2.9 s
    const pics = 'ABCD'.repeat(6) + 'EFG'.repeat(4), r = { frames: pics.length, exact: 1, buckets: seq(pics).buckets.map((b) => b.occ.map((o) => ({ f0: o.f0, f1: o.f1, t_ms: o.t }))) };
    const backend = { ...M.mockBackend(), frameRepeats: () => ({ promise: Promise.resolve(r), cancel() {} }) };
    const doc = { ...M.sampleDoc({ minutes: 1 }), media: { path: 'v.mp4', durationMs: 60000, fps: 10 }, loops: [{ id: 'mine', t0: 2600, t1: 2900 }], ghosts: [],
      ...docT([S(0, 12), S(12, 24), S(24, 36)]) };
    const app = M.createMockApp({ doc, keys: false, backend });
    app.player.frameMs = FM;
    RS.loadRepeats(app);
    await new Promise((res) => setTimeout(res, 0));
    assert.ok(RS.repeatsOf(app));
    // Task 2.2: the cut at 1.2 s inside the ABCD loop stays (no loop join any more); paw-168y.2: no one-press offers
    assert.equal(O.joinLoopMoves, undefined);
    assert.equal(O.offersOf, undefined, 'paw-168y.2: no one-press offers on the boundaries any more');
    // loops: ABCD marked; EFG would overlap the owner's loop at 2.6 s: left alone
    assert.equal(O.markAutoLoops(app), 1);
    const auto = app.doc.loops.find((l) => l.auto);
    assert.deepEqual([auto.t0, auto.t1, auto.auto.end, auto.auto.n], [0, 400, 2400, 6]);
    assert.ok(app.doc.loops.some((l) => l.id === 'mine' && !l.auto));
    assert.ok(O.isAutoLoop(auto));
    assert.equal(O.isAutoLoop({ ...auto, t1: 500 }), false);   // resized by the owner: theirs
    assert.equal(O.markAutoLoops(app), 0);   // once per video and session
    // one press removes it; it is not marked again for this project
    O.removeAutoLoops(app, [auto.id]);
    assert.ok(!app.doc.loops.some((l) => l.auto));
    assert.deepEqual(app.doc.repeats.off, [auto.auto.key]);
    app.undo();
    A.deleteLoop(app, auto.id);   // Delete on it does the same
    assert.deepEqual(app.doc.repeats.off, [auto.auto.key]);
  } finally { await server.close(); }
});

test('paw-zu4h: the repeats landing after an undo marks no loops until he redoes (the step would drop his redo)', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js');
    const RS = await server.ssrLoadModule('/src/features/timeline/repeats.svelte.js');
    const O = await server.ssrLoadModule('/src/features/timeline/repeat-offers.svelte.js');
    const pics = 'ABCD'.repeat(6), r = { frames: pics.length, exact: 1, buckets: seq(pics).buckets.map((b) => b.occ.map((o) => ({ f0: o.f0, f1: o.f1, t_ms: o.t }))) };
    const backend = { ...M.mockBackend(), frameRepeats: () => ({ promise: Promise.resolve(r), cancel() {} }) };
    const doc = { ...M.sampleDoc({ minutes: 1 }), media: { path: 'v.mp4', durationMs: 60000, fps: 10 }, loops: [], ghosts: [], ...docT([S(0, 24)]) };
    const app = M.createMockApp({ doc, keys: false, backend });
    app.player.frameMs = FM; app.toast = () => {};
    app.transact('Add bookmark', () => { app.doc.bookmarks = [...(app.doc.bookmarks || []), { id: 'b1', at: 1000, note: 'x' }]; });
    app.undo();
    RS.loadRepeats(app);
    await new Promise((res) => setTimeout(res, 0));
    assert.ok(RS.repeatsOf(app));
    assert.equal(O.markAutoLoops(app), 0, 'not while he can redo');
    assert.equal(app.history.redoLabel, 'Add bookmark', 'the redo branch stays');
    app.redo();
    assert.equal(O.markAutoLoops(app), 1, 'marked once he redid (the Ruler runs it again then)');
  } finally { await server.close(); }
});
