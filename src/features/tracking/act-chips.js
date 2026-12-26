// act-chips.js -- paw-s1mb9 (owner: "Yes, as a chip"): an action on the Actions row whose stroke-carrying parts no Track run
// follows gets a "Track the hand" chip. A click opens painting with the tagger's proposal for that part (tracking.svelte.js
// paintChip); nothing runs on its own. Pure (test/act-chips.test.mjs).
//
// Why: across the owner's 20 projects 53 % of hand-act time played a run with no hand group (the span never Tracked, so the
// whole-video Flow pass played it, or the Track there had no hand). Where he Tracked with the hand painted, the stroke follows it.
//
// The rule. An act span (a base to its end or the next base, or a secondary's own span) has sides: its path's giving part and its
// receiving part (paths.js; an old project's tags read through pathFromTags). Each side is carried by the Track parts fusion
// reads for it (ACT_ROWS: a handjob is the hand against the penis / balls / hips). A stretch of the span is followed where the run
// that plays there (the live spans) keeps a healthy group (flow-timing.js keptGroups) for every side, a different group per side
// (sideGroups: the characters as fusion pairs them); a stretch with his own points (baked) counts as followed. Under half the span
// followed: a chip naming the first side missing.
import { baseSpans } from '../timeline/marks.js';
import { markTags, familyOf } from '../timeline/families.js';
import { pathFromTags, actFor, tagsOfPath } from '../timeline/paths.js';
import { keptGroups } from '../../lib/flow-timing.js';
import { hasIn } from '../../lib/script-of.js';
import { splitName, partWord, whoName, isUnassigned, isIgnore, assignGroup, entity } from './groups.js';
import { ACT_ROWS } from '../../lib/fusion.js';
import { CONF_MIN, SHARE_MIN } from '../../lib/shaft.js';

/** Shorter than this: no chip. 3 s is two strokes at a slow 1.5 s each; painting and tracking that costs more than fixing its
 *  points by hand (the measured counts at 1 / 3 / 5 s: trackers/experiments/actchips). */
export const MIN_MS = 3000;
/** Followed over less than this share of the span: the chip. */
export const COVER = 0.5;

// A path part -> [the part he paints, ...the Track parts that carry it]. 'hips' is the tagger's unnamed pelvis (taxonomy v3 paints the
// torso / taint); a part with no entry (object, Other, armpit ...) is no side.
const PEN = ['penis', 'balls', 'sheath', 'knot', 'hips', 'torso', 'taint'], HOLE = ['hips', 'torso', 'taint', 'thigh'];
const CARRY = {
  penis: PEN, balls: ['balls', ...PEN], knot: PEN, sheath: ['sheath', ...PEN], urethra: PEN, toy: ['penis'],
  anus: ['anus', ...HOLE], vagina: ['slit', 'clit', ...HOLE], slit: ['slit', 'clit', ...HOLE], clit: ['clit', 'slit', ...HOLE], taint: ['taint', ...HOLE],
  mouth: ['head', 'neck', 'tongue'], throat: ['head', 'neck'], face: ['head'], tongue: ['head', 'tongue'],
  hand: ['hand', 'fingers', 'forearm'], fingers: ['hand', 'fingers', 'forearm'], fist: ['hand', 'forearm', 'fingers'],
  feet: ['foot', 'toes', 'calf'], tail: ['tail'], tentacle: ['tentacle'],
  breasts: ['breast', 'nipple', 'torso'], nipples: ['breast', 'nipple', 'torso'], butt: ['torso', 'hips', 'thigh'], thighs: ['thigh', 'hips', 'torso'], belly: ['torso'],
};
const TAGGER = new Set(['penis', 'balls', 'hips']);   // the tagger pins these by itself
const isToy = (w) => entity(w)?.kind === 'toy';

/** paw-xlse7 (owner: "dildo sitting needs to track the dildo"): the act's key part, what moves in and out for it, gets the SAM depth
 *  pass by default (groups.js isDepth / isShaft). Per path that puts a giver other than a penis into the receiver (its act's action
 *  penetrate / insert: a toy, a fist, fingers, a tail, a tentacle, a foot), the painted groups of the first of the giver's carry parts
 *  (CARRY) that ACT_ROWS leads the act with (fisting: the forearm before the hand; fingering: the hand), of the giving character (a
 *  toy: any toy's shaft). Not the tongue (a section of the head: SAM on the head says nothing of how deep the tongue is), not a penis
 *  (it keeps its own shaft rule). paths: the shot's act paths (groups.js shaftShot); groups: its painted groups.
 *  -> {names: Set of group names, penis: a penis goes in by one of the paths (its shaft then stays the default depth)} */
