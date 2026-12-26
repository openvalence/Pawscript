// make.mjs -- builds these fixtures with Pawscript 0.2.1's OWN code (README.md). Not part of the app or the tests.
//   git archive 0a38ef53 | tar -x -C <old>        (0.2.1's source; node_modules of this repo reachable from it)
//   node test/fixtures/released/0.2.1/make.mjs <old>
// Everything is generated here: no footage, no one's project.
import { writeFileSync, readFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLD = resolve(process.argv[2]), OUT = dirname(fileURLToPath(import.meta.url)), DIR = 'C:/clips';
const { createServer } = await import(new URL('file:///' + join(OLD, 'node_modules/vite/dist/node/index.js').replace(/\\/g, '/')));
const server = await createServer({ root: OLD, configFile: join(OLD, 'vite.config.js'), logLevel: 'error', appType: 'custom', optimizeDeps: { noDiscovery: true, include: [], exclude: ['svelte'] }, ssr: { optimizeDeps: { noDiscovery: true, include: [], exclude: ['svelte'] } }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const L = (p) => server.ssrLoadModule(p);
const M = await L('/dev/mock-app.js'), A = await L('/src/app/app.svelte.js'), P = await L('/src/app/project.svelte.js'), PC = await L('/src/app/project-commands.js');
const TB = await L('/src/features/timeline/boot.js'), T = await L('/src/features/timeline/state.svelte.js'), TR = await L('/src/features/timeline/transitions.svelte.js');
const TK = await L('/src/features/tracking/tracking.svelte.js'), RV = await L('/src/features/review/state.svelte.js'), SH = await L('/src/lib/shown.svelte.js');
const CF = await L('/src/features/timeline/commands-fx.js'), FX = await L('/src/lib/fx.js'), FIN = await L('/src/lib/finish.js'), RU = await L('/src/lib/runs.js');
const CS = await L('/src/features/timeline/commands-scenes.js'), ENV = await L('/src/lib/autorange-env.js'), G = await L('/src/lib/graph/index.js'), GC = await L('/src/features/graph/integration/controller.svelte.js');
const DR = await L('/src/features/draft/draft.svelte.js'), DI = await L('/src/features/director/director.svelte.js'), PL = await L('/src/features/timeline/plan.js');

const storage = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
/** Strokes with varying depth and tempo, integer points. */
function strokes(t0, t1, { period = 700, lo = 8, hi = 92, vary = 6 } = {}) {
  const out = [];
  for (let k = 0, t = t0; t <= t1; k++, t += period / 2 + 40 * Math.sin(k * 0.9)) out.push({ at: Math.round(t), pos: Math.round(k % 2 ? hi - vary * (1 + Math.sin(k * 1.7)) : lo + vary * (1 + Math.cos(k * 1.3))) });
  return out;
}
async function open(name, durationMs, { script = null, files = {} } = {}) {
  const be = M.mockBackend({ cow: true }), video = `${DIR}/${name}.mp4`, st = storage();
  be.files.set(video, 'not a real video: ' + name);
  be.mediaProbe = async () => ({ duration_ms: durationMs, has_audio: true, video: { fps: 30, is_vfr: false, display_width: 1280, display_height: 720, frame_count: Math.round(durationMs * 0.03), fps_rational: { num: 30, den: 1 } } });
  for (const [k, v] of Object.entries(files)) be.files.set(`${DIR}/${k}`, v);
  if (script) be.files.set(`${DIR}/${name}.funscript`, JSON.stringify(script));
  const app = A.createApp({ backend: be, storage: st });
  app.toast = (m, k) => { if (k === 'error' || k === 'warn') console.log(`  [${name}] ${k}: ${m}`); };
  app.choose = async ({ choices }) => (choices.find((c) => c.id === 'edit') ?? choices[0])?.id; app.confirm = async () => true;
  app.commands.register(PC.default, 'project');
  app.project = P.createProject(app);
  TB.default(app);
  app.tracking = TK.trackingFor(app); RV.getReview(app); SH.shown.app = app;
  if (!(await app.project.openVideo(video, script ? { mode: 'edit' } : {}))) throw new Error('did not open ' + video);
  return { app, be, st, name, video };
}
/** Commit, Publish, and every file of the project's folder written to <OUT>/<name>/ as 0.2.1 wrote it. */
async function finish({ app, be, name, video }, { commit = null } = {}) {
  app.history.markDirty(); await app.project.flush();
  if (commit) await app.project.commit({ note: commit });
  if (!(await app.project.publish())) throw new Error('publish failed');
  app.transact('Bookmark', () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'bmlast', at: 1000, note: 'after the last Publish' }]; });
  app.history.markDirty(); await app.project.flush();
  const final = FIN.finalAxes(app), out = join(OUT, name);
  rmSync(out, { recursive: true, force: true });
  for (const [p, v] of be.files) {
    if (p === video || p.endsWith('.bak') || p.endsWith('lock.json') || !p.startsWith(DIR + '/')) continue;
    const to = join(out, p.slice(DIR.length + 1));
    mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, v);
  }
  writeFileSync(join(out, 'played.json'), JSON.stringify(Object.fromEntries(Object.entries(final).map(([a, s]) => [a, s.map((x) => [x.at, x.pos])]))) + '\n');
  console.log(name, [...be.files.keys()].filter((p) => p !== video).join(' '), Object.entries(final).map(([a, s]) => `${a}:${s.length}`).join(' '));
  app.project.stopAutosave?.();
}
const fx = (app, kind, t0, t1, params) => { CF.addModifier(app, kind, { t0, t1, params }); return app.doc.fx.find((e) => e.kind === kind && e.t0 === t0); };

