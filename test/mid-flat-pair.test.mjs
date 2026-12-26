// paw-2pje: a hold (two points at one level) mid-stroke only where the motion rests there (lib/stroke-shape.js restsAt, the
// 'render' Detail through strokes.js). The owner: "mid hold like this shouldn't happen" (a micro-reversal in the trace).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strokes } from '../src/lib/strokes.js';
import { restsAt, RENDER } from '../src/lib/stroke-shape.js';
import { rng } from './how-synth.mjs';

const FPS = 24;
/** f(ms) sampled at 24 fps over ms, uniform noise (share of the range) */
const sig = (f, ms, noise = 0.003, seed = 1) => { const r = rng(seed), t = [], v = []; for (let i = 0; i < (ms * FPS) / 1000; i++) { const x = Math.round((i * 1000) / FPS); t.push(x); v.push(f(x) + noise * 2 * (r() - 0.5)); } return { t, v }; };
const pts = (s, o = {}) => strokes(s.t, s.v, { shape: 'render', ...o }).points;
/** flat pairs inside a stroke: adjacent points within 3 pos, the points either side going the same way, both inside 25..75 %
 *  of the stroke they sit in (its extremes: the points walking out monotone) */
function midFlats(p) {
  const out = [];
  for (let j = 1; j + 2 < p.length; j++) {
    const a = p[j].pos, b = p[j + 1].pos, pa = p[j - 1].pos, nb = p[j + 2].pos;
    if (Math.abs(a - b) > 3) continue;
    const up = pa < Math.min(a, b) && nb > Math.max(a, b), dn = pa > Math.max(a, b) && nb < Math.min(a, b);
    if (!up && !dn) continue;
    let s = j - 1; while (s > 0 && (up ? p[s - 1].pos <= p[s].pos : p[s - 1].pos >= p[s].pos)) s--;
    let e = j + 2; while (e + 1 < p.length && (up ? p[e + 1].pos >= p[e].pos : p[e + 1].pos <= p[e].pos)) e++;
    const lo = Math.min(p[s].pos, p[e].pos), r = Math.max(p[s].pos, p[e].pos) - lo, fa = (a - lo) / r, fb = (b - lo) / r;
    if (r >= 10 && fa >= 0.25 && fa <= 0.75 && fb >= 0.25 && fb <= 0.75) out.push({ at: p[j].at, dt: p[j + 1].at - p[j].at, pos: a });
  }
  return out;
}
const turns = (p) => p.filter((q) => q.why === 'turn');

test('a smooth stroke with a one-frame dip mid-up-stroke (the owner\'s trace) makes no flat pair there', () => {
  // the owner's shape: a fast down (200 ms), a slower up (320 ms) at 24 fps; one frame of each up stroke, 80 % of the way up, dips
  // by 3/4 of the stroke (fusion's one-frame glitch, 0.91 -> 0.78 -> 0.96 on a 0.75..0.98 stroke). Before paw-2pje: a flat pair
  // on 39 of 92 up strokes (seeds 1-4); the stroke goes on up, the points go flat
  const D = 200, U = 320, P = D + U, ss = (u) => u * u * (3 - 2 * u), f = (x) => { const q = x % P; return q < D ? 1 - ss(q / D) : ss((q - D) / U); };
  for (const seed of [1, 2, 3, 4]) {
    const s = sig(f, 12000, 0.003, seed);
    let last = -1;
    for (let i = 0; i < s.t.length; i++) { const c = Math.floor(s.t[i] / P); if (c !== last && s.t[i] % P >= D + 0.8 * U) { s.v[i] -= 0.75; last = c; } }
    const p = pts(s);
    assert.deepEqual(midFlats(p), [], `seed ${seed}`);
    assert.ok(Math.abs(turns(p).length - (2 * 12000) / P) <= 2, `every stroke kept: ${turns(p).length} turns`);
  }
});

