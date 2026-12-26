// mod-menu.js -- a modifier's pickers and its menu rows (UI audit 2, batch B). Three slots say what drives it, and a kind
// shows only its own (slotsOf, from mods-tracked REACTS, lib/fx PULSED and its kind's `strength`):
//   timing    what times an Orgasm, a Tie / Untie, a Push in / Pull out: one row per thing it could play (timingItems), said as
//             what plays: a run's times, depth or contractions, the strokes under it, its own curve
//   pulses    what places a Throbbing's / Winking's pulses: an even beat (its own, or at a tracked run's pace) or the picture:
//             the part's own mask (a SAM job, or the run its src names: call 2) or a SAM run's (and which signal, Invert)
//   strength  what scales each hit between the weakest and the strongest: Flat, Thrust, a tracked part (its own runs'
//             first), a SAM run's mask, the mask of a SAM job of its own; sourceItems: the same for any number that can
//             follow something (lib/fx.js drivable), what the card's Driven by picks from
// Every row runs a command (one undo step) and carries `peek`, the patch the hover preview writes (strength-follow.js
// followPeek); a row ends that preview before it commits (endPeek). The guards are one rule for every surface: a SAM job
// runs on MASK_MAX_MS or less, a mask needs more than one beat period, an empty section is a row that tracks the part.
// modMenuItems: the rows every modifier menu shares (the Actions row, the Hand edits row, the stroke lane's handles); no
// section, no Change and no Delete, those are the caller's.
import { FX_KINDS, fxParams, PULSED, MASK_MAX_MS, NEAR_PULSE_MS, isPushFx, isPointFx, knotMode, throbPulses, throbEven, throbEnd, maskOf, pulseNear, drivable, driveOf, canOnly, canOnlyDir, onlyOf, withOnly, orderOf, moveInOrder } from '../../lib/fx.js';
import { sourceOf } from '../../lib/fx-follow.js';
import { looksFor, lookKind } from '../../lib/fx-looks.js';
import { ownLooks, stateOf, pickLook } from './looks.svelte.js';
import { onlyWords, driveWords, cardTargets } from './card.js';
import { clip, canPaste } from './commands-card.js';
import { samKey, samSource } from '../../lib/mask-signal.js';
import { REACTS, sourcesOf, assignedOf, ownMove } from './mods-tracked.js';
import { ownRuns, trackerWord, ARM } from './mod-runs.js';
import { MASKS } from './mods.js';
import { linkMembers } from './fx-edit.js';
import { canSplit } from './owned-fx.js';
import { sourcesFor, ownTiming, actsAs, muteFx } from './commands-fx.js';
import { partsUnder, MASK_PARTS, followLabel, endPeek, peekSrc } from './strength-follow.js';
import { paced } from './commands-throb.js';
import { throbText, leftOut, hasMoments } from './throb-mask.js';
import { samRows, samLabel, pipes, autoSam, autoKey, runNo, SIGNAL_WORDS, THROB_SIGNALS, SIGNAL_TIPS } from './sam-source.js';
import { trackingOf, machineKnots } from './deps.js';
import { partLabel, partWord } from '../tracking/groups.js';
import { trackMod, paintSeed } from '../tracking/mod-track.js';
import { playheadFrameStart } from '../../lib/lane.js';
import { rowOf, lookPlace } from '../help/topics-modifiers.js';

export const TIPS = {
  timing: 'What its times and moves are read from',
  pulses: 'What places the pulses: a beat or the picture',
  strength: 'What scales each hit between weakest and strongest',
  env: 'How the strength changes from start to end',
  track: 'Use a run or your painted parts, else paint first',
  long: `The SAM job runs on ${MASK_MAX_MS / 1000} s or less; split it to use it`,
  short: 'The mask needs more than one beat period',
};
/** Strength over the span's presets (lib/fx ENV_PRESETS), FxEditor's segments too. */
export const ENV_OPTS = [{ value: 'flat', label: 'Flat', tip: 'The modifier in full over its whole span' }, { value: 'build', label: 'Build', tip: 'Builds up from nothing toward the end' },
  { value: 'fade', label: 'Fade', tip: 'Full at the start, fades to nothing' }, { value: 'swell', label: 'Swell', tip: 'Builds to the middle and fades again' }];
