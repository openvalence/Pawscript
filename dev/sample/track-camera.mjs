// dev/sample/track-camera.mjs -- tracks the clips "camera" and "orbit" (make-clips.mjs) through the app's own code with the real tracker, once
// per way a person may go about it (WAYS), and measures what plays, every source and the corrections against the true stroke (score.mjs). The
// numbers and pictures of the guide's "When the camera moves" and "When the camera circles" come from it:
//
//   node dev/sample/track-camera.mjs --cache <dir> [--dir dev/sample/clips] [--only camera:both,...]
//
// The tracker's answers are kept in --cache by request and replayed, so after one run on the rig (the GPU lock is held only while a track runs)
// it runs anywhere without a graphics card. It writes <cache>/<clip>-<way>.json (parts, frames, scripts: the form dev/guide-stills/hidden.mjs draws):
//   node dev/rig.mjs --fetch "cam-out/**" -- "set PAWTRACK_PY=C:/PawscriptLab/runtime/python-rocm/python.exe&& set PAWTRACK_MODELS=C:/PawscriptLab/Pawscript/trackers&& set SAMPLE_GPU_LOCK=C:/PawscriptLab/gpu-job.lock&& node dev/sample/track-camera.mjs --dir <the clips there> --cache cam-out"
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';
import { seedStrokes } from './make-clips.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = resolve(arg('dir', join(root, 'dev/sample/clips'))), CACHE = resolve(arg('cache', join(DIR, 'camera-cache'))), LOCK = process.env.SAMPLE_GPU_LOCK, PY = process.env.PAWTRACK_PY;
const sha256 = (s) => createHash('sha256').update(s).digest('hex'), log = (...a) => console.log('[camera]', ...a);
mkdirSync(CACHE, { recursive: true });

const ROD = 'c2_penis', SLEEVE = 'c1_torso', BOTH = [ROD, SLEEVE];
/** clip:way -> the parts painted, on which frames, the camera type set before T (none: what Detect says), the action over the clip. flow: the Flow track, nothing painted. */
const WAYS = {
  'camera:flow': { flow: true },
  'camera:sleeve': { parts: [SLEEVE] }, 'camera:sleeveStatic': { parts: [SLEEVE], type: 'static' }, 'camera:sleeveMoving': { parts: [SLEEVE], type: 'moving' },
  'camera:rod': { parts: [ROD] },
  'camera:both': { parts: BOTH }, 'camera:bothStatic': { parts: BOTH, type: 'static' }, 'camera:bothMoving': { parts: BOTH, type: 'moving' }, 'camera:bothAct': { parts: BOTH, type: 'moving', act: 'AN1' },
  'orbit:flow': { flow: true },
  'orbit:sleeve': { parts: [SLEEVE] }, 'orbit:sleeveTurn': { parts: [SLEEVE], type: 'turntable' }, 'orbit:rod': { parts: [ROD] },
  'orbit:both': { parts: BOTH }, 'orbit:bothMoving': { parts: BOTH, type: 'moving' }, 'orbit:bothTurn': { parts: BOTH, type: 'turntable' },
  'orbit:two': { parts: BOTH, frames: [8, 228] , type: 'turntable' }, 'orbit:three': { parts: BOTH, frames: [8, 150, 318], type: 'turntable' }, 'orbit:threeAct': { parts: BOTH, frames: [8, 150, 318], type: 'turntable', act: 'AN1' },
};

