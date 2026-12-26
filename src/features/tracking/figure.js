// figure.js -- the Groups picker's drawn body (BodyFigure.svelte), pure: test/groups-figure.test.mjs. The front view is one drawn figure for
// every card (figure-front.js; its zones tile, each shape its own click target); the rear view is parametric, switched by the character card
// (cards.js): anthro (upright) or feral (on all fours); digitigrade or plantigrade legs (calf = knee down to the foot, foot = the part on the
// ground); hooves by body family. Tail and wings (a hint, never a target) by body family in both views; the shaft drawn per the card's
// shaft type, the knot the bulb at its base. The genitals are an enlarged inset beside the body; every secondary (groups.js INNER) is a
// smaller zone drawn on its owner. Two views, the same zones: front (the figure faces the viewer: their L on the viewer's RIGHT; the inset
// front to back from the top: shaft, sheath, balls, slit, taint, anus) and rear (seen from behind: their L on the viewer's LEFT; the inset
// from the top: anus, taint, slit, balls, sheath, the shaft hanging). Coordinates: viewBox units; the picker draws them at SCALE px each.
import { PICK_PARTS, PAIRED, INNER, partsFor, entity, groupName, splitName, isUnassigned, mayBePart, partWord, partHit, whoName } from './groups.js';
import { ANATOMY, FAMILIES, anatomyOf, valueOf } from './cards.js';
import { furryOn, partShown } from '../../lib/content.js';
import { shortTag } from './group-labels.js';
import { FRONT, HEAD_BARE } from './figure-front.js';

const BW = 236, IW = 116, IH = 236;                 // the body's width, the inset's width and height
export const VIEW = [BW + 8 + IW, IH];              // body | 8 | inset; one size for every card and view (the picker never changes size)
export const INSET_X = BW + 8;
export const SCALE = 1.55;                          // px per viewBox unit in the picker
const ell = (cx, cy, rx, ry = rx) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
// a shape: an absolute-only path string, or {e: [cx, cy, rx, ry]} (rebuilt when mapped: a relative arc cannot be flipped)
const draw = (s) => (typeof s === 'string' ? s : ell(...s.e));
const map = (s, X, Y) => (typeof s === 'string' ? s.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (_, x, y) => `${+X(+x).toFixed(2)} ${+Y(+y).toFixed(2)}`) : { e: [X(s.e[0]), Y(s.e[1]), s.e[2], s.e[3]] });
const id = (v) => v;
const flip = (s) => map(s, (x) => BW - x, id);      // the body's other side
const E = (cx, cy, rx, ry = rx) => ({ e: [cx, cy, rx, ry] });
const beans = (xs, ys, rx = 2.6, ry = 3) => xs.map((x, i) => E(x, ys[i], rx, ry));   // finger / toe pads

// ---- the head and neck (shared by both poses); rear: the back of the head ----
const EAR = 'M106.5 15.5L102 2Q101.8 0.2 103.6 0.9L114.5 8.5Z';
const ANIMAL = new Set([EAR, flip(EAR)]);
const SKULL = 'M104 20C104 11 110 7 118 7C126 7 132 11 132 20C132 24 133.5 27 135.5 30.5L130.5 30C128.5 33.5 123.5 35.5 118 35.5C112.5 35.5 107.5 33.5 105.5 30L100.5 30.5C102.5 27 104 24 104 20Z';
const HEAD = { part: 'head', hit: [94, 0, 48, 35], d: [EAR, flip(EAR), SKULL],
  deco: [{ s: 'M109 13Q118 17 127 13', k: 'line' }, { s: 'M107 29Q118 33 129 29', k: 'line' }] };
const TONGUE = { part: 'tongue', hit: [108, 27, 20, 8], d: ['M114.5 30.6L121.5 30.6C121.5 35 120 37 118 37C116 37 114.5 35 114.5 30.6Z'] };
const NECK_BULGE = { part: 'neckbulge', hit: [109, 36, 18, 13], d: [E(118, 42.5, 5.5, 4.2)] };

