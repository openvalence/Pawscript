// The pictures of modifiers.md and modifiers-reference.md. The line drawings run the app's own effects (applyFx, finalScript) with the look
// that a new modifier of the kind starts from (or one that shows more), on strokes made up here.
import { applyFx } from '../../src/lib/fx.js';
import { applyLook, findLook, firstLook, fxKindOf, kindLabel } from '../../src/lib/fx-looks.js';
import { finalScript, CEILING } from '../../src/lib/finish.js';

/** Strokes from t0 to t1, half ms from turn to turn, from hi down to lo and back. */
const strokes = (t0, t1, half, hi = 85, lo = 15) => Array.from({ length: Math.floor((t1 - t0) / half) + 1 }, (_, i) => ({ at: t0 + i * half, pos: i % 2 ? lo : hi }));
/** A modifier of a kind (tie and untie too) from t0 to t1 on a look: `id` of fx-looks-table.js, or the kind's first. */
const mod = (kind, t0, t1, id, more = {}) => {
  const mode = { tie: { mode: 'single', popAt: 0.5 }, untie: { mode: 'unknot', popAt: 0.5 } }[kind];
  return { ...applyLook({ id: kind + t0, kind: fxKindOf(kind), t0, t1, params: mode ?? {} }, id ? findLook(id) : firstLook(kind)), ...more };
};
const spurt = (t, vel = 1) => ({ id: 's' + t, kind: 'spurt', t0: t, t1: t, params: { vel } });
const play = (base, ...fx) => applyFx(base, fx, { maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs });

const key = (color, dash, text) => `<span style="display:flex;align-items:center;gap:8px"><svg width="34" height="6"><path d="M0 3H34" stroke="${color}" stroke-width="2.25"${dash ? ' stroke-dasharray="4 4"' : ''}/></svg>${text}</span>`;
/** Drawings side by side (cols; one with `wide` fills the row) over the line that says which stroke is which. */
const sheet = (cols, cells, word = 'With the modifier') => `<div style="padding:14px 16px 14px 10px;background:var(--bg)"><div style="display:grid;grid-template-columns:repeat(${cols},max-content);gap:14px 18px">${cells.map((c) => (/^<svg width="762"/.test(c) ? `<div style="grid-column:1/-1">${c}</div>` : c)).join('')}</div>
<div style="display:flex;gap:28px;margin:12px 0 0 34px;font-size:14px;color:var(--tx)">${key('var(--tx-mut)', true, 'As tracked')}${key('var(--series-sky)', false, word)}</div></div>`;
const HALF = 372, WIDE = 762;
/** One drawing: base as tracked, and with the modifiers fx; t is what is seen of it. */
const lane = (d, title, base, fx, more = {}) => d.lane({ title, w: HALF, h: 92, base, line: play(base, ...fx), ...more });

const LONG = strokes(0, 6400, 800), SLOW = strokes(0, 8400, 600), FAST = strokes(0, 6000, 400), HOLD = [{ at: 0, pos: 80 }, { at: 8000, pos: 80 }];
/** Strokes that tremble on their way. */
const SHAKY = strokes(0, 4800, 800).flatMap((p, i, l) => (l[i + 1] ? [p, ...[[0.25, 0.4], [0.38, 0.24], [0.6, 0.76], [0.74, 0.6]].map(([u, v]) => ({ at: p.at + u * 800, pos: Math.round(p.pos + (l[i + 1].pos - p.pos) * v) }))] : [p]));
const order = (d, title, ...fx) => sheet(1, [lane(d, title, LONG, fx, { w: 450, h: 150, t: [800, 4000] })], 'With both');
const over = (t0, t1) => ({ spans: [{ t0, t1 }] });
/** A beat deep enough to be seen in a drawing (a new one dips by 10). */
const beat = (kind, t0, t1, id) => { const e = mod(kind, t0, t1, id); return { ...e, params: { ...e.params, amount: 28 } }; };
/** One slow move as a tracker sees it: it wavers. */
const slow = [[0, 88], [500, 90], [1200, 70], [1500, 80], [2300, 44], [2700, 58], [3500, 12], [4000, 10], [4600, 12]].map(([at, pos]) => ({ at, pos }));

