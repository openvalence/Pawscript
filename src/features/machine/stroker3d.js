// stroker3d.js -- the Stroker's 3D view (paw-ttky, paw-rdyrm): the solved section (softbody.js, placed by strokerdraw.js) turned
// round the axis and with a wedge cut out on the camera's side, over a plain gray turned rod on a soft base plate. World in mm: the plate at
// y = 0, the rod along +y (y = mm from the base), round the y axis. Its own small WebGL program (lathe surfaces with a color
// per vertex, a soft wrap light, a fresnel edge, lines in the material's own coordinates); the camera math is the Machine's
// (camera.js, gl3d.js project / mul / keepScene). Colors: the wall by its contact pressure (pressColor), everything else neutral.
// The wedge follows the camera, so the wall's two cut faces are always toward the eye: what the wall does
// (squash, bulge, drag, lag, recoil) reads off them, the camera itself never follows the sleeve.
// The handles (tip = length, side = girth, rim = the end's length, the plate's edge = its depth, the window's two markers) are
// screen-space points projected from the model (handles3d), each with its drag direction in px per mm (dragMm).
import { mul, project } from './gl3d.js';
import { validCam, viewOf } from './camera.js';
import { caseRadius } from './stroker.js';
import { LINE, ROD, PLATE, SKIN, pressColor } from './strokerdraw.js';

/** The stroker's camera presets per orientation. Upright: the rod up the screen (front, 3/4, from above);
 *  lying: along +y across the screen (side, 3/4 from the end's side, end-on). A round part looks the same from every side. */
export const PRESETS_BY = Object.freeze({
  up: { front: { az: 0, el: 8 }, quarter: { az: 38, el: 18 }, top: { az: 20, el: 72 } },
  side: { side: { az: 90, el: 6 }, quarter: { az: 125, el: 24 }, tip: { az: 180, el: 12 } },
});
export const UP_TILT = Math.PI / 2;
/** A preset's camera: framed on the rod (its middle, in the world's frame for the orientation). */
export const strokerCam = (k, L, orient = 'side') => ({ ...(PRESETS_BY[orient]?.[k] || PRESETS_BY[orient === 'up' ? 'up' : 'side'].quarter), zoom: 1, pan: orient === 'up' ? [0, 0, L * 0.5] : [0, L * 0.55, 0], shift: 0 });
/** stroker.cam / stroker.camUp as stored (paw-garg): the pan as a fraction of the length L. */
export const camToStore = (c, L) => ({ az: c.az, el: c.el, zoom: c.zoom, shift: c.shift, panL: c.pan.map((v) => v / L) });
/** The camera from its setting (camToStore, or an older one with the pan in mm), else the orientation's 3/4 view. */
export const camOf = (stored, L, orient = 'side') => (stored && typeof stored === 'object'
  ? validCam(Array.isArray(stored.panL) ? { ...stored, pan: stored.panL.map((v) => v * L) } : stored) : strokerCam('quarter', L, orient));
