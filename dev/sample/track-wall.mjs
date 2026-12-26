// dev/sample/track-wall.mjs -- tracks the clip "wall" (make-wall.mjs) through the app's own code with the real tracker, once per way to paint it,
// and measures every source the Source menu offers against the true stroke (score.mjs):
//
//   node dev/sample/track-wall.mjs [--dir dev/sample/clips] [--cache <dir>] [--only rod,both,...]
//
// On the rig (the GPU lock is held only while the tracker runs); with --cache the tracker's answers are kept there and replayed:
//   node dev/rig.mjs --fetch "wall-out/**" -- "set PAWTRACK_PY=C:/PawscriptLab/runtime/python-rocm/python.exe&& set PAWTRACK_MODELS=C:/PawscriptLab/Pawscript/trackers&& set SAMPLE_GPU_LOCK=C:/PawscriptLab/gpu-job.lock&& node dev/sample/track-wall.mjs --dir <the clips there> --cache wall-out"
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = resolve(arg('dir', join(root, 'dev/sample/clips'))), CACHE = arg('cache') && resolve(arg('cache')), REAL = join(DIR, 'wall.mp4'), VIDEO = 'C:/Videos/wall.mp4', LOCK = process.env.SAMPLE_GPU_LOCK, PY = process.env.PAWTRACK_PY;
const truth = JSON.parse(readFileSync(join(DIR, 'wall.json'), 'utf8')), ms = (f) => Math.round(f * 1000 / truth.fps), log = (...a) => console.log('[wall]', ...a);
if (CACHE) mkdirSync(CACHE, { recursive: true });

/** The ways: the parts painted (of truth.seeds), the action, the painted frame's index, part = Track part on it instead of Fusion track. */
const WAYS = {
  rod: { parts: ['c2_penis'] }, rodAct: { parts: ['c2_penis'], act: 'MO1' }, rodPart: { parts: ['c2_penis'], ctrlT: 'c2_penis' },
  both: { parts: ['c2_penis', 'c1_torso'] }, bothAct: { parts: ['c2_penis', 'c1_torso'], act: 'AN1' }, bothHead: { parts: ['c2_penis', 'c1_torso'], act: 'MO1', head: true }, bothLate: { parts: ['c2_penis', 'c1_torso'], act: 'AN1', seed: 1 },
  wall: { parts: ['c2_penis', 'c1_torso', 'c2_torso'] }, sleeve: { parts: ['c1_torso'] },
};

