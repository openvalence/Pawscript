// dev/guide-tracker-view.mjs -- the guide's film loop-tracker-view: the picture goes over to what the tracker sees (the two masks as solid
// shapes, the points, the visible length of the rod) and back, and the stroke of the same frames runs below. Drawn from a real track,
// demo.json of dev/demo-rod.mjs, frame by frame in headless Edge; the clip is an exact loop, so the film is one too.
//
//   node dev/guide-tracker-view.mjs --from <folder with demo.json and clip.mp4> [--out docs/guide/img] [--only <frame>]     --only: one picture (.png)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { monotone } from '../src/lib/fx-keys.js';

const root = fileURLToPath(new URL('..', import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FROM = resolve(arg('from', '')), OUT = resolve(arg('out', join(root, 'docs/guide/img'))), ONLY = arg('only'), W = 1280, PIC = 720, LANE = 200, POSTER = 250;
const D = JSON.parse(readFileSync(join(FROM, 'demo.json'), 'utf8')), ff = (args, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, windowsHide: true, maxBuffer: 1 << 28 }); if (r.status) throw new Error('ffmpeg: ' + r.stderr); return r.stdout; };
const tmp = mkdtempSync(join(tmpdir(), 'tracker-view-'));
ff(['-i', join(FROM, 'clip.mp4'), '-vf', `scale=${W}:${PIC}:flags=lanczos`, '-q:v', '2', join(tmp, '%04d.jpg')]);
const pics = readdirSync(tmp).sort();
if (pics.length !== D.frames) throw new Error(`${pics.length} pictures, ${D.frames} frames in demo.json`);

