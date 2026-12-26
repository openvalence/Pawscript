// D12 (paw-mwzp.2): the Runs section's groups, the "plays" words and the score words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupRuns, rowShot, shotBar, playsText, scoreWord, dirWords, fusionWord, panelGhosts } from '../src/features/tracking/runs-panel.js';

const scenes = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }, { start_ms: 2000, end_ms: 3000 }];
const g = (id, t0, t1, extra = {}) => ({ id, name: id, color: 'c-' + id, source: { kind: 'tracker', range: { t0, t1 }, ...extra } });
const a = g('a', 100, 900), b = g('b', 500, 1500), c = g('c', 1200, 1800);
const ref = { id: 'ref', name: 'ref', source: { kind: 'reference' }, script: [{ at: 0 }, { at: 3000 }] };
const axes = g('x', 0, 3000, { kind: 'axes' });
const trk = { a: 'Flow', b: 'TAPNext', c: 'Flow' };
const base = { ghosts: panelGhosts([a, b, c, ref, axes]), scenes, trackerOf: (x) => trk[x.id] || '' };
const keys = (r) => r.groups.map((x) => `${x.key}=${x.runs.map((y) => y.id)}`);

test('by shot: one group per shot with runs, the reference last, axes ghosts left out', () => {
  assert.equal(panelGhosts([a, axes]).length, 1);
  const r = groupRuns({ ...base, every: true });
  assert.deepEqual(keys(r), ['shot:0=a,b', 'shot:1=b,c', 'ref=ref']);
  assert.equal(r.groups[0].title, 'Shot 1');
});

test('by shot: off = the current shot plus the selected run\'s group', () => {
  assert.deepEqual(keys(groupRuns({ ...base, cur: 1 })), ['shot:1=b,c', 'ref=ref']);
  const r = groupRuns({ ...base, cur: 1, selectedId: 'a' });
  assert.deepEqual(keys(r), ['shot:0=a,b', 'shot:1=b,c', 'ref=ref']);
  assert.equal(r.hidden, 0);
  const none = groupRuns({ ...base, cur: 2 });
  assert.deepEqual(keys(none), ['ref=ref']);
  assert.equal(none.hidden, 3, 'every shot would list the 3 runs');
});

test('by tracker: one group per tracker name, per-run filter when off', () => {
  assert.deepEqual(keys(groupRuns({ ...base, by: 'tracker', every: true })), ['tracker:Flow=a,c', 'tracker:TAPNext=b', 'ref=ref']);
  const off = groupRuns({ ...base, by: 'tracker', cur: 0 });
  assert.deepEqual(keys(off), ['tracker:Flow=a', 'tracker:TAPNext=b', 'ref=ref']);
  assert.equal(off.hidden, 1);
  assert.equal(groupRuns({ ...base, by: 'tracker', cur: 0 }).groups[0].title, 'Flow');
});

test('no shots: one plain group', () => {
  const r = groupRuns({ ...base, scenes: [] });
  assert.deepEqual(keys(r), ['all=a,b,c', 'ref=ref']);
  assert.equal(rowShot(r.groups[0], a, [], -1), -1);
});

test('rowShot: a tracker group row speaks about the current shot, else the first it overlaps', () => {
  const grp = { shot: -1 };
  assert.equal(rowShot(grp, b, scenes, 1), 1);
  assert.equal(rowShot(grp, a, scenes, 1), 0);
  assert.equal(rowShot({ shot: 2 }, a, scenes, 0), 2);
  assert.equal(rowShot(grp, ref, scenes, 0), -1);
});

test('mini bar and plays text', () => {
  const rr = [{ id: 'r1', run: 'a', t0: 0, t1: 600, layer: 0 }, { id: 'r2', run: 'b', t0: 600, t1: 1500, layer: 0 }];
  assert.deepEqual(shotBar(rr, scenes[0]), [{ id: 'a', left: 0, width: 60 }, { id: 'b', left: 60, width: 40 }]);
  const fmt = (ms) => `t${ms}`;
  assert.equal(playsText(rr, 'b', scenes[1], null, fmt).state, 'part');
  assert.equal(playsText(rr, 'b', scenes[1], null, fmt).text, '▶ plays t1000–t1500');
  assert.equal(playsText(rr, 'a', scenes[0], null, fmt).text, '▶ plays t0–t600');
  const all = playsText([{ id: 'r', run: 'a', t0: 0, t1: 1000, layer: 0 }], 'a', scenes[0], null, fmt);
  assert.deepEqual(all, { state: 'all', text: '▶ plays all of it', use: null });
  const none = playsText(rr, 'c', scenes[1], { t0: 1200, t1: 1800 }, fmt);
  // paw-m477k: an end within SLIVER_MS (500 ms) of the shot's is taken to it (no sliver of the other run left)
  assert.deepEqual(none, { state: 'none', text: 'not playing · tracked t1200–t1800', use: { t0: 1000, t1: 2000 } });
  assert.deepEqual(playsText(rr, 'c', scenes[1], { t0: 500, t1: 1500 }, fmt).use, { t0: 1000, t1: 1500 }, 'use here is clipped to the shot');
  assert.deepEqual(playsText(rr, 'c', scenes[2], null, fmt), { state: 'none', text: 'not playing', use: null });
});

test('score words and thresholds', () => {
  assert.equal(scoreWord(NaN), null);
  assert.equal(scoreWord(undefined), null);
  assert.deepEqual([scoreWord(0.8).word, scoreWord(0.8).tone], ['close', 'ok']);
  assert.deepEqual([scoreWord(0.79).word, scoreWord(0.79).tone], ['fair', 'warn']);
  assert.deepEqual([scoreWord(0.6).word, scoreWord(0.59).word], ['fair', 'poor']);
  assert.equal(scoreWord(0.59).tone, 'bad');
  assert.deepEqual([0, 0.1, 0.5, 0.67, 1].map((x) => scoreWord(x).steps), [0, 1, 3, 3, 5]);
  assert.equal(scoreWord(0.67).tip, "Matches the reference's turns 67 % of the time (F1 0.67)");
});

test('direction and fusion words', () => {
  assert.deepEqual(dirWords(true, 1), ['flipped', '1 flipped section']);
  assert.deepEqual(dirWords(false, 2), ['2 flipped sections']);
  assert.deepEqual(dirWords(false, 0), []);
  assert.deepEqual([fusionWord(false, {}), fusionWord(true, null), fusionWord(true, {}), fusionWord(true, { pad: 1 })], ['', 'mix auto', 'mix auto', 'mix edited']);
});
