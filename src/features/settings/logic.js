// logic.js -- the Settings panel's model, generated from the settings schema (app/settings.svelte.js) so it can never
// drift: which rows show, how each renders, what changed, export / import / reset all, and the few settings whose change
// has to be pushed somewhere (the look, the media cache, the tracker). Pure but for applySetting (test/settings-panel.test.mjs).
import { SCHEMA, GROUPS, schemaEntries } from '../../app/settings.svelte.js';
import { applyLook } from '../../app/core-commands.js';
import { listProfiles } from '../../lib/analyze/profiles.js';
import { peekTracking } from '../tracking/tracking.svelte.js';
import { sheet } from './sheet.svelte.js';

const J = JSON.stringify;
export const FILE_KIND = 'pawscript.settings/1';

/** Does the setting differ from its default (the value the app uses, so a stored value that does not fit counts as unchanged)? */
export const isChanged = (settings, key) => !SCHEMA[key]?.auto && J(settings.get(key) ?? null) !== J(SCHEMA[key]?.default ?? null);

/** Choices that come from the running app, not the schema: the device profiles (built in + yours, with their speed limit) and
 *  the trackers the tracker listed. -> [{value, label}] | null */
export function dynamicOptions(app, key) {
  if (key === 'review.profile') return listProfiles(app.settings.get('review.profiles') || []).map((p) => ({ value: p.id, label: `${p.name} · ${p.maxSpeed}/s` }));
  if (key === 'tracking.lastTracker') {
    const cur = app.settings.get(key), list = (peekTracking(app)?.trackers || []).map((t) => ({ value: t.id, label: t.name || t.id }));
    return [{ value: '', label: 'Default' }, ...list, ...(cur && !list.some((o) => o.value === cur) ? [{ value: cur, label: cur }] : [])];
  }
  return null;
}

/** The control a row renders: 'switch' | 'segmented' | 'select' | 'number' | 'text' | 'folder' | 'folders' | 'readonly'. */
export function controlOf(e, options = e.options) {
  if (e.readonly) return 'readonly';
  if (options) return options.length <= 3 && options.reduce((n, o) => n + String(o.label).length, 0) <= 24 ? 'segmented' : 'select';   // a long segmented one takes its own line (the panel's .wide)
  if (e.type === 'boolean') return 'switch';
  if (e.type === 'number') return 'number';
  if (e.type === 'string') return e.folder || e.file ? 'folder' : 'text';
  if (e.type === 'array' && e.folder) return 'folders';
  return 'readonly';   // an object or list held as state: shown as a summary, with its reset
}

/** What a search looks in: the label, doc, key, group and every choice's label, lowercased. */
const haystack = (e) => [e.label, e.doc, e.key, e.group, ...(e.options || []).map((o) => o.label)].map((s) => String(s || '').toLowerCase()).join('\n');
/** The rows to show: preferences whose label, doc, key, group or choices hold every word of the query. Internal ones only with
 *  advanced on, and then only the held values with a reset of their own (a read-only summary of a layout or a list is not a
 *  row to read, and the tracker view's own options live in its popover): `listed` says which. changed: (key) => bool narrows
 *  the rows to the ones that differ from their defaults. */
export function visibleEntries({ query = '', advanced = false, entries = schemaEntries(), changed = null } = {}) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (e) => !e.internal || (advanced && e.listed !== false && (e.listed || controlOf(e) !== 'readonly'));
  return entries.filter((e) => shown(e) && (!changed || changed(e.key)) && (!words.length || words.every((w) => haystack(e).includes(w))));
}
/** entries -> [{group, items}] in GROUPS order, empty groups left out. */
export const grouped = (entries) => GROUPS.map((group) => ({ group, items: entries.filter((e) => e.group === group) })).filter((g) => g.items.length);
/** paw-cdot: `group` in its GROUPS place even with no rows (a group whose body is its own list, Models), when `show`. */
export function withGroup(groups, group, show) {
  if (!show || groups.some((g) => g.group === group)) return groups;
  const at = GROUPS.indexOf(group), i = groups.findIndex((g) => GROUPS.indexOf(g.group) > at);
  const out = [...groups];
  out.splice(i < 0 ? out.length : i, 0, { group, items: [] });
  return out;
}

