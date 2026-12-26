// dev/sample/make-clips.mjs -- the sample clip and the six scenario clips: a rod and a sleeve (scene.frag), drawn by headless Edge (WebGL2,
// about 0.15 s a frame), encoded by ffmpeg (PATH). One table (CLIPS) says what each clip does; every picture and every number in the truth
// is a pure function of the time. 1280 x 720, 30 fps, no sound. CC0 (sample/README.md).
//
//   node dev/sample/make-clips.mjs <name> [--out x.mp4] [--from F] [--to F] [--fps n]    sample | hidden | camera | orbit | covered | cutaway | drawn | home
//   node dev/sample/make-clips.mjs <name> --stills F,F,... [--out dir]                     single frames as png
//   node dev/sample/make-clips.mjs <name> --truth [--out x.mp4]                            the truth only, for the clip that is there
//
// The sample goes to sample/Pawscript sample.mp4 and truth.json here, the others to dev/sample/clips/<name>.mp4 and .json (not in git).
// A whole clip also checks its paint strokes: each point must lie on its own part. After a new sample the project is built again.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const W = 1280, H = 720, FPS = 30, CUTS = [395, 813];
const here = fileURLToPath(new URL('.', import.meta.url));
const R = 0.56, SO = 0.93, FOV = 0.5, TAN = Math.tan(FOV / 2), D = Math.PI / 180;   // the rod's and the sleeve's radius, as in scene.frag
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, u) => a + (b - a) * u, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const r4 = (x) => +x.toFixed(4), r2 = (x) => +x.toFixed(2);

// ---- the true strokes: turns [s, pos] with a cosine ease between them. 100 = the rod is free, 0 = all the way in ----
function schedule() {                                           // the sample's -> {turns, at: {name: s | [s, s]} (the moments and spans the project marks)}
  const at = {}; let t = 0.6, out = false;
  const turns = [[0, 100], [t, 100]];
  const seg = (t1, half, lo, hi) => { while (t + half(t) <= t1 + 1e-9) { t += half(t); turns.push([r4(t), r2(out ? hi(t) : lo(t))]); out = !out; } };   // in and out in turn until t1
  const go = (dt, pos) => { t += dt; turns.push([r4(t), pos]); };                                 // one move (or, to the same pos, a hold)
  const ramp = (a, b, t0, t1) => (x) => a + (b - a) * clamp((x - t0) / (t1 - t0)), k = (v) => () => v;
  // shot 1: small strokes, then all the way in, slow and shallow to fuller
  seg(4.9, k(0.45), k(72), k(98)); if (out) { go(0.45, 98); out = false; }
  at.in = t;
  seg(13, ramp(0.76, 0.60, 5, 13), ramp(35, 12, 5, 13), ramp(80, 90, 5, 13));
  // shot 2: steady, a pull out in stages, a pause with the rod free, the build-up (faster, deeper)
  seg(16.6, k(0.5), k(15), k(85)); if (!out) go(0.5, 15);
  const a = t;
  go(0.65, 40); go(0.75, 40); go(0.6, 70); go(0.8, 70); go(0.65, 100); at.pullout = [a, t];
  go(1.7, 100); at.pause = [t - 1.7, t]; out = false;
  const b = t;
  seg(33, ramp(0.50, 0.26, b, 32.5), ramp(15, 2, b, 32.5), ramp(88, 98, b, 32.5)); if (out) go(0.26, 98);
  at.buildup = [b, t];
  // one slow push that sinks in at the end, then small strokes deep in
  go(0.96, 30); go(0.51, 20); go(0.067, 0); at.tie = t - 0.067;
  go(0.8, 14); out = false;
  const p = t;
  seg(p + 7.2, k(0.6), k(2), k(14)); if (out) go(0.6, 14);
  at.bursts = [1.2, 2.2, 3.4, 5.0].map((x) => p + x);
  // two tugs that slip back, the pull out, at rest up to the end
  go(0.55, 22); go(0.12, 17); go(0.25, 27); go(0.12, 22); go(0.2, 30); at.untie = t;
  go(0.067, 64); go(0.75, 100); at.end = t;
  turns.push([46, 100]);
  return { turns, at };
}
export const { turns: TURNS, at: AT } = schedule();
/** Strokes for a scenario: rows of [how many, half a stroke in s, in, out], after 0.6 s of rest. */
function strokes(dur, rows) { let t = 0.6; const T = [[0, 100], [t, 100]]; for (const [n, half, lo, hi] of rows) for (let i = 0; i < n; i++) for (const p of [lo, hi]) { t += half; T.push([r4(t), p]); } T.push([r4(t + 0.7), 100], [dur, 100]); return T; }
const MIXED = strokes(14, [[4, 0.6, 12, 88], [6, 0.4, 25, 85], [3, 0.7, 4, 94]]);
/** The home page's clip, an exact loop: a rest, steady strokes, a stop halfway, faster ones, one slow and deep, steady again. */
const HOME = (() => { let t = 0; const T = [[0, 88]]; for (const [n, ...v] of [[1, 0.6, 88], [3, 0.6, 8, 0.6, 88], [1, 0.5, 50, 0.5, 50, 0.5, 88], [5, 0.35, 24, 0.35, 80], [1, 0.9, 4, 0.9, 90], [2, 0.6, 8, 0.6, 88]]) for (let i = 0; i < n; i++) for (let k = 0; k < v.length; k += 2) { t += v[k]; T.push([r4(t), v[k + 1]]); } return T; })();
export function posAt(t, T = TURNS) {
  let i = 0; while (i < T.length - 2 && T[i + 1][0] <= t) i++;
  const [a, p] = T[i], [b, q] = T[i + 1], u = b <= a ? 0 : clamp((t - a) / (b - a));
  return p + (q - p) * (0.5 - 0.5 * Math.cos(Math.PI * u));
}