export const THROB_DIRS = [{ value: 'dip', label: 'Dip', tip: 'Each beat dips deeper and comes back' }, { value: 'swell', label: 'Swell', tip: 'Each beat swells shallower and comes back' }];
export const BAND_OPTS = [{ value: 'band', label: 'Band', tip: 'Strokes squeezed between the deep end and the ceiling' }, { value: 'hold', label: 'Deep hold', tip: 'Ceiling on the deep end: held deep between the spurts' }];
/** The choices under a kind's curve (fx-edit.js choicesOf), as a person reads them. */
export const CHOICE_OPTS = {
  match: { timing: [{ value: 'own', label: 'Own motion', tip: 'A bounce goes where the stroke’s own tracked motion has it' }, { value: 'shape', label: 'The shape', tip: 'A bounce goes where the shape has it' }] },
  wriggle: { dir: [{ value: 'up', label: 'On the way out', tip: 'Slip on the strokes going out' }, { value: 'down', label: 'In', tip: 'Slip on the strokes going in' }, { value: 'both', label: 'Both', tip: 'Slip on every stroke' }] },
  shudder: { at: [{ value: 'deep', label: 'Deep end', tip: 'Shake around the deep turns' }, { value: 'top', label: 'Out end', tip: 'Shake around the out turns' }, { value: 'both', label: 'Both', tip: 'Shake around every turn' }] },
  amplitude: { pivot: [{ value: 'mid', label: 'Middle', tip: 'Scale around the middle of the strokes' }, { value: 'top', label: 'Out', tip: 'Keep the out turns where they are' }, { value: 'bottom', label: 'Deep', tip: 'Keep the deep turns where they are' }, { value: 'mean', label: 'Mean', tip: 'Scale around the mean depth' }] },
};
const MASK_WORDS = { penis: 'Penis', balls: 'Balls', knot: 'Knot', anus: 'Anus', slit: 'Slit', stomachbulge: 'Stomach bulge', neckbulge: 'Neck bulge' };

/** The slots modifier e has, in menu order: 'timing' | 'pulses' | 'strength'. A Knotting (cycles) has no timing; a Throbbing's
 *  pace is one of its pulses' sources. */
export function slotsOf(e) {
  const k = e?.kind, out = [];
  if (REACTS[k] && !PULSED.has(k) && (k !== 'knotting' || knotMode(e.params) !== 'cycles')) out.push('timing');
  if (PULSED.has(k)) out.push('pulses');
  if (FX_KINDS[k]?.strength) out.push('strength');
  return out;
}

/** F1 on a row whose words are not a name in the guide (MenuList `help`): its place in the Modifier reference. */
const F1 = (at) => ({ help: `modifiers-reference#${at}` }), FROM = 'timing-from-and-pulses-from/';
const F1_TIMING = { Times: 'times-of-', Depth: 'depth-in-', Contractions: 'contractions-in-' };

const go = (app, id, args) => () => { endPeek(); return app.commands.run(id, args); };
const radio = (label, checked, tip, o) => ({ label, type: 'radio', checked: !!checked, tip, ...o });
const groupOf = (ch) => String(ch || '').replace(/^sem_/, '').replace(/_(scale|in)$/, '');
/** A timing source's words: '#3 SAM · Top penis'. */
const srcName = (app, s) => `#${runNo(app, s.run)} ${trackerWord(s.tracker)} · ${partLabel(groupOf(s.ch))}`;
/** The part it reacts to, one name everywhere: 'the penis', 'the balls', 'the hole' ('': none). */
const thePart = (e) => (e.kind === 'winking' ? MASKS.winking.part : REACTS[e.kind] ? `the ${partWord(REACTS[e.kind])}` : '');
const oneBeat = (e, p = fxParams(e)) => PULSED.has(e.kind) && p.period >= e.t1 - e.t0;

/** Track the part it reacts to (tracked for it already: again, the old run shelved; an undo brings it back), or paint it. A kind no
 *  tracked part times (mod-runs.js ARM) has no Track; a Winking's painting seeds its mask. [] = neither. */