export function keyOf(paths, groups) {
  const names = new Set();
  let penis = false;
  for (const p of paths || []) {
    if (!p?.gp || !['penetrate', 'insert'].includes(actFor(p)?.action)) continue;
    if (p.gp === 'penis') { penis = true; continue; }
    if (!p.gw) continue;   // no giver named: no key part (any character's part would do, the receiver's too)
    const carry = p.gp === 'tongue' ? null : CARRY[p.gp];
    if (!carry) continue;
    const tags = tagsOfPath(p), rows = ACT_ROWS.filter((e) => e.acts.every((a) => tags.includes(a))).flatMap((e) => e.rows);
    const lead = (part) => Math.max(0, ...rows.filter((r) => /^[ATBS]:/.test(r[0]) && r[0].slice(2).split('|').includes(part)).map((r) => r[2]));
    const mine = (g) => { const w = g.who || splitName(g.name).who; return p.gp === 'toy' ? isToy(w) : p.gp === 'tentacle' || !w || w === p.gw; };   // a tentacle is its own entity
    for (const part of [...carry].sort((a, b) => lead(b) - lead(a))) {   // (stable: carry order among equals)
      const hit = (groups || []).filter((g) => !g.off && !isUnassigned(g) && !isIgnore(g) && (g.part || splitName(g.name).part) === part && mine(g));
      if (hit.length) { hit.forEach((g) => names.add(g.name)); break; }
    }
  }
  return { names, penis };
}

/** Owner 2026-12-24 ("track the head for fellatio doesn't work, it should be the shaft you track, or the head if not visible / reliable"):
 *  a penis or a toy in a mouth is followed by ONE of its sides: the shaft (how much of it shows is the stroke), else the head. So is a
 *  toy in any hole (his finished toy script is SAM on the toy alone: 175 of 175 turns, depth .3 off); else the receiver's torso. */
const MOUTH = new Set(['mouth', 'throat']), SHAFT = new Set(['penis', 'toy']), HOLES = new Set(['anus', 'vagina', 'slit']);
export const eitherOf = (p) => (MOUTH.has(p?.rp) && SHAFT.has(p.gp)) || (MOUTH.has(p?.gp) && SHAFT.has(p.rp)) || (HOLES.has(p?.rp) && p.gp === 'toy');
/** A path's sides [{part (to paint), carry, who, toy?}], the one to ask first first: the giver, unless the giver is a part the tagger
 *  pins by itself (a penis) and the receiver is not (a handjob asks for the hand); in a mouth the shaft (eitherOf). A hole something goes
 *  into asks for the torso: what is in it hides it (owner 2026-12-24: "the hole is rarely visible"), and it makes no pair in Fused. */
export function sidesOf(path) {
  // paw-xlse7: a toy side is a toy's shaft (Toy 1 unless the path names one), never a character's penis
  const inside = ['penetrate', 'insert'].includes(actFor(path)?.action);
  const side = (p, who) => (!CARRY[p] ? null : p === 'toy' ? { part: CARRY[p][0], carry: CARRY[p], who: isToy(who) ? who : 'y1', toy: true, giver: who || null } : { part: inside && HOLES.has(p) ? 'torso' : CARRY[p][0], carry: CARRY[p], who: who || null });
  const g = side(path?.gp, path?.gw), r = side(path?.rp, path?.rw);
  const s = [g, r].filter(Boolean);
  if (g && r && eitherOf(path)) return SHAFT.has(path.gp) ? [g, r] : [r, g];
  return g && r && TAGGER.has(g.part) && !g.toy && !TAGGER.has(r.part) ? [r, g] : s;   // (a toy's shaft: no tagger pins it)
}

/** The act spans of the marks: [{id, kind: 'base' | 'second', t0, t1, path, family}] with sides (idle, lineup, presenting ... have none);
 *  a secondary in mode Ignore is a label only (paw-719pb): no span, no chip. */