// upright: model (x, y, z) -> world (-x, z, y): the axis up (a rotation: det +1)
const UPM = Float32Array.of(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
const fromWorld = (p) => [-p[0], p[2], p[1]];
/** The view in the model's frame for an orientation (upright: the model turned so +y points up); eye / dir / right /
 *  up come back in the model's frame (the lighting, the handles' sides). */
export const orientView = (v, orient) => (orient === 'up' ? { ...v, vp: mul(v.vp, UPM), eye: fromWorld(v.eye), dir: fromWorld(v.dir), right: fromWorld(v.right), up: fromWorld(v.up), tilt: UP_TILT } : v);
/** Distance at zoom 1 that fits the model's key points (model frame) on the canvas for this camera and orientation
 *  (camera.js fitDist's bisection, with the model turned). */
export function fitView(cam, pts, w, h, orient, margin = 0.9) {
  const c = { ...cam, zoom: 1, pan: [0, 0, 0] };
  const ok = (d) => { const v = orientView(viewOf(c, d, w, h), orient); return pts.every((q) => { const x = v.vp[0] * q[0] + v.vp[4] * q[1] + v.vp[8] * q[2] + v.vp[12], y = v.vp[1] * q[0] + v.vp[5] * q[1] + v.vp[9] * q[2] + v.vp[13], ww = v.vp[3] * q[0] + v.vp[7] * q[1] + v.vp[11] * q[2] + v.vp[15]; return ww > 0 && Math.abs(x / ww) <= margin && Math.abs(y / ww) <= margin; }); };
  let a = 30, b = 30000;
  if (ok(a)) return a;
  for (let i = 0; i < 32; i++) { const m = Math.sqrt(a * b); if (ok(m)) b = m; else a = m; }
  return b;
}

// ---- pure helpers ----
/** Screen px moved by (dx, dy) -> mm along a handle's drag direction (a = px per mm on screen); 0 when the direction is
 *  edge-on (shorter than 0.05 px per mm: looking along it). */
export function dragMm(a, dx, dy) {
  const l2 = a[0] * a[0] + a[1] * a[1];
  return l2 < 0.0025 ? 0 : (dx * a[0] + dy * a[1]) / l2;
}
/** The radial direction across the axis that points most up the screen (the girth handle's side), from the view's up. */
export function sideOf(up) {
  const x = up[0], z = up[2], l = Math.hypot(x, z);
  return l < 1e-6 ? [0, 0, 1] : [x / l, 0, z / l];
}

/**
 * The handles in screen px for the view (vp on a w x h canvas): [{key, x, y, a: px per mm of its drag, at: world}].
 * tip / glans (the end's length: its rim) drag along the axis, girth across it (side), pad on the base plate's
 * edge, down / up along a rail under the model (offset `under` mm the other way from the side).
 */
export function handles3d({ L, glansMm, R, rig, outer, c = 0 }, view, w, h) {
  const P = (p) => project(view.vp, p, w, h);
  // the side across the axis that shows most on screen (from the view's up or its right: upright, the axis runs up the
  // screen and the handles and the rail go sideways)
  const spread = (d) => { const a = P([0, L / 2, 0]), b = P([d[0] * 10, L / 2, d[2] * 10]); return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const cu = sideOf(view.up), cr = sideOf(view.right), side = spread(cu) >= spread(cr) * 0.8 ? cu : cr, under = outer + 14;
  const at = (y, r = 0, dir = side) => [dir[0] * r, y, dir[2] * r];
  const per = (p, d) => { const a = P(p), b = P([p[0] + d[0], p[1] + d[1], p[2] + d[2]]); return { x: a[0], y: a[1], wv: a[2], a: [b[0] - a[0], b[1] - a[1]] }; };
  const Y = [0, 1, 0], mk = (key, p, d) => ({ key, at: p, ...per(p, d) });
  const neg = [-side[0], 0, -side[2]], padR = R + 22;
  return [
    mk('tip', at(L + 3), Y),
    mk('girth', at(L * 0.42, R), side),
    mk('glans', at(L - glansMm, R * 1.05, neg), [0, -1, 0]),
    mk('pad', at(-c - 4, padR, side), [0, -1, 0]),
    mk('down', at(rig.downMm, under, neg), Y),
    mk('up', at(rig.upMm, under, neg), Y),
  ].filter((q) => q.wv > 0);
}
/** The nearest handle within `hit` px, or null. */
export function hitHandle(hs, x, y, hit = 14) {
  let best = null, bd = hit;
  for (const q of hs) { const d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; best = q; } }
  return best;
}

// ---- the scene ----
const VS = `attribute vec3 aPos; attribute vec3 aNor; attribute vec4 aCol; attribute float aM;
uniform mat4 uVP; uniform vec3 uO; varying vec3 vP; varying vec3 vN; varying vec4 vC; varying float vM;
void main() { vP = aPos + uO; vN = aNor; vC = aCol; vM = aM; gl_Position = uVP * vec4(vP, 1.0); }`;
// uLine: [spacing mm, strength]; uMat: [ambient, specular, shine, fresnel alpha]
const FS = `precision mediump float; varying vec3 vP; varying vec3 vN; varying vec4 vC; varying float vM;
uniform vec3 uEye; uniform vec3 uLight; uniform vec2 uLine; uniform vec4 uMat; uniform float uAlpha; uniform float uFlat;
void main() {
  vec3 V = normalize(uEye - vP), N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  float d = dot(N, uLight) * 0.5 + 0.5, rim = pow(1.0 - max(0.0, dot(N, V)), 2.5), sp = pow(max(0.0, dot(N, normalize(uLight + V))), uMat.z) * uMat.y;
  vec3 c = vC.rgb * mix(uMat.x + (1.0 - uMat.x) * d * d * 1.25, 1.0, uFlat);
  if (uLine.y > 0.0) {
    float x = vM / uLine.x, f = abs(fract(x + 0.5) - 0.5) * uLine.x;
#ifdef GL_OES_standard_derivatives
    float w = max(0.32, fwidth(vM) * 0.9);
#else
    float w = 0.4;
#endif
    c *= 1.0 - uLine.y * (1.0 - smoothstep(w * 0.5, w * 1.2, f));
  }
  c += vec3(sp) + rim * uMat.w * 0.35;
  gl_FragColor = vec4(c, clamp(uAlpha * vC.a + rim * uMat.w, 0.0, 1.0));
}`;
const NS = 34, OPEN = (110 * Math.PI) / 180, KEPT = 2 * Math.PI - OPEN;   // segments over what is kept; the wedge cut out toward the camera
/** A surface of revolution from a polyline of n points over seg segments: positions, normals, colors, the material coordinate. */
const lathe = (n, seg) => {
  const nv = n * (seg + 1), idx = new Uint16Array((n - 1) * seg * 6);
  for (let i = 0, q = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1; }
  return { n, seg, pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), col: new Float32Array(nv * 4), mat: new Float32Array(nv), idx };
};
/** Fill it: r, y, color (rgba) and material coordinate per point, from angle a0 over span. */
function turn(M, r, y, col, mat, a0 = 0, span = 2 * Math.PI) {
  const { n, seg } = M;
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); let tr = r[q] - r[p], ty = y[q] - y[p]; const l = Math.hypot(tr, ty) || 1; tr /= l; ty /= l;
    for (let j = 0; j <= seg; j++) {
      const a = a0 + (span * j) / seg, c = Math.cos(a), s = Math.sin(a), v = i * (seg + 1) + j;
      M.pos[3 * v] = r[i] * c; M.pos[3 * v + 1] = y[i]; M.pos[3 * v + 2] = r[i] * s;
      M.nor[3 * v] = ty * c; M.nor[3 * v + 1] = -tr; M.nor[3 * v + 2] = ty * s;
      M.col.set(col[i], 4 * v); M.mat[v] = mat ? mat[i] : 0;
    }
  }
  return M;
}
/** The two cut faces: the section's own quads in the planes at a0 and a0 + KEPT. */
const faces = (nc, m) => {
  const n = nc * m, idx = new Uint16Array((nc - 1) * (m - 1) * 12); let q = 0;
  for (const o of [0, n]) for (let i = 0; i < nc - 1; i++) for (let j = 0; j < m - 1; j++) { const a = o + i * m + j, b = a + m; idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1; }
  return { pos: new Float32Array(6 * n), nor: new Float32Array(6 * n), col: new Float32Array(8 * n), mat: new Float32Array(2 * n), idx };
};
/** The kept part's first angle for a camera at eye (model frame): the wedge opens toward it. prev: kept when looking along the axis. */
export const cutAngle = (eye, prev = 0) => (Math.hypot(eye[0], eye[2]) < 0.12 * Math.abs(eye[1]) ? prev : Math.atan2(eye[2], eye[0]) + OPEN / 2);

