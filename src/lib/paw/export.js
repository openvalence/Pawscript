// export.js -- the project as a paw document (paw-qno0.1, offsets paw-qno0.6). The format: OpenValence/Paw
// spec/paw-document.md; the library is vendored unchanged in ./vendor (THIRD-PARTY.md has the commit). Built from the finish
// stack (lib/finish.js), in its order:
//   channels   the base stroke (scriptOf: runs, fusion, bridges, hand edits, baked points) with the Join on every cut baked
//              in (structure, not a knob: agreement O3), and every other axis, positions x10
//   range      the autorange pass, one [t, lo, hi] per changed point: the widest lo..hi map that sends the joined position
//              onto the ranged and joined one (exact at the default strength; a player's strength knob blends the two).
//              Where the joins tidy other points once ranged, the rest is variants on the same strength
//   modifiers  one layer per region a live modifier changes, in the order applyFx composes them: what the final script with
//              modifiers 0..k on adds to modifiers 0..k-1. The kinds that ride on the trace (RIDES) are offsets (the delta),
//              so they follow the range and the modifiers under them; the kinds that replace the shape are variants
//   sections   intro / outro / filler / intermission / cutaway / blank from the shots, climax from the orgasm modifiers,
//              loop from doc.loops that start and end on a turn at one level
// The stack at its defaults is the final script, key for key. doc.fx is read only through lib/fx.js liveFx and
// lib/finish.js finalScript (env.mods: the modifiers as they act).
// Beans (paw-qno0.2, spec/bean.md): the paw document as one "replace" document plus the video's fingerprint (fingerprintOf).
import { finalScript, overridesOf, docOf, finalOf, detailsOf } from '../finish.js';
import { liveFx } from '../fx.js';
import { isHanded, notHand } from '../hand.js';
import { shotFacts } from '../autorange.js';
import { roundHalfEven, valueAt, evaluate, VERSION, writeBean, fpsRational, CAPS } from './vendor/paw.js';
import { cleanAuthor } from './ref-beans.js';

const CHANNEL = /^[a-z][a-z0-9_]{0,31}$/;
/** The modifier kinds laid over the motion (they ride on whatever is under them): written as offsets. A spurt is one since
 *  paw-mxn5j (its kicks are added onto the trace); a knot replaces the trace, so it is a variant. */
export const RIDES = new Set(['throbbing', 'winking', 'orgasm', 'tremolo', 'spurt']);

/** Pawscript points ({at, pos 0..100}) -> paw keys [[t, pos 0..1000]]: both rounded half to even, a later point at one ms wins. */
export function keysOf(script) {
  const out = [];
  for (const p of script || []) {
    const t = roundHalfEven(p.at), v = Math.min(1000, Math.max(0, roundHalfEven(p.pos * 10)));
    if (!(t >= 0)) continue;
    if (out.length && out[out.length - 1][0] === t) out[out.length - 1][1] = v; else out.push([t, v]);
  }
  return out;
}
const valueOf = (K, t) => valueAt(K, t) ?? 0;
/** Is [t, v] a key before K's first or after its last at that key's own value? A script holds there anyway, so it plays the same with and without it. */
const held = (K, [t, v]) => K.length > 0 && (t < K[0][0] ? v === K[0][1] : t > K[K.length - 1][0] && v === K[K.length - 1][1]);

// the widest [lo, hi] (integers 0..1000) whose map sends p onto r exactly, rounded as the spec rounds (w = 0, lo = r always does)
function fitRange(p, r) {
  const div = (n) => { const q = Math.floor(n / 1000), m = n - q * 1000; return 2 * m < 1000 ? q : 2 * m > 1000 ? q + 1 : q + (q & 1); };
  let w = Math.min(1000, p > 0 ? Math.floor((r * 1000) / p) : 1000, p < 1000 ? Math.floor(((1000 - r) * 1000) / (1000 - p)) : 1000);
  for (; w > 0; w--) {
    const c = Math.round(r - (p * w) / 1000);
    for (const lo of [c, c - 1, c + 1]) if (lo >= 0 && lo + w <= 1000 && div(lo * 1000 + p * w) === r) return [lo, lo + w];
  }
  return [r, r];
}

