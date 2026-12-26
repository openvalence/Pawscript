// fx.js -- modifiers (paw-ef73.20): ONE object per event on the timeline, laid over the motion, live until Shift+A /
// Flatten. A modifier is { id, kind, t0, t1, params?, muted?, baked?, link?, label?, look?, env?, only?, drive?, z? } (doc.fx; the
// .pawproj `modifiers`). The last five are paw-bmlb6's, all optional; without them (and params.path) it plays as it always did.
//
// WHAT THE UI NEEDS OF THEM (pure; the readers clean untrusted values, so read through them, never e.env / e.only / e.drive raw):
//   amount   amountOf(e) -> 0..1 | null (the kind has none), withAmount(e, v) -> e': the one master strength (envPeak; with a drawn
//            curve the curve scaled so its highest key is v, its shape kept)
//   env      envOf(e) -> v(u), the amount at u (0..1 of the span), drawn or built from envFrom..envTo; envDots(e) -> [[u, v]] to draw and
//            drag (the stored keys, else the ones that play the same); withEnv(e, keys | null) -> e'; envIsFlat(e)
//   only     onlyOf(e) -> {dir?, every?, first?, size?, chance?, seed?} | null (every stroke); canOnly(kind | e) -> bool, canOnlyDir (in / out too);
//            withOnly(e, only | null) -> e'; chosenIn(e, cur) -> [[a, b]]: the picked stretches over the script under it (to light up)
//   drive    drivable(kind) -> [{key, label, unit, min, max, step, zero, main? (the kind's strength)}]; driveOf(e) -> {[key]: {src, lo, hi, seed?}}
//            (an old strengthFrom reads as its strength key's); withDrive(e, key, {src, lo?, hi?, seed?} | null) -> e'; sources:
//            PLAIN_SOURCES (thrust, size, speed, progress, random), 'part:<name>', 'mask:<part>', 'sam:<run>:<group>[:signal]' (sourceOf reads one). The value is
//            the set one x m, m between lo and hi: at each hit, pulse, shake, stroke or spurt; it scales the distance
//            from `zero` (0; Amplitude's size: 1). lo over hi turns it around. A number left as tracked (null) or at `zero` stays so
//   order    orderOf(fx, id) -> the modifiers over its span, in the order they play (itself and muted ones too); moveInOrder(fx, id, to)
//            -> fx with it at place `to` of that list (z written only where it is needed)
//   path     pathDots(e, cur) -> [[u, pos | null]] what a Push in / Pull out plays now (stored, else 2..6 dots off its motion), null for
//            other kinds (e as it acts, commands-fx.js trackedOf: it may follow a run); withPath(e, path | null) -> e' (its older push / popAt / from / to go: one thing); moveDot, addDot, removeDot on a path;
//            their lane handles: lib/fx-handles.js
//   Each with*() returns a new modifier with the key gone when it says nothing; timeline/fx-edit.js editFx writes it to the
//   linked ones too.
//
// The EVENT kinds (`event`: orgasm, knotting, throbbing) and the spurt are made only by the action line
// (timeline/owned-fx.js; Task 6.1: the Effects row holds the script edits) and are also what the scene-level consumers read
// (timeline/mods.js withMods: Autorange's bands, the sidecar's climax labels, Detect cumshots; a Push in / Pull out reads as its
// kind, 'insertion' / 'pullout'). The other kinds only modify strokes that exist (Reshape, the library's): the Effects row, in Refine. applyFx(base, fx, ctx) re-shapes the base inside each
// modifier's span from the base's OWN turning points, so the cadence stays the video's:
//   knotting  paw-afoe: ONE set of levels for every mode, the knot-stroke recipe's (lo full depth, knotIn the catch,
//             press the knot depth, knotOut the tie, popTo where a pop out lands, hi the top). A Knotting is knot cycles
//             (paw-x11iy, owner: "if it's one knot I am gonna use tie or untie, knotting is knotting"; no mode or 'cycles'):
//             the recipe (timing 'auto') fitted onto the base's real strokes (lib/edit/strokes.js strokeTurnsIn), one knot cycle per tracked
//             bottom-top-bottom, the recipe's rate where there are none. A Tie stores 'single' = ONE
//             knot in over the span: from the tracked level to the catch, a slower press to the knot depth, the pop to
//             full depth in one frame (longer where the ceiling needs it: popMs), a drift up to the tie, then held there or (pullOut) pulled out through popTo back
//             onto the trace; 'unknot' = the knot coming OUT: held at the tie, a slow pull to the catch (tugs: small
//             slips back in), the pop out onto popTo, a settle at `to` (an Untie stores 'unknot').
//             fitKnotIn() / fitKnotOut() read a Tie's / Untie's push / pull and pop timing off the tracked samples.
//   insertion / pullout  "Push in" / "Pull out" (owner Dec 18; were knotting mode 'none' since paw-ajvq): ONE slow push or
//             pull, no pop: from `from` (null = the level the trace is at when the span starts) eased onto `to` (Push in 0,
//             Pull out 100; null = the trace at the span end), arriving at popAt after `push` of the span, held there
//             (pushKeys). insertionScript() is the same push (or a Tie's knot-in) for an untracked scene (the bridges);
//             fitInsertion() reads the push timing. Over a run (`follow`, timeline/mods-tracked.js; his own push / popAt
//             unset) it plays the motion under it one way instead (pushFollow): its holds and stages, from..to.
//             paw-bmlb6: params.path = 2..8 dots [[u, pos | null (as tracked there)]], a monotone cubic through them, is the
//             whole move instead of all of that (pathDots, withPath)
//   orgasm    paw-nhxuq: the base's turn times kept, the trace squeezed into [lo, hi]: its bottom on lo, scaled down only
//             when its range is bigger than the band (never stretched: a still trace stays still), eased in and out over
//             half a stroke (edgeMsOf). Its markers (the spurts inside it) kick on that squeezed trace
//   shape     "Reshape": the path between every two base turns re-drawn from a stroke profile (ease at departure and
//             arrival, dwell at top / bottom, depth lo / hi; inFrac, set by hand only, moves the tops). fitProfile()
//             reads the profile off the tracked samples, so the fit is just a param preset.
//   spurt     a point (t1 === t0), the inner event of an orgasm (one per cumshot; paw-nhxuq, as the dataset's scripters
//             do it): from its frame `count` one-sided kicks ON the trace and back (amount, each decay x the one before,
//             `swing` ms each way), away from the trace's nearer end at the frame (owner, Dec 19: a spurt on a held top
//             kicks down from the top, it is never dragged to the bottom); the trace itself everywhere else
//   throbbing a heartbeat on the trace over the span: every `period` ms a fast dip of `amount` (attack), a slower return
//             (release), held until the next beat; one-sided (dir 'dip' = deeper, 'swell' = shallower), relative to the
//             trace like a spurt; `double` adds the lub-dub's second dip at +120 ms; seeded
//             jitter (its build / fade is the strength envelope). A single throb is a throbbing range one beat long (singleThrob)
//   winking   paw-dq7nt: throbbing's beat and pulses on a hole clenching (its mask job: the hole's clenches, PULSED)
// paw-xu4v, the kinds that ride on the trace (throbbing, winking):
//   base mix  `mix` (0..100 %): the trace under the span first pulled toward its center line (its mean over one stroke),
//             100 = the strokes as tracked, 0 = held at the center line; eased back to the trace at the span's edges
//             (baseMix). The beats are offsets ADDED onto that trace, sampled at the union of its points and the
//             offset's keys, so no stroke is dropped
// Linked modifiers (`link`: a group id, same kind) share their params (fx-edit setFxParams writes them to every member);
// spans stay their own. applyFx does not care: each member carries its own copy.
// paw-r9nh, every span kind:
//   edges     the kinds that REPLACE the trace (knotting, Reshape) ease in from the trace and back onto it over
//             the base's half-stroke at each edge (150..800 ms, longer when the cap needs it, at most a third of the
//             span): continuous in position, the trace's own speed at the edge (blendFx). The kinds that ride on the
//             trace (orgasm: its own half-stroke ease; throbbing, a spurt: offsets from the trace) were continuous already.
//   strength  paw-ajvq: the ONE envelope per modifier (ENV params: envFrom -> envPeak over envIn of the span, envPeak ->
//             envTo over envOut) and `follow` (0..1: the strength follows the base's stroke travel there, so it breathes
//             with the motion): out = trace + strength x (modifier - trace). Flat (the default) = the modifier as before.
//             No kind has a build / fade of its own (an older rampIn / rampOut is read as envIn / envOut, fxParams)
//   timing    with ctx.grid (the player's clock) a knot's pop and each throb dip land on a frame start.
//   follows   paw-5q927: a kind that names its strength param (`strength`: Bumping / Flick / Slap the rebound, Throbbing /
//             Winking the dip, Wriggle the slip, Tremolo the shake) may scale it by what the scene does there
//             (p.strengthFrom: Thrust, a tracked part's motion, a mask; lib/fx-follow.js): ctx.strengthAt(t) for its apply.
//             No strengthFrom (Flat): ctx as it was, so it plays byte-identically
// Composition order (stable): live modifiers by t0 (ties: list order), each on the result of the ones before it.
// paw-xu4v: ONE limiter runs last (limitSpans) with ctx.maxSpeed, ctx.minGapMs (lib/finish.js fxCtxOf passes the realistic
// ceiling, CEILING: never a device's): times stay, amplitude gives way. No kind does its own speed math.
// Outside every span the base comes back byte-identical (the same action objects). Pure and deterministic.
// pos 0 = deepest, 100 = out.

import { lowerBound, posAt } from './core/script.js';
import { MORE_KINDS } from './fx-kinds.js';
import { followOf, drivesOf, sourceOf, paramsAt, overTurns } from './fx-follow.js';
import { monotone, envKeys, onlyKeys, pathKeys, pickStrokes, keepStrokes, strokesPicked, dotsOf, pathPiece, JOIN_MS } from './fx-keys.js';
export { monotone, ENV_MAX, PATH_MAX, PATH_GAP, ONLY_EVERY, moveDot, addDot, removeDot } from './fx-keys.js';
export { PLAIN_SOURCES, sourceOf } from './fx-follow.js';
import { strokeTurnsIn } from './edit/strokes.js';
import { rdp } from './edit/density.js';
import { JOIN, joinFx } from './join.js';
import { patchFx } from './hand.js';
import { frameStartOf, frameLen, frameTime, frameAt } from './lane.js';
import { applyPlan } from './gen/plan.js';
import { resolveSegment, recipeSchema, KINDS } from './gen/recipes.js';
import { DEFAULTS, clamp, hashSeed, mulberry32, median, joinPlan, limitSpeed } from './gen/util.js';

const N = (key, label, dflt, min, max, step, unit, extra) => ({ key, label, type: 'number', default: dflt, min, max, step, ...(unit ? { unit } : {}), ...extra });
const ASIS = { optional: true };   // null = as tracked
/** paw-xu4v: the base mix (dry / wet) of the kinds that ride on the trace; defaults per kind (see BASE_MIX). */
const MIX = (dflt) => N('mix', 'Strokes kept under it', dflt, 0, 100, 1, '%');
export const BASE_MIX = Object.freeze({ throbbing: 0, winking: 0 });
/** paw-059jm: what a NEW Throbbing modifier plays (timeline/mods.js makeMod): 'mask' (a pulse per twitch the penis mask shows)
 *  or 'even'. One saved without `beat` (made before the mask) plays the even beat it was tuned on. */
export const THROB_BEAT = 'mask';
/** paw-dq7nt: what a NEW Winking plays. 'even': on the synthetic clips steady clench rhythms on 2s / 3s score F1 0.53-0.72
 *  at +-1 frame (0.98-1.00 at +-1 drawing), under the 0.8 the owner was promised for the mask to be the default; and a smooth
 *  body wobble at stroke rate reads as a clench per stroke. Pulses from the hole mask runs it. */
export const WINK_BEAT = 'even';
/** paw-dq7nt: the kinds that pulse on a mask's events, as Throbbing does: throbbing (the penis's twitches), winking (a hole's
 *  clenches: the anus or a vulva). Same params, the same pulses (throbPulses), his edits alike; timeline/throb-mask.js runs
 *  their jobs. */
export const PULSED = new Set(['throbbing', 'winking']);
/** A pulsed kind's schema: the even beat (period ...) and `beat` (mask | even); d = its defaults. */
const pulsedSchema = (kind, d) => [
  N('period', 'Beat every', d.period, 250, 2000, 1, 'ms'), N('amount', 'Each beat dips by', 10, 0, 40, 1, 'pos'),
  N('attack', 'The dip takes', d.attack, 10, 500, 1, 'ms'), N('release', 'The return takes', d.release, 20, 1500, 1, 'ms'),
  N('double', 'Second beat, share of the first', 0, 0, 1, 0.05, 'x'),
  N('jitter', 'Beat varies by up to', 0, 0, 0.2, 0.01, 'x'),
  { key: 'dir', label: 'Direction', type: 'choice', default: 'dip', choices: ['dip', 'swell'] }, MIX(BASE_MIX[kind]),
  // paw-059jm: 'mask' = a pulse on every event the mask shows (e.mask, timeline/throb-mask.js), 'even' = the beat above
  { key: 'beat', label: 'Pulses', type: 'choice', default: 'even', choices: ['mask', 'even'] },
];
// a spurt (paw-nhxuq): kicks on the trace (spurtKeys); `vel` scales them (a marker's own, Detect cumshots: its score).
// Defaults from the dataset's 20 orgasms: kicks 20-50, each 0.6-0.85 of the one before, 50-125 ms half-swings
const SPURT = [
  N('amount', 'First kick', 25, 0, 100, 1, 'pos'), N('swing', 'Each kick up or down takes', 60, 20, 500, 1, 'ms'),
  { key: 'count', label: 'Kicks', type: 'int', default: 4, min: 1, max: 12, step: 1 },
  N('decay', 'Each kick of the one before', 0.8, 0.1, 1, 0.01, 'x'), N('vel', 'Size of its kicks', 1, 0, 2, 0.05, 'x'),
];
/** paw-d1g7: the spurt params an orgasm holds for its markers (the spurts inside its span): one shape per orgasm. */
export const MARKER_KEYS = Object.freeze(['amount', 'swing', 'count', 'decay']);
/** One pulse's shape (a throb's, a wink's): what its Throbbing / Winking holds for the moments under it. */
export const PULSE_KEYS = Object.freeze(['amount', 'attack', 'release', 'double', 'dir']);
/** Moments parented to the modifier that covers their frame (owner, Dec 18): moment kind -> {parent kind, the shape keys the
 *  parent holds}. A moment under no such modifier has its own shape. A spurt kicks with its Orgasm's shape; a throb / wink is one
 *  pulse, and a Throbbing / Winking with moments plays those pulses only (no beat, no mask pulses: his marks win). */
export const MOMENT_PARENTS = Object.freeze({ spurt: { parent: 'orgasm', keys: MARKER_KEYS }, throb: { parent: 'throbbing', keys: PULSE_KEYS }, wink: { parent: 'winking', keys: PULSE_KEYS } });
const THROB_D = { period: 667, attack: 40, release: 290 }, WINK_D = { period: 1000, attack: 80, release: 300 };
const pulseSchema = (kind, d) => pulsedSchema(kind, d).filter((s) => PULSE_KEYS.includes(s.key));
/** Spurt presets (the Inspector, a spurt or its Orgasm): MARKER_KEYS only, set on the parent Orgasm (all its spurts) or on a
 *  spurt under none. From the owner's reference orgasms (lib/gen/README.md, "Climax, orgasm, afterglow"): Burst = ref A #2's
 *  bursts 0-20-0-15-0-10-0-5-0 at 50 ms halves; One kick = ref A #1's 0-20-0; Pulsing = ref B's 10-50 at 83 ms halves (six
 *  kicks, decay 0.9 ours); Slow throb = refs C / D / E, 0-10..25 once every 0.75-1.1 s; Dribble = A #1's later small kicks,
 *  two of them (ours). */
