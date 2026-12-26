// The top bar: the menus, the workspace tabs, the project tabs, Undo, Redo and the search; what opens from it: the command palette,
// the shortcut list and the shortcut editor. An entry of a menu is answered by its command; the menu's submenus and section titles by
// the section of the list of commands that has them.
const MENU = 'interface#the-menus', CMD = 'commands#', KEY = 'keys#', PAL = 'interface#the-command-palette', LIST = 'interface#the-shortcut-list';
const REF = 'modifiers-reference#', EDITOR = KEY + 'change-a-key', ROW = 'timeline#right-click-an-action/';

// a menu of the top bar with all its submenus; tips: the section of tips.md that fits it
const menu = (label, tips) => ({ at: `.k-menu[aria-label="${label}"], .k-menu[aria-label="${label}"] .k-menu`, title: `${label} menu`, topic: `${MENU}/${label.toLowerCase()}`, in: [CMD + label.toLowerCase(), MENU, 'commands'], tips });

// the submenus: their panel (its section titles, the lines between) is the section of the list of commands
const SUBS = {
  File: { Frame: 'file--frame', Labeling: 'file--labeling' },
  Edit: { Timeline: 'edit--timeline', Add: 'edit--timeline--add', 'Modifier settings': 'edit--timeline--modifier-settings', 'Modifiers and hand edits': 'edit--timeline--modifiers-and-hand-edits', Looks: 'edit--timeline--looks',
    Inspector: 'edit--inspector', 'Quick transforms': 'edit--inspector--quick-transforms', Selection: 'edit--inspector--selection', 'Transform tools': 'edit--transform-tools', Record: 'edit--record', Points: 'edit--points',
    'Select mode': 'edit--select-mode', Nudge: 'edit--nudge', 'Grab, scale, rotate': 'edit--grab-scale-rotate', Pivot: 'edit--pivot', Transform: 'edit--transform' },
  Play: { Timeline: 'play--timeline', Shuttle: 'play--shuttle', Audio: 'play--audio', Playback: 'play--playback' },
  View: { 'Time and frames': 'view--time-and-frames', Appearance: 'view--appearance', Tracking: 'view--tracking', Timeline: 'view--timeline', Rows: 'view--rows', Inspector: 'view--inspector', Video: 'view--video', Snap: 'view--snap', Lane: 'view--lane' },
  Track: { 'In the Groups tool': 'track--in-the-groups-tool', 'Direction, splits and anchors': 'track--direction-splits-and-anchors', 'Runs, ranges and shots': 'track--runs-ranges-and-shots', 'Bake and export': 'track--bake-and-export', Advanced: 'track--advanced' },
};
const subs = Object.fromEntries(Object.entries(SUBS).flatMap(([m, l]) => Object.entries(l).map(([s, to]) => [`.k-menu[aria-label="${m}"] .k-menu[aria-label="${s}"]`, CMD + to])));

