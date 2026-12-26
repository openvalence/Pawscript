// cards.js -- character cards (owner ruling 2026-11-21): what the owner (or the describer) states about each entity of the roster, the
// pure side. A card is a parts table, never a sex label: each anatomy toggle is present / absent / unknown (unknown = decided from what is
// painted or seen); body, family and stance are plain proportion hints. A detector's guess is kept apart (`detected`, with its score and
// source) and never overwrites the owner's; it is never stored or sent unless the owner accepts or edits it. test/cards.test.mjs.
//   card = {anatomy?: {part: 'present' | 'absent'}, body?: 'anthro' | 'feral', family?: FAMILIES key, familyOther?: text (family 'other'),
//           stance?: 'digitigrade' | 'plantigrade', housing?: 'slit' | 'sheath' | 'none', shaft?: SHAFT key, shaftOther?: text,
//           toy?: entity id (pegging: the linked Toy), palette?: {slot: slot (below), accents?: [slot]},
//           detected?: {field: {value, score, by}}}   field: 'anatomy.<part>' | body | family | stance
import { splitName, partsFor, entity, INNER, nextOfKind } from './groups.js';
import { FAMILY_OF } from './species.js';

export const ANATOMY = ['penis', 'balls', 'sheath', 'knot', 'slit', 'clit', 'breast'];
export const FIELDS = { body: ['anthro', 'feral'], stance: ['digitigrade', 'plantigrade'] };
/** Body families: a proportions / skeleton hint, one dropdown on the card (`family`; 'other' with the owner's word in `familyOther`).
 *  stance: the usual stance (pre-sets the stance guess only); tail: usually has one; wings: possible. Data for the skeleton work: nothing else reads it. */
export const FAMILIES = {
  human: { label: 'human', stance: 'plantigrade', tail: false, wings: false },
  canine: { label: 'canine', stance: 'digitigrade', tail: true, wings: false },
  feline: { label: 'feline', stance: 'digitigrade', tail: true, wings: false },
  equine: { label: 'equine', stance: 'digitigrade', tail: true, wings: false },
  hooved: { label: 'hooved', stance: 'digitigrade', tail: true, wings: false },
  dragon: { label: 'dragon', stance: 'digitigrade', tail: true, wings: true },
  reptile: { label: 'reptile', stance: 'digitigrade', tail: true, wings: false },
  avian: { label: 'avian', stance: 'digitigrade', tail: true, wings: true },
  rabbit_rodent: { label: 'rabbit / rodent', stance: 'digitigrade', tail: true, wings: false },
  aquatic: { label: 'aquatic', stance: 'plantigrade', tail: true, wings: false },
  other: { label: 'other', stance: null, tail: null, wings: null },
};
/** Cards saved with `build` or `species` text read as a family: a build maps to its family; a species text that is a mapped tag becomes that
 *  family, anything else 'other' with the text kept. */
export function withFamily(card) {
  if (!card || (card.build === undefined && card.species === undefined)) return card;
  const { build, species, ...c } = card;
  if (c.family) return c;
  const sp = String(species || '').trim(), b = { canine: 'canine', feline: 'feline', equine: 'equine', draconic: 'dragon', other: 'other' }[build];
  const fam = b || FAMILY_OF[sp.toLowerCase().replace(/ /g, '_')];
  if (fam && fam !== 'other') return { ...c, family: fam };
  const text = sp || '';
  return text || b === 'other' ? { ...c, family: 'other', ...(text ? { familyOther: text } : {}) } : c;
}
/** The family dropdown's choice: '' clears it; 'other' keeps the typed word (`other`), any other family drops it. */
export function withFamilyValue(card, fam, other) {
  const { family: _f, familyOther: _o, ...c } = card || {};   // eslint-disable-line no-unused-vars
  if (!fam) return c;
  const o = fam === 'other' ? (other ?? card?.familyOther ?? '').trim() : '';
  return { ...c, family: fam, ...(o ? { familyOther: o } : {}) };
}
/** Give the keyboard back to the picture: whatever control of a card holds focus lets go (a closed Select types its letters, a text field takes them). */
export function releaseFocus(doc, within = '.cards, .cardpane') {
  const a = doc?.activeElement;
  if (a && a !== doc.body && a.closest?.(within)) a.blur?.();
}
/** The card with the usual stance of its (applied) family as a detected stance when none is detected or applied: a guess shown dotted, never stored. */
export function withFamilyStance(card) {
  const s = FAMILIES[card?.family]?.stance;
  return s && card.stance == null && !card.detected?.stance ? { ...card, detected: { ...(card.detected || {}), stance: { value: s, score: 0.5, by: 'family' } } } : card;
}

// ---- From paint's knobs (owner ruling 2026-11-21: clothing is painted over, a suit over a torso is torso; fromPaint below) ----
export const PAINT_K = 6;              // most color clusters per character
export const POOL_CAP = 6000;          // most pixels sampled per character (evenly strided over all its body regions: area-weighted)
/** Two clusters are one color range (lit and shaded fur or fabric) when they differ mostly in lightness: hue within HUE_SPLIT degrees and
 *  chroma per lightness within CHROMA_SPLIT, or both near gray (chroma under NEUTRAL) within NEUTRAL_L lightness (white is not black). */
export const HUE_SPLIT = 25, CHROMA_SPLIT = 0.06, NEUTRAL = 0.02, NEUTRAL_L = 0.35;
export const SEED_SEP = 0.02;          // OKLab distance under which no further cluster is seeded (a flat color stays one cluster)
export const PAINT_FLOOR = 0.05;       // a cluster under this share of the character's painted area is ignored (edge spill, eyes)
export const SECOND_SHARE = 0.15;      // countershade without exposed-part evidence: at least this share, else it is an accent
/** The parts pooled as the character's surface (genitals, fingers / toes: their own slots). */
export const BODY_PARTS = ['head', 'neck', 'shoulder', 'forearm', 'hand', 'torso', 'breast', 'thigh', 'calf', 'foot', 'tail', 'body'];
/** Rarely clothed, most trusted first: the first one painted (at BARE_MIN of the character's area, no cover tag naming it) decides, and
 *  a cluster at EXPOSED_MIN of its pixels is the character's own surface (gloves and boots are more common than masks). */
export const EXPOSED = ['head', 'hand', 'foot'];
export const BARE_MIN = 0.01;
export const EXPOSED_MIN = 0.2;
export const PART_MIN = 0.1;           // share of a part's pixels a cluster needs to count as appearing in it
/** Hydra 3.5 tags read for clothing (each one is in classifier.labels): nude-like keeps the rank rule, clothed-like with nothing bare
 *  painted leaves body / countershade unguessed; COVER_TAGS drop a part from EXPOSED. */
export const NUDE_TAGS = ['nude', 'mostly_nude', 'nude_anthro', 'nude_male', 'nude_female'];
export const CLOTHED_TAGS = ['clothed', 'fully_clothed', 'partially_clothed', 'clothing', 'topwear', 'bottomwear', 'bodysuit', 'skinsuit', 'latex', 'latex_clothing', 'swimwear', 'underwear', 'costume', 'uniform'];
export const COVER_TAGS = { head: ['mask', 'helmet'], hand: ['handwear', 'gloves'], foot: ['footwear', 'socks', 'shoes', 'boots'] };
/** Is it a character (a Bottom or a Top: presets and the body / family / stance hints), not a toy or a tentacle? */
export const isCharacter = (w) => ['bottom', 'top'].includes(entity(w)?.kind);
/** The anatomy toggles an entity's card has: a character all, a toy its shaft parts, a tentacle none. */
export const anatomyFor = (w) => ANATOMY.filter((p) => partsFor(w).includes(p));
/** The preset buttons: they only set toggles (listed: present, the other genital / breast toggles: absent; sheath / knot left alone). */
export const PRESETS = { male: ['penis', 'balls'], female: ['slit', 'clit', 'breast'], both: ['penis', 'balls', 'slit', 'breast'], none: [] };
const PRESET_SET = ['penis', 'balls', 'slit', 'clit', 'breast'];

