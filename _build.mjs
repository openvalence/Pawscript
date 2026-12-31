// node _build.mjs [--pull <docs/guide/img>]   writes index.html, the pages of _pages/, guide/_shell.html and _media.json
// index.html is _shell.html around the parts in PARTS (_parts/<name>.html), with css/base.css and css/<name>.css inlined, and
// js/<name>.js of each part that has one. Every address of an own file gets ?v=<hash of the file>.
// --pull copies the films and pictures the pages name from the guide's folder into media/ (PNG as WebP, with ffmpeg).
//
// What a part may use:
//   {{version}} {{day}} {{tag}} {{msix.url}} {{msix.mb}} {{msix.sha256}} {{zip.url}} {{zip.mb}} {{zip.sha256}}   from _release.json
//   {{gb}}                                  the first download, smallest to largest, from the table in _parts/80-requirements.html
//   {{scene.clip}} {{scene.seen}} {{scene.a}} {{scene.b}}   what the clip shows, from _scene.json: the only place that names it
//   {{?zip.mb}} at the start of a line: the line stays only when that value is known
//   {{asset /media/x.webp}}                 the address with its hash, for a place that is not href, src or poster
//   {{film loop-flow | Alt text | Caption}} the film player: media/loop-flow.mp4 with media/loop-flow.webp as its poster and still
//   {{pic tab-track | Alt text | Caption}}  a still picture: media/tab-track.webp
//   {{lane 7600}}                           the line of the hero's clip (media/demo.json) up to that millisecond ("poster": the frame of the poster), drawn as a still (js/view.js replaces it); "level" goes on with a level line (404)
//   A film or picture that is not there yet is a quiet empty frame, and is listed when the build ends.
import { slopes, along, path } from './_curve.mjs';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url)), at = (...p) => join(ROOT, ...p), read = (...p) => readFileSync(at(...p), 'utf8').replace(/\r\n/g, '\n');
export const PARTS = ['10-hero', '30-how', '20-trust', '50-speed', '60-quality', '80-requirements', '90-download', '70-features', '95-help', '97-pawplayer'];
const INDEX = {
  title: 'Pawscript: free funscript editor with motion tracking for Windows and Linux', canonical: 'https://pawscript.app/', type: 'website',
  description: 'Pawscript turns the motion in a video into a funscript. Free, open source under the GPL, and offline: tracking, playback and editing run on your own PC. For Windows 10 and 11, and for Linux.',
};

// links to sections of the site before 0.3.0
const MOVED = `{ const to = ${JSON.stringify({ 's-features': 'features', 's-more': 'features', fusion: 'how', tracker: 'how', draw: 'how', 's-req': 'requirements', 's-download': 'download', 's-pawplayer': 'pawplayer', 's-discord': 'help', 's-source': 'free' })}[location.hash.slice(1)]; if (to) location.replace('#' + to); }`;

