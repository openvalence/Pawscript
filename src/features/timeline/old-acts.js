// old-acts.js -- an older project's actions (pawproj < 5) onto the Actions row on load, timing first (owner: "timing over labels").
// Pure. The old actions: its action regions (`acts`, saved from 2026-11-18 on: the truth while they existed), else its scene runs' act
// tags (sceneTags: the owner's tags over what Describe found, as the old app showed them). Each lands over exactly its old span: a
// main act as a base with its own end, a secondary act as a blend secondary (ignore stays ignore), positioning as a Line up base laid
// over the act it interrupts, idle / rest as Idle. The what: a named act when the old tags (or the region's path) name one, else the
// unnamed "?" (tag `act`, no path) a click names. Never `auto`: these are the owner's own marks.
import { TAG, sceneTags } from './acts.js';
import { splitActs, sceneRuns, tagSpansIn } from './from-scenes.js';
import { pathFromTags, normPath, actFor } from './paths.js';
import { NAMED } from './families.js';
import { normMarks, insertBase, newMarkId } from './marks.js';

const isWW = (id) => TAG[id]?.cat === 'where' || TAG[id]?.cat === 'what';
const UNNAMED = { tag: 'act' };
const KINDS = ['act', 'positioning', 'idle', 'rest'];   // an old region's other kinds (intro, after, outro) are no actions: oldEndings
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Old where / what tags (and an old region's path) -> the mark's action: a named entry with exactly those tags (exposed: Presenting,
 *  masturbation: Stroking), else the named act of the region's path or of the tags, else the "?". */
export function actOfOld(tags, path) {
  const ww = [...new Set((Array.isArray(tags) ? tags : []).filter(isWW))];
  const named = ww.length && Object.keys(NAMED).find((k) => k !== 'teasing' && NAMED[k].as === 'base' && NAMED[k].tags.length && same(NAMED[k].tags, ww));   // Teasing (Dec 18) was never an old tag set: penetration alone stays the "?"
  if (named) return { tag: named };
  const p = normPath(path) ?? pathFromTags(ww), a = actFor(p);
  return a ? { tag: a.id, path: p } : UNNAMED;
}

/** Old flat scenes (shotlist.js scenesFromSaved, join) -> regions as the old app lifted them: per run its first act the main one, its
 *  other whole-run acts secondaries, its act spans secondaries over the span; an idle structure tag an idle main line. */
function regionsOf(L) {
  const out = [];
  for (const [lo, hi] of sceneRuns(L)) {
    const t0 = L[lo].start_ms, t1 = L[hi].end_ms, s = { ...L[lo], end_ms: t1 }, whole = [], part = new Map();
    for (const id of sceneTags(s).filter(isWW)) for (const x of tagSpansIn(s, id)) {
      if (x.t0 <= t0 && x.t1 >= t1) whole.push(id);
      else part.set(`${x.t0},${x.t1}`, [...(part.get(`${x.t0},${x.t1}`) || []), id]);
    }
    const band = { range: L[lo].range, tease: L[lo].tease };
    const idle = (L[lo].tags || []).includes('idle'), groups = splitActs(whole);
    if (idle) out.push({ kind: 'idle', t0, t1, layer: 0, ...band });
    const main = out.findLast((r) => r.layer === 0), J = JSON.stringify;
    groups.forEach((tags, i) => {
      // owner 2026-12-03 ("old projects join whatever"): the next scene with the same main act and no band of its own runs it on
      if (!idle && !i && main?.kind === 'act' && main.t1 === t0 && J(main.tags) === J(tags) && main.range == null && main.tease == null && band.range == null && band.tease == null) main.t1 = t1;
      else out.push({ kind: 'act', t0, t1, layer: idle || i ? 1 : 0, tags, ...(!idle && !i && band) });
    });
    for (const [k, ids] of part) { const [a, z] = k.split(',').map(Number); for (const tags of splitActs(ids)) out.push({ kind: 'act', t0: a, t1: z, layer: 1, tags }); }
  }
  return out;
}

/**
 * The old actions as marks. scenes: the flat old scene list; acts: the saved `acts` block (an array: the regions are the actions).
 * -> {marks, n (old actions brought across), q (of them "?")}. Bad regions are skipped (appDocFrom also guards the call).
 */
export function oldActions(scenes, acts) {
  const regs = (Array.isArray(acts) ? acts : regionsOf(Array.isArray(scenes) ? scenes : []))
    .filter((r) => r && typeof r === 'object' && !r.auto && KINDS.includes(r.kind) && Number.isFinite(r.t0) && Number.isFinite(r.t1) && r.t1 > Math.max(0, r.t0));
  let marks = [], q = 0;
  const lineups = [];
  for (const r of regs) {
    const band = { ...(r.range != null && { range: r.range }), ...(r.tease != null && { tease: r.tease }) };
    const t0 = Math.max(0, r.t0), t1 = r.t1;
    if (r.kind === 'positioning') { lineups.push({ t0, t1, tag: 'lineup' }); continue; }
    if (r.kind !== 'act' && +r.layer > 0) { lineups.push({ t0, t1, tag: 'idle', ...band }); continue; }   // drawn over an action: that one goes on after it
    if (r.kind !== 'act') { marks.push({ id: newMarkId(), kind: 'base', t0, t1, tag: 'idle', ...band }); continue; }   // idle, rest
    const a = actOfOld(r.tags, r.path);
    if (a === UNNAMED) q++;
    if (+r.layer > 0) marks.push({ id: newMarkId(), kind: 'second', t0, t1, mode: r.mix === 'ignore' ? 'ignore' : 'blend', ...a });
    else marks.push({ id: newMarkId(), kind: 'base', t0, t1, ...a, ...band });
  }
  marks = normMarks(marks);
  for (const l of lineups) marks = insertBase(marks, l) ?? marks;   // positioning had its own lane, a secondary lay over the main line: it interrupts the act under it
  return { marks, n: regs.length, q };
}

const ENDS = ['intro', 'outro', 'after'];
/** The old intro / outro / after as `shot.ending` (read.js markEnding: his marks) on the shots whose middle they hold: the `acts`
 *  block's regions of those kinds (not Describe's proposals) when it is there, else the scene structure tags. scenes: the flat old
 *  list; shots: shotlist.js shotsFromSaved of it. -> shots (the same list with none). */
export function oldEndings(scenes, acts, shots) {
  const spans = Array.isArray(acts)
    ? acts.filter((r) => r && !r.auto && ENDS.includes(r.kind) && Number.isFinite(r.t0) && Number.isFinite(r.t1)).map((r) => [r.t0, r.t1, r.kind])
    : (Array.isArray(scenes) ? scenes : []).flatMap((x) => { const e = (x?.tags || []).map((t) => (typeof t === 'string' ? t : t?.id)).find((id) => ENDS.includes(id)); return e ? [[x.start_ms, x.end_ms, e]] : []; });
  if (!spans.length) return shots;
  return shots.map((s) => { const m = (s.start_ms + s.end_ms) / 2, e = spans.find(([a, b]) => a <= m && m < b)?.[2]; return e && !s.ending ? { ...s, ending: e } : s; });
}