/** Genital housing: the toggles it sets (the owner may flip any afterwards). `slit` covers a vulva and a male genital slit. */
export const HOUSING = { sheath: { sheath: 'present', balls: 'present', slit: 'absent' }, slit: { slit: 'present', balls: 'absent', sheath: 'absent' }, none: { sheath: 'absent', slit: 'absent', balls: 'present' } };
/** Shaft types and what each implies: `implies` anatomy defaults (unless painted or set by the owner), `secondaries` expected on the
 *  penis, `slots` its own palette slots, `toy` its shaft is a linked Toy. `landmarks`: reserved (the glans, an equine medial ring). */
export const SHAFT = {
  humanoid: { implies: { knot: 'absent' }, secondaries: [], slots: ['penis', 'glans'], landmarks: [] },
  canine: { implies: { knot: 'present' }, secondaries: ['knot'], slots: ['penis'], landmarks: [] },
  tapered: { implies: { knot: 'absent' }, secondaries: [], slots: ['penis'], landmarks: [] },
  equine: { implies: { knot: 'absent' }, secondaries: [], slots: ['penisBase', 'medial', 'penisTip'], landmarks: [] },
  pegging: { implies: { knot: 'absent' }, secondaries: [], slots: [], landmarks: [], toy: true },
  other: { implies: {}, secondaries: [], slots: ['penis'], landmarks: [] },
  none: { implies: { penis: 'absent', knot: 'absent' }, secondaries: [], slots: [], landmarks: [] },
};
/** Shaft proportions per type, PRIORS (rough round numbers, not measurements; correct them here): lw = full length / mid-shaft width,
 *  bw = balls width / shaft width; the profile along the length (shares of the full length from the base): taper = the tip's width / the
 *  base's, knot = [from, to] of a knot and swell = its widest / the shaft's, flare = an equine tip's widest / the shaft's over the last
 *  share flareAt, ring = a medial ring's place, glans = a rounded humanoid tip a little wider than the shaft. A type missing here (other,
 *  unset, none, pegging: its Toy's own type) draws parallel sides and gives no prior. */
export const SHAFT_FORM = {
  humanoid: { lw: 5, bw: 1.8, taper: 0.95, glans: 1.08 },          // full length 5 x its width; balls 1.8 x the shaft's width
  canine: { lw: 6, bw: 1.5, taper: 0.65, knot: [0.08, 0.24], swell: 1.7 },   // the knot near the base, 1.7 x wide when swollen
  tapered: { lw: 6, bw: 1.5, taper: 0.5 },                           // narrows to half its width at the tip
  equine: { lw: 7, bw: 1.6, taper: 1, flare: 1.3, flareAt: 0.1, ring: 0.55 },   // parallel, a flared tip 1.3 x wide, a medial ring past the middle
};
/** The shaft types a Toy can be (no pegging, no none: a toy is its shaft). */
export const TOY_SHAFTS = ['humanoid', 'canine', 'tapered', 'equine', 'other'];
/** A shaft's full length (frame heights) from its type and the owner's own ratios on the entity's card (card.shaftRatio {lw, lb}: set when
 *  the owner placed the tip by hand, outranking the type's), given its width w and balls width b (frame heights, NaN: not measured):
 *  -> {L, from: 'card' | 'type'} | null (no ratio to go by). */
export function shaftPrior(card, w, b = NaN) {
  const own = card?.shaftRatio, form = SHAFT_FORM[card?.shaft];
  const by = (r) => (r?.lw > 0 && w > 0 ? r.lw * w : r?.lb > 0 && b > 0 ? r.lb * b : r?.lw > 0 && r?.bw > 0 && b > 0 ? (r.lw * b) / r.bw : NaN);
  const Lc = by(own), Lt = by(form);
  return Lc > 0 ? { L: Lc, from: 'card' } : Lt > 0 ? { L: Lt, from: 'type' } : null;
}
/** The card with the owner's own shaft ratios (lw = full length / width, lb = full length / balls width), set when he placed the tip. */
export const withShaftRatio = (card, lw, lb) => ({ ...(card || {}), shaftRatio: { ...(lw > 0 ? { lw: Math.round(lw * 1000) / 1000 } : {}), ...(lb > 0 ? { lb: Math.round(lb * 1000) / 1000 } : {}) } });
/** A housing choice: stored, and its toggles set; an absent it implies never overrides a part the owner applied present. */
export const withHousing = (card, h) => { let c = { ...(card || {}) }; if (!HOUSING[h]) { delete c.housing; return c; } c.housing = h; for (const [p, v] of Object.entries(HOUSING[h])) if (!(v === 'absent' && ownOf(c, 'anatomy.' + p) === 'present')) c = set(c, 'anatomy.' + p, v); return c; };
/** A shaft choice (other: with its typed text, stored as typed). Pegging links a Toy: linkToy. */
export const withShaft = (card, s, other = '') => { const { shaft: _s, shaftOther: _o, toy, ...c } = card || {}; return SHAFT[s] ? { ...c, shaft: s, ...(s === 'other' && other ? { shaftOther: other } : {}), ...(s === 'pegging' && toy ? { toy } : {}) } : c; };   // eslint-disable-line no-unused-vars
/** Pegging: the character's shaft is a Toy. Its linked Toy (a new Toy n when none is linked) gets balls / sheath absent unless painted
 *  or set. -> {toy: id, cards: the roster's cards with both changed}. */
export function linkToy(cards, roster, w, painted = []) {
  const c = cards?.[w] || {}, names = paintedSet(painted), t = c.toy && roster.includes(c.toy) ? c.toy : nextOfKind(roster, 'toy');
  let tc = cards?.[t] || {};
  for (const p of ['balls', 'sheath']) if (!names.has(`${t}_${p}`) && valueOf(tc, 'anatomy.' + p) == null) tc = set(tc, 'anatomy.' + p, 'absent');
  return { toy: t, cards: { ...cards, [w]: { ...withShaft(c, 'pegging'), toy: t }, [t]: tc } };
}
/** An anatomy part's value: the owner's, else the describer's, else the shaft's default (an implied absent yields to a painted part). */
export function anatomyOf(card, p, painted = false) {
  const v = valueOf(card, 'anatomy.' + p), imp = SHAFT[card?.shaft]?.implies?.[p];
  return v ?? (imp === 'absent' && painted ? undefined : imp);
}

/** The owner's own value of a field (undefined: none; 'unknown': the owner cleared a guess). */
export const ownOf = (card, field) => (field.startsWith('anatomy.') ? card?.anatomy?.[field.slice(8)] : card?.[field]);
/** A field's value: the owner's (an owner 'unknown' overrides a detection), else the describer's, else undefined (unknown). */
export function valueOf(card, field) {
  const own = ownOf(card, field);
  return own === 'unknown' ? undefined : own ?? card?.detected?.[field]?.value;
}
/** Is the shown value the describer's (no owner choice for it)? -> its score, else null. */
export const detectedScore = (card, field) => (ownOf(card, field) == null && card?.detected?.[field] ? card.detected[field].score : null);

const set = (card, field, v) => {
  if (field.startsWith('anatomy.')) {
    const { [field.slice(8)]: _, ...rest } = card?.anatomy || {};   // eslint-disable-line no-unused-vars
    return { ...card, anatomy: v == null ? rest : { ...rest, [field.slice(8)]: v } };
  }
  const { [field]: _, ...rest } = card || {};   // eslint-disable-line no-unused-vars
  return v == null ? rest : { ...rest, [field]: v };
};
/** A click on a chip. A chip is APPLIED (the owner's value) or UNAPPLIED (blank, or a dotted guess). Click on an unapplied chip applies what it
 *  shows: a guess as guessed, an anatomy chip present (a value the shaft implies as absent: present; the owner overrides it); a choice chip (body,
 *  stance: `value`) its value, which un-applies its siblings. Click on an applied chip (present, absent or a choice) un-applies it; a
 *  guess shows again. `absent` (right click, Shift+click): an anatomy chip becomes absent, the value that constrains Suggest; again un-applies.
 *  The result is the owner's choice (a later Describe never overwrites it). `implied`: what the shaft implies for an anatomy chip. */
