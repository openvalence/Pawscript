// secondary-spans.js -- paw-719pb: a secondary action's mode moves the stroke inside its own span. Pure
// (test/secondary-spans.test.mjs; the compose: test/secondary-compose.test.mjs).
//   Override  the secondary's own motion drives the stroke over [t0, t1], cross-faded at its ends.
//   Blend     "base leads, fills gaps" (owner): the base keeps its strokes and timing; only where its motion goes quiet does
//             the secondary's motion supply the strokes (a per-sample weight, quietWeight). Quiet: small against the secondary's
//             own stroke there (paw-g4lel), or still against the base's own typical stroke in the scene.
//   Ignore    a label only.
// The secondary's motion: its giver part against its receiver part (act-chips.js sidesOf: a handjob is the hand against the
// penis / balls / hips), as the rel:<giver group>:<receiver group> channel of the run playing there. No group for a side there:
// no channel, the base plays (signal-source.js splice skips it) and the act chip asks for the part ("Track the hand").
// They reach the compose as range overrides (signal-store.js spansOf, before his own) that runs-channel.js channelPatch
// builds per run scene; a scene where he picked otherwise (secondaryOff) keeps its base. Neither mode adds its tags to the whole-scene acts
// fusion leans on (rederive.js runDerives): they act inside the span only.
import { markTags } from '../timeline/families.js';
import { baseSpans } from '../timeline/marks.js';
import { pathFromTags } from '../timeline/paths.js';
import { actIds } from '../timeline/acts.js';
import { sidesOf, sideGroups } from './act-chips.js';
import { splitName } from './groups.js';
import { keptGroups } from '../../lib/flow-timing.js';

const pathOf = (m) => m.path ?? pathFromTags(markTags(m));
/** A secondary whose mode moves the stroke: Override or Blend, with an act that has sides to measure (presenting, lineup ...
 *  have none: those stay labels). */
export const movesStroke = (m) => m?.kind === 'second' && (m.mode === 'override' || m.mode === 'blend') && m.t1 > m.t0 && sidesOf(pathOf(m)).length > 0;

/**
 * The marks' Override / Blend secondaries as range overrides, in the order splice applies them (the last over a time wins):
 * Blends first (overlapping ones are one span with both acts), then Overrides by start (between two, the later start wins;
 * an Override beats a Blend). -> [{t0, t1, sec: {mode, acts, sides: [[side ...] per act]}}].
 */
export function secondarySpans(marks) {
  const bases = baseSpans(marks || [], Infinity);
  // base: the sides of the base actions under it (a Blend measures where the base's own parts go quiet)
  const baseOf = (m) => bases.filter((b) => b.t0 < m.t1 && b.t1 > m.t0).map((b) => sidesOf(pathOf(b.mark))).filter((x) => x.length);
  const sec = (marks || []).filter(movesStroke).sort((a, b) => a.t0 - b.t0)
    .map((m) => ({ t0: Math.round(m.t0), t1: Math.round(m.t1), sec: { mode: m.mode, acts: actIds(markTags(m)), sides: [sidesOf(pathOf(m))], base: baseOf(m) } }));
  const blends = [];
  for (const s of sec.filter((x) => x.sec.mode === 'blend')) {
    const b = blends[blends.length - 1];
    if (b && s.t0 < b.t1) blends[blends.length - 1] = { t0: b.t0, t1: Math.max(b.t1, s.t1), sec: { mode: 'blend', acts: [...new Set([...b.sec.acts, ...s.sec.acts])], sides: [...b.sec.sides, ...s.sec.sides], base: [...b.sec.base, ...s.sec.base] } };
    else blends.push(s);
  }
  return [...blends, ...sec.filter((x) => x.sec.mode === 'override')];
}

/** His own picks on a run scene's derive d that keep span s's secondary out of it: a source he picked (the chip, Flow timing),
 *  Smart stroke off, one of its acts turned off for the shot (fuse.actsOff). His other settings (stroke settings, the Detail, the
 *  camera, the axis, other fusion knobs) do not: they act on the secondary's stroke as they do on the base's; his anchors keep
 *  holding inside the span (anchorWeight). paw-g4lel: Fused is no pick against it (Smart stroke's own stroke, what the secondary
 *  splices into; picking it is also how Track's timing comes back from flow's, and a click on the chip already playing writes it). */
export const secondaryOff = (d, s = null) => !!offBy(d, s);

/** Which of his picks keeps span s's secondary out under derive d: 'source' | 'smart' | 'act' | null (none). */
export const offBy = (d, s = null) => (d?.source && d.source !== 'fused' ? 'source' : d?.smart === false ? 'smart' : (d?.fuse?.actsOff || []).some((a) => s?.sec?.acts?.includes(a)) ? 'act' : null);
/** The channel id of span s's motion in run over [a, b) (its part of a run scene): rel:<giver>:<receiver> from the groups the run
 *  keeps there for the first act whose sides it finds, else null (no source: the base plays). which = 'base': the base action's
 *  parts instead (where a Blend reads the base's motion). */