export const SPURT_PRESETS = Object.freeze([
  { id: 'burst', label: 'Burst', tip: 'Four kicks, each smaller', params: { amount: 20, swing: 50, count: 4, decay: 0.75 } },
  { id: 'one', label: 'One kick', tip: 'One short sharp kick', params: { amount: 20, swing: 50, count: 1, decay: 0.8 } },
  { id: 'pulsing', label: 'Pulsing', tip: 'Six big kicks that hardly fade', params: { amount: 40, swing: 85, count: 6, decay: 0.9 } },
  { id: 'throb', label: 'Slow throb', tip: 'One slow deep kick', params: { amount: 15, swing: 380, count: 1, decay: 0.8 } },
  { id: 'dribble', label: 'Dribble', tip: 'Two weak kicks', params: { amount: 10, swing: 50, count: 2, decay: 0.6 } },
].map(Object.freeze));
/** paw-nhxuq: the keys an older orgasm / spurt stored that mean nothing now (the tremor, the ringing about the trace). */
const OLD_SPURT = ['tremor', 'rise', 'fall', 'hold', 'mix', 'depth'];
// paw-d1g7, the orgasm container: a depth band (hi = lo: a deep hold), the markers' spurt shape
const ORGASM = [N('lo', 'Deep end', 0, 0, 100, 1, 'pos'), N('hi', 'Depth ceiling', 40, 0, 100, 1, 'pos')];
const KNOT_RECIPE = 'knot-pop-stroke';
const KNOT_MODES = ['cycles', 'single', 'unknot'];
// the knot recipe's own keys the knotting reads (the plan's timing, fade and jitter keys stay at the recipe's defaults)
const KNOT_KEEP = new Set(['lo', 'hi', 'knotOut', 'popTo', 'knotIn', 'press', 'fPull', 'fPopOut', 'fTop', 'fDown', 'fPress', 'fPopIn', 'popScale', 'variation']);
// knotting modes 'single' and 'unknot': timing as shares of the span; the levels are the recipe's (KNOT_RECIPE). Defaults:
// the owner's reference knot cycle (paw-afoe, 10 cycles of mean 1129 ms): push 550 ms = 0.49 of it (the press 188 ms =
// 0.17), the pop at its end, the drift to the tie 308 ms = 0.27, the pull-out 229 ms = 0.20
const KNOT_IN = [
  { key: 'mode', label: 'Knot mode', type: 'choice', default: null, choices: KNOT_MODES, optional: true },
  N('from', 'Starts from', null, 0, 100, 1, 'pos', ASIS),
  N('push', 'Push takes', 0.49, 0.05, 1, 0.01, 'span'), N('pressTakes', 'Press takes', 0.17, 0, 1, 0.01, 'span'),
  N('popAt', 'The knot pops at', 0.49, 0.05, 1, 0.01, 'span'), N('settle', 'Settles over', 0.27, 0, 0.5, 0.01, 'span'),
  N('pullOut', 'Pull-out takes (0: held at the tie)', 0.2, 0, 0.5, 0.01, 'span'),
  // mode 'unknot' (also popAt, settle; the tie = knotOut, it gives at the catch = knotIn, the pop lands on popTo)
  N('pull', 'Pull takes', 0.35, 0.05, 1, 0.01, 'span'),
  { key: 'tugs', label: 'Tugs before it gives', type: 'int', default: 2, min: 0, max: 6, step: 1 },
  N('tugAmp', 'Each tug slips back in by', 4, 0, 30, 1, 'pos'),
  N('to', 'Ends at (pulled out)', 100, 0, 100, 1, 'pos', ASIS),
];
export const KNOT_IN_KEYS = new Set(KNOT_IN.map((s) => s.key));
// paw-r0vv9, Bumping (bumpFx). Defaults read as a bump on a 1-2 strokes/s thrust of ~80 travel: 8 pos short (a tenth of the
// stroke), 1.6x the stroke's average speed into it (about twice a tracked ease's speed there), a 6 pos rebound and two smaller
// (x 0.55 each) 40 ms each way (a 12 Hz jiggle, 150 pos/s): at 450 pos/s all three fit at 1/s, two at 1.5/s, one at 2/s
const BUMP = [
  N('short', 'Stops short of the bottom by', 8, 0, 40, 1, 'pos'),
  N('hit', 'Arrives at (x the stroke speed)', 1.6, 1, 2, 0.05, 'x'),
  N('bounce', 'Rebound', 6, 0, 30, 1, 'pos'),
  { key: 'count', label: 'Bounces (as many as fit)', type: 'int', default: 3, min: 1, max: 6, step: 1 },
  N('decay', 'Each bounce of the one before', 0.55, 0.1, 1, 0.01, 'x'),
  N('spacing', 'Bounce up or down takes', 40, 20, 200, 1, 'ms'),
];
/** paw-5q927: the param a bump kind's strength follows (lib/fx-follow.js), read at each hit (the deep turns; Flick's: the tops). */
const BUMP_STRENGTH = Object.freeze({ key: 'bounce', hit: 'bottom' });
/** paw-txcdg: Bumping's schema with other defaults (Flick, Slap: the library's, not events). */
const bumpSchema = (d) => BUMP.map((s) => (s.key in d ? { ...s, default: d[s.key] } : s));
/** Push in / Pull out (pushKeys): one slow move, no pop, over any penetration. A Push in ends deep (0), a Pull out out (100);
 *  the move fills the span (experiments/knotin). */
const PUSH = (to, verb) => [
  N('from', 'Starts from', null, 0, 100, 1, 'pos', ASIS),
  N('push', `${verb} takes`, 0.85, 0.05, 1, 0.01, 'span'), N('popAt', 'Arrives at', 0.9, 0.05, 1, 0.01, 'span'),
  N('to', 'Ends at', to, 0, 100, 1, 'pos', ASIS),
];
/** A Push in / Pull out (one slow move). */
export const isPushFx = (e) => e?.kind === 'insertion' || e?.kind === 'pullout';
/** The scene-level tag a modifier reads as (timeline/mods.js withMods): its kind (a Push in 'insertion', a Pull out 'pullout'). */
export const tagIdOf = (e) => e.kind;

/** The strength envelope every span kind has (paw-r9nh): levels 0..1 (1 = the modifier in full), shares of the span. */
export const ENV = [
  N('envFrom', 'Strength at the start', 0, 0, 1, 0.01, 'x'), N('envIn', 'Builds over', 0, 0, 1, 0.01, 'span'),
  N('envPeak', 'Strength', 1, 0, 1, 0.01, 'x'),
  N('envOut', 'Fades over', 0, 0, 1, 0.01, 'span'), N('envTo', 'Strength at the end', 0, 0, 1, 0.01, 'x'),
  N('follow', 'Weaker on small strokes', 0, 0, 1, 0.01, 'x'),
];
const ENV_KEYS = new Set(ENV.map((s) => s.key));
/** The envelope's starting shapes (FxEditor's presets). */
export const ENV_PRESETS = {
  flat: { envFrom: 0, envIn: 0, envPeak: 1, envOut: 0, envTo: 0 },
  build: { envFrom: 0, envIn: 0.8, envPeak: 1, envOut: 0, envTo: 0 },
  fade: { envFrom: 0, envIn: 0, envPeak: 1, envOut: 0.8, envTo: 0 },
  swell: { envFrom: 0, envIn: 0.5, envPeak: 1, envOut: 0.5, envTo: 0 },
};
/** Strength at u (0..1 of the span): envFrom -> envPeak over envIn, envPeak, envPeak -> envTo over envOut (eased; the
 *  shares scaled down when they add up past the span). */
export function strength(u, p) {
  const a = clamp(p.envIn ?? 0, 0, 1), b = clamp(p.envOut ?? 0, 0, 1), k = a + b > 1 ? 1 / (a + b) : 1, i = a * k, o = b * k, pk = p.envPeak ?? 1;
  if (i > 0 && u < i) return (p.envFrom ?? 0) + (pk - (p.envFrom ?? 0)) * smooth(u / i);
  if (o > 0 && u > 1 - o) return pk + ((p.envTo ?? 0) - pk) * smooth((u - (1 - o)) / o);
  return pk;
}
/** The modifier acts in full everywhere in its span (no envelope, no follow), by its params alone (envIsFlat: its curve too). */
export const envFlat = (p) => !(p.envIn > 0) && !(p.envOut > 0) && (p.envPeak ?? 1) === 1 && !(p.follow > 0);

// paw-bmlb6.1: the numbers of a kind that may follow something, {param: its short name}: those read again at each hit, pulse, stroke or
// spurt. (The edit library's and the textures' are on their entries in lib/fx-kinds.js.)
const BUMP_DRIVE = { bounce: 'Rebound', count: 'Bounces', spacing: 'Bounce time', decay: 'Next bounce' }, STOP_DRIVE = { short: 'Stop short', hit: 'Arrival speed' };
const PULSE_DRIVE = { amount: 'Dip', period: 'Beat', attack: 'Dip time', release: 'Return time', double: 'Second beat' };

/** kind -> { label, color, schema, event?, point?, tip }. event = marked in any tab (prep for tracking, and what the scene
 *  consumers read); the rest only modify strokes that exist (Refine). Order = menu order. knotting is its plan recipe's
 *  schema (timing forced auto). Params with `optional` may be null: "as tracked". Every span kind ends with ENV. */
export const FX_KINDS = {
  orgasm: { label: 'Orgasm', color: KINDS.orgasm.color, event: true, flows: true, schema: [...ORGASM, ...SPURT.filter((s) => MARKER_KEYS.includes(s.key))], drive: { amount: 'First kick', count: 'Kicks', swing: 'Kick time', hi: 'Ceiling' },
    tip: 'The climax, shaping the strokes around its spurts' },
  knotting: { label: 'Knotting', color: KINDS.knotting.color, event: true, get schema() { return [...recipeSchema(KNOT_RECIPE).filter((p) => KNOT_KEEP.has(p.key)), ...KNOT_IN]; },
    drive: { hi: 'Out', popTo: 'Pop out', press: 'Knot depth' }, tip: 'A knot cycle on every stroke' },
  insertion: { label: 'Push in', color: '#e07aa8', event: true, schema: PUSH(0, 'Push'), tip: 'One slow push all the way in' },
  pullout: { label: 'Pull out', color: '#b48ad9', event: true, schema: PUSH(100, 'Pull'), tip: 'One slow pull all the way out' },
  // paw-r0vv9: before the tie, the knot hits the hole on every thrust (bumpFx)
  bumping: { label: 'Bumping', color: KINDS.knotting.color, event: true, schema: BUMP, strength: BUMP_STRENGTH, drive: { ...BUMP_DRIVE, ...STOP_DRIVE }, apply: (cur, t0, t1, p, ctx) => bumpFx(cur, t0, t1, p, ctx), tip: 'The knot hits the hole on each thrust' },
  // paw-txcdg: Bumping off the top (bumpFx side 'top'): a tongue's flick as it arrives out (the owner's licking: 20 then
  // 10, ~55 ms each way), and one rebound on each deep turn (his penetration: hips meeting, 10 -> 30 -> 0 in ~60 ms)
  flick: { label: 'Flick', group: 'rhythm', color: '#ffb35c', strength: { ...BUMP_STRENGTH, hit: 'top' }, drive: BUMP_DRIVE, schema: bumpSchema({ short: 0, hit: 1, bounce: 20, count: 2, decay: 0.5, spacing: 55 }).map((s) => (s.key === 'short' ? { ...s, label: 'Stops short of the top by' } : s)),
    apply: (cur, t0, t1, p, ctx) => bumpFx(cur, t0, t1, { ...p, side: 'top' }, ctx), tip: 'A quick rebound as each stroke arrives out' },
  slap: { label: 'Slap', group: 'rhythm', color: '#d97a3a', strength: BUMP_STRENGTH, drive: { ...BUMP_DRIVE, short: 'Stop short' }, schema: bumpSchema({ short: 10, bounce: 20, count: 1, spacing: 60 }).filter((s) => s.key !== 'hit'),   // its arrival is one straight line
    apply: (cur, t0, t1, p, ctx) => bumpFx(cur, t0, t1, { ...p, home: true }, ctx), tip: 'One rebound on each deep turn, hips meeting' },
  // a heartbeat over the span (the owner's reference: 100 -> 90 in ~42 ms, back in ~290 ms, every 667 ms = 90 bpm)
  throbbing: { label: 'Throbbing', color: '#e0607e', event: true, strength: { key: 'amount' }, drive: PULSE_DRIVE, schema: pulsedSchema('throbbing', THROB_D), tip: 'A heartbeat laid on the strokes' },
  // paw-dq7nt: a hole clenching and letting go (a quicker close, a slower open), about once a second until the mask has its clenches;
  // the climax color its old action tag had, so it is not Throbbing's
  winking: { label: 'Winking', color: KINDS.climax.color, event: true, strength: { key: 'amount' }, drive: PULSE_DRIVE, schema: pulsedSchema('winking', WINK_D), tip: 'A hole clenching on the strokes' },
  // a point (t1 === t0): one cumshot, timed to the frame; several in a row are the burst train
  spurt: { label: 'Spurt', color: '#ff7ac8', point: true, schema: SPURT, tip: 'One cumshot on its frame' },
  // one pulse on its frame (MOMENT_PARENTS): under a Throbbing / Winking it is one of its pulses, in its shape
  throb: { label: 'Throb', color: '#e0607e', point: true, schema: pulseSchema('throbbing', THROB_D), tip: 'One pulse on its frame' },
  wink: { label: 'Wink', color: KINDS.climax.color, point: true, schema: pulseSchema('winking', WINK_D), tip: 'One clench on its frame' },
  shape: { label: 'Reshape', color: '#5fb3a8', moves: true, flows: true, drive: { lo: 'Deep end', hi: 'Out end', dwellTop: 'Rest out', dwellBottom: 'Rest deep', accelIn: 'Leaving a turn', accelOut: 'Arriving at a turn', inFrac: 'Time going in' }, schema: [
    N('inFrac', 'Share of each stroke spent going in', null, 0.1, 0.9, 0.01, '', ASIS),
    N('accelIn', 'Slow start after a turn', 0, -1, 1, 0.01),
    N('accelOut', 'Slow arrival at a turn', 0, -1, 1, 0.01),
    N('dwellTop', 'Rest at the top', 0, 0, 0.6, 0.01, 'half'),
    N('dwellBottom', 'Rest at the bottom', 0, 0, 0.6, 0.01, 'half'),
    N('lo', 'Deep end', null, 0, 100, 1, 'pos', ASIS), N('hi', 'Out end', null, 0, 100, 1, 'pos', ASIS),
    // the band at the span's end (null = lo / hi): the depth band slides linearly over the span (Autorange's build-up, ease to rest)
    N('loEnd', 'Deep end at the span end', null, 0, 100, 1, 'pos', ASIS), N('hiEnd', 'Out end at the span end', null, 0, 100, 1, 'pos', ASIS),
  ], tip: 'Pace, rests and depth between the turns' },
  // paw-1292: the overhaul's kinds (lib/fx-kinds.js: the edit library's operations run live, tremolo, nudge)
  ...MORE_KINDS,
  // paw-1292.9: the Join on every cut (lib/join.js joinsOf makes them; never stored in doc.fx, never in a menu)
  // paw-1292.4: an edit inside a live piece, kept as a modifier (lib/hand.js handEdit); made by edits, not from the library
  // its own (t0, t1), not clipped to the base: an anchor off the points (a piece deleted before it) still sets the first point inside
  patch: { label: 'Patch', color: '#ff5cb3', group: 'hand', system: true, noEnv: true, schema: [], apply: (cur, t0, t1, p, ctx, e) => patchFx(cur, e.t0, e.t1, p), tip: 'Points edited by hand; the shot stays live' },
  // atCut: it acts around e.at (the cut), not over [t0, t1]: both fades at 0 still tidy the cut (paw-7p1h)
  join: { label: 'Join', color: '#ECEFF4', group: 'structure', system: true, noEnv: true, atCut: true, get schema() { return JOIN; },
    apply: (cur, t0, t1, p, ctx, e) => joinFx(cur, e.at ?? Math.round((t0 + t1) / 2), p, e.a0, e.b1), tip: 'How the stroke crosses a cut' },
};
/** The kinds a user places (the system ones, the Join on every cut, are made by the app). */
export const FX_KIND_IDS = Object.keys(FX_KINDS).filter((k) => !FX_KINDS[k].system);
export const fxSchema = (kind) => (!FX_KINDS[kind] ? [] : FX_KINDS[kind].point || FX_KINDS[kind].noEnv ? FX_KINDS[kind].schema : [...FX_KINDS[kind].schema, ...ENV]);
/** The event kinds, in menu order. */
export const EVENT_KINDS = FX_KIND_IDS.filter((k) => FX_KINDS[k].event);

/** An effect's params: schema defaults, its own values, numbers held to the schema (stored params are untrusted). */
export function fxParams(e) {
  const p = {};
  for (const s of fxSchema(e.kind)) p[s.key] = s.default;
  for (const [k, v] of Object.entries(e.params || {})) if (v !== undefined) p[k] = v;
  // paw-ajvq: one envelope per modifier: an older orgasm's / throbbing's own build / fade (rampIn / rampOut) is the
  // strength's build / fade unless that is set; edgeMs is gone (the edges ease over the base mix's half-stroke)
  if (e.params?.rampIn > 0 && e.params.envIn == null) p.envIn = e.params.rampIn;
  if (e.params?.rampOut > 0 && e.params.envOut == null) p.envOut = e.params.rampOut;
  delete p.rampIn; delete p.rampOut; delete p.edgeMs;
  // paw-nhxuq: an older orgasm / spurt's tremor and ringing keys are dropped; its `count` counted half-swings then
  if (e.kind === 'orgasm' || e.kind === 'spurt') { if (OLD_SPURT.some((k) => e.params?.[k] != null) && e.params?.swing == null) delete p.count; for (const k of OLD_SPURT) delete p[k]; }
  if (e.kind === 'knotting' && !KNOT_MODES.includes(p.mode)) p.mode = null;   // null = knot cycles (knotMode)
  if (PULSED.has(e.kind) && p.dir !== 'swell') p.dir = 'dip';
  if (PULSED.has(e.kind) && p.beat !== 'mask') p.beat = 'even';   // paw-059jm: an old one (no beat) stays on its even beat
  for (const s of fxSchema(e.kind)) {
    if (s.type !== 'number' && s.type !== 'int') continue;
    const v = p[s.key];
    if (v == null && s.optional) p[s.key] = null;
    else p[s.key] = typeof v === 'number' && Number.isFinite(v) ? clamp(v, s.min ?? -Infinity, s.max ?? Infinity) : s.default;
  }
  return p;
}

