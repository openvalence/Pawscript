// library-bulk.js -- one change to many projects at once (paw-sazt9): tags, performers, creator and status of the cards selected on the Projects
// page. A project open in a tab changes through its document (undoable there), a closed one in its file (details.js), and every
// change can be taken back. Pure apart from the app passed in; LibraryMany.svelte and LibraryStatus.svelte show it, test/library-bulk.test.mjs.
import { writeDetails, commitFile, cleanDetails, cleanList } from './details.js';
import { pathKey } from './home.js';
import { typedTags } from './library.js';
import { fileName } from './project-logic.js';

const JOBS = 4;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const yes = (p) => Promise.resolve(p).catch(() => null);

/** The tab holding the project with its document loaded, or null (a parked tab holds none: its file is the project). */
export function ownerOf(app, path) {
  const a = path && app.tabs?.appFor(path);
  return a && !app.tabs.parked?.[a.tabId] && a.project?.path && pathKey(a.project.path) === pathKey(path) ? a : null;
}
/** Can its details and status be changed: a project that is there. */
export const editable = (c) => c.kind === 'project' && !!c.path && !c.scene && !c.plain && !c.unsaved && !c.o?.missing;

/** Which of these cards have each name in `of(card)`: [{name, n}], the most common first, then by name. */
export function shared(cards, of) {
  const m = new Map();
  for (const c of cards) for (const x of cleanList(of(c))) { const k = x.toLowerCase(), e = m.get(k); if (e) e.n++; else m.set(k, { name: x, n: 1 }); }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
/** The one value all cards have ('' too), or null when they differ. */
export const common = (cards, of) => { const s = new Set(cards.map((c) => of(c) || '')); return s.size === 1 ? [...s][0] : null; };

/** Details with one edit: {add: {tags: [..], performers: [..]}, drop: {tags, performers}, set: {creator}}. */
export function editDetails(d, { add = {}, drop = {}, set = {} }) {
  const out = { ...(d || {}), ...set };
  for (const k of ['tags', 'performers']) {
    const gone = drop[k] || [], more = (add[k] || []).flatMap((x) => (k === 'tags' ? typedTags(x) : x));
    if (gone.length || more.length) out[k] = cleanList([...cleanList(out[k] || [], k === 'tags' ? ',' : '\n').filter((x) => !gone.some((g) => same(g, x))), ...more]);
  }
  return cleanDetails(out);
}

/** fn on every card, a few at a time. A card that fails does not stop the others. -> {done: [{card, back}], failed: [{card, error}]};
 *  fn gives a function that takes its change back, or null when there was nothing to change. */
export async function eachCard(cards, fn, onstep = () => {}) {
  const done = [], failed = [];
  let next = 0, n = 0;
  const work = async () => {
    while (next < cards.length) {
      const card = cards[next++];
      try { const back = await fn(card); if (back) done.push({ card, back }); } catch (e) { failed.push({ card, error: e?.message || String(e) }); }
      onstep(++n, cards.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(JOBS, cards.length) }, work));
  return { done, failed };
}

const dataDir = async (be) => (await yes(be.appPaths?.()))?.data_dir;
/** One project's details changed by edit (editDetails). onsaved(path, details). -> its undo | null */
export async function changeDetails(app, path, edit, onsaved = () => {}) {
  const be = app.backend, opts = { dataDir: await dataDir(be), keep: app.settings.get('backup.keep') }, eq = (a, b) => JSON.stringify(cleanDetails(a)) === JSON.stringify(cleanDetails(b));
  const read = async () => { const o = ownerOf(app, path); return o ? o.doc.project?.extra?.details : JSON.parse(await be.readText(path)).details; };
  const write = async (det) => {
    const o = ownerOf(app, path);
    if (o) o.project.setDetails(det); else await writeDetails(be, path, det, opts);
    onsaved(path, det);
  };
  const was = cleanDetails(await read()), now = edit(was);
  if (eq(was, now)) return null;
  await write(now);
  return async () => { if (!eq(await read(), now)) throw new Error(`${fileName(path)} was changed again since`); await write(was); };
}
/** One project committed with a status, as the commit dialog does. -> its undo | null (nothing new to commit) */
export async function changeStatus(app, path, { status, note = '' }) {
  const o = ownerOf(app, path);
  if (!o) return (await commitFile(app.backend, path, { status, note }, { dataDir: await dataDir(app.backend) }))?.undo || null;
  const had = new Set(o.project.checkpoints.map((c) => c.id)), c = await o.project.commit({ status, note });
  if (!c) return null;
  return async () => { if (had.has(c.id) || !(await o.project.deleteCheckpoint(c.id))) throw new Error(`${fileName(path)} is open: take its commit back in Project history`); };
}
/** What came of eachCard, said once: how many, an Undo, and the ones that did not change with their reason. said(n): the sentence. onback(): after the Undo. */
export function report(app, { done, failed }, said, onback = () => {}) {
  const names = (l) => l.slice(0, 3).map((x) => `${x.card.name}: ${x.error}`).join('. ') + (l.length > 3 ? `. And ${l.length - 3} more` : '');
  if (done.length) {
    app.toast(said(done.length), 'ok', { timeout: 10000, action: { label: 'Undo', run: async () => {
      const r = await eachCard(done, async (d) => { try { await d.back(); } catch (e) { throw new Error(e?.message || String(e)); } return () => {}; });
      onback();
      if (r.failed.length) app.toast(`Not undone. ${names(r.failed.map((f) => ({ card: f.card.card, error: f.error })))}`, 'warn', { timeout: 0 });
      else app.toast('Undone', 'quiet');
    } } });
  } else if (!failed.length) app.toast('Nothing to change', 'quiet');
  if (failed.length) app.toast(`Not changed. ${names(failed)}`, 'error', { timeout: 0 });
}
export const videos = (n) => (n === 1 ? '1 video' : `${n} videos`);
export const projects = (n) => (n === 1 ? '1 project' : `${n} projects`);
