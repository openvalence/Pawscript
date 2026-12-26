// dev/sample/draw-pushups.mjs -- the guide's pictures of the push-ups clip, drawn from the real tracks of dev/sample/track-pushups.mjs: the painted
// parts carried by the tracker's own points, the shares fusion gave them, the line that came out, as a device plays it, and the true one.
//
//   node dev/sample/draw-pushups.mjs <clip.mp4> <tracks dir> <out dir> [film]     writes pushups-*.png (the guide's .webp: ffmpeg -i x.png -c:v libwebp -quality 86 x.webp; and pushups.mp4 + .webp)
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { curvePath } from '../curve.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), [CLIP, TRACKS, OUT, film] = process.argv.slice(2), truth = JSON.parse(readFileSync(join(here, 'truth-pushups.json'), 'utf8')); mkdirSync(OUT, { recursive: true });
const NAMES = { c1_torso: ['torso', '#1FC3FA'], c1_thigh_r: ['thigh', '#A78BFA'], c1_hand_r: ['hand', '#F5B94D'], c1_foot_r: ['foot', '#FF7A90'] }, SEED = 8;
/** One way of painting: its parts per frame (the painted outline moved by the similarity that fits the part's visible points), points, shares, line. */
function way(name, src = 'auto') {
  const o = JSON.parse(readFileSync(join(TRACKS, name + '.json'), 'utf8')), fr = o.run.frames, at = (f) => fr.ov[f].pts, a = 16 / 9, played = o.auto.r < 0 && !o.auto.flipped ? o.auto : o[src] || o.auto;
  const parts = o.groups.map((g) => { const k = fr.names.indexOf(g.name) + 1, ids = at(SEED).flatMap((p, i) => (p[5] === k ? [i] : []));
    const frames = Array.from({ length: truth.frames }, (_, f) => { const m = ids.filter((i) => at(f)[i]?.[2] && at(SEED)[i][2]); if (m.length < 3) return null;
      let cx = 0, cy = 0, dx = 0, dy = 0; for (const i of m) { cx += at(SEED)[i][0] * a; cy += at(SEED)[i][1]; dx += at(f)[i][0] * a; dy += at(f)[i][1]; } const n = m.length; cx /= n; cy /= n; dx /= n; dy /= n;
      let c = 0, s = 0, q = 0; for (const i of m) { const x = at(SEED)[i][0] * a - cx, y = at(SEED)[i][1] - cy, u = at(f)[i][0] * a - dx, v = at(f)[i][1] - dy; c += x * u + y * v; s += x * v - y * u; q += x * x + y * y; } const h = Math.hypot(c, s); c /= h; s /= h;   // a turn and a shift
      return { poly: g.poly.map(([x, y]) => { const X = x * a - cx, Y = y - cy; return [(c * X - s * Y + dx) / a, s * X + c * Y + dy]; }), c: [dx / a, dy], pts: m.map((i) => at(f)[i].slice(0, 2)) }; });
    const say = o.info?.bodies.flatMap((b) => b.parts).find((p) => p.id === g.name)?.say; return { name: NAMES[g.name][0], color: NAMES[g.name][1], say, frames }; });
  return { parts, pts: played.pts, whole: o.info?.relations.find((r) => r.id === 'primary')?.share };
}
const { chromium } = createRequire(import.meta.url)('playwright-core');
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] }), pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
const font = (w) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(here, `../../src/fonts/ChakraPetch-${w}.woff2`)).toString('base64')})}`;
await pg.setContent(`<style>${font(400)}${font(500)}body{margin:0;background:#08090B}</style><canvas id=c></canvas>`); await pg.evaluate(() => Promise.all([document.fonts.load('400 16px P'), document.fonts.load('500 16px P')]));
await pg.evaluate((truePos) => { const c = document.getElementById('c'), x = c.getContext('2d');
  /** s: {W, vh (the picture's height), lh (the lane's), img, f, parts, pts, line (theirs, in ms and position), labels, dots, truth (draw the true line)} */
  window.paint = async (s) => { c.width = s.W; c.height = s.vh + s.lh; const im = new Image(); im.src = s.img; await im.decode(); const W = s.W, H = s.vh, k = W / 1280; x.fillStyle = '#08090B'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, W, H); x.lineJoin = 'round'; x.lineCap = 'round';
    for (const p of s.parts) { const q = p.at; if (!q) continue; x.beginPath(); q.poly.forEach(([u, v], i) => x[i ? 'lineTo' : 'moveTo'](u * W, v * H)); x.closePath(); x.globalAlpha = .42; x.fillStyle = p.color; x.fill(); x.globalAlpha = 1; x.lineWidth = 2.2 * k; x.strokeStyle = p.color; x.stroke();
      if (s.dots) for (const [u, v] of q.pts) { x.beginPath(); x.arc(u * W, v * H, 2.1 * k, 0, 7); x.fillStyle = '#08090B'; x.fill(); x.beginPath(); x.arc(u * W, v * H, 1.3 * k, 0, 7); x.fillStyle = '#fff'; x.fill(); } }
    for (const l of s.labels || []) { x.font = `500 ${l.size * k}px P`; const w = x.measureText(l.text).width, h = l.size * k * 1.55, X = l.x * W, Y = l.y * H; if (l.to) { x.strokeStyle = l.color; x.lineWidth = 2 * k; x.beginPath(); x.moveTo(X, Y); x.lineTo(l.to[0] * W, l.to[1] * H); x.stroke(); x.beginPath(); x.arc(l.to[0] * W, l.to[1] * H, 4 * k, 0, 7); x.fillStyle = l.color; x.fill(); }
      x.fillStyle = 'rgba(8,9,11,.9)'; x.strokeStyle = l.color; x.lineWidth = 1.5 * k; x.beginPath(); x.roundRect(X - w / 2 - 10 * k, Y - h / 2, w + 20 * k, h, 4 * k); x.fill(); x.stroke(); x.fillStyle = '#ECEFF4'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(l.text, X, Y + 1.5 * k); }
    if (s.lh) { const L = 46 * k, R = 14 * k, T = H + 14 * k, B = H + s.lh - 14 * k, X = (ms) => L + (W - L - R) * ms / 14000, Y = (p) => B - (B - T) * p / 100; x.fillStyle = '#040507'; x.fillRect(0, H, W, s.lh); x.strokeStyle = '#272B31'; x.lineWidth = 1; x.fillStyle = '#848A96'; x.font = `400 ${14 * k}px P`; x.textAlign = 'right'; x.textBaseline = 'middle';
      for (const p of [0, 50, 100]) { x.beginPath(); x.moveTo(L, Y(p)); x.lineTo(W - R, Y(p)); x.stroke(); x.fillText(p, L - 8 * k, Y(p)); }
      if (s.truth) { x.setLineDash([5 * k, 6 * k]); x.strokeStyle = '#848A96'; x.lineWidth = 2 * k; x.beginPath(); truePos.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](X(i * 1000 / 30), Y(p))); x.stroke(); x.setLineDash([]); }
      const end = s.until ?? 14000; x.strokeStyle = '#1FC3FA'; x.lineWidth = 2.6 * k; x.save(); x.beginPath(); x.rect(0, H, X(end), s.lh); x.clip(); const l = new Path2D(); l.addPath(new Path2D(s.line), { a: X(1) - X(0), d: Y(1) - Y(0), e: X(0), f: Y(0) }); x.stroke(l); x.fillStyle = '#ECEFF4'; for (const [t, p] of s.pts) { x.beginPath(); x.arc(X(t), Y(p), 3.4 * k, 0, 7); x.fill(); } x.restore();
      if (s.until != null) { x.strokeStyle = '#E0559A'; x.lineWidth = 1.6 * k; x.beginPath(); x.moveTo(X(end), H); x.lineTo(X(end), H + s.lh); x.stroke(); } }
    return c.toDataURL('image/png').split(',')[1]; }; }, truth.pos);
