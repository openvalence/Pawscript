// paw-r0vv9, Bumping (lib/fx.js bumpFx): owner 2026-12-16 "bumping should use jiggle and speed etc to simulate bumping against
// the knot". On each thrust in the span, at the base's deep turns: a fast arrival, a stop short of the bottom, a rebound and a
// decaying jiggle, then the base's own pull-out. Tops and everything outside the span stay; the device's cap holds; a Bumping
// mark owns its effect, an old project's too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, baseTurns, fxParams, FX_KINDS } from '../src/lib/fx.js';
import { posAt } from '../src/lib/core/script.js';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { curveModel } from '../src/features/timeline/fx-edit.js';
import { snapTo } from '../src/ui/kit/curve.js';
import { appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';
import { mod, moment } from './timeline-fixtures.mjs';
import { envelope, rangePass } from '../src/lib/autorange-env.js';
import { railLayout } from '../src/features/timeline/action-rail.js';
import { toggleMute } from '../src/features/timeline/fx-edit.js';

/** Tracked-looking strokes: 90 -> 10 -> 90 every `per` ms (a cosine, sampled every 20 ms; bottoms at per/2 + k per). */
const strokes = (per, end = 10000) => { const out = []; for (let t = 0; t <= end; t += 20) out.push({ at: t, pos: Math.round(50 + 40 * Math.cos((2 * Math.PI * t) / per)) }); return out; };
const T0 = 2000, T1 = 7000;
const bump = (base, params = {}, ctx = {}) => applyFx(base, [{ id: 'b', kind: 'bumping', t0: T0, t1: T1, params }], ctx);
const speed = (s, i) => (1000 * Math.abs(s[i].pos - s[i - 1].pos)) / (s[i].at - s[i - 1].at);
/** The bumps of out over base: per deep turn inside the span, {b (the turn), hit (the stop: the first point on the floor),
 *  floor (the lowest point near the turn), peaks (the bounces above the floor before the pull-out)}. */
function bumpsOf(base, out, per) {
  return baseTurns(base, T0, T1).filter((x) => x.kind === 'bottom' && x.at - per / 2 >= T0 && x.at + per / 2 <= T1).map((b) => {
    const near = out.filter((q) => q.at > b.at - per / 4 && q.at < b.at + per / 4), floor = Math.min(...near.map((q) => q.pos));
    const k = out.findIndex((q) => q.at > b.at - per / 4 && q.pos === floor), peaks = [];
    for (let i = k + 1; i < out.length - 1 && out[i].pos < floor + 15; i++) if (out[i].pos > out[i - 1].pos && out[i].pos > out[i + 1].pos) peaks.push(out[i].pos - floor);
    return { b, hit: out[k], i: k, floor, peaks };
  });
}

test('each deep turn in the span: a hard arrival, a stop short of the bottom, a rebound and decaying bounces', () => {
  for (const per of [1000, 667]) {
    const base = strokes(per), out = bump(base), B = bumpsOf(base, out, per);
    assert.ok(B.length >= 3, `${per}: bumps found`);
    for (const { b, hit, i, floor, peaks } of B) {
      assert.equal(floor, b.pos + 8, `${per} @${b.at}: stops 8 short of its bottom ${b.pos}, never deeper`);
      // harder than the base's ease: the last step onto the stop is faster than the base moves there
      const into = speed(out, i), was = Math.abs(posAt(base, hit.at) - posAt(base, hit.at - 20)) * 50;
      assert.ok(into > 1.3 * was, `${per} @${b.at}: arrives at ${Math.round(into)} pos/s, the base ${Math.round(was)}`);
      assert.ok(hit.at < b.at, `${per} @${b.at}: the knot meets the hole before the bottom (${hit.at})`);
      // the rebound (6) and the jiggle after it, each smaller: all three at 1/s, two at 1.5/s (time for the pull-out at the cap)
      assert.ok(peaks.length >= (per === 1000 ? 3 : 2), `${per} @${b.at}: bounces ${peaks}`);
      assert.ok(Math.abs(peaks[0] - 6) <= 1, `${per} @${b.at}: rebound ${peaks[0]}`);
      for (let k = 1; k < peaks.length; k++) assert.ok(peaks[k] < peaks[k - 1], `${per} @${b.at}: decaying ${peaks}`);
    }
  }
});

test('the tops and everything outside the span are untouched; inside, nothing is ever deeper than the stop', () => {
  const base = strokes(1000), out = bump(base);
  assert.deepEqual(out.filter((q) => q.at < T0 || q.at > T1), base.filter((q) => q.at < T0 || q.at > T1));
  for (const q of out.filter((x) => x.at < T0 || x.at > T1)) assert.ok(base.includes(q), `${q.at}: the base's own point`);
  for (const top of baseTurns(base, T0, T1).filter((x) => x.kind === 'top')) assert.deepEqual(out.find((q) => q.at === top.at), { at: top.at, pos: top.pos }, `top at ${top.at}`);
  for (const b of baseTurns(base, T0, T1).filter((x) => x.kind === 'bottom')) assert.ok(Math.min(...out.filter((q) => Math.abs(q.at - b.at) < 250).map((q) => q.pos)) >= b.pos + 8);
  // the strength envelope: none = the strokes as they are; half = half the stop
  for (const q of bump(base, { envPeak: 0 })) assert.ok(Math.abs(q.pos - posAt(base, q.at)) <= 1, `strength 0 @${q.at}: on the strokes`);
  const half = bumpsOf(base, bump(base, { envPeak: 0.5 }), 1000);
  for (const { b, floor } of half) assert.ok(Math.abs(floor - (b.pos + 4)) <= 1, `half strength @${b.at}: ${floor}`);
});

test('the device limits hold: every step inside the span under the cap, points minGap apart, the hit on a frame', () => {
  const base = strokes(1000);
  for (const cap of [450, 300]) {
    const out = bump(base, {}, { maxSpeed: cap, minGapMs: 25 }), inside = out.filter((q) => q.at >= T0 && q.at <= T1);
    for (let i = 1; i < inside.length; i++) {
      assert.ok(speed(inside, i) <= cap + 50, `${cap}: ${inside[i - 1].at} -> ${inside[i].at} at ${Math.round(speed(inside, i))} pos/s`);   // + rounding of 1 pos over 20 ms
      assert.ok(inside[i].at - inside[i - 1].at >= 20, `${cap}: ${inside[i].at} spaced`);
    }
    assert.ok(bumpsOf(base, out, 1000).every((x) => x.peaks.length >= 1), `${cap}: still bumps`);
  }
  // a bounce the device can't do in its spacing is made smaller: 30 pos each way in 40 ms at 300 pos/s is 12 at most
  const big = bumpsOf(base, bump(base, { bounce: 30 }, { maxSpeed: 300 }), 1000);
  for (const { peaks } of big) assert.ok(peaks[0] <= 13, `rebound ${peaks[0]} held to what 40 ms allows`);
  // with the player's clock the knot meets the hole on a frame start
  const grid = 1000 / 30, on = bumpsOf(base, bump(base, {}, { grid }), 1000);
  for (const { hit } of on) assert.ok(Math.abs(hit.at - Math.round(Math.floor(hit.at / grid + 1e-6) * grid)) <= 1, `hit ${hit.at} on a frame`);
});

test('a Bumping mark owns its bump; an old project\'s Bumping gets one on load, a saved one is kept', () => {
  const m = mod('bumping', 2000, 6000), e = ownedFxFor(m, () => 'x');
  assert.deepEqual([e.kind, e.on, e.t0, e.t1], ['bumping', m.id, 2000, 6000]);
  assert.ok(FX_KINDS.bumping.event && FX_KINDS.bumping.tip.length <= 60);
  const file = (modifiers) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 12000, fps: 30 }, axes: { stroke: [] }, chapters: [],
    marks: { v: 1, list: [{ id: 'bp', kind: 'mod', tag: 'bumping', t0: 2000, t1: 6000, mode: 'blend' }] }, modifiers });
  const old = appDocFrom(parse(file([])), { path: 'C:/x/clip.pawproj' });
  // bug hunt: it came unmuted, so an old project played differently on open and nothing said so
  assert.deepEqual(old.fx.map((x) => [x.kind, x.on, x.t0, x.t1, x.muted]), [['bumping', 'bp', 2000, 6000, true]], 'muted: it plays as saved');
  assert.match(old.project.converted, /A Bumping mark has a bump now, muted so the project plays as saved \(double-click the mark to unmute it\)\./);
  const base = strokes(1000);
  assert.equal(applyFx(base, old.fx), base, 'muted: the strokes as they were');
  assert.notDeepEqual(applyFx(base, toggleMute(old.fx, old.fx[0].id)), base, 'unmuted: it bumps');
  const saved = appDocFrom(parse(file([{ id: 'mine', kind: 'bumping', t0: 2000, t1: 6000, params: { short: 12 }, on: 'bp' }])), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual(saved.fx.map((x) => [x.id, x.on, x.params.short, x.muted]), [['mine', 'bp', 12, undefined]], 'his own kept, no second');
  assert.equal(saved.project.converted, undefined, 'nothing added: no note');
});

