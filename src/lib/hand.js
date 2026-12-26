// hand.js -- point edits as anchored modifiers (paw-1292.4, owner 2026-12-03: "all parametric, I don't want to have to touch a
// point"). An edit inside a LIVE piece (a run's points, a fill) used to bake the whole piece (script-of settleEdit); with the
// setting edit.asModifiers (default on) it becomes a modifier instead and the piece stays live:
//   Nudge  one turn moved: {at (the turn's time), dms, dpos}; it moves the turn nearest `at` (lib/fx-kinds nudgeFx), so a
//          re-track that shifts the strokes a little keeps the correction on the same turn, relative to where it now is.
//   Patch  anything bigger: the edited points over (t0, t1) between the two unchanged points either side, time-anchored; a
//          re-track replays them there (its ends join the new points as they are).
// Re-anchoring rules: both anchor to video time, never to point identity; a Nudge with no turn near `at` does nothing (kept,
// dormant); a Patch outside the points does nothing. Repeated edits merge: a nudge on a nudged turn adds to it, an edit over
// a patch (or a nudge) grows one patch over both.
// The hand kinds play in the editable script itself (handScript: scriptOf draws and edits through them, so a dragged point stays
// where it was dropped); finish.js skips them on a script that already has them (isHanded).
import { applyFx } from './fx.js';
import { lowerBound, posAt } from './core/script.js';

export const HAND = new Set(['nudge', 'patch']);
const handed = new WeakSet(), memo = new WeakMap(), only = new WeakMap(), pins = new WeakMap();
/** Does this script already carry the hand modifiers (made by handScript)? */
export const isHanded = (s) => !!s && handed.has(s);
/** fx without the hand kinds (the same array per fx: memo-friendly). */
export function notHand(fx) {
  if (!Array.isArray(fx) || !fx.some((e) => HAND.has(e?.kind))) return fx;
  let r = only.get(fx);
  if (!r) only.set(fx, (r = fx.filter((e) => !HAND.has(e?.kind))));
  return r;
}
/** raw (baked + live) with the live hand modifiers applied; raw itself when there are none. The same array per (raw, fx). */
export function handScript(raw, fx) {
  if (!Array.isArray(fx) || !fx.some((e) => HAND.has(e?.kind) && !e.muted && !e.baked)) return raw;
  const c = memo.get(raw);
  if (c && c.fx === fx) return c.out;
  let out = applyFx(raw, fx.filter((e) => HAND.has(e?.kind)), { maxSpeed: 0, minGapMs: 1 });   // a hand edit is where it was dropped: no limiter
  if (out === raw) out = raw.slice();   // its own array: marked handed without marking raw
  handed.add(out);
  const was = new Map(raw.map((p) => [p.at, p.pos])), mine = out.filter((p) => was.get(p.at) !== p.pos);
  if (mine.length) pins.set(out, mine);
  memo.set(raw, { fx, out });
  return out;
}

/** paw-7p1h: the kinds that move point times (Time offset, Humanize, Double / Halve strokes). A hand point under a live one
 *  rides it like every other point: pinned back at its old time it sat next to its own moved copy (a doubled turn). */
const RETIME = new Set(['timeShift', 'humanize', 'double', 'halve']);
/** The points the hand modifiers placed in `hand` that stay pinned under `fx` (the finishing chain's modifiers). */
function pinsOf(hand, fx) {
  const mine = pins.get(hand), r = (fx || []).filter((e) => RETIME.has(e?.kind) && !e.muted && !e.baked);
  return mine && r.length ? mine.filter((q) => !r.some((e) => q.at >= e.t0 && q.at <= e.t1)) : mine;
}
/** The times of the points the hand modifiers placed in `hand` (a handScript result) that stay pinned under fx: a Set, or null. */
export const pinnedAt = (hand, fx) => { const m = pinsOf(hand, fx); return m ? new Set(m.map((q) => q.at)) : null; };

/** paw-v45s, "points always win": `out` (what the finishing chain made of the handed script `hand` under `fx`) with every
 *  point the hand modifiers placed back where they were dropped (the chain keeps point times; one it dropped is put back). */
export function pinHand(out, hand, fx) {
  const mine = pinsOf(hand, fx);
  if (!mine || out === hand) return out;
  let r = null;
  for (const q of mine) {
    const s = r ?? out, k = lowerBound(s, q.at);
    if (s[k]?.at === q.at && s[k].pos === q.pos) continue;
    r ??= out.slice();
    if (r[k]?.at === q.at) r[k] = { at: q.at, pos: q.pos }; else r.splice(k, 0, { at: q.at, pos: q.pos });
  }
  return r ?? out;
}

