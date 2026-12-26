// Decides once per profile what the setup asks (questions.svelte.js) and whether the first-run hints show (steps.js initHints: a profile
// with no recent projects).
import { initHints } from './steps.js';
import { initSetup } from './questions.svelte.js';

export default (app) => { initSetup(app.settings); initHints(app.settings); };
