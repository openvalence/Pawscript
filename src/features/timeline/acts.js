// acts.js -- the tag vocabulary (TAG_CATEGORIES + ALIASES), describe (trackers/pawtrack/describe.py) -> tags (Detect / Describe's:
// what the action line proposes and the camera / angle a shot falls back on), and the picker helpers. Pure. A shot's tags = the ones
// its describe maps to, then its own diff `tags`: 'id' or {id, t0?, t1?} = added (t0 / t1 = ms, absolute, clipped to the shot;
// missing = its edge), '-id' = removed. A diff, not a full set, so "the describe said X, the owner said no" survives a re-describe.
// An act is composed the way e621 composes it: where (the receiving part) x what (the action): anal_fingering = anal +
// fingering, rimming = anal + licking, fellatio = oral + penetration, double_penetration = anal + vaginal + penetration.
// Names: 'x*' = prefix, '*x' = suffix, else exact (Hydra 3.5 / e621 tag names).
import { kindOf } from './kinds.js';
import { ICONS } from '../../ui/kit/icons.js';

/** Tag score a describe tag needs to count (and, without a summary, any act tag). */
export const MIN_SCORE = 0.5;

/** Internal-view (x-ray / cross-section) names. An internal view shows the act itself: not a cutaway. */
export const VIEW_TAGS = ['internal*', 'x-ray*', 'cross_section', 'cutaway_view'];   // describe.py names it x-ray_view

/**
 * The vocabulary, in display order; within `what` the order is also actKind's priority. A tag: {id, label, tip?,
 * names (e621 names that give it), umbrella? (names that only count when no tag of the same category hit through its
 * own names: e621 implications put anal / oral / sex / penetration on rimming, tongue and fingering shots too; with
 * fallback? only when no other tag of the category hit at all, umbrellas included), from? (also the umbrella's pool)
 * ('tags' = describe.tags >= MIN_SCORE; 'view' = summary views + tags; default = summary acts + positions, or the tags
 * without a summary), kind? (kinds.js id: the color; `penetration` takes its where's), icon? (16x16 path: the marker a
 * modifier draws on the scene bar), implies? (tags toggling it on, or detecting it, also turns on; turning one of them off turns it off),
 * needsWhere? (an act done in a where: penetration, fingering...), hides? (tags of the category this one
 * removes when it hits: e621 implies anal_penetration on tail_in_ass, but no penis is in it)}.
 * `one`: at most one tag of the category (view: none = external, visible; camera: none = not detected; angle: none = unknown).
 * Their tags carry no time span. Camera tags come from the shot's `camera` segments (trackers/pawtrack/camera.py, Detect scenes):
 * the kind covering most of the shot (shotlist.js shotCamera reads it when the shot has no type). A cutaway is the shot's own
 * `cutaway` and a blank shot Detect's kind 'blank' (read.js shotView), the endings read.js's: none is a tag.
 */