// commands that are in no menu and not in the search: only the shortcut editor lists them (and the list's Here part), so their
// places count there alone. Those with a key are a row of keys.md, the others are told where the thing they do is
const hidden = {
  ...Object.fromEntries(['Delete', 'Grab', 'Scale', 'Who1', 'Who2', 'Who3', 'Who4', 'Flip', 'FindKnot', 'Smaller', 'Bigger', 'Looser', 'Tighter', 'Ignore', 'Decline', 'Close', 'Confirm', 'Assign', 'AssignType']
    .map((x) => [`tracking.groups${x}`, `${KEY}painting-parts/trackinggroups${x.toLowerCase()}`])),
  ...Object.fromEntries([1, 2, 3, 4, 6, 7, 8].map((n) => [`lanes.point${n}`, `${KEY}points-place/num${n}-ofs-${n}-num${n}`])),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [[`lanes.pointHalf${n}`, `${KEY}points-place/-ofs-shift${n}`], [`lanes.focusLane${n}`, `${KEY}lanes-and-view/alt${n}`]])),
  ...Object.fromEntries(['Left', 'Right', 'Up', 'Down'].flatMap((d, i) => [[`editor.nudge${d}`, `${KEY}everywhere/row${i ? `-${i}` : ''}`], [`editor.nudge${d}Fine`, `${KEY}everywhere/shift${i ? `-${i}` : ''}`]])),
  'editor.drop': `${KEY}everywhere/esc`, 'feedback.close': `${KEY}everywhere/esc-2`,
  'lanes.recTop': `${KEY}points-place/row`, 'lanes.recBottom': `${KEY}points-place/row-1`, 'lanes.selectToggle': `${KEY}points-select-and-move/a`,
  'timeline.drag.cancel': `${KEY}actions-modifiers-and-loops/esc`, 'loops.pickNext': `${KEY}actions-modifiers-and-loops/alt`, 'loops.pickPrev': `${KEY}actions-modifiers-and-loops/alt-1`, 'loops.clearMatch': `${KEY}actions-modifiers-and-loops/esc-1`,
  'timeline.marks.mute': `${KEY}actions-modifiers-and-loops/m`, 'timeline.marks.copy': `${KEY}actions-modifiers-and-loops/ctrlc`, 'timeline.marks.paste': `${KEY}actions-modifiers-and-loops/ctrlv`, 'timeline.marks.duplicateGrab': `${KEY}actions-modifiers-and-loops/shiftd`,
  'timeline.fx.selectAll': `${KEY}hand-edits/ctrla`, 'timeline.fx.selectNone': `${KEY}hand-edits/alta`, 'timeline.fx.selectToggle': `${KEY}hand-edits/a`, 'timeline.fx.invertSelection': `${KEY}hand-edits/ctrli`,
  'tracking.axisCancel': `${KEY}tracking/esc-1`, 'tracking.axisDelete': `${KEY}tracking/delete`, 'tracking.knotDelete': `${KEY}tracking/delete-backspace`, 'track.simplifyCancel': `${KEY}tracking/esc-2`,
  ...Object.fromEntries(['folder', 'sortNext', 'useV3', 'startFrom', 'reshuffle', 'train'].map((c) => [`labeling.${c}`, `${KEY}labeling-images`])),
  'labeling.next': `${KEY}labeling-images/row`, 'labeling.prev': `${KEY}labeling-images/row-1`,
  ...Object.fromEntries(Object.entries({ done: 'enter', doneNext: 'u', skip: 'l', none: 'n', complete: 'y', shuffle: 'shifto', duos: 'shiftd', cards: 'c', maskClose: 'esc', layers: 'shiftv', skeleton: 'shifty', suggest: 'shifts', sameParts: 'r' }).map(([c, k]) => [`labeling.${c}`, `${KEY}labeling-images/${k}`])),

  'file.openRecent': `${MENU}/open-recent`,
  'track.describeScene': 'timeline#what-a-shot-is/describe-describe-again',
  'loops.remove': 'timeline#the-loop-bar/delete-loop',
  'timeline.add.pick': 'actions-list#the-add-menu',
  'timeline.fx.only': REF + 'which-strokes', 'timeline.fx.drive': REF + 'driven-by', 'timeline.fx.strength': REF + 'driven-by', 'timeline.fx.order': REF + 'order', 'timeline.fx.saveLook': REF + 'the-right-click-menu/save-as-a-look', 'timeline.fx.remove': 'editing#editing-by-hand',
  'timeline.fx.source': REF + 'timing-from-and-pulses-from/timing-from', 'timeline.fx.timing': REF + 'push-in/follow-the-motion-again', 'timeline.fx.fit': REF + 'the-right-click-menu/fit-from-motion', 'timeline.fx.fitMachine': REF + 'the-right-click-menu/fit-to-the-machine',
  'timeline.fx.envPreset': REF + 'over-the-span', 'timeline.fx.shudderAt': REF + 'shudder', 'timeline.fx.dir': REF + 'which-strokes', 'timeline.fx.orgasmMode': REF + 'orgasm',
  'timeline.throb.beat': REF + 'timing-from-and-pulses-from/pulses-from', 'timeline.throb.source': REF + 'timing-from-and-pulses-from/pulses-from', 'timeline.throb.invert': REF + 'timing-from-and-pulses-from/invert', 'timeline.throb.pulse': REF + 'the-right-click-menu/add-a-pulse-here-delete-the-pulse-here',
  'timeline.marks.delete': ROW + 'delete', 'timeline.marks.inspect': ROW + 'open-in-the-inspector', 'timeline.marks.select': 'timeline#selection/select-one', 'timeline.marks.setMode': ROW + 'blend-override-ignore', 'timeline.marks.promote': ROW + 'make-it-the-main-action',
  'timeline.marks.demote': ROW + 'make-it-a-secondary-action', 'timeline.marks.endHere': ROW + 'end-here', 'timeline.marks.clearEnd': ROW + 'remove-the-end', 'timeline.marks.change': ROW + 'change-action', 'timeline.marks.splitOrgasm': REF + 'orgasm/split-here',
  'timeline.marks.orgasmAround': 'timeline#right-click-a-modifier-or-a-moment/select-the-orgasm-make-an-orgasm-around-it',
  'timeline.fade.cleanLater': 'timeline#fades-and-dissolves/move-the-grip-by-one-frame', 'timeline.fade.cleanEarlier': 'timeline#fades-and-dissolves/move-the-grip-by-one-frame',
};