const still = (f) => 'data:image/png;base64,' + execFileSync('ffmpeg', ['-v', 'error', '-i', CLIP, '-vf', `select=eq(n\\,${f})`, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], { maxBuffer: 1 << 26 }).toString('base64');
const draw = async (s) => Buffer.from(await pg.evaluate((s) => window.paint(s), { ...s, line: s.pts && curvePath(s.pts) }), 'base64'), at = (w, f) => w.parts.map((p) => ({ color: p.color, name: p.name, at: p.frames[f] }));
const all = way('all'), F = 52, img = still(F), pct = (x) => Math.round(100 * x) + ' %';
// the shares at the parts
const where = { torso: [.44, .13], thigh: [.27, .27], hand: [.83, .56], foot: [.10, .47] };
writeFileSync(join(OUT, 'pushups-shares.png'), await draw({ W: 1280, vh: 720, lh: 0, img, dots: true, parts: at(all, F), labels: all.parts.map((p) => ({ text: `${p.name} ${pct(p.say)}`, size: 24, color: p.color, x: where[p.name][0], y: where[p.name][1], to: p.frames[F].c })) }));
console.log('shares', all.parts.map((p) => `${p.name} ${pct(p.say)}`).join(', '), 'the whole picture', pct(all.whole));
// two ways of painting, the line each one gave over the true one
for (const [n, w] of [['wrong', way('hand')], ['right', way('body')]]) writeFileSync(join(OUT, `pushups-${n}.png`), await draw({ W: 960, vh: 540, lh: 170, img, dots: true, truth: true, parts: at(w, F), pts: w.pts, labels: w.parts.map((p) => ({ text: p.name, size: 26, color: p.color, x: where[p.name][0], y: where[p.name][1], to: p.frames[F].c })) }));
if (film) {
  const W = 960, vh = 540, lh = 120, dir = join(OUT, 'frames'); mkdirSync(dir, { recursive: true }); execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', CLIP, '-vf', `scale=${W}:-2:flags=lanczos`, '-q:v', '2', join(dir, '%03d.jpg')]);
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-crf', '27', '-preset', 'veryslow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(OUT, 'pushups.mp4')], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true }), done = new Promise((r) => ff.on('close', r));
  for (let f = 0; f < truth.frames; f++) { const png = await draw({ W, vh, lh, img: 'data:image/jpeg;base64,' + readFileSync(join(dir, String(f + 1).padStart(3, '0') + '.jpg')).toString('base64'), f, parts: at(all, f), pts: all.pts, until: f * 1000 / 30 }); if (!f) writeFileSync(join(dir, 'first.png'), png); if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await done; execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', join(dir, 'first.png'), '-c:v', 'libwebp', '-quality', '82', join(OUT, 'pushups.webp')]);
}
await b.close();