function trackRows(app, e) {
  const part = thePart(e), again = ownRuns(trackingOf(app)?.runs, e).at(-1), key = app.commands?.keysFor?.('track.gridFrame')?.[0];
  if (!part) return [];
  return [{ separator: true },
    ...(!ARM[e.kind] ? [] : [{ ...F1(FROM + 'track-the-penis-paint-the-penis-by-hand'), label: `Track ${part}${again ? ' again' : ''}…`, tip: again ? 'A new run; undo brings the old one back' : TIPS.track, shortcut: key, run: () => { endPeek(); trackMod(app, e.id, null, again ? { replace: again.id } : undefined); } }]),
    { ...F1(FROM + 'track-the-penis-paint-the-penis-by-hand'), label: `Paint ${part} by hand…`, tip: ARM[e.kind] ? 'Paint it on a frame inside this, then track it' : 'Its mask then starts from your painting', run: () => { endPeek(); paintSeed(app, e.id); } }];
}
/** The Signal rows of a SAM run's part `on` (row(key, label, tip) makes one). */
function signalRows(app, on, row, words = SIGNAL_WORDS) {
  const ch = trackingOf(app)?.run?.(on.run)?.channels || {}, has = (k) => ch[`sem_${on.group}_area`] && (k === 'area' || ch[`sem_${on.group}_alen`]);
  return [{ section: 'Signal', ...F1('driven-by/sam-runs') }, ...Object.keys(words).map((k) => ({ ...row(samKey(on.run, on.group, k), words[k], words !== SIGNAL_WORDS && !k ? "How big the mask is" : SIGNAL_TIPS[k], on.signal === k || (!k && !(on.signal in words))),
    ...(has(k) ? {} : { disabled: true, tip: 'This run stored no length, only Area' }) }))];
}

/** What modifier q (e, or e with another source) would play: {sig (two sources that play the same share it), label, src (the source
 *  read | null)}. */
function plays(app, q) {
  const inner = (app.doc.fx || []).filter((x) => x.kind === 'spurt' && x.t0 >= q.t0 && x.t0 <= q.t1), { list, by } = actsAs(app, [q, ...inner].sort((a, b) => a.t0 - b.t0));
  const s = by.get(q.id) ?? null, { src: _, ...a } = list.find((x) => x.id === q.id), spurts = list.filter((x) => x.kind === 'spurt');   // eslint-disable-line no-unused-vars
  const read = !s ? '' : spurts.length > inner.length ? 'Contractions in' : s.measured && !a.follow ? 'Depth in' : s.params && !a.follow && !(isPushFx(q) && ownMove(q)) && JSON.stringify(a.params) !== JSON.stringify(q.params) ? 'Times of' : '';
  const label = read ? `${read} ${srcName(app, s)}` : q.kind === 'orgasm' ? (inner.length ? 'The spurts placed in it' : 'No spurts') : a.follow ? 'The strokes under it' : isPushFx(q) && ownMove(q) ? 'Its own times' : 'Its own curve';
  return { sig: JSON.stringify(a.follow ? 'follow' : [read && s.measured ? [s.run, s.ch] : 0, a, spurts.map((x) => x.t0)]), label, src: read ? s : null };
}
const TIMING_TIPS = { Contractions: 'One spurt on each contraction the run tracked', Depth: 'Play how deep the run measured it', Times: 'Push and pop when the run shows them', No: 'Nothing places spurts in it' };
const timingTip = (l) => (l === 'The strokes under it' ? 'Play the strokes under it, one way' : l === 'The spurts placed in it' ? 'Only the spurts you placed' : TIMING_TIPS[l.split(' ')[0]] ?? 'As its handles are set, reading no run');
/** One row per thing e could play, what plays now checked; a run that would change nothing is off and says why. */
function timingItems(app, e) {
  const { own, shot } = sourcesFor(app, e), now = plays(app, e), k = isPushFx(e) ? ownTiming(app, e) : null, seen = new Set(), rows = [], idle = new Map();
  const add = (q, run, peek, cand) => {
    const p = plays(app, q);
    if (cand && p.src?.run !== cand.run) { idle.set(srcName(app, cand), 1); return; }
    if (seen.has(p.sig) && q !== e) return;
    seen.add(p.sig);
    const at = F1_TIMING[p.label.split(' ')[0]];
    rows.push(radio(p.label, p.sig === now.sig && p.label === now.label, timingTip(p.label), { run, peek, ...(at && F1(FROM + at)) }));
  };
  const FREE = { push: null, popAt: null, path: null }, having = (patch) => Object.fromEntries(Object.entries({ ...e.params, ...patch }).filter(([, v]) => v != null));
  // a push's own times would play instead of any source: picking one clears them, one step
  const src = (v, cand) => { const { src: _, ...bare } = isPushFx(e) ? { ...e, params: having(FREE) } : e; add(v == null ? bare : { ...bare, src: v }, go(app, 'timeline.fx.source', { id: e.id, src: v, own: false }), { src: v, ...(isPushFx(e) && { params: FREE }) }, cand); };   // eslint-disable-line no-unused-vars
  for (const c of sourcesOf(e, own, shot)) src({ run: c.run, ch: c.ch }, c);
  src(null);
  src('none');
  if (k && !ownMove(e)) add({ ...e, params: having({ ...k, path: null }) }, go(app, 'timeline.fx.timing', { id: e.id, own: true }), { params: { ...k, path: null } });
  if (!rows.some((r) => r.checked)) add(e, endPeek, {});   // as it is: his own times, also where they are still the run's
  const why = e.kind === 'orgasm' ? 'The spurts placed in it play instead' : isPushFx(e) ? 'The strokes under it play instead' : 'Its own times play instead';
  return [...rows, ...[...idle.keys()].map((l) => radio(l, false, why, { disabled: true, ...F1(FROM + 'timing-from') })), ...trackRows(app, e)];
}

