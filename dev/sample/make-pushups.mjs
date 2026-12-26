// dev/sample/make-pushups.mjs -- the clip "pushups" (dev/sample/scene-pushups.frag): a plain jointed figure does push-ups, hands and feet stay
// where they are. 14 s, 1280 x 720, 30 fps, rendered with one headless Edge and ffmpeg (PATH); its truth per frame goes beside it.
//
//   node dev/sample/make-pushups.mjs clip <out.mp4>        the clip, then dev/sample/truth-pushups.json
//   node dev/sample/make-pushups.mjs stills F,F,... <dir>  single frames as png
//
// Position: 100 = arms straight, 0 = chest over the mat; it is linear in the height of the shoulder.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const W = 1280, H = 720, FPS = 30, N = 420;
/** [second, position]: eased between; three even ones, a slow one, one with a hold at the bottom, three faster ones. */
export const KEYS = [[0, 100], [.5, 100], [1.25, 0], [2, 100], [2.75, 0], [3.5, 100], [4.25, 0], [5, 100], [6.5, 0], [8, 100], [8.75, 0], [9.95, 0], [10.7, 100], [11.15, 0], [11.6, 100], [12.05, 0], [12.5, 100], [12.95, 0], [13.4, 100], [14, 100]];
export function posAt(f) { const t = f / FPS; let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1][0]) i++; const [a, p] = KEYS[i], [b, q] = KEYS[i + 1], k = Math.min(1, Math.max(0, (t - a) / (b - a))); return p + (q - p) * (1 - Math.cos(Math.PI * k)) / 2; }

const ANK = [0, .42], WRI = [3, .17, .56], LEN = 3.08, ZS = .47, UP = .74, FORE = .70, LOW = .56, HIGH = 1.50;   // as in the shader; the shoulder's lowest and highest place
export const CAM = { cam: [.35, 2.55, 7.6], aim: [1.98, .62, 0], fov: .44 };
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), mul = (a, k) => a.map((x) => x * k), add = (a, b) => a.map((x, i) => x + b[i]), unit = (a) => mul(a, 1 / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The pose at a position: the body a straight line that turns about the ankle, the elbow from the two bones, pointing back and a little out. */
export function pose(pos) {
  const y = LOW + (HIGH - LOW) * pos / 100, lean = Math.asin((y - ANK[1]) / LEN), sho = [ANK[0] + LEN * Math.cos(lean), y, ZS];
  const d = sub(WRI, sho), L = Math.min(Math.hypot(...d), UP + FORE - .002), u = unit(d), a = (UP * UP - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UP * UP - a * a));
  const pole = [-1, .25, .38], n = unit(sub(pole, mul(u, dot(pole, u))));
  return { lean, sho, elb: add(add(sho, mul(u, a)), mul(n, h)) };
}
/** A place in the world -> the picture (0..1). */
export function project(p) { const w = unit(sub(CAM.aim, CAM.cam)), s = unit(cross(w, [0, 1, 0])), v = cross(s, w), d = sub(p, CAM.cam), z = dot(d, w) * Math.tan(CAM.fov / 2); return [.5 + dot(d, s) / z / 2 * H / W, .5 - dot(d, v) / z / 2]; }
/** A place on the body (along it from the ankle, out of its back, to the side) -> the picture. */
export function onBody(pos, [x, y, z]) { const { lean: l } = pose(pos); return project([ANK[0] + Math.cos(l) * x - Math.sin(l) * y, ANK[1] + Math.sin(l) * x + Math.cos(l) * y, z]); }

export function truth(extra = {}) {
  const pos = Array.from({ length: N }, (_, f) => Math.round(posAt(f) * 100) / 100), r = (q) => q.map((x) => Math.round(x * 1e4) / 1e4);
  return { ...extra, width: W, height: H, fps: FPS, frames: N, cuts: [], turnFrames: KEYS.map(([t, p]) => [Math.round(t * FPS), p]), turns: KEYS.map(([t, p]) => [Math.round(t * 1000), p]), pos,
    at: pos.map((p) => ({ torso: r(onBody(p, [2.8, 0, .4])), thigh: r(onBody(p, [1.43, 0, .34])), hand: r(project([3.07, .1, .67])), foot: r(project([.02, .21, .29])) })) };
}

async function open() {
  const { chromium } = createRequire(import.meta.url)('playwright-core');
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] }), pg = await b.newPage({ viewport: { width: W, height: H } });
  await pg.setContent(`<body style="margin:0"><canvas id=c width=${W} height=${H}></canvas>`);
  const err = await pg.evaluate(([frag, W, H, cam]) => {
    const c = document.getElementById('c'), gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }); if (!gl) return 'no webgl2';
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) return gl.getShaderInfoLog(x); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return gl.getProgramInfoLog(p); gl.useProgram(p);
    const U = (n) => gl.getUniformLocation(p, n); gl.uniform2f(U('uRes'), W, H); gl.uniform3f(U('uCam'), ...cam.cam); gl.uniform3f(U('uAim'), ...cam.aim); gl.uniform1f(U('uFov'), cam.fov);
    window.draw = (s) => { gl.uniform1f(U('uLean'), s.lean); gl.uniform3f(U('uSho'), ...s.sho); gl.uniform3f(U('uElb'), ...s.elb); gl.drawArrays(gl.TRIANGLES, 0, 3); return c.toDataURL('image/png').split(',')[1]; };
  }, [readFileSync(join(here, 'scene-pushups.frag'), 'utf8'), W, H, CAM]);
  if (err) { await b.close(); throw new Error(err); }
  return { png: async (f) => Buffer.from(await pg.evaluate((s) => window.draw(s), pose(posAt(f))), 'base64'), close: () => b.close() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'stills') { const s = await open(); mkdirSync(b, { recursive: true }); for (const f of a.split(',')) writeFileSync(join(b, `f${f}.png`), await s.png(+f)); await s.close(); }
  else if (cmd === 'clip') {
    const s = await open(), ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', a], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true }), t0 = Date.now();
    const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
    for (let f = 0; f < N; f++) { if (!ff.stdin.write(await s.png(f))) await new Promise((r) => ff.stdin.once('drain', r)); if (f % 60 === 0) console.log(f, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); }
    ff.stdin.end(); await done; await s.close();
    writeFileSync(join(here, 'truth-pushups.json'), JSON.stringify(truth({ sha256: createHash('sha256').update(readFileSync(a)).digest('hex') })) + '\n'); console.log('wrote', a);
  } else { console.error('clip <out.mp4> | stills F,F <dir>'); process.exit(1); }
}
