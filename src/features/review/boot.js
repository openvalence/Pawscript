// boot.js -- Review is made at start (app/plugins.js 'boot'), not when a panel first asks for it: the status bar's problem count and
// the timeline's markers then exist in every tab.
import { getReview } from './state.svelte.js';

export default (app) => { getReview(app); };
