// live-action.js -- the project's Live action switch (owner 2026-11-22: "long cuts no tripod either static, handheld or pov"):
// app.doc.liveAction = {camera} | null (undoable, the .pawproj 'liveAction'). On: no automatic search that assumes animation
// (the repeated-frames pass, the loop search after Detect, held frames and loop folding in a track), Detect looks for whole-picture
// hard cuts only (sidecar cut_live), a track takes the document's cuts only. The camera kind is every shot's type (Task 2.4:
// shotlist.js setShotType; handheld = Moving, pov = POV top), which the view shows as its camera tag (shotlist.js shotCamera) for the signal defaults
// (runs-channel.js CAMERA_SIGNAL), camera removal (rederive.js CAM_TAG_DEFAULT), track plans and six-axis read.
import { TAG } from '../timeline/acts.js';
import { normShots, removeCutAt } from '../timeline/shotlist.js';
import { followCutEdit } from '../../lib/script-of.js';
import { isHis } from './groups.js';
import { FLOW_ID } from './flow-pass.js';

export const CAMERAS = ['static', 'handheld', 'pov'];
export const DEFAULT_CAMERA = 'handheld';
/** A stored value -> {camera} | null. */
export const normLive = (v) => (v && typeof v === 'object' ? { camera: CAMERAS.includes(v.camera) ? v.camera : DEFAULT_CAMERA } : null);
export const liveOf = (app) => normLive(app?.doc?.liveAction);
const has = (schema, k) => !!schema?.some?.((p) => p.key === k);
const pick = (schema, o) => Object.fromEntries(Object.entries(o).filter(([k]) => has(schema, k)));
/** The scenes request's params over the panel's: whole-picture cuts only (a sidecar without cut_live: none). */
export const liveSceneParams = (live, schema) => (live && has(schema, 'cut_live') ? pick(schema, { cut_live: true }) : {});
/** A track request's params over the tracker's: no held-frame retime or held input, no loop fold or cadence fill, no
 *  shot turned over (kept in the run: a cut edited later asks with it); a static camera
 *  is not detrended by the sidecar. Only the params the tracker takes. */
export const liveTrackParams = (live, schema) => (live ? pick(schema, { held_retime: 'off', held_input: 'off', loop_fold: 'off', pipe_cadence_fill: false, flow_way_up: false, ...(live.camera === 'static' ? { pipe_cam_detrend: false } : {}) }) : {});
/** paw-bu73p: what finds a Flow track's strokes on live action (flow_field's param, the cog menu). */
export const flowStrokesOf = (tr) => tr.paramsBy?.flow_field?.flow_strokes ?? 'picture model';
/** A grid Track's `flow_strokes` {how, spans} on live action: its shots with no part he painted play that model's strokes as their Flow
 *  timing; a shot he painted plays as it always did. hard: the cuts (ms) in range; groups: every group of the range. */
export function flowStrokesFor(tr, range, hard, groups) {
  const how = flowStrokesOf(tr), e = [range.start, ...hard.filter((t) => t > range.start && t < range.end), range.end];
  if (!liveOf(tr.app) || how === 'plain') return null;
  return { how, spans: e.slice(1).map((b, k) => [e[k], b]).filter(([a, b]) => !groups.some((g) => isHis(g) && g.t_ms >= a && g.t_ms < b)) };
}
/** The shot type each camera kind sets. */
const TYPE_OF = { static: 'static', handheld: 'moving', pov: 'povTop' };
/** The shots with camera kind `kind` on each, the type each had before kept once (typeBeforeLive). kind and `was`
 *  (the kind changed while live): only shots still on `was` take the new one, a type he picked while live stays. kind
 *  null: each shot still on kind `was` gets the type from before back (none: the detected camera shows again); one
 *  he picked since stays. */
export function withCamera(list, kind, was = null) {
  const L = list || [], on = (s, k) => s.type === TYPE_OF[k], out = L.map((s) => {
    const { typeBeforeLive: b, ...r } = s, had = 'typeBeforeLive' in s;
    if (kind && was) return on(s, was) ? { ...s, type: TYPE_OF[kind] } : s;
    if (kind) return on(s, kind) && had ? s : { ...s, type: TYPE_OF[kind], ...(!had && { typeBeforeLive: s.type ?? null }) };
    return !on(s, was) ? (had ? r : s) : { ...r, type: b };   // normShots drops a type of none
  });
  return out.every((s, i) => s === L[i]) ? L : normShots(out);
}
/** Live action on (the camera kind kept from before, else handheld) or off; one undo step. It changes the next Detect and Flow track
 *  only: said when one of them has been here. */
export function setLive(app, on) {
  const d = app.doc, was = normLive(d.liveAction);
  if (!!was === !!on) return;
  const next = on ? { camera: was?.camera || DEFAULT_CAMERA } : null;
  app.transact(on ? 'Live action on' : 'Live action off', () => { d.liveAction = next; d.shots = withCamera(d.shots, next?.camera ?? null, was?.camera); });
  if (d.shots.length > 1 || d.ghosts?.some((g) => g.source?.tracker === FLOW_ID)) app.toast?.(on ? 'Live action on: run Detect and Flow track again to use it' : 'Live action off: run Detect and Flow track again', 'quiet');
}
/** The camera kind (static | handheld | pov), on every shot still on the kind before (one he picked while live stays); one undo
 *  step. */
export function setCamera(app, camera) {
  const d = app.doc, was = normLive(d.liveAction);
  if (!was || !CAMERAS.includes(camera) || was.camera === camera) return;
  app.transact(`Camera: ${TAG[camera]?.label || camera}`, () => { d.liveAction = { ...was, camera }; d.shots = withCamera(d.shots, camera, was.camera); });
}
/** Every shot merged into one whole shot (every cut folded, shotlist.js removeCutAt from the last, its Join override and fade edit with it: the groups, camera and
 *  cum of all, the first shot's other facts), the marks as they were; one undo step. -> done */
export function mergeOne(app) {
  const d = app.doc, live = normLive(d.liveAction);
  let one = d.shots;
  for (let k = one.length - 1; k > 0 && one; k--) one = removeCutAt(one, k);
  if (!one || one === d.shots) return false;
  app.transact('Merge to one shot', () => { followCutEdit(d, d.shots, one); d.shots = live ? withCamera(one, live.camera) : one; });   // paw-v5mu: each cut's Join override and fade edit go with it
  return true;
}