// A chip's tip says what the tag is (one fragment, docs/copy.md). What the tags do beyond that: internal views track with
// SAM area; off-screen and blank are not tracked (blank holds the level before it, off-screen is bridged); a cutaway is an
// intermission unless an action region covers it, then bridged like off-screen; exposed tracks the penis / balls scale and
// "+ Throb" adds the heartbeat; orgasm is where Detect cumshots looks, one spurt per cumshot. Camera: reciprocal keeps
// the camera path (cam x / y are stroke candidates, no camera removal); pan, zoom and handheld default the signal to
// proj_cam; orbit turns camera removal off and defaults to pair, else g1; POV defaults to proj with no camera removal and
// is a property of the whole shot. Angles: the axes not named as measured are estimated. Structure tags are not tracked;
// idle is also a stretch inside a scene as an Idle modifier.
export const TAG_CATEGORIES = [  { id: 'view', label: 'View', one: true, tags: [
    // the X-ray view toggle (the shot menu's X-ray view): tracked with SAM area
    { id: 'internal', label: 'X-ray', tip: 'X-ray or cross-section view, tracked with SAM', names: VIEW_TAGS, from: 'view' },
  ] },
  { id: 'where', label: 'Where', tags: [
    { id: 'anal', label: 'anal', kind: 'penetration', names: ['anal_*', 'rimming', 'anilingus', 'tongue_in_ass', 'double_penetration'], umbrella: ['anal'] },
    { id: 'vaginal', label: 'vaginal', kind: 'penetration', names: ['vaginal_*', 'cunnilingus', 'tongue_in_pussy', 'double_penetration'], umbrella: ['vaginal'] },
    { id: 'oral', label: 'oral', kind: 'oral', names: ['fellatio', 'irrumatio', 'deep_throat', 'spitroast', 'oral_knotting', 'autofellatio'], umbrella: ['oral', 'oral_penetration'] },
    // a genital slit / cloaca, and a sheath (docking, sheath play): wheres of their own
    { id: 'slit', label: 'slit', kind: 'penetration', names: ['slit_*', 'cloacal_*', 'tongue_in_slit', 'tongue_in_cloaca'], umbrella: ['slit', 'cloacal'] },
    { id: 'sheath', label: 'sheath', kind: 'penetration', names: ['sheath_*', 'docking', 'tongue_in_sheath'], umbrella: [] },
    // a penis receives (frottage): no opening, so no penetration reading (shaft default needs another where) and the foreplay color
    { id: 'penis', label: 'penis', kind: 'foreplay', names: ['frottage'], umbrella: [] },
  ] },
  { id: 'what', label: 'What', tags: [
    { id: 'penetration', label: 'penetration', names: ['anal_penetration', 'vaginal_penetration', 'double_penetration', 'fellatio', 'irrumatio', 'deep_throat', 'spitroast', 'anal_knotting', 'vaginal_knotting', 'oral_knotting'], umbrella: ['sex', 'penetration', 'thrusting', 'oral_penetration'] },
    { id: 'tonguefucking', label: 'tonguefucking', kind: 'oral', needsWhere: true, names: ['tongue_in_ass', 'tongue_in_pussy', 'tongue_in_cloaca', 'tongue_penetration', 'tongue_fuck*', 'tonguefuck*'] },
    { id: 'licking', label: 'licking', kind: 'oral', names: ['licking', '*_lick', '*_licking', 'rimming', 'anilingus', 'cunnilingus'] },
    { id: 'fisting', label: 'fisting', kind: 'penetration', needsWhere: true, names: ['fisting', '*_fisting'] },
    { id: 'toy', label: 'toy', kind: 'penetration', needsWhere: true, names: ['dildo_insertion', 'sex_toy_insertion', 'anal_dildo', 'vaginal_dildo', 'dildo_in_*', 'anal_beads'] },
    // paw-210e (owner: "tail penetration too, but the tail is doing the penetrating"): the Top's tail in the Bottom, or one's own
    // tail in oneself (not in fusion's TWO_ACTS). Hides penetration (no penis: no shaft reading, no penis rows). Not in
    // describe.py ACTS: from describe.tags; names checked against Hydra 3.5's label list (no tail_penetration / tail_in_pussy)
    { id: 'tailpen', label: 'tail penetration', kind: 'penetration', needsWhere: true, from: 'tags', hides: ['penetration'], tip: 'A tail penetrates, Fusion follows it against the Bottom hips', names: ['tail_insertion', 'tail_in_ass', 'tail_in_vagina'] },
    // one character's own penis in its own opening: implies penetration (the shaft reading, the ladder); fusion follows the
    // penis against its own opening / hips (lib/fusion.js ACT_ROWS; not in TWO_ACTS). Not in describe.py ACTS: from describe.tags
    // (Hydra 3.5's autopenetration and autofellatio, paw-ix6c; autofellatio's oral comes from the summary, describe.py ACTS)
    { id: 'selfpen', label: 'self penetration', kind: 'penetration', needsWhere: true, implies: ['penetration'], from: 'tags', tip: 'Its own penis in itself, Fusion follows penis vs opening', names: ['autopenetration', 'autofellatio'] },
    { id: 'fingering', label: 'fingering', kind: 'foreplay', needsWhere: true, names: ['*fingering'] },
    { id: 'grinding', label: 'grinding', kind: 'penetration', names: ['grinding', 'frottage', 'humping', 'tribadism'] },
    { id: 'handjob', label: 'handjob', kind: 'foreplay', names: ['handjob'] },   // a partner's hand on the shaft: two characters
    { id: 'masturbation', label: 'masturbation', kind: 'foreplay', names: ['masturbation'] },   // their own hand: can be solo. Its own type because the character count is a signal for the tracker and fusion (owner, 2026-11-12)
    // paw-210e: a tail on a penis, a partner's or its own (can be solo); was one of handjob's names. tail_around_penis is not in
    // describe.py ACTS: from describe.tags (tail_masturbation left out: own tail on the shaft or in oneself, e621 does not say)
    { id: 'tailjob', label: 'tailjob', kind: 'foreplay', from: 'tags', tip: 'Tail on a penis, can be solo, Fusion follows the tail', names: ['tailjob', 'tail_around_penis'] },
    { id: 'footjob', label: 'footjob', kind: 'foreplay', names: ['footjob'] },
    { id: 'titfuck', label: 'titfuck', kind: 'foreplay', names: ['titfuck'] },
    // a penis between a partner's thighs (was one of grinding's names): two characters, foreplay range like titfuck
    { id: 'thighjob', label: 'thighjob', kind: 'foreplay', tip: 'Penis between thighs, Fusion follows it against them', names: ['thigh_sex'] },
    // a penis sliding between a partner's buttocks, no penetration. Not in describe.py ACTS: from describe.tags; names checked
    // against Hydra 3.5's label list (no hotdogging / buttjob / penis_between_buttocks there; penis_on_butt is the nearest)
    { id: 'hotdogging', label: 'hotdogging', kind: 'foreplay', from: 'tags', tip: 'Penis between buttocks, no penetration, Fusion follows it', names: ['penis_on_butt'] },
    { id: 'kissing', label: 'kissing', kind: 'foreplay', names: ['kissing', 'french_kiss*', 'tongue_in_mouth'] },
    // paw-210e (owner: "facesitting, which instead uses hip side to side"): one character's hips on the other's face (either
    // sits); no stroke axis: fusion reads the sitter's hips against the head along the way they rock. Foreplay range (owner 2026-11-15: no depth here; was oral: the face
    // receives; licking / rimming usually come with it: one ladder for the run). From describe.tags (Hydra 3.5 names; no
    // face_sitting / sitting_on_face / queening there; smothering is breasts too)
    { id: 'facesitting', label: 'facesitting', kind: 'foreplay', from: 'tags', tip: 'One sits on the other\'s face, Fusion follows the sitter hips', names: ['facesitting', 'butt_smother'] },
    // paw-n00h (owner: "dancing, which would prioritize tracking hips"): can be solo (not in fusion's TWO_ACTS); fusion leads with
    // the hips against the frame (ACT_ROWS). Not in describe.py ACTS, so read from describe.tags; names checked against Hydra 3.5's
    // label list (no lap_dance / hip_sway / swaying_hips there)
    { id: 'dancing', label: 'dancing', kind: 'foreplay', from: 'tags', tip: 'Twerking, pole dance, shaking butt: Fusion follows the hips', names: ['dancing', 'pole_dancing', 'twerking', 'shaking_butt'] },
    // dick out, no act: only when no other what hit (umbrellas included: `fallback`), so a penetration scene never gets it too.
    // Not busy for read.js endingAuto (an intro may be exposed); tracked for the throb (track-plan: grid, seeded groups)
    { id: 'exposed', label: 'exposed', kind: 'exposed', from: 'tags', fallback: true, tip: 'Penis out, no act: tracked for the throb, rests at 85–100',
      names: [], umbrella: ['erection', 'penis', 'genitals', 'exposed_*', 'presenting', 'presenting_penis', 'knot', 'erect_*'] },
  ] },
  // the event kinds (lib/fx.js EVENT_KINDS): effects (doc.fx), made on the action line, never a shot's own tag
  // (paw-8b4h): sceneTags counts only an {id, t0, t1} entry. Never guessed from Describe (paw-ix6c: the orgasm and knotting
  // guesses measured P 0.47 / R 0.50 and 1 of 9 knots, deleted): the owner marks them
  { id: 'modifier', label: 'Modifiers', tags: [
    { id: 'knotting', label: 'knotting', kind: 'knotting', implies: ['penetration'], needsWhere: true, tip: 'Knotting modifier, implies penetration', names: [], icon: 'M1 8H4.5M11.5 8H15M8 4.5A3.5 3.5 0 1 1 7.99 4.5Z' },
    { id: 'bumping', label: 'bumping', kind: 'knotting', tip: 'Bumping modifier: the knot hits the hole', names: [] },
    { id: 'throbbing', label: 'throbbing', kind: 'climax', tip: 'Throbbing modifier', names: [], icon: 'M8 2L12 8L8 14L4 8Z' },
    { id: 'winking', label: 'winking', kind: 'climax', tip: 'Winking modifier', names: [], icon: 'M2 8Q8 2 14 8Q8 14 2 8ZM6.5 8H9.5' },
    { id: 'orgasm', label: 'orgasm', kind: 'orgasm', tip: 'Orgasm effect, owned by the Orgasm modifier', names: [], icon: 'M8 1.5C8 1.5 3.5 7.5 3.5 10.5A4.5 4.5 0 0 0 12.5 10.5C12.5 7.5 8 1.5 8 1.5Z' },
    { id: 'insertion', label: 'push in', kind: 'penetration', tip: 'Push in modifier: one slow push all the way in', names: [] },
    { id: 'pullout', label: 'pull out', kind: 'penetration', tip: 'Pull out modifier: one slow pull all the way out', names: [] },
  ] },
  // camera: icon = the lane glyph at the shot's left end (none for static)
  { id: 'camera', label: 'Camera', one: true, tags: [
    { id: 'static', label: 'static', tip: 'Static camera', names: [] },
    { id: 'reciprocal', label: 'rides the stroke', tip: 'Camera bobs with the stroke, its path carries the stroke', names: [], icon: 'M2 5.5Q5 2.5 8 5.5T14 5.5M2 10.5Q5 7.5 8 10.5T14 10.5' },
    { id: 'pan', label: 'pan', tip: 'Camera pans or tilts inside one shot, tracked through', names: [], icon: 'M1.5 8H14.5M11.5 5L14.5 8L11.5 11M4.5 5L1.5 8L4.5 11' },
    { id: 'zoom', label: 'zoom', tip: 'Camera zooms or dollies inside one shot, tracked through', names: [], icon: 'M7 2.5A4.5 4.5 0 1 1 6.99 2.5ZM10.2 10.2L14.5 14.5M5 7H9M7 5V9' },
    { id: 'orbit', label: 'turntable', tip: 'Camera orbits the action, rolling stroke axis', names: [], icon: 'M2 8A6 3 0 1 0 14 8A6 3 0 0 0 4 5.5M4 2.5V5.5H7' },
    { id: 'handheld', label: 'handheld', tip: 'Shaky camera inside one shot, tracked through', names: [], icon: 'M1.5 8L3.5 5L5.5 11L7.5 4L9.5 12L11.5 6L13.5 9L14.5 8' },
    // a shot he set to Moving (shotlist.js shotCamera), never detected
    { id: 'move', label: 'moving', names: [], icon: ICONS['cam-move'] },
    // paw-2vd5: from Describe (Hydra's first_person_view; every *_pov label implies it), never from camera.py; beats the
    // detected motion kind (detect), which stays in scene.camera for the seed window
    { id: 'pov', label: 'POV', tip: 'First-person view: camera motion is part of the action', names: ['first_person_view', '*_pov'], from: 'tags', icon: 'M1.5 8Q8 2 14.5 8Q8 14 1.5 8ZM8 6A2 2 0 1 1 7.99 6Z' },
  ] },
  // paw-2pcf: the angle the shot is seen from (lib/six-axis.js maps picture motion to the secondary axes by it). From Describe's
  // summary views (side_view, rear_view ...), settable by hand (hand-set wins, one per shot). POV stays the camera tag above
  // (one source of truth): a POV shot without an angle is read as 'top' (six-axis.js viewFor).
  { id: 'angle', label: 'Angle', one: true, tags: [
    { id: 'side', label: 'side', tip: 'Seen from the side: surge and pitch measured', names: ['side_view'], from: 'view' },
    { id: 'rear', label: 'rear', tip: 'Seen from behind the Bottom: sway, surge, twist measured', names: ['rear_view'], from: 'view' },
    { id: 'front', label: 'front', tip: 'Seen from the Bottom\'s front: sway, surge, twist measured', names: ['front_view'], from: 'view' },
    { id: 'top', label: 'top', tip: 'Seen from above: sway and roll measured', names: ['high-angle_view'], from: 'view' },
  ] },
];
/** Words for a where + what combination. Not stored: picking one toggles its components, and when all its components are on
 *  the label and the chips say the word. A string value = a synonym of that alias (menu / palette only). Order = display priority. */