// ---- effects: every modifier kind 0.2.1 had, each alone on its own 10 s of the same strokes ----
{
  const D = await open('effects', 200000), { app } = D;
  app.edit('Strokes', 'stroke', strokes(500, 199000));
  const at = (k) => [k * 10000 + 2000, k * 10000 + 8000];
  fx(app, 'orgasm', ...at(0));
  fx(app, 'orgasm', ...at(1), { lo: 10, hi: 55, tremor: 12, mix: 80, envIn: 0.2, envOut: 0.3 }); for (const t of [13000, 14500, 16000]) CF.spurtAtPlayhead(app, t);
  fx(app, 'knotting', ...at(2), { mode: 'cycles' });
  fx(app, 'knotting', ...at(3), { mode: 'single' });
  fx(app, 'knotting', ...at(4), { mode: 'unknot' });
  fx(app, 'knotting', ...at(5), FX.KNOT_PUSH);
  fx(app, 'knotting', ...at(6), FX.KNOT_PULL);
  fx(app, 'knotting', ...at(7));
  fx(app, 'throbbing', ...at(8));
  fx(app, 'throbbing', ...at(9), { period: 900, amount: 20, dir: 'swell', double: 0.5, mix: 60, envOut: 0.5, envTo: 0.2 });
  fx(app, 'idle', ...at(10));
  fx(app, 'shape', ...at(11), { accelIn: 0.5, accelOut: -0.3, dwellTop: 0.2, lo: 20, hi: 80, hiEnd: 60 });
  CF.spurtAtPlayhead(app, 125000, { unlinked: true });
  app.doc.fx = app.doc.fx.map((e) => (e.t0 === 125000 ? { ...e, params: { ...e.params, amount: 40, count: 5, hold: 60, mix: 40 } } : e));
  const m = fx(app, 'throbbing', ...at(13)); app.transact('Mute', () => { app.doc.fx = app.doc.fx.map((e) => (e === m ? { ...e, muted: true, label: 'kept quiet' } : e)); });
  fx(app, 'orgasm', ...at(14), { follow: 0.8 });
  fx(app, 'knotting', ...at(15), { mode: 'single', popAt: 0.6, push: 0.3, knotOut: 25, pullOut: 0 });
  CF.addModifier(app, 'throbbing', { t0: 162000, t1: 162667 });   // a single throb
  await finish(D);
}

