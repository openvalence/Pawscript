// dev/demo-rod.mjs -- "what the tracker sees" for the site: a rod and a sleeve that slides over it, tracked for real, and beside the clip
// what the tracker made of it. Nothing in it is drawn or corrected by hand:
//
//   node dev/sample/make-clips.mjs home --out <in>/clip.mp4      and its truth, <in>/clip.json, renamed to <in>/truth.json
//   PAWTRACK_PY=<main checkout>/trackers/.venv/Scripts/python.exe PAWTRACK_MODELS=<main checkout>/trackers \
//   node dev/demo-rod.mjs --clip <in> --out <folder> [--still 0] [--gb 8] [--crf 25] [--quick: without Track part] [--paint: stop after painting]
//
// Through the app's own code, headless, as dev/sample/build-project.mjs does it: open the clip (one shot), paint the rod (Top penis) and the
// sleeve (Bottom torso) with the Groups brush on one frame, turn the rod's depth on (SAM measures how much of it shows), T. Then Ctrl+T on
// the rod alone in a second session: Track part's reading by itself, to compare. Tracks run through trackers/gpu_lock.py; every answer is
// kept in <out>/.cache, a repeat needs no card. The masks are the ones the T run measured: a hook writes them down as they pass
// (shaft.MaskRun.add), the measure is the tracker's own. Settings as they come out of the box.
// -> <out>/demo.json, clip.mp4 (960 x 540), poster.webp, and the score against truth.json (which nothing here reads before the end).
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../src/lib/protocol.js';
import { quick } from './sample/score.mjs';
import { project, stateAt } from './sample/make-clips.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', '')), IN = resolve(arg('clip', '')), REAL = join(IN, 'clip.mp4'), STILL = +arg('still', 0), GB = arg('gb', '8');
const CACHE = join(OUT, '.cache'), VIDEO = 'C:/Videos/clip.mp4';
const TRACKERS = join(root, 'trackers'), PY = process.env.PAWTRACK_PY || join(TRACKERS, '.venv/Scripts/python.exe'), HOME = join(dirname(PY), '../..');
const UNIT = 2560, PICK = [[1, 22], [2, 24], [0, 8], [3, 4]], CORNERS = 48, ROD = 'c2_penis', SLEEVE = 'c1_torso';
/** The hand of a person who paints the clip "home" at t: for each part strokes [brush radius in px of 720, line]. A wide stroke down the rod and
 *  small ones up to the rim, wide rows over the sleeve and a small stroke around its rim, open where the rod passes. */
const H0 = 720;
function paint(t) {
  const s = stateAt('home', t), e = s.cam.eye, face = Math.atan2(e[0], e[2]), D = Math.PI / 180, R = .56, SI = .605, SO = .93, px = ([x, y]) => [x * 1280, y * H0];
  const at = (r, y, th) => project(s, [r * Math.sin(face + th * D), y, r * Math.cos(face + th * D)]), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const row = (r, a, b, th, n = 12) => Array.from({ length: n + 1 }, (_, i) => at(r, a + (b - a) * i / n, th)), ths = Array.from({ length: 17 }, (_, i) => i * 8 - 64), lip = s.lip, wide = far(px(at(R, s.rodY + R, 90)), px(at(R, s.rodY + R, -90))) / 2;
  const [a, b] = [px(at(0, s.rodY, 0)), px(at(0, lip, 0))], u = [(b[0] - a[0]) / far(a, b), (b[1] - a[1]) / far(a, b)];
  const ring = (r) => { const v = Array.from({ length: 72 }, (_, i) => at(r, lip + .01, i * 5)), hid = v.map((x) => { const [X, Y] = px(x), d = [X - b[0], Y - b[1]]; return d[0] * u[0] + d[1] * u[1] < 0 && Math.abs(d[0] * u[1] - d[1] * u[0]) < wide + 11; }), k = hid.findIndex((h, i) => h && !hid[(i + 1) % 72]) + 1; return [...v.slice(k), ...v.slice(0, k)].slice(0, hid.filter((h) => !h).length); };
  return [
    { who: 'c2', part: 'penis', strokes: [[wide * .97, row(0, s.rodY + R, lip - R * 1.05, 0)], ...ths.map((th) => [11, row(R, lip - 1, lip - .1, th)])] },
    { who: 'c1', part: 'torso', strokes: [...ths.filter((th) => Math.abs(th) < 50).map((th) => [32, row(SO, lip + .17, lip + s.sh - .25, th)]), [9, ring(SI + .1)], [9, ring(SO - .09)]] }];
}
const log = (...a) => console.log('[rod]', ...a), q = Math.round;
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, ...opts }); if (r.status) throw new Error(`${cmd}: exit code ${r.status}`); };
const pack = (rows) => rows.flatMap((r, i) => (i ? r.map((v, k) => v - rows[i - 1][k]) : r));
const unpack = (flat, stride) => { const o = flat.slice(); for (let i = stride; i < o.length; i++) o[i] += o[i - stride]; return o; };

