// fx-looks.js -- looks (docs/superpowers/specs/2026-12-23-modifier-system-design.md): named starting points for every kind of modifier a
// person places. A look is plain data, {id, kind, name, tip?, params?, only?, drive?, env?, group?, words?}: the built-in ones are
// fx-looks-table.js, his own live in the setting `fx.looks` (all projects; readLooks checks them), `fx.defaultLook` {[kind]: id} says which
// one a new modifier of a kind starts from. Pure; what writes them into the document is features/timeline/looks.svelte.js.
//   kinds     FX_KINDS' (lib/fx.js), with a Tie and an Untie apart: both are stored as knotting with a mode (lookKind).
//   applying  the look's kind is described in full: a setting the look does not name goes back to what a new one has (freshParams, the
//             schema), so nothing of the look before it stays. Which strokes, Driven by and the strength over the span are replaced
//             by a look that says them; one that says nothing takes away only what the look before it brought, so what he set himself
//             stays. Never touched: the span, a mask's answer, his pulse edits, where its timing comes from, and the KEEP params.
//   previews  previewOf(look): the look's real math (applyFx) on a sample that suits its kind; the tiles are drawn from it.
import { applyFx, fxParams, fxSchema, FX_KINDS, ENV, isPushFx, onlyOf } from './fx.js';
import TABLE from './fx-looks-table.js';
import { GROUPS, LOOK_KINDS, fxKindOf } from './fx-groups.js';
import { freshParams } from './fx-kinds.js';
import { followSource, followRange } from './fx-follow.js';
import { CEILING } from './finish.js';
import { clamp } from './gen/util.js';

export { GROUPS, LOOK_KINDS, fxKindOf };
/** The look kind of a modifier: its kind, a Tie 'tie', an Untie 'untie'. */
export const lookKind = (e) => (e?.kind !== 'knotting' ? e?.kind : e.params?.mode === 'single' ? 'tie' : e.params?.mode === 'unknot' ? 'untie' : 'knotting');
export const kindLabel = (kind) => LOOK_KINDS[kind]?.label ?? FX_KINDS[kind]?.label ?? kind;
export const kindColor = (kind) => FX_KINDS[fxKindOf(kind)]?.color ?? '#A78BFA';
export const kindTip = (kind) => ({ tie: 'A knot going in on this frame', untie: 'A knot coming out on this frame' })[kind] ?? FX_KINDS[kind]?.tip ?? '';

/** The built-in looks (fx-looks-table.js); the FIRST of a kind is its default, what a new one plays. */
export const LOOKS = Object.freeze(TABLE.filter((l) => Object.hasOwn(LOOK_KINDS, l.kind)).map(({ measured: _, ...l }) => Object.freeze({ ...l, params: Object.freeze(l.params) })));   // eslint-disable-line no-unused-vars

/** The look with this id: his own (own) first, else a built-in; null when it is gone. */
export const findLook = (id, own = []) => (id ? own.find((l) => l.id === id) ?? LOOKS.find((l) => l.id === id) ?? null : null);
/** The looks of a kind, his own first. */
export const looksFor = (kind, own = []) => [...own, ...LOOKS].filter((l) => l.kind === kind);
export const isOwn = (look) => !!look && !LOOKS.includes(look);
/** What a new modifier of a kind starts from: his pick (`fx.defaultLook`) when it is still there, else the kind's first. A Reshape
 *  he picked none for is fitted to its strokes: no look. */
export const firstLook = (kind) => (kind === 'shape' ? null : LOOKS.find((l) => l.kind === kind) ?? null);
export const defaultLook = (kind, defaults = {}, own = []) => { const l = findLook(defaults?.[kind], own); return l?.kind === kind ? l : firstLook(kind); };
export const groupOf = (look) => look.group ?? LOOK_KINDS[look.kind]?.group;

// ---- applying one, and whether it is still that one ----
const ENV_KEYS = new Set(ENV.map((s) => s.key)), FOLLOW_KEYS = ['strengthFrom', 'strengthLo', 'strengthHi'];
/** Params of a kind that are no part of its look unless the look names them: where a nudge or a knot's pop sits, a knot's mode, which
 *  pulses play (SAM's or the even beat). */
