// The window and its bars: the whole window, the four tabs, the timeline and its rows, the lane toolbar, the row under the video, the
// status bar, the shortcut editor, the statistics; the words of a stroke; what Fusion sees.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import base, { tooFast } from './base.mjs';
import { curvePath } from '../curve.mjs';

const size = [1200, 760], scale = 1600 / 1200, here = (f) => fileURLToPath(new URL(f, import.meta.url));
const union = (...bs) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };
/** From the first to the last of these timeline rows, their names included. */
const rows = (...ids) => async (s) => { const b = union(...await Promise.all(ids.map((id) => s.row(id)))); return { ...b, x: 0, w: b.x + b.w }; };
/** Each: [selector, label]. */
const above = (...list) => list.map(([on, label], i) => ({ on, label, side: i % 2 ? 'b' : 't' }));
const cmd = (id, inside = '.tbar') => `${inside} [data-command="${id}"]`;

/** Frame n of the sample as an <img>, w wide. */
const frame = (n, w, css = '') => { const q = spawnSync('ffmpeg', ['-v', 'error', '-ss', String((n - 0.5) / 30), '-i', here('../../sample/Pawscript sample.mp4'), '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-'], { maxBuffer: 1 << 26, windowsHide: true }); if (q.status) throw new Error('ffmpeg: ' + q.stderr); return `<img src="data:image/png;base64,${q.stdout.toString('base64')}" style="position:absolute;left:0;top:0;width:${w}px;${css}">`; };

// a lane of glossary.md's drawing: 34 px of scale, 9 px above 100 and below 0 (laneSvg in the machine)
const LW = 760, LH = 190, LT = 6000, px = (t) => 34 + (t / LT) * (LW - 34), py = (p) => 9 + (1 - p / 100) * (LH - 18), span = (a, b, p0, p1) => ({ x: 14 + px(a) - 5, y: 14 + py(p1) - 5, w: px(b) - px(a) + 10, h: py(p0) - py(p1) + 10 });
const words = [[0, 40], [500, 95], [1100, 10], [1700, 95], [2300, 10], [2650, 55], [2900, 90], [3500, 15], [4900, 15], [5500, 90], [6000, 35]].map(([at, pos]) => ({ at, pos }));

