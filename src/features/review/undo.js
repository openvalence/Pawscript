// undoAction(app): the Undo button of a toast for the edit just made. It undoes only while that edit is still the top step of the
// history (app.history.topId, read after the edit); after anything else was done, undoing would take back the wrong thing.
// (tracking.svelte.js does the same for its own toasts.)
export function undoAction(app) {
  const top = app.history?.topId;
  return { label: 'Undo', run: () => { if (app.history?.topId === top) app.undo(); } };
}
