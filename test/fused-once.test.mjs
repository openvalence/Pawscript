// paw-kdh5j: the picker draws what every source would play, so the shot is composed once per row; the fused channel is the same
// for all of them and is built once (lib/runs-channel.js fusedOnce). What comes out is what a fresh run composes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelPatch } from '../src/lib/runs-channel.js';
import { CASES } from './fusion-synth.mjs';

const make = () => { const { run } = CASES.find((c) => c.id === 'handjob').make(); return { points0: { at: [0, 100], pos: [0, 100] }, range: { start: run.scenes?.[0]?.start_ms ?? 0, end: 20000 }, ...run }; };
const compose = (run, d) => channelPatch(run, 'fused', {}, [], { aspect: 16 / 9, derives: [{ smart: true, match: true, ...d }] });
const play = (p) => [Array.from(p.points0.at), Array.from(p.points0.pos), Array.from(p.channels.fused.v)];

test('the fused channel is built once for all the sources, and every source plays what it plays on a fresh run', () => {
  const run = make(), part = Object.keys(run.channels).find((k) => /^sem_.*_proj$/.test(k)) || Object.keys(run.channels).find((k) => /_y$/.test(k));
  const first = compose(run, {}), a = compose(run, { source: 'fused' }), b = compose(run, { source: part, strokes: { undrift: false } });
  assert.equal(a.channels.fused, first.channels.fused);
  assert.equal(b.channels.fused, first.channels.fused);
  assert.deepEqual(play(a), play(compose(make(), { source: 'fused' })));
  assert.deepEqual(play(b), play(compose(make(), { source: part, strokes: { undrift: false } })));
  assert.notDeepEqual(play(a)[1], play(b)[1], 'the two sources do play differently');
});

test('what fusion reads builds it again: the shot\'s fusion settings, its acts, the shaft marks, a channel, the scenes', () => {
  const run = make(), f = compose(run, {}).channels.fused, other = (r, d = {}) => assert.notEqual(compose(r, d).channels.fused, f, JSON.stringify(d));
  other(run, { fuse: { pad: { x: 0.8, y: 0.2 } } });
  other(run, { acts: ['oral'] });
  other(run, { shaft: { hilt: 5000 } });
  const k = Object.keys(run.channels)[1];
  other({ ...run, channels: { ...run.channels, [k]: { ...run.channels[k] } } });
  other({ ...run, scenes: [...(run.scenes || [{ start_ms: 0, end_ms: 20000, sign: 1 }])] });
});