const KEEP = { nudge: ['at'], knotting: ['mode'], tie: ['mode', 'popAt'], untie: ['mode', 'popAt'], throbbing: ['beat'], winking: ['beat'] };
const shapeKeys = (kind) => [...fxSchema(fxKindOf(kind)).map((s) => s.key).filter((k) => !ENV_KEYS.has(k) && !KEEP[kind]?.includes(k)), ...(isPushFx({ kind }) ? ['path'] : [])];
const hasEnvKeys = (p) => Object.keys(p || {}).some((k) => ENV_KEYS.has(k));
/** Which of {only, drive, env} a look says something about. */
const says = (l) => ({ only: !!l?.only, drive: !!l?.drive, env: !!l?.env || hasEnvKeys(l?.params) });
const sorted = (v) => (Array.isArray(v) || !v || typeof v !== 'object' ? v : Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])));
const same = (a, b) => JSON.stringify(sorted(a) ?? null) === JSON.stringify(sorted(b) ?? null);
/** A modifier's Driven by: its `drive`, with an older strengthFrom as the kind's own strength key. */
export function driveOf(e) {
  const key = FX_KINDS[e.kind]?.strength?.key, p = e.params || {};
  if (!key || !followSource(p) || e.drive?.[key]) return e.drive ?? null;
  return { ...e.drive, [key]: { src: p.strengthFrom, ...followRange(p) } };
}
/** The strength params that play: with a drawn curve, `follow` alone (lib/fx.js drawEnv keeps it). */
const envKeysOf = (e) => (e.env ? ['follow'] : [...ENV_KEYS]);
const envOf = (e) => { const p = fxParams(e); return [e.env ?? null, ...envKeysOf(e).map((k) => p[k])]; };

/** Modifier e with a look on it (see the head). ctx {minGapMs}: the ceiling's (freshParams); own: his looks. -> a new modifier; e itself
 *  when the look is another kind's. */
export function applyLook(e, look, { minGapMs = CEILING.minGapMs, own = [] } = {}) {
  const kind = lookKind(e);
  if (!look || look.kind !== kind) return e;
  const old = findLook(e.look, own), was = old?.kind === kind ? old : null, now = says(look), had = says(was), shape = new Set(shapeKeys(kind));
  // a part goes when the new look says its own, or when it is still what the look before brought
  const gone = { only: now.only || (had.only && same(onlyOf(e), onlyOf({ kind: e.kind, only: was.only }))), drive: now.drive || (had.drive && same(driveOf(e), was.drive)),
    env: now.env || (had.env && same(envOf(e), envOf({ kind: e.kind, params: was.params, env: was.env }))) };
  const { only, drive, env, look: _, ...rest } = e, params = {};   // eslint-disable-line no-unused-vars
  for (const [k, v] of Object.entries(e.params || {})) if (!shape.has(k) && !(gone.env && ENV_KEYS.has(k)) && !(gone.drive && FOLLOW_KEYS.includes(k))) params[k] = v;
  Object.assign(params, Object.fromEntries(Object.entries(freshParams(e.kind, { minGapMs })).filter(([k]) => shape.has(k))), look.params);
  const part = (k, v) => { const x = look[k] ?? (gone[k] ? null : v); return x ? { [k]: structuredClone(x) } : {}; };
  return { ...rest, params: structuredClone(params), look: look.id, ...part('only', only), ...part('drive', drive), ...part('env', env) };
}
/** Does modifier e play exactly this look? (Its place, a mask's answer and the KEEP params the look does not name do not count.) */
export function isLook(e, look, ctx = {}) {
  if (!look || look.kind !== lookKind(e)) return false;
  const want = applyLook({ kind: e.kind, params: Object.fromEntries((KEEP[look.kind] || []).filter((k) => e.params?.[k] !== undefined).map((k) => [k, e.params[k]])) }, look, ctx);
  const a = fxParams(e), b = fxParams(want);
  return [...shapeKeys(look.kind), ...(KEEP[look.kind] || [])].every((k) => same(a[k], b[k])) && same(onlyOf(e), onlyOf(want)) && same(driveOf(e), driveOf(want)) && same(envOf(e), envOf(want));
}
/** What the card and the panel say of modifier e: {look (null: no look of its kind), changed}. One with no look stored (made before
 *  looks, or by a key) is the look it equals. */
export function lookState(e, own = [], ctx = {}) {
  const stored = findLook(e.look, own);
  if (stored?.kind === lookKind(e)) return { look: stored, changed: !isLook(e, stored, ctx) };
  return { look: looksFor(lookKind(e), own).find((l) => isLook(e, l, ctx)) ?? null, changed: false };
}
/** Modifier e's settings as a look: every setting that is not what a new one has. A Pulses choice is part of it (he tuned it with that). */
export function lookFrom(e, { id, name }) {
  const kind = lookKind(e), p = fxParams(e), fresh = freshParams(e.kind, { minGapMs: CEILING.minGapMs }), S = new Map(fxSchema(e.kind).map((s) => [s.key, s.default])), params = {};
  for (const k of [...shapeKeys(kind), ...envKeysOf(e), ...(KEEP[kind]?.includes('beat') ? ['beat'] : [])]) if (p[k] !== undefined && (k === 'beat' || !same(p[k], fresh[k] ?? S.get(k)))) params[k] = p[k];
  return cleanLook({ id, kind, name, params, only: e.only, drive: driveOf(e), env: e.env });
}