/** The range layer's keys: base -> ranged at the times both have, identical runs cut to their ends. */
function rangeKeys(base, ranged) {
  const r = new Map(ranged);
  const all = base.filter(([t]) => r.has(t)).map(([t, p]) => [t, ...(p === r.get(t) ? [0, 1000] : fitRange(p, r.get(t)))]);
  const same = (x, y) => x && y && x[1] === y[1] && x[2] === y[2];
  return all.filter((k, i) => !(same(all[i - 1], k) && same(k, all[i + 1])));
}

/**
 * Where b differs from a, as layers: one per region (the changes between two keys both share), anchored on those shared
 * keys. ride: an offset (b - a at b's keys) where b keeps every key of a there, else a variant (b's keys). -> [layer body].
 */
function layersFor(a, b, ride) {
  const at = new Map(a), bt = new Map(b), changed = new Set();
  for (const [t, v] of b) if (at.get(t) !== v) changed.add(t);
  for (const k of a) if (!bt.has(k[0]) && !held(b, k)) changed.add(k[0]);
  if (!changed.size) return [];
  const common = b.filter((k) => !changed.has(k[0])).map((k) => k[0]);
  const below = (t) => { let lo = 0, hi = common.length; while (lo < hi) { const m = (lo + hi) >> 1; if (common[m] < t) lo = m + 1; else hi = m; } return lo; };
  const groups = new Map();
  for (const t of [...changed].sort((x, y) => x - y)) { const c = below(t), g = groups.get(c); if (g) g.hi = t; else groups.set(c, { c, lo: t, hi: t }); }
  return [...groups.values()].map(({ c, lo, hi }) => {
    const t0 = c > 0 ? common[c - 1] : lo, t1 = c < common.length ? common[c] : hi;
    const keys = b.filter((k) => k[0] >= t0 && k[0] <= t1), edged = keys.length && keys[0][0] === t0 && keys[keys.length - 1][0] === t1;
    if (ride && edged) {
      // the delta at b's keys; a key of a that b dropped (the limiter's thinning) is a null key: it drops that key
      const d = [...keys.map(([t, v]) => [t, v - valueOf(a, t)]), ...a.filter(([t]) => t > t0 && t < t1 && !bt.has(t)).map(([t]) => [t, null])].sort((x, y) => x[0] - y[0]);
      // a zero between zeros at a key the channel has anyway adds nothing
      return { kind: 'offset', keys: d.filter((k, i) => !(k[1] === 0 && i > 0 && i < d.length - 1 && d[i - 1][1] === 0 && d[i + 1][1] === 0 && at.has(k[0]))) };
    }
    // a change at the very start or end with no shared key outside it: the span's edge keyed with b's value there
    if (!keys.length || keys[0][0] > t0) keys.unshift([t0, valueOf(b, t0)]);
    if (keys[keys.length - 1][0] < t1) keys.push([t1, valueOf(b, t1)]);
    return { kind: 'variant', keys };
  });
}

const NAMES = { intro: 'intro', outro: 'outro', after: 'after', idle: 'filler' };
const VIEWS = { cutaway: 'intermission', offscreen: 'cutaway', blank: 'blank' };
/** Is key i of K a turning point (an end, a reversal, or the edge of a plateau)? */
const turn = (K, i) => i <= 0 || i >= K.length - 1 || (K[i][1] - K[i - 1][1]) * (K[i + 1][1] - K[i][1]) <= 0;

/**
 * The paw document of a project. doc: {axes (stroke = scriptOf, the base), timeline, fx, finish, loops?, media?} (lib/finish.js
 * docOf plus loops / media); env: the finish env (app.finishEnv()); opts.offsets (default true): false writes every modifier
 * as a variant (the v1 export, for comparison). -> {doc (the paw document), final (Pawscript's own final stroke as paw
 * keys), notes: [what was left out]}.
 */