export function tap(card, field, { value = null, absent = false, implied } = {}) {
  const own = ownOf(card, field);
  if (!field.startsWith('anatomy.')) return set(card, field, own === value ? null : value);
  if (absent) return set(card, field, own === 'absent' ? null : 'absent');
  if (own != null) return set(card, field, null);
  const g = card?.detected?.[field]?.value;
  return set(card, field, g ?? (implied === 'absent' ? 'present' : implied) ?? 'present');
}
/** A preset: its parts present, the other genital / breast toggles absent (sheath and knot untouched). */
export function preset(card, name) {
  const on = PRESETS[name] || [];
  let c = card || {};
  for (const p of PRESET_SET) c = set(c, 'anatomy.' + p, on.includes(p) ? 'present' : 'absent');
  if (name === 'none') for (const p of ['sheath', 'knot']) c = set(c, 'anatomy.' + p, 'absent');
  return c;
}
/** The describer's values into a card: only `detected` changes (the owner's choices stay). values: {field: {value, score}}. */
export const withDetected = (card, values) => ({ ...(card || {}), detected: { ...(card?.detected || {}), ...values } });
/** The parts a card marks absent (Suggest never offers them for that character); painted(p): that character has p painted. */
export const absentParts = (card, painted = () => false) => ANATOMY.filter((p) => anatomyOf(card, p, painted(p)) === 'absent');
export const presentParts = (card, painted = () => false) => ANATOMY.filter((p) => anatomyOf(card, p, painted(p)) === 'present');
/** The painted parts of the groups as 'who_part' names (a secondary stored on its owner counts: 'c2_knot'). */
export const paintedNames = (groups) => (groups || []).flatMap((g) => { const q = splitName(g.name), s = INNER[q.part]; return q.who ? [`${q.who}_${q.part}`, ...(s && g[s] ? [`${q.who}_${s}`] : [])] : []; });
const paintedSet = (painted) => new Set([...painted].map((n) => n.replace(/(_[lr])?\d*$/, '')));
/** A part's name in the interface. */
export const PART_NAME = { breast: 'breasts' };
/** What a folded card says: {is, not, guess: [words], empty}: his own values, the parts he marked absent, the guesses that would show dotted on the open
 *  card (never the ones that only follow from a family or a shaft); empty: he set nothing at all, colors included. */
export function cardWords(card, guesses = {}) {
  const c = card || {}, part = (p) => PART_NAME[p] || p, own = (v) => ANATOMY.filter((p) => c.anatomy?.[p] === v).map(part);
  const has = own('present'), fam = c.family === 'other' ? c.familyOther || 'other' : FAMILIES[c.family]?.label;
  const shaft = c.shaft === 'none' ? 'no shaft' : c.shaft === 'pegging' ? 'pegging' : c.shaft && `${(c.shaft === 'other' && c.shaftOther) || c.shaft} shaft`;
  const is = [fam, c.body, c.stance, shaft, ...has, c.housing === 'none' ? 'no housing' : c.housing && !has.includes(c.housing) && `${c.housing} housing`].filter((x) => x && x !== 'unknown');
  const guess = Object.entries(guesses || {}).filter(([f, g]) => !f.startsWith('palette.') && ownOf(c, f) == null && g?.value).map(([f, g]) => (f.startsWith('anatomy.') ? (g.value === 'absent' ? 'no ' : '') + part(f.slice(8)) : f === 'family' ? FAMILIES[g.value]?.label || g.value : g.value));
  const pal = Object.values(c.palette || {}).some((v) => (Array.isArray(v) ? v.length : v));
  return { is, not: own('absent'), guess, empty: !is.length && !own('absent').length && !pal };
}
/** The roster's cards as Suggest sends them (PROTOCOL vNEXT `cards`): {who: {present?, absent?, housing?, shaft?, shaftOther?, family?, familyOther?,
 *  palette?}}, only the entities with any. painted: the painted group names (an implied absent yields to a painted part). */
export function cardsRequest(cards, painted = []) {
  const out = {}, names = paintedSet(painted);
  for (const [w, card] of Object.entries(cards || {})) {
    const { detected: _d, ...c } = card || {};   // eslint-disable-line no-unused-vars
    const has = (p) => names.has(`${w}_${p}`), present = presentParts(c, has), absent = absentParts(c, has);
    const r = { ...(present.length ? { present } : {}), ...(absent.length ? { absent } : {}) };
    for (const k of ['housing', 'shaft', 'shaftOther', 'family', 'familyOther']) if (c?.[k]) r[k] = c[k];
    const pal = Object.fromEntries(Object.entries(c?.palette || {}).filter(([, v]) => v && (Array.isArray(v) ? v.length : true)));
    if (Object.keys(pal).length) r.palette = pal;
    if (Object.keys(r).length) out[w] = r;
  }
  return out;
}
/** The parts every entity of the roster marks absent (the coverage layer never calls them missing; canine: the knot is expected). -> Set. */
export const absentForAll = (roster, cards, painted = []) => { const names = paintedSet(painted); return new Set(roster.length ? ANATOMY.filter((p) => roster.every((w) => absentParts(cards?.[w], (q) => names.has(`${w}_${q}`)).includes(p))) : []); };
/** A suggestion list without the parts a card marks absent for the entity it names ('breast' covers breast l / r); a re-found group of the owner's stays. */
export const withoutAbsent = (groups, cards, painted = []) => { const names = paintedSet(painted); return (groups || []).filter((g) => { if (g.unconfirmed) return true; const q = g.who ? g : splitName(g.name), c = cards?.[q.who]; return !c || !absentParts(c, (p) => names.has(`${q.who}_${p}`)).includes(g.part || q.part); }); };

// ---- the detectors (autofill): every guess is shown with its score and its source, never stored unless the owner accepts or edits ----
/** Hydra 3.5 tags for the card fields (every one is in the tagger's label list, classifier.labels). */
export const TAGS = {
  body: { anthro: ['anthro'], feral: ['feral'] },
  stance: { digitigrade: ['digitigrade'], plantigrade: ['plantigrade'] },
  anatomy: { penis: ['penis'], balls: ['balls'], sheath: ['sheath'], knot: ['knot'], slit: ['vulva', 'genital_slit'], clit: ['clitoris'], breast: ['breasts'] },
};
/** Every tag the card detectors read (the sidecar's seed_heat `card_tags`: probabilities and attention maps). */
export const CARD_TAGS = [...new Set([...Object.values(TAGS).flatMap((o) => Object.values(o).flat()), ...Object.keys(FAMILY_OF), ...NUDE_TAGS, ...CLOTHED_TAGS, ...Object.values(COVER_TAGS).flat()])];
export const DETECT_FLOOR = 0.15;   // under this a detector has no opinion at all; every guess above it is shown (the owner's edits measure it)
/** Where a guess came from (the fix log's `by`). */
export const BY = { tag: 'picture-tag', body: 'body-attention', paint: 'from-paint', painted: 'painted-part', exposed: 'paint-exposed', nude: 'paint-nude-tag', clothed: 'paint-clothed-tag' };
/** Pooled scores {tag: mean score} over the shots' describe results ([{tags: [{tag, score}]}]). */
export function pooled(describes) {
  const d = (describes || []).filter((x) => x?.tags), sum = {};
  for (const x of d) for (const t of x.tags) sum[t.tag] = (sum[t.tag] || 0) + (t.score || 0);
  return Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / Math.max(1, d.length)]));
}
const sc2 = (x) => Math.round(x * 100) / 100;
/** Card values from tag scores: {field: {value, score, by}}: each field's best value at or above DETECT_FLOOR (a near tie still shows
 *  its best). solo: anatomy too (present only: unseen is never absent). */
