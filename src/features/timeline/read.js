// read.js -- the one timeline read: what every reader asks about a shot, answered from the marks and the shots.
// Pure. Every function takes the timeline context T (the plan's shared definitions; app.doc.timeline / state.svelte.js
// timelineOf in the app, test/timeline-fixtures.mjs T in tests). Exports:
//   runs       actionRuns(T) [[lo, hi]], runOf(T, i) (the same array), shotBase(T, i), shotRoles(T, i) (who gives, paw-85px)
//   parts      actionParts(T) (T with a shot that holds more than one action cut at them: what a reader over a span reads, paw-t09g)
//   acts       shotActs(T, i) (entries), shotActIds(T, i), shotActSpans(T, i), runDescribe(T, i)
//   the shot   shotView(T, i) ('internal' | 'offscreen' | 'cutaway' | 'blank' | null), shotCarried, shotKind, shotFill, shotSkip
//   ending     markEnding(T, i) (marked), endingAuto(T) (derived, per shot), shotEnding(T, i) (marked, else derived)
//   spans      repositionsIn(T, t0, t1), idleSpansIn(T, t0, t1), heldSpansIn(T, t0, t1), tagSpansOf(T, manual) (the span labels Track sends), tiedSpans(T)
// An action run = consecutive shots whose middles lie in the same base span (a split base starts a new one; a shot under no base
// is its own run). The per-shot answers are worked out once per T (cached on T.shots with the other
// inputs compared by identity), so a reader asking per shot pays nothing extra.
import { baseSpans, repositions } from './marks.js';
import { markTags, behaviorOf, sameAction, NAMED } from './families.js';
import { TAG, autoTags, sceneTags, ownTags } from './acts.js';
import { swappedRoles } from './paths.js';
import { addSpan } from '../../lib/runs.js';
import { MIN_SHOT_MS } from './scenes.js';
import { knotMode, isPushFx } from '../../lib/fx.js';

/** @typedef {{shots: object[], marks: object[], detail: {shape?: string, sens?: number, spans: object[]}, fx: object[], dur: number}} Timeline */

const ORDER = Object.fromEntries(Object.keys(TAG).map((id, i) => [id, i]));
const isWW = (id) => TAG[id]?.cat === 'where' || TAG[id]?.cat === 'what';
const idOf = (e) => (typeof e === 'string' ? e : e?.id);
const mid = (s) => (s.start_ms + s.end_ms) / 2;
const over = (a, s) => a.t0 <= mid(s) && mid(s) < a.t1;
const arr = (v) => (Array.isArray(v) ? v : []);
/** paw-t09g: the base span that says what [t0, t1) is: the one at its middle, except where an Idle or nothing is there and an action
 *  holds another part of it (the longest; shorter than an action can be drawn: one reaching past its cut, not this span's). */
function baseOver(spans, t0, t1) {
  const m = (t0 + t1) / 2, at = spans.find((b) => b.t0 <= m && m < b.t1) ?? null;
  if (at && behaviorOf(at.mark) !== 'idle') return at;
  let best = at, most = MIN_SHOT_MS;
  for (const b of spans) { const n = Math.min(b.t1, t1) - Math.max(b.t0, t0); if (n >= most && behaviorOf(b.mark) !== 'idle') { most = n + 1; best = b; } }
  return best;
}
/** Shot s's part in [t0, t1); all of it when they do not meet. */
const partIn = (s, t0, t1) => { const a = Math.max(s.start_ms, t0), b = Math.min(s.end_ms, t1); return b > a ? [a, b] : [s.start_ms, s.end_ms]; };
/** Does a tag entry meet shot s (a span: overlaps it; acts.js sceneTags for a where / what)? */
const meets = (e, s) => typeof e === 'string' || (e.t1 > s.start_ms && e.t0 < s.end_ms);

