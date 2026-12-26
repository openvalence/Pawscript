// fitpool.js -- paw-g5hio: what a compose lacks (stroke-shape.js askFits: the fit of each half-stroke, most of a long shot's first compose)
// fitted by a few workers. A compose itself stays on the window's thread: it reads the run's tracked points, tens of MB a copy would carry.
import { keepFits } from '../../lib/stroke-shape.js';

const CHUNK = 128, WORKERS = 3;   // fits a message (about 10 ms): a newer pick waits no longer than that for the older one's
const newWorker = () => new Worker(new URL('./fit.worker.js', import.meta.url), { type: 'module' });

/** -> {on(): fits can be made elsewhere, fit(need, rank) -> Promise: done, or the workers failed (the compose then makes them itself)}.
 *  The highest rank goes first, of equals the newest. make: tests pass their own; none (no Worker): never on. */
export function createFitPool(make = typeof Worker === 'undefined' ? null : newWorker) {
  let jobs = [], idle = [], all = [], failed = !make;
  const fail = () => { failed = true; all.forEach((w) => w.terminate?.()); all = []; idle = []; const j = jobs; jobs = []; j.forEach((x) => x.done()); };
  const pump = () => {
    while (idle.length) {
      const j = jobs.filter((x) => x.i < x.keys.length).reduce((a, b) => (!a || b.rank >= a.rank ? b : a), null);
      if (!j) return;
      const w = idle.pop(), keys = j.keys.slice(j.i, j.i + CHUNK);
      j.i += CHUNK; j.out++;
      w.onmessage = ({ data }) => {
        keepFits(keys, data);
        idle.push(w);
        if (!--j.out && j.i >= j.keys.length) { jobs = jobs.filter((x) => x !== j); j.done(); }
        pump();
      };
      w.postMessage(keys.map((k) => j.need.get(k)));
    }
  };
  return {
    on: () => !failed,
    fit(need, rank = 0) {
      if (failed || !need.size) return Promise.resolve();
      if (!all.length) try { all = Array.from({ length: WORKERS }, make); idle = [...all]; all.forEach((w) => { w.onerror = fail; }); } catch { fail(); return Promise.resolve(); }
      const keys = [...need.keys()], same = jobs.find((j) => keys.every((k) => j.need.has(k)));
      if (same) { same.rank = Math.max(same.rank, rank); return same.p; }   // (the row being drawn is the one he rests on)
      const j = { need, keys, i: 0, out: 0, rank };
      j.p = new Promise((done) => { j.done = done; });
      jobs.push(j); pump();
      return j.p;
    },
  };
}
export const fitPool = createFitPool();
