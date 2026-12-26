// provenance.js -- where a funscript came from (paw-xn04). Pure.
//
// Written: every .funscript the app writes carries `metadata.pawscript` = {app: 'Pawscript', version, written (ISO),
// project (the .pawproj's file name, no folder), how, hash, from?}; players ignore unknown metadata keys. The common
// tool fields other editors write (metadata.creator_software / creator_software_version, seen on the owner's scripts
// beside metadata.creator / title / tags / chapters / license) are set to Pawscript: the file is ours now. The
// owner's or an imported script's `creator` is never touched; an imported script's own tool / creator is kept in
// `from`. `hash` covers the actions as written, so an edit by another tool shows as a mismatch.
// A rewrite with the same actions keeps the block as it was (same text: the write is skipped, `written` = when the
// actions last changed). paw-myi2: that holds for the section log too: a change that leaves the actions as they are (a
// Bake, a run's settings edited with the same points) does not rewrite the file; a Publish always writes the block anew.
// paw-myi2, the section log (sectionsOf): `sections` [{t0, t1 (ms, [t0, t1)), state 'live' | 'baked', source, mods?, join?}]
// in time order, and `runs` {runId: {tracker, params, derived?, tag?}} (a run's settings once, however many sections use it).

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
/* global __PAWSCRIPT_VERSION__ */
export const APP_VERSION = typeof __PAWSCRIPT_VERSION__ === 'string' ? __PAWSCRIPT_VERSION__ : '0';
/* global __PAWSCRIPT_BUILD__ */
/** The build (vite.config.js): {commit, date}; {commit: 'dev'} outside a vite build (node tests). */
export const APP_BUILD = typeof __PAWSCRIPT_BUILD__ === 'object' && __PAWSCRIPT_BUILD__ ? __PAWSCRIPT_BUILD__ : { commit: 'dev', date: '' };
const APP = 'Pawscript';

/** The actions array of a funscript object (funlib 2.0 keeps the stroke under channels.stroke). */
export const actionsOf = (raw) => (Array.isArray(raw?.actions) ? raw.actions : Array.isArray(raw?.channels?.stroke?.actions) ? raw.channels.stroke.actions : []);