export default {
  window: { ...base.window, colors: 128, do: (s) => s.cmd('layout.toggleBottom', 'video.sim') },
  'tab-shots': { colors: 128, size, scale, tab: 'shots', at: 14300, do: (s) => s.cmd('video.sim') },
  'tab-track': { colors: 128, size: [1200, 820], scale, tab: 'track', at: 24700, do: (s) => s.cmd('video.sim', 'layout.toggleRight') },
  'tab-refine': {
    size, scale, tab: 'refine', at: 28600, view: [27100, 33500],
    do: async (s) => { await s.cmd('video.sim'); await s.ev(() => { app.select(app.script.filter((p) => p.at > 29000 && p.at < 32000).slice(0, 7).map((p) => p.at)); app.showPanel('inspector.tools'); }); },
  },
  'tab-review': { size, scale, tab: 'review', at: 24700, do: (s) => s.cmd('video.sim') },
  // timeline.md, the top of the page
  timeline: { size: [1000, 800], tab: 'refine', at: 0, crop: rows('timeline.ruler', 'lanes'), pad: 0 },
  // actions-list.md, the top of the page
  'actions-row': { size: [1000, 800], tab: 'refine', at: 0, crop: rows('timeline.ruler', 'lanes'), pad: 0, dim: rows('timeline.actions') },
  // interface.md "The rows": the numbers follow the table
  'timeline-rows': {
    size: [1100, 800], tab: 'track', at: 22784, crop: rows('timeline.overview', 'lanes'), pad: 0,
    marks: [['timeline.overview', 'Overview'], ['timeline.ruler', 'Time'], ['timeline.actions', 'Actions'], ['timeline.scenes', 'Shots'], ['timeline.fx', 'Hand edits']].map(([id, label]) => ({ on: rows(id), label, side: 'l', to: [0, 0.5] })).concat(
      { on: async (s) => { const l = await rows('lanes')(s), r = await s.box('[data-testid="run-strip"]'); return { ...l, h: r.y - l.y }; }, label: 'The stroke lane', side: 'l', to: [0, 0.5] },
      { on: '[data-testid="run-strip"]', label: 'The run strip', side: 'l', to: [0, 0.5] }, { on: '[data-testid="run-controls"]', label: 'The run controls', side: 'l', to: [0, 0.5] }),
  },
  // interface.md "The lane toolbar": wide, so that every control has its place on it
  'lane-toolbar-left': {
    size: [1720, 800], tab: 'track', crop: ['.tbar .chips', '.tbar [data-btn="track-menu"]'], pad: [4, 10, 2, 8],
    marks: above(['.tbar .chips', 'The axis names'], ['.tbar [aria-label="Add axis"]', 'Add axis'], ['[data-testid="lanes-selmode"]', 'Select mode'], ['[data-testid="lanes-pivot"]', 'Pivot'],
      ['.tbar [data-btn="groups"]', 'Groups'], ['.tbar [data-btn="track"]', 'Fusion track'], ['.tbar [data-btn="track-roi"]', 'Track part'], ['.tbar [data-btn="track-menu"]', 'Tracker settings']),
  },
  'lane-toolbar-right': {
    size: [1720, 800], tab: 'track', crop: '.tbar .rest', pad: [4, 8, 2, 8],
    marks: above(['.tbar button:has-text("Snap")', 'Snap'], [cmd('lanes.toggleFold'), 'Fold'], [cmd('lanes.toggleSpeedColors'), 'Speed colors'], ['[data-testid="lanes-zones"]', 'Zones'], [cmd('lanes.toggleGhosts'), 'Show ghosts'], [cmd('lanes.togglePush'), 'Push'],
      [cmd('view.follow'), 'Follow playhead'], [['.tbar button:has-text("Joins")', '.tbar .clean'], 'Joins'], ['[data-testid="make-loop"]', 'Make loop'], [cmd('lanes.record'), 'Rec'], [cmd('lanes.recordTap'), 'Tap'], ['.tbar .lat', 'Recording latency']),
  },
  // interface.md "The row under the video"
  'video-controls': {
    size: [1430, 900], tab: 'refine', at: 22784, crop: '.tx', pad: 0,
    do: (s) => s.ev(() => { app.backend.transcodePreview = async () => null; app.doc.media = { ...app.doc.media }; }),
    marks: above([['.tx [data-command="player.start"]', '.tx [data-command="player.end"]'], 'Playback and single frames'], [cmd('loop.playToggle', '.tx'), 'Loop playback'], ['.tx .speed', 'Playback speed'], [cmd('video.timeFormat', '.tx'), 'Time format'], ['.tx .clock', 'Current time'], ['.tx .frames', 'Frame'], ['.tx .fps', 'Frame rate'],
      [cmd('video.mute', '.tx'), 'Mute'], ['.tx .view', 'View'], ['[data-testid="proxy-menu"]', 'Proxy'], [cmd('video.posBar', '.tx'), 'Position bar'], ['[data-testid="posbar-shaft-toggle"]', 'Position bar on the shaft'], [cmd('video.sr6', '.tx'), 'Six-axis preview'], [cmd('video.sim', '.tx'), 'Device view'],
      ['.tx [aria-label="Open in PawPlayer"]', 'Open in PawPlayer'], ['.tx [aria-label="More"]', 'More']),
  },
  // interface.md "The status bar": its two halves, each from a window where its items stand close together
  'status-bar-left': {
    size: [2400, 800], tab: 'refine', at: 22784, view: [21000, 33000], crop: ['.sb .selpill', cmd('view.follow', '.sb')], pad: [0, 8, 0, 8],
    do: (s) => s.ev(() => { app.select(app.script.filter((p) => p.at > 29000 && p.at < 32000).slice(0, 7).map((p) => p.at)); app.doc.range = { t0: 27100, t1: 33000 }; app.player.setLoop({ t0: 27100, t1: 33000 }); app.follow = false; }),
    marks: above(['.sb .selpill', 'The selection'], ['.sb .media', 'Video size and frame rate'], [cmd('lanes.nextLane', '.sb'), 'The axis and its points'], ['[data-testid="status-origin"]', 'The origin of the script'], [cmd('view.fitRange', '.sb'), 'The range'],
      [cmd('loop.playToggle', '.sb'), 'loop'], [cmd('view.fit', '.sb'), 'The visible time'], [cmd('view.follow', '.sb'), 'no follow']),
  },
  'status-bar-right': {
    size: [1000, 800], tab: 'review', at: 22784, crop: ['[data-testid="tray-toggle"]', '[data-testid="status-help"]'], pad: [0, 4, 0, 8],
    async do(s) { await tooFast(s); await s.until('.sb .k-status-item:has(.k-num:text-is("2"))'); },   // two moves too fast
    marks: above(['[data-testid="tray-toggle"]', 'Show or Hide'], ['.sb .k-status-item:has-text("v1")', 'The published version'], ['.sb .k-status-item:has(.k-num:text-is("2"))', 'Problems'], ['[data-testid="status-help"]', 'The keys that work here']),
  },
  // troubleshooting.md "Look here first"
  'status-warning': {
    size: [1000, 800], tab: 'refine', pointer: true,
    async do(s) { await s.ev(async () => { const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js'); trackingFor(app).gpu = { state: 'none' }; }); await s.until('[data-testid="status-health"]'); await s.hover('[data-testid="status-health"]'); await s.wait(900); },
    crop: (s) => ({ x: 400, y: 692, w: 600, h: 108 }), pad: 0,
  },
  // review.md "Statistics": the dock wide enough for the scope buttons, the timeline pushed down
  statistics: {
    size: [1400, 1800], tab: 'review', crop: ['.rv-head', '.rv .k-hint:has-text("Segments by speed")'], pad: [0, 0, 8, 0],
    async do(s) { const v = await s.box('[data-area="video"]'), l = await s.box('[data-area="left"]'); await s.drag({ x: l.x + l.w + 1, y: 300, w: 0, h: 0 }, { x: l.x + l.w + 190, y: 300, w: 0, h: 0 }); await s.drag({ x: v.x + 200, y: v.y + v.h + 1, w: 0, h: 0 }, { x: v.x + 200, y: 1400, w: 0, h: 0 }); },
  },
  // editing.md "Move points"
  'points-box': {
    size: [1000, 800], tab: 'refine', at: 0, view: [28500, 32400], crop: rows('lanes'), pad: 0,
    do: (s) => s.ev(() => app.select(app.script.filter((p) => p.at > 29000 && p.at < 32000).slice(0, 5).map((p) => p.at))),
  },
  'source-menu': {
    size: [1200, 900], tab: 'track', at: 24700, crop: (s) => s.box('[role="menu"]:has(:text-is("Flow timing")):not(:has(:text-is("Split the run here")))'), pad: 0,
    async do(s) { await s.rightClick('[data-testid="run-strip"]', [0.5, 0.5]); await s.hover('[role="menu"] :text-is("Source")'); await s.wait(700); },
    marks: ['Flow timing', 'Fused', 'Bottom ↔ Top'].map((t) => ({ on: `[role="menuitemradio"]:has(:text-is("${t}"))`, label: t, side: 'l', to: [0, 0.5] })),
  },
  // keys.md "Change a key"
  'keys-editor': {
    size: [1080, 700], pad: 0,
    crop: async (s) => { const m = await s.box('.kp'), t = await s.box('text=Edit keyboard shortcuts'), l = await s.box('.kp tbody tr:nth-child(3)'); return { x: m.x, y: t.y - 8, w: m.w, h: l.y + l.h - t.y + 8 }; },
    async do(s) { await s.cmd('palette.keys'); await s.wait(600); await s.type('split the run'); await s.wait(400); await s.click('tr[data-id="track.splitRun"] .key'); await s.key('b'); },
  },
  // timeline.md "The line under a shot": five shots made out of the sample, one for each line
  'shot-lines': {
    size: [800, 800], tab: 'shots', at: 0, crop: rows('timeline.scenes'), pad: [-2, 0, 0, 0],
    marks: ['none', 'dashed', 'solid', 'green', 'dotted gray'].map((label, i) => ({ on: async (s) => { const r = await s.box('[data-lane="timeline.scenes"] canvas, [data-row="timeline.scenes"] canvas'), w = r.w / 5; return { x: r.x + i * w + 3, y: r.y, w: w - 6, h: r.h }; }, label, side: 'b' })),
    do: (s) => s.ev(async () => {
      const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js'), tr = trackingFor(app), cut = [0, 9200, 18400, 27600, 36800, 46000];
      tr.unbake({ all: true });
      app.transact('Five shots', () => { app.doc.shots = cut.slice(1).map((e, i) => ({ start_ms: cut[i], end_ms: e, groups: [], ...(i === 3 ? { cutaway: 'scene' } : i === 4 ? { kind: 'blank' } : {}) })); app.doc.fx = []; app.doc.marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'teasing' }]; });
      tr.setRanges([{ ...tr.runRanges[0], t0: 9200 }], 'From shot 2 on');
      tr.bake({ range: { t0: 18400, t1: 27600 } });
    }),
  },
  // glossary.md, the list under it
  'stroke-words': {
    diagram: (d) => d.stack([d.lane({ w: LW, h: LH, t: [0, LT], line: words, points: true, spans: [{ t0: 1100, t1: 2300, color: 'var(--series-gray)' }] })]), crop: { x: 0, y: 0, w: LW + 28, h: LH + 28 }, pad: 0,
    marks: [{ on: { x: 14, y: 14, w: 30, h: LH }, label: 'Position, 0 to 100', side: 'l' }, { on: span(2650, 2650, 55, 55), label: 'Point', side: 't', to: [0.5, 0.5] }, { on: span(500, 500, 95, 95), label: 'Turn', side: 't', to: [0.5, 0.5] },
      { on: span(500, 1100, 10, 95), label: 'Half stroke', side: 'b', to: [0.5, 0.5] }, { on: span(1100, 2300, 10, 95), label: 'Full stroke', side: 'b' }, { on: span(3500, 4900, 15, 15), label: 'Hold', side: 'b' }],
  },
  // tracking.md, beside view-flow (how.mjs) and drawn like it: shot 2 on the frame it was painted on, its outlines, the run's points in them
  'view-fusion': {
    crop: '#fus', pad: 0,
    async do(s) {
      const F = 396, w = 448, h = 252, X = w + 44, L = 764 - X, O = '#E76624', colors = ['#4fd6c0', '#a9a4ff'];
      const { polys, pts, script } = await s.ev(async (t) => {
        const fr = (await import('/src/features/tracking/tracking.svelte.js')).trackingFor(app).runs[0].frames, k = fr.t.findIndex((x) => x >= t - 1);
        return { polys: app.doc.shots[1].groups.map((g) => g.poly), pts: fr.ov[k].pts.map((p) => [p[0], p[1]]), script: app.script.filter((p) => p.at > 21700 && p.at < 27200).map((p) => [p.at, p.pos]) };
      }, (F * 1000) / 30);
      const within = (P, [x, y]) => P.reduce((c, [ax, ay], i) => { const [bx, by] = P.at(i - 1); return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c; }, false);
      const d = (P) => `M${P.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join('L')}z`, part = pts.map((p) => polys.findIndex((P) => within(P, p))), src = frame(F, w).match(/src="([^"]+)"/)[1];
      const t = (x, words) => `<text x="${x}" y="14" font-size="15" font-weight="600" fill="var(--tx-hi)">${words}</text>`;
      await s.ev((html) => { const e = document.createElement('div'); e.innerHTML = html; document.body.append(e); return document.fonts.ready.then(() => 0); }, `<div id="fus" style="position:fixed;left:0;top:0;z-index:99999;width:792px;padding:14px;background:var(--bg);box-shadow:0 0 0 8px var(--bg)"><svg width="764" height="${h + 26}" style="display:block" font-family="'Chakra Petch'">${t(0, 'The motion of the painted parts')}${t(X, 'Their motion mixed is the stroke')}
<g transform="translate(0 26)"><clipPath id="fc"><rect width="${w}" height="${h}"/></clipPath><rect width="${w}" height="${h}" fill="#000"/><image href="${src}" width="${w}" height="${h}" opacity=".3"/><g clip-path="url(#fc)">${polys.map((P, i) => `<clipPath id="fp${i}"><path d="${d(P)}"/></clipPath><image href="${src}" width="${w}" height="${h}" clip-path="url(#fp${i})"/><path d="${d(P)}" fill="${colors[i]}" fill-opacity=".22" stroke="${colors[i]}" stroke-width="2.5" stroke-linejoin="round"/>`).join('')}${pts.map(([x, y], i) => (part[i] < 0 ? '' : `<circle cx="${x * w}" cy="${y * h}" r="3.2" fill="${colors[part[i]]}" stroke="#07080B" stroke-width="1.2"/>`)).join('')}</g>
<path d="M${w + 10} ${h / 2}H${w + 26}" stroke="${O}" stroke-width="3"/><path d="M${w + 36} ${h / 2}l-12 -6.5v13z" fill="${O}"/><rect x="${X}" width="${L}" height="${h}" fill="var(--bg-sunken)" stroke="var(--line-2)"/><path d="${curvePath(script, (at) => X + 8 + ((at - 21700) / 5500) * (L - 16), (pos) => 40 + (1 - pos / 100) * (h - 80))}" fill="none" stroke="var(--series-sky)" stroke-width="3" stroke-linejoin="round"/></g></svg></div>`);
    },
  },
};
