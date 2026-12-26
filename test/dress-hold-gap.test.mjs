// paw-7p1h: dressScript laid a hold arrival against the previous turn time, not its departure: gaps under minGapMs or out of order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutOf, dressScript, shapeAt } from '../src/lib/stroke-shape.js';

// neighbor script: arrival-to-arrival 1000 ms, each turn held `hold` ms (top 90 / bottom 10)
const neighbor = (hold, n = 8) => { const s = []; for (let k = 0; k < n; k++) { const pos = k % 2 ? 90 : 10; s.push({ at: k * 1000, pos }, { at: k * 1000 + hold, pos }); } return s; };
const gen = (ts) => ts.map((at, k) => ({ at, pos: k % 2 ? 90 : 10 }));
const check = (out, minGap) => { for (let k = 1; k < out.length; k++) { const g = out[k].at - out[k - 1].at; assert.ok(g >= minGap, `points ${k - 1}->${k}: ${JSON.stringify(out[k - 1])} -> ${JSON.stringify(out[k])} gap ${g} < ${minGap}`); } };
const at = shapeAt({});   // default Detail = 'render'

test('hold share 0.8, uniform 250 ms fill: departure-to-arrival gap under minGap', () => {
  const L = layoutOf([neighbor(800)]);
  console.log('layout', JSON.stringify(L));
  const out = dressScript(gen([0, 250, 500, 750, 1000, 1250, 1500]), L, at, { minGapMs: 60 });
  console.log('out', JSON.stringify(out));
  check(out, 60);
});

test('hold share 0.5, fill halves 1200/350/1200: points out of order', () => {
  const L = layoutOf([neighbor(500)]);
  console.log('layout', JSON.stringify(L));
  const out = dressScript(gen([0, 1200, 1550, 2750]), L, at, { minGapMs: 60 });
  console.log('out', JSON.stringify(out));
  check(out, 60);
});

// review: the departure-to-arrival gap only needs minGap (2x is for a plain turn); 90 / 100 ms gaps held on every turn on master
const holds = (out) => out.filter((p, k) => k > 0 && p.pos === out[k - 1].pos).length;
for (const [hold, S] of [[700, 300], [750, 400]]) {
  test(`hold ${hold} ms per 1000, turns every ${S} ms: every turn holds, tops and bottoms alike`, () => {
    const ts = []; for (let t = 0; t <= 3000; t += S) ts.push(t);
    const out = dressScript(gen(ts), layoutOf([neighbor(hold)]), at, { minGapMs: 60 });
    check(out, 60);
    assert.equal(holds(out), ts.length - 2, `held ${holds(out)} of ${ts.length - 2} turns: ${JSON.stringify(out)}`);
  });
}