export function actSpans(marks, dur) {
  const of = (m, t0, t1) => { const path = m.path ?? pathFromTags(markTags(m)); return { id: m.id, kind: m.kind, t0, t1, path, family: familyOf(m), sides: sidesOf(path), ...(eitherOf(path) ? { either: true } : {}) }; };
  return [...baseSpans(marks || [], dur).map((s) => of(s.mark, s.t0, s.t1)), ...(marks || []).filter((m) => m.kind === 'second' && m.mode !== 'ignore').map((m) => of(m, m.t0, m.t1))]
    .filter((s) => s.sides.length && s.t1 > s.t0);
}

const kept = new WeakMap();
const keptOf = (run, a, b) => {   // the run's healthy groups over [a, b), cached per channels object
  const chs = run?.channels;
  if (!chs) return [];
  let m = kept.get(chs);
  if (!m) kept.set(chs, (m = new Map()));
  const k = `${a}|${b}`;
  if (!m.has(k)) m.set(k, keptGroups(run, a, b, () => true));
  return m.get(k);
};
/** The groups of `names` that follow every side (a different one each): [name per side] | null, and the first side missing. As
 *  fusion reads an act (ACT_ROWS 'A:hand', 'O:penis'), any character's part may be a side; the sides of a two-character act are two
 *  characters, of a self act (masturbation) one, where the groups name them (the tagger's unnamed parts fit either). shafts: the
 *  names the run measured as a shaft (a toy side, below); old: the run was tracked before a toy act's toy was a Toy's shaft (no
 *  run.keyPart, paw-xlse7). */
export function sideGroups(names, sides, shafts = null, old = false) {
  // a toy side: a toy's shaft, or (an old project) the giver's own penis a run measured as a shaft (sem_<name>_in: the dildo painted as his)
  // or tracked before toys were (an old toy act never measured it: no 'penetration' tag)
  const fits = (s, n, q = splitName(n)) => s.carry.includes(q.part) && (!s.toy || isToy(q.who) || ((old || !!shafts?.has(n)) && !!q.who && q.who === s.giver));
  const self = sides.length > 1 && !!sides[0].who && sides[0].who === sides[1].who;
  const pick = (k, used) => {
    if (k === sides.length) return [];
    for (const n of names) {
      const q = splitName(n);
      if (used.includes(n) || !fits(sides[k], n, q)) continue;
      if (q.who && used.some((u) => { const w = splitName(u).who; return w && (self ? w !== q.who : w === q.who); })) continue;
      const rest = pick(k + 1, [...used, n]);
      if (rest) return [n, ...rest];
    }
    return null;
  };
  const got = pick(0, []);
  if (got) return { groups: got, missing: null };
  const k = sides.findIndex((s) => !names.some((n) => fits(s, n)));
  return { groups: null, missing: sides[k < 0 ? 0 : k] };
}

const partOfName = (n) => splitName(n).part;
/** An `either` act (eitherOf) over [t0, t1) of the run: its shaft where the points hold it or SAM read its depth surely (CONF_MIN over
 *  SHARE_MIN of the frames, as lib/shaft.js takes it for the default depth), else the head. Neither: the shaft is missing, or the
 *  head when the run did track the shaft and lost it. The other side of a toy counts only then (owner: "dildo sitting needs to track the
 *  dildo"). -> as sideGroups. */
function eitherGroups(run, names, t0, t1, [shaft, head]) {
  const isShaft = (n) => partOfName(n) === 'penis' && (!shaft.toy || isToy(splitName(n).who) || (splitName(n).who === shaft.giver && (!run?.keyPart || !!run.channels[`sem_${n}_in`])));   // (the giver's own penis as the toy: as sideGroups)
  const sure = (n) => { const c = run.channels[`sem_${n}_in_conf`]; let k = 0, all = 0; (c?.t || []).forEach((t, i) => { if (t >= t0 && t < t1) { all++; if (c.v[i] >= CONF_MIN) k++; } }); return all > 0 && k / all >= SHARE_MIN; };
  const tracked = [...new Set(Object.keys(run?.channels || {}).map((c) => /^sem_(.+)_(?:n|in_conf)$/.exec(c)?.[1]).filter((n) => n && isShaft(n)))];
  const got = names.find(isShaft) ?? tracked.find(sure) ?? (!shaft.toy || tracked.length ? names.find((n) => head.carry.includes(partOfName(n))) : undefined);
  return got ? { groups: [got], missing: null } : { groups: null, missing: tracked.length ? head : shaft };
}

