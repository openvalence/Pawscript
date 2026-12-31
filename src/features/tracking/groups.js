// groups.js -- the Groups tool's pure side (paw-kkb; sidecar PROTOCOL v4.11 `suggest_groups`, `track.groups`). The owner
// paints one soft mask per group on the scene's seed frame; a polygon is fitted to each mask as it is painted, and the
// polygon is what Track sends. Pure (no DOM): test/tracking-groups.test.mjs.
//
//   scene.groups = [{name, poly: [[x, y], ...] (0..1 frame), pinned, t_ms, off?, score?, source?, mask: {w, h, rle},
//                    who?, part?, side?}]
//     pulse  (paw-ol3) a pulse part's flag when it differs from the default (anus on; balls / sheath / penis off)
//     shaft  (paw-azd) a penis group's depth flag when it differs from the default (on in a scene tagged penetration
//            with a where, else off): Track measures how much of it is inside (SAM of the visible shaft)
//     who    c1 | c2 | x (Bottom | Top | Extra; paw-emy, paw-uzzr, PROTOCOL v4.12): the character; part = a PARTS name; side = l | r for PAIRED parts
//            (paw-5r1: the character's own left / right);
//            name is then derived: who_part_side ('c1_penis', 'c2_hand_l', 'c1_tail2' for a repeat). No who: v4.11 as is.
//     name   penis | balls | hips | hand | head | tail | torso | paws | body | other (v4.11; parts: PARTS) (body = unpinned: a seed hull whose
//            points join the motion clustering); t_ms = the frame it was painted on (the tracker seeds that scene there)
//     off    a suggestion toggled off: kept, drawn faint, not sent
//     mask   the soft brush mask at MASK_W x (MASK_W / aspect), 16 levels, run-length coded: [level, run, level, run, ...]
//     source user | seeder | tagger | sam (Suggest) | repeat (paw-8mf4: copied unchanged from an exact repeat of a painted
//            frame) | run (paw-8mf4: rebuilt from a stored run's seeded points on an exact repeat); copies carry `from`
//            (the source frame, ms) and are not training labels (paintedKey, seeder.py); any edit of the take makes them
//            'user' (groups.svelte.js #put)
//     points (paw-8mf4, PROTOCOL v4.21) a run-derived group's seed points [[x, y], ...] (0..1 frame): Track seeds exactly
//            these; mask / poly are their footprint (discs around them) for drawing and old sidecars; a reshape drops them
//     erased (paw-yx6q) {w, h, rle}: what the owner erased from it on its frame; every later result is cut by it until a paint
//            stroke of the group goes over it (erasedOf / nextErased / clipErased); Track sends it as `erased` outlines (v4.53)
//     knot   (paw-njnf) {w, h, rle} on a penis group: its knot section (the knot brush, inside its mask); Track sends it as `knot` (v4.54)
//     stomachbulge  {w, h, rle} on a torso group: its stomach bulge section (taxonomy v3: an inner section like the knot; INNER)
//     unassigned_1, unassigned_2, ... (paw-1mo): painted first, assigned later (no who / part yet): saved, drawn neutral,
//            never sent to Track (trackGroups skips them; unassignedIn counts them for the warning)

import { runOf, shotActIds } from '../timeline/read.js';
import { hasTag, sceneWheres } from '../timeline/acts.js';
import { pathFromTags } from '../timeline/paths.js';
import { actSpans, keyOf } from './act-chips.js';
import { contours } from './snap.js';
import { partName, partShown } from '../../lib/content.js';

export const GROUP_NAMES = ['penis', 'balls', 'hips', 'hand', 'head', 'tail', 'torso', 'paws', 'body', 'other'];
// a character's parts (the Groups tool's chips, in this order); the limbs come in pairs (L / R)
// paw-714j: knot, thighs, tongue, stomachbulge, neckbulge (ids carry no underscore: a group name is who_part_side). The sidecar's
// seeder.PARTS (seeder part head) and partlabel.PAIRED must name the same ones: test/groups-vocab.test.mjs + test_seeder.py
// paw-5r1: shoulder (the upper arm), forearm: a limb is a chain, shoulder - forearm - hand, thigh - calf - foot
// Taxonomy v3 (owner rulings 2026-11-21, docs/formats/pawproj.md): full coverage, every character painted head to toe. head; neck (the
// clavicle to the chin line in front and to the back of the head); torso, the whole trunk (pelvis, abdomen, chest, back, cheeks), always cut
// at the clavicle (hips is retired); breast (l / r) on the torso; taint, the perineum between the genitals (balls / slit) and the anus only,
// present-only like the anus; clit, its own present-only part on the slit (not a secondary: tracked on its own); tentacle, the one part of
// a Tentacle entity; the arm shoulder - forearm - hand; the leg thigh (hip to knee) - calf (knee to the foot: on a digitigrade
// leg the whole long section down to the toes) - foot (the part on the ground: the whole foot, or the paw). A file's `taxonomy` says
// which meaning of torso it holds: projects convert on load (toTaxonomy3), label sets never convert (a v3 set starts empty).
export const PARTS = ['penis', 'sheath', 'balls', 'knot', 'slit', 'clit', 'taint', 'anus', 'head', 'neck', 'shoulder', 'forearm', 'hand', 'thigh', 'calf', 'foot', 'tail', 'torso', 'breast', 'tongue', 'stomachbulge', 'neckbulge', 'fingers', 'toes', 'nipple', 'tentacle', 'body', 'other'];
export const TAXONOMY = 3;
/** Parts of older taxonomies: read in older label sets and by older seeder heads, never offered. v3 name of each (hips merges into torso). */
export const RETIRED = { hips: 'torso', thighs: 'thigh', shin: 'calf', paws: 'foot' };   // paws always meant the foot (the arm ends in hand)
/** THE table of secondaries: a group's inner section, one per owner part, parented to its owner. The owner's paint still covers 100 % of
 *  the body (the section lies inside it); the section is painted with the inner brush (K, or Alt held in the painter: the regular brush,
 *  magnet and all, aimed at the section) and stored on the owner group under the section's id ({w, h, rle}): `penis.knot`,
 *  `hand_l.fingers`. Never a group of its own while painted. Ids keep the existing spellings, no underscore (a group name is
 *  who_part_side). Tracking: the owner's own points and center come from its area OUTSIDE the section, the section is tracked as a group
 *  of its own (trackGroups); not the knot: it rides on its whole shaft as the v4.54 `knot` section (paw-h09vt). The knot is painted only where a knot shows; the bulges are ZONES: always painted where a bulge would appear
 *  on the Bottom's torso / neck (never the Top's), shown or not, so the tracker watches that place from the first frame. */
export const INNER = { penis: 'knot', torso: 'stomachbulge', neck: 'neckbulge', hand: 'fingers', foot: 'toes', breast: 'nipple', head: 'tongue' };
export const SECTIONS = Object.values(INNER);
/** The secondaries that may reach outside their owner (owner ruling 2026-11-21: only the tongue); every other one is clipped to its owner's mask. */
export const ESCAPES = ['tongue'];
/** The ring each part sits in, outward from the torso (the skeleton's order); a secondary rides with its owner (INNER). */
const PEEL_ALL = 5;
const PEEL_OWN = { torso: 1, breast: 1, neck: 2, shoulder: 2, thigh: 2, tail: 2, penis: 2, balls: 2, sheath: 2, slit: 2, clit: 2, anus: 2, taint: 2, head: 3, forearm: 3, calf: 3, hand: 4, foot: 4, tentacle: PEEL_ALL, body: PEEL_ALL, other: PEEL_ALL };
export const RING = { ...PEEL_OWN, ...Object.fromEntries(Object.entries(INNER).map(([owner, sec]) => [sec, PEEL_OWN[owner]])) };
export const PEEL_STEP_PX = 48;   // dead zone per axis, screen px from where Space went down
/** Space held, the mouse dx / dy px from where it went down: up = Top, down = Bottom, left = their left parts, right = their right parts;
 *  inside the dead zone an axis filters nothing. The vertical axis is staged core out: each further step shows one more RING of that
 *  character (1 torso, breasts; 2 neck, shoulders, thighs, tail, genitals; 3 head, forearms, calves; 4 hands, feet; 5 everything).
 *  A side pick keeps that side's parts only. Both inside: the bare picture. Toys and tentacles show on a side-only pick.
 *  -> {kind: 'top' | 'bottom' | null, side: 'L' | 'R' | null, ring: 0 (no vertical pick) | 1..5, names: the visible groups' names} */
export function peelAt(dx, dy, groups, step = PEEL_STEP_PX) {
  const kind = Math.abs(dy || 0) < step ? null : dy < 0 ? 'top' : 'bottom';
  const side = Math.abs(dx || 0) < step ? null : dx < 0 ? 'L' : 'R';
  const ring = kind ? Math.min(PEEL_ALL, Math.floor(Math.abs(dy) / step)) : 0;
  if (!kind && !side) return { kind, side, ring, names: [] };
  const names = (groups || []).filter((g) => {
    const { who, part, side: s } = splitName(g?.name), k = entity(g?.who || who)?.kind;
    if (!k || (side && s !== side.toLowerCase())) return false;
    if (k === 'toy' || k === 'tentacle') return !kind;
    return !kind || (k === kind && (RING[RETIRED[part] || part] ?? PEEL_ALL) <= ring);
  }).map((g) => g.name);
  return { kind, side, ring, names };
}
/** The parts a group can be given (the picker, its chips, auto-naming): every part, the secondaries too (a stand-alone one: a knot with
 *  the shaft inside, a tongue in a cutaway; an ordinary group of that part with no owner link). Alt never makes one. */
export const PICK_PARTS = [...PARTS];
/** A part as people read it ('stomachbulge' -> 'stomach bulge'; paws -> feet with furry items off: lib/content.js). */
export const PART_WORDS = { stomachbulge: 'stomach bulge zone', neckbulge: 'neck bulge zone', paws: 'foot' };   // paws: RETIRED, read as its v3 default
export const partWord = (p) => PART_WORDS[p] || partName(p);
/** Does the picker's filter f (trimmed, lower case) hit `part`, shown as `label`? A retired name finds the part it became: the first-run
 *  hint and older habits say "hips", the picker offers torso. */
export const partHit = (f, part, label) => {
  const l = label.toLowerCase();
  return !f || part.startsWith(f) || l.startsWith(f) || (f.length > 1 && (l.replace(' ', '').startsWith(f) || Object.entries(RETIRED).some(([old, p]) => p === part && old.startsWith(f))));
};
// shaft consumption (paw-azd, PROTOCOL v4.17): Track runs SAM on a penis group's visible shaft on top of the points ->
// how much is inside (lib/shaft.js); on by default for a penis in a scene tagged penetration with a where (the depth glyph)
/** Can group g carry the shaft pass (the depth glyph toggles it)? */
export const canShaft = (g) => !isUnassigned(g) && (g?.part || splitName(g?.name).part) === 'penis';
// vNEXT: also on for a penis in a licking shot with a tongue painted (a tongue group, or a head's tongue section): the pass tracks the two
const tongued = (scene) => (scene?.groups || []).some((h) => !h.off && ((h.part || splitName(h.name).part) === 'tongue' || Array.isArray(h.tongue?.rle)));
// paw-xlse7: + a toy's shaft that is the act's key part (act-chips.js keyOf: riding a toy, a strap-on, a fucking machine)
const shaftDefault = (g, scene) => canShaft(g) && !!scene && ((hasTag(scene, 'penetration') && sceneWheres(scene).some((w) => w !== 'penis')) || (hasTag(scene, 'licking') && tongued(scene)) || keyParts(scene).names.has(g.name));   // a penis receiving is no opening
/** Shot i of timeline T as isShaft / toggleShaft / isDepth read it: its span, its own groups, its where / what (read.js shotActIds)
 *  and paw-xlse7 the paths of the acts over its middle (act-chips.js actSpans; none: the one its where / what say). */
