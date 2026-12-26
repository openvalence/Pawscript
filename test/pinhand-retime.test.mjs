// paw-7p1h: pinHand re-inserts hand points at their old times next to the copies a retiming modifier moved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { handScript } from '../src/lib/hand.js';
import { fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
const PEN = ['anal', 'penetration'];
const scenes = [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 60000, PEN)];
const raw = strokes(0, 60000);

test('Nudge + Time offset (dt 150): one turn, not a doubled turn', () => {
  const nudge = { id: 'n', kind: 'nudge', t0: 29000, t1: 31000, params: { at: 30000, dms: 0, dpos: -15 } };
  const ts = { id: 't', kind: 'timeShift', t0: 20000, t1: 40000, params: { dt: 150 } };
  const fx = [nudge, ts];
  const hand = handScript(raw, fx);
  const doc = { axes: { stroke: hand }, scenes, timeline: fromScenes(scenes), fx, finish: { autorange: false } };
  const fin = finalScript(doc);
  const near = fin.filter((p) => p.at >= 29500 && p.at <= 30600);
  console.log('near nudge:', JSON.stringify(near));
  const noNudge = finalScript({ ...doc, axes: { stroke: raw }, fx: [ts] });
  console.log('without nudge:', JSON.stringify(noNudge.filter((p) => p.at >= 29500 && p.at <= 30600)));
  // the nudged turn should appear once
  const nudgedPos = hand.find((p) => p.at === 30000).pos;
  const copies = near.filter((p) => p.pos === nudgedPos);
  assert.equal(copies.length, 1, `nudged turn appears ${copies.length} times: ${JSON.stringify(near)}`);
});

test('Patch (33 ms spaced) + Time offset (dt 150): no sawtooth', () => {
  // dense tracked-like raw: 33 ms spacing sine
  const dense = []; for (let t = 0; t < 60000; t += 33) dense.push({ at: t, pos: Math.round(50 + 40 * Math.sin((2 * Math.PI * t) / 800)) });
  const pts = dense.filter((p) => p.at > 5100 && p.at < 5600).map((p) => ({ at: p.at, pos: Math.min(100, p.pos + 12) }));
  const patch = { id: 'p', kind: 'patch', t0: 5082, t1: 5610, params: { pts, a0: dense.find((p) => p.at === 5082)?.pos, a1: dense.find((p) => p.at === 5610)?.pos } };
  const ts = { id: 't', kind: 'timeShift', t0: 0, t1: 20000, params: { dt: 150 } };
  const fx = [patch, ts];
  const hand = handScript(dense, fx);
  const doc = { axes: { stroke: hand }, scenes, timeline: fromScenes(scenes), fx, finish: { autorange: false } };
  const fin = finalScript(doc);
  const win = fin.filter((p) => p.at >= 5150 && p.at <= 5450);
  console.log('patch window:', win.map((p) => `${p.at}:${p.pos}`).join(' '));
  let minGap = Infinity; for (let i = 1; i < win.length; i++) minGap = Math.min(minGap, win[i].at - win[i - 1].at);
  assert.ok(minGap >= 33, `min spacing ${minGap} ms`);
  // the patch rides the offset like the rest: the hand script shifted by 150, no pinned copy left at the old times
  const want = hand.filter((p) => p.at >= 5000 && p.at <= 5300).map((p) => `${p.at + 150}:${p.pos}`).join(' ');
  assert.equal(win.map((p) => `${p.at}:${p.pos}`).join(' '), want);
});