/** spans [t0, t1] over act span `a` -> {ms covered, gaps: the stretches between}. */
function sweep(spans, a) {
  const gaps = [];
  let ms = 0, at = a.t0;
  for (const [t0, t1] of [...[...spans].sort((x, y) => x[0] - y[0]), [a.t1, a.t1]]) { if (t0 > at) gaps.push([at, t0]); ms += Math.max(0, t1 - Math.max(t0, at)); at = Math.max(at, t1); }
  return { ms, gaps };
}
/** How much of act span `a` is followed: {ms, runMs (of it, by a run: the rest is his points), groups (the names that followed it), missing (the side first missing), gaps (the
 *  stretches [t0, t1] not followed, in order)}.
 *  pieces: the live spans of the stroke ({t0, t1, kind, id}); runOf(id) -> the run; base: the stroke's baked points. */
export function followOf(a, pieces, runOf, base = null) {
  let missing = null;
  const groups = new Set(), cover = [], fol = [];
  for (const p of pieces || []) {
    const t0 = Math.max(a.t0, p.t0), t1 = Math.min(a.t1, p.t1);
    if (!(t1 > t0)) continue;
    cover.push([t0, t1]);
    if (p.kind !== 'run') continue;
    const run = runOf(p.id), names = keptOf(run, t0, t1);
    let r = sideGroups(names, a.sides, new Set(Object.keys(run?.channels || {}).filter((c) => /^sem_.+_in$/.test(c)).map((c) => c.slice(4, -3))), !!run && !run.keyPart);
    if (!r.groups && a.either) r = eitherGroups(run, names, t0, t1, a.sides);
    if (r.groups) { fol.push([t0, t1]); r.groups.forEach((g) => groups.add(g)); } else missing ??= r.missing;
  }
  const runMs = sweep(fol, a).ms;
  // the stretches no live piece covers: his own points there (baked) are his script, not ours to ask about
  cover.sort((x, y) => x[0] - y[0]);
  let at = a.t0;
  for (const [t0, t1] of [...cover, [a.t1, a.t1]]) { if (t0 > at && hasIn(base, at, t0)) fol.push([at, t0]); at = Math.max(at, t1); }
  const { ms, gaps } = sweep(fol, a);
  return { ms, runMs, groups: [...groups], missing: missing ?? a.sides[0], gaps };
}

/** Is the act span of kind `act` ('base' | 'second') over [t0, t1) dismissed in doc.cleared (an entry {kind: 'chip', act} over half
 *  of it or more)? The act kind keeps a secondary inside a base apart from it: dismissing one leaves the other's chip. An entry
 *  saved before it had `act` is a base's. */
export const chipDismissed = (cleared, act, t0, t1) => (cleared || []).some((c) => c.kind === 'chip' && (c.act ?? 'base') === act && Math.min(c.t1, t1) - Math.max(c.t0, t0) >= 0.5 * (t1 - t0));
/** cleared with the chip of the `act` span over [t0, t1) dismissed (one undo step in the store). */
export const dismissChip = (cleared, act, t0, t1) => (chipDismissed(cleared, act, t0, t1) ? cleared || [] : [...(cleared || []), { kind: 'chip', act, t0, t1 }]);

/** The chips: [{key, id, act ('base' | 'second'), t0, t1, part, who, family, ms (followed)}], one per act span at most. */
export function chipsOf(spans, pieces, runOf, base = null, cleared = null) {
  const out = [];
  for (const a of spans || []) {
    if (a.t1 - a.t0 < MIN_MS || chipDismissed(cleared, a.kind, a.t0, a.t1)) continue;
    const f = followOf(a, pieces, runOf, base);
    if (f.ms >= COVER * (a.t1 - a.t0)) continue;
    out.push({ key: `${a.kind}:${a.t0}:${a.t1}`, id: a.id, act: a.kind, t0: a.t0, t1: a.t1, part: f.missing.part, carry: f.missing.carry, who: f.missing.who, ...(f.missing.toy ? { toy: true } : {}), family: a.family, ms: f.ms, gaps: f.gaps });
  }
  return out.sort((x, y) => x.t0 - y.t0);
}

