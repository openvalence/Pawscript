// dev/kept-report.mjs (paw-b95so): a run is kept unless a re-track / discard / flip / source change follows it; fixes made
// before the run (painting the groups) do not count; replayed episodes are kept apart; Wilson interval.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, runOutcome, board, windowOf } from '../dev/kept-report.mjs';

const T0 = Date.parse('2026-11-12T10:00:00Z'), iso = (s) => new Date(T0 + s * 1000).toISOString();
const run = (s, tracker = 'tapnext_points') => ({ step: 'track.run', t: iso(s), what: { tracker } });
const ep = (o) => ({ t: iso(0), s: 'a', kind: 'episode', project: 'p1', auto: [], fixes: [], ...o });

test('kept report: Wilson interval', () => {
  const [lo, hi] = wilson(5, 10);
  assert.ok(Math.abs(lo - 0.2366) < 1e-3 && Math.abs(hi - 0.7634) < 1e-3);
  assert.deepEqual(wilson(0, 0), [0, 1]);
});

test('kept report: fixes before the run do not count, a flip after it breaks kept, first fix and accept time', () => {
  const painted = ep({ auto: [{ step: 'seed.suggest', t: iso(0) }, run(100)], fixes: [{ kind: 'fix:seed.paint', n: 3, t: iso(10), s: 50 }] });
  assert.deepEqual([runOutcome(painted).kept, runOutcome(painted).untouched], [true, true]);
  const flipped = ep({ auto: [run(0), { step: 'strokes.accept', t: iso(90) }], fixes: [{ kind: 'fix:signal.channel', n: 1, t: iso(20), s: 20 }, { kind: 'fix:signal.flip', n: 1, t: iso(40), s: 40 }] });
  const o = runOutcome(flipped);
  assert.deepEqual([o.kept, o.untouched, o.breaks, o.first, o.acceptS], [false, false, ['flip'], 'channel', 90]);
  // a fix whose first occurrence came before the run but repeated after it (anchor + s) counts
  const again = ep({ auto: [{ step: 'seed.suggest', t: iso(0) }, run(100)], fixes: [{ kind: 'fix:signal.source', n: 2, t: iso(50), s: 160 }] });
  assert.equal(runOutcome(again).kept, false);
  assert.equal(runOutcome(ep({ auto: [{ step: 'seed.suggest', t: iso(0) }] })), null);
});

test('kept report: windows, live only (replayed apart), the other windows tested against each CI', () => {
  const late = Date.parse('2026-12-03T10:00:00Z');
  const eps = [
    ...Array.from({ length: 10 }, (_, i) => ep({ project: 'p' + (i % 3), auto: [run(i * 600)], fixes: i < 8 ? [{ kind: 'fix:track.discard', n: 1, t: iso(i * 600 + 30), s: 30 }] : [] })),
    ...Array.from({ length: 10 }, (_, i) => ep({ project: 'q' + (i % 3), auto: [{ step: 'track.run', t: new Date(late + i * 6e5).toISOString(), what: { tracker: 'flow_field' } }] })),
    ep({ replayed: true, auto: [run(9000)] }),
  ];
  const b = board(eps);
  assert.deepEqual(b.windows.map((w) => [w.w, w.all.n, w.all.kept]), [['2026-11 a', 10, 2], ['2026-12 a', 10, 10]]);
  assert.equal(b.replayed.n, 1);
  assert.ok(b.windows[0].all.outside && b.windows[1].all.outside);
  assert.deepEqual(Object.keys(b.byTracker), ['tapnext_points', 'flow_field']);
  assert.equal(windowOf('2026-11-16T00:00:00Z'), '2026-11 b');
  assert.equal(windowOf('2026-12-14T08:00:00Z', 'week'), 'wk 2026-12-14');
});
