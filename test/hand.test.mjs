// Point edits as anchored modifiers (src/lib/hand.js, paw-1292.4): an edit inside a live piece becomes a Nudge / Patch, the
// piece stays live, and a re-track (the run's points change) keeps the stack working.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handEdit, handScript, patchFx, isHanded } from '../src/lib/hand.js';
import { finalScript } from '../src/lib/finish.js';
import { isValid } from '../src/lib/core/script.js';

const run = (dt = 0, dp = 0) => { const s = []; for (let k = 0, t = 0; t <= 20000; k++, t += 400) s.push({ at: t + dt, pos: (k % 2 ? 80 : 20) + dp }); return s; };
const spans = [{ t0: 0, t1: 20001 }];
let n = 0;
const newId = () => `h${n++}`;
const moveAt = (s, at, to) => s.map((p) => (p.at === at ? { ...p, ...to } : p)).sort((a, b) => a.at - b.at);

test('patchFx: the stored points between the anchors, the ends kept; the same array when nothing differs', () => {
  const s = run(), out = patchFx(s, 4000, 6000, { pts: [{ at: 5000, pos: 50 }] });
  assert.deepEqual(out.filter((p) => p.at >= 4000 && p.at <= 6000), [s.find((p) => p.at === 4000), { at: 5000, pos: 50 }, s.find((p) => p.at === 6000)]);
  assert.equal(patchFx(s, 4000, 6000, { pts: s.filter((p) => p.at > 4000 && p.at < 6000) }), s);
});

test('a turn moved inside a live piece: a Nudge, the piece stays live (raw back), and a re-track keeps it on that turn', () => {
  const raw = run(), next = moveAt(raw, 4400, { pos: 95 });
  const r = handEdit({ raw, hand: raw, spans, next, fx: [], newId });
  assert.deepEqual(r.next, raw, 'the live points as they were: nothing baked');
  assert.equal(r.fx.length, 1);
  assert.deepEqual([r.fx[0].kind, r.fx[0].params], ['nudge', { at: 4400, dms: 0, dpos: 15 }]);
  assert.equal(handScript(raw, r.fx).find((p) => p.at === 4400).pos, 95, 'plays where it was dropped');
  // re-track: the run comes back 30 ms later and 3 deeper; the nudge still lifts the same turn by 15
  const again = run(30, -3), h = handScript(again, r.fx);
  assert.equal(h.find((p) => p.at === 4430).pos, 77 + 15);
  assert.ok(isValid(h));
  // a second nudge on the nudged turn adds to it
  const r2 = handEdit({ raw, hand: handScript(raw, r.fx), spans, next: moveAt(handScript(raw, r.fx), 4400, { pos: 99 }), fx: r.fx, newId });
  assert.equal(r2.fx.length, 1);
  assert.equal(r2.fx[0].params.dpos, 19);
});

test('a bigger edit: a Patch between the unchanged points; an edit over it grows the same patch; a re-track replays it', () => {
  const raw = run(), next = raw.filter((p) => !(p.at > 8000 && p.at < 9600)).concat([{ at: 8800, pos: 50 }]).sort((a, b) => a.at - b.at);
  const r = handEdit({ raw, hand: raw, spans, next, fx: [], newId });
  assert.equal(r.fx[0].kind, 'patch');
  assert.deepEqual([r.fx[0].t0, r.fx[0].t1, r.fx[0].params.pts], [8000, 9600, [{ at: 8800, pos: 50 }]]);
  assert.deepEqual(handScript(raw, r.fx).filter((p) => p.at >= 8000 && p.at <= 9600).map((p) => p.at), [8000, 8800, 9600]);
  const h = handScript(raw, r.fx), more = moveAt(h, 9600, { pos: 10 });
  const r2 = handEdit({ raw, hand: h, spans, next: more, fx: r.fx, newId });
  assert.equal(r2.fx.filter((e) => e.kind === 'patch').length, 1, 'one patch over both');
  const again = run(10, 2), h2 = handScript(again, r2.fx);
  assert.ok(h2.some((p) => p.at === 8800 && p.pos === 50), 'the patch replays on the new points');
  assert.ok(isValid(h2));
});

