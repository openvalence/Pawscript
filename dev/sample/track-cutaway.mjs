// dev/sample/track-cutaway.mjs -- the clips "cutaway" and "drawn" (make-clips.mjs) through the app's own code and the real tracker, the way a beginner
// does it and the right way, each measured against the true stroke (score.mjs). The guide's pictures of both are drawn from what it writes
// (draw-cutaway.mjs).
//
//   node dev/sample/track-cutaway.mjs <cutaway | drawn> [--dir dev/sample/clips] --out <dir>       writes <out>/<clip>.json
//
// The tracker's answers are kept in <out>/cache and replayed. On the rig (the GPU lock is held only while the tracker runs):
//   node dev/rig.mjs --fetch "cut-out/**" -- "set PAWTRACK_PY=C:/PawscriptLab/runtime/python-rocm/python.exe&& set PAWTRACK_MODELS=C:/PawscriptLab/Pawscript/trackers&& set SAMPLE_GPU_LOCK=C:/PawscriptLab/gpu-job.lock&& node dev/sample/track-cutaway.mjs drawn --dir <the clips there> --out cut-out"
// The repeated pictures (the app finds them with src-tauri/src/repeats.rs) are worked out here with the same rule, once, where ffmpeg is: --repeats
// writes <dir>/<clip>.repeats.json and ends.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const CLIP = process.argv[2], DIR = resolve(arg('dir', join(root, 'dev/sample/clips'))), REAL = join(DIR, CLIP + '.mp4').replaceAll('\\', '/'), VIDEO = `C:/Videos/${CLIP}.mp4`, REP = join(DIR, CLIP + '.repeats.json');
const truth = JSON.parse(readFileSync(join(DIR, CLIP + '.json'), 'utf8')), ms = (f) => Math.round(f * 1000 / truth.fps), log = (...a) => console.log(`[${CLIP}]`, ...a);

