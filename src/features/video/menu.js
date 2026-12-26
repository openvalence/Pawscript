// menu.js -- the menus of what draws over the picture (paw-j5tlo): the stage's right-click menu, and the right-click menus that
// replaced the double-click resets of the playback bar's overlay buttons. Rows are the commands' own (a `command` id, so the
// Quick-menu / Assign-shortcut right click works on them, their key and their checked state), never a second copy of a toggle.
import { fmtMs } from './frames.js';
import { metaOf } from '../../app/settings.svelte.js';

/** A row that runs command `id` (its key and its check come from the command); none when the feature that owns it is not loaded. */
export function cmdRow(app, id, label, o = {}) {
  const c = app.commands?.get?.(id);
  if (!c) return [];
  let checked;
  try { checked = c.checked ? !!c.checked(app) : undefined; } catch { checked = undefined; }
  const on = app.commands.enabled(id);
  return [{ label, command: id, shortcut: app.commands.keysFor(id)[0], ...(checked !== undefined && { type: 'checkbox', checked }), disabled: !on, tip: on ? o.tip : app.commands.whyNot(id), run: () => app.commands.run(id) }];
}

/** What a run can draw over the picture, each with its place in the guide */
const SEES = { groups: 'groups', direction: 'direction', blobs: 'tracker-view', off: 'points-only' };
export const runOverlays = () => metaOf('tracking.trails').options.map((o) => ({ ...o, help: `tracking-reference#what-the-tracker-sees/${SEES[o.value]}` }));

/** Every overlay in one list, each with its state: what is drawn over the picture, wherever it is switched on today. */
export function overlayItems(app) {
  const trails = runOverlays(), cur = app.settings?.get?.('tracking.trails') ?? 'blobs';
  return [
    ...cmdRow(app, 'video.hud', 'Readouts'),
    ...cmdRow(app, 'video.posBar', 'Position bar'),
    ...cmdRow(app, 'video.posBarShaft', 'Position bar on the shaft'),
    ...cmdRow(app, 'video.sr6', 'Six-axis preview'),
    ...cmdRow(app, 'video.sim', 'Device view'),
    { separator: true },
    ...cmdRow(app, 'tracking.shaftOverlay', 'Shaft on the video'),
    ...cmdRow(app, 'tracking.activityToggle', 'Tracking activity'),
    ...cmdRow(app, 'tracking.skeleton', 'Skeleton'),
    ...cmdRow(app, 'hydra.toggle', 'What the tagger sees'),
    ...cmdRow(app, 'finder.toggle', 'What Suggest sees'),
    ...(app.settings?.set ? [{ separator: true }, { label: 'Run overlay', items: trails.map((o) => ({ label: o.label, help: o.help, type: 'radio', checked: cur === o.value, run: () => app.settings.set('tracking.trails', o.value) })) }] : []),
  ];
}

/** The stage's menu (right click on the picture): the frame, what is drawn over it, the frame out, and in the Track tab the groups. */
export function stageItems(app) {
  const p = app.player, frame = p.clock?.frameAt?.(p.displayMs) ?? p.frame;
  const t = fmtMs(p.displayMs).replace(/(\.\d)\d\d$/, '$1');
  return [
    { section: `${t} · f${frame}` },
    { label: 'Overlays', icon: 'layers', items: overlayItems(app) },
    { separator: true },
    ...cmdRow(app, 'video.copyFrame', 'Copy frame'),
    ...cmdRow(app, 'video.saveFrame', 'Save frame…'),
    ...(app.mode === 'track' && app.commands?.get?.('tracking.groups') ? [{ separator: true }, ...cmdRow(app, 'tracking.groups', 'Open in Groups')] : []),
  ];
}

// the three overlay buttons of the playback bar (and the overlays themselves): what a double-click used to reset, by name
export const posBarItems = (app) => [...cmdRow(app, 'video.posBar', 'Show the position bar'), ...cmdRow(app, 'video.posBarShaft', 'On the shaft'), { separator: true }, ...cmdRow(app, 'video.posBarReset', 'Back to its default place')];
export const sr6Items = (app) => [...cmdRow(app, 'video.sr6', 'Show the six-axis preview'), { separator: true }, ...cmdRow(app, 'video.sr6Reset', 'Back to its default place and view')];
export const simItems = (app) => [...cmdRow(app, 'video.sim', 'Show the device view'), { separator: true }, { label: 'Side', help: 'playback#the-device-view/side', items: [['left', 'Left'], ['right', 'Right']].map(([v, l]) => ({ label: l, type: 'radio', checked: (app.player.ui.simSide || 'right') === v, run: () => app.player.setUi({ simSide: v }) })) }];
