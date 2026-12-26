// paw-t09g: the scripts of documents whose shots hold one action each: the points through Autorange, and a run's points composed with
// fusion under the marks. test/fixtures/one-action-scripts.json holds them as they were before the readers after tracking read the
// action over a part of a shot (test/action-parts.test.mjs asserts it). Re-make (only on purpose):
//   node test/one-action-scripts.mjs > test/fixtures/one-action-scripts.json
import { DOCS } from './timeline-snapshot.mjs';
import { T, shots, base, second } from './timeline-fixtures.mjs';
import { CASES, ASPECT } from './fusion-synth.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { rangePlan, rangePass } from '../src/lib/autorange.js';
import { runDerives } from '../src/lib/rederive.js';
import { channelPatch } from '../src/lib/runs-channel.js';

const act = (id, t0, x = {}) => base(id, t0, { path: pathOfAct(id), ...x });
const flat = (s) => s.map((p) => [p.at, p.pos]);
const strokes = (a, b) => { const out = []; for (let t = a + 50, k = 0; t < b - 50; t += 250, k++) out.push({ at: t, pos: k % 2 ? 90 - (k % 7) : 10 + (k % 5) }); return out; };
export const ranged = (t, script) => flat(rangePass(script, rangePlan(t, script), { T: t }));
/** One 20 s run of test/fusion-synth.mjs's case `id` with run scenes `scenes`, composed fused under timeline t. */
export function fusedPoints(t, id, scenes = t.shots) {
  const run = { ...CASES.find((c) => c.id === id).make().run, scenes: scenes.map((s) => ({ start_ms: s.start_ms, end_ms: s.end_ms, sign: 1 })), channel: 'fused', points0: { at: new Float64Array(), pos: new Float64Array() } };
  const p = channelPatch(run, 'fused', {}, [], { aspect: ASPECT, derives: runDerives(run, t) });
  return Array.from(p.points0.at, (at, k) => [at, Math.round(p.points0.pos[k] * 100) / 100]);
}
/** One action to a shot, with what may sit beside it: an idle or a look down at an end, a bare end, a secondary, its own band. */
export const ONE = {
  whole: T({ shots: shots([20000]), marks: normMarks([act('HA1', 0)]) }),
  idleEnd: T({ shots: shots([20000]), marks: normMarks([act('HA1', 0), base('idle', 14000)]) }),
  idleMiddle: T({ shots: shots([20000]), marks: normMarks([act('HA1', 0), base('idle', 6000)]) }),
  bareEnd: T({ shots: shots([20000]), marks: normMarks([act('AN1', 0, { t1: 15000 })]) }),
  moveIn: T({ shots: shots([20000]), marks: normMarks([base('lookdown', 0), act('AN1', 3000)]) }),
  secondary: T({ shots: shots([20000]), marks: normMarks([act('AN1', 0, { range: { lo: 20, hi: 70 } }), second('HA1', 4000, 9000, 'blend', { path: pathOfAct('HA1') })]) }),
  cuts: T({ shots: shots([8000, 12000]), marks: normMarks([act('AN1', 0), act('HA1', 8000)]) }),
  none: T({ shots: shots([20000]) }),
};
export const scripts = () => ({
  docs: Object.fromEntries(Object.entries(DOCS).map(([k, d]) => [k, ranged(d, d.script)])),
  ranged: Object.fromEntries(Object.entries(ONE).map(([k, t]) => [k, ranged(t, strokes(0, 20000))])),
  fused: Object.fromEntries(Object.entries(ONE).map(([k, t]) => [k, fusedPoints(t, 'handjob')])),
});
if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) process.stdout.write(JSON.stringify(scripts()));