// ---- paw-bmlb6.1: amount, curve, which strokes, driven by (the list at the top) ----
const defOf = (kind) => FX_KINDS[kind] ?? null;
const hasEnv = (kind) => !!defOf(kind) && !defOf(kind).point && !defOf(kind).noEnv;
/** e with the keys of q over it; one that is null goes. */
const withKeys = (e, q) => { const out = { ...e, ...q }; for (const k of Object.keys(q)) if (out[k] == null) delete out[k]; return out; };
/** The amount over the span: v(u). A drawn curve (e.env) wins over envFrom..envTo; a kind without one: 1 everywhere. */
export function envOf(e, p = fxParams(e)) {
  if (!hasEnv(e.kind)) return () => 1;
  const K = envKeys(e.env);
  return K ? monotone(K.map((k) => k[0]), K.map((k) => k[1])) : (u) => strength(u, p);
}
/** Does e act in full everywhere in its span? */
export function envIsFlat(e, p = fxParams(e)) {
  const K = hasEnv(e.kind) ? envKeys(e.env) : null;
  return K ? K.every((k) => k[1] === 1) && !(p.follow > 0) : envFlat(p);
}
/** The curve's keys to draw and drag: the stored ones, else keys on what envFrom..envTo plays (its corners, one halfway up each ease). */
export function envDots(e, p = fxParams(e)) {
  const K = envKeys(e.env);
  if (K || !hasEnv(e.kind)) return K;
  const a = clamp(p.envIn ?? 0, 0, 1), b = clamp(p.envOut ?? 0, 0, 1), k = a + b > 1 ? 1 / (a + b) : 1, i = a * k, o = 1 - b * k;
  const us = [0, ...(i > 0 ? [i * 0.25, i * 0.5, i * 0.75, i] : []), ...(o < 1 ? [o, o + (1 - o) * 0.25, o + (1 - o) * 0.5, o + (1 - o) * 0.75] : []), 1];
  return envKeys(us.map((u) => [u, Math.round(strength(u, p) * 1e3) / 1e3]));
}
/** e with the drawn curve `keys` (null: back to envFrom..envTo). */
export const withEnv = (e, keys) => withKeys(e, { env: envKeys(keys) });
/** withEnv as his hand draws it: the older envFrom..envTo it replaces go with it, so taking the curve away (null) plays the amount flat. */
export function drawEnv(e, keys) {
  const { envFrom: _f, envIn: _i, envPeak, envOut: _o, envTo: _t, rampIn: _a, rampOut: _b, ...params } = e.params || {};   // eslint-disable-line no-unused-vars
  return withEnv({ ...e, params: keys || envPeak == null ? params : { ...params, envPeak } }, keys);
}
/** The master amount 0..1: the curve's highest key, else envPeak; null: the kind has none (a moment, a Nudge, a join). */
export function amountOf(e, p = fxParams(e)) {
  if (!hasEnv(e.kind)) return null;
  const K = envKeys(e.env);
  return K ? Math.max(...K.map((k) => k[1])) : p.envPeak;
}
/** e at amount v (0..1). A drawn curve is scaled (never under 0.01 at its top, so its shape stays in it). */
export function withAmount(e, v) {
  const K = envKeys(e.env), top = K ? Math.max(...K.map((k) => k[1])) : 0, r3 = (x) => Math.round(x * 1e3) / 1e3;
  v = clamp(v, 0, 1);
  if (!K) return { ...e, params: { ...e.params, envPeak: r3(v) } };
  return { ...e, env: K.map(([u, x]) => [u, top > 0 ? r3((x / top) * Math.max(0.01, v)) : r3(v)]) };
}

// Kinds that are not made of strokes: one move, a hold, a shift in time, a hand edit, a cut (and a knot that is one knot)
const NOT_STROKES = new Set(['insertion', 'pullout', 'orgasm', 'grind', 'timeShift', 'nudge', 'patch', 'join']);
/** Can a kind (or a modifier: a Tie / Untie is a Knotting that can't) play on some strokes only? */
export function canOnly(k) {
  const kind = typeof k === 'string' ? k : k?.kind;
  return !!defOf(kind) && !defOf(kind).point && !NOT_STROKES.has(kind) && !(kind === 'knotting' && typeof k !== 'string' && knotMode(k.params) !== 'cycles');
}
/** Which strokes e plays on, cleaned; null: all of them. */
export const onlyOf = (e) => (e?.only && canOnly(e) ? onlyKeys(defOf(e.kind).whole ? { ...e.only, dir: null } : e.only) : null);
/** Can it pick the way in or the way out alone? Double / Halve strokes: whole strokes only. (Halve needs two picked side by side.) */
export const canOnlyDir = (k) => canOnly(k) && !defOf(typeof k === 'string' ? k : k.kind).whole;
export const withOnly = (e, only) => withKeys(e, { only: onlyKeys(only) });
/** The stretches of cur (the script under e) that e plays on: [[a, b]]; its whole span when it picks none. */
export function chosenIn(e, cur) {
  const o = onlyOf(e);
  if (!o) return [[e.t0, e.t1]];
  if (!(cur?.length > 1)) return [];
  const t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  return t1 > t0 ? picksOf(cur, t0, t1, o, !!defOf(e.kind).whole) : [];
}
/** The picked stretches [[a, b]]; whole: of whole strokes only (from an out turn to an out turn, nothing the span's edges cut). */
function picksOf(cur, t0, t1, only, whole = false) {
  const { T, on } = strokesPicked(cur, t0, t1, only), out = [], top = (x) => x?.kind === 'top';
  if (whole) on.forEach((x, i) => { on[i] = x && (top(T[i]) ? top(T[i + 2]) : top(T[i - 1]) && top(T[i + 1])); });
  on.forEach((x, i) => { if (!x) return; if (on[i - 1]) out[out.length - 1][1] = T[i + 1].at; else out.push([T[i].at, T[i + 1].at]); });
  return out;
}

/** The numbers of a kind that may follow something, its strength first. */
export function drivable(kind) {
  const K = defOf(kind), main = K?.strength?.key;
  if (!K?.drive) return [];
  const S = new Map(fxSchema(kind).map((s) => [s.key, s]));
  return Object.entries(K.drive).sort((a, b) => (b[0] === main) - (a[0] === main)).map(([key, label]) => { const s = S.get(key); return { key, label, unit: s.unit ?? '', min: s.min, max: s.max, step: s.step, zero: zeroOf(kind, key), ...(key === main ? { main: true } : {}) }; });
}
/** The value of a number that does nothing: the multiplier scales the distance from it. */
const zeroOf = (kind, key) => (kind === 'amplitude' && key === 'factor' ? 1 : 0);
/** What each number of e follows, cleaned (an old strengthFrom as its strength key's). A Tie / Untie: nothing. */
export const driveOf = (e) => (e?.kind === 'knotting' && knotMode(e.params) !== 'cycles' ? {} : drivesOf(e, defOf(e?.kind)));
/** e with number `key` following d.src (null: flat). Its strength's older strengthFrom / Lo / Hi go with it. */
export function withDrive(e, key, d) {
  const K = defOf(e.kind), drive = { ...(e.drive && typeof e.drive === 'object' ? e.drive : {}) }, { strengthFrom: _f, strengthLo: _l, strengthHi: _h, ...params } = e.params || {};   // eslint-disable-line no-unused-vars
  delete drive[key];
  if (d && sourceOf(d.src) && K?.drive?.[key]) drive[key] = { ...d };
  return withKeys(key === K?.strength?.key && e.params ? { ...e, params } : e, { drive: Object.keys(drive).length ? drive : null });
}

// ---- a Push in / Pull out as a path ----
/** What a push / pull with no path plays over [t0, t1], its span where cur has motion: keys [[u, pos]]. e.follow (mods-tracked.js: a
 *  run under it): the motion under it, one way; else, or unreadable: the plain push. */
function pushNow(cur, e, p, t0, t1) {
  // paw-7p1h: the arrival keeps its time when the span is clipped to the base (popAt is a share of the span as placed)
  if (t0 !== Math.round(e.t0) || t1 !== Math.round(e.t1)) p = { ...p, popAt: clamp((e.t0 + p.popAt * (e.t1 - e.t0) - t0) / (t1 - t0), 0.05, 1) };
  const from = p.from ?? levelAt(cur, t0), to = p.to ?? levelAt(cur, t1), k = e.follow ? pushFollow(cur, t0, t1, from, to) : null;
  return { keys: k ?? pushKeys(p, from, to), followed: !!k };
}
/** The dots of a Push in / Pull out over cur (the script under it): its stored path, else 2..6 on the move it plays now, within ~2 pos where
 *  that many can, an end that is as tracked left so (null). null: another kind. */
export function pathDots(e, cur, p = fxParams(e)) {
  if (!isPushFx(e)) return null;
  const path = pathKeys(p.path), has = cur?.length > 1, span = e.t1 - e.t0;
  if (path || !(span > 0)) return path;
  let t0 = Math.round(e.t0), t1 = Math.round(e.t1);
  if (has) { t0 = Math.max(t0, cur[0].at); t1 = Math.min(t1, cur[cur.length - 1].at); }
  if (!(t1 > t0)) return null;
  const { keys } = pushNow(has ? cur : [{ at: t0, pos: e.kind === 'pullout' ? 0 : 100 }], e, p, t0, t1), at = (u) => clamp((t0 + u * (t1 - t0) - e.t0) / span, 0, 1);
  const D = dotsOf(keys.map(([u, pos]) => [at(u), pos]));
  if (p.from == null) D[0][1] = null;
  if (p.to == null) D[D.length - 1][1] = null;
  return D;
}
/** e with the path (null: none, it plays as a new one). One thing says where it goes: its older push / popAt / from / to leave. */
export function withPath(e, path) {
  const { push: _p, popAt: _a, from: _f, to: _t, path: _d, ...params } = e.params || {}, D = pathKeys(path);   // eslint-disable-line no-unused-vars
  return { ...e, params: D ? { ...params, path: D } : params };
}

/** Is the modifier an instant (a spurt)? Drawn as a diamond, moved whole, duplicated 300 ms on. */
export const isPointFx = (e) => !!FX_KINDS[e?.kind]?.point;
/** The effects that act: known kind, a span (or an instant: isPointFx), not muted, not baked (already in the axis); in the order they play: by z (0 when it has none), then t0, then the list's. */
export const liveFx = (fx) => (Array.isArray(fx) ? fx : [])
  .filter((e) => e && !e.muted && !e.baked && FX_KINDS[e.kind] && Number.isFinite(e.t0) && Number.isFinite(e.t1) && (isPointFx(e) || FX_KINDS[e.kind].atCut ? e.t1 >= e.t0 : Math.round(e.t1) > Math.round(e.t0)))
  .map((e, i) => [e, i]).sort(playsBefore).map(([e]) => e);
const zOf = (e) => (Number.isFinite(e.z) ? Math.round(e.z) : 0);
const playsBefore = (a, b) => zOf(a[0]) - zOf(b[0]) || a[0].t0 - b[0].t0 || a[1] - b[1];
/** Every span modifier of fx in the order it plays, muted ones too: [[e, its place in fx]]. */
const stackOf = (fx) => (Array.isArray(fx) ? fx : []).map((e, i) => [e, i]).filter(([e]) => e && !e.baked && FX_KINDS[e.kind] && !isPointFx(e) && e.t1 > e.t0).sort(playsBefore);
const meets = (a, b) => a.t0 < b.t1 && a.t1 > b.t0;
/** The modifiers over e's span (id), itself too, in the order they play: the first shapes the strokes, each next one works on its result. */
export function orderOf(fx, id) {
  const S = stackOf(fx).map(([e]) => e), me = S.find((e) => e.id === id);
  return me ? S.filter((e) => e === me || meets(e, me)) : [];
}
/** fx with modifier id at place `to` of orderOf(fx, id); every other overlap keeps its order. A z is written only where the start times
 *  alone would play it otherwise. -> fx (the same array: nothing moves) */
export function moveInOrder(fx, id, to) {
  const near = orderOf(fx, id), from = near.findIndex((e) => e.id === id);
  to = clamp(Math.round(to), 0, near.length - 1);
  if (from < 0 || !(to >= 0) || to === from) return fx;
  const S = stackOf(fx), me = S.find(([e]) => e.id === id), rest = S.filter((x) => x !== me), next = near.filter((e) => e.id !== id);
  const k = to < next.length ? rest.findIndex(([e]) => e === next[to]) : rest.findIndex(([e]) => e === next[next.length - 1]) + 1;
  rest.splice(k, 0, me);
  // the least z that keeps this order wherever two overlap
  const z = new Map();
  rest.forEach(([e, at], i) => {
    let v = 0;
    for (const [o, oAt] of rest.slice(0, i)) if (meets(e, o)) v = Math.max(v, z.get(o) + (o.t0 > e.t0 || (o.t0 === e.t0 && oAt > at) ? 1 : 0));   // o starts later: only a z puts e after it
    z.set(e, v);
  });
  return fx.map((e) => (z.has(e) && z.get(e) !== zOf(e) ? withKeys(e, { z: z.get(e) || null }) : e));
}

/** Indices of pts where the motion stops or reverses (both ends of a plateau), interior points only. */
function stops(pts) {
  const out = [];
  for (let i = 1; i < pts.length - 1; i++) if (Math.sign(pts[i].pos - pts[i - 1].pos) !== Math.sign(pts[i + 1].pos - pts[i].pos)) out.push(i);
  return out;
}

/** Real extremes of script within [a, b] for the generators' ctx.turns: [{at, pos, kind: 'top'|'bottom'}], a plateau at its first point. */
export function baseTurns(script, a, b) {
  const pts = script.slice(Math.max(0, lowerBound(script, a) - 1), lowerBound(script, b + 1) + 1), out = [];
  let dir = 0, ext = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.sign(pts[i].pos - pts[i - 1].pos);
    if (!d) continue;
    if (dir && d !== dir && pts[ext].at >= a && pts[ext].at <= b) out.push({ at: pts[ext].at, pos: pts[ext].pos, kind: dir > 0 ? 'top' : 'bottom' });
    dir = d; ext = i;
  }
  return out;
}

const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

/** paw-ajvq: the edge ease of the kinds that ride on the trace (orgasm, the base mix): half a stroke of the trace around
 *  [S, E] (no strokes: 300 ms), at most a third of the span. -> ms. */
function edgeMsOf(cur, S, E) {
  const T = baseTurns(cur, S - 2000, E + 2000);
  const W = T.length >= 2 ? clamp(2 * median(T.slice(1).map((x, i) => x.at - T[i].at)), 200, 4000) : 600;
  return Math.max(1, Math.min((E - S) / 3, W / 2));
}

/** paw-d1g7, the orgasm container's bed over [t0, t1] (paw-nhxuq): the trace squeezed into [lo, hi], compress only: its
 *  bottom (the span's min) on lo, scaled down only when its range is bigger than hi - lo, never stretched (a still trace
 *  with tracking jitter stays that small, at the deep end). Eased in and out over edgeMsOf (continuous at the edges), no
 *  build or fade of its own. Every trace point keeps its time, plus the eases' samples. Its markers (the spurts inside
 *  it) are applied after it (applyFx, markerParams), so they kick on the squeezed trace. */
function orgasmFx(cur, e, p, ctx) {
  const t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  if (t1 <= t0) return cur;
  const R = edgeMsOf(cur, t0, t1), minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs);
  const i0 = lowerBound(cur, t0), i1 = lowerBound(cur, t1 + 1);
  let lo = Math.min(p.lo, p.hi), hi = Math.max(p.lo, p.hi);
  const own = new Set([t0, t1, ...cur.slice(i0, i1).map((a) => a.at)]), ts = new Set();
  for (let k = 1; k < 4; k++) { ts.add(Math.round(t0 + (R * k) / 4)); ts.add(Math.round(t1 - (R * k) / 4)); }
  // the trace's own points always; an ease sample only minGap clear of the points kept around it
  const O = [...own].sort((a, b) => a - b), T = [];
  let oi = 0;
  for (const t of [...new Set([...own, ...ts])].filter((x) => x >= t0 && x <= t1).sort((a, b) => a - b)) {
    if (own.has(t)) { while (T.length && !own.has(T[T.length - 1]) && t - T[T.length - 1] < minGap) T.pop(); T.push(t); continue; }
    if (T.length && t - T[T.length - 1] < minGap) continue;
    while (oi < O.length && O[oi] < t) oi++;
    if (oi < O.length && O[oi] - t < minGap) continue;
    T.push(t);
  }
  const V = T.map((t) => posAt(cur, t));
  let mn = Infinity, mx = -Infinity;
  for (const q of cur.slice(i0, i1)) { mn = Math.min(mn, q.pos); mx = Math.max(mx, q.pos); }
  if (!(mx >= mn)) { mn = Math.min(...V); mx = Math.max(...V); }
  if (e.held) { lo = Math.max(lo, Math.min(mn, hi)); hi = Math.max(lo, Math.min(hi, mx)); }   // paw-b7rl9: tied (finish.js), in the trace's own band
  const top = ctx.driven?.hi && !e.held ? (t) => Math.max(lo, ctx.driven.hi(t)) : () => hi, share = (h) => (mx - mn > h - lo ? (h - lo) / (mx - mn) : 1);
  const piece = T.map((t, j) => {
    const v = V[j], w = smooth((t - t0) / R) * smooth((t1 - t) / R);
    return { at: t, pos: clamp(Math.round(v + (lo + (v - mn) * share(top(t)) - v) * w), 0, 100) };
  });
  return [...cur.slice(0, i0), ...piece, ...cur.slice(i1)];
}

