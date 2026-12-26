// dev/library.js -- the Projects page over a made-up library in memory (paw-sazt9): dev/library.html?n=300&lat=0&view=shelf&theme=dark
// n items (0: a first run); lat: ms every file call takes, up to 8 at a time (a slow network share); view: the row it opens on.
// window.calls counts the file calls by name. Real files in a real window: dev/library-fill.mjs + dev/library-look.mjs.
import '../src/ui/kit/theme.css';
import '../src/style.css';
import { mount } from 'svelte';
import { createMockApp, mockBackend } from './mock-app.js';
import ProjectPage from '../src/app/ProjectPage.svelte';
import DialogHost from '../src/app/DialogHost.svelte';
import { ToastHost } from '../src/ui/kit/index.js';
import { thumbKey, summarize } from '../src/app/home.js';
import { setTheme } from '../src/ui/kit/tokens.js';

const Q = new URLSearchParams(location.search), N = +(Q.get('n') ?? 300), LAT = +(Q.get('lat') ?? 0);
let s = 7;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }, of = (a) => a[Math.floor(rnd() * a.length)];
const some = (a, n) => [...a].sort(() => rnd() - .5).slice(0, n);
const A = 'Paper,Copper,Quiet,Amber,Winter,Second,Velvet,Northern,Glass,Slow,Hidden,Marble,Orange,Late,Silver'.split(','), B = 'Harbor,Lantern,Orchard,Staircase,Tide,Workshop,Balcony,Meadow,Signal,Garden,Ferry,Window,Canyon'.split(',');
const DIRS = ['2024/Autumn', '2024/Winter', '2025/Spring', '2025/Summer/Coast', '2025/Summer/City', '2026/New', '2026/Commissions/Oddfield', '2026/Commissions/Tern Studio', 'Loops', ''];
const be = mockBackend(), dirs = new Map(), now = Date.now(), DAY = 86400000;
const put = (p, text, mtime = now) => {
  be.files.set(p, text);
  let d = p.slice(0, p.lastIndexOf('/')), e = { name: p.slice(d.length + 1), path: p, is_dir: false, size: text.length, mtime_ms: mtime };
  for (;;) { const had = dirs.has(d); if (!had) dirs.set(d, new Map()); dirs.get(d).set(e.name, e); if (had || !d.includes('/')) break; e = { name: d.slice(d.lastIndexOf('/') + 1), path: d, is_dir: true, size: 0, mtime_ms: mtime }; d = d.slice(0, d.lastIndexOf('/')); }
};
const recent = [], items = [];
for (let i = 0; i < N; i++) {
  const title = `${of(A)} ${of(B)}${i % 7 ? '' : ' ' + (2 + i % 5)}${i % 23 ? '' : ' and the Very Long Afternoon in Which Almost Nothing Happened (Extended Cut, Remastered)'}`;
  const file = title.replace(/[^\w ]/g, '').replace(/ +/g, '_').toLowerCase().slice(0, 80) + '_' + String(i).padStart(4, '0'), kind = i % 10 < 3 ? 'plain' : i % 10 < 8 ? 'beside' : 'lib';
  const sub = DIRS[i % DIRS.length], dir = '/media/shelf' + (sub ? '/' + sub : ''), video = `${dir}/${file}.mp4`, gone = kind !== 'plain' && i % 41 === 5;
  if (!gone) put(video, 'v'.repeat(10 + (i % 50)));
  if (i % 4 === 0) put(video.replace('.mp4', '.funscript'), '{"actions":[{"at":0,"pos":0},{"at":900,"pos":90}]}');
  if (kind === 'plain') continue;
  const status = [null, 'wip', 'wip', 'draft', 'final'][Math.floor(rnd() * 5)], at = now - Math.floor(rnd() * 200) * DAY - i * 1000, id = (i + 1).toString(16).padStart(16, '0');
  const folder = kind === 'lib' ? '/home/lib/' + id : dir, project = `${folder}/${file}.pawproj`;
  const details = { title, ...(i % 3 ? { creator: of(['Lantern Works', 'Marrow & Pine', 'Oddfield', 'Tern Studio']) } : {}), performers: some(['Ada Quill', 'Bram Vane', 'Cleo Marsh', 'Dov Harrow'], i % 4), tags: some(['outdoor', 'night', 'loop', 'fast', 'slow', 'handheld', 'short', 'music', 'favorite'], i % 6) };
  const media = { path: video, name: file + '.mp4', durationMs: 45000 + Math.floor(rnd() * 1800000), fps: 24 }, stroke = Array.from({ length: status === 'final' ? 400 : i % 3 ? 90 : 0 }, (_, k) => [k * 110, k % 2 ? 90 : 10]);
  put(project, JSON.stringify({ format: 'pawproj', version: 5, media, axes: { stroke }, details }));
  if (kind === 'lib') put(folder + '/source.json', JSON.stringify({ v: 1, oshash: id, project: file + '.pawproj', video: { kind: 'local', path: video } }));
  if (status) put(project.replace('.pawproj', '.pawhistory') + '/index.json', JSON.stringify({ v: 1, checkpoints: [{ id: String(at), at, label: 'Commit', auto: false, kind: 'commit', note: of(['first pass, timing is rough', 'second half still to do', 'done, waiting for a listen']), status, key: 'x' }, ...(status === 'final' ? [{ id: String(at + 1), at: at + 1, auto: false, kind: 'publish', version: 1, key: 'x' }] : [])] }));
  if (!gone && i % 3) put(`/home/data/thumbs/${thumbKey(project, { size: be.files.get(video).length, mtime_ms: now })}-${i}.jpg`, 'jpg');
  const summary = summarize({ media, axes: { stroke: stroke.map(([t, pos]) => ({ at: t, pos })) }, shots: [], project: { extra: { details } } }), facts = { path: project, kind: 'project', video, summary, openedAt: at };
  if (recent.length < 20 && i % 4 === 1) recent.push({ ...facts, openedAt: now - recent.length * 3 * 3600000 });
  if (i % 11 === 3 && items.length < 24) items.push({ ...facts, folder: items.length % 3 ? 'week' : 'packs', tags: some(['this week', 'gift'], items.length % 3) });
}
be.listDir = async (d, { ext, stem } = {}) => { const m = dirs.get(d.replace(/\/+$/, '')); if (!m) throw Object.assign(new Error('not found: ' + d), { code: 'not_found' }); return [...m.values()].filter((e) => (!ext || e.name.endsWith(ext)) && (!stem || e.name.startsWith(stem))); };
be.stat = async (p) => { const f = be.files.get(p), dir = dirs.has(p); return { exists: f != null || dir, is_file: f != null, is_dir: dir, size: f?.length ?? 0, mtime_ms: now }; };
const w0 = be.writeText; be.writeText = async (p, t) => { await w0.call(be, p, t); put(p, t, Date.now()); };
const w1 = be.writeWithBackup; be.writeWithBackup = async (p, t, o) => { const r = await w1.call(be, p, t, o); put(p, t, Date.now()); return r; };
be.appPaths = async () => ({ library: '/home/lib', data_dir: '/home/data', cache_dir: '/home/cache' });
be.mediaUrl = (p) => { const n = +(/-(\d+)\.jpg$/.exec(p)?.[1] ?? -1); return n < 0 ? p : 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${n * 47 % 360} 45% 32%)"/><stop offset="1" stop-color="hsl(${(n * 47 + 70) % 360} 50% 58%)"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="${60 + n * 31 % 200}" cy="${50 + n * 17 % 90}" r="${22 + n % 30}" fill="#fff3"/></svg>`); };
const calls = (window.calls = {}), queue = []; let busy = 0;
const pump = () => { while (busy < 8 && queue.length) { busy++; const go = queue.shift(); setTimeout(() => { busy--; go(); pump(); }, LAT); } };
for (const k of ['exists', 'stat', 'readText', 'readFile', 'listDir', 'fileOshash', 'writeText', 'writeWithBackup']) { const f = be[k]; be[k] = async (...a) => { calls[k] = (calls[k] || 0) + 1; if (LAT) await new Promise((r) => { queue.push(r); pump(); }); return f.apply(be, a); }; }

const app = createMockApp({ backend: be, doc: {} });
app.hosts = true;
app.settings.set('recent', recent);
app.settings.set('library', { folders: N ? [{ id: 'shelf', name: 'Shelf', dir: '/media/shelf' }, { id: 'week', name: 'This week' }, { id: 'packs', name: 'Pack 3: city nights' }] : [], items });
app.settings.set('projects.start', Q.get('view') || '');
setTheme(Q.get('theme') || 'dark');
const target = document.getElementById('root');
mount(ProjectPage, { target, props: { app } });
mount(DialogHost, { target: document.body, props: { app } });
mount(ToastHost, { target: document.body });
window.be = be; window.ready = true;
