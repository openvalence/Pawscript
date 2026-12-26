import { getReview } from './state.svelte.js';
import { getCompare } from './compare.svelte.js';
import { statsAsText, statsWindow, speedHistogram } from './logic/charts.js';
import { statistics } from '../../lib/analyze/index.js';
import { guard } from '../../app/commands.js';
import { pointRange, clickRangeWhy } from '../../lib/point-range.js';
import { finalOf, CEILING } from '../../lib/finish.js';
import { fmtSpan } from '../../lib/time-format.js';

export default [
  { id: 'review.copyStats', title: 'Review: copy statistics as text', menu: 'Review', group: 'Statistics',
    // the Statistics panel's own scope (Whole, Range or Selection), over what plays
    run: async (app) => {
      const s = finalOf(app, app.doc.activeAxis), { t: [t0, t1] } = statsWindow(s, app.doc, getReview(app).statsScope);
      if (s.length < 2 || !(t1 > t0)) { app.toast('Needs at least two points over a span', 'quiet'); return; }
      await navigator.clipboard?.writeText(statsAsText(`${app.doc.activeAxis}: ${fmtSpan(t0, t1)}`, statistics(s, { t0, t1 }), { overShare: speedHistogram(s, t0, t1, { limit: CEILING.maxSpeed }).overShare }));
      app.toast('Statistics copied', 'ok');
    } },
  { id: 'review.compareAdoptRange', title: 'Review: adopt ghost over the selected range', menu: 'Review', group: 'Compare',
    // paw-suvv9: Adopt writes points: a range he set, never one a click set for Track
    when: guard((app) => !!pointRange(app) && getCompare(app).ghosts.length > 0, (app) => (pointRange(app) ? 'Run the tracker or load a reference first' : clickRangeWhy(app) || 'Set a range first ({range.in} / {range.out})')),
    run: (app) => { const r = pointRange(app); getCompare(app).adopt(r.t0, r.t1); } },
  { id: 'review.compareClear', title: 'Review: clear difference markers', menu: 'Review', group: 'Compare', run: (app) => getCompare(app).clearMarkers() },
];
