// commands-card.js -- what the modifier card and a modifier's menu do beside its curve (mod-menu.js, FxEditor.svelte): which strokes, what a number
// follows, its place in the stack, its settings copied, pasted, reset or saved as a look. Each acts on args.id, else on the
// selected modifier; one undo step each.
import { guard } from '../../app/commands.js';
import { FX_KINDS, MOMENT_PARENTS, canOnly, withOnly, moveInOrder, isPointFx, orgasmOf, fxParams } from '../../lib/fx.js';
import { lookKind, kindLabel } from '../../lib/fx-looks.js';
import { freshParams } from '../../lib/fx-kinds.js';
import { CEILING } from '../../lib/finish.js';
import { editFx, setFxParams, HERE } from './fx-edit.js';
import { makeMod } from './mods.js';
import { commitFx } from './commands-fx.js';
import { cardTargets } from './card.js';
import { setDrive } from './strength-follow.js';
import { selectedMod, saveLook, withDefaultLook, shaped } from './looks.svelte.js';

const G = { menu: 'Edit', group: 'Timeline' };
const of = (app, a) => (a?.id ? (app.doc.fx || []).find((e) => e.id === a.id) : selectedMod(app)) ?? null;
const has = guard((app) => !!selectedMod(app), 'Select a modifier first');
const name = (e) => FX_KINDS[e.kind]?.label ?? e.kind;

/** Params that say where this one modifier is, not how it plays: never pasted, never reset (a knot's pop, a Nudge's stroke, his own pulses,
 *  the run a pulse reads). */
const OWN = { ...HERE, knotting: ['mode', 'popAt'] };
const PLAY = ['look', 'env', 'only', 'drive'];
const mine = (e) => Object.fromEntries((OWN[e.kind] || []).filter((k) => e.params?.[k] !== undefined).map((k) => [k, e.params[k]]));
const others = (e) => Object.fromEntries(Object.entries(e.params || {}).filter(([k]) => !OWN[e.kind]?.includes(k)));
/** e as `src` plays: all of it on the same kind; on another kind what every kind has, its curve over the span and which strokes. */
export function pasteOnto(e, src) {
  const same = lookKind(e) === lookKind(src), out = { ...e };
  for (const k of same ? PLAY : ['env', ...(canOnly(e) ? ['only'] : [])]) { delete out[k]; if (src[k] !== undefined) out[k] = structuredClone(src[k]); }
  if (same) out.params = { ...structuredClone(others(src)), ...mine(e) };
  return out;
}
/** e with a new one's settings (its default look), where it is. */
export function resetOf(app, e) {
  const fresh = withDefaultLook(app, makeMod(e.id, e.kind, e.t0, e.t1, { ...freshParams(e.kind, { minGapMs: CEILING.minGapMs }), ...mine(e) })), out = { ...e, params: fresh.params };
  for (const k of PLAY) { delete out[k]; if (fresh[k] !== undefined) out[k] = fresh[k]; }
  return out;
}
/** The copied modifier (this window; the document it came from may be closed). */
export const clip = { e: null };
export const canPaste = (app, id) => !!clip.e && cardTargets(app, id).some((e) => e.id !== clip.e.id || JSON.stringify(e) !== JSON.stringify(clip.e));
/** fn on every modifier the card edits. A spurt, throb or wink under its parent plays the parent's shape: that part goes there, as a look's does (looks.svelte.js applyIn). */
const onAll = (app, e, fn) => cardTargets(app, e.id).reduce((l, x) => {
  const P = isPointFx(x) ? orgasmOf(l, x) : null, next = editFx(l, x.id, fn);
  if (!P) return next;
  const p = fxParams(fn(shaped(app, x)));
  return setFxParams(next, P.id, Object.fromEntries(MOMENT_PARENTS[x.kind].keys.map((k) => [k, p[k]])));
}, app.doc.fx);
const what = (app, e) => { const T = cardTargets(app, e.id); return T.length > 1 ? `${T.length} modifiers` : name(e); };

export default [
  { id: 'timeline.fx.only', title: 'Modifier: which strokes it plays on', ...G, hidden: true, run: (app, a) => { const e = of(app, a); if (!e || !canOnly(e)) return false; commitFx(app, `${name(e)}: which strokes`, editFx(app.doc.fx, e.id, (x) => withOnly(x, a.only ?? null))); return true; } },
  { id: 'timeline.fx.drive', title: 'Modifier: what a number follows', ...G, hidden: true, run: (app, a) => { if (!a?.key || !of(app, a)) return false; setDrive(app, of(app, a).id, a.key, a.src ?? null); return true; } },
  { id: 'timeline.fx.order', title: 'Modifier: its place in the stack', ...G, hidden: true, run: (app, a) => { const e = of(app, a), next = e && moveInOrder(app.doc.fx, e.id, a.to); if (!e || next === app.doc.fx) return false; commitFx(app, `${name(e)}: order`, next); return true; } },
  { id: 'timeline.fx.copySettings', title: 'Copy the modifier\'s settings', ...G, when: has, run: (app, a) => { const e = of(app, a); if (!e) return false; clip.e = JSON.parse(JSON.stringify(shaped(app, e))); app.toast(`${kindLabel(lookKind(e))} settings copied`, 'quiet'); return true; } },
  { id: 'timeline.fx.pasteSettings', title: 'Paste settings onto the selected modifiers', ...G, when: guard((app) => !!selectedMod(app) && !!clip.e, (app) => (selectedMod(app) ? 'Copy the settings of a modifier first' : 'Select a modifier first')),
    run: (app, a) => { const e = of(app, a); if (!e || !clip.e) return false; commitFx(app, `Paste settings: ${what(app, e)}`, onAll(app, e, (x) => pasteOnto(x, clip.e))); return true; } },
  { id: 'timeline.fx.reset', title: 'Reset the modifier\'s settings', ...G, when: has, run: (app, a) => { const e = of(app, a); if (!e) return false; commitFx(app, `Reset: ${what(app, e)}`, onAll(app, e, (x) => resetOf(app, x))); return true; } },
  { id: 'timeline.fx.saveLook', title: 'Save the modifier\'s settings as a look', ...G, hidden: true, run: (app, a) => { const e = of(app, a); if (!e) return false; saveLook(app, e); return true; } },
];
