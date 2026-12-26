// open.js -- the guide (features/help) on its Quick start page.
import { openGuide } from '../help/help.svelte.js';

export function openQuickStart(app) {
  openGuide(app, 'quick-start');
}
