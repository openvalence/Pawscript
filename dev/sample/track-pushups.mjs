// dev/sample/track-pushups.mjs -- the push-ups clip (dev/sample/make-pushups.mjs) through the app's own code and the real tracker, once per way of
// painting it: what each part counts for (fusion's info: bodies, relations, share) and how close the script comes to the truth. The same headless
// app and environment as dev/sample/build-project.mjs (PAWTRACK_PY, PAWTRACK_MODELS, SAMPLE_GPU_LOCK).
//
//   node dev/sample/track-pushups.mjs <clip.mp4> <out dir> [way,way,...]       writes <out dir>/<way>.json (scores, shares, run)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLine } from '../../src/lib/protocol.js';
import { score, posAt, quick } from './score.mjs';
import { onBody, project as onPicture } from './make-pushups.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), [CLIP, OUT, only] = process.argv.slice(2), VIDEO = 'C:/PawscriptSample/pushups.mp4';
const truth = JSON.parse(readFileSync(join(root, 'dev/sample/truth-pushups.json'), 'utf8')), ms = (f) => Math.round(f * 1000 / truth.fps);
const PY = process.env.PAWTRACK_PY, HOME = join(dirname(PY), '../..'), GPU = process.env.SAMPLE_GPU_LOCK;
const log = (...a) => console.log('[pushups]', ...a);
const SEED = 8, line = (f, n = 5) => Array.from({ length: n }, (_, i) => f(i / (n - 1))), B = (x, y, z) => onBody(truth.pos[SEED], [x, y, z]);
/** The near side of the figure is its right side. Strokes in the picture (0..1), radius a share of its height. */
export const PARTS = {
  torso: { radius: .034, strokes: [line((k) => B(1.88 + .84 * k, .10, .36)), line((k) => B(1.90 + .80 * k, -.05, .38))] },
  thigh: { radius: .026, side: 'r', strokes: [line((k) => B(1.20 + .48 * k, .02, .33))] },
  hand: { radius: .012, side: 'r', strokes: [line((k) => onPicture([2.93 + .28 * k, .10, .66]))] },
  foot: { radius: .012, side: 'r', strokes: [line((k) => onPicture([.05 - .05 * k, .10 + .22 * k, .28]))] },
};
const WAYS = { all: ['torso', 'thigh', 'hand', 'foot'], body: ['torso', 'thigh'], torso: ['torso'], hand: ['hand'], handfoot: ['hand', 'foot'], torsohand: ['torso', 'hand'] };

