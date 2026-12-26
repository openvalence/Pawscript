// strokersetup.js -- the Stroker's settings as the solver's setup (strokerrun.js), read the same way by the panel (StrokerView.svelte)
// and the strip beside the Machine (StrokeWindow.svelte), so both show one solution.
import { planScript } from '../../lib/analyze/kinematics.js';
import { validBody, sleeveFor, validSleeve, rigOf, WEIGHTS_DEFAULT } from './stroker.js';
import { FEEL_DEFAULT } from './stim.js';

const num = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
/** get(key, default): a settings read. draft: values being dragged, {body, rig, sleeve, grip, tau, lube, vent, weights, feel}. */
export function readSetup(get, draft = {}, sleeveId = null) {
  const body = validBody(draft.body || get('stroker.body', null)), imported = (get('stroker.imported', []) || []).map(validSleeve).filter(Boolean), edits = get('stroker.sleeves', {}) || {};
  const sleeve = (!sleeveId && draft.sleeve) || sleeveFor(sleeveId || get('stroker.sleeve', 'closed-long'), edits, imported), rig = draft.rig || rigOf(get('stroker.rig', null), body, sleeve);
  const grip = num(draft.grip ?? get('stroker.grip', 0), 0, 1, 0), tau = num(draft.tau ?? get('stroker.recovery', 60), 20, 300, 60), lube = num(draft.lube ?? get('stroker.lube', 0.7), 0, 1, 0.7), vent = num(draft.vent ?? get('stroker.vent', 0.3), 0, 1, 0.3);
  const { name, tip, id, verified, ...shape } = sleeve;
  return { body, sleeve, imported, edits, rig, grip, tau, lube, vent, solve: { body, sleeve: shape, rig: { downMm: rig.downMm, upMm: rig.upMm }, grip: sleeve.caseMm ? 0 : grip, tau, lube, vent: sleeve.open ? 0 : vent },
    weights: { ...WEIGHTS_DEFAULT, ...(draft.weights || get('stroker.weights', {}) || {}) }, feel: { ...FEEL_DEFAULT, ...(draft.feel || get('stroker.feel', {}) || {}) } };
}

const plans = new WeakMap();
/** What the device does with the script: the device planner's motion at this travel when a kinematic profile is set (as the Machine
 *  plays it), else the script itself. */
export function drivenScript(app, script, rig) {
  const p = app.devicePreview?.planned?.(script, Math.max(10, Math.round(Math.abs(rig.upMm - rig.downMm))));
  if (!p) return script;
  let s = plans.get(p); if (!s) plans.set(p, (s = planScript(p, 0.05, { from: 0 })));
  return s;
}