const SHOTS = new WeakMap();   // shot object -> {marks, dur, out}: the Groups list reads it per row (shots and marks are replaced on edit)
export const shaftShot = (T, i) => {
  const s = T?.shots?.[i];
  if (!s) return s;
  const c = SHOTS.get(s);
  if (c && c.marks === T.marks && c.dur === T.dur) return c.out;
  const m = (s.start_ms + s.end_ms) / 2, tags = [...new Set(shotActIds(T, i))], paths = actSpans(T.marks, T.dur ?? s.end_ms).filter((a) => a.t0 <= m && m < a.t1).map((a) => a.path);
  const out = { start_ms: s.start_ms, end_ms: s.end_ms, groups: s.groups, tags, paths: paths.length ? paths : tagPaths(tags) };
  SHOTS.set(s, { marks: T.marks, dur: T.dur, out });
  return out;
};
/** The path where / what tags say, with its guessed characters (the Top gives: act-chips.js keyOf reads only the giver's parts). */
const tagPaths = (tags) => { const p = pathFromTags(tags); return p ? [p] : []; };
const KEYS = new WeakMap();
/** paw-xlse7: shot `scene`'s act key parts (act-chips.js keyOf over scene.paths, else its tags' path), once per scene object.
 *  -> {names (Set), penis}. */
export function keyParts(scene) {
  if (!scene) return { names: new Set(), penis: false };
  let k = KEYS.get(scene);
  if (!k) KEYS.set(scene, (k = keyOf(scene.paths ?? tagPaths(scene.tags), scene.groups)));
  return k;
}
/** paw-xlse7: does group g's depth play by default where SAM is confident (Track sends it `key`)? A key part (keyParts) of a shot
 *  where no penis goes in: riding a toy is the toy; penetration by a penis stays the shaft. */
export const isKey = (g, scene) => !!scene && keyParts(scene).names.has(g?.name) && !keyParts(scene).penis;
/** Is group g measured for depth in `scene` (its shot)? Its own `shaft` flag, else the default. */
export const isShaft = (g, scene) => (typeof g?.shaft === 'boolean' ? g.shaft && canShaft(g) : shaftDefault(g, scene));
/** Group g with its shaft flag flipped (no key when it equals the scene's default). */
export function toggleShaft(g, scene) {
  const on = !isShaft(g, scene), { shaft: _, ...r } = g;   // eslint-disable-line no-unused-vars
  return on === shaftDefault(r, scene) ? r : { ...r, shaft: on };
}
// paw-4c48.19 (PROTOCOL v4.52): the same SAM depth measurement on any other painted part the owner turns on (a forearm on a
// fisting shot, a tail, a toy): remembered with the group (`depth`), applied by the next Track. paw-xlse7: on by default for the
// act's key part of its shot (keyParts: the forearm fisting, the hand fingering, a tail in someone); his flag wins either way
/** Can group g be measured for depth with SAM (the depth glyph, a part other than the penis)? */
export const canDepth = (g) => !isUnassigned(g) && !isIgnore(g) && !canShaft(g) && !['body', 'other'].includes(g?.part || splitName(g?.name).part);
/** Is group g measured for depth in `scene` (its shot, shaftShot)? Its own `depth` flag, else on for the shot's act key part (no
 *  scene: off). */
export const isDepth = (g, scene = null) => canDepth(g) && (typeof g?.depth === 'boolean' ? g.depth : !!scene && keyParts(scene).names.has(g.name));
/** Is group g's depth on only by the default (no flag of his)? */
export const depthByDefault = (g, scene = null) => typeof g?.depth !== 'boolean' && isDepth(g, scene);
/** Group g with its depth flag flipped (no key when it equals the scene's default). */
export function toggleDepth(g, scene = null) {
  const on = !isDepth(g, scene), { depth: _, ...r } = g;   // eslint-disable-line no-unused-vars
  return on === isDepth(r, scene) ? r : { ...r, depth: on };
}
/** paw-5r1: the parts with a side, l | r = the CHARACTER's own left / right (body side, whatever the camera shows: never the picture's
 *  half). The side is what the owner says; a proposal may only suggest one (pairSide), shown before Enter, F flips it. */
export const PAIRED = ['shoulder', 'forearm', 'hand', 'thigh', 'calf', 'foot', 'breast', 'thighs', 'shin', 'paws'];   // the last three: RETIRED
/** The side a new paired part of `who` is proposed with: `want` (default L: the owner paints the character's left first), unless that
 *  side is already painted and the other is not (the other limb then: a second hand is the R one). used: a Set of base names (no repeat digits). */
export const pairSide = (used, who, part, want = 'l') => {
  const o = want === 'l' ? 'r' : 'l';
  return used.has(groupName({ who, part, side: want })) && !used.has(groupName({ who, part, side: o })) ? o : want;
};
/** Parts that LIVE ON another part (paw-noy2: a knot is seeded on top of the penis): child part -> the parts it may overlap. ONE table
 *  for every tool (brush exclusion, magnet, circle to fill, grow, seeding points); the sidecar's partlabel.ON_PART must say the same
 *  (test/groups-vocab.test.mjs). Between any other two groups the "never into another group" rule stays. */
export const ON_PART = { knot: ['penis'], sheath: ['penis', 'torso', 'hips'], tongue: ['head'], stomachbulge: ['torso', 'hips'], neckbulge: ['neck', 'head', 'torso'], fingers: ['hand'], toes: ['foot'], nipple: ['breast'], neck: ['torso', 'head'], balls: ['torso', 'hips'], thigh: ['torso'], calf: ['thigh'], foot: ['calf', 'thigh'],
  breast: ['torso'], taint: ['torso'], clit: ['slit'], shoulder: ['torso'], forearm: ['shoulder'], hand: ['forearm'], thighs: ['hips'], paws: ['thighs', 'shin', 'hips'], shin: ['thighs'] };   // the last three: RETIRED parts in older label sets
/** Does group `child` live on group `parent` (names or groups): the same character (or none named) and a part of the table. */
export function sitsOn(child, parent) {
  const c = splitName(typeof child === 'string' ? child : child?.name), p = splitName(typeof parent === 'string' ? parent : parent?.name);
  return !!c.part && !!p.part && (!c.who || !p.who || c.who === p.who) && (ON_PART[c.part] || []).includes(p.part);
}
/** May the two groups overlap (either lives on the other)? */
export const mayOverlap = (a, b) => sitsOn(a, b) || sitsOn(b, a) || isIgnore(a) || isIgnore(b);
/** paw-855t: an ignore region (a picture's inset crop, anything training must not learn from) is a group of its own kind in the tool: named
 *  'ignore', 'ignore2' ..., no character, never tracked, never a part. It may overlap anything (and a part painted inside one is still a label).
 *  Stored apart from the parts: a label file's `ignore: [mask]` (labeling/labels.js), in a .pawproj scene's groups by this name. */
export const IGNORE = 'ignore';
export const isIgnore = (g) => /^ignore\d*$/.test(typeof g === 'string' ? g : g?.name || '');
// Entities (paw-uzzr; owner ruling 2026-11-21): who = a kind + an index: Bottom, Bottom 2 ...; Top, Top 2 ...; Toy 1 ...; Tentacle 1 ...
// The ids (group names, label files, projects, run channels, the sidecar): the first Bottom and Top keep 'c1' / 'c2' (every stored file,
// run channel sem_c1_* / who_c1 / who_pair and the sidecar's Bottom / Top decode read them: no migration), the others are a kind letter and
// the index: 'b2', 't3' (Bottom / Top n >= 2), 'y1' (Toy n), 'e1' (Tentacle n). 'x' (the retired Extra) is only read (an old run's
// channels; projects convert it on load). People read ids through whoName / whoShort only: a test fails when a raw "C1" / "C2" is left
// in the UI source outside this block. Display: a SPACE number says which one ('Bottom 2', 'Toy 1'); a DOT number says which visible piece
// of one part, two digits so the dot reads on any picture ('Bottom L thigh.02', 'Tentacle 2.01'; display only: names keep their digits);
// the first Bottom / Top shows no number, toys and tentacles always do.
export const KINDS = ['bottom', 'top', 'toy', 'tentacle'];
export const KIND_NAME = { bottom: 'Bottom', top: 'Top', toy: 'Toy', tentacle: 'Tentacle' };
const KIND_LETTER = { bottom: 'b', top: 't', toy: 'y', tentacle: 'e' }, LETTER_KIND = { b: 'bottom', t: 'top', y: 'toy', e: 'tentacle' };
/** The default roster of a project or picture: the first Bottom and Top. */
export const WHOS = ['c1', 'c2'];
/** What each kind is for (the picker's tips). */
export const KIND_ROLE = { bottom: 'the one receiving, or the only character', top: 'the one giving', toy: 'a toy: its shaft (penis), balls, sheath, and the knot on the shaft', tentacle: 'one flexible body: no sides, no secondaries' };
/** The ids' pattern for a regexp source (group names, channels). x: read only. */
export const WHO_RE = 'c[12]|[bt](?:[2-9]|[1-9]\\d+)|[ye][1-9]\\d*|x';
const WHO_ONLY = new RegExp(`^(?:${WHO_RE})$`);
export const isWho = (w) => WHO_ONLY.test(String(w || '')) && w !== 'x';
/** An id -> {kind, n} ('c1' -> bottom 1, 't2' -> top 2, 'y1' -> toy 1); the retired 'x' -> {kind: 'x', n: 1}; else null. */
export function entity(w) {
  if (w === 'c1') return { kind: 'bottom', n: 1 };
  if (w === 'c2') return { kind: 'top', n: 1 };
  if (w === 'x') return { kind: 'x', n: 1 };
  const m = WHO_ONLY.test(String(w || '')) ? /^([btye])(\d+)$/.exec(w) : null;
  return m ? { kind: LETTER_KIND[m[1]], n: +m[2] } : null;
}
/** {kind, n} -> its id (Bottom 1 'c1', Top 1 'c2', else the kind letter and n). */
export const whoId = (kind, n = 1) => (kind === 'bottom' && n === 1 ? 'c1' : kind === 'top' && n === 1 ? 'c2' : KIND_LETTER[kind] + n);
/** An id as people read it: 'c1' -> 'Bottom', 'b2' -> 'Bottom 2', 'y1' -> 'Toy 1', 'e2' -> 'Tentacle 2' (an old run's 'x' -> 'Top 2'). */
export function whoName(w) {
  const e = entity(w);
  if (!e) return w || '';
  if (e.kind === 'x') return 'Top 2';
  return KIND_NAME[e.kind] + (e.n === 1 && (e.kind === 'bottom' || e.kind === 'top') ? '' : ' ' + e.n);
}
/** Short forms where space is tight: B, T, B2, T2, To1 (toy), Te1 (tentacle). */
export function whoShort(w) {
  const e = entity(w);
  if (!e) return w || '';
  const s = { bottom: 'B', top: 'T', toy: 'To', tentacle: 'Te', x: 'T' }[e.kind], n = e.kind === 'x' ? 2 : e.n;
  return s + (n === 1 && (e.kind === 'bottom' || e.kind === 'top') ? '' : n);
}
/** The kind's role, for an id. */
export const whoRole = (w) => KIND_ROLE[entity(w)?.kind] || '';
/** The roster: the default Bottom and Top, every entity the groups name, and `added` (the plus control's), by kind then index. */
export function rosterOf(groups = [], added = []) {
  const set = new Set([...WHOS, ...added.filter(isWho)]);
  for (const g of groups || []) { const w = g?.who || splitName(g?.name).who; if (isWho(w)) set.add(w); }
  return [...set].sort((a, b) => { const p = entity(a), q = entity(b); return KINDS.indexOf(p.kind) - KINDS.indexOf(q.kind) || p.n - q.n; });
}
/** The painting key of an id's kind: 1 Bottom, 2 Top, 3 Toy, 4 Tentacle (0: not an entity). */
export const kindKey = (w) => KINDS.indexOf(entity(w)?.kind) + 1;
const CARD_ORDER = ['top', 'bottom', 'toy', 'tentacle'];
/** The roster in the cards' display order: Top above Bottom, then toys and tentacles. Display only: ids, keys and the stored roster stay. */
export const cardOrder = (roster) => [...roster].sort((a, b) => CARD_ORDER.indexOf(entity(a)?.kind) - CARD_ORDER.indexOf(entity(b)?.kind));
/** The next entity of a kind the plus control makes: one past the roster's highest of that kind. */
export const nextOfKind = (roster, kind) => whoId(kind, Math.max(0, ...roster.map(entity).filter((e) => e?.kind === kind).map((e) => e.n)) + 1);
/** Key 1 / 2 / 3 / 4 = Bottom / Top / Toy / Tentacle: the first of that kind in the roster, or, when `cur` is one of that kind, the next one
 *  (a cycle); null when the roster has none of it (only the plus control makes one). */
