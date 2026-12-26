// Painting and repair: painting.md, fix-tracking.md, the cuts of animation.md and the cutaways of timeline.md.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const truth = JSON.parse(readFileSync(new URL('../sample/truth.json', import.meta.url), 'utf8')), seed = (frame) => truth.seeds.find((s) => s.frame === frame).groups;
const LANE = ':is([data-row="lanes"], [data-lane="lanes"])', STRIP = '[data-testid="run-strip"]', STAGE = '[data-testid="video-stage"]', RADIUS = 'tracking.groups.brush', CLIP = fileURLToPath(new URL('../../sample/Pawscript sample.mp4', import.meta.url));
/** A box of the picture, in shares of it. */
const pic = (x0, y0, x1, y1) => async (s) => { const v = await s.box(STAGE + ' video'); return { x: v.x + x0 * v.w, y: v.y + y0 * v.h, w: (x1 - x0) * v.w, h: (y1 - y0) * v.h }; };
/** One real stroke of the brush through these places of the picture. */
async function brush(s, pts, radius) {
  if (radius) await s.ev(([k, r]) => app.settings.set(k, r), [RADIUS, radius]);
  const v = await s.box(STAGE + ' video'), at = ([x, y]) => [v.x + x * v.w, v.y + y * v.h];
  await s.page.mouse.move(...at(pts[0])); await s.page.mouse.down();
  for (const p of pts) await s.page.mouse.move(...at(p), { steps: 3 });
  await s.page.mouse.up(); s.mouse = at(pts.at(-1)); await s.wait(500);
}
/** The rows of a part of truth.json as one stroke, back and forth. */
const zigzag = (rows) => rows.flatMap((r, i) => (i % 2 ? [...r].reverse() : r));
/** Strokes from side to side: [y, x from, x to]. */
const rows = (...r) => zigzag(r.map(([y, a, b]) => [[a, y], [b, y]]));
/** Names the part under the pointer, as step 6 and 7 of painting.md do. */
const name = async (s, who, part) => { await s.key('Shift+A', who); await s.type(part); await s.key('Enter'); };
/** Only the picture between the menus and the timeline: no side docks, no device view. */
const bare = async (s) => { await s.ev(() => { if (app.player.ui.sim) app.commands.run('video.sim'); for (const d of ['left', 'right']) app.layout.toggle(d, false); }); await s.wait(600); };
/** The Groups tool, open on the clip alone. No tagger here: nothing is proposed. */
const tool = async (s) => { await s.ev(() => { const was = app.backend.sidecar; app.backend.sidecar = (r, h) => (r.cmd === 'name_groups' ? Promise.resolve({ result: { blobs: [] }, error: null }) : was(r, h)); }); await bare(s); await s.key('Tab'); await s.wait(1200); };
const rod = async (s, frame) => { const g = seed(frame).c2_penis; await brush(s, zigzag(g.strokes), g.radius); await name(s, '2', 'pen'); };
async function both(s, frame) {
  const g = seed(frame);
  await brush(s, zigzag(g.c1_torso.strokes), g.c1_torso.radius); await name(s, '1', 'tor');
  await rod(s, frame);
}
const open = { open: 'video', tab: 'track', at: 267, size: [1280, 1000] };