// ---- anthro: upright; the limbs of the character's RIGHT (the viewer's left in front); the L ones mirror them ----
const ANTHRO = {
  neck: { part: 'neck', hit: [96, 35, 44, 15], d: ['M110 31L126 31L128 50L108 50Z'] },
  torso: { part: 'torso', hit: [92, 76, 52, 40], d: ['M98 47C108 44.5 128 44.5 138 47C144 49 145 54 143 60C140 70 136 78 135 90C135 98 140 104 142 110C143 116 138 120 132 120L104 120C98 120 93 116 94 110C96 104 101 98 101 90C100 78 96 70 93 60C91 54 92 49 98 47Z'],
    rear: { d: [E(108, 110, 10.5, 9.5), E(128, 110, 10.5, 9.5)], deco: [{ s: 'M118 50L118 100', k: 'line' }, { s: 'M106 62Q112 66 116 62', k: 'line' }, { s: 'M120 62Q124 66 130 62', k: 'line' }] } },
  bulge: { part: 'stomachbulge', hit: [108, 94, 20, 16], d: [E(118, 101, 8.5, 6.5)] },
  limbs: {
    breast: { hit: [92, 50, 26, 26], d: [E(106.5, 63, 9.5, 8)], t: [104, 60] },
    nipple: { hit: [102, 60, 12, 12], d: [E(108, 66, 2.6)] },
    shoulder: { hit: [62, 48, 30, 30], d: ['M96 47C89 48 85 53 83 60L80 78L88 80L92 64C93 58 94 53 98 50Z'], t: [74, 60] },
    forearm: { hit: [58, 78, 34, 32], d: ['M80 78L88 80L81 108L73 106Z'], t: [68, 93] },
    hand: { hit: [52, 110, 38, 36], d: [E(76, 118, 10, 9.5)], deco: [{ s: 'M70.5 121C70.5 115.5 81.5 115.5 81.5 121C81.5 124.5 70.5 124.5 70.5 121Z', k: 'muz' }], t: [76, 114] },
    fingers: { hit: [62, 126, 28, 14], d: beans([68.5, 73.5, 78.5, 83.5], [129.5, 132, 132, 129.5]) },
  },
  legs: {
    plantigrade: {
      silhouette: 'M100 118L116 118L113 188L101 188Z',
      thigh: { hit: [90, 116, 28, 34], d: [E(106, 132, 12, 15)], t: [106, 132] },
      calf: { hit: [90, 150, 28, 36], d: [E(106, 167, 7.5, 15)], t: [106, 167] },
      foot: { hit: [86, 186, 32, 30], d: [E(104, 195, 13, 8)], deco: [{ s: 'M98 197C98 192.5 110 192.5 110 197C110 200 98 200 98 197Z', k: 'muz' }], hoof: ['M94 188L114 188L117 204L91 204Z'], t: [104, 192] },
      toes: { hit: [90, 200, 28, 14], d: beans([96, 101.5, 107, 112.5], [203, 205.5, 205.5, 203], 2.8, 3), hoof: ['M91 204L117 204L118 209L90 209Z'] },
    },
    digitigrade: {
      silhouette: 'M100 118L116 118L112 166L113 192L101 192L98 166Z',
      thigh: { hit: [90, 116, 28, 30], d: [E(106, 130, 12, 13)], t: [106, 130] },
      calf: { hit: [90, 146, 28, 44], d: ['M100 143L113 143L109 166L111 191L103 191L97 167Z'], t: [104, 166] },
      foot: { hit: [86, 190, 32, 28], d: [E(107, 197, 9.5, 6)], deco: [{ s: 'M102 198C102 194.5 112 194.5 112 198C112 200.5 102 200.5 102 198Z', k: 'muz' }], hoof: ['M100 192L114 192L116 204L98 204Z'], t: [107, 195] },
      toes: { hit: [92, 201, 26, 14], d: beans([99.5, 104.5, 109.5, 114.5], [204, 206.5, 206.5, 204], 2.4, 2.8), hoof: ['M98 204L116 204L117 208L97 208Z'] },
    },
  },
  tail: { part: 'tail', hit: [186, 52, 40, 66], d: ['M136 96C146 108 166 112 180 104C192 97 199 85 197 73C196 66 190 62 186 66C189.5 74 187 85 178.5 91.5C168 99 152 98 140.5 90Z'],
    rear: ['M114 106C120 92 160 100 188 86C204 78 214 64 210 52C208 46 202 44 199 49C203 58 196 70 184 76C160 88 130 84 122 108Z'] },
  wing: 'M90 50C70 30 40 12 10 8C18 22 22 34 22 46C34 42 46 46 54 56C62 50 74 50 84 56Z',
  caption: 228,
};
// ---- feral: on all fours (the chest; forelegs beside it, the hind legs behind and outside them; the tail hangs between) ----
const FERAL = {
  neck: { part: 'neck', hit: [96, 35, 44, 15], d: ['M106 30L130 30L135 54L101 54Z'] },
  torso: { part: 'torso', hit: [92, 50, 52, 46], d: ['M96 52C104 46 132 46 140 52C147 60 148 78 145 92C142 104 132 112 118 112C104 112 94 104 91 92C88 78 89 60 96 52Z'],
    rear: { d: [E(107, 98, 11.5, 10.5), E(129, 98, 11.5, 10.5)], deco: [{ s: 'M118 54L118 88', k: 'line' }] } },
  bulge: { part: 'stomachbulge', hit: [108, 78, 20, 16], d: [E(118, 86, 8.5, 5.5)] },
  limbs: {
    breast: { hit: [92, 96, 26, 26], d: [E(107, 109, 9, 7)], t: [105, 106] },
    nipple: { hit: [102, 105, 12, 12], d: [E(108, 112, 2.4)] },
    shoulder: { hit: [64, 50, 28, 44], d: ['M93 56C87 60 84 68 84 78L84 96L96 96L97 72Z'], t: [80, 70] },
    forearm: { hit: [64, 94, 28, 62], d: ['M84 96L96 96L95 161L85 161Z'], t: [76, 126] },
    hand: { hit: [64, 156, 28, 36], d: [E(90, 167, 9, 6.5)], deco: [{ s: 'M85.5 168.5C85.5 164 94.5 164 94.5 168.5C94.5 171 85.5 171 85.5 168.5Z', k: 'muz' }], hoof: ['M83 161L97 161L99 174L81 174Z'], t: [90, 163] },
    fingers: { hit: [66, 172, 26, 14], d: beans([84, 88, 92, 96], [175.5, 177.5, 177.5, 175.5], 2.2, 2.6), hoof: ['M81 174L99 174L100 178L80 178Z'] },
  },
  legs: {
    plantigrade: {
      thigh: { hit: [30, 64, 34, 48], d: [E(48, 88, 14, 22)], t: [48, 88] },
      calf: { hit: [30, 112, 34, 48], d: ['M41 106L55 106L54 167L43 167Z'], t: [48, 136] },
      foot: { hit: [26, 160, 38, 34], d: [E(48, 173, 12, 7)], deco: [{ s: 'M43 174.5C43 170 53 170 53 174.5C53 177 43 177 43 174.5Z', k: 'muz' }], hoof: ['M41 166L56 166L58 179L39 179Z'], t: [48, 170] },
      toes: { hit: [34, 178, 28, 14], d: beans([41, 46, 51, 56], [181.5, 183.5, 183.5, 181.5], 2.4, 2.8), hoof: ['M39 179L58 179L59 183L38 183Z'] },
    },
    digitigrade: {
      thigh: { hit: [30, 64, 34, 48], d: [E(48, 88, 14, 22)], t: [48, 88] },
      calf: { hit: [30, 112, 34, 48], d: ['M40 106L56 106L52 134L54 168L46 168L42 135Z'], t: [48, 136] },
      foot: { hit: [26, 160, 38, 34], d: [E(50, 173, 9, 6)], deco: [{ s: 'M46 174C46 170.5 54 170.5 54 174C54 176 46 176 46 174Z', k: 'muz' }], hoof: ['M43 167L57 167L59 179L41 179Z'], t: [50, 170] },
      toes: { hit: [36, 178, 26, 14], d: beans([43.5, 48, 52.5, 57], [180.5, 182.5, 182.5, 180.5], 2.1, 2.5), hoof: ['M41 179L59 179L60 183L40 183Z'] },
    },
  },
  tail: { part: 'tail', hit: [98, 122, 40, 64], d: ['M114 116C110 136 112 160 120 178C124 184 130 180 127 174C121 160 122 138 124 116Z'] },
  wing: 'M96 56C80 34 54 14 24 6C30 18 32 30 30 42C40 40 50 44 58 52C66 48 78 50 88 58Z',
  barrel: 'M44 72C70 58 166 58 192 72C200 80 200 96 192 104C166 114 70 114 44 104C36 96 36 80 44 72Z',
  caption: 214,
};
// parts that face the viewer in front: seen through the body in the rear view (drawn dashed, still a target)
const FAR = new Set(['breast', 'nipple', 'stomachbulge', 'neckbulge', 'tongue']);