/** paw-1292.11: how far a patch's edge eases into the live points (each side, at most half the patch). */
export const PATCH_EASE_MS = 300;
/** Patch: the stored points over (t0, t1) in place of what is there (ends exclusive: the unchanged anchors stay).
 *  paw-1292.11: a0 / a1 are the live positions at t0 / t1 when the patch was made. After a re-track the live points there may
 *  have moved; the step (live now - then) is added to the patch and faded out over PATCH_EASE_MS (a cosine), so each edge
 *  starts on the live points and reaches the stored points a few hundred ms in. No step (or an older patch without
 *  a0 / a1): the stored points exactly. */
export function patchFx(cur, t0, t1, p) {
  const pts = (p.pts || []).filter((q) => q.at > t0 && q.at < t1);
  // paw-z1b9: a re-track that shifts the strokes a little moves the anchor turns off t0 / t1: the live point nearest each edge (a
  // little way, never past half the gap to the first / last stored point) is the edge then, kept as it is, not eaten by the patch
  const near = (t, tol) => { const k = lowerBound(cur, t); let b = -1; for (const j of [k - 1, k]) if (j >= 0 && j < cur.length && Math.abs(cur[j].at - t) <= tol && (b < 0 || Math.abs(cur[j].at - t) < Math.abs(cur[b].at - t))) b = j; return b; };
  const j0 = near(t0, Math.min(PATCH_EASE_MS / 2, ((pts[0]?.at ?? t1) - t0) / 2)), j1 = near(t1, Math.min(PATCH_EASE_MS / 2, (t1 - (pts.at(-1)?.at ?? t0)) / 2));
  const s0 = j0 >= 0 ? cur[j0].at : t0, s1 = j1 >= 0 ? cur[j1].at : t1;
  const i0 = lowerBound(cur, s0 + 1), i1 = lowerBound(cur, s1);
  if (i1 - i0 === pts.length && pts.every((q, k) => q.at === cur[i0 + k].at && q.pos === cur[i0 + k].pos)) return cur;
  const step = (a, t) => { const d = Number.isFinite(a) && i0 > 0 && i1 < cur.length ? posAt(cur, t) - a : 0; return Math.abs(d) < 0.5 ? 0 : d; };
  const d0 = step(p.a0, s0), d1 = step(p.a1, s1), w = Math.min(PATCH_EASE_MS, (s1 - s0) / 2);
  const fade = (x) => (x < w ? 0.5 + 0.5 * Math.cos((Math.PI * x) / w) : 0);
  const mid = pts.map((q) => ({ at: Math.round(q.at), pos: Math.max(0, Math.min(100, Math.round(q.pos + d0 * fade(q.at - s0) + d1 * fade(s1 - q.at)))) }));
  // no live point near an edge (the re-track changed the stroke there): the edge joins the live line where the patch cuts it
  const head = d0 && j0 < 0 && cur[i0 - 1].at !== t0 ? [{ at: t0, pos: Math.round(posAt(cur, t0)) }] : [];
  const tail = d1 && j1 < 0 && cur[i1].at !== t1 ? [{ at: t1, pos: Math.round(posAt(cur, t1)) }] : [];
  return [...cur.slice(0, i0), ...head, ...mid, ...tail, ...cur.slice(i1)];
}

const part = (s, t0, t1) => s.slice(lowerBound(s, t0), lowerBound(s, t1));
const eq = (a, b) => a.at === b.at && a.pos === b.pos;
const same = (a, b) => a === b || (a.length === b.length && a.every((p, k) => eq(p, b[k])));
const turnAt = (s, i) => i > 0 && i < s.length - 1 && Math.sign(s[i].pos - s[i - 1].pos) * Math.sign(s[i + 1].pos - s[i].pos) < 0;
const live = (e) => !e.muted && !e.baked;
/** The live hand modifiers over [t0, t1] marked baked (their effect is in the points now). */
const bakeIn = (list, t0, t1) => list.map((e) => (HAND.has(e.kind) && live(e) && e.t0 <= t1 && e.t1 >= t0 ? { ...e, baked: true } : e));
/** The live hand modifiers that act inside the live region [t0, t1) marked baked: a Nudge whose turn (at, at + dms) is there, a
 *  Patch whose open span holds a time there. One in the next piece whose search span or anchor only touches the edge keeps acting. */