const bpm = (ms) => `${Math.round(60000 / ms)} bpm`;
/** The tracked run that sets the even beat's pace now (mods-tracked.js: only while it has no period of its own) | null. */
function paceOf(app, e) {
  if (!REACTS[e.kind] || e.params?.period != null) return null;
  const { own, shot } = sourcesFor(app, e);
  return assignedOf(e, own, shot);
}
/** Why the card's "Beat every" plays nothing now ('' = it does): fx-edit.js throbModel says so on its handle. */
export function beatIdle(app, e) {
  if (!PULSED.has(e?.kind) || oneBeat(e)) return '';
  if (hasMoments(app.doc.fx || [], e)) return `only the ${e.kind === 'winking' ? 'winks' : 'throbs'} placed in it play`;
  if (!throbEven(e)) return 'the pulses come from the picture';
  const s = paceOf(app, e);
  return s ? `${srcName(app, s)} sets the pace` : '';
}

function pulseItems(app, e) {
  const p = fxParams(e), M = MASKS[e.kind], auto = autoKey(app, e), src = p.beat === 'mask' ? samSource(p.maskFrom) : null, on = src && pipes(app, src) && p.maskFrom !== auto ? src : null;
  const short = oneBeat(e, p), long = e.t1 - e.t0 > MASK_MAX_MS, even = p.beat !== 'mask' || short || (long && !samSource(p.maskFrom)), placed = hasMoments(app.doc.fx || [], e);
  const off = placed ? `Only the ${e.kind === 'winking' ? 'winks' : 'throbs'} placed in it play` : short ? TIPS.short : '';
  const row = (from, label, tip, checked) => radio(label, checked && !even, off || tip, { run: go(app, 'timeline.throb.source', { id: e.id, from }), peek: { params: { beat: 'mask', maskFrom: from ?? auto } }, ...(off ? { disabled: true } : {}) });
  const parts = samRows(app, e.t0, e.t1).filter((s) => samKey(s.run, s.group) !== auto);
  if (on && !parts.some((s) => s.run === on.run && s.group === on.group)) parts.unshift({ ...on, label: samLabel(app, { ...on, signal: '' }) });
  // the paces a run could set, each once
  const { own, shot } = sourcesFor(app, e), pace = paceOf(app, e), paces = new Map();
  if (REACTS[e.kind] && !short) for (const c of [...(pace ? [pace] : []), ...sourcesOf(e, own, shot)]) if (!paces.has(bpm(c.params.period))) paces.set(bpm(c.params.period), c);
  const beat = (label, checked, tip, to) => radio(label, even && checked, placed ? off : tip, { run: go(app, 'timeline.throb.beat', { id: e.id, beat: 'even', ...(to && { pace: to }) }), peek: { edit: paced(app, to) }, ...(placed ? { disabled: true } : {}) });
  const a = auto && autoSam(app, e);
  return [
    { ...beat(short ? 'One beat' : `Even beat · ${bpm(p.period)}`, !pace, short ? 'One beat, as long as its span' : `A beat every ${Math.round(p.period)} ms, reading no picture`, pace ? 'own' : undefined), ...F1(FROM + 'even-beat') },
    { section: 'From the picture', ...F1(FROM + 'pulses-from') },
    { ...row(null, a ? `${M.pick} · run #${runNo(app, a.run)}` : M.pick, a ? "Read its own run's mask, with no new job" : `SAM follows ${M.part} here, then places the pulses`, p.beat === 'mask' && !on), ...(!a && long && !off ? { disabled: true, tip: TIPS.long } : {}) },
    ...parts.map((s) => ({ ...row(samKey(s.run, s.group), s.label, "Read the pulses from this run's mask, with no new job", !!on && on.run === s.run && on.group === s.group), ...F1(FROM + 'a-sam-run') })),
    ...(e.kind === 'throbbing' ? [invertRow(app, e)] : []),
    ...(on ? signalRows(app, on, row, e.kind === 'throbbing' ? THROB_SIGNALS : SIGNAL_WORDS) : []),
    ...(paces.size ? [{ section: "Even beat at a run's pace", ...F1(FROM + 'even-beat-at-a-runs-pace') }, ...[...paces].map(([w, c]) => ({ ...beat(`${w} · ${srcName(app, c)}`, !!pace && bpm(pace.params.period) === w, 'An even beat, as fast as this run throbs', { run: c.run, ch: c.ch }), ...F1(FROM + 'even-beat-at-a-runs-pace') }))] : []),
    ...trackRows(app, e),
  ];
}
/** Invert on the pulses' source (paw-mhtcu): which end of the size's swing a pulse lands on; nothing to invert on an even beat. */
function invertRow(app, e) {
  const p = fxParams(e), off = throbEven(e, p) || hasMoments(app.doc.fx || [], e) || !maskOf(e, p)?.twitches?.some((x) => x.end), to = throbEnd({ ...p, invert: !p.invert }) === 'small' ? 'smallest' : 'biggest';
  return { label: 'Invert', type: 'checkbox', checked: !!p.invert, disabled: off, tip: off ? 'Only for pulses read from the picture' : `Land each pulse where it is ${to}`, run: go(app, 'timeline.throb.invert', { id: e.id }), peek: { params: { invert: p.invert ? null : true } } };
}

