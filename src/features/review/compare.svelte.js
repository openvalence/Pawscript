// Compare state: active axis vs a ghost. Instant in-browser numbers (analyze `compare`) plus, when the sidecar is
// there, the full `score` result over the window (paw-5fxv: no per-scene table, no spans sent). Difference markers go
// to reviewMarkers.diff.
import { rooted } from '../../lib/rooted.svelte.js';
import { untrack } from 'svelte';
import { compare } from '../../lib/analyze/index.js';
import { scoreRequest } from '../../lib/protocol.js';
import { slice } from '../../lib/core/script.js';
import { finalOf, CEILING } from '../../lib/finish.js';
import { scriptOf, same } from '../../lib/script-of.js';
import { spliceRange } from './logic/splice.js';
import { ghostAxis } from '../lanes/render.js';
import { undoAction } from './undo.js';
import { shapeScore, disagreements, mismatches, compareAsText } from './logic/compare.js';
import { reviewMarkers } from './markers.svelte.js';
import { trackingApi } from '../tracking/api.js';

const MAX_MARKERS = 400, instances = new WeakMap();
export const getCompare = (app, review) => { let c = instances.get(app); if (!c) { c = rooted(() => new Compare(app, review), app); instances.set(app, c); } return c; };   // paw-b7da: its own root

class Compare {
  ghostId = $state(null);
  scope = $state('all');                // 'all' | 'range'
  quick = $state.raw(null);             // analyze compare() result
  regions = $state.raw([]);             // worst-disagreement windows [{t0,t1,err,peak}]
  misses = $state.raw([]);              // unmatched turning points [{id,at,t0,t1,what}]
  score = $state.raw(null);             // sidecar { overall }
  scoreErr = $state('');
  scoreBusy = $state(false);
  busy = $state(false);
  #app; #timer = 0; #refs = 0;
  #ran = null;                          // what the numbers are of, as #scored
  #scored = null;                       // what score is of: [ghost id, ghost script, script, t0, t1]

  constructor(app) {
    this.#app = app;
  }