// pawtrack.cli as it is, and beside it the masks MaskRun measures: frame time, the rod's mask as measured, the sleeve's
const HOOK = `import os, sys, runpy
import numpy as np
sys.path.insert(0, os.getcwd())
out = os.environ.get("ROD_MASKS")
if out:
    from pawtrack import shaft
    real, seen = shaft.MaskRun.add, {}
    def add(self, t, masks, conf):
        i, m = real(self, t, masks, conf)
        seen[int(round(t))] = (np.packbits(m), np.packbits(masks[1]) if len(masks) > 1 else np.zeros(0, np.uint8), conf[0], m.shape)
        return i, m
    shaft.MaskRun.add = add
sys.argv = ["pawtrack"]
try:
    runpy.run_module("pawtrack.cli", run_name="__main__")
finally:
    if out and seen:
        ts = sorted(seen)
        np.savez_compressed(out, t=ts, rod=np.stack([seen[t][0] for t in ts]), sleeve=np.stack([seen[t][1] for t in ts]), conf=[seen[t][2] for t in ts], shape=seen[ts[0]][3])
`;
// each mask's outline as CORNERS points, clockwise from its outermost place against the axis, more of them where the line bends; no smoothing over time
const SHAPES = `import json, sys
import cv2, numpy as np
src, dst, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
ax = np.array([float(sys.argv[4]), float(sys.argv[5])])
z = np.load(src); H, W = z["shape"]; PAD = 24
def blur(x, s):
    r = int(3 * s) + 1; k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); pad = np.concatenate([x[-r:], x, x[:r]])
    return np.stack([np.convolve(pad[:, d], k / k.sum(), "valid") for d in range(x.shape[1])], 1)
def outline(m):   # the largest piece, a point a pixel, the pixel stairs gone
    m = cv2.copyMakeBorder(m, PAD, PAD, PAD, PAD, cv2.BORDER_REPLICATE)
    c = max(cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)[::-1, 0].astype(float) - PAD + .5
    w = np.r_[c, c[:1]]; d = np.r_[0, np.cumsum(np.hypot(*np.diff(w, axis=0).T))]; u = np.arange(int(d[-1])) * d[-1] / int(d[-1])
    return blur(np.stack([np.interp(u, d, w[:, 0]), np.interp(u, d, w[:, 1])], 1), 1.5)
def corners(c):
    at = [int(np.argmin(c @ ax)), int(np.argmax(c @ ax))]; t = blur(np.roll(c, -1, 0) - np.roll(c, 1, 0), 3)
    bend = blur(np.abs(np.gradient(np.unwrap(np.arctan2(t[:, 1], t[:, 0]))))[:, None], 4)[:, 0]; w = 1 + 55 * np.minimum(bend, .1); out, N = [], len(c)
    for i, j in (at, at[::-1]):
        ix = np.arange(i, i + ((j - i) % N or N) + 1) % N; s = np.r_[0, np.cumsum(w[ix[1:]])]
        out.append(c[ix[np.searchsorted(s, np.arange(n // 2) * s[-1] / (n // 2))]])
    return np.concatenate(out)
def curve(v, k=8):   # the closed Catmull-Rom line the page draws
    a, b, c, d = (np.roll(v, s, 0)[:, None] for s in (1, 0, -1, -2)); t = np.arange(k)[None, :, None] / k
    return (0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)).reshape(-1, 2)
res = {}
for name in ("rod", "sleeve"):
    if not z[name].shape[1]: continue
    V, iou = [], []
    for m in np.unpackbits(z[name], axis=1)[:, :H * W].reshape(-1, H, W):
        v = corners(outline(m)); r = np.zeros((H, W), np.uint8)
        cv2.fillPoly(r, [np.round((curve(v) - .5) * 16).astype(np.int32)], 1, shift=4)
        iou.append((r & m).sum() / (r | m).sum()); V.append((v / W).round(6).tolist())
    print(f"{name}: {len(V)} outlines, against the mask: overlap {np.mean(iou):.4f}, worst {min(iou):.4f} (frame {int(np.argmin(iou))})")
    res[name] = V
json.dump({"t": z["t"].tolist(), "conf": np.asarray(z["conf"], float).round(3).tolist(), "size": [int(W), int(H)], **res}, open(dst, "w"))
`;