test('its editor is a curve: every handle reads back its own value', () => {
  const p = fxParams({ kind: 'bumping', params: {} }), m = curveModel('bumping', p);
  assert.ok(m.lines.length && m.handles.length === 6);
  for (const h of m.handles) assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
  for (const h of m.handles) assert.ok(h.label.length <= 60, h.label);
});

test('a held top keeps its hold: the arrival leaves where the hold ends, also when the span starts inside it', () => {
  // 90 held 3000..3400, then down to 10 at 3900 (the reviewer's case): the descent starts at 3400, not 3000
  const base = [{ at: 2000, pos: 10 }, { at: 3000, pos: 90 }, { at: 3200, pos: 90 }, { at: 3400, pos: 90 }, { at: 3600, pos: 70 }, { at: 3800, pos: 30 }, { at: 3900, pos: 10 }, { at: 4400, pos: 90 }, { at: 4900, pos: 10 }, { at: 5400, pos: 90 }];
  for (const t0 of [1500, 3100]) {
    const out = applyFx(base, [{ id: 'b', kind: 'bumping', t0, t1: 4800, params: {} }], {});
    for (const at of [3000, 3200, 3400]) assert.deepEqual(out.find((q) => q.at === at), { at, pos: 90 }, `t0 ${t0}: the hold at ${at}`);
    assert.ok(!out.some((q) => q.at > 3000 && q.at < 3400 && q.pos !== 90), `t0 ${t0}: nothing redrawn inside the hold`);
    const i = out.findIndex((q) => q.pos === 18 && q.at > 3400);
    assert.ok(i > 0 && speed(out, i) > 200, `t0 ${t0}: arrives at ${Math.round(speed(out, i))} pos/s (the base: 200), the 1.6x over the 500 ms down-stroke`);
  }
});

