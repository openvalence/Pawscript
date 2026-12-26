// finder.js -- "What Suggest sees": suggest_groups' answer with its `trace` (trackers/PROTOCOL.md) -> what FinderOverlay.svelte lists and
// draws. Pure (test/finder-view.test.mjs). Read-only: no group, seed or setting comes from here.
import { partLabel, partWord, shownAt, splitName } from '../tracking/groups.js';
import { HEAT_FLOOR } from '../labeling/heat.js';

const pct = (v) => `${Math.round(v * 100)} %`;

/** What is kept of an answer: the heat per part (bytes), the proposals, the blobs thrown out. */
export function slim(res) {
  const tr = res?.trace || {}, parts = {};
  for (const [p, h] of Object.entries(tr.heat || {})) if (h?.w > 0 && h.h > 0 && h.map?.length === h.w * h.h) parts[p] = { w: h.w, h: h.h, map: Uint8Array.from(h.map), score: h.score ?? 0, source: h.source };
  const groups = (res?.groups || []).filter((g) => g?.poly?.length >= 3).map(({ sam, ...g }) => g);
  return { ms: res?.ms ?? 0, bar: tr.bar ?? 0.5, parts, groups, dropped: (tr.dropped || []).filter((d) => d?.part) };
}

/** Why a blob was thrown out (PROTOCOL `why`), in plain words. */
export function whyText({ why, by, part }) {
  const o = by ? (by === part ? 'another ' : 'the ') + partWord(by) : 'another part';
  return {
    hotter: `Reads more like ${o}`, tiny: 'Too small', outside: 'Outside the tracked box', count: `Other ${partWord(part)} spots are bigger or surer`,
    same: `Same outline as ${o}`, overlap: `Mostly covered by ${o}`, second: `This character has a better ${partWord(part)}`,
    joined: 'Joined to the spot it touches', owner: `Not on ${o} of its character`, card: 'Ruled out by the character cards',
  }[why] || 'Dropped';
}
/** Why a proposal kept its rough outline: SAM's was refused (seedsam.py `why`). '' when SAM drew it, or was not asked. */
export const outlineText = (why) => ({ size: 'Rough outline: SAM took far too much', swallow: 'Rough outline: SAM took in another part', drift: 'Rough outline: SAM moved off the spot',
  none: 'Rough outline: SAM missed the spot', empty: 'Rough outline: SAM found nothing' }[why] || '');

/** The answer -> one row per part with something to show, strongest first: {part, label, score, note, items: [{id, label, score, polys, n, state,
 *  note}]}. state: 'kept' (Suggest offers it), 'held' (it is under the shown confidence `conf`, or a part the settings leave out), 'out': the
 *  spots dropped for one reason are one item (a real frame drops 30 hands), score = the best one's. A reason the next item shares is said once,
 *  under the last of them. faint: no spot, the heat stays under the bar. */
export function finderRows(ans, conf) {
  if (!ans) return [];
  const rows = new Map(Object.entries(ans.parts).map(([part, h]) => [part, { part, label: partWord(part), score: h.score, items: [] }]));
  const put = (part, it) => {
    if (!rows.has(part)) rows.set(part, { part, label: partWord(part), score: it.score, items: [] });
    const r = rows.get(part), same = it.state === 'out' && r.items.find((i) => i.state === 'out' && i.label === it.label && i.note === it.note);
    if (same) { same.n++; same.polys.push(it.poly); same.score = Math.max(same.score, it.score); return; }
    const { poly, ...x } = it;
    r.items.push({ ...x, polys: [poly], n: 1, id: `${part}:${r.items.length}` });
  };
  for (const g of ans.groups) {
    const part = g.part || splitName(g.name).part, shown = shownAt(g, conf), low = Number.isFinite(g.score) && g.score < conf;
    const note = shown ? [g.isolated && 'Far from the rest of its body', outlineText(g.sam_why)].filter(Boolean).join('. ') : low ? `Held back, under ${pct(conf)}` : 'Furry items are off';
    put(part, { label: partLabel(g.name), score: g.score, poly: g.poly, state: shown ? 'kept' : 'held', note });
    if (g.section?.poly?.length >= 3) put(g.section.part, { label: `On ${partLabel(g.name)}`, score: g.section.score ?? g.score, poly: g.section.poly, state: shown ? 'kept' : 'held', note: shown ? '' : note });
  }
  for (const d of ans.dropped) put(d.part, { label: d.who ? partLabel([d.who, d.part, d.side].filter(Boolean).join('_')) : partWord(d.part), score: d.score, poly: d.poly || [], state: 'out', note: whyText(d) });
  const out = [...rows.values()].filter((r) => r.items.length || r.score >= HEAT_FLOOR).sort((a, b) => b.score - a.score);
  for (const r of out) {
    r.faint = !r.items.length && r.score < ans.bar;
    r.note = r.items.length || r.faint ? '' : 'No clear spot';
    if (out.some((o) => o !== r && o.label === r.label) && ans.parts[r.part]?.source === 'tagger') r.label += ' (tagger)';
    r.items.forEach((i, k) => { if (i.state === 'held' && r.items[k + 1]?.state === 'held' && r.items[k + 1].note === i.note) i.note = ''; });
  }
  return [...out.filter((r) => !r.faint), ...out.filter((r) => r.faint)];
}

/** An error of the tracker in the panel's one line. */
export const errText = (e) => (/tagger weights/.test(e) ? 'The tagger is missing: Settings > Models' : e);
