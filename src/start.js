// start.js -- the app itself, loaded by main.js under the splash.
import './style.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { bootApp } from './app/boot.js';
import { tauriBackend } from './app/backend.js';
import { setupDone, isPackaged, screenGone } from './app/setup-screen.js';
import { installedDefaults } from './app/settings.svelte.js';
import { firstStartDone } from './features/models/first-start.js';
import { trackInputModality } from './ui/kit/focus.js';
import { redrawRestored } from './ui/kit/tokens.js';
import { pollFrames, watchFrames, openGlFirst } from './lib/frame-callbacks.js';

trackInputModality();   // paw-hdxk: no focus ring after a pointer press (theme.css)
redrawRestored();
if (window.__PAW_OS__ === 'linux') { (window.__PAW_POLL_FRAMES__ ? pollFrames : watchFrames)(HTMLVideoElement.prototype); openGlFirst(window); }

// Settings live in the native settings blob (src-tauri API.md settings_get/settings_set); this adapter gives
// the Settings store its Storage-like shape. A corrupt settings file is reported once it is mounted.
async function nativeStorage(backend) {
  const lost = { 'onboard.hints': false };   // settings that could not be read are no new profile: no setup, and projects stay where they were (questions.svelte.js initSetup)
  try {
    const { value, warning } = await backend.settingsGet();
    let blob = value && typeof value === 'object' ? value : warning ? lost : {};   // what the file holds: kept current by setItem (Settings.flush re-reads it)
    // only the settings key is the native blob: the usage ring / counts (same storage object) stay in localStorage,
    // else every usage flush overwrote the settings file with its counters
    const native = (k) => k === 'pawscript.settings';
    return { storage: {
      getItem: (k) => (native(k) ? JSON.stringify(blob) : localStorage.getItem(k)),
      setItem: (k, s) => (native(k) ? backend.settingsSet(blob = JSON.parse(s)) : localStorage.setItem(k, s)),
    }, warning };
  } catch (e) {
    console.warn('[settings] native settings unavailable, using localStorage:', e);
    if (!localStorage.getItem('pawscript.settings')) localStorage.setItem('pawscript.settings', JSON.stringify(lost));
    return { storage: localStorage, warning: `Your settings could not be read: ${e?.message || e}\nThe defaults are used for now and your settings file is unchanged. Close what holds the file, then start Pawscript again` };
  }
}

/** settled: called once the settings are read (the splash's field grows). */
export async function start(settled) {
  // Outside Tauri (index.html opened in a plain browser) every native call would throw: run on the in-memory
  // backend instead, settings in localStorage. Harness pages use dev/shell.html, which does the same.
  const inTauri = !!window.__TAURI_INTERNALS__;
  if (inTauri && !(await setupDone())) return;   // the shared build's first start unpacks its runtime first (paw-i7s)
  if (inTauri) installedDefaults(await isPackaged());   // paw-mwqm2
  const backend = inTauri ? tauriBackend() : (await import('../dev/mock-app.js')).mockBackend();
  const { storage, warning } = inTauri ? await nativeStorage(backend) : { storage: localStorage, warning: null };
  settled();
  const first = !inTauri || (await firstStartDone({ backend, storage }));   // paw-cdot: the runtime / models to download first
  if (!first) return;
  const app = bootApp({ backend, storage });
  mount(App, { target: document.getElementById('app'), props: { app } });
  screenGone();   // the setup's or the first downloads' page, up until now
  if (typeof first === 'string') app.commands.run(first);
  if (warning) app.toast(warning, 'warn');
  // Dev only: poke the state from the webview console / a CDP script.
  // paw-shgb: the shown tab's app (each tab is its own app); window.appTabs the tabs themselves
  if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE_APP) { Object.defineProperty(window, 'app', { get: () => app.tabs.current, configurable: true }); window.appTabs = app.tabs; }
  if (import.meta.env.VITE_EXPOSE_APP) Promise.all([import('./lib/runs.js'), import('./lib/runs-channel.js'), import('./features/tracking/tracking.svelte.js'), import('./features/tracking/groups.svelte.js'), import('./features/timeline/state.svelte.js'), import('./features/video/scrub.js'), import('./features/video/simdraw.js'), import('./features/timeline/from-scenes.js')]).then(([r, c, t, g, s, v, sd, fs]) => (window.__pawDev = { ...r, ...c, trackingFor: t.trackingFor, groupsFor: g.groupsFor, tl: s.tl, tlFor: s.tlFor, createScrubber: v.createScrubber, simDebug: sd.simDebug, setScenes: (l, fx) => fs.setScenes(window.app.doc, l, fx) }));   // dev/runsel-check.mjs builds runs in the real window; dev/loops-ui-check.mjs reads the timeline's state; paw-trxk: dev/ scripts make a frame decoder; paw-gwmd: dev/sim-rail-check.mjs reads the machine preview's last frame; paw-zbgg: dev/ scripts write old scene lists (setScenes)
  if (import.meta.env.VITE_TEST_ID) window.__pawscriptTestId = import.meta.env.VITE_TEST_ID;   // dev/cdp-connect.mjs asserts it
}