const CTX = new WeakMap();
/** The per-T working: base spans, each shot's base / run, the act entries of each run. */
function ctx(T) {
  const shots = arr(T.shots), c = CTX.get(shots);
  if (c && c.marks === T.marks && c.fx === T.fx && c.dur === T.dur) return c;
  const marks = arr(T.marks), spans = baseSpans(marks, T.dur);
  // an Idle at the middle gives way to an action elsewhere in the shot; a bare middle stays bare (no action run reaches over it)
  const base = shots.map((s) => (spans.some((b) => over(b, s)) ? baseOver(spans, s.start_ms, s.end_ms) : null));
  return keep(T, shots, spans, base);
}
/** The working of T's shots under base spans `spans`, base[i] = what shot i reads as, kept on the shots. */
function keep(T, shots, spans, base) {
  const runs = [], runOf = [];
  shots.forEach((s, i) => {
    if (i && base[i] && base[i] === base[i - 1]) runs[runs.length - 1][1] = i; else runs.push([i, i]);
    runOf[i] = runs[runs.length - 1];
  });
  const n = { marks: T.marks, fx: T.fx, dur: T.dur, shots, spans, base, runs, runOf, acts: new Map(), ending: null };
  CTX.set(shots, n);
  return n;
}

const RESTS = new Set(['idle', 'positioning']);
/** Do bases a and b read the same (one action marked twice, with the same band)? */
const asOne = (a, b) => a === b || (!!a && !!b && sameAction(a.mark, b.mark) && ['range', 'tease'].every((k) => JSON.stringify(a.mark[k]) === JSON.stringify(b.mark[k])));
/** Shot s (it reads as base `at`) in the parts its actions make -> [{t0, base}], or null when one action holds it as it reads: a part
 *  starts where another action, or the same one with a band of its own, does; an Idle, a move or an unmarked stretch goes with the
 *  action beside it. A shot no mark holds at its middle: every stretch is a part (the unmarked ones read what Describe found, as
 *  the shot does). */
function partsOf(spans, s, at) {
  if (s.cutaway || s.kind === 'blank') return null;   // the bridge plays these whole
  const parts = [], acts = (b) => !!b && !RESTS.has(behaviorOf(b.mark));
  let t = s.start_ms;
  const put = (t1, b) => {   // shorter than an action can be drawn: one reaching past its cut
    if (t1 - t >= MIN_SHOT_MS && (acts(b) || !at) && (!parts.length || !asOne(parts.at(-1).base, b))) parts.push({ t0: parts.length ? t : s.start_ms, base: b });
    t = Math.max(t, t1);
  };
  for (const b of spans) if (b.t1 > s.start_ms && b.t0 < s.end_ms) { put(b.t0, null); put(Math.min(b.t1, s.end_ms), b); }
  put(s.end_ms, null);
  return parts.some((p) => acts(p.base)) && (parts.length > 1 || !asOne(parts[0].base, at)) ? parts : null;
}
/** paw-t09g: T as whatever works on a span reads it (Autorange, fusion): each shot that holds more than one action cut into its parts
 *  (partsOf), so every per-shot answer below is that part's own. T itself when no shot needs it. `of` = the shot (its index in T.shots) of each part. */
export function actionParts(T) {
  if (!T?.shots?.length) return T;
  const c = ctx(T);
  if (c.parts === undefined) {
    const shots = [], base = [], of = [];
    c.shots.forEach((s, i) => {
      const p = partsOf(c.spans, s, c.base[i]) ?? [{ t0: s.start_ms, base: c.base[i] }];
      p.forEach((x, k) => { shots.push(p.length > 1 ? { ...s, start_ms: x.t0, end_ms: p[k + 1]?.t0 ?? s.end_ms } : s); base.push(x.base); of.push(i); });
    });
    c.parts = base.length > c.base.length || base.some((b, i) => b !== c.base[i]) ? { shots, of } : null;
    if (c.parts) keep(T, shots, c.spans, base).ending = of.map((i) => endingAuto(T)[i]);   // an ending is the shot's place in the video
  }
  return c.parts ? { ...T, ...c.parts } : T;
}

/** [[lo, hi]] shot index runs, one per action run, in order. */
export const actionRuns = (T) => ctx(T).runs;
/** The base span shot i reads as (baseOver: its middle's, an action before an Idle) ({id, tag, path?, t0, t1, split, alt, mark}; range / tease on `mark`), or null. */
export const shotBase = (T, i) => ctx(T).base[i] ?? null;
/** paw-85px: the roles on shot i from its base's path (paths.js swappedRoles): {B, T} when the Bottom gives there, else null. */
export const shotRoles = (T, i) => swappedRoles(ctx(T).base[i]?.path);
/** [lo, hi] of shot i's action run, or null. */
export const runOf = (T, i) => ctx(T).runOf[i] ?? null;

