// library-facts.js -- what the disk says about the Projects page's cards (paw-sazt9): is the project there, its title, length and status,
// its still, the script beside its video, its badges. Read with at most DISK_JOBS calls' worth of cards at a time, the cards in view first,
// and told as it comes in, so a slow share never holds the page. What was read is kept for the window's life and in one file in the
// cache folder: the next start shows it at once and checks it again behind it. A project or a script is only read again when
// its size or date changed. Plain callbacks and a backend passed in, so node can test it (test/library-facts.test.mjs).
import { readProvenance, originText, originLabel } from '../lib/provenance.js';
import { DISK_JOBS, folderBadges } from './sources.js';
import { STATUSES, statusOf, noteOf, historyDir } from './project-history.js';
import { pathKey, thumbKey, thumbTime, stillsOf, paceOf, summarize, slimDetails } from './home.js';
import { fileName, joinPath, appDocFrom } from './project-logic.js';
import { parse as parseProject } from '../lib/io/index.js';

export const FACTS_FILE = 'library-facts.json';
const KEEP = 20000;   // cards in the file, the last read kept
const yes = (p) => Promise.resolve(p).catch(() => null);
const stem = (p) => String(p).replace(/\.[^.\\/]+$/, '');
const idOf = (st) => (st?.exists ? `${st.size}|${st.mtime_ms}` : '');
const okStatus = (s) => s === null || STATUSES.some(([k]) => k === s);

/**
 * paths(): the shell's folders ({library, data_dir, cache_dir}), a promise; onchange(settled): something was read (settled: all of it).
 *   show(cards, entries)  the cards of the view (Stash scenes left out) and, for a linked folder, what its walk listed
 *   see(keys)             the keys of the cards in view, top to bottom: they go first
 *   look()                the disk may have changed: read every card again (what is known stays shown)
 *   get(key)              {missing, details, durationMs, summary (once it was in view; null: unreadable), status, note, published, videoMissing, thumb, script, pace, badges} | undefined
 *   patch(key, facts)     the page changed something itself
 */