/** Frames of the clip in a band above a timeline row (default: the stroke lane), a line from each to its time. [{at, label}] in ms. */
async function frames(s, list, { w = 170, over = LANE } = {}) {
  const lane = await s.box(LANE + ' >> canvas'), row = await s.box(over), xs = []; for (const f of list) xs.push((await s.lane(f.at)).x);
  const pics = list.map((f) => 'data:image/jpeg;base64,' + spawnSync('ffmpeg', ['-v', 'error', '-ss', String((f.at + 5) / 1000), '-i', CLIP, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '3', '-f', 'mjpeg', '-'], { windowsHide: true, maxBuffer: 1 << 26 }).stdout.toString('base64'));
  await s.ev(async ({ x0, x1, y, xs, pics, labels, w }) => {
    const h = Math.round((w * 9) / 16), H = h + 48, at = []; xs.forEach((x, i) => at.push(i ? Math.max(x - w / 2, at[i - 1] + w + 10) : x - w / 2));
    const push = at.reduce((a, x, i) => a + x + w / 2 - xs[i], 0) / at.length, left = at.map((x) => x - push), dx = Math.max(0, x0 - left[0]) - Math.max(0, left.at(-1) + w - x1), box = document.createElement('div'); box.id = 'frames';
    box.style.cssText = `position:fixed;z-index:99;left:0;top:${y - H}px;width:${innerWidth}px;height:${H}px;background:var(--bg)`;
    box.innerHTML = `<svg width="${innerWidth}" height="${H}" style="position:absolute;inset:0">${xs.map((x, i) => `<path d="M${left[i] + dx + w / 2} ${h + 24}L${x} ${H}" stroke="var(--tx-hi)" stroke-width="1.5" fill="none"/>`).join('')}</svg>` + pics.map((p, i) => `<div style="position:absolute;left:${left[i] + dx}px;top:0;width:${w}px;text-align:center;font:500 13px 'Chakra Petch';color:var(--tx-hi)"><img src="${p}" style="display:block;width:${w}px;height:${h}px;margin-bottom:5px">${labels[i]}</div>`).join('');
    document.getElementById('frames')?.remove(); document.body.append(box);
    await Promise.all([...box.querySelectorAll('img')].map((i) => i.decode()));
  }, { x0: lane.x, x1: lane.x + lane.w, y: row.y, xs, pics, labels: list.map((f) => f.label), w });
}
/** The timeline from the scale of the stroke lane to a time: a pair is shown side by side, so each half is narrow. */
const upto = (t, ...on) => async (s) => { const b = await s.box(on), x = (await s.box(LANE + ' >> canvas')).x - 26; return { x, y: b.y, w: (await s.lane(t)).x - x, h: b.h }; };
/** One change of the project (reassigned, never changed in place: the stores are raw). */
const edit = (s, f, a) => s.ev(`(() => { app.transact('Guide', () => (${f})(app.doc, ${JSON.stringify(a ?? null)})); })()`);
/** Without the modifiers and hand edits of the sample, and without Autorange if so asked. */
const plain = (s, auto = false) => edit(s, (d, auto) => { d.fx = []; d.marks = d.marks.filter((m) => m.kind === 'base'); d.finish = { ...d.finish, autorange: auto }; }, auto);
const shot = (s, i, f) => edit(s, `(d) => { d.shots = d.shots.map((x, i) => i === ${i} ? (${f})({ ...x }) : x); }`);
/** Shot i read from the mix alone: no anchor, no depth from the shaft. */
const first = (s, i) => shot(s, i, (x) => { delete x.anchors; x.derives = { run1: { inherit: true, smart: true, fuse: { depth: 'fusion' }, strokes: { level: 'off', range: 'scene' } } }; return x; });
const ROW = (id) => `[data-lane="${id}"], [data-row="${id}"]`;
const ROD = seed(396).c2_penis, away = [29000, 31000];

// ---- the nine faults: the true line of the sample's build-up (or a part of it), and what a bad track makes of it
const wave = Array.from({ length: 13 }, (_, i) => ({ at: 400 * i, pos: i % 2 ? 6 : 94 })), up = (p) => ({ ...p, pos: 100 - p.pos }), T1 = 4800;
const still = [...wave.slice(0, 5), { at: 3600, pos: 94 }, ...wave.slice(10)], small = [44, 30, 52, 28, 48, 34].map((v, i) => ({ at: 1900 + 270 * i, pos: v + 40 }));
const FAULTS = [
  ['Upside down', { line: wave.map(up) }],
  ['Turns over partway', { line: [...wave.slice(0, 6), ...wave.slice(7).map(up)] }],
  ['Too shallow', { line: wave.map((p) => ({ ...p, pos: 50 + p.pos * 0.46 })) }],
  ['Drifts', { line: wave.map((p) => ({ ...p, pos: 4 + p.pos * 0.45 + p.at / 100 })) }],
  ['Jumps at a cut', { line: [...wave.slice(0, 6), { at: 2380, pos: 90 }, { at: 2420, pos: 8 }, ...wave.slice(7).map(up)], spans: [{ t0: 2400, t1: T1, color: 'var(--tx-mut)' }] }],
  ['Moves when nothing happens', { base: still, line: [...wave.slice(0, 5), ...small, ...wave.slice(9)] }],
  ['Flat', { line: [{ at: 0, pos: 60 }, { at: 1500, pos: 52 }, { at: 3300, pos: 58 }, { at: T1, pos: 55 }] }],
  ['Late', { line: wave.map((p) => ({ ...p, at: p.at + 130 })) }],
  ['Half of the strokes', { line: wave.filter((_, i) => i % 4 === 0 || i % 4 === 3).map((p) => p) }],
];

