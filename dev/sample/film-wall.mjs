// dev/sample/film-wall.mjs -- the guide's film and pictures of the clip "wall", drawn from what the tracker really gave (track-wall.mjs --cache):
//   node dev/sample/film-wall.mjs <cache folder>      -> docs/guide/img/loop-wall.mp4 + .webp, wall-wrong.png, wall-right.png
// The film: what was painted on the painted frame, then the section between the wall and the sleeve as SAM measured it, the points of both parts,
// and the line that Fused plays below. The pair: the rod alone and both parts, each with the line it plays (as a device plays it) over the true one (gray).
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupColor } from '../../src/features/tracking/colors.js';
import { curvePath } from '../curve.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), IMG = join(root, 'docs/guide/img'), CLIP = join(root, 'dev/sample/clips/wall.mp4'), C = process.argv[2];
const truth = JSON.parse(readFileSync(CLIP.replace('.mp4', '.json'), 'utf8')), json = (n) => JSON.parse(readFileSync(join(C, n + '.json'), 'utf8')), N = truth.frames;
const load = (way) => {
  const run = json(way + '-0'), ch = run.answer.result.channels, s = (k) => ch['sem_c2_penis_' + k]?.map((x) => x[1]), names = run.request.groups.map((g) => g.name);
  return { line: curvePath(json(way + '.scripts').script), groups: run.request.groups.map((g) => ({ name: g.name, poly: g.poly })), box: ['bx', 'by', 'ex', 'ey', 'w'].map(s), base: 4,
    pts: run.frames.map((f) => f.overlay.pts.filter((p) => p[2] && p[5] >= 4 && p[5] < 4 + names.length).map((p) => [p[0], p[1], p[5] - 4])) };
};
const both = load('bothAct'), rod = load('rod'), color = Object.fromEntries(both.groups.map((g) => [g.name, groupColor(g.name)])), LABEL = { c2_penis: 'Top penis', c1_torso: 'Bottom torso' };
const tmp = mkdtempSync(join(tmpdir(), 'wall-')), ff = (a) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' }); if (r.status) throw new Error('ffmpeg'); };
ff(['-i', CLIP, '-vf', 'scale=960:-1', join(tmp, '%04d.png')]);
const { chromium } = createRequire(import.meta.url)('playwright'), browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
try {
  const pg = await browser.newPage(), font = readFileSync(join(root, 'src/fonts/ChakraPetch-500.woff2')).toString('base64');
  await pg.setContent('<canvas id=c></canvas>');
  await pg.evaluate(async ({ font, truth, color, LABEL }) => {
    const ff = new FontFace('CP', `url(data:font/woff2;base64,${font})`); document.fonts.add(await ff.load());
    const c = document.getElementById('c'), x = c.getContext('2d'), W = 960, VH = 540, LH = 170, X0 = 52, X1 = W - 16, DUR = truth.frames / truth.fps * 1000;
    const poly = (p) => { x.beginPath(); p.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.closePath(); };
    // shot: {png, top (the picture's first row that is kept), h (its height), f (frame), run, paint (the painted parts, 0..1), track (what the tracker follows, 0..1), until (ms the line is drawn to), gray (the true line)}
    window.shot = async ({ png, top = 0, h = VH, f, run, paint = 0, track = 0, until = DUR, gray = false }) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
      c.width = W; c.height = h + LH; x.fillStyle = '#08090b'; x.fillRect(0, 0, W, h + LH); x.save(); x.beginPath(); x.rect(0, 0, W, h); x.clip(); x.translate(0, -top); x.drawImage(im, 0, 0);
      const px = ([a, b]) => [a * W, b * VH];
      if (track > 0) {
        x.globalAlpha = track; for (const [a, b, g] of run.pts) { x.beginPath(); x.arc(a * W, b * VH, 3, 0, 7); x.fillStyle = color[run.groups[g].name]; x.fill(); x.lineWidth = 1; x.strokeStyle = '#0009'; x.stroke(); }
        if (run.box) { const [bx, by, ex, ey, w] = run.box, B = px([bx, by]), E = px([ex, ey]), L = Math.hypot(E[0] - B[0], E[1] - B[1]) || 1, n = [-(E[1] - B[1]) / L * w * VH / 2, (E[0] - B[0]) / L * w * VH / 2];
          poly([[B[0] + n[0], B[1] + n[1]], [E[0] + n[0], E[1] + n[1]], [E[0] - n[0], E[1] - n[1]], [B[0] - n[0], B[1] - n[1]]]); x.fillStyle = color.c2_penis; x.globalAlpha = 0.28 * track; x.fill(); x.globalAlpha = track; x.lineJoin = 'round'; x.lineWidth = 3; x.strokeStyle = color.c2_penis; x.stroke(); }
      }
      if (paint > 0) for (const g of run.groups) {
        const p = g.poly.map(px); poly(p); x.globalAlpha = 0.42 * paint; x.fillStyle = color[g.name]; x.fill(); x.globalAlpha = paint; x.lineWidth = 2.5; x.strokeStyle = color[g.name]; x.stroke();
        x.font = '500 19px CP'; const t = LABEL[g.name], w = x.measureText(t).width + 18, cx = p.reduce((s, q) => s + q[0], 0) / p.length, y = Math.min(...p.map((q) => q[1])) - 40;
        x.fillStyle = '#0c0e12e0'; x.beginPath(); x.roundRect(cx - w / 2, y, w, 28, 4); x.fill(); x.fillStyle = color[g.name]; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, cx, y + 15);
      }
      x.restore(); x.globalAlpha = 1;
      const X = (t) => X0 + (X1 - X0) * t / DUR, Y = (p) => h + LH - 22 - (LH - 44) * p / 100, at = f / truth.fps * 1000;
      for (const v of [0, 50, 100]) { x.strokeStyle = v === 50 ? '#2a2d33' : '#3d4148'; x.lineWidth = 1.5; x.setLineDash(v === 50 ? [6, 8] : []); x.beginPath(); x.moveTo(X0, Y(v)); x.lineTo(X1, Y(v)); x.stroke(); x.fillStyle = '#8b919c'; x.font = '500 17px CP'; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(v, X0 - 12, Y(v)); } x.setLineDash([]);
      const line = (d, col, w, to) => { const p = new Path2D(); p.addPath(new Path2D(d), { a: X(1) - X(0), d: Y(1) - Y(0), e: X(0), f: Y(0) }); x.save(); x.beginPath(); x.rect(0, h, X(to), LH); x.clip(); x.strokeStyle = col; x.lineWidth = w; x.lineJoin = x.lineCap = 'round'; x.stroke(p); x.restore(); };   // d: ms and position
      if (gray) line('M' + truth.pos.map((p, i) => `${i * 1000 / truth.fps} ${p}`).join('L'), '#71777f', 3, DUR + 200);
      if (until < DUR) { x.globalAlpha = track; line(run.line, '#1d3f50', 2.5, DUR + 200); x.globalAlpha = 1; }   // (nothing is tracked while it is painted)
      line(run.line, '#20c0ff', 3.2, until + (until >= DUR ? 200 : 0));
      x.strokeStyle = '#ffffffb0'; x.lineWidth = 2; x.beginPath(); x.moveTo(X(at), h + 10); x.lineTo(X(at), h + LH - 10); x.stroke();
      return c.toDataURL('image/png').slice(22);
    };
  }, { font, truth: { frames: N, fps: truth.fps, pos: truth.pos }, color, LABEL });
  const shot = (f, o) => pg.evaluate((o) => window.shot(o), { png: readFileSync(join(tmp, String(f + 1).padStart(4, '0') + '.png')).toString('base64'), f, ...o, run: { line: o.run.line, groups: o.run.groups, pts: o.run.pts[f], box: o.run.box[4] && o.run.box.map((v) => v[f]) } }).then((s) => Buffer.from(s, 'base64'));
  const SEED = 8, HOLD = 45, FADE = 10, order = [...Array(HOLD).fill(SEED), ...Array.from({ length: N - SEED }, (_, i) => SEED + i)], ramp = (v) => Math.min(1, Math.max(0, v));   // the painted frame stands 1.5 s, then it plays
  const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-threads', '4', '-movflags', '+faststart', '-map_metadata', '-1', join(IMG, 'loop-wall.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => enc.on('close', (k) => (k ? no(new Error('ffmpeg ' + k)) : ok())));
  for (let i = 0; i < order.length; i++) { const u = ramp((i - HOLD) / FADE), b = await shot(order[i], { run: both, paint: i < HOLD ? 1 : 1 - u, track: u, until: i < HOLD ? 0 : order[i] / truth.fps * 1000 }); await new Promise((r) => enc.stdin.write(b, r)); }
  enc.stdin.end(); await done;
  const still = async (name, f, o) => writeFileSync(join(tmp, name), await shot(f, o));
  await still('poster.png', 150, { run: both, track: 1, until: 5000 }); ff(['-i', join(tmp, 'poster.png'), '-c:v', 'libwebp', '-quality', '82', join(IMG, 'loop-wall.webp')]);
  const pair = { top: 70, h: 400, gray: true, paint: 1 };   // both on the painted frame, so that one sees what was painted
  for (const [n, run] of [['wall-wrong', rod], ['wall-right', both]]) { await still(n + '.png', SEED, { ...pair, run }); ff(['-i', join(tmp, n + '.png'), '-vf', 'split[a][b];[a]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=none', join(IMG, n + '.png')]); }
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
