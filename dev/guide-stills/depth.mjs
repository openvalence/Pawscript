// Depth and feel: autorange.md, actions-list.md, live-action.md, good-script.md, tracking-reference.md, editing.md, transforms.md, review.md, interface.md.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { applyFx } from '../../src/lib/fx.js';
import { LADDERS } from '../../src/lib/autorange.js';
import { strokes } from '../../src/lib/strokes.js';
import { SHAPE_NAMES } from '../../src/lib/stroke-shape.js';

const SAMPLE = fileURLToPath(new URL('../../sample/Pawscript sample', import.meta.url));
const script = () => JSON.parse(readFileSync(SAMPLE + '.funscript', 'utf8')).actions;
const ROW = (id) => `[data-row="timeline.${id}"], [data-lane="timeline.${id}"]`, LANE = '[data-row="lanes"]';

/** The sample without its modifiers, hand edits and anchors; acts: [[tease | in, from]] instead of its own actions. */
const plain = (s, acts) => s.ev((acts) => app.transact('Plain', () => {
  const [tease, inside] = app.doc.marks;
  app.doc.fx = []; app.doc.shots = app.doc.shots.map((x) => ({ ...x, anchors: [] }));
  app.doc.marks = acts ? acts.map(([k, t0], i) => ({ ...(k === 'tease' ? tease : inside), id: 'mkguide' + i, t0 })) : app.doc.marks.filter((m) => m.kind === 'base');
}), acts);

// ---- drawings
const box = (html, w) => `<div style="width:${w}px;box-sizing:content-box;padding:12px;background:var(--bg);font-family:'Chakra Petch';color:var(--tx-hi)">${html}</div>`;
const words = (list, left = 34) => `<div style="display:flex;padding-left:${left}px;margin-bottom:6px;font-size:15px;font-weight:500">${list.map((t) => `<span style="flex:1;text-align:center">${t}</span>`).join('')}</div>`;

/** Three stretches side by side, each its own strokes at 0 to 100, then put between lo(u) and hi. */
const STRETCH = [[1400, 4650], [7300, 12700], [28500, 32100]];
function stretches(band) {
  const S = script(), out = [];
  STRETCH.forEach(([a, b], i) => {
    const p = S.filter((q) => q.at >= a && q.at <= b), lo = Math.min(...p.map((q) => q.pos)), hi = Math.max(...p.map((q) => q.pos));
    p.forEach((q) => { const u = (q.at - a) / (b - a), [x, y] = band[i](u); out.push({ at: Math.round(1000 * (i + 0.03 + 0.94 * u)), pos: x + ((q.pos - lo) / (hi - lo)) * (y - x) }); });
  });
  return out;
}
const feelDepth = (band) => (d) => box(words(['Tease', 'Slow start', 'Deepest strokes']) + d.lane({ w: 480, h: 170, t: [0, 3000], line: stretches(band), more: [1000, 2000].map((at) => ({ script: [{ at, pos: -20 }, { at, pos: 120 }], color: 'var(--tx-mut)', width: 1 })) }), 480);

/** Three frames of shot 3 over the strokes, a line from each down to them. late: how many ms the line comes after the picture. */
const FRAMES = [[29606, 'in'], [29932, 'out'], [30250, 'in']], VIEW = [29425, 30430];
function feelTiming(late) {
  return (d) => {
    const w = 480, L = 34, X = (t) => L + ((t - VIEW[0]) / (VIEW[1] - VIEW[0])) * (w - L), fw = 136, fh = 116, h = 170, gap = 26;
    const pics = FRAMES.map(([t, word]) => {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t / 1000), '-i', SAMPLE + '.mp4', '-frames:v', '1', '-vf', 'crop=844:720:218:0,scale=408:-1', '-f', 'image2pipe', '-c:v', 'png', '-'], { windowsHide: true, maxBuffer: 1 << 26 });
      return `<img src="data:image/png;base64,${r.stdout.toString('base64')}" style="position:absolute;left:${X(t) - fw / 2}px;top:0;width:${fw}px;height:${fh}px"><span style="position:absolute;left:${X(t) + 7}px;top:${fh + 3}px;font-size:15px;font-weight:500">${word}</span><i style="position:absolute;left:${X(t) - 1}px;top:${fh}px;width:2px;height:${h + gap}px;background:#e76624"></i>`;
    });
    const line = script().filter((p) => p.at > 28000 && p.at < 32000).map((p) => ({ at: p.at + late, pos: p.pos }));
    return box(`<div style="position:relative;width:${w}px;height:${fh + gap + h}px"><div style="position:absolute;top:${fh + gap}px">${d.lane({ w, h, t: VIEW, line, points: true })}</div>${pics.join('')}</div>`, w);
  };
}

/** Ten equal strokes that climb by 30, and the look Sinking in of Depth shift over them. */
const CLIMB = Array.from({ length: 21 }, (_, i) => ({ at: i * 600, pos: Math.round((i % 2 ? 5 : 60) + (i / 20) * 35) }));

