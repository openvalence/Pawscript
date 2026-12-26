// way-doubt.js -- the shots a Flow run may have upside down (paw-7v261; owner 2026-12-25, on the judge staying quiet when unsure:
// 'Add the "?"'). On 3D animation the tracker turns a shot over when its picture model is sure (pawtrack/way_up.py); one it is not
// sure of, yet thinks more likely wrong than right, comes with scene.upside_down (the chance). Such a shot wears the lost parts' "?"
// on the Shots strip (lost-parts.js) until he says which way is up: F, a flipped stretch, an anchor in it, or Checked, which sets
// the shot's direction as F twice would (run.dirs), so a re-track keeps it. Pure (test/way-doubt.test.mjs).
import { flipsIn } from '../../lib/polarity.js';
import { hisTime, sceneSpanOf } from '../../lib/rescene.js';
import { anchorsIn } from '../../lib/anchors.js';

const MIN_MS = 1000;   // a shorter piece has no room to be judged by eye, nor for a "?"

/** The "?"s: over each live span (script-of.js liveSpans: what plays) whose run runOf(id) gives, its doubtful scenes clipped to the
 *  span: [{way: true, t0, t1, run, scene, chance}] in time order. stretchesOf(run): his flipped stretches; shots: the document's. */
export const doubtsOf = (spans, runOf, stretchesOf, shots) => (spans || []).flatMap((s) => {
  const r = s?.kind === 'run' ? runOf(s.id) : null;
  if (!r?.scenes?.some((x) => x.upside_down)) return [];
  const his = hisTime(r, stretchesOf(r));
  return r.scenes.flatMap((x, k) => {
    const [a, b] = sceneSpanOf(r, k), t0 = Math.max(a, s.t0), t1 = Math.min(b, s.t1);
    if (!x.upside_down || t1 - t0 < MIN_MS || flipsIn(his, a, b).length || anchorsIn(shots, a, b).length) return [];
    return [{ way: true, t0, t1, run: s.id, scene: k, chance: x.upside_down }];
  });
}).sort((a, b) => a.t0 - b.t0);

export const WAY_TIP = 'May be upside down: click to go there and check';
