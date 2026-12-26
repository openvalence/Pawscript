// paw-3h8xa: the selected points' first and last time came from Math.min(...[...ats]) / Math.max(...): past ~125k selected
// points V8 throws RangeError, so the Stroker view's Selection totals (every readout tick), the Stats panel's selection scope and
// the selection pill stopped. timesSpan is one loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { timesSpan } from '../src/lib/edit/util.js';

test('timesSpan over 200k selected times: first and last, no RangeError', () => {
  const ats = new Set(Array.from({ length: 200000 }, (_, i) => 5 + ((i * 7919) % 200000) * 10));
  assert.deepEqual(timesSpan(ats), [5, 5 + 199999 * 10]);
  assert.equal(timesSpan(new Set()), null);
});

test('no reader of the point selection spreads it into Math.min / Math.max', () => {
  for (const f of ['src/features/machine/StrokerView.svelte', 'src/features/review/StatsPanel.svelte', 'src/features/timeline/selection.js'])
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /Math\.(min|max)\(\.\.\.(a|ats)\)/, f);
});
