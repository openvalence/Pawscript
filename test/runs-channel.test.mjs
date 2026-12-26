import assert from 'node:assert/strict';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { pointsFromChannel, channelPatch } from '../src/lib/runs-channel.js';

// two scenes, 30 fps; g2_proj = a clean 1 Hz sine in different real units per scene (peaks at 250 + 1000k ms)
const dt = 1000 / 30, pairs = [];
for (let t = 0; t < 4000; t += dt) {
  const s = Math.sin((2 * Math.PI * t) / 1000), ms = Math.round(t);
  const lost = (ms >= 900 && ms < 1100) || (ms >= 3000 && ms < 3600) || ms === 2000;   // 200 ms gap, 600 ms gap, the cut frame
  pairs.push([ms, lost ? null : ms < 2000 ? 0.4 + 0.2 * s : 20 + 10 * s]);
}
const primary = [{ at: 0, pos: 50 }, { at: 1000, pos: 10 }, { at: 3000, pos: 90 }];
const scenes = [{ start_ms: 0, end_ms: 2000, sign: 1 }, { start_ms: 2000, end_ms: 4000, sign: 1 }];
const run = makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext' }, params: { primary: 'auto' }, range: { start: 0, end: 4000 }, roi: null,
  result: { samples: pairs.map(([t]) => [t, 0.5]), points: primary, scenes, channels: { g2_proj: pairs } }, frames: newFrames(), runs: [] });

// paw-f498: a picked channel goes through the strokes step, each scene (each piece between long gaps) on its own range
const p = pointsFromChannel(run, 'g2_proj');
assert.ok(p.why.length === p.at.length && p.why.includes('turn'), 'the strokes step made them');
assert.ok(p.at instanceof Float64Array && p.pos instanceof Float64Array);
for (let i = 1; i < p.at.length; i++) assert.ok(p.at[i] > p.at[i - 1]);
for (const x of p.pos) assert.ok(x >= 0 && x <= 100);
// turns within a frame of the sine's extremes
const near = (t, tol = 30) => { for (let i = 0; i < p.at.length; i++) if (Math.abs(p.at[i] - t) <= tol) return p.pos[i]; return null; };
// turning points on the sine's extremes, larger value = out = 100, each scene fitted to its own 0..100
for (const t of [250, 1250, 2250]) assert.ok(near(t) >= 90, `peak at ${t}: ${near(t)}`);
for (const t of [750, 1750, 2750]) assert.ok(near(t) <= 10, `trough at ${t}: ${near(t)}`);
for (const [a, b] of [[0, 2000], [2000, 4000]]) {
  const ps = [...p.pos].filter((_, i) => p.at[i] >= a && p.at[i] < b);
  assert.ok(Math.max(...ps) >= 97 && Math.min(...ps) <= 3, `scene ${a}: ${Math.min(...ps)}..${Math.max(...ps)}`);
}
// the 200 ms gap is bridged (no point there), the 600 ms one stays unknown: known data ends on each side of it
assert.ok(![...p.at].some((t) => t > 950 && t < 1050));
assert.ok(![...p.at].some((t) => t > 2967 && t < 3600));
assert.ok(p.why.filter((w, i) => w === 'end' && p.at[i] >= 2900 && p.at[i] <= 3650).length >= 1, 'the long gap ends a piece');

// sidecar scene sign -1 (pipe_invert / auto): the channel is mirrored there like the primary is
const inv = pointsFromChannel({ ...run, scenes: [scenes[0], { ...scenes[1], sign: -1 }] }, 'g2_proj');
assert.ok(inv.pos[[...inv.at].findIndex((t) => Math.abs(t - 2250) <= 30)] <= 3);
assert.ok(inv.pos[[...inv.at].findIndex((t) => Math.abs(t - 250) <= 30)] >= 90);

// switch: points0 rebuilt, the sidecar's kept; a flip after the switch still inverts that scene (paw-vtec: composed with it); back = restored
const sw = { ...run, ...channelPatch(run, 'g2_proj') };
assert.equal(sw.channel, 'g2_proj'); assert.equal(sw.points0Primary, run.points0);
assert.deepEqual([...sw.points0.at], [...p.at]);
const flipped = channelPatch({ ...sw, flips: [1] }, 'g2_proj').points0;
for (let i = 0; i < p.at.length; i++) if (p.at[i] < 2000) assert.equal(flipped.pos[i], p.pos[i]);
assert.ok(flipped.pos[[...flipped.at].findIndex((t) => Math.abs(t - 2250) <= 40)] <= 3, 'the flipped scene mirrored');
const back = { ...sw, ...channelPatch(sw, 'primary') };
assert.equal(back.points0, run.points0);
assert.deepEqual([...back.points0.pos], [50, 10, 90]);
// a channel that is the sidecar's own primary keeps the sidecar's points; a missing channel too
assert.equal(channelPatch({ ...run, params: { primary: 'g2_proj' } }, 'g2_proj').points0, run.points0);
assert.equal(channelPatch(run, 'nope').points0, run.points0);
assert.equal(pointsFromChannel(run, 'nope').at.length, 0);

console.log('runs-channel ok');

import { inputLine } from '../src/lib/runs-channel.js';
{   // inputLine: what the tracker was fed (sidecar v4.23)
  assert.equal(inputLine(undefined), '');
  assert.equal(inputLine({ mode: 'off', applied: false }), 'Tracker input: as decoded (levels off)');
  assert.equal(inputLine({ mode: 'auto', applied: false, why: 'unchanged' }), 'Tracker input: unchanged');
  assert.equal(inputLine({ mode: 'auto', applied: true, black: 12, white: 143, gamma: 0.8, saturation: 1.3, capped: [] }), 'Tracker input: levels 12–143 → full range, gamma 0.8, saturation ×1.3');
  assert.match(inputLine({ mode: 'auto', applied: true, black: 4, white: 60, gamma: 0.5, saturation: 1, capped: ['gain', 'gamma'] }), /^Tracker input: levels 4–60 → full range, gamma 0.5 · cap reached: gain, gamma$/);
}

import { modelLines } from '../src/lib/runs-channel.js';
{   // modelLines: TAPNext++'s auto input size per run scene (sidecar v4.55 note model_size), the Run details line
  const notes = [{ code: 'primary', message: 'x', scene_index: 0 },
    { code: 'model_size', message: 'auto: 256, no painted parts', scene_index: 0, data: { model: '256', auto: true } },
    { code: 'model_size', message: 'auto: 512, penis is 1.9 % of the frame across', scene_index: 2, data: { model: '512', auto: true } }];
  const L = modelLines(notes);
  assert.equal(L[0], 'Model input: auto: 256, no painted parts');
  assert.equal(L[1], undefined);
  assert.equal(L[2], 'Model input: auto: 512, penis is 1.9 % of the frame across');
  assert.deepEqual(modelLines([{ code: 'primary', message: 'x' }]), []);   // an explicit 256 / 512 run or an older sidecar: nothing
  assert.deepEqual(modelLines(undefined), []);
}
