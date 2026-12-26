// The pictures the machine was proved with: the window, the run strip, the Refine tab, one pair, one diagram.
import { applyFx, FX_KINDS } from '../../src/lib/fx.js';

const base = Array.from({ length: 15 }, (_, i) => ({ at: 400 * i, pos: i % 2 ? 15 : 85 }));

/** Two moves of the build-up made too fast by hand: a peak 80 ms after the way in (amber), a low point 40 ms before a peak (red). */
export const tooFast = (s) => s.ev(() => app.edit('Move points', 'stroke', app.script.filter((p) => !(p.at > 26000 && p.at < 26600) && !(p.at > 29400 && p.at < 29700)).concat({ at: 26077, pos: 96 }, { at: 29234, pos: 12 }).sort((a, b) => a.at - b.at)));

export default {
  // interface.md, "The parts of the window": the numbers follow the table
  window: {
    size: [1280, 960], tab: 'track', at: 22784, do: (s) => s.cmd('layout.toggleBottom'),
    marks: [
      { on: '.menus', label: 'Menus' },
      { on: '.stages', label: 'Workspace tabs' },
      { on: ['[data-testid="tab-home"]', '[role="tab"]:has-text("Pawscript sample")'], label: 'Project tabs', side: 't' },
      { on: '[data-area="left"]', label: 'Left dock' },
      { on: '[data-area="video"]', label: 'Video area', side: 't', to: [0.3, 0.05] },
      { on: '[data-area="right"]', label: 'Right dock' },
      { on: '.tbar', label: 'Lane toolbar', side: 'l' },
      { on: '[role="group"][aria-label="Timeline"]', label: 'Timeline', side: 'l' },
      { on: '[data-area="bottom"]', label: 'Bottom tray', side: 'l' },
      { on: '.sb', label: 'Status bar', side: 'b', to: [0.3, 0.9] },
    ],
  },
  // tracking-reference.md, "The run strip": the numbers follow the table
  'run-strip': {
    size: [1000, 800], tab: 'track', at: 19000, view: [6000, 34000],
    async do(s) {
      await s.cmd('track.splitRun');                                             // two pieces
      const strip = await s.box('[data-testid="run-strip"]'), at = async (t) => ({ ...(await s.lane(t)), y: strip.y, h: strip.h });
      await s.drag(await at(24200), await at(27000)); await s.click('text=Flip this stretch');   // a flipped stretch
      await s.seek(30000); await s.cmd('track.renormHere'); await s.seek(20000);
    },
    crop: '[data-testid="run-strip"]', pad: [2, 0, 2, 0],
    marks: [{ on: '[data-testid="run-handle-words"]', label: 'A piece', side: 't' }, { on: '[data-testid="run-handle-dir"]', label: 'Direction chip', side: 't' }, { on: '[data-testid="run-handle-fusion"]', label: 'Mix chip', side: 't' },
      { on: '[data-testid="flip-stretch"]', label: 'A flipped stretch', side: 'b' }, { on: '[data-testid="run-held"]', label: 'A hatched stretch', side: 'b' }, { on: '[data-testid="renorm-marker"]', label: 'A re-normalize marker', side: 'b' }],
  },
  'modifiers-slap': {
    tab: 'refine', view: [13167, 17200], at: 0, crop: '[data-row="lanes"]', pad: 0,
    do: (s) => s.ev(() => app.transact('Slap', () => { app.doc.fx = [{ id: 'guide1', kind: 'slap', t0: 13167, t1: 16667, params: { short: 10, hit: 1.6, bounce: 20, count: 1, decay: 0.55, spacing: 60 } }]; })),
    pair: {
      'modifiers-slap-wrong': null,
      'modifiers-slap-right': (s) => s.ev(() => app.transact('Every 2nd', () => { app.doc.fx = app.doc.fx.map((e) => ({ ...e, only: { every: 2 } })); })),
    },
  },
  'modifiers-each-stroke': {
    diagram: (d) => d.stack(['slap', 'flick', 'tremolo'].map((kind) => d.lane({ title: FX_KINDS[kind].label, h: 84, base, line: applyFx(base, [{ id: kind, kind, t0: 1200, t1: 4800 }], {}), spans: [{ t0: 1200, t1: 4800 }] }))),
  },
  'tab-refine': {
    tab: 'refine', at: 24000, view: [21000, 33500],
    do: async (s) => { await s.ev(() => { app.select(app.script.filter((p) => p.at > 24500 && p.at < 28000).slice(0, 7).map((p) => p.at)); app.showPanel('inspector.tools'); }); },
  },
};