// the stroke: a smooth curve through the points that never goes past them, three times round the loop, five values a frame (a pixel each)
const P = [-1, 0, 1].flatMap((k) => D.stroke.map(([f, p]) => [f + k * D.frames, p])).filter((q, i, a) => !i || q[0] > a[i - 1][0]), curve = monotone(P.map((q) => q[0]), P.map((q) => q[1])), LINE = Array.from({ length: D.frames * 15 }, (_, i) => curve(i / 5 - D.frames));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage();
await page.setContent('<canvas></canvas>');
await page.evaluate(({ D, P, LINE, W, PIC, LANE }) => {
  const s = D.shots[0], series = (flat, n) => { const o = flat.slice(); for (let i = n; i < o.length; i++) o[i] += o[i - n]; return o; };
  const n = s.points.group.length, xy = series(s.points.xy, n * 2), shapes = s.outline.map((o) => series(o, D.corners * 2)), measure = series(s.measure, 4);
  const lost = s.points.lost.map((l) => { const o = new Uint8Array(D.frames); for (let i = 0; i < l.length; i += 2) o.fill(1, l[i], l[i] + l[i + 1]); return o; });
  const at = (f) => LINE[Math.round((f + D.frames) * 5)];
  const cv = document.querySelector('canvas'), g = cv.getContext('2d'), K = W / D.unit, ROD = '#ff7a18', SLEEVE = '#a9ccff', ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  cv.width = W; cv.height = PIC + LANE;
  const shape = (v, o) => { const N = D.corners, X = (i) => v[o + ((i + N) % N) * 2] * K, Y = (i) => v[o + ((i + N) % N) * 2 + 1] * K; g.beginPath(); g.moveTo(X(0), Y(0)); for (let i = 0; i < N; i++) g.bezierCurveTo(X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1)); g.closePath(); };
  const dots = (f, group, r, ink) => { g.fillStyle = ink; g.strokeStyle = 'rgba(7,8,11,.75)'; g.lineWidth = 2; for (let j = 0; j < n; j++) if (s.points.group[j] === group && !lost[j][f]) { g.beginPath(); g.arc(xy[(f * n + j) * 2] * K, xy[(f * n + j) * 2 + 1] * K, r, 0, 7); if (group === 1 || group === 2) g.stroke(); g.fill(); } };
  window.draw = async (f, b64) => {
    const im = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob()), see = ease((f - 60) / 36) * ease((D.frames - 42 - f) / 36);
    g.globalAlpha = 1; g.drawImage(im, 0, 0);
    if (see > 0) {
      g.globalAlpha = see; g.fillStyle = '#0c0e14'; g.fillRect(0, 0, W, PIC); g.lineJoin = g.lineCap = 'round';
      dots(f, 0, 3, '#5d6675'); dots(f, 3, 3, '#8b93a1');
      shape(shapes[1], f * D.corners * 2); g.fillStyle = '#34527a'; g.fill(); g.lineWidth = 3; g.strokeStyle = SLEEVE; g.stroke();
      shape(shapes[0], f * D.corners * 2); g.fillStyle = '#a84a0c'; g.fill(); g.strokeStyle = ROD; g.stroke();
      dots(f, 2, 5.5, SLEEVE); dots(f, 1, 5.5, '#ffb27a');
      const [x0, y0, x1, y1] = measure.slice(f * 4, f * 4 + 4).map((v) => v * K), [ax, ay] = s.axis, T = 22;
      for (const [w, ink] of [[9, 'rgba(7,8,11,.8)'], [4, '#f4f7fb']]) { g.lineWidth = w; g.strokeStyle = ink; g.beginPath(); for (const [x, y] of [[x0, y0], [x1, y1]]) { g.moveTo(x + ay * T, y - ax * T); g.lineTo(x - ay * T, y + ax * T); } g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    }
    g.globalAlpha = 1;
    const Y = (p) => PIC + 24 + (1 - p / 100) * (LANE - 48), PX = 5, C = W * 0.5, X = (q) => C + (q - f) * PX;
    g.fillStyle = '#07080b'; g.fillRect(0, PIC, W, LANE); g.fillStyle = '#2a3040'; g.fillRect(0, PIC, W, 1);
    for (const p of [0, 50, 100]) { g.fillStyle = '#1b202c'; g.fillRect(0, Math.round(Y(p)), W, 1); }
    g.beginPath(); for (let x = -4; x <= W + 4; x += 2) g.lineTo(x, Y(at(f + (x - C) / PX))); g.lineWidth = 3.5; g.strokeStyle = '#4da6ff'; g.stroke();
    for (const [q, p] of P) { const x = X(q); if (x < -9 || x > W + 9) continue; g.beginPath(); g.arc(x, Y(p), 5, 0, 7); g.fillStyle = '#07080b'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#eceff4'; g.stroke(); }
    g.fillStyle = '#ff5ca8'; g.fillRect(C - 1, PIC, 2, LANE); g.beginPath(); g.arc(C, Y(at(f)), 7, 0, 7); g.fill();
    g.fillStyle = '#8b93a1'; g.font = '600 15px "Segoe UI", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; for (const p of [0, 100]) { g.fillStyle = '#07080b'; g.fillRect(6, Y(p) - 10, 34, 20); g.fillStyle = '#8b93a1'; g.fillText(p, 10, Y(p)); }
    return cv.toDataURL('image/png').split(',')[1];
  };
}, { D, P, LINE, W, PIC, LANE });
const frame = async (f) => Buffer.from(await page.evaluate(([f, b]) => window.draw(f, b), [f, readFileSync(join(tmp, pics[f])).toString('base64')]), 'base64');
try {
  if (ONLY != null) { const f = join(OUT, `loop-tracker-view-${ONLY}.png`); writeFileSync(f, await frame(+ONLY)); console.log(f); } else {
    const all = []; for (let f = 0; f < D.frames; f++) all.push(await frame(f));
    const mp4 = join(OUT, 'loop-tracker-view.mp4'), webp = join(OUT, 'loop-tracker-view.webp');
    for (let crf = 20; ; crf += 2) { ff(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(D.fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', String(crf), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', mp4], Buffer.concat(all)); if (statSync(mp4).size < 1.5 * 1048576 || crf > 32) break; }
    ff(['-f', 'png_pipe', '-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86', webp], all[POSTER]);
    console.log(`${mp4} ${Math.round(statSync(mp4).size / 1024)} KB, poster ${Math.round(statSync(webp).size / 1024)} KB`);
  }
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
