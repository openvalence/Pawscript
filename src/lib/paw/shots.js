// shots.js -- a bean's perceptual layer (OpenValence/Paw spec/bean.md "Shots"): fingerprint.shots of the open video, so
// a player finds the bean for a trimmed, letterboxed, re-encoded or slowed copy. The cuts are the project's Shots row
// (his corrected cuts), else the sidecar's cut detector; the frames at 25 / 50 / 75 % of each shot come from the sidecar
// (gray_frames: 8-bit gray, 128 px wide, CPU) and are hashed here with the vendored frameHash, the one implementation.
// The hashes are kept per video and time in IndexedDB (the shot-link scan's store, so Clean project drops them too).
import { shotTimes, frameHash, validateBean, SHOTS } from './vendor/paw.js';
import { scanCacheGet, scanCachePut } from '../../features/tracking/shot-scan.js';
import { scenesRequest } from '../protocol.js';

export const SHOT_WIDTH = 128;   // PawPlayer hashes at 128 px wide too
const START_TIMEOUT_MS = 30_000;

/** The cuts of the project's shots [{start_ms}]: from 0, ascending, below durationMs. null when it has none. */
export function cutsOfShots(shots, durationMs) {
  if (!shots?.length) return null;
  const out = [0];
  for (const s of shots) { const t = Math.round(s.start_ms); if (t > out.at(-1) && t < durationMs) out.push(t); }
  return out;
}

/** At most `max` shots: the cut that ends the shortest shot goes first (spec/bean.md), the first such on a tie. */
export function capCuts(cuts, max = SHOTS.max) {
  const c = cuts.slice();
  // ponytail: O(n^2) rescan per removal; fine for a few thousand cuts, a heap if a video ever has tens of thousands
  while (c.length > max) {
    let k = 1;
    for (let i = 2; i < c.length; i++) if (c[i] - c[i - 1] < c[k] - c[k - 1]) k = i;
    c.splice(k, 1);
  }
  return c;
}

/** The sidecar's gray frames {w, h, gray: base64, back to back} -> their dct64 hashes, in order. */
export function hashFrames({ w, h, gray }) {
  const b = Uint8Array.from(atob(gray), (ch) => ch.charCodeAt(0)), n = w * h, out = [];
  if (!(n > 0) || b.length % n) throw new Error('the frames are not whole');
  for (let o = 0; o < b.length; o += n) out.push(frameHash(b.subarray(o, o + n), w, h));
  return out;
}

/** {hash, cuts, h} from the cuts and a hash per time; checked as a reader checks it (throws PawError). */
export function shotsLayer(cuts, durationMs, hashAt) {
  const shots = { hash: 'dct64', cuts, h: shotTimes(cuts, durationMs).map((ts) => ts.map(hashAt)) };
  validateBean({ format: 'bean', version: 1, fingerprint: { durationMs, fps: [1, 1], shots }, documents: [{ apply: 'add', paw: { format: 'paw', version: 1, channels: {} } }] });
  return shots;
}

const cacheKey = (m, durationMs) => `dct64|${m.path}|${m.size ?? ''}|${durationMs}`;
const firstLine = (e) => String(e?.message || e || '').split('\n')[0];

/** fingerprint.shots of the open video. Never throws: {shots} or {why} (a few words why there are none).
 *  cache: {get(key), put(key, value)} (default IndexedDB). */
export async function videoShots(app, durationMs, { cache = { get: scanCacheGet, put: scanCachePut } } = {}) {
  const m = app.doc.media, be = app.backend;
  if (!m?.path || !(durationMs > 0)) return { why: 'no video' };
  let task = null;
  try {
    const run = async (req, label) => {
      if (typeof be.sidecar !== 'function') throw new Error('no tracker');
      if (app.sidecar === 'busy') throw new Error('the tracker is busy');
      task ??= app.task?.(label);
      task?.label?.(label);
      const r = await be.sidecar(req, { startTimeoutMs: START_TIMEOUT_MS, onEvent: (e) => { if (e.type === 'progress' && e.total) task?.update(e.done, e.total); } });
      if (!r?.result) throw new Error(r?.canceled ? 'canceled' : r?.error || 'no result');
      return r.result;
    };
    let cuts = cutsOfShots(app.doc.shots, durationMs);
    if (!cuts) cuts = cutsOfShots((await run(scenesRequest(m.path, {}), 'Finding cuts')).scenes, durationMs) ?? [0];
    cuts = capCuts(cuts);
    const key = cacheKey(m, durationMs), known = { ...((await cache.get(key)) || {}) };
    const missing = [...new Set(shotTimes(cuts, durationMs).flat())].filter((t) => !known[t]);
    if (missing.length) {
      const hs = hashFrames(await run({ cmd: 'gray_frames', video: m.path, times: missing, width: SHOT_WIDTH }, 'Hashing shots'));
      if (hs.length !== missing.length) throw new Error('frames missing');
      missing.forEach((t, i) => { known[t] = hs[i]; });
      await cache.put(key, known);
    }
    return { shots: shotsLayer(cuts, durationMs, (t) => known[t]) };
  } catch (e) {
    return { why: firstLine(e) };
  } finally { task?.end(); }
}

/** A fingerprint with the open video's shots when they can be had: {fp, why} (why: null, or why it has none). */
export async function withShots(app, fp) {
  if (!fp) return { fp, why: null };
  const r = await videoShots(app, fp.durationMs);
  return r.shots ? { fp: { ...fp, shots: r.shots }, why: null } : { fp, why: r.why };
}

/** One quiet line for an export's toast when the bean went out without shots ('' when it has them). */
export const noShotsLine = (why) => (why ? `The bean has no shot hashes (${why}), so a player can't match it to a trimmed copy of the video` : '');
