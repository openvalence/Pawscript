// The pictures of tracking: tracking.md, tracking-reference.md, and the run controls, the loop bar, the status bar and the like of other pages.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { curveAt, curvePath } from '../curve.mjs';

const SAMPLE = fileURLToPath(new URL('../../sample/Pawscript sample', import.meta.url)), json = (ext) => JSON.parse(readFileSync(SAMPLE + ext, 'utf8'));
const DOCKS = ['layout.toggleLeft', 'layout.toggleRight'], CTL = '[data-testid="run-controls"]', STRIP = '[data-testid="run-strip"]';
const G = (key) => `${CTL} [data-group="${key}"]`;
/** Without the device column, and without the rows named (kinds of the Actions row: 'modifiers' ...). */
async function plain(s, cmds = [], rows = [], kinds = []) {
  if (await s.ev(() => app.player.ui.sim)) await s.cmd('video.sim');
  await s.cmd(...cmds);
  await s.ev(([rows, kinds]) => { for (const r of rows) app.layout.setRow(r, { collapsed: true }); app.settings.set('timeline.hiddenKinds', kinds); }, [rows, kinds]);
  await s.wait(500);
}
const RULER = '[data-lane="timeline.ruler"], [data-row="timeline.ruler"]', LANE = '[data-row="lanes"], [data-lane="lanes"]';
/** Only the tracked strokes: no Autorange (its bands lie over the line) and no modifiers. */
const bare = async (s) => { await s.cmd('timeline.autorange'); await s.ev(() => app.transact('No modifiers', () => { app.doc.marks = app.doc.marks.filter((m) => m.kind !== 'mod'); app.doc.fx = []; })); await s.wait(400); };
/** The mix as a new track has it (the sample takes its depth from the pair). */
const mix = async (s) => { await s.click('[data-testid="fuse-group"]'); await s.click('[data-testid="fuse-depth-fusion"]'); await s.key('Escape'); await s.ev(() => document.activeElement?.blur()); };
/** window.tr in the page: the tracking store. */
const store = (s) => s.ev(async () => { window.tr = (await import('/src/features/tracking/tracking.svelte.js')).trackingFor(app); });