// ---- cameras. The scene's y is the rod's axis (foot at rodY, the sleeve above it) ----
const add = (...v) => v.reduce((a, b) => a.map((x, i) => x + b[i])), mul = (a, k) => a.map((x) => x * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => mul(a, 1 / Math.hypot(...a));
const studio = ({ s, v, c }) => ({ L: unit(add(mul(s, -0.45), mul(v, 0.8), mul(c, 0.62))), F: unit(add(mul(s, 0.85), mul(v, 0.1), mul(c, 0.55))) });
/** ang: where the axis points on the screen, from the foot to the sleeve (0 = right, 90 = up); el: the camera is this far round on the rod's side; aim: the axis height at the center. Degrees. */
function view({ ang, el, dist, aim, side = 0, light }) {
  const c = [0, -Math.sin(el * D), Math.cos(el * D)], a = unit(add([0, 1, 0], mul(c, -c[1]))), p = cross(c, a), C = Math.cos(ang * D), S = Math.sin(ang * D);
  const s = add(mul(a, C), mul(p, -S)), v = add(mul(a, S), mul(p, C)), eye = add([0, aim, 0], mul(p, side), mul(c, dist));
  return { s, v, c, eye, ...(light || studio({ s, v, c })) };
}
/** The camera goes around the upright; the axis leans over by `lean`. phi 0 = the lean seen from the side. */
function around({ phi, el, lean, dist, aim }) {
  const X = [Math.cos(lean * D), -Math.sin(lean * D), 0], Y = [Math.sin(lean * D), Math.cos(lean * D), 0], o = (w) => [dot(w, X), dot(w, Y), w[2]];
  const at = (f) => { const c = o([Math.cos(el * D) * Math.sin(f * D), Math.sin(el * D), Math.cos(el * D) * Math.cos(f * D)]), s = unit(cross(o([0, 1, 0]), c)); return { c, s, v: cross(c, s) }; };
  const b = at(phi); return { ...b, eye: add([0, aim, 0], mul(b.c, dist)), ...studio(at(-60)) };
}

// ---- the table: per clip its length, turns, cuts, the frames to paint on, and what the picture shows at time t. move = how much of the stroke the rod makes (0 = the sleeve moves) ----
const LEAN = { ang: 23, el: 32, dist: 8.2, aim: 2.5 };
const CLIPS = {
  sample: { dur: 46, turns: TURNS, cuts: CUTS, paint: [8, 396, 815], at: (t) => {
    const flash = Math.max(...AT.bursts.map((b, i) => (t < b ? 0 : [1, 0.9, 0.8, 0.7][i] * Math.exp(-(t - b) * 7))));
    if (t < CUTS[0] / FPS) return { move: 0, cam: view({ ...LEAN, dist: lerp(8.6, 7.8, t / 13.2) }) };
    if (t < CUTS[1] / FPS) return { move: 1, cam: view({ ang: 80, el: 42, dist: 7.1, aim: 1.75 }) };
    return { move: 0.5, flash, cam: view({ ang: 169, el: 27, dist: 7.3, aim: 2.72 }) };
  } },
  hidden: { dur: 14, turns: MIXED, cuts: [], paint: [8], at: () => ({ move: 0, len: 1.5, sh: 0.9, box: [2.1, 0.75, 1.05], panel: [1.28, 1.25, 1.12, 1], cam: view({ ang: 78, el: -10, dist: 12, aim: 1.2 }) }) },
  camera: { dur: 14, turns: MIXED, cuts: [], paint: [8], at: (t) => {                        // a camera held by hand; at 7.4 s it finds a new framing in half a second
    const w = (f, p) => Math.sin(t * f * 2 * Math.PI + p), k = ss(7.4, 7.9, t);
    const base = view(LEAN), cam = view({ ang: 24 + 3 * w(0.23, 1) + 1 * w(0.71, 0) + 4 * k, el: 32 + 4 * w(0.17, 2), dist: 9.9 + 0.5 * w(0.13, 0) - 1.1 * k + 0.08 * w(0.9, 1), aim: 2.5, light: { L: base.L, F: base.F } });
    return { move: 0, cam, off: [125 * w(0.19, 0.4) + 22 * w(0.83, 2) + 6 * w(2.1, 0) - 90 + 170 * k, 38 * w(0.27, 1.7) + 9 * w(1.1, 0) + 4 * w(2.6, 1) + 14 - 10 * k] };
  } },
  orbit: { dur: 14, turns: MIXED, cuts: [], paint: [8], at: (t) => ({ move: 0, cam: around({ phi: lerp(-140, 0, t / 14), el: -8, lean: 42, dist: 10.2, aim: 2.6 }) }) },
  covered: { dur: 14, turns: MIXED, cuts: [], paint: [8, 348], at: (t) => ({ move: 0, bar: [(t - 7) * -1.95, 1.6, 1, 78 * D], cam: view({ ...LEAN, ang: 18, el: 28 }) }) },
  cutaway: { dur: 16, turns: strokes(16, [[14, 0.5, 12, 90]]), cuts: [195, 270], paint: [8, 288], at: (t) => (t * FPS > 194.99 && t * FPS < 269.99
    ? { move: 0, cube: [1, t * 0.5], cam: view({ ang: 90, el: -24, dist: 7.6, aim: 0 }) } : { move: 0, cam: view({ ...LEAN, ang: 152, el: 30 }) }) },
  home: { dur: HOME.at(-1)[0], turns: HOME, cuts: [], paint: [0], at: () => ({ move: 0, cam: view({ ang: 16, el: 24, dist: 7.8, aim: 2.5 }) }) },   // the home page's tracker view (dev/demo-rod.mjs)
  drawn: { dur: 10, turns: Array.from({ length: 21 }, (_, i) => [i / 2, i % 2 ? 6 : 96]), cuts: [], paint: [0], step: 0.1, at: () => ({ move: 0, ink: 1, cam: view({ ...LEAN, ang: 26, el: 30, dist: 8.5 }) }) },   // on threes: ten drawings a stroke
};

/** Everything the shader and the truth need at time t. */
export function stateAt(name, t) {
  const C = CLIPS[name], q = C.step ? Math.floor(t / C.step + 1e-6) * C.step : t, pos = posAt(q, C.turns), s = { len: 2.8, sh: 2.7, flash: 0, ink: 0, box: [0, 0, 0], panel: [0, 0, 0, 0], bar: [0, 0, 0, 0], cube: [0, 0], off: [0, 0], ...C.at(q) };
  s.pos = pos; s.rodY = s.len * (1 - pos / 100) * s.move; s.lip = s.rodY + s.len * pos / 100;
  return s;
}
/** A point of the scene -> picture shares, 0 to 1, y down. */
export function project(s, p) { const d = add(p, mul(s.cam.eye, -1)), z = -dot(d, s.cam.c) * TAN; return [0.5 + (dot(d, s.cam.s) / z * H / 2 + s.off[0]) / W, 0.5 - (dot(d, s.cam.v) / z * H / 2 + s.off[1]) / H]; }
/** A point on a round part: at axis height y, th degrees round from the side that faces the camera. */
function skin(s, r, y, th) { const e = s.cam.eye, a = Math.atan2(e[0], e[2]) + th * D; return [r * Math.sin(a), y, r * Math.cos(a)]; }
/** Where a person would paint the parts on frame f, as strokes of the Groups brush: picture shares, the radius a share of the height. */
export function seedStrokes(f, name = 'sample') {
  const s = stateAt(name, f / FPS), n4 = (v) => +v.toFixed(4), inside = (p) => p[0] > 0.004 && p[0] < 0.996 && p[1] > 0.006 && p[1] < 0.994;
  const px = (y) => { const a = project(s, [0, y, 0]), b = project(s, add([0, y, 0], s.cam.s)), c = project(s, add([0, y, 0], s.cam.v)); return Math.max(Math.hypot((b[0] - a[0]) * W, (b[1] - a[1]) * H), Math.hypot((c[0] - a[0]) * W, (c[1] - a[1]) * H)); };   // px a unit at this height
  const out = (who, part, r, y, lines) => ({ [`${who}_${part}`]: { who, part, radius: n4(r * px(y) / H), strokes: lines.map((l) => l.map((p) => project(s, p)).filter(inside).map((p) => p.map(n4))).filter((l) => l.length > 1) } });
  if (s.box[0]) {   // the two blocks: rows on the face, left and right of the panel, or across where it does not reach
    const free = (p) => { const e = s.cam.eye, u = (1.8 - p[2]) / (e[2] - p[2]), x = lerp(p[0], e[0], u), y = lerp(p[1], e[1], u); return Math.abs(x) > s.panel[1] + 0.24 || Math.abs(y - s.panel[0]) > s.panel[2] + 0.24; };
    const rows = (cy) => [-0.42, 0, 0.42].flatMap((dy) => { const segs = [[]]; for (let x = -1.8; x <= 1.81; x += 0.2) { const p = [x, cy + dy, s.box[2]]; if (free(p)) segs.at(-1).push(p); else if (segs.at(-1).length) segs.push([]); } return segs; });
    return { ...out('c2', 'torso', 0.2, 0, rows(s.rodY - 0.3)), ...out('c1', 'torso', 0.2, 2, rows(s.lip + s.sh + 0.45)) };
  }
  const run = (r, a, b, ths, n) => ths.map((th) => Array.from({ length: n }, (_, i) => skin(s, r, lerp(a, b, i / (n - 1)), th)));
  // the rod from its round outer end to the rim: SAM is asked for what the paint covers
  const facing = -s.cam.c[1] > 0 ? 0 : 0.1;
  return { ...out('c2', 'penis', R * 0.3, s.rodY + 1, [-45, -15, 15, 45].map((th) => [...(-s.cam.c[1] > 0.5 ? [80, 60, 40, 20] : [50, 25]).map((q) => skin(s, R * Math.cos(q * D), s.rodY + R * (1 - Math.sin(q * D)), th)), ...run(R, s.rodY + R, Math.min(s.lip - 0.2 - facing, s.rodY + s.len - R * 0.75), [th], 7)[0]])), ...out('c1', 'torso', SO * 0.24, s.lip + 1, run(SO, s.lip + 0.32, s.lip + s.sh - 0.32, [-48, -24, 0, 24, 48], 9)) };
}

export function truthOf(name, clip) {
  const C = CLIPS[name], N = C.dur * FPS, b = readFileSync(clip), fr = (s) => Math.round(s * FPS), at = name === 'sample' ? AT : {};
  const S = Array.from({ length: N }, (_, i) => stateAt(name, i / FPS)), pt = (s, y) => project(s, skin(s, R, y, 0)).map(r4);
  return {
    what: `The true stroke of the clip "${name}" (dev/sample/make-clips.mjs). pos 0 = the rod is all the way in the sleeve, 100 = it is free. CC0.`,
    fps: FPS, frames: N, width: W, height: H, sha256: createHash('sha256').update(b).digest('hex'), bytes: b.length,
    cuts: C.cuts, ...(name === 'sample' ? { pause: AT.pause.map(fr), peak: fr(AT.bursts[0]) } : {}),
    marks: Object.fromEntries(Object.entries(at).map(([k, v]) => [k, Array.isArray(v) ? v.map(fr) : fr(v)])),
    turns: C.turns.map(([t, p]) => [Math.round(t * 1000), p]), turnFrames: C.turns.map(([t, p]) => [fr(t), p]),
    seeds: C.paint.map((frame) => ({ frame, groups: seedStrokes(frame, name) })),
    pos: S.map((s) => +s.pos.toFixed(1)),
    foot: S.map((s) => (s.cube[0] ? null : pt(s, s.rodY + R))), rim: S.map((s) => (s.cube[0] ? null : pt(s, s.lip))),   // on the side of the rod that faces the camera, picture shares: where its round end begins, where it goes into the sleeve
  };
}

/** The scene in one headless Edge page: draw(state) -> png, ids(state, points) -> the part under each point (1 rod, 2 sleeve, 3 and 4 the blocks). */
async function open() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] }), pg = await browser.newPage();
  await pg.setContent(`<canvas id=c width=${W} height=${H}></canvas>`);
  await pg.evaluate(({ frag, W, H, TAN }) => {
    const c = document.getElementById('c'), gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }), p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); gl.useProgram(p);
    const set = (o) => { for (const [n, v] of Object.entries(o)) { const a = [v].flat(); gl[`uniform${a.length}fv`](gl.getUniformLocation(p, n), a); } };
    const paint = (s, id) => { set({ uRes: [W, H], uPos: s.pos, uRodY: s.rodY, uLen: s.len, uSh: s.sh, uEye: s.cam.eye, uS: s.cam.s, uV: s.cam.v, uC: s.cam.c, uL: s.cam.L, uF: s.cam.F, uTan: TAN, uOff: s.off, uBox: s.box, uPanel: s.panel, uBar: s.bar, uCube: s.cube, uFlash: s.flash, uInk: s.ink, uId: id }); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    window.draw = (s) => { paint(s, 0); return c.toDataURL('image/png').slice(22); };
    window.ids = (s, pts) => { paint(s, 1); const b = new Uint8Array(4); return pts.map(([x, y]) => { gl.readPixels(Math.min(W - 1, Math.floor(x * W)), Math.min(H - 1, Math.floor((1 - y) * H)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return Math.round(b[0] / 25.5); }); };
  }, { frag: readFileSync(join(here, 'scene.frag'), 'utf8'), W, H, TAN });
  return { draw: async (s) => Buffer.from(await pg.evaluate((s) => window.draw(s), s), 'base64'), ids: (s, pts) => pg.evaluate(([s, p]) => window.ids(s, p), [s, pts]), close: () => browser.close() };
}
async function checkSeeds(sc, name) {
  for (const f of CLIPS[name].paint) for (const [k, g] of Object.entries(seedStrokes(f, name))) {
    const want = g.part === 'penis' ? 1 : g.who === 'c2' ? 3 : name === 'hidden' ? 4 : 2, ids = await sc.ids(stateAt(name, f / FPS), g.strokes.flat()), bad = ids.filter((i) => i !== want).length;
    if (bad || !ids.length) throw new Error(`${name} frame ${f}: ${bad} of ${ids.length} brush points are not on ${k}`);
  }
  console.log(`${name}: the brush strokes lie on their parts`);
}

