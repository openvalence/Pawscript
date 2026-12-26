// first-start.js -- paw-cdot: start.js asks this after the setup and before the app. The screen (FirstStart.svelte) owns the window
// when the runtime has to be downloaded, or on a first start whose needed models are missing (asked once: models.setupDone). It
// answers when it is done, on a settled folder: the runtime unpacked, the models there, or Not now.
import { Settings } from '../../app/settings.svelte.js';
import { showScreen } from '../../app/setup-screen.js';
import { setTheme, setDensity } from '../../ui/kit/tokens.js';
import { models, refresh, needsRuntime, olderRuntime, LATER } from './store.svelte.js';
import FirstStart from './FirstStart.svelte';

/** true: the app may start now (at once, or once the screen was answered). */
export async function firstStartDone({ backend, storage }, target) {
  const app = { backend, settings: new Settings(storage) };
  try {
    if (!(await refresh(app)) || !models.info) return true;
  } catch { return true; }
  const runtime = needsRuntime(app);
  const later = runtime && olderRuntime(app) && globalThis.sessionStorage?.getItem(LATER);
  if ((!runtime || later) && (models.info.fake || models.ready || app.settings.get('models.setupDone'))) return true;
  setTheme(app.settings.get('ui.theme'));
  setDensity(app.settings.get('ui.density'));
  return new Promise((done, fail) => { showScreen(FirstStart, { app, ondone: done }, target).catch(fail); });
}
