// fx-groups.js -- the modifiers by what they do, with the words a search finds them by: the Modifiers panel's groups and the Shift+A menu's,
// one table for both. Apart from fx-looks.js so that families.js can read it (fx-looks reads families through the finishing chain).
import { FX_KINDS } from './fx.js';

/** What the looks do, in the panel's order. */
export const GROUPS = Object.freeze([
  { id: 'texture', label: 'On each stroke' }, { id: 'pulse', label: 'Pulses' }, { id: 'knot', label: 'Knot' }, { id: 'inout', label: 'In and out' },
  { id: 'cum', label: 'Climax' }, { id: 'shape', label: 'Stroke shape' }, { id: 'depth', label: 'Depth' }, { id: 'timing', label: 'Timing' },
]);
/** The FX_KINDS kind a look kind is stored as. */
export function fxKindOf(kind) { return kind === 'tie' || kind === 'untie' ? 'knotting' : kind; }
/** Every kind with looks: its group and the other words the search finds it by. Order = the panel's, inside its group. */
const K = (group, words, label) => ({ group, words, label });
export const LOOK_KINDS = Object.freeze(Object.fromEntries(Object.entries({
  wriggle: K('texture', 'wiggle, tongue, licking, rimming, blowjob, slip'), flick: K('texture', 'tongue, lick, rebound, bounce'), slap: K('texture', 'hips, impact, bounce, clap'),
  bumping: K('texture', 'knot, hit, thrust, impact'), shudder: K('texture', 'shake, shiver, tremble, turn, quiver'), grind: K('texture', 'small strokes, rub, deep, tease, circle, stay deep'), tremolo: K('texture', 'shake, vibrate, vibration, buzz, jitter'),
  throbbing: K('pulse', 'throb, twitch, pulse, heartbeat, beat'), winking: K('pulse', 'wink, pucker, clench, anus, vulva'),
  throb: K('pulse', 'pulse, twitch, heartbeat, moment'), wink: K('pulse', 'clench, pucker, moment'),
  knotting: K('knot', 'knot, cycles, pop'), tie: K('knot', 'knot in, pop, stuck', 'Tie'), untie: K('knot', 'knot out, pull, tug', 'Untie'),
  insertion: K('inout', 'insert, penetrate, enter, push, push in'), pullout: K('inout', 'withdraw, exit, leave, pull, pull out'),
  orgasm: K('cum', 'cum, cumming, climax, cumshot'), spurt: K('cum', 'cum, cumshot, orgasm, kick, moment'),
  match: K('shape', 'same, alike, uniform, copy, like this, bounce, similar'), shape: K('shape', 'ease, dwell, hold, pause, curve, fast in slow out, depth range'), smooth: K('shape', 'soften, clean, jitter, denoise, wobble'), speedLimit: K('shape', 'cap, slow, fast, slower, maximum speed'),
  amplitude: K('depth', 'scale, size, intensity, stronger, weaker, strength, smaller, bigger, stroke size, build-up'), offset: K('depth', 'move, shift, deeper, shallower, depth offset'), nudge: K('depth', 'one turn, by hand, fix'),
  double: K('timing', 'faster, twice, tempo, split'), halve: K('timing', 'slower, half, tempo, merge'), timeShift: K('timing', 'delay, lag, early, late, sync, earlier, later'), humanize: K('timing', 'random, loose, natural, vary, variation'),
}).filter(([k]) => FX_KINDS[fxKindOf(k)])));   // one lib/fx.js does not have yet comes in when it does
