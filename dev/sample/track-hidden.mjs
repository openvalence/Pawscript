// dev/sample/track-hidden.mjs -- tracks the clips "hidden" and "covered" (make-clips.mjs) through the app's own code with the real tracker, the
// ways a person would try, and measures what plays after every step against the true stroke (score.mjs). The guide's pictures and films of these
// two situations are drawn from what it writes (dev/guide-stills/hidden.mjs).
//
//   node dev/sample/track-hidden.mjs [--dir dev/sample/clips] [--out hidden-out] [--cache <dir>] [--only hidden-flow,covered-once,...]   (--cache: the same track is replayed)
//
// On the rig (the GPU lock is held only while the tracker runs); copy dev/sample/clips/{hidden,covered}.{mp4,json} there first (they are not in git):
//   node dev/rig.mjs --fetch "hidden-out/**" -- "set PAWTRACK_PY=C:/PawscriptLab/runtime/python-rocm/python.exe&& set PAWTRACK_MODELS=C:/PawscriptLab/Pawscript/trackers&& set SAMPLE_GPU_LOCK=C:/PawscriptLab/gpu-job.lock&& node dev/sample/track-hidden.mjs --dir <the clips there>"
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';
import { stateAt, project, seedStrokes } from './make-clips.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = resolve(arg('dir', join(root, 'dev/sample/clips'))), OUT = resolve(arg('out', join(root, 'hidden-out'))), LOCK = process.env.SAMPLE_GPU_LOCK, PY = process.env.PAWTRACK_PY, FPS = 30;
const ms = (f) => Math.round(f * 1000 / FPS), log = (...a) => console.log('[hidden]', ...a);
const CACHE = arg('cache') && resolve(arg('cache')); if (CACHE) mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** Paint of a beginner on the clip "hidden": the panel, where the shaft would be. */
const PANEL = { who: 'c2', part: 'penis', radius: 0.05, strokes: [-0.5, 0, 0.5].map((x) => Array.from({ length: 7 }, (_, i) => project(stateAt('hidden', 8 / FPS), [x, 0.55 + i * 0.24, 1.8]).map((v) => +v.toFixed(4)))) };
/** Each way: the clip and what is done on it, in order. x: the app's own steps (see `steps` below). */
const WAYS = {
  'hidden-flow': ['hidden', async (x) => { await x.flow(); }],
  'hidden-none': ['hidden', async (x) => { await x.T(); }],
  'hidden-panel': ['hidden', async (x) => { await x.paint(8, { c2_penis: PANEL }); await x.T(); }],
  'hidden-panelbody': ['hidden', async (x) => { await x.paint(8, { c2_penis: PANEL, c1_torso: x.seed(0).c1_torso }); await x.T(); }],
  'hidden-lower': ['hidden', async (x) => { await x.paint(8, { c2_torso: x.seed(0).c2_torso }); await x.T(); }],
  'hidden-upper': ['hidden', async (x) => { await x.paint(8, { c1_torso: x.seed(0).c1_torso }); await x.T(); }],
  'hidden-both': ['hidden', async (x) => { await x.paint(8, x.seed(0)); await x.T(); await x.anchors(); }],
  'hidden-act': ['hidden', async (x) => { x.act('AN1'); await x.paint(8, x.seed(0)); await x.T(); await x.autorange(); await x.anchors(); }],
  'covered-flow': ['covered', async (x) => { await x.flow(); }],
  'covered-none': ['covered', async (x) => { await x.T(); }],
  'covered-rod': ['covered', async (x) => { await x.paint(8, { c2_penis: x.seed(0).c2_penis }); await x.T(); }],
  'covered-part': ['covered', async (x) => { await x.paint(8, { c2_penis: x.seed(0).c2_penis }); await x.part(); }],
  'covered-once': ['covered', async (x) => { await x.paint(8, x.seed(0)); await x.T(); await x.paint(348, x.seed(1)); await x.T('second frame + T'); await x.anchors(); }],
  'covered-cut': ['covered', async (x) => { x.act('AN1'); await x.paint(8, x.seed(0)); await x.T(); await x.cutaway(6200, 8600); await x.anchors(); }],
  'covered-use': ['covered', async (x) => { x.act('AN1'); await x.flow(); await x.paint(8, x.seed(0)); await x.T(); x.use(6200, 8600); }],
  'covered-timing': ['covered', async (x) => { x.act('AN1'); await x.paint(8, x.seed(0)); await x.T(); x.source('flow'); }],
  'covered-near': ['covered', async (x) => { x.act('AN1'); await x.paint(8, x.seed(0)); await x.T(); await x.paint(258, 258); await x.T('second frame + T'); await x.cutaway(6200, 8600); }],
  'covered-late': ['covered', async (x) => { await x.paint(348, x.seed(1)); await x.T(); }],
};