/** A held value as one short line (the read-only rows). */
export function summary(v) {
  if (v == null) return 'Not set';
  if (Array.isArray(v)) return v.length ? `${v.length} item${v.length === 1 ? '' : 's'}` : 'Empty';
  if (typeof v === 'object') { const n = Object.keys(v).length; return n ? `${n} entr${n === 1 ? 'y' : 'ies'}` : 'Empty'; }
  return String(v);
}

/** Keys a settings file never carries: personal ones (folders, your size and name, the hub pairing, the Stash address) and the
 *  per-video axis and span labels. Another scripter's file must not pair your hub or write your folders into a PC. */
export const personal = (k) => !!SCHEMA[k]?.private || k.startsWith('tracking.axis:') || k.startsWith('tracking.spans:');
/** The settings file's text: every stored key but the personal and per-video ones (unknown keys too: a newer build's survive a round trip). */
export const exportText = (settings) => J({ kind: FILE_KIND, values: Object.fromEntries(Object.entries(settings.values).filter(([k]) => !personal(k))) }, null, 2) + '\n';
/** A settings file's text -> {values, skipped: [key], misfit: [key]}: what fits the schema (a key it does not list is kept as is);
 *  skipped: personal or per-video keys; misfit: values the schema refuses. Throws on text that is not a settings file. */
export function parseImport(text, settings) {
  const o = JSON.parse(text);
  const vals = o && typeof o === 'object' && !Array.isArray(o) ? (o.kind === FILE_KIND && o.values && typeof o.values === 'object' ? o.values : o) : null;
  if (!vals || Array.isArray(vals)) throw new Error('not a settings file');
  const values = {}, skipped = [], misfit = [];
  for (const [k, v] of Object.entries(vals)) {
    if (personal(k)) skipped.push(k);
    else if (settings.accepts(k, v)) values[k] = v;
    else misfit.push(k);
  }
  return { values, skipped, misfit };
}
/** What Reset all clears: the stored preferences (internal state, layout, recent lists, personal values and keys the schema does not list stay). */
export const resettable = (settings) => Object.keys(settings.values).filter((k) => SCHEMA[k] && !SCHEMA[k].internal && !SCHEMA[k].auto && !SCHEMA[k].private);

/** Push a changed setting where it is held outside the settings (the panel, import and Reset all call it; the commands that
 *  already write these keys apply them themselves). was: its value (get) before the write, for what is said only on a change. */
export function applySetting(app, key, was) {
  const v = app.settings.get(key);
  if (key === 'ui.theme' || key === 'ui.density' || key === 'ui.ditherFills') applyLook(app);
  else if (key === 'media.cacheGb') app.player?.setCacheLimit?.(v);
  else if (key === 'video.scrubCache' && v) app.player?.buildScrubCache?.();
  else if (key === 'tracking.lastTracker' || key === 'tracking.model' || key === 'tracking.boxPoints') peekTracking(app)?.applyPrefs?.(key);
  // new library projects go to the new folder at once; nothing moves the ones already made
  else if (key === 'library.dir' && was !== undefined && J(was) !== J(v)) app.toast?.('Library folder changed. Projects already in the old folder stay there: move their folders into the new one to keep them in the library', 'warn', { timeout: 15000 });
}

/** The Settings panel opened at a setting's row (paw-m3b6: the palette's "Setting: …" row, a Prop's Show in Settings, a Quick menu
 *  row): searched to its label, Show advanced on for an internal one; with no document open, over the Projects page. */
export function openSettingAt(app, key) {
  sheet.find = { key, app };
  if (app.tabs?.home && !app.tabs.hidden) { sheet.open = true; return; }
  if (app.tabs?.home && app.tabs.hidden) app.tabs.show(app.tabId);
  app.showPanel('settings');
}
/** A boolean setting flipped (palette, Quick menu), said in a quiet toast. -> the new value */
export function toggleSetting(app, key) {
  const was = app.settings.get(key), on = was !== true;
  app.settings.set(key, on);
  applySetting(app, key, was);
  app.toast?.(`${SCHEMA[key]?.label || key}: ${on ? 'on' : 'off'}`, 'quiet');
  return on;
}