/** app.backend.sidecar over the real pawtrack, one process a request, through the GPU lock; a track's answer is kept. */
async function sidecar(request, handlers = {}) {
  const key = createHash('sha256').update(JSON.stringify(request)).update(readFileSync(REAL)).digest('hex').slice(0, 16), file = join(CACHE, key + '.json');
  const work = request.cmd === 'track'; if (work) sidecar.last = join(CACHE, key + '.npz');
  if (!existsSync(file)) {
    const frames = [], answer = await spawnTracker(request, { ...handlers, onFrames: (b) => frames.push(...b) }, work ? sidecar.last : '');
    if (answer.error) return answer;
    writeFileSync(file, JSON.stringify({ request, answer, frames }));
  } else log('replayed from', file);
  const c = JSON.parse(readFileSync(file, 'utf8'));
  if (work) sidecar.channels = c.answer.result.channels;
  handlers.onStart?.();
  for (let i = 0; i < c.frames.length; i += 64) handlers.onFrames?.(c.frames.slice(i, i + 64));
  return c.answer;
}
function spawnTracker(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}, masks = '') {
  const req = JSON.parse(JSON.stringify(request).replaceAll(JSON.stringify(VIDEO).slice(1, -1), REAL.replace(/\\/g, '\\\\')));
  onStart?.();
  return new Promise((done) => {
    const p = spawn(PY, [join(HOME, 'gpu_lock.py'), '--gb', masks ? GB : '1', PY, join(CACHE, 'hook.py')], { cwd: TRACKERS, windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1', PAWTRACK_MODELS: process.env.PAWTRACK_MODELS || HOME, ROD_MASKS: masks } });
    let result = null, error = null, buf = '', err = '', last = 0;
    const line = (l) => {
      if (!l.trim()) return;
      const e = parseLine(l);
      if (e.type === 'frame') return onFrames([e]);
      if (e.type === 'result') result = e; else if (e.type === 'error') error = e.message;
      if (e.type === 'progress' && Date.now() - last > 5000) { last = Date.now(); log(request.cmd, e.stage || '', e.done, '/', e.total); }
      onEvent(e);
    };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); });
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.stdin.end(JSON.stringify(req));
    p.on('close', (code) => { line(buf); error ||= code ? `exit code ${code}` : result ? null : 'no result'; if (error) log(request.cmd, 'failed:', error, err.slice(-1500)); done({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}

/** The clip opened, painted and tracked in the app -> what its run holds. how: 'T' (both parts) | 'part' (Ctrl+T on the rod). */
async function track(load, how) {
  const [M, P, T, GS, ST, SH, FIN, SS, B, C, SF] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js',
    '/src/lib/shown.svelte.js', '/src/lib/finish.js', '/src/features/tracking/signal-store.js', '/src/features/tracking/blobs.js', '/src/features/tracking/colors.js', '/src/lib/shaft.js'].map(load));
  const video = new Uint8Array(readFileSync(REAL)), probe = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames', '-of', 'json', REAL], { encoding: 'utf8' }).stdout).streams[0];
  const fps = +probe.r_frame_rate.split('/')[0] / +probe.r_frame_rate.split('/')[1], n = +probe.nb_read_frames, ms = (f) => q(f * 1000 / fps);
  const be = M.mockBackend({ cow: true, hash: (s) => createHash('sha256').update(s).digest('hex') });
  be.files.set(VIDEO, video);
  be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' });
  be.mediaProbe = async () => ({ duration_ms: ms(n), has_audio: false, video: { fps, is_vfr: false, display_width: probe.width, display_height: probe.height, frame_count: n, fps_rational: { num: fps, den: 1 } } });
  be.sidecar = sidecar;
  const kept = new Map(), app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) } });
  app.toast = (m, kind = 'info') => log(`toast (${kind}):`, String(m).split('\n')[0]); app.confirm = async () => true; app.choose = async () => null;
  const tr = app.tracking = T.trackingFor(app);
  ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
  if (!(await app.project.openVideo(VIDEO))) throw new Error('could not open the clip');
  app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.doc.media.durationMs }]; }); app.doc.range = null;
  app.mode = 'track'; tr.openVideo(VIDEO); await tr.list();
  if (!tr.listed) throw new Error('the tracker list failed: ' + tr.error);
  app.settings.set('tracking.stallTimeoutS', 7200);   // the wait for the GPU lock is no stall
  // ---- paint both parts on one frame, up to their edges (SAM keeps the outline it is given), the rod's depth on
  const G = GS.groupsFor(app), before = G.radius;
  app.player.seek(ms(STILL)); G.toggle(true);
  for (const g of paint(STILL / fps)) {
    G.disarm(); G.setWho(g.who); G.pickPart(g.part);
    for (const [size, line] of g.strokes) {
      G.setRadius(size / H0);
      if (!G.begin(...line[0], false)) throw new Error('the brush did not start');
      for (const x of line.slice(1)) G.move(...x);
      G.end(); await new Promise((r) => setTimeout(r, 5));
    }
  }
  G.setRadius(before);
  const groups = () => app.doc.shots[0].groups || [];
  if (!groups().find((g) => g.name === ROD)?.shaft) G.toggleShaft(groups().findIndex((g) => g.name === ROD));
  G.toggle(false);
  log('painted', groups().map((g) => `${g.name}: ${g.poly.length} corners${g.shaft ? ', depth on' : ''}`).join('; '));
  const painted = groups().map((g) => ({ name: g.name, poly: g.poly }));
  writeFileSync(join(CACHE, 'painted.json'), JSON.stringify(painted)); if (process.argv.includes('--paint')) process.exit(0);
  // ---- track
  app.player.seek(0); (await load('/src/features/timeline/selection.js')).clearSelection(app);
  if (how === 'part') await tr.trackPart(ROD); else { if (!tr.canGrid) throw new Error('T is not available'); await tr.gridFrame(); }
  if (tr.error || !tr.runs.length) throw new Error('tracking failed: ' + tr.error);
  log(tr.notice);
  SS.rederive(tr);
  const r = tr.runs[0], fr = r.frames, W = app.doc.media.width, H = app.doc.media.height, line = () => FIN.finalAxes(app).stroke.map((p) => [q(p.at * fps / 1000), p.pos]);
  const rails = () => { const ctx = tr.railFor(ms(n >> 1)); return { why: ctx.why, reading: ctx.reading, unsure: ctx.unsure, rows: Array.from({ length: n }, (_, f) => { const x = ctx.ctx?.G && SF.railAt(ctx.ctx, ms(f), tr.aspect); return x ? { p: SF.railPos(x, tr.aspect), D: x.D, O: x.O, e: x.entry, w: x.w, held: !!x.held, low: !!x.low } : null; }) }; };
  const out = { fps, n, W, H, painted, masks: sidecar.last, source: tr.shotSource(r, 0), scenes: r.scenes, asTracked: line(), rail0: rails() };
  if (how === 'part') return out;
  // ---- the page shows what T wrote. To compare: the depth taken from the shaft (the chip), and Source: Shaft, where SAM's measure is the stroke
  tr.setFuse(0, { depth: 'shaft' }, { run: r.id }); SS.rederive(tr); out.chip = line();
  tr.setDerive(0, { source: 'shaft' }); SS.rederive(tr);
  out.stroke = line(); out.rail = rails(); out.lost = tr.lostMarks ?? null;
  out.measure = Array.from({ length: n }, (_, f) => ['bx', 'by', 'ex', 'ey'].map((c) => sidecar.channels[`sem_${ROD}_${c}`][f][1]));   // SAM's measure of the frame itself: the rod's outer end, and where the mask ends at the sleeve
  out.shows = sidecar.channels[`sem_${ROD}_vis`].map(([, v]) => Math.min(100, 100 * v));   // the size of its mask, in percent of the painted frame's
  const ids = B.semNames(r, fr), own = [ROD, SLEEVE];
  const F = Array.from({ length: n }, (_, f) => fr.ov[f].pts);
  out.points = F[0].map((_, j) => F.map((f) => f[j])).map((p) => {
    const mine = p.map((x) => own.indexOf(ids[x[5] - 1])), k = [0, 1].find((g) => mine.filter((x) => x === g).length > n / 2);
    return { q: p.map((x) => [x[0], x[1], x[2] ? 1 : 0]), seen: p.filter((x) => x[2]).length / n, g: k === undefined ? (p.filter((x) => x[3] > 0).length > n / 2 ? 3 : 0) : k + 1 };
  });
  return out;
}

