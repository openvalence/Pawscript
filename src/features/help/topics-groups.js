// The Groups tool over the picture: the bar, the part picker, the groups list and options, the card of painted frames, the notes, the
// strip of similar frames and the painted parts themselves (hits: GroupsOverlay.svelte's tool); and the view of what Suggest sees.
// The character cards of the Shots panel: topics-shots.js.
const TOOL = 'painting#controls-of-the-tool', LIST = 'painting#the-groups-list', OPTS = 'painting#groups-options', PICKER = 'painting#the-part-picker', NAMES = 'painting#the-names-of-the-parts',
  CARD = 'painting#the-card-of-painted-frames', NOTES = 'painting#the-notes', STRIP = 'painting#the-strip-of-similar-frames', PICTURE = 'painting#on-the-picture', MOD = 'painting#paint-a-part-for-a-modifier',
  FIX = 'painting#correct-a-part-without-painting-it-again', SEES = 'tracking-reference#what-suggest-sees', KEYS = 'painting#keys', LABEL = 'painting#label-single-pictures', tips = 'painting parts';
/** a selector, and everything inside it that has no thing of its own before it in the list */
const all = (sel) => `${sel}, ${sel} *`;
// the picker's zones and chips by their part (groups.js PARTS); the bulges' names have spaces
const PARTS = ['torso', 'head', 'neck', 'shoulder', 'forearm', 'hand', 'breast', 'thigh', 'calf', 'foot', 'tail', 'penis', 'sheath', 'balls', 'slit', 'clit', 'taint', 'anus', 'knot', 'tongue', 'fingers', 'toes', 'nipple', 'tentacle', 'body', 'other'];
const zones = { ...Object.fromEntries(PARTS.map((p) => [p, p])), stomachbulge: 'stomach-bulge-zone', neckbulge: 'neck-bulge-zone' };

