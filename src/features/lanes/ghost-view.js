// ghost-view.js -- which ghosts and run signal lines the lanes draw (owner 2026-12-18: "just the run over the scene"). View state in
// the app setting 'lanes.ghostView' {only: bool, off: [kind keys]}: not an undo step, kept across projects like Alt+G ('lanes.ghosts').
// The final (lanes/state finalGhost) is what plays, so it is never a ghost of this filter; previews are not filtered either.
// A single ghost is hidden by its own eye (ghost.visible, per project), which the menu's item rows toggle.
import { ghostKind } from './render.js';

/** The filterable kinds, in menu order. 'signals' is not a ghost: the thin line each run draws under the stroke lane (tracking/TrackingLane). */
export const GHOST_KINDS = [
  { key: 'runs', label: 'Tracker runs' }, { key: 'flow', label: 'Flow track' }, { key: 'sam', label: 'SAM' },
  { key: 'refs', label: 'References' }, { key: 'signals', label: 'Signal lines' }, { key: 'machine', label: 'Machine' },
];
export const RUN_KINDS = ['runs', 'flow', 'sam'];
const FLOW = 'flow_field', SAM = 'sam2_mask';   // tracking/flow-pass.js FLOW_ID, timeline/mod-runs.js SAM (the lanes do not import tracking)
const srcKind = (g) => (typeof g.source === 'string' ? g.source : g.source?.kind || '');

/** The kind key of a ghost, or null when no kind filter touches it (previews, effects, a modifier's own run). `all` = doc.ghosts,
 *  where a run's secondary-axes ghost finds the run it came from. */
export function kindOf(g, all = []) {
  const k = srcKind(g);
  if (ghostKind(g) === 'machine' || k === 'machine-events-preview') return 'machine';
  if (k === 'tracker') return g.source.tracker === FLOW ? 'flow' : g.source.tracker === SAM ? 'sam' : 'runs';
  if (k === 'axes') { const r = all.find((x) => x.id === g.source.runId); return r && r !== g ? kindOf(r, all) : 'runs'; }
  if (ghostKind(g) === 'ref' || k === 'opened') return 'refs';
  return null;
}
/** The run a ghost belongs to (an axes ghost: its run). */
export const runOf = (g) => g.source?.runId ?? g.id;

export function viewOf(settings) {
  const v = settings.get('lanes.ghostView') || {};
  return { only: !!v.only, off: new Set(Array.isArray(v.off) ? v.off : []) };
}

/** Does the view draw ghost g? playing: id of the run that plays at the playhead (null: none). Only the run that plays here also
 *  hides every reference, so the run is all that is left. */
export function shows(view, g, playing, all = []) {
  const k = kindOf(g, all);
  if (!k) return true;
  if (view.off.has(k)) return false;
  if (view.only && k !== 'machine') return runOf(g) === playing;
  return true;
}
