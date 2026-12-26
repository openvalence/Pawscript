// boot.js -- paw-cdot: "Check for updates at start": once per window, quietly (a toast only when a newer version is out; it
// downloads nothing). Off by default in the portable build. The installed app (paw-mwqm2): on by default, once a day at most.
import { check } from './store.svelte.js';
import { isPackaged } from '../../app/setup-screen.js';

const DAY = 24 * 3600e3;
/** May a start ask now? last: when the installed app last asked (0: never). A clock set back since then does not block it. */
export const mayAsk = (on, packaged, last, now = Date.now()) => !!on && (!packaged || Math.abs(now - last) >= DAY);

export async function startCheck(app, packaged, now = Date.now()) {
  if (!mayAsk(app.settings.get('updates.checkAtStart'), packaged, app.settings.get('updates.lastCheck'), now)) return false;
  if (packaged) app.settings.set('updates.lastCheck', now);   // before asking: a failed ask counts too, so never twice a day
  await check(app, { quiet: true });
  return true;
}

let done = false;
export default function boot(app) {
  if (done || typeof app.backend?.updateCheck !== 'function') return;
  done = true;
  setTimeout(async () => startCheck(app, await isPackaged()), 5000);   // after the start's own work
}