export function libraryFacts({ be, paths = () => be.appPaths?.(), onchange = null }) {
  const got = new Map(), fresh = new Set(), hashes = new Map();
  let cards = [], byKey = new Map(), at = 0, view = [], files = null, beside = new Map(), running = 0, going = 0, saving = null, dirty = false, off = false;
  let stills = null, kept = null, inLib = null;   // each listed once per look

  const dirsNow = async () => (await yes(paths())) || {};
  const listOnce = async (dir) => (dir ? (await yes(be.listDir(dir))) || [] : []);
  const loaded = (async () => {
    const dir = (await dirsNow()).cache_dir;
    let j = null;
    try { j = JSON.parse(await be.readText(joinPath(dir, FACTS_FILE))); } catch { /* none yet */ }
    if (j?.v !== 1 || !j.cards || typeof j.cards !== 'object') return;
    for (const [k, f] of Object.entries(j.cards)) {
      if (!f || typeof f !== 'object' || got.has(k)) continue;
      got.set(k, { ...f, status: okStatus(f.status) ? f.status : null });
      if (f.os) hashes.set(f.os[0], Promise.resolve(f.os[1]));
    }
    self.onchange?.(true);
  })();
  async function save() {
    clearTimeout(saving); saving = null;
    if (!dirty) return;
    dirty = false;
    const dir = (await dirsNow()).cache_dir;
    if (dir) await yes(be.writeText(joinPath(dir, FACTS_FILE), JSON.stringify({ v: 1, cards: Object.fromEntries([...got].slice(-KEEP)) })));
  }

  const statOf = async (p) => { const e = files?.get(pathKey(p)); return e ? { exists: true, size: e.size, mtime_ms: e.mtime_ms } : yes(be.stat(p)); };
  // a folder's scripts by the first word of their name, so a folder of 5000 videos is not compared with 5000 scripts each
  const besideKey = (p) => { const k = pathKey(p), i = k.lastIndexOf('/') + 1; return k.slice(0, i) + k.slice(i).split('.')[0]; };

  async function scan(c) {
    const old = got.get(c.key) || {}, o = {}, dirs = await dirsNow();
    if (c.path && !c.plain) {
      const st = await statOf(c.path);
      o.missing = !st?.exists;
      if (c.kind === 'project' && !o.missing) {
        o.pid = idOf(st);
        if (o.pid === old.pid) { o.details = old.details; o.durationMs = old.durationMs; if (old.summary !== undefined) o.summary = old.summary; }
        else if (!c.summary) { try { const raw = JSON.parse(await be.readText(c.path)); o.details = slimDetails(raw.details); o.durationMs = raw.media?.durationMs || null; } catch { o.pid = ''; /* gone or unreadable: its file name */ } }
        else o.pid = '';
        // its status, from its history: beside it, or in the data folder when it is kept there (details.js writeDetails)
        const id = thumbKey(c.path), all = [];
        const there = await (kept ??= listOnce(dirs.data_dir && joinPath(dirs.data_dir, 'history')).then((l) => new Set(l.map((e) => e.name))));
        for (const d of [historyDir(c.path), ...(there.has(id) ? [joinPath(dirs.data_dir, 'history/' + id)] : [])]) { try { all.push(...(JSON.parse(await be.readText(joinPath(d, 'index.json')))?.checkpoints || [])); } catch { /* none there */ } }
        o.status = statusOf(all);
        o.note = noteOf(all);
        o.published = Math.max(0, ...all.filter((x) => x?.kind === 'publish' && Number.isInteger(x.version)).map((x) => x.version)) || null;
      }
    }
    const e = c.video && files?.get(pathKey(c.video));   // the walk listed the video, and with it every file beside it
    if (c.video) {
      const st = await statOf(c.video);
      o.videoMissing = !st?.exists;
      // a still is shown while it matches the video (a replaced video waits for its next open); video gone: the last still
      o.thumb = c.thumb && (st?.exists ? c.thumbKey === thumbKey(c.path, st) : true) ? c.thumb : null;
      if (st?.exists && c.path) {
        o.still = thumbKey(c.path, st);
        o.thumb ||= (await (stills ??= listOnce(dirs.data_dir && joinPath(dirs.data_dir, 'thumbs')).then(stillsOf))).get(o.still) || null;
        if (o.still === old.still) o.durationMs ??= old.durationMs;   // a plain video's length, read with its still
      }
      const project = c.kind === 'project' && c.path ? fileName(c.path) : null;
      for (const f of [stem(c.video) + '.pawscript.funscript', stem(c.video) + '.funscript']) {
        const fe = files?.get(pathKey(f));
        if (e && !fe) continue;
        const sid = fe ? `${pathKey(f)}|${fe.size}|${fe.mtime_ms}` : '';
        if (sid && sid === old.script?.sid) { o.script = old.script; o.pace = old.pace; break; }
        const text = await yes(be.readText(f));
        if (text == null) continue;
        let info;
        try { const j = JSON.parse(text); info = readProvenance(j); o.pace = paceOf(j.actions, c.summary?.durationMs || c.durationMs || o.durationMs || j.metadata?.duration * 1000); } catch { info ??= { kind: 'unknown' }; }
        o.script = { file: fileName(f), label: originLabel(info), text: originText(info, { project }), kind: info.kind, sid };
        break;
      }
    }
    o.badges = old.badges; o.os = old.os;
    if (!e) return o;
    // the badges of a linked folder's video may hash it (128 KiB): everything above shows first
    tell(c.key, { ...o });
    const lib = await (inLib ??= listOnce(dirs.library)), own = (beside.get(besideKey(c.video)) || []);
    o.badges = (await folderBadges(be, lib.length ? dirs.library : null, [e, ...own], hashes, lib))[e.path] || [];
    const hk = `${pathKey(e.path)}|${e.size}|${e.mtime_ms}`, os = await hashes.get(hk);
    if (os) o.os = [hk, os];
    return o;
  }

  function tell(key, o) { got.delete(key); got.set(key, o); dirty = true; self.onchange?.(); }
  function next() {
    for (const k of view) if (!fresh.has(k) && byKey.has(k)) return byKey.get(k);
    while (at < cards.length) { const c = cards[at++]; if (!fresh.has(c.key)) return c; }
    return null;
  }
  async function work(c) {
    for (; c; c = off ? null : next()) {
      fresh.add(c.key);
      const o = await scan(c);
      if (byKey.has(c.key) && fresh.has(c.key)) tell(c.key, o);
      sums();
      frames();
    }
    if (!--running && !off) { self.onchange?.(true); if (dirty) saving ??= setTimeout(save, 2000); }
  }
  // how far along a project is that left Recent (it keeps 20): its whole file parsed, so only for the cards in view, one at a time, a pause between
  let summing = false;
  async function sums() {
    if (summing) return;
    summing = true;
    try {
      for (let k; !off && (k = view.find((k) => { const c = byKey.get(k), o = got.get(k); return c?.kind === 'project' && !c.plain && !c.summary && o?.pid && o.summary === undefined; }));) {
        const pid = got.get(k).pid;
        let s = null;
        try { s = summarize(appDocFrom(parseProject(await be.readText(byKey.get(k).path), { lenient: true, warnings: [] }), { path: byKey.get(k).path })); } catch { /* unreadable: the card says what it did before */ }
        if (got.get(k)?.pid === pid) tell(k, { ...got.get(k), summary: s });
        await new Promise((done) => setTimeout(done, 15));
      }
    } finally { summing = false; }
  }
  // a video that was never opened has no still: the ones in view get theirs, and their length, one at a time (one ffmpeg), each tried once
  // ponytail: a still stays in <data_dir>/thumbs when its video goes (about 20 KB); clear the ones no card names if that ever adds up
  let framing = false;
  const tried = new Set();
  async function frames() {
    if (framing || typeof be.saveFrame !== 'function' || typeof be.makeDir !== 'function') return;
    framing = true;
    try {
      for (let k; !off && (k = view.find((k) => { const o = got.get(k); return byKey.get(k)?.video && fresh.has(k) && o?.still && !o.thumb && !tried.has(o.still); }));) {
        const c = byKey.get(k), { still, durationMs } = got.get(k);
        tried.add(still);
        // the file's own length: the one in the project can be of a longer video that was here before, and past the end there is no frame
        const ms = (await yes(be.mediaProbe?.(c.video)))?.duration_ms || durationMs || c.summary?.durationMs || 0;
        const dir = joinPath((await dirsNow()).data_dir, 'thumbs'), dest = joinPath(dir, `${still}-${thumbTime(null, { durationMs: ms })}.jpg`);
        const made = await yes((async () => { await be.makeDir(dir); await be.saveFrame(c.video, thumbTime(null, { durationMs: ms }), dest, { maxWidth: 480 }); return true; })());
        if (got.get(k)?.still === still) tell(k, { ...got.get(k), ...(ms && !durationMs && { durationMs: ms }), ...(made && { thumb: dest }) });
      }
    } finally { framing = false; }
  }
  async function go() {
    going++;
    await loaded;
    going--;
    for (let c; !off && running < DISK_JOBS && (c = next());) { running++; work(c); }
    if (!running && !off) self.onchange?.(true);
  }

  const self = {
    onchange,
    get: (key) => got.get(key),
    /** How many of the view's cards were read since the last look. */
    get read() { let n = 0; for (const c of cards) if (fresh.has(c.key)) n++; return n; },
    get busy() { return running + going > 0; },
    show(list, entries = null) {
      cards = list; at = 0;
      byKey = new Map(list.map((c) => [c.key, c]));
      if (entries) {
        files = new Map(entries.filter((e) => !e.is_dir).map((e) => [pathKey(e.path), e]));
        beside = new Map();
        for (const e of files.values()) if (/\.funscript$/i.test(e.name)) { const k = besideKey(e.path); if (beside.has(k)) beside.get(k).push(e); else beside.set(k, [e]); }
        // read before in a view without this listing: its badges are still to come
        for (const c of list) if (c.video && files.has(pathKey(c.video)) && !got.get(c.key)?.badges) fresh.delete(c.key);
      } else { files = null; beside = new Map(); }
      go();
    },
    see(keys) { view = keys; sums(); frames(); if (keys.some((k) => !fresh.has(k) && byKey.has(k))) go(); },
    /** These cards changed: read them again, now. */
    again(keys) { for (const k of keys) fresh.delete(k); at = 0; stills = kept = null; go(); },
    look() { fresh.clear(); at = 0; stills = kept = inLib = null; go(); },
    patch(key, facts) { if (got.has(key)) tell(key, { ...got.get(key), ...facts }); },
    save,
    stop() { off = true; return save(); },
    /** The page is shown (again): the disk may have changed since. */
    start() { off = false; self.look(); },
  };
  return self;
}