export const ALIASES = {
  'double penetration': ['anal', 'vaginal', 'penetration'], rimming: ['anal', 'licking'], cunnilingus: ['vaginal', 'licking'],
  autofellatio: ['oral', 'penetration', 'selfpen'], fellatio: ['oral', 'penetration'], frottage: ['penis', 'grinding'], anilingus: 'rimming', analingus: 'rimming', blowjob: 'fellatio',
};
/** An alias or synonym -> its components, else null. */
export const aliasParts = (w) => (typeof ALIASES[w] === 'string' ? ALIASES[ALIASES[w]] : ALIASES[w]) ?? null;
const MAIN_ALIASES = Object.keys(ALIASES).filter((w) => Array.isArray(ALIASES[w]));
/** A name as it is shown: an action's name starts with a capital everywhere (the row, the pickers, the Inspector, toasts, undo steps), a custom one too. */
export const cap = (s) => String(s ?? '').charAt(0).toUpperCase() + String(s ?? '').slice(1);
const NAMES = new Set(['where', 'what', 'modifier']);
const TAGS = TAG_CATEGORIES.flatMap((c) => c.tags.map((t) => ({ ...t, cat: c.id, ...(NAMES.has(c.id) && { label: cap(t.label) }) })));
/** id -> tag (with `cat`). */
export const TAG = Object.fromEntries(TAGS.map((t) => [t.id, t]));
/** Categories with at most one tag (view, camera, angle). */
const ONE = new Set(TAG_CATEGORIES.filter((c) => c.one).map((c) => c.id));
/** A diff entry's id ('-x' for a removal). */
const idOf = (e) => (typeof e === 'string' ? e : e?.id);