const PLAIN_ROWS = [['thrust', 'Thrust', 'Stronger on the deeper, faster thrusts'], ['size', 'Stroke size', 'Stronger on the longer strokes'], ['speed', 'Stroke speed', 'Stronger on the faster strokes'], ['progress', 'Progress', 'Grows from the start of the span to its end'], ['random', 'Random', 'A different amount on every stroke']];
/** What number `key` of modifier e can follow: nothing, the sources that need no tracking, the parts and masks there are here (one that is
 *  not there says what to do). Hovered, a row plays (`peek`). */
export function sourceItems(app, e, key) {
  const cur = driveOf(e)[key]?.src ?? null, long = e.t1 - e.t0 > MASK_MAX_MS, f = sourceOf(cur), on = f?.src === 'sam' && pipes(app, f) ? f : null;
  const row = (from, label, tip, o = {}) => radio(label, cur === from, tip, { run: go(app, 'timeline.fx.drive', { id: e.id, key, src: from }), peek: peekSrc(key, from), ...o });
  const parts = partsUnder(app, e.t0, e.t1, e.id), sam = samRows(app, e.t0, e.t1);
  return [
    row(null, 'Flat', 'The same over the whole span'),
    ...PLAIN_ROWS.map((r) => row(...r)),
    ...(parts.length ? [{ section: 'Tracked parts', ...F1('driven-by/tracked-parts') }, ...parts.map((q) => row(`part:${q.name}`, q.label, `Stronger where ${partLabel(q.name)} moves more`, F1('driven-by/tracked-parts')))] : []),
    ...(sam.length ? [{ section: 'SAM runs', ...F1('driven-by/sam-runs') }, ...sam.map((s) => row(`sam:${samKey(s.run, s.group)}`, s.label, "Stronger where this run's mask grows or stretches", { checked: !!on && on.run === s.run && on.group === s.group, ...F1('driven-by/sam-runs') }))] : []),
    ...(on ? signalRows(app, on, (k, label, tip, c) => row(`sam:${k}`, label, tip, { checked: c, ...F1('driven-by/sam-runs') })) : []),
    { section: 'SAM job of its own', ...F1('driven-by/sam-job-of-its-own') },
    ...MASK_PARTS.map((q) => row(`mask:${q}`, MASK_WORDS[q] ?? partWord(q), `Stronger where SAM sees the ${partWord(q)} grow or stretch`, { ...F1('driven-by/sam-job-of-its-own'), ...(long && { disabled: true, tip: TIPS.long }) })),
    ...trackRows(app, e),
  ];
}
/** Each number of e that can follow something, a submenu of its sources; free: only those that follow nothing yet (the card's +). */
export function numberItems(app, e, { free = false } = {}) {
  const D = driveOf(e), N = canDrive(e) ? drivable(e.kind) : [];
  return N.filter((d) => !free || !D[d.key]).map((d) => ({ label: d.label, help: rowOf(lookKind(e), d.key), tip: 'Pick what it follows', detail: free ? undefined : D[d.key] ? followLabel(D[d.key].src, app) : 'Flat', items: sourceItems(app, e, d.key) }));
}
/** A Tie / Untie is one knot: nothing in it to scale along the way. */
export const canDrive = (e) => !!e && drivable(e.kind).length > 0 && !(e.kind === 'knotting' && knotMode(e.params) !== 'cycles');