// ---- scenes: shots, tags, action regions, chapters, plan, loops, bookmarks, graph, old panels ----
{
  const S = strokes(400, 118000, { period: 800, vary: 12 });
  const D = await open('scenes', 120000, {
    script: { version: '1.0', inverted: false, range: 100, actions: S, metadata: { title: 'A title', creator: 'Someone', license: 'CC0', chapters: [{ name: 'Foreplay', startTime: '00:00:00.000', endTime: '00:00:20.000' }, { name: 'Climax', startTime: '00:01:20.000', endTime: '00:01:35.000' }, { name: 'My part', startTime: '00:01:35.000', endTime: '00:01:50.000' }], bookmarks: [{ name: 'look here', time: '00:00:12.500' }] } },
    files: { 'scenes.roll.funscript': JSON.stringify({ actions: strokes(1000, 60000, { period: 3000, lo: 30, hi: 70 }), inverted: false, range: 100, version: '1.0' }) },
  }), { app } = D, d = app.doc;
  app.transact('Shots', () => { d.scenes = [{ start_ms: 0, end_ms: 120000 }]; });
  for (const t of [20000, 40000, 50000, 60000, 80000, 100000]) CS.structure.splitShot(app, t);
  app.transact('Shot facts', () => { d.scenes = d.scenes.map((s, i) => ({ ...s, ...[{ kind: 'still', tags: ['intro'] }, { tags: ['anal', 'penetration', 'side'], describe: { where: 'anal', what: 'penetration', confidence: 0.8 } }, { tags: ['cutaway'] }, { tags: ['offscreen'], fill: 'timing' },
    { tags: ['oral', 'pov'], sign: -1, camera: [{ t0: 60000, t1: 70000, kind: 'handheld' }] }, { tags: ['internal', 'vaginal', 'penetration'], range: 'deep', tease: true }, { tags: ['outro'] }][i] })); });
  app.transact('Actions', () => { d.acts = [...d.acts, { id: 'a-second', kind: 'act', t0: 25000, t1: 35000, layer: 1, tags: ['oral'], mix: 'ignore', roles: [] }, { id: 'a-pos', kind: 'positioning', t0: 58000, t1: 61000, layer: 0, tags: [] }, { id: 'a-rest', kind: 'rest', t0: 99000, t1: 102000, layer: 0, tags: [] }]; });
  app.transact('Detail', () => { d.scenes = d.scenes.map((s, i) => (i === 1 ? { ...s, detail: { shape: 'free', sens: 30, spans: [{ t0: 22000, t1: 26000, shape: 'turns', sens: 0 }] } } : s)); });
  fx(app, 'orgasm', 82000, 92000); CF.spurtAtPlayhead(app, 88000);
  app.transact('Loops', () => { d.loops = [{ id: 'lp1', t0: 24000, t1: 25600, tiledTo: 30000 }, { id: 'lp2', t0: 104000, t1: 105600 }]; });
  app.transact('Bookmarks', () => { d.bookmarks = [...d.bookmarks, { id: 'bm9', at: 90000, note: 'second mark' }]; });
  app.transact('Plan', () => { d.plan = [{ id: 'sg1', t0: 105000, t1: 112000, kind: 'orgasm', recipe: 'orgasm-pulses', params: {}, locked: true }]; });
  const reg = GC.graphController(app).registry; let g = G.emptyGraph({ name: 'My graph' });
  for (const p of G.PRESETS.slice(0, 1)) { const r = G.applyPreset(g, reg, p); g = r.graph ?? r.g ?? r; }
  app.transact('Graph', () => { d.graphs = [g]; });
  T.tlFor(app).timeMode = 'frames';
  TR.adoptTransitions(d.media.path, [{ kind: 'fade-in', ts: 20000, tm: 20400, f0: 600, f1: 612 }]);
  RV.getReview(app).ignore = { ...RV.getReview(app).ignore, kinds: ['speed'] };
  DR.draftFor(app).describeOn = false; DI.directorFor(app).overrides = { 'climax:0': { answer: 'yes' } };
  app.doc.project = { ...(d.project || { path: null }), extra: { ...(d.project?.extra || {}), assist: { v: 1, answers: { 'q1': 'yes' } }, someonesTool: { keep: 'me' } }, settings: { note: 'kept' }, profileId: 'handy' };
  app.setView({ start: 10000, span: 30000 }); app.player.seek(33000);
  await finish(D, { commit: 'Scenes marked' });
}

