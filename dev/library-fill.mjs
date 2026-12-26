// dev/library-fill.mjs -- paw-sazt9: a made-up library to look at the Projects page with: generated clips (test patterns, no
// sound), plain made-up names, a folder tree, projects in every status, some files missing, long titles, some without a still.
//   node dev/library-fill.mjs <dir> [--n 300] [--lib <library folder>] [--data <the app's data folder>]
// writes <dir>/Shelf/... (linked in the page), projects in --lib, stills in --data/thumbs and <dir>/seed.json = {recent,
// library}, the two settings the page reads. On the rig: node dev/rig.mjs --app exec --dir <d> -- node dev/library-fill.mjs ...
// The same --n gives the same library (a seeded random). Each clip ends in its own `free` box, so no two share an oshash.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { thumbKey, summarize } from '../src/app/home.js';

const dir = process.argv[2] && resolve(process.argv[2]);
const arg = (k, d = null) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (!dir) { console.error('usage: node dev/library-fill.mjs <dir> [--n 300] [--lib <dir>] [--data <dir>]'); process.exit(2); }
const N = +arg('n', 300), libRoot = arg('lib'), data = arg('data');
let s = 7;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const of = (a) => a[Math.floor(rnd() * a.length)];
const some = (a, n) => [...a].sort(() => rnd() - .5).slice(0, n);

const A = 'Paper,Copper,Quiet,Amber,Winter,Second,Velvet,Northern,Glass,Slow,Hidden,Marble,Orange,Late,Silver,Open,Distant,Painted,Low,Early'.split(',');
const B = 'Harbor,Lantern,Orchard,Staircase,Tide,Workshop,Balcony,Meadow,Signal,Garden,Ferry,Window,Canyon,Parade,Station,Mirror,Terrace,Island,Corridor,Bridge'.split(',');
const CREATORS = ['Lantern Works', 'Marrow & Pine', 'Oddfield', 'Tern Studio', 'Kite Room'], PEOPLE = ['Ada Quill', 'Bram Vane', 'Cleo Marsh', 'Dov Harrow', 'Etta Loom', 'Finn Orrey', 'Gita Rowe'];
const TAGS = ['outdoor', 'night', 'loop', 'fast', 'slow', 'two people', 'handheld', 'short', 'music', 'favorite', 'needs sound', 'remaster'];
const DIRS = ['2024/Autumn', '2024/Winter', '2025/Spring', '2025/Summer/Coast', '2025/Summer/City', '2026/New', '2026/Commissions/Oddfield', '2026/Commissions/Tern Studio', 'Loops', ''];
const NOTES = ['first pass, timing is rough', 'second half still to do', 'depth is right, check the end', 'done, waiting for a listen', 'loops cleaned up'];
const LONG = ' and the Very Long Afternoon in Which Almost Nothing Happened (Director\'s Extended Cut, Remastered 2026)';

rmSync(dir, { recursive: true, force: true });
mkdirSync(join(dir, 'base'), { recursive: true });
const base = [];
for (let i = 0; i < 24; i++) {
  const f = join(dir, 'base', i + '.mp4'), src = [`testsrc2=s=640x360:r=24:d=8,hue=h=${i * 15}`, `gradients=s=640x360:r=24:d=8:speed=0.02:seed=${i}`, `mandelbrot=s=640x360:r=24:start_scale=${0.2 + i / 12},hue=h=${i * 40}`][i % 3];
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-t', '8', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-threads', '4', '-an', '-movflags', '+faststart', f], { stdio: 'inherit', windowsHide: true });
  if (r.status) process.exit(1);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '3', '-i', f, '-frames:v', '1', '-vf', 'scale=480:-2', join(dir, 'base', i + '.jpg')], { windowsHide: true });
  base.push({ mp4: readFileSync(f), jpg: readFileSync(join(dir, 'base', i + '.jpg')) });
}
/** A clip with a last box of its own: `free`, 140 KB or more of numbers (oshash reads the first and last 64 KB). */
const clip = (b, i) => { const pad = Buffer.alloc(140000 + i * 8); pad.writeUInt32BE(pad.length, 0); pad.write('free', 4); for (let k = 8; k + 4 <= pad.length; k += 4) pad.writeUInt32LE((i * 2654435761 + k) >>> 0, k); return Buffer.concat([b, pad]); };
const put = (p, x) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, x); };

