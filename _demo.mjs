// node _demo.mjs <folder> [frame of the first screen's poster]   puts a new run of the tracker's view into media/: <folder>/clip.mp4, and demo.json, written by
// dev/demo-rod.mjs in the program's repository. Then it draws media/clip.webp (that frame), media/still.webp (the frame that was painted, D.still) and media/seen.svg, the tracker's view of the poster's frame, for a visitor
// without JavaScript and until js/view.js draws. The words for what the clip shows are in _scene.json. Afterwards: node _build.mjs.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = process.argv[2], to = join(dirname(fileURLToPath(import.meta.url)), 'media');
if (from) for (const [a, b] of [['clip.mp4', 'clip.mp4'], ['demo.json', 'demo.json']]) copyFileSync(join(from, a), join(to, b));
const D = JSON.parse(readFileSync(join(to, 'demo.json'), 'utf8')), P = D.poster = +(process.argv[3] ?? D.poster ?? 46);
writeFileSync(join(to, 'demo.json'), JSON.stringify(D));
for (const [f, out] of [[P, 'clip'], [D.still, 'still']]) if (spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', join(to, 'clip.mp4'), '-vf', `select=eq(n\\,${f})`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', join(to, `${out}.webp`)], { windowsHide: true }).status) throw new Error('ffmpeg');
const s = D.shots.find((q) => P < q.to), f = P - s.from, r = Math.round;
const at = (flat, n) => { const o = flat.slice(0, n); for (let i = n; i < (f + 1) * n; i++) o[i % n] += flat[i]; return o; };   // the numbers of frame f
const curve = (v) => {   // as shape() in js/view.js
  const n = v.length / 2, X = (i) => v[((i + n) % n) * 2], Y = (i) => v[((i + n) % n) * 2 + 1]; let d = `M${X(0)} ${Y(0)}`;
  for (let i = 0; i < n; i++) d += `C${[X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1)].map(r).join(' ')}`;
  return d + 'z';
};
const xy = at(s.points.xy, s.points.group.length * 2), out = s.points.lost.map((l) => { for (let i = 0; i < l.length; i += 2) if (f >= l[i] && f < l[i] + l[i + 1]) return true; return false; });
const dots = (g, size, ink) => `<path d="${s.points.group.flatMap((q, j) => (q === g && !out[j] ? [`M${xy[j * 2]} ${xy[j * 2 + 1]}h0`] : [])).join('')}" stroke="${ink}" stroke-width="${size}" stroke-linecap="round"/>`;
const [rod, sleeve] = s.outline.map((o) => curve(at(o, D.corners * 2))), m = at(s.measure, 4), [ax, ay] = s.axis, tick = (x, y) => `M${r(x + ay * 40)} ${r(y - ax * 40)}L${r(x - ay * 40)} ${r(y + ax * 40)}`;
const cells = `<pattern id="d" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 0h4.5v4.5H0zM9 9h4.5v4.5H9z" fill="#F5B94D" fill-opacity=".55"/></pattern>`;
writeFileSync(join(to, 'seen.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${D.unit} ${D.height}" width="1280" height="720" fill="none">${cells}${dots(0, 9, '#69707C')}<path d="${sleeve}" fill="url(#d)" stroke="#F5B94D" stroke-width="6"/>${dots(2, 15, '#F5B94D')}<path d="${rod}" fill="#4DA6FF"/>${dots(1, 15, '#F4F9FF')}<path d="M${m[0]} ${m[1]}L${m[2]} ${m[3]}${tick(m[0], m[1])}${tick(m[2], m[3])}" stroke="#08090B" stroke-width="15"/><path d="M${m[0]} ${m[1]}L${m[2]} ${m[3]}${tick(m[0], m[1])}${tick(m[2], m[3])}" stroke="#ECEFF4" stroke-width="8"/></svg>\n`);