/** paw-d1g7: the orgasm a spurt is a marker of, its parent: the one whose span covers its frame (the latest-starting one), or
 *  null. By coverage only, so a spurt dragged out (or an edge moved past it) follows whichever covers it then. A muted orgasm
 *  still parents (its band is off, its spurt shape plays: markerParams); a baked one does not. */
export function orgasmOf(list, e) {
  const kind = MOMENT_PARENTS[e?.kind]?.parent;
  if (!kind || !isPointFx(e)) return null;
  let best = null;
  for (const o of Array.isArray(list) ? list : []) if (o?.kind === kind && !o.baked && e.t0 >= o.t0 && e.t0 <= o.t1 && (!best || o.t0 >= best.t0)) best = o;
  return best;
}
/** A moment's parent (MOMENT_PARENTS): orgasmOf for every moment kind. */
export const parentOf = orgasmOf;
/** A marker's params: its orgasm's spurt shape (MARKER_KEYS) with its own velocity. An older spurt's `lo` (its deep end)
 *  is read and ignored. */
export function markerParams(e, o, op = fxParams(o)) {
  const own = fxParams(e);
  return { ...own, ...Object.fromEntries(MARKER_KEYS.map((k) => [k, op[k]])) };
}
/** A drag of an orgasm's deep end to v: in a deep hold (hi = lo) the ceiling goes with it, else the deep end stays under it. */
export const orgasmLo = (p, v) => (p.hi === p.lo ? { lo: v, hi: v } : { lo: Math.min(v, p.hi) });
/** The ceiling the Orgasm editor's Band sets: 40, or 30 over a deep end at 10 or more. */
export const bandHi = (lo) => Math.min(100, Math.max(40, lo + 30));

// ---- Reshape: the stroke profile ----

/** One move between two turns, u = time share 0..1 -> travel share 0..1. Cubic Hermite with end slopes 1 - accelIn /
 *  1 - accelOut (0 = linear, 1 = eased to a stop, -1 = twice as fast), arriving early by `dwell` and holding. */
export function moveCurve(u, accelIn = 0, accelOut = 0, dwell = 0) {
  const d = clamp(dwell, 0, 0.95);
  if (u >= 1 - d) return 1;
  const w = clamp(u / (1 - d), 0, 1), m0 = 1 - clamp(accelIn, -1, 1), m1 = 1 - clamp(accelOut, -1, 1), w2 = w * w, w3 = w2 * w;
  return (w3 - 2 * w2 + w) * m0 + (-2 * w3 + 3 * w2) + (w3 - w2) * m1;
}
const MOVE_SAMPLES = [0.2, 0.4, 0.6, 0.8];

/** Reshape: the turn times stay the base's (tops move only when inFrac is set); the path between them is re-drawn.
 *  Depth (lo / hi, sliding to loEnd / hiEnd over [t0, t1]): the turns from their own min..max onto the band at their
 *  time; the other points follow the same map, held inside the band (depth alone keeps every point: the path between
 *  the turns keeps its shape). */
function shapeFx(pts, p, ctx, t0 = pts[0]?.at, t1 = pts[pts.length - 1]?.at) {
  const minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs), keys = stops(pts);
  const asis = !p.accelIn && !p.accelOut && !p.dwellTop && !p.dwellBottom && p.inFrac == null && p.lo == null && p.hi == null;   // loEnd / hiEnd act only with lo / hi
  if (keys.length < 2 || asis) return pts;
  let K = keys.map((i) => pts[i]), edge = (a) => a;
  if (p.lo != null || p.hi != null) {   // depth: the span's turns from their own min..max onto lo..hi (sliding to loEnd / hiEnd)
    let mn = Infinity, mx = -Infinity;
    for (const a of K) { mn = Math.min(mn, a.pos); mx = Math.max(mx, a.pos); }
    const band = (at) => { const q = paramsAt(p, ctx, at), lo0 = q.lo ?? mn, hi0 = ctx.driven ? Math.max(lo0, q.hi ?? mx) : q.hi ?? mx, lo1 = p.loEnd ?? lo0, hi1 = p.hiEnd ?? hi0, u = t1 > t0 ? clamp((at - t0) / (t1 - t0), 0, 1) : 0; return [lo0 + (lo1 - lo0) * u, hi0 + (hi1 - hi0) * u]; };
    const map = (a, hold) => {
      const [lo, hi] = band(a.at);
      let v = lo + ((a.pos - mn) * (hi - lo)) / (mx - mn);
      if (hold) v = clamp(v, Math.min(lo, hi), Math.max(lo, hi));
      return { at: a.at, pos: clamp(Math.round(v), 0, 100) };
    };
    if (mx > mn) { K = K.map((a) => map(a, false)); edge = (a) => map(a, true); }
    // depth only (Autorange): every point through the same map, so the path between the turns keeps its shape
    if (mx > mn && !p.accelIn && !p.accelOut && !p.dwellTop && !p.dwellBottom && p.inFrac == null) { const key = new Set(keys); return pts.map((a, i) => map(a, !key.has(i))); }
  }
  if (p.inFrac != null) {   // fast in / slow out: the deep turns stay, each single-point top moves inside its stroke
    for (let j = 1; j < K.length - 1; j++) {
      const a = K[j - 1], b = K[j], c = K[j + 1], f = clamp(paramsAt(p, ctx, b.at).inFrac, 0.1, 0.9);
      if (!(b.pos > a.pos && b.pos > c.pos) || c.at - a.at < 2 * minGap + 2) continue;
      const at = clamp(Math.round(a.at + (1 - f) * (c.at - a.at)), a.at + minGap, c.at - minGap);
      if (at !== b.at) K[j] = { at, pos: b.pos };
    }
  }
  const flat = !p.accelIn && !p.accelOut;
  const out = pts.slice(0, keys[0]).map(edge);
  for (let j = 0; j < K.length; j++) {
    const a = K[j], b = K[j + 1];
    out.push(a);
    if (!b || a.pos === b.pos) continue;
    const q = paramsAt(p, ctx, (a.at + b.at) / 2), dwell = b.pos > a.pos ? q.dwellTop : q.dwellBottom;   // paw-bmlb6.1: this move's own
    const us = flat ? [] : [...MOVE_SAMPLES];
    if (dwell > 0) us.push(1 - dwell);
    us.sort((x, y) => x - y);
    for (const u of us) {
      if (u >= 1 - dwell && u !== 1 - dwell) continue;   // inside the hold: the knee carries it
      const at = Math.round(a.at + u * (b.at - a.at));
      if (at - out[out.length - 1].at < minGap || b.at - at < minGap) continue;
      out.push({ at, pos: clamp(Math.round(a.pos + moveCurve(u, q.accelIn, q.accelOut, dwell) * (b.pos - a.pos)), 0, 100) });
    }
  }
  for (let i = keys[keys.length - 1] + 1; i < pts.length; i++) out.push(edge(pts[i]));
  return out;
}

/**
 * "Fit from motion": the Reshape params read off the tracked trajectory. samples = the run's own track {t, v} (any
 * scale or sign: each half-stroke is normalized by its own ends), base = its keyframes (the turns). Over the span's
 * whole half-strokes: the mean normalized move -> accelIn / accelOut (start / end slope of its moving part), dwellTop /
 * dwellBottom (how long it sits within 3 % of the top / bottom around the turn), lo / hi (the turns' range). Never
 * inFrac: turn times come from the video (it stays as tracked until the user drags it). -> params | null.
 */
export function fitProfile(samples, base, t0, t1) {
  const T = samples?.t, V = samples?.v, turns = baseTurns(base, t0, t1);
  if (!T?.length || turns.length < 3) return null;
  const n = 24, at = (t) => {   // linear read of the samples at t (NaN where lost)
    let lo = 0, hi = T.length - 1;
    if (t < T[0] || t > T[hi]) return NaN;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    return T[hi] === T[lo] ? V[lo] : V[lo] + ((V[hi] - V[lo]) * (t - T[lo])) / (T[hi] - T[lo]);
  };
  const mean = { top: new Float64Array(n + 1), bottom: new Float64Array(n + 1) }, cnt = { top: 0, bottom: 0 };
  for (let j = 0; j + 1 < turns.length; j++) {
    const a = turns[j], b = turns[j + 1], s0 = at(a.at), s1 = at(b.at);
    if (!(Math.abs(s1 - s0) > 1e-9)) continue;
    const row = [];
    for (let k = 0; k <= n; k++) row.push(clamp((at(a.at + ((b.at - a.at) * k) / n) - s0) / (s1 - s0), -0.2, 1.2));
    if (row.some((x) => !(x === x))) continue;
    row.forEach((x, k) => { mean[b.kind][k] += x; });
    cnt[b.kind]++;
  }
  if (cnt.top + cnt.bottom < 2) return null;
  const curve = (kind) => (cnt[kind] ? Array.from(mean[kind], (x) => x / cnt[kind]) : null);
  const up = curve('top'), down = curve('bottom');
  const tail = (c) => { let k = n; while (k > 0 && c[k - 1] >= 0.97) k--; return (n - k) / n; };    // arrives early, holds
  const head = (c) => { let k = 0; while (k < n && c[k + 1] <= 0.03) k++; return k / n; };           // leaves late
  const hold = (arrive, leave) => clamp(+(((arrive ? tail(arrive) : 0) + (leave ? head(leave) : 0)).toFixed(2)), 0, 0.6);
  // slopes of the moving part, both directions together
  const slopes = [up, down].filter(Boolean).map((c) => {
    const h0 = head(c), d = tail(c), L = Math.max(0.1, 1 - h0 - d), r = (u) => c[Math.round(clamp(h0 + u * L, 0, 1) * n)];
    return [(r(0.2) - r(0)) / 0.2, (r(1) - r(0.8)) / 0.2];
  });
  const m0 = slopes.reduce((s, x) => s + x[0], 0) / slopes.length, m1 = slopes.reduce((s, x) => s + x[1], 0) / slopes.length;
  const pos = turns.map((x) => x.pos);
  return {
    accelIn: +clamp(1 - m0, -1, 1).toFixed(2), accelOut: +clamp(1 - m1, -1, 1).toFixed(2),
    dwellTop: hold(up, down), dwellBottom: hold(down, up),
    lo: Math.min(...pos), hi: Math.max(...pos),
  };
}

const CONTEXT_MS = 3000;   // turns this far outside a span still time the knot's first and last cycle

/**
 * paw-nhxuq, a spurt's keys relative to its frame: [[ms, offset off the trace]], 0 at both ends. From the frame `count`
 * one-sided kicks and back (amount, each decay x the one before, `swing` ms each way).
 */
export function spurtKeys(p) {
  const n = Math.max(1, Math.round(p.count)), w = p.swing, keys = [[0, 0]];
  for (let k = 0; k < n; k++) keys.push([(2 * k + 1) * w, p.amount * Math.pow(p.decay, k)], [(2 * k + 2) * w, 0]);
  return keys;
}

/** Spurt: its keys (kicks x vel) added onto the trace: pos(t) = trace(t) + dir x offset(t), dir away from the trace's
 *  nearer end at the frame (over 50: down), so a held top kicks down from the top and a bottom kicks up; the trace as it is
 *  outside the kicks. Sampled at the keys and the trace's points between them, but not a point closer than the device's min
 *  gap to a key (the kick wins it: the trace is still read there). A swing is at least that gap (shorter, the limiter thins
 *  the kicks away); the kicks are scaled together to what the device moves in a swing and to the room left at the frame, so
 *  the decay stays as set and times never move (a trace moving toward the end it kicks to is clamped at 0 / 100). */
function spurtFx(cur, e, p, ctx) {
  const cap = ctx.maxSpeed ?? DEFAULTS.maxSpeed, gap = ctx.minGapMs ?? DEFAULTS.minGapMs, w = Math.max(p.swing, gap), t0 = Math.round(e.t0);
  if (t0 < cur[0].at) return cur;   // only where the base has motion
  const at = posAt(cur, t0), dir = at > 50 ? -1 : 1;
  const amount = Math.min(p.amount * p.vel, cap > 0 ? (cap * w) / 1000 : Infinity, dir < 0 ? at : 100 - at);
  const off = spurtKeys({ ...p, swing: w, amount }).map(([dt, o]) => ({ at: Math.round(t0 + dt), pos: dir * o })), E = off[off.length - 1].at;
  if (E > cur[cur.length - 1].at) return cur;
  const i0 = lowerBound(cur, t0), i1 = lowerBound(cur, E + 1), own = cur.slice(i0, i1).map((a) => a.at).filter((t) => off.every((q) => Math.abs(q.at - t) >= gap));
  const piece = [...new Set([...off.map((q) => q.at), ...own])].sort((a, b) => a - b).map((t) => ({ at: t, pos: clamp(Math.round(posAt(cur, t) + posAt(off, t)), 0, 100) }));
  return [...cur.slice(0, i0), ...piece, ...cur.slice(i1)];
}

/** The trace's center line over [S, E]: its mean over one stroke (twice the median half-stroke between its turns,
 *  200..4000 ms) at t. null when the trace has fewer than 2 turns there (no strokes: nothing to flatten). */
function centerLine(cur, S, E) {
  const T = baseTurns(cur, S - 2000, E + 2000);
  if (T.length < 2) return null;
  const W = clamp(2 * median(T.slice(1).map((x, i) => x.at - T[i].at)), 200, 4000);
  const sl = cur.slice(Math.max(0, lowerBound(cur, S - W) - 1), lowerBound(cur, E + W) + 1), n = sl.length, I = new Float64Array(n);
  for (let i = 1; i < n; i++) I[i] = I[i - 1] + ((sl[i].pos + sl[i - 1].pos) * (sl[i].at - sl[i - 1].at)) / 2;
  const area = (t) => {   // the trace's integral from sl[0] to t (held flat past either end)
    if (t <= sl[0].at) return sl[0].pos * (t - sl[0].at);
    if (t >= sl[n - 1].at) return I[n - 1] + sl[n - 1].pos * (t - sl[n - 1].at);
    const i = lowerBound(sl, t), a = sl[i - 1], v = posAt(sl, t);
    return I[i - 1] + ((a.pos + v) * (t - a.at)) / 2;
  };
  return { W, at: (t) => (area(t + W / 2) - area(t - W / 2)) / W };
}

/** The base mix over [S, E] (mix 0..1): the trace pulled toward its center line by 1 - mix inside, eased back onto
 *  the trace over half a stroke at each edge (at most a third of the span), so the span's ends sit on the trace.
 *  -> {at(t), ts: sample times of the edge eases} | null when it changes nothing (mix 1, no strokes). */
function baseMix(cur, S, E, mix) {
  const c = mix < 1 && E > S ? centerLine(cur, S, E) : null;
  if (!c) return null;
  const R = Math.max(1, Math.min((E - S) / 3, c.W / 2)), ts = [];
  for (let k = 0; k <= 4; k++) ts.push(Math.round(S + (R * k) / 4), Math.round(E - (R * k) / 4));
  const g = (t) => 1 - (1 - mix) * smooth((t - S) / R) * smooth((E - t) / R);
  return { at: (t) => { const c0 = c.at(t); return c0 + g(t) * (posAt(cur, t) - c0); }, ts };
}

/** Modulate: offsets [[at, o]] (0 at both ends) added onto the trace, after its base mix over [S, E] (S <= the first
 *  key, E >= the last), sampled at the union of the trace's points, the keys and the base mix's samples there, clamped
 *  to 0..100 (a swing past an end is squeezed to the room). cur itself when the window leaves the base. */
function modulate(cur, K, S, E, mix) {
  if (S < cur[0].at || E > cur[cur.length - 1].at) return cur;   // only where the base has motion
  const dry = baseMix(cur, S, E, mix), i0 = lowerBound(cur, S), i1 = lowerBound(cur, E + 1);
  if (!dry && !K.length) return cur;
  const off = K.length ? K.map(([at, o]) => ({ at, pos: o })) : [{ at: S, pos: 0 }], ts = new Set(cur.slice(i0, i1).map((a) => a.at));
  for (const [at] of K) ts.add(Math.round(at));
  if (dry) for (const t of dry.ts) ts.add(t);
  const piece = [...ts].sort((a, b) => a - b).map((at) => ({ at, pos: clamp(Math.round((dry ? dry.at(at) : posAt(cur, at)) + posAt(off, at)), 0, 100) }));
  return [...cur.slice(0, i0), ...piece, ...cur.slice(i1)];
}

// ---- Bumping: the knot hitting the hole (paw-r0vv9) ----
const ARRIVE = [0.35, 0.6, 0.8, 0.92];   // arrival samples (time shares of the down-stroke's re-drawn part)
/** The arrival's end slope (x the average speed) whose curve (moveCurve from rest: 0 -> m) peaks at r x the average:
 *  the peak is m from m = 1.5 up, (3 - m)^2 / (3 (2 - m)) below it (4/3 at m = 1, its least: under that, 1). */