/** Shot i's act entries: the run's base tags bare; each
 *  secondary not in mode ignore: bare when it covers the whole run, else an {id, t0, t1} span clipped to the run; TAG order. With
 *  no base holding the shot's middle: the where / what of autoTags (what Describe found; marks win once made). */
export function shotActs(T, i) {
  const c = ctx(T), b = c.base[i], s = c.shots[i];
  if (!s) return [];
  if (!b) return autoTags(s).filter(isWW);
  const [lo, hi] = c.runOf[i];
  if (c.acts.has(lo)) return c.acts.get(lo);
  const t0 = c.shots[lo].start_ms, t1 = c.shots[hi].end_ms, ent = new Map();   // id -> true (the whole run) | [spans]
  for (const id of markTags(b.mark)) if (isWW(id)) ent.set(id, true);
  for (const m of arr(T.marks)) {
    if (m.kind !== 'second' || m.mode === 'ignore' || m.t1 <= t0 || m.t0 >= t1) continue;
    for (const id of markTags(m).filter(isWW)) {
      if (m.t0 <= t0 && m.t1 >= t1) ent.set(id, true);
      else if (ent.get(id) !== true) ent.set(id, [...(ent.get(id) || []), { id, t0: Math.max(t0, m.t0), t1: Math.min(t1, m.t1) }]);
    }
  }
  const out = [...ent].sort(([a], [z]) => ORDER[a] - ORDER[z]).flatMap(([id, v]) => (v === true ? [id] : v.sort((x, y) => x.t0 - y.t0)));
  c.acts.set(lo, out);
  return out;
}

/** The ending picks the owner can set on a shot (`ending`: the kind word's menu, shotlist.js setShotEnding): 'none' = no ending. */
export const ENDINGS = ['intro', 'outro', 'after', 'none'];
const ownEnding = (s) => (ENDINGS.includes(s?.ending) ? s.ending : null);
/** The ending the owner marked: his pick on the shot ('none': null, and no guess either); the run's base an idle -> 'idle';
 *  else null. t0, t1: of the shot's part in [t0, t1) only (what a Track is over; also in shotEnding, shotSkip, tagSpansOf). */
export function markEnding(T, i, t0 = -Infinity, t1 = Infinity) {
  const c = ctx(T), s = c.shots[i], o = ownEnding(s);
  if (o) return o === 'none' ? null : o;
  const b = s && baseOver(c.spans, ...partIn(s, t0, t1));
  return b && behaviorOf(b.mark) === 'idle' ? 'idle' : null;
}
/** Shot i is the owner's (no ending is guessed on it): an action over it (a base, baseOver), or over its middle (a secondary, a modifier: his Orgasm
 *  and Finish too, a script edit like Smooth not; Describe's sections count, its "?" too: owner, "something happens here, name it"), or
 *  parts he painted in it (a guessed After refused to track them: one action marked early made every later shot one). */
function hisShot(T, c, i) {
  const s = c.shots[i], m = mid(s);
  return !!baseOver(c.spans, s.start_ms, s.end_ms) || arr(s.groups).some((g) => g.source === 'user' || g.his) || arr(T.marks).some((x) => (x.kind === 'second' || (x.kind === 'mod' && !NAMED[x.tag]?.script && !x.quiet)) && x.t0 <= m && m < x.t1);
}

/** Shot i is a cutaway the action carries through: a base that is not an idle or held (owner Dec 18: Presenting) holds its middle. */
export function shotCarried(T, i) {
  const c = ctx(T), s = c.shots[i], b = s?.cutaway && c.spans.find((x) => over(x, s)), k = b && behaviorOf(b.mark);
  return !!b && k !== 'idle' && k !== 'held';
}
/** Shot s's own view: 'internal' set on it, else 'cutaway' (its `cutaway`), else 'blank' (Detect's kind), else 'internal' seen by
 *  Describe; null for a plain shot. */
const ownView = (s) => (ownTags(s).includes('internal') ? 'internal' : s.cutaway ? 'cutaway'
  : s.kind === 'blank' ? 'blank' : sceneTags(s).includes('internal') ? 'internal' : null);