// ---- the genital inset, front view (its own x: 0..IW, centerline 58): the shaft tip up, then toward the tail ----
// The shaft: an upper part from the left base point (48 64) over the tip to (68 64), then a base: the knot's bulb (wider than the shaft,
// one swelling that tapers into it, just above the sheath) or straight. Per the card's shaft type; the generic one when unknown.
const SHAFTS = {
  generic: { up: 'M48 64L48 22C48 9 68 9 68 22L68 64', deco: [{ s: 'M48 24Q58 30 68 24', k: 'line' }] },
  canine: { up: 'M48 64L48 34C48 22 53 11 58 3C63 11 68 22 68 34L68 64', deco: [{ s: 'M58 12L58 56', k: 'line' }] },
  humanoid: { up: 'M48 64L48 30C47 27 45 25 45 21C45 11 51 6 58 6C65 6 71 11 71 21C71 25 69 27 68 30L68 64', deco: [{ s: 'M45.5 24Q58 31 70.5 24', k: 'line' }, { s: 'M58 7L58 12', k: 'line' }] },
  tapered: { up: 'M48 64L51 34C53 20 56 9 58 3C60 9 63 20 65 34L68 64', deco: [{ s: 'M53 28Q58 30.5 63 28', k: 'line' }, { s: 'M51.6 40Q58 43 64.4 40', k: 'line' }, { s: 'M50.4 52Q58 55 65.6 52', k: 'line' }] },
  equine: { up: 'M48 64L48 26L43 22C40 16 45 7 58 7C71 7 76 16 73 22L68 26L68 64', deco: [{ s: 'M43 22Q58 28 73 22', k: 'line' }, { s: 'M47.5 40L68.5 40L68.5 47L47.5 47Z', k: 'muz' }] },
};
const BULB = 'C68 70 76 74 76 83C76 92 71 98 66 100L50 100C45 98 40 92 40 83C40 74 48 70 48 64Z', STRAIGHT = 'L68 100L48 100Z';
const KNOT = { part: 'knot', hit: [32, 62, 52, 36], d: ['M48 64Q58 68.5 68 64C68 70 76 74 76 83C76 92 71 98 66 100L50 100C45 98 40 92 40 83C40 74 48 70 48 64Z'], deco: [{ s: 'M58 70L58 97', k: 'line' }] };
const SHEATH = 'M38 124L38 110C38 102 47 99 58 99C69 99 78 102 78 110L78 124Z', SHEATH_RIM = { s: 'M47 103Q58 107 69 103', k: 'line' };
const inset = (g) => {
  const S = SHAFTS[g.shaft] || SHAFTS.generic, slit = g.slitShaft;
  return [
    { part: 'penis', hit: [20, 2, 76, 96], d: [S.up + (g.knot ? BULB : STRAIGHT)], deco: S.deco },
    KNOT,
    // slit housing: the shaft comes out of the slit (in the sheath's place); the sheath, absent there, waits in the slit's own band
    slit ? { part: 'sheath', hit: [22, 172, 72, 26], d: ['M44 196L44 180C44 175 50 173 58 173C66 173 72 175 72 180L72 196Z'] }
      : { part: 'sheath', hit: [20, 99, 76, 25], d: [SHEATH], deco: [SHEATH_RIM] },
    { part: 'balls', hit: [6, 124, 104, 38], d: [E(44, 143, 15, 16), E(72, 143, 15, 16)], deco: [{ s: 'M58 132L58 156', k: 'line' }] },
    { part: 'clit', hit: [22, 162, 72, 10], d: [E(58, 167, 3.4)] },
    slit ? { part: 'slit', hit: [20, 99, 76, 25], d: ['M58 96C70 101 73 114 58 124C43 114 46 101 58 96Z'] }
      : { part: 'slit', hit: [22, 172, 72, 26], d: ['M58 166C66.5 172 67.5 186 58 196C48.5 186 49.5 172 58 166Z'], deco: [{ s: 'M58 172L58 191', k: 'line' }] },
    { part: 'taint', hit: [6, 198, 104, 12], d: [E(58, 204, 9, 4.5)], deco: [{ s: 'M58 199.5L58 208.5', k: 'line' }] },
    { part: 'anus', hit: [22, 210, 72, 24], d: [E(58, 222, 10, 9)], deco: [{ s: E(58, 222, 4, 3.5), k: 'muz' }, { s: 'M58 213.5L58 216.5', k: 'line' }, { s: 'M58 227.5L58 230.5', k: 'line' }, { s: 'M49.5 222L52.5 222', k: 'line' }, { s: 'M63.5 222L66.5 222', k: 'line' }] },
  ];
};
const GUIDE_FRONT = ['M8 2C30 10 86 10 108 2', 'M3 104C15 128 17 178 6 234', 'M113 104C101 128 99 178 110 234'];
const GUIDE_REAR = ['M50 2C34 4 8 14 5 40C3 60 14 76 34 80', 'M66 2C82 4 108 14 111 40C113 60 102 76 82 80', 'M3 132C15 156 17 196 8 234', 'M113 132C101 156 99 196 108 234'];

