// paths.js -- paw-vwmo: an act as a path, who + part -> who + part, plus the named act it is (docs/act-tree.md, the owner's
// rulings of 2026-12-05). Pure. Top and Bottom are roles, not anatomy: either role gives with any part (a Top rims a Bottom, a
// Bottom rims a Top). The arrow runs from the giving part to the receiving part: Top penis -> Bottom anus = anal penetration,
// Bottom tongue -> Top anus = rimming, Top hand -> Bottom penis = handjob.
//
// A path (stored on an action mark as `path`, marks.js):
//   {rw, rp, gw, gp, act?, extra?}
//   rw / gw  who receives / gives: an entity id (tracking/groups.js: 'c1' Bottom, 'c2' Top, 'b2' / 't2' more of them, 'y1' a Toy,
//            'e1' a Tentacle; on a Solo scene 'c1' is the Actor); the same id on both sides = one character on itself (self)
//   rp / gp  the receiving part (anus, vagina, mouth ... 'Other': anywhere else, tracked as a generic act) / the giving part
//   act      a ROWS id (AN1, MO1 ...) or a COMBOS id (DP): the named act, when the user picked one of several on the same parts
//   extra    where / what tags (acts.js) the path cannot say (an old project's leftovers, `exposed`, `dancing`): kept as tags
// Any field may be missing (a partial path: the picker never guesses). The readers (fusion, kinds, the Range ladder) read the
// act's where / what tags as before; tagsOfPath derives them, so a path that names today's act tracks exactly as the tags did.
//
// ROWS is the whole tree of docs/act-tree.md section 3 (128 paths), each with the tags it maps to. `on` marks the trimmed default
// set (section 6) plus Other: the picker offers only those. Widening the picker = flipping `on` here. The rest still maps old
// tags and the tagger's labels.
import { TAG, cap } from './acts.js';

/** Receiving parts, in the picker's order. */
export const RECV = ['anus', 'vagina', 'slit', 'sheath', 'mouth', 'penis', 'balls', 'breasts', 'thighs', 'butt', 'face', 'sleeve', 'clit', 'urethra', 'knot', 'taint', 'throat', 'neck', 'hand', 'fingers', 'feet', 'tail', 'nipples', 'belly', 'navel', 'armpit', 'tentacle', 'object', 'Other'];
/** Giving parts, in the picker's order. */
export const GIVE = ['penis', 'tongue', 'fingers', 'fist', 'hand', 'toy', 'tail', 'tentacle', 'feet', 'mouth', 'butt', 'vagina', 'breasts', 'balls', 'eggs', 'object'];
/** Part words people read (furry items off: tracking's partName says vulva for slit). */
export const PART_WORD = { Other: 'other', sleeve: 'toy sleeve', toy: 'toy' };
export const partWord = (p) => PART_WORD[p] ?? p;
/** Parts only animals have: not offered with furry items off. */
export const FURRY_PARTS = ['slit', 'sheath', 'tail', 'knot'];
/** A part -> the card anatomy field that says whether a character has it (cards.js ANATOMY). */
export const CARD_PART = { penis: 'penis', balls: 'balls', knot: 'knot', vagina: 'slit', slit: 'slit', clit: 'clit', sheath: 'sheath', breasts: 'breast', nipples: 'breast' };