/** The view the readers see on shot i: 'internal' | 'offscreen' (a carried cutaway) | 'cutaway' | 'blank' | null. */
export function shotView(T, i) {
  const v = ownView(ctx(T).shots[i]);
  return v !== 'internal' && shotCarried(T, i) ? 'offscreen' : v;
}
/** paw-8sy52: the X-ray shots (shotView 'internal') over [t0, t1) -> [[start_ms, end_ms]], Track's `xray` (there the shaft's visible part is the part inside). */
export const xraySpans = (T, t0, t1) => (T?.shots || []).flatMap((s, i) => (s.start_ms < t1 && s.end_ms > t0 && shotView(T, i) === 'internal' ? [[Math.round(s.start_ms), Math.round(s.end_ms)]] : []));
/** The kind word shot i shows: its view when that is a kind ('cutaway', 'blank'), else with no view its intro / outro / after
 *  (shotEnding: his pick, else the guess); null for a plain shot. */
export function shotKind(T, i) {
  const s = ctx(T).shots[i], v = s ? ownView(s) : null;
  if (!s) return null;
  if (v) return v === 'cutaway' || v === 'blank' ? v : null;
  const e = shotEnding(T, i);
  return e === 'intro' || e === 'outro' || e === 'after' ? e : null;
}
/** The describe shot i's action run shares: its first described shot's (what the run's Describe found), or undefined. */
export function runDescribe(T, i) {
  const c = ctx(T), r = c.runOf[i];
  return r ? c.shots.slice(r[0], r[1] + 1).find((s) => s.describe)?.describe : undefined;
}
/** Shot i's where / what ids (the entries that meet it). */
const actIds = (T, i) => { const s = ctx(T).shots[i]; return shotActs(T, i).filter((e) => meets(e, s)).map(idOf); };
// the track plan dialog, the groups and fusion (lib/rederive.js) read these
export { actIds as shotActIds };
/** paw-zgqt: shot i's acts with where each holds, [{id, t0, t1}]: a base's tags over its base span (it may start or end
 *  inside the shot), a secondary over its own span, anything else over the shot's action run. */
export function shotActSpans(T, i) {
  const c = ctx(T), b = c.base[i], s = c.shots[i];
  if (!s) return [];
  const [lo, hi] = c.runOf[i], r0 = c.shots[lo].start_ms, r1 = c.shots[hi].end_ms, own = new Set(b ? markTags(b.mark) : []);
  return shotActs(T, i).filter((e) => meets(e, s)).map((e) => (typeof e !== 'string' ? { id: e.id, t0: e.t0, t1: e.t1 }
    : own.has(e) ? { id: e, t0: Math.max(r0, b.t0), t1: Math.min(r1, b.t1) } : { id: e, t0: r0, t1: r1 }));
}
/** Is shot i exposed (tracked for the throb) in its part in [t0, t1)? */
export const exposedIn = (T, i, t0, t1) => { const [a, b] = partIn(ctx(T).shots[i], t0 ?? -Infinity, t1 ?? Infinity); return shotActSpans(T, i).some((e) => e.id === 'exposed' && e.t1 > a && e.t0 < b); };

const SEX_WHATS = new Set(['penetration', 'tonguefucking', 'fisting', 'toy', 'tailpen']);
const nobody = (s) => { const sm = s?.describe?.summary; return !!sm && !sm.acts?.length && (!sm.count || sm.count === 'unknown') && !sm.species?.length; };
/** The orgasm spans [[t0, t1]]: each orgasm effect (rounded) and each Orgasm modifier (the cumming). */
const climaxSpans = (T) => [...arr(T.fx).filter((e) => e?.kind === 'orgasm' && e.t1 > e.t0).map((e) => [Math.round(e.t0), Math.round(e.t1)]),
  ...arr(T.marks).filter((m) => m.kind === 'mod' && m.tag === 'orgasm').map((m) => [m.t0, m.t1])];
/** Is an orgasm (one of climaxSpans' cs) over shot s? */
const orgasmOver = (cs, s) => cs.some(([a, b]) => b > s.start_ms && a < s.end_ms);
/**
 * Per shot: the ending its place implies, or null. Busy = an act other than exposed (the first what,
 * else the first where), an orgasm over the shot, a carried cutaway, an internal view; quiet = not busy and a still or described.
 * intro = the quiet shots before the first busy one (a blank stays only blank; an undescribed shot stops the run); after the last
 * busy one: a still or nobody in frame = outro, a quiet shot with bodies = after (when the video has a sex act or an orgasm, else
 * outro). With no busy shot only stills at the ends count. Blank shots never get one; idle is never derived. The owner's
 * shots (hisShot: an action over it, his Orgasm and Finish too) are busy for where the ends are and never get a guess; a shot with his
 * own pick (`ending`) never gets one either (markEnding has it); his None is busy too (he wants it tracked).
 */