test('a real rest halfway (0.45 s at mid height, the trace level) keeps its flat pair', () => {
  // up 0 -> 0.5 in 300 ms, rest 450 ms, up to 1 in 300 ms, down in 500 ms
  const C = 1550, ss = (u) => u * u * (3 - 2 * u);
  const f = (x) => { const q = x % C; return q < 300 ? 0.5 * ss(q / 300) : q < 750 ? 0.5 : q < 1050 ? 0.5 + 0.5 * ss((q - 750) / 300) : 1 - ss((q - 1050) / 500); };
  const p = pts(sig(f, 12400));
  const rests = midFlats(p).filter((r) => r.dt >= 250);
  assert.ok(rests.length >= 6, `a flat pair at most rests: ${rests.length} of 8 (${JSON.stringify(midFlats(p))})`);
  for (const r of rests) assert.ok(Math.abs(r.pos - 50) <= 6, `at the rest's level: ${r.pos}`);
});

test('a genuine small stroke inside a long move stays a stroke', () => {
  // 1 s strokes; the up stroke at 4.0-4.5 s goes 0 -> 0.6 (200 ms), back to 0.35 (150 ms: a quarter of the range), on to 1
  const P = 1000, ss = (u) => u * u * (3 - 2 * u), seg = (a, b, u) => a + (b - a) * ss(u);
  const f = (x) => (x >= 4000 && x < 4500 ? (x < 4200 ? seg(0, 0.6, (x - 4000) / 200) : x < 4350 ? seg(0.6, 0.35, (x - 4200) / 150) : seg(0.35, 1, (x - 4350) / 150)) : 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / P));
  const p = pts(sig(f, 8000)), base = turns(pts(sig((x) => 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / P), 8000))).length;
  const near = turns(p).filter((q) => q.at > 4100 && q.at < 4450);
  assert.equal(turns(p).length, base + 2, 'its two turns');
  assert.equal(near.length, 2, JSON.stringify(near));
  assert.ok(near[0].pos - near[1].pos >= 15, `a quarter of the range: ${near.map((q) => q.pos)}`);
});

test('holds at the top and the bottom still come out', () => {
  // up 300 ms, rest at the top 300 ms, down 300 ms, rest at the bottom 300 ms
  const C = 1200, ss = (u) => u * u * (3 - 2 * u);
  const f = (x) => { const q = x % C; return q < 300 ? ss(q / 300) : q < 600 ? 1 : q < 900 ? 1 - ss((q - 600) / 300) : 0; };
  const p = pts(sig(f, 12000));
  let top = 0, bottom = 0;
  for (let j = 0; j + 1 < p.length; j++) if (Math.abs(p[j].pos - p[j + 1].pos) <= 1 && p[j + 1].at - p[j].at >= 150) { if (p[j].pos >= 95) top++; else if (p[j].pos <= 5) bottom++; }
  assert.ok(top >= 7 && bottom >= 7, `top ${top}, bottom ${bottom} of ~9`);
});

test('restsAt: a flat pair over a level trace is a rest, over a moving one it is not; next to a turn it is the turn\'s', () => {
  const N = RENDER.N, tg = (fn) => Float64Array.from({ length: N }, (_, k) => fn(k / (N - 1)));
  const level = tg((u) => (u < 0.3 ? 0.5 * (u / 0.3) : u < 0.7 ? 0.5 : 0.5 + 0.5 * ((u - 0.7) / 0.3)));
  const moving = tg((u) => u);
  const pair = [[0.3, 0.5], [0.7, 0.5]];
  assert.equal(restsAt(pair, level, 1000, 50, 80), true);
  assert.equal(restsAt(pair, moving, 1000, 50, 80), false);
  assert.equal(restsAt([[0.3, 0.98], [0.7, 0.98]], moving, 1000, 50, 80), true, 'at the turn: not a mid-stroke pair');
  assert.equal(restsAt([[0.3, 0.3], [0.7, 0.6]], moving, 1000, 50, 80), true, 'not flat');
});