export function pawDocument(doc, env = {}, { offsets = true } = {}) {
  const notes = [], channels = {};
  for (const [axis, s] of Object.entries(doc.axes || {})) {
    if (!CHANNEL.test(axis)) { notes.push(`axis "${axis}" left out: not a channel name`); continue; }
    if (Object.keys(channels).length >= 16) { notes.push(`axis "${axis}" left out: more than 16 axes`); continue; }
    channels[axis] = keysOf(s);
  }
  const base = channels.stroke ?? [], layers = [], controls = [];
  const mods = env.mods && env.mods.of === doc.fx ? env.mods.list : doc.fx || [];
  const L = liveFx(isHanded(doc.axes?.stroke) ? notHand(mods) : mods);   // his Nudges and Patches already play in the base (scriptOf): no layers
  // the stack as finalScript runs it with only the first k modifiers (env.mods: finish.js reads them in place of doc.fx). The ones that
  // do not play stay in: a muted Throbbing still keeps its Throbs quiet, a muted Orgasm still shapes its spurts (lib/fx.js orgasmOf)
  const rank = new Map(L.map((e, i) => [e, i]));
  const upTo = (k, d = doc) => (base.length > 1 ? keysOf(finalScript(d, 'stroke', { ...env, mods: { of: d.fx, list: mods.filter((e) => !(rank.get(e) >= k)) } })) : base);
  const joined = upTo(0, { ...doc, finish: { ...(doc.finish || {}), autorange: false } });
  if (channels.stroke) channels.stroke = joined;
  // now: what the document plays with the layers so far; final: the script it stands for. A layer cannot take the first or last key away, so
  // where a modifier does (a Time offset over the start) `now` keeps one key more there, held (held)
  const play = (K, ls) => evaluate({ format: 'paw', version: VERSION, channels: { stroke: K }, layers: ls }).channels.stroke;
  let final = upTo(0), now = final;
  const range = { id: 'autorange', kind: 'range', label: 'Autorange', keys: rangeKeys(joined, final) };
  // the joins' tidy can keep or drop other points once the stroke is ranged: those regions as variants on the same knob
  const fix = joined.length < 2 ? [] : layersFor(play(joined, [range]), final, false)
    .map((l, i) => ({ id: `autorange.${i + 1}`, label: 'Autorange', ...l }));
  if (fix.length || range.keys.some((k) => k[1] !== 0 || k[2] !== 1000)) {
    layers.push(range, ...fix);
    now = play(joined, layers);
    controls.push({ id: 'autorange', type: 'number', label: 'Autorange', min: 0, max: 1, default: 1, binds: ['autorange', ...fix.map((l) => l.id)].map((layer) => ({ layer, param: 'strength' })) });
  }
  const add = (id, label, a, b, ride) => {
    const ls = layersFor(a, b, ride).map((l, i, all) => ({ id: all.length > 1 ? `${id}.${i + 1}` : id, label, ...l }));
    layers.push(...ls);
    if (ls.length) now = play(a, ls);
    if (ls.length) controls.push({ id, type: 'bool', label, default: true, binds: ls.map((l) => ({ layer: l.id, param: 'enabled' })) });
    return ls;
  };
  let n = 0;
  L.forEach((e, k) => {
    const next = upTo(k + 1), name = e.label || e.kind, ride = offsets && RIDES.has(e.kind), ls = add(`fx${n + 1}`, name, now, next, ride);
    if (!ls.length) { notes.push(`modifier "${name}" left out: it changes nothing in the final script`); return; }
    n++;
    final = next;
  });
  const fxIds = layers.filter((l) => /^fx\d/.test(l.id)).map((l) => l.id);
  if (fxIds.length) controls.push({ id: 'effects', type: 'number', label: 'Effects', min: 0, max: 1, default: 1, binds: fxIds.map((id) => ({ layer: id, param: 'strength' })) });

  const sections = [];
  const sec = (name, a, b) => { const t0 = Math.max(0, Math.round(a)), t1 = Math.round(b); if (t1 > t0) sections.push({ name, t0, t1 }); };
  const { T } = overridesOf(doc);
  for (const [i, s] of T.shots.entries()) {
    const f = shotFacts(T, i), st = NAMES[f.st], v = VIEWS[f.view];   // the ending and view Autorange reads
    if (st) sec(st, s.start_ms, s.end_ms);
    if (v) sec(v, s.start_ms, s.end_ms);
  }
  for (const e of L) if (e.kind === 'orgasm') sec('climax', e.t0, e.t1);
  for (const lp of doc.loops || []) {
    const i = final.findIndex((x) => x[0] === Math.round(lp.t0)), j = final.findIndex((x) => x[0] === Math.round(lp.t1));
    if (i >= 0 && j > i && final[i][1] === final[j][1] && turn(final, i) && turn(final, j)) sec('loop', lp.t0, lp.t1);
    else notes.push(`loop ${Math.round(lp.t0)}..${Math.round(lp.t1)} ms left out: it does not start and end on a turn at one level`);
  }
  sections.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);

  const out = { format: 'paw', version: VERSION, ...(doc.media?.durationMs > 0 ? { durationMs: Math.round(doc.media.durationMs) } : {}), meta: pawMeta(doc.details), channels };
  if (sections.length) out.sections = sections;
  if (layers.length) { out.layers = layers; out.controls = controls; }
  return { doc: out, final, notes };
}