export function endingAuto(T) {
  const c = ctx(T);
  if (c.ending) return c.ending;
  const list = c.shots, n = list.length, out = new Array(n).fill(null);
  const view = list.map((_, i) => shotView(T, i)), blank = (i) => view[i] === 'blank', still = (i) => list[i]?.kind === 'still';
  const ids = list.map((_, i) => actIds(T, i)), whats = (i) => ids[i].filter((t) => TAG[t].cat === 'what'), wheres = (i) => ids[i].filter((t) => TAG[t].cat === 'where');
  const cs = climaxSpans(T), org = list.map((s) => orgasmOver(cs, s));   // paw-br9e8: the spans once, not per shot
  const his = list.map((s, i) => hisShot(T, c, i) || s.ending === 'none');   // his None: tracked, so it ends the intro / outro run
  const busy = list.map((_, i) => { const p = whats(i)[0] ?? wheres(i)[0]; return his[i] || (!!p && p !== 'exposed') || org[i] || view[i] === 'offscreen' || view[i] === 'internal'; });
  const quiet = (i) => !busy[i] && (still(i) || !!list[i].describe);
  const sex = list.some((_, i) => org[i] || wheres(i).length || whats(i).some((t) => SEX_WHATS.has(t)));
  const first = busy.indexOf(true), last = busy.lastIndexOf(true);
  if (first < 0) {
    for (let i = 0; i < n && (blank(i) || still(i)); i++) if (!blank(i)) out[i] = 'intro';
    for (let i = n - 1; i >= 0 && (blank(i) || still(i)) && !out[i]; i--) if (!blank(i)) out[i] = 'outro';
  } else {
    for (let i = 0; i < first; i++) { if (blank(i)) continue; if (!quiet(i)) break; out[i] = 'intro'; }
    for (let i = last + 1; i < n; i++) if (!blank(i) && quiet(i)) out[i] = still(i) || nobody(list[i]) || !sex ? 'outro' : 'after';
  }
  list.forEach((s, i) => { if (ownEnding(s)) out[i] = null; });
  return (c.ending = out);
}

/** Shot i's ending: the one the owner marked, else the one its place implies. */
export const shotEnding = (T, i, t0, t1) => markEnding(T, i, t0, t1) ?? endingAuto(T)[i];
/** Is the ending shot i shows only a guess? Track takes the shot when he asks for it alone; a Track over more shots leaves a guessed
 *  intro / outro out (lib/track-plan.js). */
export const endingGuessed = (T, i) => !!endingAuto(T)[i] && !markEnding(T, i);
/** The ending shot i plays while no run does: his pick; of a guess only the intro's and the outro's hold at rest, never strokes. */
export const restEnding = (T, i) => { const e = shotEnding(T, i); return e === 'after' && endingGuessed(T, i) ? null : e; };

/** Why Track skips shot i, or its part in [t0, t1) ('' = it does not), its first word the kind (the Tracking notice groups by it): a carried cutaway is bridged (the timing option is
 *  tracked), a cutaway with no action under it is muted, blank holds, an ending he picked is generated unless the shot is exposed (a guessed one is not skipped here: the plan of several shots leaves an intro / outro out, lib/track-plan.js). */
export function shotSkip(T, i, t0, t1) {
  const v = shotView(T, i), st = v === 'offscreen' ? null : markEnding(T, i, t0, t1);
  if (v === 'offscreen' && shotFill(T, i) !== 'timing') return 'cutaway: bridged from the shots around it';
  if (v === 'cutaway') return 'cutaway: muted, nothing carried';
  if (v === 'blank') return 'blank: hold';
  return st && !exposedIn(T, i, t0, t1) ? `${st}: nothing to track, generated` : '';
}

/** Shot i's fill: 'timing' for a timing cutaway; a scene cutaway by where it sits in its action run ('both' in the middle,
 *  'after' when the cutaways start the run, 'before' when they end it, 'both' for a run of cutaways only); null when no cutaway. */
