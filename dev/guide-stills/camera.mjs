// dev/guide-stills/camera.mjs -- the guide's pictures and films of the clips "camera" and "orbit" (docs/guide/img), drawn like those of hidden.mjs:
// the clip with the parts painted on it, carried by the tracker's own points as the app draws them, over the lane. The true motion gray and
// dashed, the script blue, as a device plays it. All of it from the real tracks that dev/sample/track-camera.mjs wrote (run at commit 33475cad).
//
//   node dev/guide-stills/camera.mjs <track-camera's cache> [name ...] [--out docs/guide/img]       (headless Edge and ffmpeg, this PC)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { curveAt, curvePath } from '../curve.mjs';
import { carriedOutline, semOf } from '../../src/features/tracking/blobs.js';

const root = fileURLToPath(new URL('../..', import.meta.url)), a = process.argv.slice(2), o = a.indexOf('--out'), OUT = o < 0 ? join(root, 'docs/guide/img') : a.splice(o, 2)[1], [DIR, ...only] = a;
const TMP = mkdtempSync(join(tmpdir(), 'paw-camera-')), FPS = 30, url = (p) => pathToFileURL(p).href;
const ff = (...x) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...x]); if (r.status) throw new Error(String(r.stderr)); };
/** name -> {way, step (track-camera's label), t: [from, to] s, at: the pictures' moments, film} */
const AT = [0.27, 2.4, 5, 7.6, 10.9, 13], WAY = {
  'camera-wrong': { way: 'camera-both', step: 'source sem_c2_penis_proj', t: [0, 14], at: AT },
  'camera-right': { way: 'camera-both', step: 'T', t: [0, 14], at: AT },
  'camera-film': { way: 'camera-both', step: 'T', t: [0, 12], film: 1 },
  'orbit-wrong': { way: 'orbit-bothTurn', step: 'T', t: [0, 14], at: AT },
  'orbit-right': { way: 'orbit-two', step: 'T', t: [0, 14], at: AT },
  'orbit-film': { way: 'orbit-two', step: 'T', t: [0, 13], film: 1 },
};
const W = 760, L = 34, H = 120, COL = { c2: '#ffa9b4', c1: '#a9cfff' }, WORD = { c2_penis: 'Top penis', c2_torso: 'Top torso', c1_torso: 'Bottom torso' };

/** The painted parts on the clip's frame at t (ms), as SVG over a picture w wide: outline, points, names. */
function parts(run, t, w, names) {
  const fr = run.frames, h = w * 9 / 16, i = Math.max(0, fr.t.findLastIndex((x) => x <= t + 1)), pts = fr.ov[i]?.pts || [], line = Math.max(1.2, w / 420), out = [];
  fr.names.forEach((name, k) => {
    const mine = pts.filter((p) => semOf(p) === k + 1 && p[2]), paint = run.groups.filter((g) => g.name === name).sort((x, y) => Math.abs(x.t_ms - t) - Math.abs(y.t_ms - t)), c = COL[name.slice(0, 2)];
    if (!paint.length || mine.length < 3) return;
    const o = paint.map((g) => carriedOutline(fr, i, k + 1, g.poly, g.t_ms, 16 / 9)).find((x) => x?.sure) || carriedOutline(fr, i, k + 1, paint[0].poly, paint[0].t_ms, 16 / 9); if (!o) return;
    out.push(`<path d="M${o.poly.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join('L')}Z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="${line}" stroke-linejoin="round"/>`);
    if (names) { out.push(...mine.map((p) => `<circle cx="${p[0] * w}" cy="${p[1] * h}" r="3" fill="${c}" stroke="#000"/>`)); const x = Math.max(...o.poly.map((p) => p[0])) * w + 10, y = o.poly.reduce((s, p) => s + p[1], 0) / o.poly.length * h; out.push(`<text x="${x}" y="${y}" font-size="19" fill="${c}" stroke="#07080b" stroke-width="4" paint-order="stroke">${WORD[name]}</text>`); }
  });
  return `<svg width="${w}" height="${h}" style="position:absolute;left:0;top:0">${out.join('')}</svg>`;
}
/** The lane with the true motion and the script (now: s, a playhead). */
function lane(e, script, truth, w, now) {
  const [t0, t1] = e.t, X = (t) => L + ((t - t0) / (t1 - t0)) * (w - L), Y = (p) => 10 + (1 - p / 100) * (H - 20);
  const line = (p) => 'M' + p.filter((_, i) => (p[i + 1]?.[0] ?? 1e9) >= t0 * 1000 && (p[i - 1]?.[0] ?? 0) <= t1 * 1000).map(([t, v]) => `${X(t / 1000).toFixed(1)} ${Y(v).toFixed(1)}`).join('L');
  return `<svg width="${w}" height="${H}" style="display:block"><rect x="${L}" width="${w - L}" height="${H}" fill="var(--bg-sunken)"/><clipPath id=c><rect x="${L}" width="${w - L}" height="${H}"/></clipPath>
${[0, 50, 100].map((p) => `<path d="M${L} ${Y(p)}H${w}" stroke="var(--line-2)"/><text x="${L - 7}" y="${Y(p) + 4}" font-size="12" text-anchor="end" fill="var(--tx-mut)">${p}</text>`).join('')}
<g clip-path="url(#c)"><path d="${line(truth.map((v, f) => [f * 1000 / FPS, v]))}" fill="none" stroke="var(--tx-mut)" stroke-width="1.7" stroke-dasharray="4 4"/><path d="${curvePath(script, (t) => X(t / 1000), Y, t0 * 1000, t1 * 1000)}" fill="none" stroke="var(--series-sky)" stroke-width="2.5" stroke-linejoin="round"/>${now == null ? '' : `<path d="M${X(now)} 0V${H}" stroke="var(--highlight)" stroke-width="1.5"/><circle cx="${X(now)}" cy="${Y(curveAt(script, now * 1000))}" r="4.5" fill="var(--highlight)"/>`}</g></svg>`;
}
const KEY = `<div style="display:flex;gap:18px;font-size:15px;height:24px;margin-left:${L}px"><span><svg width="30" height="10"><path d="M0 5H30" stroke="var(--tx-mut)" stroke-width="2" stroke-dasharray="4 4"/></svg> Motion in the picture</span><span><svg width="30" height="10"><path d="M0 5H30" stroke="var(--series-sky)" stroke-width="2.5"/></svg> The script</span></div>`;
const pic = (src, run, t, w, names) => `<div style="position:relative;width:${w}px;height:${w * 9 / 16}px"><img src="${src}" width="${w}" height="${w * 9 / 16}" style="display:block">${parts(run, t * 1000, w, names)}</div>`;