// [id, receiving part, giving part, action, named act, Hydra 3.5 labels, tags (acts.js), flags: on (default set), self (one character
// on itself), loose (never chosen for an old tag set: a guess)]
const R = (id, rp, gp, action, label, hydra, tags, flags = '') => ({ id, rp, gp, action, label: cap(label), hydra, tags, on: /\bon\b/.test(flags), self: /\bself\b/.test(flags), loose: /\bloose\b/.test(flags) });
export const ROWS = [
  // 3.1 anus
  R('AN1', 'anus', 'penis', 'penetrate', 'anal penetration', ['anal_penetration', 'penis_in_ass'], ['anal', 'penetration'], 'on'),
  R('AN2', 'anus', 'penis', 'penetrate', 'self penetration', ['autopenetration'], ['anal', 'penetration', 'selfpen'], 'on self'),
  R('AN3', 'anus', 'toy', 'penetrate', 'anal toy', ['dildo_in_ass', 'sex_toy_in_ass', 'toying_self'], ['anal', 'toy'], 'on'),
  R('AN4', 'anus', 'toy', 'penetrate', 'dildo sitting', ['dildo_sitting', 'fixed_toy'], ['anal', 'toy'], 'on'),
  R('AN5', 'anus', 'toy', 'penetrate', 'pegging', ['pegging', 'strapon_sex'], ['anal', 'toy'], 'on'),
  R('AN6', 'anus', 'toy', 'penetrate', 'fucking machine', ['fucking_machine'], ['anal', 'toy']),
  R('AN7', 'anus', 'toy', 'penetrate', 'knotted dildo', ['knotted_dildo'], ['anal', 'toy']),
  R('AN8', 'anus', 'toy', 'penetrate', 'anal beads', ['anal_beads', 'anal_beads_in_ass'], ['anal', 'toy']),
  R('AN9', 'anus', 'toy', 'insert', 'butt plug', ['buttplug_in_ass', 'plug_insertion'], []),
  R('AN10', 'anus', 'toy', 'vibrate', 'vibrator', ['vibrator_in_ass'], []),
  R('AN11', 'anus', 'eggs', 'insert', 'egg laying', ['egg_in_ass', 'anal_oviposition'], []),
  R('AN12', 'anus', 'object', 'penetrate', 'object insertion', ['object_in_ass', 'object_insertion'], ['anal', 'toy']),
  R('AN13', 'anus', 'fingers', 'penetrate', 'anal fingering', ['anal_fingering', 'anal_masturbation', 'prostate_stimulation'], ['anal', 'fingering'], 'on'),
  R('AN14', 'anus', 'fist', 'penetrate', 'anal fisting', ['anal_fisting'], ['anal', 'fisting'], 'on'),
  R('AN15', 'anus', 'feet', 'penetrate', 'foot insertion', [], []),
  R('AN16', 'anus', 'tongue', 'penetrate', 'tongue fucking', ['deep_rimming', 'tongue_penetration'], ['anal', 'tonguefucking'], 'on'),
  R('AN17', 'anus', 'tongue', 'lick', 'rimming', ['rimming'], ['anal', 'licking'], 'on'),
  R('AN18', 'anus', 'tail', 'penetrate', 'tail penetration', ['tail_in_ass', 'tail_insertion'], ['anal', 'tailpen'], 'on'),
  R('AN19', 'anus', 'tail', 'penetrate', 'tail masturbation', ['tail_masturbation'], ['anal', 'tailpen'], 'self'),
  R('AN20', 'anus', 'tentacle', 'penetrate', 'tentacle', ['tentacle_in_ass'], ['anal', 'penetration'], 'on'),
  // 3.2 vagina / vulva
  R('VA1', 'vagina', 'penis', 'penetrate', 'vaginal penetration', ['vaginal_penetration', 'penis_in_vagina', 'cervical_penetration'], ['vaginal', 'penetration'], 'on'),
  R('VA2', 'vagina', 'penis', 'penetrate', 'self penetration', ['autopenetration'], ['vaginal', 'penetration', 'selfpen'], 'on self'),
  R('VA3', 'vagina', 'toy', 'penetrate', 'vaginal toy', ['dildo_in_vagina', 'sex_toy_in_vagina'], ['vaginal', 'toy'], 'on'),
  R('VA4', 'vagina', 'toy', 'penetrate', 'dildo sitting', ['dildo_sitting'], ['vaginal', 'toy'], 'on'),
  R('VA5', 'vagina', 'toy', 'penetrate', 'strap-on', ['strapon_sex'], ['vaginal', 'toy'], 'on'),
  R('VA6', 'vagina', 'toy', 'penetrate', 'fucking machine', ['fucking_machine'], ['vaginal', 'toy']),
  R('VA7', 'vagina', 'toy', 'penetrate', 'knotted dildo', ['knotted_dildo'], ['vaginal', 'toy']),
  R('VA8', 'vagina', 'toy', 'vibrate', 'vibrator', ['vibrator_in_vagina'], []),
  R('VA9', 'vagina', 'eggs', 'insert', 'egg laying', ['vaginal_oviposition', 'egg_vibrator'], []),
  R('VA10', 'vagina', 'object', 'penetrate', 'object insertion', ['object_in_pussy'], ['vaginal', 'toy']),
  R('VA11', 'vagina', 'fingers', 'penetrate', 'vaginal fingering', ['vaginal_fingering'], ['vaginal', 'fingering'], 'on'),
  R('VA11S', 'vagina', 'fingers', 'penetrate', 'masturbation', ['vaginal_masturbation'], ['vaginal', 'masturbation'], 'on self'),
  R('VA12', 'vagina', 'fist', 'penetrate', 'vaginal fisting', [], ['vaginal', 'fisting'], 'on'),
  R('VA13', 'vagina', 'tongue', 'penetrate', 'tongue fucking', ['deep_cunnilingus', 'tongue_penetration'], ['vaginal', 'tonguefucking'], 'on'),
  R('VA14', 'vagina', 'tongue', 'lick', 'cunnilingus', ['cunnilingus'], ['vaginal', 'licking'], 'on'),
  R('VA15', 'vagina', 'tongue', 'lick', 'autocunnilingus', [], ['vaginal', 'licking'], 'self'),
  R('VA16', 'vagina', 'tail', 'penetrate', 'tail penetration', ['tail_in_vagina'], ['vaginal', 'tailpen'], 'on'),
  R('VA17', 'vagina', 'tail', 'penetrate', 'tail masturbation', ['tail_masturbation'], ['vaginal', 'tailpen'], 'self'),
  R('VA18', 'vagina', 'tentacle', 'penetrate', 'tentacle', ['tentacle_in_vagina'], ['vaginal', 'penetration'], 'on'),
  R('VA19', 'vagina', 'penis', 'grind', 'pussyjob', ['pussyjob'], []),
  R('VA20', 'vagina', 'vagina', 'grind', 'tribadism', ['tribadism'], ['vaginal', 'grinding'], 'on'),
  // 3.3 clitoris (clit sucking: MO12)
  R('CL1', 'clit', 'fingers', 'rub', 'clit rubbing', ['clitoral_rubbing', 'clitoral_masturbation'], []),
  R('CL2', 'clit', 'tongue', 'lick', 'clit licking', [], ['vaginal', 'licking']),
  R('CL3', 'clit', 'toy', 'vibrate', 'vibrator', ['wand_vibrator'], []),
  // 3.4 genital slit / cloaca
  R('SL1', 'slit', 'penis', 'penetrate', 'slit penetration', ['slit_penetration', 'cloacal_penetration'], ['slit', 'penetration'], 'on'),
  R('SL2', 'slit', 'penis', 'penetrate', 'self penetration', [], ['slit', 'penetration', 'selfpen'], 'on self'),
  R('SL3', 'slit', 'toy', 'penetrate', 'slit toy', [], ['slit', 'toy']),
  R('SL4', 'slit', 'fingers', 'penetrate', 'slit fingering', ['slit_play'], ['slit', 'fingering'], 'on'),
  R('SL5', 'slit', 'tongue', 'penetrate', 'tongue fucking', [], ['slit', 'tonguefucking']),
  R('SL6', 'slit', 'tongue', 'lick', 'slit licking', [], ['slit', 'licking']),
  R('SL7', 'slit', 'tail', 'penetrate', 'tail penetration', [], ['slit', 'tailpen']),
  R('SL8', 'slit', 'tentacle', 'penetrate', 'tentacle', [], ['slit', 'penetration']),
  R('SL9', 'slit', 'penis', 'grind', 'slit rubbing', [], []),
  // 3.5 sheath
  R('SH1', 'sheath', 'penis', 'penetrate', 'docking', [], ['sheath', 'penetration'], 'on'),
  R('SH2', 'sheath', 'fingers', 'penetrate', 'sheath fingering', ['sheath_play'], ['sheath', 'fingering'], 'on'),
  R('SH3', 'sheath', 'tongue', 'penetrate', 'tongue in sheath', [], ['sheath', 'tonguefucking'], 'on'),
  R('SH4', 'sheath', 'tongue', 'lick', 'sheath licking', [], ['sheath', 'licking'], 'on'),
  // 3.6 urethra
  R('UR1', 'urethra', 'toy', 'penetrate', 'sounding', ['sounding_rod', 'urethral_penetration'], []),
  R('UR2', 'urethra', 'penis', 'penetrate', 'penis in penis', ['penis_in_penis'], []),
  R('UR3', 'urethra', 'tentacle', 'penetrate', 'urethral tentacle', [], []),
  // 3.7 / 3.11 a penis takes it: licked, ground on, and the jobs (the hand, feet, tail give; ruling 2)
  R('PE1', 'penis', 'tongue', 'lick', 'penis licking', ['penis_lick', 'licking_tip', 'tongue_on_penis'], ['penis', 'licking'], 'on'),
  R('PE2', 'penis', 'tongue', 'lick', 'autopenis licking', ['auto_penis_lick'], ['penis', 'licking'], 'self'),
  R('PE3', 'penis', 'mouth', 'kiss', 'penis kissing', ['penis_kissing'], ['kissing']),
  R('PE4', 'penis', 'penis', 'grind', 'frottage', ['frottage', 'penises_touching'], ['penis', 'grinding'], 'on'),
  R('PE5', 'penis', 'butt', 'grind', 'lap grinding', ['grinding', 'humping'], ['grinding'], 'on'),
  R('PE6', 'penis', 'feet', 'rub', 'foot on penis', ['foot_on_penis'], []),
  R('PE7', 'penis', 'toy', 'vibrate', 'vibrator', ['vibrator_on_penis'], []),
  R('PE8', 'penis', 'hand', 'fondle', 'penis grab', ['penis_grab', 'holding_penis'], []),
  R('PE9', 'penis', 'hand', 'slap', 'penis slap', [], []),
  R('HA1', 'penis', 'hand', 'stroke', 'handjob', ['handjob'], ['handjob'], 'on'),
  R('HA2', 'penis', 'hand', 'stroke', 'masturbation', ['masturbation', 'penile_masturbation'], ['masturbation'], 'on self'),
  R('FT1', 'penis', 'feet', 'stroke', 'footjob', ['footjob', 'two-footed_footjob'], ['footjob'], 'on'),
  R('FT2', 'penis', 'feet', 'stroke', 'autofootjob', ['autofootjob'], ['footjob'], 'self'),
  R('TL1', 'penis', 'tail', 'stroke', 'tailjob', ['tailjob', 'tail_around_penis'], ['tailjob'], 'on'),
  R('TL2', 'penis', 'tail', 'stroke', 'tailjob', ['tail_masturbation'], ['tailjob'], 'on self'),
  R('TE1', 'penis', 'tentacle', 'stroke', 'tentaclejob', ['tentaclejob', 'penis_in_tentacle'], []),
  R('BR2', 'breasts', 'penis', 'stroke', 'autotitfuck', ['autotitfuck'], ['titfuck'], 'self'),
  // 3.8 knot, 3.9 balls and taint
  R('KN1', 'knot', 'hand', 'fondle', 'knot grip', [], ['handjob']),
  R('KN2', 'knot', 'tongue', 'lick', 'knot licking', [], ['penis', 'licking']),
  R('BA1', 'balls', 'tongue', 'lick', 'ball licking', ['ball_lick', 'ball_worship'], ['penis', 'licking']),
  R('BA2', 'balls', 'hand', 'fondle', 'ball fondling', ['ball_fondling', 'ball_grab'], []),
  R('BA3', 'balls', 'feet', 'press', 'foot on balls', ['foot_on_balls'], []),
  R('TA1', 'taint', 'tongue', 'lick', 'taint licking', [], ['licking']),
  // 3.10 mouth and throat
  R('MO1', 'mouth', 'penis', 'penetrate', 'fellatio', ['fellatio', 'penis_in_mouth', 'oral_penetration', 'beakjob', 'irrumatio', 'face_fucking', 'deep_throat', 'oral_knotting'], ['oral', 'penetration'], 'on'),
  R('MO2', 'mouth', 'penis', 'penetrate', 'irrumatio', ['irrumatio', 'face_fucking'], ['oral', 'penetration']),
  R('MO3', 'throat', 'penis', 'penetrate', 'deep throat', ['deep_throat'], ['oral', 'penetration']),
  R('MO4', 'mouth', 'penis', 'penetrate', 'autofellatio', ['autofellatio'], ['oral', 'penetration', 'selfpen'], 'on self'),
  R('MO5', 'mouth', 'toy', 'penetrate', 'dildo in mouth', ['dildo_in_mouth', 'sex_toy_in_mouth'], ['oral', 'toy']),
  R('MO6', 'mouth', 'tentacle', 'penetrate', 'tentacle', ['tentacle_in_mouth'], ['oral', 'penetration'], 'on'),
  R('MO7', 'mouth', 'tongue', 'penetrate', 'french kissing', ['french_kissing'], ['kissing']),
  R('MO8', 'mouth', 'mouth', 'kiss', 'kissing', ['kissing', 'kiss_on_lips'], ['kissing'], 'on'),
  R('MO9', 'mouth', 'fingers', 'suck', 'finger sucking', ['finger_in_mouth'], []),
  R('MO10', 'mouth', 'feet', 'suck', 'toe sucking', ['foot_in_mouth'], []),
  R('MO11', 'mouth', 'breasts', 'suck', 'nipple sucking', ['nipple_suck', 'breast_suck', 'breastfeeding'], []),
  R('MO12', 'mouth', 'vagina', 'suck', 'clit sucking', [], ['vaginal', 'licking']),
  R('MO13', 'mouth', 'balls', 'suck', 'ball sucking', ['ball_suck'], []),
  R('MO14', 'mouth', 'tail', 'suck', 'tail sucking', ['tail_in_mouth'], []),
  R('FI1', 'fingers', 'tongue', 'lick', 'finger licking', ['finger_lick'], []),
  R('FT3', 'feet', 'tongue', 'lick', 'foot licking', ['foot_lick'], []),
  // 3.12 breasts and nipples
  R('BR1', 'breasts', 'penis', 'stroke', 'titfuck', ['titfuck'], ['titfuck'], 'on'),
  R('BR3', 'breasts', 'hand', 'fondle', 'breast fondling', ['breast_fondling', 'breast_grab', 'hand_on_breast'], []),
  R('BR4', 'breasts', 'tongue', 'lick', 'breast licking', ['breast_lick', 'nipple_lick'], []),
  R('BR5', 'nipples', 'fingers', 'rub', 'nipple play', ['nipple_pinch', 'nipple_pull', 'nipple_play'], []),
  R('BR6', 'nipples', 'penis', 'penetrate', 'nipple penetration', ['nipple_penetration'], []),
  R('BR7', 'breasts', 'breasts', 'grind', 'breast frottage', ['breasts_frottage'], []),
  R('BR8', 'breasts', 'hand', 'fondle', 'milking', ['breast_milking'], []),
  // 3.13 thighs and butt
  R('TH1', 'thighs', 'penis', 'stroke', 'thighjob', ['thigh_sex'], ['thighjob'], 'on'),
  R('TH2', 'thighs', 'vagina', 'grind', 'thigh riding', [], ['grinding']),
  R('BU1', 'butt', 'penis', 'stroke', 'hotdogging', ['penis_on_butt'], ['hotdogging'], 'on'),
  R('BU2', 'butt', 'hand', 'slap', 'spanking', ['spanking'], []),
  R('BU3', 'butt', 'hand', 'fondle', 'groping', ['hand_on_butt'], []),
  // 3.14 face, neck, belly, armpit
  R('FA1', 'face', 'butt', 'grind', 'facesitting', ['facesitting'], ['facesitting'], 'on'),
  R('FA2', 'face', 'vagina', 'grind', 'facesitting', ['facesitting'], ['facesitting'], 'on'),
  R('FA3', 'face', 'butt', 'press', 'butt smother', ['butt_smother'], ['facesitting']),
  R('FA4', 'face', 'breasts', 'press', 'breast smother', ['breast_smother'], []),
  R('FA5', 'face', 'balls', 'press', 'balls on face', ['balls_on_face'], []),
  R('FA6', 'face', 'penis', 'rub', 'penis on face', ['penis_on_face'], []),
  R('FA7', 'face', 'feet', 'press', 'foot on face', ['foot_on_face'], []),
  R('FA8', 'face', 'tongue', 'lick', 'face licking', ['face_lick'], []),
  R('NE1', 'neck', 'tongue', 'lick', 'neck licking', ['neck_lick'], []),
  R('BE1', 'belly', 'penis', 'grind', 'belly rubbing', [], ['grinding']),
  R('BE2', 'navel', 'penis', 'penetrate', 'navel penetration', ['navel_penetration'], []),
  R('AR1', 'armpit', 'penis', 'stroke', 'armpit sex', [], []),
  R('AR2', 'armpit', 'tongue', 'lick', 'armpit licking', ['armpit_lick'], []),
  // 3.15 toy sleeves, tentacles, objects take it (a Toy who receives: on a Solo scene)
  R('SV1', 'sleeve', 'penis', 'stroke', 'fleshlight', ['penetrable_sex_toy'], ['masturbation'], 'on'),
  R('SV2', 'sleeve', 'penis', 'stroke', 'milking machine', ['milking_machine', 'penis_milking_machine'], []),
  R('OB1', 'object', 'penis', 'grind', 'pillow humping', ['pillow_humping'], ['grinding', 'masturbation']),
  // Other (owner ruling 4): "tag it and pick other and penis to somewhere"; it tracks the way the generic act does
  R('OT1', 'Other', 'penis', 'penetrate', 'penetration', [], ['penetration'], 'on loose'),
  R('OT2', 'Other', 'tongue', 'lick', 'licking', [], ['licking'], 'on loose'),
  R('OT3', 'Other', 'fingers', 'penetrate', 'fingering', [], ['fingering'], 'on loose'),
  R('OT4', 'Other', 'toy', 'penetrate', 'toy', [], ['toy'], 'on loose'),
  R('OT5', 'Other', 'tentacle', 'penetrate', 'tentacle', [], ['penetration'], 'on loose'),
];
/** Named acts that are more than one path (section 4): the first leg is the one stored; the tags cover every leg. The picker offers
 *  them by name only (typing), never as steps. Double anal / vaginal were read as anal + vaginal (section 8 bug 2); spitroast lost its
 *  rear opening (bug 3). */