export function stepKind(roster, kind, cur) {
  const of = roster.filter((w) => entity(w)?.kind === kind);
  if (!of.length) return null;
  const i = of.indexOf(cur);
  return i < 0 ? of[0] : of[(i + 1) % of.length];
}
export const KEY_KIND = { 1: 'bottom', 2: 'top', 3: 'toy', 4: 'tentacle' };
/** paw-vwmo (owner 2026-12-05): the kind key n paints. A Solo scene (roster.svelte.js solo): 1 = the Actor (the Bottom id), 2 = the Toy, or
 *  the Tentacle when the roster has one and no toy; 3 / 4 nothing. */
export const keyKind = (n, solo = false, roster = []) => (!solo ? KEY_KIND[n] ?? null : +n === 1 ? 'bottom' : +n === 2 ? (roster.some((w) => entity(w)?.kind === 'toy') || !roster.some((w) => entity(w)?.kind === 'tentacle') ? 'toy' : 'tentacle') : null);
/** The next who after `w` in the roster (the toolbar's who button: a cycle). */
export const nextWho = (w, roster = WHOS) => roster[(roster.indexOf(w) + 1) % roster.length];
/** The parts an entity can have: a toy its shaft (penis), balls, sheath and the knot on the shaft; a tentacle only itself; a character
 *  every part but the tentacle. */
export function partsFor(w) {
  const k = entity(w)?.kind;
  if (k === 'toy') return ['penis', 'balls', 'sheath', 'knot'];
  if (k === 'tentacle') return ['tentacle'];
  return PICK_PARTS.filter((p) => p !== 'tentacle');
}
/** {who, part, side} -> the group's name (cli.parse_groups' rule): 'c1_penis', 'c2_hand_l'; no who: the bare part. */
export const groupName = ({ who, part, side }) => (part === IGNORE ? IGNORE : [who, part || 'other', PAIRED.includes(part) ? side : null].filter(Boolean).join('_'));
/** A group / channel name -> {who: an entity id | null, part, side: 'l' | 'r' | null}; a piece's digits are dropped ('c1_tail2' -> c1
 *  tail). Plain v4.11 names: who null, part = the name without its digits. */
const NAME_RE = new RegExp(`^(${WHO_RE})_([a-z0-9]+?)(?:_([lr]))?\\d*$`);
export function splitName(name) {
  const m = NAME_RE.exec(String(name || ''));
  return m ? { who: m[1], part: m[2], side: m[3] || null } : { who: null, part: String(name || '').replace(/\d+$/, ''), side: null };
}
/** A group painted before it was given a character and part (paw-1mo): 'unassigned_3'. */
export const isUnassigned = (g) => /^unassigned_\d+$/.test(typeof g === 'string' ? g : g?.name || '');
/** The next free 'unassigned_N' among the groups. */
export function freeUnassigned(groups) {
  const used = new Set((groups || []).map((g) => g.name));
  let k = 1;
  while (used.has('unassigned_' + k)) k++;
  return 'unassigned_' + k;
}
/** A piece number as shown after a part: '.02' (pieceTag('2')), '' for none. */
export const pieceTag = (rep) => (rep ? '.' + String(rep).padStart(2, '0') : '');
/** A name as people read it: 'c1_penis' -> 'Bottom penis', 'c2_hand_l' -> 'Top L hand', 'b2_thigh_l2' -> 'Bottom 2 L thigh.02', 'e2_tentacle'
 *  -> 'Tentacle 2', 'unassigned_2' -> '? 2'; plain names unchanged. A piece's number after a dot (pieceTag); `split` (the part has other
 *  pieces): its first piece reads '.01'. */
export function partLabel(name, split = false) {
  if (isUnassigned(name)) return '? ' + String(name).slice(11);
  if (/^#\d+$/.test(name || '')) return `Unnamed part ${name.slice(1)}`;   // a pinned id nothing names (blobs.js)
  const { who, part, side } = splitName(name), rep = /\d+$/.exec(String(name || ''))?.[0] || (split ? '1' : '');
  if (!who) return String(name || '');
  const own = entity(who)?.kind === 'tentacle' && part === 'tentacle';
  return `${whoName(who)}${own ? '' : ` ${side ? side.toUpperCase() + ' ' : ''}${partWord(part)}`}${pieceTag(rep)}`;
}
const NAMES_RE = new RegExp(`(?:unassigned_|(?:${WHO_RE})_)[a-z0-9_]+`, 'g');
/** An undo step's label as people read it (paw-7445y). The label itself keeps the ids: the fix log and the usage log read them.
 *  'Groups: assign unassigned_1 → c1_torso' -> 'Name Bottom torso', 'Groups: paint c1_hips' -> 'Paint Bottom hips'; any other is unchanged. */
export function stepText(label) {
  const s = String(label ?? ''), m = /^(Groups|Modifier seed): (.*)$/s.exec(s);
  if (!m || !m[2].match(NAMES_RE)) return s;
  const t = m[2].replace(/^(?:assign |rename )?unassigned_\d+ → /, 'name ').replace(/^(?:assign |rename )?(\S+) → (\S+)$/, 'rename $1 to $2').replace(' ↔ ', ' and ')
    .replace(NAMES_RE, (n) => (isUnassigned(n) ? 'an unnamed part' : partLabel(n)));
  return t[0].toUpperCase() + t.slice(1);
}
/** Does group `name` have other pieces among `groups` (the same part of the same entity, another piece number)? */
export const isSplit = (groups, name) => { const base = String(name || '').replace(/\d+$/, ''); return (groups || []).some((g) => g?.name !== name && String(g?.name || '').replace(/\d+$/, '') === base); };
/** Every group of the scene moved to the other role (Bottom n <-> Top n): who and name swapped, nothing else; toys and tentacles stay. */
export const swapWho = (groups) => (groups || []).map((g) => {
  const e = entity(g.who), to = e && (e.kind === 'bottom' || e.kind === 'top') ? whoId(e.kind === 'bottom' ? 'top' : 'bottom', e.n) : null;
  return to ? { ...g, who: to, name: g.name.replace(/^[^_]+(?=_)/, to) } : g;
});
export const MASK_W = 320;
export const THRESHOLD = 0.5;   // the soft mask's edge: the fitted polygon follows mask >= 0.5
export const POLY_EPS = 0.0025; // RDP tolerance, frame heights (grown x1.5 until <= POLY_MAX vertices)
export const POLY_MAX = 64;
export const POLY_EPS_REL = 0.02;   // ... and at most this x the part's equivalent radius: a tolerance made for big parts must not cut a small one's corners
const LEVELS = 15;

export const maskSize = (aspect) => ({ w: MASK_W, h: Math.max(8, Math.round(MASK_W / (aspect || 16 / 9))) });
export const newMask = ({ w, h }) => ({ w, h, a: new Float32Array(w * h) });
export const cloneMask = (m) => ({ w: m.w, h: m.h, a: m.a.slice() });

// The brush (paw-1mo): a round stamp whose 0.5 level sits exactly at radius r (the ring the overlay draws), full inside
// r x (1 - SOFT), nothing past r x (1 + SOFT), linear between. Painting keeps the larger value and erasing the smaller
// (max / min, never adds up): the fitted edge is where the ring passed, however fast, slow or often the stroke went
// there, and a single click paints a whole disc.
export const SOFT = 0.25;
/** The brush swept from p to q ([x, y] mask px, a capsule: continuous at any speed), radius r px. */
export function stroke(m, p, q, r, { erase = false } = {}) {
  const { w, h, a } = m, R = r * (1 + SOFT), dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy;
  const x0 = Math.max(0, Math.floor(Math.min(p[0], q[0]) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(p[0], q[0]) + R));
  const y0 = Math.max(0, Math.floor(Math.min(p[1], q[1]) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(p[1], q[1]) + R));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, t = L2 ? Math.min(1, Math.max(0, ((px - p[0]) * dx + (py - p[1]) * dy) / L2)) : 0;
      const v = Math.min(1, (1 + SOFT - Math.hypot(px - p[0] - t * dx, py - p[1] - t * dy) / r) / (2 * SOFT));
      if (v <= 0) continue;
      const i = y * w + x;
      a[i] = erase ? Math.min(a[i], 1 - v) : Math.max(a[i], v);
    }
  }
}
/** One stamp at (cx, cy). */
export const dab = (m, cx, cy, r, opts) => stroke(m, [cx, cy], [cx, cy], r, opts);

/** Polygon [[x, y], ...] (0..1) -> mask (1 inside, pixel centers, even-odd scanlines). */
export function rasterPoly(poly, size) {
  const m = newMask(size), { w, h, a } = m;
  if (!poly || poly.length < 3) return m;
  const P = poly.map(([x, y]) => [x * w, y * h]);
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length];
      if ((ay <= yc) !== (by <= yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) a[y * w + x] = 1;
  }
  return m;
}

// 8 neighbors, clockwise on screen (y down): E, SE, S, SW, W, NW, N, NE
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];

/** The mask's 8-connected blobs at THRESHOLD: {lab (blob id per px, 0 = none), n: [px count per id, index 0 unused]}. */
function label(m) {
  const { w, h, a } = m, lab = new Int32Array(w * h), n = [0], stack = [];
  for (let i = 0; i < w * h; i++) {
    if (a[i] < THRESHOLD || lab[i]) continue;
    const id = n.length;
    let c = 0;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j - x) / w;
      c++;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], ny = y + DY[d], k = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !lab[k] && a[k] >= THRESHOLD) { lab[k] = id; stack.push(k); }
      }
    }
    n.push(c);
  }
  return { lab, n };
}
export const MIN_ISLAND = 4;   // px: a smaller blob (an erase leftover) is not a patch of its own

