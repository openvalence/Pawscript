// fold.js -- Fold held frames (animation on twos / threes): the playhead, frame steps and snapping land only on frames that show
// a new drawing; a held frame (the same picture as the frame before) is skipped. Nothing is retimed: the video, its clock, its
// length and every stored time stay as they are. `d` = the drawings: sorted true frame indices where a new picture starts
// (frame 0 always). The held frames come from the pixel pass (features/timeline/fold.svelte.js). Tested by test/fold.test.mjs.
import { makeClock } from '../features/video/frames.js';

/** First index i with d[i] > k. */
function above(d, k) {
  let lo = 0, hi = d.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] <= k) lo = m + 1; else hi = m; }
  return lo;
}

/** The drawings from a pass: per decoded frame its time (ms) and whether it shows a new picture -> sorted unique frame indices on
 *  the player's clock (frameAt), frame 0 included. No isNew: every time is a drawing's. */
export function drawingsOf(times, isNew, frameAt) {
  const s = new Set([0]);
  for (let i = 0; i < times.length; i++) if (!isNew || isNew[i]) s.add(frameAt(times[i]));
  return Int32Array.from([...s].sort((a, b) => a - b));
}

/** The drawing frame k shows: the last drawing at or before k. */
export const foldedFrame = (k, d) => d[Math.max(0, above(d, k) - 1)];

/** n drawings on from the drawing frame k shows (clamped to the first / last drawing). */
export const foldedStep = (k, n, d) => d[Math.max(0, Math.min(d.length - 1, above(d, k) - 1 + n))];

/** A frame grid (lane.js) whose frames are the drawings: frame i = drawing i, so the lane helpers (frameStartOf, nearestFrameTime,
 *  frameStep, the lanes' snapFrame) land on drawings. Its numbers count drawings: never show them as frame numbers. */
export function foldGrid(clock, d) {
  const g = makeClock({ times: Array.from(d, (k) => clock.timeOf(k)), durationMs: clock.durationMs });
  return Object.assign(g, { fold: true });
}
