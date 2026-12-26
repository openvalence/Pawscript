// cleared.js -- the low-confidence hatches the owner clears (paw-hrsk), pure (test/cleared.test.mjs).
//
// A Flow pass's low-confidence hatch (features/timeline/low-confidence.js) shows over a run and never moves its points.
// doc.cleared [{kind: 'unsure', run, t0, t1}] (undoable, the .pawproj extra `cleared`) holds the owner's right-clicks:
// Checked on a hatch. A hatch of that run lying mostly (half or more) inside a cleared span is hidden.
// paw-dan2: also Describe's sections he deleted, {kind: 'act', auto} (the mark's signature, features/timeline/auto-acts.js
// forgetAct): a re-Describe never lays its act over that time again. They have no run, so no hatch reads them.
// paw-s1mb9: also the act chips he dismissed, {kind: 'chip', act ('base' | 'second'), t0, t1} (features/tracking/act-chips.js chipDismissed).

const mostly = (c, t0, t1) => Math.min(c.t1, t1) - Math.max(c.t0, t0) >= 0.5 * (t1 - t0);
/** Is the hatch over [t0, t1) of run `run` cleared in list? */
export const isCleared = (list, t0, t1, run) => (list || []).some((c) => c.run === run && mostly(c, t0, t1));
/** list with the hatch cleared (Checked); the same list when it is already. */
export const clearFlag = (list, t0, t1, run) => (isCleared(list, t0, t1, run) ? list || [] : [...(list || []), { kind: 'unsure', t0, t1, run }]);
/** doc.cleared as loaded: only well-formed entries (anything else is dropped). */
export const normCleared = (v) => (Array.isArray(v) ? v.filter((c) => (c?.kind === 'unsure' && typeof c.run === 'string' && c.t1 > c.t0) || (c?.kind === 'act' && typeof c.auto === 'string') || (c?.kind === 'chip' && (c.act == null || c.act === 'base' || c.act === 'second') && Number.isFinite(c.t0) && Number.isFinite(c.t1) && c.t1 > c.t0)) : []);
