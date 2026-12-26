// deps.js -- optional links to other features, guarded: lanes work without them.
import { effectiveMaxSpeed, limitsMode, getProfile } from '../../lib/analyze/profiles.js';
import { CEILING } from '../../lib/finish.js';
import { problemUnder } from '../timeline/overview.js';
const review = import.meta.glob(['../review/markers.svelte.js', '../review/state.svelte.js'], { eager: true });
const markers = Object.values(review).find((m) => m.reviewMarkers)?.reviewMarkers;
const heat = Object.values(review).find((m) => m.heatmapSettings)?.heatmapSettings;
const problemMenu = Object.values(import.meta.glob('../review/problem-menu.js', { eager: true })).find((m) => m.problemMenuItems)?.problemMenuItems;
const getReview = Object.values(review).find((m) => m.getReview)?.getReview;
const trk = Object.values(import.meta.glob('../tracking/tracking.svelte.js', { eager: true }))[0];
const grp = Object.values(import.meta.glob('../tracking/groups.svelte.js', { eager: true }))[0];
/** paw-qbvj: the Groups tool is open (the Track tab): its own modal keys (A assign, C copy) win, the select keys do not apply. */
export function groupsOpen(app) {
  try { return app.mode === 'track' && !!grp?.peekGroups?.(app)?.on; } catch { return false; }
}
/** A Track is running (tracking.svelte.js busy). */
export function tracks(app) {
  try { return trk?.peekTracking?.(app)?.busy === 'track'; } catch { return false; }
}
/** Why the tracker's run made the point at `at` (paw-izk: a turn, the midpoint, a hold ...), '' when unknown. */
export function pointWhy(app, at) {
  try { return trk?.peekTracking?.(app)?.pointWhyText?.(at) || ''; } catch { return ''; }
}

/** paw-vtztd: what plays the stroke at t, for the fix log: {shot (index), run, name, source} as far as the tracking store knows. */
export function playsAt(app, t) {
  try {
    const tr = trk?.peekTracking?.(app), i = tr ? tr.scenes.findIndex((s) => t >= s.start_ms && t < s.end_ms) : -1, r = tr?.runAtTime(t);
    return { shot: i, ...(r ? { run: r.id, name: r.name, source: tr.shotSource(r, i) } : {}) };
  } catch { return {}; }
}
/** paw-s9kq: the low-confidence hatches (timeline/low-confidence.js) on the stroke lane: [{t0, t1, level, conf}], none on the other axes. */
export function lowConfFor(app, axis) {
  try { return axis === 'stroke' ? trk?.peekTracking?.(app)?.lowConf || [] : []; } catch { return []; }
}
/** paw-hrsk: the right-click item for the low-confidence hatch at t on the stroke lane (Checked: hide this), [] elsewhere. */
export function hatchItems(app, axis, t) {
  try { return axis === 'stroke' ? trk?.peekTracking?.(app)?.hatchItems?.(t) || [] : []; } catch { return []; }
}
/** The review problem the user last jumped to, if it is on this axis: {t0, t1, severity} | null. */
export function problemFor(axis) {
  if (!markers?.selectedId) return null;
  const p = markers.items.find((x) => x.id === markers.selectedId);
  return p && (p.axis ?? 'stroke') === axis ? p : null;
}
/** paw-: the right-click rows of the Review problem under t on this lane (a submenu of the problem's own menu), [] when none. */
export function problemItemsAt(app, axis, t) {
  try {
    const rv = getReview?.(app), p = rv && problemUnder(rv.problems, axis, t, 120);   // 120: a cut problem is one instant; the worst one, as its tick is colored
    return p && problemMenu ? [{ label: `Problem: ${p.kind.replaceAll('-', ' ')}`, help: 'review#problems', items: problemMenu(app, p) }] : [];
  } catch { return []; }
}
/** Speed color scale name from the review heatmap settings (default 'heat'). */
export function heatScaleOf(app) {
  try { return heat?.(app)?.scale || 'heat'; } catch { return 'heat'; }
}
/** The speed (pos/s) at the top of the heat scale and of every speed color: the Review heatmap setting, 0 = the ceiling (CEILING). */
export function heatMaxOf(app) {
  try { return +heat?.(app)?.max || CEILING.maxSpeed; } catch { return CEILING.maxSpeed; }
}

/** The active device profile: the review feature's (app.review.profile), else the persisted choice. */
export function profileOf(app) {
  return app.review?.profile ?? app.devicePreview?.profile ?? getProfile(app.settings.get('review.profile', 'generic'), app.settings.get('review.profiles', []));
}
/** {max (pos units/s), mode: 'hard'|'planner'} for over-limit readouts. */
export function speedLimit(app) {
  try { const p = profileOf(app); return { max: effectiveMaxSpeed(p), mode: limitsMode(p) }; } catch { return null; }
}

const machine = Object.values(import.meta.glob('../machine/lane-events.svelte.js', { eager: true }))[0];
/** The Machine panel's simulated knot / bend events as a marks-only ghost for the stroke lane (paw-i86), or null. */
export function machineGhost(app) {
  try { return machine?.machineEventsGhost?.(app) || null; } catch { return null; }
}

const zones = Object.values(import.meta.glob('../machine/lane-zones.svelte.js', { eager: true }))[0];
/** The stroke lane's Zones view (setting lanes.zones; machine/lane-zones.svelte.js): the line {pos, up, only} or null, and the colors' store (made by the lane's component). */
export const zoneLine = (app, axis) => (axis === 'stroke' ? zones?.zoneLine(app) ?? null : null);
export const zoneColors = (app, axis) => (axis === 'stroke' ? zones?.zoneColors(app) ?? null : null);

const tracking = import.meta.glob(['../tracking/api.js', '../tracking/tracking.svelte.js'], { eager: true });
/** Id of the ghost selected in the tracking feature, if it is loaded and has one. */
export function trackedGhostId(app) {
  try {
    const api = Object.values(tracking).find((m) => m.trackingApi)?.trackingApi?.(app);
    const viaApi = typeof api?.selectedId === 'function' ? api.selectedId() : api?.selectedId;
    if (viaApi) return viaApi;
    return Object.values(tracking).find((m) => m.trackingFor)?.trackingFor?.(app)?.selectedId || null;
  } catch { return null; }
}
