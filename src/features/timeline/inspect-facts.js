// inspect-facts.js -- the Inspector's numbers (paw-igadz), from what plays: the final script (lib/finish.js finalOf, which gives the
// same array back until something changes it), for the one item shown. Cached per script and span, so a repaint or a click on
// the same item costs nothing and an edit recomputes only the item in view. Pure.
import { tempoOf } from '../../lib/analyze/stats.js';
import { lowerBound } from '../../lib/core/script.js';
import { hasIn } from '../../lib/script-of.js';
import { shotKind, shotEnding, heldSpansIn, idleSpansIn } from './read.js';
import { stretches, shotLabel } from './shots.js';

const memo = new WeakMap();   // script -> Map(key -> result)
function cached(script, key, make) {
  let m = memo.get(script);
  if (!m) memo.set(script, (m = new Map()));
  if (!m.has(key)) { m.set(key, make()); if (m.size > 64) m.delete(m.keys().next().value); }
  return m.get(key);
}

/** The numbers of [t0, t1] (ms): {strokes (full cycles), spm (per minute over the span), deepest (the lowest pos reached, 0 =
 *  deepest; null: no point), fastest (pos units/s): stats.js tempoOf, as Points and Statistics; unreachable: [at] (the points a segment over maxSpeed runs into)}. */
export function numbersOf(script = [], t0 = 0, t1 = Infinity, maxSpeed = Infinity) {
  return cached(script, `${t0}|${t1}|${maxSpeed}`, () => {
    const i0 = lowerBound(script, t0), i1 = lowerBound(script, Math.floor(t1) + 1), unreachable = [];
    let deepest = null;
    for (let i = i0; i < i1; i++) {
      const p = script[i], q = script[i - 1];
      if (deepest == null || p.pos < deepest) deepest = p.pos;
      if (i > i0 && p.at > q.at && (Math.abs(p.pos - q.pos) * 1000) / (p.at - q.at) > maxSpeed) unreachable.push(p.at);
    }
    if (i1 - i0 < 2) return { strokes: 0, spm: null, deepest, fastest: null, unreachable };
    const s = tempoOf(script, t0, t1);
    return { strokes: Math.round(s.cycles), spm: s.spm, deepest, fastest: s.peak, unreachable };
  });
}

/** Of the times ats, those that are points of script (his own: what a selection can light up). */
export function ownOf(ats, script = []) {
  if (!ats.length) return ats;
  const have = new Set(script.map((a) => a.at));
  return ats.filter((t) => have.has(t));
}

/** The project at a glance: numbersOf the whole video, plus scripted (the share of its length in shots that play points; no
 *  shots: first to last point) and untracked (the shots, not cutaways, where nothing plays yet: indices). */
export function overviewOf(script = [], shots = [], dur = 0, maxSpeed = Infinity) {
  const end = dur || script.at(-1)?.at || 0;
  return cached(script, `ov|${end}|${maxSpeed}|${shotsKey(shots)}`, () => {
    const n = numbersOf(script, 0, end, maxSpeed), untracked = [];
    let played = 0;
    shots.forEach((s, i) => { if (hasIn(script, s.start_ms, s.end_ms)) played += Math.min(s.end_ms, end) - s.start_ms; else if (!s.cutaway) untracked.push(i); });
    if (!shots.length && script.length > 1) played = script.at(-1).at - script[0].at;
    return { ...n, dur: end, scripted: end > 0 ? Math.min(1, played / end) : 0, untracked };
  });
}
/** Publish's line for the shots where nothing plays: 'No script on shots 2, 4 to 6' ('' = none). Left out: the shots that are meant to be
 *  empty (a cutaway, blank, a still, an intro / outro / after / idle, his pick or the guess, and one with an idle or a held action
 *  such as Presenting in it). script: the final script; T: the timeline (read.js). */
export function noScriptLine(script, T) {
  const shots = T?.shots || [], out = shots.flatMap((s, i) => (hasIn(script || [], s.start_ms, s.end_ms) || s.cutaway || s.kind === 'still' || shotKind(T, i) || shotEnding(T, i)
    || heldSpansIn(T, s.start_ms, s.end_ms).length || idleSpansIn(T, s.start_ms, s.end_ms).length ? [] : [i]));
  if (!out.length) return '';
  const runs = stretches(out).map(([a, b]) => `${shotLabel(shots, a)}${b > a ? ` to ${shotLabel(shots, b)}` : ''}`), more = runs.length - 8;
  return `No script on shot${out.length > 1 ? 's' : ''} ${runs.slice(0, 8).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}
const keys = new WeakMap();
const shotsKey = (shots) => { let k = keys.get(shots); if (k == null) keys.set(shots, (k = shots.map((s) => `${s.start_ms}-${s.end_ms}${s.cutaway ? 'c' : ''}`).join(','))); return k; };