export const arriveSlope = (r) => (r >= 1.5 ? r : r <= 4 / 3 ? 1 : (6 - 3 * r + Math.sqrt(3 * r * (3 * r - 4))) / 2);
/** Where cur crosses level s between points i0..i1 (going down or up), the first such ms, or null. from: going up, it may leave
 *  from s itself (Bumping's short at 0: the level is the bottom, which nothing is below; only there, so every other bump is as
 *  it was). */
function crossing(cur, i0, i1, s, down, from = false) {
  for (let i = i0 + 1; i <= i1 && i < cur.length; i++) {
    const a = cur[i - 1], c = cur[i];
    if (down ? a.pos > s && c.pos <= s : from ? a.pos <= s && c.pos > s : a.pos < s && c.pos >= s) return a.at + ((s - a.pos) * (c.at - a.at)) / (c.pos - a.pos);
  }
  return null;
}
/**
 * Bumping: on each of the base's deep turns inside [t0, t1] the knot meets the hole `short` pos above the bottom (s). The
 * down-stroke from its top (the span's start when the top is before it) is re-drawn to reach s when the base passes it,
 * arriving at `hit` x its own average speed (no ease: a slam; held to the cap). From there a rebound of `bounce` pos and
 * its decaying jiggle (`count` bounces, each `decay` x the one before, `spacing` ms each way) off s (the hole is a wall:
 * never deeper there), each held to what the device can move in `spacing`; then the base's own pull-out, squeezed into
 * the time left before its top (as many bounces as fit with that pull-out under the cap). The tops and the rest stay; a
 * stroke too small to stop short of is left.
 * paw-txcdg: p.side 'top' bumps off the tops instead (Flick); p.home (Slap) ends the bounces on the base's own deep turn
 * instead of a wall at s (the hips meet, rebound, the push goes home), the down-stroke re-drawn to make room before it.
 * ctx.grid: the hit on a frame start. -> Script
 */
function bumpFx(cur, t0, t1, p, ctx) {
  if (p.side === 'top') {   // paw-txcdg: off the tops: the script flipped, bumped, flipped back (the base's own points kept as they are)
    const flip = (s) => s.map((q) => ({ at: q.at, pos: 100 - q.pos })), f = flip(cur), r = bumpFx(f, t0, t1, { ...p, side: 'bottom' }, ctx);
    if (r === f) return cur;
    const own = new Map(cur.map((q) => [q.at, q]));
    return r.map((q) => (own.get(q.at)?.pos === 100 - q.pos ? own.get(q.at) : { at: q.at, pos: 100 - q.pos }));
  }
  const cap = ctx.maxSpeed ?? DEFAULTS.maxSpeed, minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs), set = p;
  const T = baseTurns(cur, t0 - 4000, t1 + 4000), out = [];
  // Slap ends on its turn and needs none after it: the script's own end, a down-stroke's bottom (its hold's first point), is a
  // deep turn too
  let z = cur.length - 1;
  while (z > 0 && cur[z - 1].pos === cur[z].pos) z--;
  if (p.home && z > 0 && cur[z].pos < cur[z - 1].pos && cur[z].at <= t1 + 4000) T.push({ at: cur[z].at, pos: cur[z].pos, kind: 'bottom' });
  let from = 0, last = -Infinity;
  for (let j = 1; j < T.length - (p.home ? 0 : 1); j++) {
    const b = T[j], top = T[j - 1], next = T[j + 1];
    if (b.kind !== 'bottom' || b.at < t0 || b.at > t1) continue;
    const p = paramsAt(set, ctx, b.at), g = Math.max(p.spacing, minGap), lim = (cap * g) / 1000;   // paw-bmlb6.1: this hit's own numbers
    const bounce = ctx.strengthAt ? p.bounce * ctx.strengthAt(b.at) : p.bounce;   // paw-5q927: this hit's rebound
    // the down-stroke leaves the top where its hold ends (baseTurns puts a plateau's turn at its first point)
    let k = lowerBound(cur, top.at);
    while (k + 1 < cur.length && cur[k + 1].pos === top.pos && cur[k + 1].at < b.at) k++;
    const leave = cur[k].at, ta = Math.max(leave, t0), s = b.pos + p.short, A = posAt(cur, ta);
    if (ta <= last || !(A > s + 1) || (!p.home && !(next.pos > s + 1))) continue;
    const ib = lowerBound(cur, b.at);
    let tin, tout = null, n = p.count;
    if (p.home) {   // Slap: the bounces end on the base's own deep turn, so they start 2 x spacing each before it, as many as leave
      // the arrival (a straight line, as the owner draws it) under the cap; none fit: the stroke stays as it is
      // (the last rebound, its way home included, at least 1)
      const fits = (m) => b.at - 2 * g * m - ta >= 2 * minGap && (1000 * (A - s)) / (b.at - 2 * g * m - ta) <= cap && Math.min(bounce * p.decay ** (m - 1), lim - p.short) >= 1;
      while (n > 0 && !fits(n)) n--;
      if (!n) continue;
      tin = Math.round(b.at - 2 * g * n);
    } else {
      tout = crossing(cur, ib, lowerBound(cur, next.at), s, false, !(p.short > 0));
      tin = crossing(cur, Math.max(0, lowerBound(cur, ta) - 1), ib, s, true);
      if (tin == null || tout == null || tout > t1) continue;
      tin = Math.round(ctx.grid && p.short > 0 ? frameStartOf(tin, ctx.grid) : tin);   // no stop short (Flick): the hit is the base's own turn, kept where it is
    }
    const D = tin - ta;
    if (D < 2 * minGap) continue;
    // the arrival: Hermite from the top (slope 0; mid-stroke: the base's own) onto s at m1 x the average speed, its own
    // fastest held to the cap
    const m1 = p.home ? 1 : clamp(Math.min(p.hit, arriveSlope(cap / ((1000 * (A - s)) / D))), 1, 2);
    const m0 = ta === leave ? 0 : clamp(((posAt(cur, ta - 5) - posAt(cur, ta + 5)) / 10) * (D / (A - s)), 0, 2);
    const piece = [];
    for (const u of p.home ? [] : ARRIVE) {
      const at = Math.round(ta + u * D);
      if (at - (piece.length ? piece[piece.length - 1].at : ta) >= minGap && tin - at >= minGap) piece.push({ at, pos: A - (A - s) * moveCurve(u, 1 - m0, 1 - m1) });
    }
    piece.push({ at: tin, pos: s });
    const ia = lowerBound(cur, ta), lead = cur[ia]?.at === ta ? cur[ia] : { at: ta, pos: clamp(Math.round(A), 0, 100) };
    if (p.home) {   // paw-txcdg: each bounce back onto s, the last one on down to the base's turn, then the base as it was
      for (let i = 0; i < n; i++) {
        piece.push({ at: Math.round(tin + (2 * i + 1) * g), pos: s + Math.min(bounce * Math.pow(p.decay, i), i < n - 1 ? lim : lim - p.short) });   // the last one's way home too
        if (i < n - 1) piece.push({ at: Math.round(tin + (2 * i + 2) * g), pos: s });
      }
      out.push(...cur.slice(from, ia), lead);
      for (const q of piece) if (q.at > out[out.length - 1].at && b.at - q.at >= minGap) out.push({ at: q.at, pos: clamp(Math.round(q.pos), 0, 100) });
      from = ib; last = b.at;
      continue;
    }
    // the bounces up off s and back. While the base is deeper than s they cost nothing; past that the pull-out waits for them
    // and then plays the base's own up-stroke squeezed into what is left before its top, only as far as the cap allows
    const back = Math.round(tout), it = lowerBound(cur, next.at);
    let v = 0;
    for (let i = Math.max(1, lowerBound(cur, back)); i <= it; i++) v = Math.max(v, (1000 * (cur[i].pos - cur[i - 1].pos)) / Math.max(1, cur[i].at - cur[i - 1].at));
    const end = next.at > t1 ? back : Math.max(back, next.at - ((next.at - back) * v) / cap);
    let te = tin;
    for (let i = 0; i < p.count; i++) {
      const tu = Math.round(te + g), td = Math.round(te + 2 * g), size = Math.min(bounce * Math.pow(p.decay, i), lim);
      if (td > end || !(size >= 1)) break;
      piece.push({ at: tu, pos: s + size }, { at: td, pos: s });
      te = td;
    }
    if (te === tin && !(p.short > 0)) continue;   // no rebound fits and no stop short (Flick): nothing to change, the stroke as it was
    out.push(...cur.slice(from, ia), lead);
    if (te <= back) {   // pressed on the knot until the base pulls out past it, then the base as it was
      if (back - te >= minGap) piece.push({ at: back, pos: s });
      from = lowerBound(cur, back + 1);
    } else {
      const k = (next.at - te) / (next.at - back);
      for (const q of cur.slice(lowerBound(cur, back + 1), it)) piece.push({ at: Math.round(te + (q.at - back) * k), pos: q.pos });
      from = it;
    }
    for (const q of piece) if (q.at > out[out.length - 1].at) out.push({ at: q.at, pos: clamp(Math.round(q.pos), 0, 100) });
    last = Math.max(te, back);
  }
  if (!out.length) return cur;
  out.push(...cur.slice(from));
  return out;
}

// ---- Throb: a heartbeat on the trace ----

/** One beat relative to its start: [[ms, offset]]. From the trace (0) to -amp (dir 'dip'; +amp for 'swell') in attack ms,
 *  back in release ms; with `double` the first return is cut to +120 ms and a second dip of double x amp follows (lub-dub). */
export function throbBeat(p, amp = p.amount) {
  const A = (p.dir === 'swell' ? 1 : -1) * amp, keys = [[0, 0], [p.attack, A]];
  if (!(p.double > 0)) return [...keys, [p.attack + p.release, 0]];
  const t2 = Math.max(120, p.attack + 20);
  return [...keys, [t2, 0], [t2 + p.attack, A * p.double], [t2 + p.attack + p.release, 0]];
}

// paw-059jm (owner: "Less of a tempo and more accurate Sam to stroke when you tag throbbing"): the mask's pulses. e.mask =
// {t0, t1, twitches: [{at, size}], seed, note?} is the sidecar's throb job over that span (timeline/throb-mask.js runs it and
// stores it, outside the undo steps); p.edits = [{from, to}] are his: a pulse moved (from: the mask's twitch it was, to: where
// he put it), deleted (to: null) or added (from: null). They hold on to the mask's twitch nearest `from` within EDIT_MS, so
// they survive a re-run (the ends moved); a moved or added pulse stays where he put it with its twitch gone, and with no twitch
// in the span at all (the even beat plays then, his pulses on top): his edits win.
/** A pulse's depth = the modifier's x its twitch's size over the biggest in the span, held to this band (they must not vary much). */
export const PULSE_BAND = [0.75, 1];
export const EDIT_MS = 120;
const SWING_MS = 1000;   // a swing's two ends lie within this of each other
/** The longest span the mask job runs over (the sidecar's throb.MAX_RANGE_MS). */
export const MASK_MAX_MS = 60000;
/** The mask's twitches inside e's span. An answer counts only for the span it was made for: stale (he moved an end since),
 *  none until the re-run lands, and the even beat plays over the whole span meanwhile. */
/** The answer e's pulses come from: a SAM run's (e.runMask {t0, t1, from, twitches}, owner Dec 18: p.maskFrom names the run's
 *  part, timeline/sam-source.js derives it with no job) when it is for that source, else the mask job's (e.mask: Auto). */
export const maskOf = (e, p = fxParams(e)) => (p.maskFrom && e?.runMask?.from === p.maskFrom ? e.runMask : e?.mask);
/** paw-mhtcu (owner 2026-12-24: "the throb goes the wrong way ... the sam data needs inverted"): the end of the size's swing a
 *  pulse lands on: the script goes up as the penis grows and down as it shrinks, so a dip lands where it is smallest and a swell
 *  where it is biggest; p.invert turns that around. A twitch with no `end` (a wink's, an answer from before) plays either way. */
export const throbEnd = (p) => ((p.dir === 'swell') !== !!p.invert ? 'big' : 'small');
// owner Dec 18: none where the size is not the throb's (m.cam [[a, b]], timeline/throb-mask.js syncCam)
const twitchesIn = (e, p, end = throbEnd(p)) => { const m = maskOf(e, p), cam = Array.isArray(m?.cam) ? m.cam : []; return Array.isArray(m?.twitches) && m.t0 === e.t0 && m.t1 === e.t1 ? m.twitches.filter((x) => Number.isFinite(x?.at) && x.at >= e.t0 && x.at <= e.t1 && (x.end == null || x.end === end) && !cam.some(([a, b]) => x.at >= a && x.at < b)) : []; };
/** Does e play the even beat? Beat 'even', or the mask has no twitch in the span (not answered yet, stale, failed, found none). */
export const throbEven = (e, p = fxParams(e)) => p.beat !== 'mask' || !twitchesIn(e, p).length;
/** The pulses a Throbbing modifier plays from its mask and his edits: [{at, amp (PULSE_BAND), from (the mask's twitch | null:
 *  his own), size?, edit? (the edit that made it)}] by time, inside the span (with no twitch: his own only, on top of the
 *  even beat); null = beat 'even'. */
export function throbPulses(e, p = fxParams(e)) {
  if (p.beat !== 'mask') return null;
  const tw = twitchesIn(e, p);
  const top = Math.max(...tw.map((x) => x.size || 0)) || 1;
  const out = tw.map((x) => ({ at: Math.round(x.at), amp: clamp((x.size || 0) / top, PULSE_BAND[0], PULSE_BAND[1]), from: Math.round(x.at), size: x.size }));
  const other = Array.isArray(p.edits) && p.edits.length ? twitchesIn(e, p, throbEnd(p) === 'big' ? 'small' : 'big').filter((x) => x.end) : [];
  const nearest = (l, at, tol, ok = () => true) => { let k = -1; l.forEach((x, i) => { const g = Math.abs(x - at); if (ok(i) && g <= tol && (k < 0 || g < Math.abs(l[k] - at))) k = i; }); return k; };
  for (const d of Array.isArray(p.edits) ? p.edits : []) {
    if (d?.from == null) { if (Number.isFinite(d?.to)) out.push({ at: Math.round(d.to), amp: 1, from: null, edit: d }); continue; }
    const free = (i) => out[i].from != null && !out[i].edit, at = out.map((q) => q.from ?? Infinity);
    let k = nearest(at, d.from, EDIT_MS, free);
    // made on the swing's other end (before he turned Invert or Dip / Swell around): the same swing's pulse now
    if (k < 0 && nearest(other.map((x) => x.at), d.from, EDIT_MS) >= 0) k = nearest(at, d.from, SWING_MS, free);
    if (k < 0) { if (Number.isFinite(d.to)) out.push({ at: Math.round(d.to), amp: 1, from: null, edit: d }); continue; }   // its twitch is gone: his pulse stays
    out[k] = d.to == null ? { ...out[k], at: null, edit: d } : { ...out[k], at: Math.round(d.to), edit: d };
  }
  return out.filter((q) => q.at != null && q.at >= e.t0 && q.at <= e.t1).sort((a, b) => a.at - b.at);
}
/** p.edits after pulse q (a throbPulses entry) goes to `to` (null: deleted). Back on its twitch's own frame, or his own
 *  added pulse deleted: no edit. An edit is replaced in place (its index is its handle's id, lib/fx-handles.js). */
export function editPulse(edits, q, to) {
  const E = Array.isArray(edits) ? edits : [], T = to == null ? null : Math.round(to), from = q.edit ? q.edit.from : q.from;
  if ((q.from != null && T === q.from) || (from == null && T == null)) return E.filter((d) => d !== q.edit);
  const d = { from, to: T };
  return q.edit && E.includes(q.edit) ? E.map((x) => (x === q.edit ? d : x)) : [...E, d];
}
/** The pulse of e nearest t within NEAR_PULSE_MS ("Delete the pulse here"), or null. */
export const NEAR_PULSE_MS = 250;
export function pulseNear(e, t) {
  let best = null;
  for (const q of throbPulses(e) || []) if (Math.abs(q.at - t) <= NEAR_PULSE_MS && (!best || Math.abs(q.at - t) < Math.abs(best.at - t))) best = q;
  return best;
}
/** A pulse he adds at t (frame time). */
export const addPulse = (edits, t) => [...(Array.isArray(edits) ? edits : []), { from: null, to: Math.round(t) }];

/** Throbbing over the span: beats from t0 every period (x 1 +- jitter, seeded per modifier; a beat longer than the period
 *  finishes first; the strength envelope scales them, blendFx), added onto the trace (modulate, squeezed near 0 / 100,
 *  the base mix over the whole span). A beat belongs to the span when it fits; with ctx.grid its dip on that frame's start.
 *  paw-059jm: with the mask's pulses (throbPulses) one beat per pulse instead, its dip on the pulse's frame, its depth the
 *  pulse's share of `amount`; a pulse cuts the one before it short. With no twitch his own pulses go on top of the even beat. */