const inRegion = (t, t0, t1) => t >= t0 && t < t1;
const bakeActing = (list, t0, t1) => list.map((e) => (HAND.has(e.kind) && live(e) && (e.kind === 'nudge'
  ? inRegion(e.params?.at ?? NaN, t0, t1) || inRegion((e.params?.at ?? NaN) + (e.params?.dms ?? 0), t0, t1)
  : e.t0 < t1 - 1 && e.t1 > t0) ? { ...e, baked: true } : e));

/** The modifier list with the change h -> n (both the region's points) added as a Nudge or a Patch (merged, see above). */
function addMod(list, h, n, t0, t1, newId, raw) {
  let lo = 0;
  while (lo < h.length && lo < n.length && eq(h[lo], n[lo])) lo++;
  let off = 0;
  while (off < h.length - lo && off < n.length - lo && eq(h[h.length - 1 - off], n[n.length - 1 - off])) off++;
  const hEnd = h.length - 1 - off, nEnd = n.length - 1 - off;
  // paw-z1b9: a turn on a patch's edge (its anchor) or inside it is part of that patch: a Nudge there would move the patch's anchor
  // under it (its edge eased, and a point put on the line where the turn was)
  const inPatch = (t) => list.some((e) => e.kind === 'patch' && live(e) && t >= e.t0 && t <= e.t1);
  // paw-z1b9: whatever it makes must play exactly as dropped: nudges find their turn by shape, so one next to another nudged turn
  // can take the wrong turn (or none); then a Patch, and if even that is off, a Patch that takes in the nudges reaching it
  const fits = (l) => same(part(applyFx(raw, l.filter((e) => HAND.has(e.kind)), { maxSpeed: 0, minGapMs: 1 }), t0, t1), n);
  if (n.length === h.length && lo === hEnd && turnAt(h, lo) && n[lo].at > h[lo - 1].at && n[lo].at < h[lo + 1].at && !inPatch(h[lo].at)) {
    const q = h[lo], dms = n[lo].at - q.at, dpos = n[lo].pos - q.pos;
    const was = list.find((e) => e.kind === 'nudge' && live(e) && Math.abs((e.params?.at ?? 0) + (e.params?.dms ?? 0) - q.at) <= 2);
    const l = was ? list.map((e) => (e === was ? { ...e, params: { ...e.params, dms: (e.params.dms ?? 0) + dms, dpos: (e.params.dpos ?? 0) + dpos } } : e))
      : [...list, { id: newId(), kind: 'nudge', t0: Math.max(t0, q.at - 1000), t1: Math.min(t1 - 1, q.at + 1000), params: { at: q.at, dms, dpos } }];
    if (fits(l)) return l;
  }
  const l = patchOf(list, h, n, lo, hEnd, nEnd, t0, t1, newId, raw, false);
  return fits(l) ? l : patchOf(list, h, n, lo, hEnd, nEnd, t0, t1, newId, raw, true);
}
/** addMod's Patch: over the changed points between the unchanged ones either side, merged with the patches and nudges it reaches
 *  (wide: also every nudge whose search span reaches it). */
function patchOf(list, h, n, lo, hEnd, nEnd, t0, t1, newId, raw, wide) {
  let a = lo > 0 ? h[lo - 1].at : t0, z = hEnd + 1 < h.length ? h[hEnd + 1].at : t1 - 1;
  if (nEnd >= lo) { a = Math.min(a, n[lo].at - 1); z = Math.max(z, n[nEnd].at + 1); }
  // the patches and nudges it reaches become part of it; paw-z1b9: a nudged turn ends strictly inside (at its old time and its new
  // one), else its point would be lost at the new patch's edge
  const over = [], before = (t) => { let k = lowerBound(h, t) - 1; return k >= 0 ? h[k].at : t0; }, after = (t) => { const k = lowerBound(h, t + 1); return k < h.length ? h[k].at : t1 - 1; };
  for (let grow = true; grow;) {
    grow = false;
    for (const e of list) {
      if (!live(e) || over.includes(e)) continue;
      const span = e.kind === 'patch' ? [e.t0, e.t1] : e.kind === 'nudge' ? [Math.min(e.params?.at ?? 0, (e.params?.at ?? 0) + (e.params?.dms ?? 0)), Math.max(e.params?.at ?? 0, (e.params?.at ?? 0) + (e.params?.dms ?? 0))] : null;
      if (!span || (e.kind === 'patch' ? !(span[0] < z && span[1] > a) : (span[1] < a || span[0] > z) && !(wide && e.t0 <= z && e.t1 >= a))) continue;
      over.push(e); grow = true;
      if (e.kind === 'patch') { a = Math.min(a, span[0]); z = Math.max(z, span[1]); }
      else { if (span[0] <= a) a = before(span[0]); if (span[1] >= z) z = after(span[1]); }
    }
  }
  const pts = n.filter((p) => p.at > a && p.at < z).map((p) => ({ at: p.at, pos: p.pos })), rest = list.filter((e) => !over.includes(e));
  a = Math.round(a); z = Math.round(z);
  // paw-1292.11: the live positions at its ends as patchFx will see them (raw through the hand modifiers that act before it:
  // liveFx order, the new patch last), so it eases its edges only once the live points there really move
  const live0 = applyFx(raw, rest.filter((e) => HAND.has(e.kind) && e.t0 <= a), { maxSpeed: 0, minGapMs: 1 }), lvl = (t) => Math.round(posAt(live0, t) * 100) / 100;
  return [...rest, { id: newId(), kind: 'patch', t0: a, t1: z, params: { pts, a0: lvl(a), a1: lvl(z) } }];
}

