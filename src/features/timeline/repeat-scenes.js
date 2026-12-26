// repeat-scenes.js -- repeated frames (repeats.js) as evidence for the cuts and loops (paw-ef73.4), pure. Each rule
// measured on the owner's four projects (numbers in the commit / bead):
//   cutSnaps     a hard cut 1-2 frames from where the pictures change: the frames just before it already belong to the
//                next shot's pictures (or the frames just after it to the previous shot's) -> a one-press snap.
//   autoLoops    every loop findLoops finds, as a Loops-row loop (one cycle, its iterations' extent).
// Task 2.2: falseMoves (the loop join of camera moves), sameFootage and cropOffers (the same-footage scene offers) went
// with the scene structure.
// Times are ms; ix = repeats.js indexRepeats; list = the flat shots (timeline/shots.js).
import { frameAt, frameTime } from '../../lib/lane.js';

/** The occurrence {f0, f1, t, id} shown at time ms, or null (pictureAt's lookup, returning the occurrence). */
export function occurrenceAtMs(ix, ms, frameMs = 1000 / 30) {
  const o = ix?.occ || [];
  let lo = 0, hi = o.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (o[m].t <= ms + frameMs / 2) lo = m + 1; else hi = m - 1; }
  return hi >= 0 && ms <= o[hi].t + (o[hi].f1 - o[hi].f0 + 0.5) * frameMs ? o[hi] : null;
}

/** Per shot, the ids of the repeated pictures that start inside it (Set), skipping `edge` frames at each end. */
export function shotPictures(ix, list = [], frameMs = 1000 / 30, edge = 0) {
  const o = ix?.occ || [];
  return list.map((s) => {
    const a = s.start_ms + edge * frameMs - frameMs / 2, b = s.end_ms - edge * frameMs - frameMs / 2, ids = new Set();
    let lo = 0, hi = o.length;   // occ is sorted by frame, so by t: from the first one at a (paw-o60v.6: was a scan from the start per shot)
    while (lo < hi) { const m = (lo + hi) >> 1; if (o[m].t < a) lo = m + 1; else hi = m; }
    for (let k = lo; k < o.length && o[k].t < b; k++) ids.add(o[k].id);
    return ids;
  });
}
/** Hard cuts (not camera moves) 1..max frames from where the pictures change. A frame next to the cut belongs to a side
 *  when its picture recurs inside that side's shot (away from the cut) and not inside the other's. -> [{i, t, to (the
 *  corrected start, ms: a frame start on `grid`, lane.js, when given: paw-kxz4), d (frames: < 0 earlier, > 0 later), n (the
 *  frames' pictures that decided it)}]. */
export function cutSnaps(ix, list = [], frameMs = 1000 / 30, max = 2, grid = 0) {
  if (!ix?.occ?.length) return [];
  const pics = shotPictures(ix, list, frameMs, max), out = [];
  const side = (ms, i) => {   // 1: the next shot's picture, -1: the previous shot's, 0: neither / both / none
    const o = occurrenceAtMs(ix, ms, frameMs);
    if (!o) return 0;
    const p = pics[i - 1].has(o.id), n = pics[i].has(o.id);
    return p === n ? 0 : n ? 1 : -1;
  };
  for (let i = 1; i < list.length; i++) {
    const t = list[i].start_ms;
    let d = 0;
    for (let k = 1; k <= max && side(t - k * frameMs, i) === 1; k++) d = -k;   // frames before the cut show the next shot
    if (!d) for (let k = 0; k < max && side(t + k * frameMs, i) === -1; k++) d = k + 1;   // frames after it show the previous one
    if (!d) continue;
    const to = grid ? frameTime(frameAt(t, grid) + d, grid) : Math.round(t + d * frameMs);
    if (to <= list[i - 1].start_ms || to >= list[i].end_ms) continue;
    out.push({ i, t, to, d, n: Math.abs(d) });
  }
  return out;
}

/** Back-to-back passes a loop needs to be marked: a picture recurring at one period twice in a row. Two passes alone
 *  are mostly the same footage used again elsewhere (a cut-back), not a cycle (see the commit). */
export const MIN_PASSES = 3;

/** The loops findLoops found (ix.loops), as Loops-row loops. A findLoops loop is n passes of the same pictures, anywhere
 *  in the video; a Loops-row loop is the stretch where they come back to back: runs of its first picture's occurrences at
 *  a steady period (each gap within max(2 frames, 10 %) of the one before), >= MIN_PASSES. Overlapping runs (one cycle
 *  seen through pictures shown once or twice per cycle) keep the one with the most pictures. -> [{key ('<loop key>:<first
 *  pass>', stable for a video), t0 (the first pass), t1 (one period later), end (the last pass's end: one period after
 *  its start, or the frame after the run's last picture when that is earlier), n (passes),
 *  members}], in time order. grid (lane.js, the clock the index is on): t1 / end on its frame starts (paw-kxz4). */