/** The mask's value at (x, y) mask px, bilinear between pixel centers, 0 outside. */
function sample(m, x, y) {
  const fx = x - 0.5, fy = y - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
  const at = (X, Y) => (X >= 0 && Y >= 0 && X < m.w && Y < m.h ? m.a[Y * m.w + X] : 0);
  return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
}
/** Blob `id`'s outer boundary -> polygon (0..1, <= POLY_MAX vertices) | null. Marching squares on the SOFT mask at THRESHOLD (a
 *  sub-pixel iso-line, however few pixels the part has; a part is padded by a pixel so one at the frame's edge still closes), the
 *  smallest closed chain round the blob's strongest pixel (paw-4kdj: its first could sit exactly on THRESHOLD, the iso-line
 *  through its center: no chain enclosed it and the part had no outline), RDP-simplified. Before paw-s63m this walked the thresholded pixels (Moore
 *  tracing) and moved each corner outward: a part 4-5 mask px wide was a square or an octagon and lost a third of its area. */
function outline(m, lab, id) {
  const { w, h, a } = m, W = w + 2, H = h + 2, s = new Float32Array(W * H).fill(1);
  let px = 0, start = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; s[(y + 1) * W + x + 1] = THRESHOLD - a[i]; if (lab[i] === id) { px++; if (start < 0 || a[i] > a[start]) start = i; } }
  const sx = (start % w) + 1.5, sy = Math.floor(start / w) + 1.5;
  let best = null, ba = Infinity;
  for (const c of contours(s, W, H)) {
    if (!c.closed || c.p.length < 3 || !inPoly(c.p, sx, sy)) continue;
    const ar = polyArea(c.p);
    if (ar < ba) { ba = ar; best = c.p; }
  }
  if (!best) return null;
  let eps = Math.min(POLY_EPS * h, POLY_EPS_REL * Math.sqrt(px / Math.PI)), poly = rdpClosed(best, eps);
  while (poly.length > POLY_MAX) poly = rdpClosed(best, (eps *= 1.5));
  return poly.length >= 3 ? poly.map(([X, Y]) => [+(Math.min(w, Math.max(0, X - 1)) / w).toFixed(4), +(Math.min(h, Math.max(0, Y - 1)) / h).toFixed(4)]) : null;
}

/**
 * The polygon fitted to a mask: threshold at THRESHOLD, the largest 8-connected blob, its outer boundary (Moore
 * tracing), RDP-simplified to <= POLY_MAX vertices, each vertex moved onto the sub-pixel THRESHOLD edge.
 * -> {poly: [[x, y], ...] 0..1 | null, blobs: patches (blobs of MIN_ISLAND px or more, the largest counted always),
 *     islands: the other patches' outlines (not tracked: the overlay shows them and offers to split them off)}.
 */
export function fitPoly(m) {
  const { lab, n } = label(m);
  let best = 0;
  for (let id = 1; id < n.length; id++) if (n[id] > (n[best] || 0)) best = id;
  if (!best) return { poly: null, blobs: 0, islands: [] };
  const islands = [];
  for (let id = 1; id < n.length; id++) if (id !== best && n[id] >= MIN_ISLAND) { const q = outline(m, lab, id); if (q) islands.push(q); }
  return { poly: outline(m, lab, best), blobs: 1 + islands.length, islands };
}

/** The mask cut into one mask per patch (largest first): each soft pixel goes to the nearest patch (8-neighbor
 *  steps), specks under MIN_ISLAND px join their nearest patch too. [] for an empty mask. */
export function splitMask(m) {
  const { w, h, a } = m, { lab, n } = label(m);
  const ids = n.map((c, id) => id).filter((id) => id && n[id] >= MIN_ISLAND).sort((p, q) => n[q] - n[p]);
  if (!ids.length) return [];
  const own = owners(m, lab, (id) => ids.includes(id));
  return ids.map((id) => { const o = newMask(m); for (let i = 0; i < w * h; i++) if (own[i] === id) o.a[i] = a[i]; return o; });
}
/** Every painted px (a > 0) -> the blob it belongs to: its own, else the nearest blob `use(id)` admits (multi-source BFS, 8-neighbor steps). */
function owners(m, lab, use) {
  const { w, h, a } = m, own = new Int32Array(w * h), queue = [];
  for (let i = 0; i < w * h; i++) if (lab[i] && use(lab[i])) { own[i] = lab[i]; queue.push(i); }
  for (let k = 0; k < queue.length; k++) {
    const j = queue[k], x = j % w, y = (j - x) / w;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX[d], ny = y + DY[d], i = ny * w + nx;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && !own[i] && a[i] > 0) { own[i] = own[j]; queue.push(i); }
    }
  }
  return own;
}

/** paw-1co9: an erase leaves each patch it cut into ONE piece. A patch of `before` (8-connected at THRESHOLD) that the erase
 *  took pixels from keeps the piece of `after` holding the most `keep` points (mask px: the group's SAM positives; ties and
 *  none: the largest); its other pieces, and a piece under MIN_ISLAND px (a crumb), go with their soft rim. Patches the erase
 *  did not touch, and paint outside `before` (the magnet), stay. Only removes: nothing erased comes back. -> a new mask, or
 *  `after` itself when nothing goes. */
export function eraseIslands(before, after, keep = []) {
  const { w, h } = after, A = label(after), B = label(before), nA = A.n.length;
  if (before.w !== w || before.h !== h || nA < 2) return after;
  const parent = new Int32Array(nA), held = new Int32Array(nA), lost = new Uint8Array(B.n.length), best = new Int32Array(B.n.length);
  for (let i = 0; i < w * h; i++) {
    const p = B.lab[i];
    if (!p) continue;
    if (after.a[i] < THRESHOLD) lost[p] = 1;
    else if (!parent[A.lab[i]]) parent[A.lab[i]] = p;
  }
  for (const [x, y] of keep || []) { const X = Math.floor(x), Y = Math.floor(y); if (X >= 0 && Y >= 0 && X < w && Y < h && A.lab[Y * w + X]) held[A.lab[Y * w + X]]++; }
  for (let id = 1; id < nA; id++) {
    const p = parent[id], b = best[p];
    if (p && lost[p] && (!b || held[id] > held[b] || (held[id] === held[b] && A.n[id] > A.n[b]))) best[p] = id;
  }
  const gone = (id) => { const p = parent[id]; return !!p && !!lost[p] && (id !== best[p] || A.n[id] < MIN_ISLAND); };
  let any = false;
  for (let id = 1; id < nA && !any; id++) any = gone(id);
  if (!any) return after;
  const own = owners(after, A.lab, () => true), out = newMask(after);
  for (let i = 0; i < w * h; i++) if (!own[i] || !gone(own[i])) out.a[i] = after.a[i];
  return out;
}

/** Mask m moved by (dx, dy) mask px, scaled by s and turned by rot (radians, pixel space) about (cx, cy) (bilinear). */
export function transformMask(m, { dx = 0, dy = 0, s = 1, cx = 0, cy = 0, rot = 0 } = {}) {
  const o = newMask(m), c = Math.cos(rot), n = Math.sin(rot);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const u = (x + 0.5 - dx - cx) / s, v = (y + 0.5 - dy - cy) / s;
    o.a[y * m.w + x] = sample(m, cx + u * c + v * n, cy - u * n + v * c);
  }
  return o;
}

/** The mask's value at frame point (nx, ny) (0..1 coords). */
export const maskAt = (m, nx, ny) => sample(m, nx * m.w, ny * m.h);

