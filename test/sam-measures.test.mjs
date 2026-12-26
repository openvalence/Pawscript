// paw-mtsf (the owner: "I've lost the old sam options, like x y bulge"): a SAM mask run's source menu offers each part's
// mask measures under the part, in words; a points run's parts stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickerChannels, chipVariants, chipEntries, groupOfChannel } from '../src/lib/runs-channel.js';

const ch = (v) => ({ t: [0, 100, 200], v });
const MEASURES = ['area', 'x', 'y', 'alen', 'awid', 'lw', 'vis', 'scale', 'conf', 'bulge', 'angle', 'mL', 'w', 'in', 'in_conf', 'len', 'ain', 'ain_conf', 'knot'];
const samRun = () => ({ id: 'r19', tracker: 'sam2_mask', range: { start: 0, end: 300 },
  channels: Object.fromEntries([...MEASURES.map((k) => [`sem_c2_penis_${k}`, ch([0.1, 0.2, 0.3])]), ['sem_c2_penis_knot', ch([NaN, NaN, NaN])]]) });

test('a SAM run: the part chip opens on Size, its mask measures under it in words', () => {
  const run = samRun(), chips = pickerChannels(run);
  assert.deepEqual(chips, ['primary', 'sem_c2_penis_scale']);
  const rows = chipEntries(run, 'sem_c2_penis_scale', 'sem_c2_penis_scale');
  assert.deepEqual(rows.map((r) => r.channel.replace('sem_c2_penis_', '')), ['scale', 'x', 'y', 'area', 'alen', 'awid', 'lw', 'bulge', 'angle', 'in', 'ain', 'len'],
    'no data (knot here), confidences and raw measures are left out');
  assert.deepEqual(rows.map((r) => r.label.split(':')[0]), ['Size', 'Left / right', 'Up / down', 'Area', 'Length', 'Width', 'Length over width', 'Bulge', 'Angle', 'Inside', 'Inside, by area', 'Out']);
  for (const r of rows) assert.ok(!/sem_|_/.test(r.label), `no channel id in "${r.label}"`);
  // a picked measure stays the chip's and shows even with no data
  assert.ok(chipEntries(run, 'sem_c2_penis_scale', 'sem_c2_penis_knot').some((r) => r.channel === 'sem_c2_penis_knot'));
  assert.equal(chipVariants(run, 'sem_c2_penis_bulge')[0], 'sem_c2_penis_scale');
  assert.equal(groupOfChannel('sem_c2_penis_ain').key, 'sem_c2_penis');
  assert.equal(groupOfChannel('sem_c2_penis_ain_conf'), null);
});

test('a points run: no mask measures under its parts', () => {
  const run = { tracker: 'tapnext_points', channels: { sem_c2_penis_proj: ch([1, 2, 3]), sem_c2_penis_rel: ch([1, 2, 3]), sem_c2_penis_x: ch([1, 2, 3]), sem_c2_penis_y: ch([1, 2, 3]) } };
  assert.deepEqual(chipVariants(run, 'sem_c2_penis_proj'), ['sem_c2_penis_proj', 'sem_c2_penis_rel']);
});
