// frames.js -- exact video frames as bitmaps (the Groups tool's snap). get(ms) -> Promise<ImageBitmap | null>,
// peek(ms) -> bitmap | null, want([ms]) prefetches. A small pool of hidden <video> elements works through a priority
// queue in the background. (features/video/preview.js keeps only the newest request, which suits hover scrubbing but
// would drop a prefetch queue; its LRU is reused here.)

import { LRU } from '../video/preview.js';
import { seekTimeOf, makeClock } from '../video/frames.js';

const once = (el, ok) => new Promise((res, rej) => {
  const a = () => { el.removeEventListener('error', b); res(); }, b = () => { el.removeEventListener(ok, a); rej(new Error('video error')); };
  el.addEventListener(ok, a, { once: true }); el.addEventListener('error', b, { once: true });
});

/** url: playable media URL. player: {clock, startMs} read per request (app.player: its frame clock and where the file's first frame
 *  sits on the element's timeline), so app time ms reads the frame the player shows there. maxH caps the bitmap height (memory:
 *  max x w x h x 4 bytes). */
export function createFrames({ url, player, maxH = 540, max = 160, workers = 2 }) {
  const cache = new LRU(max);
  const waiting = new Map();      // element time (s) -> [resolve]
  let queue = [];                 // element times, most urgent first
  const els = [], busy = [];
  let dead = false;
  // paw-1hju: the clock's frame (frameAt: player.timeMs is the frame's start rounded to whole ms), sought where player.seekFrame seeks it
  // (the plain clock player of the dev pages has no clock: its frameMs as a constant one)
  const idx = (ms) => { const c = player.clock ?? makeClock({ fps: 1000 / (player.frameMs || 1000 / 30) }); return (seekTimeOf(c, c.frameAt(ms)) + (player.startMs || 0)) / 1000; };

  function video(i) {
    if (!els[i]) {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, preload: 'auto', playsInline: true, crossOrigin: 'anonymous' });
      v.src = url;
      els[i] = v;
    }
    return els[i];
  }
  async function grab(v, k) {
    if (v.readyState < 1) await once(v, 'loadedmetadata');
    v.currentTime = k;
    await once(v, 'seeked');
    const h = Math.min(maxH, v.videoHeight || maxH), w = Math.max(1, Math.round((h * v.videoWidth) / v.videoHeight));
    return createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  }
  async function work(i) {
    while (queue.length && !dead) {
      const k = queue.shift();
      if (!waiting.has(k)) continue;
      let bmp = cache.get(k) || null;
      if (!bmp) { try { bmp = await grab(video(i), k); } catch { bmp = null; } if (bmp && !dead) cache.set(k, bmp); }
      const rs = waiting.get(k) || [];
      waiting.delete(k);
      for (const r of rs) r(dead ? null : bmp);
    }
    busy[i] = false;
  }
  function pump() { for (let i = 0; i < workers; i++) if (!busy[i]) { busy[i] = true; work(i); } }
  function enqueue(ks, front) {
    const fresh = ks.filter((k) => !cache.has(k));
    for (const k of fresh) if (!waiting.has(k)) waiting.set(k, []);
    const s = new Set(fresh);
    queue = front ? [...fresh, ...queue.filter((k) => !s.has(k))] : [...queue, ...fresh.filter((k) => !queue.includes(k))];
    pump();
  }

  return {
    cache,
    /** The frame showing at ms (urgent: goes to the front of the queue). */
    get(ms) {
      const k = idx(ms), hit = cache.get(k);
      if (hit) return Promise.resolve(hit);
      return new Promise((res) => { enqueue([k], true); waiting.get(k).push(res); });
    },
    peek: (ms) => cache.get(idx(ms)) || null,
    /** Prefetch, in this order, behind anything already queued (front: ahead of it). */
    want(list, { front = false } = {}) { enqueue([...new Set(list.map(idx))], front); },
    get pending() { return waiting.size; },
    dispose() {
      dead = true; queue = [];
      for (const rs of waiting.values()) for (const r of rs) r(null);
      waiting.clear(); cache.clear();
      for (const v of els) if (v) { v.removeAttribute('src'); v.load(); }
    },
  };
}
