// On-stroke handles (src/lib/fx-handles.js, paw-1292.6): every handle put back where it is gives back the params it shows;
// moving it moves its parameter the way the glyph says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fxParams, FX_KIND_IDS, FX_KINDS, amountOf, driveOf } from '../src/lib/fx.js';
import { handlesOf, splitPatch, patchFx, bandIn, TRACK_PX } from '../src/lib/fx-handles.js';
import { joinParams } from '../src/lib/join.js';

const base = [];
for (let k = 0; k * 400 <= 20000; k++) base.push({ at: k * 400, pos: k % 2 ? 80 : 20 });
const GLYPHS = new Set(['hpill', 'vpill', 'dot', 'diamond', 'tri']);
const where = (h) => ({ t: h.t, pos: h.pos ?? 50, u: h.u ?? 0, px: h.track ?? 0 });

for (const kind of FX_KIND_IDS) {
  test(`${kind}: handles are well formed and a handle dropped where it is changes nothing it shows`, () => {
    const pt = FX_KINDS[kind].point, e = { id: 'm', kind, t0: 5000, t1: pt ? 5000 : 15000, params: kind === 'knotting' ? { mode: 'single' } : kind === 'nudge' ? { at: 8000 } : {} };
    const p = fxParams(e), H = handlesOf(e, p, { base });
    for (const h of H) {
      assert.ok(GLYPHS.has(h.glyph), `${h.id} glyph`); assert.ok(Number.isFinite(h.t), `${h.id} t`);
      const { span, params } = splitPatch(h.set(where(h), { ...where(h), p }));
      if (span) for (const [k, v] of Object.entries(span)) assert.ok(Math.abs(v - e[k]) <= 34, `${kind}.${h.id} ${k}`);
      for (const [k, v] of Object.entries(params)) if (p[k] != null && typeof v === 'number') assert.ok(Math.abs(v - p[k]) <= Math.max(0.02, Math.abs(p[k]) * 0.02) + (h.asis ? 100 : 0.5), `${kind}.${h.id}: ${k} ${p[k]} -> ${v}`);
    }
  });
}

test('the glyph tells the axis: a depth pill moves pos, an edge pill moves time, a dot over the span moves both', () => {
  const e = { id: 'd', kind: 'shape', t0: 4000, t1: 12000, params: { lo: 20, hi: 70 } }, p = fxParams(e), H = handlesOf(e, p, { base });
  const lo = H.find((h) => h.id === 'lo'), t1 = H.find((h) => h.id === 't1'), env = H.find((h) => h.id === 'env1'), all = H.find((h) => h.id === 'master');
  assert.equal(lo.glyph, 'hpill'); assert.deepEqual(lo.set({ t: 0, pos: 12.4 }), { lo: 12 });
  assert.equal(t1.glyph, 'vpill'); assert.deepEqual(t1.set({ t: 13000.4, pos: 0 }), { $t1: 13000 });
  assert.deepEqual(env.set({ t: 12000, u: 0.5 }), { $env: [[0, 1], [1, 0.5]] });
  // the amount: one slider for the whole curve, always labeled
  assert.equal(all.always, true); assert.deepEqual(all.set({ u: 0.504 }), { $amount: 0.5 });
  const half = patchFx(e, all.set({ u: 0.5 })), ramp = patchFx(half, { $env: [[0, 0], [1, 1]] });
  assert.equal(amountOf(half), 0.5); assert.deepEqual(patchFx(ramp, { $amount: 0.5 }).env, [[0, 0], [1, 0.5]], 'a drawn curve keeps its shape');
});

test('amplitude: the pill sits at the band edge times the size; dragging it to the band middle is size 0', () => {
  const e = { id: 'a', kind: 'amplitude', t0: 0, t1: 20000, params: { factor: 1 } }, b = bandIn(base, 0, 20000), [h] = handlesOf(e, fxParams(e), { base }).filter((x) => x.id === 'factor');
  assert.equal(h.pos, b.hi);
  assert.deepEqual(h.set({ pos: b.mid }), { factor: 0 });
});