async function main() {
  if (!arg('out') || !arg('clip')) throw new Error('--clip <folder> --out <folder>');
  mkdirSync(CACHE, { recursive: true }); writeFileSync(join(CACHE, 'hook.py'), HOOK); writeFileSync(join(CACHE, 'shapes.py'), SHAPES);
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
  let p, solo;
  try { p = await track((f) => server.ssrLoadModule(f), 'T'); if (!process.argv.includes('--quick')) solo = await track((f) => server.ssrLoadModule(f), 'part'); } finally { await server.close(); }
  if (p.rail.rows.some((r) => !r || !Number.isFinite(r.p))) throw new Error('a frame has no reading: ' + (p.rail.why || '')); if (p.measure.flat().some((v) => !Number.isFinite(v))) throw new Error('a frame has no measure');
  const R = p.rail.rows, a = [(R[STILL].O[0] - R[STILL].D[0]) * p.W, (R[STILL].O[1] - R[STILL].D[1]) * p.H], axis = a.map((v) => +(v / Math.hypot(...a)).toFixed(4));
  const outlines = join(CACHE, 'shapes.json');
  run(PY, [join(CACHE, 'shapes.py'), p.masks, outlines, String(CORNERS), ...axis.map(String)]);
  const S = JSON.parse(readFileSync(outlines, 'utf8')), N = p.n, k = UNIT / p.W, X = (v) => q(v * UNIT), Y = (v) => q(v * p.H * k);
  if (S.t.length !== N) throw new Error('a frame has no mask');
  const lost = (pt) => { const o = []; pt.q.forEach((x, i) => { if (!x[2]) { if (o.length && o.at(-2) + o.at(-1) === i) o[o.length - 1]++; else o.push(i, 1); } }); return o; };
  // a selection of the points, spread over each part: first the ones the tracker kept in sight the longest
  const spread = (all, m) => { const o = []; while (o.length < m && all.length) { const far = (x) => Math.min(1, ...o.map((y) => Math.hypot(x.q[STILL][0] - y.q[STILL][0], (x.q[STILL][1] - y.q[STILL][1]) * p.H / p.W))) * (.2 + x.seen); all.sort((x, y) => far(y) - far(x)); o.push(all.shift()); } return o; };
  const pts = PICK.flatMap(([g, m]) => spread(p.points.filter((x) => x.g === g && x.seen > .2), m));
  const outline = (v) => pack(v.map((c) => c.flatMap(([x, y]) => [X(x), X(y)])));
  const demo = {
    v: 2, fps: p.fps, frames: N, unit: UNIT, height: q(p.H * k), corners: CORNERS, still: STILL,
    parts: [{ name: 'rod', app: 'Top penis' }, { name: 'sleeve', app: 'Bottom torso' }],
    shots: [{ from: 0, to: N, axis, outline: [outline(S.rod), outline(S.sleeve)], measure: pack(p.measure.map(([a, b, c, d]) => [X(a), Y(b), X(c), Y(d)])),
      points: { group: pts.map((x) => x.g), xy: pack(R.map((_, f) => pts.flatMap(({ q: r }) => [X(r[f][0]), Y(r[f][1])]))), lost: pts.map(lost) } }],
    read: pack(p.shows.map((v) => [q(v)])), stroke: p.asTracked.map(([f, v]) => [f, q(v)]),
  };
  const text = JSON.stringify(demo);
  writeFileSync(join(OUT, 'demo.json'), text);
  run('ffmpeg', ['-v', 'error', '-y', '-i', REAL, '-vf', 'scale=960:540:flags=lanczos', '-an', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', arg('crf', '25'), '-tune', 'animation', '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', join(OUT, 'clip.mp4')]);
  run('ffmpeg', ['-v', 'error', '-y', '-i', REAL, '-vf', `trim=start_frame=${STILL}:end_frame=${STILL + 1},scale=960:540:flags=lanczos`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86', join(OUT, 'poster.webp')]);

  // ---- the checks: what a page reads back, and the sizes
  const back = JSON.parse(text), must = (ok, what) => { if (!ok) throw new Error('demo.json: ' + what); }, n = pts.length;
  must(!text.includes('null') && back.stroke.length > 10, 'a value is missing');
  must(unpack(back.shots[0].outline[0], back.corners * 2).at(-1) === X(S.rod.at(-1).at(-1)[1]), 'an outline came back somewhere else');
  must(unpack(back.shots[0].points.xy, n * 2).at(-1) === Y(pts[n - 1].q[N - 1][1]), 'a point came back somewhere else');
  must(unpack(back.read, 1).at(-1) === q(p.shows.at(-1)), 'the reading came back as something else');
  const kb = (v) => (v / 1024).toFixed(0) + ' KB', gz = gzipSync(text, { level: 9 }).length, mp4 = statSync(join(OUT, 'clip.mp4')).size;
  must(gz < 200 * 1024 && mp4 < 7e5, `too large: ${kb(gz)} packed, clip ${kb(mp4)}`);
  log(`demo.json ${kb(text.length)}, ${kb(gz)} packed; clip.mp4 ${kb(mp4)}; poster.webp ${kb(statSync(join(OUT, 'poster.webp')).size)}; ${n} points; ${back.stroke.length} script points`);

  // ---- against the true position of every frame (truth.json; nothing above read it)
  const T = JSON.parse(readFileSync(join(IN, 'truth.json'), 'utf8')).pos, mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const turns = (v) => { const o = []; let hi = 0, lo = 0, d = 0; for (let i = 1; i < v.length; i++) { if (v[i] > v[hi]) hi = i; if (v[i] < v[lo]) lo = i; if (d >= 0 && v[hi] - v[i] > 5) { o.push([hi, 1]); d = -1; lo = i; } else if (d <= 0 && v[i] - v[lo] > 5) { o.push([lo, -1]); d = 1; hi = i; } } return o; };
  const line = (s) => T.map((_, f) => { let i = 1; while (i < s.length - 1 && s[i][0] < f) i++; const [a, x] = s[i - 1], [b, y] = s[i]; return x + (y - x) * Math.min(1, Math.max(0, (f - a) / (b - a))); });
  const grade = (name, v) => {
    const all = turns(v), hit = turns(T).map(([f, d]) => {   // a turn that rests: right anywhere in its rest
      let a = f, b = f; while (a > 0 && Math.abs(T[a - 1] - T[f]) < .5) a--; while (b < T.length - 1 && Math.abs(T[b + 1] - T[f]) < .5) b++;
      const far = (g) => (g < a ? g - a : g > b ? g - b : 0), near = all.filter(([, e]) => e === d).map(([g]) => g).sort((x, y) => Math.abs(far(x)) - Math.abs(far(y)))[0];
      return [f, far(near), Math.abs(v[near] - T[f])];
    }), ok = hit.filter((h) => Math.abs(h[1]) <= 3), err = v.map((x, i) => Math.abs(x - T[i])), worst = err.indexOf(Math.max(...err));
    log(`${name}: ${ok.length} of ${hit.length} turns within 3 frames (${all.length} in it), off by ${mean(ok.map((h) => Math.abs(h[1]))).toFixed(2)} frames (median ${ok.map((h) => Math.abs(h[1])).sort((x, y) => x - y)[ok.length >> 1]}) and ${mean(ok.map((h) => h[2])).toFixed(1)} of 100 on average, at most ${Math.max(...ok.map((h) => h[2])).toFixed(1)}; every frame: ${mean(err).toFixed(1)} off on average, ${err[worst].toFixed(1)} at most (frame ${worst})${hit.length > ok.length ? '; missed: ' + hit.filter((h) => !ok.includes(h)).map((h) => `frame ${h[0]} (${h[1]})`).join(', ') : ''}`);
  };
  grade('ON THE PAGE, how much of the rod shows', p.shows); grade('the reading of the rail', R.map((r) => r.p)); grade('the script, Fused with the depth from the shaft', line(p.chip));
  grade('the script, Source: Shaft', line(p.stroke)); grade('ON THE PAGE, the script of T, nothing set', line(p.asTracked)); if (solo) grade('Track part of the rod', line(solo.asTracked));
}

main().catch((e) => { console.error(e); process.exit(1); });
