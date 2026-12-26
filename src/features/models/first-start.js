// first-start.js -- paw-cdot: start.js asks this after the setup and before the app. The screen (FirstStart.svelte) owns the window
// when the runtime has to be downloaded, or on a first start whose needed models are missing (asked once: models.setupDone). It
// answers when it is done, on a settled folder: the runtime unpacked, the models there, or Not now. A new profile answers the setup's
// questions on it meanwhile; with nothing to download the app asks them (onboard/questions.svelte.js, Setup.svelte).
import { Settings } from '../../app/settings.svelte.js';
import { showScreen } from '../../app/setup-screen.js';
import { setTheme, setDensity } from '../../ui/kit/tokens.js';
import { models, refresh, needsRuntime, canGoOn, LATER } from './store.svelte.js';
import { initSetup } from '../onboard/questions.svelte.js';
import FirstStart from './FirstStart.svelte';

/** true: the app may start now (at once, or once the screen was answered); a command's id: it is run once the app is up (the tour). */
export async function firstStartDone({ backend, storage }, target) {
  const app = { backend, settings: new Settings(storage) };
  initSetup(app.settings);
  app.settings.flush();   // the app reads the storage with a Settings of its own
  try {
    if (!(await refresh(app)) || !models.info) return true;
  } catch { return true; }
  const runtime = needsRuntime(app);
  const later = runtime && canGoOn(app) && globalThis.sessionStorage?.getItem(LATER);
  if ((!runtime || later) && (models.info.fake || models.ready || app.settings.get('models.setupDone'))) return true;
  setTheme(app.settings.get('ui.theme'));
  setDensity(app.settings.get('ui.density'));
  return new Promise((done, fail) => { showScreen(FirstStart, { app, ondone: done }, target).catch(fail); });
}