/** FNV-1a 32 over "at:pos," of the actions as they are in the file -> 8 hex. */
export function actionsHash(actions) {
  let h = 0x811c9dc5;
  for (const a of actions || []) {
    const s = `${a?.at}:${a?.pos},`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Who a file says made it, from its standard fields: {tool?, version?, creator?} | null. */
function foreignOf(md) {
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const tool = str(md.creator_software), version = str(md.creator_software_version), creator = str(md.creator) || str(md.author);
  if (!tool && !creator) return null;
  return { ...(tool ? { tool } : {}), ...(version ? { version } : {}), ...(creator ? { creator } : {}) };
}

/** A funscript's author as its metadata names it (creator, else author), or null. raw: the parsed JSON object. */
export const authorOf = (raw) => (isObj(raw?.metadata) ? foreignOf(raw.metadata)?.creator ?? null : null);

/**
 * The funscript object with our block in metadata. raw: the object about to be written (serializeFunscript).
 * opts: {version, project (file name), how ({tracked?, imported?, modifiers?}), now (Date), publish?, log? ({sections, runs}:
 * sectionsOf)}.
 */
export function stamp(raw, { version = APP_VERSION, project = null, how = null, now = new Date(), publish = null, log = null } = {}) {
  let md = isObj(raw.metadata) ? raw.metadata : {};
  const prev = isObj(md.pawscript) && md.pawscript.app === APP ? md.pawscript : null;
  // owner 2026-12-14: Pawscript has no chapters. A file it made drops them (they no longer match the re-timed script); a file that
  // came from another tool (prev.from, or no block yet) keeps its own, however often Pawscript writes it.
  if (prev && !prev.from && 'chapters' in md) { md = { ...md }; delete md.chapters; raw = { ...raw, metadata: md }; }
  const hash = actionsHash(actionsOf(raw));
  if (!publish && prev && prev.hash === hash && (prev.project ?? null) === (project ?? null) && md.creator_software === APP) return raw;
  const tool = md.creator_software === APP ? null : foreignOf(md);
  const from = prev?.from || tool || undefined;
  // paw-up1r stage 2: a Publish adds {version (the published version, 1, 2, ...), commit (its history entry), date, build,
  // axis (the axis the file was published for; absent in files published before it)}
  const block = { app: APP, version, written: now.toISOString(), ...(project ? { project } : {}), ...(how && Object.keys(how).length ? { how } : {}), hash, ...(from ? { from } : {}), ...(publish ? { publish } : {}) };
  // paw-myi2: the section log; an imported section names the imported file's own tool / creator (`from`) when known
  if (log?.sections?.length) block.sections = from ? log.sections.map((x) => (x.source?.kind === 'imported' ? { ...x, source: { ...x.source, ...from } } : x)) : log.sections;
  if (log?.runs && Object.keys(log.runs).length) block.runs = log.runs;
  return { ...raw, metadata: { ...md, creator_software: APP, creator_software_version: version, pawscript: block } };
}

/** The same file without anything of ours: the block and the tool fields. The project's details (title, creator, tags ...), the bookmarks and
 *  the actions stay. For an upload to a site that takes no tool data (export-where.js: a person ticks that they checked the motion). */
export function unstamped(raw) {
  if (!isObj(raw?.metadata)) return raw;
  const { pawscript, creator_software, creator_software_version, ...md } = raw.metadata, { metadata, ...rest } = raw;
  return Object.keys(md).length ? { ...raw, metadata: md } : rest;
}

/**
 * Where a funscript came from: {kind: 'pawscript' | 'changed' | 'foreign' | 'unknown', version?, written?, project?,
 * from?, tool?, creator?, by?}. raw: the parsed JSON object (parseFunscript().raw).
 */
export function readProvenance(raw) {
  const md = isObj(raw?.metadata) ? raw.metadata : {}, p = isObj(md.pawscript) && md.pawscript.app === APP ? md.pawscript : null;
  if (p) {
    const by = typeof md.creator_software === 'string' && md.creator_software !== APP ? md.creator_software : null;
    const same = p.hash === actionsHash(actionsOf(raw)) && !by;
    return { kind: same ? 'pawscript' : 'changed', version: p.version ?? null, written: p.written ?? null, project: p.project ?? null, from: p.from ?? null, how: p.how ?? null, publish: p.publish ?? null, ...(by ? { by } : {}) };
  }
  const f = foreignOf(md);
  return f ? { kind: 'foreign', ...f } : { kind: 'unknown' };
}

const day = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : ''; };
const who = (f) => (f.tool ? `From ${f.tool}${f.version ? ' ' + f.version : ''}${f.creator ? `, by ${f.creator}` : ''}` : `By ${f.creator}`);

/** One line for a person. ctx.project: the open project's file name ("from this project" when it matches). */
export function originText(info, { project = null } = {}) {
  if (!info) return '';
  if (info.kind === 'pawscript') {
    const from = info.project ? (project && info.project.toLowerCase() === project.toLowerCase() ? ' from this project' : ` from ${info.project}`) : '';
    return `${info.publish?.version ? `Published v${info.publish.version} by` : 'Written by'} Pawscript ${info.version || ''}${info.written ? ' on ' + day(info.written) : ''}${from}`.replace(/\s+/g, ' ');
  }
  if (info.kind === 'changed') return `Written by Pawscript, changed outside since${info.by ? ` (last saved by ${info.by})` : ''}`;
  if (info.kind === 'foreign') return who(info);
  return 'Unknown origin';
}
/** Short label for a card: Pawscript | Pawscript (edited elsewhere since) | the other tool / creator | unknown origin. */
export function originLabel(info) {
  if (!info) return '';
  if (info.kind === 'pawscript') return 'Pawscript';
  if (info.kind === 'changed') return 'Pawscript (edited elsewhere since)';
  if (info.kind === 'foreign') return info.tool || info.creator;
  return 'unknown origin';
}

/**
 * What the project knows about how an axis's points came to be (the base points, before Autorange / effects):
 *   tracked   share equal (at and pos) to a point of a tracker run of this axis (Accept writes the run's own points)
 *   imported  share equal to a point of a file the project loaded: the as-opened copy of a file opened for editing
 *             (opened: [[at, pos]], the project's extra.opened[axis]) or a reference ghost of this axis (paw-hci9m)
 *   modifiers the kinds of the live (not muted) effects on top
 * A share that cannot be known (no run / no reference copy) is left out. Hand-placed points are not told apart from
 * generated ones or fills, so there is no `hand`.
 */
export function howOf({ base = [], ghosts = [], axis = 'stroke', fx = [], opened = [] } = {}) {
  const key = (p) => p.at * 128 + p.pos;
  const of = (kinds) => { const s = new Set(); for (const g of ghosts || []) if (kinds.includes(g?.source?.kind) && (g.axis ?? g.source?.axis ?? 'stroke') === axis) for (const p of g.script || []) s.add(key(p)); return s; };
  const run = of(['tracker', 'axes']), ref = of(['reference']), out = {}, n = base.length;
  for (const [at, pos] of opened || []) ref.add(at * 128 + pos);
  const share = (k) => Math.round((k / n) * 1000) / 1000;
  if (n && run.size) out.tracked = share(base.filter((p) => run.has(key(p))).length);
  if (n && ref.size) out.imported = share(base.filter((p) => !run.has(key(p)) && ref.has(key(p))).length);
  const mods = [...new Set((fx || []).filter((e) => e && !e.muted && e.kind).map((e) => e.kind))];
  if (mods.length) out.modifiers = mods;
  return out;
}

/** A stored param fit for the file: numbers, flags, short strings, small lists / objects. Point lists, absolute paths and
 *  anything big or deep are left out (no per-point data, no paths). -> undefined when nothing of it is kept. */
function compact(v, d = 0) {
  if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v;
  if (typeof v === 'string') return v.length <= 200 && !/^([A-Za-z]:[\\/]|[\\/])/.test(v) ? v : undefined;
  if (d >= 3) return undefined;
  if (Array.isArray(v)) {
    if (!v.length || v.length > 16 || v.some((x) => isObj(x) && 'at' in x)) return undefined;
    const a = v.map((x) => compact(x, d + 1));
    return a.every((x) => x !== undefined) ? a : undefined;
  }
  if (!isObj(v)) return undefined;
  const o = {};
  for (const [k, x] of Object.entries(v)) { const c = compact(x, d + 1); if (c !== undefined) o[k] = c; }
  return Object.keys(o).length ? o : undefined;
}

/**
 * paw-myi2: the section log of one axis: what the project knows of how each stretch of it came to be.
 *   axis    modifiers and joins act on the stroke only (lib/finish.js), so only its sections list them
 *   base    the BAKED points (doc.axes[axis]); live = {spans [{t0, t1, kind 'run' | 'fill', id?, name}]} (lib/script-of liveOf)
 *   ghosts  doc.ghosts (runs: source {kind 'tracker', tracker, params, ...}; an axis run 'axes'; references 'reference')
 *   opened  the as-opened copy of this axis's file ([[at, pos]], extra.opened[axis]): its points are imported, as a reference's
 *   scenes  the shots (their edges cut sections)
 *   fx      doc.fx (live: not muted, not baked); joins = the Join modifiers as they act (lib/join.js joinsOf)
 *   signalOf(runId, t) -> the signal a live run plays at t (the shot's source pick: a channel, 'fused', ...) | null
 * A section: {t0, t1 ([t0, t1) ms), state 'live' (recomputed from its source) | 'baked' (points kept in the project), source,
 * mods? [{kind, id, t0, t1, params?}], join? (the params of the Join on the cut it starts at)}. source:
 *   {kind 'tracker', run, signal?} live: the run playing there; baked: the run most of its points equal (no signal: the
 *     pick at bake time is not known) | {kind 'fill', mode} a live bridge / hold / ease | {kind 'imported'} equal to the
 *     reference copy | {kind 'hand'} baked points none of those explain.
 * Adjacent sections that say the same are merged (never across a join). -> {sections, runs: {runId: {tracker, params, ...}}}.
 */
export function sectionsOf({ axis = 'stroke', base = [], live = null, ghosts = [], scenes = [], fx = [], joins = [], signalOf = null, opened = [] } = {}) {
  const spans = live?.spans || [], stroke = axis === 'stroke', byId = new Map((ghosts || []).map((g) => [g?.id, g])), runs = {};
  const runOf = (g) => (g?.source?.kind === 'axes' ? byId.get(g.source.runId) || g : g);   // an axis ghost: its run tells
  const runSrc = (g, isLive, t) => {
    const r = runOf(g), s = r?.source || {}, id = r?.id ?? g?.id;
    if (s.kind === 'reference') return { kind: 'imported' };
    if (id != null && !runs[id]) {
      const params = compact(s.params), derived = compact(s.derived);
      runs[id] = { ...(s.tracker ? { tracker: s.tracker } : {}), ...(params ? { params } : {}), ...(derived ? { derived } : {}), ...(typeof s.tag === 'string' ? { tag: s.tag } : {}) };
    }
    const signal = isLive && signalOf ? signalOf(id, t) : null;
    return { kind: 'tracker', run: id, ...(typeof signal === 'string' ? { signal } : {}) };
  };
  // whose a baked point is: a run's on this axis wins over the reference copy (as howOf counts them)
  const key = (p) => p.at * 128 + p.pos, owner = new Map();
  for (const [at, pos] of opened || []) owner.set(at * 128 + pos, 'ref');   // the as-opened copy (howOf)
  for (const ref of [true, false]) for (const g of ghosts || []) {
    const k = g?.source?.kind;
    if ((ref ? k === 'reference' : k === 'tracker' || k === 'axes') && (g.axis ?? g.source?.axis ?? 'stroke') === axis) for (const p of g.script || []) owner.set(key(p), ref ? 'ref' : g);
  }
  const cuts = new Set(), add = (t) => { if (Number.isFinite(t)) cuts.add(Math.round(t)); };
  for (const s of scenes || []) { add(s.start_ms); add(s.end_ms); }
  for (const s of spans) { add(s.t0); add(s.t1); }
  // the points only widen the edges (points before the first shot / after the last): inside a shot its section starts at
  // the cut even when its first point comes later, so the cut's join stays on it
  if (base.length) { const s = [...cuts]; if (!s.some((t) => t <= base[0].at)) add(base[0].at); if (!s.some((t) => t > base[base.length - 1].at)) add(base[base.length - 1].at + 1); }
  const B = [...cuts].sort((a, b) => a - b), out = [], same = (x) => JSON.stringify([x.state, x.source, x.mods]);
  let i = 0;
  for (let k = 0; k + 1 < B.length; k++) {
    const a = B[k], b = B[k + 1], sp = spans.findLast((s) => s.t0 <= a && s.t1 >= b);   // overlapping spans: the later wins (composeLive)
    while (i < base.length && base[i].at < a) i++;
    let j = i;
    while (j < base.length && base[j].at < b) j++;
    let state = 'live', source;
    if (sp) source = sp.kind === 'run' ? runSrc(byId.get(sp.id) || { id: sp.id }, true, a) : { kind: 'fill', mode: sp.name || 'fill' };
    else {
      if (j === i) continue;   // no points here
      state = 'baked';
      const n = new Map();
      for (let q = i; q < j; q++) { const o = owner.get(key(base[q])) ?? null; n.set(o, (n.get(o) || 0) + 1); }
      const top = [...n].sort((x, y) => y[1] - x[1])[0][0];
      source = top === 'ref' ? { kind: 'imported' } : top ? runSrc(top, false, a) : { kind: 'hand' };
    }
    const mods = stroke ? (fx || []).filter((e) => e?.kind && !e.muted && !e.baked && Number.isFinite(e.t0) && Number.isFinite(e.t1) && (e.t1 > e.t0 ? e.t0 < b && e.t1 > a : e.t0 >= a && e.t0 < b))
      .sort((x, y) => x.t0 - y.t0).map((e) => { const params = compact(e.params); return { kind: e.kind, id: e.id, t0: Math.round(e.t0), t1: Math.round(e.t1), ...(params ? { params } : {}) }; }) : [];
    const jn = stroke ? (joins || []).find((x) => x.at === a) : null;
    const sec = { t0: a, t1: b, state, source, ...(mods.length ? { mods } : {}), ...(jn ? { join: { ...jn.params } } : {}) }, last = out[out.length - 1];
    if (last && last.t1 === a && !jn && same(last) === same(sec)) last.t1 = b; else out.push(sec);
  }
  return { sections: out, runs };
}
