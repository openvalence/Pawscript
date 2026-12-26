// from-scenes.js -- a test and dev builder: old scene lists (the flat shots with join, the old scene shape) -> the one timeline's
// shots, marks and owned fx. For tests (test/timeline-fixtures.mjs fromScenes builds T fixtures from scene lists) and the
// dev scripts (window.__pawDev.setScenes, dev / test builds only: src/start.js, dev/mock-app.js). Project load does not use fromScenes
// (an old project's actions come across through old-acts.js, which borrows splitActs, sceneRuns and tagSpansIn), and nothing reads scenes.
import { TAG, WHERE_WHATS, sceneTags, hasTag, autoTags, tagsOf } from './acts.js';
import { pathFromTags } from './paths.js';
import { normMarks, insertBase } from './marks.js';
import { shotsFromSaved } from './shotlist.js';
import { marksFromFx } from './owned-fx.js';

/** The wheres with the whats that happen in one are one action, each other what its own. First = the main one. */
export function splitActs(ids) {
  const inWhere = ids.filter((id) => TAG[id]?.cat === 'where' || WHERE_WHATS.has(id) || TAG[id]?.needsWhere || (id === 'grinding' && ids.includes('penis')));
  return [...(inWhere.length ? [inWhere] : []), ...ids.filter((id) => !inWhere.includes(id)).map((id) => [id])];
}
const isWW = (id) => TAG[id]?.cat === 'where' || TAG[id]?.cat === 'what';
/** [[lo, hi]] runs of the list's scenes (join). */
export function sceneRuns(list) {
  const out = [];
  list.forEach((s, i) => { if (i && s?.join === true) out[out.length - 1][1] = i; else out.push([i, i]); });
  return out;
}
const clip = (s, t) => Math.max(s.start_ms, Math.min(s.end_ms, t));
/** Every span {t0, t1} (clipped to scene s) tag `id` covers there, in time order: its entries with times, else the whole scene;
 *  [] when s does not have it. */
export function tagSpansIn(s, id) {
  if (!hasTag(s, id)) return [];
  const es = (s.tags || []).filter((x) => typeof x === 'object' && x?.id === id);
  const out = es.map((e) => ({ t0: clip(s, e.t0 ?? s.start_ms), t1: clip(s, e.t1 ?? s.end_ms) })).filter((x) => x.t1 > x.t0).sort((a, b) => a.t0 - b.t0);
  return out.length ? out : es.length && !autoTags(s).includes(id) ? [] : [{ t0: s.start_ms, t1: s.end_ms }];
}
const idOf = (e) => (typeof e === 'string' ? e : e?.id);
const act = (tags) => { const path = pathFromTags(tags); return { tag: path?.act ?? 'act', ...(path && { path }) }; };
const base = (tag, t0, x = {}) => ({ id: `base${tag}${t0}`, kind: 'base', tag, t0, ...x });
const second = (tag, t0, t1, x = {}) => ({ id: `second${tag}${t0}`, kind: 'second', tag, t0, t1, mode: 'blend', ...x });

/**
 * Old scenes and their fx -> {shots, marks, fx}. Per scene run: the first act of its where / what
 * (splitActs) a base at the run start, the other acts blend secondaries over the run, its {id, t0, t1} spans blend secondaries over
 * the span; a structure idle an idle base, after the shots' ending 'after' (old-acts.js oldEndings does the same on load), a removed
 * after ('-after') his None there; an untagged single-shot run a gap (the base before it ends at its
 * start), or an untagged 'act' base when its describe still names acts the user removed (a multi-shot run or a band always has its
 * base); range / tease on the base. The shots through shotsFromSaved, the fx through marksFromFx.
 */
export function fromScenes(scenes, fx = []) {
  const L = scenes, sh = shotsFromSaved(L);
  let marks = [];
  const after = [];
  for (const [lo, hi] of sceneRuns(L)) {
    const t0 = L[lo].start_ms, t1 = L[hi].end_ms, { structure: _, ...s } = { ...L[lo], end_ms: t1 };   // eslint-disable-line no-unused-vars
    const whole = [], part = new Map();
    for (const id of sceneTags(s).filter(isWW)) for (const x of tagSpansIn(s, id)) {
      if (x.t0 <= t0 && x.t1 >= t1) whole.push(id);
      else part.set(`${x.t0},${x.t1}`, [...(part.get(`${x.t0},${x.t1}`) || []), id]);
    }
    const st = (L[lo].tags || []).map(idOf).find((id) => id === 'idle' || id === 'after'), acts = splitActs(whole), band = {};
    for (const k of ['range', 'tease']) if (L[lo][k] !== undefined) band[k] = L[lo][k];
    const sd = hi > lo ? L.slice(lo, hi + 1).find((x) => x.describe)?.describe : L[lo].describe;
    if (st === 'after') after.push([t0, t1, 'after']);
    else if ((L[lo].tags || []).includes('-after')) after.push([t0, t1, 'none']);
    const b = st === 'idle' ? { tag: 'idle' } : acts.length ? act(acts.shift()) : hi > lo || Object.keys(band).length || tagsOf(sd).some(isWW) ? { tag: 'act' } : null;
    if (b) marks.push(base(b.tag, t0, { ...b, ...band }));
    else { const p = marks.filter((m) => m.kind === 'base').pop(); if (p && p.t1 === undefined) p.t1 = t0; }   // a gap
    for (const g of acts) { const a = act(g); marks.push(second(a.tag, t0, t1, a)); }   // normMarks re-ids a repeat
    for (const [k, ids] of part) { const [a, z] = k.split(',').map(Number); for (const g of splitActs(ids)) { const x = act(g); marks.push(second(x.tag, a, z, x)); } }
  }
  const f = marksFromFx(fx);
  marks = normMarks([...marks, ...f.marks.filter((m) => m.kind !== 'base')]);
  for (const { kind: _, id: __, ...m } of f.marks.filter((x) => x.kind === 'base')) marks = insertBase(marks, m) ?? marks;   // eslint-disable-line no-unused-vars
  const shots = sh.map((x) => { const m = (x.start_ms + x.end_ms) / 2, e = after.find(([a, b]) => a <= m && m < b)?.[2]; return e && !x.ending ? { ...x, ending: e } : x; });
  return { shots, marks, fx: f.fx };
}

/** window.__pawDev.setScenes (dev / test builds only): an old scene list (+ its fx, when given) written to a Doc in one go, as
 *  fromScenes makes it: the shots, the marks, the fx when given. Wrap it in app.transact for one
 *  undo step. */
export function setScenes(doc, scenes, fx) {
  const t = fromScenes(scenes, fx ?? []);
  doc.write('shots', t.shots);   // already normal (shotsFromSaved)
  if (fx !== undefined) doc.fx = t.fx;   // before the marks: their owned effects are not dropped as ownerless
  doc.marks = t.marks;
}