/** paw-g4lel: a Blend secondary that fills nothing: over half its span or more the run playing there composed it with no stretch where
 *  the base goes still or small against the secondary's own stroke (runs-channel.js blendIdle), so it plays as Ignore. -> [{key, id, act: 'blend', t0, t1, quiet}]; a click sets
 *  Override (ActionsLane.svelte). Its hand untracked: no channel, no blendIdle; the Track chip asks for the part instead. */
export function quietChips(marks, pieces, runOf, cleared = null) {
  const out = [];
  for (const m of marks || []) {
    if (m.kind !== 'second' || m.mode !== 'blend' || !(m.t1 - m.t0 >= MIN_MS) || chipDismissed(cleared, 'blend', m.t0, m.t1)) continue;
    let ms = 0;
    for (const p of pieces || []) {
      if (p.kind !== 'run') continue;
      for (const [u, v] of runOf(p.id)?.blendIdle || []) ms += Math.max(0, Math.min(v, p.t1, m.t1) - Math.max(u, p.t0, m.t0));
    }
    if (ms >= COVER * (m.t1 - m.t0)) out.push({ key: `blend:${m.t0}:${m.t1}`, id: m.id, act: 'blend', t0: m.t0, t1: m.t1, quiet: true });
  }
  return out;
}

/** Where a click opens painting: the longest stretch of a shot that no run follows (c.gaps) -> {k (the shot, -1: none), t (its
 *  middle, away from cuts)}. A shot already followed is never the one: Track re-finds his hand only in shots with no groups. */
export function paintAt(scenes, c) {
  let k = -1, t = (c.t0 + c.t1) / 2, best = 0;
  for (const [g0, g1] of c.gaps?.length ? c.gaps : [[c.t0, c.t1]]) {
    if (!scenes?.length && g1 - g0 > best) { best = g1 - g0; t = (g0 + g1) / 2; }
    (scenes || []).forEach((s, i) => { const a = Math.max(s.start_ms, g0), b = Math.min(s.end_ms, g1); if (b - a > best) { best = b - a; k = i; t = (a + b) / 2; } });
  }
  return { k, t };
}

/** "the Top's hand" / "the hand". */
export const chipWhose = (c) => (c.toy ? (c.who ? whoName(c.who) : 'the toy') : c.who ? `the ${whoName(c.who)}'s ${partWord(c.part)}` : `the ${partWord(c.part)}`);
/** The chip's label: "Track the hand" ("Track the toy": a toy's shaft). */
export const chipLabel = (c) => (c.quiet ? 'Base strokes all through' : `Track the ${c.toy ? 'toy' : partWord(c.part)}`);
/** Where it sits: free: the clear stretches after the action's name [[x0, x1]] (px), full: its width with its words, span: the
 *  action's width. In the first stretch it fits in, else cut short in the first of 80 px; over more than a third of the action it is
 *  its icon alone (small), so the action can still be pressed. -> {left, max, small} | null (no clear room: it shows again zoomed in) */
export function chipFit(free, full, span) {
  const g = free.find(([p, q]) => q - p >= full) ?? free.find(([p, q]) => q - p >= 80);
  return g ? { left: g[0], max: g[1] - g[0] - 4, small: Math.min(full, g[1] - g[0]) > span / 3 } : null;
}
/** Its tooltip, 60 characters or fewer. */
export function chipTip(c, key = 'T') {
  if (c.quiet) return 'Switch to Override. Blend needs a still or small base';
  const s = `Paint ${chipWhose(c)}, then ${key} tracks only this action`;
  return s.length <= 60 ? s : `Paint the ${c.toy ? 'toy' : partWord(c.part)}, then ${key} tracks only this action`;
}

/** Suggest's proposals kept to one part for a chip (groups.svelte.js suggest `only`): the character's own (or ones naming no
 *  character), else the best scored one; each given the character. keep: the groups staying on the frame (free names). */
export function onlyPart(all, { part, who = null }, keep = []) {
  const mine = (all || []).filter((g) => !isUnassigned(g) && !isIgnore(g) && (g.part || splitName(g.name).part) === part);
  const own = mine.filter((g) => !who || !splitName(g.name).who || splitName(g.name).who === who);
  const pick = own.length ? own : mine.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 1);
  if (!who) return pick;
  let list = [...keep, ...pick];
  for (let k = keep.length; k < list.length; k++) if (splitName(list[k].name).who !== who) list = assignGroup(list, k, { who, part, side: list[k].side ?? splitName(list[k].name).side });
  return list.slice(keep.length);
}
