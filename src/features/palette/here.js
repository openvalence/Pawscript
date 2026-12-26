// here.js -- the top section of F1's shortcut overlay (paw-idb5): the keys for what you are doing right now. The hint line
// under the Shots timeline and the tips on the project page went away; their keys are listed here, from the same commands
// (a rebinding shows), so nothing is lost. Pure (test/palette-here.test.mjs).
//
// An entry is [ids, what]: ids = one command id or several (shown side by side, 'cuts'), or {keys} for a key
// that is not a command (the project page's arrows; {keys, when: id}: off unless that command is enabled). Each tab lists its own; an entry whose commands are all unknown or
// unbound is left out, and one that does not apply right now (its `when`, e.g. no selection, no tool open) is `off`.

const HOME = [
  [{ keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] }, 'move between the projects'],
  [{ keys: ['Enter'] }, 'open the project'],
  [{ keys: [] }, 'type a letter or digit: filter the list'],
  [['tabs.next', 'tabs.prev'], 'next / previous tab'],
  ['file.open', 'open a video, script or project'],
  ['palette.open', 'every command'],
];
// the Actions row shows in every tab, so its keys are listed in each
const ROWS = [
  ['timeline.add', 'add an action, modifier or camera type'],
  ['timeline.actions.startHere', 'new action at the playhead'],
  ['timeline.add.spurt', 'a spurt at the playhead'],
  ['timeline.mod.repeat', 'add the last modifier again'],
  ['timeline.marks.mute', 'mute the selected modifiers'],
  ['lanes.delete', 'delete what is selected'],
];
// the old Shots-tab hint line, in its order (src/features/timeline/HintLine.svelte until paw-idb5)
const SCENES = [
  ['timeline.key.cut', 'cut here'],
  ['timeline.shot.cutaway', 'cutaway'],
  [['timeline.select.box', 'timeline.select.circle'], 'box / circle select shots'],
  [['timeline.key.prevCut', 'timeline.key.nextCut'], 'cuts'],
  [['timeline.key.nudgeEarlier', 'timeline.key.nudgeLater'], 'move the cut a frame'],
  ['timeline.zoom.frames', 'frames'],
  ...ROWS.slice(0, 3),
];
const TRACK = [
  ['track.gridFrame', 'Fusion track: the shot or range'],
  ['track.run', 'Track part: one painted part'],
  ['track.plan', 'track every action'],
  ['track.cancel', 'cancel the tracker job'],
  ['track.flipAtPlayhead', 'flip the shot at the playhead'],
  ['tracking.bake', 'bake: make the live points permanent'],
  ['tracking.groups', 'Groups: paint the tracked parts'],
  // the Groups tool's peek (a raw listener, no command): on while the tool is open (its brush key's `when`), off otherwise
  [{ keys: ['Space'], when: 'tracking.groupsSmaller' }, 'hold Space: scrub (move the mouse sideways; in the Groups tool Space does not play)'],
  ['tracking.groupsCopyFrom', 'Groups: copy from a similar frame'],
  ['tracking.groupsCircle', 'Groups: circle to fill'],
  ['tracking.groupsGrow', 'Groups: grow a dab into the part'],
  ['tracking.groupsLabels', 'Groups: labels smart / all / none'],
  ['tracking.groupsDepth', 'Groups: measure the part’s depth on the next Fusion track'],
  [['timeline.key.prevSeed', 'timeline.key.nextSeed'], 'previous / next painted frame, or start frame of a run (round the video)'],
  ['tracking.axisDraw', 'draw the stroke axis'],
  [['tracking.anchorIn', 'tracking.anchorOut'], 'a stroke’s bottom / top is here'],
  [['tracking.shaftOut', 'tracking.shaftHilt'], 'fully out / fully in here'],
  ...ROWS,
];
// the Groups tool changes what most keys mean (1-4 name the part, [ ] size the brush); shown while it is open (placeOf)
const GROUPS = [
  [{ keys: ['A'], when: 'tracking.groupsSmaller' }, 'assign the group under the pointer'],
  [{ keys: ['Shift+A'], when: 'tracking.groupsSmaller' }, 'type the part for it'],
  [['tracking.groupsSmaller', 'tracking.groupsBigger'], 'brush size'],
  [{ keys: ['G', 'S'], when: 'tracking.groupsSmaller' }, 'move / scale the active group'],
  ['tracking.groupsDelete', 'delete the active group'],
  ['tracking.groupsCircle', 'circle to fill'],
  ['tracking.groupsGrow', 'grow a dab into the part'],
  ['tracking.groupsKnot', 'knot brush'],
  ['tracking.groupsIgnore', 'paint an ignore region'],
  [{ keys: ['F'], when: 'tracking.groupsSmaller' }, 'flip the side (L / R)'],
  [{ keys: ['Alt+ArrowUp', 'Alt+ArrowDown'], when: 'tracking.groupsSmaller' }, 'suggestions looser / tighter'],
  [{ keys: ['Enter', 'Shift+Enter'], when: 'tracking.groupsSmaller' }, 'keep / decline the suggestions'],
  [{ keys: ['Escape'], when: 'tracking.groupsSmaller' }, 'close the tool'],
];
const REFINE = [
  // paw-5zpf: the selection modes and the clicks (Alt+click loop, Ctrl+click path: gestures, no command)
  [['lanes.mode.point', 'lanes.mode.segment', 'lanes.mode.stroke', 'lanes.mode.cycle'], 'select points / segments / strokes / cycles'],
  [{ keys: ['Alt'] }, 'Alt+click: the loop (every peak, stroke or cycle of the passage); Ctrl+click: the path from the active one'],
  ['lanes.selectToggle', 'select all / none (toggle)'],
  ['lanes.selectNone', 'select none'],
  ['timeline.select.box', 'box select'],
  ['timeline.select.circle', 'circle select: paint with the brush, the wheel sizes it'],
  ['lanes.grab', 'grab the selection'],
  ['lanes.scale', 'scale time and level (X time, Y level)'],
  ['lanes.rotate', 'rotate: tilt the levels about the pivot'],
  ['lanes.pivotMenu', 'the pivot: start, middle, end, playhead, active, individual'],
  ['lanes.extrude', 'extrude: a new point out of the active one (again: chain)'],
  ['lanes.duplicateGrab', 'duplicate and grab'],
  [['lanes.prevPoint', 'lanes.nextPoint'], 'previous / next point'],
  ['lanes.addPoint', 'a point on the line at the playhead'],
  ['lanes.repeatStroke', 'repeat the last stroke'],
  ['lanes.record', 'record live'],
  ['lanes.zoomSelection', 'zoom to the selection'],
  ['tool.repeat', 'repeat the last transform'],
  ...ROWS,
];
export const HERE = { home: HOME, scenes: SCENES, groups: GROUPS, track: TRACK, refine: REFINE, review: ROWS };
const NAMES = { home: 'Projects', scenes: 'Shots', groups: 'Groups', track: 'Track', refine: 'Refine', review: 'Review' };

