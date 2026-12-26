// device-model.js -- what a device does with a script, for the drawing and the machine preview: its limits (deviceLimits)
// and its motion over a slice of the script (windowSlice, planSlice, modelKey) (paw-fdryc). What the device is sent
// (PCHIP, the sub-step feed) is packages/device/feed.js, shared with PawPlayer, and re-exported here so every import
// of this file keeps working.
export * from '../../../packages/device/feed.js';
import { commandScript, feedStepMs, interpolationOf, pchipAt } from '../../../packages/device/feed.js';
import { toUnits, effectiveMaxSpeed, limitsMode } from './profiles.js';
import { simulateDevice } from './kinematics.js';
import { kineticLoaded } from './kinetic/driver.js';
import { lowerBound, posAt } from '../core/script.js';

/** {v, a, j} in pos units: the profile's kinematics, else its max speed with an assumed top-speed-in-50-ms acceleration
 *  (no figure for a generic device). For the drawing and the preview only: playback limits stay on maxSpeed. */
export function deviceLimits(p) {
  if (p?.kinematics) { const u = toUnits(p); return { ...u, v: Math.min(u.v, effectiveMaxSpeed(p)) }; }   // a max speed the user typed caps the drawing as it caps playback
  const v = effectiveMaxSpeed(p), a = v / 0.05;   // ponytail: generic devices have no published acceleration; give the profile kinematics to model one
  return { v, a, j: a / 0.01 };
}

const REST_GAP = 500, PLANNER_BACK = 20000, BACK = 2000;
/**
 * [i0, i1): the points a plan of [a, b] needs. Hard devices settle on a commanded curve within ms: 2 s before a is
 * plenty. A planner carries history until a rest (scheduler.js knotVel: a hold, or a gap over 500 ms): back to the
 * last one, at most 20 s (ponytail: an over-limit run longer than that can show on the wrong half here; the machine
 * preview plans the whole script). A hard device gets one more point each side for the edge tangents.
 */
export function windowSlice(s, p, a, b) {
  const n = s.length;
  const end = Math.min(n, lowerBound(s, b) + 2);
  if (limitsMode(p) === 'planner') {   // from the rest itself: the planner needs no tangent, and a long gap before it costs planner time
    let i = Math.max(0, lowerBound(s, a) - 1);
    while (i > 0 && s[i].at > a - PLANNER_BACK && s[i].at - s[i - 1].at <= REST_GAP && s[i].pos !== s[i - 1].pos) i--;
    return [i, end];
  }
  return [Math.max(0, lowerBound(s, a - BACK) - 2), end];
}

/**
 * The device's motion over a slice of a script (windowSlice) for the tile [ta, b]: { base (media ms of pos[0]), pos } at
 * 1 ms, kept from ta only. The engine: a planner profile runs its planner when it is loaded (Kinetic2, raw points), else
 * the analytic tracker on the planner's shape, as the machine preview does; every other device the tracker on its command
 * script (scurve without the planner's shape). Started at rest no earlier than ta - BACK, on the curve's value there (a
 * hold or a gap before the tile is not simulated); a planner keeps its full lead-in unless the lead-in is one long span.
 */
export function planSlice(slice, p, ta, b, kinetic = kineticLoaded()) {
  const planner = limitsMode(p) === 'planner', interp = interpolationOf(p);
  const cmd = planner ? slice : commandScript(slice, interp, feedStepMs(p));
  const start = planner && slice.length > 1 && slice[1].at < ta - BACK ? slice[0].at : Math.max(slice[0].at, ta - BACK);
  let src = cmd;
  if (start > cmd[0].at) {
    const at = (q) => q.at > start, from = interp === 'pchip' ? pchipAt(slice, start) : posAt(slice, start);
    src = [{ at: start, pos: from }, ...cmd.slice(Math.max(0, lowerBound(cmd, start) - 1)).filter(at)];
  }
  const rebased = src.map((q) => ({ at: q.at - start, pos: q.pos }));
  const sim = simulateDevice(rebased, deviceLimits(p), { engine: planner && kinetic ? 'kinetic' : 'scurve', shape: planner, t0: 0, t1: Math.max(0, b - start), dtMs: 1 });
  const keep = Math.max(0, Math.min(sim.pos.length - 1, ta - start));
  return { base: start + keep, pos: Float32Array.from(sim.pos.slice(keep)), engine: sim.engine };
}

/** Stable key of what the model depends on. */
export const modelKey = (p, kinetic = kineticLoaded()) => {
  const l = deviceLimits(p);
  return `${interpolationOf(p)}|${l.v}|${l.a}|${l.j}|${feedStepMs(p)}|${limitsMode(p)}|${limitsMode(p) === 'planner' && kinetic ? 'k' : 's'}|${p?.kinematics?.strokeMm ?? ''}`;
};