// ---- the release
const R = JSON.parse(read('_release.json')), mb = (b) => (b ? `${Math.round(b / 1e6)} MB` : '');
R.msix.mb = mb(R.msix.size); R.zip.mb = mb(R.zip.size);
R.day = new Date(`${R.date}T12:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
R.scene = JSON.parse(read('_scene.json'));
{ const gb = [...read('_parts/80-requirements.html').matchAll(/data-gb="([\d.]+)"/g)].map((m) => +m[1]); R.gb = `${Math.min(...gb)} to ${Math.max(...gb)}`; }   // the table of cards is the only place with the sizes
const value = (key) => { const v = key.split('.').reduce((o, k) => o?.[k], R); if (v === undefined) throw new Error(`{{${key}}} is not in _release.json or _scene.json`); return v; };

// ---- own files: hash, size
const esc = (s) => s.replace(/&(?!\w+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 8);
const missing = new Set(), media = new Map();
function asset(url) {
  const m = url.match(/^\/((?:css|js|media|images|icons)\/[^?#]+|og\.png)$/); if (!m) return url;
  if (!existsSync(at(m[1]))) { missing.add(m[1]); return url; }
  if (/^(media|images)/.test(m[1])) media.set(m[1], statSync(at(m[1])).size);
  return `${url}?v=${hash(at(m[1]))}`;
}
function sizeOf(file) {   // [width, height] of a WebP file
  const b = readFileSync(file), kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`not a WebP picture: ${file}`);
}

// ---- films and pictures
const names = new Map();   // name -> 'film' | 'pic'
function figure(kind, name, alt = '', caption = '') {
  names.set(name, kind);
  const still = `media/${name}.webp`, film = `media/${name}.mp4`, cap = caption ? `<figcaption>${caption}</figcaption>` : '', cls = kind === 'film' ? 'film' : 'pic';
  if (kind === 'film' && !existsSync(at(film))) missing.add(film);
  if (!alt) throw new Error(`{{${kind} ${name}}} has no alt text`);
  if (!existsSync(at(still))) { missing.add(still); return `<figure class="${cls} soon"><div class="film-v" style="--ar:16/9"></div>${cap}</figure>`; }
  const [w, h] = sizeOf(at(still)), small = `media/${name}-720.webp`;   // a small poster for a phone
  if (kind === 'film' && (!existsSync(at(small)) || statSync(at(small)).mtimeMs < statSync(at(still)).mtimeMs) && spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', at(still), '-vf', 'scale=720:-2', '-c:v', 'libwebp', '-quality', '72', '-compression_level', '6', at(small)], { windowsHide: true }).status) throw new Error(`ffmpeg: ${small}`);
  const img = `<img src="/${still}"${kind === 'film' ? ` srcset="/${small} 720w, /${still} ${w}w" sizes="(max-width: 860px) 240px, 60vw"` : ''} width="${w}" height="${h}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
  return kind === 'film' && existsSync(at(film))
    ? `<figure class="film"><a class="film-v" href="/${film}" style="--ar:${w}/${h}">${img}</a>${cap}</figure>`
    : `<figure class="${cls}"><div class="film-v" style="--ar:${w}/${h}">${img}</div>${cap}</figure>`;
}
const PPS = 96, SPAN = 9000;   // the still line: pixels a second, as in js/view.js; milliseconds drawn
function lane(ms, level) {
  const d = JSON.parse(read('media/demo.json')), A = [-d.frames, 0, d.frames].flatMap((o) => d.stroke.filter(([f]) => f < d.frames).map(([f, p]) => [(f + o) / d.fps * 1000, p])), m = slopes(A), y = along(A, m, ms), end = A.findIndex(([t]) => t > ms), start = Math.max(0, A.findIndex(([t]) => t > ms - SPAN) - 1);
  const X = (t) => (t - ms + SPAN) / 1000 * PPS, w = SPAN / 1000 * PPS;   // the curve goes on past the playhead, and the picture ends there
  return `<svg class="still" viewBox="0 0 ${w} 100" preserveAspectRatio="none" aria-hidden="true"><clipPath id="s${ms}"><path d="M0 -9H${w}V109H0z"/></clipPath><path clip-path="url(#s${ms})" d="${path(A, m, X, (v) => 100 - v, start, end, 0)}" vector-effect="non-scaling-stroke"/>${level ? `<path class="level" d="M${w + 14} ${(100 - y).toFixed(0)}h3000" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
}
const fill = (s) => s
  .replace(/\{\{(scene\.\w+)\}\}/g, (_, k) => esc(value(k)))
  .replace(/\{\{lane (\d+|poster)( level)?\}\}/g, (_, ms, level) => { const d = JSON.parse(read('media/demo.json')); return lane(ms === 'poster' ? Math.round(d.poster / d.fps * 1000) : +ms, level); })
  .replace(/^[ \t]*\{\{\?([\w.]+)\}\}(.*\n?)/gm, (_, k, line) => (value(k) ? line : ''))
  .replace(/\{\{(film|pic) ([^}]+)\}\}/g, (_, kind, a) => figure(kind, ...a.split('|').map((t) => t.trim())))
  .replace(/\{\{asset ([^}]+)\}\}/g, (_, u) => asset(u))
  .replace(/\{\{([\w.]+)\}\}/g, (_, k) => value(k));