test('join: fades from the cut, the meet triangle on its track, a spurt snaps to frames and its height sets strength', () => {
  const j = { id: 'join@10000', kind: 'join', at: 10000, t0: 10000, t1: 11200, virtual: true }, p = joinParams(), H = handlesOf(j, p, { base });
  assert.deepEqual(H.map((h) => h.id), ['fadeL', 'fadeR', 'meet']);
  assert.deepEqual(H[1].set({ t: 11550 }), { fadeR: 1550 });
  assert.deepEqual(H[2].set({ px: TRACK_PX / 2 }), { meet: 1 });
  const s = { id: 's', kind: 'spurt', t0: 9000, t1: 9000 }, sp = handlesOf(s, fxParams(s), { base, frameMs: 1000 / 30 })[0];
  const r = sp.set({ t: 9050, pos: sp.pos - 20 }, { t: 9000, pos: sp.pos, p: { vel: 1 } });   // paw-nhxuq: down = weaker kicks
  assert.equal(r.$t0, 9067); assert.equal(r.$t1, 9067); assert.equal(r.vel, 0.5);
});

// ---- paw-bdcy2 (UI audit 2, batch C) ----
test('an Untie has no knot handle (it changed nothing); its catch, tie, landing and end are the pills; a Tie keeps its knot depth', () => {
  const E = (mode) => ({ id: 'k', kind: 'knotting', t0: 5000, t1: 15000, params: { mode } });
  const ids = (mode) => handlesOf(E(mode), fxParams(E(mode)), { base }).map((h) => h.id).filter((id) => !/^(t0|t1|master|env\d)$/.test(id));
  assert.deepEqual(ids('unknot'), ['popAt', 'knotIn', 'knotOut', 'popTo', 'to']);
  assert.deepEqual(ids('single'), ['popAt', 'knotIn', 'press', 'knotOut']);
  const tie = handlesOf(E('single'), fxParams(E('single')), { base });
  assert.match(tie.find((h) => h.id === 'press').label, /^knot depth /);
});

test('Push in / Pull out are a path of dots: drawn on what plays, stored by the first drag, never past a neighbor; double-click removes one', () => {
  for (const kind of ['insertion', 'pullout']) {
    const e = { id: 'p', kind, t0: 4000, t1: 12000, params: { push: 0.6 } }, dots = (m, ctx = {}) => handlesOf(m, fxParams(m), { base, ...ctx }).filter((h) => h.id.startsWith('dot')), D = dots(e), last = D.at(-1);
    assert.ok(D.length >= 2 && D.length <= 6 && D.every((h) => h.glyph === 'dot'), kind);
    assert.ok(!handlesOf(e, fxParams(e), { base }).some((h) => ['from', 'push', 'popAt', 'to'].includes(h.id)));
    assert.deepEqual([D[0].asis, last.asis, D[0].label, last.label], [true, false, 'from as tracked', `ends at ${kind === 'pullout' ? 100 : 0}`]);
    // in time only: still as tracked; in depth: a level of its own; the older timing goes with the first drag
    const a = D[0].set({ t: D[0].t + 100, pos: D[0].pos + 1 }, D[0]), b = D[0].set({ t: D[0].t, pos: 40 }, D[0]);
    assert.equal(a.path[0][1], null); assert.equal(b.path[0][1], 40); assert.equal(a.path.length, D.length);
    assert.deepEqual(['push', 'popAt', 'from', 'to'].map((k) => [k in b, b[k]]), Array(4).fill([true, undefined]));
    const set = { ...e, params: { path: [[0, 90], [0.4, 60], [0.6, 50], [1, 10]] } }, S = dots(set);
    assert.deepEqual(S[1].set({ t: 99999, pos: 200 }).path, [[0, 90], [0.59, 100], [0.6, 50], [1, 10]]);
    assert.deepEqual(S[1].dbl().path, [[0, 90], [0.6, 50], [1, 10]]); assert.deepEqual(S[3].tracked().path[3], [1, null]);
    assert.equal(dots({ ...e, params: { path: [[0, null], [1, 0]] } })[0].dbl, undefined, 'two stay');
    // over a run: the dots of the motion it follows (the modifier as it acts)
    const pull = Array.from({ length: 400 }, (_, k) => ({ at: k * 50, pos: k * 50 < 6000 ? 10 : k * 50 > 7000 ? 90 : Math.round(10 + (80 * (k * 50 - 6000)) / 1000) })), m = { ...e, kind: 'pullout', params: {} };
    const F = dots(m, { base: pull, acting: { ...m, follow: true } }), at7 = F.filter((h) => h.t > 5500 && h.t < 7500).length;
    assert.ok(at7 >= 2, `the move between 6 and 7 s has its dots: ${F.map((h) => `${h.t}:${h.pos}`)}`);
  }
});