/** The rows of one picker of modifier e: slot 'timing' | 'pulses' | 'strength' ([] for a slot its kind lacks). */
export function driveItems(app, e, slot) {
  if (!e || !slotsOf(e).includes(slot)) return [];
  return slot === 'timing' ? timingItems(app, e) : slot === 'pulses' ? pulseItems(app, e) : sourceItems(app, e, FX_KINDS[e.kind].strength.key);
}

/** What places e's pulses now, in words: the part or the run and how many, or the even beat and, when the mask cannot play, why. */
function pulseWord(app, e) {
  const p = fxParams(e), now = throbText(app, e), cap = now[0].toUpperCase() + now.slice(1), src = samSource(p.maskFrom), pace = paceOf(app, e);
  if (e.muted || e.baked || hasMoments(app.doc.fx || [], e)) return cap;
  if (!throbEven(e, p)) { const n = throbPulses(e, p).length; return `${src && p.maskFrom !== autoKey(app, e) && pipes(app, src) ? samLabel(app, src) : MASKS[e.kind].pick} · ${n} pulse${n === 1 ? '' : 's'}`; }
  if (oneBeat(e, p)) return 'One beat';
  return p.beat === 'mask' ? cap : pace ? `Even beat · ${bpm(pace.params.period)}, ${srcName(app, pace)}` : `Even beat · ${bpm(p.period)}`;
}
/** The line under "Pulses from": where each one lands, and the stretch the picture gives none for. */
function pulseSay(app, e) {
  const p = fxParams(e), move = p.dir === 'swell' ? 'swell' : 'dip';
  if (hasMoments(app.doc.fx || [], e)) return 'Delete those to play a beat or the picture again';
  if (oneBeat(e, p)) return 'Its span is one beat long';
  if (throbEven(e, p)) return `One ${move} every ${Math.round(paceOf(app, e)?.params.period ?? p.period)} ms`;
  const out = leftOut(e);
  return `${maskOf(e, p).twitches.some((x) => x.end) ? `Each ${move} lands where it is ${throbEnd(p) === 'small' ? 'smallest' : 'biggest'}` : `One ${move} on each ${e.kind === 'winking' ? 'clench' : 'twitch'}`}${out ? `; ${out}` : ''}`;
}
/** A slot's label, tip and current choice in words (the menus' submenu rows, FxEditor's chips); say, invert: the card's line and switch. */
export function slotInfo(app, e, slot) {
  if (slot === 'timing') return { label: 'Timing from', tip: TIPS.timing, word: plays(app, e).label };
  if (slot === 'pulses') { const word = pulseWord(app, e); return { label: 'Pulses from', tip: `${TIPS.pulses}\n${word}`, word, say: pulseSay(app, e), ...(e.kind === 'throbbing' && { invert: invertRow(app, e) }) }; }
  return { label: 'Strength follows', tip: TIPS.strength, word: followLabel(driveOf(e)[FX_KINDS[e.kind].strength.key]?.src, app) };
}

