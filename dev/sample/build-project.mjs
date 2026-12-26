// dev/sample/build-project.mjs -- builds the sample project (paw-ys3x) the way a person would, through the app's own code
// (headless: the stores under vite's SSR transform, as the tests load them) and the REAL tracker:
//
//   node dev/sample/build-project.mjs [--out sample] [--gb 10] [--points 128]     (SAMPLE_CACHE=<dir>: replay a same track)
//
// sample/Pawscript sample.mp4 (dev/sample/make-clips.mjs) -> open it, cut it at its two hard cuts (K), add its actions (Teasing on the small
// strokes, then Penetration (other part), and Idle where the rod rests outside), paint the rod as Top penis and the sleeve as Bottom torso with
// the Groups brush on one frame of each shot (the strokes come from truth.json's seeds), the Fusion track of the whole video (T: a TAPNext++
// point grid, model auto, and SAM on the rod), the depth from how much of the rod can be seen (the depth chip's shaft), shot 3 on the sleeve's own motion, and Autorange on, flip each shot that runs the wrong way (F: what a person sees by watching; the tracker cannot tell direction), an
// anchor fully in on a deep turn of shot 2 (Alt+0), bake shot 1 (Bake this shot), two strokes of shot 3 set by hand, the modifiers on the passages
// the clip has for them (truth.json's marks: SHAPES below), a commit with a note, Publish (v1). Every name in it is one that can stand in a
// public picture. Writes <out>/Pawscript sample.{pawproj,pawruns,funscript} and .pawhistory/ with relative media paths only (no undo.json: it
// is tied to this build), then prints the score against the true stroke (dev/sample/score.mjs). After it: the hashes it prints go in
// dev/share/privacy-markers.json, the names of the history files in dev/share/export-manifest.txt, and the guide's pictures of the timeline
// (docs/guide/img) show this project.
// The tracker runs through trackers/gpu_lock.py (the machine's VRAM budget); on the rig, which has none, SAMPLE_GPU_LOCK names the lock file
// a track waits for and holds:
//   node dev/rig.mjs --fetch "sample/**" -- "set PAWTRACK_PY=C:/PawscriptLab/runtime/python-rocm/python.exe&& set PAWTRACK_MODELS=C:/PawscriptLab/Pawscript/trackers&& set SAMPLE_GPU_LOCK=C:/PawscriptLab/gpu-job.lock&& node dev/sample/build-project.mjs"
// Nothing else is written.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, unlinkSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = resolve(root, arg('out', 'sample')), GB = arg('gb', '10');
const NAME = 'Pawscript sample', REAL = join(root, 'sample', NAME + '.mp4');
const DIR = 'C:/PawscriptSample', VIDEO = `${DIR}/${NAME}.mp4`, PROJ = `${DIR}/${NAME}.pawproj`;   // the mock's own paths (scrubbed on the way out)
const truth = JSON.parse(readFileSync(join(root, 'dev/sample/truth.json'), 'utf8'));
// PAWTRACK_PY: a worktree (no .venv of its own) names the main checkout's python; the GPU lock and the models are then that checkout's too
const TRACKERS = join(root, 'trackers'), PY = process.env.PAWTRACK_PY || join(TRACKERS, '.venv/Scripts/python.exe'), HOME = join(dirname(PY), '../..'), LOCK = join(HOME, 'gpu_lock.py');
const ms = (f) => Math.round(f * 1000 / truth.fps);
const log = (...a) => console.log('[sample]', ...a);

/** app.backend.sidecar over the real pawtrack (one process per request, through the GPU lock), as src/lib/sidecar.js does
 *  over the shell: stdout lines -> events, frames handed over in batches, stderr lines as log events. */
