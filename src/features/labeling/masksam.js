// The SAM node's line to the sidecar (nodes/map.js samNode): the existing `segment` request (PROTOCOL v4.25, the Groups tool's
// grow brush uses it; prompted SAM 2 on an image path or a video frame), never a second model. Answers are cached by
// (picture id, prompt), the candidates kept so a change of "Take" needs no new request. Each SAM node has its own request line
// per picture (its `slot`): a newer ask replaces the older one not sent yet, one request at a time. A chain edit (edit()) holds
// the sending until SAM_DEBOUNCE_MS after the last edit (a drag upstream sends once, on release); any other ask (the next pass of
// a node, a node after an answered one, another picture) goes out at once. A line whose asks are all answered changes identity
// (its picture's view too), so the graph's cache keys change on that picture only and only what reads that line runs again.
// The next request: the lowest rank (rank(picture id): the picture on screen, then the visible ones), the picture of the last
// request first (its embedding is warm in the sidecar), then the oldest ask.

import { decodeMask, encodeMask } from '../tracking/groups.js';
import { segmentRequest } from '../../lib/protocol.js';
import { samPick } from '../../lib/graph/nodes/map.js';

export const SAM_DEBOUNCE_MS = 400;
export const MASK_W = 320;
export const ERROR_MS = 15000;   // a refusal is asked again after this (the sidecar may be back, the card free)

/** A prompt's mask (the refine pass) as the request's {w, h, rle}; one encoding per map. */
const encoded = new WeakMap();
const maskOfPrompt = (m) => { if (!m) return null; if (!encoded.has(m)) encoded.set(m, encodeMask({ w: m.w, h: m.h, a: m.v })); return encoded.get(m); };
/** The cache key of one prompt on one picture. */
export const samKey = (picture, prompt) => `${picture.id}|${JSON.stringify([prompt.pos, prompt.neg, prompt.box, prompt.mask ? maskOfPrompt(prompt.mask) : null])}`;

/** The line itself, plain: a subclass declares version (bumped on each answered line), pending (prompts waiting or out) and error (the
 *  last refusal, '' after an answer): state in the window (masksam.svelte.js), a message from the worker (chainworker.js). */
export class SamCore {
  rank = () => 0;                   // picture id -> its send priority, lower first
  #cache = new Map();               // key -> {cands: [{map, score, area}]} | {error}
  #last = new Map();                // picture id | slot -> the node's last merged result there
  #want = new Map();                // picture id | slot -> {picture, prompts, line}
  #ver = new Map();                 // picture id, picture id | slot -> lines answered there
  #views = new Map(); #lines = new Map();
  #timer = 0; #quiet = false; #running = false; #at = '';
  sending = Promise.resolve();      // the sending in progress (tests await it)

  /** job(request) -> Promise<{result?, error?, canceled?}> (the app's tracker queue); wait(fn, ms) schedules (tests pass their own). */
  constructor(job, { wait = (f, ms) => setTimeout(f, ms), clear = (t) => clearTimeout(t) } = {}) { this.job = job; this.wait = wait; this.clearWait = clear; }