export default {
  // painting.md, "Paint your first shot": the numbers follow the table
  'groups-tool': {
    ...open, size: [1280, 940], crop: [STAGE, '.tbar'], pad: 0,
    async do(s) { await tool(s); await rod(s, 8); await brush(s, zigzag(seed(8).c1_torso.strokes), seed(8).c1_torso.radius); await s.ev(() => app.settings.set('tracking.groups.brush', 0.07)); await s.hover(pic(0.85, 0.78, 0.85, 0.78)); s.ring = s.mouse; s.mouse = null; await s.wait(1000); },   // no mouse: it stays there, and its ring is the pointer
    marks: [{ on: '[data-testid="groups-tools"]', label: 'The tools', side: 'l' }, { on: pic(0.18, 0.36, 0.56, 0.82), label: 'A part with its name', side: 't', to: [0.35, 0.4] }, { on: pic(0.5, 0.13, 0.84, 0.62), label: 'A part without a name', side: 't', to: [0.5, 0.2] },
      { on: async (s) => { const r = 0.07 * (await s.box(STAGE + ' video')).h; return { x: s.ring[0] - r, y: s.ring[1] - r, w: 2 * r, h: 2 * r }; }, label: 'The brush', side: 'r' }, { on: '[data-testid="groups-seeds"]', label: 'The painted frames', side: 'r' },
      { on: async (s) => { const f = await s.box('.tbar button:has-text("Fusion track")'); return { x: f.x - 58, y: f.y, w: f.w + 58, h: f.h }; }, label: 'Groups and Fusion track', side: 'b' }],
  },
  // painting.md, "The card of painted frames"
  'groups-card': {
    ...open, size: [1280, 860], crop: '[data-testid="groups-seeds"]', pad: [0, 0, -20, 4], scale: 3,
    async do(s) { await tool(s); await both(s, 8); await s.seek(27167); await both(s, 815); await s.seek(13200); await s.wait(500); },
  },
  // painting.md, "The part picker": its two top rows; the figure under them is never in a picture
  'part-picker': {
    ...open, crop: ['.gpick .hd', '.gpick .ros'], pad: [4, 4, 4, 4],
    async do(s) { await tool(s); await brush(s, zigzag(seed(8).c2_penis.strokes), seed(8).c2_penis.radius); await s.key('Shift+A', '2'); await s.type('pe'); },
  },
  // painting.md, "Paint a part"
  paint: {
    ...open, at: 13200, size: [1400, 1240], crop: pic(0.26, 0.2, 0.68, 0.98), pad: 0, do: tool,
    pair: {
      'paint-wrong': async (s) => { await brush(s, zigzag(ROD.strokes.map((r) => r.map(([x, y]) => [0.5 + (x - 0.5) * 1.25, y]))), ROD.radius * 1.7); await name(s, '2', 'pen'); },
      'paint-right': async (s) => { await s.hover(pic(0.5, 0.6, 0.5, 0.6)); await s.key('x'); await rod(s, 396); },
    },
  },
  // painting.md, "Pick the frame", and fix-tracking.md, "Track again from a better frame"
  frame: {
    ...open, at: 14667, size: [1400, 1240], crop: pic(0.24, 0.01, 0.76, 0.99), pad: 0, colors: 128, do: tool,
    pair: {
      'frame-wrong': async (s) => { await brush(s, rows([0.24, 0.475, 0.545], [0.285, 0.475, 0.545], [0.33, 0.49, 0.53]), 0.03); await name(s, '2', 'pen'); },
      'frame-right': async (s) => { await s.hover(pic(0.51, 0.28, 0.51, 0.28)); await s.key('x'); await s.seek(13200); await rod(s, 396); },
    },
  },
  // fix-tracking.md, "What the line looks like": the numbers follow the table, 1 to 5 at the left, 6 to 9 at the right
  'fix-symptoms': {
    diagram: (d) => { const cell = ([title, o], i) => `<div id="f${i + 1}" style="grid-area:${(i % 5) + 1}/${i < 5 ? 1 : 2}">${d.lane({ w: 372, h: 78, t: [0, T1], title, base: wave, color: 'var(--highlight)', scale: false, ...o })}</div>`;
      return `<div style="display:grid;grid-template-columns:auto auto;gap:14px 20px;padding:12px;background:var(--bg)">${FAULTS.map(cell).join('')}<div style="grid-area:5/2;align-self:center;font:15px 'Chakra Petch';color:var(--tx-hi);line-height:2"><span style="display:inline-block;width:34px;border-top:2px dashed var(--tx-mut);vertical-align:middle;margin-right:10px"></span>What the picture shows<br><span style="display:inline-block;width:34px;border-top:3px solid var(--highlight);vertical-align:middle;margin-right:10px"></span>What the script plays</div></div>`; },
    marks: FAULTS.map(([label], i) => ({ on: `#f${i + 1}`, label, side: i < 5 ? 'l' : 'r' })),
  },
  // fix-tracking.md, "Too shallow": the steady strokes of shot 2; without the depth of the shaft their deep end is at 33
  'fix-depth': {
    tab: 'track', view: [14050, 20650], at: 14050, size: [1100, 860], crop: upto(17350, '#frames', LANE + ' >> canvas'), pad: 0,
    async do(s) { await plain(s); await first(s, 1); await bare(s); await frames(s, [14667, 15667, 16667].map((at) => ({ at, label: 'Deepest' })), { w: 154 }); },
    pair: { 'fix-depth-wrong': null, 'fix-depth-right': async (s) => { await s.seek(14667); await s.cmd('tracking.shaftHilt'); await s.seek(14050); await s.wait(1200); } },
  },
  // tracking.md, "Anchors": the two marks on the lane, a triangle where a stroke turns (bottom, top) and a diamond that says a depth
  'anchor-marks': {
    tab: 'track', view: [14050, 18450], at: 14050, size: [900, 900], crop: LANE + ' >> canvas', pad: 0,
    async do(s) { await plain(s); await first(s, 1); await bare(s); await s.seek(14667); await s.cmd('tracking.anchorIn'); await s.seek(16167); await s.cmd('tracking.anchorOut'); await s.ev(() => app.transact('A depth mark', () => { app.doc.shots = app.doc.shots.map((x, i) => (i === 1 ? { ...x, anchors: [...x.anchors, { ms: 15100, pos: 100 }] } : x)); })); await s.seek(14050); await s.wait(1200); },
  },
  // fix-tracking.md, "The script jumps at a cut": the points as a track over the wrong cut leaves them
  'fix-cut': {
    tab: 'refine', view: [12500, 16100], at: 12500, size: [1100, 860], crop: upto(14300, '#frames', LANE + ' >> canvas'), pad: 0,
    arrow: { to: async (s) => { const b = await s.lane(s.cut); return { x: b.x - 7, y: b.y + b.h - 7, w: 14, h: 14 }; }, from: 'l' },
    async do(s) { await plain(s); await bare(s); },
    pair: {
      'fix-cut-wrong': async (s) => { s.cut = 13267; await points(s, [[13134, 88], [13200, 30], [13267, 46], [13400, 72], [13634, 8]], 13267); await frames(s, CUT, { w: 154 }); },
      'fix-cut-right': async (s) => { s.cut = 13167; await points(s, [[13167, 92], [13634, 8]], 13167); await frames(s, CUT, { w: 154 }); },
    },
  },
  // fix-tracking.md, "It moves when nothing happens"
  'fix-tremble': {
    tab: 'refine', view: [19200, 27200], at: 19200, size: [1100, 860], crop: upto(23200, '#frames', ROW('timeline.actions'), LANE + ' >> canvas'), pad: 0,
    async do(s) { await plain(s); await bare(s); },
    pair: {
      'fix-tremble-wrong': async (s) => { await points(s, REST.map((p, i) => [20100 + i * 155, p])); await frames(s, HELD, { w: 154, over: ROW('timeline.actions') }); },
      'fix-tremble-right': async (s) => { await points(s, [[20100, 98], [21800, 98]], null, true); await frames(s, HELD, { w: 154, over: ROW('timeline.actions') }); },
    },
  },
  // fix-tracking.md, "It holds when something moves"
  'fix-hatched': {
    tab: 'track', view: [26200, 33200], at: 26200, size: [1100, 860], pointer: true, crop: [ROW('timeline.actions'), STRIP, LANE + ' >> canvas'], pad: 0,
    async do(s) { await cutaway(s, false); const b = await s.box(STRIP); await s.hover({ ...(await s.lane(29700)), w: 0, y: b.y, h: b.h }); await s.wait(1200); },
  },
  // fix-tracking.md, "A question mark on the shot": the sample lost no part, so the run says that one was out of view for two seconds
  'fix-question-mark': {
    tab: 'track', view: [25000, 41000], at: 25000, size: [1100, 860], crop: async (s) => { const b = await s.box([ROW('timeline.actions'), ROW('timeline.scenes')]); return { ...b, w: b.w - 44 }; }, pad: 0,
    arrow: { to: async (s) => { const b = await s.box(ROW('timeline.scenes')); return { ...(await s.lane(33750, 34050)), y: b.y, h: 16 }; }, from: 'l' },
    async do(s) { await plain(s); await s.ev(async () => { const tr = (await import('/src/features/tracking/tracking.svelte.js')).peekTracking(app), r = tr.runs[0], t = [], v = []; for (let x = 27100; x < 46000; x += 100) { t.push(x); v.push(x > 32600 && x < 35200 ? 0 : 1); } tr.patchRun(r.id, { channels: { ...r.channels, sem_c2_penis3_n: { t, v } } }); }); await s.wait(1000); },
  },
  // timeline.md, "Cutaways"
  cutaways: {
    tab: 'track', view: [28000, 36000], at: 28000, size: [1100, 860], crop: upto(32000, ROW('timeline.actions'), STRIP, LANE + ' >> canvas'), pad: 0,
    pair: { 'cutaway-action': (s) => cutaway(s, true), 'cutaway-none': (s) => cutaway(s, false) },
  },
  // animation.md, "Check the cuts"
  'cut-false': {
    tab: 'shots', view: [8000, 12000], at: 9000, crop: async (s) => { const b = await s.box([ROW('timeline.scenes'), ROW('timeline.filmstrip')]), x = 104; return { x, y: b.y, w: (b.x + b.w - x) / 2, h: b.h }; }, pad: 0,
    pair: { 'cut-false-wrong': async (s) => { await s.key('k', 'Escape'); await s.seek(8000); await s.wait(1500); }, 'cut-false-right': async (s) => { await s.seek(10000); await s.cmd('timeline.shot.mergePrev'); await s.key('Escape'); await s.seek(8000); await s.wait(1500); } },
  },
};