let CLIP = null;   // {name, truth, real, video, bytes}
const ms = (f) => Math.round(f * 1000 / CLIP.truth.fps);
async function sidecar(request, h = {}) {
  const file = join(CACHE, `${CLIP.name}-${request.cmd}-${sha256(JSON.stringify(request)).slice(0, 12)}.json`);
  if (existsSync(file)) { const c = JSON.parse(readFileSync(file, 'utf8')); h.onStart?.(); if (c.frames.length) h.onFrames?.(c.frames); return c.answer; }
  if (!PY) { log('not in the cache:', request.cmd); return { result: null, error: 'no tracker here', stderr: '', canceled: false }; }
  const gpu = request.cmd === 'track' && LOCK;
  if (gpu) for (let said = false; ; said = true) { try { writeFileSync(LOCK, `camera clips, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for the card'); await new Promise((r) => setTimeout(r, 200)); } }
  try {
    const frames = [], answer = await run(request, { ...h, onFrames: (b) => { frames.push(...b); h.onFrames?.(b); } });
    if (!answer.error) writeFileSync(file, JSON.stringify({ answer, frames }));
    return answer;
  } finally { if (gpu) unlinkSync(LOCK); }
}
function run(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  onStart?.();
  return new Promise((done) => {
    const p = spawn(PY, ['-m', 'pawtrack.cli'], { cwd: join(root, 'trackers'), windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1' } });
    let result = null, error = null, buf = '', err = ''; const batch = [];
    const line = (l) => { if (!l.trim()) return; const e = parseLine(l); if (e.type === 'frame') return batch.push(e); if (e.type === 'result') { onFrames(batch.splice(0)); result = e; } else if (e.type === 'error') error = e.message; onEvent(e); };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }); p.stderr.on('data', (d) => { err += d; });
    p.stdin.end(JSON.stringify(request).replaceAll(CLIP.video, CLIP.real.replaceAll('\\', '/')));
    p.on('close', (code) => { line(buf); error ||= code || !result ? `exit ${code}: ${err.slice(-400)}` : null; if (error) log(request.cmd, error); done({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}
/** Pearson r of the script and the truth, also of the worst of the clip's five stretches (a script that turns over partway), and the mean error of the script stretched to fit best. */
function fit(pts) {
  const { truth } = CLIP, X = [], Y = truth.pos; for (let f = 0; f < truth.frames; f++) X.push(posAt(pts, f * 1000 / truth.fps));
  const over = (a, b) => { const x = X.slice(a, b), y = Y.slice(a, b), m = (v) => v.reduce((s, q) => s + q, 0) / v.length, mx = m(x), my = m(y); let xy = 0, xx = 0, yy = 0; x.forEach((q, i) => { xy += (q - mx) * (y[i] - my); xx += (q - mx) ** 2; yy += (y[i] - my) ** 2; }); return { r: xy / Math.sqrt(xx * yy || 1), k: xy / (xx || 1), mx, my }; };
  const all = over(0, X.length), part = [0, 1, 2, 3, 4].map((i) => +over(18 + i * 74, 18 + (i + 1) * 74).r.toFixed(2));
  return { r: +all.r.toFixed(3), part, best: +(X.reduce((s, x, i) => s + Math.abs(all.my + all.k * (x - all.mx) - Y[i]), 0) / X.length).toFixed(1) };
}
const say = (pts) => { if (!pts?.length) return 'none'; const f = fit(pts), s = score(CLIP.truth, f.r < 0 ? pts.map(([t, p]) => [t, 100 - p]) : pts); return `r ${f.r}${f.r < 0 ? ' (scored flipped)' : ''} [${f.part.join(' ')}]  off ${s.pos.mae} (p90 ${s.pos.p90}), best scale ${f.best}  turns ${s.matched}/${s.turns} +${s.extra}, ${s.frames.median} fr`; };

const { createServer } = await import('vite'), server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const load = (p) => server.ssrLoadModule(p);
  const [M, P, T, GS, ST, SH, FIN, CA, PT, SS, RP, SEL, RG, SL] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/lib/finish.js',
    '/src/features/timeline/commands-add.js', '/src/features/timeline/paths.js', '/src/features/tracking/signal-store.js', '/src/features/tracking/run-pickers.js', '/src/features/timeline/selection.js', '/src/features/timeline/commands-range.js', '/src/features/timeline/shotlist.js'].map(load));
  for (const way of (arg('only') || Object.keys(WAYS).join()).split(',')) {
    const W = WAYS[way], name = way.split(':')[0], real = join(DIR, name + '.mp4'), bytes = new Uint8Array(readFileSync(real));
    CLIP = { name, real, bytes, video: `C:/Videos/${name}.mp4`, truth: JSON.parse(readFileSync(join(DIR, name + '.json'), 'utf8')) };
    const { truth, video } = CLIP; if (sha256(bytes) !== truth.sha256) throw new Error(`${name}.json is not of this ${name}.mp4`);
    const m = new Map(), be = M.mockBackend({ cow: true, hash: sha256 });
    be.files.set(video, bytes); be.fileFingerprint = async (p) => (p === video ? quick(bytes) : { size: 0, fingerprint: 'q1-0-none' }); be.sidecar = sidecar;
    be.mediaProbe = async () => ({ duration_ms: Math.round(truth.frames * 1000 / truth.fps), has_audio: false, video: { fps: truth.fps, is_vfr: false, display_width: truth.width, display_height: truth.height, frame_count: truth.frames, fps_rational: { num: truth.fps, den: 1 } } });
    const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
    app.toast = (t, k = 'info') => log(`  toast (${k}):`, String(t).split('\n')[0]); app.confirm = async () => true; app.choose = async () => null;
    const tr = app.tracking = T.trackingFor(app); ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
    if (!(await app.project.openVideo(video))) throw new Error('could not open the clip');
    app.mode = 'track'; tr.openVideo(video); await tr.list(); app.settings.set('tracking.stallTimeoutS', 7200);
    // Detect (owner: without the loop search that follows it), as step one says
    const det = await tr.detectScenes({ owner: 'camera' }); if (det.error) app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; });
    log(`== ${way}: ${W.flow ? 'Flow track' : `${W.parts.join(' + ')} on ${(W.frames || [8]).join(', ')}`}${W.type ? `, set to ${W.type}` : ''}${W.act ? `, action ${W.act}` : ''}. Detect: ${app.doc.shots.length} shot(s), camera ${app.doc.shots.map((s) => SL.shotCamera(s) || 'static')}`);
    if (W.type) app.transact('Shot type', () => { app.doc.shots = app.doc.shots.map((_, i, L) => SL.setShotType(L, i, W.type)?.[i] ?? L[i]); });
    if (W.act) CA.applyPick(app, { type: 'base', tag: W.act, path: PT.pathOfAct(W.act), t1: app.doc.media.durationMs }, 0);
    const G = GS.groupsFor(app);
    for (const f of W.parts ? W.frames || [8] : []) {
      const groups = seedStrokes(f, name); app.player.seek(ms(f)); G.toggle(true);
      for (const k of W.parts) { const g = groups[k]; G.disarm(); G.setWho(g.who); G.pickPart(g.part); G.setRadius(g.radius); for (const s of g.strokes) { G.begin(s[0][0], s[0][1], false); for (const q of s.slice(1)) G.move(q[0], q[1]); G.end(); await new Promise((r) => setTimeout(r, 5)); } }
      G.toggle(false);
    }
    SEL.clearSelection(app); app.player.seek(0);
    await (W.flow ? tr.flowPass() : tr.gridFrame());
    const r = tr.runs.at(-1); if (!r || tr.error) { log('failed:', tr.error); continue; }
    const live = () => { SS.rederive(tr); return (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]); };
    const O = { way, clip: name, steps: [], groups: JSON.parse(JSON.stringify(app.doc.shots.flatMap((s) => s.groups || []))), truth: truth.pos, frames: r.frames };
    const put = (label, pts) => { O.steps.push({ label, pts }); return say(pts); }, tryIt = (k) => log(`  ${k}: ${put(k, live())}`);
    log(`  painted: ${app.doc.shots.map((s) => (s.groups || []).map((g) => `${g.name}@${Math.round(g.t_ms)}`).join(' ')).join(' | ')}`);
    log(`  plays ${tr.shotSource(r, 0)}: ${put('T', live())}`);
    const rows = RP.sourceItems(tr, r, 0).flatMap((x) => x.items || [x]).filter((x) => x.peek);
    for (const x of rows) { const c = x.peek.source, s = x.disabled ? null : (tr.pickedScript(c, r.id, 0) || []).map((p) => [p.at, p.pos]); log(`  ${x.label} [${c}]${x.disabled ? ' off: ' + String(x.tip).split('\n')[1] : ' ' + put('source ' + c, s)}`); }
    if (!W.flow) { for (const mode of ['off', 'move', 'zoom']) { tr.setDerive(0, { cam: { mode } }); tryIt(`Camera removal ${mode}`); } tr.setDerive(0, { cam: null }); if (W.parts.length === 1) tr.setSource('flow', r.id, 'row', 0); tryIt('back to the default'); }
    // the corrections: F, then an anchor fully in, then one fully out, then Autorange
    if (fit(live()).r < 0) { app.player.seek(ms(60)); tr.flipAtPlayhead(); tryIt('F'); }
    const deep = truth.turnFrames.filter(([, p]) => p <= 12); app.player.seek(ms(deep[0][0])); tr.anchorAt(0); tryIt('+ Alt+0 on the first deep turn');
    app.player.seek(ms(8)); tr.anchorAt(100); tryIt('+ Alt+Shift+0 on the free frame');
    app.player.seek(ms(deep.at(-1)[0])); tr.anchorAt(0); tryIt('+ Alt+0 on the last deep turn');
    if (W.act) { RG.setAutorange(app, true); tryIt('+ Autorange'); }
    writeFileSync(join(CACHE, `${way.replace(':', '-')}.json`), JSON.stringify(O));
  }
} finally { await server.close(); }