test('the arrival curve\'s own fastest stays under the cap', async () => {
  const { arriveSlope, moveCurve } = await import('../src/lib/fx.js');
  for (const r of [1, 1.2, 4 / 3, 1.38, 1.45, 1.5, 1.8, 2.5]) {
    const m = clamp1(arriveSlope(r));
    let peak = 0;
    for (let k = 1; k <= 1000; k++) peak = Math.max(peak, (moveCurve(k / 1000, 1, 1 - m) - moveCurve((k - 1) / 1000, 1, 1 - m)) * 1000);
    assert.ok(peak <= Math.max(r, 4 / 3) + 1e-3, `cap ${r}x the average: slope ${m.toFixed(3)} peaks at ${peak.toFixed(3)}`);
  }
});
const clamp1 = (m) => Math.min(2, Math.max(1, m));

test('its curve at other settings: every handle inside the box and reading back its own value', () => {
  for (const params of [{ short: 40, bounce: 30 }, { short: 25, hit: 2 }, { spacing: 90, count: 3 }, { spacing: 200, count: 6, decay: 0.3 }, { short: 0, bounce: 0, count: 1, hit: 1 }]) {
    const p = fxParams({ kind: 'bumping', params }), m = curveModel('bumping', p);
    for (const h of m.handles) {
      assert.ok(h.x >= 0 && h.x <= 300 && h.y >= 0 && h.y <= 140, `${JSON.stringify(params)} ${h.key} at ${h.x}, ${h.y}`);
      assert.ok(Math.abs(snapTo(h.toValue(h.x, h.y), h) - h.value) <= (h.step || 1) + 1e-9, `${JSON.stringify(params)} ${h.key}: ${h.toValue(h.x, h.y)} vs ${h.value}`);
    }
  }
});