// commands that share a section or a term with others where they are a button: by name, in a menu or a list, each is its own row
const own = Object.fromEntries(Object.entries({
  'file.import': 'file/import-funscript', 'video.replace': 'file/replace-the-video-same-footage-keeps-the-project', 'video.playProxy': 'file--frame/play-the-proxy', 'video.playOriginal': 'file--frame/play-the-original',
  'timeline.actions.startHere': 'edit--timeline--add/new-action-at-the-playhead-then-pick-what-it-is', 'timeline.fx.unlink': 'edit--timeline--modifiers-and-hand-edits/unlink-modifiers-each-keeps-its-values',
  'snippet.saveSelection': 'edit--inspector--selection/save-selection-as-snippet', 'nav.goto': 'view--inspector/go-to-time-or-frame', 'lanes.pivotMenu': 'edit--pivot/pivot', 'lanes.toggleVisible': 'view--lane/show--hide-lane',
  'video.rotateLeft': 'view--video/video-rotate-left', 'video.rotateRight': 'view--video/video-rotate-right', 'video.flipH': 'view--video/video-flip-horizontally', 'video.flipV': 'view--video/video-flip-vertically',
  'video.posBarReset': 'view--video/position-bar-back-to-its-default-place', 'video.sr6Reset': 'view--video/six-axis-preview-back-to-its-default-place-and-view',
  'tracking.axisClear': 'track--direction-splits-and-anchors/clear-the-stroke-axis', 'tracking.anchorIn': 'track--direction-splits-and-anchors/anchor-a-strokes-bottom-on-this-frame-again-off',
  'tracking.anchorOut': 'track--direction-splits-and-anchors/anchor-a-strokes-top-on-this-frame-again-off', 'tracking.anchorMid': 'track--direction-splits-and-anchors/anchor-the-middle-pos-50-on-this-frame-again-off',
  'tracking.shaftOut': 'track--direction-splits-and-anchors/depth-fully-out-on-this-frame-again-off', 'tracking.shaftHilt': 'track--direction-splits-and-anchors/depth-fully-in-on-this-frame-again-off', 'tracking.shaftData': 'view--tracking/shaft-show--hide-its-data',
  'tracking.unbake': 'track--bake-and-export/unbake-the-run-plays-live-again', 'track.simplifyAccept': 'track--bake-and-export/use-the-simplified-points',
}).map(([id, to]) => [`.k-menu [data-command="${id}"], .pp-dialog [data-command="${id}"]`, CMD + to]));

