// paw-7p1h: a tie / untie near the video start or the stroke's end popped up to 1.5 s off the marked moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { applyFx } from '../src/lib/fx.js';

// stroke every 250 ms, 0..20000, alternating 20/80
const base = [];
for (let t = 0, k = 0; t <= 20000; t += 250, k++) base.push({ at: t, pos: k % 2 ? 80 : 20 });

// the pop: the steepest step its way (a tie pops in = down; an untie pops out = up) inside the owned span (a short span's
// rejoin to the trace at its end can be steep too, the other way)
function popTime(out, e) {
  const pts = out.filter((p) => p.at >= e.t0 - 1 && p.at <= e.t1 + 1), sign = e.params.mode === 'unknot' ? 1 : -1;
  let best = 0, at = null;
  for (let i = 1; i < pts.length; i++) { const d = (sign * (pts[i].pos - pts[i - 1].pos)) / Math.max(1, pts[i].at - pts[i - 1].at); if (d > best) { best = d; at = pts[i - 1].at; } }
  return at;
}

for (const [tag, t] of [['tie', 5000], ['tie', 400], ['untie', 19700]]) {
  test(`${tag} at ${t}: pop within 100 ms of the mark`, () => {
    const e = ownedFxFor({ id: 'm', kind: 'moment', tag, t0: t }, () => 'fx1');
    const out = applyFx(base, [e], { maxSpeed: 0 });
    const p = popTime(out, e);
    console.log(tag, t, 'span', [e.t0, e.t1], 'pop at', p);
    assert.ok(Math.abs(p - t) <= 100, `pop at ${p}, mark at ${t}, off by ${p - t} ms`);
  });
}
