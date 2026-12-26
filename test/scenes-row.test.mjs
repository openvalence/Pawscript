// paw-ef73.18: one meaning per gesture on the Scenes row (scenes-hit.js rowHit: a cut only from its grip, a body only selects, fades
// only from their handles, offers and buttons by click), the range-select geometry, the cut edits the single keys run
// (shotlist.js removeCutAt / nudgeCut, shots.js nearestCut: frames) and the ruler's frame cells (ticks.js frameCells).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowHit, rowNear, shotGrips, clearCuts, pillOf, gripAt, shotButtons, shotsGrip, filmGrip, tallGrip, lostMarks, lostAt, CUT_REACH, NEAR_PX } from '../src/features/timeline/scenes-hit.js';
import { makeFade, fadeBand, gripsOf, GRIP_W, GRAB_PX } from '../src/features/timeline/transitions.js';
import { nearestCut, selBox } from '../src/features/timeline/shots.js';
import { normShots, removeCutAt, nudgeCut } from '../src/features/timeline/shotlist.js';
import { frameCells, framesView } from '../src/features/timeline/ticks.js';
import { frameTime, msToX } from '../src/lib/lane.js';

const FM = 1000 / 24, DUR = 20000, W = 1000, VIEW = { start: 0, span: 10000 };   // 0.1 px per ms
const px = (t) => msToX(VIEW, W, t);
const H = 56, SH = Math.round(H * 0.58), Y1 = SH + 1;   // ScenesLane's split
const FI = makeFade('fade-in', 2000, 2400, null, null, FM);
const CUTS = [{ i: 1, x: px(2000) }, { i: 2, x: px(5000) }];
const at = (x, y, more = {}) => rowHit({ px: x, py: y, sh: SH, H, w: W, view: VIEW, dur: DUR, fades: [FI], cuts: CUTS, ...more });
const gs = shotsGrip(Y1, H), mid = (g) => (g.y0 + g.y1) / 2;

test('a cut answers only on its grip: in the grip strip, within CUT_REACH px of its line', () => {
  assert.deepEqual(at(px(5000), mid(gs)), { kind: 'cut', i: 2, strip: 'shots' });
  assert.deepEqual(at(px(5000) + CUT_REACH - 0.5, mid(gs)), { kind: 'cut', i: 2, strip: 'shots' });
  assert.equal(at(px(5000) + CUT_REACH + 1, mid(gs)).kind, 'body', 'beside the grip: the body (a drag selects, the cut stays)');
  assert.equal(at(px(2000), Y1 + 2).kind, 'body', 'on a line with a fade handle near, above the grip strip (the fades band): not the cut');
});

test('the grip strips never overlap a fade handle or an offer badge, at any row height', () => {
  for (let h = 30; h <= 200; h++) {
    const sh = Math.round(h * 0.58), y1 = sh + 1, b = fadeBand(y1, h), g = shotsGrip(y1, h);
    if (h - y1 >= 16) assert.ok(g.y0 >= b.y0 + b.h + 2, `${h}: the cut grip starts under the fades band`);   // (the band + its 2 px reach)
  }
});

test('a fade handle is grabbed in the band, never as the cut it starts at; off the grips: the body', () => {
  const start = gripsOf(FI, VIEW, W, DUR).find((q) => q.h === 'start'), b = fadeBand(Y1, H);
  assert.equal(at(start.gx, b.y0 + 2).kind, 'handle');
  assert.equal(at(start.gx, b.y0 + 2).h, 'start');
  assert.equal(at(px(2000), b.y0 + 2).kind, 'body', 'on the line in the band, off the fade grip: the body (the cut is grabbed below)');
  assert.equal(at(start.gx + GRIP_W / 2 + GRAB_PX + 2, b.y0 + 2).kind, 'body');
  assert.deepEqual(at(700, mid(gs)), { kind: 'body', strip: 'shots' });
});

test('buttons and insets come before the body; a cut grip before an inset (no offer pills: paw-168y.2; no proposals: Task 2.2; Task 3.5: no raised cards)', () => {
  const q = { i: 1, kind: 'move', id: 'm1', x0: px(4000), x1: px(6000), y0: Y1 + 2, y1: H - 2 };
  assert.deepEqual(at(px(4500), mid(gs), { insets: [q] }), { kind: 'inset', q, strip: 'shots' }, 'on a cutaway: its inset');
  assert.deepEqual(at(px(5000), mid(gs), { insets: [q] }), { kind: 'cut', i: 2, strip: 'shots' }, 'on the cut line: its grip still wins');
  assert.deepEqual(at(px(4500), Y1, { insets: [q] }), { kind: 'body', strip: 'shots' }, 'above it: the shot');
  const btn = { id: 'cutaway', x0: 400, x1: 450, y0: gs.y0 + 1, y1: gs.y0 + 12, shot: 1 };
  assert.deepEqual(at(420, gs.y0 + 5, { buttons: [btn] }), { kind: 'button', b: btn, shot: 1 });
});


