// dev/sample/make-wall.mjs -- the clip "wall" for the guide: a rod comes out of a hole in a wall, a sleeve slides over its free end and never
// reaches the wall. Drawn by headless Edge (scene-wall.frag, the look of scene.frag), encoded by ffmpeg (PATH). 1280 x 720, 30 fps, no sound. CC0.
//
//   node dev/sample/make-wall.mjs [--stills F,F,...]     -> dev/sample/clips/wall.mp4 and wall.json (not in git), or single frames as png
//
// wall.json, the truth: pos 0 = as deep as this motion goes (the section still visible there is visible[0] of the rod's own length), 100 = the
// rod's free end is out. Everything is a pure function of the time.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), W = 1280, H = 720, FPS = 30, DUR = 14, N = DUR * FPS, D = Math.PI / 180, TAN = Math.tan(0.25), DIST = 11.2;
const R = 0.56, SO = 0.93, LEN = 2.9, SH = 2.7, NEAR = 0.5;   // radii as in the shader; the rod stands out LEN, NEAR of it stays visible at pos 0
/** Turns [s, pos]: strokes, a stop half way, faster strokes, the rod free again. */
const TURNS = (() => {
  let t = 0.6; const T = [[0, 100], [t, 100]], go = (dt, p) => { t += dt; T.push([+t.toFixed(4), p]); };
  for (const lo of [12, 4, 8, 0, 6]) { go(0.6, lo); go(0.6, 88); }
  go(0.45, 45); go(1.5, 45); go(0.35, 88);
  for (const lo of [20, 14, 20, 10, 16, 8]) { go(0.33, lo); go(0.33, 84); }
  go(0.35, 100); T.push([DUR, 100]); return T;
})();
export function posAt(t) { let i = 0; while (i < TURNS.length - 2 && TURNS[i + 1][0] <= t) i++; const [a, p] = TURNS[i], [b, q] = TURNS[i + 1], u = Math.min(1, Math.max(0, (t - a) / (b - a || 1))); return p + (q - p) * (0.5 - 0.5 * Math.cos(Math.PI * u)); }

