// Scratch pictures of the mask chain view: images and video frames dropped in to run the head on, outside the dataset (never
// labeled, never trained on, never in a project). Pure (test/painter-mask-tests.test.mjs); masktests.svelte.js holds them.
// Stored per app in settings 'labeling.scratch' by path: [{id, kind: 'image', path} | {id, kind: 'frame', video, t}].

import { IMAGE_EXTS } from './labels.js';
import { VIDEO_EXT } from '../../app/project-logic.js';
import { MAX_TESTS } from './masktests.js';

export const MAX_SCRATCH = MAX_TESTS;
export const SAMPLE_N = 8;
export const CHANGE_SHARE = 0.1;   // a scratch tile is marked when its covered area moved this share from the snapshot (or its islands changed)

const ext = (p) => String(p).toLowerCase().replace(/^.*(\.[^.\\/]+)$/, '$1');
export const isImage = (p) => IMAGE_EXTS.includes(ext(p));
export const isVideo = (p) => VIDEO_EXT.includes(ext(p).slice(1));
export const baseName = (p) => String(p).split(/[\\/]/).pop();
const fmtT = (t) => `${Math.floor(t / 60000)}:${String(Math.floor((t % 60000) / 1000)).padStart(2, '0')}.${String(Math.floor(t % 1000)).padStart(3, '0')}`;
/** An image item / a video frame item; its id is its address (the path, the video and the time). */
export const imageItem = (path) => ({ id: 'img:' + path, kind: 'image', path });
export const frameItem = (video, t) => ({ id: `frm:${video}@${Math.round(t)}`, kind: 'frame', video, t: Math.round(t) });
export const itemName = (it) => (it.kind === 'frame' ? `${baseName(it.video)} @ ${fmtT(it.t)}` : baseName(it.path));

/** A stored list made safe (unknown entries dropped, at most MAX_SCRATCH, ids unique). */
export function normScratch(list, cap = MAX_SCRATCH) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const it = x?.kind === 'image' && typeof x.path === 'string' ? imageItem(x.path) : x?.kind === 'frame' && typeof x.video === 'string' && Number.isFinite(x.t) ? frameItem(x.video, x.t) : null;
    if (it && !seen.has(it.id)) { seen.add(it.id); out.push(it); }
  }
  return out.slice(0, cap);
}
/** Items added at the end (duplicates skipped); over the cap the rest is refused. -> {list, added, refused}. */
export function addScratch(list, items) {
  const cur = normScratch(list), ids = new Set(cur.map((x) => x.id)), fresh = normScratch(items, Infinity).filter((x) => !ids.has(x.id));
  const room = Math.max(0, MAX_SCRATCH - cur.length);
  return { list: [...cur, ...fresh.slice(0, room)], added: Math.min(room, fresh.length), refused: Math.max(0, fresh.length - room) };
}
/** Dropped paths sorted into images (items now) and videos (to pick frames from); anything else ignored. */
export function sortDrop(paths) {
  const ps = (paths || []).filter((p) => typeof p === 'string');
  return { images: ps.filter(isImage).map(imageItem), videos: ps.filter(isVideo), ignored: ps.filter((p) => !isImage(p) && !isVideo(p)).length };
}
/** n frame times evenly spaced over [a, b) ms (each at the middle of its share), n capped to `cap`. */
export function sampleTimes(a, b, n = SAMPLE_N, cap = MAX_SCRATCH) {
  const lo = Math.max(0, Math.min(a, b)), hi = Math.max(a, b), k = Math.max(1, Math.min(cap, Math.round(n) || 1));
  if (!(hi > lo)) return [Math.round(lo)];
  return Array.from({ length: k }, (_, i) => Math.round(lo + ((i + 0.5) * (hi - lo)) / k));
}
/** A scratch tile's regression mark against its snapshot {islands, area (share of cells on)}: '' when it holds. */
export function changeNote(now, ref, share = CHANGE_SHARE) {
  if (!now || !ref || !Number.isFinite(now.area) || !Number.isFinite(ref.area)) return '';
  if (now.islands !== ref.islands) return `islands were ${ref.islands}, now ${now.islands}`;
  const base = Math.max(ref.area, 1e-4), d = (now.area - ref.area) / base;
  return Math.abs(d) > share ? `area ${d > 0 ? '+' : ''}${Math.round(d * 100)}% since the snapshot` : '';
}