export const COMBOS = [
  { id: 'DP', label: 'Double penetration', legs: [['anus', 'penis', 'c2'], ['vagina', 'penis', 't2']], hydra: ['double_penetration'], tags: ['anal', 'vaginal', 'penetration'], on: true },
  { id: 'SPIT', label: 'Spitroast', legs: [['mouth', 'penis', 'c2'], ['anus', 'penis', 't2']], hydra: ['spitroast'], tags: ['anal', 'oral', 'penetration'], on: true },
  { id: 'DA', label: 'Double anal', legs: [['anus', 'penis', 'c2'], ['anus', 'penis', 't2']], hydra: ['double_anal'], tags: ['anal', 'penetration'], on: false },
  { id: 'DV', label: 'Double vaginal', legs: [['vagina', 'penis', 'c2'], ['vagina', 'penis', 't2']], hydra: ['double_vaginal'], tags: ['vaginal', 'penetration'], on: false },
];
/** Words people type for a named act (the picker's field): synonym -> act id. */
export const SYNONYMS = { blowjob: 'MO1', bj: 'MO1', 'face fucking': 'MO1', irrumatio: 'MO1', 'deep throat': 'MO1', anilingus: 'AN17', analingus: 'AN17', rimjob: 'AN17', 'eating out': 'VA14', 'anal sex': 'AN1', 'vaginal sex': 'VA1', sex: 'VA1', jerking: 'HA2', 'jerking off': 'HA2', onahole: 'SV1', sleeve: 'SV1', 'strapon': 'AN5', 'dp': 'DP' };

