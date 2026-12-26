// help.svelte.js -- the help's state for the whole window: where the pointer is, the card (one at a time, HelpCard.svelte), "What is
// this?" (Pick.svelte), and the page the guide shows (GuidePanel.svelte, in its dock or over a dialog and the Projects page).
import { mount, unmount } from 'svelte';
import { loadGuide, guideNow } from './guide.js';
import { resolve } from './resolve.js';
import { shown } from '../../lib/shown.svelte.js';
import { hideTip } from '../../ui/kit/tooltip.js';
import { isTextField } from '../../app/commands.js';
import { tl } from '../timeline/state.svelte.js';
import HelpCard from './HelpCard.svelte';
import Pick from './Pick.svelte';

// ---- what was used last: the pointer on something, or the keyboard with the focus on a control ----
let px = NaN, py = NaN, moved = -1e9, keyed = -1e9, clicked = false, wired = false;   // clicked: the focus came from a press
const REST_MS = 1500;   // the pointer has to rest this long before the focused control is meant
export function wire() {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  const at = (e) => { if (e.clientX !== px || e.clientY !== py || e.type !== 'pointermove') moved = performance.now(); px = e.clientX; py = e.clientY; };
  for (const t of ['pointermove', 'pointerdown', 'pointerover']) document.addEventListener(t, at, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => { if (!/^(F\d+|Shift|Control|Alt|Meta)$/.test(e.key)) keyed = performance.now(); }, true);
  document.addEventListener('focusin', () => (clicked = moved > keyed), true);
}
/** What F1 means now: { el, x, y, focus }. A button that has the focus only because it was clicked is not meant. */
function target() {
  const a = document.activeElement, held = a && a !== document.body && a !== document.documentElement;
  if (held && (!clicked || isTextField(a) || a.hasAttribute('aria-activedescendant')) && keyed > moved && performance.now() - moved > REST_MS) {
    const el = document.getElementById(a.getAttribute('aria-activedescendant') || '') || a, r = el.getBoundingClientRect();
    if (r.width && !a.matches('canvas, [data-tl-lane]')) return { el, x: r.left + r.width / 2, y: r.top + r.height / 2, focus: true };
  }
  const el = Number.isNaN(px) ? null : document.elementFromPoint(px, py);
  return { el: el || document.body, x: px, y: py, focus: false };
}

// ---- the card ----
let card = null;   // { r, close }
export function closeCard() { card?.close(); }
/** F1: the card for what is under the pointer; on the same thing or the card itself again, the guide at that place. */
export async function helpHere(app) {
  const t = target();
  if (card && (t.el.closest?.('[data-help-card]') || same(card.r, resolve(app, await now(), t.el, t.x, t.y)))) return card.more();
  const g = guideNow() || await now();
  showCard(app, resolve(app, g, t.el, t.x, t.y), t);
}
const now = () => Promise.resolve(guideNow() || loadGuide());
const same = (a, b) => a.topic === b.topic && a.title === b.title && a.el === b.el;

/** The card for r (resolve.js) beside its element; x, y: the point asked about. In the topmost open dialog when there is one: the page
 *  outside a modal dialog is inert. */
export function showCard(app, r, { x = NaN, y = NaN, focus = false } = {}) {
  card?.close();
  hideTip(); tl.hover = null;   // the card says it
  const opener = document.activeElement;   // the focus goes back to it when it was in the card
  const target = r.el.closest('dialog:modal') || [...document.querySelectorAll('dialog:modal')].at(-1) || document.body;
  const props = { app, r, guide: guideNow(), x, y, focus, onclose: () => close(), onmore: (ref) => { const to = ref || r.topic?.id; close(); if (to) openGuide(app, to); } };
  let c = mount(HelpCard, { target, props });
  const close = () => { if (!c) return; const m = c, inside = document.activeElement?.closest('[data-help-card]'); c = null; if (card?.r === r) card = null; unmount(m); if (inside && opener?.isConnected) opener.focus({ preventScroll: true }); };
  card = { r, close, more: () => props.onmore() };
  app.usage?.note?.('help:card', { topic: r.topic?.id ?? '', how: r.how, place: r.place });
}

// ---- What is this? ----
let picking = null;
export function pickHelp(app) {
  picking?.();
  closeCard();
  const ready = now();
  const p = mount(Pick, { target: document.body, props: { onpick: async (el, x, y) => { stop(); const g = await ready; if (el) showCard(app, resolve(app, g, el, x, y), { x, y }); } } });
  const stop = picking = () => { if (picking !== stop) return; picking = null; unmount(p); };
}

// ---- the guide ----
/** at: the place it shows ('tracking#direction'); back, fwd: where it was, [ref, how far down]; sheet: over the page instead of in its dock */
export const guide = $state({ at: '', back: [], fwd: [], sheet: false, n: 0 });
const PAGE = 'help.page';
/** y: how far down the page is read (GuidePanel's scroll), kept over Back, a search and another workspace tab; null: go to guide.at */
export const read = { y: null };

/** Show `ref` ('painting#name-a-part') in the guide: its panel, or a sheet over a dialog or the Projects page. Without one, the page
 *  read last. */
export function openGuide(app = shown.app, ref = '') {
  goTo(app, ref || guide.at || lastPage(app));
  app.usage?.note?.('help:guide', { at: guide.at });
  if (app.tabs?.home || document.querySelector('dialog:modal')) { guide.sheet = true; return; }
  if (app.settings.get('help.guide') !== true) app.settings.set('help.guide', true);
  if (!app.layout?.shows?.('guide')) app.showPanel('guide');
}
/** The guide's panel leaves its dock. */
export function closeGuide(app) { guide.sheet = false; app.settings.set('help.guide', false); }
export function goTo(app, ref) {
  if (ref === guide.at) { read.y = null; guide.n++; return; }   // the same place again: back to it
  if (guide.at) guide.back = [...guide.back, [guide.at, read.y]].slice(-50);
  guide.fwd = [];
  set(app, ref);
}
export function step(app, dir) {
  const [from, to] = dir < 0 ? ['back', 'fwd'] : ['fwd', 'back'];
  if (!guide[from].length) return;
  const [ref, y] = guide[from].at(-1);
  guide[to] = [...guide[to], [guide.at, read.y]];
  guide[from] = guide[from].slice(0, -1);
  set(app, ref, y);
}
function set(app, ref, y = null) { read.y = y; guide.at = ref; guide.n++; app.settings.set(PAGE, ref.split('#')[0]); }
/** 'start' and 'keys' are what help.page held while the help was an overlay of two pages */
export function lastPage(app) { const p = app.settings.get(PAGE); return { start: 'quick-start', keys: 'keys' }[p] ?? (p || 'quick-start'); }
