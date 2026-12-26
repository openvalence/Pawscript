// The numbers and rows that tell F1 their name while the window runs (Statistics, Compare, Points, the Inspector): each has its own
// entry in the guide, so that a new number or a renamed one is not answered with its whole panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Guide } from '../src/features/help/index.js';
import { slug } from '../src/features/help/md.js';
import { STAT_ROWS } from '../src/features/review/logic/charts.js';
import { shapeScore } from '../src/features/review/logic/compare.js';
import { KNOBS } from '../src/features/timeline/range-edit.js';
import inspector from '../src/features/help/topics-inspector.js';

const at = (f) => new URL(`../${f}`, import.meta.url), read = (f) => readFileSync(at(f), 'utf8');
const guide = new Guide();
for (const f of readdirSync(at('docs/guide/')).filter((x) => x.endsWith('.md'))) guide.add(f.slice(0, -3), read(`docs/guide/${f}`));

test('every number of Statistics and Compare has its own entry', () => {
  const score = shapeScore({ tp: 1, fp: 1, fn: 1, f1: 1, precision: 1, recall: 1, dt_median_ms: 1, dt_p90_ms: 1, dt_bias_ms: 1, lag_ms: 1, r_pos: 1, r_vel: 1 });
  assert.equal(score.length, 10);
  const refs = [...STAT_ROWS.map(([label]) => [label, `review#statistics/${slug(label)}`]), ...score.map((r) => [r.label, `review#the-numbers-in-full/${slug(r.label)}`])];
  assert.deepEqual(refs.filter(([label, ref]) => !guide.get(ref)?.names.includes(label)).map(([, ref]) => ref), []);
});

test('every name a row of the Inspector and of Points says is found', () => {
  const said = (f, re) => [...read(f).matchAll(re)].map((m) => m[1]);
  const place = (hit, name) => { const h = inspector.hits[hit]; return guide.find(name, h.in || []) || (h.in ? null : guide.get(h.to)); };
  const src = read('src/features/timeline/InspectorPanel.svelte'), own = [.../const HIT = \[(.*?)\];/.exec(src)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const rows = [...said('src/features/timeline/InspectorPanel.svelte', /says\('([^']+)'\)/g), ...said('src/features/timeline/InspectorPanel.svelte', /@render row\('([^']+)'/g), 'Plays', 'Set to', 'Applies to'];
  const points = said('src/features/inspector/SelectionPanel.svelte', /as\('([^']+)'\)/g);
  assert.ok(rows.length > 15 && points.length > 8 && own.length > 10, `${rows.length}, ${points.length}, ${own.length}`);
  assert.deepEqual([
    ...own.filter((n) => !place('insp.' + n.toLowerCase().replace(' ', ''), n)),
    ...rows.filter((n) => !own.includes(n) && !place('insp.row', n)),
    ...points.filter((n) => !place('points.number', n)),
    ...['Device', 'Ladder', ...KNOBS.map((k) => k.name)].filter((n) => !place('insp.policy', n)),
  ], []);
});
