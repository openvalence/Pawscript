// The toggles of the Hydra view (HydraOverlay.svelte; Alt+Shift+H: H for Hydra, Alt+H is the History panel) and of what Suggest sees
// (FinderOverlay.svelte; Alt+Shift+S: S for Suggest).
import { guard } from '../../app/commands.js';

const SHOW = 'hydra.show', FINDER = 'finder.show';
export default [
  { id: 'finder.toggle', title: 'Show what Suggest sees', keys: ['Alt+Shift+S'], menu: 'View', group: 'preview', tip: 'Heat per part, proposals, and why some went',
    when: guard((app) => app.mode === 'track' && !!app.doc?.media, (app) => (app.doc?.media ? 'Open the Track tab first' : 'Open a video first')), checked: (app) => app.settings.get(FINDER, false) === true,
    run: (app) => app.settings.set(FINDER, app.settings.get(FINDER, false) !== true) },
  { id: 'hydra.toggle', title: 'Show what the tagger sees', keys: ['Alt+Shift+H'], menu: 'View', group: 'preview', tip: 'Tag heat, boxes and part outlines on this frame',
    when: guard((app) => !!app.doc?.media, 'Open a video first'), checked: (app) => app.settings.get(SHOW, false) === true,
    run: (app) => { const v = app.settings.get(SHOW, false) !== true; app.settings.set(SHOW, v); app.toast(`Tagger view ${v ? 'on' : 'off'}`, 'quiet'); } },
];
