// splice.js -- a piece put into a script with clean seams (Compare's Adopt).
// Reuses lib/gen/plan.js applyPlan (locked joins = outside points never move).
import { slice, normalize } from '../../../lib/core/script.js';
import { applyPlan } from '../../../lib/gen/plan.js';

/**
 * Put `piece` into `base` over [t0, t1] (inclusive): base points inside are replaced, base points outside never
 * move or disappear; at both seams piece points near the edge are dropped until the crossing step is at least
 * minGapMs long and within maxSpeed (0 = no cap). -> Script.
 */
export function spliceRange(base, t0, t1, piece, { maxSpeed = 0, minGapMs = 20 } = {}) {
  const p = slice(normalize(piece || []), t0, t1);
  return applyPlan(base, { segments: [{ t0, t1 }], script: p }, {}, { maxSpeed, minGapMs: Math.max(1, minGapMs) });
}
