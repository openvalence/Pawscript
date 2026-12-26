// commands-throb.js -- a Throbbing modifier's pulses from the penis mask (paw-059jm, throb-mask.js), from its mark's menu
// (marks-menu.js): which beat it plays, a pulse added at the spot, the pulse nearest the spot deleted. One undo step each;
// a pulse edit goes to the usage log with the mask's proposal (throb-mask.js notePulse). paw-dq7nt: a Winking modifier's too.
// Owner Dec 18: "Pulses from" in its editor (mod-menu.js driveItems 'pulses'): the even beat (its own period or a
// tracked run's pace), its own mask job or a SAM run's part that covers its span and which of its signals (sam-source.js), and
// Invert (paw-mhtcu: the pulse lands on the other end of the size's swing); one undo step each.
import { fxParams, throbPulses, editPulse, addPulse, pulseNear, PULSED } from '../../lib/fx.js';
import { samSource } from '../../lib/mask-signal.js';
import { samLabel, autoKey, runNo } from './sam-source.js';
import { notePick } from './owned-fx.js';
import { setFxParams } from './fx-edit.js';
import { commitFx, autoPulses } from './commands-fx.js';
import { notePulse, pulseStep, retryThrob } from './throb-mask.js';
import { MASKS } from './mods.js';
import { setFollow } from './strength-follow.js';

const fxOf = (app, id) => (app.doc.fx || []).find((e) => e.id === id && PULSED.has(e.kind)) ?? null;

/** e on the even beat at a tracked run's pace ({run, ch}: its src, no period of its own, which would win) or at its own ('own': the
 *  period it shows, written down since a run would set it otherwise). */
export const paced = (app, pace) => (e) => {
  const n = pace?.run ? autoPulses(app, e, { ...e, src: { run: pace.run, ch: pace.ch } }) : e, { period: _, ...rest } = n.params || {};   // eslint-disable-line no-unused-vars
  return { ...n, params: { ...rest, beat: 'even', ...(pace?.run ? {} : { period: fxParams(e).period }) } };
};
function setBeat(app, { id, beat, pace }) {
  const e = fxOf(app, id);
  if (!e || (beat !== 'mask' && beat !== 'even')) return false;
  const M = MASKS[e.kind];
  notePick(app, e.kind, { beat });
  if (beat === 'even' && pace) {
    const next = paced(app, pace)(e);
    commitFx(app, `${M.label}: even beat${pace.run ? ` at the pace of run #${runNo(app, pace.run)}` : ''}`, setFxParams(app.doc.fx, id, { beat, period: next.params.period }).map((x) => (x.id === id ? next : x)));
    return true;
  }
  if (fxParams(e).beat !== beat) commitFx(app, beat === 'mask' ? `${M.label}: pulses from ${M.mask}` : `${M.label}: even beat`, setFxParams(app.doc.fx, id, { beat }));
  if (beat === 'mask') retryThrob(app, id);   // picked again after a failure or a stop: the job runs again
  return true;
}

/** His pick: from = a SAM run's part (samKey) or null (the run its src names when it has the mask, else its own
 *  job); plays the mask. One undo step. */
export function setPulseSource(app, id, from) {
  const e = fxOf(app, id);
  if (!e) return false;
  const p = fxParams(e), auto = from == null;
  from ??= autoKey(app, e);
  notePick(app, e.kind, { beat: 'mask' });
  if (p.beat === 'mask' && (p.maskFrom ?? null) === from) return true;
  const M = MASKS[e.kind], src = samSource(from);
  commitFx(app, `${M.label}: pulses from ${auto ? M.part : samLabel(app, src)}`, setFxParams(app.doc.fx, id, { beat: 'mask', maskFrom: from ?? undefined }));
  app.usage?.note?.(`timeline:${M.usage}.source`, { from: auto ? 'auto' : from });
  if (!src) retryThrob(app, id);
  return true;
}

/** Invert: the pulse on the other end of the size's swing (lib/fx.js throbEnd). */
function invertPulses(app, id) {
  const e = fxOf(app, id), on = e && !fxParams(e).invert;
  if (e?.kind !== 'throbbing') return false;
  commitFx(app, `Throbbing: pulses ${on ? 'inverted' : 'not inverted'}`, setFxParams(app.doc.fx, id, { invert: on || undefined }));
  return true;
}

function pulse(app, { id, op, t }) {
  const e = fxOf(app, id), p = e && fxParams(e);
  if (!e || !throbPulses(e, p) || !Number.isFinite(t)) { app.toast(`Pick Pulses from › ${MASKS[e?.kind]?.pick ?? 'The penis'} first`, 'quiet'); return false; }
  if (op === 'add') {
    if (t < e.t0 || t > e.t1) { app.toast(`Add the pulse inside the ${MASKS[e.kind].label.toLowerCase()}`, 'quiet'); return false; }
    commitFx(app, pulseStep(e).add, setFxParams(app.doc.fx, id, { edits: addPulse(p.edits, t) }));
    notePulse(app, e, null, 'add', Math.round(t));
    return true;
  }
  const q = pulseNear(e, t);
  if (!q) { app.toast('No pulse near here', 'quiet'); return false; }
  commitFx(app, pulseStep(e).delete, setFxParams(app.doc.fx, id, { edits: editPulse(p.edits, q, null) }));
  notePulse(app, e, q, 'delete');
  return true;
}

const G = { group: 'marks', hidden: true };
export default [
  { id: 'timeline.throb.beat', title: 'Throbbing or Winking: pulses from the mask or an even beat', ...G, run: (app, a) => setBeat(app, a || {}) },
  { id: 'timeline.throb.source', title: 'Throbbing or Winking: pulses from a SAM run or its own mask', ...G, run: (app, a) => setPulseSource(app, a?.id, a?.from ?? null) },
  { id: 'timeline.throb.invert', title: 'Throbbing: invert its pulses', ...G, run: (app, a) => invertPulses(app, a?.id) },
  { id: 'timeline.fx.strength', title: 'Modifier: what its strength follows', ...G, run: (app, a) => { if (a?.id) setFollow(app, a.id, a.from ?? null); } },
  { id: 'timeline.throb.pulse', title: 'Throbbing or Winking: add or delete a pulse', ...G, run: (app, a) => pulse(app, a || {}) },
];