  /** The panel's effect: recompute (debounced) when the ghost, the script or the window changes. The panel owns it, not this store:
   *  an effect in the store's own root stopped running once its project was closed, and the numbers stood still in the next one. */
  watch() { if (!this.#same(this.#ran)) untrack(() => this.schedule()); }

  /** Panels call mount() / unmount() so nothing is computed while no compare view is open. */
  mount() { this.#refs++; this.schedule(true); return () => { this.#refs = Math.max(0, this.#refs - 1); if (!this.#refs) { clearTimeout(this.#timer); this.clearMarkers(); } }; }

  /** What is compared: the final of the active axis (what plays, as the lane's agreement strips diff it). */
  get script() { return finalOf(this.#app, this.#app.doc.activeAxis); }
  /** The ghosts of the active axis only: a roll lane is never compared with a stroke reference. */
  get ghosts() { const axis = this.#app.doc.activeAxis; return this.#app.doc.ghosts.filter((g) => ghostAxis(g) === axis && g.script?.length); }
  get ghost() { const gs = this.ghosts; return gs.find((g) => g.id === this.ghostId) ?? gs[0] ?? null; }
  /** [t0,t1] the comparison covers. */
  get window() {
    const app = this.#app, s = this.script, g = this.ghost, d = app.doc;
    const lo = Math.min(s[0]?.at ?? Infinity, g?.script?.[0]?.at ?? Infinity), hi = Math.max(s.at(-1)?.at ?? 0, g?.script?.at(-1)?.at ?? 0);
    if (this.scope === 'range' && d.range) return [d.range.t0, d.range.t1];
    return [Number.isFinite(lo) ? lo : 0, hi];
  }

  schedule(now = false) {
    clearTimeout(this.#timer);
    if (now) return this.run();
    this.busy = true;
    this.#timer = setTimeout(() => this.run(), 220);
  }
  #key() { const g = this.ghost; return [g?.id, g?.script, this.script, ...this.window]; }
  #same(k) { const n = this.#key(); return !!k && k.every((x, i) => x === n[i]); }
  run() {
    clearTimeout(this.#timer);
    this.#ran = this.#key();
    if (this.score && !this.#same(this.#scored)) this.score = null;   // a score is of one ghost, script and window
    const g = this.ghost, s = this.script;
    if (!g?.script?.length || !s.length) { this.quick = null; this.regions = []; this.misses = []; this.busy = false; this.#publish(); return; }
    const [t0, t1] = this.window;
    const q = compare(s, g.script, { t0, t1 });
    this.quick = q;
    this.misses = mismatches(q);
    this.regions = disagreements(s, g.script, t0, t1);
    this.busy = false;
    this.#publish();
  }
  #publish() {
    const diff = [...this.misses.map((m) => ({ id: m.id, t0: m.t0, t1: m.t1, what: m.what })), ...this.regions.map((r) => ({ id: `differs@${r.t0}`, t0: r.t0, t1: r.t1, what: 'differs' }))]
      .sort((a, b) => a.t0 - b.t0).slice(0, MAX_MARKERS);
    reviewMarkers.set({ diff });
  }
  clearMarkers() { reviewMarkers.set({ diff: [] }); }

  get rows() { return shapeScore(this.quick); }
  get scoreRows() { return shapeScore(this.score?.overall); }
  /** Sidecar available: Tauri host, or a backend that provides `score` (tests, the dev harness). */
  get sidecarReady() { return !!this.#app.backend?.score || (!!this.#app.backend?.isTauri && !!this.#app.backend?.sidecar && this.#app.sidecar !== 'off'); }

  async runScore() {
    const app = this.#app, g = this.ghost, s = this.script;
    if (!g?.script?.length || !s.length || this.scoreBusy) return;
    const [t0, t1] = this.window, k = this.#key();
    const req = scoreRequest({ candidate: s, reference: g.script, start_ms: t0, end_ms: t1, fps: app.doc.media?.fps });
    this.scoreBusy = true; this.scoreErr = ''; this.score = null;
    const task = app.task('Scoring against reference');
    try {
      let res;
      // the app: through tracking's job queue (one sidecar process at a time, a dying one is waited for)
      res = app.backend.isTauri ? await trackingApi(app).score(req) : app.backend.score ? await app.backend.score(req) : await app.backend.sidecar(req);
      const r = res?.result ?? res;
      if (res?.canceled) return;   // his own cancel (the queued job, the Track before it): no score and no error
      if (!this.#same(k)) this.scoreErr = 'The script, ghost or range changed while scoring. Run it again';   // queued behind a Track: its live trace changed the script
      else if (res?.error || !r?.overall) this.scoreErr = res?.error || 'The tracker returned no score';
      else { this.#scored = k; this.score = { overall: r.overall }; }
    } catch (e) { this.scoreErr = String(e?.message || e); }
    finally { task.end(); this.scoreBusy = false; }
  }

  /** Take the ghost's content over [t0,t1] into the points: spliced in with clean seams under the ceiling, one
   *  undo step. Refuses a span the ghost has no points in (it would delete yours and put nothing). */
  adopt(t0, t1) {
    const app = this.#app, g = this.ghost;
    if (!g?.script) return false;
    const axis = app.doc.activeAxis, base = scriptOf(app, axis), part = slice(g.script, t0, t1);
    if (!part.length) { app.toast('The ghost has no points there', 'quiet'); return false; }
    const next = spliceRange(base, t0, t1, part, { minGapMs: CEILING.minGapMs });
    if (same(next, base)) { app.toast('Your script already has these points', 'quiet'); return false; }   // a region that differs only by a modifier: no edit, so no Undo (it would take back the one before)
    app.edit('Adopt from ghost', axis, next);
    app.toast(`Adopted ${g.name} over ${((t1 - t0) / 1000).toFixed(1)} s`, 'ok', { action: undoAction(app) });
    return true;
  }
  asText() { return compareAsText(`${this.#app.doc.activeAxis} vs ${this.ghost?.name ?? ''}`, this.score ? this.scoreRows : this.rows); }
  destroy() { clearTimeout(this.#timer); this.clearMarkers(); }
}