const mul = (a, k) => a.map((x) => x * k), add = (a, b) => a.map((x, i) => x + b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => mul(a, 1 / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// the camera: up is -x, the rod (y) points right and a little toward it, so that the wall shows its face
const CAM = (() => { const az = 30 * D, el = 14 * D, c = unit([-Math.sin(el), Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az)]), s = unit(cross([-1, 0, 0], c)), v = cross(c, s);
  const mix = (a, b, k) => unit(add(add(mul(s, a), mul(v, b)), mul(c, k))); return { s, v, c, eye: add([0.12, 2.3, 0], mul(c, DIST)), L: mix(-0.45, 0.8, 0.62), F: mix(0.85, 0.1, 0.55) }; })();
const lipAt = (t) => NEAR + (LEN - NEAR) * posAt(t) / 100;
export function project(p) { const d = add(p, mul(CAM.eye, -1)), z = -dot(d, CAM.c) * TAN; return [0.5 + dot(d, CAM.s) / z * H / 2 / W, 0.5 - dot(d, CAM.v) / z / 2]; }
/** A point on a round part: at y, th degrees round from the side that faces the camera. */
const skin = (r, y, th) => { const a = Math.atan2(CAM.eye[0], CAM.eye[2]) + th * D; return project([r * Math.sin(a), y, r * Math.cos(a)]).map((v) => +v.toFixed(4)); };
/** Where a person paints on frame f: the section of the rod between the wall and the sleeve, and the sleeve. */
function seeds(f) {
  const lip = lipAt(f / FPS), run = (r, a, b, ths) => ths.map((th) => Array.from({ length: 9 }, (_, i) => skin(r, a + (b - a) * i / 8, th)));
  const px = H / 2 / (DIST * TAN) / H;
  return { frame: f, groups: { c2_penis: { who: 'c2', part: 'penis', radius: +(0.17 * px).toFixed(4), strokes: run(R, 0.3, Math.min(lip - 0.3, LEN - 0.35), [-46, -23, 0, 23, 46]) },
    c1_torso: { who: 'c1', part: 'torso', radius: +(0.22 * px).toFixed(4), strokes: run(SO, lip + 0.32, lip + SH - 0.32, [-48, -24, 0, 24, 48]) },
    c2_torso: { who: 'c2', part: 'torso', radius: +(0.2 * px).toFixed(4), strokes: [-1.9, -1.5, -1.1].map((x) => Array.from({ length: 7 }, (_, i) => project([x, 0, -1.6 + i * 0.53]).map((v) => +v.toFixed(4)))) } } };   // the wall above the hole: what a beginner takes for the base
}

const { chromium } = createRequire(import.meta.url)('playwright'), browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const pg = await browser.newPage(); await pg.setContent(`<canvas id=c width=${W} height=${H}></canvas>`);
  await pg.evaluate(({ frag, U }) => {
    const c = document.getElementById('c'), gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }), p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    gl.linkProgram(p); gl.useProgram(p);
    const set = (o) => { for (const [n, v] of Object.entries(o)) { const a = [v].flat(); gl[`uniform${a.length}fv`](gl.getUniformLocation(p, n), a); } }; set(U);
    window.draw = (uLip) => { set({ uLip, uId: 0 }); gl.drawArrays(gl.TRIANGLES, 0, 3); return c.toDataURL('image/png').slice(22); };
    window.ids = (uLip, pts) => { set({ uLip, uId: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3); const b = new Uint8Array(4); return pts.map(([x, y]) => { gl.readPixels(Math.floor(x * c.width), Math.floor((1 - y) * c.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return Math.round(b[0] / 25.5); }); };
  }, { frag: readFileSync(join(here, 'scene-wall.frag'), 'utf8'), U: { uRes: [W, H], uLen: LEN, uSh: SH, uTan: TAN, uEye: CAM.eye, uS: CAM.s, uV: CAM.v, uC: CAM.c, uL: CAM.L, uF: CAM.F } });
  const draw = async (f) => Buffer.from(await pg.evaluate((l) => window.draw(l), lipAt(f / FPS)), 'base64'), dir = join(here, 'clips'), out = join(dir, 'wall.mp4'); mkdirSync(dir, { recursive: true });
  const paint = [8, Math.round(10 * FPS)].map(seeds);   // the rod free, and a second frame in the fast strokes
  for (const s of paint) for (const [k, g] of Object.entries(s.groups)) { const ids = await pg.evaluate(([l, p]) => window.ids(l, p), [lipAt(s.frame / FPS), g.strokes.flat()]), bad = ids.filter((i) => i !== ({ c2_penis: 1, c1_torso: 2, c2_torso: 3 })[k]).length; if (bad) throw new Error(`frame ${s.frame}: ${bad} of ${ids.length} brush points are not on ${k}`); }
  const i = process.argv.indexOf('--stills');
  if (i > 0) { for (const f of process.argv[i + 1].split(',').map(Number)) writeFileSync(join(dir, `wall-${String(f).padStart(4, '0')}.png`), await draw(f)); }
  else {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-g', '60', '-threads', '4', '-movflags', '+faststart', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-metadata', 'title=Pawscript wall (CC0)', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
    for (let f = 0; f < N; f++) { const b = await draw(f); await new Promise((r) => ff.stdin.write(b, r)); if (f % 100 === 0) console.log(f, '/', N); }
    ff.stdin.end(); await done;
    const b = readFileSync(out), r1 = (v) => +v.toFixed(1), F = Array.from({ length: N }, (_, f) => f);
    writeFileSync(join(dir, 'wall.json'), JSON.stringify({ what: 'The true stroke of the clip "wall" (dev/sample/make-wall.mjs). pos 0 = as deep as this motion goes (the sleeve does not reach the wall), 100 = the free end is out. visible = the share of the rod in front of the wall that shows, at pos 0 and at 100. CC0.',
      fps: FPS, frames: N, width: W, height: H, sha256: createHash('sha256').update(b).digest('hex'), bytes: b.length, cuts: [], visible: [+(NEAR / LEN).toFixed(3), 1], turns: TURNS.map(([t, p]) => [Math.round(t * 1000), p]), turnFrames: TURNS.map(([t, p]) => [Math.round(t * FPS), p]), seeds: paint,
      pos: F.map((f) => r1(posAt(f / FPS))), wall: skin(R, 0, 0), lip: F.map((f) => skin(R, lipAt(f / FPS), 0)) }));
    console.log(out, (b.length / 1e6).toFixed(2), 'MB,', TURNS.length, 'turns');
  }
} finally { await browser.close(); }