/** Point-in-polygon (even-odd). */
export function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export const polyArea = (p) => Math.abs((p || []).reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) / 2;
/** Indices of the groups whose outline holds (x, y) (0..1), smallest first (the one on top of an overlap). */
export const groupsAt = (groups, x, y) => (groups || []).map((g, k) => k).filter((k) => groups[k].poly?.length >= 3 && inPoly(groups[k].poly, x, y)).sort((p, q) => polyArea(groups[p].poly) - polyArea(groups[q].poly));

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
  let k = 0, dm = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
    if (d > dm) { dm = d; k = i; }
  }
  return dm <= eps ? [pts[0], pts[pts.length - 1]] : [...rdp(pts.slice(0, k + 1), eps).slice(0, -1), ...rdp(pts.slice(k), eps)];
}
/** RDP on a closed ring: split at the point farthest from the first, simplify both halves. */
function rdpClosed(ring, eps) {
  let k = 0, dm = -1;
  for (let i = 1; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > dm) { dm = d; k = i; } }
  const a = rdp(ring.slice(0, k + 1), eps), b = rdp([...ring.slice(k), ring[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** Mask -> {w, h, rle: [level 0..15, run, ...]}; decode is its inverse (levels / 15). */
export function encodeMask(m) {
  const rle = [];
  let v = -1, n = 0;
  for (let i = 0; i < m.a.length; i++) {
    const q = Math.round(Math.min(1, Math.max(0, m.a[i])) * LEVELS);
    if (q === v) n++;
    else { if (n) rle.push(v, n); v = q; n = 1; }
  }
  if (n) rle.push(v, n);
  return { w: m.w, h: m.h, rle };
}
export function decodeMask(e) {
  const m = newMask(e), { a } = m;
  let i = 0;
  for (let k = 0; k + 1 < (e.rle?.length || 0) && i < a.length; k += 2) { a.fill(e.rle[k] / LEVELS, i, Math.min(a.length, i + e.rle[k + 1])); i += e.rle[k + 1]; }
  return m;
}
/** A stored group's mask at `size` (its own when it has one of that size, else its polygon rasterized). */
export const maskOf = (g, size) => (g.mask?.w === size.w && g.mask?.h === size.h && Array.isArray(g.mask.rle) ? decodeMask(g.mask) : rasterPoly(g.poly, size));

// ---- paw-yx6q: what the owner erased from a group stays erased. `g.erased` = {w, h, rle} (0 / 15 levels) on the group's seed
// frame: every later result for that group (a stroke, a SAM regrow or refinement, the dial, fill) is cut by it, until a paint
// stroke of the same group goes over it again. Saved with the group (scene.groups in the .pawproj); Track sends it as polygons.
/** Group g's erase record at `size` as 0 / 1 (Uint8Array w x h), or null. Another size: nearest-neighbor resampled. */
export function erasedOf(g, size) {
  const e = g?.erased;
  if (!e || !Array.isArray(e.rle) || !(e.w > 0) || !(e.h > 0)) return null;
  const m = decodeMask(e), out = new Uint8Array(size.w * size.h);
  for (let y = 0; y < size.h; y++) for (let x = 0; x < size.w; x++) out[y * size.w + x] = m.a[Math.min(e.h - 1, Math.floor(((y + 0.5) * e.h) / size.h)) * e.w + Math.min(e.w - 1, Math.floor(((x + 0.5) * e.w) / size.w))] >= THRESHOLD ? 1 : 0;
  return out;
}
/** The erase record after a gesture: `er` (or none) plus the pixels an erase swept (`swept`, >= 0.5), less the pixels a paint
 *  stroke of the same group covered (`painted`, >= 0.5). -> Uint8Array | null (nothing erased). */
export function nextErased(er, n, { swept = null, painted = null } = {}) {
  if (!er && !swept) return null;
  const out = er ? er.slice() : new Uint8Array(n);
  let any = 0;
  for (let i = 0; i < n; i++) {
    if (swept && swept[i] >= THRESHOLD) out[i] = 1;
    if (painted && painted[i] >= THRESHOLD) out[i] = 0;
    any |= out[i];
  }
  return any ? out : null;
}
/** Mask m with the erased pixels at 0 (a new mask when anything changed, else m). */
export function clipErased(m, er) {
  if (!er) return m;
  let a = null;
  for (let i = 0; i < m.a.length; i++) if (er[i] && m.a[i] > 0) { a ||= m.a.slice(); a[i] = 0; }
  return a ? { w: m.w, h: m.h, a } : m;
}
/** Group g with erase record er (Uint8Array at `size` | null: the key goes). */
export function withErased(g, er, size) {
  const { erased: _, ...r } = g;   // eslint-disable-line no-unused-vars
  return er ? { ...r, erased: encodeMask({ w: size.w, h: size.h, a: er }) } : r;
}
/** An encoded mask as outlines (0..1 frame): every patch of 4 px or more. */
function maskPolys(e) {
  if (!e?.rle?.length) return [];
  const f = fitPoly(decodeMask(e));
  return f.poly ? [f.poly, ...f.islands] : [];
}
/** The erase record as outlines for Track (PROTOCOL v4.53 `track.groups[].erased`). */
export const erasedPolys = (g) => maskPolys(g?.erased);

// ---- paw-njnf: the knot is a SECTION of a penis group, not a group of its own; taxonomy v3: the stomach bulge is the torso's (INNER).
// `g[INNER[part]]` = {w, h, rle} (0 / 15 levels), always inside the parent's own mask: painted with the inner brush on the parent, erased with
// Shift; absent = none (the usual case). Track sends a penis' knot as the penis entry's `knot` outlines (v4.54): its points are a labeled
// subset of the penis' points, so it shares the penis' fit and re-placement; the sidecar reports its center as sem_<who>_knot_*.
const partOf = (g) => g?.part || splitName(g?.name).part;
const whoOf = (g) => g?.who || splitName(g?.name).who;
/** The inner section part group g's part has ('knot' on a penis, 'stomachbulge' on a torso), else null. */
export const innerOf = (g) => (!g || isUnassigned(g) || isIgnore(g) ? null : INNER[partOf(g)] || null);
// An unnamed group's secondary (the owner paints first, names after): stored under PENDING ({w, h, rle}, the same shape) until the group
// gets its part, then under that part's INNER id (withName). One secondary per group: a group carrying one can only be a part that has one.
export const PENDING = 'secondary';
/** The key group g's secondary is stored under: its part's INNER id, PENDING on an unnamed group, else null. */
export const secKeyOf = (g) => innerOf(g) || (g && isUnassigned(g) ? PENDING : null);
/** The key of the secondary group g carries (PENDING or an INNER id), else null. */
export const carriedSec = (g) => (g ? [PENDING, ...SECTIONS].find((k) => Array.isArray(g[k]?.rle)) || null : null);
/** May group g become `part`? Not a part without a secondary while it carries one (erase the secondary first). */
export const mayBePart = (g, part) => !carriedSec(g) || !!INNER[part];
/** The secondary g carries moved to the key its new name gives it (a part without one: kept pending). */
function moveSection(g) {
  const from = carriedSec(g), to = secKeyOf(g) || PENDING;
  if (!from || from === to) return g;
  const { [from]: e, ...r } = g;
  return clipSection({ ...r, [to]: e });
}
/** Is the secondary stored under `key` kept inside its owner? (Not the pending one: the part is not known yet; not ESCAPES.) */
export const clipsTo = (key) => !!key && key !== PENDING && !ESCAPES.includes(key);
/** Group g with its secondary clipped to its own mask (clipsTo), at the secondary's stored size; nothing outside: the secondary goes.
 *  -> g itself when nothing changed. */
export function clipSection(g) {
  const key = secKeyOf(g), e = key && g?.[key];
  if (!clipsTo(key) || !e?.rle || !(e.w > 0) || !(e.h > 0) || !(g.mask?.rle || g.poly?.length >= 3)) return g;
  const size = { w: e.w, h: e.h }, sec = sectionOf(g, size), own = maskOf(g, size).a;
  let cut = false;
  for (let i = 0; i < sec.length; i++) if (sec[i] > 0 && own[i] < THRESHOLD) { sec[i] = 0; cut = true; }
  return cut ? withSection(g, sec, size) : g;
}
/** Group g's inner section at `size` (Float32Array 0..1, w x h; inside g's own mask unless ESCAPES or pending) | null. */
export function sectionOf(g, size) {
  const key = secKeyOf(g), e = key && g[key];
  if (!e || !Array.isArray(e.rle) || !(e.w > 0) || !(e.h > 0)) return null;
  const m = decodeMask(e);
  if (e.w === size.w && e.h === size.h) return m.a;
  const out = new Float32Array(size.w * size.h);
  for (let y = 0; y < size.h; y++) for (let x = 0; x < size.w; x++) out[y * size.w + x] = m.a[Math.min(e.h - 1, Math.floor(((y + 0.5) * e.h) / size.h)) * e.w + Math.min(e.w - 1, Math.floor(((x + 0.5) * e.w) / size.w))];
  return out;
}
/** Group g with inner section a (Float32Array at `size`; null or empty: the key goes). A part without a section: g unchanged. */
export function withSection(g, a, size) {
  const key = secKeyOf(g);
  if (!key) return g;
  const { [key]: _, ...r } = g;   // eslint-disable-line no-unused-vars
  return a && a.some((v) => v >= THRESHOLD) ? { ...r, [key]: encodeMask({ w: size.w, h: size.h, a }) } : r;
}
// ---- One owner per pixel (owner ruling 2026-11-21): on a label picture every pixel (>= THRESHOLD) belongs to at most ONE region, across
// every character, toy and tentacle. Exempt: ignore regions; a secondary against its own owner (stored on it, or a stand-alone group of
// that secondary's part and the owner's character, which Accept folds onto it). A secondary that may leave its owner
// (ESCAPES, a pending one) competes like a region of its own; a clipped one stays inside its owner (clipSection).
const claimBoxes = new WeakMap();   // a mask's Float32Array -> {x0, y0, x1, y1, n}: the box and count of its px >= THRESHOLD
function claimBox(a, w) {
  let b = claimBoxes.get(a);
  if (b) return b;
  let x0 = w, y0 = Infinity, x1 = -1, y1 = -1, n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] >= THRESHOLD) { n++; const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  b = { x0, y0, x1, y1, n };
  claimBoxes.set(a, b);
  return b;
}
/**
 * The regions of one picture with every contested px given to ONE claimant -> `groups` itself when nothing changed, else a new list: each
 * loser cut there (0), its polygon refitted, its clipped secondary clipped again; a region left with no px is removed. Who keeps a px:
 * `win` (a forced stroke's region), then a region in `prev` (stored before this write: a plain stroke, a grow, a move never takes from
 * it), then a painted or confirmed region over an unconfirmed suggestion, then the smaller claim, then the earlier in the list. Groups not
 * in `prev` get their clipped secondary clipped. Works on the claims' bounding boxes only. size: the mask size; maskOf(g): {w, h, a} at it.
 */
export function resolveOwners(groups, { size, maskOf: mOf = (g) => maskOf(g, size), prev = null, win = null } = {}) {
  const { w, h } = size, cl = [];
  let list = groups;
  (groups || []).forEach((g, k) => {
    if (!g || isIgnore(g)) return;
    const sure = g === win ? 3 : prev?.has(g) ? 2 : 1, conf = isSuggested(g) || g.unconfirmed ? 0 : 1, a = mOf(g).a;
    if (sure < 2) { const c = clipSection(g); if (c !== g) { if (list === groups) list = [...groups]; list[k] = g = c; } }
    cl.push({ k, g, sec: false, a, sure, conf, ...claimBox(a, w) });
    const key = secKeyOf(g), s = key && !clipsTo(key) ? sectionOf(g, size) : null;
    if (s) cl.push({ k, sec: true, a: s, sure, conf, ...claimBox(s, w) });
  });
  const ownsSec = (o, s) => !isUnassigned(o) && !isUnassigned(s) && INNER[partOf(o)] === partOf(s) && whoOf(o) === whoOf(s);
  const better = (p, q) => p.sure !== q.sure ? p.sure > q.sure : p.conf !== q.conf ? p.conf > q.conf : p.n !== q.n ? p.n < q.n : p.k < q.k;
  for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) {
    const p = cl[i], q = cl[j];
    if (p.k === q.k || !p.n || !q.n || (!p.sec && !q.sec && (ownsSec(p.g, q.g) || ownsSec(q.g, p.g)))) continue;
    const X0 = Math.max(p.x0, q.x0), X1 = Math.min(p.x1, q.x1), Y0 = Math.max(p.y0, q.y0), Y1 = Math.min(p.y1, q.y1);
    if (X0 > X1 || Y0 > Y1) continue;
    const [win1, lose] = better(p, q) ? [p, q] : [q, p];
    for (let y = Y0; y <= Y1; y++) for (let x = X0, i0 = y * w; x <= X1; x++) {
      const at = i0 + x;
      if (win1.a[at] >= THRESHOLD && lose.a[at] >= THRESHOLD) { lose.out ||= lose.a.slice(); lose.out[at] = 0; }
    }
  }
  const gone = new Set();
  for (const c of cl) {
    if (!c.out) continue;
    if (list === groups) list = [...groups];
    const g = list[c.k];
    if (c.sec) { list[c.k] = withSection(g, c.out, size); continue; }
    const poly = fitPoly({ w, h, a: c.out }).poly;
    if (!poly) { gone.add(c.k); continue; }
    list[c.k] = clipSection({ ...g, poly, mask: encodeMask({ w, h, a: c.out }) });
  }
  return gone.size ? list.filter((_, k) => !gone.has(k)) : list;
}
/** Groups of a section's part (paw-njnf: an old knot group; v3: a bulge or tongue group) whose mask overlaps or touches (within 2 mask px)
 *  an owner group (INNER) of the same character on the same frame (within `slack` ms) become that owner's section (added to one it has;
 *  the owner's own mask is left as it was, the section clipped to it unless ESCAPES); the child group goes. Any other child group stays as
 *  it was. `parents`: the INNER owners folded onto (a pre-v3 label: the penis only); kid(g) / owner(g): which children may fold and onto
 *  which owners (default: any). -> {list, folded: [names]} | null (nothing folded). */
export function foldSections(list, slack = 20, parents = Object.keys(INNER), kid = () => true, owner = () => true) {
  let out = null;
  const folded = [];
  for (const k of list || []) {
    const par = isUnassigned(k) || isIgnore(k) ? null : parents.find((p) => INNER[p] === partOf(k));
    if (!par || k.off || !kid(k)) continue;
    const cur = out || list, who = whoOf(k);
    const size = k.mask?.w > 0 ? { w: k.mask.w, h: k.mask.h } : null;
    if (!size) continue;
    const km = maskOf(k, size).a;
    let best = -1, bestHit = 0;
    cur.forEach((p, j) => {
      if (p === k || p.off || isUnassigned(p) || partOf(p) !== par || whoOf(p) !== who || !owner(p) || !(Math.abs((p.t_ms ?? 0) - (k.t_ms ?? 0)) <= slack)) return;
      const pm = maskOf(p, size).a, hit = touching(km, pm, size.w, size.h, 2);
      if (hit > bestHit) { bestHit = hit; best = j; }
    });
    if (best < 0) continue;
    const p = cur[best], sec = sectionOf(p, size)?.slice() || new Float32Array(km.length);
    for (let i = 0; i < km.length; i++) sec[i] = Math.max(sec[i], km[i]);
    out = cur.filter((x) => x !== k).map((x) => (x === p ? withSection(p, sec, size) : x));
    folded.push(k.name);
  }
  return out ? { list: out, folded } : null;
}
/** The retired Extra ('x') in a project's shots (owner ruling 2026-11-21): an x that holds only shaft parts (penis, balls, sheath, knot)
 *  becomes Toy 1, any other x the next free Top (Top 2). One rule per project (every shot's x groups together). -> {shots, to: 'y1' |
 *  't<n>'} | null (no x). */
export function xToEntity(shots) {
  const xs = (shots || []).flatMap((s) => (s.groups || []).filter((g) => (g.who || splitName(g.name).who) === 'x'));
  if (!xs.length) return null;
  const toy = xs.every((g) => ['penis', 'balls', 'sheath', 'knot'].includes(partOf(g)));
  const to = toy ? 'y1' : nextOfKind(rosterOf((shots || []).flatMap((s) => s.groups || [])), 'top');
  const move = (g) => ((g.who || splitName(g.name).who) === 'x' ? { ...g, who: to, name: String(g.name).replace(/^x(?=_)/, to) } : g);
  return { to, shots: shots.map((s) => (s.groups?.some((g) => (g.who || splitName(g.name).who) === 'x') ? { ...s, groups: s.groups.map(move) } : s)) };
}
/** A RETIRED part's group under its v3 name (c1_thighs_l -> c1_thigh_l, paws -> foot, a hips alone -> torso); others unchanged. */
export function renamedV3(g) {
  const p = partOf(g), to = !isUnassigned(g) && !isIgnore(g) ? RETIRED[p] : null;
  if (!to) return g;
  const name = String(g.name).replace(new RegExp(`(^|_)${p}(?=(_[lr])?\\d*$)`), `$1${to}`);
  return { ...g, name, ...(g.part ? { part: to } : {}) };
}
/** A project's painted groups (one shot's list) in taxonomy v3: per character and frame (within `slack` ms) its hips and torso become ONE
 *  torso (the union of the masks, the polygon fitted again; the torso's flags and section kept, the hips' own erase record and flags
 *  dropped); then every RETIRED part takes its v3 name (renamedV3), a stomach / neck bulge group on its torso / neck becomes that
 *  part's section (foldSections), a knot on its penis (paw-njnf) and a tongue on its head likewise; one whose character has no such owner touching it on its frame stays a
 *  stand-alone group of its part. Everything
 *  else unchanged. -> {list, merged, renamed, folded} | null (nothing to convert). */
export function toTaxonomy3(list, slack = 20) {
  const has = (g) => !isUnassigned(g) && !isIgnore(g) && (partOf(g) in RETIRED || ['knot', 'stomachbulge', 'neckbulge', 'tongue'].includes(partOf(g)));
  if (!(list || []).some(has)) return null;
  let out = [...list], merged = 0, renamed = 0;
  for (const h of list) {
    if (isUnassigned(h) || partOf(h) !== 'hips') continue;
    const t = out.find((x) => x !== h && !isUnassigned(x) && partOf(x) === 'torso' && !!x.off === !!h.off && whoOf(x) === whoOf(h) && Math.abs((x.t_ms ?? 0) - (h.t_ms ?? 0)) <= slack);
    if (!t) continue;
    const size = t.mask?.w > 0 ? { w: t.mask.w, h: t.mask.h } : h.mask?.w > 0 ? { w: h.mask.w, h: h.mask.h } : maskSize();
    const a = maskOf(t, size).a, b = maskOf(h, size).a, joined = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) joined[i] = Math.max(a[i], b[i]);
    const poly = fitPoly({ ...size, a: joined }).poly;
    if (!poly) continue;
    out = out.filter((x) => x !== h).map((x) => (x === t ? { ...noPoints(t), poly, mask: encodeMask({ ...size, a: joined }) } : x));
    merged++;
  }
  out = out.map((g) => { const r = renamedV3(g); if (r !== g) renamed++; return r; });
  const f = foldSections(out, slack, ['penis', 'torso', 'neck', 'head']);
  return { list: f?.list || out, merged, renamed, folded: f?.folded || [] };
}
/** How many px of mask a (>= 0.5) lie within r px (Chebyshev) of mask b (>= 0.5). */
function touching(a, b, w, h, r) {
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (a[y * w + x] < THRESHOLD) continue;
    let hit = false;
    for (let dy = -r; dy <= r && !hit; dy++) for (let dx = -r; dx <= r && !hit; dx++) { const X = x + dx, Y = y + dy; hit = X >= 0 && Y >= 0 && X < w && Y < h && b[Y * w + X] >= THRESHOLD; }
    if (hit) n++;
  }
  return n;
}