export default {
  autorange: {
    size: [1000, 800], tab: 'refine', view: [27350, 32500], at: 0, crop: [ROW('actions'), LANE], pad: 0,
    do: (s) => plain(s, [['in', 13167], ['tease', 29780]]),
  },
  // the numbers follow the table under "Read the band on the lane"
  'autorange-parts': {
    size: [1000, 860], tab: 'refine', view: [14900, 40500], at: 0, crop: [ROW('actions'), LANE], pad: 0,
    async do(s) {
      await s.ev(() => app.transact('One modifier', () => {
        const [tease, , , inside] = app.doc.marks;
        app.doc.fx = app.doc.fx.filter((e) => e.kind === 'pullout');
        app.doc.marks = [...app.doc.marks.filter((m) => (m.kind === 'base' && m.t0 < 27100) || m.tag === 'pullout'), { ...tease, id: 'mkguide', t0: 27100 }, { ...inside, id: 'mkguide1', t0: 33000 }];
      }));
      await s.wait(800);
      await s.dblclick(await s.lane(23700, 23700, 0, 0)); await s.drag(await s.lane(23700, 23700, 0, 0), await s.lane(23700, 23700, 35, 35));
      await s.ev(async () => { const m = await import('/src/features/timeline/commands-range.js'); m.setBandPiece(app, m.pieceAt(m.envOf(app), 29000), { off: true }); });
      await s.ev(() => app.select(app.script.filter((p) => p.at > 33300 && p.at < 42000).map((p) => p.at))); await s.key('Delete');
      await s.key('Escape'); await s.seek(0);
    },
    marks: [
      { on: (s) => s.lane(14950, 16620), label: 'The band', side: 't', to: [0.35, 0] },
      { on: (s) => s.lane(24100, 24240, 18, 24), label: 'What plays', side: 't', to: [0.5, 0.5] },
      { on: (s) => s.lane(26800, 27180), label: 'A bar at an end', side: 'b', to: [0.6, 0.93] },
      { on: (s) => s.lane(23450, 23950, 28, 42), label: 'A key', side: 'b' },
      { on: (s) => s.lane(16667, 20050, 6, 84), label: 'A gray band', side: 'b', to: [0.6, 1] },
      { on: (s) => s.lane(27300, 32850, 70, 100), label: 'A dim band', side: 't', to: [0.33, 1] },
      { on: (s) => s.lane(34000, 40450, 82, 100), label: 'A suggested fill', side: 't', to: [0.43, 0.35] },
    ],
  },
  'depth-bands': {
    diagram: (d) => box(`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">${[['Full', 'penetration'], ['Mouth', 'oral'], ['Hand', 'foreplay'], ['Tip', 'tease']].map(([title, fam], i) => {
      const w = i ? 176 : 210, [a, b] = [LADDERS[fam][0], LADDERS[fam].at(-1)], at = (u, k) => a[k] + (b[k] - a[k]) * u, edge = (k) => [0, 1].map((u) => ({ at: 1000 * u, pos: at(u, k) }));   // from its first rung to its last, as the lane draws it
      const line = Array.from({ length: 17 }, (_, j) => { const u = (j + 0.5) / 17; return { at: 1000 * u, pos: at(u, j % 2 ? 1 : 2) }; });
      return d.lane({ title, w, h: 170, t: [0, 1000], scale: !i, line, more: [1, 2].map((k) => ({ script: edge(k), straight: true, color: 'var(--reality)', width: 2.5 })) });
    }).join('')}</div>`.replace('repeat(4,1fr)', '210px 176px 176px 176px'), 780),
  },
  'depth-drift-wrong': { diagram: (d) => box(d.lane({ w: 480, h: 170, line: CLIMB }), 480) },
  'depth-drift-right': { diagram: (d) => box(d.lane({ w: 480, h: 170, base: CLIMB, line: applyFx(CLIMB, [{ id: 'a', kind: 'offset', t0: 0, t1: 12000, params: { amount: -35, envIn: 1 } }], {}) }), 480) },
  'feel-timing-wrong': { diagram: feelTiming(100) },
  'feel-timing-right': { diagram: feelTiming(0) },
  'feel-depth-wrong': { diagram: feelDepth([() => [0, 100], () => [0, 100], () => [0, 100]]) },
  'feel-depth-right': { diagram: feelDepth([() => [70, 100], (u) => [60 - 35 * u, 100 - 5 * u], () => [0, 100]]) },
  'detail-choices': {
    diagram(d) {
      const f = (u) => (u < 0.45 ? 1 - (u / 0.45) ** 3 : u < 0.63 ? 0 : ((u - 0.63) / 0.37) ** 2.5), t = [], v = [];
      for (let i = 0; i <= 480; i++) { t.push(Math.round((i * 1000) / 30)); v.push(f((i / 60) % 1)); }
      const base = t.map((at, i) => ({ at, pos: 100 * v[i] }));
      return box(`<div style="display:grid;grid-template-columns:repeat(5,auto);gap:14px">${Object.entries(SHAPE_NAMES).map(([shape, title]) => d.lane({ title, w: 160, h: 160, t: [5960, 8070], scale: false, base, line: strokes(t, v, { shape, sens: 50, smoothMs: 60 }).points, points: true })).join('')}</div>`, 856);
    },
  },
  'hand-edits': {
    size: [1000, 800], tab: 'refine', view: [28150, 33200], at: 0, crop: [ROW('fx'), LANE], pad: 0,
    async do(s) {
      await plain(s); await s.cmd('timeline.autorange'); await s.wait(500);
      const low = await s.ev(() => app.script.find((p) => p.at > 29500 && p.at < 29700)); await s.drag(await s.lane(low.at, low.at, low.pos, low.pos), await s.lane(low.at, low.at, 45, 45));
      await s.ev(() => app.select(app.script.filter((p) => p.at > 30900 && p.at < 31700).map((p) => p.at))); await s.key('Delete');
      await s.ev(() => app.select(app.script.filter((p) => p.at > 29500 && p.at < 29700).map((p) => p.at)));
      await s.seek(0);
    },
  },
  'transform-card': {
    size: [1000, 960], tab: 'refine', view: [28150, 34300], at: 28598,
    async do(s) {
      await plain(s); await s.cmd('timeline.autorange', 'video.sim');
      await s.ev(() => { app.select(app.script.filter((p) => p.at > 29200 && p.at < 31600).map((p) => p.at)); app.showPanel('inspector.tools'); });
      await s.click('text=Scale amplitude');
      await s.dblclick('[data-testid="tool-scale-amplitude"] input, [data-testid^="tool-"] input[inputmode]'); await s.key('Control+A'); await s.type('0.6'); await s.key('Enter');
    },
  },
  compare: {
    size: [1000, 960], tab: 'review', at: 24181, view: [21600, 32900],
    async do(s) {
      await plain(s); await s.cmd('timeline.autorange', 'video.sim', 'layout.toggleRight');
      await s.ev(() => app.transact('Reference', () => {   // a first draft: late, shallower, every second fast stroke missing
        const fast = app.script.filter((p) => p.at > 28500 && p.at < 32100), skip = new Set(fast.filter((_, i) => i % 4 > 1).map((p) => p.at));
        app.doc.ghosts = [...app.doc.ghosts, { id: 'refguide', name: 'first draft', color: 'var(--series-orange)', axis: 'stroke', visible: true, source: { kind: 'reference', path: 'C:\\Videos\\first draft.funscript' },
          script: app.script.filter((p) => !skip.has(p.at) && !(p.at > 34500 && p.at < 43000)).map((p) => ({ at: p.at + 70, pos: Math.round(15 + p.pos * 0.7) })) }];
      }));
      await s.ev(() => app.showPanel('review.compare')); await s.wait(500);
      await s.click('.rv-ghost'); await s.click('[role="option"]:has-text("first draft")');
      await s.click('text=Quick numbers'); await s.click('text=Full score');
    },
  },
  // interface.md, "Inspector": the numbers follow the table
  'inspector-shot': {
    size: [1280, 900], tab: 'track', at: 14000, crop: (s) => s.box(['[data-area="right"]']).then((b) => ({ ...b, h: 350 })), pad: 0,
    async do(s) {
      // the Plays line also names the parts a run has empty channels for (InspectorPanel.svelte partsOf): only the painted ones here
      await s.ev(async () => {
        const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
        for (const r of trackingFor(app).runs) for (const k of Object.keys(r.channels)) if (/^sem_(penis|balls|hips)_/.test(k) && !r.channels[k].v?.some((x) => x === x && x != null)) delete r.channels[k];
      });
      const b = await s.row('timeline.scenes'), x = await s.lane(22600); await s.click({ x: x.x, y: b.y + 6, w: 2, h: 8 });
    },
    marks: [
      { on: ['text=/^Shot 2/', '.insp .title .what'], label: 'The name and the camera', side: 'l', to: [-0.05, 0.5] },
      { on: '[data-testid="insp-track-shot"]', label: 'Fusion track', side: 'r' },
      { on: '.insp .state', label: 'The time', side: 'l', to: [-0.02, 0.5] },
      { on: '[data-testid="insp-numbers"]', label: 'The numbers', side: 'l', to: [-0.02, 0.5] },
      { on: '[data-testid="insp-shot-controls"]', label: 'Camera to Angle', side: 'l', to: [-0.02, 0.5] },
      { on: '.insp .row:has([data-testid="insp-shot-run"])', label: 'Plays', side: 'l', to: [-0.02, 0.5] },
      { on: '.insp .row:has(.ax)', label: 'Axes', side: 'l', to: [-0.02, 0.5] },
    ],
  },
};