export function secondarySource(run, s, a, b, which = 'sides') {
  const kept = keptGroups(run, a, b, () => true);
  for (const sides of s.sec[which] || []) {
    // each side's own part first (a handjob: the hand against the penis before the hips that also carry it)
    const rank = (n) => Math.min(...sides.map((x) => { const k = x.carry.indexOf(splitName(n).part); return k < 0 ? 99 : k; }));
    const g = sideGroups([...kept].sort((x, y) => rank(x) - rank(y)), sides).groups;
    if (g?.length === 2) return `rel:sem_${g[0]}:sem_${g[1]}`;
  }
  return null;
}

/** Why secondary mark m's Override or Blend changes nothing over half its span or more: [why, what he can do] (lib/plays.js whyOf's
 *  form), null where it acts (or is Ignore: a label by his choice). pieces: the live spans of the stroke; runOf(id); deriveAt(t, id):
 *  the derive a run plays with at t; w: {run(r) '#11', shot(t) ' in shot 12' ('': one shot), source(d) its words, action, part(id) its word}. */
export function modeWhy(m, pieces, runOf, deriveAt, w) {
  if (m?.kind !== 'second' || !['override', 'blend'].includes(m.mode) || !(m.t1 > m.t0)) return null;
  const no = `${m.mode === 'blend' ? 'Blend' : 'Override'} has no effect because`, [s] = secondarySpans([m]);
  if (!s) return [`${no} ${w.action} names no moving part`, 'Pick an action with parts to change the strokes'];
  const ms = { norun: m.t1 - m.t0 }, first = {}, add = (k, a, b, r) => { ms[k] = (ms[k] || 0) + b - a; ms.norun -= b - a; first[k] ??= { t: (a + b) / 2, r, a, b }; };
  for (const p of pieces || []) {
    const run = p.kind === 'run' && p.t0 < m.t1 && p.t1 > m.t0 ? runOf(p.id) : null;
    for (const c of run?.scenes?.length ? run.scenes : run ? [{ start_ms: p.t0, end_ms: p.t1 }] : []) {
      const a = Math.max(p.t0, m.t0, c.start_ms), b = Math.min(p.t1, m.t1, c.end_ms);
      if (!(b > a)) continue;
      const idle = m.mode === 'blend' ? (run.blendIdle || []).reduce((n, [u, v]) => n + Math.max(0, Math.min(v, b) - Math.max(u, a)), 0) : 0;
      add(run.restored ? 'restored' : offBy(deriveAt((a + b) / 2, run.id), s) ?? (!secondarySource(run, s, a, b) ? 'untracked' : idle >= (b - a) / 2 ? 'idle' : 'acts'), a, b, run);
    }
  }
  const idle = Object.entries(ms).filter(([k]) => k !== 'acts').sort((x, y) => y[1] - x[1]);
  if (idle.reduce((n, [, v]) => n + v, 0) < (m.t1 - m.t0) / 2) return null;
  const k = idle[0][0], { t, r, a, b } = first[k] || {}, at = t == null ? '' : w.shot(t), run = r ? w.run(r) : '';
  const gone = k === 'untracked' ? w.part(sideGroups(keptGroups(r, a, b, () => true), s.sec.sides[0]).missing.part) : '';
  return {
    norun: [`${no} no run plays under it`, 'Track the action, or use a run here'],
    restored: [`${no} ${run} has no tracking data left${at}`, 'Track the shot again'],
    source: [`${no} the source is ${k === 'source' ? w.source(deriveAt(t, r.id)) : ''}${at}`, 'Set the source to Fused to use the mode'],
    smart: [`${no} Smart stroke is off${at}`, 'Turn Smart stroke on in Adjust to use the mode'],
    act: [`${no} its tag is turned off in Adjust${at}`, 'Turn the tag on under Fusion to use the mode'],
    untracked: [`${no} ${run} does not follow the ${gone}${at}`, `Paint the ${gone}, then track the action`],
    idle: [`${no} the main action strokes all through${at}`, 'Set it to Override to use its motion'],
  }[k];
}

/** Blend's measure: the base's local stroke strength (the base action's giver against its receiver where the run keeps both
 *  there, else the base as it plays: Track's signal, or flow's points where flow plays). The base, its drift taken out (minus its
 *  mean over DRIFT_MS around each time), has a range (max - min) over QUIET_MS around each time. It is quiet two ways, the weight
 *  the larger of the two:
 *    against the secondary (paw-g4lel, sec given: both in the same units, frame heights): the base's range at QUIET_LO of the
 *    secondary's or under, the secondary fills (weight 1); at QUIET_HI or over the base keeps its strokes (0), linear between. A
 *    base that strokes about as big as the secondary leads; a small one under a big stroke (his kehveli handjob: the head at 0.28
 *    of the hand all through) gives way.
 *    against itself: its range against the run scene's typical one (its 90th percentile), the same thresholds. A base that truly
 *    stops fills even under a small secondary.
 *  splice smooths the weight once. 1.5 s holds a full stroke down to 0.67 Hz and a turn to turn of the slowest (1.5 s) ones; the
 *  1 s mean keeps a stroke (its mean over a stroke is ~0) and takes out a body's sway.
 *  Set from trackers/experiments/secmodes (rimming base, a still head, 8 seeds): the gap reads 0.18 to 0.42 (max 0.49), the
 *  stroking head 0.45 to 0.65 (5th percentile). 0.3 / 0.5: the quiet gap's turn F1 0.94 fused / 0.88 flow, and a base that
 *  strokes through the span plays exactly as Ignore; 0.35 / 0.55 and up fill the gap a little better but move a stroking base's
 *  turns (span F1 0.97 against 0.99). */