const hit = (pat, n) => (pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : pat.startsWith('*') ? n.endsWith(pat.slice(1)) : n === pat);
const inTable = (set) => (set.size ? TAGS.filter((t) => set.has(t.id)).map((t) => t.id) : []);

/** Camera segments [{t0, t1, kind}] (pawtrack camera.py) -> the camera tag id of the kind covering most time, or null. */
export function cameraKind(segs) {
  const tot = {};
  for (const g of Array.isArray(segs) ? segs : []) if (TAG[g?.kind]?.cat === 'camera' && g.t1 > g.t0) tot[g.kind] = (tot[g.kind] || 0) + g.t1 - g.t0;
  return Object.keys(tot).sort((a, b) => tot[b] - tot[a])[0] ?? null;
}
/** describe {tags:[{tag,score}], summary:{acts, positions, views}} (+ the scene's camera segments) -> tag ids (table order).
 *  Never a modifier (none has names). */
export const tagsOf = (describe, camera) => detect(describe, camera).filter((t) => TAG[t].cat !== 'modifier');
function detect(describe, camera) {
  const cam = cameraKind(camera);
  if (!describe) return cam ? [cam] : [];
  const s = describe.summary, tags = (describe.tags || []).filter((t) => t && t.score >= MIN_SCORE).map((t) => t.tag);
  const pools = { acts: s ? [...(s.acts || []), ...(s.positions || [])] : tags, tags, view: [...(s?.views || []), ...tags] };
  const any = (names, pool) => !!names?.some((p) => pool.some((n) => hit(p, n)));
  const out = new Set(TAGS.filter((t) => any(t.names, pools[t.from || 'acts'])).map((t) => t.id));
  for (const t of TAGS) if (out.has(t.id)) for (const h of t.hides || []) out.delete(h);
  const none = (c) => !TAGS.some((t) => t.cat === c && out.has(t.id));
  for (const c of ['where', 'what']) {
    if (none(c)) for (const t of TAGS) if (t.cat === c && !t.fallback && any(t.umbrella, pools[t.from || 'acts'])) out.add(t.id);
    // an x-ray view and no act named: the x-ray shows a penetration (paw-ix6c: all 7 such shots of the owner's), not exposed
    if (c === 'what' && none(c) && any(VIEW_TAGS, pools.view)) out.add('penetration');
    if (none(c)) for (const t of TAGS) if (t.cat === c && t.fallback && any(t.umbrella, pools[t.from || 'acts'])) out.add(t.id);
  }
  for (const t of TAGS) if (out.has(t.id)) for (const p of t.implies || []) out.add(p);   // as the hand toggle does: selfpen -> penetration
  if (cam && !out.has('pov')) out.add(cam);   // a POV shot that also moves is POV (the motion kind stays in scene.camera)
  return inTable(out);
}