const { chromium } = createRequire(import.meta.url)('playwright'), b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--allow-file-access-from-files'] });
try {
  const page = await b.newPage({ viewport: { width: W + 20, height: 620 }, deviceScaleFactor: 1.5 }), base = join(TMP, 'p.html'); mkdirSync(OUT, { recursive: true });
  writeFileSync(base, `<!doctype html><link rel=stylesheet href="${url(join(root, 'src/ui/kit/theme.css'))}"><style>body{margin:0;background:var(--bg)}#p{box-sizing:content-box;width:${W}px;padding:10px;font-family:'Chakra Petch';background:var(--bg);color:var(--tx)}</style><body><div id=p></div>`); await page.goto(url(base));
  const show = async (h) => { await page.evaluate((h) => { document.getElementById('p').innerHTML = h; }, h); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])); };
  for (const [name, e] of Object.entries(WAY)) {
    if (only.length && !only.includes(name)) continue;
    const run = JSON.parse(readFileSync(join(DIR, e.way + '.json'), 'utf8')), script = run.steps.find((x) => x.label === e.step).pts, clip = join(root, 'dev/sample/clips', run.clip + '.mp4'), [t0, t1] = e.t;
    if (!e.film) {
      const w = (W - L - (e.at.length - 1) * 3) / e.at.length, png = join(TMP, name + '.png');
      const src = e.at.map((t, i) => { const f = join(TMP, `${name}-${i}.png`); ff('-ss', String(t), '-i', clip, '-frames:v', '1', '-vf', 'scale=480:-2', f); return url(f); });
      const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L), ticks = `<svg width="${W}" height="16" style="display:block">${e.at.map((t, i) => `<path d="M${L + i * (w + 3) + w / 2} 0L${X(t)} 16" stroke="var(--line-3, var(--tx-mut))" opacity=".7"/>`).join('')}</svg>`;
      await show(`${KEY}<div style="display:flex;gap:3px;margin:0 0 0 ${L}px">${src.map((s, i) => pic(s, run, e.at[i], w)).join('')}</div>${ticks}${lane(e, script, run.truth, W)}`);
      await page.locator('#p').screenshot({ path: png }); ff('-i', png, '-quality', '88', join(OUT, name + '.webp')); console.log(name); continue;
    }
    const n = Math.round((t1 - t0) * FPS), dir = join(TMP, name); mkdirSync(dir); ff('-i', clip, '-vf', `trim=start_frame=${Math.round(t0 * FPS)}:end_frame=${Math.round(t1 * FPS)},setpts=PTS-STARTPTS`, join(dir, 'c%04d.png'));
    for (let i = 0; i < n; i++) { const t = t0 + i / FPS; await show(pic(url(join(dir, `c${String(i + 1).padStart(4, '0')}.png`)), run, t, W, true) + '<div style="height:8px"></div>' + lane(e, script, run.truth, W, t)); await page.locator('#p').screenshot({ path: join(dir, `s${String(i).padStart(4, '0')}.png`) }); }
    ff('-framerate', String(FPS), '-i', join(dir, 's%04d.png'), '-vf', 'scale=960:-2,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '29', '-movflags', '+faststart', '-map_metadata', '-1', join(OUT, name + '.mp4'));
    ff('-i', join(OUT, name + '.mp4'), '-frames:v', '1', '-quality', '85', join(OUT, name + '.webp')); console.log(name, 'film');
  }
} finally { await b.close(); rmSync(TMP, { recursive: true, force: true }); }