// ---- his own looks as data from a file or the settings: untrusted ----
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), num = (v) => typeof v === 'number' && Number.isFinite(v);
const curve = (v, max, y) => (Array.isArray(v) && v.length >= 2 && v.length <= max && v.every((q, i) => Array.isArray(q) && num(q[0]) && q[0] >= 0 && q[0] <= 1 && (!i || q[0] > v[i - 1][0]) && y(q[1])) ? v.map((q) => [q[0], q[1]]) : null);
export const NAME_MAX = 40;
export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
/** One look from plain data, held to its kind's schema (unknown keys dropped, numbers clamped); null when it is not one. */
export function cleanLook(x) {
  const { id, kind } = obj(x), name = cleanName(obj(x).name);
  if (typeof id !== 'string' || !/^[\w/-]{1,64}$/.test(id) || !Object.hasOwn(LOOK_KINDS, kind) || !name) return null;
  const S = fxSchema(fxKindOf(kind)), params = {}, out = { id, kind, name };
  for (const s of S) {
    const v = obj(x.params)[s.key];
    if (v === undefined || (KEEP[kind]?.includes(s.key) && s.key !== 'beat')) continue;
    if (v === null ? s.optional : s.type === 'choice' ? s.choices.includes(v) : num(v)) params[s.key] = v === null || s.type === 'choice' ? v : clamp(s.type === 'int' ? Math.round(v) : v, s.min ?? -Infinity, s.max ?? Infinity);
  }
  const path = isPushFx({ kind }) ? curve(obj(x.params).path, 8, (v) => v === null || (num(v) && v >= 0 && v <= 100)) : null;
  if (path) params.path = path;
  if (Object.keys(params).length) out.params = params;
  const o = obj(x.only), only = {};
  if (o.dir === 'in' || o.dir === 'out') only.dir = o.dir;
  if (Number.isInteger(o.every) && o.every >= 2 && o.every <= 16) { only.every = o.every; if (Number.isInteger(o.first) && o.first >= 0 && o.first < o.every) only.first = o.first; }
  if (o.size === 'big' || o.size === 'small') only.size = o.size;
  if (num(o.chance) && o.chance >= 0 && o.chance <= 1) { only.chance = o.chance; if (Number.isInteger(o.seed)) only.seed = o.seed; }
  if (Object.keys(only).length) out.only = only;
  const drive = {};
  for (const s of S) {
    const d = obj(x.drive)[s.key];
    // never a run's own part ('sam:<run>:...'): a run lives in one project
    if ((s.type === 'number' || s.type === 'int') && !ENV_KEYS.has(s.key) && /^(thrust|size|speed|progress|random|(part|mask):[a-z0-9_]+)$/.test(obj(d).src) && num(d.lo) && num(d.hi)) drive[s.key] = { src: d.src, lo: clamp(d.lo, 0, 3), hi: clamp(d.hi, 0, 3), ...(d.src === 'random' && Number.isInteger(d.seed) && { seed: d.seed }) };
  }
  if (Object.keys(drive).length) out.drive = drive;
  const env = curve(x.env, 12, (v) => num(v) && v >= 0 && v <= 1);
  if (env) out.env = env;
  return out;
}
/** The setting `fx.looks` (or a file's list) read: valid looks only, each id once, never a built-in's id. */
export function readLooks(list) {
  const seen = new Set(LOOKS.map((l) => l.id));
  return (Array.isArray(list) ? list : []).map(cleanLook).filter((l) => l && !seen.has(l.id) && seen.add(l.id));
}
/** His looks as a file, and one read back: {looks, bad (entries that are none)}; throws when it is no looks file. */
export const looksText = (looks) => JSON.stringify({ pawscriptLooks: 1, looks }, null, 2) + '\n';
export function parseLooks(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('the file is not JSON'); }
  if (!d?.pawscriptLooks || !Array.isArray(d.looks)) throw new Error('the file has no looks');
  const looks = readLooks(d.looks);
  return { looks, bad: d.looks.length - looks.length };
}

// ---- search ----
/** Looks that hold every word of q (name, kind, other words, group, what it does), best first: the name, then the kind and its words, then
 *  the rest. The given order within one rank. */