export function detect(scores, solo = false, by = BY.tag) {
  const best = (opts) => {
    const r = Object.entries(opts).map(([v, tags]) => [v, Math.max(0, ...tags.map((t) => scores[t] || 0))]).sort((a, b) => b[1] - a[1]);
    return r[0] && r[0][1] >= DETECT_FLOOR ? { value: r[0][0], score: sc2(r[0][1]), by } : null;
  };
  const out = {};
  for (const f of ['body', 'stance']) { const b = best(TAGS[f]); if (b) out[f] = b; }
  const fam = familyOf(scores);
  if (fam) out.family = { ...fam, by };
  if (solo) for (const [p, tags] of Object.entries(TAGS.anatomy)) { const s = Math.max(0, ...tags.map((t) => scores[t] || 0)); if (s >= DETECT_FLOOR) out['anatomy.' + p] = { value: 'present', score: sc2(s), by }; }
  return out;
}
/** Per character: the tagger's attention map of each tag averaged inside each character's painted regions. cams {tag: {w, h, map (0..255),
 *  p}}, masks {who: [{w, h, a}]} -> {who: {tag: p x share}} where share = the character's mean attention / the sum over the characters
 *  (one painted character: p). A tie halves the score on both; nothing is hidden for it. */
export function perCharacter(cams, masks, cache = null) {
  const whos = Object.keys(masks || {}).filter((w) => masks[w]?.length), out = Object.fromEntries(whos.map((w) => [w, {}]));
  const means = Object.fromEntries(whos.map((w) => [w, attentionOf(cams, masks[w], cache, w)]));
  for (const [t, c] of Object.entries(cams || {})) {
    if (!(t in (means[whos[0]] || {}))) continue;
    const m = whos.map((w) => means[w][t]), sum = m.reduce((a, b) => a + b, 0);
    if (sum > 0) whos.forEach((w, i) => { out[w][t] = (c.p || 0) * (m[i] / sum); });
  }
  return out;
}
/** One character's mean attention (0..1) per tag inside its masks; cache (optional, {}): the last answer per character, reused while
 *  the cams and its masks are the same objects. */
function attentionOf(cams, masks, cache, w) {
  const hit = cache?.att?.[w];
  if (hit && hit.cams === cams && sameList(hit.masks, masks)) return hit.means;
  const means = {};
  for (const [t, c] of Object.entries(cams || {})) {
    if (!(c?.w > 0) || c.map?.length !== c.w * c.h) continue;
    let s = 0, n = 0;
    for (const mk of masks) for (let k = 0; k < mk.a.length; k++) {
      if (mk.a[k] < 0.5) continue;
      const x = Math.min(c.w - 1, Math.floor((((k % mk.w) + 0.5) * c.w) / mk.w)), y = Math.min(c.h - 1, Math.floor(((Math.floor(k / mk.w) + 0.5) * c.h) / mk.h));
      s += c.map[y * c.w + x]; n++;
    }
    means[t] = n ? s / n / 255 : 0;
  }
  if (cache) (cache.att ||= {})[w] = { cams, masks: [...masks], means };
  return means;
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
/** One character's guesses, the sources in rank: painted parts (present), per-body attention, picture tags. picture / body: detect()
 *  results; painted: the parts painted for it. -> {field: {value, score, by}}. */
export function guesses({ picture = {}, body = {}, painted = [] } = {}) {
  const out = { ...picture, ...body };
  for (const p of painted) if (ANATOMY.includes(p)) out['anatomy.' + p] = { value: 'present', score: 1, by: BY.painted };
  return out;
}

// ---- family: the tagger's species tags mapped to a body family (species.js) ----
/** The family guess from tag scores: the family of the best-scoring mapped tag at or above the floor. */
export function familyOf(scores) {
  let best = null;
  for (const [t, f] of Object.entries(FAMILY_OF)) { const s = scores[t] || 0; if (s >= DETECT_FLOOR && (!best || s > best.score)) best = { value: f, score: s }; }
  return best ? { value: best.value, score: sc2(best.score) } : null;
}

// ---- palette: named slots, each a color RANGE in OKLab ----
//   slot = {c: [L, a, b] (the center), spread?: [dL, da, db] (half the range per channel; none: one color), samples?: [[L, a, b]] (the
//   owner's eyedropper samples, at most SAMPLES_MAX), name? (accents)}; an explicit null: the owner cleared it (no guess shown there).
//   A bare [L, a, b] (cards saved before ranges) reads as {c}.
export const SAMPLES_MAX = 8;
/** A character's slots in order: body main, countershade, the accents (the owner's, then the detected ones in g {field: guess}), the
 *  genital slots of its shaft type (unknown: penis), balls, sheath, pawpads. -> ['main', 'counter', 'accent.0', ..., 'penis', ...]. */
export const paletteSlots = (card, g = null) => {
  const n = Math.max(card?.palette?.accents?.length || 0, ...Object.keys(g || {}).map((f) => Number(/^palette\.accent\.(\d+)$/.exec(f)?.[1] ?? -1) + 1));
  return ['main', 'counter', ...Array.from({ length: n }, (_, i) => 'accent.' + i), ...(SHAFT[card?.shaft]?.slots ?? ['penis']), 'balls', 'sheath', 'pawpads'];
};
export const SLOT_NAMES = { main: 'body', counter: 'countershade', penis: 'penis', glans: 'glans', penisBase: 'shaft base', medial: 'medial ring', penisTip: 'shaft tip', balls: 'balls', sheath: 'sheath', pawpads: 'pawpads' };
/** The genital slots (Swap genitals moves them). */
export const GENITAL_SLOTS = ['penis', 'glans', 'penisBase', 'medial', 'penisTip', 'balls', 'sheath'];
const normSlot = (v) => (Array.isArray(v) ? { c: v } : v && Array.isArray(v.c) ? v : v === null ? null : undefined);
export const slotOf = (card, s) => normSlot(s.startsWith('accent.') ? card?.palette?.accents?.[Number(s.slice(7))] : card?.palette?.[s]);
/** A slot's name; an accent the owner has not set shows its detected name (g: the character's guesses). */
export const slotName = (s, card, g = null) => { if (!s.startsWith('accent.')) return SLOT_NAMES[s] || s; const o = slotOf(card, s); return (o !== undefined ? o?.name : g?.['palette.' + s]?.value?.name) || 'accent ' + (Number(s.slice(7)) + 1); };
/** The slots a palette shows (the owner's, else the guess; an owner-cleared slot: none), for telling characters apart. */
export const paletteOf = (card, g = null) => paletteSlots(card, g).map((s) => { const o = slotOf(card, s); return o === undefined ? g?.['palette.' + s]?.value : o; }).filter((x) => x?.c);
/** A slot set (a slot object, a bare [L, a, b], or null: cleared; undefined: removed); 'accent' (no index) adds one. */
export function withSlot(card, s, v) {
  const p = { ...(card?.palette || {}) }, slot = Array.isArray(v) ? { c: v } : v;
  if (s === 'accent') p.accents = [...(p.accents || []), slot];
  else if (s.startsWith('accent.')) { const a = [...(p.accents || [])], i = Number(s.slice(7)); if (slot) a[i] = slot; else a.splice(i, 1); p.accents = a; if (!a.length) delete p.accents; }
  else if (slot === undefined) delete p[s];
  else p[s] = slot;
  return { ...(card || {}), palette: p };
}
/** Accents reordered: the one at i moved to j. */
export const moveAccent = (card, i, j) => { const a = [...(card?.palette?.accents || [])]; if (!a[i] || j < 0 || j >= a.length) return card; a.splice(j, 0, a.splice(i, 1)[0]); return { ...card, palette: { ...card.palette, accents: a } }; };
const med3 = (pts) => [0, 1, 2].map((d) => r4(median(pts.map((p) => p[d]))));
/** A range from samples: the middle of the per-channel extent as the center, half the extent as the spread (one sample: no spread). */
export function rangeOf(samples) {
  const s = (samples || []).filter(Array.isArray);
  if (!s.length) return null;
  const hi = [0, 1, 2].map((d) => Math.max(...s.map((p) => p[d]))), lo = [0, 1, 2].map((d) => Math.min(...s.map((p) => p[d])));
  const c = hi.map((h, d) => r4((h + lo[d]) / 2)), spread = hi.map((h, d) => r4((h - lo[d]) / 2));
  return { c, ...(spread.some((x) => x > 0) ? { spread } : {}), samples: s };
}
/** The eyedropper's sample into a slot: add (Shift+click) keeps the earlier samples (at most SAMPLES_MAX), a plain click replaces them. */
export function withSample(card, s, lab, add = false) {
  const was = slotOf(card, s), samples = [...(add && was?.samples ? was.samples : add && was?.c ? [was.c] : []), lab].slice(-SAMPLES_MAX);
  return withSlot(card, s, { ...rangeOf(samples), ...(was?.name ? { name: was.name } : {}) });
}
/** The light and dark ends of a slot (its spread on lightness; one color: both the center). -> [light, dark] OKLab. */
export const endsOf = (slot) => { const dL = slot?.spread?.[0] || 0, c = slot?.c || [0.5, 0, 0]; return [[Math.min(1, c[0] + dL), c[1], c[2]], [Math.max(0, c[0] - dL), c[1], c[2]]]; };
/** How far an OKLab color lies outside a slot's range (0 inside the box center +- spread). */
export function rangeDist(lab, slot) {
  if (!slot?.c) return Infinity;
  const sp = slot.spread || [0, 0, 0];
  return Math.hypot(...[0, 1, 2].map((d) => Math.max(0, Math.abs(lab[d] - slot.c[d]) - sp[d])));
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gam = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
const r4 = (x) => Math.round(x * 10000) / 10000;
/** sRGB 0..255 -> OKLab [L, a, b] (Ottosson). */
export function oklab([r, g, b]) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s].map(r4);
}
/** OKLab -> sRGB 0..255. */
export function srgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/** A color's hex: an OKLab triple or a slot (its center). */
export const hexOf = (v) => '#' + srgb(Array.isArray(v) ? v : v?.c || [0.5, 0, 0]).map((x) => x.toString(16).padStart(2, '0')).join('');
export const labOfHex = (hex) => { const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1]; return h ? oklab([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))) : null; };
const median = (v) => { const s = [...v].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
export const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ---- the eyedropper: the median inside a circle sized as a share of the picture's shorter side ----
export const EYE = { def: 0.03, min: 0.005, max: 0.15, step: 1.15, fine: 1.03 };   // diameter / shorter side; wheel factor (Shift: fine)
/** The diameter after one wheel notch (dir -1: smaller, +1: bigger), clamped. */
export const eyeStep = (d, dir, fine = false) => Math.min(EYE.max, Math.max(EYE.min, d * (fine ? EYE.fine : EYE.step) ** Math.sign(dir)));
/** The circle in pixels for img {w, h} at diameter share d: radius. */
export const eyeRadius = (img, d) => (d * Math.min(img.w, img.h)) / 2;
/** The per-channel median of img's pixels inside the circle at normalized (nx, ny), diameter share d (clipped at the edges; at most ~4000
 *  pixels, evenly strided). -> OKLab. */
export function circleMedian(img, nx, ny, d = EYE.def) {
  const r = Math.max(0.5, eyeRadius(img, d)), cx = nx * img.w, cy = ny * img.h, ch = [[], [], []];
  const step = Math.max(1, Math.floor((2 * r) / 64));
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(img.h - 1, Math.ceil(cy + r)); y += step) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(img.w - 1, Math.ceil(cx + r)); x += step) {
    if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
    const i = (y * img.w + x) * 4;
    for (let c = 0; c < 3; c++) ch[c].push(img.data[i + c]);
  }
  if (!ch[0].length) { const x = Math.min(img.w - 1, Math.max(0, Math.floor(cx))), y = Math.min(img.h - 1, Math.max(0, Math.floor(cy))), i = (y * img.w + x) * 4; return oklab([img.data[i], img.data[i + 1], img.data[i + 2]]); }
  return oklab(ch.map(median));
}

