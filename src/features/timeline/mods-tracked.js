// mods-tracked.js -- a modifier is tracked when its reacting part was tracked there (paw-ef73.20, owner: "if you track
// it, it's tracked, if you don't its not"). Pure. Nothing is stored: when a tracker run over the modifier's span has an
// existing signal of the part that reacts, the modifier takes its timing from that signal; remove the run (or the
// group) and it is generated again. The signals are the ones the app already reads (no new estimator):
//   orgasm     balls contraction peaks (runs-channel scalePeaks of sem_balls_scale / sem_c1_balls_scale ...): its spurts,
//              one per peak, where no spurt was placed by hand inside it (hand-placed spurts always win)
//   throbbing  the beat period off balls / penis scale peaks (lib/fx throbPeriod, as its Fit button)
//   knotting   a Tie / Untie (one knot in / out), a Push in / Pull out: the move and pop timing off a SAM-measured shaft's
//              inserted fraction (lib/shaft.js sem_<name>_in, confident frames only) through lib/fx fitKnotIn / fitKnotOut /
//              fitInsertion; a Knotting (cycles) keeps its cycles on the tracked strokes. Owner Dec 18: a Push in / Pull
//              out over a run (its own timing not set) is flagged `follow`: it plays the motion under it, one way
//   idle       generated only (a hold)
// The owner's own params win over the fitted ones (an edit in Refine is never overwritten). Not measured: whether a
// tracked timing is better than the generated one (the big-knot probe found plain pushes beat the tracker's timing on
// slow insertions); this only makes it possible, per modifier, by tracking the part.
import { scalePeaks } from '../../lib/runs-channel.js';
import { shaftNames, CONF_MIN } from '../../lib/shaft.js';
import { throbPeriod, fitKnotIn, fitKnotOut, fitInsertion, knotMode, isPushFx } from '../../lib/fx.js';
import { pathKeys } from '../../lib/fx-keys.js';
import { measureOf } from './mod-runs.js';
import { partLabel } from '../tracking/groups.js';

/** A Push in / Pull out's timing params: set by hand (or by Fit), the plain push plays with them (no following). */
export const OWN_TIMING = ['push', 'popAt'];
/** Does it move on timing of its own: those, or its path (paw-bmlb6)? */
export const ownMove = (m) => !!pathKeys(m.params?.path) || OWN_TIMING.some((k) => m.params?.[k] != null);
/** The part that reacts, per kind: the prompt's word and the Groups part to paint (none: generated only). */
export const REACTS = { orgasm: 'balls', throbbing: 'penis', knotting: 'penis', insertion: 'penis', pullout: 'penis' };
const SCALE = { balls: /^sem_(c[12]_)?balls\d*_scale$/, penis: /^sem_(c[12]_)?penis\d*_scale$/ };
const partOf = (ch) => (/balls/.test(ch) ? 'balls' : 'penis');

/** The confident samples of a shaft group's inserted fraction over [t0 - 3 s, t1 + 3 s] -> {t, v}. */
function shaftSamples(run, name, t0, t1) {
  const v = run.channels[`sem_${name}_in`], c = run.channels[`sem_${name}_in_conf`], T = [], V = [];
  for (let i = 0; i < (v?.t?.length || 0); i++) if (v.t[i] >= t0 - 3000 && v.t[i] <= t1 + 3000 && c?.v?.[i] >= CONF_MIN && v.v[i] === v.v[i] && v.v[i] != null) { T.push(v.t[i]); V.push(v.v[i]); }
  return { t: T, v: V };
}

/** The channels of run that could drive modifier m (scale channels for orgasm / throbbing, shaft inserted fractions for
 *  the rest), in trackedBy's order. */
export function drivers(m, run) {
  const ch = run?.channels || {};
  if (m.kind === 'orgasm' || m.kind === 'throbbing') return Object.keys(ch).filter((k) => SCALE.balls.test(k) || (m.kind === 'throbbing' && SCALE.penis.test(k))).sort((a, b) => partOf(a).localeCompare(partOf(b)));   // balls first
  return REACTS[m.kind] ? shaftNames(run).map((n) => `sem_${n}_in`) : [];
}

/**
 * What drives modifier m from run (the tracker run under its span, with its channels); only = that channel alone (an assignment). -> {part, ch, params?, spurts?} | null (generated).
 */