/** A name not yet used in the scene's groups (tail, tail2, ...): the sidecar would rename a repeat the same way. */
export function freeName(groups, name) {
  const used = new Set((groups || []).map((g) => g.name));
  let n = name, k = 2;
  while (used.has(n)) n = name + k++;
  return n;
}
export const isPinned = (name) => !new RegExp(`^((?:${WHO_RE})_)?body\\d*$`).test(name) && !isIgnore(name);

/** Scene list with scene i's groups replaced ([] / null removes the key). */
export function setGroups(list, i, groups) {
  if (!list[i]) return list;
  return list.map((s, k) => { if (k !== i) return s; const { groups: _, ...r } = s; return groups?.length ? { ...r, groups } : r; });   // eslint-disable-line no-unused-vars
}

// ---- groups stay on the shot they are drawn in (Task 5.7), each on one frame: the Groups tool's take is that shot. The other
// shots of its action run (read.js runOf: one base span; a split base starts another run) draw theirs on their own frames under
// the same names, re-found from these (priorFor). T = the timeline (read.js Timeline; only `shots` is read by takeGroups).
/** The groups of shot i (what the Groups tool shows and edits there). */
export const takeGroups = (T, i) => T?.shots?.[i]?.groups || [];
/** paw-0apg: the take's groups drawn with the Groups tool off at frame t: all of them until a run covers t (an owner run:
 *  not a camera / modifier / derived fill one; a discarded run is gone from runs), then only those painted on frame t (the
 *  tool's frame identity: within 3/4 frame, at least 20 ms; a group without a frame: the take's first seed frame).
 *  tracking {t0, t1} | null: the span a running Track works on counts as covered (the picture follows it: what he painted on
 *  the seed frame lies on that frame alone). */
export function groupsShownAt(list, runs, t, frameMs, tracking = null) {
  if (!(tracking && t >= tracking.t0 && t < tracking.t1) && !(runs || []).some((r) => !r.tag && !r.mod && !r.derived && r.range && t >= r.range.start && t < r.range.end)) return list;
  const first = Math.min(...list.map((g) => g.t_ms).filter(Number.isFinite)), slack = Math.max(20, (frameMs || 33) * 0.75);
  return list.filter((g) => Math.abs((Number.isFinite(g.t_ms) ? g.t_ms : first) - t) <= slack);
}
/** paw-o74b.1: shot i's groups that cannot be seeds (paw-p42x census: takes painted before the second seed): a frame outside
 *  the shot (stale), or one part twice on one frame (within slack ms: the later one in the list is kept). ->
 *  {list (the shot's groups without them), stale, dups} | null (nothing to drop). */
export function tidySeeds(list, i, slack = 20) {
  const s = list?.[i], take = s?.groups || [];
  if (!take.length) return null;
  const stale = take.filter((g) => Number.isFinite(g.t_ms) && (g.t_ms < s.start_ms || g.t_ms >= s.end_ms));
  const live = take.filter((g) => !stale.includes(g)), dups = live.filter((g, k) => live.some((h, j) => j > k && h.name === g.name && Math.abs(h.t_ms - g.t_ms) <= slack));
  return stale.length || dups.length ? { list: live.filter((g) => !dups.includes(g)), stale: stale.length, dups: dups.length } : null;
}
/** The groups drawn on the other shots of shot i's action run: the names to re-find, the nearest frame to shot i's start first. */
export function otherTakeGroups(T, i) {
  const r = runOf(T, i), s = T.shots[i];
  if (!r) return [];
  const all = T.shots.slice(r[0], r[1] + 1).filter((x) => x !== s).flatMap((x) => x.groups || []);
  return all.sort((a, b) => Math.abs(s.start_ms - a.t_ms) - Math.abs(s.start_ms - b.t_ms));
}
/** The prior list for suggest_groups (PROTOCOL v4.13) from the other shots of shot i's action run: one entry per identity (the
 *  nearest shot's), {name, who?, part?, side?, poly, his?} (his: that group is his, isHis; the sidecar ignores it, suggestedGroups
 *  hands it to the copy). [] when shot i has groups of its own or the run has none elsewhere. */
export function priorFor(T, i) {
  if (takeGroups(T, i).length) return [];
  const seen = new Set(), out = [];
  for (const g of otherTakeGroups(T, i)) {
    if (g.off || isIgnore(g) || seen.has(g.name) || !(g.poly?.length >= 3)) continue;
    seen.add(g.name);
    out.push({ name: g.name, ...(g.who ? { who: g.who, part: g.part || splitName(g.name).part, ...(g.side ? { side: g.side } : {}) } : { part: splitName(g.name).part }), poly: g.poly, ...(isHis(g) ? { his: true } : {}) });
  }
  return out;
}
/** A short fingerprint of an encoded mask (its run-length numbers): a SAM state (`sam.fp`) is good only while the group's mask is still the one it came with. */
export function maskFp(m) {
  let h = 2166136261 >>> 0;
  for (const v of m?.rle || []) h = Math.imul(h ^ (v | 0), 16777619) >>> 0;
  return `${m?.rle?.length || 0}:${h.toString(36)}`;
}
/** Suggest's result groups -> stored groups on frame t (re-found ones keep `prior` / `unconfirmed`, and `his` when the prior entry
 *  they re-find was his: priorFor's list as `prior`); mask(poly) -> its encoded mask.
 *  paw-5r1: a paired part's side is only the sidecar's proposal (a character's first L, its second R): when that side of the part is
 *  already painted here and the other is not, the suggestion takes the other (a second hand is the R one), never a repeat of the L.
 *  A secondary (INNER) is never offered loose (owner report 2026-11-21): the sidecar's `section` {part, poly} rides on its owner; a
 *  stand-alone secondary folds onto a suggested owner of its character it touches, else stays only inside a painted owner of its
 *  character (clipped unless ESCAPES, `on` = that owner's name; Accept folds it), else it is dropped. */
/** The name a proposed group takes among `list`: a paired part's side flips when that side is taken and the other is not (pairSide),
 *  a repeat gets the next free number (freeName). */