/** Which strokes, as rows: the ones a card's controls make in one click. */
function onlyItems(app, e) {
  const o = onlyOf(e), is = (x) => JSON.stringify(o) === JSON.stringify(x);
  const row = (label, tip, x) => radio(label, is(x), tip, { run: go(app, 'timeline.fx.only', { id: e.id, only: x }), peek: { edit: (q) => withOnly(q, x) } });
  return [row('All', 'Play on every stroke', null),
    ...(canOnlyDir(e) ? [row('On the way in', 'Play while the stroke goes in', { dir: 'in' }), row('On the way out', 'Play while the stroke comes out', { dir: 'out' })] : []),
    row('Every 2nd', 'Play on every other stroke', { every: 2, first: 0 }), row('Every 3rd', 'Play on one stroke of three', { every: 3, first: 0 }), row('Every 4th', 'Play on one stroke of four', { every: 4, first: 0 }),
    row('The big ones', 'Play on the longer strokes only', { size: 'big' }), row('The small ones', 'Play on the shorter strokes only', { size: 'small' }), row('Half at random', 'Play on about half of the strokes', { chance: 0.5, seed: 1 })];
}
/** Its place among the modifiers over it. */
function stackItems(app, e) {
  const S = orderOf(app.doc.fx, e.id), i = S.findIndex((x) => x.id === e.id), n = S.length;
  const to = (label, tip, k) => ({ label, ...F1('order/stack'), tip, disabled: k < 0 || k >= n || k === i, run: go(app, 'timeline.fx.order', { id: e.id, to: k }), peek: { list: (fx) => moveInOrder(fx, e.id, k) } });
  return [to('Play first', 'Shape the strokes before the others', 0), to('Play earlier', 'One place up in the order', i - 1), to('Play later', 'One place down in the order', i + 1), to('Play last', 'Work on what the others made', n - 1)];
}

/** The menu rows for effect e (owned or not); t: where the menu was opened (Split here, a pulse here); curve: what Curve… runs
 *  where the menu's row opens the curve itself (the Actions row's popover, the same as its double-click). No section, no
 *  Change, no Delete. What the card shows better (its curve, amount, choices) is not here. */