/** A Tie, the stretch it holds and an Untie, as the app plays them (finalScript: the hold between them is its own). */
const TIED = [...strokes(0, 2800, 400), { at: 3200, pos: 30 }, ...strokes(3800, 9200, 450, 55, 25), { at: 9900, pos: 40 }, ...strokes(10400, 12800, 400)];
const tied = (() => {
  const fx = [mod('tie', 1600, 4600), mod('untie', 7800, 10800)], dur = 12800;
  return finalScript({ axes: { stroke: TIED }, fx, finish: { autorange: false }, timeline: { shots: [{ start_ms: 0, end_ms: dur }], marks: [], detail: { spans: [] }, dur } });
})();
/** The catch before the pop in, the pop in and the pop out: the points on the two sides of the fastest move of each. */
const pops = [[1600, 4600, -1], [7800, 10800, 1]].map(([a, b, sg]) => { const q = tied.filter((p) => p.at >= a && p.at <= b), v = (i) => (sg * (q[i + 1].pos - q[i].pos)) / (q[i + 1].at - q[i].at); let k = 0; for (let i = 0; i + 1 < q.length; i++) if (v(i) > v(k)) k = i; return [q[k], q[k + 1]]; });

/** Clicks the modifier that lies on the Actions row between a and b, and puts the playhead before it, out of the way. */
const pick = async (s, a, b) => {
  const r = await s.row('timeline.actions'), l = await s.lane(a, b);
  await s.click({ x: l.x, w: l.w, y: r.y + r.h * 0.6, h: 2 });
  await s.ev(() => document.activeElement?.blur());
};
/** The sample's Wriggle on the look Tongue (or another), selected. */
const tongue = async (s, look = 'wriggle/tongue', params = {}) => {
  await s.ev(([look, params]) => app.transact('Look', () => { app.doc.fx = app.doc.fx.map((e) => (e.kind === 'wriggle' ? { ...e, params, look } : e)); }), [look, params]);
  await pick(s, 22000, 23800); await s.seek(21750);
};
/** The sample's modifiers gone, these there. */
const fx = (s, list) => s.ev((list) => app.transact('Modifiers', () => { app.doc.marks = app.doc.marks.filter((m) => m.kind === 'base'); app.doc.fx = list; }), list);
const OWN = { rate: 9, slip: 20, slipEnd: 20, from: 0.1, dir: 'both' }, SLAP = [13000, 20000];
/** The Actions row down to the stroke lane; the stroke lane alone, its left half (two of them stand side by side on a page). */
const rows = async (s) => { const a = await s.row('timeline.actions'), b = await s.box('[data-row="lanes"]'); return { x: 0, y: a.y, w: 1000, h: b.y + b.h - a.y - 4 }; };
const narrow = async (s) => { const b = await s.box('[data-row="lanes"]'); return { x: b.x, y: b.y + 4, w: 480, h: b.h - 4 }; };

