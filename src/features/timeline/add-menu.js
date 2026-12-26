// add-menu.js -- the Shift+A add menu's tree (Task 4.2): one menu that adds anything at a time. Pure; the command that opens it
// and applies a pick is commands-add.js. Each leaf carries `pick` (commands-add.js applyPick reads it).
// paw-bdcy2: a tip on every row; the Secondary tree lists only what plays as a secondary (families.js secondaryOk) and a family with nothing
// in it is left out; one "New action…" at the end of each tree; each act once in the search (its Secondary copies and "New action…" carry
// `search: false`: the kit's searchItems skips them); acts are alphabetical, the catch-alls last. paw-bmlb6.3: the Modifier list is every
// kind a person places, once: the last used first, then grouped by what it does.
import { FAMILIES, FAMILY_IDS, NAMED, familyOfPath, secondaryOk, kindOfTag, MOD_GROUPS, MOD_TAGS, MOD_WORDS } from './families.js';
import { cap } from './acts.js';
import { ROWS, COMBOS, SYNONYMS, pathOfAct, partWord } from './paths.js';
import { SHOT_TYPES } from './shotlist.js';
import { FX_KINDS } from '../../lib/fx.js';
import { DEFAULT_MS } from './mods.js';
import { slug } from '../help/md.js';

const named = (as) => Object.entries(NAMED).filter(([, n]) => n.as === as);
// paw-zwgg: other words the search finds an entry by (the cumming is the Orgasm modifier, each cumshot a Spurt; Finish = after it, sitting).
// Comma separated: the kit ranks an entry whose whole keyword is the query ahead of one that merely contains it
const WORDS = { ...MOD_WORDS, spurt: 'cum, cumshot, orgasm', throb: 'pulse, twitch, heartbeat', wink: 'clench, pucker, pulse', tie: 'knot in, knot', untie: 'knot out, knot' };
const words = (id) => (WORDS[id] ?? NAMED[id]?.words ? { keywords: WORDS[id] ?? NAMED[id].words } : {});
// the older camera words find the types that took them over
const CAM_WORDS = { static: 'tripod, still', moving: 'camera move, pan, tilt, zoom, roll, dolly, truck, pedestal, handheld, sway', turntable: 'arc, orbit' };
// the tip of a modifier or moment row: its effect's (FX_KINDS, the one copy); the two with no effect of their own say theirs
const TIPS = { finish: 'After the climax, still in. Changes no strokes', tie: 'A knot going in on this frame', untie: 'A knot coming out on this frame' };
const tipOf = (tag) => ({ tip: TIPS[tag] ?? FX_KINDS[kindOfTag(tag)]?.tip });
/** How many of the last used the Modifier list opens with. */
export const RECENT = 3;
/** One modifier's menu row. */
const modRow = (tag) => ({ label: NAMED[tag].label, ...tipOf(tag), ...words(tag), pick: { type: 'mod', tag } });
/** The Modifier list: recent (the last used, newest first) on top, then every group whole, so a modifier's place never changes. The rows on top
 *  are not searched (their own are). */
export function modifierItems(recent = []) {
  const top = [...new Set(recent)].filter((tag) => MOD_TAGS.includes(tag)).slice(0, RECENT);
  return [...(top.length ? [{ section: 'Last used', help: 'actions-list#the-add-menu/modifier' }, ...top.map((tag) => ({ ...modRow(tag), search: false }))] : []), ...MOD_GROUPS.flatMap(([section, l]) => [{ section, help: section === 'More' ? 'actions-list#modifiers' : `modifiers-reference#${slug(section)}` }, ...l.map(modRow)])];
}
/** The search words of a modifier (its command's aliases too). */
export const modWords = (tag) => (words(tag).keywords ?? '').split(', ').filter(Boolean);
// an act's search words, each once and comma-separated (the kit search ranks a whole-entry match next): its tagger labels
// (deep_throat -> deep throat) and the common words paths.js SYNONYMS gives it (blowjob)
const actWords = (r) => [...new Set([...r.hydra.map((h) => h.replaceAll('_', ' ')), ...Object.keys(SYNONYMS).filter((w) => SYNONYMS[w] === r.id)])].join(', ');

/** An act's label: a label a family has twice says only what tells the acts apart (the receiving part, else the giving part, else
 *  self); a catch-all on any other part says so. */