/** The parts in the genital inset; EXTRA: the ones that stay chips under the figure. */
export const GENITALS = ['penis', 'balls', 'sheath', 'slit', 'clit', 'taint', 'anus'];
export const EXTRA = ['body', 'other', 'tentacle'];
/** A secondary's owner part ('knot' -> 'penis'). */
export const INNER_OF = Object.fromEntries(Object.entries(INNER).map(([o, s]) => [s, o]));
/** The stored side of a paired part (the character's own; default L), and a target's key ('thighl', 'penis'). */
export const sideOf = (part, side) => (PAIRED.includes(part) ? side || 'l' : null);
export const keyOf = (part, side) => part + (sideOf(part, side) || '');
/** Every part / side the picker offers, in groups.js order (the filter and keyboard order). */
export const TARGETS = PICK_PARTS.flatMap((p) => (PAIRED.includes(p) ? ['l', 'r'].map((s) => ({ part: p, side: s })) : [{ part: p, side: null }]));

const SHAFT_DRAWN = ['humanoid', 'canine', 'tapered', 'equine'];
/** The figure an entity is drawn as: kind 'toy' (its shaft only), 'tentacle' (nothing drawn) or 'body' with the card's switches, and the
 *  genitals' drawing {shaft: SHAFTS key, knot: the bulb drawn on the shaft, slitShaft: the shaft comes out of a slit}. view: 'front' |
 *  'rear'. An unknown card: anthro, plantigrade legs, a tail, the generic shaft with a knot offered. */