test('setting off: the edit is written (baked), the hand modifiers in that region marked baked; outside live: written as before', () => {
  const raw = run(), fx = [{ id: 'n', kind: 'nudge', t0: 3400, t1: 5400, params: { at: 4400, dpos: 10 } }], h = handScript(raw, fx);
  const r = handEdit({ raw, hand: h, spans, next: moveAt(h, 12000, { pos: 60 }), fx, on: false, newId });
  assert.equal(r.next.find((p) => p.at === 12000).pos, 60);
  assert.ok(r.fx[0].baked);
  const r3 = handEdit({ raw, hand: raw, spans: [], next: moveAt(raw, 12000, { pos: 60 }), fx: [], newId });
  assert.equal(r3.fx.length, 0);
  assert.equal(r3.next.find((p) => p.at === 12000).pos, 60);
});

test('finish: a script that already carries the hand modifiers does not get them twice', () => {
  const raw = run(), fx = [{ id: 'n', kind: 'nudge', t0: 3400, t1: 5400, params: { at: 4400, dpos: 10 } }], h = handScript(raw, fx);
  assert.ok(isHanded(h) && !isHanded(raw));
  assert.equal(finalScript({ axes: { stroke: h }, fx, scenes: [], finish: null }).find((p) => p.at === 4400).pos, 90);
  assert.equal(finalScript({ axes: { stroke: raw }, fx, scenes: [], finish: null }).find((p) => p.at === 4400).pos, 90, 'raw: applied by the stack');
});

test('a writer from the baked points (a live piece handed back as the base has it: empty) is no edit there; Delete is', () => {
  const raw = run(), base = [];
  const r = handEdit({ raw, hand: raw, spans, next: base, fx: [], newId, base });
  assert.deepEqual([r.next, r.fx, r.mods], [raw, [], 0], 'the live piece stays, nothing made');
  const d = handEdit({ raw, hand: raw, spans, next: base, fx: [], newId, base, empty: true });
  assert.deepEqual([d.next, d.fx.length, d.mods], [[], 0, 0], 'Delete of every point: really cleared, no Patch');
});

test('Delete of every point over two live spans clears them in one go, and the next Delete is a no-op (paw-q8jh)', () => {
  const raw = run().filter((p) => p.at <= 8000), two = [{ t0: 0, t1: 4000 }, { t0: 4000, t1: 8001 }];
  assert.equal(raw.length, 21);
  const r = handEdit({ raw, hand: raw, spans: two, next: [], fx: [], newId, base: [], empty: true, on: true });
  assert.deepEqual([r.next, r.fx.filter((e) => e.kind === 'patch').length], [[], 0], 'no point left, no Patch');
  const again = handEdit({ raw: r.next, hand: handScript(r.next, r.fx), spans: two, next: [], fx: r.fx, newId, base: [], empty: true, on: true });
  assert.deepEqual([again.next, again.fx, again.mods], [[], r.fx, 0]);
});

test('Delete of every point of one live piece keeps a hand edit at the start of the next piece live (his edits win)', () => {
  const raw = run().filter((p) => p.at <= 8000), two = [{ t0: 0, t1: 4000 }, { t0: 4000, t1: 8001 }];
  const del = (fx) => { const h = handScript(raw, fx); return handEdit({ raw, hand: h, spans: two, next: h.filter((p) => p.at >= 4000), fx, newId, base: [], empty: true, on: true }); };
  const nudged = handEdit({ raw, hand: raw, spans: two, next: moveAt(raw, 4400, { pos: 95 }), fx: [], newId }).fx;
  assert.deepEqual([nudged[0].kind, nudged[0].t0], ['nudge', 4000], 'its search span starts on the cut');
  const a = del(nudged);
  assert.ok(!a.fx[0].baked, 'the nudge stays live');
  assert.equal(handScript(a.next, a.fx).find((p) => p.at === 4400).pos, 95, 'and plays');
  const patched = handEdit({ raw, hand: raw, spans: two, next: moveAt(moveAt(raw, 4000, { pos: 55 }), 4400, { pos: 60 }), fx: [], newId }).fx;
  assert.deepEqual([patched.at(-1).kind, patched.at(-1).t0], ['patch', 3999], 'its anchor sits in the emptied piece');
  const b = del(patched), hb = handScript(b.next, b.fx);
  assert.ok(!b.fx.at(-1).baked, 'the patch stays live');
  assert.deepEqual([hb.find((p) => p.at === 4000).pos, hb.find((p) => p.at === 4400).pos], [55, 60]);
  assert.ok(!hb.some((p) => p.at < 4000), 'piece A is empty');
});