/** The paw document evaluated at its defaults vs Pawscript's final (paw keys): {same keys (but for held ones at its ends, which
 *  play the same), max |difference| over both key sets}. */
export function pawCheck(pawDoc, final) {
  const got = (evaluate(pawDoc).channels.stroke ?? []).filter((k) => !held(final, k));
  const same = got.length === final.length && got.every((k, i) => k[0] === final[i][0] && k[1] === final[i][1]);
  let max = 0;
  for (const t of new Set([...got, ...final].map((k) => k[0]))) max = Math.max(max, Math.abs(valueOf(got, t) - valueOf(final, t)));
  return { same, maxDiff: max, keys: got.length };
}

/** The open project's paw document, checked against its final script: {doc, notes, check: pawCheck's}. */
/** paw-4onkx: a paw document's meta: the tool, and the project's title and creator (app/details.js), each cut to the spec's
 *  128 characters. */
export const pawMeta = (details) => ({ tool: 'Pawscript', ...Object.fromEntries(['title', 'creator'].filter((k) => details?.[k]).map((k) => [k, String(details[k]).slice(0, CAPS.label)])) });

export function pawOfApp(app) {
  const { doc, notes } = pawDocument({ ...docOf(app), loops: app.doc.loops, media: app.doc.media, details: detailsOf(app) }, app.finishEnv?.() ?? {});
  return { doc, notes, check: pawCheck(doc, keysOf(finalOf(app))) };
}

/** A video (app media: durationMs, fps / fpsRational, frameCount, size) as a bean fingerprint / match input, with its
 *  sha256 when known. The rate is snapped from its decimal value, as the spec has a writer do, so an odd ffprobe average
 *  (1559000/52021) and a tool that only has 29.97 agree. null when its length or frame rate is unknown. */
export function fingerprintOf(media, sha256 = null) {
  const r = media?.fpsRational, fps = fpsRational(r?.den > 0 ? r.num / r.den : media?.fps);
  if (!(media?.durationMs > 0) || !fps) return null;
  return { ...(sha256 ? { sha256 } : {}), durationMs: Math.round(media.durationMs), fps, ...(media.frameCount > 0 ? { frames: Math.round(media.frameCount) } : {}), ...(media.size > 0 ? { size: media.size } : {}) };
}

/** A bean's text: the paw document as its one "replace" document, for the video of `fingerprint`; label and author when given.
 *  Its meta keeps only creator and tool (spec/bean.md: never a title). */
export const beanText = (pawDoc, fingerprint, now = new Date(), { label = null, author = null } = {}) => {
  const { title: _, ...meta } = pawDoc.meta || {};
  if (meta.creator?.includes('://')) { const { author: c } = cleanAuthor(meta.creator); if (c) meta.creator = c; else delete meta.creator; }   // a bean holds no URL: his link stays in the funscripts
  const paw = pawDoc.meta ? { ...pawDoc, meta } : pawDoc;
  return writeBean({ label: label ?? undefined, author: author ?? undefined, tool: 'Pawscript', created: now.toISOString().slice(0, 10), fingerprint, documents: [{ apply: 'replace', paw }] });
};
