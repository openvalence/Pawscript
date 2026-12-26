// Decides once per profile whether the Welcome is still to come (welcome.svelte.js) and whether the first-run hints show (steps.js
// initHints: a profile with no recent projects).
import { initHints } from './steps.js';
import { initWelcome } from './welcome.svelte.js';

export default (app) => { initWelcome(app.settings); initHints(app.settings); };