export default {
  areas: [
    { at: '[data-gcols] canvas.ov', title: 'Groups tool', topic: PICTURE, in: [PICTURE, TOOL], tips },   // the picture while the tool is open (GroupsOverlay.svelte sets data-gcols)
    { at: '[data-testid=groups-tools]', title: 'Groups tool', topic: TOOL, in: [TOOL], tips },
    { at: '.gpop:has(.gpl)', title: 'Groups list', topic: LIST, in: [LIST, TOOL], tips },
    { at: '.gpop:has(.opts)', title: 'Groups options', topic: OPTS, in: [OPTS, TOOL], tips },
    { at: '[data-testid=groups-picker]', title: 'part picker', topic: PICKER, in: [PICKER], tips },
    { at: '[data-testid=groups-seeds]', title: 'card of painted frames', topic: CARD, in: [CARD], tips },
    { at: '[data-testid=groups-notes-card]', title: 'notes on the shot', topic: NOTES, in: [NOTES], tips },
    { at: '[data-testid=groups-copy]', title: 'strip of similar frames', topic: STRIP, in: [STRIP], tips },
    { at: '.gtools', title: 'Groups tool', topic: TOOL, in: [MOD, TOOL], tips },
    { at: '[data-testid=label-workspace]', title: 'labeling workspace', topic: LABEL, in: [LABEL] },
    { at: '[data-testid=finder-panel]', title: 'what Suggest sees', topic: SEES, in: [SEES] },
  ],
  things: {
    // the bar
    '[data-testid=groups-collapse]': `${TOOL}/fold-the-groups-bar`,
    // the list
    '.gpop:has(.gpl) .kit-popover-title': LIST,
    '.gpl > .row > .k-hint': `${LIST}/swap`,
    '[data-testid=groups-shown]': `${LIST}/the-number-shown`,
    '[data-testid=groups-conf]': `${LIST}/confidence-`,
    '[data-testid=groups-unassigned], [data-testid=groups-unassigned-toggle]': `${LIST}/unassigned`,
    '.grp .eye.ok': `${LIST}/the-check-mark`,
    '.grp .eye.shaft': `${LIST}/the-ruler`,
    '.grp .eye.del': `${LIST}/the-bin`,
    '.grp .eye': `${LIST}/the-eye`,
    '.grp .conf': `${LIST}/the-confidence-bar`,
    '.grp .seeds .seed': `${LIST}/a-frame-number`,
    '.grp.other, [data-testid=groups-others]': `${LIST}/painted-on-other-frames`,
    '.gpl .grp, .gpl .grp .pick': `${LIST}/a-row`,
    '.gpl .empty': `${PICTURE}/a-place-without-paint`,
    // the options
    [all('.opts .k-prop')]: `${OPTS}/labels`,
    '.opts > .k-hint': `${OPTS}/points-per-group`,
    '[data-testid=groups-seeder-line], .seedmore': `${OPTS}/suggestions`,
    // the picker
    '.gpick .what': `${PICKER}/the-name-at-the-top`,
    '.gpick .to': `${PICKER}/filter-parts`,
    '.gpick .whob': `${PICKER}/characters`,
    '.gpick .whoadd': `${PICKER}/add-a-character`,
    ...Object.fromEntries(Object.entries(zones).map(([p, to]) => [`[data-drop-part=${p}]`, `${NAMES}/${to}`])),
    '.gpick .fig svg, .gpick .fig': `${PICKER}/the-figure`,
    '.gpick .ros': `${PICKER}/characters`,
    '[data-testid=groups-pick-ignore]': `${PICKER}/ignore`,
    [all('[data-testid=groups-pick-toggles]')]: `${PICKER}/measure-depth`,
    // the card of painted frames
    '[data-testid=groups-goto-seed]': `${CARD}/a-time`,
    [all('.sbar .srow:has([data-testid=groups-best])')]: `${CARD}/best-frame-to-paint`,
    [all('.sbar .srow:has([data-testid=groups-frame])')]: `${CARD}/suggest-picked-frame`,
    // the notes
    [all('[data-testid=groups-filled]')]: `${NOTES}/groups-from`,
    [all('[data-testid=groups-patches]')]: `${NOTES}/split-drop-them`,
    [all('.notes [data-testid=groups-frame]')]: `${NOTES}/seed-on-frame`,
    // beside them
    '[data-testid=groups-seed-of]': MOD,
    '[data-testid=groups-armed]': `${PICTURE}/paints-`,
    '[data-testid=groups-context]': `${PICTURE}/the-hint-line`,
    // the strip
    '[data-testid=groups-copy-item]': `${STRIP}/a-frame-in-the-strip`,
    '[data-testid=groups-copy-more]': `${STRIP}/all-painted`,
    '[data-testid=groups-copy-warn]': `${STRIP}/not-compared`,
    '[data-testid=groups-copy-fit]': `${STRIP}/parts-are-in-this-framing`,
    '[data-testid=groups-copy-none]': `${STRIP}/nothing-to-copy-from`,
    // the labeling workspace
    '[data-testid=dataset-picker], [data-testid=dataset-picker] *': `${LABEL}/dataset`,
    '.lw .bar .folder': `${LABEL}/open-another-folder`,
    '[data-testid=label-counter], [data-testid=label-current], [data-testid=label-slot]': `${LABEL}/the-counter`,
    '[data-testid=label-sort-next]': `${LABEL}/sort-next-100`,
    '[data-testid=label-start-from]': `${LABEL}/start-from-the--label`,
    [all('[data-testid=label-queue]')]: `${LABEL}/to-paint`,
    [all('.lw .seedbar')]: `${LABEL}/train-the-suggestions`,
    [all('[data-testid=label-suggest]')]: `${LABEL}/accept-all-decline-all-dismiss`,
    [all('[data-testid=label-strip]')]: `${LABEL}/the-pictures-at-the-bottom`,
    [all('[data-testid=label-skeleton]')]: `${LABEL}/skeleton`,
    [all('[data-testid=label-heat-legend]')]: `${LABEL}/layers`,
    '[data-testid=label-mask-chain]': `${LABEL}/mask-chain`,
    [all('[data-testid=label-mask-panel]')]: `${LABEL}/mask-chain`,
    [all('[data-testid=label-layers-strip]')]: `${LABEL}/layers`,
    // what Suggest sees: its list, its refresh button and what a line means are one section
    [all('[data-testid=finder-panel]')]: SEES,
  },
  hits: {
    'groups.part': { to: `${PICTURE}/a-painted-part`, title: 'Painted part' },
    'groups.unnamed': { to: `${PICTURE}/a-part-without-a-name`, title: 'A part without a name' },
    'groups.suggestion': { to: `${PICTURE}/a-suggestion`, title: 'Suggestion' },
    'groups.ignore': { to: `${PICTURE}/an-ignore-region`, title: 'Ignore region' },
    'groups.empty': { to: `${PICTURE}/a-place-without-paint`, title: 'A place without paint' },
    'groups.away': { to: `${NOTES}/seed-on-frame`, title: 'Another frame than the painted one' },
  },
  commands: {
    'tracking.groupsSuggest': 'painting#let-the-tagger-suggest-parts',
    'tracking.groupsCopyFrom': 'painting#reuse-painted-frames',
    'tracking.groupsAutoFill': 'painting#exact-repeats',
    'tracking.groupsAssign': 'painting#name-a-part',
    'tracking.groupsAssignType': 'painting#name-a-part',
    'tracking.groupsIgnore': 'painting#paint-what-is-to-be-ignored',
    'tracking.groupsSwap': `${LIST}/swap`,
    'tracking.groupsDelete': `${LIST}/the-bin`,
    'tracking.groupsDecline': `${LIST}/all`,
    'tracking.groupsConfirm': `${TOOL}/accept-all`,
    'tracking.groupsClose': `${TOOL}/close-the-groups-tool`,
    'tracking.groupsSmaller': `${TOOL}/brush-size`,
    'tracking.groupsBigger': `${TOOL}/brush-size`,
    'tracking.groupsCircle': `${TOOL}/circle-to-fill`,
    'tracking.groupsGrow': `${TOOL}/grow`,
    'tracking.groupsKnot': `${TOOL}/knot-brush`,
    'tracking.groupsLabels': `${OPTS}/labels`,
    'tracking.groupsRetrain': `${OPTS}/train-the-suggestions-on-your-painted-groups-now`,
    'tracking.groupsDepth': `${PICKER}/measure-depth`,
    'tracking.groupsFindKnot': `${PICKER}/find-knot`,
    'tracking.groupsWho1': `${KEYS}/1-2-3-4`,
    'tracking.groupsWho2': `${KEYS}/1-2-3-4`,
    'tracking.groupsWho3': `${KEYS}/1-2-3-4`,
    'tracking.groupsWho4': `${KEYS}/1-2-3-4`,
    'tracking.groupsFlip': `${KEYS}/f`,
    'tracking.groupsGrab': `${FIX}/move-it-then-click-to-keep`,
    'tracking.groupsScale': `${FIX}/scale-it-then-click-to-keep`,
    'tracking.groupsLooser': `${FIX}/make-the-part-under-the-pointer-or-the-selected-one-looser-or-tighter`,
    'tracking.groupsTighter': `${FIX}/make-the-part-under-the-pointer-or-the-selected-one-looser-or-tighter`,
    'tracking.groupsGrowFill': `${FIX}/grow-it-to-the-edge-of-the-part`,
    'finder.toggle': SEES,
  },
};
