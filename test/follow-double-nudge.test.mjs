// paw-7p1h: the Track tab's live follow (follow.svelte.js withLive -> follow.js followIn) spliced the running trace into scriptOf's
// result: finalScript applied every Nudge again on that copy. A copy marked handed fixed that outside the trace but then a Nudge
// inside the trace played not at all. The trace goes into the points under the hand modifiers now, which play over it once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { handScript } from '../src/lib/hand.js';
import { followBase, followIn } from '../src/lib/follow.js';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const TL = { shots: [], marks: [], dur: 30000 };
const docOf = (stroke, fx) => ({ axes: { stroke }, timeline: TL, fx, finish: { autorange: false } });
const appOf = (raw, fx) => ({ doc: { axes: { stroke: raw }, fx, activeAxis: 'stroke' } });   // no tracking store: rawScriptOf = doc.axes
const span = (live) => [{ t0: live[0].at, t1: live[live.length - 1].at, script: live, kind: 'live', name: 'live' }];
const at = (s, t) => s.find((p) => p.at === t)?.pos;

test('a nudged turn away from the live trace plays as in the final', () => {
  const raw = strokes(0, 30000);
  const fx = [{ id: 'n', kind: 'nudge', t0: 9000, t1: 11000, params: { at: 10000, dms: 0, dpos: -8 } }];
  const fin = finalScript(docOf(handScript(raw, fx), fx));   // finalOf: over scriptOf
  const live = []; for (let t = 20000; t <= 22000; t += 33) live.push({ at: t, pos: Math.round(50 + 30 * Math.sin(t / 150)) });
  const r = followIn(appOf(raw, fx), 'stroke', span(live));
  assert.ok(r.spans.length, 'precondition: the live span is in');
  const withLive = finalScript(docOf(r.script, fx));
  console.log('raw', at(raw, 10000), '| final', at(fin, 10000), '| final with live trace', at(withLive, 10000));
  assert.equal(at(withLive, 10000), at(fin, 10000), `nudged turn reads ${at(withLive, 10000)} in the live follow vs ${at(fin, 10000)} in the final`);
});

test('a Nudge inside the live trace plays on it once, as after Accept', () => {
  const raw = strokes(0, 30000);
  // the review's repro: a trace every 50 ms over 20-22 s, 25 <-> 75 with a turn every 400 ms; the bottom at 20800 nudged down 15
  const tri = (t) => { const u = (t % 400) / 400; return Math.round(Math.floor(t / 400) % 2 ? 75 - 50 * u : 25 + 50 * u); };
  const tr = []; for (let t = 20000; t <= 22000; t += 50) tr.push({ at: t, pos: tri(t) });
  const fx = [{ id: 'n', kind: 'nudge', t0: 20500, t1: 21500, params: { at: 20800, dms: 0, dpos: -15 } }];
  const accepted = finalScript(docOf(handScript(followBase(raw, span(tr)).script, fx), fx));   // Accept writes the trace into raw
  const r = followIn(appOf(raw, fx), 'stroke', span(tr));
  const withLive = finalScript(docOf(r.script, fx));
  console.log('trace', at(tr, 20800), '| after Accept', at(accepted, 20800), '| live follow', at(withLive, 20800));
  assert.equal(at(accepted, 20800), 10, 'precondition: Accept + play nudges the trace turn 25 -> 10');
  assert.equal(at(withLive, 20800), at(accepted, 20800), `the nudged turn reads ${at(withLive, 20800)} in the live follow vs ${at(accepted, 20800)} after Accept`);
  assert.equal(at(withLive, 10000), at(finalScript(docOf(handScript(raw, fx), fx)), 10000), 'elsewhere as the final');
});