/** Where F1 was pressed: 'home' (the project page is shown), 'groups' (the Groups tool is open: its keys are the ones that apply)
 *  or the editor's stage tab. */
export const placeOf = (app) => (app.tabs?.home ? 'home' : app.commands?.enabled?.('tracking.groupsSmaller') ? 'groups' : app.mode);

/**
 * -> {place, title, items: [{keys: [binding], what, off, ids?}]} for F1's top section and the palette's Here. reg: the command registry (keysFor, get,
 * enabled); keys are the first binding of each command (as the help list shows them).
 */
export function hereFor(app, reg = app.commands) {
  const place = placeOf(app), out = [];
  for (const [ids, what] of HERE[place] || []) {
    if (!Array.isArray(ids) && typeof ids === 'object') { out.push({ keys: ids.keys, what, off: !!ids.when && !reg.enabled(ids.when) }); continue; }   // a key that is no command
    const list = [ids].flat().filter((id) => reg.get(id) && reg.keysFor(id).length);
    if (!list.length) continue;
    out.push({ keys: list.map((id) => reg.keysFor(id)[0]), what, off: !list.some((id) => reg.enabled(id)), ids: list });   // ids: the palette's Here section (paw-m3b6)
  }
  return { place, title: 'Here: ' + (NAMES[place] || place), items: out };
}
