// setup-screen.js -- the shared build's one-time setup (paw-i7s). While the shell unpacks runtime.zip / code.zip beside the exe
// (src-tauri/src/portable.rs, command portable_status), or refuses to (a network drive, a folder it cannot write), the window
// shows the first-start page (features/models/FirstStart.svelte) with the unpack's progress instead of the app; the app starts when
// it is done, so nothing in it ever saw a half-installed folder. A dev build has no zips (always 'ready'); a shell without the
// command (older build, harness) counts as ready too. No screen here reloads the page: each stays until the next one is drawn over
// it (showScreen), so nothing blinks between the splash, the setup, the downloads and the app.
import { invoke } from '@tauri-apps/api/core';

const SAY = {
  checking: 'Checking the files',
  runtime: 'Unpacking the runtime',
  'runtime-rocm': 'Unpacking the AMD runtime',
  code: 'Unpacking the tracker code',
};

/** The words for a status ({state, what?, message?, packaged}). Pure. */
export function setupText(s) {
  if (s.state === 'unpacking') return SAY[s.what] || SAY.checking;
  return s.message || 'Setting up failed.';
}

/** Is this the installed app (MSIX)? Its own defaults and its once-a-day update check hang on it. */
export async function isPackaged(status = () => invoke('portable_status')) {
  try { return !!(await status())?.packaged; } catch { return false; }
}

let up = null;   // the screen that owns the window
/** Put a screen in the window; the one before goes in the same moment. */
export async function showScreen(Component, props, target = document.getElementById('app')) {
  const { mount } = await import('svelte');
  document.body.classList.add('kit-root');
  const old = up, c = mount(Component, { target, props });
  up = c;
  if (old) await take(old);
}
const take = async (c) => (await import('svelte')).unmount(c);
/** The app is drawn (start.js): the last screen goes. */
export function screenGone() { const c = up; up = null; if (c) take(c); }

const quick = (s) => s?.state === 'unpacking' && (s.what === 'checking' || s.what === 'code');
/** true when the app may start now; false when the setup was refused or failed (the page says why and stays).
 *  paw-mn92: the check of the files at a later start, and the tracker code's unpack after an update (1 MB), show nothing: the page
 *  comes up only when they take longer than `grace` ms, or at once for the runtime, a refusal or a failure. free: the drive's free
 *  bytes, which the runtime's progress is read from (features/models/setup.js unpackMeter). */
export async function setupDone(status = () => invoke('portable_status'), target, grace = 1500, free = () => invoke('models_info', { dir: null }).then((i) => i.free)) {
  let s;
  try { s = await status(); } catch { return true; }
  for (const t0 = Date.now(); quick(s) && Date.now() - t0 < grace;) {
    await new Promise((r) => setTimeout(r, 50));
    try { s = await status(); } catch { return true; }
  }
  if (!s || s.state === 'ready') return true;
  const { default: FirstStart } = await import('../features/models/FirstStart.svelte');
  return new Promise((done) => showScreen(FirstStart, { status, free, first: s, ondone: done }, target));
}