/** The picture's act chips (labeling cards pane): every `what` tag of the catalog, in its order. */
export const ACT_CHIPS = TAGS.filter((t) => t.cat === 'what').map((t) => ({ id: t.id, label: t.label, tip: t.tip }));
/** And its wheres (anal, vaginal, oral, slit, sheath): a picture's act is {tags: where + what ids, secondary?: the second action's}. */
export const ACT_WHERE = TAGS.filter((t) => t.cat === 'where').map((t) => ({ id: t.id, label: t.label }));
/** A picture's act ids kept: catalog wheres and whats, in table order. */
export const actIds = (ids) => TAGS.filter((t) => (t.cat === 'what' || t.cat === 'where') && (ids || []).includes(t.id)).map((t) => t.id);
/** Toggle one tag in a picture's act tag list (the shot's own rules: toggleTag, so an implied tag follows). -> the new ids. */
export const toggleActId = (ids, id) => actIds(sceneTags({ tags: toggleTag({ tags: ids || [] }, id) }));
// describe.py ACTS names the catalog's patterns cover (the patterns themselves cannot be asked of the tagger)
const ACT_WILD = ['ball_lick', 'penis_lick', 'anal_fingering', 'vaginal_fingering', 'anal_penetration', 'vaginal_penetration', 'oral_penetration', 'cloacal_penetration', 'anal_knotting', 'vaginal_knotting', 'oral_knotting'];
/** The Hydra tag names the picture tagger is asked about for the act chips: the catalog's exact names (a tag with `names` only). */
export const ACT_TAG_NAMES = [...new Set([...TAGS.filter((t) => t.cat === 'what' || t.cat === 'where').flatMap((t) => [...(t.names || []), ...(t.umbrella || [])]).filter((n) => !n.includes('*')), ...ACT_WILD])];
/** Tag scores {tag: p} -> {act id: {value: 'present', score, by}} for each act chip (what, where) a tag of its `names` (a where: and umbrella) reaches at or above `floor` (the best tag's score). */
export function actGuesses(scores, floor = 0.15, by = 'picture-tag') {
  const out = {};
  for (const t of TAGS) {
    if (t.cat !== 'what' && t.cat !== 'where') continue;
    const pats = [...(t.names || []), ...(t.cat === 'where' ? t.umbrella || [] : [])];
    const best = Math.max(0, ...Object.entries(scores || {}).filter(([n]) => pats.some((p) => hit(p, n))).map(([, v]) => v));
    if (best >= floor) out[t.id] = { value: 'present', score: Math.round(best * 100) / 100, by };
  }
  return out;
}
const autoMemo = new WeakMap(), tagMemo = new WeakMap();
/** The shot's detected tags: its describe's and its camera segments'. Table order. paw-juql: kept per shot object while its
 *  describe and camera are the same ones (the action reads ask for it per shot on every plan); frozen, like sceneTags. */
