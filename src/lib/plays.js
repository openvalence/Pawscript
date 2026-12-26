// plays.js -- what plays here, from which run (docs/superpowers/specs/2026-12-22-what-plays-here-design.md). Pure.
//
// A run range (lib/run-ranges.js) says which run is SET to play over a stretch. Whether it does play there is decided here and
// nowhere else: the composer takes its run pieces from segmentsOf (tracking.svelte.js liveSpansOn, project-logic.js savedStroke),
// and everything that says what plays reads the same list, so the two cannot disagree.
import { rangesIn } from './run-ranges.js';
import { pieceBy } from './script-of.js';
import { liveFx, fxParams, isPushFx, PULSED, FX_KINDS } from './fx.js';
import { tiedSpans } from '../features/timeline/read.js';

/**
 * Shot s ({start_ms, end_ms}) on one axis cut into segments, end to end, in time order. ranges: the run ranges; base / empty: the
 * axis's baked points and baked-empty spans; ghostOf(runId) -> the run's ghost on this axis | null; held: where a run is silent in the
 * shot ([[a, b]] sorted, timeline/read.js silentSpansIn: a Presenting holds); chosen(range): he picked the run's source on the shot.
 * -> [{t0, t1, by, run? (the id the range names), rid? (the range), g? (its ghost here), pick? (his Use here)}], by:
 *   run       the run's points play
 *   held      the action holds still, or the shot is a bridged cutaway, and neither the range (pick: Use here) nor the shot's source is his choice of the run
 *   nopoints  the run has no points in the piece
 *   baked     baked points in the piece: they play, all through it
 *   empty     a baked-empty span over it: nothing plays
 *   axis      the run has no script on this axis
 *   none      no range
 */
export function segmentsOf(s, { ranges, base, empty, ghostOf, held = [], chosen = () => false }) {
  const t0 = Math.round(s.start_ms), t1 = Math.round(s.end_ms), out = [];
  let at = t0;
  // integer ms, as the points (paw-3ga3: a cut at a fractional ms left the point at its floor in neither shot)
  const put = (a, b, x) => { a = Math.max(at, Math.round(a)); b = Math.min(t1, Math.round(b)); if (b > a) { out.push({ t0: a, t1: b, ...x(a, b) }); at = b; } };
  const none = () => ({ by: 'none' });
  for (const r of rangesIn(ranges, s.start_ms, s.end_ms)) {
    put(at, r.a, none);
    const g = ghostOf(r.run), of = { run: r.run, rid: r.id, ...(r.pick === true ? { pick: true } : {}) };
    const piece = (a, b) => (g ? { by: pieceBy(g.script, base, empty, a, b), ...of, g } : { by: 'axis', ...of });
    for (const [h0, h1] of r.pick || chosen(r) ? [] : held) {
      if (h1 <= r.a || h0 >= r.b) continue;
      put(at, h0, piece);
      put(h0, Math.min(h1, r.b), () => ({ by: 'held', ...of }));
    }
    put(at, r.b, piece);
  }
  put(at, t1, none);
  return out;
}

/**
 * A shot's segments as they are heard: the bridges in the live script (fills: liveSpans' [{t0, t1, name}]) laid over them, as the
 * composer lays them, and the positioning gaps he did not pick a run over (moving: [[a, b]], timeline/read.js repositionsIn) where a run's points are left out.
 * -> the segments cut at their edges, by also: 'held' (its rest, with or without a range) | 'moving' (one slow move; mode 'none': there is
 * nothing around it to move between, so nothing plays) | 'bridge' (mode:
 * the bridge's name). Everything that shows what plays reads this; the composer never does.
 */
export function heardOf(segs, fills, moving) {
  const out = [];
  for (const x of segs) {
    const over = [...fills.map((f) => ({ a: f.t0, b: f.t1, ...(f.name === 'held' ? { by: 'held' } : f.name === 'positioning' ? { by: 'moving' } : { by: 'bridge', mode: f.name }) })),
      ...(!x.pick && (x.by === 'run' || x.by === 'nopoints') ? moving.map(([a, b]) => ({ a: Math.round(a), b: Math.round(b), by: 'moving', mode: 'none' })) : [])].filter((o) => o.a < x.t1 && o.b > x.t0);
    const cuts = [...new Set([x.t0, x.t1, ...over.flatMap((o) => [o.a, o.b])])].filter((t) => t >= x.t0 && t <= x.t1).sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const o = over.find((v) => v.a <= cuts[k] && v.b >= cuts[k + 1]), next = { ...x, t0: cuts[k], t1: cuts[k + 1], ...(o ? { by: o.by, ...(o.mode ? { mode: o.mode } : {}) } : {}) }, last = out[out.length - 1];
      if (k && last.by === next.by && last.mode === next.mode) last.t1 = next.t1; else out.push(next);
    }
  }
  return out;
}

