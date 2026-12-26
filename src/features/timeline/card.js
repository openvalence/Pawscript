// card.js -- what the modifier card (FxEditor.svelte) reads and says, without the drawing: which modifiers it edits, the one amount of every
// kind, its folded rows in words, the strokes under a modifier. Pure but for the selection (tl).
import { FX_KINDS, fxParams, amountOf, withAmount, envOf, envDots, drawEnv, canOnly, canOnlyDir, onlyOf, withOnly, chosenIn, drivable, driveOf, orderOf, applyFx, liveFx, isPointFx } from '../../lib/fx.js';
import { strokesUnder } from '../../lib/fx-keys.js';
import { lookKind, kindLabel } from '../../lib/fx-looks.js';
import { fxCtxOf } from '../../lib/finish.js';
import { scriptOf } from '../../lib/script-of.js';
import { ownedBy } from './owned-fx.js';
import { idleNote } from './looks.svelte.js';
import { tl } from './state.svelte.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** THE AMOUNT of each kind, the slider that is in the same place on every card. A kind over a span has its curve's highest level (lib/fx.js amountOf:
 *  envPeak, or the drawn curve's top): 0 the strokes as they are, 100 % the modifier in full; `what` is what goes with it. A moment has no
 *  curve: its own size. Nothing here (Nudge, a hand edit, a Join): no slider. */
export const AMOUNT = {
  orgasm: { what: 'How far the strokes go into the band' }, knotting: { what: 'How much of the knot cycle plays' }, insertion: { what: 'How much of the push plays' }, pullout: { what: 'How much of the pull plays' },
  bumping: { what: 'How much of each bump plays' }, flick: { what: 'How much of each flick plays' }, slap: { what: 'How much of each rebound plays' }, wriggle: { what: 'How much of each slip plays' },
  shudder: { what: 'How much of each shake plays' }, grind: { what: 'How much of the grinding plays' }, tremolo: { what: 'How much of the shake plays' },
  throbbing: { what: 'How much of each pulse plays' }, winking: { what: 'How much of each clench plays' }, shape: { what: 'How far the strokes take the new shape' },
  match: { what: 'How far the strokes take the shape' }, smooth: { what: 'How much of the smoothing plays' }, speedLimit: { what: 'How much of the slowdown plays' }, amplitude: { what: 'How much of the new size plays' }, offset: { what: 'How much of the shift plays' },
  extremes: { what: 'How much of the push plays' }, double: { what: 'How deep the added strokes go' }, halve: { what: 'How far the strokes merge' }, timeShift: { what: 'How much of the move in time plays' },
  humanize: { what: 'How much of the looseness plays' }, midpoints: { what: 'How round the motion gets' }, turnsOnly: { what: 'How straight the motion gets' },
  spurt: { key: 'vel', what: 'How hard this spurt kicks, of its shape', max: 2 }, throb: { key: 'amount', what: 'How far the pulse goes' }, wink: { key: 'amount', what: 'How far the clench goes' },
};
/** The amount of modifier e: {value, min, max, step, dflt, unit, scale, tip, set(e, v) -> e'} | null (none). */
export function amountSpec(e) {
  const A = AMOUNT[e?.kind];
  if (!A) return null;
  if (!A.key) { const value = amountOf(e); return value == null ? null : { value, min: 0, max: 1, step: 0.01, dflt: 1, unit: '%', scale: 100, tip: A.what, set: withAmount }; }
  const s = FX_KINDS[e.kind].schema.find((q) => q.key === A.key), pct = A.key === 'vel';
  return { value: fxParams(e)[A.key], min: s.min, max: A.max ?? s.max, step: s.step, dflt: s.default, unit: pct ? '%' : '', scale: pct ? 100 : 1, tip: A.what, set: (x, v) => ({ ...x, params: { ...x.params, [A.key]: v } }) };
}

/** The modifiers the card for id edits: every selected one when id is among several (effects, or marks through what they own), else it alone. */
export function cardTargets(app, id) {
  const fx = app.doc.fx || [], me = fx.find((e) => e.id === id);
  if (!me) return [];
  const ids = [...(tl.markSel?.length > 1 ? tl.markSel : []).map((m) => ownedBy(fx, m)?.id), ...(tl.fxSel?.length > 1 ? tl.fxSel : [])];
  const L = ids.includes(id) ? fx.filter((e) => ids.includes(e.id)) : [];
  return L.length > 1 ? L : [me];
}
/** 'Wriggle' | '3 Wriggles' | '4 modifiers'. */
export const targetsText = (T) => (T.length === 1 ? kindLabel(lookKind(T[0])) : T.every((e) => lookKind(e) === lookKind(T[0])) ? `${T.length} × ${kindLabel(lookKind(T[0]))}` : `${T.length} modifiers`);

// ---- over the span ----
/** The starting shapes at amount a: the dots each one draws (flat: none, the amount alone). */
export const SHAPES = { flat: () => null, build: (a) => [[0, 0], [0.4, a / 2], [0.8, a], [1, a]], fade: (a) => [[0, a], [0.2, a], [0.6, a / 2], [1, 0]], swell: (a) => [[0, 0], [0.25, a / 2], [0.5, a], [0.75, a / 2], [1, 0]] };
/** e on starting shape `name`, its amount kept. */
export const withShape = (e, name) => withAmount(drawEnv(e, SHAPES[name](1)), amountOf(e) ?? 1);
/** Which starting shape e's curve is (an older envelope's too), null: his own. */
export function shapeOf(e) {
  const f = envOf(e), a = amountOf(e);
  if (!a) return 'flat';
  return Object.keys(SHAPES).find((k) => { const g = envOf(withAmount(drawEnv(e, SHAPES[k](1)), a)); return [...Array(21).keys()].every((i) => Math.abs(f(i / 20) - g(i / 20)) < 0.12 * a); }) ?? null;
}
export const dotsOver = (e) => envDots(e) ?? [[0, 1], [1, 1]];

// ---- the rows in words ----
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
/** Which strokes: 'all' | 'every 2nd, on the way out' | 'the big ones, 30 % of them at random'. */
export function onlyWords(e) {
  const o = onlyOf(e);
  if (!o) return 'all';
  const dir = o.dir === 'in' ? 'on the way in' : o.dir === 'out' ? 'on the way out' : '', size = o.size ? `${o.size} ones` : '', nth = o.every ? `every ${ordinal(o.every)}` : '';
  return [nth, size, o.chance != null ? `${Math.round(o.chance * 100)} % at random` : '', dir].filter(Boolean).join(', ');
}
/** Driven by: 'Rate: stroke speed · Slip size: thrust'; word(src) names a source. */
export const driveWords = (e, word) => { const D = driveOf(e); return drivable(e.kind).filter((d) => D[d.key]).map((d) => `${d.label}: ${word(D[d.key].src).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`).join(' · '); };
/** Stack: '1 Amplitude  2 Wriggle' | 'nothing else here'. */
export const stackWords = (S) => (S.length < 2 ? 'nothing else here' : S.map((e, i) => `${i + 1} ${kindLabel(lookKind(e))}`).join('  '));
/** What a driver's from..to does to the set value: 'Scales the set 7 /s: 1.75 /s to 12.25 /s' (what it scales is the distance from the value that does
 *  nothing, lib/fx.js drivable zero; held to what the number may be). */
export const scaleWords = (d, R, value, fmt) => { const at = (m) => fmt(clamp(d.zero + (value - d.zero) * m, d.min, d.max)); return `Scales the set ${fmt(value)}: ${at(R.lo)} to ${at(R.hi)}`; };

/** Why modifier e changes nothing on these strokes, '' when it does (looks.svelte.js idleNote, with the setting to blame where one is). */
export function idleWhy(app, e) {
  const n = idleNote(app, e), p = fxParams(e);
  if (!n) return '';
  if (amountOf(e) === 0) return 'Its amount is 0 %';
  if (onlyOf(e)) {
    const cur = under(app, e);
    if (cur.length > 1 && !chosenIn(e, cur).length) return 'None of the strokes here are picked';
    if (!idleNote(app, withOnly(e, null))) return 'Changes nothing on the strokes picked';
  }
  return e.kind === 'speedLimit' ? `No stroke here is faster than ${Math.round(p.maxSpeed)} /s` : e.kind === 'nudge' && !p.dms && !p.dpos ? 'Drag its dot to move the turn'
    : e.kind === 'amplitude' && p.factor === 1 ? 'Size ×1.00 is the strokes as they are' : e.kind === 'offset' && !p.amount ? 'Shifted by 0' : e.kind === 'shape' && p.lo == null && p.hi == null ? 'All of it is as tracked' : n;
}

// ---- the strokes under it ----
/** The stroke modifier e works on: the script with the modifiers that play before it, near its span. */
export function under(app, e) {
  const base = scriptOf(app, 'stroke');
  if (!e || base.length < 2) return base;
  const pad = 5000, near = base.filter((q) => q.at >= e.t0 - pad && q.at <= e.t1 + pad), S = orderOf(app.doc.fx, e.id), before = liveFx(S.slice(0, S.findIndex((x) => x.id === e.id)));
  return near.length > 1 && before.length ? applyFx(near, before, fxCtxOf(app.finishEnv?.() ?? {})) : near;
}
/** e's strokes as a strip draws them: [{k (which one counts from), t0, at, t1}] inside its span, at most `max`. */
export const strokesOf = (e, cur, max = 32) => (cur?.length > 1 ? strokesUnder(cur, e.t0, e.t1).strokes.filter((s) => s.k >= 0 && s.at < e.t1).slice(0, max) : []);

export { canOnly, canOnlyDir, isPointFx, clamp };