// ---- From paint: the colors of a character's painted regions ----
/** The pixels (OKLab) of img under a mask {w, h, a} (cells >= 0.5, at most `cap`, evenly strided; `step` fixes the stride; inner: cells
 *  whose four neighbors are painted too, unless none is). */
function pixelsUnder(img, m, cap = 3000, step = 0, inner = false) {
  const on = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.a[y * m.w + x] >= 0.5;
  let cells = [];
  for (let k = 0; k < m.a.length; k++) if (m.a[k] >= 0.5) cells.push(k);
  if (inner) { const core = cells.filter((k) => { const x = k % m.w, y = Math.floor(k / m.w); return on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1); }); if (core.length) cells = core; }
  const st = step || Math.max(1, Math.floor(cells.length / cap)), out = [];
  for (let n = 0; n < cells.length; n += st) {
    const k = cells[n], x = Math.min(img.w - 1, Math.floor((((k % m.w) + 0.5) * img.w) / m.w)), y = Math.min(img.h - 1, Math.floor(((Math.floor(k / m.w) + 0.5) * img.h) / m.h)), i = (y * img.w + x) * 4;
    out.push(oklab([img.data[i], img.data[i + 1], img.data[i + 2]]));
  }
  return out;
}
/** Robust dominant colors: two-means in OKLab (seeded at the lightness quartiles), each cluster's per-channel median. -> [{lab, share}]
 *  largest first. */
export function dominant(px) {
  if (!px.length) return [];
  const byL = [...px].sort((p, q) => p[0] - q[0]);
  let c = [byL[Math.floor(byL.length * 0.25)], byL[Math.floor(byL.length * 0.75)]], lab = [];
  for (let it = 0; it < 8; it++) {
    lab = px.map((p) => (dist(p, c[0]) <= dist(p, c[1]) ? 0 : 1));
    c = [0, 1].map((k) => { const g = px.filter((_, i) => lab[i] === k); return g.length ? med3(g) : c[k]; });
  }
  return [0, 1].map((k) => ({ lab: c[k].map(r4), share: lab.filter((l) => l === k).length / px.length })).filter((x) => x.share > 0).sort((a, b) => b.share - a.share);
}
const chroma = (p) => Math.hypot(p[1], p[2]), hue = (p) => (Math.atan2(p[2], p[1]) * 180) / Math.PI;
/** One color range (HUE_SPLIT, CHROMA_SPLIT, NEUTRAL, NEUTRAL_L at the top)? */
export function sameMarking(p, q) {
  if (chroma(p) < NEUTRAL && chroma(q) < NEUTRAL) return Math.abs(p[0] - q[0]) < NEUTRAL_L;
  const dh = Math.abs(((hue(p) - hue(q) + 540) % 360) - 180);
  return dh < HUE_SPLIT && Math.abs(chroma(p) / Math.max(p[0], 0.05) - chroma(q) / Math.max(q[0], 0.05)) < CHROMA_SPLIT;
}
const rangeNoSamples = (labs) => { const { samples: _s, ...r } = rangeOf(labs); return r; };   // eslint-disable-line no-unused-vars
/** A small region's colors (genitals, pawpads): one slot (a range when its two clusters differ mostly in lightness), and a second color
 *  when they differ in hue (at SECOND_SHARE). */
function colorsOf(px) {
  const d = dominant(px);
  if (!d[0]) return [];
  if (!d[1] || d[1].share < SECOND_SHARE) return [{ c: d[0].lab, score: 1 }];
  if (sameMarking(d[0].lab, d[1].lab)) return [{ ...rangeNoSamples([d[0].lab, d[1].lab]), score: 1 }];
  return [{ c: d[0].lab, score: sc2(d[0].share) }, { c: d[1].lab, score: sc2(d[1].share) }];
}
/** k-means in OKLab, seeded farthest-first from the median (no seed closer than SEED_SEP), each center the per-channel median.
 *  -> {centers, of (the cluster of each pixel)}. */
