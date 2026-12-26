// kinds-hidden.js -- the kinds of timeline item the user can hide (setting 'timeline.hiddenKinds', every tab). A row that
// draws kinds (lane.js `kinds`) never folds away: with all its kinds hidden it leaves a STUB_H stub saying how many are hidden.

/** kind -> its name in the stub and the Rows tab. */
export const HIDEABLE = { base: 'Actions', secondary: 'Secondary actions', modifiers: 'Modifiers', moments: 'Moments', shots: 'Shots' };
export const STUB_H = 16;
const MARK = { base: 'base', secondary: 'second', modifiers: 'mod', moments: 'moment' };

/** @returns {Set<string>} the hidden kinds (one that is gone, as 'camera', is not in it) */
export const hiddenOf = (app) => new Set((app.settings.get('timeline.hiddenKinds', []) || []).filter((k) => Object.hasOwn(HIDEABLE, k)));

/** Hide (on) or show the kinds. */
export function setHidden(app, kinds, on) {
  const h = hiddenOf(app);
  for (const k of kinds) on ? h.add(k) : h.delete(k);
  app.settings.set('timeline.hiddenKinds', [...h]);
}

/** How many items of a kind T holds. */
export function kindCount(T, kind) {
  if (kind === 'shots') return T.shots?.length ?? 0;
  return (T.marks ?? []).filter((m) => m.kind === MARK[kind]).length;
}

/** A row with `kinds`: 'stub' when all of them are hidden, else 'shown'; any other row: 'folded' when collapsed, else 'shown'. */
export function rowState(row, hidden, collapsed) {
  if (row.kinds) return row.kinds.every((k) => hidden.has(k)) ? 'stub' : 'shown';
  return collapsed ? 'folded' : 'shown';
}
