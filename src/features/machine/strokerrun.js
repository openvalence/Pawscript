// strokerrun.js -- the Stroker's solutions while the app runs: a script is solved in chunks (stim.js solveChunk) on a few
// threads, what is on screen first, kept per chunk by everything it depends on (an edited stretch costs its own chunks only);
// the view reads the same sections in playback, on a seek and in a loop. Without Worker (tests, an old shell): the same jobs
// in slices on this thread. No DOM.
import { setupOf, solveChunk, solveMoment, restOf, rimAt, spanOf, pointsOf, emptyResult, putChunk, sectionAt, fadeTo, CHUNK, LEAD, SPEEDS } from './stim.js';

export const FAST = Object.freeze({ layers: 2, res: 0.7 });   // the coarse mesh for a slow PC: about half the time, the number 1-8 % off
const FRAME_BYTES = 160e6;   // sections kept (about 40 minutes of script); beyond it the farthest from the playhead go

/** The jobs' side (a worker or this thread): serve(post) -> receive(message). {id, job, key, setup, fast, sc, k | t | v} or {cancel: id}. */
export function serve(post) {
  let su = null, suKey = '', chain = Promise.resolve();
  const off = new Set();
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  async function run(m) {
    if (off.delete(m.id)) return;
    const t0 = performance.now();
    try {
      if (m.key !== suKey) { su = setupOf(m.setup, m.fast ? FAST : {}); suKey = m.key; }
      const M = su.soft.mesh, meta = { nc: M.nc, m: M.m, rest: Float32Array.from(M.X) };   // rest: the section unstressed (the picture's material lines)
      if (m.job === 'moment') { const F = Object.assign(restOf(su, m.sc, m.t), meta); post({ id: m.id, quick: F }); }
      let out;
      if (m.job === 'rim') { await breathe(); out = rimAt(su, m.v); } else {
        const it = m.job === 'chunk' ? solveChunk(su, m.sc, m.k, { frames: m.frames }) : solveMoment(su, m.sc, m.t);
        let x = it.next(), last = performance.now();
        while (!x.done) {
          if (performance.now() - last > 12) { await breathe(); last = performance.now(); if (off.delete(m.id)) { post({ id: m.id, canceled: true }); return; } }
          x = it.next();
        }
        out = x.value;
        const F = m.job === 'chunk' ? out.frames : out; if (F) Object.assign(F, meta);
      }
      post({ id: m.id, out, ms: performance.now() - t0 });
    } catch (e) { post({ id: m.id, error: String(e?.message || e) }); }
  }
  return (m) => { if (m.cancel) off.add(m.cancel); else chain = chain.then(() => run(m)); };
}

/** How many threads: a third of the PC's, 1 .. 6 (the video, the tracker and the rest of the app keep theirs). */
export const threads = (cores = globalThis.navigator?.hardwareConcurrency || 4) => Math.max(1, Math.min(6, Math.floor(cores / 3)));
const bitrev = (i, bits) => { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); return r; };