test('outside the live pieces an edit bakes only the hand modifiers it reaches; a far one stays live and acts once', () => {
  const raw = run(), fx = [{ id: 'n', kind: 'nudge', t0: 3400, t1: 5400, params: { at: 4400, dpos: 10 } }, { id: 'm', kind: 'nudge', t0: 11000, t1: 13000, params: { at: 12000, dpos: -10 } }];
  const h = handScript(raw, fx), r = handEdit({ raw, hand: h, spans: [], next: moveAt(h, 12400, { pos: 50 }), fx, newId });
  assert.deepEqual(r.fx.map((e) => !!e.baked), [false, true], 'the one at 12000 reaches the edit at 12400: baked; the one at 4400 stays');
  assert.equal(r.next.find((p) => p.at === 4400).pos, raw.find((p) => p.at === 4400).pos, 'its raw point written: it still acts on it');
  const out = handScript(r.next, r.fx);
  assert.equal(out.find((p) => p.at === 4400).pos, h.find((p) => p.at === 4400).pos, 'the far nudge plays exactly once');
  assert.equal(out.find((p) => p.at === 12000).pos, h.find((p) => p.at === 12000).pos, 'the baked one is in the points');
  assert.equal(out.find((p) => p.at === 12400).pos, 50);
});

// paw-1292.11: a Patch's edges ease into the live points after a re-track (a cosine over PATCH_EASE_MS each side)
test('a Patch records its anchors; a re-track that moves them eases its edges in; unchanged live points: the edit exactly', () => {
  const raw = run(), edit = [{ at: 8100, pos: 30 }, { at: 8800, pos: 50 }, { at: 9500, pos: 70 }];
  const next = raw.filter((p) => !(p.at > 8000 && p.at < 9600)).concat(edit).sort((a, b) => a.at - b.at);
  const r = handEdit({ raw, hand: raw, spans, next, fx: [], newId }), e = r.fx[0];
  assert.deepEqual([e.kind, e.t0, e.t1, e.params.a0, e.params.a1], ['patch', 8000, 9600, 20, 20]);
  const win = (s) => s.filter((p) => p.at >= 7600 && p.at <= 10000);
  assert.deepEqual(win(handScript(raw, r.fx)), win(next), 'the live points as they were: the edit exactly, edges too');
  // the re-track comes back 6 deeper: each edge starts on the live points and fades onto the stored ones within 300 ms
  const up = run(0, 6), h = handScript(up, r.fx);
  assert.deepEqual(h.filter((p) => p.at >= 8000 && p.at <= 9600), [{ at: 8000, pos: 26 }, { at: 8100, pos: 35 }, { at: 8800, pos: 50 }, { at: 9500, pos: 75 }, { at: 9600, pos: 26 }]);
  assert.deepEqual(handScript(run(0, 6), r.fx), h, 'deterministic');
  // shifted in time (paw-z1b9): the anchor turns moved 50 ms; they stay the edges as they are (no point put on the line, no turn eaten)
  const late = run(50), h2 = handScript(late, r.fx);
  assert.ok(isValid(h2));
  assert.deepEqual(h2.filter((p) => p.at >= 7900 && p.at <= 9700).map((p) => [p.at, p.pos]), [[8050, 20], [8100, 30], [8800, 50], [9500, 70], [9650, 20]]);
});

test('patchFx eases only inside the window and never past half the patch; no anchors (an older patch): spliced as stored', () => {
  const s = run(0, 10), pts = [{ at: 4100, pos: 50 }, { at: 4500, pos: 50 }, { at: 5000, pos: 50 }];
  assert.deepEqual(patchFx(s, 4000, 6000, { pts }).filter((p) => p.at > 4000 && p.at < 6000), pts, 'no a0 / a1');
  const out = patchFx(s, 4000, 6000, { pts, a0: 20, a1: 20 }).filter((p) => p.at > 4000 && p.at < 6000);
  assert.deepEqual(out.map((p) => p.pos), [58, 50, 50], 'only the point 100 ms in moves (the step 10, faded to 0.75)');
  const short = patchFx(s, 4000, 4200, { pts: [{ at: 4050, pos: 50 }, { at: 4100, pos: 50 }], a0: 20, a1: 20 });
  assert.deepEqual(short.filter((p) => p.at > 4000 && p.at < 4200).map((p) => p.pos), [55, 50], 'a 200 ms patch: a 100 ms window, half the step 50 ms in, none at the middle');
});
