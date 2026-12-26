// A running job's progress text and time left (src/lib/progress.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progressText, rateStep, fmtLeft, stageClock, doneWhere, countText, framesPerStep, speedText, logText } from '../src/lib/progress.js';

test('fmtLeft: m:ss, h:mm:ss', () => {
  assert.equal(fmtLeft(80000), '1:20'); assert.equal(fmtLeft(3725000), '1:02:05'); assert.equal(fmtLeft(-5), '0:00');
});

test('rateStep: EMA over events, restarted by a stage change or done going back; no new frames keeps it', () => {
  let r = rateStep(null, { done: 0 }, 0);
  r = rateStep(r, { done: 100 }, 1000);
  assert.equal(r.rate, 0.1);
  r = rateStep(r, { done: 100 }, 1500);                  // nothing new: the same state
  assert.equal(r.t, 1000);
  r = rateStep(r, { done: 400 }, 2000);                  // 300 in 1 s = 0.3 /ms -> 0.1 + 0.3 * 0.2
  assert.ok(Math.abs(r.rate - 0.16) < 1e-9);
  assert.equal(rateStep(r, { done: 410, stage: 'groups' }, 2100).rate, 0);
  assert.equal(rateStep(r, { done: 5 }, 2100).rate, 0);
});

test('progressText: before frames, percentage + time left, stages, finishing', () => {
  assert.equal(progressText({}), 'starting the tracker');
  assert.equal(progressText({ busy: 'describe' }), 'waiting for the GPU');
  assert.equal(progressText({ total: 900, lastLog: 'waiting for the GPU lock' }), 'waiting for the GPU lock');
  assert.equal(progressText({ total: 900, stage: 'model load', lastLog: 'x' }), 'loading the model');
  assert.equal(progressText({ done: 430, total: 1000, rate: 570 / 80000 }), '43 % · 1:20 left');
  // no rate yet: from the mean so far (430 in 60 s -> 570 more in ~79.5 s)
  assert.equal(progressText({ done: 430, total: 1000, startedAt: 1000, now: 61000 }), '43 % · 1:20 left');
  assert.equal(progressText({ done: 1, total: 450, startedAt: 1000, now: 14000 }), '0 %', 'no hours left from one frame after a model load');
  assert.equal(progressText({ done: 430, total: 1000 }), '43 %');
  assert.equal(progressText({ done: 500, total: 1000, stage: 'groups', rate: 1 }), '50 % · motion groups');
  assert.equal(progressText({ done: 1000, total: 1000, stage: 'tracking' }), '99 % · finishing');
  // describe all (ranges): the scene leads once frames move; the model load stays as it is
  assert.equal(progressText({ done: 13, total: 30, range: 2, ranges: 6, stage: 'describe', rate: 0.001 }), 'scene 3/6 · 43 % · 0:17 left');
  assert.equal(progressText({ done: 0, total: 30, stage: 'model load', ranges: 6 }), 'loading the model');
  assert.equal(progressText({ done: 3, total: 5, range: 0, ranges: 1 }), '60 %');
});

test('progressText: no 0:00 left while the last frames are still on their way', () => {
  assert.equal(progressText({ done: 2999, total: 3000, rate: 0.05, stage: 'tracking' }), '99 % · finishing');
  assert.equal(progressText({ done: 999, total: 1000, rate: 0.025, stage: 'inference' }), '99 % · tracking the scene');
  assert.equal(progressText({ done: 2950, total: 3000, rate: 0.05, stage: 'tracking' }), '98 % · 0:01 left');
});

test('progressText: every stage before the first tracked frame has its own words (paw-mhme, sidecar v4.43)', () => {
  const at = (stage, done = 0) => progressText({ done, total: 1000, stage });
  assert.deepEqual(['starting', 'freeing', 'levels', 'model read', 'model gpu', 'tagger', 'labels', 'warming', 'compiling'].map((s) => at(s)),
    ['starting the tracker', 'freeing GPU memory', 'adjusting levels', 'reading the model weights', 'moving the model to the GPU',
      'loading the tagger', 'naming the groups', 'warming up the GPU', 'compiling for the GPU']);
  assert.equal(at('reading', 120), '12 % · reading frames');
  assert.equal(at('inference', 370), '37 % · tracking the scene');   // a buffered scene counts its tracked frames
  assert.equal(at('model read', 400), '40 % · reading the model weights');   // a first load inside it names itself
});