export function trackedBy(m, run, only = null) {
  if (!REACTS[m?.kind] || !run?.channels || !(m.t1 > m.t0)) return null;
  const ch = run.channels;
  if (m.kind === 'orgasm' || m.kind === 'throbbing') {
    const keys = drivers(m, run).filter((k) => !only || k === only);
    for (const k of keys) {
      const peaks = scalePeaks(ch[k], m.t0, m.t1, { sign: -1, minGapMs: m.kind === 'throbbing' ? 200 : 300 });
      if (m.kind === 'throbbing') { const p = throbPeriod(peaks); if (p) return { part: partOf(k), ch: k, params: { period: p } }; }
      else if (peaks.length) return { part: 'balls', ch: k, spurts: peaks };
    }
    return null;
  }
  const mode = m.kind === 'knotting' ? knotMode(m.params) : null;
  if (mode === 'cycles') return null;
  for (const name of shaftNames(run).filter((n) => !only || only === `sem_${n}_in`)) {
    const s = shaftSamples(run, name, m.t0, m.t1);
    const params = mode === 'single' ? fitKnotIn(s, m.t0, m.t1) : mode === 'unknot' ? fitKnotOut(s, m.t0, m.t1) : fitInsertion(s, m.t0, m.t1);
    if (params) return { part: 'penis', ch: `sem_${name}_in`, params };
  }
  return null;
}

// ---- assignment after the fact (paw-ef73.26, owner: "assigned after the fact ... or from the original track") ----
// m.src = {run, ch}: one of its own runs (run.mod === m.id) or the shot's run under it, and which channel drives it;
// 'none': generated, chosen; absent (or naming a run that is gone: deleting a run unassigns): the default = the one
// candidate when exactly one exists (today's "the shot's run happens to have the part"), else generated.
/** Everything that can drive m: its own runs' channels, then the shot run's. -> [{run, ch, own, tracker, ...trackedBy}]. */
export function sourcesOf(m, own = [], shot = null) {
  const out = [];
  for (const r of [...own, ...(shot && !own.includes(shot) ? [shot] : [])]) for (const ch of drivers(m, r)) {
    const tr = trackedBy(m, r, ch);
    if (tr) out.push({ ...tr, run: r.id, own: r.mod === m.id, tracker: r.tracker });
  }
  return out;
}
/**
 * paw-ck1m (owner: "random seed frame rather than using existing data"): the run a modifier's Track uses before any new run:
 * an existing run (not another modifier's own) over m's span that carries a channel driving m. Ranked: a channel that
 * fits (trackedBy), then how much of m the run plays (ranges: run ranges [{run, t0, t1}]), then how much it tracked, then
 * the newest. ch: the reacting part's (REACTS) among the fitting channels, else among all. -> {run, ch, fits, n} | null.
 */
export function runSource(m, runs = [], ranges = []) {
  const over = (a, b) => Math.max(0, Math.min(b, m.t1) - Math.max(a, m.t0));
  let best = null;
  for (const r of runs) {
    if (!r || (r.mod && r.mod !== m.id)) continue;
    const ds = drivers(m, r);
    if (!ds.length) continue;
    const pref = (l) => l.find((k) => partOf(k) === REACTS[m.kind]) ?? l[0];
    const fits = ds.filter((ch) => trackedBy(m, r, ch)), fit = fits.length > 0, ch = pref(fit ? fits : ds);
    const c = r.channels[ch], tracked = r.range ? over(r.range.start, r.range.end) : c?.t?.length ? over(c.t[0], c.t[c.t.length - 1]) : 0;
    const plays = ranges.reduce((s, x) => s + (x.run === r.id ? over(x.t0, x.t1) : 0), 0);
    if (!(tracked > 0 || plays > 0)) continue;
    const k = [fit ? 1 : 0, plays, tracked, r.n || 0];
    const i = best ? k.findIndex((x, j) => x !== best.k[j]) : 0;
    if (!best || (i >= 0 && k[i] > best.k[i])) best = { run: r.id, ch, fits: fit, n: r.n, k };
  }
  return best && { run: best.run, ch: best.ch, fits: best.fits, n: best.n };
}
/** The toast for a runSource pick: 'Throbbing uses run #6's Top penis' (label: the modifier's name). */
export const runSourceText = (label, p) => `${label} uses run #${p.n ?? '?'}'s ${partLabel(p.ch.replace(/^sem_/, '').replace(/_(scale|in)$/, ''))}${p.fits ? '' : ' (nothing fits in it yet, so its own curve plays)'}`;
/** What drives m: its assigned source (src), else the default (exactly one candidate: auto) -> source | null. */
export function assignedOf(m, own = [], shot = null) {
  if (m.src === 'none') return null;
  const r = m.src?.run ? [...own, shot].find((x) => x && x.id === m.src.run) : null, tr = r ? trackedBy(m, r, m.src.ch) : null;
  if (tr) return { ...tr, run: r.id, own: r.mod === m.id, tracker: r.tracker };
  const c = sourcesOf(m, own, shot);
  return c.length === 1 ? { ...c[0], auto: true } : null;
}
const PART = { penis: 'shaft', balls: 'balls' };
/** The label's words for what drives a modifier: 'tracked: SAM shaft · own run' / 'tracked: balls · shot run'. */
export const sourceText = (s, word = (id) => id) => (s.own ? `tracked: ${word(s.tracker)} ${PART[s.part] ?? s.part} · own run` : `tracked: ${s.part} · shot run`) + (s.measured ? ' · depth' : '');