test('generic pills of a time (a throb\'s attack, release, period) sit on rows of their own, tethered to the start: none on the span\'s edge handle', () => {
  const e = { id: 't', kind: 'smooth', t0: 5000, t1: 15000, params: {} }, th = { id: 'h', kind: 'throbbing', t0: 5000, t1: 15000, params: {} };
  for (const x of [e, th]) {
    const ms = handlesOf(x, fxParams(x), { base }).filter((h) => h.glyph === 'vpill' && !['t0', 't1'].includes(h.id));
    assert.ok(ms.length >= 1, x.kind);
    assert.ok(ms.every((h) => h.pos !== 50 && h.from === x.t0), `${x.kind}: ${ms.map((h) => `${h.id}@${h.pos}`)}`);
    assert.equal(new Set(ms.map((h) => h.pos)).size, ms.length, 'a row each');
  }
});

test('a Join\'s handles say the shot before and the shot after, not A and B', () => {
  const j = { id: 'join@10000', kind: 'join', at: 10000, t0: 10000, t1: 11200, virtual: true }, label = (p) => handlesOf(j, p, { base }).map((h) => h.label);
  assert.deepEqual(label({ ...joinParams(), fadeL: 0, fadeR: 300, meet: 0.4 }), ['Fade before: off', 'Fade after 0.3 s', 'Depth meets 40 % of the way to the next shot']);
  assert.deepEqual(label({ ...joinParams(), fadeL: 300, meet: 0 }), ['Fade before 0.3 s', handlesOf(j, joinParams(), { base })[1].label, 'Depth: the shot after takes the one before\'s']);
  assert.ok(!label({ ...joinParams(), meet: 1 }).some((l) => /\b[AB]\b/.test(l)));
});

test('Amplitude\'s weakest / strongest pills spread by its own slope and sit at the value he set at multiplier 1', () => {
  const e = { id: 'a', kind: 'amplitude', t0: 0, t1: 20000, params: { factor: 1.4, strengthFrom: 'thrust', strengthLo: 0.5, strengthHi: 1 } }, p = fxParams(e);
  const H = handlesOf(e, p, { base }), hi = H.find((h) => h.id === 'strengthHi'), lo = H.find((h) => h.id === 'strengthLo'), b = bandIn(base, 0, 20000), half = Math.max(5, (b.hi - b.lo) / 2);
  assert.ok(!H.some((h) => h.id === 'factor'), 'its pill gives way to the two');
  assert.ok(Math.abs(hi.pos - clampPos(b.mid + half * 1.4)) < 0.5, 'the strongest at x1 sits where the size pill would');
  assert.ok(Math.abs(hi.pos - lo.pos) > 3, 'the pills are apart: half the value moves half a band');
  assert.deepEqual([hi.set({ pos: hi.pos }).$drive.d.hi, lo.set({ pos: lo.pos }).$drive.d.lo], [1, 0.5]);
  assert.deepEqual(driveOf(patchFx(e, lo.set({ pos: lo.pos }))).factor, { src: 'thrust', lo: 0.5, hi: 1 }, 'an older follow becomes a drive, the same numbers');
});
const clampPos = (v) => Math.min(100, Math.max(0, v));
