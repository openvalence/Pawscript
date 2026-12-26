// Help menu (paw-kxwz): the quick start (the guide, features/help, on that page) and the first-run hints, one switch. help.* ids
// run on the project page too (tabs.svelte.js homeAllows).
import { openQuickStart } from './open.js';
import { openSample } from './sample.js';
import { startTour } from './tour/tour.svelte.js';
import { hintsOn, setHints, dismissedOf } from './steps.js';
import { setup } from './questions.svelte.js';

export default [
  { id: 'help.setup', title: 'Setup', menu: 'Help', group: 'guide', tip: 'The first questions again, each with your answer', aliases: ['welcome', 'quick setup', 'first start'], run: () => { setup.all = true; } },
  { id: 'help.quickStart', title: 'Quick start', menu: 'Help', group: 'guide', tip: 'From a video to a .funscript, step by step', run: (app) => openQuickStart(app) },
  { id: 'help.tour', title: 'Take the tour', menu: 'Help', group: 'guide', tip: 'Make a script of the sample video, step by step', aliases: ['tutorial', 'guided tour'], run: (app) => startTour(app) },
  // paw-ys3x: a finished example to look around in (copied to Videos, the copy opens on the Track tab)
  { id: 'help.sample', title: 'Open the sample project', menu: 'Help', group: 'guide', tip: 'A generated clip, tracked and published, copied to Videos', run: (app) => openSample(app) },
  // one switch: checked while the hints show and none was dismissed (a click turns them all on again, or off)
  { id: 'help.hints', title: 'First-run hints', menu: 'Help', group: 'guide', tip: 'The next step and its key, under the menus', aliases: ['hints', 'tips'],
    checked: (app) => hintsOn(app.settings) && dismissedOf(app.settings).length === 0, run: (app) => setHints(app.settings, !(hintsOn(app.settings) && dismissedOf(app.settings).length === 0)) },
];
