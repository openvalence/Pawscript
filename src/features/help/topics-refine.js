// The panels of the Refine tab: Points (and the small editor beside a point), Transform with its tools, Quick transforms, Snippets.
// A tool's row, its card and what stands in the card without an entry of its own are the tool.
const T = 'transforms#', PANEL = T + 'use-the-panel', GROUPS = T + 'the-groups-of-tools', SHARED = T + 'values-that-many-tools-share';
const TOOLS = {
  'change-position': { scale: 'scale-amplitude', offset: 'offset-position', nudgePos: 'nudge-position', setPos: 'set-position', invert: 'invert-100---pos', remapRange: 'remap-range', limitRange: 'limit-range', normalize: 'normalize-to-full-range' },
  'change-shape': { envelope: 'amplitude-envelope', alignExtremes: 'align-tops--bottoms', extremes: 'expand--soften-extremes', smooth: 'smooth', jitter: 'jitter', humanize: 'humanize' },
  move: { move: 'move-by', shift: 'shift-in-time', nudgeTime: 'nudge-time', setTime: 'set-time-of-first-point' },
  stretch: { stretch: 'stretch-in-time', fitDuration: 'fit-to-duration', fitToRange: 'fit-to-time-range', reverse: 'reverse-in-time', quantize: 'quantize-to-frames', equalizeSpacing: 'equalize-spacing' },
  'open-or-close-time': { rippleInsert: 'insert-time-ripple', rippleDelete: 'delete-time-ripple' },
  'change-the-number-of-strokes': { doubleTime: 'double-time', halfTime: 'half-time', changeStrokeRate: 'change-stroke-rate' },
  'place-and-delete': { setPoint: 'set-point-at-time', numberKey: 'number-key-pos--key-x-10', delete: 'delete' },
  'remove-points': { simplify: 'simplify-rdp', thinMinGap: 'thin-by-minimum-gap', keepExtremes: 'keep-extremes-only', removeMicroReversals: 'remove-micro-reversals' },
  'add-points': { addMidpoints: 'add-midpoints', subdivide: 'subdivide-with-easing' },
  'limit-speed': { capSpeed: 'cap-speed', capKinematics: 'cap-to-device-kinematics', minSpacing: 'enforce-minimum-spacing' },
  'copy-and-repeat': { repeatLastStroke: 'repeat-last-stroke-at-playhead', repeatSelection: 'repeat-selection', duplicate: 'duplicate' },
  'selection-helpers': { selectTurns: 'select-tops--bottoms', grow: 'grow-selection-shrink-selection', shrink: 'grow-selection-shrink-selection', everyNth: 'select-every-nth', selectBySpeed: 'select-by-speed', selectSimilar: 'select-similar-strokes', invertSelection: 'invert-selection' },
};
const tools = Object.entries(TOOLS).flatMap(([s, l]) => Object.entries(l).map(([id, to]) => [id, `${T}${s}/${to}`])), toolOf = Object.fromEntries(tools);
// the quick transforms that are there at first; one he added has its tool in its tooltip
const QUICK = { invert: 'invert', simplify: 'simplify', extremes: 'keepExtremes', limit: 'capSpeed', 'scale-up': 'scale', 'scale-down': 'scale', 'shift-back': 'nudgeTime', 'shift-fwd': 'nudgeTime', smooth: 'smooth', humanize: 'humanize' };
const POINTS = 'interface#points', TF = '[data-panel="inspector.tools"]', SN = '[data-panel="inspector.snippets"]';

export default {
  areas: [
    { at: '[data-panel="inspector.selection"]', title: 'Points panel', topic: POINTS, in: [POINTS] },
    { at: 'form[aria-label^="Edit point on"], .k-popover:has(form[aria-label^="Edit point on"])', title: 'Edit point', topic: 'interface#windows-that-open-on-top/edit-point', in: ['interface#windows-that-open-on-top', POINTS, 'interface#the-lanes'] },
    { at: `${TF} .kit-section-trigger`, title: 'Transform panel', topic: GROUPS, in: [GROUPS] },
    { at: '[data-testid^="tool-"][role=group]', title: 'Transform panel', topic: 'interface#transform', in: [SHARED, PANEL] },
    { at: TF, title: 'Transform panel', topic: 'interface#transform', in: [PANEL] },
    { at: '[data-panel="inspector.quick"]', title: 'Quick transforms panel', topic: 'interface#quick-transforms', in: ['interface#quick-transforms', T + 'quick-transforms', 'transforms'] },
    { at: SN, title: 'Snippets panel', topic: 'interface#snippets', in: ['interface#snippets', T + 'snippets'] },
    { at: '.k-menu[aria-label="Snippet actions"]', title: 'menu of a snippet', topic: 'interface#snippets', in: ['interface#snippets'] },
    { at: 'dialog:has([aria-label="Snippet JSON"])', title: 'Import snippets window', topic: 'interface#snippets/copy-all-snippets-as-json-import-snippets-import', in: ['interface#snippets'] },
  ],
  things: {
    ...Object.fromEntries(tools.flatMap(([id, to]) => [[`[data-testid="tool-row-${id}"]`, to], [`[data-testid="tool-${id}"]`, to]])),
    ...Object.fromEntries(Object.entries(QUICK).map(([id, op]) => [`[data-testid="quick-${id}"]`, toolOf[op]])),
    [`${TF} .star`]: PANEL + '/pin',
    [`${TF} .k-empty-state`]: GROUPS + '/no-matching-tool',
    [`${TF} .kit-text-field-clear`]: PANEL + '/search-tools',
    '[data-testid^="tool-"] .msg': PANEL + '/apply-to',
    '[data-testid^="tool-"] .pi-stats, [data-testid^="tool-"] .pi-stats *': 'interface#transform/points-max-speed-edits',
    '[data-panel="inspector.quick"] .qrow .k-icon-button': T + 'quick-transforms/customize',
    '[data-panel="inspector.quick"] .kit-section-trigger, [data-panel="inspector.quick"] .k-section .k-select, [data-panel="inspector.quick"] .k-section .kit-button-v-primary, [data-panel="inspector.quick"] .pi-note': 'interface#quick-transforms/add-a-tool-tool-to-add-add',
    '[data-panel="inspector.quick"] .k-empty-state': 'interface#quick-transforms/customize',
    '[aria-label="Snippet JSON"]': 'interface#snippets/copy-all-snippets-as-json-import-snippets-import',
    'form[aria-label^="Edit point on"] button, form[aria-label^="Edit point on"] .k-hint, form[aria-label^="Edit point on"] .locked': 'interface#windows-that-open-on-top/edit-point',
    [`${SN} [data-testid=snip], ${SN} [data-testid=snip] .name, ${SN} .k-empty-state`]: 'interface#snippets/saved-snippets-no-snippets-yet',
    '[data-panel="inspector.selection"] .pos-track': POINTS + '/position-range-mean-position',
    '[data-panel="inspector.selection"] [data-testid=script-origin]': POINTS + '/file',
    '[data-panel="inspector.selection"] .k-empty-state': 'editing#place-points',
    [`${SN} .pi-note`]: 'interface#snippets/save',
    '[data-panel="inspector.selection"] .pi-note': 'timeline#selection',
    '[data-panel="inspector.history"] .k-empty-state': 'interface#undo-history',
  },
  hits: {},
  commands: {
    'tool.repeat': PANEL + '/repeat-last-transform',
    'snippet.saveSelection': 'interface#snippets/save',
  },
};
