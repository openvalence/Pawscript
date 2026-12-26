// dev/perf/plan-bench.mjs -- paw-br9e8: rangePlan / gapRows on the long project's shape (long-timeline.mjs build: 75 min, 400
// shots, 3 in 4 described, a base a minute, 12 spurts, an Orgasm and a Finish modifier, 150 effects, ~13,000 points), in Node.
//   node dev/perf/plan-bench.mjs [rounds]     -> ms per plan (median of rounds, each on a fresh T: no read.js cache carried)
import { rangePlan, gapRows } from '../../src/lib/autorange.js';
import { createHash } from 'node:crypto';

export function longT() {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const D = 75 * 60000, lens = Array.from({ length: 400 }, () => 4000 + 15000 * rnd()), sum = lens.reduce((a, b) => a + b, 0), shots = [];
  let t = 0;
  lens.forEach((l, k) => {
    const end = k === 399 ? D : Math.round(t + (l * D) / sum), sh = { start_ms: Math.round(t), end_ms: end };
    const acts = [['anal_penetration', 'doggystyle'], ['fellatio', 'deep_throat'], ['vaginal_penetration', 'missionary_position'], ['frottage']][k % 4];
    if (k % 4 !== 3) sh.describe = { tags: [...acts, 'side_view', 'thrusting'].map((tag, j) => ({ tag, score: 0.9 - 0.1 * j })), summary: { acts, positions: [], views: ['side_view'] } };
    if (k % 7 === 3) sh.cutaway = true;
    shots.push(sh); t = end;
  });
  const tags = ['handjob', 'oral', 'vaginal', 'anal'];
  const marks = [...Array.from({ length: Math.ceil(D / 60000) }, (_, i) => ({ id: 'b' + i, kind: 'base', tag: tags[i % 4], t0: i * 60000, ...(i % 9 === 4 ? { t1: i * 60000 + 40000 } : {}) })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: 'sp' + i, kind: 'moment', tag: 'spurt', t0: D - 200000 + i * 4000 })),
    { id: 'mo-or', kind: 'mod', tag: 'orgasm', t0: Math.round(0.7 * D), t1: Math.round(0.8 * D), mode: 'blend' }, { id: 'mo-fi', kind: 'mod', tag: 'finish', t0: Math.round(0.8 * D), t1: Math.round(0.9 * D), mode: 'blend' }];
  const kinds = ['knotting', 'orgasm', 'throbbing', 'shape', 'tremolo'];
  const fx = Array.from({ length: 150 }, (_, i) => ({ id: 'fx' + i, kind: kinds[i % kinds.length], t0: 5000 + Math.round((i * (D - 10000)) / 150), t1: 5000 + Math.round((i * (D - 10000)) / 150) + 3000 + (i % 3) * 20000, label: kinds[i % kinds.length], auto: false, params: {}, baked: false }));
  const pts = []; for (let at = 200, i = 0; at < D - 200; i++, at += 250 + Math.round(190 * rnd())) if (Math.floor(at / 90000) % 5 !== 2) pts.push({ at, pos: i % 2 ? 85 - Math.round(20 * rnd()) : 5 + Math.round(20 * rnd()) });
  return { T: { shots, marks, fx, detail: { spans: [] }, signal: { spans: [] }, dur: D }, script: pts };
}
/** A plan's bytes, for before / after equality (functions dropped). */
export const planHash = (plan) => createHash('sha256').update(JSON.stringify(plan)).digest('hex').slice(0, 16);

if (import.meta.url === `file://${process.argv[1].replaceAll('\\', '/').replace(/^\/?/, '/')}` || process.argv[1]?.endsWith('plan-bench.mjs')) {
  const rounds = +process.argv[2] || 15, { T, script } = longT(), ms = [];
  let plan;
  for (let k = 0; k < rounds; k++) {
    const T2 = { ...T, shots: [...T.shots] };   // a fresh shots list: read.js's per-T cache starts empty, as after an edit
    const t0 = performance.now();
    plan = rangePlan(T2, script, { linked: (i) => i % 5 === 0 });
    gapRows(plan);
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  console.log(JSON.stringify({ shots: T.shots.length, fx: T.fx.length, marks: T.marks.length, points: script.length, msMedian: +ms[ms.length >> 1].toFixed(2), msMin: +ms[0].toFixed(2), hash: planHash(plan) }));
}