export default {
  areas: [
    menu('File', 'save-and-publish'), menu('Edit', 'editing-points'), menu('Play', 'the-video'), menu('View', 'the-window'), menu('Track', 'tracking'), menu('Review', 'review'), menu('Help', 'settings-keys-and-models'),
    { at: '.k-menu[aria-label="Tab"]', title: 'menu of a project tab', topic: 'interface#project-tabs', in: ['interface#project-tabs', 'commands#file'] },
    { at: '.menus', title: 'menus', topic: MENU, in: ['commands', MENU] },
    // a right-click menu that no other area names, with its submenus
    { at: '.k-menu:not(.k-menu .k-menu)', title: 'menu', topic: MENU, in: [MENU, 'commands', 'timeline', 'interface', 'editing', 'tracking-reference', 'modifiers-reference', 'autorange', 'actions-list'] },
    { at: '.stages', title: 'workspace tabs', topic: 'interface#workspace-tabs', in: ['interface#workspace-tabs'] },
    { at: 'header.top', title: 'top bar', topic: MENU, in: [MENU, 'interface#project-tabs'] },
    { at: '.pp-dialog:has(.pal)', title: 'command palette', topic: PAL, in: [PAL] },
    { at: '.pp-dialog:has(.help)', title: 'shortcut list', topic: LIST, in: [LIST, 'commands'] },
    { at: '.pp-dialog:has(.kp)', title: 'shortcut editor', topic: EDITOR, in: [EDITOR, 'commands'] },
  ],
  things: {
    '.brand': 'commands#help/about-pawscript',
    '.k-menu[aria-label="Color"] .k-item': 'review#show-the-differences-on-the-lane/color',   // the colors of a reference, by their names
    ...subs,
    ...own,
    '.t-doc .ring, .t-doc .ring *': 'interface#project-tabs/the-ring-on-a-tab',
    '.t-doc .x': 'interface#project-tabs/the-cross-on-a-tab',
    '.t-doc.parked': 'interface#project-tabs/a-name-in-italics',
    '.t-doc:not(.parked)': 'interface#project-tabs/a-projects-tab',

    '.pal .q, .pal .mode': `${PAL}/the-search-field`,
    '.pal .foot': `${PAL}/the-line-at-the-bottom`,
    '.pal [id^=pp-o-]:not([data-command], [data-prop], [data-help])': `${PAL}/go-to-a-time`,
    '.pal .list': `${PAL}/a-line-of-the-list`,

    '.help .find input': `${LIST}/filter-shortcuts`,
    '.help .here, .help .here h3': `${LIST}/the-keys-for-this-place`,
    '.help h3, .help h4, .kp tr.sec, .kp tr.subsec, .kp tr.sec th, .kp tr.subsec th': `${LIST}/a-heading`,
    '.help .flag, .help footer': `${LIST}/the-sign-beside-a-key`,

    '.kp .cap': `${EDITOR}/a-key-in-the-list`,
    '.kp .lit': `${EDITOR}/record-enter--esc--backspace`,
    '.kp .findkey, .kp .keyf, .kp .keyf .x': `${EDITOR}/find-by-key`,
    '.kp .key': `${EDITOR}/a-key-in-the-list`,
    '.kp .chip .x': `${EDITOR}/the-cross-on-a-key`,
    '.kp .add': `${EDITOR}/the-plus-button`,
    '.kp .tag': `${EDITOR}/keys-only`,
    '.kp .note': 'keys#when-two-keys-collide',
    '.kp .act .pp-btn': `${EDITOR}/the-arrow-at-the-end-of-a-row`,

    ...Object.fromEntries(Object.entries(hidden).map(([id, to]) => [`.pp-dialog [data-command="${id}"]`, to])),
    '.pp-dialog [data-command^="tool."][data-command$=".apply"]': 'commands#commands-that-only-have-a-key/apply--remembered-settings',
    '.pp-dialog [data-command^="timeline.scene.select"], .pp-dialog [data-command="timeline.scene.invertSelection"]': 'timeline#selection/shots',
    '.pp-dialog [data-command^="models.get."]': 'settings-reference#models/download',
    '.pp-dialog [data-command^="models.remove."]': 'settings-reference#models/remove',
    '.pp-dialog [data-command="palette.close"]': 'keys#everywhere/esc-1',
    '.pp-dialog [data-command="timeline.marks.fit"]': `${REF}copy-split-link-and-mute`,
  },
  hits: {},
  commands: {
    'mode.scenes': 'interface#the-shots-tab',
    'mode.track': 'interface#the-track-tab',
    'mode.refine': 'interface#the-refine-tab',
    'mode.review': 'interface#the-review-tab',
    'edit.undo': 'commands#edit-the-first-rows/undo',
    'edit.redo': 'commands#edit-the-first-rows/redo',
    // their names differ only in the brackets
    'lanes.pasteMerge': 'commands#edit-the-first-rows/paste-at-playhead-merge',
    'lanes.pasteInsert': 'commands#edit-the-first-rows/paste-at-playhead-insert-ripple',
    'lanes.acceptGhostMerge': 'commands#edit-the-first-rows/copy-the-ghost-in-merge-bakes-what-it-covers',
  },
};