export function searchLooks(looks, q) {
  const W = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const rank = (l) => {
    const name = l.name.toLowerCase(), kind = `${kindLabel(l.kind)}, ${LOOK_KINDS[l.kind].words}, ${l.words ?? ''}`.toLowerCase(), rest = `${GROUPS.find((g) => g.id === groupOf(l))?.label}, ${l.tip ?? ''}, ${kindTip(l.kind)}`.toLowerCase();
    let r = 0;
    for (const w of W) { const at = name.startsWith(w) ? 0 : ` ${name}`.includes(` ${w}`) ? 1 : ` ${kind}`.includes(` ${w}`) ? 2 : name.includes(w) || kind.includes(w) ? 3 : rest.includes(w) ? 4 : -1; if (at < 0) return -1; r += at; }
    return r;
  };
  return looks.map((l) => [l, rank(l)]).filter(([, r]) => r >= 0).sort((a, b) => a[1] - b[1]).map(([l]) => l);
}

// ---- previews ----
/** Strokes from t0: half-strokes of `half` ms between lo and hi, a little uneven (the pattern repeats: the same every time). */
function strokes(t0, t1, half, lo, hi, uneven = 1, up = false) {
  const out = [];
  for (let t = t0, k = up ? 1 : 0; t <= t1; t += Math.round(half * (1 + uneven * [0, 0.1, -0.08, 0.05, -0.1, 0.07][k % 6])), k++) out.push({ at: t, pos: Math.round(k % 2 ? hi - uneven * [0, 0, 0, 12, 0, 5][k % 6] : lo + uneven * [0, 0, 4, 0, 9, 0][k % 6]) });
  return out;
}
const level = (t0, t1, pos) => { const out = []; for (let t = t0, k = 0; t <= t1; t += 400, k++) out.push({ at: t, pos: pos + (k % 2) * 2 }); return out; };
const S = (base, span, view, more = {}) => ({ base, span, view, y: [0, 100], ...more });
const TEXTURE = S(strokes(0, 8000, 640, 8, 92, 0.5), [0, 8000], [1150, 3250]), PLAIN = S(strokes(0, 7000, 330, 10, 90), [1000, 5000], [700, 5300]);
const STILL = S(strokes(0, 8000, 700, 26, 34, 0), [0, 8000], [1000, 4600], { y: [2, 50] }), ONE = { ...STILL, span: [2000, 2000], view: [1300, 3700], marks: [2000] };
const wobble = PLAIN.base.flatMap((p, i, l) => (l[i + 1] ? [p, { at: p.at + 110, pos: Math.round(p.pos + (l[i + 1].pos - p.pos) * 0.55) }, { at: p.at + 190, pos: Math.round(p.pos + (l[i + 1].pos - p.pos) * 0.35) }] : [p]));
// strokes whose bottom bounces on the middle one alone
const bounced = [0, 1, 2, 3, 4, 5].flatMap((k) => { const t = k * 1100 + 60 * (k % 2), top = 88 + 4 * (k % 2); return [{ at: t, pos: top }, { at: t + 420, pos: 8 }, ...(k === 2 ? [{ at: t + 520, pos: 26 }, { at: t + 640, pos: 11 }] : [])]; });
/** What each kind is shown on: strokes that suit it, the span it covers, the stretch and the depth the tile shows, its frame. */
const SAMPLES = {
  wriggle: { ...TEXTURE, view: [600, 3400] }, flick: { ...TEXTURE, view: [1250, 2700] }, slap: { ...TEXTURE, view: [1850, 3300] }, bumping: { ...TEXTURE, view: [1900, 3350] }, shudder: { ...TEXTURE, view: [1500, 3500] }, grind: PLAIN, tremolo: { ...TEXTURE, base: strokes(0, 8000, 800, 15, 85, 0.5), span: [500, 4500], view: [300, 4700] },
  throbbing: STILL, winking: STILL, throb: ONE, wink: ONE,
  knotting: S(strokes(0, 9000, 620, 8, 88, 0.6), [600, 8000], [900, 4900]),
  tie: S([...strokes(0, 1500, 330, 35, 80, 0.4), ...level(1900, 6000, 40)], [1600, 4600], [900, 5100], { marks: [3100] }),
  untie: S([...level(0, 3000, 17), ...strokes(3600, 7000, 400, 60, 96, 0.4, true)], [800, 3800], [500, 4700], { marks: [2300] }),
  insertion: S([...level(0, 1000, 90), { at: 1700, pos: 60 }, { at: 2000, pos: 72 }, { at: 2700, pos: 35 }, { at: 3000, pos: 48 }, { at: 3700, pos: 14 }, ...strokes(4100, 6000, 330, 6, 40, 0.4, true)], [1000, 4000], [500, 5000]),
  pullout: S([...strokes(0, 1000, 330, 6, 40, 0.4), { at: 1500, pos: 38 }, { at: 1900, pos: 26 }, { at: 2600, pos: 66 }, { at: 2900, pos: 52 }, { at: 3600, pos: 90 }, ...level(4000, 6000, 94)], [1000, 4000], [500, 5000]),
  orgasm: S(strokes(0, 8000, 420, 8, 92, 0.6), [1200, 5200], [300, 5600], { with: [2100, 3000, 3900].map((t) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t, params: {} })), marks: [2100, 3000, 3900] }),
  spurt: S(level(0, 6000, 12), [1500, 1500], [1250, 2750], { y: [0, 60], marks: [1500] }),
  match: S(bounced, [0, 6500], [600, 5200]), shape: { ...PLAIN, view: [1350, 3050] }, smooth: S(wobble, [0, 6900], [1000, 3400]), speedLimit: S([...strokes(0, 2300, 420, 10, 90, 0.5), ...strokes(2500, 7000, 170, 8, 92, 0.5)], [0, 7000], [1000, 4600]),
  amplitude: { ...PLAIN, base: strokes(0, 7000, 330, 25, 75, 0.6) }, offset: { ...PLAIN, base: strokes(0, 7000, 330, 30, 70, 0.6) }, nudge: S(strokes(0, 5000, 420, 30, 80, 0.3), [1500, 3300], [900, 3900]),
  double: PLAIN, halve: PLAIN, extremes: { ...PLAIN, base: strokes(0, 7000, 330, 25, 75, 0.6) }, midpoints: { ...PLAIN, view: [1350, 3050] }, turnsOnly: S(wobble, [0, 6900], [1000, 3400]), timeShift: S(strokes(0, 6000, 420, 10, 90, 0.4), [0, 6000], [1500, 3900]), humanize: S(strokes(0, 7000, 330, 10, 90, 0), [0, 7000], [1000, 3200]),
};
/** The strokes a kind is shown on: {base, span, view, y} (its tiles, and the card's curve of a kind that has no curve of its own). */
export const sampleOf = (kind) => SAMPLES[kind] ?? null;
const memo = new WeakMap();
/** A look's picture: {before, after, view: [t0, t1], y: [lo, hi], marks: [ms]} from its real math on its kind's sample. A look on some of
 *  the strokes shows five or so of them. Pulses SAM finds are shown on made-up uneven twitches. */
