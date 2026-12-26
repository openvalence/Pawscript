// paw-z1b9: an edit inside a live run plays exactly as it was dropped (lib/hand.js): after any point edit the hand script equals
// what the editor handed app.edit, point for point. Nothing the user did not drag moves; no point appears they did not put there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handEdit, handScript } from '../src/lib/hand.js';

const run = (dt = 0, dp = 0) => { const s = []; for (let k = 0, t = 0; t <= 20000; k++, t += 400) s.push({ at: t + dt, pos: (k % 2 ? 80 : 20) + dp }); return s; };
const spans = [{ t0: 0, t1: 20001 }];
let n = 0;
const newId = () => `h${n++}`;
const sorted = (s) => s.slice().sort((a, b) => a.at - b.at);
const edit = (raw, fx, f) => { const hand = handScript(raw, fx), next = sorted(f(hand)), r = handEdit({ raw, hand, spans, next, fx, newId }); return { next, fx: r.fx, out: handScript(raw, r.fx) }; };
const at = (s, t) => s.findIndex((p) => p.at === t);
const moveAt = (t, to) => (s) => s.map((p) => (p.at === t ? { ...p, ...to } : p));

test('a turn dragged right next to a patch: the patch keeps its points, the turn lands where it was dropped, no point appears', () => {
  const raw = run();
  // a patch over 8000..9600 (two points edited between the turns there)
  let fx = edit(raw, [], (s) => s.map((p) => (p.at === 8400 ? { ...p, pos: 60 } : p.at === 8800 ? { ...p, at: 8850, pos: 30 } : p))).fx;
  assert.equal(fx[0].kind, 'patch');
  // the turn at the patch's end (9600) dragged up, then sideways (later and earlier)
  for (const to of [{ pos: 5 }, { at: 9700 }, { at: 9500 }]) {
    const r = edit(raw, fx, moveAt(9600, to));
    assert.deepEqual(r.out, r.next, `9600 -> ${JSON.stringify(to)}: plays as dropped`);
  }
  // the turn at its start (8000) dragged sideways
  for (const to of [{ at: 7900 }, { at: 8100 }, { pos: 40 }]) {
    const r = edit(raw, fx, moveAt(8000, to));
    assert.deepEqual(r.out, r.next, `8000 -> ${JSON.stringify(to)}: plays as dropped`);
  }
});

test('a re-track that shifts the strokes a little: the patch keeps the live turns at its edges and puts no point on the line', () => {
  const raw = run(), r = edit(raw, [], (s) => [...s, { at: 8200, pos: 50 }]);   // a point added between the turns 8000 and 8400
  assert.deepEqual([r.fx[0].kind, r.fx[0].t0, r.fx[0].t1], ['patch', 8000, 8400]);
  for (const dt of [40, -40]) {
    const again = run(dt), h = handScript(again, r.fx), win = h.filter((p) => p.at > 7500 && p.at < 8900);
    assert.deepEqual(win, [{ at: 7600 + dt, pos: 80 }, { at: 8000 + dt, pos: 20 }, { at: 8200, pos: 50 }, { at: 8400 + dt, pos: 80 }, { at: 8800 + dt, pos: 20 }], `shifted ${dt} ms`);
  }
});

test('any sequence of drags, adds and deletes inside a live run plays exactly as dropped', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const raw = run();
  for (let trial = 0; trial < 40; trial++) {
    let fx = [];
    for (let step = 0; step < 6; step++) {
      const kind = rnd();
      const r = edit(raw, fx, (s) => {
        const i = 1 + Math.floor(rnd() * (s.length - 2)), p = s[i];
        if (kind < 0.5) {   // drag one point: pos, maybe time (between its neighbors)
          const lo = s[i - 1].at + 1, hi = s[i + 1].at - 1, t = rnd() < 0.5 ? p.at : Math.round(lo + rnd() * (hi - lo));
          return s.map((q, k) => (k === i ? { at: t, pos: Math.round(rnd() * 100) } : q));
        }
        if (kind < 0.75) { const t = Math.round((p.at + s[i + 1].at) / 2); return t > p.at && t < s[i + 1].at ? [...s, { at: t, pos: Math.round(rnd() * 100) }] : s; }   // add
        return s.filter((_, k) => k !== i);   // delete
      });
      assert.deepEqual(r.out, r.next, `trial ${trial} step ${step}`);
      fx = r.fx;
    }
  }
});