function kmeans(px, k) {
  const c = [med3(px)];
  while (c.length < k) {
    let bi = -1, bd = SEED_SEP;
    for (let i = 0; i < px.length; i++) { let d = Infinity; for (const q of c) d = Math.min(d, dist(px[i], q)); if (d > bd) { bd = d; bi = i; } }
    if (bi < 0) break;
    c.push(px[bi]);
  }
  let of = [];
  for (let it = 0; it < 8; it++) {
    of = px.map((p) => { let b = 0; for (let j = 1; j < c.length; j++) if (dist(p, c[j]) < dist(p, c[b])) b = j; return b; });
    for (let j = 0; j < c.length; j++) { const g = px.filter((_, i) => of[i] === j); if (g.length) c[j] = med3(g); }
  }
  return { centers: c, of };
}
/** The clothing evidence in tag scores: 'nude' | 'clothed' | null (neither at DETECT_FLOOR). */
export function clothingOf(tags) {
  const top = (ts) => Math.max(0, ...ts.map((t) => tags?.[t] || 0)), n = top(NUDE_TAGS), c = top(CLOTHED_TAGS);
  return n >= DETECT_FLOOR && n > c ? 'nude' : c >= DETECT_FLOOR ? 'clothed' : null;
}
/** The body slots from all of a character's body regions pooled (BODY_PARTS): clusters (lit / shaded merged into one range), each with
 *  its share of the painted area and the parts it appears in, then assigned by the evidence there is:
 *    nude-like tags, or no exposed part painted and no clothed-like tag: rank (share x the parts it appears in): body, then countershade
 *      (at SECOND_SHARE), the rest accents ('accent n'). by: paint-nude-tag / from-paint.
 *    an exposed part painted (the first of EXPOSED): the clusters at EXPOSED_MIN of its pixels are fur / skin (most of it first: body,
 *      countershade, then accents); the others are clothing, accents named 'outfit', 'outfit 2' ... by: paint-exposed.
 *    clothed-like tags and nothing bare painted: fur cannot be told from fabric; every cluster an accent. by: paint-clothed-tag.
 *  An accent the owner's own slots already cover (within COLOR_TOL) is left out; detected accents follow the owner's. */
function bodyColors(img, regs, card, tags) {
  const cells = (m) => { let n = 0; for (const v of m.a) if (v >= 0.5) n++; return n; };
  const step = Math.max(1, Math.floor(regs.reduce((n, r) => n + cells(r.mask), 0) / POOL_CAP)), px = [], at = [];
  regs.forEach((r, i) => { for (const p of pixelsUnder(img, r.mask, Infinity, step, true)) { px.push(p); at.push(i); } });
  if (!px.length) return {};
  const covered = (part) => Math.max(0, ...(COVER_TAGS[part] || []).map((t) => tags?.[t] || 0)) >= DETECT_FLOOR;
  const perPart = regs.map((_, i) => at.filter((a) => a === i).length), areaOf = (p) => regs.reduce((n, r, i) => n + (r.part === p ? perPart[i] : 0), 0);
  const trusted = EXPOSED.find((p) => !covered(p) && areaOf(p) >= Math.max(1, BARE_MIN * px.length)), bare = regs.map((r) => r.part === trusted);
  const nBare = trusted ? areaOf(trusted) : 0;
  const { centers, of } = kmeans(px, PAINT_K);
  // lit and shaded clusters of one hue become one group (transitively)
  const root = centers.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) if (sameMarking(centers[i], centers[j])) root[find(j)] = find(i);
  const groups = new Map();
  of.forEach((k, i) => { const r = find(k); let g = groups.get(r); if (!g) groups.set(r, (g = { members: new Set(), n: 0, parts: regs.map(() => 0) })); g.members.add(k); g.n++; g.parts[at[i]]++; });
  const state = clothingOf(tags), useBare = state !== 'nude' && nBare > 0;
  const list = [...groups.values()].map((g) => {
    const labs = [...g.members].map((k) => centers[k].map(r4)), share = g.n / px.length, inParts = g.parts.filter((n, i) => n >= PART_MIN * perPart[i]).length;
    return { slot: labs.length > 1 ? rangeNoSamples(labs) : { c: labs[0] }, share, rank: share * (1 + inParts), bare: nBare ? g.parts.reduce((s, n, i) => s + (bare[i] ? n : 0), 0) / nBare : 0 };
  }).filter((g) => g.share >= PAINT_FLOOR || (useBare && g.bare >= EXPOSED_MIN)).sort((a, b) => b.rank - a.rank);
  let skin, by;
  if (useBare) {
    by = BY.exposed;
    skin = list.filter((g) => g.bare >= EXPOSED_MIN).sort((a, b) => b.bare - a.bare);
    if (!skin.length) skin = [...list].sort((a, b) => b.bare - a.bare).slice(0, 1);
  } else if (state === 'clothed') { by = BY.clothed; skin = []; }
  else { by = state === 'nude' ? BY.nude : BY.paint; skin = list.slice(0, 1); if (list[1]?.share >= SECOND_SHARE) skin.push(list[1]); }
  const out = {}, put = (slot, g, name) => { out[slot] = { ...g.slot, ...(name ? { name } : {}), score: sc2(g.share), by }; };
  if (skin[0]) put('main', skin[0]);
  if (skin[1]) put('counter', skin[1]);
  const own = [slotOf(card, 'main'), slotOf(card, 'counter'), ...(card?.palette?.accents || []).map(normSlot)].filter((s) => s?.c);
  const rest = list.filter((g) => !skin.slice(0, 2).includes(g) && !own.some((s) => rangeDist(g.slot.c, s) <= COLOR_TOL));
  let base = card?.palette?.accents?.length || 0, outfits = 0;
  for (const g of rest) {
    const clothing = useBare && !skin.includes(g);
    put('accent.' + base++, g, clothing ? (++outfits > 1 ? 'outfit ' + outfits : 'outfit') : '');
  }
  return out;
}
/** "From paint": slots filled from one character's painted regions. img {w, h, data}; regions [{part, mask {w, h, a}}] (secondaries as
 *  their own part: fingers / toes); card: its card (shaft type, the owner's accents); tags: tag scores for it ({tag: p}; null: none).
 *  -> {slot: {c, spread?, name?, score, by}} (only the slots it could fill): the body slots from bodyColors (clothing is painted over),
 *  the genital slots and pawpads from their own regions. */
export function fromPaint(img, regions, card = {}, tags = null) {
  const of = (parts) => regions.filter((r) => parts.includes(r.part)).flatMap((r) => pixelsUnder(img, r.mask)), out = bodyColors(img, regions.filter((r) => BODY_PARTS.includes(r.part)), card, tags);
  const genital = SHAFT[card?.shaft]?.slots ?? ['penis'];
  for (const [slot, parts] of [['penis', ['penis']], ['balls', ['balls']], ['sheath', ['sheath']], ['pawpads', ['fingers', 'toes']]]) {
    if (slot === 'penis' && !genital.includes('penis')) continue;
    const d = colorsOf(of(parts));
    if (d[0]) out[slot] = { ...d[0], by: BY.paint };
  }
  return out;
}
/** A character's regions on groups for fromPaint / perCharacter: its parts' masks at `size`, its fingers / toes secondaries as parts. */
export function regionsOf(groups, who, size, maskOf, decode) {
  const out = [];
  for (const g of groups || []) {
    const q = splitName(g.name);
    if (q.who !== who) continue;
    const e = decodedOf(g, size, maskOf);
    out.push({ part: q.part, mask: e.mask });
    const s = INNER[q.part];
    if ((s === 'fingers' || s === 'toes') && g[s]?.rle) out.push({ part: s, mask: (e.sec[s] ||= decode(g[s])) });
  }
  return out;
}
const decoded = new WeakMap();   // group object -> its decoded masks: the same objects while the group is (stored groups are never changed in place)
const decodedOf = (g, size, maskOf) => { let e = decoded.get(g); if (!e || e.w !== size.w || e.h !== size.h || e.maskOf !== maskOf) { e = { w: size.w, h: size.h, maskOf, mask: maskOf(g, size), sec: {} }; decoded.set(g, e); } return e; };
/** fromPaint for character w, reused while its picture, regions, card and the tag evidence fromPaint reads are the same (cache: {}). */
function paintOf(img, regs, card, tags, cache, w) {
  const covered = (p) => Math.max(0, ...(COVER_TAGS[p] || []).map((t) => tags?.[t] || 0)) >= DETECT_FLOOR;
  const tk = [clothingOf(tags), ...EXPOSED.map(covered)].join('|'), hit = cache?.paint?.[w];
  if (hit && hit.img === img && hit.card === card && hit.tk === tk && hit.regs.length === regs.length && hit.regs.every((r, i) => r.mask === regs[i].mask && r.part === regs[i].part)) return hit.out;
  const out = fromPaint(img, regs, card, tags);
  if (cache) (cache.paint ||= {})[w] = { img, card, tk, regs: regs.map((r) => ({ part: r.part, mask: r.mask })), out };
  return out;
}