// ---- autorange: the finishing pass on, over scenes with tags it reads, with a policy, a hand band and an edge key ----
{
  const D = await open('autorange', 60000), { app } = D, d = app.doc;
  app.edit('Strokes', 'stroke', strokes(400, 59000, { period: 800, vary: 12 }));
  app.transact('Shots', () => { d.scenes = [{ start_ms: 0, end_ms: 60000 }]; });
  for (const t of [20000, 40000]) CS.structure.splitShot(app, t);
  app.transact('Tags', () => { d.scenes = d.scenes.map((s, i) => ({ ...s, tags: [['vaginal', 'penetration'], ['oral'], ['anal', 'penetration']][i], ...(i === 2 ? { range: 'deep' } : {}) })); });
  app.transact('Autorange', () => { d.finish = { autorange: true, policy: { strength: 0.8 }, bands: [{ t0: 22000, t1: 28000, lo: 20, hi: 70, lo1: 10, hi1: 90 }], keys: [{ edge: 'hi', t: 10000, d: -10 }] }; });
  await finish(D);
}

// ---- tracked: a run that plays live, one shot of it baked; flips, anchors, a pair of groups, links, an emptied piece ----
{
  const D = await open('tracked', 60000), { app } = D, d = app.doc, tr = app.tracking, F = 1000 / 30;
  app.transact('Shots', () => { d.scenes = [{ start_ms: 0, end_ms: 60000 }]; });
  for (const t of [15000, 30000, 45000]) CS.structure.splitShot(app, t);
  const poly = [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]];
  app.transact('Groups', () => { d.scenes = d.scenes.map((s, i) => ({ ...s, tags: ['penetration', 'anal'], groups: [{ name: 'c1_hips', poly, t_ms: s.start_ms + 100 }, { name: 'c2_penis', poly: poly.map(([x, y]) => [x + 0.1, y]), t_ms: s.start_ms + 100 }], ...(i === 2 ? { signal: { spans: [{ t0: 32000, t1: 36000, source: 'fused' }] } } : {}) })); });
  const n = 1800, wave = (f, p, a) => 50 + a * Math.sin((2 * Math.PI * f) / p) + 3 * Math.sin(f * 0.37), P0 = 24;
  const pairs = Array.from({ length: n }, (_, f) => [Math.round(f * F), wave(f, P0, 40)]), other = Array.from({ length: n }, (_, f) => [Math.round(f * F), wave(f, P0, 20)]);
  const pts = []; for (let k = 0; 6 + k * 12 < n; k++) pts.push({ at: Math.round((6 + k * 12) * F), pos: k % 2 ? 10 : 90 });
  const cut = [0, 15000, 30000, 45000, 60000], R = RU.makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: { primary: 'auto' }, range: { start: 0, end: 60000 }, roi: null, runs: [], frames: null,
    result: { samples: pairs, points: pts, scenes: cut.slice(0, 4).map((a, i) => ({ start_ms: a, end_ms: cut[i + 1], sign: 1 })), channels: { proj: pairs, fused: other } } });
  tr.runs = [R]; d.ghosts = [tr.ghostOf(R)]; tr.select(R.id);
  for (let i = 0; i < 4; i++) tr.linkScene?.(i, R.id, 'proj');
  app.player.seek(20000); tr.flipAtPlayhead();
  app.player.seek(32000); tr.anchorAt(0);
  console.log('  baked', tr.bake({ shots: [0] }));
  app.player.seek(46000); tr.setAnchor(3, 'in');
  await finish(D, { commit: 'Tracked' });
}

// ---- between: a run over shots with no action on them: an After between two actions, one shown (exposed), one with no tag, and an off-screen shot carried from its neighbors; and a cutaway its own run plays in ----
{
  const D = await open('between', 80000), { app } = D, d = app.doc, tr = app.tracking, F = 1000 / 30, n = 2400;
  app.transact('Shots', () => { d.scenes = [{ start_ms: 0, end_ms: 80000 }]; });
  for (const t of [10000, 20000, 30000, 40000, 50000, 60000, 70000]) CS.structure.splitShot(app, t);
  app.transact('Tags', () => { d.scenes = d.scenes.map((s, i) => ({ ...s, tags: [['anal', 'penetration'], ['after'], ['vaginal', 'penetration'], ['exposed'], [], ['offscreen'], ['oral'], ['oral', 'cutaway']][i] })); });
  const wave = Array.from({ length: n }, (_, f) => [Math.round(f * F), 50 + 38 * Math.sin((2 * Math.PI * f) / 24)]), pts = [];
  for (let k = 0; 6 + k * 12 < n; k++) pts.push({ at: Math.round((6 + k * 12) * F), pos: k % 2 ? 12 : 88 });
  const R = RU.makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: { primary: 'auto' }, range: { start: 0, end: 80000 }, roi: null, runs: [], frames: null,
    result: { samples: wave, points: pts, scenes: Array.from({ length: 8 }, (_, i) => ({ start_ms: i * 10000, end_ms: (i + 1) * 10000, sign: 1 })), channels: { proj: wave } } });
  tr.runs = [R]; d.ghosts = [tr.ghostOf(R)]; tr.select(R.id);
  for (const i of [0, 1, 2, 3, 4, 6, 7]) tr.linkScene?.(i, R.id, 'proj');
  await finish(D);
}