export function autoTags(scene) {
  if (!scene || typeof scene !== 'object') return tagsOf(scene?.describe, scene?.camera);
  const c = autoMemo.get(scene);
  if (c && c.describe === scene.describe && c.camera === scene.camera) return c.out;
  const out = Object.freeze(tagsOf(scene.describe, scene.camera));
  autoMemo.set(scene, { describe: scene.describe, camera: scene.camera, out });
  return out;
}
/** The tags a shot has: autoTags, its own view / camera / angle replacing the detected one, then its own diff. Table order.
 *  paw-juql: kept per shot object while the fields it reads are the same (the Shots row asks for every shot on every paint);
 *  the list is frozen: callers read it, never change it. */
export function sceneTags(scene) {
  if (!scene || typeof scene !== 'object') return tagsNow(scene);
  const c = tagMemo.get(scene);
  if (c && c.tags === scene.tags && c.describe === scene.describe && c.camera === scene.camera && c.s === scene.start_ms && c.e === scene.end_ms) return c.out;
  const out = Object.freeze(tagsNow(scene));
  tagMemo.set(scene, { tags: scene.tags, describe: scene.describe, camera: scene.camera, s: scene.start_ms, e: scene.end_ms, out });
  return out;
}
const ownMemo = new WeakMap();
/** sceneTags of the shot's own tags only (its describe and camera left out: read.js's view), kept per shot object like sceneTags
 *  (paw-br9e8: it was a fresh object per call, so the memo missed on every shot of every paint). */