function throbFx(cur, e, p, ctx) {
  const t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  if (t1 <= t0) return cur;
  const lo = cur[0].at, hi = cur[cur.length - 1].at;
  const beats = [];   // {s (its start), keys, pulse (a pulse cuts the beat before it short; an even beat's keys only follow)}
  const kids = Array.isArray(e.kids) ? e.kids.map((at) => ({ at, amp: 1 })) : null;   // its throb / wink moments (applyFx): only those
  if (!kids && throbEven(e, p)) {
    const rnd = mulberry32(hashSeed(ctx.seed ?? 0, e.id ?? `throb@${e.t0}`)), N = throbBeat(p);
    for (let tb = t0; tb < t1;) {
      const q = ctx.driven ? paramsAt(p, ctx, tb) : p, [nAtk, nEnd] = q === p ? [N[1][0], N[N.length - 1][0]] : ((n) => [n[1][0], n[n.length - 1][0]])(throbBeat(q));   // paw-bmlb6.1: this beat's own shape
      if (tb + nEnd > t1) break;
      let d = ctx.grid ? frameStartOf(tb + nAtk, ctx.grid) : tb + nAtk;
      if (ctx.grid && d - nAtk < lo) d = frameTime(frameAt(d, ctx.grid) + 1, ctx.grid);   // the snap down left the script: the next frame
      const s = d - nAtk;
      if (s + nEnd > t1) break;
      const B = ctx.strengthAt ? throbBeat(q, q.amount * ctx.strengthAt(d)) : q === p ? N : throbBeat(q);   // paw-5q927: this beat's depth
      beats.push({ s, keys: B.map(([dt, o]) => [Math.round(s + dt), o]) });
      tb = Math.max(s + nEnd, tb + nEnd, Math.round(tb + q.period * (1 + p.jitter * (2 * rnd() - 1))));
    }
  }
  for (const q of kids || throbPulses(e, p) || []) {
    if (q.at < t0 || q.at > t1) continue;
    const P = paramsAt(p, ctx, q.at), N = throbBeat(P, ctx.strengthAt ? P.amount * q.amp * ctx.strengthAt(q.at) : P.amount * q.amp), s = (ctx.grid ? frameStartOf(q.at, ctx.grid) : q.at) - N[1][0];
    // a beat past the script's first / last point is clipped to it (its attack starts / its return ends there): modulate plays
    // only where the base has motion; none of it left (its dip on that point): skipped
    const keys = N.map(([dt, o]) => [Math.round(s + dt), o]).filter(([t]) => t > lo && t < hi);
    if (!keys.some(([, o]) => o)) continue;
    if (keys[0][1]) keys.unshift([lo, 0]);
    if (keys[keys.length - 1][1]) keys.push([hi, 0]);
    beats.push({ s: keys[0][0], keys, pulse: true });
  }
  const K = [];
  if (p.amount >= 0.5) for (const b of beats.sort((x, y) => x.s - y.s)) {
    if (b.pulse) { while (K.length && K[K.length - 1][0] >= b.s) K.pop(); K.push(...b.keys); }
    else for (const k of b.keys) if (!K.length || k[0] > K[K.length - 1][0]) K.push(k);
  }
  return modulate(cur, K, Math.min(t0, K[0]?.[0] ?? t0), Math.max(t1, K[K.length - 1]?.[0] ?? t1), p.mix / 100);
}

/** A single throb with its dip on frame t: a throbbing range one beat long (it starts `attack` before t), its period
 *  longer than the range so exactly one beat fits. -> {t0, t1, params}. */
export function singleThrob(t, params = {}) {
  const p = fxParams({ kind: 'throbbing', params }), K = throbBeat(p), t0 = Math.round(t - K[1][0]);
  return { t0, t1: t0 + K[K.length - 1][0] + 1, params: { ...params, period: 2000 } };
}

/** Fit: the beat period off pulse times (scale-channel peaks, or the samples' small dips) = their median spacing.
 *  -> ms | null (fewer than 3 times). */
export function throbPeriod(times) {
  const d = [];
  for (let i = 1; i < (times?.length || 0); i++) d.push(times[i] - times[i - 1]);
  return d.length >= 2 ? Math.round(clamp(median(d), 250, 2000)) : null;
}

// ---- Knotting, modes 'single' and 'unknot': one knot in, one knot out ----

/** Where the pull-out's first leg (tie -> popTo) ends, share of the pull-out: the reference's 83 of 229 ms. */
const PULL_LEG = 0.36;
/** Knot-in keys over the span: [[u (share of the span), pos]]. From `from` (the tracked level at the span start), the
 *  push starts at popAt - push: the approach to the catch (knotIn), then the press to the knot depth (press) over the
 *  push's last pressTakes, the pop to full depth (lo) in popU (share), the drift up to the tie (knotOut) over settle;
 *  then held at the tie, or with pullOut the pull-out over the span's last pullOut: tie -> popTo -> `end` (the trace at
 *  the span's end). */
export function knotInKeys(p, from, popU = 0.04, end = from) {
  const a = clamp(p.popAt, 0.05, 1), u0 = Math.max(0, a - clamp(p.push, 0.05, 1)), uP = Math.max(u0, a - clamp(p.pressTakes, 0, 1));
  const keys = [[0, from], [u0, from]];
  if (uP > u0 && uP < a) keys.push([uP, Math.min(p.knotIn, from)]);
  const b = Math.min(1, a + popU), c = Math.min(1, b + Math.max(0, p.settle));
  keys.push([a, p.press], [b, p.lo], [c, p.knotOut]);
  if (p.pullOut > 0 && c < 1) {
    const q = Math.max(c, 1 - p.pullOut);
    keys.push([q, p.knotOut], [q + PULL_LEG * (1 - q), Math.min(p.popTo, Math.max(end, p.knotOut))], [1, end]);
  } else keys.push([1, p.knotOut]);
  return keys;
}

/** A Push in / Pull out (one push or pull, no pop) over the span: [[u, pos]]: from `from`, the move starts at popAt - push
 *  and arrives on `to` at popAt (eased out of the start and onto the end), held there to the end; monotone. */
export function pushKeys(p, from, to) {
  const a = clamp(p.popAt, 0.05, 1), u0 = Math.max(0, a - clamp(p.push, 0.05, 1)), keys = [[0, from], [u0, from]];
  for (const u of MOVE_SAMPLES) keys.push([u0 + u * (a - u0), from + moveCurve(u, 0.5, 0.5) * (to - from)]);
  keys.push([a, to], [1, to]);
  return keys.filter(([u], i, k) => !i || u > k[i - 1][0]);
}

/** pushFollow's knobs. A move = the fit's steps with no flat of gapMs or longer between them; a move of less than holdPos
 *  (pos) is creep: held. From his rabur3su project: the creep after the fit in his holds is at most 4.9 pos a move (the
 *  two stages of his pull out are 36 and 40); a trace with sd 2 noise on every frame makes at most 4.8 (sd 3: 4.3 at p90);
 *  a pull that strokes on the way out steps once a stroke (13 pos/s on 0.6 s strokes: 8 a step). minTravel: less than this
 *  left = nothing to follow. fitShare: the one-way fit must explain at least half the trace's spread (strokes with no
 *  trend: nothing one-way to follow). */
export const FOLLOW = Object.freeze({ stepMs: 25, gapMs: 150, holdPos: 6, minTravel: 10, fitShare: 0.5, tol: 0.5 });
/**
 * A Push in / Pull out over tracked motion (owner Dec 18: "they want to make strokes, not a single direction action"): the
 * trace cur over [t0, t1] made one-way toward `to` (isotonic fit, pool-adjacent-violators on 25 ms samples: weighted by
 * time), back-and-forth becomes holds, real moves stay where they happen; a move under FOLLOW.holdPos is creep and
 * held; its own start..end then mapped onto from..to. -> keys [[u, pos]] (as pushKeys) | null (the motion is
 * too small, flat or the other way: the plain push plays).
 */
export function pushFollow(cur, t0, t1, from, to) {
  const dir = Math.sign(to - from), F = FOLLOW, n = Math.floor((t1 - t0) / F.stepMs) + 1;
  if (!dir || !(n > 2) || !(cur?.length > 1)) return null;
  const T = Array.from({ length: n }, (_, k) => (k === n - 1 ? t1 : t0 + k * F.stepMs)), y = T.map((t) => posAt(cur, t));
  const f = antitonic(y.map((v) => -dir * v)).map((v) => -dir * v);   // the fit, one-way toward `to`
  const mean = y.reduce((s, v) => s + v, 0) / n, sst = y.reduce((s, v) => s + (v - mean) ** 2, 0), sse = y.reduce((s, v, k) => s + (v - f[k]) ** 2, 0);
  if (!(sst > 0) || sse > (1 - F.fitShare) * sst) return null;
  // the moves (steps closer than gapMs); one under holdPos is creep and held
  const d = f.slice(1).map((x, k) => Math.abs(x - f[k])), on = new Uint8Array(d.length);
  for (let a = 0; a < d.length; a++) {
    if (!d[a]) continue;
    let b = a, sum = d[a];
    for (let j = a + 1; j < d.length && (j - b) * F.stepMs < F.gapMs; j++) if (d[j]) { b = j; sum += d[j]; }
    if (sum >= F.holdPos) on.fill(1, a, b + 1);
    a = b;
  }
  const g = [0];
  for (let k = 0; k < d.length; k++) g.push(g[k] + (on[k] ? d[k] : 0));
  const travel = g[n - 1];
  if (travel < F.minTravel) return null;
  const u = T.map((t) => (t - t0) / (t1 - t0)), pos = g.map((x) => from + (x / travel) * (to - from)), keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  rdp(u, pos, keep, F.tol);
  return u.flatMap((x, k) => (keep[k] ? [[x, pos[k]]] : []));
}
/** The level the trace is at when t starts: its value at t (paw-r9nh: it was its last point at or before t, so an edge
 *  mid-stroke cut the stroke at its last turn: the hold / push started up to a half-stroke early). */
const levelAt = (cur, t) => Math.round(posAt(cur, t));

/**
 * The push for an untracked scene [a, b] with a Push in / Pull out or a Tie (knotting mode 'single') over it (tracking's
 * bridges): over [t0, t1] (its span, inside the scene) ONE push / pull (kind 'insertion' / 'pullout') from `from`
 * (params.from wins: the level the script is at before the scene) to its `to`, or one knot-in (push, pop, settle, held at
 * the tie: no pull-out); held at the start before t0 and at the end after t1. -> Script strictly inside (a, b).
 */
export function insertionScript(a, b, t0, t1, { kind = 'knotting', params = {}, from = 100, maxSpeed, minGapMs } = {}) {
  const s0 = t0, s1 = t1;
  t0 = Math.max(a, t0); t1 = Math.min(b, t1);
  if (!(t1 - t0 >= 3 * Math.max(1, minGapMs ?? DEFAULTS.minGapMs))) return [];
  const ctx = { maxSpeed, minGapMs };
  const push = isPushFx({ kind }), p = fxParams({ kind: push ? kind : 'knotting', params }), f = p.from ?? from, path = push && pathKeys(p.path);
  const piece = path ? pathPiece([{ at: t0, pos: f }], path, s0, s1, t0, t1)?.piece ?? [{ at: Math.round(t0), pos: Math.round(f) }] : push ? keysFx(pushKeys(p, f, p.to ?? f), t0, t1, ctx) : knotInFx([], t0, t1, { ...p, from: f, pullOut: 0 }, ctx);
  const out = [], put = (at, pos) => { at = Math.round(at); if (at > a && at < b && (!out.length || at > out[out.length - 1].at)) out.push({ at, pos }); };
  if (t0 > a + 1 || piece[0].at > a + 1) put(a + 1, piece[0].pos);
  for (const q of piece) put(q.at === a ? a + 1 : q.at === b ? b - 1 : q.at, q.pos);
  put(b - 1, piece[piece.length - 1].pos);
  return out;
}

/** A knotting's mode (paw-x11iy): a Tie's 'single', an Untie's 'unknot', else 'cycles' (a Knotting). */
export const knotMode = (p) => (['single', 'unknot'].includes(p?.mode) ? p.mode : 'cycles');

/** A pop of `travel` (pos) takes one frame (ctx.grid's; no grid: the 30 fps clock), at least minGap, and longer where the speed
 *  ceiling needs it, so it lands where its handle says (paw-ig235: in one frame the limiter, last, cut every pop at about 27 pos).
 *  + 1 ms: its two ends round apart. */
const popMs = (ctx, travel) => { const cap = ctx.maxSpeed ?? DEFAULTS.maxSpeed; return Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs, frameLen(ctx.grid) || 1000 / 30, cap > 0 ? (Math.abs(travel) * 1000) / cap + 1 : 0); };
/** ctx.grid: the pop (popAt, a share of [t0, t1]) on the start of its frame. */
const popOnFrame = (p, t0, t1, ctx) => (ctx.grid && t1 > t0 ? { ...p, popAt: (frameStartOf(t0 + clamp(p.popAt, 0.05, 1) * (t1 - t0), ctx.grid) - t0) / (t1 - t0) } : p);
/** Keys [[u, pos]] -> points over [t0, t1] (ms), none closer than minGap (the span's end always carries the last level). */
function keysFx(keys, t0, t1, ctx) {
  const span = t1 - t0, minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs), piece = [];
  for (const [u, pos] of keys) {
    const q = { at: Math.round(t0 + u * span), pos: clamp(Math.round(pos), 0, 100) };
    if (!piece.length || q.at - piece[piece.length - 1].at >= minGap) piece.push(q);
    else if (q.at === Math.round(t1)) piece[piece.length - 1] = q;
  }
  return piece;
}
/** A piece whose end lies off cur, with a point every 25 ms over its last (first) JOIN_MS there (paw-bmlb6.4): the join then takes those,
 *  where it took a whole hold between two points for its ramp. */
function holdEnds(cur, piece) {
  const n = piece.length - 1, a = piece[0]?.at, b = piece[n]?.at, off = (q) => Math.abs(q.pos - posAt(cur, q.at)) > 1;
  if (n < 1) return piece;
  const extra = [];
  for (let d = 25; d <= JOIN_MS; d += 25) { if (off(piece[0])) extra.push(a + d); if (off(piece[n])) extra.push(b - d); }
  const at = new Set(piece.map((q) => q.at));
  return [...piece, ...[...new Set(extra)].filter((t) => t > a && t < b && !at.has(t)).map((t) => ({ at: t, pos: Math.round(posAt(piece, t)) }))].sort((x, y) => x.at - y.at);
}
/** The trace at t1 and on (its first point at or after t1) / up to t0 (its last point at or before t0): never interpolated
 *  across the span's unheld points. A knot flagged `held` (finish.js: it borders a tied stretch) reads the held band there. */
const traceAfter = (cur, t) => cur[lowerBound(cur, t)]?.pos ?? posAt(cur, t);
const traceBefore = (cur, t) => cur[lowerBound(cur, t + 1) - 1]?.pos ?? posAt(cur, t);
/** The knot-in piece over [t0, t1] (ms): knotInKeys from p.from (null = the base at t0), pulled out onto the base at t1 (held:
 *  onto the tied stretch after it). */
function knotInFx(cur, t0, t1, p, ctx, held = false) {
  p = popOnFrame(p, t0, t1, ctx);
  const from = p.from ?? posAt(cur, t0);
  return keysFx(knotInKeys(p, from, popMs(ctx, p.press - p.lo) / (t1 - t0), cur.length ? (held ? traceAfter : posAt)(cur, t1) : from), t0, t1, ctx);
}

/** Unknot keys over the span: [[u, pos]]. Held at the tie (`tie`: knotOut, or where the tied trace is) until popAt - pull, the
 *  pull to the catch (knotIn; each of `tugs` tugs slips back in by tugAmp, over the pull's last 60 %), at popAt the pop out onto
 *  popTo in popU (share), the settle onto `to` over settle, held there to the end. */
export function unknotKeys(p, to, popU = 0.04, tie = p.knotOut) {
  const a = clamp(p.popAt, 0.05, 1), u0 = Math.max(0, a - clamp(p.pull, 0.05, 1)), n = Math.round(p.tugs), line = (w) => tie + w * (p.knotIn - tie);
  const keys = [[0, tie], [u0, tie]];
  for (let k = 0; k < n; k++) {   // a tug: pulled out along the line, then it slips back in
    const w0 = 0.4 + (0.6 * k) / n, w1 = 0.4 + (0.6 * (k + 1)) / n, wm = (w0 + w1) / 2;
    keys.push([u0 + w0 * (a - u0), line(w0)], [u0 + wm * (a - u0), Math.max(0, line(wm) - p.tugAmp)]);
  }
  const b = Math.min(1, a + popU), c = Math.min(1, b + Math.max(0, p.settle));
  keys.push([a, p.knotIn], [b, p.popTo], [c, to], [1, to]);
  return keys;
}

/** The unknot piece over [t0, t1] (ms): unknotKeys onto p.to (null = the trace at t1), from the tie (held: from where the tied
 *  stretch before it is, so no jump at the Untie). */
function unknotFx(cur, t0, t1, p, ctx, held = false) {
  p = popOnFrame(p, t0, t1, ctx);
  return keysFx(unknotKeys(p, p.to ?? posAt(cur, t1), popMs(ctx, p.popTo - p.knotIn) / (t1 - t0), held ? Math.round(traceBefore(cur, t0)) : p.knotOut), t0, t1, ctx);
}

