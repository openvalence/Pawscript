// node _f1.mjs <folder with window.png and f1.json>   writes media/window.webp, media/f1.json and the places in _parts/95-help.html (between <!-- spots --> and <!-- /spots -->)
// window.png is the real window with the sample project, f1.json what F1 answered there: {w, h, spots: [{id, box: [x, y, w, h], title, keys, place, topic, html, tip}]},
// the cards of the program itself, with their links turned to /guide/. The page shows each card as far as its first steps. Then: node _build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), from = process.argv[2], D = JSON.parse(readFileSync(join(from, 'f1.json'), 'utf8'));
const SHOW = ['fusion', 'tremolo', 'cut', 'anchor', 'overview', 'fold', 'loop', 'bake'], NO_TIP = ['fusion', 'cut'], TOP = 60, BOTTOM = 828, H = BOTTOM - TOP, k = 1.5;   // the menu and the status bar are cut off
const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', join(from, 'window.png'), '-vf', `crop=${D.w * k}:${H * k}:0:${TOP * k}`, '-c:v', 'libwebp', '-quality', '84', '-compression_level', '6', join(HERE, 'media/window.webp')], { windowsHide: true, encoding: 'utf8' });
if (ff.status) throw new Error(ff.stderr);

const len = (h) => h.replace(/<[^>]+>/g, '').length;
/** whole paragraphs and steps, until `max` letters; the first one always */
function short(html, max) {
  const out = []; let n = 0;
  for (const [b] of html.matchAll(/<(p|ol|ul)>[\s\S]*?<\/\1>/g)) { if (out.length && n + len(b) > max) break; out.push(b); n += len(b); }
  while (out.length > 1 && /:<\/p>$/.test(out.at(-1))) out.pop();   // 'To add one:' without its list
  return out.join('').replace(/ See <a [^>]*>[^<]*<\/a>\.?<\/p>$/, '</p>').replace(/\s+<\/p>/g, '</p>');
}
const TIDY = [['<p>A fast shake over the whole line. It also', '<p>It also'], [/(The same key on the same frame removes it\.)[\s\S]*?<\/p>/, '$1</p>']];   // the card of the program joins two texts, or says more than fits beside a picture
const pc = (v, of) => `${(v / of * 100).toFixed(2)}%`;
const spots = SHOW.map((id) => { const s = D.spots.find((x) => x.id === id); if (!s) throw new Error(`no ${id} in f1.json`); return s; });
const href = (t) => { const [p, a] = t.split('#'); return `/guide/${p}.html${a ? `#${a}` : ''}`; };
const cards = Object.fromEntries(spots.map((s) => [s.id, { title: s.title, keys: s.keys, place: s.place, html: TIDY.reduce((h, [a, b]) => h.replace(a, b), short(s.html, s.tip && !NO_TIP.includes(s.id) ? 130 : 280)), tip: s.tip && !NO_TIP.includes(s.id) ? short(s.tip.replace(/^<b>(.*?)<\/b>/, '<p><b>$1</b></p>'), 200) : '', more: href(s.topic) }]));
writeFileSync(join(HERE, 'media/f1.json'), JSON.stringify(cards));
const html = spots.map((s) => { const [x, y, w, h] = s.box; return `      <button type="button" class="spot" data-spot="${s.id}" style="left:${pc(x, D.w)};top:${pc(y - TOP, H)};width:${pc(w, D.w)};height:${pc(h, H)}" aria-label="Help for: ${s.title}"></button>`; }).join('\n');
const part = join(HERE, '_parts/95-help.html');
writeFileSync(part, readFileSync(part, 'utf8').replace(/<!-- spots -->[\s\S]*?<!-- \/spots -->/, `<!-- spots -->\n${html}\n      <!-- /spots -->`)
  .replace(/<!-- card -->[\s\S]*?<!-- \/card -->/, () => `<!-- card -->${card(cards[SHOW[0]])}<!-- /card -->`));
function card(c) { return `<header><h3>${c.title}</h3>${c.keys.map((q) => `<kbd>${q}</kbd>`).join('')}<p>${c.place}</p></header><div>${c.html}${c.tip ? `<section>${c.tip}</section>` : ''}</div><a href="${c.more}">Read more in the guide</a>`; }
for (const [id, c] of Object.entries(cards)) console.log(id.padEnd(10), c.title, '|', c.place, '|', len(c.html), 'letters', c.tip ? '+ tip' : '', c.more);