export function figureOf(who, card, view = 'front') {
  const kind = entity(who)?.kind, v = view === 'rear' ? 'rear' : 'front';
  const gen = { shaft: SHAFT_DRAWN.includes(card?.shaft) ? card.shaft : 'generic', knot: anatomyOf(card, 'knot') !== 'absent',
    slitShaft: card?.housing === 'slit' && anatomyOf(card, 'penis') !== 'absent' };
  if (kind === 'tentacle') return { kind };
  if (kind === 'toy') return { kind, ...gen, slitShaft: false };
  const fam = FAMILIES[card?.family] || {}, furry = furryOn();
  return { kind: 'body', view: v, pose: valueOf(card, 'body') === 'feral' ? 'feral' : 'anthro', stance: valueOf(card, 'stance') || fam.stance || null,
    tail: furry && fam.tail !== false, wings: furry && fam.wings === true, hooves: furry && ['equine', 'hooved'].includes(card?.family), ...gen };
}

const zmap = (z, X, Y, hit) => ({ ...z, hit: hit(z.hit), d: z.d.map((s) => map(s, X, Y)), deco: z.deco?.map((x) => ({ ...x, s: map(x.s, X, Y) })), t: z.t && [X(z.t[0]), Y(z.t[1])] });
const mirror = (z) => zmap(z, (x) => BW - x, id, ([x, y, w, h]) => [BW - x - w, y, w, h]);
const upend = (z) => zmap(z, id, (y) => IH - y, ([x, y, w, h]) => [x, IH - y - h, w, h]);
const shaped = (z, hoof) => ({ ...z, d: (hoof && z.hoof) || z.d });
const owners = (zs) => [...zs.filter((z) => !INNER_OF[z.part]), ...zs.filter((z) => INNER_OF[z.part])];
const out = (zs, rear = false) => owners(zs).map((z) => ({ id: z.part + (z.side ? '@' + z.side : ''), part: z.part, side: INNER_OF[z.part] ? null : z.side || null, sec: !!INNER_OF[z.part],
  far: rear && FAR.has(z.part), hit: z.hit, d: z.d.map(draw), deco: (z.deco || []).map((x) => ({ d: draw(x.s), k: x.k })), t: z.t || null, exact: !!z.exact }));