/** Every guess for every character of a roster, after the swaps (the guesses travel with the swapped values). scores: picture tag scores
 *  ({tag: p}); cams: the tag attention maps (perCharacter); regions {who: [{part, mask}]} (painted, regionsOf); img: the picture's pixels
 *  (From paint; null: no palette guesses). -> {who: {field: {value, score, by}}} with field 'anatomy.<part>', body, family, stance,
 *  'palette.<slot>' (value: a slot object). cache ({}, kept by the caller per picture): a character's From paint and attention are reused
 *  while its regions (regionsOf: the same mask objects per group object), the picture, its card and the cams are the same. */
const EMPTY = Object.freeze({});
export function allGuesses({ roster = [], cards = {}, swaps = [], scores = null, cams = null, regions = {}, img = null, cache = null } = {}) {
  const chars = roster.filter(isCharacter), painted = chars.filter((w) => regions[w]?.length);
  const masks = Object.fromEntries(painted.map((w) => [w, regions[w].map((r) => r.mask)]));
  const per = cams ? perCharacter(cams, masks, cache) : {}, raw = {};
  // a tag with an attention map speaks per body: its picture-wide score no longer goes to every character
  const pic = scores && Object.keys(per).length ? Object.fromEntries(Object.entries(scores).filter(([t]) => !(t in (cams || {})))) : scores;
  for (const w of chars) {
    const solo = painted.length === 1 && painted[0] === w;
    const g = guesses({ picture: pic ? detect(pic, solo) : {}, body: per[w] ? detect(per[w], true, BY.body) : {}, painted: [...new Set((regions[w] || []).map((r) => r.part))] });
    // the slots land on whoever shows this character's palette after the swaps: that card's accents come first
    if (img && regions[w]?.length) for (const [slot, v] of Object.entries(paintOf(img, regions[w], cards[detectedWho(w, 'palette.accent', swaps)] || EMPTY, { ...(pic || {}), ...(per[w] || {}) }, cache, w))) { const { score, by, ...s } = v; g['palette.' + slot] = { value: s, score, by }; }
    raw[w] = g;
  }
  const out = {};
  for (const w of chars) {
    out[w] = {};
    const fields = new Set(chars.flatMap((x) => Object.keys(raw[x])));
    for (const f of fields) { const v = raw[detectedWho(w, f, swaps)]?.[f]; if (v) out[w][f] = v; }
  }
  return out;
}
/** The card guesses the owner keeps (Accept): each guess with no owner value becomes the owner's. -> the card. */
export function acceptGuesses(card = {}, g = {}) {
  let c = { ...card };
  for (const [f, v] of Object.entries(g)) {
    if (f.startsWith('palette.')) { if (slotOf(c, f.slice(8)) === undefined) c = withSlot(c, f.slice(8), v.value); }
    else if (ownOf(c, f) == null) c = set(c, f, v.value);
  }
  return c;
}

// ---- the Color layer: which character's palette a pixel matches ----
export const COLOR_TOL = 0.05;   // OKLab distance beyond a slot's range at which a pixel is nobody's
/** img {w, h, data}; palettes [{rgb: [r, g, b], slots: [slot]}]; bg: the picture's background ranges (backgroundRanges) -> {w, h, data}:
 *  each pixel tinted by the character whose palette range it lies closest to (within COLOR_TOL), else clear. A pixel within BG_TOL of a
 *  background range is clear unless a character's range holds it within BG_TOL too (a tie goes to the character). */
export function colorPixels(img, palettes, bg = null, tol = COLOR_TOL) {
  const P = (palettes || []).filter((p) => p.slots?.some((s) => s?.c)), B = bg || [];
  if (!img || !P.length) return null;
  const data = new Uint8ClampedArray(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const lab = oklab([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]);
    let best = -1, bd = Infinity;
    P.forEach((p, k) => { for (const s of p.slots) { const d = rangeDist(lab, s); if (d < bd) { bd = d; best = k; } } });
    if (bd > tol) continue;
    let db = Infinity;
    for (const s of B) db = Math.min(db, rangeDist(lab, s));
    if (db <= BG_TOL && bd > BG_TOL) continue;
    data.set([...P[best].rgb, 150], i * 4);
  }
  return { w: img.w, h: img.h, data };
}

// ---- the background (owner ruling 2026-11-21): what the owner left unpainted, learned as color ranges, never eyedropped ----
// The unpainted pixels (no part, no ignore region) hold the backdrop and, while a picture is in progress, unpainted body too. A color is
// background only when the unpainted pixels explain it far better than the pixels painted as a character: per OKLab bin of BG_BIN, its
// share of the unpainted pixels must beat BG_LR x its share of the character pixels (plus one pseudo-pixel: a tie or thin evidence stays
// the character's). The winning bins' pixels become at most BG_K ranges (the palette's range form, rangeOf), each checked again whole.
export const BG_K = 6;            // most background ranges per picture
export const BG_DATASET_K = 16;   // most ranges in the dataset summary
export const BG_SAMPLE = 8000;    // most pixels one picture's model reads (an even grid over the picture)
export const BG_BIN = 0.015;      // OKLab bin edge for the evidence: colors this far apart are told apart
export const BG_LR = 4;           // background: unpainted share > BG_LR x character share (per bin, then per range)
export const BG_PCT = 0.02;       // a range spans its pixels' BG_PCT..1 - BG_PCT quantile per channel
export const BG_TOL = 0.01;       // OKLab distance beyond a background range at which a color is not in it
export const BG_FLOOR = 0.02;     // a range under this share of the unpainted pixels is dropped
const quant = (v, q) => { const s = [...v].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };
/** The picture's background ranges. img {w, h, data}; masks {w, h, a}: chars (painted as a character), others (other parts), ignore.
 *  No unpainted or no character pixels: []. -> [{c, spread?}]. */
