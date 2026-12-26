// dev/guide-sample.mjs -- the clip and the project that every picture and film of the guide shows: dev/guide-shots.mjs and
// dev/guide-motion.mjs read all they need of it here, so another sample is one edit. The times come from its truth table
// (dev/sample/truth.json, in frames), the parts and how they are painted from the table's seeds.
// Run from the root of the checkout.
import { readFileSync } from 'node:fs';

export const NAME = 'Pawscript sample';   // sample/<NAME>.mp4, .pawproj, .pawruns, .funscript
export const CLIP_NAME = 'clip';   // the file's name in films that open the video alone
export const DIR = 'sample', TRUTH = 'dev/sample/truth.json';

const T = JSON.parse(readFileSync(TRUTH, 'utf8')), ms = (f) => Math.round((f * 1000) / T.fps);
const turns = T.turnFrames.map(([f, pos]) => ({ t: ms(f), pos }));

/** What is where in the clip, in ms. cuts: the first frame of shot 2 and of shot 3. */
export const CLIP = {
  end: ms(T.frames), frame: 1000 / T.fps, cuts: T.cuts.map(ms),
  shots: [0, ...T.cuts, T.frames].slice(0, -1).map((f, i, a) => [ms(f), ms(a[i + 1] ?? T.frames)]),
  at: Object.fromEntries(Object.entries(T.marks).map(([k, v]) => [k, Array.isArray(v) ? v.map(ms) : ms(v)])),
};
/** The parts painted in the project, per shot: [{who ('c1' Bottom, 'c2' Top), part (what is typed to name it), t (the frame), r (the brush, a share of
 *  the picture's height), strokes ([[x, y], ...] each, shares of the picture)}]. */
export const PARTS = T.seeds.map((s) => Object.values(s.groups).map((q) => ({ who: q.who, part: q.part, t: ms(s.frame), r: q.radius, strokes: q.strokes })));
/** The turns between two times, all of them or only the deep ones (under 40) or the high ones. */
export const turnsIn = (t0, t1, which) => turns.filter((q) => q.t >= t0 && q.t < t1 && (!which || (which === 'deep') === q.pos < 40));