export function shotFill(T, i) {
  const c = ctx(T), s = c.shots[i];
  if (!s?.cutaway) return null;
  if (s.cutaway === 'timing') return 'timing';
  const [lo, hi] = c.runOf[i], cut = (k) => !!c.shots[k].cutaway;
  let a = lo, z = hi;
  while (a <= hi && cut(a)) a++;
  while (z >= lo && cut(z)) z--;
  return a > hi ? 'both' : i < a ? 'after' : i > z ? 'before' : 'both';
}

const clipTo = (list, t0, t1) => list.map(([a, b]) => [Math.max(a, t0), Math.min(b, t1)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
/** The repositioning over [t0, t1): the gaps between a base's end and the next base, and the moving-family bases, clipped. */
export function repositionsIn(T, t0, t1) {
  const c = ctx(T);   // paw-br9e8: the unclipped list once per T (rangePlan asks per shot)
  c.repo ??= [...repositions(arr(T.marks), T.dur).map((g) => [g.t0, g.t1]), ...c.spans.filter((b) => behaviorOf(b.mark) === 'positioning').map((b) => [b.t0, b.t1])];
  return clipTo(c.repo, t0, t1);
}
/** owner Dec 18: the held bases (families.js behaviorOf 'held': Presenting, Spreading, Sniffing, his tags in the family) over
 *  [t0, t1), clipped: no tracked strokes play there unless he picked the run (lib/plays.js segmentsOf); the modifiers over
 *  them still do. The tracking store composes by it (#piecesIn, the hold bridges); Track still tracks them (the throb's penis). */
export function heldSpansIn(T, t0, t1) {
  const c = ctx(T);
  c.held ??= c.spans.filter((b) => behaviorOf(b.mark) === 'held').map((b) => [b.t0, b.t1]);
  return clipTo(c.held, t0, t1);
}
/** Where a run is silent over [t0, t1) unless he picked it there (Use here): the held bases, and the bridged cutaways, under which a
 *  Flow track over the whole video saw something else. */
export const silentSpansIn = (T, t0, t1) => [...heldSpansIn(T, t0, t1), ...clipTo(ctx(T).shots.filter((s) => s.cutaway === 'scene').map((s) => [s.start_ms, s.end_ms]), t0, t1)].sort((a, b) => a[0] - b[0]);
/** The idle bases over part of [t0, t1), clipped (one over all of it is the shot's ending: markEnding). */
export function idleSpansIn(T, t0, t1) {
  const c = ctx(T);
  return clipTo(c.spans.filter((b) => behaviorOf(b.mark) === 'idle' && !(b.t0 <= t0 && b.t1 >= t1)).map((b) => [b.t0, b.t1]), t0, t1);
}

/**
 * The tied state (owner: "when tied the range needs to stay tied"): from each Tie (a knotting in mode 'single' that is not muted:
 * a Tie moment's knot, or an old one of its own; a Tie moment with no knot of its own counts too) until the next Untie or Knotting
 * (by its moment: a quick Untie whose knot overlaps the Tie's still ends it), else the end of its action (the base under the Tie;
 * a split of the same action carries on; a Tie under no action: the next action's start), else dur. It carries across cuts. A
 * push / pull is no knot, and a `free` Tie (an old project's one knot, owned-fx.js knotsAsCycles) holds nothing. -> [{id (the Tie's knot id, else its mark's), t0 (the Tie), t1 (the Untie / where it ends), tie, untie
 * (moment ids | null), holds: [[a, b]] (the stroke held in the tied band: from the Tie's knot's end to the next knot's start, minus
 * the actions whose range he set: range {lo, hi} / {off} wins), edges: {in, out} (the knot ids whose span borders a hold: the
 * Tie's at its end, the next knot's at its start)}] in time order. Autorange (lib/autorange.js), lib/finish.js and the Actions
 * row's Tied band read it.
 */
export function tiedSpans(T) {
  const c = ctx(T);
  if (c.tied) return c.tied;
  const marks = arr(T.marks), fx = arr(T.fx), dur = T.dur ?? Infinity;
  const ev = fx.filter((e) => e?.kind === 'knotting' && !isPushFx(e) && !e.muted && e.t1 >= e.t0)
    .map((e) => ({ id: e.id, fx: true, t0: e.t0, t1: e.t1, tie: knotMode(e.params) === 'single', mark: marks.find((m) => m.id === e.on && m.kind === 'moment') }));
  for (const m of marks) {   // a knot mark with no knot of its own (the effect not made yet): the mark alone
    const knot = (m.kind === 'moment' && (m.tag === 'tie' || m.tag === 'untie')) || (m.kind === 'mod' && m.tag === 'knotting');
    if (knot && !fx.some((e) => e?.on === m.id)) ev.push({ id: m.id, fx: false, t0: m.t0, t1: m.kind === 'mod' ? m.t1 : m.t0, tie: m.tag === 'tie', mark: m.kind === 'moment' ? m : null });
  }
  const when = (x) => x.mark?.t0 ?? (x.tie ? (x.t0 + x.t1) / 2 : x.t0);   // a Tie / Untie: its moment (the pop); a Knotting: its start
  ev.sort((a, b) => when(a) - when(b));
  const out = [];
  let until = -Infinity;
  for (const e of ev) {
    const at = when(e);
    if (!e.tie || e.mark?.free || at < until) continue;
    const next = ev.find((x) => !x.tie && when(x) > at);
    let k = c.spans.findIndex((s) => s.t0 <= at && at < s.t1);
    const k0 = k;
    while (k >= 0 && c.spans[k + 1]?.split && c.spans[k + 1].t0 === c.spans[k].t1) k++;
    const act = k >= 0 ? c.spans[k].t1 : c.spans.find((s) => s.t0 > at)?.t0 ?? Infinity;
    const end = Math.min(next?.t0 ?? Infinity, act, dur), byKnot = !!next && next.t0 === end;
    const holds = [];
    for (const s of k0 >= 0 ? c.spans.slice(k0, k + 1) : [{ t0: -Infinity, t1: Infinity, mark: {} }]) {
      const a = Math.max(e.t1, s.t0), b = Math.min(end, s.t1), r = s.mark.range;
      if (!(b > a) || r?.off || r?.lo != null) continue;
      if (holds.at(-1)?.[1] === a) holds.at(-1)[1] = b; else holds.push([a, b]);   // a split of the action: one hold on
    }
    const edges = { in: e.fx && holds[0]?.[0] === e.t1 ? e.id : null, out: byKnot && next.fx && holds.at(-1)?.[1] === next.t0 ? next.id : null };
    out.push({ id: e.id, t0: at, t1: byKnot ? Math.max(at, when(next)) : end, tie: e.mark?.id ?? null, untie: byKnot && next.mark?.tag === 'untie' ? next.mark.id : null, holds, edges });
    until = Math.max(end, at);
  }
  return (c.tied = out);
}

/**
 * The span labels Track sends (the sidecar's track `spans`: idle holds, carry carries the rhythm, climax keeps the fast strokes;
 * trackers/PROTOCOL.md). Per shot: idle for a shot with an ending of his (markEnding) unless it is exposed (tracked for the throb) or
 * carried, and for a blank shot; carry for a cutaway the action carries through (shotCarried); idle over each idle base over
 * part of it (idleSpansIn). Any other stretch: no label (active). An Orgasm sends none: the sidecar's climax label only drew a
 * band over the Orgasm the Actions row already shows (it never changed a point).
 * [t0, t1): the range tracked (a shot's ending is asked of its part in it).
 * `manual` spans (the old Span labels, still in some projects) win where they overlap. -> [{start_ms, end_ms, state}] sorted.
 */
export function tagSpansOf(T, manual = [], t0, t1) {
  const shots = ctx(T).shots;
  let out = [];
  shots.forEach((s, i) => {
    const v = shotView(T, i), put = (a, b, state) => { a = Math.max(s.start_ms, a); b = Math.min(s.end_ms, b); if (b > a) out = addSpan(out, { start_ms: a, end_ms: b, state }); };
    const st = v === 'offscreen' ? 'carry' : v === 'blank' || (markEnding(T, i, t0, t1) && !exposedIn(T, i, t0, t1)) ? 'idle' : '';
    if (st) put(s.start_ms, s.end_ms, st);
    for (const [a, b] of idleSpansIn(T, s.start_ms, s.end_ms)) put(a, b, 'idle');
  });
  for (const m of manual) out = addSpan(out, m);
  return out;
}