let way = '', calls = 0;
async function sidecar(request, h = {}) {
  const file = CACHE && join(CACHE, request.cmd === 'track' ? `${way}-${calls++}.json` : `${request.cmd}.json`);   // (every other question has one answer here)
  if (file && existsSync(file)) { const c = JSON.parse(readFileSync(file, 'utf8')); h.onStart?.(); h.onFrames?.(c.frames); return c.answer; }
  for (let i = 0; ; i++) {
    if (request.cmd === 'track' && LOCK) for (let said = false; ; said = true) { try { writeFileSync(LOCK, `wall clip, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for the card'); await new Promise((r) => setTimeout(r, 300)); } }
    let frames = [], answer; try { answer = await run(request, { ...h, onFrames: (b) => frames.push(...b) }); } finally { if (request.cmd === 'track' && LOCK) unlinkSync(LOCK); }
    if (i < 8 && /OutOfVram|graphics memory|GPU memory/.test(JSON.stringify(answer))) { log('another program fills the card, once more'); await new Promise((r) => setTimeout(r, 5000)); continue; }
    h.onFrames?.(frames); if (file && !answer.error) writeFileSync(file, JSON.stringify({ request, answer, frames }));
    return answer;
  }
}
function run(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  onStart?.();
  return new Promise((done) => {
    const p = spawn(PY, ['-m', 'pawtrack.cli'], { cwd: join(root, 'trackers'), windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1' } });
    let result = null, error = null, buf = '', err = ''; const batch = [];
    const line = (l) => { if (!l.trim()) return; const e = parseLine(l); if (e.type === 'frame') return batch.push(e); if (e.type === 'result') { onFrames(batch.splice(0)); result = e; } else if (e.type === 'error') error = e.message; onEvent(e); };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }); p.stderr.on('data', (d) => { err += d; });
    p.stdin.end(JSON.stringify(request).replaceAll(VIDEO, REAL.replaceAll('\\', '/')));
    p.on('close', (code) => { line(buf); error ||= code || !result ? `exit ${code}: ${err.slice(-400)}` : null; if (error) log(request.cmd, error); done({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}
/** Pearson r of the script and the truth, and the mean error of the script stretched to fit best: how good the shape is, apart from its scale. */
function fit(pts) {
  const X = [], Y = truth.pos; for (let f = 0; f < truth.frames; f++) X.push(posAt(pts, f * 1000 / truth.fps));
  const m = (v) => v.reduce((s, x) => s + x, 0) / v.length, mx = m(X), my = m(Y); let xy = 0, xx = 0, yy = 0; X.forEach((x, i) => { xy += (x - mx) * (Y[i] - my); xx += (x - mx) ** 2; yy += (Y[i] - my) ** 2; });
  return { r: +(xy / Math.sqrt(xx * yy || 1)).toFixed(3), best: +m(X.map((x, i) => Math.abs(my + (xy / (xx || 1)) * (x - mx) - Y[i]))).toFixed(1) };
}
const say = (pts) => { if (!pts?.length) return 'none'; const f = fit(pts), s = score(truth, f.r < 0 ? pts.map(([t, p]) => [t, 100 - p]) : pts); return `r ${f.r}${f.r < 0 ? ' (scored flipped)' : ''}  off ${s.pos.mae} (p90 ${s.pos.p90}), best scale ${f.best}  turns ${s.matched}/${s.turns} +${s.extra}, ${s.frames.median} fr`; };

const { createServer } = await import('vite'), server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const load = (p) => server.ssrLoadModule(p), video = new Uint8Array(readFileSync(REAL)), sha256 = (s) => createHash('sha256').update(s).digest('hex');
  if (sha256(video) !== truth.sha256) throw new Error('wall.json is not of this wall.mp4');
  const [M, P, T, GS, ST, SH, FIN, CA, PT, SS, RP, SEL] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/lib/finish.js',
    '/src/features/timeline/commands-add.js', '/src/features/timeline/paths.js', '/src/features/tracking/signal-store.js', '/src/features/tracking/run-pickers.js', '/src/features/timeline/selection.js'].map(load));
  for (way of (arg('only') || Object.keys(WAYS).join()).split(',')) {
    const W = WAYS[way], m = new Map(), be = M.mockBackend({ cow: true, hash: sha256 }); calls = 0;
    be.files.set(VIDEO, video); be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' }); be.sidecar = sidecar;
    be.mediaProbe = async () => ({ duration_ms: Math.round(truth.frames * 1000 / truth.fps), has_audio: false, video: { fps: truth.fps, is_vfr: false, display_width: truth.width, display_height: truth.height, frame_count: truth.frames, fps_rational: { num: truth.fps, den: 1 } } });
    const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
    app.toast = (t, k = 'info') => log(`  toast (${k}):`, String(t).split('\n')[0]); app.confirm = async () => true; app.choose = async () => null;
    const tr = app.tracking = T.trackingFor(app); ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
    if (!(await app.project.openVideo(VIDEO))) throw new Error('could not open the clip');
    app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; }); app.mode = 'track'; tr.openVideo(VIDEO); await tr.list();
    if (W.act) CA.applyPick(app, { type: 'base', tag: W.act, path: PT.pathOfAct(W.act), t1: app.doc.media.durationMs }, 0);
    const G = GS.groupsFor(app), seed = truth.seeds[W.seed || 0]; app.player.seek(ms(seed.frame)); G.toggle(true);
    for (const k of W.parts) { const g = seed.groups[k]; G.disarm(); G.setWho(g.who); G.pickPart(W.head && k === 'c1_torso' ? 'head' : g.part); G.setRadius(g.radius); for (const s of g.strokes) { G.begin(s[0][0], s[0][1], false); for (const q of s.slice(1)) G.move(q[0], q[1]); G.end(); await new Promise((r) => setTimeout(r, 5)); } }
    G.toggle(false); app.settings.set('tracking.stallTimeoutS', 7200); SEL.clearSelection(app); app.player.seek(0);
    log(`== ${way}: ${(app.doc.shots[0].groups || []).map((g) => g.name).join(' + ')}${W.act ? `, action ${W.act}` : ''}, painted on frame ${seed.frame}${W.ctrlT ? ', Track part' : ', Fusion track'}`);
    const part = W.ctrlT && tr.paintedParts()[0].name; await (part ? tr.trackPart(part) : tr.gridFrame());
    const r = tr.runs.at(-1); if (!r || tr.error) { log('failed:', tr.error); continue; }
    SS.rederive(tr); const live = () => { SS.rederive(tr); return (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]); };
    log(`  plays ${tr.shotSource(r, 0)}: ${say(live())}`); const W0 = { plays: tr.shotSource(r, 0), script: live(), sources: {} };
    const rows = RP.sourceItems(tr, r, 0).flatMap((x) => x.items || [x]).filter((x) => x.peek);
    for (const x of rows) { const c = x.peek.source, s = x.disabled ? null : (tr.pickedScript(c, r.id, 0) || []).map((p) => [p.at, p.pos]); W0.sources[c] = s; log(`  ${x.label} [${c}]${x.disabled ? ' off: ' + String(x.tip).split('\n')[1] : ' ' + say(s)}`); }
    // the app's own controls, one after the other: F if it runs backward, an anchor at the deepest turn, one at the turn out after it; then Shaft and its two marks
    const deep = ms(truth.turnFrames.find(([, p]) => p === 0)[0]), out = ms(truth.turnFrames.find(([f, p]) => ms(f) > deep && p === 88)[0]), at = (t, f) => { app.player.seek(t); f(); }, tryIt = (name) => { const s = live(); W0[name] = s; log(`  ${name}: ${say(s)}`); };
    if (fit(live()).r < 0) { at(ms(60), () => tr.flipAtPlayhead()); tryIt('F'); }
    if (rows.some((x) => x.peek.source === 'shaft' && !x.disabled)) { tr.setSource('shaft', r.id, 'row', 0); tryIt('Shaft'); tr.setShaftMark('out', ms(8)); tr.setShaftMark('hilt', deep); tryIt('Shaft, Alt+1 and Alt+2'); tr.setSource(W0.plays, r.id, 'row', 0); tryIt('back'); }
    at(deep, () => tr.anchorAt(0)); tryIt('Alt+0'); at(out, () => tr.anchorAt(100)); tryIt('Alt+0 and Alt+Shift+0');
    if (CACHE) writeFileSync(join(CACHE, `${way}.scripts.json`), JSON.stringify(W0));
  }
} finally { await server.close(); }