const TOY_SCALE = 1.4;   // a Toy is only its shaft: the inset, larger, alone
const NONE = { body: [], inset: [], insetX: INSET_X, insetScale: 1, guides: { body: [], inset: [] }, wings: [], captions: [] };
/** The zones a figure draws: {body: [zone], inset: [zone] (drawn at insetX, scaled by insetScale), guides (silhouettes, never targets),
 *  wings, captions}. A zone: {id, part, side (a secondary: null, both of its copies are one target), sec, far (a front part seen from behind),
 *  hit [x, y, w, h] (what a click takes; exact: the shape itself takes it, hit is only its bounds), d [path], deco [{d, k}], t (where a
 *  side tag sits)}. Secondaries come after every owner: on top, so a click on one takes the secondary. */
export function figureZones(fig) {
  if (fig.kind === 'tentacle') return NONE;
  if (fig.kind === 'toy') return { ...NONE, inset: out(inset(fig).filter((z) => partsFor('y1').includes(z.part))), insetScale: TOY_SCALE, insetX: (VIEW[0] - IW * TOY_SCALE) / 2 };
  const furry = furryOn(), gen = inset(fig), lr = [{ side: 'r', text: 'their R' }, { side: 'l', text: 'their L' }];
  if (fig.view !== 'rear') {
    const body = FRONT.filter((z) => z.part !== 'tail' || (fig.tail && furry)).map((z) => (z.part === 'head' && !furry ? { ...z, hit: HEAD_BARE.hit, d: [HEAD_BARE.d], deco: [] } : z));
    return { ...NONE, body: out(body), inset: out(gen), guides: { body: [], inset: GUIDE_FRONT }, wings: fig.wings ? [ANTHRO.wing, flip(ANTHRO.wing)] : [],
      captions: lr.map((c, i) => ({ ...c, x: i ? BW - 40 : 40, y: ANTHRO.caption })) };
  }
  // seen from behind: their L on the viewer's left
  const P = fig.pose === 'feral' ? FERAL : ANTHRO, L = P.legs[fig.stance === 'digitigrade' ? 'digitigrade' : 'plantigrade'];
  const hoofed = (p) => fig.hooves && (fig.pose === 'feral' || p === 'foot' || p === 'toes');
  const pair = (p, z) => { const r = { part: p, side: 'r', ...shaped(z, hoofed(p)) }; return [r, { ...mirror(r), side: 'l' }]; };
  const head = furry ? HEAD : { ...HEAD, d: HEAD.d.filter((s) => !ANIMAL.has(s)) };
  const torso = { ...P.torso, d: [...P.torso.d, ...P.torso.rear.d], deco: P.torso.rear.deco };
  const tail = P.tail.rear ? { ...P.tail, d: P.tail.rear } : P.tail;
  const body = [...(fig.tail && furry ? [tail] : []), P.neck, NECK_BULGE, head, TONGUE, torso, P.bulge,
    ...['breast', 'nipple', 'shoulder', 'forearm', 'hand', 'fingers'].flatMap((p) => pair(p, P.limbs[p])),
    ...['thigh', 'calf', 'foot', 'toes'].flatMap((p) => pair(p, L[p]))];
  const sil = [...(P.barrel ? [P.barrel] : []), ...(L.silhouette ? [L.silhouette, flip(L.silhouette)] : [])], wings = fig.wings ? [P.wing, flip(P.wing)] : [];
  return { ...NONE, body: out(body.map(mirror), true), inset: out(gen.map(upend)), guides: { body: sil.map(flip), inset: GUIDE_REAR }, wings: wings.map(flip),
    captions: [...lr].reverse().map((c, i) => ({ ...c, x: i ? BW - 40 : 40, y: P.caption })) };
}

const PEG = ['penis', 'knot'];   // a pegging character's shaft: the linked Toy's
/** The painted names of the groups but `except` ('c1_thigh_l'; a carried secondary as 'c1_knot'). */
export const paintedOf = (groups, except = null) => new Set((groups || []).filter((g) => g !== except && !isUnassigned(g)).flatMap((g) => {
  const q = splitName(g.name), s = INNER[q.part];
  return q.who ? [groupName(q), ...(s && Array.isArray(g[s]?.rle) ? [`${q.who}_${s}`] : [])] : [];
}));
/** Why `part` cannot be picked for `group` ('' = it can): the card marks it (or its owner) absent, or the group carries a secondary and
 *  the part has none (groups.js mayBePart). painted(p): the entity has p painted (an implied absent yields to it). */