const BY_ID = Object.fromEntries([...ROWS, ...COMBOS].map((r) => [r.id, r]));
export const actOf = (id) => BY_ID[id] ?? null;
const ORDER = Object.fromEntries(Object.keys(TAG).map((id, i) => [id, i]));
const sortTags = (t) => [...new Set(t)].filter((id) => ORDER[id] != null).sort((a, b) => ORDER[a] - ORDER[b]);
const isWW = (id) => TAG[id]?.cat === 'where' || TAG[id]?.cat === 'what';
const WHO = /^(c[12]|[bt](?:[2-9]|[1-9]\d+)|[ye][1-9]\d*)$/;
export const isPathWho = (w) => WHO.test(String(w || ''));
export const isSelf = (p) => !!p?.gw && p.gw === p.rw;
/** paw-85px: who plays the Bottom (receives) and who the Top (gives) for the readers that name the roles (fusion's B / T rows, a
 *  modifier's parts): {B: 'c2', T: 'c1'} when the path has the two characters the other way round (the Bottom gives); null = as
 *  labeled (c1 Bottom, c2 Top), also for a path without both, a self path, a toy or an extra character.
 *  ponytail: only the c1 / c2 swap; a third character or a toy as a role reads as today until fusion gives them a say. */
export const swappedRoles = (p) => (p?.rw === 'c2' && p?.gw === 'c1' ? { B: 'c2', T: 'c1' } : null);