const HOLDS = { intro: 'the intro', idle: 'marked Idle', outro: 'the outro' };
/**
 * Why segment x plays what it plays: [why, what he can do ('': nothing)], each one sentence with no period (a tooltip's lines; the
 * Inspector joins them); null for a run that plays. words: run '#11'; tag (the action here: 'Spreading'); part: it covers a part of
 * the shot only; can: the run has points to play here; own: his own points are here; cut: the shot's cutaway ('scene' | 'timing');
 * muted: a cutaway with no action under it.
 */
export function whyOf(x, { run = 'the run', tag = '', part = false, can = true, own = false, cut = null, muted = false } = {}) {
  const here = part ? 'this part of the shot is' : 'this shot is', use = can ? 'Use a run here to play it' : '';
  switch (x.by) {
    case 'run': return null;
    case 'held':
      if (cut === 'scene') return [muted ? 'Nothing plays because this cutaway has no action under it' : 'Nothing plays because there are no strokes beside this cutaway', `Set it to Not a cutaway to ${x.run ? 'play the run' : 'track it'}`];
      return [`Held at the top because ${here} tagged ${tag}`, x.run ? use : 'Track it or use a run here to play strokes'];
    case 'moving': return [`${x.mode === 'none' ? 'No strokes play' : 'One slow move plays'} ${tag ? `because ${here} tagged ${tag}` : 'in the gap between two actions'}`, x.pick ? `${run} has no points here` : use];
    case 'nopoints': return [`${run} has no points here, so it plays nothing`, 'Track it again, or use another run here'];
    case 'axis': return [`${run} has no points on this axis`, 'Use another run here'];
    case 'baked': return [`Baked points play here, not ${run}`, 'Unbake this piece to play the run'];
    case 'empty': return ['Nothing plays because the points here were deleted', 'Unbake this piece to play the run'];
    case 'bridge':
      if (cut === 'timing' && x.mode === 'fill') return [`This cutaway takes its timing from ${x.run ? run : 'its run'} and its depth from the shots around it`, x.run ? 'Set it to Not a cutaway to play the run' : ''];
      if (x.mode === 'fill' || x.mode === 'carry') return ['Strokes from the shots around it play because this shot is a cutaway', x.run ? 'Set it to Not a cutaway to play the run' : ''];
      if (x.mode === 'hold') return ['Held because this shot is blank', ''];
      if (x.mode === 'after') return ['Slow, fading strokes play because this shot comes after the climax', ''];
      if (x.mode === 'insertion') return ['One push or pull plays because this shot has no run', 'Track it, or use a run here'];
      return [`Held at the top because this shot is ${HOLDS[x.mode] ?? x.mode}`, ''];
    default:
      if (own) return ['Your own points play here', ''];
      if (muted) return ['Nothing plays because this cutaway has no action under it', 'Set it to Not a cutaway to track it'];
      return ['Nothing plays because no run is set here', 'Track the shot, or use a run here'];
  }
}

/** The modifiers and ties that take over a run's strokes inside [t0, t1): [{t0, t1, label, how: 'replaces' | 'holds'}] in time order
 *  (lib/finish.js runs them on top of what plays). Knotting, Push in, Pull out replace; Throbbing and Winking with Base at 0 % and a
 *  Tie's hold keep them still. */
export function shapersAt(doc, t0, t1) {
  const T = { shots: [], marks: [], detail: { spans: [] }, dur: 0, ...doc.timeline, fx: doc.fx || [] };
  return [
    ...liveFx(doc.fx).flatMap((e) => (e.kind === 'knotting' || isPushFx(e) ? [{ t0: e.t0, t1: e.t1, label: FX_KINDS[e.kind].label, how: 'replaces' }]
      : PULSED.has(e.kind) && fxParams(e).mix <= 0 ? [{ t0: e.t0, t1: e.t1, label: FX_KINDS[e.kind].label, how: 'holds' }] : [])),
    ...tiedSpans(T).flatMap((s) => s.holds.map(([a, b]) => ({ t0: a, t1: b, label: 'Tie', how: 'holds' }))),
  ].filter((x) => x.t0 < t1 && x.t1 > t0).map((x) => ({ ...x, t0: Math.max(x.t0, t0), t1: Math.min(x.t1, t1) })).sort((a, b) => a.t0 - b.t0);
}
/** Those as sentences, one per modifier kind: "Knotting replaces its strokes from 2:41 to 3:10 and at 2 more places." */
export function shapersText(list, fmt) {
  return [...Map.groupBy(list, (x) => x.label)].map(([label, l]) => `${label === 'Tie' ? 'The Tie' : label} ${l[0].how === 'replaces' ? 'replaces its strokes' : 'holds its strokes still'} from ${fmt(l[0].t0)} to ${fmt(l[0].t1)}${l.length > 1 ? ` and at ${l.length - 1} more place${l.length > 2 ? 's' : ''}` : ''}.`);
}
