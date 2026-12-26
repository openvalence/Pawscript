// roster.svelte.js -- a roster (owner ruling 2026-11-21): the entities the owner added with a plus control, every entity's character card
// (cards.js) and the card swaps made. It lives on a document as `roster` {v: 1, added?, cards?, swaps?} (undoable: every change is one
// step of that document's history): the project's (app.doc, saved as the .pawproj `roster` block, docs/formats/pawproj.md) or a labeled
// picture's (the labeling document, saved with its label). It changes only by the owner's hand, never by a detector.
import { SvelteMap } from 'svelte/reactivity';
import { rooted } from '../../lib/rooted.svelte.js';
import { isWho } from './groups.js';
import { counterpart, swapCards, withSwap, withFamily, cardWords } from './cards.js';
import { actIds, toggleActId } from '../timeline/acts.js';

/** A roster value read from a file: unknown ids dropped. -> {v, added, cards, swaps} | null. */
export function normRoster(v) {
  if (!v || typeof v !== 'object') return null;
  const added = (v.added || []).filter(isWho), cards = v.cards && typeof v.cards === 'object' ? Object.fromEntries(Object.entries(v.cards).filter(([w, c]) => isWho(w) && c && typeof c === 'object').map(([w, c]) => [w, withFamily(c)])) : {};
  const swaps = (v.swaps || []).filter((s) => isWho(s?.a) && isWho(s?.b) && ['cards', 'genitals', 'colors'].includes(s.level));
  // a picture's act {tags, secondary?} (a region's names, timeline/acts.js ids); the first version stored `acts`: the what ids, now its tags
  const tags = actIds([...(v.act?.tags || []), ...(v.acts || [])]), sec = actIds(v.act?.secondary), act = tags.length || sec.length ? { ...(tags.length ? { tags } : {}), ...(sec.length ? { secondary: sec } : {}) } : null;
  const solo = v.solo === true;   // paw-vwmo: a Solo scene (one character and a toy / tentacle: the Actor and the Toy)
  return added.length || Object.keys(cards).length || swaps.length || act || solo ? { v: 1, ...(solo ? { solo } : {}), ...(added.length ? { added } : {}), ...(Object.keys(cards).length ? { cards } : {}), ...(swaps.length ? { swaps } : {}), ...(act ? { act } : {}) } : null;
}

export class Roster {
  /** who -> true | false: his card unfolded or folded by hand, or unfolded since it was empty. Not saved: a project opens with the cards that hold anything folded. */
  unfolded = new SvelteMap();
  /** host: {doc (with a `roster` field), transact?(label, fn)}; block: register the project's `roster` block on host. */
  constructor(host, { block = true } = {}) {
    this.host = host;
    if (block) host.registerBlock?.('roster', { save: () => normRoster(host.doc?.roster), load: (_a, v) => { this.unfolded.clear(); if (host.doc) host.doc.roster = normRoster(v); } });
  }
  get data() { return this.host.doc?.roster || {}; }
  get added() { return this.data.added || []; }
  get cards() { return this.data.cards || {}; }
  get swaps() { return this.data.swaps || []; }
  get act() { return this.data.act || {}; }
  /** paw-vwmo (owner 2026-12-05): a Solo scene: the roles are the Actor and the Toy / Tentacle; keys 1 Actor, 2 Toy or Tentacle. */
  get solo() { return this.data.solo === true; }
  setSolo(on) { if (!!on !== this.solo) this.#put(on ? 'Solo' : 'Duo', { solo: !!on }); }
  /** Apply an act chip (where or what), or un-apply it when it is applied; secondary: the second action's tags. */
  toggleAct(id, secondary = false) {
    const k = secondary ? 'secondary' : 'tags';
    this.#put('Act', { act: { ...this.act, [k]: toggleActId(this.act[k], id) } });
  }
  #put(label, patch) {
    const write = () => { this.host.doc.roster = normRoster({ ...this.data, ...patch }); };
    if (this.host.transact) this.host.transact(label, write); else write();
  }
  add(w) { if (isWho(w) && !this.added.includes(w)) this.#put('Character added', { added: [...this.added, w] }); }
  card(w) { return this.cards[w] || {}; }
  /** Is its card open: as he left it, else while it says nothing yet. */
  isOpen(w) { return this.unfolded.get(w) ?? cardWords(this.card(w)).empty; }
  setCard(w, card, label = 'Card') { this.unfolded.set(w, this.isOpen(w)); this.#put(label, { cards: { ...this.cards, [w]: card } }); }
  /** Several cards in one step. */
  setCards(cards, label = 'Cards') { for (const w of Object.keys(cards)) this.unfolded.set(w, this.isOpen(w)); this.#put(label, { cards: { ...this.cards, ...cards } }); }
  /** Swap a level ('cards' | 'genitals' | 'colors') between w and its counterpart: one undo step; the guesses follow (swaps). */
  swap(w, level) {
    const o = counterpart(w);
    if (!o) return false;
    const [x, y] = swapCards(this.card(w), this.card(o), level);
    this.#put({ cards: 'Swap cards', genitals: 'Swap genitals', colors: 'Swap colors' }[level], { cards: { ...this.cards, [w]: x, [o]: y }, swaps: withSwap(this.swaps, w, o, level) });
    return true;
  }
}

const stores = new WeakMap();
export function rosterFor(app) {
  let s = stores.get(app);
  if (!s) { s = rooted(() => new Roster(app), app); stores.set(app, s); }
  return s;
}
