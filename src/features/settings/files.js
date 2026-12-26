// files.js -- the settings as a file (export / import) and Reset all. Settings are personal: they are never written into a
// project, a pack or a bug report; this file is the one way they leave the app, and only where you save it.
import { SCHEMA } from '../../app/settings.svelte.js';
import { exportText, parseImport, resettable, applySetting } from './logic.js';

const FILTERS = [{ name: 'Pawscript settings', extensions: ['json'] }];
const applyAll = (app, keys, was) => { for (const k of keys) applySetting(app, k, was[k]); };
const before = (app, keys) => Object.fromEntries(keys.map((k) => [k, app.settings.get(k)]));

export async function exportSettings(app) {
  const be = app.backend;
  const path = await be.saveDialog?.({ title: 'Export settings (personal values stay out)', defaultPath: 'pawscript-settings.json', filters: FILTERS });
  if (!path) return false;
  try { await be.writeText(path, exportText(app.settings)); }
  catch (e) { app.toast(`Settings not exported: ${e?.message || e}`, 'error'); return false; }
  app.toast('Settings exported', 'ok');
  return true;
}

export async function importSettings(app) {
  const be = app.backend;
  const path = await be.openDialog?.({ title: 'Import settings', multiple: false, filters: FILTERS });
  if (typeof path !== 'string' || !path) return false;
  let got;
  try { got = parseImport(await be.readText(path), app.settings); }
  catch (e) { app.toast(`Settings not imported: ${e?.message || e}`, 'error'); return false; }
  const keys = Object.keys(got.values), was = before(app, keys);
  app.settings.setMany(got.values);
  app.settings.flush();
  applyAll(app, keys, was);
  const note = [`${keys.length} imported`, got.skipped.length && `${got.skipped.length} skipped (personal or per video)`, got.misfit.length && `${got.misfit.length} did not fit`];
  app.toast(note.filter(Boolean).join(', '), 'ok');
  return true;
}

/** Every preference back to its default, after a confirm; layouts, recent lists and key bindings stay. */
export async function resetAll(app) {
  const keys = resettable(app.settings);
  if (!keys.length) { app.toast('Every setting is at its default', 'quiet'); return false; }
  const names = keys.map((k) => SCHEMA[k].label || k), more = names.length - 8;
  const ok = await app.confirm({ title: 'Reset all settings?', message: `${keys.length} setting${keys.length === 1 ? '' : 's'} go back to their defaults: ${names.slice(0, 8).join(', ')}${more > 0 ? ` and ${more} more` : ''}.`,
    detail: 'Folders, your size, your name, the Stash address, layouts, recent lists, key bindings and the tracker view options stay.', ok: 'Reset all', danger: true });
  if (!ok) return false;
  const was = before(app, keys);
  app.settings.reset(keys);
  applyAll(app, keys.filter((k) => SCHEMA[k]), was);
  app.toast('Settings back to their defaults', 'ok');
  return true;
}
