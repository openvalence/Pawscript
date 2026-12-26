// auto-acts.js -- Describe's actions on the Actions row, timing first (owner: "when and where, not what"). Pure.
// Per described shot: its main act (acts.js tagsOf, the first where / what group: from-scenes.js splitActs), or unsure, or none.
// Consecutive shots with the same act are one section over their exact span; an unsure shot (or run of them) is an unnamed "?"
// section over exactly its span; the two never merge, so an unsure stretch never moves a named one's edges. A shot with no act
// (nobody, a safe picture), a blank, an undescribed shot or a gap ends a section and gets none (between two sections, on animation, the
// shot with no act gets a "?": applyAutoActs).
// paw-ndd9, from the owner's own edits (fix log + his projects: 9 of 13 reviewed projects, est. hand fixes 55 -> 32 edges): a sex
// act (any act but exposed) runs on through its cutaways. Inside it, shots with no act named or only bodies (exposed) are part of
// it when the same act comes back; the bodies-only shots right after it are its end; a tag set inside the other's (an x-ray
// "penetration" beside "anal penetration") is the same act, named by the fuller one. A "?", a blank and an undescribed shot still
// stop it, and bodies-only runs never bridge (a safe shot between two of them is a real change).
// A section is a base mark with its own end and `auto`: its fields and where it ends as Describe made them. Any edit by the owner
// (an edge, a move, a pick, a band, a neighbor deleted so it runs on) changes that, so from then on it is his: a re-describe
// replaces only untouched auto marks and lays new ones only over time no other base covers (nor the same act over time he took off
// one of its sections). Describe again on one shot redoes only the sections meeting that shot (and the neighbors' sections an auto
// mark spanning it covered). paw-dan2: a section he deleted is remembered by its signature in doc.cleared (as Detect's cuts in
// cutsGone) and its act is never laid again over the time it covered.
import { TAG, tagsOf } from './acts.js';
import { splitActs } from './from-scenes.js';
import { pathFromTags, actFor } from './paths.js';
import { baseSpans, normMarks, newMarkId } from './marks.js';

const isWW = (id) => TAG[id]?.cat === 'where' || TAG[id]?.cat === 'what';
/** The tag an unnamed action carries (a bare Shift+K, an unsure section): the "?" on the Actions row. */
export const UNNAMED = 'act';

/** Shot s's act: {key, tags} (its main where / what group), 'unsure' (explicit picture, no act named), or null (no section). */
export function shotAct(s) {
  if (!s?.describe || s.kind === 'blank') return null;
  const ww = tagsOf(s.describe, s.camera).filter(isWW);
  if (!ww.length) return s.describe.summary?.rating === 'explicit' ? 'unsure' : null;
  const tags = splitActs(ww)[0];
  return { key: tags.join(','), tags };
}

const sexAct = (p) => !!p?.tags && p.key !== 'exposed';
const within = (a, b) => a.every((t) => b.includes(t));
/** Does shot act a continue section p: the same act, or (p a sex act) a named act whose tags sit inside p's or p's inside its. */
const fits = (p, a) => p.key === (a === 'unsure' ? '?' : a.key)
  || (sexAct(p) && a !== 'unsure' && a.key !== 'exposed' && (within(a.tags, p.tags) || within(p.tags, a.tags)));
/** A cutaway inside a sex act: a described picture (not a blank) with no act named, or bodies only. */
const cutaway = (s, a) => !!s.describe && s.kind !== 'blank' && (a === null || a?.key === 'exposed');