export class SleeveRunner {
  /** changed(): something new to show. workers: how many (0: this thread). */
  constructor({ changed = () => {}, workers = typeof Worker === 'undefined' ? 0 : threads() } = {}) {
    this.changed = changed; this.tracks = new Map(); this.cache = new Map(); this.seq = 0; this.head = { t: 0, a: 0, b: 0 }; this.closed = false; this.pace = 0; this.detail = 'auto';
    this.pool = Array.from({ length: Math.max(1, workers) }, () => ({ w: null, job: null }));
    this.inline = !workers;
  }
  #start(p) {
    if (p.w) return;
    const got = (m) => this.#got(p, m);
    const own = () => { const s = serve((m) => got(m)); p.w = { postMessage: (m) => setTimeout(() => s(m), 0), terminate() {} }; };
    if (this.inline) { own(); return; }
    try {
      const w = new Worker(new URL('./stroker.worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => got(data);
      w.onerror = (e) => { console.warn('[stroker] the solver thread did not start, on the main thread:', e?.message || e); w.terminate(); own(); const j = p.job; p.job = null; if (j) this.#send(p, j); };
      p.w = w;
    } catch { own(); }
  }
  get fast() { return this.detail === 'fast' || (this.detail === 'auto' && this.pace > 1.1 * this.pool.length); }
  /** What to solve under a name: setup (stim.js setupOf's argument) or null, the script's points; frames: sections for the view too. */
  set(name, setup, sc, { frames = true } = {}) {
    const base = setup && JSON.stringify(setup), old = this.tracks.get(name), key = setup && (this.fast ? 'f' : '') + base;
    if (!setup) { if (old) { this.tracks.delete(name); this.#drop(); } return; }
    if (old && old.key === key && old.sc === sc) return;
    const T = { name, base, key, setup, sc, frames, res: emptyResult(sc), keys: [], moment: old?.moment, rim: old?.key === key ? old.rim : new Map() };
    for (let i = 0; i < T.res.n; i++) {
      const k = T.res.k0 + i, id = `${key}|${k}|${pointsOf(sc, k).map((p) => p.at + ',' + p.pos).join(';')}`;
      T.keys.push(id);
      const c = this.cache.get(id); if (c) putChunk(T.res, k, c.row);
    }
    this.tracks.set(name, T); this.#drop(); this.#pump();
  }
  /** Where the view is: the playhead and the visible range (ms). */
  at(t, a = t, b = t) { this.head = { t, a, b }; this.#pump(); }
  result(name) { return this.tracks.get(name)?.res || null; }
  /** The section at t, for the picture and the live numbers -> {X (z less the drive), P, drive, air, rows, nc, m, state: 'solved' |
   *  'moment' (solved for this moment alone) | 'near' (on its way: the wall at rest there, or the last one)} or null. */
  section(name, t, out) {
    const T = this.tracks.get(name); if (!T) return null;
    t = T.res.n ? Math.min((T.res.k0 + T.res.n) * CHUNK - 1, Math.max(T.res.t0, t)) : 0;   // (before and after the script the sleeve stands)
    const k = Math.floor(t / CHUNK), F = this.#frames(T, k);
    if (F) {
      sectionAt(F, t, out);
      const into = t - (k + 1) * CHUNK + LEAD, N = into > 0 ? this.#frames(T, k + 1) : null;
      if (N) fadeTo(out, sectionAt(N, t, (this.tmp ||= {})), into / LEAD);
      out.nc = F.nc; out.m = F.m; out.rest = F.rest; out.state = 'solved'; T.moment = null; return out;
    }
    if (!T.moment || T.moment.key !== T.key || T.moment.sc !== T.sc || Math.abs(T.moment.t - t) > 2) {
      if (!T.moment?.busy || T.moment.key !== T.key || T.moment.sc !== T.sc) T.moment = { key: T.key, sc: T.sc, t, F: T.moment?.F || null, busy: true, sent: false };
      this.#pump();
    }
    const M = T.moment.F; if (!M) return null;
    sectionAt(M, M.t0, out); out.nc = M.nc; out.m = M.m; out.rest = M.rest; out.state = Math.abs(T.moment.t - t) <= 2 && !T.moment.busy ? 'moment' : 'near'; return out;
  }
  /** The rim's readings against stroke speed on this sleeve: [[mm/s, [steady, rub, catch]], ...] as they come in. */
  rim(name) { const T = this.tracks.get(name); if (!T) return []; if (!T.wantRim) { T.wantRim = true; this.#pump(); } return SPEEDS.filter((v) => T.rim.has(v)).map((v) => [v, T.rim.get(v)]); }
  #frames(T, k) { const c = this.cache.get(T.keys[k - T.res.k0]); return c?.frames || null; }

  /** The next job, best first, not yet running. */
  #next() {
    const busy = new Set(this.pool.map((p) => p.job?.tag).filter(Boolean)), { t, a, b } = this.head;
    let best = null, bs = Infinity;
    const offer = (score, tag, msg) => { if (score < bs && !busy.has(tag)) { bs = score; best = { score, tag, ...msg }; } };
    for (const T of this.tracks.values()) {
      const kp = Math.floor(t / CHUNK), side = T.name === 'main' ? 0 : 0.5, bits = Math.ceil(Math.log2(Math.max(2, T.res.n)));
      if (T.moment && !T.moment.sent && !this.#frames(T, kp)) offer(-1, `m|${T.key}|${T.moment.t}`, { T, M: T.moment, msg: { job: 'moment', t: T.moment.t, sc: pointsOf(T.sc, Math.floor(T.moment.t / CHUNK)) } });
      for (let i = 0; i < T.res.n; i++) {
        const k = T.res.k0 + i, d = k - kp, c = this.cache.get(T.keys[i]), near = d >= -1 && d <= 2;
        if (c && (c.bad || c.frames || !T.frames || !near)) continue;
        const score = side + (d === 0 ? 0 : d > 0 && d <= 2 ? d : d === -1 ? 3 : k * CHUNK < b && (k + 1) * CHUNK > a ? 10 + Math.abs(d) : 1e4 + bitrev(i, bits));
        if (score < bs) offer(score, T.keys[i], { T, msg: { job: 'chunk', k, frames: T.frames, sc: null } });
      }
      if (T.wantRim) for (const v of SPEEDS) if (!T.rim.has(v)) offer(5000 + side + v / 1e4, `r|${T.key}|${v}`, { T, msg: { job: 'rim', v, sc: null } });
    }
    return best;
  }
  /** Nothing new is started while no view of it is on screen; the chunks running end. */
  rest(on) { if (this.resting === on) return; this.resting = on; this.#pump(); }
  #pump() {
    if (this.closed || this.resting) return;
    for (;;) {
      const j = this.#next(); if (!j) return;
      let p = this.pool.find((x) => !x.job);
      if (!p) {   // what the view waits for goes before what it does not
        if (j.score > 0.5) return;
        p = this.pool.reduce((a, x) => (x.job.score > a.job.score ? x : a)); if (p.job.score <= 3 || p.job.off) return;
        p.job.off = true; p.w.postMessage({ cancel: p.job.id }); return;   // (it answers, then the pump runs again)
      }
      this.#start(p); this.#send(p, j);
    }
  }
  #send(p, j) {
    const { T, msg } = j; j.id ||= ++this.seq; p.job = j; if (j.M) j.M.sent = true;
    p.w.postMessage({ id: j.id, key: T.key, setup: T.setup, fast: T.key[0] === 'f', ...msg, sc: msg.sc || (msg.job === 'chunk' ? pointsOf(T.sc, msg.k) : null) });
  }
  #got(p, m) {
    const j = p.job; if (!j || m.id !== j.id || this.closed) return;
    const { T } = j, live = this.tracks.get(T.name);
    if (m.quick) { if (j.M === live?.moment) j.M.F = m.quick; this.changed(); return; }
    p.job = null;
    if (m.error) { console.warn('[stroker] solver:', m.error); if (j.msg.job === 'chunk') this.cache.set(j.tag, { row: new Float32Array(0), frames: null, bad: true }); }   // (not asked again)
    else if (!m.canceled) {
      if (j.msg.job === 'chunk') {
        this.pace = this.pace ? this.pace * 0.7 + 0.3 * (m.ms / CHUNK) * (T.key[0] === 'f' ? 2 : 1) : (m.ms / CHUNK) * (T.key[0] === 'f' ? 2 : 1);
        this.cache.set(j.tag, { row: m.out.row, frames: m.out.frames, k: j.msg.k });
        for (const x of this.tracks.values()) if (x.keys[j.msg.k - x.res.k0] === j.tag) putChunk(x.res, j.msg.k, m.out.row);   // (the panel and the lane may want the same one)
        this.#evict();
        if (this.fast !== (T.key[0] === 'f')) { const all = [...this.tracks.values()]; for (const x of all) this.set(x.name, x.setup, x.sc, { frames: x.frames }); }
      } else if (j.msg.job === 'rim') { if (live?.key === T.key) live.rim.set(j.msg.v, m.out); }
      else { j.M.busy = false; if (j.M === live?.moment) j.M.F = m.out; }
      this.changed();
    }
    this.#pump();
  }
  /** Jobs nobody waits for any more. */
  #drop() { for (const p of this.pool) { const j = p.job, T = j && this.tracks.get(j.T.name); if (j && !j.off && (!T || (j.msg.job === 'chunk' ? !T.keys.includes(j.tag) : j.msg.job === 'rim' ? T.key !== j.T.key : T.moment !== j.M))) { j.off = true; p.w.postMessage({ cancel: j.id }); } } }
  #evict() {
    let bytes = 0; const L = [], kp = this.head.t / CHUNK, used = new Set([...this.tracks.values()].flatMap((T) => T.keys));
    for (const [id, c] of this.cache) if (c.frames) { bytes += c.frames.X.byteLength + c.frames.P.byteLength + c.frames.rows.byteLength; L.push([used.has(id) ? Math.abs(c.k - kp) : 1e6, id, c]); }
    if (bytes > FRAME_BYTES) { L.sort((x, y) => y[0] - x[0]); for (const [, , c] of L) { bytes -= c.frames.X.byteLength + c.frames.P.byteLength + c.frames.rows.byteLength; c.frames = null; if (bytes < FRAME_BYTES * 0.85) break; } }
    if (this.cache.size > 6000) for (const id of this.cache.keys()) { if (!used.has(id)) this.cache.delete(id); if (this.cache.size < 5000) break; }
  }
  close() { this.closed = true; for (const p of this.pool) { p.w?.terminate(); p.w = null; p.job = null; } this.cache.clear(); this.tracks.clear(); }
}

let shared = null, users = 0;
/** One runner for the app (the panel, the strip beside the video and the lane show one solution): take() .. release(). show(false): this
 *  view is not on screen now (the Projects page is over it, another area is maximized); with none on screen the solver rests. */
export function takeRunner(changed) {
  if (!shared) { shared = new SleeveRunner({ changed: () => { for (const f of shared.subs) f(); } }); shared.subs = new Set(); shared.away = new Set(); }
  users++; shared.subs.add(changed); const r = shared, look = () => r.rest(r.away.size === r.subs.size);
  look();
  return { r, show(v) { r.away[v ? 'delete' : 'add'](changed); look(); }, release() { r.subs.delete(changed); r.away.delete(changed); look(); if (--users === 0) { r.close(); shared = null; } } };
}