test('a scene pass says its time left; its thousandths are never shown as frames, nor its speed read as frames a second', () => {
  const p = { done: 500, total: 1000, stage: 'inference', rate: 0.025 };   // half of a 1680 frame shot, 25 thousandths a second
  assert.equal(progressText(p), '50 % · tracking the scene · 0:20 left');
  assert.equal(countText(p), '');
  assert.equal(countText({ done: 0, total: 1000, stage: 'model read' }), '');
  assert.equal(countText({ done: 120, total: 900 }), '120/900');
  assert.equal(countText({ done: 120, total: 180, late: true }), '', 'frames and pictures added up');
  assert.equal(speedText(p.rate * framesPerStep('inference', 70000, 1000 / 24), 24), '42 fps · 1.75× realtime');
  assert.equal(speedText(1 * framesPerStep('groups', 70000, 1000 / 24), 24), '');
  assert.equal(framesPerStep('', 70000, 40), 1);
});

test('stageClock: each label\'s time, summed when a stage comes back', () => {
  const c = stageClock(0);
  c.mark('', 500); c.mark('starting', 4200); c.mark('inference', 5000); c.mark('model read', 6000); c.mark('model gpu', 9500);
  c.mark('inference', 9900); c.mark('inference', 20000); c.mark('read', 30000);
  assert.equal(c.text(31000), 'start 4.2 s, starting the tracker 0.8 s, tracking the scene 21.1 s, reading the model weights 3.5 s, '
    + 'moving the model to the GPU 0.4 s, reading the result 1.0 s');
});

test('paw-pg24a: doneWhere holds the frames done where they are: back from the seed, both ways from it, then the rows from the start', () => {
  const w = doneWhere(1000);
  assert.deepEqual(w.list(), []);
  // SAM's backward half from a seed at 5000 (a frame named every so often)
  for (const t of [4970, 4700, 4400, 4100]) w.at(t, 'tracking backward');
  assert.deepEqual(w.list(), [[4100, 4970]], 'from the seed leftward, nothing at the start of the range');
  // its rows go out in one burst, then the forward half streams
  w.rows(4970); w.rows(5400);
  assert.deepEqual(w.list(), [[1000, 5400]]);
  // the next shot, buffered: forward from its seed to its end, then the mirrored pass back from the seed
  for (const t of [8000, 8300, 8600, 8900]) w.at(t, 'inference');
  assert.deepEqual(w.list(), [[1000, 5400], [8000, 8900]], 'nothing between the shots is painted');
  for (const t of [7800, 7500, 7200]) w.at(t, 'inference');
  assert.deepEqual(w.list(), [[1000, 5400], [7200, 8900]], 'the way back joins the seed');
  w.rows(8900);
  assert.deepEqual(w.list(), [[1000, 8900]]);
});

test('logText: the wait before the first frame in plain words, never the raw line', () => {
  assert.equal(logText("pawtrack serve: kept ['tapnext_points:256'] (14.2 GB free on the card for 3 GB)"), '');
  assert.equal(logText("pawtrack serve: unloading ['tapnext_points:512'] (1.2 GB free on the card for 3 GB)"), 'freeing GPU memory');
  assert.equal(logText("pawtrack: downloading the model weights"), 'downloading the model');
  assert.equal(logText('gpu_lock: waiting for 8 GB of VRAM'), 'waiting for the GPU');
  assert.equal(logText('waiting for the GPU'), 'waiting for the GPU');
  assert.match(logText('Downloading torch (2.4GiB)'), /^installing the tracker/);
  assert.equal(logText('  warnings.warn(message, UserWarning)'), '');
});