test('an old project opens with the same effect id every time (history compares checkpoints by id); its Orgasm too', () => {
  const text = JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 12000, fps: 30 }, axes: { stroke: [] }, chapters: [],
    marks: { v: 1, list: [{ id: 'bp', kind: 'mod', tag: 'bumping', t0: 2000, t1: 6000, mode: 'blend' }, { id: 'og', kind: 'mod', tag: 'orgasm', t0: 8000, t1: 10000, mode: 'blend' }] }, modifiers: [] });
  const ids = () => appDocFrom(parse(text), { path: 'C:/x/clip.pawproj' }).fx.map((e) => [e.kind, e.id, e.on]);
  assert.deepEqual(ids(), ids());
  assert.deepEqual(ids(), [['bumping', 'fx-bp', 'bp'], ['orgasm', 'fx-og', 'og']]);
});

test('the curve opens from a mark that shapes the strokes (double-click, Shape…), never from a base or a secondary', async () => {
  const { shapeOf } = await import('../src/features/timeline/owned-fx.js');
  const fx = [{ id: 'e1', kind: 'bumping', t0: 2000, t1: 6000, on: 'bp' }, { id: 'e2', kind: 'knotting', t0: 7000, t1: 9000, on: 'tie1' }, { id: 'e3', kind: 'shape', t0: 0, t1: 1000 }];
  assert.equal(shapeOf(fx, { id: 'bp', kind: 'mod', tag: 'bumping' })?.id, 'e1');
  assert.equal(shapeOf(fx, { id: 'tie1', kind: 'moment', tag: 'tie' })?.id, 'e2');
  assert.equal(shapeOf(fx, { id: 'w', kind: 'mod', tag: 'wiggle' }), null, 'no effect owned by it in the list: no Shape…');
  assert.equal(shapeOf(fx, { id: 'bp', kind: 'second', tag: 'x' }), null, 'a secondary: nothing');
  assert.equal(shapeOf(fx, { id: 'bp', kind: 'base', tag: 'x' }), null, 'a base: its act picker instead');
  assert.equal(shapeOf(fx, null), null);
  // the lane wires both through it, the eye through muteFx (not the selection-guarded command)
  const { readFileSync } = await import('node:fs');
  const lane = readFileSync(new URL('../src/features/timeline/ActionsLane.svelte', import.meta.url), 'utf8'), ed = readFileSync(new URL('../src/features/timeline/FxEditor.svelte', import.meta.url), 'utf8');
  assert.equal((lane.match(/shapeOf\(app\.doc\.fx, m\)/g) || []).length, 2, 'double-click and the menu');
  assert.ok(ed.includes('muteFx(app, id)') && !ed.includes("'timeline.fx.mute'"));
});

test('an added effect whose mark-based id is taken gets -2', () => {
  const text = JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 12000, fps: 30 }, axes: { stroke: [] }, chapters: [],
    marks: { v: 1, list: [{ id: 'bp', kind: 'mod', tag: 'bumping', t0: 2000, t1: 6000, mode: 'blend' }] }, modifiers: [{ id: 'fx-bp', kind: 'shape', t0: 0, t1: 1000, params: {} }] });
  const d = appDocFrom(parse(text), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual(d.fx.map((e) => [e.kind, e.id, e.on ?? null]), [['shape', 'fx-bp', 'mk-fx-bp'], ['bumping', 'fx-bp-2', 'bp']]);
});

// bug hunt: at short 0 the stop level is the bottom, nothing rose past it, and every other knob stopped doing anything
test('short 0: the knot goes all the way down and still rebounds; short 1 and 8 are as before', () => {
  const base = strokes(1000), B = bumpsOf(base, bump(base, { short: 0 }), 1000);
  assert.ok(B.length >= 3, 'bumps found');
  for (const { b, floor, peaks } of B) {
    assert.equal(floor, b.pos, `@${b.at}: down to the bottom`);
    assert.ok(peaks.length >= 2 && Math.abs(peaks[0] - 6) <= 1, `@${b.at}: rebounds ${peaks}`);
  }
  assert.notDeepEqual(bump(base, { short: 0, bounce: 12 }), bump(base, { short: 0 }), 'the rebound knob does something');
});

