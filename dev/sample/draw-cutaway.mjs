// dev/sample/draw-cutaway.mjs -- the guide's pictures and films of the clips "cutaway" and "drawn" (docs/guide/img), drawn from the real tracks that
// track-cutaway.mjs wrote and the true stroke: the clip's frames over the lane, the true motion gray and dashed, the script blue, as a device plays it.
//
//   node dev/sample/draw-cutaway.mjs <dir of track-cutaway's json files> [name ...] [--out docs/guide/img]          (headless Edge and ffmpeg, this PC)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { curveAt, curvePath } from '../curve.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url)), a = process.argv.slice(2), o = a.indexOf('--out'), OUT = o < 0 ? join(root, 'docs/guide/img') : a.splice(o, 2)[1], [DIR, ...only] = a;
const clip = (c) => join(root, 'dev/sample/clips', c), json = (p) => JSON.parse(readFileSync(p, 'utf8')), TMP = mkdtempSync(join(tmpdir(), 'paw-draw-'));
const ff = (...x) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...x]); if (r.status) throw new Error(String(r.stderr)); };
const WAY = {   // name -> {clip, way (track-cutaway's), t: [from, to] s, cut: the cutaway [from, to] s, film: the clip plays over the line}
  'cutaway-wrong': { clip: 'cutaway', way: 'T: shot 3 plays flow', t: [4, 11.5], cut: [6.5, 9] },
  'cutaway-right': { clip: 'cutaway', way: 'T, cutaway first: shot 3 plays flow', t: [4, 11.5], cut: [6.5, 9] },
  'cutaway-copies': { clip: 'cutaway', way: 'T, cutaway first: shot 3 plays fused', t: [4, 11.5], cut: [6.5, 9] },
  'cutaway-film': { clip: 'cutaway', way: 'T, cutaway first: shot 3 plays flow', t: [4, 11], cut: [6.5, 9], film: 1 },
  'loop-alone': { clip: 'drawn', way: 'T, no loop: direction checked', t: [0, 10] },
  'loop-averaged': { clip: 'drawn', way: 'T, loop found: direction checked', t: [0, 10] },
  'held-film': { clip: 'drawn', way: 'T, loop found: direction checked', t: [0, 4], film: 1 },
};
const W = 760, L = 34, H = 120, N = 6, FH = Math.round((W - L - (N - 1) * 3) / N * 9 / 16);

/** The picture (now: s, a playhead) as HTML. */
function html(e, script, truth, frames, now) {
  const [t0, t1] = e.t, X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L), Y = (p) => 10 + (1 - p / 100) * (H - 20), TOP = now == null ? FH + 26 : 24, fw = (W - L - (N - 1) * 3) / N;
  const line = (p) => 'M' + p.filter(([t], i) => (p[i + 1]?.[0] ?? 1e9) >= t0 * 1000 && (p[i - 1]?.[0] ?? 0) <= t1 * 1000).map(([t, v]) => `${X(t / 1000).toFixed(1)} ${Y(v).toFixed(1)}`).join('L');
  const real = Array.from({ length: Math.round((t1 - t0) * truth.fps) + 1 }, (_, i) => { const f = Math.min(truth.frames - 1, Math.round(t0 * truth.fps) + i); return [f * 1000 / truth.fps, truth.pos[f]]; });
  const cut = e.cut && e.cut[0] < t1 ? `<rect x="${X(e.cut[0])}" y="0" width="${X(e.cut[1]) - X(e.cut[0])}" height="${H}" fill="#fff" opacity=".055"/>${e.cut.map((c) => `<path d="M${X(c)} 0V${H}" stroke="var(--tx-mut)"/>`).join('')}` : '';
  return `<style>body{margin:0;background:var(--bg)}#p{box-sizing:content-box;width:${W}px;padding:10px;font-family:'Chakra Petch';background:var(--bg);color:var(--tx)}</style><div id=p><div style="display:flex;gap:18px;font-size:15px;height:24px;margin-left:${L}px">
<span><svg width="30" height="10"><path d="M0 5H30" stroke="var(--tx-mut)" stroke-width="2" stroke-dasharray="4 4"/></svg> The real motion</span><span><svg width="30" height="10"><path d="M0 5H30" stroke="var(--series-sky)" stroke-width="2.5"/></svg> ${e.line || 'The script'}</span></div>
${now == null ? `<div style="display:flex;gap:3px;margin:0 0 4px ${L}px">${frames.map((f) => `<img src="${f}" width="${fw}" height="${FH}">`).join('')}</div>` : ''}
<svg width="${W}" height="${H}" style="display:block"><rect x="${L}" width="${W - L}" height="${H}" fill="var(--bg-sunken)"/><clipPath id=c><rect x="${L}" width="${W - L}" height="${H}"/></clipPath>${cut}
${[0, 50, 100].map((p) => `<path d="M${L} ${Y(p)}H${W}" stroke="var(--line-2)"/><text x="${L - 7}" y="${Y(p) + 4}" font-size="12" text-anchor="end" fill="var(--tx-mut)">${p}</text>`).join('')}
<g clip-path="url(#c)"><path d="${line(real)}" fill="none" stroke="var(--tx-mut)" stroke-width="1.7" stroke-dasharray="4 4"/><path d="${curvePath(script, (t) => X(t / 1000), Y, t0 * 1000, t1 * 1000)}" fill="none" stroke="var(--series-sky)" stroke-width="2.5" stroke-linejoin="round"/>${now == null ? '' : `<path d="M${X(now)} 0V${H}" stroke="var(--highlight)" stroke-width="1.5"/><circle cx="${X(now)}" cy="${Y(curveAt(script, now * 1000))}" r="4.5" fill="var(--highlight)"/>`}</g></svg></div>`;
}

