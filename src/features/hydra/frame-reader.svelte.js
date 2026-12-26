// frame-reader.svelte.js -- one answer of the tracker per frame, for the views that show what a model sees on the frame on screen
// (HydraOverlay, FinderOverlay): asked once the paused picture rests REST_MS, the latest frame first, kept per frame (`cache` frames).
// Read-only: nothing here writes the project.
import { explain } from '../tracking/errors.js';

const REST_MS = 250;
const keyOf = (path, t) => path + '|' + Math.round(t);

export class FrameReader {
  tick = $state(0); busy = $state(false); err = $state('');
  #app; #request; #keep; #cache; #store = new Map(); #pending = null;   // store: key -> answer (an error is never kept: the next rest asks again)

  /** request(path, mid: a time inside the frame) -> the sidecar request (or a promise of it); keep(result) -> what is kept of the answer. */
  constructor(app, request, { keep = (r) => r, cache = 300 } = {}) { this.#app = app; this.#request = request; this.#keep = keep; this.#cache = cache; }

  /** The answer for the frame at t, or null. */
  at(t) { this.tick; const path = this.#app.doc.media?.path; return (path && this.#store.get(keyOf(path, t))) || null; }

  /** The body of an effect that runs while the view is on. */
  rest() {
    const app = this.#app, p = app.player, path = app.doc.media?.path, t = p.timeMs;
    // not while the tracker runs a job: every request would wait behind it in the one queue
    if (!path || p.playing || app.sidecar === 'busy' || this.#store.has(keyOf(path, t))) return;
    const h = setTimeout(() => this.#ask({ path, mid: t + (p.frameMs || 33) / 2, key: keyOf(path, t) }), REST_MS);
    return () => clearTimeout(h);
  }

  /** Read the frame on screen now, again when it was read before. */
  again() {
    const p = this.#app.player, path = this.#app.doc.media?.path, key = keyOf(path, p.timeMs);
    if (!path) return;
    this.#store.delete(key);
    this.#ask({ path, mid: p.timeMs + (p.frameMs || 33) / 2, key });
  }

  async #ask(q) {
    this.#pending = q;
    if (this.busy) return;   // the running one asks for the latest frame when it ends
    this.busy = true;
    try {
      while (this.#pending) {
        const { path, mid, key } = this.#pending;
        this.#pending = null;
        if (this.#store.has(key)) continue;
        const r = await this.#app.backend.sidecar(await this.#request(path, mid), {});
        if (r.canceled) continue;
        this.err = r.error ? explain(r.error).text.split(/\r?\n/)[0] : '';
        if (!r.error) { this.#store.set(key, this.#keep(r.result || {})); if (this.#store.size > this.#cache) this.#store.delete(this.#store.keys().next().value); }
        this.tick++;
      }
    } catch (e) { this.err = String(e?.message || e); } finally { this.busy = false; }
  }
}