/** Shot 3 cut in three, its middle a cutaway, with the action over it or a gap in the actions there. */
async function cutaway(s, act) {
  await plain(s);
  await edit(s, (d, [a, b, act]) => {
    const x = d.shots.filter((q) => q.start_ms < 27100), y = d.shots.find((q) => q.start_ms === 27100) ?? d.shots.at(-1), whole = { ...y, end_ms: 46000 }, { groups: _, ...rest } = whole;
    d.shots = [...x, { ...whole, end_ms: a }, { ...rest, start_ms: a, end_ms: b, cutaway: 'scene' }, { ...rest, start_ms: b }];
    const at = 21800, m = d.marks.find((q) => q.t0 === at);
    d.marks = act ? d.marks : [...d.marks.map((q) => (q === m ? { ...q, t1: a } : q)), { ...m, id: 'mkguide', t0: b }].sort((p, q) => p.t0 - q.t0);
  }, [...away, act]);
  await s.wait(2000);
}
const CUT = [{ at: 13100, label: 'Before the cut' }, { at: 13167, label: 'First new picture' }, { at: 13667, label: 'Fully in' }], HELD = [{ at: 20500, label: 'Held' }, { at: 21400, label: 'Held' }], REST = [98, 78, 96, 70, 92, 74, 98, 72, 94, 80, 96, 98];
/** Hand points in place of a stretch of the script, no run under them; the cut of shot 2 at `cut`; idle: the Idle action stays. */
async function points(s, list, cut = null, idle = false) {
  await edit(s, (d, [list, cut, idle]) => {
    const a = list[0][0], b = list.at(-1)[0]; window.__was ??= { pts: app.script.map((p) => ({ at: p.at, pos: p.pos })), marks: d.marks };
    d.links = { ...d.links, scenes: [] }; d.runRanges = []; d.ghosts = d.ghosts.map((g) => ({ ...g, visible: false }));
    if (cut) d.shots = d.shots.map((x, i) => (i === 0 ? { ...x, end_ms: cut } : i === 1 ? { ...x, start_ms: cut } : x));
    d.marks = window.__was.marks.filter((m) => cut || idle || m.tag !== 'idle');
    d.axes = { ...d.axes, stroke: [...window.__was.pts.filter((p) => p.at < a - 60 || p.at > b + 60), ...list.map(([at, pos]) => ({ at, pos }))].sort((x, y) => x.at - y.at) };
  }, [list, cut, idle]);
  await s.wait(1500);
}