async function main([name, ...a]) {
  const arg = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d), C = CLIPS[name];
  if (!C) return console.log(`which clip? ${Object.keys(CLIPS).join(' | ')} (see the head of dev/sample/make-clips.mjs)`);
  const own = name === 'sample', fps = +arg('fps', FPS), from = +arg('from', 0), to = +arg('to', C.dur * fps), whole = !from && to === C.dur * fps && fps === FPS;
  const out = arg('out', own ? join(here, '../../sample/Pawscript sample.mp4') : join(here, 'clips', `${name}.mp4`));
  const writeTruth = () => { const t = truthOf(name, out), to_ = own && !a.includes('--out') ? join(here, 'truth.json') : out.replace(/\.mp4$/, '.json'); writeFileSync(to_, JSON.stringify(t)); console.log(`${out}: ${(t.bytes / 1e6).toFixed(2)} MB, sha256 ${t.sha256.slice(0, 12)}, ${t.turns.length} turns`); };
  const sc = await open();
  try {
    await checkSeeds(sc, name);
    if (a.includes('--truth')) return writeTruth();
    if (a.includes('--stills')) { const dir = arg('out', join(here, 'clips')); mkdirSync(dir, { recursive: true }); for (const f of arg('stills').split(',').map(Number)) writeFileSync(join(dir, `${name}-${String(f).padStart(4, '0')}.png`), await sc.draw(stateAt(name, f / fps))); return; }
    mkdirSync(dirname(out), { recursive: true });
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', arg('crf', own ? '23' : '20'), '-pix_fmt', 'yuv420p',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', '60', '-threads', '4', '-movflags', '+faststart', '-map_metadata', '-1',
      '-fflags', '+bitexact', '-flags:v', '+bitexact', '-metadata', `title=Pawscript ${name} (CC0)`, out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
    for (let f = from; f < to; f++) { const b = await sc.draw(stateAt(name, f / fps)); await new Promise((r) => ff.stdin.write(b, r)); if (f % 150 === 0) console.log(`${name} ${f} / ${to}`); }
    ff.stdin.end(); await done;
    if (whole) writeTruth();
  } finally { await sc.close(); }
}
if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].replaceAll('/', '\\').toLowerCase()) await main(process.argv.slice(2));