export function offReason(part, { card, painted = () => false, group = null } = {}) {
  if ([part, INNER_OF[part]].some((p) => p && ANATOMY.includes(p) && anatomyOf(card, p, painted(p)) === 'absent')) return 'card: none';
  if (group && !mayBePart(group, part)) return 'has a secondary';
  return '';
}
/** What the picker offers for `who`: [{part, side, key, who (pegging: the linked Toy for the shaft), name, off (a reason or ''), has}],
 *  TARGETS order. cardOf(w): an entity's card; painted: paintedOf's Set; group: the group being named. */
export function offersFor({ who, cardOf = () => ({}), painted = new Set(), group = null }) {
  const card = cardOf(who) || {}, toy = card.shaft === 'pegging' && card.toy ? card.toy : null, own = new Set(partsFor(who));
  const any = (w) => (p) => [...painted].some((n) => n === `${w}_${p}` || n.startsWith(`${w}_${p}_`));
  return TARGETS.filter((o) => own.has(o.part) && partShown(o.part)).map((o) => {
    const w = toy && PEG.includes(o.part) ? toy : who, name = groupName({ who: w, part: o.part, side: o.side });
    return { ...o, key: keyOf(o.part, o.side), who: w, name, off: offReason(o.part, { card: cardOf(w) || {}, painted: any(w), group }), has: painted.has(name) };
  });
}
/** An offer as the picker's filter reads it ('L hand', 'penis'). */
export const offerLabel = (o) => (o.side ? `${o.side.toUpperCase()} ${partWord(o.part)}` : partWord(o.part));
/** paw-fqqu: whose part the picker's filter f (trimmed, lower case) names when the owner gave no who: of the roster, the one who can have a
 *  part f hits (a card that says none, or a kind without the part, rules one out), else the one whose card says they have it, else `who`.
 *  cardOf, painted, group: as offersFor. */
export function whoForPart(f, { who, roster = [], cardOf = () => ({}), painted = new Set(), group = null }) {
  if (!f) return who;
  const hits = (w) => offersFor({ who: w, cardOf, painted, group }).filter((o) => !o.off && partHit(f, o.part, offerLabel(o)));
  const can = roster.filter((w) => hits(w).length);
  if (can.length === 1) return can[0];
  const has = can.filter((w) => hits(w).some((o) => anatomyOf(cardOf(o.who) || {}, o.part) === 'present'));
  return has.length === 1 ? has[0] : can.includes(who) || !can.length ? who : can[0];
}
const NOTE = { head: 'face and mouth', neck: 'clavicle to the chin line', torso: 'the whole trunk', shoulder: 'the upper arm', forearm: 'elbow to wrist',
  thigh: 'hip to knee', calf: 'knee down to the foot', foot: 'the part on the ground', breast: 'on the torso', knot: 'the bulb at the shaft base', clit: 'on the slit',
  taint: 'between genitals and anus', tongue: 'on the head', neckbulge: 'on the neck', stomachbulge: 'on the belly', fingers: 'on the hand',
  toes: 'on the foot', nipple: 'on the breast', body: 'the whole character, not pinned' };
/** A zone's tooltip: one fragment, at most 60 characters. who: the picker's entity (a pegging Toy's part names the Toy). */
export function zoneTip(o, who) {
  const word = `${o.who !== who ? whoName(o.who) + ' ' : ''}${partWord(o.part)}`;
  if (o.off) return `${o.side ? o.side.toUpperCase() + ' ' : ''}${word}: ${o.off}`;
  const head = o.side ? `${shortTag(o.name)}: their ${o.side === 'l' ? 'left' : 'right'} ${word}` : word;
  return `${head}${NOTE[o.part] ? ', ' + NOTE[o.part] : ''}${o.has ? ' (painted)' : ''}`;
}
/** A zone's accessible name ('Bottom L thigh'). */
export const zoneName = (o) => `${whoName(o.who)} ${o.side ? o.side.toUpperCase() + ' ' : ''}${partWord(o.part)}`;