/** Shots (time order) -> sections [{t0, t1, tags}] (tags null: unsure, the "?"), each over whole touching shots, in time order. */
export function autoSections(shots) {
  const out = [];
  let p = null, end = -Infinity, held = [];   // held: [shot, act] cutaways after a sex act, until it is clear whether it comes back
  const lay = (s, a, near) => {
    if (!a) { p = null; return; }   // a stop: nothing merges across it
    if (p && near && fits(p, a)) {
      p.t1 = s.end_ms;
      if (a !== 'unsure' && a.tags.length > p.tags.length) Object.assign(p, { key: a.key, tags: a.tags });   // the fuller name
    } else out.push((p = { key: a === 'unsure' ? '?' : a.key, t0: s.start_ms, t1: s.end_ms, tags: a === 'unsure' ? null : a.tags }));
  };
  const release = () => {   // the act did not come back: its bodies-only shots right after it are its end, the rest laid as they are
    let tail = true;
    for (const [s, a] of held) if (tail && a) p.t1 = s.end_ms; else { tail = false; lay(s, a, true); }
    held = [];
  };
  for (const s of shots || []) {
    const a = shotAct(s), near = Math.abs(s.start_ms - end) <= 1;
    end = s.end_ms;
    if (sexAct(p) && near && cutaway(s, a)) { held.push([s, a]); continue; }
    if (held.length && !(near && a && fits(p, a))) release();
    held = [];
    lay(s, a, near);
  }
  if (held.length) release();
  return out.map(({ key: _, ...x }) => x);   // eslint-disable-line no-unused-vars
}

/** A section's action fields: the path its tags make (tag = its named act), else unnamed. Bodies only (exposed alone) is unnamed too
 *  (paw-yl9e2): it says the tagger named no act, and a Presenting holds the shot still, which is his to say. */
function actOf(tags) {
  if (!tags || (tags.length === 1 && tags[0] === 'exposed')) return { tag: UNNAMED };
  const path = pathFromTags(tags);
  return { tag: actFor(path)?.id ?? UNNAMED, ...(path && { path }) };   // as the picker stores a path (ActionsLane pickAct)
}
const { stringify } = JSON;
/** The mark's own fields (not id, not auto) with its span's end (its own, else where the next base starts) as one string. */
function sig(m, t1) {
  const { id: _, auto: __, ...r } = { ...m, t1 };   // eslint-disable-line no-unused-vars
  return stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
}
/** A mark's fields as Describe laid it (its `auto`), or null. */
const laid = (m) => { try { return typeof m.auto === 'string' ? Object.fromEntries(JSON.parse(m.auto)) : null; } catch { return null; } };
/** A mark's act: its fields but where it starts and ends. */
const actKey = (o) => stringify(Object.keys(o).filter((k) => k !== 't0' && k !== 't1').sort().map((k) => [k, o[k]]));
/** The ids of the marks Describe made that the owner has not touched (any field, or where it ends, changed: his from then on). */
export const autoIds = (marks, dur) => new Set(baseSpans(marks || [], dur).filter((s) => typeof s.mark.auto === 'string' && s.mark.auto === sig(s.mark, s.t1)).map((s) => s.id));
/** marks after `was` had edges moved for him, not by him (scenes.js edgesOnFrames): Describe's untouched marks re-signed where they
 *  are now, so they stay Describe's (an untouched one ends at its own end or the next base: the video's length never counts). */
export function resignAuto(was, marks) {
  const keep = autoIds(was, Infinity), end = new Map(baseSpans(marks, Infinity).map((s) => [s.id, s.t1]));
  return keep.size ? marks.map((m) => (keep.has(m.id) && end.has(m.id) ? { ...m, auto: sig(m, end.get(m.id)) } : m)) : marks;
}

/** Section -> its base mark (its own end, signed). */
export function autoMark({ t0, t1, tags }) {
  const m = { kind: 'base', t0, t1, ...actOf(tags) };
  return { id: newMarkId(), ...m, auto: sig(m, t1) };
}

/** doc.cleared with mark m, one Describe laid (touched since or not: its `auto` is where Describe put it), remembered as deleted. */
export const forgetAct = (cleared, m) => [...(cleared || []), { kind: 'act', auto: m.auto }];
/** The signatures of the sections he deleted (doc.cleared). */
export const deletedActs = (cleared) => new Set((cleared || []).filter((c) => c?.kind === 'act').map((c) => c.auto));