test('the shot buttons sit clear of both cut grips; a continuing card gets timing (Task 2.4: no filler button, no continue / mute flip); narrow shots get none', () => {
  const r = { x0: 100, x1: 300, cut: '' }, bs = shotButtons(r, gs), [b] = bs;
  assert.deepEqual(bs.map((q) => q.id), ['cutaway'], 'the one card kind');
  assert.ok(b.x1 <= r.x1 - CUT_REACH - 1 && b.x0 >= r.x0 + CUT_REACH + 1, 'inside, off the grips');
  assert.equal(gripAt([{ i: 1, x: r.x1 }], b.x1 - 1, b.y0 + 2, gs), -1, 'pressing the button never grabs the cut');
  const card = { x0: 100, x1: 300, y0: SH - 7, y1: H - 6, cut: 'continue' }, cb = shotButtons(card, gs, { timing: true });
  assert.deepEqual(cb.map((q) => [q.id, q.label, q.on]), [['timing', 'Tracked', true]], 'the inset word for the timing choice');
  assert.deepEqual(bs.map((q) => q.label), ['cutaway'], 'no raise arrow: nothing is raised');
  assert.deepEqual(shotButtons({ ...card, cut: 'mute' }, gs, { timing: true }), [], 'muted (no action under it): nothing to time');
  assert.ok(cb.every((q) => q.y0 >= card.y0 && q.y1 <= card.y1 && q.y1 - q.y0 >= 7), 'on the card');
  assert.deepEqual(shotButtons({ x0: 100, x1: 140, cut: '' }, gs), []);
  assert.deepEqual(shotButtons({ x0: 100, x1: 220, cut: '' }, gs), [], 'a short shot: a click on it selects, no button comes under the pointer');
});

test('range select: the shots a drag touches, either way; Shift adds, Ctrl takes away', () => {
  const L = normShots([{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }, { start_ms: 2000, end_ms: 3000 }, { start_ms: 3000, end_ms: 4000 }]);
  assert.deepEqual(selBox(L, 1500, 2500, 'replace', null).shots, [1, 2]);
  assert.deepEqual(selBox(L, 2500, 1500, 'replace', null).shots, [1, 2], 'backwards too');
  assert.deepEqual(selBox(L, 3100, 3200, 'add', { active: 0, shots: [0] }).shots, [0, 3]);
  assert.deepEqual(selBox(L, 0, 1500, 'sub', { active: 0, shots: [0, 1, 2] }).shots, [2]);
});

const shots = () => normShots([
  { start_ms: 0, end_ms: frameTime(48, FM), tags: ['anal', 'penetration'] },
  { start_ms: frameTime(48, FM), end_ms: frameTime(96, FM) },
  { start_ms: frameTime(96, FM), end_ms: frameTime(144, FM), tags: ['oral', 'licking'] },
]);

// Task 2.4: the cut edits are shotlist.js removeCutAt / nudgeCut on the stored shots; a merge leaves the marks as they are (the
// old scene merge, its tags and its range / tease went with Task 2.2)
const flat = () => shots().map(({ start_ms, end_ms }) => ({ start_ms, end_ms }));
test('removeCutAt keeps the groups of both shots, each on its own frame; no offers; the marks (range / tease on the base) untouched', () => {
  const hips = { name: 'c1_hips', poly: [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], t_ms: 1000 }, penis = { name: 'c2_penis', poly: [[0.5, 0.5], [0.6, 0.5], [0.6, 0.6]], t_ms: 5000 };
  const L = normShots([{ start_ms: 0, end_ms: 4000, groups: [hips] }, { start_ms: 4000, end_ms: 8000, groups: [penis] }]);
  const r = removeCutAt(L, 1);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].start_ms, r[0].end_ms], [0, 8000]);
  assert.deepEqual(r[0].groups.map((g) => [g.name, g.t_ms]), [['c1_hips', 1000], ['c2_penis', 5000]], 'both groups, each its own t_ms');
  assert.equal(r[0].offers, undefined);
  for (const k of ['range', 'tease']) assert.equal(k in r[0], false, `${k} lives on the base mark, not the shot`);
});