async function sidecar(request, h = {}) {
  const file = CACHE && request.cmd === 'track' && join(CACHE, createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 16) + '.json'), gpu = request.cmd === 'track' && LOCK;
  if (file && existsSync(file)) { const c = JSON.parse(readFileSync(file, 'utf8')); h.onStart?.(); h.onFrames?.(c.frames); return c.answer; }
  if (gpu) for (let said = false; ; said = true) { try { writeFileSync(LOCK, `hidden / covered clips, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for the card'); await new Promise((r) => setTimeout(r, 1000)); } }
  const frames = [];
  try { const answer = await run(request, { ...h, onFrames: (b) => { frames.push(...b); h.onFrames?.(b); } }); if (file && !answer.error) writeFileSync(file, JSON.stringify({ answer, frames })); return answer; } finally { if (gpu) unlinkSync(LOCK); }
}
let REAL = '', VIDEO = '';
function run(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  onStart?.();
  return new Promise((done) => {
    const p = spawn(PY, ['-m', 'pawtrack.cli'], { cwd: join(root, 'trackers'), windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1' } });
    let result = null, error = null, buf = '', err = ''; const batch = [];
    const line = (l) => { if (!l.trim()) return; const e = parseLine(l); if (e.type === 'frame') return batch.push(e); if (e.type === 'result') { onFrames(batch.splice(0)); result = e; } else if (e.type === 'error') error = e.message; onEvent(e); };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }); p.stderr.on('data', (d) => { err += d; });
    p.stdin.end(JSON.stringify(request).replaceAll(JSON.stringify(VIDEO).slice(1, -1), REAL.replace(/\\/g, '/')));
    p.on('close', (code) => { line(buf); if (!error && !result) error = `the tracker ended with ${code}: ${err.slice(-600)}`; if (error) log(request.cmd, 'failed:', error); done({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}

const { createServer } = await import('vite'), server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const load = (p) => server.ssrLoadModule(p), sha256 = (s) => createHash('sha256').update(s).digest('hex');
  const [M, P, T, GS, ST, SH, FIN, CA, PT, SS, SEL, CS, RG] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/lib/finish.js',
    '/src/features/timeline/commands-add.js', '/src/features/timeline/paths.js', '/src/features/tracking/signal-store.js', '/src/features/timeline/selection.js', '/src/features/timeline/commands-scenes.js', '/src/features/timeline/commands-range.js'].map(load));
  for (const way of (arg('only') || Object.keys(WAYS).join()).split(',')) {
    const [name, go] = WAYS[way], mem = new Map(), be = M.mockBackend({ cow: true, hash: sha256 });
    REAL = join(DIR, name + '.mp4'); VIDEO = `C:/Videos/${name}.mp4`;
    const video = new Uint8Array(readFileSync(REAL)), truth = JSON.parse(readFileSync(join(DIR, name + '.json'), 'utf8'));
    if (sha256(video) !== truth.sha256) throw new Error(`${name}.json is not of this ${name}.mp4`);
    be.files.set(VIDEO, video); be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' }); be.sidecar = sidecar;
    be.mediaProbe = async () => ({ duration_ms: Math.round(truth.frames * 1000 / FPS), has_audio: false, video: { fps: FPS, is_vfr: false, display_width: truth.width, display_height: truth.height, frame_count: truth.frames, fps_rational: { num: FPS, den: 1 } } });
    const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
    const O = { way, clip: name, said: [], steps: [] };
    app.toast = (t, k = 'info') => { O.said.push(String(t)); log(`  toast (${k}):`, String(t).split('\n')[0]); }; app.confirm = async () => true; app.choose = async () => null;
    const tr = app.tracking = T.trackingFor(app); ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
    if (!(await app.project.openVideo(VIDEO))) throw new Error('could not open the clip');
    app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; }); app.doc.range = null; app.mode = 'track'; tr.openVideo(VIDEO); await tr.list();
    app.settings.set('tracking.stallTimeoutS', 7200);
    log(`== ${way}`);
    const live = () => { SS.rederive(tr); return (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]); };
    const fit = (pts, a = 0, b = truth.frames) => { const X = [], Y = truth.pos.slice(a, b); for (let f = a; f < b; f++) X.push(posAt(pts, ms(f))); const m = (v) => v.reduce((s, x) => s + x, 0) / v.length, mx = m(X), my = m(Y); let xy = 0, xx = 0, yy = 0; X.forEach((x, i) => { xy += (x - mx) * (Y[i] - my); xx += (x - mx) ** 2; yy += (Y[i] - my) ** 2; }); return +(xy / Math.sqrt(xx * yy || 1)).toFixed(3); };
    const off = (pts, a, b) => { let s = 0; for (let f = a; f < b; f++) s += Math.abs(posAt(pts, ms(f)) - truth.pos[f]); return +(s / (b - a)).toFixed(1); };
    /** What plays now, scored; a script that runs the wrong way is turned over with F, as a person does who watches it. */
    const shot = (label) => {
      let pts = live(); const first = fit(pts), flipped = first < -0.2; if (flipped) { app.player.seek(3000); tr.flipAtPlayhead(); pts = live(); }
      const s = pts.length ? score(truth, pts) : null, r = tr.runs.at(-1), L = tr.lostMarks ?? tr.lost ?? null;
      O.steps.push({ label, flipped, r: fit(pts), score: s, pts, lost: L && JSON.parse(JSON.stringify(L)), plays: r && tr.shotSource(r, 0) });
      log(`  ${label}: plays ${r && tr.shotSource(r, 0)}, r ${fit(pts)}${flipped ? ' after F' : ''}, turns ${s?.matched}/${s?.turns} +${s?.extra}, ${s?.frames.median} fr, off ${s?.pos.mae} (p90 ${s?.pos.p90})${name === 'covered' ? `; under the bar (5.8 to 8.4 s) off ${off(pts, 174, 252)}, outside ${off(pts, 0, 174)} / ${off(pts, 252, 420)}` : ''}; marks ${JSON.stringify(L)}`);
    };
    const x = {
      seed: (i) => truth.seeds[i].groups,
      act: (tag) => CA.applyPick(app, { type: 'base', tag, path: PT.pathOfAct(tag), t1: app.doc.media.durationMs }, 0),
      paint: async (frame, groups) => {
        if (typeof groups === 'number') groups = seedStrokes(groups, name);
        const G = GS.groupsFor(app); app.player.seek(ms(frame)); G.toggle(true);
        for (const g of Object.values(groups)) { G.disarm(); G.setWho(g.who); G.pickPart(g.part); G.setRadius(g.radius); for (const s of g.strokes) { if (!G.begin(s[0][0], s[0][1], false)) throw new Error('the brush did not start'); for (const q of s.slice(1)) G.move(q[0], q[1]); G.end(); await new Promise((r) => setTimeout(r, 5)); } }
        G.toggle(false); SEL.clearSelection(app); app.player.seek(0); log(`  painted on ${frame}:`, (app.doc.shots[0].groups || []).map((g) => `${g.name}@${g.t_ms}`).join(' '));
      },
      T: async (label = 'T') => { await tr.gridFrame(); if (tr.error) log('  ERROR', tr.error); shot(label); },
      flow: async () => { await tr.flowPass(); if (tr.error) log('  ERROR', tr.error); shot('Flow track'); },
      part: async () => { await tr.trackPart(tr.paintedParts()[0].name); if (tr.error) log('  ERROR', tr.error); shot('Ctrl+T'); },
      anchors: async () => { const deep = truth.turnFrames.reduce((a, b) => (b[1] < a[1] ? b : a))[0]; app.player.seek(ms(deep)); tr.anchorAt(0); shot('+ Alt+0'); app.player.seek(ms(10)); tr.anchorAt(100); shot('+ Alt+Shift+0'); },
      autorange: async () => { RG.setAutorange(app, true); shot('+ Autorange'); log('  band', JSON.stringify(RG.envOf(app).bandAt(5000))); },
      source: (c) => { tr.setSource(c, tr.runs.at(-1).id, 'row', 0); shot(`source ${c}`); },
      /** A drag along the run piece over [a, b], then Use Flow track. */
      use: (a, b) => { tr.useRun(tr.runs[0].id, a, b); shot(`Flow from ${a} to ${b}`); },
      cutaway: async (a, b) => { app.mode = 'shots'; for (const t of [a, b]) CS.structure.splitShot(app, t); CS.structure.cutaway(app, [1], true); app.mode = 'track'; SEL.clearSelection(app); shot(`cutaway ${a} to ${b}`); },
    };
    await go(x);
    const r = tr.runs.at(-1);
    O.groups = JSON.parse(JSON.stringify(app.doc.shots.flatMap((s) => s.groups || []))); O.truth = truth.pos; if (r) { O.names = Object.keys(r.channels || {}); O.health = Object.fromEntries(Object.entries(r.channels || {}).filter(([k]) => /_n$/.test(k)).map(([k, c]) => [k, [...c.v].map((v) => +(+v).toFixed(2))])); O.frames = r.frames; const fi = tr.fuseInfo?.(0); O.info = fi ? JSON.parse(JSON.stringify({ bodies: fi.bodies, relations: fi.relations })) : null; }
    writeFileSync(join(OUT, way + '.json'), JSON.stringify(O));
  }
} finally { await server.close(); }
process.exit(0);