const stamp = (s) => s.replace(/\b(href|src|poster)="(\/[^"]+)"/g, (_, a, u) => `${a}="${asset(u)}"`)
  .replace(/\bsrcset="([^"]+)"/g, (_, l) => `srcset="${l.split(', ').map((x) => x.replace(/^\S+/, asset)).join(', ')}"`);

// ---- pages
const shell = read('_shell.html').replace(/^\s*<!--[\s\S]*?-->\s*/, '');
const bare = (s) => s.replace(/<!--(?!\[)[\s\S]*?-->\n?/g, '');
const wrap = (p, main, head) => stamp(fill(bare(shell.replace(/\n?\{\{(title|description|canonical|type|robots|head|main)\}\}/g, (all, k) => {
  const v = { title: p.title, description: p.description, canonical: p.canonical, type: p.type || 'website', robots: p.robots ? `<meta name="robots" content="${p.robots}">` : '', head, main }[k];
  return (v && all[0] === '\n' ? '\n' : '') + v;
}))));
const css = (f) => read('css', f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '\n').trim();
const modules = (list) => {   // the shared modules keep their plain names inside the files; the import map adds the hashes
  // the data too: a script asks for it with import.meta.resolve
  const all = [...readdirSync(at('js')).filter((f) => f.endsWith('.js')).map((f) => `/js/${f}`), ...readdirSync(at('media')).filter((f) => f.endsWith('.json') || f === 'still.webp').map((f) => `/media/${f}`)];
  return `<script type="importmap">${JSON.stringify({ imports: Object.fromEntries(all.map((u) => [u, asset(u)])) })}</script>\n${['/js/core.js', '/js/view.js'].map((u) => `<link rel="modulepreload" href="${u}">`).join('\n')}\n${list.map((u) => `<script type="module" src="${u}"></script>`).join('\n')}`;
};
function build() {
  const parts = PARTS.map((n) => read('_parts', `${n}.html`).trim());
  const styles = [css('base.css'), ...PARTS.filter((n) => existsSync(at('css', `${n}.css`))).map((n) => css(`${n}.css`))].join('\n');
  const js = ['/js/film.js', ...PARTS.map((n) => `/js/${n}.js`).filter((u) => existsSync(at(u)))];
  const data = { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Pawscript', description: INDEX.description, url: INDEX.canonical, image: 'https://pawscript.app/og.png', screenshot: ['media/window.webp', 'guide/img/tracked-shot.webp'].map((f) => (statSync(at(f)), `https://pawscript.app/${f}`)), applicationCategory: 'MultimediaApplication', operatingSystem: 'Windows 10, Windows 11, Linux', softwareVersion: R.version, datePublished: R.date, downloadUrl: R.msix.url, ...(R.msix.mb && { fileSize: R.msix.mb.replace(' ', '') }), releaseNotes: R.tag, softwareHelp: { '@type': 'CreativeWork', url: 'https://pawscript.app/guide/' }, sameAs: 'https://github.com/openvalence/Pawscript', license: 'https://www.gnu.org/licenses/gpl-3.0.html', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@type': 'Person', name: 'AtlanticTM' } };
  const head = `<link rel="preload" href="/media/clip.webp" as="image" fetchpriority="high">\n<style>\n${styles}\n</style>\n${modules(js)}\n<script>${MOVED}</script>\n<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const html = wrap(INDEX, `<main id="content" class="page">\n\n${parts.join('\n\n')}\n\n</main>`, head);
  writeFileSync(at('index.html'), html);

  // _pages/<name>.html begins with <!-- { "title": ..., "description": ..., "robots": ... } -->
  for (const f of readdirSync(at('_pages'))) {
    const s = read('_pages', f), m = s.match(/^<!--\s*(\{[\s\S]*?\})\s*-->\s*/), p = JSON.parse(m[1]);
    writeFileSync(at(f), wrap({ canonical: `https://pawscript.app/${f}`, ...p }, s.slice(m[0].length), '<link rel="stylesheet" href="/css/base.css">\n<link rel="stylesheet" href="/css/pages.css">'));
  }
  // the guide: its own four names stay, its files are found beside its pages
  const keep = { title: '{{title}}', description: '{{description}}', canonical: '{{canonical}}', type: 'article', robots: '', main: '{{guide}}', head: '<link rel="stylesheet" href="/css/base.css">\n<link rel="stylesheet" href="guide.css">\n<script type="module" src="guide.js"></script>\n<script type="speculationrules">{"prefetch":[{"where":{"href_matches":"/guide/*"},"eagerness":"moderate"}]}</script>' };
  const guide = stamp(shell.replace(/\n?\{\{(\w+)\}\}/g, (all, k) => (keep[k] === '' ? '' : (all[0] === '\n' ? '\n' : '') + keep[k])).replace(/\{\{asset ([^}]+)\}\}/g, (_, u) => asset(u)));
  if (existsSync(at('guide'))) writeFileSync(at('guide', '_shell.html'), `<!-- Written by _build.mjs from _shell.html: change it there. dev/guide-site.mjs fills {{title}} {{description}} {{canonical}} {{guide}}. -->\n${guide}`);

  // ---- checks and sizes
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of html.matchAll(/href="\/?#([^"]+)"/g)) if (!ids.has(id)) throw new Error(`index.html: no id for #${id}`);
  for (const [, id] of MOVED.matchAll(/:"([^"]+)"/g)) if (!ids.has(id)) console.log(`  an old link leads to #${id}, which is not on the page`);
  if (/\{\{/.test(html)) throw new Error(`index.html: left over ${html.match(/\{\{.{0,40}/)[0]}`);
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`, gz = (p) => gzipSync(readFileSync(at(p))).length, sum = (l) => l.reduce((a, b) => a + b, 0);
  const first = { 'index.html (gzip)': gz('index.html'), 'fonts': sum(readdirSync(at('fonts')).filter((f) => f.endsWith('.woff2')).map((f) => statSync(at('fonts', f)).size)), 'poster': statSync(at('media/clip.webp')).size, 'icon': statSync(at('icons/icon-64.webp')).size, 'js (gzip)': sum(readdirSync(at('js')).map((f) => gz(`js/${f}`))) };
  for (const [k, n] of Object.entries(first)) console.log(`  ${k.padEnd(20)} ${kb(n)}`);
  console.log(`  ${'first screen'.padEnd(20)} ${kb(sum(Object.values(first)))} (budget 600 KB, without the film and its data)`);
  for (const f of ['media/demo.json', 'media/script.json']) if (existsSync(at(f))) media.set(f, statSync(at(f)).size);
  writeFileSync(at('_media.json'), JSON.stringify({ used: Object.fromEntries([...media].sort()), missing: [...missing].sort() }, null, 1) + '\n');
  if (missing.size) console.log(`  not there yet: ${[...missing].sort().join(', ')}`);
}

const pull = process.argv.indexOf('--pull');
if (pull > 0) {
  const from = process.argv[pull + 1];
  for (const n of PARTS) fill(bare(read('_parts', `${n}.html`)));
  const newer = (a, b) => existsSync(a) && (!existsSync(b) || statSync(a).mtimeMs > statSync(b).mtimeMs);
  for (const [name, kind] of names) for (const ext of kind === 'film' ? ['mp4', 'webp'] : ['webp', 'png']) {
    const a = join(from, `${name}.${ext}`), b = at('media', `${name}.${ext === 'png' ? 'webp' : ext}`);
    if (!newer(a, b)) continue;
    if (ext === 'png') { if (spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', a, '-c:v', 'libwebp', '-quality', '86', '-compression_level', '6', b], { windowsHide: true }).status) throw new Error(`ffmpeg: ${a}`); } else copyFileSync(a, b);
    console.log(`  ${name}.${ext}`);
  }
  missing.clear();
}
build();
