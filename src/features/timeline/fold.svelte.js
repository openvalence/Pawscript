// fold.svelte.js -- Fold held frames (setting timeline.foldHeld): the Player lands seeks, scrubs, frame steps and snapping only on
// frames with a new drawing (lib/fold.js); nothing is retimed. The held frames come from the pixel pass (sidecar pixel_pass:
// per frame the 99th percentile gray difference to the frame before on thumbnails, loops.held_from_diffs; CPU, no ML, one
// small decode of the video). With Fold on, the pass runs once over the whole video. Kept per video for the session (memory).
import { untrack } from 'svelte';
import { rooted } from '../../lib/rooted.svelte.js';
import { pixelPassRequest } from '../../lib/protocol.js';
import { trackingFor } from '../tracking/tracking.svelte.js';

const found = new Map();   // video path -> the drawings' times (ms); [] = nothing held

/** A pass's result -> the times of its frames with a new picture; [] when it found no held frame. */
export function drawTimes(r) {
  const t = r?.t, n = r?.held?.new;
  if (!t?.length || !n?.length || !(r.held.ratio > 0)) return [];
  return t.filter((_, i) => n[i]);
}

class Fold {
  version = $state(0);
  #asked = new Set();
  constructor(app) {
    this.app = app;
    $effect(() => this.apply());
  }
  get on() { return !!this.app.settings.get('timeline.foldHeld', false); }
  apply() {
    this.version;
    const app = this.app, p = app.player, path = app.doc?.media?.path, on = this.on;
    if (!p?.setFold) return;
    p.clock;   // a new video or frame table: the player let go of the drawings (Player #reset), set them again
    untrack(() => {
      if (!on || !path) return p.setFold(null);
      const d = found.get(path);
      if (d) return p.setFold(d);
      p.setFold(null);
      this.#find(path);
    });
  }
  async #find(path) {
    if (this.#asked.has(path)) return;
    this.#asked.add(path);
    const app = this.app, dur = app.player?.durationMs || app.doc.media?.durationMs || 0;
    if (!(dur > 0)) { this.#asked.delete(path); return; }
    const r = await trackingFor(app).job('pixel_pass', pixelPassRequest(path, 0, dur, {}), { title: 'Finding held frames', range: { t0: 0, t1: dur } });
    if (!r.result) { this.#asked.delete(path); if (r.error) app.toast(`Fold held frames: ${String(r.error).split('\n')[0]}`, 'warn'); return; }
    const d = drawTimes(r.result);
    found.set(path, d);
    this.version++;
    if (app.doc?.media?.path !== path) return;
    const held = d.length ? r.result.t.length - d.length : 0;
    app.toast(held ? `Fold: ${held} held frames skipped` : 'No held frames found in this video', 'quiet');
  }
}

const stores = new WeakMap();
/** The fold for an app (made at boot, timeline/boot.js, so it applies in every mode). */
export function foldOf(app) {
  let s = stores.get(app);
  if (!s) { s = rooted(() => new Fold(app), app); stores.set(app, s); }
  return s;
}
