// sam-source.js -- a modifier reads a SAM run that is already in the project instead of a SAM job of its own (owner
// 2026-12-18: "pipe existing sam into modifiers and pick what signal, for example the throb one you can't pick, its auto by
// default"). lib/mask-signal.js derives what it reads from the run's stored mask measures (no job, CPU):
//   Throbbing / Winking  p.maskFrom = 'run3:c2_penis[:area|:length]': the pulses (throb-mask.js syncSamMasks lands them as
//                        e.runMask; lib/fx.js maskOf plays them). No key: Auto, its own job as before.
//   Strength follows     p.strengthFrom = 'sam:run3:c2_penis[...]' (strength-follow.js, ctx.samStretch).
// The run deleted, or holding no mask data for that part: Auto again (the job), and a quiet toast says so once. Its data not
// loaded yet (the runs file still being read): it waits, no job.
// UI audit 2 call 2: Auto over a SAM run the modifier's src names (its own run, or the one it was given) plays that run's
// mask of its part (autoKey): maskFrom is written with that key, so no second SAM job runs; the picker reads it as Auto.
import { samParts, samKey, groupPart } from '../../lib/mask-signal.js';
import { fmtMs } from '../../lib/video.js';
import { FX_KINDS } from '../../lib/fx.js';
import { partLabel } from '../tracking/groups.js';
import { trackingOf } from './deps.js';
import { MASKS } from './mods.js';

export const SIGNAL_WORDS = { '': 'Area and length', area: 'Area', length: 'Length' };
/** Throbbing reads the size, the mask's area (throb.py swings), or the length alone: 'Area and length' and 'Area' are the same there. */
export const THROB_SIGNALS = { '': 'Size', length: 'Length' };
export const SIGNAL_TIPS = { '': "The mask's area and length together", area: "The mask's area only", length: "The mask's length only" };

/** src {run, group}: 'ok' (its mask data is here) | 'wait' (the run is in the project, its data not read yet) | 'gone'
 *  (deleted, or no mask data for that part). */
export function runState(app, src) {
  const tr = trackingOf(app), r = tr?.run?.(src.run);
  if (r?.channels?.[`sem_${src.group}_area`]) return 'ok';
  if (tr?.runsLoad || (!r && (app.doc.ghosts || []).some((g) => g.id === src.run))) return 'wait';
  return 'gone';
}
/** Does the modifier read the run (or wait for it)? Not when it is gone: then Auto. */
export const pipes = (app, src) => !!src && runState(app, src) !== 'gone';

export const runNo = (app, id) => { const tr = trackingOf(app), r = tr?.run?.(id); return r ? (tr.noOf?.(r) ?? r.n) : String(id).replace(/^run/, ''); };
/** '#3 SAM · Top penis' (+ ' · size' for one signal). */
export function samLabel(app, src) {
  return `#${runNo(app, src.run)} SAM · ${partLabel(src.group)}${src.signal ? ` · ${SIGNAL_WORDS[src.signal].toLowerCase()}` : ''}`;
}
/** The SAM run parts covering [t0, t1]: [{run, group, label}]. */
export const samRows = (app, t0, t1) => samParts(trackingOf(app)?.runs, t0, t1).map((s) => ({ ...s, label: samLabel(app, s) }));

/** The SAM run e.src names and its group of e's pulsed part (MASKS parts) with mask data -> {run, group, signal: ''} | null.
 *  The group the src channel names first ('sem_c2_penis_scale' -> c2_penis), else the run's first group of that part. */
export function autoSam(app, e) {
  const id = e?.src?.run, r = id ? trackingOf(app)?.run?.(id) : null, parts = MASKS[e?.kind]?.parts;
  if (!r?.channels || !parts) return null;
  const named = /^sem_([a-z0-9_]+?)_(scale|in)$/.exec(e.src.ch || '')?.[1], all = Object.keys(r.channels).map((k) => /^sem_([a-z0-9_]+)_area$/.exec(k)?.[1]);
  const g = [named, ...all].find((x) => x && parts.includes(groupPart(x)) && r.channels[`sem_${x}_area`] && r.channels[`sem_${x}_alen`]);
  return g ? { run: id, group: g, signal: '' } : null;
}
/** Auto's maskFrom for e (autoSam's key) | null (Auto runs its own job). */
export const autoKey = (app, e) => { const s = autoSam(app, e); return s ? samKey(s.run, s.group) : null; };

const said = new WeakMap();
/** Says once per modifier and source that its run is gone and what it plays instead (`instead`: 'its pulses are read from the penis again'). */
export function sayGone(app, e, src, key, instead) {
  let s = said.get(app);
  if (!s) said.set(app, (s = new Set()));
  const k = `${e.id}|${key}`;
  if (s.has(k)) return;
  s.add(k);
  const r = trackingOf(app)?.run?.(src.run);
  app.toast?.(`${FX_KINDS[e.kind]?.label ?? e.kind} ${fmtMs(e.t0)}: run #${runNo(app, src.run)} ${r ? `has no mask of ${partLabel(src.group)}` : 'is gone'}, so ${instead}`, 'quiet');
}