function labelOf(r, l) {
  const same = l.filter((x) => x.label === r.label);
  if (same.length < 2) return r.label + (r.rp === 'Other' ? ' (other part)' : '');
  const by = (k) => new Set(same.map((x) => x[k])).size > 1, what = by('rp') ? partWord(r.rp) : by('gp') ? partWord(r.gp) : r.self ? 'self' : '';
  return r.label + (what ? ` (${what})` : '');
}
// acts whose name differs from another's only in the brackets, or by the family: their place in the guide (F1)
const HELP = { 'Masturbation (vagina)': 'manual/masturbation-vagina', 'Tailjob (self)': 'manual/tailjob-self', 'Self penetration': 'anal/self-penetration', 'Toy (other part)': 'toy/toy-other-part', 'Tentacle (mouth)': 'toy/tentacle-mouth' };
/** The default set's named acts (ROWS / COMBOS with `on`) by family: [{id, label, keywords}], A to Z with the catch-alls on another part last. */
const ACTS = (() => {
  const by = Object.fromEntries(FAMILY_IDS.map((f) => [f, []]));
  for (const r of [...ROWS, ...COMBOS].filter((x) => x.on)) by[familyOfPath(pathOfAct(r.id))]?.push(r);
  return Object.fromEntries(Object.entries(by).map(([f, l]) => [f, l.map((r) => ({ id: r.id, label: labelOf(r, l), other: r.rp === 'Other', keywords: actWords(r) }))
    .sort((a, b) => a.other - b.other || a.label.localeCompare(b.label))]));
})();

/** One family's actions as `as` ('base' | 'second'): its named base entries (a secondary: those that play as one), its acts, the user's tags in it;
 *  a family with none is left out. The Secondary tree's rows are not searched (the Action tree's are), then one "New action…" per tree. */
const actionTree = (as, custom) => {
  const quiet = as === 'second' ? { search: false } : {};
  return [
    ...FAMILY_IDS.map((f) => ({
      label: FAMILIES[f].label,
      items: [
        ...named('base').filter(([tag, n]) => n.family === f && (as === 'base' || secondaryOk(tag))).map(([tag, n]) => ({ label: n.label, ...(n.label === FAMILIES[f].label && { help: `actions-list#${f}/${f}` }), ...words(tag), ...quiet, pick: { type: as, tag } })),
        ...ACTS[f].map((a) => ({ label: a.label, ...(HELP[a.label] && { help: `actions-list#${HELP[a.label]}` }), keywords: a.keywords, ...quiet, pick: { type: as, tag: a.id, path: pathOfAct(a.id) } })),
        ...custom.filter((c) => c.family === f).map((c) => ({ label: cap(c.label), ...quiet, pick: { type: as, tag: c.id, label: c.label, family: f } })),
      ],
    })).filter((g) => g.items.length),
    { separator: true },
    { label: 'New action…', tip: 'Name your own action and pick its family', search: false, pick: { type: 'newTag', as } },
  ];
};

/** ctx = {custom: [{id, label, family}], names: {c1, c2}, open: {label} | null, recent: the last used modifiers' tags, len: how long a
 *  range with no end given is (s), over: what a new modifier covers, in words (mod-span.js) | null, span: what everything with a length
 *  covers ('over the shot, 12 s') | null, shot: a shot is pointed at} -> MenuItem[] (kit Menu items). */
export function addEntries({ custom = [], names = {}, open = null, recent = [], len = DEFAULT_MS / 1000, over = null, span = null, shot = false } = {}) {
  const which = shot ? 'under the pointer' : 'at the playhead';
  return [
    ...(open ? [{ label: `End ${open.label} here`, tip: 'Close it at the playhead', pick: { type: 'end' } }, { separator: true }] : []),
    { label: 'Action', tip: span ? `Lies ${span}` : 'Starts here and runs until the next action', items: actionTree('base', custom) },
    { label: 'Secondary action', tip: span ? `An extra act ${span}` : `An extra act over the action, ${len} s long`, items: actionTree('second', custom) },
    { label: 'Modifier', tip: `Shapes the strokes ${span ?? over ?? `for ${len} s from here`}`, items: modifierItems(recent) },
    { label: 'Moment', tip: 'One frame at the playhead', items: named('moment').map(([tag, n]) => ({ label: n.label, ...tipOf(tag), ...words(tag), pick: { type: 'moment', tag } })) },
    { label: 'Camera', tip: `Sets the camera of the shot ${which}`, items: Object.entries(SHOT_TYPES).map(([shotType, s]) => ({ label: s.who ? `${s.label} · ${names[s.who] ?? s.who}` : s.label, icon: s.icon, tip: s.tip, ...(CAM_WORDS[shotType] && { keywords: CAM_WORDS[shotType] }), pick: { type: 'shotType', shotType } })) },
    { label: 'Cutaway', tip: `Marks the shot ${which} as a cutaway`, items: [
      { label: 'Bridged', tip: 'Motion carried from the action underneath', pick: { type: 'cutaway', mode: 'scene' } },
      { label: 'Tracked', tip: 'Turn times from this shot, depth from around it', pick: { type: 'cutaway', mode: 'timing' } },
    ] },
  ];
}
