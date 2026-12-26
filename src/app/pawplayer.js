// pawplayer.js -- paw-fjpp3: File > Open in PawPlayer and its button in the transport row: the current script opened in
// PawPlayer with the video, at the playhead, with nothing exported, published or saved. The script goes out as the bean a
// publish writes (lib/paw/export.js: every axis, the modifiers and Autorange as they are now), into the shell's own preview
// folder (src-tauri/src/pawplayer.rs, which also finds and starts PawPlayer).
import { pawOfApp, fingerprintOf, beanText } from '../lib/paw/export.js';
import { playheadFrameStart } from '../lib/lane.js';
import { fileName } from './project-logic.js';

/** Where PawPlayer is downloaded. Empty: the dialog says that there is no download and offers no link. */
export const PAWPLAYER_URL = 'https://github.com/openvalence/PawPlayer/releases/latest';

/** The dialog when PawPlayer is not on this PC. */
export const notFoundDialog = (url = PAWPLAYER_URL) => ({
  title: 'PawPlayer not found',
  message: 'PawPlayer is a separate program that plays a video together with its script, on the screen or on a device.',
  detail: url ? 'Install it, then choose Open in PawPlayer again. If a copy is on this PC already, show Pawscript where it is.'
    : 'It is not out yet, so there is no download. If a copy is on this PC already, show Pawscript where it is.',
  choices: [...(url ? [{ id: 'get', label: 'Get PawPlayer', kind: 'primary' }] : []), { id: 'find', label: 'Find it…', kind: url ? undefined : 'primary' }],
});

/** -> true once PawPlayer was started with the script. */
export async function openInPawPlayer(app) {
  const be = app.backend, m = app.doc.media, off = (why) => { app.toast(`PawPlayer not opened: ${why}`, 'error', { timeout: 0 }); return false; };
  const fp = fingerprintOf(m);
  if (!fp) return off("the video's length or frame rate is unknown, so no bean can name it");
  app.beforeWrite?.();   // as every export: a drag's preview is not in it
  const { doc, check } = pawOfApp(app);
  if (!check.same) return off(`the bean would play up to ${check.maxDiff / 10} off the final script`);
  // without the shot hashes a published bean also has: they match a trimmed copy, this is the video itself, and they take a tracker run
  const o = { video: m.path, bean: beanText(doc, fp), atMs: Math.max(0, Math.round(playheadFrameStart(app.player))) };
  const start = async (exe) => { await be.pawplayerOpen({ ...o, exe: exe || null }); app.player?.pause?.(); return true; };
  try { return await start(app.settings.get('pawplayer.path')); } catch (e) {
    if (e?.code !== 'not_installed') return off(e?.message || e);
  }
  const pick = await app.choose(notFoundDialog());
  if (pick === 'get') { be.openUrl(PAWPLAYER_URL).catch((e) => off(e?.message || e)); return false; }
  if (pick !== 'find') return false;
  const windows = /^([a-z]:|\\\\)/i.test(m.path);
  const exe = await be.openDialog({ title: 'Find PawPlayer', ...(windows && { filters: [{ name: 'PawPlayer', extensions: ['exe'] }] }) });
  if (typeof exe !== 'string' || !exe) return false;
  try { await start(exe); } catch (e) { return off(e?.code === 'not_installed' ? `${fileName(exe)} is not PawPlayer` : e?.message || e); }
  app.settings.set('pawplayer.path', exe);   // kept only once it started
  return true;
}