test('removeCutAt: any cut merges the two shots around it (no offers); none before the first shot or past the last', () => {
  const L = flat(), a = removeCutAt(L, 1);
  assert.deepEqual(a.map((s) => [s.start_ms, s.end_ms]), [[0, frameTime(96, FM)], [frameTime(96, FM), frameTime(144, FM)]]);
  const b = removeCutAt(L, 2);
  assert.deepEqual(b.map((s) => [s.start_ms, s.end_ms]), [[0, frameTime(48, FM)], [frameTime(48, FM), frameTime(144, FM)]]);
  assert.ok(b.every((s) => s.offers === undefined), 'Task 2.2: nothing offered');
  assert.equal(removeCutAt(L, 0), null);
  assert.equal(removeCutAt(L, 3), null);
});

test('nudgeCut: one frame earlier / later, onto frame starts (frameTime), never squashing a shot; nearestCut', () => {
  const L = flat(), e = nudgeCut(L, 1, -1, FM), l = nudgeCut(L, 1, 1, FM);
  assert.equal(e[1].start_ms, frameTime(47, FM)); assert.equal(e[0].end_ms, frameTime(47, FM));
  assert.equal(l[1].start_ms, frameTime(49, FM));
  const off = L.map((s, k) => (k === 1 ? { ...s, start_ms: s.start_ms + 7 } : k === 0 ? { ...s, end_ms: s.end_ms + 7 } : s));   // a cut 7 ms past its frame start
  assert.equal(nudgeCut(off, 1, 1, FM)[1].start_ms, frameTime(49, FM), 'lands on a frame start');
  const tiny = [{ start_ms: 0, end_ms: frameTime(1, FM) }, { start_ms: frameTime(1, FM), end_ms: 1000 }];
  assert.equal(nudgeCut(tiny, 1, -1, FM), null, 'the first shot would be gone');
  assert.equal(nearestCut(L, frameTime(90, FM)), 2);
  assert.equal(nearestCut(L, 10), 1);
  assert.equal(nearestCut([L[0]], 10), -1);
});

test('frame cells: from 6 px a frame; each cell is [frameTime(n), frameTime(n + 1)) on the one mapping; the number stride fits', () => {
  assert.equal(frameCells(VIEW, W, FM), null, 'zoomed out (4 px frames): the ruler as before');
  const v = { start: 1003.7, span: 1000 }, C = frameCells(v, W, FM);   // ~41.7 px frames
  assert.ok(C.cells.length >= 24);
  for (const c of C.cells) {
    assert.equal(c.x0, msToX(v, W, frameTime(c.n, FM)), 'no rounding');
    assert.equal(c.x1, msToX(v, W, frameTime(c.n + 1, FM)));
  }
  for (let k = 1; k < C.cells.length; k++) assert.equal(C.cells[k].x0, C.cells[k - 1].x1, 'cells tile');
  assert.equal(C.stride, 1, 'wide frames: every number');
  const near = frameCells({ start: 0, span: 4000 }, W, FM);   // ~10.4 px frames
  assert.ok(near.stride > 1 && near.stride * 10.4 >= 6 * 2 + 8, `the stride adapts (${near.stride})`);
  const far = frameCells({ start: 600000, span: 6000 }, W, 1000 / 6);   // 27.8 px, 4-digit numbers
  assert.ok(far.stride * 27.8 >= 6 * 4 + 8);
});

test('zoom to frames: frames 12 px wide around the playhead', () => {
  const v = framesView(1200, FM, 5000);
  assert.ok(Math.abs((FM / v.span) * 1200 - 12) < 1e-9);
  assert.ok(Math.abs(v.start + v.span / 2 - 5000) < 1e-9);
});

test('the filmstrip grip is its whole line; beside it, the picture (a click selects the shot)', () => {
  const g = filmGrip(150);
  for (const y of [0, 20, 75, 130, 149]) assert.equal(gripAt([{ i: 3, x: 500 }], 501, y, g), 3, `y ${y}`);
  assert.equal(gripAt([{ i: 3, x: 500 }], 500 + CUT_REACH + 1, 75, g), -1);
  assert.equal(gripAt([{ i: 3, x: 500 }], 500 + NEAR_PX - 1, 75, g, NEAR_PX), 3, 'near: the pill grows');
});