export function previewOf(look) {
  let r = memo.get(look);
  if (r) return r;
  const s = SAMPLES[look.kind], kind = fxKindOf(look.kind), wide = look.only || look.drive, [t0, t1] = s.span;
  const base = look.drive && s.base === TEXTURE.base ? strokes(0, 8000, 560, 5, 95, 3) : s.base;   // big and small ones to follow
  const e0 = { id: 'look', kind, t0, t1, params: look.kind === 'tie' ? { mode: 'single', popAt: 0.5 } : look.kind === 'untie' ? { mode: 'unknot', popAt: 0.5 } : kind === 'nudge' ? { at: 2400 } : {} };
  const e = applyLook(e0, look);
  if (look.kind === 'throbbing' || look.kind === 'winking') {
    e.mask = { t0, t1, twitches: [[1300, 1], [1720, 0.75], [2700, 0.9], [3020, 1], [4150, 0.8]].map(([at, size]) => ({ at, size })) };
  }
  const after = applyFx(base, [e, ...(s.with || [])], { maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs });
  memo.set(look, (r = { before: base, after, view: wide ? [s.view[0], s.view[0] + 4200] : s.view, y: s.y, marks: s.marks || [] }));
  return r;
}

// ---- does it do anything where it is ----
/** Modifier e over strokes `cur`: '' when it changes them there; 'fast' when it would, were the strokes slower (its slips and
 *  rebounds found no room); 'none' when it would not either way. ctx: applyFx's. */
export function idleOn(cur, e, ctx = {}) {
  const near = (s, t0, t1) => s.filter((p) => p.at >= t0 && p.at <= t1), pad = 5000, slow = 6;
  const s = near(cur, e.t0 - pad, e.t1 + pad), idle = (a, m) => same(applyFx(a, [m], ctx).map((p) => [p.at, p.pos]), a.map((p) => [p.at, p.pos]));
  if (!idle(s, e)) return '';
  const at = (t) => e.t0 + (t - e.t0) * slow;
  return idle(s.map((p) => ({ ...p, at: at(p.at) })), { ...e, t1: at(e.t1) }) ? 'none' : 'fast';
}
