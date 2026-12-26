// publish-state.js -- "v3 published · 14 edits since" (paw-up1r stage 2): the published version and the undo steps made
// after it (the applied ones: undoing back to the published state counts none). Pure over app.project / app.history.
import { finalAxes, detailsOf } from '../../lib/finish.js';
import { publishKey } from '../../app/project-history.js';

const held = new WeakMap();   // the published record -> the last content answer

/** -> {version, edits, changed, adopted, text} | {version: 0, text: 'Not published'} | null (no document / nothing to publish) */
export function publishState(app) {
  const P = app?.project, pub = P?.published;
  if (!P?.hasDoc) return null;
  if (!pub) return Object.values(app.doc.axes || {}).some((s) => s?.length) ? { version: 0, edits: 0, text: 'Not published' } : null;
  const edits = (app.history.entries || []).filter((e) => e.applied && e.time > pub.at).length;
  // the undo steps are this session's only: with none since (an undo past the publish, a cleared history, a reopen) the content
  // decides. Mid-gesture (a group open: every frame of a drag) the last answer stands; the gesture's end looks again
  let changed = edits > 0;
  if (!changed && pub.key) {
    if (app.history.busy) changed = held.get(pub) ?? false;
    else held.set(pub, (changed = publishKey(finalAxes(app, false), app.doc.bookmarks, detailsOf(app)) !== pub.key));
  }
  return { version: pub.version, edits, changed, adopted: !!pub.adopted, text: `v${pub.version} published${edits ? ` · ${edits} edit${edits === 1 ? '' : 's'} since` : changed ? ' · changed since' : ''}` };
}
/** The chip's tooltip for a publishState: at most 60 characters (docs/copy.md). changed counts the edits since too. */
export const publishTip = (s) => !s ? '' : !s.version ? 'Players see no script from this project until you publish'
  : `Players read v${s.version}${s.adopted ? ' from an old Save' : ''}${s.changed ? ' until you publish' : ', same as the project'}${s.adopted ? '' : ', click for history'}`;