const CACHE = process.env.SAMPLE_CACHE || '';   // a folder: track answers replayed from it when the request is the same (iterating on the steps after Track)
async function sidecar(request, handlers = {}) {
  if (!CACHE || !['track', 'list'].includes(request.cmd)) return sidecarRun(request, handlers);
  const file = join(CACHE, createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 16) + '.json');
  if (existsSync(file)) {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    handlers.onStart?.();
    for (let i = 0; i < c.frames.length; i += 64) handlers.onFrames?.(c.frames.slice(i, i + 64));
    log(request.cmd, 'answer replayed from', file);
    return c.answer;
  }
  const frames = [];
  const answer = await sidecarRun(request, { ...handlers, onFrames: (b) => { frames.push(...b); handlers.onFrames?.(b); } });
  if (!answer.error) { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, JSON.stringify({ answer, frames })); }
  return answer;
}
const RIG_LOCK = process.env.SAMPLE_GPU_LOCK || '';
async function sidecarRun(request, handlers) {
  if (!RIG_LOCK || request.cmd !== 'track') return sidecarSpawn(request, handlers);
  for (let said = false; ; said = true) {
    try { writeFileSync(RIG_LOCK, `sample project, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for', RIG_LOCK); }
    await new Promise((r) => setTimeout(r, 50));   // short: jobs that take turns leave the lock free for a moment only
  }
  try { return await sidecarSpawn(request, handlers); } finally { unlinkSync(RIG_LOCK); }
}
function sidecarSpawn(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  const req = JSON.parse(JSON.stringify(request).replaceAll(JSON.stringify(VIDEO).slice(1, -1), REAL.replace(/\\/g, '\\\\')));
  try { onStart?.(); } catch { /* a listener never stops the run */ }
  return new Promise((resolve) => {
    const p = spawn(PY, [...(RIG_LOCK ? [] : [LOCK, '--gb', request.cmd === 'track' ? GB : '1', PY]), '-m', 'pawtrack.cli'], { cwd: TRACKERS, windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1', PAWTRACK_MODELS: process.env.PAWTRACK_MODELS || HOME } });
    let result = null, error = null, batch = [], buf = '', ebuf = '', last = 0, t0 = 0;
    const flush = () => { if (batch.length) { const b = batch; batch = []; onFrames(b); } };
    const line = (l) => {
      if (!l.trim()) return;
      const e = parseLine(l);
      if (e.type === 'frame') { batch.push(e); if (batch.length >= 64) flush(); return; }
      if (e.type === 'result') { flush(); result = e; } else if (e.type === 'error') error = e.message;
      if (e.type === 'progress' && Date.now() - last > 5000) { last = Date.now(); log(request.cmd, e.stage || '', e.done, '/', e.total); }
      if (e.type === 'progress') t0 ||= Date.now();   // the tracker's own first word: after the wait for the card
      onEvent(e);
    };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); });
    p.stderr.on('data', (d) => { ebuf += d; const ls = ebuf.split(/\r?\n/); ebuf = ls.pop(); for (const l of ls) if (l.trim()) onEvent({ type: 'log', line: l }); });
    p.stdin.end(JSON.stringify(req));
    p.on('close', (code) => {
      line(buf); flush();
      if (request.cmd === 'track' && t0) log(`track: ${((Date.now() - t0) / 1000).toFixed(1)} s, loading the model included`);
      if (!error && code !== 0) error = 'sidecar exited with code ' + code;
      if (!error && !result) error = 'sidecar finished without a result';
      if (error) log(request.cmd, 'failed:', error.split('\n')[0]);
      resolve({ result: error ? null : result, error, stderr: '', canceled: false });
    });
  });
}

/** The modifiers: [look, from, to (ms)], each on the passage of the clip it suits. */
const SHAPES = (at, cut1) => [
  ['shape/round', at.in, cut1],                                          // slow strokes: soft turns at both ends
  ['humanize/natural', cut1, at.pullout[0]],                             // strokes that are all the same
  ['pullout/stages', ...at.pullout],                                     // the way out in three stages
  ['wriggle/catch', at.buildup[0], at.buildup[0] + 3000],                // the start of the build-up
  ['tremolo/rock', at.bursts[0] - 800, at.bursts.at(-1) + 1500],         // the sleeve stays down and rocks
];

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

async function main() {
  const video = new Uint8Array(readFileSync(REAL));
  if (createHash('sha256').update(video).digest('hex') !== truth.sha256) throw new Error(`${REAL} is not the clip truth.json describes: run dev/sample/make-clips.mjs sample`);
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const load = (p) => server.ssrLoadModule(p);
    const [M, P, T, GS, ST, SH, CS, CF, FIN] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js',
      '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/features/timeline/commands-scenes.js',
      '/src/features/timeline/commands-fx.js', '/src/lib/finish.js'].map(load));
    const sha256 = (s) => createHash('sha256').update(s).digest('hex');
    const be = M.mockBackend({ cow: true, hash: sha256 });   // the project names its funscript's sha256: with another hash the app says "changed outside Pawscript"
    be.files.set(VIDEO, video);
    be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' });
    be.mediaProbe = async () => ({ duration_ms: Math.round(truth.frames * 1000 / truth.fps), has_audio: false,
      video: { fps: truth.fps, is_vfr: false, display_width: truth.width, display_height: truth.height, frame_count: truth.frames, fps_rational: { num: truth.fps, den: 1 } } });
    be.sidecar = sidecar;
    const app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: memStorage() });
    const toasts = [];
    app.toast = (m, kind = 'info') => { toasts.push([kind, m]); log(`toast (${kind}):`, String(m).split('\n')[0]); };
    app.confirm = async () => true; app.choose = async () => null;
    const tr = app.tracking = T.trackingFor(app);
    ST.bindApp(app); SH.shown.app = app;
    app.project = P.createProject(app);
    const project = app.project;

    // ---- open the video, check the cuts (K at each), the Track tab
    if (!(await project.openVideo(VIDEO))) throw new Error('could not open the video');
    log('opened', app.doc.media.name, app.doc.media.durationMs, 'ms', app.doc.media.fps, 'fps');
    app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; });
    for (const f of truth.cuts) CS.structure.splitShot(app, ms(f));
    app.doc.range = null;
    log('shots', app.doc.shots.map((s) => `${s.start_ms}-${s.end_ms}`).join(' '));
    app.history.markDirty(); await project.flush();   // the app writes continuously (about a second after a change)
    app.mode = 'track';
    tr.openVideo(VIDEO);
    await tr.list();
    if (!tr.listed) throw new Error('the tracker list failed: ' + tr.error);

    // ---- the actions, picked as Shift+A does: they tell Track and Autorange what each stretch is
    const at = Object.fromEntries(Object.entries(truth.marks).map(([k, v]) => [k, Array.isArray(v) ? v.map(ms) : ms(v)]));
    const [CA, LK, FL, PA, GR] = await Promise.all(['/src/features/timeline/commands-add.js', '/src/features/timeline/looks.svelte.js', '/src/lib/fx-looks.js', '/src/features/timeline/paths.js', '/src/features/tracking/groups.js'].map(load));
    const cut1 = ms(truth.cuts[0]), end = app.doc.media.durationMs;
    const add = (pick, t0) => { if (!CA.applyPick(app, pick, t0)) throw new Error(`could not add ${pick.tag} at ${t0}`); };
    add({ type: 'base', tag: 'teasing', t1: at.in }, 0);
    const strokes = (t0, t1) => add({ type: 'base', tag: 'OT1', path: PA.pathOfAct('OT1'), t1 }, t0);   // Shift+A > Vaginal / slit > Penetration (other part)
    strokes(at.in, at.pause[0]);
    add({ type: 'base', tag: 'idle', t1: at.pause[1] }, at.pause[0]);   // the rod rests, outside
    strokes(at.pause[1], at.end);
    add({ type: 'base', tag: 'idle', t1: end }, at.end);

    // ---- paint the parts on one frame of each shot (the Groups brush: who, part, radius, strokes)
    const G = GS.groupsFor(app);
    for (const seed of truth.seeds) {
      app.player.seek(ms(seed.frame));
      G.toggle(true);
      for (const [, g] of Object.entries(seed.groups)) {
        G.disarm(); G.setWho(g.who); G.pickPart(g.part); G.setRadius(g.radius);   // disarm first: picking the armed part again disarms it
        for (const s of g.strokes) {
          if (!G.begin(s[0][0], s[0][1], false)) throw new Error(`the brush did not start on frame ${seed.frame}`);
          for (const q of s.slice(1)) G.move(q[0], q[1]);
          G.end();
          await new Promise((r) => setTimeout(r, 5));
        }
      }
      const rod = G.groups.findIndex((g) => g.name.startsWith('c2_penis'));
      if (rod >= 0 && !GR.isShaft(G.groups[rod], G.shaftScene)) G.toggleShaft(rod);   // its depth glyph: Penetration (other part) names no opening, so SAM on the rod is not on by itself
      G.toggle(false);
    }
    const painted = app.doc.shots.map((s) => (s.groups || []).map((g) => `${g.name}(${g.poly?.length}${g.shaft ? ', depth' : ''})`).join(','));
    log('groups per shot:', painted.join(' | '));
    app.player.seek(0);

    // ---- Track: T over the whole video (no shot or range selected)
    // 128 grid points (the setting tracking.gridPoints, 512 by default): the runs file 6 MB instead of 17 (its per-frame overlay is the bulk,
    // paw-o9qe), the turns as good (512: 61 of 61 turns, median 0.12 frames, depth error 8.9; 128: 61 of 61, 0.12, 9.2)
    app.settings.set('tracking.stallTimeoutS', 7200);   // the wait for the GPU lock is no stall
    app.settings.set('tracking.gridPoints', +arg('points', 128));
    if (!tr.canGrid) throw new Error('T is not available (no point tracker listed?)');
    (await load('/src/features/timeline/selection.js')).clearSelection(app);   // Esc: a paint selects its shot, and T would track that one only
    await tr.gridFrame();
    const run = tr.runs.at(-1);
    if (!run || tr.error) throw new Error('tracking failed: ' + tr.error);
    log(tr.notice);
    const compose = async () => (await load('/src/features/tracking/signal-store.js')).rederive(tr);   // what the app's effect does on every edit; no effect runs here, and v1 would hold points the app does not play
    await compose();
    // ---- the depth: Fused, its size taken from the part of the rod SAM sees (the depth chip of the Track row), and Autorange on: Teasing
    // keeps the small strokes near the top, and Penetration's band is dragged open to 0 - 100
    const RG = await load('/src/features/timeline/commands-range.js');
    for (const i of app.doc.shots.keys()) tr.setFuse(i, { depth: 'shaft' }, { run: run.id });
    for (const i of [1, 2]) tr.setDerive(i, { strokes: { range: 'follow' } }, { run: run.id });   // Size: follow, so that each passage keeps its own depth
    tr.setSource('who_c1_proj', run.id, 'row', 2);   // shot 3 plays the sleeve's own motion (the source chip's Bottom): it is the cleanest track there
    await compose();
    RG.setAutorange(app, true);
    app.transact('Autorange: band', () => { for (const i of [1, 2]) RG.writeSceneRange(app, i, { lo: 0, hi: 100, lo1: 0, hi1: 100 }); });
    log('bands:', JSON.stringify(RG.envOf(app).pieces.map((p) => [p.t0, p.t1, ...RG.envOf(app).bandAt(p.t0).map(Math.round)])));
    await compose();
    const live = () => (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]);
    log('live (as tracked):', JSON.stringify(score(truth, live())));
    const corr = (pts, a, b) => {   // per shot: Pearson r of the script and the truth on its frames
      const xs = [], ys = [];
      for (let f = a; f < b; f++) { xs.push(posAt(pts, ms(f))); ys.push(truth.pos[f]); }
      const m = (v) => v.reduce((s, x) => s + x, 0) / v.length, mx = m(xs), my = m(ys);
      let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
      return Math.round(100 * sxy / Math.sqrt(sxx * syy || 1)) / 100;
    };
    const shotsF = [0, ...truth.cuts, truth.frames];
    const rs = shotsF.slice(0, -1).map((a, i) => corr(live(), a, shotsF[i + 1]));
    log('live, r per shot:', rs.join(' '));
    // the check a person makes by watching: a shot that runs the wrong way is flipped (F, the run selected). Direction is
    // the one thing the tracker cannot know on its own (one keypress per scene)
    rs.forEach((r, i) => { if (r < 0) { app.player.seek(ms((shotsF[i] + shotsF[i + 1]) / 2)); tr.flipAtPlayhead(); } });
    log('flipped shots:', rs.map((r, i) => (r < 0 ? i + 1 : null)).filter(Boolean).join(', ') || 'none', '-> r per shot:', shotsF.slice(0, -1).map((a, i) => corr(live(), a, shotsF[i + 1])).join(' '));
    log('live (checked):', JSON.stringify(score(truth, live())));
    // what changes the run comes before the first write, the runs file keeps every record written (6 MB each): an anchor fully in on a deep turn of shot 2 (Alt+0), shot 1 baked
    app.player.seek(ms(truth.turnFrames.find(([f, p]) => f > truth.cuts[0] + 30 && p <= 20)[0])); tr.anchorAt(0);

    tr.bake({ shots: [0] });   // Bake this shot (Shift+B): its live points are the script's own now
    log('baked points:', app.doc.axes.stroke.length);
    await compose();
    app.history.markDirty(); await project.flush();
    // ---- two hand edits, the shot stays live: the first stroke of shot 3 (Track reads it too shallow and the Join at the cut drops it)
    const cut2 = ms(truth.cuts[1]), his = truth.turnFrames.filter(([f]) => ms(f) > cut2).slice(0, 2).map(([f, p]) => ({ at: ms(f), pos: Math.round(p) }));
    app.edit('Move points', 'stroke', [...app.script.filter((p) => p.at <= cut2 + 40 || p.at > his[1].at + 150), ...his].sort((x, y) => x.at - y.at));
    // and the last turn outside before the slow deep stroke, a fifth of a second late
    const [tf, tp] = truth.turnFrames.filter(([f, p]) => p > 80 && ms(f) < at.tie).at(-1);
    app.edit('Move points', 'stroke', [...app.script.filter((p) => p.at < ms(tf) - 150 || p.at > ms(tf) + 250), { at: ms(tf), pos: Math.round(tp) }].sort((x, y) => x.at - y.at));

    // ---- the modifiers, each on its passage of the clip (their owned effects come with them)
    const sel = await load('/src/features/timeline/selection.js');
    for (const [look, t0, t1] of SHAPES(at, cut1)) { sel.clearSelection(app); app.doc.range = { t0, t1 }; LK.pickLook(app, FL.findLook(look)); }   // the range, then the look's tile
    app.transact('Tremolo', () => { app.doc.fx = app.doc.fx.map((e) => (e.kind === 'tremolo' ? { ...e, params: { ...e.params, depth: 10 } } : e)); });   // its depth handle pulled in
    sel.clearSelection(app); app.doc.range = null;
    await compose();
    app.history.markDirty(); await project.flush();
    log('marks:', JSON.stringify(app.doc.marks.map((m) => [m.kind, m.tag ?? m.path?.act, m.t0, m.t1])));
    const { findProblems } = await load('/src/lib/analyze/index.js'), { ceilingProfile } = await load('/src/features/review/logic/profiles.js');
    log('Review:', JSON.stringify(findProblems(FIN.finalAxes(app).stroke, ceilingProfile(FIN.CEILING), { mediaDurationMs: end, cuts: truth.cuts.map(ms), thresholds: { microGapMs: 60, microPos: 6 } }).map((p) => [p.kind, p.severity, p.t0, p.t1])));
    log('fx:', JSON.stringify(app.doc.fx.map((e) => [e.kind, e.t0, e.t1])), 'anchors:', JSON.stringify(app.doc.shots.map((s) => s.anchors || [])));

    // ---- a commit with a note, then Publish
    const c = await project.commit({ note: 'Tracked, shot 1 baked, modifiers added' });
    if (!c) throw new Error('commit failed');
    if (!(await project.publish())) throw new Error('publish failed');
    await project.flush();

    // ---- out: the project's files with the mock's folder taken out (media paths relative to the project)
    const files = [...be.files.keys()].filter((p) => p.startsWith(DIR + '/') && p !== VIDEO && !p.endsWith('/undo.json') && !p.endsWith('.bak'));
    const scrub = (s) => s.replaceAll(DIR + '/', '').replaceAll(DIR.replace(/\//g, '\\\\') + '\\\\', '').replaceAll(DIR, '.');
    for (const old of [join(OUT, NAME + '.pawhistory')]) if (existsSync(old)) rmSync(old, { recursive: true });
    const written = [];
    for (const p of files) {
      const v = be.files.get(p), to = join(OUT, p.slice(DIR.length + 1));
      mkdirSync(dirname(to), { recursive: true });
      if (v instanceof Uint8Array) {
        if (Buffer.from(v).toString('latin1').includes('PawscriptSample')) throw new Error(`${p} names the build folder inside binary data`);
        writeFileSync(to, v);
      } else {
        if (p.endsWith('.funscript') && scrub(v) !== v) throw new Error(`${p} names the build folder: the project's hash of it would be wrong`);
        writeFileSync(to, scrub(v));
      }
      written.push(to.slice(OUT.length + 1));
    }
    log('wrote', written.join(', '));
    const pub = JSON.parse(readFileSync(join(OUT, NAME + '.funscript'), 'utf8'));
    const pts = pub.actions.map((a) => [a.at, a.pos]);
    log('published v1, whole clip:', JSON.stringify(score(truth, pts)));
    log('published v1, outside the modifiers:', JSON.stringify(score(truth, pts, { skip: app.doc.fx.map((e) => [e.t0, e.t1]) })));
    // content hashes (run record names, the clip's fingerprint) read as "32-hex id" to the privacy gate: they belong in its allow list
    const hex = new Set(written.flatMap((f) => readFileSync(join(OUT, f)).toString('latin1').match(/\b[0-9a-f]{32}\b/gi) || []).map((x) => x.toLowerCase()));
    log(`32-hex content hashes for dev/share/privacy-markers.json ("32-hex id" allow): ${[...hex].join('|')}`);
  } finally { await server.close(); }
}

main().catch((e) => { console.error(e); process.exit(1); });