// ---- settings: every setting off its default, rebound keys, a changed layout in two tabs, as 0.2.1's Settings and Layout store them ----
{
  const SE = await L('/src/app/settings.svelte.js'), st = storage(), app = A.createApp({ backend: M.mockBackend(), storage: st }), S = app.settings;
  app.toast = () => {}; app.commands.register(PC.default, 'project'); TB.default(app);
  for (const [k, c] of Object.entries(SE.SCHEMA)) {
    if (/^(layout|keys|onboard|setup|stash)/.test(k)) continue;
    const ch = c.choices?.map((x) => (Array.isArray(x) ? x[0] : x)), d = c.default;
    const v = ch ? ch.findLast((x) => x !== d) : typeof d === 'boolean' ? !d : typeof d === 'number' ? (d + (c.step || 1) <= (c.max ?? Infinity) ? d + (c.step || 1) : d - (c.step || 1)) : typeof d === 'string' ? 'x' : undefined;
    if (v !== undefined) S.set(k, v);
  }
  S.set('keys.preset', 'blender');
  S.set('keys.overrides', { 'fx.spurtAtPlayhead': ['Ctrl+Alt+U'], 'edit.undo': ['Ctrl+Alt+Z'], 'labelling.next': ['J'], 'draft.run': ['F9'], 'timeline.plan.split': [] }); // us-spelling:keep
  S.set('palette.recent', ['fx.spurtAtPlayhead', 'tool.humanise', 'edit.undo']); // us-spelling:keep
  app.mode = 'track'; app.layout.size('timeline', 333); app.layout.setRow('tracking', { height: 210 });
  app.mode = 'refine'; app.layout.size('right', 411); app.layout.toggle('left');
  S.flush();
  writeFileSync(join(OUT, 'settings.json'), JSON.stringify(JSON.parse(st.getItem('pawscript.settings')), null, 1) + '\n');
  console.log('settings', Object.keys(S.values).length);
}

// ---- sample: the CC0 sample project 0.2.1 shipped with (its video and .pawruns are today's sample/ unchanged) ----
{
  const S = 'Pawscript sample', src = join(OLD, 'sample'), out = join(OUT, 'sample'), be = M.mockBackend({ cow: true }), app = A.createApp({ backend: be, storage: storage() });
  for (const x of ['.pawproj', '.funscript']) be.files.set(`${DIR}/${S}${x}`, readFileSync(join(src, S + x), 'utf8'));
  be.files.set(`${DIR}/${S}.pawruns`, new Uint8Array(readFileSync(join(src, S + '.pawruns')))); be.files.set(`${DIR}/${S}.mp4`, 'video');
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => true;
  app.project = P.createProject(app); TB.default(app); app.tracking = TK.trackingFor(app); SH.shown.app = app;
  if (!(await app.project.openProject(`${DIR}/${S}.pawproj`))) throw new Error('the sample did not open');
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  copyFileSync(join(src, S + '.pawproj'), join(out, S + '.pawproj'));
  const f = FIN.finalAxes(app);
  writeFileSync(join(out, 'played.json'), JSON.stringify(Object.fromEntries(Object.entries(f).map(([a, s]) => [a, s.map((x) => [x.at, x.pos])]))) + '\n');
  console.log('sample', f.stroke.length);
  app.project.stopAutosave?.();
}
await server.close();
process.exit(0);