export function proposalName(list, name) {
  const s0 = splitName(name), base = s0.who && PAIRED.includes(s0.part) && s0.side ? groupName({ ...s0, side: pairSide(new Set(list.map((g) => g.name.replace(/\d+$/, ''))), s0.who, s0.part, s0.side) }) : name;
  return freeName(list, base);
}
export function suggestedGroups(res, t, used, mask, prior = []) {
  const list = [...used], out = [];
  for (const x of res?.groups || []) {
    if (!(x.poly?.length >= 3)) continue;
    const name = x.unconfirmed ? x.name : proposalName(list, x.name), q = splitName(name);
    const g = { name, poly: x.poly, pinned: x.pinned !== false && isPinned(name), t_ms: Math.round(t), score: x.score, source: x.source || 'tagger', mask: mask(x.poly),
      ...(q.who ? { who: q.who, part: x.part || q.part, ...(q.side ? { side: q.side } : {}) } : {}), ...(x.unconfirmed ? { unconfirmed: true, prior: x.prior, ...(prior.some((p) => p.his && p.name === x.prior) ? { his: true } : {}) } : {}),
      ...(x.tentative ? { tentative: true } : {}), ...(x.mask_from ? { mask_from: x.mask_from } : {}), ...(x.sam?.mask ? { sam: { pos: x.sam.pos || [], neg: x.sam.neg || [], mask: x.sam.mask } } : {}), ...(Number.isFinite(x.who_conf) ? { who_conf: x.who_conf } : {}), ...(x.on ? { on: x.on } : {}), ...(x.occluded ? { occluded: x.occluded } : {}) };   // v4.18; v4.29: mask_from sam | head | cam = who drew the outline: a learned suggestion below the seeder's confidence
    if (g.sam) g.sam.fp = maskFp(g.mask);   // v4.37 (paw-om3e): the prompts Suggest sent to SAM and SAM's chosen mask, so the dab / loosen dial re-ask SAM from them after Accept
    const key = INNER[g.part || q.part], sec = Array.isArray(x[key]?.rle) ? x[key] : x.section?.poly?.length >= 3 && key === x.section.part ? mask(x.section.poly) : null;   // a mask chain's proposal carries it as stored
    const g2 = sec?.rle ? clipSection({ ...g, [key]: sec }) : g;
    list.push(g2); out.push(g2);
  }
  return (foldSections(out, 20, undefined, (k) => !k.on)?.list || out).map((k) => (SECTIONS.includes(partOf(k)) && !isUnassigned(k) ? onPainted(k, used) : clipSection(k))).filter(Boolean);
}
/** Stand-alone secondary k on a painted owner of its character in `used` (same frame, touching within 2 px): k clipped to that owner
 *  (unless ESCAPES) with `on` = the owner's name; null when there is none or nothing of k lies inside it. */
function onPainted(k, used) {
  if (!k.mask?.w) return null;
  const size = { w: k.mask.w, h: k.mask.h }, km = maskOf(k, size).a, part = partOf(k), who = whoOf(k);
  let best = null, bm = null, hit0 = 0;
  for (const p of used || []) {
    if (p.off || isUnassigned(p) || isIgnore(p) || isSuggested(p) || INNER[partOf(p)] !== part || whoOf(p) !== who || !(Math.abs((p.t_ms ?? 0) - (k.t_ms ?? 0)) <= 20)) continue;
    const pm = maskOf(p, size).a, hit = touching(km, pm, size.w, size.h, 2);
    if (hit > hit0) { hit0 = hit; best = p; bm = pm; }
  }
  if (!best) return null;
  if (ESCAPES.includes(part)) return { ...k, on: best.name };
  const a = km.map((v, i) => (bm[i] >= THRESHOLD ? v : 0)), poly = fitPoly({ ...size, a }).poly;
  return poly ? { ...k, poly, mask: encodeMask({ ...size, a }), on: best.name } : null;
}
// paw-r6t0: Suggest returns every candidate with its score; the app SHOWS only those at or above the confidence the owner sets (live).
export const SUGGEST_CONF = 0.8;                 // default shown confidence
export const SUGGEST_CONF_MIN = 0.3;             // the control's range (below it the candidates are noise)
export const YOUNG_PICTURES = 30;                // a head trained on fewer pictures than this is rough (pawtrack: none; the app says so)
/** Is suggestion g shown at confidence `conf`? Painted groups and re-found ones (unconfirmed) always are; scoreless ones when their part is offered. */
export const shownAt = (g, conf) => !isSuggested(g) || !!g.unconfirmed || (partShown(g.part || splitName(g.name).part) && (!Number.isFinite(g.score) || g.score >= conf - 1e-9));   // paw-43vn: a part furry items off does not offer stays held, like one below the confidence
/** A group list split by confidence: {shown, hidden} (the order kept). */
export function splitByConfidence(list, conf) {
  const shown = [], hidden = [];
  for (const g of list || []) (shownAt(g, conf) ? shown : hidden).push(g);
  return { shown, hidden };
}
/** "9 shown · 6 more below 80 %" (nothing hidden: "9 shown"). */
export const shownLine = (n, hidden, conf) => `${n} shown${hidden ? ` · ${hidden} more below ${Math.round(conf * 100)} %` : ''}`;
export const WHO_GATE = 0.95;   // = pawtrack/bodies.py GATE: at or above this the sidecar's Bottom / Top is applied by itself; below it the character is the owner's (active one, hover 1 / 2 / 3) and the label says '?'
/** How the characters were decided (suggest_groups' `who` record): '2 bodies · roles: left-head fallback'. */
export function whoNote(w) {
  if (!w) return '';
  if (w.fallback) return 'bodies: not split (' + w.fallback + ')';
  const by = { solo: 'solo = Bottom', left: 'roles: left-head fallback', role: 'roles learned', painted: "named from this video's painted shots", given: 'named from your labels' }[w.by] || w.by;
  return `${w.bodies} ${w.bodies === 1 ? 'body' : 'bodies'} · ${by}${w.sam && !['used', 'none'].includes(w.sam) ? ' · SAM off' : ''}`;
}
/** The plain note when the active dataset's head was trained on few pictures (seeder = the sidecar's record), else ''. */
export function youngNote(seeder, name) {
  const n = seeder?.frames;
  if (!Number.isFinite(n) || n >= YOUNG_PICTURES) return '';
  return `${name || 'This dataset'} has ${n} labeled picture${n === 1 ? '' : 's'}: suggestions will be rough until about ${YOUNG_PICTURES}+`;
}
/** Group g accepted as it is (a re-found one: the owner says it is right). */
export const confirmGroup = (g) => { if (!g?.unconfirmed) return g; const { unconfirmed: _, prior: __, ...r } = g; return r; };   // eslint-disable-line no-unused-vars

/** Shot list with shot i holding `groups` (the Doc's normShots then places each on the shot holding its frame). */
export const setTakeGroups = setGroups;

/** The track request's `groups` for (t0, t1) on timeline T (read.js): every shot's groups that are on, have a polygon and were
 *  painted inside both that shot and the range; the shaft default read as the Groups tool reads it (shaftShot). */
export function trackGroups(T, t0, t1) {
  const out = [];
  const put = (x) => { const twin = out.findIndex((o) => o.name === x.name && o.t_ms === x.t_ms); if (twin >= 0) out.splice(twin, 1); out.push(x); };   // paw-o74b.1: one part twice on one frame (an older project): the later one
  for (const [i, s] of (T?.shots || []).entries()) {
    if (!(s.end_ms > t0 && s.start_ms < t1)) continue;
    let sh = null;   // shaftShot(T, i), read once a pinned group asks
    for (const g of s.groups || []) {   // a stand-alone secondary (a knot with the shaft inside) is tracked as the group it is
      if (g.off || isUnassigned(g) || isIgnore(g) || !(g.poly?.length >= 3) || !Number.isFinite(g.t_ms) || g.t_ms < s.start_ms || g.t_ms >= s.end_ms || g.t_ms < t0 || g.t_ms >= t1) continue;
      const er = erasedPolys(g), t = Math.round(g.t_ms), pinned = g.pinned !== false;   // paw-yx6q (v4.53): no points seeded there, no shaft mask there on the seed frame
      // paw-xlse7: `key` = the act's key part, its depth plays by default where SAM is sure (isKey)
      // paw-h09vt: a penis keeps its knot (v4.54 `knot` outlines on the whole shaft: SAM's shaft mask and the points cover it); every other secondary splits off
      // a part SAM measures for depth goes whole too (the hand with its fingers, the foot with its toes: what goes in), its section still its own group (the sidecar seeds the hand's points off the fingers: partlabel.sits_on)
      const shaft = pinned && isShaft(g, (sh ??= shaftShot(T, i))), depth = pinned && isDepth(g, sh), knotted = pinned && innerOf(g) === 'knot';
      const kn = knotted ? maskPolys(g.knot) : [], own = pinned ? splitSection(g) : null, whole = knotted || depth;
      const src = { ...(g.source ? { source: g.source } : {}), ...(g.unconfirmed ? { unconfirmed: true } : {}), ...(g.his ? { his: true } : {}) };   // whose it is (isHis): the run keeps which are his (flow-timing.js paintedOf); the sidecar ignores it
      put({ name: g.name, poly: (!whole && own?.poly) || g.poly, pinned, t_ms: t, ...(g.points?.length ? { points: g.points } : {}), ...(g.who ? { who: g.who, part: g.part || splitName(g.name).part, ...(g.side ? { side: g.side } : {}) } : {}),
        ...(shaft ? { shaft: true } : {}), ...(depth ? { depth: true } : {}), ...((shaft || depth) && isKey(g, sh) ? { key: true } : {}), ...(er.length ? { erased: er } : {}), ...(kn.length ? { knot: kn } : {}),
        ...(own?.poly ? { altPoly: whole ? own.poly : g.poly } : {}), ...src });   // a part with a section painted: its other outline (split / whole), so a seed's fingerprint never hangs on depth, a key-part change or an older Track (runs-add.js seedFps); the sidecar ignores it
      if (own?.section && !knotted) put({ ...own.section, pinned: true, t_ms: t, ...src });
    }
  }
  return out;
}
/** paw-q8we2: the ignore regions painted in [t0, t1) on timeline T, an entry per outline: what a SAM run is told is not its part
 *  (roi-part.js rivalsOf). ponytail: filled outlines (fitPoly has no holes): a closed ring counts to the part's own painting. */
export const ignoreRegions = (T, t0, t1) => (T?.shots || []).flatMap((s) => (s.groups || []).filter((g) => isIgnore(g) && !g.off && Number.isFinite(g.t_ms) && g.t_ms >= Math.max(t0, s.start_ms) && g.t_ms < Math.min(t1, s.end_ms))
  .flatMap((g) => (g.mask?.rle ? maskPolys(g.mask) : [g.poly]).filter((poly) => poly?.length >= 3).map((poly) => ({ name: g.name, poly, t_ms: Math.round(g.t_ms) }))));
/** Taxonomy v3 tracking of a secondary (INNER): owner group g's own outline from its area OUTSIDE its section, and the section as a group
 *  of its own ({name: who_section_side + g's repeat digits, poly, who?, part, side?}), so a long tongue never drags the head. Not the
 *  penis' knot (paw-h09vt: trackGroups sends it on the whole shaft as `knot`, v4.54). -> {poly, section} | null (no section painted). ponytail: a run-derived group's seed `points` are sent as they are.
 *  A section over nearly all of its part leaves a sliver no tracker can follow: the part goes whole then (SLIVER). */