async function lock(f) {
  if (!GPU) return f();
  for (let said = false; ; said = true) { try { writeFileSync(GPU, `pushups clip, pid ${process.pid}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (!said) log('waiting for the card'); } await new Promise((r) => setTimeout(r, 1000)); }
  try { return await f(); } finally { unlinkSync(GPU); }
}
const CACHE = process.env.SAMPLE_CACHE || '';   // a folder: the tracker's answer to the same request is replayed from it, without the card
async function sidecar(request, h = {}) {
  if (request.cmd !== 'track') return run1(request, h);
  const file = CACHE && join(CACHE, createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 16) + '.json');
  if (file && existsSync(file)) { const c = JSON.parse(readFileSync(file, 'utf8')); h.onStart?.(); for (let i = 0; i < c.frames.length; i += 64) h.onFrames?.(c.frames.slice(i, i + 64)); return c.answer; }
  const frames = [], answer = await lock(() => run1(request, { ...h, onFrames: (b) => { frames.push(...b); h.onFrames?.(b); } }));
  if (file && !answer.error) { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, JSON.stringify({ answer, frames })); }
  return answer;
}
function run1(request, { onEvent = () => {}, onFrames = () => {}, onStart } = {}) {
  const req = JSON.stringify(request).replaceAll(JSON.stringify(VIDEO).slice(1, -1), CLIP.replace(/\\/g, '/')); onStart?.();
  return new Promise((resolve) => {
    const p = spawn(PY, ['-m', 'pawtrack.cli'], { cwd: join(root, 'trackers'), windowsHide: true, env: { ...process.env, HF_HUB_OFFLINE: '1', PAWTRACK_MODELS: process.env.PAWTRACK_MODELS || HOME } });
    let result = null, error = null, batch = [], buf = '', err = '';
    const one = (l) => { if (!l.trim()) return; const e = parseLine(l); if (e.type === 'frame') { batch.push(e); if (batch.length >= 64) { onFrames(batch); batch = []; } return; } if (e.type === 'result') { if (batch.length) onFrames(batch); batch = []; result = e; } else if (e.type === 'error') error = e.message; onEvent(e); };
    p.stdout.on('data', (d) => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(one); }); p.stderr.on('data', (d) => { err += d; }); p.stdin.end(req);
    p.on('close', (code) => { one(buf); if (!error && !result) error = `the tracker ended with ${code}: ${err.slice(-600)}`; if (error) log(request.cmd, 'failed:', error); resolve({ result: error ? null : result, error, stderr: '', canceled: false }); });
  });
}
const pearson = (pts) => { const xs = truth.pos.map((_, f) => posAt(pts, ms(f))), m = (v) => v.reduce((s, x) => s + x, 0) / v.length, a = m(xs), b = m(truth.pos); let u = 0, v = 0, w = 0; xs.forEach((x, i) => { u += (x - a) * (truth.pos[i] - b); v += (x - a) ** 2; w += (truth.pos[i] - b) ** 2; }); return Math.round(100 * u / Math.sqrt(v * w || 1)) / 100; };

async function main() {
  const video = new Uint8Array(readFileSync(CLIP)); mkdirSync(OUT, { recursive: true });
  if (createHash('sha256').update(video).digest('hex') !== truth.sha256) throw new Error('not the clip truth-pushups.json describes');
  const { createServer } = await import('vite'), server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const load = (p) => server.ssrLoadModule(p), [M, P, T, GS, ST, SH, SS, FIN, SEL, RP] = await Promise.all(['/dev/mock-app.js', '/src/app/project.svelte.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js', '/src/features/tracking/signal-store.js', '/src/lib/finish.js', '/src/features/timeline/selection.js', '/src/features/tracking/run-pickers.js'].map(load));
    for (const way of only ? only.split(',') : Object.keys(WAYS)) {
      const be = M.mockBackend({ cow: true, hash: (s) => createHash('sha256').update(s).digest('hex') }); be.files.set(VIDEO, video);
      be.fileFingerprint = async (p) => (p === VIDEO ? quick(video) : { size: 0, fingerprint: 'q1-0-none' });
      be.mediaProbe = async () => ({ duration_ms: 14000, has_audio: false, video: { fps: 30, is_vfr: false, display_width: 1280, display_height: 720, frame_count: 420, fps_rational: { num: 30, den: 1 } } });
      be.sidecar = sidecar; const mem = new Map(), app = M.createMockApp({ backend: be, doc: {}, keys: false, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
      const said = []; app.toast = (m) => { said.push(String(m)); log(way, 'says:', String(m).split('\n')[0]); }; app.confirm = async () => true; app.choose = async () => null;
      const tr = app.tracking = T.trackingFor(app); ST.bindApp(app); SH.shown.app = app; app.project = P.createProject(app);
      if (!(await app.project.openVideo(VIDEO))) throw new Error('could not open the clip');
      app.transact('Shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: 14000 }]; }); app.doc.range = null; app.mode = 'track'; tr.openVideo(VIDEO); await tr.list();
      const G = GS.groupsFor(app); app.player.seek(ms(SEED)); G.toggle(true);
      for (const part of WAYS[way]) { const g = PARTS[part]; G.disarm(); G.setWho('c1'); G.pickPart(part, g.side); G.setRadius(g.radius); for (const s of g.strokes) { if (!G.begin(s[0][0], s[0][1], false)) throw new Error('the brush did not start'); for (const q of s.slice(1)) G.move(q[0], q[1]); G.end(); await new Promise((r) => setTimeout(r, 5)); } }
      G.toggle(false); const groups = JSON.parse(JSON.stringify(app.doc.shots[0].groups || [])); log(way, 'painted', groups.map((g) => g.name).join(', '));
      app.player.seek(0); app.settings.set('tracking.stallTimeoutS', 7200); SEL.clearSelection(app); await tr.gridFrame();
      const run = tr.runs.at(-1); if (!run || tr.error) { log(way, 'FAILED', tr.error); writeFileSync(join(OUT, way + '.json'), JSON.stringify({ way, error: String(tr.error), said })); continue; }
      const live = async () => { await SS.rederive(tr); return (FIN.finalAxes(app).stroke || []).map((p) => [p.at, p.pos]); };
      const rate = async () => { let pts = await live(); const r = pearson(pts), flipped = r < 0; if (flipped) { app.player.seek(7000); tr.flipAtPlayhead(); pts = await live(); } const o = { r, flipped, checked: pearson(pts), score: score(truth, pts), pts }; if (flipped) { tr.flipAtPlayhead(); await live(); } return o; };
      const source = () => app.doc.shots[0].derive?.source ?? null, out = { way, groups, said, played: source(), channels: Object.keys(run.channels || {}), auto: await rate() }; log(way, 'plays', out.played, JSON.stringify({ ...out.auto, pts: undefined }));
      out.sources = {};
      for (const c of ['fused', 'flow', ...Object.keys(run.channels).filter((k) => /^sem_.*_proj$/.test(k))]) { try { tr.setSource(c, run.id, 'row', 0); out.sources[c] = await rate(); log(way, 'source', c, '->', source(), JSON.stringify({ ...out.sources[c], pts: undefined })); if (c === 'fused') { out.info = JSON.parse(JSON.stringify(tr.fuseInfo(0) || null)); } } catch (e) { log(way, c, String(e.message)); } }
      if (out.info) { log(way, 'say', JSON.stringify(out.info.bodies.map((b) => [b.who, b.parts?.map((p) => [p.id, p.say])]))); log(way, 'relations', JSON.stringify(out.info.relations.filter((r) => r.share > .001).map((r) => [r.id, r.label, r.share, r.prior, r.q]))); }
      tr.setSource('fused', run.id, 'row', 0); await live();
      // after the parts: what the ordinary controls add (a person sees the wrong way up and presses F, so the check is made first)
      if (pearson(await live()) < 0) { app.player.seek(7000); tr.flipAtPlayhead(); }
      const RG = await load('/src/features/timeline/commands-range.js'), at0 = () => { for (const s of [8.8, 9.9]) { app.player.seek(s * 1000); tr.anchorAt(0); } };
      out.controls = {}; const keep = async (n) => { const pts = await live(); out.controls[n] = { r: pearson(pts), score: score(truth, pts), pts }; log(way, n, JSON.stringify({ ...out.controls[n], pts: undefined })); };
      RG.setAutorange(app, true); await keep('Autorange'); at0(); await keep('Autorange + two anchors'); RG.setAutorange(app, false); await keep('two anchors');
      out.run = JSON.parse(JSON.stringify(run)); writeFileSync(join(OUT, way + '.json'), JSON.stringify(out));
    }
  } finally { await server.close(); }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