/**
 * An edit of the stroke as the editor sees it (hand = raw with the hand modifiers) -> what app.edit writes. Per region (live
 * spans' edges cut the time line): unchanged -> the raw points (nothing baked); changed inside a live span with `on` -> a
 * Nudge / Patch, the raw points (the piece stays live); changed elsewhere (or `on` off) -> the edit's points, and the hand
 * modifiers in that region marked baked (their effect is in the points now).
 * A writer that worked from the baked points (base: doc.axes) hands a live region back as the base has it: that is no edit
 * there (as settleEdit; paw-q8jh), unless `empty` (Delete / Cut: the points were really removed; a live region left with none
 * is baked, not patched).
 * -> {next (for settleEdit), fx (the new modifier list, or fx itself), mods (how many added or merged)}.
 */
export function handEdit({ raw, hand, spans = [], next, fx = [], on = true, newId, base = null, empty = false }) {
  const b = [...new Set(spans.flatMap((s) => [s.t0, s.t1]))].sort((x, y) => x - y), out = [];
  let list = fx || [], mods = 0;
  for (let k = -1; k < b.length; k++) {
    const t0 = k < 0 ? -Infinity : b[k], t1 = k + 1 < b.length ? b[k + 1] : Infinity;
    const n = part(next, t0, t1), h = part(hand, t0, t1), r = part(raw, t0, t1);
    if (same(n, h)) { out.push(...r); continue; }
    const inLive = Number.isFinite(t0) && Number.isFinite(t1) && spans.some((s) => s.t0 <= t0 && s.t1 >= t1);
    if (inLive && !empty && same(n, part(base || [], t0, t1))) { out.push(...r); continue; }
    // paw-q8jh: Delete / Cut that leaves a live region with no point clears it for real (baked empty), never a Patch with none
    if (on && inLive && !(empty && !n.length)) { list = addMod(list, h, n, t0, t1, newId, raw); mods++; out.push(...r); continue; }
    if (hand === raw || inLive) { out.push(...n); if (hand !== raw) list = inLive ? bakeActing(list, t0, t1) : bakeIn(list, t0, t1); continue; }
    // outside the live pieces: only the stretch that changed takes the edit (grown over the hand modifiers reaching into it, whose
    // effect is in the edit's points: those are baked); the rest keeps its raw points and its hand modifiers stay live
    let i = 0, j = 0;
    while (i < h.length && i < n.length && eq(h[i], n[i])) i++;
    while (j < h.length - i && j < n.length - i && eq(h[h.length - 1 - j], n[n.length - 1 - j])) j++;
    const ts = [...h.slice(i, h.length - j), ...n.slice(i, n.length - j)].map((p) => p.at);
    let a = Math.min(...ts), z = Math.max(...ts);
    for (let grow = true; grow;) {
      grow = false;
      for (const e of list) if (HAND.has(e.kind) && live(e) && e.t0 <= z && e.t1 >= a && (e.t0 < a || e.t1 > z)) { a = Math.min(a, e.t0); z = Math.max(z, e.t1); grow = true; }
    }
    out.push(...r.filter((p) => p.at < a), ...n.filter((p) => p.at >= a && p.at <= z), ...r.filter((p) => p.at > z));
    list = bakeIn(list, a, z);
  }
  return { next: out, fx: fx && list.length === fx.length && list.every((e, k) => e === fx[k]) ? fx : list, mods };   // nothing baked: fx itself
}