// ---- tags from a path ----
/** The where a receiving part gives, and the what a giving part gives, for a path no row names (e.g. a hand in an anus). */
const WHERE_OF = { anus: 'anal', vagina: 'vaginal', clit: 'vaginal', slit: 'slit', sheath: 'sheath', mouth: 'oral', throat: 'oral', penis: 'penis', balls: 'penis', knot: 'penis' };
const WHAT_OF = { penis: (s) => (s ? ['penetration', 'selfpen'] : ['penetration']), tongue: () => ['licking'], fingers: () => ['fingering'], fist: () => ['fisting'], toy: () => ['toy'], tail: () => ['tailpen'], tentacle: () => ['penetration'], hand: (s) => [s ? 'masturbation' : 'handjob'], feet: () => ['footjob'] };
/** The rows (enabled ones first) on a receiving and a giving part, for one character on itself (self) or two. */
export function rowsFor(rp, gp, self = false, { all = true } = {}) {
  const m = ROWS.filter((r) => r.rp === rp && r.gp === gp && (all || r.on));
  const own = m.filter((r) => r.self === self);
  const out = own.length ? own : self ? m.filter((r) => !r.self) : [];   // a self path no row names: as the two-character one (an autotitfuck is a titfuck)
  return [...out.filter((r) => r.on), ...out.filter((r) => !r.on)];
}
/** The named act of a path: its own act, else the one row its parts name (the default set's first). null: none (yet). */
export function actFor(p) {
  if (!p) return null;
  if (p.act && BY_ID[p.act]) return BY_ID[p.act];
  return p.rp && p.gp ? rowsFor(p.rp, p.gp, isSelf(p))[0] ?? null : null;
}
/** The where / what tags (acts.js ids, table order) a path gives the readers: its act's, else what its parts say, plus `extra`. */
export function tagsOfPath(p) {
  if (!p) return [];
  const a = actFor(p);
  const base = a ? a.tags : [...(WHERE_OF[p.rp] ? [WHERE_OF[p.rp]] : []), ...(WHAT_OF[p.gp]?.(isSelf(p)) ?? [])];
  return sortTags([...base, ...(p.extra || [])]);
}
/** The path's name: its named act ('Anal penetration'), else its parts in words ('Anus', 'Tongue', 'Penis -> other'), '' = nothing. */
export function pathLabel(p) {
  const a = actFor(p);
  if (a) return a.label;
  if (!p) return '';
  const parts = [p.gp && partWord(p.gp), p.rp && partWord(p.rp)].filter(Boolean).join(' → ');
  const ex = (p.extra || []).map((t) => TAG[t]?.label ?? t);
  return [cap(parts), ...ex].filter(Boolean).join(' + ');
}
/** A path as stored: fields checked, empty ones dropped; null when nothing is left. */
export function normPath(p) {
  if (!p || typeof p !== 'object') return null;
  const o = {};
  for (const k of ['rw', 'gw']) if (isPathWho(p[k])) o[k] = p[k];
  if (RECV.includes(p.rp)) o.rp = p.rp;
  if (GIVE.includes(p.gp)) o.gp = p.gp;
  if (BY_ID[p.act]) o.act = p.act;
  const ex = sortTags((Array.isArray(p.extra) ? p.extra : []).filter(isWW));
  if (ex.length) o.extra = ex;
  return Object.keys(o).length ? o : null;
}
/** A row or combo as a path: the default roles (the Top gives, the Bottom takes; self: the Bottom on itself), `keep` = roles already
 *  picked (the receiver), kept when they fit. */