const { chromium } = createRequire(import.meta.url)('playwright'), b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--allow-file-access-from-files'] });
try {
  const page = await b.newPage({ viewport: { width: W + 20, height: 420 }, deviceScaleFactor: 1.5 }); mkdirSync(OUT, { recursive: true });
  const base = join(TMP, 'p.html'), css = pathToFileURL(join(root, 'src/ui/kit/theme.css')).href;
  const show = async (h) => { await page.evaluate((h) => { document.body.innerHTML = h; }, h); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])); };
  writeFileSync(base, `<!doctype html><link rel=stylesheet href="${css}"><body>`); await page.goto(pathToFileURL(base).href);
  for (const [name, e] of Object.entries(WAY)) {
    if (only.length && !only.includes(name)) continue;
    const ways = json(join(DIR, e.clip + '.json')), script = ways[e.way]?.script, truth = json(clip(e.clip + '.json')), [t0, t1] = e.t; if (!script) throw new Error(`${name}: no way "${e.way}" in ${Object.keys(ways).join(', ')}`);
    const frames = Array.from({ length: N }, (_, i) => { const f = join(TMP, `${name}-${i}.png`); ff('-ss', String(t0 + ((i + 0.5) / N) * (t1 - t0)), '-i', clip(e.clip + '.mp4'), '-frames:v', '1', '-vf', 'scale=360:-2', f); return pathToFileURL(f).href; });
    const png = join(TMP, name + '.png');
    if (!e.film) { await show(html(e, script, truth, frames)); await page.locator('#p').screenshot({ path: png }); ff('-i', png, '-quality', '88', join(OUT, name + '.webp')); console.log(name); continue; }
    // a film: the clip, the line under it with a playhead
    const n = Math.round((t1 - t0) * 30), dir = join(TMP, name); mkdirSync(dir); await page.setViewportSize({ width: W + 20, height: 170 });
    for (let i = 0; i < n; i++) { await show(html(e, script, truth, [], t0 + i / 30)); await page.locator('#p').screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.png`) }); }
    const w2 = 960, vf = `[0:v]scale=${w2}:-2[v];[1:v]scale=${w2}:-2[l];[v][l]vstack,pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p`;
    ff('-ss', String(t0), '-t', String(t1 - t0), '-i', clip(e.clip + '.mp4'), '-framerate', '30', '-i', join(dir, '%04d.png'), '-filter_complex', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(e.crf || 28), '-movflags', '+faststart', '-map_metadata', '-1', join(OUT, name + '.mp4'));
    ff('-i', join(OUT, name + '.mp4'), '-frames:v', '1', '-quality', '85', join(OUT, name + '.webp')); console.log(name, 'film');
  }
} finally { await b.close(); rmSync(TMP, { recursive: true, force: true }); }
