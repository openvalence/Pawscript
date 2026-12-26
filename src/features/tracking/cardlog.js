// cardlog.js -- what the owner did with each card guess, for the local fix log (app/fixlog.js FixLog.cardRecord; owner ruling
// 2026-11-21: "this is measurement, how much I have to change"). Pure. A record names the picture or shot only by its anonymous key
// (a labeled picture: its image key, 'i' + a hash of path, size and time; a shot: the project id, a hash of the video's file name, and
// the shot number) and carries no names and no pixels. trackers/experiments/cards/read_log.py reads them back.
import { ownOf, slotOf, dist } from './cards.js';

/** The guesses shown so far, kept per field while the owner has not set it (a field the owner set keeps the guess it had then).
 *  seen / guesses {who: {field: guess}}; cards {who: card}. -> the new seen (unchanged fields keep their object). */
export function noteSeen(seen = {}, guesses = {}, cards = {}) {
  const out = { ...seen };
  for (const [w, g] of Object.entries(guesses || {})) {
    for (const [f, v] of Object.entries(g || {})) {
      const own = f.startsWith('palette.') ? slotOf(cards[w], f.slice(8)) : ownOf(cards[w], f);
      if (own !== undefined) continue;
      if (out[w]?.[f] !== v) out[w] = { ...(out[w] || {}), [f]: v };
    }
  }
  return out;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
/** One record per guessed field when the picture or shot is left / marked done. -> [{kind: 'card.autofill', key, taxonomy, who, field,
 *  by, value, score, outcome: 'accepted' | 'changed' | 'cleared' | 'untouched', to?, painted, dist?, samples?, spread?: [detected, final]}]. */
export function autofillRecords({ key, taxonomy, seen = {}, cards = {}, painted = new Set() }) {
  const out = [];
  for (const [w, fields] of Object.entries(seen)) {
    for (const [field, g] of Object.entries(fields)) {
      const base = { kind: 'card.autofill', key, taxonomy, who: w, field, by: g.by, score: g.score, painted: painted.has(w) };
      if (field.startsWith('palette.')) {
        const s = slotOf(cards[w], field.slice(8)), d = g.value;
        const rec = { ...base, value: d.c };
        if (s === undefined) out.push({ ...rec, outcome: 'untouched' });
        else if (s === null) out.push({ ...rec, outcome: 'cleared' });
        else {
          const dd = r3(dist(s.c, d.c)), same = dd < 0.001 && r3(s.spread?.[0] || 0) === r3(d.spread?.[0] || 0);
          out.push({ ...rec, outcome: same ? 'accepted' : 'changed', to: s.c, dist: dd, samples: s.samples?.length || 0, spread: [r3(d.spread?.[0] || 0), r3(s.spread?.[0] || 0)] });
        }
        continue;
      }
      const own = ownOf(cards[w], field);
      out.push({ ...base, value: g.value, outcome: own === undefined ? 'untouched' : own === 'unknown' ? 'cleared' : own === g.value ? 'accepted' : 'changed', ...(own !== undefined && own !== 'unknown' && own !== g.value ? { to: own } : {}) });
    }
  }
  return out;
}
/** A swap (a detector put the right values on the wrong character). */
export const swapRecord = ({ key, taxonomy, who, level }) => ({ kind: 'card.swap', key, taxonomy, who, level });