export function pathOfAct(id, keep = {}) {
  const a = BY_ID[id];
  if (!a) return null;
  const [rp, gp, g0] = a.legs ? a.legs[0] : [a.rp, a.gp];
  const rw = isPathWho(keep.rw) ? keep.rw : 'c1';
  const gw = a.self ? rw : isPathWho(keep.gw) && keep.gw !== rw ? keep.gw : g0 && rw === 'c1' ? g0 : otherOf(rw);
  return normPath({ rw, rp, gw, gp, act: id });
}
const otherOf = (w) => (w === 'c2' ? 'c1' : 'c2');

// ---- old tags -> a path (loading an old project, a scene command, Describe's tag fallback) ----
/** Where / what tags -> a path whose tagsOfPath gives exactly those tags back (lossless: what the path cannot say goes to `extra`).
 *  The first that fits: a named act with exactly these tags (DP = anal + vaginal + penetration), the receiving part of the first
 *  where with the giving part of the first what, either alone, nothing. Roles: the Top gives, the Bottom takes (self: the Bottom). */
export function pathFromTags(tags) {
  const T = sortTags((tags || []).filter(isWW));
  if (!T.length) return null;
  const key = T.join(',');
  const self = T.includes('selfpen') || (T.includes('masturbation') && !T.includes('handjob'));
  const roles = self ? { rw: 'c1', gw: 'c1' } : { rw: 'c1', gw: 'c2' };
  const exact = [...ROWS.filter((r) => r.on), ...COMBOS, ...ROWS.filter((r) => !r.on)].find((r) => !r.loose && r.tags.length && (r.on || r.legs || r.tags.some((t) => TAG[t].cat === 'where')) && sortTags(r.tags).join(',') === key && (r.self ?? false) === (BY_ID[r.id].legs ? false : self));
  if (exact) return exact.legs ? pathOfAct(exact.id) : normPath({ ...roles, rp: exact.rp, gp: exact.gp, ...(rowsFor(exact.rp, exact.gp, self)[0]?.id === exact.id ? {} : { act: exact.id }) });
  const where = T.find((t) => TAG[t].cat === 'where'), rp = Object.keys(WHERE_OF).find((p) => WHERE_OF[p] === where);
  const GIVES = { penetration: 'penis', selfpen: 'penis', licking: 'tongue', tonguefucking: 'tongue', fingering: 'fingers', fisting: 'fist', toy: 'toy', tailpen: 'tail', handjob: 'hand', masturbation: 'hand', footjob: 'feet' };
  const gp = GIVES[T.find((t) => GIVES[t])];
  const fits = (p) => tagsOfPath(p).every((t) => T.includes(t));
  const cands = [rp && gp && { ...roles, rp, gp }, rp && { rw: 'c1', rp }, gp && { ...roles, gp }].filter(Boolean);
  const base = cands.find(fits) ?? {};
  const extra = T.filter((t) => !tagsOfPath(base).includes(t));
  return normPath({ ...base, extra });
}

// ---- the picker: who -> where -> what (owner, 2026-12-05: "bottom -> where? anus what? penis (must be top)") ----
/** ctx: {solo (a Solo scene: Actor and Toy / Tentacle), roster (entity ids), absent(w, cardPart) (the character cards say the
 *  part is not there), furry (furry items on), all (offer every row, not only the default set)}. */