/** Pool-adjacent-violators: the least-squares non-increasing fit of y. */
function antitonic(y) {
  const v = [], w = [];
  for (const x of y) {
    v.push(x); w.push(1);
    while (v.length > 1 && v[v.length - 2] < v[v.length - 1]) { const b = v.pop(), wb = w.pop(), a = v.pop(), wa = w.pop(); v.push((a * wa + b * wb) / (wa + wb)); w.push(wa + wb); }
  }
  return v.flatMap((x, i) => Array(w[i]).fill(x));
}
const pctl = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.round(q * (s.length - 1))]; };

/**
 * "Fit" for a single knot-in over [t0, t1]: the push / pop timing read off the tracked samples {t, v} (any scale or sign:
 * the direction is the trend's own, whichever monotone fit is closer). The span's samples get a monotone (isotonic) fit;
 * the push = where it moves from 5 % to 95 % of its travel, the pop = the largest drop over ~100 ms in the push's last third
 * when it is >= 15 % of the travel (else the arrival), settle = from there to 98 %. Levels are not read (the knot's one
 * level set stays): the track has no depth. -> {mode: 'single', push, popAt, settle} | null when the samples do not show
 * the push (travel < 15 % of the samples' p5..p95 over the span +-3 s, or < 5 samples).
 */
export function fitKnotIn(samples, t0, t1) {
  const r = monoFit(samples, t0, t1, 2 / 3);
  return r && { mode: 'single', popAt: r.popAt, push: r.move, settle: r.settle };
}

/**
 * "Fit" for an unknot over [t0, t1]: the pull / pop timing off the samples, the same monotone fit as fitKnotIn (either
 * sign) with the pop searched after the travel's first third (the pull is the slow part, the pop and the settle come
 * after it). -> {mode: 'unknot', pull, popAt, settle} | null. Levels are not read.
 */
export function fitKnotOut(samples, t0, t1) {
  const r = monoFit(samples, t0, t1, 1 / 3);
  return r && { mode: 'unknot', popAt: r.popAt, pull: r.move, settle: r.settle };
}

/** "Fit" for a Push in / Pull out over [t0, t1]: the timing off the samples, the same monotone fit with no
 *  pop (popAt = the arrival, 95 % of the travel). -> {push, popAt} | null. Levels are not read. */
export function fitInsertion(samples, t0, t1) {
  const r = monoFit(samples, t0, t1, null);
  return r && { push: r.move, popAt: r.popAt };
}

/** fitKnotIn / fitKnotOut: the monotone move over the span, its pop searched from `from` (share of the travel's time;
 *  null = no pop: the arrival). */
function monoFit(samples, t0, t1, from) {
  const T = samples?.t, V = samples?.v, span = t1 - t0;
  if (!T?.length || !(span > 0)) return null;
  const ts = [], xs = [], near = [];
  for (let i = 0; i < T.length; i++) {
    const x = V[i];
    if (x == null || x !== x) continue;
    if (T[i] >= t0 - 3000 && T[i] <= t1 + 3000) near.push(x);
    if (T[i] >= t0 && T[i] <= t1) { ts.push(T[i]); xs.push(x); }
  }
  if (xs.length < 5) return null;
  const sse = (f, y) => f.reduce((s, z, i) => s + (z - y[i]) ** 2, 0);
  const neg = xs.map((x) => -x), dn = antitonic(xs), up = antitonic(neg);   // up: the fit of -x (lower = deeper again)
  const flip = sse(up, neg) < sse(dn, xs), f = flip ? up : dn, x = flip ? neg : xs;
  const travel = f[0] - f[f.length - 1];
  const mean = x.reduce((s, z) => s + z, 0) / x.length, sst = x.reduce((s, z) => s + (z - mean) ** 2, 0);
  if (!(travel > 0) || travel < 0.15 * (pctl(near, 0.95) - pctl(near, 0.05)) || sse(f, x) > 0.5 * sst) return null;   // strokes, not a push
  const level = (q) => f[0] - q * travel;
  let iStart = 0;
  for (let i = 0; i < f.length; i++) if (f[i] >= level(0.05)) iStart = i;
  const iArrive = f.findIndex((z) => z <= level(0.95)), iRest = f.findIndex((z) => z <= level(0.98));
  const dt = (ts[ts.length - 1] - ts[0]) / Math.max(1, ts.length - 1), k = Math.max(1, Math.round(100 / (dt || 1)));
  let pop = -1, best = 0;
  for (let i = 0; i + k < x.length; i++) {
    if (from == null || ts[i] < ts[iStart] + from * (ts[iArrive] - ts[iStart]) || ts[i] > ts[iArrive]) continue;
    const d = x[i] - x[i + k];
    if (d > best) { best = d; pop = i; }
  }
  const hasPop = pop >= 0 && best >= 0.15 * travel, uOf = (t) => clamp((t - t0) / span, 0, 1), r2 = (v) => +v.toFixed(2);
  const popAt = clamp(uOf(hasPop ? ts[pop] : ts[iArrive]), 0.05, 1);
  return {
    popAt: r2(popAt), move: r2(clamp(popAt - uOf(ts[iStart]), 0.05, 1)),
    settle: r2(clamp(uOf(ts[Math.max(iRest, hasPop ? pop + k : iArrive)]) - popAt, 0, 0.5)),
  };
}

// ---- paw-r9nh: edges eased onto the trace, the strength envelope ----
/** The kinds whose strokes replace the trace's strokes on the same turns: eased in and out (crossfaded) over a half-stroke.
 *  The slow single moves (One knot, Unknot, a push / pull) start from the trace's level AT the edge (posAt)
 *  instead and hand back through the plan join (a crossfade would mix strokes into a monotone push); the rest ride on
 *  the trace (offsets, the orgasm's own edge ease) and are continuous at their edges already. An Autorange band (auto Reshape: its
 *  edges are the scene's, its band the contract) is not eased. */
const easesEdges = (e, p, cur, t0, t1) => (e.kind === 'shape' && !e.auto) || !!FX_KINDS[e.kind]?.ease || (e.kind === 'knotting' && knotMode(p) === 'cycles');
/** The ease at edge te: the base's half-stroke around te (no turns near: 300 ms) held to 150..800 ms, long enough that
 *  closing a gap of `gap` pos stays near the cap's half, at most a third of the span. */
function easeMs(cur, te, span, gap, cap) {
  const T = baseTurns(cur, te - 2000, te + 2000).map((x) => x.at), k = lowerBound(T, te + 1);
  const hs = k > 0 && k < T.length ? T[k] - T[k - 1] : 300;
  return Math.round(Math.min(span / 3, Math.max(clamp(hs, 150, 800), cap > 0 ? (3000 * gap) / cap : 0)));
}
/** The base's stroke travel at t over the span, 0..1 of its largest there (`follow`): the half-stroke containing t. */
function travelOf(cur, t0, t1) {
  const T = baseTurns(cur, t0 - 2000, t1 + 2000);
  const tr = T.slice(1).map((b, i) => ({ t0: T[i].at, t1: b.at, d: Math.abs(b.pos - T[i].pos) })), mx = Math.max(1, ...tr.filter((x) => x.t1 > t0 && x.t0 < t1).map((x) => x.d));
  return (t) => { const x = tr.find((s) => t >= s.t0 && t < s.t1); return x ? x.d / mx : 1; };
}
/**
 * out (the modifier applied to cur) seen through its weight over [t0, t1]: w = ease at the edges (easesEdges) x
 * envOf(u) x follow; result = cur + w (out - cur), rebuilt where w < 1 (where it is 1 the modifier's own points are
 * kept, so a flat strength only touches the two ease windows). Points: cur's and out's there plus samples of the ease,
 * nothing closer than minGap (out's points win, then cur's). Outside the span: out as it is.
 */
function blendFx(cur, out, e, p, ctx) {
  const t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at), span = t1 - t0;
  const flat = envIsFlat(e, p), amount = envOf(e, p);
  if (span <= 0) return out;
  const ease = easesEdges(e, p, cur, t0, t1);
  if (!ease && flat) return out;
  const cap = ctx.maxSpeed ?? DEFAULTS.maxSpeed, minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs);
  // (an edge at the trace's own start / end has nothing to join)
  const W0 = ease && t0 > cur[0].at ? easeMs(cur, t0, span, Math.abs(posAt(out, t0) - posAt(cur, t0)), cap) : 0;
  const W1 = ease && t1 < cur[cur.length - 1].at ? easeMs(cur, t1, span, Math.abs(posAt(out, t1) - posAt(cur, t1)), cap) : 0;
  const fol = p.follow > 0 ? travelOf(cur, t0, t1) : null;
  const w = (t) => (W0 > 0 ? smooth((t - t0) / W0) : 1) * (W1 > 0 ? smooth((t1 - t) / W1) : 1) * (flat ? 1 : clamp(amount((t - t0) / span), 0, 1) * (fol ? 1 - p.follow + p.follow * fol(t) : 1));
  const windows = flat ? [[t0, t0 + W0], [t1 - W1, t1]].filter(([a, b]) => b > a) : [[t0, t1]];
  let res = out;
  for (const [a, b] of windows) {
    const pts = [];
    for (const q of cur.slice(lowerBound(cur, a), lowerBound(cur, b + 1))) pts.push([q.at, 1]);
    for (const q of out.slice(lowerBound(out, a), lowerBound(out, b + 1))) pts.push([q.at, 2]);
    const n = Math.max(2, Math.min(12, Math.floor((b - a) / Math.max(minGap, 40))));
    for (let k = 0; k <= n; k++) pts.push([Math.round(a + ((b - a) * k) / n), k === 0 || k === n ? 3 : 0]);   // the window's ends always
    if (!flat) for (const [u] of envKeys(e.env) ?? []) pts.push([Math.round(t0 + u * span), 0]);   // a drawn curve's own keys
    pts.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    const keep = [];
    for (const q of pts) {
      const l = keep[keep.length - 1];
      if (!l || q[0] - l[0] >= minGap) keep.push(q);
      else if (q[1] > l[1] && keep.length > 1) keep[keep.length - 1] = q;
    }
    if (keep.length > 1 && keep[keep.length - 1][0] !== b) keep[keep.length - 1] = [b, 3];
    const piece = keep.map(([t]) => ({ at: t, pos: clamp(Math.round(posAt(cur, t) + w(t) * (posAt(res, t) - posAt(cur, t))), 0, 100) }));
    const i0 = lowerBound(res, a), i1 = lowerBound(res, b + 1), left = res.slice(0, i0), right = res.slice(i1);
    // the window's own ends yield to a neighbor closer than minGap (they lie on the lines either side: nothing moves)
    while (piece.length && left.length && piece[0].at - left[left.length - 1].at < minGap) piece.shift();
    while (piece.length && right.length && right[0].at - piece[piece.length - 1].at < minGap) piece.pop();
    res = [...left, ...piece, ...right];
  }
  return res;
}

function applyOne(cur, e, ctx) {
  if (cur.length < 2 || isPointFx(e) || FX_KINDS[e.kind]?.noEnv) return applyRaw(cur, e, ctx);
  let out = applyRaw(cur, e, ctx);
  if (out === cur) return cur;
  if (ctx.fit) out = ctx.fit(out);   // tied strokes (tiedOver): before the edges and the amount, which then blend toward what fits
  const p = fxParams(e);
  const only = onlyOf(e), t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  if (!only || !(t1 > t0)) return blendFx(cur, out, e, p, ctx);
  if (FX_KINDS[e.kind].whole) {   // paw-bmlb6: strokes made anew, over each picked stretch by itself (its ends are turns: nothing to ease)
    let s = cur;
    for (const [a, b] of picksOf(cur, t0, t1, only, true)) s = applyRaw(s, { ...e, t0: a, t1: b }, ctx);
    return s === cur ? cur : blendFx(cur, s, e, p, ctx);
  }
  // paw-bmlb6: on some strokes only; what the blend sampled again between them goes back to the trace's own points
  const { script, kept } = pickStrokes(cur, out, t0, t1, only, !!FX_KINDS[e.kind].moves);
  return script === cur ? cur : keepStrokes(cur, blendFx(cur, script, e, p, ctx), kept);
}

/**
 * paw-lx3yf: a modifier over tied strokes (finish.js tiedCtx: ctx.tied, ctx.tieHi). The knot is in: until the Untie pops it out the line
 * stays at the deep end, whatever lies over it. So each tied stretch is a script of its own to e: it reads the tied strokes only (never
 * those before the Tie or after the Untie, which a mean over a stroke, a smoothing or a shift in time would pull in), and where it comes
 * out further than the line under it and the tie, its strokes are moved back and squeezed until they fit, their shape kept. The stretch runs to the pop
 * where e plays after that knot, to the knot's span where it plays before (the knot then draws the rest). done: the ids of what played.
 * Not for a spurt (its kicks ride on the tied band, paw-mxn5j), a Push in / Pull out (its path says where it goes), a hand edit, a knot.
 */
function tiedOver(cur, e, ctx, done) {
  const out = applyOne(cur, e, ctx), K = FX_KINDS[e.kind];
  if (out === cur || !ctx.tied || isPointFx(e) || K.noEnv || isPushFx(e) || e.kind === 'knotting') return out;
  let res = out;
  for (const h of ctx.tied) {
    const from = h.in && done.has(h.in) ? h.popIn : h.a, to = h.out && done.has(h.out) ? h.popOut : h.b, i0 = lowerBound(cur, from), i1 = lowerBound(cur, to + 1);
    if (e.t1 <= from || e.t0 >= to || i1 - i0 < 2) continue;
    const own = cur.slice(i0, i1), F = own[0], L = own[own.length - 1], t0 = cur[0].at, t1 = cur[cur.length - 1].at;
    const ends = [e.t0, ...[h.a, h.b].filter((t) => t > from && t < to && t > e.t0 && t < e.t1), e.t1];   // the hold and the knots' own parts, each under its own line
    const fit = (s) => ends.slice(1).reduce((o, b, i) => fitUnder(o, own, ends[i], b, ctx.tieHi), s);
    const iso = applyOne([...(t0 < F.at ? [{ at: t0, pos: F.pos }] : []), ...own, ...(t1 > L.at ? [{ at: t1, pos: L.pos }] : [])], e, { ...ctx, fit });
    const part = iso.slice(lowerBound(iso, from), lowerBound(iso, to + 1));
    if (!(part[0]?.at <= F.at)) part.unshift({ at: F.at, pos: Math.round(posAt(iso, F.at)) });
    if (!(part[part.length - 1].at >= L.at)) part.push({ at: L.at, pos: Math.round(posAt(iso, L.at)) });
    res = [...res.slice(0, lowerBound(res, from)), ...part, ...res.slice(lowerBound(res, to + 1))];
  }
  return res;
}
/** s over [a, b] no further out than cur's own strokes there and `hi`: moved in until its furthest point is there, squeezed where that would
 *  take it under the deepest of the two (a slide keeps its strokes, a bigger stroke its shape); eased in and out over FIT_MS. */
const FIT_MS = 200;
function fitUnder(s, cur, a, b, hi) {
  const i0 = lowerBound(s, a), i1 = lowerBound(s, b + 1);
  if (i1 <= i0) return s;
  let mx = -Infinity, mn = Infinity, top = Math.max(hi, posAt(cur, a), posAt(cur, b));
  for (let i = i0; i < i1; i++) { mx = Math.max(mx, s[i].pos); mn = Math.min(mn, s[i].pos); }
  let low = Math.min(mn, posAt(cur, a), posAt(cur, b));
  for (let i = lowerBound(cur, a); cur[i]?.at <= b; i++) { top = Math.max(top, cur[i].pos); low = Math.min(low, cur[i].pos); }
  if (mx <= top) return s;
  const k = Math.min(1, (top - low) / Math.max(1, mx - mn)), R = Math.min(FIT_MS, (b - a) / 3), g = (t) => smooth((t - a) / R) * smooth((b - t) / R);
  return s.map((q, i) => (i < i0 || i >= i1 ? q : { at: q.at, pos: clamp(Math.round(q.pos + g(q.at) * (top - (mx - q.pos) * k - q.pos)), 0, top) }));
}

/** A slow move's piece over [t0, t1] in place of cur's points there. A piece that starts ON the trace joins it on the
 *  trace's own line (its first point yields to a closer base point; no cap test: the step is the trace's own -- the plan
 *  join dropped it on fast tracked strokes, so an idle became a 10 s ramp from the last turn); one that starts off it
 *  (an Unknot at its tie, a set `from`) and the end join go through the plan join (the piece's side yields to the cap). */
export function spliceOn(cur, piece, t0, t1, ctx) {
  const jo = { maxSpeed: ctx.maxSpeed ?? DEFAULTS.maxSpeed, minGapMs: Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs), windowMs: ctx.blendMs ?? DEFAULTS.blendMs };
  const left = cur.slice(0, lowerBound(cur, t0)), right = cur.slice(lowerBound(cur, t1 + 1));
  let p = piece.slice();
  if (p.length && Math.abs(p[0].pos - posAt(cur, p[0].at)) <= 1) { while (p.length > 1 && left.length && p[0].at - left[left.length - 1].at < jo.minGapMs) p.shift(); }
  else p = p.slice(joinPlan(left, p, { ...jo, lockLeft: true }).dropRight);
  const r = joinPlan(p, right, { ...jo, lockRight: true });
  return [...left, ...p.slice(0, p.length - r.dropLeft), ...right];
}