// review: the inclusive crossing was for short 0 only; at 1 and up a base held exactly at the stop played differently from master
test('short 1 and up are as on master, also where the base holds exactly at the stop', () => {
  const held = []; for (let k = 0; k < 8; k++) { const t = k * 1000; held.push({ at: t, pos: 90 }, { at: t + 400, pos: 10 }, { at: t + 460, pos: 18 }, { at: t + 520, pos: 18 }, { at: t + 580, pos: 18 }); }
  const cos = []; for (let t = 0; t <= 10000; t += 20) cos.push({ at: t, pos: Math.round(50 + 35 * Math.cos((2 * Math.PI * t) / 1300)) });
  const print = (base, short) => { const r = applyFx(base, [{ id: 'b', kind: 'bumping', t0: 1000, t1: 7000, params: { short } }]); return [r.length, r.reduce((x, p) => x + p.at * 7 + p.pos * 13, 0)]; };
  // computed with master (5e00bf82) lib/fx.js
  assert.deepEqual([1, 8, 16].map((s) => print(held, s)), [[100, 2798820], [94, 2608494], [88, 2420502]]);
  assert.deepEqual([1, 8, 16].map((s) => print(cos, s)), [[301, 12264791], [393, 15061051], [381, 14701831]]);
});

// bug hunt: a Bumping's span split Autorange's depth pieces, and each piece was re-normalized: strokes outside it moved, muted or not
test('a Bumping never changes Autorange: the depth pieces and the strokes are the same with it, muted or not', () => {
  const base = []; for (let t = 0; t <= 10000; t += 20) { const a = t < 5000 ? 10 : 40; base.push({ at: t, pos: Math.round(50 + a * Math.cos((2 * Math.PI * t) / 1000)) }); }
  const row = { i: 0, t0: 0, t1: 10000, source: 'tracked', stats: { turns: 20 }, rule: 'r', trust: 0, pieces: [{ t0: 0, t1: 10000, lo: 5, hi: 95, lo1: 5, hi1: 95 }] };
  const T = (fx) => ({ shots: [{ start_ms: 0, end_ms: 10000 }], marks: [{ id: 'a', kind: 'base', tag: 'act', t0: 0 }], fx });
  const look = (fx) => ({ pieces: envelope([row], base, { T: T(fx) }).pieces.map((p) => [p.t0, p.t1]), out: rangePass(base, [row], { T: T(fx) }) });
  const none = look([]);
  for (const muted of [true, false]) assert.deepEqual(look([{ id: 'b', kind: 'bumping', t0: 4000, t1: 6000, on: 'bp', params: {}, ...(muted && { muted }) }]), none, muted ? 'muted' : 'live');
});

// bug hunt: the eye on a mark's curve mutes its own effect, and nothing on the Actions row showed it
test('a mark whose own effect is muted is marked muted on the Actions row', () => {
  const m = mod('bumping', 2000, 6000), tie = moment('tie', 8000), fx = [{ ...ownedFxFor(m, () => 'b'), muted: true }, ownedFxFor(tie, () => 'k')];
  const items = (f) => railLayout({ marks: [m, tie], fx: f, dur: 12000 }, { view: { start: 0, span: 12000 }, w: 1200 }).items;
  assert.deepEqual(items(fx).filter((i) => i.muted).map((i) => i.id), [m.id]);
  assert.deepEqual(items(toggleMute(fx, 'k')).filter((i) => i.muted).map((i) => i.id).sort(), [m.id, tie.id].sort());
  assert.deepEqual(items(toggleMute(fx, 'b')).filter((i) => i.muted), [], 'unmuted: as any mark');
  // a new Orgasm's effect plays (2026-12-18); the mark is never gray, muted or not (Autorange's band, the ending)
  const og = mod('orgasm', 7000, 9000), ogFx = { ...ownedFxFor(og, () => 'o'), muted: true };
  assert.equal(ownedFxFor(og, () => 'o').muted, undefined);
  assert.equal(railLayout({ marks: [og], fx: [ogFx], dur: 12000 }, { view: { start: 0, span: 12000 }, w: 1200 }).items.find((i) => i.id === og.id).muted, undefined);
});