const has = (ctx, w, part) => {
  if (!ctx?.absent || !CARD_PART[part]) return true;
  return !ctx.absent(w, CARD_PART[part]);
};
const kindOf = (w) => (w === 'c1' || /^b/.test(w) ? 'bottom' : w === 'c2' || /^t/.test(w) ? 'top' : /^y/.test(w) ? 'toy' : /^e/.test(w) ? 'tentacle' : null);
const offered = (ctx, r) => (ctx?.all || r.on) && (ctx?.furry !== false || (!FURRY_PARTS.includes(r.rp) && !FURRY_PARTS.includes(r.gp)));
const firstOf = (ctx, kind, n = 1) => (ctx?.roster || []).find((w) => kindOf(w) === kind) ?? { toy: 'y', tentacle: 'e' }[kind] + n;
/** Step 1, who: Top or Bottom (Solo: the Actor, or the Toy for a sleeve). */
export function whoOptions(ctx = {}) {
  return ctx.solo ? ['c1', firstOf(ctx, 'toy')] : ['c2', 'c1'];
}
/** Step 2, where: the parts the receiver has that some offered act takes, in RECV order (Other always last). A Toy takes only a
 *  sleeve. With a giving part already set (typed first), only the parts it goes into. */
export function whereOptions(p = {}, ctx = {}) {
  const w = p.rw ?? null, k = w ? kindOf(w) : null;
  return RECV.filter((rp) => {
    if (rp === 'Other') return k !== 'toy';
    if (k === 'toy') return rp === 'sleeve';
    if (rp === 'sleeve') return false;
    return ROWS.some((r) => r.rp === rp && (!p.gp || p.rp || r.gp === p.gp) && offered(ctx, r)) && (!w || has(ctx, w, rp));   // a where picked: every other one stays offered (a pick that does not fit clears the what)
  });
}
/** Step 3, what: the giving parts an offered act puts into the receiving part, those some giver has. */
export function whatOptions(p = {}, ctx = {}) {
  return GIVE.filter((gp) => ROWS.some((r) => (!p.rp || r.rp === p.rp) && r.gp === gp && offered(ctx, r)) && !!giverFor({ ...p, gp }, ctx, true));
}
/** Who gives part gp by default: a toy / tentacle part its entity; on a Solo scene the Actor; else the other role ("penis (must be
 *  top)"), the receiver itself when only it has the part. strict: null when nobody has it. */
export function giverFor(p, ctx = {}, strict = false) {
  const { gp, rw = 'c1' } = p;
  if (gp === 'toy') return firstOf(ctx, 'toy');
  if (gp === 'tentacle') return firstOf(ctx, 'tentacle');
  if (ctx.solo) return kindOf(rw) === 'toy' ? 'c1' : rw;
  const o = kindOf(rw) === 'toy' || kindOf(rw) === 'tentacle' ? 'c2' : otherOf(rw);
  if (has(ctx, o, gp)) return o;
  if (has(ctx, rw, gp) && ROWS.some((r) => r.gp === gp && r.self && (!p.rp || r.rp === p.rp))) return rw;
  return strict ? null : o;
}
/** The override chips for the giver: the default one, the receiver (self: "or bottom if self penetrating"), an Extra (the roster's
 *  first entity past the pair, else Top 2). Solo, a toy, a tentacle: just its giver. */
export function giverOptions(p = {}, ctx = {}) {
  if (ctx.solo || p.gp === 'toy' || p.gp === 'tentacle') return [giverFor(p, ctx)];   // Solo: the Actor gives the body parts, the Toy / Tentacle its own
  const extra = (ctx.roster || []).find((w) => w !== 'c1' && w !== 'c2' && (kindOf(w) === 'top' || kindOf(w) === 'bottom')) ?? 't2';
  return [...new Set([giverFor(p, ctx), p.rw ?? 'c1', extra])];
}
/** The named acts offered on the path's parts (several: dildo sitting / pegging / anal toy; rimming / tongue fucking). */
export const actOptions = (p = {}, ctx = {}) => (p.rp && p.gp ? rowsFor(p.rp, p.gp, isSelf(p)).filter((r) => offered(ctx, r)).map((r) => r.id) : []);

/** The path with one step picked. step: 'rw' (who), 'rp' (where), 'gp' (what), 'gw' (the giver override), 'act' (a named act: it
 *  fills the path). A step that no longer fits what follows clears it; picking the same value again clears that step. */
export function pickStep(p, step, v, ctx = {}) {
  const cur = { ...(p || {}) };
  delete cur.extra;   // a pick says what it is: an old project's leftovers go
  if (step === 'act') {   // a named act fills the path; the receiver picked stays, and the giver when the parts stay the same
    const a = BY_ID[v], same = a && !a.legs && a.rp === cur.rp && a.gp === cur.gp;
    return pathOfAct(v, { rw: cur.rw, ...(same ? { gw: cur.gw } : {}) }) ?? normPath(cur);
  }
  if (cur[step] === v) { delete cur[step]; if (step === 'gp') delete cur.gw; delete cur.act; return normPath(cur); }
  cur[step] = v;
  delete cur.act;
  if (step === 'rw') {
    if (cur.rp && !whereOptions({ rw: v }, ctx).includes(cur.rp)) { delete cur.rp; delete cur.gp; delete cur.gw; }
    else if (cur.gw === v && cur.gp && !giverOptions(cur, ctx).includes(v)) delete cur.gw;
    else if (cur.gp && (!cur.gw || cur.gw === v)) cur.gw = giverFor(cur, ctx);
  }
  if (step === 'rp') { if (cur.gp && !whatOptions({ rp: v }, ctx).includes(cur.gp)) { delete cur.gp; delete cur.gw; } }
  if (step === 'gp') cur.gw = giverFor(cur, ctx);
  if (!cur.rw && (cur.rp || cur.gp)) cur.rw = ctx.solo ? 'c1' : 'c1';
  return normPath(cur);
}
/** The step the picker asks next: 'rw' | 'rp' | 'gp' | 'act' (several named acts fit) | null (done). */
export function nextStep(p = {}, ctx = {}) {
  if (!p?.rw) return 'rw';
  if (!p.rp) return 'rp';
  if (!p.gp) return 'gp';
  return !p.act && actOptions(p, ctx).length > 1 ? 'act' : null;
}
/** Does Enter close the picker after this pick (the picker's onpick payload)? A named entry or the user's tag, or a path with
 *  nothing left to ask: the act is complete. */