export function ownTags(s) {
  const c = ownMemo.get(s);
  if (c && c.tags === s.tags && c.s === s.start_ms && c.e === s.end_ms) return c.out;
  const out = Object.freeze(tagsNow({ start_ms: s.start_ms, end_ms: s.end_ms, tags: s.tags }));
  ownMemo.set(s, { tags: s.tags, s: s.start_ms, e: s.end_ms, out });
  return out;
}
function tagsNow(scene) {
  // an entry with times (a span, paw-8qb) counts only where it meets this shot; a one-tag category's span only where it covers it
  const meets = (e) => {
    if (typeof e !== 'object' || !e || !Number.isFinite(scene?.start_ms)) return true;
    const a = e.t0 ?? scene.start_ms, b = e.t1 ?? scene.end_ms;
    return ONE.has(TAG[e.id]?.cat) ? a <= scene.start_ms && b >= scene.end_ms : b > scene.start_ms && a < scene.end_ms;
  };
  // a modifier counts only as a span: a bare 'orgasm' / '-knotting' is never the shot's
  const own = (scene?.tags || []).filter((e) => meets(e) && (typeof e === 'object' || TAG[idOf(e)?.replace(/^-/, '')]?.cat !== 'modifier')).map(idOf).filter((t) => typeof t === 'string'), set = new Set(autoTags(scene));
  for (const c of ONE) if (own.some((t) => TAG[t]?.cat === c)) for (const t of [...set]) if (TAG[t].cat === c) set.delete(t);
  for (const t of own) if (t[0] === '-') set.delete(t.slice(1)); else set.add(t);
  return inTable(set);
}
const ofCat = (scene, cat) => sceneTags(scene).filter((t) => TAG[t].cat === cat);
export const hasTag = (scene, id) => sceneTags(scene).includes(id);
export const sceneWheres = (scene) => ofCat(scene, 'where');
export const sceneWhats = (scene) => ofCat(scene, 'what');
/** The scene's camera tag ('static' | 'reciprocal' | 'pan' | 'zoom' | 'orbit' | 'handheld' | 'pov') or null (not detected). */
export const sceneCamera = (scene) => ofCat(scene, 'camera')[0] ?? null;
/** The shot's angle tag ('side' | 'rear' | 'front' | 'top') or null (paw-2pcf). */
export const sceneAngle = (scene) => ofCat(scene, 'angle')[0] ?? null;
/** The act's color family (kinds.js id): the first what's, penetration taking its where's (oral green, else yellow). */
export function actKind(scene) {
  const w = sceneWhats(scene)[0], h = sceneWheres(scene)[0];
  return TAG[w]?.kind ?? TAG[h]?.kind ?? (w ? 'penetration' : null);
}
/** The scene's acts as words: {aliases: [alias words whose components are all on, a where used once], wheres, whats: the
 *  rest}. A what may serve several aliases (anal + vaginal + oral + penetration = double penetration + fellatio). */