export default {
  // tracking.md, "Track a shot"
  'tracked-shot': {
    size: [1000, 800], tab: 'track', view: [21850, 27100],
    async do(s) { await plain(s, DOCKS, ['timeline.overview', 'timeline.fx']); await bare(s); await s.ev(() => app.settings.set('tracking.trails', 'groups')); await s.seek(25085); },
    colors: 160, crop: async (s) => { const a = await s.box('[data-testid="video-stage"]'), b = await s.box(STRIP); return { x: 0, y: a.y, w: 1000, h: b.y + b.h - a.y }; }, pad: 0,
  },
  // tracking.md, "What the script plays"
  'tracked-lane': {
    size: [1130, 720], tab: 'track', view: [8000, 17000], at: 14148,
    async do(s) { await plain(s, DOCKS, ['timeline.fx']); await bare(s); await s.seek(16640); await s.cmd('track.splitRun'); await s.seek(14148); },
    crop: [RULER, CTL], pad: 0,
    async marks(s) {
      const shots = await s.row('timeline.scenes'), x = async (t) => (await s.lane(t)).x, top = await s.ev(() => app.script.filter((p) => p.at > 10000 && p.at < 11500).sort((a, b) => b.pos - a.pos)[0]);
      return [
        { on: await s.lane(8050, 13100, 0, 100), label: 'The stroke line', side: 't', to: [(top.at - 8050) / 5050, 1 - top.pos / 100] },
        { on: { x: (await x(13200)) - 7, y: shots.y + shots.h - 14, w: 14, h: 12 }, label: 'The mark of a painted frame', side: 't' },
        { on: { x: await x(8000), y: shots.y + shots.h - 5, w: (await x(17000)) - (await x(8000)), h: 6 }, label: 'The line under a shot', side: 't', to: [0.78, 0.5] },
        { on: { ...(await s.lane(13167, 16640)), y: (await s.box(STRIP)).y, h: (await s.box(STRIP)).h }, label: 'The run piece', side: 'b', to: [0.2, 0.8] },
        { on: '[data-testid="run-handle-dir"]', label: 'The direction', side: 'b' },
        { on: CTL, label: 'The run controls', side: 'b', to: [0.95, 0.9] },
      ];
    },
  },
  // tracking-reference.md, "What the tracker sees"
  'tracker-view': {
    size: [1000, 980], tab: 'track', view: [21800, 27100], at: 22784,
    async do(s) { await plain(s, DOCKS, ['timeline.overview', 'timeline.fx'], ['base', 'secondary', 'modifiers', 'moments']); await s.ev(() => { app.settings.set('tracking.blobs.camera', false); app.settings.set('tracking.blobs.fusion', false); app.settings.set('tracking.shaftOverlay', false); }); },
    crop: '[data-testid="video-stage"]', pad: 0, colors: 96,
    marks: [
      { on: '[data-testid="tracker-dock"] .row:has-text("Top penis") .nm', label: 'A part', side: 'l', to: [-0.08, 0.5] }, { on: '[data-testid="tracker-dock"] .row:has-text("Top penis") .bar', label: 'How much it moves', side: 't' },
      { on: '[data-testid="tracker-dock"] .row:has-text("Bottom torso") .r', label: 'How closely it follows the stroke', side: 't' }, { on: '[data-testid="tracker-dock"] .views', label: 'The layer buttons', side: 'l' },
      { on: '[data-testid="tracker-dock"] .head button >> nth=1', label: 'The options', side: 't' }],
  },
  // tracking-reference.md, "Settings of the trackers": the window twice, at its top and scrolled to the other trackers
  'tracker-settings': {
    size: [1280, 960], tab: 'track', at: 17000,
    async do(s) {
      await plain(s); await s.click('[data-btn="track-menu"]');
      await s.ev(() => {
        const from = document.querySelector('.tm'), top = from.querySelector('[data-testid="track-menu-track.run"]').offsetTop - from.querySelector('.sec').offsetTop;
        const at = document.createElement('div'); at.id = 'twice'; at.popover = 'manual'; at.style.cssText = 'position:fixed;inset:30px auto auto 30px;margin:0;border:0;display:flex;gap:20px;padding:12px;background:var(--bg);box-shadow:0 0 0 20px var(--bg);color:var(--tx)';
        for (let k = 0; k < 2; k++) {
          const c = from.cloneNode(true), b = document.createElement('div'), was = from.querySelectorAll('canvas'); b.style.cssText = 'padding:12px 14px;background:var(--bg-raised);border:1px solid var(--line-3)';
          c.querySelectorAll('canvas').forEach((x, i) => { x.getContext('2d').drawImage(was[i], 0, 0); }); b.append(c); at.append(b);
        }
        document.body.append(at); at.showPopover();   // the browser draws a popover over everything
        at.querySelectorAll('.secs')[1].scrollTop = top - 40;
      });
    },
    crop: '#twice', pad: 0,
    async marks(s) {
      const of = (k, sel) => s.ev(([k, sel]) => { const b = document.querySelectorAll('#twice .tm')[k].querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }, [k, sel]);
      const row = (k, text) => s.ev(([k, text]) => { const e = [...document.querySelectorAll('#twice .tm')[k].querySelectorAll('*')].filter((e) => e.textContent.trim().toLowerCase().startsWith(text) && e.offsetHeight > 0 && e.offsetHeight < 60).sort((a, b) => b.offsetWidth - a.offsetWidth)[0]; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }, [k, text]);
      const [a, b] = [await of(0, '.head'), (await s.ev(() => { const q = document.querySelectorAll('#twice .tm')[0].querySelectorAll('.prow')[1].getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; }))];
      return [
        { on: [a, b], label: 'The settings of Fusion track', side: 'l', to: [-0.02, 0.15] }, { on: await row(0, 'points in the box'), label: 'A value that takes effect at the next track', side: 'l', to: [-0.02, 0.5] },
        { on: await row(1, 'parts (detector'), label: 'A folded group', side: 'r' }, { on: await of(1, '[data-testid="track-menu-track.run"]'), label: 'The settings of Track part', side: 'r', to: [1, 0.1] },
        { on: await of(1, '[data-testid="track-menu-track.flowPass"] .head'), label: 'The settings of Flow track', side: 'r' }, { on: await of(1, '.foot'), label: 'The signal and the Tracking panel', side: 'r' }];
    },
  },
  // tracking-reference.md, "The Tracking panel": a Flow run beside the Fusion run, as after Flow track and then T
  'tracking-panel': {
    size: [1280, 900], tab: 'track', at: 17000,
    async do(s) {
      await plain(s); await store(s);
      await s.ev(() => {
        const r = tr.runs[0], flow = r.flow.map(([at, pos]) => ({ at, pos })), run = { ...r, id: 'run2', n: 2, tracker: 'flow_field', name: 'Flow field', color: 'var(--series-orange)', restored: true, notes: [], groupSeeds: null, painted: null, sceneChannels: null, points: { at: Int32Array.from(flow, (p) => p.at), pos: Uint8Array.from(flow, (p) => p.pos) }, frames: null };
        tr.runs = [r, run]; app.doc.ghosts = [...app.doc.ghosts, { ...tr.ghostOf(run, true), name: '#2 Flow field' }];
      });
      await s.click('[data-testid="run-row"] [data-ctl="run"]');
    },
    crop: async (s) => { const a = await s.box('.tk'), f = await s.box('.foot'); return { ...a, h: f.y + f.h + 8 - a.y }; }, pad: 0,
    marks: (() => {
      const row = (k) => `[data-testid="run-row"] >> nth=${k} >> `;
      return [{ on: ['[aria-label="Group runs"]', 'text=every shot'], label: 'The order of the list, and every shot', side: 't' }, { on: row(0) + '[data-ctl="run eye"]', label: 'The eye', side: 'l' }, { on: row(0) + '[data-ctl="run color"]', label: 'The color', side: 't', to: [0.3, 0.15] },
        { on: row(0) + '.gname', label: 'The name', side: 't', to: [0.72, 0.5] }, { on: row(1) + 'text=Use here', label: 'Where it plays, or Use here', side: 'l', to: [-0.18, 0.5] }, { on: row(0) + '.l2 .k-badge >> nth=0', label: 'The badges', side: 'r', to: [1.02, 0.5] }, { on: row(0) + '.acts', label: 'The buttons of the selected run', side: 'l' }, { on: '.foot', label: 'Bake and Export', side: 'r' }];
    })(),
  },
  'run-row': { size: [1210, 800], tab: 'track', at: 17000, async do(s) { await plain(s, DOCKS); await mix(s); }, crop: ['[data-testid="dock-grip"]', CTL], pad: [2, 4, 6, 4],
    marks: [{ on: '[data-testid="run-controls-label"]', label: 'The run and its shot', side: 't' }, { on: G('reach'), label: 'The reach of a change', side: 't' }, { on: G('src'), label: 'The source', side: 't' }, { on: G('pair'), label: 'A pair of two parts', side: 't' }, { on: G('vs'), label: 'What it is measured against', side: 't' },
      { on: G('fused'), label: 'The mix', side: 't' }, { on: ['[data-testid="level-off"]', '[data-testid="level-knots"]'], label: 'Where the strokes center', side: 't' }, { on: '[data-testid="where-dc"]', label: 'DC', side: 't' }, { on: G('size'), label: 'The size of the strokes', side: 't' }] },
  'run-controls': { size: [1210, 800], tab: 'track', at: 17000, async do(s) { await plain(s, DOCKS); await mix(s); }, crop: [STRIP, CTL], pad: [0, 0, 6, 0],
    marks: [{ on: STRIP, label: 'A piece on the run strip', side: 't', to: [0.5, 0.5] }, { on: '[data-testid="dock-grip"]', label: 'The six dots', side: 'b' }, { on: '[data-testid="run-controls-label"]', label: 'The number of the run', side: 'b' }, { on: G('reach'), label: 'Reach', side: 'b' }, { on: G('src'), label: 'The source', side: 'b' }, { on: G('pair'), label: 'Pair', side: 'b' },
      { on: G('vs'), label: 'vs', side: 'b' }, { on: G('fused'), label: 'mix', side: 'b' }, { on: ['[data-testid="level-off"]', '[data-testid="level-knots"]'], label: 'where', side: 'b' }, { on: '[data-testid="where-dc"]', label: 'DC', side: 'b' }, { on: '[data-testid="where-attack"]', label: 'attack', side: 'b' }, { on: G('size'), label: 'size', side: 'b' }] },
  // tracking-reference.md, "Track every action": an action for each of four shots, and the run cut down to the first
  'track-plan': {
    size: [820, 900], tab: 'track', at: 17000,
    async do(s) {
      await plain(s); await store(s);
      await s.ev(() => {
        const d = app.doc, [a, b, c] = d.shots, r = tr.runs[0], cut = (s, t0, t1) => ({ ...s, start_ms: t0, end_ms: t1 }), act = d.marks.find((m) => m.tag === 'OT1');
        d.fx = []; d.shots = [a, cut(b, 13167, 20100), cut(b, 20100, 27100), c];
        d.marks = [{ ...act, id: 'g1', t0: 0 }, { ...act, id: 'g2', t0: 13167 }, { id: 'g3', kind: 'base', t0: 20100, tag: 'idle' }, { ...act, id: 'g4', t0: 27100 }];
        tr.links = tr.links.slice(0, 1); tr.runs = [{ ...r, range: { start: 0, end: 13167 } }]; d.ghosts = d.ghosts.map((g) => ({ ...g, source: { ...g.source, range: { t0: 0, t1: 13167 } } }));
      });
      await s.cmd('track.plan'); await s.ev(() => document.activeElement?.blur());
    },
    crop: 'dialog:has-text("Track every action")', pad: 0,
  },
  // speed.md, "Read the speed of your own PC"
  'speed-status': {
    size: [1300, 700], tab: 'track', at: 17000,
    async do(s) {
      await plain(s, DOCKS); await store(s);
      await s.ev(() => {
        const be = app.backend, was = be.sidecar; be.sidecar = (r, o) => (r.cmd === 'track' ? new Promise(() => {}) : was.call(be, r, o));
        tr.job('track', { cmd: 'track' }, { range: { t0: 13167, t1: 27100 } });
      });
      await s.wait(500);
      await s.ev(() => { tr.progress = { done: 430, total: 1000, stage: 'inference', rate: 0.1005, range: -1, ranges: 0, where: null, at: null }; tr.sayClock(); });
    },
    crop: ['[data-testid="status-track-speed"]', '.sb .task'], pad: [0, 8, 0, 12],
  },
  'live-action-switch': {
    size: [1000, 800], tab: 'shots',
    async do(s) { await plain(s); await s.click('text=Live action'); await s.click('text=Moving'); },
    crop: '.scp section.top', pad: 0,
  },
  // tracking.md, "Shots that miss a part": the channels of the sample's run, with one part lost for a while, and an action over shot 3 that asks for a hand
  'missing-part': {
    size: [1000, 700], tab: 'track', view: [13167, 46000], at: 0,
    async do(s) {
      await plain(s, DOCKS, ['timeline.overview']); await bare(s); await store(s);
      await s.ev(() => {
        const r = tr.runs[0], ch = { ...r.channels }, n = ch.sem_c1_torso2_n, t = [...n.t];
        ch.sem_hips_n = { ...n, t, v: t.map((x) => (x > 13167 && x < 27100 ? (x > 16700 && x < 20000 ? 0 : 1) : 0)) };
        tr.runs = [{ ...r, channels: ch }];
        app.doc.marks = app.doc.marks.flatMap((m) => (m.id === 'mk4bdam' ? [m, { id: 'guide', kind: 'base', t0: 27100, tag: 'HA1', path: { act: 'HA1', gp: 'penis', gw: 'c2', rp: 'hand', rw: 'c1' } }] : [m]));
      });
    },
    crop: [RULER, '[data-lane="timeline.scenes"], [data-row="timeline.scenes"]'], pad: 0,
  },
  // timeline.md, "The loop bar": the five equal pats at the start
  'loop-bar': {
    size: [900, 700], tab: 'refine', view: [0, 7400], at: 0,
    async do(s) {
      await plain(s, DOCKS, ['timeline.overview', 'timeline.fx']); await bare(s);
      await s.ev(() => { app.doc.ghosts = app.doc.ghosts.map((g) => ({ ...g, visible: false })); });
      await s.ev(() => app.transact('Loop', () => { app.doc.loops = [{ id: 'guide1', t0: 600, t1: 1500, tiledTo: 5100 }]; }));
    },
    crop: [RULER, LANE], pad: 0,
  },
  // tracking-reference.md, "Size": shot 3 as the app plays it with each of the choices
  'size-modes': {
    size: [1240, 900], tab: 'track', at: 30000, view: [27100, 44400],
    async do(s) {
      await plain(s); await bare(s);
      const W = 760, H = 84, X = (t) => ((t - 27100) / 16900) * W, Y = (p) => 8 + (1 - p / 100) * (H - 16), rows = [], agc = `${CTL} [data-testid="size-agc"]`, read = () => s.ev(() => app.script.filter((p) => p.at >= 27100 && p.at <= 44000).map((p) => [p.at, p.pos]));
      await s.click(agc); await s.wait(700);   // the sample has it on
      rows.push(['As tracked', curvePath(await read(), X, Y)]);
      for (const m of ['ott', 'comp', 'agc']) { await s.click(`${CTL} [data-testid="size-${m}"]`); await s.wait(700); rows.push([m, curvePath(await read(), X, Y)]); }
      await s.ev(([rows, W, H, lines]) => {
        const at = document.createElement('div');
        at.id = 'modes'; at.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999;display:grid;gap:12px;padding:14px;background:var(--bg)';
        at.innerHTML = rows.map(([name, d]) => `<div style="display:grid;grid-template-columns:96px ${W}px;align-items:center"><b style="font:500 15px 'Chakra Petch';color:var(--tx-hi)">${name}</b><svg width="${W}" height="${H}" style="background:var(--bg-sunken)">${lines.map((y) => `<path d="M0 ${y}H${W}" stroke="var(--line-2)"/>`).join('')}<path d="${d}" fill="none" stroke="var(--series-sky)" stroke-width="2.25" stroke-linejoin="round"/></svg></div>`).join('');
        document.body.append(at);
      }, [rows, W, H, [0, 50, 100].map(Y)]);
    },
    crop: '#modes', pad: 0,
  },
  // acts.md, "How to read each act"
  'two-parts-distance': {
    diagram(d) {
      const at = [[300, 100], [900, 74], [1500, 26], [2100, 0]], W = 800, X = (t) => 34 + (t / 2400) * (W - 34), H = 176, L = 110, Y = (p) => H + 9 + (1 - p / 100) * (L - 18);
      const panel = ([t, pos]) => { const b = 40, a = 74 + pos * 0.56; return `<g transform="translate(${X(t)} 0)"><rect x="-22" y="${a - 34}" width="44" height="68" rx="22" fill="var(--tx-hi)"/><rect x="-34" y="4" width="68" height="72" rx="10" fill="#6f8fb4" stroke="var(--bg)" stroke-width="2"/>
        <path d="M0 ${b}V${a}" stroke="#14100c" stroke-width="2.5"/><circle cy="${a}" r="5" fill="#14100c"/><circle cy="${b}" r="5" fill="#14100c"/><path d="M0 ${a + 40}V${Y(pos) - 7}" stroke="var(--highlight)" stroke-width="1.5" stroke-dasharray="4 4"/></g>`; };
      const lane = d.lane({ w: W, h: L, t: [0, 2400], line: [{ at: 0, pos: 83 }, { at: 300, pos: 100 }, { at: 2100, pos: 0 }, { at: 2400, pos: 17 }], dots: at.map(([t, pos]) => ({ at: t, pos })) });
      return `<div style="position:relative;box-sizing:content-box;width:${W}px;padding:14px;background:var(--bg)"><div style="height:${H}px"></div>${lane}<svg width="${W}" height="${H + L}" style="position:absolute;left:14px;top:14px;overflow:visible">${at.map(panel).join('')}</svg></div>`;
    },
  },
  // fix-tracking.md, quick-start.md, how-it-works.md, good-script.md
  directions: {
    diagram(d) {
      const t0 = 24000, t1 = 26900, W = 1000, fw = 240, fh = 135, half = 25690, X = (t) => ((t - t0) / (t1 - t0)) * W;
      const script = json('.funscript').actions, i0 = script.findIndex((p) => p.at >= t0), line = script.slice(i0 - 3, script.findIndex((p) => p.at > t1) + 3), over = (s) => s.map((p) => ({ at: p.at, pos: 100 - p.pos }));
      const part = (a, b) => Array.from({ length: 201 }, (_, i) => a + ((b - a) * i) / 200).map((at) => ({ at, pos: curveAt(line, at) }));   // the curve itself in small steps: a cut changes nothing on it
      const first = part(t0, half), second = over(part(half, t1)), bad = 'var(--bad, #ff6b6b)';
      const pics = [[24632, 'up'], [25085, 'down'], [26313, 'up'], [26709, 'down']].map(([t, word], k) => ({ t, word, x: 125 + 250 * k, src: 'data:image/jpeg;base64,' + execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t / 1000), '-i', SAMPLE + '.mp4', '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '3', '-f', 'mjpeg', '-'], { maxBuffer: 1 << 25, windowsHide: true }).toString('base64') }));
      const h = 88, lane = (title, o) => d.lane({ w: W, h, t: [t0, t1], title, scale: false, ...o }), top = fh + 46, step = h + 22 + 14;
      return `<div style="position:relative;box-sizing:content-box;width:${W}px;padding:12px;background:var(--bg);font:500 15px 'Chakra Petch';color:var(--tx-hi)"><div style="position:relative;height:${top}px">
        ${pics.map((p) => `<img src="${p.src}" style="position:absolute;left:${p.x - fw / 2}px;top:0;width:${fw}px;height:${fh}px">`).join('')}</div>
        <div style="display:grid;gap:14px">${lane('Right', { line })}${lane('Upside down', { line: over(line), color: bad })}${lane('Turned over halfway', { line: first, more: [{ script: second, color: bad, width: 2.25 }] })}</div>
        <svg width="${W}" height="${top + 3 * step}" style="position:absolute;left:12px;top:12px">${pics.map((p) => `<path d="M${p.x} ${fh}V${fh + 10}L${X(p.t)} ${top - 4}${[0, 1, 2].map((k) => `M${X(p.t)} ${top + k * step + 22}v${h}`).join('')}" fill="none" stroke="var(--highlight)" stroke-opacity=".75" stroke-width="1.5"/>`).join('')}</svg></div>`;
    },
  },
};
