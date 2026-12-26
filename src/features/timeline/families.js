// families.js -- the one timeline's families (a row's color and menu group) and its named entries (base / mod / moment). Pure.
// A mark is {tag?, path?, label?, family?}: a NAMED id, a custom tag (`custom:<slug>`, with its own label + family), or an act path.
import { actFor, pathLabel, tagsOfPath } from './paths.js';
import { actKind, cap } from './acts.js';
import { FX_KINDS } from '../../lib/fx.js';
import { GROUPS, LOOK_KINDS } from '../../lib/fx-groups.js';

export const FAMILIES = {
  presenting: { label: 'Presenting', series: 'blue' },
  oral: { label: 'Oral', series: 'green' },
  manual: { label: 'Manual', series: 'sky' },
  rubbing: { label: 'Rubbing', series: 'lime' },
  vaginal: { label: 'Vaginal / slit', series: 'yellow' },
  anal: { label: 'Anal', series: 'anal' },
  knot: { label: 'Knot', series: 'pink' },
  toy: { label: 'Toy', series: 'violet' },
  moving: { label: 'Moving', series: 'gray' },
};
export const FAMILY_IDS = Object.keys(FAMILIES);
/** The base entries that read only as a base (Track's idle / positioning / held, behaviorOf): as a secondary they would be a bar that does nothing. */
const BASE_ONLY = new Set(['lookdown', 'lineup', 'idle']);
/** Does the named entry `tag` play as a secondary action? (The Secondary tree and Change action offer only these.) */
export const secondaryOk = (tag) => !BASE_ONLY.has(tag);
export const SPURT_SERIES = 'vermilion';

const N = (label, family, as, tags = [], more = {}) => ({ label, family, as, tags, ...more });
export const NAMED = {
  presenting: N('Presenting', 'presenting', 'base', ['exposed']),
  // owner Dec 18: the tip pressing / rubbing at the hole, not going in. Tracked like a penetration (its fusion rows: the penis /
  // hips against the hole); autorange keeps it shallow (lib/autorange.js LADDERS.tease). The rest of the family holds (behaviorOf)
  teasing: N('Teasing', 'presenting', 'base', ['penetration'], { words: 'tease, tip, rubbing the hole, poking, prodding' }),
  spreading: N('Spreading', 'presenting', 'base', ['exposed']),
  sniffing: N('Sniffing', 'presenting', 'base', ['exposed']),
  stroking: N('Stroking', 'manual', 'base', ['masturbation'], { words: 'stroke, jerk' }),
  lookdown: N('Look down', 'moving', 'base', [], { words: 'idle, resting' }),
  lineup: N('Line up', 'moving', 'base', [], { words: 'idle, positioning' }),
  idle: N('Idle', 'moving', 'base', [], { words: 'rest, still, pause, hold, talking, dialogue' }),
  // paw-txcdg: owns a Wriggle effect (owned-fx.js): a tongue or mouth working along the stroke (rimming, licking, blowjob)
  wiggle: N('Wriggle', 'oral', 'mod'),
  // paw-bdcy2: no longer offered (it has no behavior): an older project's mark keeps its label and color
  gettinghard: N('Getting hard', 'presenting', 'mod', [], { retired: true }),
  throbbing: N('Throbbing', 'presenting', 'mod'),
  // paw-dq7nt: a modifier now (a hole clenching: its mask job, lib/fx PULSED); an older project's Winking action stays an action
  winking: N('Winking', 'presenting', 'mod', ['exposed']),
  bumping: N('Bumping', 'knot', 'mod'),
  knotting: N('Knotting', 'knot', 'mod'),
  tied: N('Tied', 'knot', 'mod', [], { derived: true, retired: true }),   // derived from a Tie and an Untie: the two moments are the way to add it
  // owner 2026-12-14 (the chapters went): Orgasm = the cumming, his U spurts inside it (owns the orgasm effect: owned-fx.js);
  // Finish = after it, sitting / still in, no shaping. Both are signals to Autorange and Track (read.js hisShot / climaxSpans)
  orgasm: N('Orgasm', null, 'mod'),
  // owner Dec 18: one slow push in / pull out over its span, on any penetration (no family: the act under it says which);
  // each owns its effect (owned-fx.js), the tag is the effect's kind
  insertion: N('Push in', null, 'mod'),
  pullout: N('Pull out', null, 'mod'),
  finish: N('Finish', 'moving', 'mod'),
  tie: N('Tie', 'knot', 'moment'),
  untie: N('Untie', 'knot', 'moment'),
  spurt: N('Spurt', null, 'moment'),
  // one pulse each, the child of the Throbbing / Winking that covers it (lib/fx MOMENT_PARENTS)
  throb: N('Throb', 'presenting', 'moment'),
  wink: N('Wink', 'presenting', 'moment'),
};

