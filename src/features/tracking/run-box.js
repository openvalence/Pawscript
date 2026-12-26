// run-box.js -- D11 (paw-mwzp.1): what a run box's handle says at its width on screen. Pure (test/run-box.test.mjs).
// A run range is a box behind the strokes with a handle at its foot: "S58 · #1 Flow field", then a direction chip and,
// while the shot plays a fused signal, a fusion chip. Narrower boxes drop words in steps; the full words stay in the tooltip.
// paw-o3o6t: a piece's end snaps and nudges as the shot and action rows' edges do (snapEnd, nudgedEnd).
import { snapTargets, snapTime } from '../timeline/intervals.js';
import { frameAt, frameTime } from '../../lib/lane.js';

/** px thresholds: full words + chips, words + icon chips, the run alone, its number alone. Under the last: nothing. */
export const TIERS = { full: 240, short: 130, name: 60, num: 20 };

/**
 * f = {shot: 'S58' | 'S58–S59' | '', k, tracker, flipped, sections (flipped stretches inside), fusion: null | {edited, own}}
 * (own: set on this run; the chip is bright then, outlined when it comes from the shot or is automatic).
 * -> {text, dir: {text, on} | null, fuse: {text, on} | null, tip}
 */
export function handleWords(f, px) {
  const run = `#${f.k} ${f.tracker || 'run'}`, text = [f.shot, run].filter(Boolean).join(' · ');
  const dirWord = f.flipped ? 'flipped' : 'as tracked', secWord = f.sections ? ` · ${f.sections} flipped section${f.sections === 1 ? '' : 's'}` : '';
  const fuseWord = f.fusion ? (f.fusion.edited ? 'mix edited' : 'mix auto') : '';
  const tip = `${text}: plays ${dirWord}${secWord}${fuseWord ? ` · ${fuseWord}` : ''}`;
  const full = px >= TIERS.full, short = !full && px >= TIERS.short;
  return {
    text: full || short ? text : px >= TIERS.name ? run : px >= TIERS.num ? `#${f.k}` : '',
    dir: full ? { text: `↕ ${dirWord}${f.sections ? ` +${f.sections}` : ''}`, on: f.flipped } : short ? { text: '↕', on: f.flipped } : null,
    fuse: !f.fusion ? null : full ? { text: fuseWord, on: !!f.fusion.own } : short ? { text: f.fusion.edited ? 'mix ✎' : 'mix', on: !!f.fusion.own } : null,
    tip,
  };
}

/**
 * paw-o3o6t: where an end (0 start / 1 end) of run piece r lands when dragged to t: snapped like the shot and action rows' edges
 * (timeline/intervals.js snapTime: sc = timeline/interact.js rowSnap; snap false (Shift):
 * no targets, still on frames) and to the other pieces' ends, then kept inside what its run tracked (ext) and a ms from its own
 * other end. -> {t (ms), target: the snap target it landed on | null (none, or a clamp kept it off)}.
 */
export function snapEnd(ranges, r, end, t, sc, ext = null, snap = true) {
  const own = snap ? ranges.filter((x) => x.id !== r.id).flatMap((x) => [{ t: x.t0, label: 'run' }, { t: x.t1, label: 'run' }]) : [];
  const s = snapTime(t, snap ? snapTargets(sc.targets || [], own) : [], snap ? sc.tol || 0 : 0, sc.frameMs || 0);
  const c = Math.max(ext?.t0 ?? -Infinity, Math.min(ext?.t1 ?? Infinity, s.t)), v = end ? Math.max(r.t0 + 1, c) : Math.min(r.t1 - 1, c);
  return { t: v, target: s.target && v === s.t ? s.target : null };
}
/** paw-o3o6t: the end (0 / 1) of r moved dx frames (the arrows on a selected end) on the frame grid g. -> ms. */
export const nudgedEnd = (r, end, dx, g) => nudgedAt(end ? r.t1 : r.t0, dx, g);
/** t moved dx frames on the frame grid g. */
export const nudgedAt = (t, dx, g) => frameTime(frameAt(t, g) + dx, g);