export function actWords(scene) {
  const on = new Set(sceneTags(scene)), usedWhere = new Set(), usedWhat = new Set(), aliases = [];
  for (const w of MAIN_ALIASES) {
    const parts = ALIASES[w];
    if (!parts.every((p) => on.has(p)) || parts.some((p) => TAG[p].cat === 'where' && usedWhere.has(p))) continue;
    aliases.push(w);
    for (const p of parts) (TAG[p].cat === 'where' ? usedWhere : usedWhat).add(p);
  }
  return { aliases, wheres: sceneWheres(scene).filter((t) => !usedWhere.has(t)), whats: sceneWhats(scene).filter((t) => !usedWhat.has(t)) };
}
export const tagLabel = (id) => TAG[id]?.label ?? id;
export const tagColor = (id) => kindOf(TAG[id]?.kind ?? (TAG[id] ? 'penetration' : 'custom')).color;

/** The tags that toggling `id` (a tag, or an alias: its components) writes. A tag: '-id' when the scene has it,
 *  else 'id' (replacing the user's other tag of a one-tag category: one view, one camera); on adds what it implies, off drops the tags that
 *  imply it. An alias: on adds its missing components; off removes those no other shown alias uses. Always explicit, so
 *  the call survives a re-describe. */
export function toggleTag(scene, id) {
  const parts = aliasParts(id);
  if (parts) {
    const on = !parts.every((p) => hasTag(scene, p)), others = actWords(scene).aliases.filter((w) => w !== id && w !== ALIASES[id]).flatMap((w) => ALIASES[w]);
    let s = scene;
    for (const p of parts) if (hasTag(s, p) !== on && (on || !others.includes(p))) s = { ...s, tags: toggleTag(s, p) };
    return s?.tags;
  }
  if (!TAG[id] || TAG[id].cat === 'modifier') return scene?.tags;   // a modifier is an effect, never a tag
  const on = !hasTag(scene, id), one = on && ONE.has(TAG[id].cat);
  let s = { ...scene, tags: [...(scene?.tags || []).filter((t) => idOf(t).replace(/^-/, '') !== id && !(one && TAG[idOf(t)]?.cat === TAG[id].cat)), on ? id : '-' + id] };
  if (on) for (const p of TAG[id].implies || []) if (!hasTag(s, p)) s = { ...s, tags: toggleTag(s, p) };
  if (!on) for (const t of sceneTags(s)) if (TAG[t].implies?.includes(id)) s = { ...s, tags: toggleTag(s, t) };
  return s.tags;
}

export const WHERE_WHATS = new Set(['penetration', 'tonguefucking', 'licking', 'fisting', 'toy', 'tailpen', 'fingering']);   // whats that happen *in* a where