export const enterCloses = (p, ctx = {}) => !!(p?.named || p?.custom) || (!!p?.rw && !nextStep(p, ctx));

// ---- typing (the field filters and completes at any step) ----
const norm = (s) => String(s || '').toLowerCase().replace(/_/g, ' ').trim();
/** The named acts a query names, best first: [{id, label, by}] (by = the word that matched: the name, a synonym, a tagger label). */
export function findActs(q, ctx = {}) {
  const s = norm(q);
  if (!s) return [];
  const out = new Map();
  const add = (id, by, rank) => { const a = BY_ID[id]; if (!a || !(ctx.all || a.on) || (out.has(id) && out.get(id).rank <= rank)) return; out.set(id, { id, label: a.label, by, rank }); };
  for (const a of [...ROWS, ...COMBOS]) {
    if (a.self && !ctx.solo && !ctx.all && !a.on) continue;
    const l = norm(a.label);
    if (l.startsWith(s)) add(a.id, a.label, 0); else if (l.split(' ').some((w) => w.startsWith(s))) add(a.id, a.label, 1);
    for (const h of a.hydra || []) if (norm(h).startsWith(s)) add(a.id, norm(h), 3);
  }
  for (const [w, id] of Object.entries(SYNONYMS)) if (w.startsWith(s)) add(id, w, 2);
  // one entry per name: the same label on several parts (tail penetration) shows once, the parts already picked decide which
  const seen = new Set();
  return [...out.values()].sort((a, b) => a.rank - b.rank || ROWS.indexOf(BY_ID[a.id]) - ROWS.indexOf(BY_ID[b.id])).filter((x) => !seen.has(x.label) && seen.add(x.label)).map(({ id, label, by }) => ({ id, label, by }));
}
/** Typing at a step: the step's options that start with the query, then the named acts it names. -> [{step, v, label}] */
export function suggest(q, p = {}, ctx = {}, whoWord = (w) => w) {
  const s = norm(q), step = nextStep(p, ctx) ?? 'act';
  const opts = step === 'rw' ? whoOptions(ctx).map((v) => ({ step, v, label: whoWord(v) })) : step === 'rp' ? whereOptions(p, ctx).map((v) => ({ step, v, label: partWord(v) }))
    : step === 'gp' ? whatOptions(p, ctx).map((v) => ({ step, v, label: partWord(v) })) : actOptions(p, ctx).map((v) => ({ step, v, label: BY_ID[v].label }));
  const mine = s ? opts.filter((o) => norm(o.label).startsWith(s)) : opts;
  const acts = findActs(s, ctx).filter((a) => !mine.some((o) => o.step === 'act' && o.v === a.id)).map((a) => ({ step: 'act', v: a.id, label: a.label, by: a.by }));
  return [...mine, ...acts];
}

// ---- Describe: the tagger's labels -> paths (docs/act-tree.md section 7) ----
/** The paths a describe names: each label of a row or combo (summary acts / positions, else the tags at or above minScore), best
 *  score first, one per distinct act (a label naming a row the default set leaves out still proposes it). -> {paths, used}: used =
 *  the labels a row took (one whose row has no tags, foot_lick, proposes nothing: it no longer reads as rimming); the caller keeps
 *  the tags of the other labels as now (acts.js tagsOf). A double anal / vaginal is not also a double penetration (section 8 bug 2);
 *  a combo covers its legs (spitroast's own fellatio label adds nothing). */
export function describedActs(describe, minScore = 0.5) {
  const used = new Set(), found = [];
  if (!describe) return { paths: [], used };
  const s = describe.summary, scored = (describe.tags || []).filter((t) => t && t.score >= minScore);
  const labels = s ? [...(s.acts || []), ...(s.positions || [])].map((n) => ({ n, score: scored.find((t) => t.tag === n)?.score ?? 1 })) : scored.map((t) => ({ n: t.tag, score: t.score }));
  labels.sort((a, b) => b.score - a.score);
  for (const { n } of labels) {
    const a = [...COMBOS, ...ROWS.filter((r) => r.on), ...ROWS.filter((r) => !r.on)].find((r) => r.hydra?.includes(n));
    if (!a) continue;
    used.add(n);
    if (a.tags.length && !found.includes(a)) found.push(a);
  }
  const acts = found.some((a) => a.id === 'DA' || a.id === 'DV') ? found.filter((a) => a.id !== 'DP') : found;
  const combos = acts.filter((a) => a.legs), cover = (a) => combos.some((c) => c !== a && a.tags.every((t) => c.tags.includes(t)));
  const out = [], keys = new Set();
  for (const a of [...combos, ...acts.filter((x) => !x.legs)]) {
    if (!a.legs && cover(a)) continue;
    const roles = { rw: 'c1', gw: a.self ? 'c1' : 'c2' };
    const p = a.legs ? pathOfAct(a.id) : normPath({ ...roles, rp: a.rp, gp: a.gp, ...(actFor({ ...roles, rp: a.rp, gp: a.gp })?.id === a.id ? {} : { act: a.id }) });
    const k = tagsOfPath(p).join(',');
    if (!keys.has(k)) { keys.add(k); out.push(p); }
  }
  return { paths: out, used };
}