const SLIVER = 0.25;   // of the part's area: the largest patch left outside its section is less
export function splitSection(g) {
  const key = innerOf(g), size = g?.mask?.w > 0 ? { w: g.mask.w, h: g.mask.h } : null, sec = key && size ? sectionOf(g, size) : null;
  if (!sec || !sec.some((v) => v >= THRESHOLD)) return null;
  const m = maskOf(g, size).a, rest = new Float32Array(m.length);
  for (let i = 0; i < m.length; i++) rest[i] = sec[i] >= THRESHOLD ? 0 : m[i];
  const sp = fitPoly({ ...size, a: sec }).poly, q = splitName(g.name), rep = /\d+$/.exec(g.name)?.[0] || '';
  const name = [q.who, key, q.side].filter(Boolean).join('_') + rep;
  const left = fitPoly({ ...size, a: rest }).poly;
  return { poly: left && polyArea(left) >= SLIVER * polyArea(g.poly) ? left : g.poly, section: sp ? { name, poly: sp, ...(q.who ? { who: q.who, part: key, ...(q.side ? { side: q.side } : {}) } : {}) } : null };
}


/** How many groups trackGroups(T, t0, t1) leaves out because they are not assigned yet (the Track warning). */
export function unassignedIn(scenes, t0, t1) {
  let n = 0;
  for (const s of scenes || []) if (s.end_ms > t0 && s.start_ms < t1) for (const g of s.groups || []) if (!g.off && isUnassigned(g) && g.t_ms >= t0 && g.t_ms < t1) n++;
  return n;
}

// ---- assigning (paw-1mo: paint first, assign after; pure list -> list, one undo step each in the tool) ----
const withName = (g, name) => { const q = splitName(name), { who: _w, part: _p, side: _s, ...r } = g; return moveSection({ ...r, name, pinned: isPinned(name), ...(q.who ? { who: q.who, part: q.part, ...(q.side ? { side: q.side } : {}) } : {}) }); };   // eslint-disable-line no-unused-vars
/** Group k given character and part (side for a paired part, the character's own; default L): named who_part_side, a free name ('c1_tail2' for a second tail). */
export function assignGroup(list, k, { who, part, side }) {
  const g = list[k];
  if (!g || !mayBePart(g, part)) return list;
  const base = groupName({ who, part, side: PAIRED.includes(part) ? side || 'l' : null });
  if (g.name.replace(/\d+$/, '') === base) return list;
  const out = [...list];
  out[k] = withName(g, freeName(list.filter((x) => x !== g), base));
  return out;
}
/** Groups k and j trade their assignments (names, characters, parts); with an unassigned one that moves the label. */
export function swapAssign(list, k, j) {
  const a = list[k], b = list[j], may = (g, to) => isUnassigned(to) || mayBePart(g, partOf(to));
  if (!a || !b || k === j || !may(a, b) || !may(b, a)) return list;
  const out = [...list];
  out[k] = withName(a, b.name); out[j] = withName(b, a.name);
  return out;
}

// ---- Suggest's proposals (paw-bn2, PROTOCOL v4.18): the learned seeder (source 'seeder'), the tag CAM ('tagger'), SAM
// bodies ('sam'). A suggestion stays one until the owner accepts or fixes it (repaint, reassign): then it is a painted
// group (source 'user'), which the seeder trains on at the next save.
export const CONFIDENT = 0.7;   // = pawtrack/seeder.py CONFIDENT: below it a learned suggestion is tentative
/** Is group g a suggestion the owner has not accepted? */
export const isSuggested = (g) => !!g?.source && g.source !== 'user' && !isCopy(g);
/** paw-bi9gx: is group g his (what Track's timing follows, run.painted)? Decided by where g came from, never by its name: one he
 *  painted, accepted or copied (not isSuggested; a copy keeps its source's `source`), or a copy Track / Suggest re-found from a
 *  group of his (`his`, priorFor -> suggestedGroups). A re-found copy of a proposal he never accepted stays a proposal. */
export const isHis = (g) => !isSuggested(g) || !!g?.his;
/** paw-bi9gx: timeline T of a project saved before re-found copies carried `his` (project-logic.js appDocFrom, once): each
 *  re-found copy (unconfirmed, with a prior) gets his: true when the group it came from is his. That group is the nearest one of
 *  its prior's name on the other shots of its action run that is not itself such a copy (the copies of one group point at each
 *  other, never at whose they are): a ring of his group's copies all resolve to his group, a proposal's copies stay proposals.
 *  -> shots (T.shots when none). */
export function refoundHis(T) {
  const want = (g) => g.unconfirmed && g.prior && !isHis(g);
  return T.shots.map((s, i) => {
    if (!s.groups?.some(want)) return s;
    const src = otherTakeGroups(T, i).filter((h) => !h.off && !isIgnore(h) && h.poly?.length >= 3 && !want(h));
    let hit = false;
    const groups = s.groups.map((g) => {
      // a prior saved before taxonomy v3 keeps its old part name (the load renames name and part, never prior): match it either way
      const pn = want(g) ? renamedV3({ name: g.prior }).name : null;
      const from = want(g) && src.find((h) => h.name === g.prior || h.name === pn);
      if (!from || !isHis(from)) return g;
      hit = true;
      return { ...g, his: true };
    });
    return hit ? { ...s, groups } : s;
  });
}
/** Was group g copied from a repeated frame (paw-8mf4: source 'repeat' painted groups, 'run' a run's seeded points)? Drawn
 *  and tracked like painted ones, never collected as separate training examples (the same picture). */
export const isCopy = (g) => g?.source === 'repeat' || g?.source === 'run';
/** Group g without its run seed points (its shape changed: the mask is what tracks now). */
export const noPoints = (g) => { if (!g?.points) return g; const { points: _, ...r } = g; return r; };   // eslint-disable-line no-unused-vars
/** A suggestion's confidence 0..1 (the seeder's peak heat, the tag probability, SAM's score); null for painted groups. */
export const confidenceOf = (g) => (isSuggested(g) && Number.isFinite(g.score) ? Math.max(0, Math.min(1, g.score)) : null);
/** A low-confidence suggestion (drawn faint and dashed). */
export const isTentative = (g) => isSuggested(g) && (g.tentative === true || (g.source === 'seeder' && confidenceOf(g) < CONFIDENT));
/** Group g accepted as it is: a re-found one confirmed, a suggestion made a painted group (source 'user'). */
export function acceptGroup(g) {
  const c = confirmGroup(g);
  if (isCopy(c)) { const { from: _, ...r } = c; return { ...r, source: 'user' }; }   // eslint-disable-line no-unused-vars
  if (!isSuggested(c)) return c;
  const { tentative: _t, score: _s, outline: _o, mask_from: _m, who_conf: _w, ...r } = c;   // eslint-disable-line no-unused-vars
  return { ...r, source: 'user' };
}
export const SEED_SPAN = 2000, SEED_STEP = 400;   // ms: Suggest picks its seed frame in the take's first 2 s (the seeder probe)
/** The frames Suggest may pick the seed frame from (v4.18 candidates): the frame on screen t first, then every
 *  SEED_STEP ms of the take's first SEED_SPAN, each moved to the start of the frame at or after it (whole ms, inside
 *  that frame: frameMs, the player's frame length; the sidecar takes the frame at or before a time, and a group's frame
 *  must be one the playhead can stand on); [] (suggest on t) when the take has painted groups (their frame is fixed) or
 *  t is past its first SEED_SPAN (the owner chose a frame further in). */
export function seedCandidates(list, i, t, frameMs = 0, win = null) {
  const s = list?.[i];
  if (!s || (s.groups || []).some((g) => !isSuggested(g))) return [];
  const a = Math.ceil(win ? win.a : s.start_ms), b = win ? win.b : s.end_ms;   // paw-ef73.9: win = the take's seed window (lib/seed-window.js)
  if (!(t >= a && t - a <= SEED_SPAN)) return [];
  const snap = (x) => (frameMs > 0 ? Math.ceil(Math.ceil(x / frameMs - 1e-6) * frameMs) : Math.round(x));
  const out = [Math.round(t)];
  for (let x = a; x < Math.min(b, a + SEED_SPAN); x += SEED_STEP) { const y = snap(x); if (y < b && Math.abs(y - t) > 20 && !out.includes(y)) out.push(y); }
  return out.length > 1 ? out : [];
}
/** The seed library (v4.18 seed_train folders): settings 'tracking.seeder.folders' when set, else the folders of the
 *  recently opened videos / projects (settings 'recent'), each once (case-insensitive), missing entries left out. */
export function seedFolders(list, recent) {
  const dirOf = (p) => String(p || '').replace(/[\\/][^\\/]*$/, '');
  const src = Array.isArray(list) && list.length ? list : (recent || []).filter((e) => e?.path && !e.missing).map((e) => dirOf(e.path));
  const seen = new Set();
  return src.filter((d) => d && !seen.has(d.toLowerCase()) && seen.add(d.toLowerCase()));
}
/** The projects Train reads wherever they are (paw-lz3ac: a folder set in the setting left every project outside it out): the open one,
 *  the recent ones and those sorted on the Projects page, each once; the newest last, as the sidecar lets the later project win a frame. */
export function seedProjects(open, recent, library) {
  const seen = new Set();
  return [open, ...[...(recent || []), ...(library?.items || [])].filter((e) => !e?.missing).map((e) => e?.path)]
    .filter((p) => /\.pawproj$/i.test(p || '') && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase())).reverse();
}
/** The painted (training) side of a document's groups, as a string: changes when a save brings new or changed labels. */
// paw-bsyo: peek-scrub while painting (hold Space, move the mouse sideways; no button): pointer px per frame, and Shift's finer ratio
export const PEEK_PX = 6, PEEK_FINE = 4;
/** Whole frames a drag of `dx` px is (Shift: `fine`). */
export const peekFrames = (dx, fine = false) => Math.round(dx / (PEEK_PX * (fine ? PEEK_FINE : 1)));
/** Where a peek `k` frames from the seed frame (ms `seed`) lands: {k, ms}, k clamped so the frame stays in the take [lo, hi] (no drift: ms is from the seed, never from the last stop). */
export function peekAt(seed, k, frameMs, lo, hi) {
  k = Math.min(Math.floor((hi - seed) / frameMs), Math.max(Math.ceil((lo - seed) / frameMs), k));
  return { k, ms: Math.min(hi, Math.max(lo, Math.round(seed + k * frameMs))) };
}

export function paintedKey(scenes) {
  let h = 5381;
  const add = (v) => { const s = String(v); for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; };
  for (const s of scenes || []) for (const g of s.groups || []) {
    if (isSuggested(g) || isCopy(g) || g.off || isUnassigned(g)) continue;
    add(g.name); add(g.t_ms); add(g.mask?.rle ? g.mask.rle.join(',') : JSON.stringify(g.poly || []));
    const sk = innerOf(g);
    if (sk && g[sk]?.rle) add(sk + g[sk].rle.join(','));   // paw-k393: a section trains the seeder's class of it (no section: the key it had)
  }
  return h.toString(36);
}

/** The dock's group rows: the assigned groups (index order), then the unassigned ones folded into one line
 *  {fold: n} (none without any), followed by their rows when it is open. -> [{k} | {fold}] */
export function dockRows(list, open = false) {
  const named = [], un = [];
  (list || []).forEach((g, k) => (isUnassigned(g) ? un : named).push({ k }));
  return un.length ? [...named, { fold: un.length }, ...(open ? un : [])] : named;
}
