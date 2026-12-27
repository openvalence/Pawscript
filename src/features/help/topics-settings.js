// The Settings panel. A setting is answered by its entry in the list of settings; this file has the rest of the panel, and the list
// of the models, which is on the first start too.
const S = 'settings-reference#', R = 'requirements#', D = R + 'downloads', L = R + 'models-later', C = R + 'choose-what-to-download';
const tips = 'Settings, keys and models';
const MODELS = { runtime: 'runtime-nvidia-cuda', 'runtime-rocm': 'runtime-amd-rocm', 'tapnext-256': 'tapnext-256-needed', 'tapnext-512': 'tapnext-512', 'sam2.1-small': 'sam-21-small-needed', 'sam2.1-tiny': 'sam-21-tiny-needed',
  'sam2.1-base_plus': 'sam-21-base', 'sam2.1-large': 'sam-21-large', 'hydra-3.5': 'hydra-35-tagger', 'vjepa2.1-b': 'v-jepa-21-picture-model', taggerine: 'taggerine' };

const PART_LOOK = Object.fromEntries(Object.entries({ ditherCell: 'cell-size', ditherDot: 'dot-size', ditherOpacity: 'fill-opacity', contrastCells: 'contrast-cells', contrastStrength: 'contrast-strength', outlineWidth: 'outline-width', outlineBacking: 'outline-backing', labelSize: 'label-size', labelBacking: 'label-backing' })
  .map(([k, to]) => [`tracking.groups.${k}`, `part-look/part-look-${to}`]));

export default {
  areas: [
    { at: '[data-testid=models-list]', title: 'Models', topic: S + 'models', in: [L, C, D, R + 'the-first-start'], tips },
    { at: '[data-testid=updates-group]', title: 'Updates', topic: R + 'updates', in: [R + 'updates'], tips },
    { at: '[data-panel=settings], .settings-sheet', title: 'Settings panel', topic: 'interface#settings', in: ['interface#settings', 'settings-reference', 'settings'], tips },
  ],
  things: {
    '[data-testid=settings-search]': 'interface#settings/search-settings',
    '[data-testid=settings-changed]': 'settings#find-and-reset-a-setting/changed',
    '[data-testid=settings-advanced]': 'settings#find-and-reset-a-setting/show-advanced',
    '[data-testid=settings-menu]': 'interface#settings/the-menu-at-the-top-right',
    '[data-testid=settings-panel] .more, [data-testid=settings-panel] .k-empty-state': 'settings#find-and-reset-a-setting',
    '[data-testid=settings-shortcuts], [data-testid=setting][data-key="keys.edit"], [data-testid=setting][data-key="keys.edit"] .lbl': 'keys#change-a-key',
    '[data-testid=setting][data-key=panic], [data-testid=setting][data-key=panic] .k-button': 'playback#before-a-device-moves',
    '[data-testid=settings-panel] .bar .k-text-field': 'interface#settings/search-settings',
    // a slider names itself 'Part look: dot size: 100 %': its setting has a colon of its own
    ...Object.fromEntries(Object.entries({ 'lines.script': 'timeline/line-width-what-plays', 'lines.points': 'timeline/line-width-script', 'lines.ghost': 'timeline/line-width-ghosts', 'lines.tracking': 'timeline/line-width-tracking', ...PART_LOOK }).map(([k, to]) => [`[data-prop="${k}"] *`, S + to])),
    // the models
    '[data-testid=models-list] .folder .path, [data-testid=models-list] .folder .k-hint': C + '/models-folder',
    '[data-testid=runtime-choice]': C + '/runtime',
    '[data-testid=runtime-remove]': L + '/remove-nvidia-cuda-remove-amd-rocm',
    '[data-testid=model-download]': L + '/download',
    '[data-testid=model-remove]': L + '/remove',
    '[data-testid=models-job]': R + 'the-first-start/cancel',
    '[data-testid=models-error]': R + 'a-broken-download',
    '[data-testid=models-list] .foot .k-num': C + '/the-line-at-the-bottom',
    ...Object.fromEntries(Object.entries({ installed: 'installed', missing: 'not-downloaded', damaged: 'damaged', update: 'update-available' }).map(([s, to]) => [`[data-testid=model-row][data-state=${s}] .k-badge`, `${D}/${to}`])),
    ...Object.fromEntries(Object.entries(MODELS).map(([id, to]) => [`[data-model-id="${id}"]`, `${D}/${to}`])),
    // the updates
    '[data-testid=updates-group] .st': R + 'updates/check-for-updates',
    '[data-testid=updates-group] .notes': R + 'updates',
  },
  hits: {},
  commands: {},
};