function compile(gl) {
  const ext = gl.getExtension('OES_standard_derivatives'), prog = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, (ext ? '#extension GL_OES_standard_derivatives : enable\n' : '') + FS]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program: ' + gl.getProgramInfoLog(prog));
  return prog;
}

export class StrokerScene {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'low-power' })); if (!gl) throw new Error('no WebGL');
    this.canvas = canvas; this.lost = false; const p = (this.prog = compile(gl)); gl.useProgram(p); gl.enable(gl.DEPTH_TEST);
    this.U = Object.fromEntries(['uVP', 'uO', 'uEye', 'uLight', 'uLine', 'uMat', 'uAlpha', 'uFlat'].map((n) => [n, gl.getUniformLocation(p, n)]));
    this.A = { pos: [gl.getAttribLocation(p, 'aPos'), 3], nor: [gl.getAttribLocation(p, 'aNor'), 3], col: [gl.getAttribLocation(p, 'aCol'), 4], mat: [gl.getAttribLocation(p, 'aM'), 1] };
    this.B = {}; this.cut = 0;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
  }
  #put(name, M) {
    const { gl } = this; let b = this.B[name];
    if (!b || b.size !== M.pos.length) { if (b) for (const k in b.buf) gl.deleteBuffer(b.buf[k]); b = this.B[name] = { size: M.pos.length, buf: { pos: gl.createBuffer(), nor: gl.createBuffer(), col: gl.createBuffer(), mat: gl.createBuffer(), idx: gl.createBuffer() }, n: M.idx.length }; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.buf.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.idx, gl.STATIC_DRAW); }
    for (const k of ['pos', 'nor', 'col', 'mat']) { gl.bindBuffer(gl.ARRAY_BUFFER, b.buf[k]); gl.bufferData(gl.ARRAY_BUFFER, M[k], gl.DYNAMIC_DRAW); }
  }
  #draw(name, { o = [0, 0, 0], alpha = 1, mat = [0.45, 0.2, 20, 0], line = [LINE, 0], flat = 0, from = 0, count = 0 } = {}) {
    const { gl, U, A } = this, b = this.B[name]; if (!b) return;
    for (const k in A) { const [loc, n] = A[k]; if (loc < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b.buf[k]); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); }
    gl.uniform3fv(U.uO, o); gl.uniform1f(U.uAlpha, alpha); gl.uniform4fv(U.uMat, mat); gl.uniform2fv(U.uLine, line); gl.uniform1f(U.uFlat, flat);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.buf.idx); gl.drawElements(gl.TRIANGLES, count || b.n - from, gl.UNSIGNED_SHORT, from * 2);
  }
  /** One frame: f {w, h, dpr, view (the model's frame: orientView), geo (strokerdraw.js geoOf), plate (mm it is pressed in), skin (placeSkin), sec, pts (placeSection), sleeve,
   *  seat, showCase, colors {bg, hot, tint, edge}}. */
  render(f) {
    const { gl, U } = this, W = Math.max(1, Math.round(f.w * f.dpr)), H = Math.max(1, Math.round(f.h * f.dpr)), v = f.view, { L, core: rp } = f.geo, K = f.colors;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    if (this.rodFor !== rp) {   // the rod and its plate: rebuilt only with the size
      this.rodFor = rp; const r = [0], y = [L + 0.01]; for (let s = 0; s < rp.length; s += s < 60 ? 1 : 2) { r.push(rp[s]); y.push(L - s); }
      const end = f.geo.end, tone = (z) => { const s = L - z; return s < end - 0.6 ? 0.8 : s < end + 0.6 ? 0.35 : 1; };   // (the end piece, a seam, the rod: two turned parts)
      this.#put('rod', turn(lathe(r.length, 56), r, y, y.map((z) => [...ROD.map((x) => x * tone(z)), 1]), y));
      const R = rp[Math.min(rp.length - 1, L)] + 22, pr = [0.1, R - 2.5, R - 0.7, R, R, R - 1], py = [0, 0, -0.7, -2.5, -8, -9]; this.#put('plate', turn(lathe(6, 56), pr, py, pr.map(() => [...PLATE, 1])));
    }
    gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.depthMask(true); gl.clearColor(...K.bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const l = [0, 1, 2].map((i) => v.dir[i] - 0.55 * v.right[i] + 0.65 * v.up[i]), ll = Math.hypot(...l);   // (dir points from the pivot to the eye: the light sits by the camera)
    gl.uniformMatrix4fv(U.uVP, false, v.vp); gl.uniform3fv(U.uEye, v.eye); gl.uniform3fv(U.uLight, l.map((x) => x / ll));
    this.#draw('plate', { o: [0, -(f.plate || 0), 0], mat: [0.45, 0.1, 10, 0] });
    this.#draw('rod', { mat: [0.42, 0.22, 26, 0], line: [10, 0.16] });
    const a0 = (this.cut = cutAngle(v.eye, this.cut)), S = (this.S ||= {}), nrm = [[Math.sin(a0), -Math.cos(a0)], [-Math.sin(a0 + KEPT), Math.cos(a0 + KEPT)]];   // (each cut face looks into the wedge)
    if (f.skin?.n > 1) {   // the skin: a layer on the rod, cut open with the sleeve
      const { n, z, inn, out, mat } = f.skin, tone = [...SKIN, 1]; if (S.sn !== n) { S.sn = n; S.skin = lathe(n, NS); S.skinCut = faces(n, 2); }
      turn(S.skin, out, z, z.map(() => tone), mat, a0, KEPT); this.#put('skin', S.skin);
      const E = S.skinCut; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) for (const [h, a] of [a0, a0 + KEPT].entries()) { const k = 2 * h * n + 2 * i + j, r = j ? out[i] : inn[i]; E.pos.set([r * Math.cos(a), z[i], r * Math.sin(a)], 3 * k); E.nor.set([nrm[h][0], 0, nrm[h][1]], 3 * k); E.col.set(tone, 4 * k); E.mat[k] = mat[i]; }
      this.#put('skinCut', E);
      this.#draw('skin', { mat: [0.45, 0.12, 14, 0], line: [LINE, 0.16] }); this.#draw('skinCut', { mat: [0.6, 0, 10, 0], flat: 0.6, line: [LINE, 0.4] });
    }
    if (!f.sec || !f.pts) return;
    const { nc, m, P, rest } = f.sec, pts = f.pts;
    // the section's boundary as one line: the outside (far end -> entrance), the entrance's face, the channel (-> far end), the far face
    const N = 2 * nc + 2 * (m - 2) + 1, r = [], y = [], col = [], mat = [], tint = K.tint, nOut = nc;
    const add = (i, j, c, al) => { const k = 2 * (i * m + j); r.push(pts[k]); y.push(pts[k + 1]); mat.push(rest ? rest[k + 1] : 0); col.push([...c, al]); };
    for (let i = nc - 1; i >= 0; i--) add(i, m - 1, tint, 0.5);
    for (let j = m - 2; j > 0; j--) add(0, j, tint, 0.7);
    for (let i = 0; i < nc; i++) add(i, 0, pressColor(tint, K.hot, P[i]), 0.75);
    for (let j = 1; j < m; j++) add(nc - 1, j, tint, 0.7);
    if (S.key !== `${nc}|${m}`) { S.key = `${nc}|${m}`; S.shell = lathe(N, NS); S.face = faces(nc, m); }
    turn(S.shell, r, y, col, mat, a0, KEPT); this.#put('shell', S.shell);
    const F = S.face, n = nc * m;
    for (let i = 0, q = 0; i < nc; i++) for (let j = 0; j < m; j++, q++) {
      const c = pressColor(tint, K.hot, P[i] * (1 - (0.8 * j) / (m - 1)));
      for (const [o, a, h] of [[0, a0, 0], [n, a0 + KEPT, 1]]) {
        const k = o + q, N2 = nrm[h]; F.pos[3 * k] = pts[2 * q] * Math.cos(a) + N2[0] * 0.05; F.pos[3 * k + 1] = pts[2 * q + 1]; F.pos[3 * k + 2] = pts[2 * q] * Math.sin(a) + N2[1] * 0.05;
        // (the cut's edges a little rounded over: the light rolls off them as on a cut gel)
        const e = m > 2 ? (j === 0 ? -0.75 : j === m - 1 ? 0.75 : 0) : 0, c1 = Math.cos(a) * e, s1 = Math.sin(a) * e, l3 = Math.hypot(1, e);
        F.nor[3 * k] = (N2[0] + c1) / l3; F.nor[3 * k + 1] = 0; F.nor[3 * k + 2] = (N2[1] + s1) / l3; F.col[4 * k] = c[0]; F.col[4 * k + 1] = c[1]; F.col[4 * k + 2] = c[2]; F.col[4 * k + 3] = 1; F.mat[k] = rest ? rest[2 * q + 1] : 0;
      }
    }
    this.#put('face', F);
    // the case: a thin clear shell round the kept half, its cut edges
    const Lc = f.showCase && f.sleeve.caseMm;
    if (Lc) {
      const cn = 36, cr = [], cy = [], front = f.seat - (f.sleeve.frontMm || 0);
      for (let i = 0; i < cn; i++) { const x = (Lc * i) / (cn - 1); cr.push(caseRadius(f.sleeve, x)); cy.push(front + x); }
      if (!f.sleeve.open) { cr.push(0.1); cy.push(front + Lc); }
      const key = cr.length; if (S.ck !== key) { S.ck = key; S.kase = lathe(key, NS); S.edge = faces(key, 2); }
      turn(S.kase, cr, cy, cr.map(() => [...K.edge, 0.1]), null, a0, KEPT); this.#put('case', S.kase);
      const E = S.edge; for (let i = 0; i < key; i++) for (let j = 0; j < 2; j++) for (const [o, a] of [[0, a0], [2 * key, a0 + KEPT]]) { const k = o + 2 * i + j, rr = Math.max(0, cr[i] - 2.2 * (1 - j)); E.pos.set([rr * Math.cos(a), cy[i] - (j ? 0 : i === key - 1 && !f.sleeve.open ? 2.2 : 0), rr * Math.sin(a)], 3 * k); E.nor.set([nrm[o ? 1 : 0][0], 0, nrm[o ? 1 : 0][1]], 3 * k); E.col.set([...K.edge, 0.55], 4 * k); }
      this.#put('edge', E);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (Lc) this.#draw('case', { mat: [0.6, 0.5, 60, 0.25] });
    const strip = NS * 6, line = [LINE, 0.16];
    this.#draw('shell', { mat: [0.6, 0.35, 30, 0.3], line, count: (nOut - 1) * strip });                       // the outside first (behind),
    this.#draw('shell', { mat: [0.62, 0.45, 36, 0.12], line, from: (nOut - 1) * strip });                      // then the faces and the channel
    gl.depthMask(true); this.#draw('face', { mat: [0.55, 0.3, 14, 0], flat: 0.35, alpha: 0.86, line: [LINE, 0.5] });
    if (Lc) this.#draw('edge', { flat: 1 });
    gl.disable(gl.BLEND);
  }
  destroy() { const { gl } = this; for (const b of Object.values(this.B)) for (const k in b.buf) gl.deleteBuffer(b.buf[k]); gl.deleteProgram(this.prog); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
