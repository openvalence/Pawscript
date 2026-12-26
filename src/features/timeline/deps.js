// deps.js -- other areas this feature uses only when present (import.meta.glob of a missing file is just {}),
// so the timeline never breaks while they land or if a feature is removed. Browser/Vite only: pure modules
// must not import this (node tests have no import.meta.glob).
import { problemUnder } from './overview.js';

const first = (mods, name) => Object.values(mods).map((m) => m?.[name]).find((v) => v != null);

// gen: plan compiler and loop tiling.
export * as gen from '../../lib/gen/index.js';

// review: problem markers + heatmap color settings (features/review/markers.svelte.js, state).
const reviewMods = import.meta.glob(['../review/markers.svelte.js', '../review/state.svelte.js'], { eager: true });
export const reviewMarkers = first(reviewMods, 'reviewMarkers') ?? null;
const getReview = first(reviewMods, 'getReview'), problemMenu = first(import.meta.glob('../review/problem-menu.js', { eager: true }), 'problemMenuItems');
/** F2: the Review problem under t on this axis (within tol ms) as its right-click rows; [] when none. */
export function problemRowsAt(app, axis, t, tol) {
  try {
    const rv = getReview?.(app), p = rv && problemUnder(rv.problems, axis, t, tol);
    return p && problemMenu ? [{ section: `Problem: ${p.kind.replaceAll('-', ' ')}` }, ...problemMenu(app, p)] : [];
  } catch { return []; }
}
export const heatmapSettings = first(reviewMods, 'heatmapSettings') ?? ((app) => ({ scale: app.settings?.get?.('review.heatmapScale') || 'heat', max: app.settings?.get?.('review.heatmapMax') || 400 }));

// video: hover thumbnails and audio waveform (features/video/preview.js, waveform.js).
const videoMods = import.meta.glob(['../video/preview.js', '../video/waveform.js'], { eager: true });
export const createPreview = first(videoMods, 'createPreview') ?? null;
export const loadWaveform = first(videoMods, 'loadWaveform') ?? null;
export const wavePeaks = first(videoMods, 'peaks') ?? null;

// tracking: the store, and the Groups tool's repeated frames (paw-8yip), best frame to paint (paw-8mf4) and its store if it exists
// (never makes one: paw-46du). Plain imports: tracking imports the timeline too, and in such a circle the bundler fills an eager
// glob's object before the module it names, so in the built app it held undefined for good (test/built-app-e2e.test.mjs).
import { trackingFor } from '../tracking/tracking.svelte.js';
export { repeatGroupsMenu, bestPaintMark, peekGroups } from '../tracking/groups.svelte.js';
export const trackingOf = (app) => app.tracking ?? trackingFor(app);
// machine: the Machine panel's simulated knot timing for Knotting effects (machine/lane-events.svelte.js machineKnots:
// ready / verdict / text / fit), when present and published.
const machineMods = import.meta.glob('../machine/lane-events.svelte.js', { eager: true });
export const machineKnots = first(machineMods, 'machineKnots') ?? null;
// usage counters (app/usage.svelte.js noteUsage(app, kind)), when present.
const usageMods = import.meta.glob('../../app/usage.svelte.js', { eager: true });
export const noteUsage = (app, kind) => { try { first(usageMods, 'noteUsage')?.(app, kind); } catch { /* counters are best-effort */ } };
// review: the active device profile (range, speed) for Autorange (commands-range.js).
const profileMods = import.meta.glob('../review/logic/profiles.js', { eager: true });
export const activeProfile = first(profileMods, 'activeProfile') ?? null;
// tracking: accepting a ghost into an axis (Autorange gap fills).
const acceptMods = import.meta.glob('../tracking/accept.js', { eager: true });
export const acceptGhost = first(acceptMods, 'acceptGhost') ?? ((script) => ({ script, ats: [] }));