export const QUIET_MS = 1500, DRIFT_MS = 1000, QUIET_LO = 0.3, QUIET_HI = 0.5;
/** Channel c's ({t, v}) stroke range around each time over [lo, hi): {at (its sample times), range(x)} | null (under 2 samples). */
function rangeOf(c, lo, hi) {
  const bt = [], b0 = [];
  for (let j = 0; j < c.t.length; j++) if (c.t[j] >= lo && c.t[j] < hi && c.v[j] === c.v[j] && c.v[j] != null) { bt.push(c.t[j]); b0.push(c.v[j]); }
  if (bt.length < 2) return null;
  const lb = (x) => { let a = 0, b = bt.length; while (a < b) { const m = (a + b) >> 1; if (bt[m] < x) a = m + 1; else b = m; } return a; };
  const val = (v, x, k) => (k <= 0 ? v[0] : k >= bt.length ? v[bt.length - 1] : v[k - 1] + ((v[k] - v[k - 1]) * (x - bt[k - 1])) / (bt[k] - bt[k - 1] || 1));
  // ponytail: O(n x window) scans per sample; running sums / a monotone deque if scenes grow long enough to matter
  const bv = b0.map((_, j) => { const ka = lb(bt[j] - DRIFT_MS / 2), kb = lb(bt[j] + DRIFT_MS / 2 + 1e-9); let s = 0; for (let k = ka; k < kb; k++) s += b0[k]; return b0[j] - s / Math.max(1, kb - ka); });
  const range = (x) => {
    const a = Math.max(bt[0], x - QUIET_MS / 2), b = Math.min(bt[bt.length - 1], x + QUIET_MS / 2), ka = lb(a), kb = lb(b);
    let L = Math.min(val(bv, a, ka), val(bv, b, kb)), H = Math.max(val(bv, a, ka), val(bv, b, kb));
    for (let k = ka; k < bt.length && bt[k] <= b; k++) { L = Math.min(L, bv[k]); H = Math.max(H, bv[k]); }
    return H - L;
  };
  return { at: bt, range };
}
const quiet = (r) => Math.min(1, Math.max(0, (QUIET_HI - r) / (QUIET_HI - QUIET_LO)));   // linear: splice smooths a measure's weight once
/** base {t, v} (a channel, or points as at / pos), sec {t, v} (the secondary's motion, base's units) | null -> Float32Array of the
 *  Blend weight on grid t (only [lo, hi) read; 0 outside). */
export function quietWeight(base, t, lo = -Infinity, hi = Infinity, sec = null) {
  const w = new Float32Array(t.length), B = rangeOf(base, lo, hi), S = sec && rangeOf(sec, lo, hi);
  if (!B) return w;
  const own = B.at.map(B.range).sort((x, y) => x - y), ref = own[Math.floor(0.9 * (own.length - 1))];
  for (let j = 0; j < t.length; j++) {
    if (!(t[j] >= lo && t[j] < hi)) continue;
    if (!(ref > 0)) { w[j] = 1; continue; }   // the base never moves in the scene: all quiet
    const r = B.range(t[j]), s = S ? S.range(t[j]) : 0;
    w[j] = Math.max(quiet(r / ref), s > 0 ? quiet(r / s) : 0);
  }
  return w;
}

/** His anchors hold inside the span: within ANCHOR_MS of one the base (which fusion solves to them) plays, back to the span's
 *  own weight ANCHOR_FADE_MS later. About half a stroke each. */
export const ANCHOR_MS = 400, ANCHOR_FADE_MS = 300;
/** w (on grid t) with each anchor ({ms}) held to the base. -> the same array, changed. */
export function anchorWeight(w, t, anchors) {
  for (const a of anchors || []) {
    if (!Number.isFinite(a?.ms)) continue;
    for (let j = 0; j < t.length; j++) {
      const d = Math.abs(t[j] - a.ms);
      if (d < ANCHOR_MS + ANCHOR_FADE_MS) w[j] *= d <= ANCHOR_MS ? 0 : (d - ANCHOR_MS) / ANCHOR_FADE_MS;   // linear: splice smooths it
    }
  }
  return w;
}

/** The stretches of grid t where weight w is over `min` ([[t0, t1]]): where a Blend displaces flow's points. */
export function weightWindows(t, w, min = 0.05) {
  const out = [];
  let at = null;
  for (let j = 0; j <= t.length; j++) {
    const on = j < t.length && w[j] > min;
    if (on && at == null) at = t[j];
    if (!on && at != null) { out.push([at, j < t.length ? t[j] : t[j - 1] + 1]); at = null; }
  }
  return out;
}