export function backgroundRanges(img, { chars = [], others = [], ignore = [] } = {}) {
  if (!img?.w || !img?.h) return [];
  const st = Math.max(1, Math.ceil(Math.sqrt((img.w * img.h) / BG_SAMPLE))), U = [], P = [];
  const on = (ms, x, y) => ms.some((m) => m.a[Math.min(m.h - 1, Math.floor(((y + 0.5) * m.h) / img.h)) * m.w + Math.min(m.w - 1, Math.floor(((x + 0.5) * m.w) / img.w))] >= 0.5);
  for (let y = 0; y < img.h; y += st) for (let x = 0; x < img.w; x += st) {
    if (on(ignore, x, y)) continue;
    const ch = on(chars, x, y);
    if (!ch && on(others, x, y)) continue;
    const i = (y * img.w + x) * 4;
    (ch ? P : U).push(oklab([img.data[i], img.data[i + 1], img.data[i + 2]]));
  }
  if (!U.length || !P.length) return [];
  const wins = (u, p) => u / U.length > (BG_LR * (p + 1)) / P.length;
  const bin = (q) => q.map((v) => Math.round(v / BG_BIN)).join(','), hist = new Map();
  for (const q of U) { const k = bin(q), e = hist.get(k) || [0, 0]; e[0]++; hist.set(k, e); }
  for (const q of P) { const e = hist.get(bin(q)); if (e) e[1]++; }
  const px = U.filter((q) => { const e = hist.get(bin(q)); return wins(e[0], e[1]); });
  if (!px.length) return [];
  const { centers, of } = kmeans(px, BG_K), out = [];
  for (let j = 0; j < centers.length; j++) {
    const g = px.filter((_, i) => of[i] === j);
    if (g.length < BG_FLOOR * U.length) continue;
    const r = rangeNoSamples([BG_PCT, 1 - BG_PCT].map((t) => [0, 1, 2].map((d) => quant(g.map((q) => q[d]), t))));
    const inR = (q) => rangeDist(q, r) <= BG_TOL;
    if (wins(U.filter(inR).length, P.filter(inR).length)) out.push(r);
  }
  return out;
}
/** What lies under each cell of a mask grid {w, h} (the skeleton's ground, skeleton.js fitSkeleton): 2 where the picture's color is in
 *  one of its background ranges, 1 where it is not (something stands there: a character's unpainted part, another character, a prop),
 *  0 under an ignore mask; null without ranges (nothing known). img {w, h, data}; ranges: backgroundRanges'; ignore: masks at size. */
export function groundOf(img, ranges, size, ignore = []) {
  if (!img?.w || !img?.h || !ranges?.length || !size?.w || !size?.h) return null;
  const a = new Uint8Array(size.w * size.h);
  for (let y = 0; y < size.h; y++) for (let x = 0; x < size.w; x++) {
    const k = y * size.w + x;
    if (ignore.some((m) => m.a[k] >= 0.5)) continue;
    const px = Math.min(img.w - 1, Math.floor(((x + 0.5) * img.w) / size.w)), py = Math.min(img.h - 1, Math.floor(((y + 0.5) * img.h) / size.h)), i = (py * img.w + px) * 4;
    const q = oklab([img.data[i], img.data[i + 1], img.data[i + 2]]);
    a[k] = ranges.some((r) => rangeDist(q, r) <= BG_TOL) ? 2 : 1;
  }
  return { w: size.w, h: size.h, a };
}
/** backgroundRanges for the picture's parts (groups) and ignore regions at `size`, reused while the picture and the group objects are the
 *  same (cache: {}, one per workspace): a pointer move changes neither, so it never recomputes. */
export function backgroundOf(img, groups, ignore, size, maskOf, cache = {}) {
  const same = (a, b) => a.length === b.length && a.every((g, i) => g === b[i]);
  if (cache.out && cache.img === img && cache.w === size.w && cache.h === size.h && same(cache.groups, groups) && same(cache.ignore, ignore)) return cache.out;
  const chars = [], others = [];
  for (const g of groups) (isCharacter(splitName(g.name).who) ? chars : others).push(decodedOf(g, size, maskOf).mask);
  const out = backgroundRanges(img, { chars, others, ignore: ignore.map((g) => decodedOf(g, size, maskOf).mask) });
  Object.assign(cache, { img, w: size.w, h: size.h, groups: [...groups], ignore: [...ignore], out });
  return out;
}
/** The dataset's background: every picture's ranges, boxes within BG_TOL of each other merged into their union (n: how many merged), the
 *  BG_DATASET_K most merged kept. pictures: [[range]]. -> [{c, spread?, n}]. */
export function mergeBackgrounds(pictures, k = BG_DATASET_K) {
  const box = (r) => { const s = r.spread || [0, 0, 0]; return { lo: r.c.map((v, d) => v - s[d]), hi: r.c.map((v, d) => v + s[d]), n: r.n || 1 }; };
  const L = pictures.flat().filter((r) => r?.c).map(box);
  const gap = (a, b) => Math.hypot(...[0, 1, 2].map((d) => Math.max(0, a.lo[d] - b.hi[d], b.lo[d] - a.hi[d])));
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < L.length && !again; i++) for (let j = i + 1; j < L.length; j++) {
      if (gap(L[i], L[j]) > BG_TOL) continue;
      L[i] = { lo: L[i].lo.map((v, d) => Math.min(v, L[j].lo[d])), hi: L[i].hi.map((v, d) => Math.max(v, L[j].hi[d])), n: L[i].n + L[j].n };
      L.splice(j, 1); again = true; break;
    }
  }
  return L.sort((a, b) => b.n - a.n).slice(0, k).map((b) => ({ ...rangeNoSamples([b.lo, b.hi]), n: b.n }));
}

// ---- swap: card data between a Bottom and its Top (Bottom n with Top n) ----
const GENITAL_PARTS = ['penis', 'balls', 'sheath', 'knot', 'slit', 'clit'];
/** The counterpart of a Bottom n / Top n (c1 <-> c2, bN <-> tN), else ''. */
export function counterpart(w) {
  const e = entity(w);
  if (!e || !['bottom', 'top'].includes(e.kind)) return '';
  return e.kind === 'bottom' ? (e.n === 1 ? 'c2' : 't' + e.n) : e.n === 1 ? 'c1' : 'b' + e.n;
}
/** The fields a level moves (a card field, 'anatomy.<part>' or 'palette.<slot>'; 'palette.*' all slots). */
export function swapFields(level) {
  if (level === 'colors') return ['palette.*'];
  if (level === 'genitals') return ['housing', 'shaft', 'shaftOther', 'toy', ...GENITAL_PARTS.map((p) => 'anatomy.' + p), ...GENITAL_SLOTS.map((s) => 'palette.' + s)];
  return ['*'];
}
const moves = (level, field) => { const f = swapFields(level); return f.includes('*') || f.includes(field) || (f.includes('palette.*') && field.startsWith('palette.')); };
/** Two cards with a level's fields exchanged. -> [a', b']. */
export function swapCards(a = {}, b = {}, level = 'cards') {
  if (level === 'cards') return [b, a];
  const get = (c, f) => (f.startsWith('anatomy.') ? c.anatomy?.[f.slice(8)] : f.startsWith('palette.') ? c.palette?.[f.slice(8)] : c[f]);
  const put = (c, f, v) => {
    if (f.startsWith('anatomy.')) { const an = { ...(c.anatomy || {}) }; if (v === undefined) delete an[f.slice(8)]; else an[f.slice(8)] = v; return { ...c, anatomy: an }; }
    if (f.startsWith('palette.')) { const p = { ...(c.palette || {}) }; if (v === undefined) delete p[f.slice(8)]; else p[f.slice(8)] = v; return { ...c, palette: p }; }
    const o = { ...c }; if (v === undefined) delete o[f]; else o[f] = v; return o;
  };
  if (level === 'colors') { const x = { ...a }, y = { ...b }; if (b.palette) x.palette = b.palette; else delete x.palette; if (a.palette) y.palette = a.palette; else delete y.palette; return [x, y]; }
  let x = a, y = b;
  for (const f of swapFields(level)) { const va = get(a, f), vb = get(b, f); x = put(x, f, vb); y = put(y, f, va); }
  return [x, y];
}
/** Whose detections a field of `w` shows after the swaps so far ([{a, b, level}], in order): the guesses travel with the values. */
export function detectedWho(w, field, swaps = []) {
  let who = w;
  for (const s of swaps || []) if (moves(s.level, field) && (who === s.a || who === s.b)) who = who === s.a ? s.b : s.a;
  return who;
}
/** A swap appended (the same swap again undoes it: the entry is dropped). */
export const withSwap = (swaps = [], a, b, level) => { const last = swaps.at(-1); return last && last.level === level && ((last.a === a && last.b === b) || (last.a === b && last.b === a)) ? swaps.slice(0, -1) : [...swaps, { a, b, level }]; };