/**
 * ctx with what e's numbers follow over its span of cur: strengthAt(t) -> its strength's multiplier there (paw-5q927), driven {key: t -> the
 * number there, held to its schema} for the others (paramsAt). Nothing follows, or nothing to read yet: ctx as it was.
 */
function drivenCtx(cur, e, ctx) {
  if (!e.drive && !e.params?.strengthFrom) return ctx;
  const D = driveOf(e), K = FX_KINDS[e.kind], t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  if (!(t1 > t0)) return ctx;
  const p = fxParams(e), driven = {};
  let strengthAt = null;
  for (const [key, d] of Object.entries(D)) {
    const f = followOf(e, p, K, cur, t0, t1, ctx, key)?.at, s = K.schema.find((x) => x.key === key), v = p[key], z = zeroOf(e.kind, key);
    if (!f || !s || v == null) continue;
    if (d.old) { strengthAt = f; continue; }
    const m = K.flows ? overTurns(f, cur, t0, t1) : f;
    // the strength as a multiplier still, its product held to the schema: some kinds scale more than the one number with it
    if (key === K.strength?.key) strengthAt = v === z ? m : (t) => (clamp(z + (v - z) * m(t), s.min, s.max) - z) / (v - z);
    else driven[key] = (t) => { const x = clamp(z + (v - z) * m(t), s.min, s.max); return s.type === 'int' ? Math.round(x) : x; };
  }
  return { ...ctx, ...(strengthAt ? { strengthAt } : {}), ...(Object.keys(driven).length ? { driven } : {}) };
}

function applyRaw(cur, e, ctx) {
  if (cur.length < 2) return cur;
  ctx = drivenCtx(cur, e, ctx);
  if (e.kind === 'spurt') return spurtFx(cur, e, e.marker ?? fxParams(e), ctx);
  // a throb / wink under no Throbbing / Winking: one pulse of its own shape on its frame, on the strokes as they are
  if (isPointFx(e)) return throbFx(cur, { ...e, t0: e.t0 - 1, t1: e.t0 + 1, kids: [e.t0] }, { ...fxParams(e), mix: 100 }, ctx);
  if (PULSED.has(e.kind)) return throbFx(cur, e, fxParams(e), ctx);
  if (e.kind === 'orgasm') return orgasmFx(cur, e, fxParams(e), ctx);
  if (FX_KINDS[e.kind]?.atCut) return FX_KINDS[e.kind].apply(cur, e.t0, e.t1, fxParams(e), ctx, e);
  // only where the base has motion: the span clipped to the base's own extent
  const t0 = Math.max(Math.round(e.t0), cur[0].at), t1 = Math.min(Math.round(e.t1), cur[cur.length - 1].at);
  const i0 = lowerBound(cur, t0), i1 = lowerBound(cur, t1 + 1);
  if (t1 <= t0) return cur;
  const p = fxParams(e);
  if (FX_KINDS[e.kind]?.apply) return FX_KINDS[e.kind].apply(cur, t0, t1, p, ctx, e);
  // paw-7p1h: a knot's pop keeps its time when the span is clipped to the base (popAt is a share of the span as placed)
  if (e.kind === 'knotting' && (t0 !== Math.round(e.t0) || t1 !== Math.round(e.t1))) p.popAt = clamp((e.t0 + p.popAt * (e.t1 - e.t0) - t0) / (t1 - t0), 0.05, 1);
  // one knot: a slow push may leave no base point inside the span
  const mode = e.kind === 'knotting' ? knotMode(p) : null;
  if (isPushFx(e)) {
    const path = pathKeys(p.path), k = path && pathPiece(cur, path, e.t0, e.t1, t0, t1);
    if (path) return k ? spliceOn(cur, k.piece, k.t0, k.t1, ctx) : cur;   // paw-bmlb6.1: his dots
    // (a followed move's keys are dense at its corners: the limiter thins them keeping the corners, keysFx would drop them)
    const { keys, followed } = pushNow(cur, e, p, t0, t1);
    return spliceOn(cur, holdEnds(cur, keysFx(keys, t0, t1, followed ? { ...ctx, minGapMs: 1 } : ctx)), t0, t1, ctx);
  }
  if (mode === 'single' || mode === 'unknot') return spliceOn(cur, (mode === 'single' ? knotInFx : unknotFx)(cur, t0, t1, p, ctx, !!e.held), t0, t1, ctx);
  if (e.kind === 'knotting') {   // paw-x11iy: before the point guard below: a sparse base (a hold, a baked script) gets its cycles too
    const cp = Object.fromEntries(Object.entries(p).filter(([k]) => !KNOT_IN_KEYS.has(k) && !ENV_KEYS.has(k)));
    // popSpeed 0: no pop allowance above the device's cap (paw-xu4v; the limiter holds it there anyway)
    const r = resolveSegment({ kind: 'knotting', recipe: KNOT_RECIPE, params: { ...cp, timing: 'auto', popSpeed: 0 } });
    // paw-x11iy: real strokes only (lib/edit/strokes.js strokeTurnsIn: a wiggle under 10 % of its stretch's travel is no turn;
    // the context either side only times the first and last cycle, so big strokes next door never hide small ones)
    // ponytail: a wiggle on a push shallower than ~60 (10 % of its travel under the wiggle) or a noisy hold in the span still
    // makes cycles, as master's every base turn did; amplitude alone can't tell it from a small real stroke. Upgrade: a
    // confidence gate on the tracked points.
    const turns = strokeTurnsIn(cur, t0, t1, CONTEXT_MS);
    const piece = r.gen(t0, t1, r.params, { ...ctx, ...(ctx.driven ? { levelsAt: (t) => paramsAt({}, ctx, t) } : {}), seed: hashSeed(ctx.seed ?? 0, e.id ?? `${e.kind}@${e.t0}`), turns });
    return applyPlan(cur, { segments: [{ id: e.id, t0, t1 }], script: piece }, ctx);
  }
  if (i1 - i0 < 2) return cur;
  const pts = cur.slice(i0, i1), piece = shapeFx(pts, p, ctx, t0, t1);
  return piece === pts ? cur : [...cur.slice(0, i0), ...piece, ...cur.slice(i1)];
}

/** Points of reg (its ends kept) at least minGap apart: in a cluster the point reaching furthest from the one kept before
 *  it wins (a turn survives, lib/edit thinMinGap 'extreme'); the end of a hold too close to the next point moves back
 *  along the hold instead (a throb's dip or a spurt's swing stays on its time, its approach starts earlier). */
function thinGaps(reg, minGap) {
  if (reg.length < 3) return reg;
  const kept = [reg[0]], last = reg[reg.length - 1];
  for (let k = 1; k < reg.length - 1; k++) {
    const a = reg[k], l = kept[kept.length - 1], pp = kept[kept.length - 2];
    if (a.at - l.at >= minGap) kept.push(a);
    else if (pp && l.pos === pp.pos && a.pos !== l.pos && a.at - pp.at >= 2 * minGap) kept.splice(-1, 1, { at: a.at - minGap, pos: l.pos }, a);
    else if (pp && Math.sign(a.pos - pp.pos) === Math.sign(l.pos - pp.pos) && Math.abs(a.pos - pp.pos) > Math.abs(l.pos - pp.pos)) kept[kept.length - 1] = a;
  }
  while (kept.length > 1 && last.at - kept[kept.length - 1].at < minGap) kept.pop();
  kept.push(last);
  return kept;
}
/** The script backward in time (negated times): lib/gen limitSpeed run on it pulls toward the point after. */
const mirror = (s) => s.map((a) => ({ at: -a.at, pos: a.pos })).reverse();

/**
 * The one limiter, last (paw-xu4v): over every run of points the modifiers changed (the base's own points either side
 * are its anchors and never move), points closer than ctx.minGapMs thinned (thinGaps), then every step held to
 * ctx.maxSpeed by pulling positions toward the point before (lib/gen limitSpeed, the pull Review's Limit speed uses;
 * forward up to the right anchor) and then toward the point after (backward from it). Times stay; amplitude gives way
 * (inside the run the base's own too-fast strokes too).
 */
function limitSpans(base, out, ctx) {
  const cap = ctx.maxSpeed ?? DEFAULTS.maxSpeed, minGap = Math.max(1, ctx.minGapMs ?? DEFAULTS.minGapMs), orig = new Set(base), res = [];
  for (let i = 0; i < out.length;) {
    if (orig.has(out[i])) { res.push(out[i++]); continue; }
    let j = i;
    while (j < out.length && !orig.has(out[j])) j++;
    const l = i > 0 ? 1 : 0, r = j < out.length ? 1 : 0;
    let reg = thinGaps(out.slice(i - l, j + r), minGap);
    if (cap > 0) {   // forward up to (not onto) the right anchor, then backward from it
      const f = limitSpeed(r ? reg.slice(0, -1) : reg, cap);
      reg = mirror(limitSpeed(mirror(r ? [...f, reg[reg.length - 1]] : f), cap));
    }
    res.push(...reg.slice(l, reg.length - r));
    i = j;
  }
  return res;
}

/** paw-68kqx: the share of effect e's change (mean |dpos| over its span, every 10 ms, at most 20k samples) the device's limits
 *  take back (limitSpans with ctx, as applyFx runs it). base: the script under it. -> 0..1 (0: it changes nothing). */
export function limitedShare(base, e, ctx = {}) {
  if (!Array.isArray(base) || base.length < 2 || !e) return 0;
  const sub = base.slice(Math.max(0, lowerBound(base, e.t0 - FX_PAD) - 2), lowerBound(base, e.t1 + FX_PAD + 1) + 2), raw = applyOne(sub, e, ctx);
  if (raw === sub) return 0;
  const lim = limitSpans(sub, raw, ctx), t0 = Math.max(e.t0, sub[0].at), t1 = Math.min(e.t1, sub[sub.length - 1].at);
  let made = 0, lost = 0;
  for (let t = t0, dt = Math.max(10, (t1 - t0) / 20000); t <= t1; t += dt) { const r = posAt(raw, t); made += Math.abs(r - posAt(sub, t)); lost += Math.abs(posAt(lim, t) - r); }
  return made > 0 ? Math.min(1, lost / made) : 0;
}

/**
 * base (a Script: the tracked points) + effects -> Script. Each live effect (liveFx order) works on the result of the
 * ones before it, inside its own span only; then the one limiter (limitSpans). ctx: { seed, maxSpeed, minGapMs, blendMs }
 * as in lib/gen (lib/finish.js fxCtxOf: the realistic ceiling).
 */
export function applyFx(base, fx, ctx = {}, after = null) {
  const L = after ? [...liveFx(fx), ...liveFx(after)] : liveFx(fx);   // `after`: a second layer applied on top (finish.js: joins, then doc.fx)
  if (!L.length || !Array.isArray(base)) return base;
  // paw-1292.4: by clusters (fxClusters: modifiers whose reach overlaps), each on its own padded slice of the base, spliced
  // once: the cost is O(points) for the splice plus O(points under the modifiers), not O(points x modifiers)
  // a drag changes one modifier: the other clusters come back from the last call on this same base (clusterMemo)
  const n = base.length, parts = [], k = ctxKey(ctx), was = clusterMemo.get(base), now = [];
  // a spurt's parent (orgasmOf) from every effect given, a muted orgasm too (it is not in L)
  const all = [...(Array.isArray(fx) ? fx : []), ...(Array.isArray(after) ? after : [])], og = new Map(), kids = new Map();
  for (const e of L) if (isPointFx(e)) { const o = orgasmOf(all, e); og.set(e, o); if (o && PULSED.has(o.kind)) kids.set(o, [...(kids.get(o) || []), e.t0]); }
  // each cluster's slice of the base; clusters whose slices touch (sparse points: the 2 extra on each side reach far) are one
  const cs = [];
  for (const c of fxClusters(L)) {
    const a = Math.max(0, lowerBound(base, c.t0 - FX_PAD) - 2), b = Math.min(n, lowerBound(base, c.t1 + FX_PAD + 1) + 2), p = cs[cs.length - 1];
    if (p && a < p.b) { p.b = Math.max(p.b, b); p.ix.push(...c.ix); } else cs.push({ a, b, ix: c.ix });
  }
  let from = 0;
  for (const { a, b, ix } of cs) {
    const c = { list: ix.sort((i, j) => i - j).map((i) => L[i]) }, par = c.list.map((e) => og.get(e) ?? null);   // par: a muted parent is not in the list
    let hit = was?.k === k ? was.list.find((m) => m.a === a && m.b === b && m.list.length === c.list.length && m.list.every((e, i) => sameFx(e, c.list[i]) && m.par[i] === par[i])) : null;
    if (!hit) {
      const sub = base.slice(a, b);
      let out = sub;
      // a spurt inside an orgasm is its marker: the orgasm's spurt shape, its own velocity (paw-d1g7), applied after the orgasm
      // (on its t0 it may be listed first)
      const ix = new Map(c.list.map((e, i) => [e, i])), done = new Set();
      const at = (e) => (ix.has(og.get(e)) ? Math.max(ix.get(e), ix.get(og.get(e)) + 0.5) : ix.get(e));
      for (const e of [...c.list].sort((a, b) => at(a) - at(b))) {
        const o = og.get(e);
        if (o && PULSED.has(o.kind)) continue;   // a throb / wink under its Throbbing / Winking: the parent plays it (kids)
        out = tiedOver(out, o ? { ...e, marker: markerParams(e, o, o.drive && out.length > 1 ? paramsAt(fxParams(o), drivenCtx(out, o, ctx), e.t0) : undefined) } : kids.has(e) ? { ...e, kids: kids.get(e) } : e, ctx, done);
        done.add(e.id);
      }
      hit = { a, b, list: c.list, par, out: out === sub ? null : limitSpans(sub, out, ctx) };
    }
    now.push(hit);
    if (!hit.out) continue;
    parts.push(base.slice(from, a), hit.out);
    from = b;
  }
  clusterMemo.set(base, { k, list: now });
  if (!parts.length) return base;
  parts.push(base.slice(from));
  return [].concat(...parts);
}
const clusterMemo = new WeakMap();
/** The same modifier for the memo: the same object, or the same virtual one (finish.js makes the joins anew each call; a Join
 *  reads its two shots' bounds a0 / b1 too). */
const sameFx = (a, b) => a === b || (!!a.virtual && !!b.virtual && a.id === b.id && a.t0 === b.t0 && a.t1 === b.t1 && a.a0 === b.a0 && a.b1 === b.b1 && JSON.stringify(a.params) === JSON.stringify(b.params));
/** Context a modifier may read around its span (turns for timing, a join's bands, the limiter's anchors): every kind looks
 *  at most this far outside its [t0, t1] (join REACH 4000, knot CONTEXT_MS 3000). */
export const FX_PAD = 6000;
/** L (liveFx order) -> clusters [{t0, t1, list}] of the modifiers whose padded spans overlap (2 x FX_PAD: their slices would
 *  share points), each list in L's order (the stack order), the clusters by time. */
export function fxClusters(L) {
  const idx = L.map((e, i) => i).sort((i, j) => L[i].t0 - L[j].t0 || i - j), out = [];
  for (const i of idx) {
    const e = L[i], c = out[out.length - 1];
    if (c && e.t0 - 2 * FX_PAD <= c.t1) { c.t1 = Math.max(c.t1, e.t1); c.ix.push(i); }
    else out.push({ t0: e.t0, t1: e.t1, ix: [i] });
  }
  return out.map((c) => ({ t0: c.t0, t1: c.t1, ix: c.ix, list: c.ix.sort((i, j) => i - j).map((i) => L[i]) }));
}

// ---- cached views for the UI: a tracker ghost seen through the effects layer (lanes draw it, Accept takes it) ----
// paw-7p1h: + the player's frame (throbs and knot pops land on frames: a result from before the clock loaded is stale)
// paw-5q927: + the runs a strength following a part reads (ctx.partsId)
const ctxKey = (ctx) => `${ctx.seed ?? 0}|${ctx.maxSpeed ?? ''}|${ctx.minGapMs ?? ''}|${ctx.blendMs ?? ''}|${frameLen(ctx.grid)}|${ctx.partsId ?? ''}|${ctx.rawId ?? ''}|${ctx.tied ? JSON.stringify([ctx.tied, ctx.tieHi]) : ''}`;

// ---- the axis's own points through the layer: a live ghost until Flatten bakes it (paw-x7w7: no Shift+A) ----
/** After a bake over range (null = everywhere): the live effects reaching into it get `baked: true` (drawn hollow,
 *  skipped by applyFx; clear the flag to un-bake). The range is half-open [t0, t1), as Flatten writes it (paw-7p1h: an
 *  effect on the next shot, starting on t1, is not in it). -> fx list (the same array when nothing changes). */
export function markBaked(fx, range = null) {
  const inR = (e) => !range || (e.t1 > range.t0 && e.t0 < range.t1) || (e.t0 === e.t1 && e.t0 === range.t0);
  const ids = new Set(liveFx(fx).filter(inR).map((e) => e.id));
  return ids.size ? fx.map((e) => (ids.has(e.id) ? { ...e, baked: true } : e)) : fx;
}