// paw-txcdg: Flick = Bumping off the tops (bumpFx side 'top'); Slap = one rebound before each deep turn, the push going home on
// the turn itself (bumpFx home). Library effects, not events; the device's cap fits them or leaves the stroke alone.
test('Flick: after each top a rebound of 20 and one of 10, ~55 ms each way, never past the top; the bottoms stay', async () => {
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  // a licking stroke: up, a hold at the top, a slow way down (as the owner scripts it)
  const base = [];
  for (let t = 0; t <= 10000; t += 1500) base.push({ at: t, pos: 70 }, { at: t + 250, pos: 100 }, { at: t + 750, pos: 100 });
  const e = { id: 'f', kind: 'flick', t0: 2000, t1: 8000 }, out = applyFx(base, [e], {});
  assert.equal(FX_KINDS.flick.event, undefined, 'a library effect, not an event');
  for (const t of [3000, 4500, 6000]) {
    const w = out.filter((q) => q.at >= t + 250 && q.at <= t + 750);
    assert.deepEqual(w.map((q) => q.pos), [100, 80, 100, 90, 100, 100], `@${t}: 100 80 100 90 100, then the hold`);
    assert.deepEqual(w.slice(1, 5).map((q, i) => q.at - w[i].at), [55, 55, 55, 55]);
  }
  assert.ok(out.every((q) => q.pos <= 100));
  for (const b of base.filter((q) => q.pos === 70)) assert.ok(out.includes(b), `bottom ${b.at} as it was`);
  const bu = applyFx(base, [{ ...e, kind: 'bumping' }], {});
  for (const b of base.filter((q) => q.pos === 100)) assert.ok(bu.includes(b), `Bumping on the same strokes leaves the top ${b.at}`);
  const h = handlesOf(e, fxParams(e), { base }), sh = h.find((q) => q.id === 'short');
  assert.equal(h.find((q) => q.id === 'bounce').pos, 80, 'the rebound pill hangs under the first top');
  assert.deepEqual(sh.set({ t: sh.t, pos: 95 }), { short: 5 }, 'down from the top: stops 5 short of it');
});

test('Slap: one rebound before each deep turn, the turn itself kept; too fast for the device: the stroke stays as it is', async () => {
  const { handlesOf } = await import('../src/lib/fx-handles.js');
  const e = { id: 's', kind: 'slap', t0: T0, t1: T1 }, base = strokes(1000), out = applyFx(base, [e], {});
  assert.equal(FX_KINDS.slap.event, undefined);
  for (const b of baseTurns(base, T0 + 500, T1 - 500).filter((x) => x.kind === 'bottom')) {
    assert.ok(out.some((q) => q.at === b.at && q.pos === b.pos), `deep turn ${b.at} kept`);
    const hit = out.find((q) => q.at === b.at - 120), up = out.find((q) => q.at === b.at - 60);
    assert.equal(hit?.pos, b.pos + 10, `${b.at}: the hips meet 10 above it, 120 ms before`);
    assert.equal(up?.pos - hit.pos, 17, 'a rebound, held so the way home fits the cap (450 x 60 ms - 10)');
  }
  for (let i = 1; i < out.length; i++) assert.ok((1000 * Math.abs(out[i].pos - out[i - 1].pos)) / (out[i].at - out[i - 1].at) <= 450 + 1e-9, `step ${out[i].at} under the cap`);
  const fast = strokes(400), slow = { maxSpeed: 250, minGapMs: 80 };
  assert.deepEqual(applyFx(fast, [e], slow), applyFx(fast, [], slow), 'a stroke the device cannot slap: left as it is, no buzz');
  const sp = handlesOf(e, fxParams(e), { base }).find((q) => q.id === 'spacing');
  assert.ok(sp.t < baseTurns(base, T0, T1).find((x) => x.kind === 'bottom').at, 'its spacing pill sits before the turn');
  assert.deepEqual(sp.set({ t: sp.t - 40 }), { spacing: 80 });
});