/**
 * The modifiers as they act: each tracked one with its fitted timing under its own params, an orgasm's tracked spurts
 * added where it has no hand-placed spurt. runOver(t0, t1) -> the run under the span (with channels) | null; own(m) ->
 * the modifier's own runs; snap(t) -> where a tracked spurt lands (paw-r9nh: the start of its frame, as a hand-placed one).
 * reaches(m, depth) -> does m's measured depth (measureOf) reach what plays there (commands-fx.js depthPlays)?
 * -> {list (the same array when nothing is tracked), by: Map(id -> assignedOf result)}.
 */
export function resolveTracked(fx = [], runOver, own = () => [], snap = (t) => Math.round(t), reaches = () => true) {
  const by = new Map(), out = [];
  let follows = false;
  for (const m of fx) {
    const mine = !m.muted && !m.baked && REACTS[m.kind] ? own(m) : null, shot = mine && runOver(m.t0, m.t1), tr = mine ? assignedOf(m, mine, shot) : null;
    // stage 4: measureSpans' own gate (the run its src names measures it): the depth is in the shot's points already, its
    // curve stays out, whether or not a knot fits that run (paw-xwnl; a push / pull follows it, one way). paw-14ueq: only where it
    // reaches them; over his hand-placed points it goes nowhere (tracking/signal-store.js spansOf splices into a shot's run), so the curve plays
    const mr = mine && m.src?.run ? [...mine, shot].find((r) => r?.id === m.src.run) : null, depth = mr && measureOf(m, mr), inPlay = !!depth && reaches(m, depth);
    // owner Dec 18: a Push in / Pull out over a run follows the motion under it, one way (lib/fx pushFollow); his own timing wins,
    // and so does the tracked timing where what plays under it is not that motion
    const follow = isPushFx(m) && !!(shot || tr) && !(depth && !inPlay && tr?.params) && !ownMove(m), as = (e) => (follow ? ((follows = true), { ...e, follow }) : e);
    if (inPlay) {
      by.set(m.id, { ...(tr && !tr.auto && tr.run === mr.id ? tr : { part: 'penis', ch: m.src.ch, run: mr.id, own: mr.mod === m.id, tracker: mr.tracker }), measured: true });
      out.push(follow ? as(m) : { ...m, muted: true });
      continue;
    }
    if (!tr) { out.push(as(m)); continue; }
    by.set(m.id, tr);
    out.push(as(tr.params ? { ...m, params: { ...tr.params, ...m.params } } : m));
    if (tr.spurts && !fx.some((e) => e.kind === 'spurt' && e.t0 >= m.t0 && e.t0 <= m.t1)) out.push(...tr.spurts.map((t, i) => ({ id: `${m.id}~s${i}`, kind: 'spurt', t0: snap(t), t1: snap(t), params: {} })));
  }
  return { list: by.size || follows ? out.sort((a, b) => a.t0 - b.t0) : fx, by };
}