export function autoLoops(ix, frameMs = 1000 / 30, grid = 0) {
  const cand = [], occ = ix?.occ || [];
  const occAt = (f) => {   // the occurrence shown at frame f, or null (a picture seen once)
    let lo = 0, hi = occ.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (occ[m].f0 <= f) lo = m + 1; else hi = m - 1; }
    return hi >= 0 && f <= occ[hi].f1 ? occ[hi] : null;
  };
  const cycles = (f, Pf) => { const o = occAt(f); return !!o && occAt(f + Pf)?.id === o.id; };   // frame f's picture, one cycle on
  const tAt = (f) => { const o = occAt(f) || occAt(f - 1); return grid ? frameTime(f, grid) : Math.round(o.t + (f - o.f0) * frameMs); };
  for (const L of ix?.loops || []) {
    const F = ix.buckets[L.members[0]].occ;
    let r0 = 0;
    for (let k = 1; k <= F.length; k++) {
      const g = k < F.length ? F[k].f0 - F[k - 1].f0 : null, prev = k >= 2 ? F[k - 1].f0 - F[k - 2].f0 : null;
      if (g != null && (k === r0 + 1 || Math.abs(g - prev) <= Math.max(2, prev * 0.1))) continue;
      const n = k - r0;   // passes F[r0..k-1]
      if (n >= MIN_PASSES) {
        const P = (F[k - 1].t - F[r0].t) / (n - 1), Pf = Math.round((F[k - 1].f0 - F[r0].f0) / (n - 1));
        const at = (o, dt) => (grid ? frameTime(o.f0 + Pf, grid) : Math.round(o.t + dt));
        // paw-fc0r: the end is where the run's pictures stop when that comes before the last pass + one cycle (a last pass
        // cut short: the bar no longer reaches across the cut into the next shot)
        // and the start is the run's first picture: a run that begins mid-cycle (right after a cut) shows its other
        // pictures up to a cycle before its first picture's first pass
        // paw-3nkyx: only pictures that come a cycle later (earlier) too, as the passes do: the last pictures of a run before a
        // short break, and the first of the one after it, are that run's
        const g0 = F[r0 + 1].f0 - F[r0].f0, g1 = F[k - 1].f0 - F[k - 2].f0, steady = (a, b, g) => !!a && !!b && Math.abs(b.f0 - a.f0 - g) <= Math.max(2, g * 0.1);
        let last = null, first = F[r0];
        for (const id of L.members) ix.buckets[id].occ.forEach((o, j, all) => {
          if (o.f0 >= F[r0].f0 && o.f0 < F[k - 1].f0 + Pf && (!last || o.f1 > last.f1) && (o.f0 < F[k - 1].f0 || steady(all[j - 1], o, g1))) last = o;
          if (o.f0 < first.f0 && o.f0 > F[r0].f0 - Pf && steady(o, all[j + 1], g0)) first = o;
        });
        const stop = last && (grid ? frameTime(last.f1 + 1, grid) : Math.round(last.t + (last.f1 - last.f0 + 1) * frameMs));
        // paw-k52r: a last pass cut short splits a cycle into two findLoops loops (its first pictures show once more); the one
        // marked starts late, on its own first picture, and stops on its own last. The frames right before it (right after it)
        // that show the picture one cycle later (earlier) are the same cycle: x0 / x1, applied once the loops are chosen
        let s = first.f0, e = last ? last.f1 + 1 : F[k - 1].f1 + 1;
        while (s - 1 > F[r0].f0 - Pf && cycles(s - 1, Pf)) s--;
        while (e < F[k - 1].f0 + Pf && cycles(e, -Pf)) e++;
        const end = Math.min(at(F[k - 1], P), stop ?? Infinity);
        cand.push({ key: `${L.key}:${r0}`, t0: Math.round(first.t), t1: at(first, P), end, n, members: L.members.length,
          x0: s < first.f0 ? [tAt(s), grid ? frameTime(s + Pf, grid) : Math.round(tAt(s) + P)] : null, x1: Math.max(end, Math.min(at(F[k - 1], P), tAt(e))) });
      }
      r0 = k;
    }
  }
  // overlapping = more than half a cycle in common (the last pass's end is an estimate: neighbors may touch)
  const clash = (a, b) => Math.min(a.end, b.end) - Math.max(a.t0, b.t0) > Math.min(a.t1 - a.t0, b.t1 - b.t0) / 2;
  const out = [];
  for (const c of cand.sort((a, b) => b.members - a.members || (b.end - b.t0) - (a.end - a.t0))) if (!out.some((o) => clash(o, c))) out.push(c);
  // the chosen loops reach over those frames, each side only where it goes over no other chosen loop
  const free = (o, a, b) => !out.some((p) => p !== o && p.t0 < b && a < p.end);
  for (const o of out) {
    if (o.x0 && free(o, o.x0[0], o.t0)) [o.t0, o.t1] = o.x0;
    if (o.x1 > o.end && free(o, o.end, o.x1)) o.end = o.x1;
  }
  return out.sort((a, b) => a.t0 - b.t0).map(({ x0, x1, ...o }) => o);
}