const unnamed = (m) => m.tag === UNNAMED && !m.path;
const meets = (a, b) => a.t0 < b.t1 && b.t0 < a.t1;
/** Describe's sections laid on the marks, one list. scope [{t0, t1}] (the shots just described; null: every shot): the sections
 *  meeting it are laid again, the untouched auto marks meeting them or it go, and so on outward until it settles (an auto mark
 *  going away over a neighbor shot has that shot's section laid again, so nothing he did not touch is lost). A section is laid
 *  over the time no other base covers (a piece under 250 ms left out), nor where a section of the same act he edited or deleted
 *  (deleted: deletedActs) was laid; a "?" over no time he took off any of them. The owner's marks are never changed: one joined to a
 *  section going away keeps the end he saw.
 *  gaps (Live action off; paw-xxzad): a described shot with no act left between two bases gets a "?" too, for the run's strokes play in
 *  no gap between two actions, and on animation the human strokes there. Not between two bases he drew himself, nor over a blank or a cutaway.
 *  -> the new list, or null when nothing changes. */
export function applyAutoActs(marks, shots, dur, scope = null, deleted = new Set(), gaps = false) {
  marks = marks || [];
  const all = autoSections(shots), was = baseSpans(marks, dur), auto = autoIds(marks, dur);
  let secs = all, gone = was.filter((s) => auto.has(s.id)), reg = scope;
  if (scope) for (let n = -1; n !== reg.length; ) {
    n = reg.length;
    secs = all.filter((s) => reg.some((x) => meets(s, x)));
    gone = was.filter((s) => auto.has(s.id) && [...reg, ...secs].some((x) => meets(s, x)));
    reg = [...scope, ...secs, ...gone];
  }
  gone = new Set(gone.map((s) => s.id));
  const kept = marks.filter((m) => !gone.has(m.id)).map((m) => {
    if (m.kind !== 'base' || m.t1 !== undefined) return m;
    const nx = was[was.findIndex((x) => x.id === m.id) + 1];   // normMarks drops an end that touches the next base
    return nx && gone.has(nx.id) ? { ...m, t1: nx.t0 } : m;
  });
  // paw-a1vb: the time he took off a section of Describe's (End here, an edge dragged in, deleted) stays his: its act is not laid
  // back there. By span, not by signature: a snapped edge (scenes.js edgesOnFrames) moves where the same section would be laid.
  const taken = baseSpans(kept, dur);
  let add = [];
  const given = [...kept.filter((m) => m.kind === 'base'), ...[...deleted].map((auto) => ({ auto }))].map(laid).filter(Boolean);
  const free = (t0, t1, off) => off.reduce((l, { t0: a, t1: b }) => l.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]]).filter(([p, q]) => q - p >= 250)), [[t0, t1]]);
  for (const sec of secs) {
    const act = actOf(sec.tags), k = actKey({ kind: 'base', ...act });
    for (const [x, y] of free(sec.t0, sec.t1, [...taken, ...given.filter((o) => unnamed(act) || actKey(o) === k)])) add.push(autoMark({ ...sec, t0: x, t1: y }));
  }
  const bs = gaps ? baseSpans(normMarks([...kept, ...add]), dur) : [];
  bs.slice(1).forEach((b, i) => {
    const g = { t0: bs[i].t1, t1: b.t0 };
    if (g.t1 <= g.t0 || !(bs[i].mark.auto || b.mark.auto) || (scope && !reg.some((x) => x.t0 <= g.t1 && x.t1 >= g.t0))) return;
    for (const s of shots) if (s.describe && s.kind !== 'blank' && !s.cutaway && !shotAct(s) && s.start_ms < g.t1 && s.end_ms > g.t0) for (const [x, y] of free(Math.max(s.start_ms, g.t0), Math.min(s.end_ms, g.t1), given)) if (y - x >= 250) {
      const near = add.filter((m) => unnamed(m) && (m.t1 === x || m.t0 === y));   // a run of "?" is one
      add = [...add.filter((m) => !near.includes(m)), autoMark({ t0: Math.min(x, ...near.map((m) => m.t0)), t1: Math.max(y, ...near.map((m) => m.t1)), tags: null })];
    }
  });
  const next = normMarks([...kept, ...add]), same = (m) => { const { id: _, ...r } = m; return stringify(r); };   // eslint-disable-line no-unused-vars
  return next.map(same).sort().join('\n') === marks.map(same).sort().join('\n') ? null : next;
}