test('paw-ef73.28: a cut with no fade handle near grips over the whole Shots strip; one by a fade keeps the strip under the band', () => {
  assert.deepEqual(clearCuts(CUTS, [FI], VIEW, W, DUR).map((c) => c.i), [2], 'the fade in starts at cut 1');
  for (let y = Y1; y < H; y++) assert.deepEqual(at(px(5000) + CUT_REACH - 0.5, y), { kind: 'cut', i: 2, strip: 'shots' }, `y ${y}`);
  assert.equal(at(px(5000) + CUT_REACH + 1, Y1 + 4).kind, 'body', 'beside it: the body');
  const G = shotGrips({ sh: SH, H, w: W, view: VIEW, dur: DUR, fades: [FI], cuts: CUTS });
  assert.deepEqual(G.get(2), tallGrip(Y1, H));
  assert.deepEqual(G.get(1), shotsGrip(Y1, H));
  assert.ok(G.get(2).y1 - G.get(2).y0 >= 2 * (gs.y1 - gs.y0 - 2), `about twice as tall at the default row (${G.get(2).y1 - G.get(2).y0} vs ${gs.y1 - gs.y0} px)`);
  // the fade's handles still win wherever they answer, at any row height
  for (let h = 40; h <= 200; h += 7) {
    const sh = Math.round(h * 0.58), y1 = sh + 1, b = fadeBand(y1, h);
    for (const q of gripsOf(FI, VIEW, W, DUR)) {
      const r = rowHit({ px: q.gx, py: b.y0 + 1, sh, H: h, w: W, view: VIEW, dur: DUR, fades: [FI], cuts: CUTS });
      assert.equal(r.kind, 'handle', `${h}: handle ${q.h}`);
    }
  }
});

test('paw-ef73.28: a grip grows as the pointer comes within NEAR_PX of its line, in its strip', () => {
  const q = (x, y) => rowNear({ px: x, py: y, sh: SH, H, w: W, view: VIEW, dur: DUR, fades: [FI], cuts: CUTS });
  assert.deepEqual(q(px(5000) + NEAR_PX - 1, Y1 + 2), { i: 2, strip: 'shots' }, 'the tall grip, near');
  assert.equal(q(px(5000) + NEAR_PX + 1, Y1 + 2), null, 'farther: as it was');
  assert.equal(q(px(2000) + 3, Y1 + 2), null, 'by a fade: not in the band');
  assert.deepEqual(q(px(2000) + 3, mid(gs)), { i: 1, strip: 'shots' });
  const small = pillOf(100, tallGrip(Y1, H), false), big = pillOf(100, tallGrip(Y1, H), true);
  assert.ok(big.w > small.w && big.h > small.h, 'bigger near');
  assert.ok(big.y >= Y1 && big.y + big.h <= H, 'inside its strip');
});

// paw-iphl, rewritten for Task 2.1 (it was track-band-click: a click on the header strip's empty stretch took the shot): the
// Shots row is the shot band down to its very top, so a click at py 0 is a shot body; ScenesLane's up() turns a shot body
// click into applySel(selShot(i)), and T then tracks that shot, not the whole video (timeline-selection: "a clicked shot").
test('paw-iphl: a click at the top of the Shots row (py 0) selects the shot under it, so T tracks the shot', async () => {
  const { readFileSync } = await import('node:fs');
  assert.deepEqual(rowHit({ px: px(3000), py: 0, sh: -1, H, w: W, view: VIEW, dur: DUR, fades: [], cuts: CUTS }), { kind: 'body', strip: 'shots' });
  const lane = readFileSync(new URL('../src/features/timeline/ScenesLane.svelte', import.meta.url), 'utf8');
  assert.match(lane, /sh = -1, L = layersOf\(w, H\)/, 'no header strip: the hit test uses the band from 0');
  const cmds = readFileSync(new URL('../src/features/timeline/commands-scenes.js', import.meta.url), 'utf8');
  assert.match(lane, /shotClick\(app, e, list, i\)/, 'a shot body click goes through shotClick');
  assert.match(cmds, /applySel\(app, selShot\(i\), 'click', \{ range: true \}\);/, 'a plain click selects the shot, its range too (paw-qkji)');
});

// paw-xe4w: the lost-parts "?" answers only where it is drawn: a stretch off the view (before or after it) has no "?" in a
// corner of the strip to take a press there
test('a lost "?" is hit only where it is drawn', () => {
  const view = { start: 60000, span: 10000 }, lost = [{ t0: 12000, t1: 14500 }, { t0: 64000, t1: 65000 }, { t0: 300000, t1: 302000 }];
  const marks = lostMarks(lost, view, W);
  assert.deepEqual(marks.map((m) => [m.q.t0, m.c]), [[64000, 450]], 'only the stretch in view is drawn');
  assert.equal(lostAt(marks, 5, 10), null, 'the left corner: nothing (the 12 s stretch is off the view)');
  assert.equal(lostAt(marks, 995, 10), null, 'the right corner: nothing (the 300 s stretch is off the view)');
  assert.equal(lostAt(marks, 452, 10), lost[1]);
  const part = lostMarks([{ t0: 59000, t1: 61000 }], view, W);
  assert.equal(part[0].c, 7, 'partly in view: its "?" stays on the strip');
  assert.equal(lostAt(part, 9, 10).t0, 59000);
  assert.equal(lostAt(part, 9, 20), null, 'under the "?"');
});