export default {
  'modifiers-each-stroke': { diagram: (d) => sheet(2, [
    ...['wriggle', 'flick', 'slap', 'bumping', 'shudder'].map((k, i) => lane(d, kindLabel(k), LONG, [mod(k, 0, 6400)], { t: i < 2 ? [800, 4000] : [1600, 4800] })),
    lane(d, 'Grind', FAST, [mod('grind', 1200, 4400)], { t: [0, 5600], ...over(1200, 4400) }),
    lane(d, 'Tremolo', LONG, [mod('tremolo', 0, 6400)], { w: WIDE, t: [0, 6400] }),
  ]) },
  'modifiers-pulses': { diagram: (d) => sheet(2, [
    lane(d, 'Throbbing', HOLD, [beat('throbbing', 0, 8000, 'throbbing/heart')], { t: [500, 5000] }), lane(d, 'Winking', HOLD, [beat('winking', 0, 8000, 'winking/slow')], { t: [1400, 5900] }),
    ...['throb', 'wink'].map((k) => lane(d, kindLabel(k), HOLD, [beat(k, 2000, 2000)], { t: [500, 5000] })),
  ]) },
  'modifiers-knots': { diagram: (d) => sheet(2, [
    lane(d, 'Knotting', LONG, [mod('knotting', 800, 5600)], { w: WIDE, ...over(800, 5600) }),
    lane(d, 'Tie', [...strokes(0, 2000, 400), { at: 2400, pos: 40 }, { at: 5400, pos: 32 }], [mod('tie', 1600, 4600)], { t: [800, 5400], ...over(1600, 4600) }),
    lane(d, 'Untie', [{ at: 0, pos: 17 }, { at: 3000, pos: 19 }, ...strokes(3400, 6000, 400)], [mod('untie', 800, 3800)], { t: [0, 4600], ...over(800, 3800) }),
  ]) },
  'modifiers-in-out': { diagram: (d) => sheet(2, [
    lane(d, 'Push in', slow, [mod('insertion', 500, 4000, 'insertion/stages')], over(500, 4000)),
    lane(d, 'Pull out', slow.map((p) => ({ ...p, pos: 100 - p.pos })), [mod('pullout', 500, 4000, 'pullout/stages')], over(500, 4000)),
  ]) },
  'modifiers-climax': { diagram: (d) => sheet(2, [
    lane(d, 'Orgasm with three spurts', SLOW, [mod('orgasm', 1200, 7200), spurt(1800), spurt(3000), spurt(5400)], { w: WIDE, ...over(1200, 7200), dots: [1800, 3000, 5400].map((at) => ({ at, pos: 0 })) }),
    lane(d, 'One spurt by itself', [{ at: 0, pos: 12 }, { at: 3000, pos: 14 }], [spurt(1000)], { dots: [{ at: 1000, pos: 13 }] }),
    lane(d, 'Finish', strokes(0, 3000, 600, 60, 20), [], over(0, 3000)),
  ]) },
  'modifiers-orgasm': { diagram: (d) => { const at = [[1800, 1], [3000, 0.8], [4200, 0.6], [5400, 0.35]]; return sheet(1, [lane(d, '', SLOW, [mod('orgasm', 1200, 7200), ...at.map(([t, v]) => spurt(t, v))], { w: WIDE, h: 190, spans: [{ t0: 1200, t1: 7200, label: 'Orgasm' }], dots: at.map(([t]) => ({ at: t, pos: 0 })) })]); } },
  'modifiers-tie': { diagram: (d) => sheet(1, [d.lane({ w: WIDE, h: 190, base: TIED, line: tied, spans: [{ t0: 1600, t1: 4600, label: 'Tie' }, { t0: 4600, t1: 7800, label: 'Tied', color: 'var(--tx-mut)' }, { t0: 7800, t1: 10800, label: 'Untie' }],
    dots: [{ ...pops[0][0], label: 'Pops in' }, { ...pops[1][1], label: 'Pops out' }] })]) },
  'modifiers-shape': { diagram: (d) => sheet(2, [
    lane(d, 'Reshape', FAST, [mod('shape', 0, 6000, 'shape/square')], { t: [0, 3200] }),
    lane(d, 'Smooth', SHAKY, [mod('smooth', 0, 4800)], { t: [0, 3200] }),
    lane(d, 'Speed limit', [...strokes(0, 1600, 800), ...strokes(1800, 3000, 200, 85, 15).map((p) => ({ ...p, pos: 100 - p.pos })), ...strokes(3800, 6200, 800)], [mod('speedLimit', 0, 6200, 'speedLimit/250')], { w: WIDE }),
  ]) },
  'modifiers-depth': { diagram: (d) => sheet(2, [
    lane(d, 'Amplitude', FAST, [mod('amplitude', 800, 4000, 'amplitude/shallow')], { t: [0, 4800], ...over(800, 4000) }),
    lane(d, 'Depth shift', strokes(0, 6000, 400, 90, 40), [mod('offset', 800, 4000, 'offset/deep')], { t: [0, 4800], ...over(800, 4000) }),
  ]) },
  'modifiers-timing': { diagram: (d) => sheet(2, [
    lane(d, 'Double strokes', LONG, [mod('double', 0, 6400)], { t: [0, 4800] }), lane(d, 'Halve strokes', strokes(0, 6400, 400), [mod('halve', 0, 6400)], { t: [0, 4800] }),
    lane(d, 'Time offset', LONG, [mod('timeShift', 0, 6400, 'timeShift/late')], { t: [800, 4800] }), lane(d, 'Humanize', FAST, [mod('humanize', 0, 6000, 'humanize/slipping')], { t: [400, 4400] }),
  ]) },
  // modifiers.md, "Change a modifier": the numbers follow the list under the picture
  'modifiers-card': {
    tab: 'refine', view: [21400, 25200], size: [1280, 1400], do: (s) => tongue(s), crop: '[data-testid="fx-card"]', pad: [4, 4, 4, 14],
    marks: [
      { on: '[data-testid="fx-card"] .head', label: 'Name, look and buttons', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-testid="fx-card"] .state + *', label: 'The curve', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-testid="fx-card"] .opts', label: 'Choices of this kind', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-testid="fx-card"] .set:has-text("Amount")', label: 'Amount', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-testid="fx-card"] .over', label: 'Over the span', side: 'l', to: [-0.025, 0.12] },
      { on: '[data-fold="only"]', label: 'Which strokes', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-fold="drive"]', label: 'Driven by', side: 'l', to: [-0.025, 0.5] },
      { on: '[data-fold="stack"]', label: 'Stack here', side: 'l', to: [-0.025, 0.5] },
    ],
  },
  // the stroke lane under the Actions row, without the playhead
  'modifiers-wriggle': { tab: 'refine', view: [21700, 24000], size: [1000, 900], do: (s) => tongue(s), crop: rows, pad: 0 },
  'modifiers-pull-out': {
    tab: 'refine', view: [16300, 20500], size: [1000, 900], crop: rows, pad: 0,
    async do(s) { await pick(s, 17000, 19800); await s.seek(16350); },
  },
  // modifiers-reference.md, "The Modifiers panel": an own look, changed since, so that the line and both buttons have something to say
  'modifiers-panel': {
    tab: 'refine', size: [1800, 1400], set: { 'fx.looks': [{ id: 'own/climb', kind: 'wriggle', name: 'My climb', params: OWN }], 'fx.recent': ['slap/hips', 'pullout/stages', 'tremolo/rock', 'wriggle/tongue'] },
    async do(s) { await s.ev(() => { app.showPanel('timeline.library'); }); await tongue(s, 'own/climb', { ...OWN, slipEnd: 16 }); },
    crop: async (s) => { const b = await s.box('.lib'); return { ...b, h: 620 }; }, pad: 0,
    marks: [
      { on: '.lib .top input', label: 'Search looks', side: 'l', to: [-0.09, 0.5] }, { on: '.lib .to .line', label: 'Where a click adds the look', side: 'l', to: [-0.025, 0.5] },
      { on: ['.lib .to button >> nth=0', '.lib .to button >> nth=1'], label: 'Overwrite, Save as a new look', side: 'r' },
      { on: '[data-look="own/climb"]', label: 'A look of your own', side: 'l' }, { on: '[data-look="slap/hips"]', label: 'A look used last', side: 'l' },
    ],
  },
  // the same strokes twice; on the stroke lane the dashed line is what plays
  slap: { tab: 'refine', view: SLAP, size: [1000, 900], crop: narrow, pad: 0, do: (s) => fx(s, [mod('slap', 13167, 16667)]),
    pair: { 'modifiers-slap-wrong': null, 'modifiers-slap-right': (s) => fx(s, [{ ...mod('slap', 13167, 16667), only: { every: 2 } }]) } },
  // drawn: the stroke lane shows a line of many points, as Smooth makes it, without dashes unless it is zoomed in far
  'modifiers-order-wrong': { diagram: (d) => order(d, 'Wriggle, then Smooth', mod('wriggle', 0, 6400), { ...mod('smooth', 0, 6400), z: 2 }) },
  'modifiers-order-right': { diagram: (d) => order(d, 'Smooth, then Wriggle', mod('smooth', 0, 6400), { ...mod('wriggle', 0, 6400), z: 2 }) },
};