export function modMenuItems(app, e, { t, curve } = {}) {
  if (!e) return [];
  const id = e.id, p = fxParams(e), at = Number.isFinite(t) ? t : playheadFrameStart(app.player), run = (cmd, args) => go(app, cmd, { id, ...args }), own = ownLooks(app), look = stateOf(app, e), S = orderOf(app.doc.fx, id), n = cardTargets(app, id).length;
  const out = [
    { label: 'Curve…', shortcut: 'Double-click', tip: 'Drag the handles of its curve', run: curve || run('timeline.fx.curve') },
    { separator: true },
    { label: 'Look', ...F1('the-card/look'), tip: 'A ready setting for this kind', detail: look.text, items: looksFor(lookKind(e), own).map((l) => radio(l.name, !look.changed && look.look?.id === l.id, l.tip ?? 'A look you saved', { help: lookPlace(l), run: () => { endPeek(); pickLook(app, l, { e, src: 'menu' }); } })) },
    ...(canOnly(e) ? [{ label: 'Which strokes', tip: 'Play on some of the strokes only', detail: onlyWords(e), items: onlyItems(app, e) }] : []),
    ...slotsOf(e).filter((s) => s !== 'strength').map((s) => { const d = slotInfo(app, e, s); return { label: d.label, tip: d.tip, detail: d.word, items: driveItems(app, e, s) }; }),
    ...(canDrive(e) ? [{ label: 'Driven by', tip: 'Let its numbers follow the strokes, a part or a mask', detail: driveWords(e, (src) => followLabel(src, app)) || 'Flat', items: numberItems(app, e) }] : []),
    ...(S.length > 1 ? [{ label: 'Stack', tip: 'Its place among the modifiers over it', detail: `${S.findIndex((x) => x.id === id) + 1} of ${S.length}`, items: stackItems(app, e) }] : []),
    { separator: true },
    { label: 'Copy settings', tip: 'Take its settings, to paste onto others', run: run('timeline.fx.copySettings') },
    { label: n > 1 ? `Paste settings onto ${n}` : 'Paste settings', ...F1('the-right-click-menu/copy-settings-paste-settings'), tip: clip.e ? 'Put the copied settings onto it; its place stays' : 'Copy the settings of a modifier first', disabled: !canPaste(app, id), run: run('timeline.fx.pasteSettings') },
    { label: 'Reset', ...F1('the-right-click-menu/reset'), tip: 'Back to the settings a new one has', run: run('timeline.fx.reset') },
    { label: 'Save as a look', ...F1('the-right-click-menu/save-as-a-look'), tip: 'Keep these settings as a look of your own', run: run('timeline.fx.saveLook') },
  ];
  const kind = [];
  if (PULSED.has(e.kind) && throbPulses(e, p)) {
    kind.push({ label: 'Add a pulse here', tip: 'Add a pulse on this frame', run: run('timeline.throb.pulse', { op: 'add', t: at }) },
      { label: 'Delete the pulse here', tip: `Delete the pulse within ${NEAR_PULSE_MS} ms of this frame`, disabled: !pulseNear(e, at), run: run('timeline.throb.pulse', { op: 'delete', t: at }) });
  }
  const mode = e.kind === 'knotting' ? knotMode(p) : null;
  if ((e.kind === 'throbbing' && !oneBeat(e, p)) || isPushFx(e) || mode === 'single' || mode === 'unknot') {
    kind.push({ label: 'Fit from motion', ...F1('the-right-click-menu/fit-from-motion'), tip: e.kind === 'throbbing' ? 'Fit the beat period to the tracked pulses' : 'Fit the timing to the tracked motion, levels stay', run: run('timeline.fx.fit') });
  }
  if (e.kind === 'match') kind.push({ label: 'Copy the stroke at the playhead', tip: 'The strokes under it take the shape of that one', run: run('timeline.fx.fit') });
  if (mode === 'single') {
    const ready = !!machineKnots?.ready(app);
    kind.push({ label: 'Fit to the Machine', tip: ready ? "Fit the push so the Machine's knot goes in at the pop" : 'Needs the Machine panel open in Machine mode', disabled: !ready, run: run('timeline.fx.fitMachine') });
  }
  if (kind.length) out.push({ separator: true }, ...kind);
  const linked = e.link ? linkMembers(app.doc.fx || [], id).length : 0;
  if (e.on && !isPointFx(e)) out.push({ separator: true },
    ...(canSplit(e) ? [{ label: 'Split here', ...F1('copy-split-link-and-mute/split-here'), tip: 'Two modifiers from here, each with its own settings', disabled: !(at > e.t0 && at < e.t1), run: go(app, 'timeline.marks.split', { id: e.on, t: at }) }] : []),
    { label: `Fit to the ${isPushFx(e) ? 'stroke' : 'shot'}`, ...F1('copy-split-link-and-mute/stretch-it-over-the-shot'), tip: `Its span becomes the ${isPushFx(e) ? 'stroke' : 'shot'} around this spot`, run: go(app, 'timeline.marks.fit', { id: e.on, t: at }) },
    ...(linked > 1 ? [{ label: `Unlink (×${linked})`, ...F1('copy-split-link-and-mute/separate-them-again'), tip: 'Each keeps the settings it has now', run: run('timeline.fx.unlink') }] : []));
  if (e.baked) out.push({ label: 'Unbake', tip: app.commands.whyNot?.('timeline.fx.unbake') || 'It plays live again', disabled: !app.commands.enabled('timeline.fx.unbake'), run: run('timeline.fx.unbake') });
  out.push({ separator: true }, { label: e.muted ? 'Unmute' : 'Mute', ...F1('the-card/mute'), tip: 'Turn it off without deleting it', shortcut: app.commands.keysFor?.('timeline.marks.mute')?.[0], run: () => { endPeek(); muteFx(app, id); } });
  return out;
}