const now = Date.now(), DAY = 86400000, recent = [], items = [], folders = [{ id: 'shelf', name: 'Shelf', dir: join(dir, 'Shelf') }, { id: 'week', name: 'This week' }, { id: 'packs', name: 'Pack 3: city nights' }];
for (let i = 0; i < N; i++) {
  const b = base[i % base.length], title = `${of(A)} ${of(B)}${i % 7 === 0 ? ' ' + (2 + i % 5) : ''}${i % 23 === 0 ? LONG : ''}`;
  const file = title.replace(/[^\w ]/g, '').replace(/ +/g, '_').toLowerCase().slice(0, 90) + '_' + String(i).padStart(4, '0');
  const kind = i % 10 < 3 ? 'plain' : i % 10 < 8 || !libRoot ? 'beside' : 'lib', oshash = (i + 1).toString(16).padStart(16, '0');
  const video = join(dir, 'Shelf', DIRS[i % DIRS.length], file + '.mp4'), bytes = clip(b.mp4, i);
  const gone = kind !== 'plain' && i % 41 === 5, status = [null, 'wip', 'wip', 'draft', 'final'][Math.floor(rnd() * 5)], at = now - Math.floor(rnd() * 200) * DAY - i * 1000;
  if (!gone) put(video, bytes);
  const pts = status || i % 3 ? Array.from({ length: status === 'final' ? 400 : 90 }, (_, k) => [k * (8000 / (status === 'final' ? 400 : 180)), Math.round(50 + 45 * Math.sin(k * 1.3) * (0.4 + 0.6 * Math.abs(Math.sin(k / 20 + i))))]) : [];
  if (i % 4 === 0) put(video.replace(/mp4$/, 'funscript'), JSON.stringify({ version: '1.0', actions: pts.map(([t, pos]) => ({ at: Math.round(t), pos })) }));
  if (kind === 'plain') continue;
  const folder = kind === 'lib' ? join(libRoot, oshash) : dirname(video), project = join(folder, file + '.pawproj');
  const details = { title, ...(i % 3 ? { creator: of(CREATORS) } : {}), performers: some(PEOPLE, i % 4), tags: some(TAGS, i % 6), ...(i % 5 ? {} : { description: 'Made-up entry for looking at the page.' }) };
  const media = { path: video, name: file + '.mp4', durationMs: 45000 + Math.floor(rnd() * 1800000), fps: 24, w: 640, h: 360 };
  const doc = JSON.stringify({ format: 'pawproj', version: 5, media, axes: { stroke: pts.map(([t, p]) => [Math.round(t), p]) }, details });
  put(project, doc);
  if (kind === 'lib') put(join(folder, 'source.json'), JSON.stringify({ v: 1, oshash, project: file + '.pawproj', video: { kind: 'local', path: video }, ...(status === 'final' ? { pack: { path: join(dir, 'Paw', file + '.paw') } } : {}) }));
  if (status) put(join(project.replace(/\.pawproj$/, '.pawhistory'), 'index.json'), JSON.stringify({ v: 1, checkpoints: [{ id: String(at), at, label: 'Commit', auto: false, kind: 'commit', note: of(NOTES), status, key: 'x' },
    ...(status === 'final' && i % 2 ? [{ id: String(at + 1), at: at + 1, label: 'Published', auto: false, kind: 'publish', version: 1 + i % 3, key: 'x' }] : [])] }));
  const st = gone ? null : statSync(video), key = thumbKey(project, st && { size: st.size, mtime_ms: Math.floor(st.mtimeMs) });
  if (data && st && i % 3) put(join(data, 'thumbs', `${key}-3000.jpg`), b.jpg);
  const summary = summarize({ media, axes: { stroke: pts.map(([t, pos]) => ({ at: t, pos })) }, shots: [], marks: [], project: { extra: { details } } });
  const facts = { path: project, kind: 'project', video, summary, openedAt: at };
  if (recent.length < 20 && i % 4 === 1) recent.push({ ...facts, name: file + '.pawproj', openedAt: now - recent.length * 3 * 3600000 });
  if (i % 11 === 3 && items.length < 24) items.push({ ...facts, folder: items.length % 3 ? 'week' : 'packs', tags: some(TAGS, items.length % 3) });
}
writeFileSync(join(dir, 'seed.json'), JSON.stringify({ recent, library: { folders, items } }));
console.log(`${N} items in ${dir}`);
