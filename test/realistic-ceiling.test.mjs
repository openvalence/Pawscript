// The editor's script is held to a realistic ceiling, never to a device (owner Dec 18: "the script is for a realistic
// ceiling, not for a device, the player handles that"). lib/finish.js CEILING: what plays in the editor, draws and
// exports; the device profile only shapes what goes to the device (packages/device/config.js configFor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript, fxCtxOf, CEILING } from '../src/lib/finish.js';
import { getProfile } from '../src/lib/analyze/profiles.js';
import { configFor } from '../packages/device/config.js';
import { posAt } from '../src/lib/core/script.js';

const speeds = (s, a, b) => s.slice(1).flatMap((q, i) => (q.at > a && s[i].at >= a && q.at <= b ? [(Math.abs(q.pos - s[i].pos) * 1000) / (q.at - s[i].at)] : []));
const doc = (stroke, fx) => ({ axes: { stroke }, fx, timeline: { shots: [], marks: [], detail: { spans: [] }, dur: 0 }, finish: null });
const pull = { id: 'p', kind: 'pullout', t0: 500, t1: 2200, params: {}, follow: true };
const GENERIC = getProfile('generic');   // 250 u/s, 80 ms

test('fxCtxOf: the ceiling whatever the device profile', () => {
  for (const p of [GENERIC, getProfile('handy'), getProfile('nucleus-capstan'), null]) {
    const c = fxCtxOf({ profile: p, maxSpeed: 400 });
    assert.deepEqual([c.maxSpeed, c.minGapMs], [CEILING.maxSpeed, CEILING.minGapMs], p?.id ?? 'no profile');
  }
  assert.ok(CEILING.maxSpeed > 360 && CEILING.maxSpeed < 1200, 'faster than the stroker profiles, a body still');
});

test('a staged pull-out faster than the device keeps its stages and its hold (his rabur3su: 0 -> 48, held, -> 100)', () => {
  // 0 -> 48 in 120 ms (400 u/s: over the generic 250), held 430 ms, -> 100 in 200 ms
  const base = [{ at: 0, pos: 0 }, { at: 1000, pos: 0 }, { at: 1120, pos: 48 }, { at: 1550, pos: 48 }, { at: 1750, pos: 100 }, { at: 3000, pos: 100 }];
  const out = finalScript(doc(base, [pull]), 'stroke', { profile: GENERIC });
  for (let t = 1130; t <= 1540; t += 10) assert.ok(Math.abs(posAt(out, t) - 48) <= 1, `held at 48 at ${t}: ${JSON.stringify(out)}`);
  const first = out.find((p) => p.at >= 1120);
  assert.ok(first && Math.abs(first.pos - 48) <= 1 && first.at <= 1150, `the first stage reaches 48 on time: ${JSON.stringify(first)}`);
  assert.ok(Math.max(...speeds(out, 900, 1200)) > GENERIC.maxSpeed, 'faster than the device: the player fits it, not the editor');
});

test('the ceiling still clips a physically impossible spike', () => {
  const base = [{ at: 0, pos: 0 }, { at: 1000, pos: 0 }, { at: 1030, pos: 100 }, { at: 3000, pos: 100 }];   // 3333 u/s
  const out = finalScript(doc(base, [pull]), 'stroke', { profile: GENERIC });
  const v = speeds(out, 500, 2200);
  assert.ok(v.length && Math.max(...v) <= CEILING.maxSpeed + 1, `${Math.max(...v)} u/s`);
});

test('device output still applies the device profile', () => {
  const c = configFor({ get: (k, d) => d }, GENERIC, null);
  assert.deepEqual([c.maxSpeed, c.minIntervalMs], [250, 80]);
});