/** repeats.rs: every frame at 160 px gray, held frames are one occurrence, two pictures are the same when no 5 px tile differs by more than 4. */
function repeats() {
  const w = 160, h = 90, n = w * h, buf = spawnSync('ffmpeg', ['-v', 'error', '-i', REAL, '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 28 }).stdout;
  const worst = (a, b) => { const t = new Uint32Array(w * h / 25); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[Math.floor(y / 5) * 32 + Math.floor(x / 5)] += Math.abs(a[y * w + x] - b[y * w + x]); return Math.max(...t) / 25; };
  const reps = [], occ = []; let run = null;
  for (let i = 0; i * n < buf.length; i++) {
    const f = buf.subarray(i * n, (i + 1) * n); let m = 0, v = 0; for (const x of f) m += x / n; for (const x of f) v += (x - m) ** 2 / n;
    if (Math.sqrt(v) < 6) { run = null; continue; }
    if (run && worst(f, run.f) <= 4) { run.o.f1 = i; continue; }
    const d = reps.map((r) => worst(f, r)), k = d.length ? d.indexOf(Math.min(...d)) : -1, r = k >= 0 && d[k] <= 4 ? k : reps.push(f) - 1;
    run = { f, o: { f0: i, f1: i, r } }; occ.push(run.o);
  }
  const buckets = new Map(); for (const o of occ) if (occ.filter((x) => x.r === o.r).length > 1) buckets.set(o.r, [...(buckets.get(o.r) || []), { f0: o.f0, f1: o.f1, t_ms: Math.round(o.f0 * 1e6 / truth.fps) / 1000 }]);
  return { frames: buf.length / n, exact: 4, buckets: [...buckets.values()], transitions: [] };
}
if (process.argv.includes('--repeats')) { const r = repeats(); writeFileSync(REP, JSON.stringify(r)); log(r.buckets.length, 'pictures repeat', r.buckets.map((b) => b.length).join(' ')); process.exit(0); }

const OUT = resolve(arg('out')), CACHE = join(OUT, 'cache'), LOCK = process.env.SAMPLE_GPU_LOCK, PY = process.env.PAWTRACK_PY; mkdirSync(CACHE, { recursive: true });
async function sidecar(request, h = {}, tries = 0) {
  const file = join(CACHE, `${CLIP}-${request.cmd}-${createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 12)}.json`);
  if (existsSync(file)) { const c = JSON.parse(readFileSync(file, 'utf8')); h.onStart?.(); for (const e of c.events || []) h.onEvent?.(e); h.onFrames?.(c.frames); return c.answer; }
  if (!PY) return { result: null, error: `not in the cache: ${request.cmd}`, canceled: false };
  const gpu = ['track', 'suggest_groups'].includes(request.cmd) && request.tracker !== 'flow_field' && LOCK;   // Flow runs on the processor
  if (gpu) for (let said = false; ; said = true) { try { writeFileSync(LOCK, `${CLIP} clip, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for the card'); await new Promise((r) => setTimeout(r, 200)); } }
  try {
    const frames = [], answer = await run(request, { ...h, onFrames: (b) => { frames.push(...b); h.onFrames?.(b); } });
    if (!answer.error) writeFileSync(file, JSON.stringify({ answer, frames }));
    if (!/graphics memory/.test(answer.error || '') || tries > 60) return answer;   // an app window on the rig holds the card: again in a while
  } finally { if (gpu) unlinkSync(LOCK); }
  await new Promise((r) => setTimeout(r, 5000)); return sidecar(request, h, tries + 1);
}
function run(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  onStart?.();
  return new Promise((done) => {
    const p = spawn(PY, ['-m', 'pawtrack.cli'], { cwd: join(root, 'trackers'), windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1' } });
    let result = null, error = null, buf = '', err = ''; const batch = [];
    const line = (l) => { if (!l.trim()) return; const e = parseLine(l); if (e.type === 'frame') return batch.push(e); if (e.type === 'result') { onFrames(batch.splice(0)); result = e; } else if (e.type === 'error') error = e.message; onEvent(e); };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }); p.stderr.on('data', (d) => { err += d; });
    p.stdin.end(JSON.stringify(request).replaceAll(VIDEO, REAL));
    p.on('close', (code) => { line(buf); error ||= code || !result ? `exit ${code}: ${err.slice(-400)}` : null; if (error) log(request.cmd, error); done({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}
/** Pearson r of the script and the truth over frames [a, b). */
function fit(pts, a = 0, b = truth.frames) {
  const X = [], Y = truth.pos.slice(a, b); for (let f = a; f < b; f++) X.push(posAt(pts, f * 1000 / truth.fps));
  const m = (v) => v.reduce((s, x) => s + x, 0) / v.length, mx = m(X), my = m(Y); let xy = 0, xx = 0, yy = 0; X.forEach((x, i) => { xy += (x - mx) * (Y[i] - my); xx += (x - mx) ** 2; yy += (Y[i] - my) ** 2; });
  return Math.round(1000 * xy / Math.sqrt(xx * yy || 1)) / 1000;
}
const ends = [0, ...truth.cuts, truth.frames];
const measure = (pts) => ({ r: fit(pts), shots: ends.slice(0, -1).map((a, i) => { const b = ends[i + 1], skip = [[0, ms(a)], [ms(b), 1e9]], s = score({ ...truth, frames: truth.frames }, pts, { skip }); return { r: fit(pts, a, b), off: s.pos.mae, turns: `${s.matched}/${s.turns} +${s.extra}`, fr: s.frames.median, signed: s.signedFrames }; }), all: score(truth, pts) });

const { createServer } = await import('vite'), server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
const W = {};   // what each way came to
try {
  const load = (p) => server.ssrLoadModule(p), video = new Uint8Array(readFileSync(REAL)), sha256 = (s) => createHash('sha256').update(s).digest('hex');
  if (sha256(video) !== truth.sha256) throw new Error(`${CLIP}.json is not of this ${CLIP}.mp4`);
  const [M, P, T, GS, ST, SH, FIN, CA, PT, SS, SEL, CS, REPS, LA] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/lib/finish.js',
    '/src/features/timeline/commands-add.js', '/src/features/timeline/paths.js', '/src/features/tracking/signal-store.js', '/src/features/timeline/selection.js', '/src/features/timeline/commands-scenes.js', '/src/features/timeline/repeats.svelte.js', '/src/features/timeline/loop-actions.js'].map(load));

  /** A new project of the clip: its cuts found by Detect, its loops with them. o.act: an action over everything; o.paint: the frames to paint on. */
  async function open(name, o = {}) {
    log(`== ${name}`);
    const m = new Map(), be = M.mockBackend({ cow: true, hash: sha256 });
    be.files.set(VIDEO, video); be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' }); be.sidecar = sidecar;
    be.mediaProbe = async () => ({ duration_ms: ms(truth.frames), has_audio: false, video: { fps: truth.fps, is_vfr: false, display_width: truth.width, display_height: truth.height, frame_count: truth.frames, fps_rational: { num: truth.fps, den: 1 } } });
    be.frameRepeats = () => ({ promise: Promise.resolve(JSON.parse(readFileSync(REP, 'utf8'))), cancel() {} });
    const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
    app.said = []; app.toast = (t, k = 'info') => { app.said.push(String(t)); log(`  toast (${k}):`, String(t).split('\n')[0]); }; app.confirm = async () => true; app.choose = async () => null;
    const tr = app.tracking = T.trackingFor(app); ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
    if (!(await app.project.openVideo(VIDEO))) throw new Error('could not open the clip');
    app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; }); app.mode = 'track'; tr.openVideo(VIDEO); await tr.list();
    app.settings.set('tracking.stallTimeoutS', 7200);
    REPS.loadRepeats(app); await new Promise((r) => setTimeout(r, 50));
    if (o.detect !== false) { await tr.detectScenes(); while (tr.loopSearching) await new Promise((r) => setTimeout(r, 50)); }
    if (o.loops === false) app.doc.loops = [];
    log('  shots', app.doc.shots.map((s) => `${s.start_ms}-${s.end_ms}`).join(' '), 'loops', JSON.stringify(app.doc.loops));
    if (o.act) CA.applyPick(app, { type: 'base', tag: o.act, path: PT.pathOfAct(o.act), t1: app.doc.media.durationMs }, 0);
    const G = GS.groupsFor(app);
    for (const seed of truth.seeds.filter((s) => (o.paint || []).includes(s.frame))) {
      app.player.seek(ms(seed.frame)); G.toggle(true);
      for (const g of Object.values(seed.groups)) { G.disarm(); G.setWho(g.who); G.pickPart(g.part); G.setRadius(g.radius); for (const s of g.strokes) { G.begin(s[0][0], s[0][1], false); for (const q of s.slice(1)) G.move(q[0], q[1]); G.end(); await new Promise((r) => setTimeout(r, 5)); } }
      G.toggle(false);
    }
    log('  painted', app.doc.shots.map((s) => (s.groups || []).map((g) => g.name).join('+') || '-').join(' | '));
    SEL.clearSelection(app); app.player.seek(0);
    const live = async () => { await SS.rederive(tr); return (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]); };
    /** What plays now, measured, under a name. */
    const note = async (what) => { const pts = await live(), q = measure(pts); W[`${name}: ${what}`] = { script: pts, ...q, runs: tr.runs.map((r) => r.name), loops: JSON.parse(JSON.stringify(app.doc.loops)), said: app.said.splice(0), points: pts.length }; log(`  ${what}: r ${q.r}  off ${q.all.pos.mae}  turns ${q.all.matched}/${q.all.turns} +${q.all.extra}, ${q.all.frames.median} fr |`, q.shots.map((s) => `r ${s.r} off ${s.off} ${s.turns}`).join(' | ')); return q; };
    /** F on each shot that runs the wrong way, as a person does after watching. */
    const flips = async () => { const q = await note('as tracked'), l = app.doc.shots; for (const [i, s] of q.shots.entries()) if (s.r < -0.2 && truth.cuts.length + 1 === l.length && !l[i].cutaway) { app.player.seek((l[i].start_ms + l[i].end_ms) / 2); tr.flipAtPlayhead(); log(`  F on shot ${i + 1}`); } return note('direction checked'); };
    return { app, tr, note, flips, live };
  }
  const T_ = async (x) => { await x.tr.gridFrame(); if (x.tr.error) throw new Error(x.tr.error); log('  source', x.app.doc.shots.map((_, i) => x.tr.shotSource(x.tr.runs.at(-1), i)).join(' ')); };

  if (CLIP === 'cutaway') {
    const ranges = (x) => log('  pieces', JSON.stringify(x.tr.runRanges.map((r) => [r.run.slice(-3), r.t0, r.t1])));
    const drop = async (x) => {   // the run cut at both ends of the cutaway (Split run here), its middle piece deleted
      const run = x.tr.runRanges[0].run; for (const c of truth.cuts) x.tr.splitRun(x.tr.runRanges.find((r) => r.t0 < ms(c) && r.t1 > ms(c))?.run ?? run, ms(c));
      ranges(x); const p = x.tr.runRanges.find((r) => r.t0 === ms(truth.cuts[0])); if (p) x.tr.removeRange(p.id); ranges(x);
    };
    let x = await open('Flow track', { act: 'OT1' }); await x.tr.flowPass(); await x.flips(); ranges(x);
    CS.structure.cutaway(x.app, [1], true); await x.note('then cutaway');
    await x.tr.flowPass(); ranges(x); await x.note('then cutaway, Flow track again');
    await drop(x); await x.note('then cutaway, its piece deleted');
    x = await open('Flow, cutaway first', { act: 'OT1' }); CS.structure.cutaway(x.app, [1], true); await x.tr.flowPass(); await x.flips(); ranges(x);
    // Flow alone: the end of its piece dragged to the cut, the run used again in the shot after
    x = await open('Flow, trimmed around the cutaway', { act: 'OT1' }); await x.tr.flowPass(); CS.structure.cutaway(x.app, [1], true);
    { const r = x.tr.runRanges[0]; x.tr.moveRangeEnd(r.id, 1, ms(truth.cuts[0])); x.tr.useRun(r.run, ms(truth.cuts[1]), ms(truth.frames)); ranges(x); await x.flips(); }
    x = await open('T', { act: 'OT1', paint: [8, 288] }); await T_(x); await x.flips(); ranges(x);
    x.tr.setSource('flow', x.tr.runs.at(-1).id, 'row', 2); await x.note('shot 3 plays flow'); x.tr.setSource('fused', x.tr.runs.at(-1).id, 'row', 2);
    CS.structure.cutaway(x.app, [1], true); await x.note('then cutaway');
    await x.tr.gridFrame(); ranges(x); await x.note('then cutaway, T again');
    await drop(x); await x.note('then cutaway, its piece deleted');
    x = await open('Flow, cutaway, T', { act: 'OT1', paint: [8, 288] }); await x.tr.flowPass(); CS.structure.cutaway(x.app, [1], true); await T_(x); await x.flips(); ranges(x);
    { const p = x.tr.runRanges.find((r) => r.t0 === ms(truth.cuts[0])); if (p) x.tr.removeRange(p.id); ranges(x); await x.note("Flow's piece deleted"); }
    x = await open('T, cutaway first', { act: 'OT1', paint: [8, 288] }); CS.structure.cutaway(x.app, [1], true); await T_(x); await x.flips(); ranges(x);
    for (const c of ['flow', 'fused']) { x.tr.setSource(c, x.tr.runs.at(-1).id, 'row', 2); await x.note(`shot 3 plays ${c}`); }
    x.tr.setSource('flow', x.tr.runs.at(-1).id, 'row', 2); await x.live(); const marks = x.app.doc.marks; x.app.doc.marks = []; await x.note('no action over it');
    CS.structure.cutaway(x.app, [1], false); x.app.doc.marks = marks; await x.note('not a cutaway');
    x = await open('T, then cutaway, run deleted, T', { act: 'OT1', paint: [8, 288] }); await T_(x); CS.structure.cutaway(x.app, [1], true); x.tr.removeRun(x.tr.runs.at(-1).id); await T_(x); await x.flips(); ranges(x);
    x = await open('T, no cuts', { act: 'OT1', paint: [8], detect: false }); await T_(x); await x.flips();
  } else {
    let x = await open('Flow track', { act: 'OT1' }); await x.tr.flowPass(); await x.flips();
    x = await open('T, no loop', { act: 'OT1', paint: [0], loops: false }); await T_(x); await x.flips();
    x.tr.setHeld(0, false); await x.note('Drawings as tracked'); x.tr.setHeld(0, true);
    // a loop marked by hand over the first pass that is whole (frames 30 to 60), then Ctrl+L; and one that is a frame, a drawing too long
    for (const n of [30, 31, 33, 27]) { const s = x.app.doc.axes; x.app.doc.loops = [{ id: 'hand', t0: ms(30), t1: ms(30 + n) }]; await LA.tileLoop(x.app, 'hand'); await x.note(`L over ${n} frames, Ctrl+L`); x.app.doc.axes = s; x.app.doc.loops = []; await x.live(); }
    x = await open('T, loop found', { act: 'OT1', paint: [0] }); await T_(x); await x.flips();
    for (const l of x.app.doc.loops) { const a = LA.avgState(x.app, l); log('  loop', a && [a.on, a.why].join(' ')); }
  }
  writeFileSync(join(OUT, CLIP + '.json'), JSON.stringify(W)); log('wrote', join(OUT, CLIP + '.json'));
} finally { await server.close(); }
process.exit(0);