// paw-txcdg review round: what a device or a dragged pill can leave of Flick and Slap
const GENERIC = { maxSpeed: 250, minGapMs: 80 };
test('Slap: a last rebound under 1 (a big stop short, no bounce, a slow device): the stroke stays as it was', () => {
  const base = strokes(1000), slap = (params) => applyFx(base, [{ id: 's', kind: 'slap', t0: T0, t1: T1, params }], GENERIC);
  assert.notDeepEqual(slap({}), applyFx(base, [], GENERIC), 'it slaps on generic as it is');
  assert.deepEqual(slap({ short: 25 }), applyFx(base, [], GENERIC), 'stops 25 short: no room to rebound on 250 pos/s, left as is (no crawl home)');
  assert.deepEqual(slap({ bounce: 0 }), applyFx(base, [], GENERIC), 'no bounce: left as is');
});

test('Slap has no Arrives at: an old project\'s stored one opens, plays the same points and is still its look', async () => {
  const { lookState } = await import('../src/lib/fx-looks.js');
  const base = strokes(1000), e = (params) => ({ id: 's', kind: 'slap', t0: T0, t1: T1, params }), out = applyFx(base, [e({})], {});
  assert.ok(!FX_KINDS.slap.schema.some((s) => s.key === 'hit'));
  for (const hit of [1, 1.6, 2]) {
    assert.deepEqual(applyFx(base, [e({ hit })], {}), out, `hit ${hit}`);
    const s = lookState(e({ hit }));
    assert.deepEqual([s.look?.id, s.changed], ['slap/hips', false]);
  }
  assert.ok(FX_KINDS.flick.schema.some((s) => s.key === 'hit') && FX_KINDS.bumping.schema.some((s) => s.key === 'hit'), 'the other two keep it');
});

test('Slap: the script\'s last deep turn slaps too', () => {
  const base = strokes(1000, 4500), out = applyFx(base, [{ id: 's', kind: 'slap', t0: 3000, t1: 4500 }], {});
  assert.equal(out.at(-1), base.at(-1), 'the end kept');
  assert.equal(out.find((q) => q.at === 4360)?.pos, 20, 'the hips meet 10 above the end (its hold from 4480), 120 ms before it');
});

test('Flick: no rebound fits (generic, fast strokes): the up-stroke is not re-eased', () => {
  const base = []; for (let t = 0; t <= 8000; t += 400) base.push({ at: t, pos: (t / 400) % 2 ? 90 : 10 });
  assert.deepEqual(applyFx(base, [{ id: 'f', kind: 'flick', t0: 1000, t1: 7000 }], GENERIC), applyFx(base, [], GENERIC));
});

test('Flick on a frame grid: a top off the grid stays where it was', () => {
  const base = []; for (let t = 0; t <= 9000; t += 1500) base.push({ at: t + 10, pos: 60 }, { at: t + 260, pos: 95 }, { at: t + 760, pos: 95 });
  const out = applyFx(base, [{ id: 'f', kind: 'flick', t0: 2000, t1: 8000 }], { grid: 1000 / 30 });
  for (const q of base.filter((x) => x.pos === 95 && x.at > 2000 && x.at < 8000)) assert.ok(out.some((o) => o.at === q.at && o.pos === 95), `top ${q.at} kept`);
  assert.ok(out.length > base.length, 'it flicks');
});

test('an old project\'s Wiggle mark gets its wriggle on load, muted, and says so', () => {
  const file = JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 12000, fps: 30 }, axes: { stroke: [] }, chapters: [],
    marks: { v: 1, list: [{ id: 'wg', kind: 'mod', tag: 'wiggle', t0: 2000, t1: 6000, mode: 'blend' }] }, modifiers: [] });
  const old = appDocFrom(parse(file), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual(old.fx.map((x) => [x.kind, x.on, x.t0, x.t1, x.muted]), [['wriggle', 'wg', 2000, 6000, true]]);
  assert.match(old.project.converted, /A Wriggle mark has a wriggle now, muted so the project plays as saved/);
});
