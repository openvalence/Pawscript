// Review state: one instance per `app` (getReview(app)), shared by every review panel and command.
// Owns the device profile choice and the problem list (incremental, debounced) the timeline, the lanes and the Points panel
// mark. Pure logic is in logic/*.js (node-tested).
import { rooted } from '../../lib/rooted.svelte.js';
import { untrack } from 'svelte';
import { findProblems } from '../../lib/analyze/index.js';
import { ProblemIndex, countBy, markerItems } from './logic/problems.js';
import { listProfiles, profileKey, activeProfile, strokeRangeOf, ceilingProfile, checkAgainst, GENERIC } from './logic/profiles.js';
import { reviewMarkers } from './markers.svelte.js';
import { clampView } from '../../lib/lane.js';
import { scriptOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live
import { finalOf, CEILING } from '../../lib/finish.js';   // Review checks what plays (the final) against the ceiling
import { cutsOf } from '../../lib/join.js';

const DEBOUNCE_MS = 140;
const instances = new WeakMap();

/** The one Review instance for this app. Also reachable as `app.review`. */
export function getReview(app) {
  let r = instances.get(app);
  if (!r) { r = rooted(() => new Review(app), app); instances.set(app, r); try { app.review = r; } catch { /* frozen app */ } }   // paw-b7da: its own root
  return r;
}

/** The speed (pos/s) at the top of the heat scale and of every speed color: the setting, 0 = the ceiling (lib/finish.js CEILING). */
export const heatMaxOf = (app) => +app.settings.get('review.heatmapMax', 0) || CEILING.maxSpeed;
/** Heatmap settings for any feature: { scale: name in analyze SCALES, max: pos/s at the top of the scale }. */
export function heatmapSettings(app) {
  return { scale: app.settings.get('review.heatmapScale', 'heat'), max: heatMaxOf(app) };
}

class Review {
  problems = $state.raw([]);          // every problem in scope (all severities), sorted by time
  selectedId = $state(null);
  statsScope = $state('all');         // the Statistics panel's span: 'all' | 'range' | 'selection' (Copy statistics reads it too)
  #app; #index; #timer = 0; #ctxVer = 0; #lastMedia = null; #stop;

  constructor(app) {
    this.#app = app;
    this.#index = new ProblemIndex((s, p, c) => findProblems(s, p, c));
    this.#stop = $effect.root(() => {
      $effect(() => {                                   // recompute (debounced) when anything the finder depends on changes
        const axes = Object.keys(app.doc.axes).map((a) => scriptOf(app, a)), active = app.doc.activeAxis, media = app.doc.media;
        this.profile; this.scope; this.checkDevice;
        void [app.doc.fx, app.doc.finish, app.doc.timeline, app.doc.shots];   // the final (what is checked) changes with its layers and the cuts
        void [app.settings.get('edit.cleanMicroMs'), app.settings.get('edit.cleanMicroPos')];   // the micro thresholds: a change re-checks
        if (media !== this.#lastMedia) { this.#lastMedia = media; this.#ctxVer++; }
        void axes; void active;
        untrack(() => this.schedule());
      });
      $effect(() => {                                   // markers for the timeline and status bar
        const list = this.problems, counts = countBy(list);
        untrack(() => reviewMarkers.set({ items: markerItems(list), counts }));
      });
    });
  }

  destroy() { this.#stop?.(); clearTimeout(this.#timer); reviewMarkers.set({ items: [], counts: { total: 0, error: 0, warn: 0, info: 0 }, diff: [], selectedId: null }); }

  // ---- device profile ----
  get customProfiles() { return this.#app.settings.get('review.profiles', []); }
  get profiles() { return listProfiles(this.customProfiles); }
  /** The active profile as run: includes the stroke window (`review.strokeMm`) for profiles with kinematics.strokeRange. */
  get profile() { return activeProfile(this.#app.settings); }
  /** Stroke window (mm) of the active profile; null when it has no strokeRange. */
  get strokeMm() { return strokeRangeOf(this.profile) ? this.profile.kinematics.strokeMm : null; }
  setStrokeMm(mm) { const id = this.profile.id; this.#app.settings.set('review.strokeMm', { ...this.#app.settings.get('review.strokeMm', {}), [id]: Math.round(mm) }); }
  get scope() { return this.#app.settings.get('review.scope', 'active'); }          // 'active' | 'all'
  /** Also check against the device profile (setting review.checkDevice, off by default): the script is held to the ceiling, the player fits the device. */
  get checkDevice() { return !!this.#app.settings.get('review.checkDevice', false); }
  /** The profile the problem finder runs against: the ceiling, or with the device check on the stricter of the two. */
  get checkProfile() { return checkAgainst(this.profile, ceilingProfile(CEILING), this.checkDevice); }
  setProfile(id) { this.#app.settings.set('review.profile', id); }
  /** Insert or replace a custom profile (by id) and optionally select it. */
  saveProfile(p, select = true) {
    const rest = this.customProfiles.filter((x) => x.id !== p.id);
    this.#app.settings.set('review.profiles', [...rest, p]);
    if (select) this.setProfile(p.id);
  }
  deleteProfile(id) {
    this.#app.settings.set('review.profiles', this.customProfiles.filter((x) => x.id !== id));
    if (this.profile.id === id || this.#app.settings.get('review.profile') === id) this.setProfile(GENERIC.id);
  }

  // ---- recompute ----
  schedule(immediate = false) {
    clearTimeout(this.#timer);
    const first = !this.#index.cache.size;
    if (immediate || first) this.recompute();
    else this.#timer = setTimeout(() => this.recompute(), DEBOUNCE_MS);
  }
  recompute() {
    clearTimeout(this.#timer);
    const app = this.#app, prof = this.checkProfile, set = app.settings;
    // the micro-glitch thresholds are the join cleanup's (settings edit.cleanMicroMs / edit.cleanMicroPos)
    const thresholds = { microGapMs: set?.get?.('edit.cleanMicroMs') ?? 60, microPos: set?.get?.('edit.cleanMicroPos') ?? 6 };
    const cuts = cutsOf(app.doc.shots || []);
    const key = profileKey(prof) + '|' + this.#ctxVer + '|' + thresholds.microGapMs + '/' + thresholds.microPos + '|' + cuts.join(',');
    const axes = this.scope === 'all' ? Object.keys(app.doc.axes) : [app.doc.activeAxis];
    for (const a of [...this.#index.cache.keys()]) if (!axes.includes(a)) this.#index.clear(a);
    const ctx = { mediaDurationMs: app.doc.media?.durationMs, thresholds, cuts };
    const all = [];
    for (const a of axes) {
      const s = finalOf(app, a);   // what plays and exports: the baked points through the layers (lib/finish.js)
      if (!s?.length) continue;
      all.push(...this.#index.update(a, s, prof, key, ctx));
    }
    all.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
    this.problems = all;
    if (this.selectedId && !all.some((p) => p.id === this.selectedId)) this.selectedId = null;
  }

  // ---- navigation ----
  /** Select a problem's points and bring it into view; the playhead stays. */
  jump(p) {
    const app = this.#app;
    if (p.axis !== app.doc.activeAxis) app.setActiveAxis(p.axis);
    app.select(p.ats ?? [], p.axis);
    this.selectedId = p.id; reviewMarkers.set({ selectedId: p.id });
    this.focusSpan(p.t0, p.t1, { seek: false });
  }
  /** Seek to t0 (opts.seek = false: the playhead stays) and scroll/zoom the shared view so [t0,t1] is visible. */
  focusSpan(t0, t1, { seek = true } = {}) {
    const app = this.#app;
    if (seek) app.player.seek(t0);
    const v = app.view, len = t1 - t0, pad = Math.max(1500, len * 0.25);
    if (t0 - pad < v.start || t1 + pad > v.start + v.span) {
      const span = Math.max(v.span, Math.min(len + pad * 2, app.durationMs));
      app.setView(clampView({ start: t0 - Math.max(0, span - len) / 2, span }, app.durationMs));
    }
  }
}