  /** What the SAM nodes read on one picture ({id, image} | {id, video, t}): line(slot) -> {ask(prompts, pick), keep(merged)}, the
   *  same object until an answer for that line lands. The view changes with any answered line of its picture. */
  view(picture) {
    if (!picture?.id || !(picture.image || picture.video)) return null;
    const k = `${picture.id}@${this.#ver.get(picture.id) || 0}`;
    let v = this.#views.get(k);
    if (!v) {
      if (this.#views.size > 256) this.#views.clear();
      v = Object.freeze({ line: (slot) => this.#line(picture, slot) });
      this.#views.set(k, v);
    }
    return v;
  }
  #line(picture, slot) {
    const line = `${picture.id}|${slot}`, k = `${line}@${this.#ver.get(line) || 0}`;
    let l = this.#lines.get(k);
    if (!l) {
      if (this.#lines.size > 1024) this.#lines.clear();
      l = Object.freeze({ ask: (prompts, pick) => this.#ask(picture, prompts, pick, line), keep: (merged) => this.#last.set(line, merged) });
      this.#lines.set(k, l);
    }
    return l;
  }
  /** Whether a picture has prompts waiting or out. */
  busy(id) { return this.waiting.includes(id); }
  /** The pictures with prompts waiting or out. */
  get waiting() { return [...new Set([...this.#want.values()].map((w) => w.picture.id))]; }
  /** The chain changed: asks wait until SAM_DEBOUNCE_MS after the last edit. */
  edit() { this.#quiet = true; this.#kick(SAM_DEBOUNCE_MS); }
  #kick(ms) {
    this.clearWait(this.#timer);
    this.#timer = this.wait(() => { this.#quiet = false; if (!this.#running) this.sending = this.#send(); }, ms);
  }
  #ask(picture, prompts, pick, line) {
    const now = Date.now();
    const got = prompts.map((p) => { const k = samKey(picture, p), g = this.#cache.get(k); if (g?.error && now - g.at > ERROR_MS) { this.#cache.delete(k); return undefined; } return g; });
    const bad = got.find((g) => g?.error);
    if (bad) return { error: bad.error, last: this.#last.get(line) };
    if (got.every(Boolean)) {
      const answers = got.map((g) => { const k = samPick(g.cands, pick); return k >= 0 ? { map: g.cands[k].map, score: g.cands[k].score, cands: g.cands } : null; });   // cands: the node may choose another
      return { answers };
    }
    this.#want.set(line, { picture, prompts: prompts.filter((p, i) => !got[i]), line });
    // ask runs inside a node's derived evaluation: state is never written here, only after it
    queueMicrotask(() => { this.pending = [...this.#want.values()].reduce((n, w) => n + w.prompts.length, 0); });
    if (!this.#quiet) this.#kick(0);
    return { pending: true, last: this.#last.get(line) };
  }
  #next() {
    let best = null, bk = Infinity;
    for (const w of this.#want.values()) { const k = 2 * this.rank(w.picture.id) + (w.picture.id === this.#at ? 0 : 1); if (k < bk) { best = w; bk = k; } }
    return best;
  }
  /** A line is answered (or refused): it and its picture's view change identity. */
  #done(w) {
    if (this.#want.get(w.line) === w) this.#want.delete(w.line);
    for (const k of [w.picture.id, w.line]) this.#ver.set(k, (this.#ver.get(k) || 0) + 1);
    this.version++;
  }
  async #send() {
    this.#running = true;
    try {
      for (let w; !this.#quiet && (w = this.#next()); ) {
        const p = w.prompts.find((q) => !this.#cache.has(samKey(w.picture, q)));
        if (!p) { this.#done(w); continue; }
        const src = w.picture.image ? { image: w.picture.image } : { video: w.picture.video, t_ms: w.picture.t };
        this.#at = w.picture.id;
        let r;
        try { r = await this.job(segmentRequest({ ...src, pos: p.pos, neg: p.neg, box: p.box, mask: maskOfPrompt(p.mask), mask_w: MASK_W })); } catch (e) { r = { error: String(e?.message || e) }; }
        const masks = r?.result?.masks;
        if (r?.canceled) { if (this.#want.get(w.line) === w) this.#want.delete(w.line); continue; }
        this.pending = Math.max(0, this.pending - 1);
        if (r?.error || !masks?.length) {
          const why = String(r?.error || 'SAM returned nothing').split(/\r?\n/)[0].slice(0, 120);
          this.#cache.set(samKey(w.picture, p), { error: why, at: Date.now() }); this.error = why;
          this.#done(w);
          continue;
        }
        this.#cache.set(samKey(w.picture, p), { cands: masks.map((x) => { const m = decodeMask(x.mask); return { map: { w: m.w, h: m.h, v: m.a, cell: 1 }, score: x.score, area: x.area }; }) });
        this.error = '';
        if (w.prompts.every((q) => this.#cache.has(samKey(w.picture, q)))) this.#done(w);
      }
    } finally { this.#running = false; if (!this.#want.size) this.pending = 0; }
  }
  /** Forget the answers (the view closed). */
  clear() { this.#cache.clear(); this.#last.clear(); this.#want.clear(); this.#ver.clear(); this.#views.clear(); this.#lines.clear(); this.clearWait(this.#timer); this.#quiet = false; this.pending = 0; }
}