/** The effect kind a modifier mark's tag owns, and back (the one tag that is not its kind: a Wriggle's was Wiggle, paw-txcdg). */
export const kindOfTag = (tag) => (tag === 'wiggle' ? 'wriggle' : tag);
export const tagOfKind = (kind) => (kind === 'wriggle' ? 'wiggle' : kind);
// paw-bmlb6.3: every other effect kind that covers a span is a modifier too, named by lib/fx.js FX_KINDS (a new kind needs nothing here).
// `script`: it changes the strokes and says nothing about the scene (read.js: a shot under a Smooth is not one he described). Not
// these: a point in time (a moment), a system kind (Patch, Join) and a Nudge, all made by an edit
for (const [k, K] of Object.entries(FX_KINDS)) if (!NAMED[tagOfKind(k)] && !K.point && !K.system && k !== 'nudge')
  NAMED[k] = N(K.label, null, 'mod', [], { ...(!K.event && { script: true }), ...(K.retired && { retired: true }) });
/** The modifiers a person places, by what they do: the Modifiers panel's groups, order and search words (lib/fx-groups.js). Finish shapes
 *  nothing, so it has no looks. A kind with no row there is offered under More. */
const MOD_TABLE = GROUPS.map((g) => [g.label, { ...Object.fromEntries(Object.entries(LOOK_KINDS).filter(([k, x]) => x.group === g.id && NAMED[tagOfKind(k)]?.as === 'mod').map(([k, x]) => [tagOfKind(k), x.words])), ...(g.id === 'cum' && { finish: 'after, sitting' }) }]);
const offeredMod = (tag) => NAMED[tag]?.as === 'mod' && !NAMED[tag].retired;
/** MOD_TABLE as it is offered: [[group, tags]]. */
export const MOD_GROUPS = [...MOD_TABLE.map(([g, l]) => [g, Object.keys(l).filter(offeredMod)]),
  ['More', Object.keys(NAMED).filter((tag) => offeredMod(tag) && !MOD_TABLE.some(([, l]) => tag in l))]].filter(([, l]) => l.length);
/** Every modifier a person places, in the menus' order: the tags. */
export const MOD_TAGS = MOD_GROUPS.flatMap(([, l]) => l);
/** tag -> its search words, comma separated. */
export const MOD_WORDS = Object.assign({}, ...MOD_TABLE.map(([, l]) => l));
/** Does effect kind `kind` live on the Actions row as a modifier mark? (Nudge, Patch and the points in time do not.) */
export const isModKind = (kind) => { const n = NAMED[tagOfKind(kind)]; return n?.as === 'mod' && !n.derived; };

/** What a custom tag tracks as, by its family. */
export const FAMILY_TAGS = { presenting: ['exposed'], oral: ['oral', 'licking'], manual: ['handjob'], rubbing: ['grinding'], vaginal: ['vaginal', 'penetration'], anal: ['anal', 'penetration'], knot: ['penetration'], toy: ['toy'], moving: [] };

const has = (list, v) => list.includes(v);
/** The family of an act path: first rule that matches on its act's parts, else its kind today. */
export function familyOfPath(path) {
  const a = actFor(path), [lrp, lgp] = a?.legs?.[0] ?? [];
  const rp = lrp ?? a?.rp ?? path?.rp, gp = lgp ?? a?.gp ?? path?.gp;
  if (has(['toy', 'tentacle', 'object'], gp) || rp === 'sleeve') return 'toy';
  if (has(['tongue', 'mouth'], gp) || has(['mouth', 'throat'], rp)) return 'oral';
  if (has(['grind', 'rub'], a?.action) || (gp === 'penis' && has(['breasts', 'thighs', 'butt'], rp))) return 'rubbing';
  if (has(['fingers', 'fist', 'hand', 'feet', 'tail'], gp)) return 'manual';
  if (rp === 'anus') return 'anal';
  if (has(['vagina', 'slit', 'sheath', 'urethra'], rp)) return 'vaginal';
  const k = actKind({ tags: tagsOfPath(path) });
  return k === 'penetration' ? 'vaginal' : k === 'oral' ? 'oral' : k === 'foreplay' ? 'manual' : 'presenting';
}

export const familyOf = (m) => (m?.path ? familyOfPath(m.path) : NAMED[m?.tag] ? NAMED[m.tag].family : m?.family ?? null);
export const markLabel = (m) => (m?.path ? pathLabel(m.path) : NAMED[m?.tag]?.label ?? cap(m?.label));
export const markTags = (m) => (m?.path ? tagsOfPath(m.path) : NAMED[m?.tag]?.tags ?? FAMILY_TAGS[m?.family] ?? []);
/** What Track plays over a base by default: 'idle' (rest), 'positioning' (the moving family: one slow move), 'held' (owner Dec 18:
 *  the presenting family's acts and his tags in it, Teasing aside: no tracked strokes, the modifiers over it still play; a run he
 *  picks there plays: lib/plays.js segmentsOf), else null (tracked). */
export const behaviorOf = (m) => (m?.tag === 'idle' ? 'idle' : NAMED[m?.tag]?.family === 'moving' && NAMED[m.tag].as === 'base' ? 'positioning'
  : !m?.path && m?.tag !== 'teasing' && familyOf(m) === 'presenting' && (NAMED[m.tag]?.as ?? 'base') === 'base' ? 'held' : null);
export const customTagId = (label) => 'custom:' + String(label).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');   // any script's letters: 'ケモ' too
export const familySeries = (f) => FAMILIES[f]?.series ?? SPURT_SERIES;
export const sameAction = (a, b) => a?.tag === b?.tag && JSON.stringify(a?.path ?? null) === JSON.stringify(b?.path ?? null);
