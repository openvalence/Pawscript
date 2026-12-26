// paw-fdryc review: the PCHIP feed must command every peak the raw points command. A fake 5 ms timer (with up to 3 ms of
// jitter) drives the scheduler over 250-600 ms strokes at 1x, 1.25x and 1.5x; a peak is commanded when a span command
// targets its position. maxSpeed 0 here: the speed clamp pulls targets in, which is not what this measures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler, toDevice } from '../src/features/playback/scheduler.js';
import { configFor } from '../src/features/playback/config.js';
import { getProfile } from '../src/lib/analyze/profiles.js';
import { playScript } from '../src/lib/analyze/device-model.js';

const rng = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const R = rng(7), script = [];
for (let t = 0, i = 0; t < 180000; i++) { script.push({ at: Math.round(t), pos: i % 2 ? 60 + R() * 35 : 5 + R() * 35 }); t += 250 + R() * 350; }
const peaks = script.slice(1, -1).filter((_, k) => (script[k + 1].pos - script[k].pos) * (script[k + 2].pos - script[k + 1].pos) < 0);
const settings = { get: (k, d) => d };

function commanded(sc, profile, rate) {
  const c = { ...configFor(settings, profile, null), maxSpeed: 0 }, sent = [], J = rng(11);
  const s = createScheduler({ send: (m) => { if (m.why === 'span') sent.push(m.pos); } });
  s.configure(c);
  for (let now = 0; now * rate < script.at(-1).at + 1000; now += 5 + J() * 3) s.tick(now, { script: sc, playing: true, rate, mediaMs: now * rate });
  const got = new Set(sent.map((p) => Math.round(p * 1e6)));
  return peaks.filter((p) => got.has(Math.round(toDevice(p.pos, c) * 1e6))).length;
}

test('PCHIP feed: peaks commanded at the raw-point level for every stroker at 1x, 1.25x, 1.5x', () => {
  const rows = [];
  for (const id of ['handy', 'generic', 'keon', 'osr2']) {
    const p = getProfile(id);
    for (const rate of [1, 1.25, 1.5]) {
      const raw = commanded(script, p, rate), fed = commanded(playScript(script, p, 0, rate), p, rate);
      rows.push(`${id.padEnd(8)} ${rate}x  raw ${raw}/${peaks.length}  pchip ${fed}/${peaks.length}`);
      assert.ok(fed >= raw - 2, `${id} at ${rate}x: pchip ${fed} vs raw ${raw} of ${peaks.length}`);
    }
  }
  console.log(rows.join('\n'));
});

test('the scheduler alone keeps the knots: steps cut for 1x, played at 1.5x (the gate holds most of them back)', () => {
  for (const id of ['handy', 'osr2']) {
    const p = getProfile(id), raw = commanded(script, p, 1.5), fed = commanded(playScript(script, p, 0, 1), p, 1.5);
    assert.ok(fed >= raw - 2, `${id}: ${fed} vs raw ${raw} of ${peaks.length}`);
  }
});
