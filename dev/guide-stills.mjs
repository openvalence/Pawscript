// dev/guide-stills.mjs -- the guide's still pictures (docs/guide/img), taken from the real shell in a headless Edge on this PC:
// the mock backend, the sample project, its video from the file. No window, no graphics card, no rig, no sound.
//
//   node dev/guide-stills.mjs <group> [name ...]     the pictures of dev/guide-stills/<group>.mjs, or the ones named
//   node dev/guide-stills.mjs all                    every group, three pictures at a time
//   options: --out <folder> (default docs/guide/img), --jobs <n>, --show (keeps the untouched screenshot beside it as <name>.raw.png)
//
// HOW TO ADD A PICTURE: one entry in your group's file, the name of the picture is the key.
//
//   import { applyFx } from '../../src/lib/fx.js';
//   export default {
//     'tab-refine': { tab: 'refine', at: 24000, view: [20500, 33500], do: async (s) => { await s.click('text=Transform'); } },
//     'run-strip':  { tab: 'track', crop: s => ..., marks: [{ on: '[data-testid="run-handle-dir"]', label: 'Direction chip' }, ...] },
//     order:        { pair: { 'order-wrong': async (s) => {...}, 'order-right': async (s) => {...} }, crop: '[data-row="lanes"]' },
//     'how-turns':  { diagram: (d) => d.lane({ base, line: applyFx(base, [...]) }) },
//   };
//
// An entry (everything is optional):
//   open    'sample' (default: the sample project), 'video' (only its video, C:\Videos\clip.mp4, nothing in the project),
//           'projects' (the Projects page with nine made-up projects), 'none' (the page the app starts with),
//           'first' (the page of the first start, dev/first-start.js: a PC with an RTX 4070, nothing downloaded)
//   size    the window, [1280, 800]; scale: pixels per CSS pixel (2 for a crop, 1.25 for the whole window)
//   tab     'shots' | 'track' | 'refine' | 'review';  at: playhead in ms;  view: [from, to] of the timeline in ms (default: all)
//   set     { 'setting.key': value } before anything is done
//   do      async (s) => {...}: real clicks and keys, see "s" below. Before the picture everything is waited for until nothing changes
//   crop    what the picture shows: a selector, several, or a box. Without it: the whole window. pad: room around it, 8 or [top, right, bottom, left]
//   marks   numbers in orange circles with a line, 1, 2, 3 ... in this order; they stand in a margin outside the picture.
//           { on: a selector, several, a box, label, side: 't' | 'r' | 'b' | 'l' (default: the nearest), to: [0..1, 0..1] where in the element
//           the line ends (default: the middle of that side), n: another number }. Also written: <name>.json, the regions that light up
//   arrow   { to: selector or box, from: 't' | 'r' | 'b' | 'l' }, or several: a small arrow at the one thing that is meant (default: a side with room)
//   dim     selector or box, or several: all around it is darker
//   pointer true: the mouse pointer is drawn where the last real move left it (it also stays there, so its tooltip stays open)
//   pair    { name: async (s) => {...}, name: async (s) => {...} }: after `do`, one after the other on the same page, with the same crop
//   diagram (d) => HTML or SVG text in the app's fonts and colors (var(--accent), ...), no app is opened. d.lane(...) draws strokes as a
//           device plays them, see laneSvg below. Strokes come from src/lib (applyFx and others), never from a pencil. crop and marks work too
//   characters true: the Characters section of the Shots panel stays open (its rows name body parts, so it is folded; do not show them)
//   toasts  true: messages stay on the screen (else they are closed before the picture)
//   colors  fewer than 256, for a picture that comes out over 250 KB
//
// A selector is Playwright's ('.menus', '[data-testid="run-strip"]', 'text=Commit'); the first visible match counts, and a selector
// that finds nothing stops that picture with its name. A box is { x, y, w, h } in window pixels, or (s) => such a box.
//
// s: click, dblclick, rightClick, hover (what[, [fx, fy] where in it]) · drag(from, to) · key('Control+K', ...) · type('text') · box(what) ·
//   lane(t0, t1[, pos0, pos1]) the box of that stretch on the stroke lane · row('timeline.actions') a timeline row · cmd('track.splitRun') a
//   command · seek(ms) · view(from, to) · tab('track') · ev(fn, arg) runs in the page, `app` is there · until('selector' or fn) · wait(ms) · page
import { spawnSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { freemem, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { curvePath } from './curve.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), HERE = join(ROOT, 'dev/guide-stills'), WORK = join(tmpdir(), 'pawscript-stills');
const NAME = 'Pawscript sample', DIR = `C:\\Videos\\${NAME}`, CLIP = 'C:\\Videos\\clip.mp4';
const key = (p) => p.replace(/\\/g, '/').toLowerCase(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- drawings of strokes, for diagrams

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
/** Strokes as a device plays them, the curve through their points (dev/curve.mjs), 100 at the top. base, line: scripts [{at, pos}], base dashed and
 *  gray under line; more: [{script, color, dash, width, straight (no strokes: an edge)}]; t: [from, to] ms; spans: [{t0, t1, label, color}] colored stretches; dots:
 *  [{at, pos, label, color}]; points: a dot at each point of line; title: words above; scale: the 0, 50, 100 at the left. */
export function laneSvg({ w = 760, h = 110, t, base, line, more = [], spans = [], dots = [], points = false, title = '', scale = true, color = 'var(--series-sky)' }) {
  const all = [base, line, ...more.map((m) => m.script)].filter(Boolean), [t0, t1] = t ?? [Math.min(...all.map((s) => s[0].at)), Math.max(...all.map((s) => s.at(-1).at))];
  const L = scale ? 34 : 0, T = title ? 22 : 0, X = (v) => L + ((v - t0) / (t1 - t0)) * (w - L), Y = (p) => T + 9 + (1 - p / 100) * (h - 18), id = 'c' + createHash('md5').update(JSON.stringify([title, w, h, t0, t1, all])).digest('hex').slice(0, 8);
  const path = (s) => 'M' + s.map((p) => `${X(p.at).toFixed(1)} ${Y(p.pos).toFixed(1)}`).join('L'), stroke = (s, c, width, dash, straight) => (s?.length ? `<path d="${straight ? path(s) : curvePath(s, X, Y)}" fill="none" stroke="${c}" stroke-width="${width}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : '');
  return `<svg width="${w}" height="${h + T}" viewBox="0 0 ${w} ${h + T}" style="display:block" font-family="'Chakra Petch'">
${title ? `<text x="${L}" y="14" font-size="15" font-weight="500" fill="var(--tx-hi)">${esc(title)}</text>` : ''}
<rect x="${L}" y="${T}" width="${w - L}" height="${h}" fill="var(--bg-sunken)"/><clipPath id="${id}"><rect x="${L}" y="${T}" width="${w - L}" height="${h}"/></clipPath>
${spans.map((s) => `<g><rect x="${X(s.t0)}" y="${T}" width="${X(s.t1) - X(s.t0)}" height="${h}" fill="${s.color ?? 'var(--accent)'}" opacity=".13"/><path d="M${X(s.t0)} ${T}v${h}M${X(s.t1)} ${T}v${h}" stroke="${s.color ?? 'var(--accent)'}" opacity=".6"/></g>`).join('')}
${[0, 50, 100].map((p) => `<path d="M${L} ${Y(p)}H${w}" stroke="var(--line-2)"${p === 50 ? ' stroke-dasharray="3 4"' : ''}/>${scale ? `<text x="${L - 7}" y="${Y(p) + 4}" font-size="12" text-anchor="end" fill="var(--tx-mut)">${p}</text>` : ''}`).join('')}
<g clip-path="url(#${id})">${stroke(base, 'var(--tx-mut)', 1.5, '4 4')}${more.map((m) => stroke(m.script, m.color ?? 'var(--intent)', m.width ?? 2, m.dash, m.straight)).join('')}${stroke(line, color, 2.25)}
${points && line ? line.map((p) => `<circle cx="${X(p.at)}" cy="${Y(p.pos)}" r="3" fill="var(--tx-hi)"/>`).join('') : ''}</g>
${dots.map((d) => `<circle cx="${X(d.at)}" cy="${Y(d.pos)}" r="4.5" fill="${d.color ?? 'var(--highlight)'}" stroke="var(--bg)" stroke-width="1.5"/>${d.label ? `<text x="${X(d.at) + 9}" y="${Y(d.pos) + 4}" font-size="13" fill="var(--tx-hi)">${esc(d.label)}</text>` : ''}`).join('')}
${spans.filter((s) => s.label).map((s) => `<text x="${X(s.t0) + 6}" y="${T + 15}" font-size="13" font-weight="500" fill="${s.color ?? 'var(--accent)'}" stroke="var(--bg-sunken)" stroke-width="3" paint-order="stroke">${esc(s.label)}</text>`).join('')}
</svg>`;
}
/** Several drawings under each other, with room around them. */
const stack = (...rows) => `<div style="display:grid;gap:14px;padding:14px;background:var(--bg)">${rows.flat().join('')}</div>`;

// ---- the made-up projects: generated clips, made once for all runs

const G = (c0, c1, type, seed) => `gradients=s=640x360:r=12:c0=${c0}:c1=${c1}:n=2:type=${type}:seed=${seed}:speed=0.01`, M = (x, y, z, hue) => `mandelbrot=s=640x360:r=12:start_x=${x}:start_y=${y}:start_scale=${z}:end_scale=${z / 4},hue=h=${hue}:s=0.6`;
const MADE = [['Paper Lantern', 'wip', 95, 'second half still to do', ['loop', 'night'], M(-0.7436, 0.1318, 0.02, 200)], ['Copper Harbor', 'draft', 184, 'depth is right, check the end', ['slow'], G('0x7a3b1e', '0xf0b070', 'radial', 3)],
  ['Winter Orchard', 'final', 142, 'done', ['outdoor', 'slow'], G('0x0d2b45', '0x9fd3e6', 'linear', 4)], ['Glass Staircase', 'wip', 61, 'first pass, timing is rough', ['short'], M(-0.1015, 0.9563, 0.03, 90)],
  ['Quiet Meadow', null, 48, '', ['loop'], G('0x123524', '0x8fd694', 'circular', 6)], ['Marble Corridor', 'final', 213, 'done', ['night'], G('0x1b1b2f', '0xb8a9c9', 'spiral', 7)],
  ['Velvet Signal', 'draft', 77, 'loops cleaned up', ['loop', 'fast'], M(-1.25, 0.02, 0.05, 300)], ['Northern Ferry', 'wip', 126, 'first shots tracked', ['outdoor'], G('0x3a1c4a', '0xff8fab', 'radial', 9)], ['Low Tide', 'final', 168, 'done', ['slow', 'music'], G('0x03243a', '0x36c5c0', 'linear', 10)]];
const NOW = Date.now(), LIB = 'C:\\Videos', THUMBS = 'C:\\Users\\you\\AppData\\Roaming\\app.pawscript\\thumbs';
const ffmpeg = (args) => new Promise((ok, no) => { const p = spawn('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] }); p.on('error', no); p.on('exit', (c) => (c ? no(new Error('ffmpeg ended with ' + c)) : ok())); });
const fsUrl = (p) => '/@fs/' + encodeURI(p.replace(/\\/g, '/'));

/** Their clips and stills on the disk, and what the page needs of them: { media (path -> file), files (path -> text), recent, library }. */
async function madeUp() {
  const dir = join(WORK, 'clips'); mkdirSync(dir, { recursive: true });
  const { thumbKey, summarize } = await import('../src/app/home.js');
  const media = {}, files = {}, recent = [], items = [], folders = [{ id: 'clips', name: 'Clips', dir: LIB }, { id: 'week', name: 'This week' }, { id: 'loops', name: 'Loops' }];
  await Promise.all(MADE.map(async ([title, , secs, , , src]) => {   // written under a name of this run, then renamed: another run may be making the same one
    const to = join(dir, title.toLowerCase().replace(' ', '-')), tmp = join(dir, `${process.pid}-${title.split(' ')[0]}`);
    if (!existsSync(to + '.mp4')) { await ffmpeg(['-f', 'lavfi', '-i', src, '-t', String(secs), '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-crf', '32', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', tmp + '.mp4']); renameSync(tmp + '.mp4', to + '.mp4'); }
    if (!existsSync(to + '.jpg')) { await ffmpeg(['-ss', '3', '-i', to + '.mp4', '-frames:v', '1', '-vf', 'scale=480:-2', '-update', '1', tmp + '.jpg']); renameSync(tmp + '.jpg', to + '.jpg'); }
  }));
  for (const [i, [title, status, secs, note, tags]] of MADE.entries()) {
    const file = title.toLowerCase().replace(' ', '-'), video = `${LIB}\\${file}.mp4`, project = `${LIB}\\${file}.pawproj`, at = NOW - (i * 5 + 1) * 3600000, size = statSync(join(dir, file + '.mp4')).size;
    const stroke = []; for (let t = 400, k = 0; t < secs * 1000 - 400; k++) { const amp = 25 + 22 * Math.sin(t / 9000 + i) ** 2; stroke.push([Math.round(t), Math.round(k % 2 ? 50 - amp : 50 + amp)]); t += 300 + 260 * Math.sin(t / 14000 + i * 2) ** 2; }
    const m = { path: video, name: file + '.mp4', durationMs: secs * 1000, fps: 12, w: 640, h: 360 }, details = { title, creator: 'Kite Room', tags }, thumb = `${THUMBS}\\${thumbKey(project, { size, mtime_ms: NOW })}-3000.jpg`;
    media[key(video)] = { url: fsUrl(join(dir, file + '.mp4')), size, fingerprint: 'q1-' + file, probe: m };
    media[key(thumb)] = { url: fsUrl(join(dir, file + '.jpg')) };
    files[video] = 'x'; files[thumb] = 'x';
    files[project] = JSON.stringify({ format: 'pawproj', version: 5, media: m, axes: { stroke }, details });
    if (status) files[`${LIB}\\${file}.pawhistory\\index.json`] = JSON.stringify({ v: 1, checkpoints: [{ id: String(at), at, label: 'Commit', auto: false, kind: 'commit', note, status, key: 'x' }, ...(status === 'final' ? [{ id: String(at + 1), at: at + 1, label: 'Published', auto: false, kind: 'publish', version: 1, key: 'x' }] : [])] });
    const facts = { path: project, kind: 'project', video, openedAt: at, summary: summarize({ media: m, axes: { stroke: stroke.map(([t, pos]) => ({ at: t, pos })) }, shots: [], marks: [], project: { extra: { details } } }) };
    recent.push({ ...facts, name: file + '.pawproj' });
    if (i % 3 !== 1) items.push({ ...facts, folder: tags.includes('loop') ? 'loops' : 'week', tags: [] });
  }
  return { media, files, recent, library: { folders, items } };
}

// ---- one picture

const MODE = { shots: 'scenes', track: 'track', refine: 'refine', review: 'review' };
const union = (bs) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** The hands of a picture script: page is the app's page (or the drawing desk, for a diagram). */
function hands(page) {
  const s = {
    page, ev: (f, a) => page.evaluate(f, a), wait: (ms) => page.waitForTimeout(ms),
    async loc(sel) { const l = page.locator(sel).filter({ visible: true }).first(); try { await l.waitFor({ timeout: 8000 }); } catch { throw new Error('nothing visible matches ' + sel); } return l; },
    async box(on) {
      if (typeof on === 'function') return s.box(await on(s));
      if (Array.isArray(on)) return union(await Promise.all(on.map((o) => s.box(o))));
      if (typeof on !== 'string') { if (![on?.x, on?.y, on?.w, on?.h].every(Number.isFinite)) throw new Error('not a box: ' + JSON.stringify(on)); return on; }
      const b = await (await s.loc(on)).boundingBox(); if (!b) throw new Error('has no place on the page: ' + on);
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    },
    async point(on, [fx, fy] = [0.5, 0.5]) { if (typeof on === 'string') await (await s.loc(on)).scrollIntoViewIfNeeded(); const b = await s.box(on); return [b.x + b.w * fx, b.y + b.h * fy]; },
    async hover(on, f) { const p = await s.point(on, f); await page.mouse.move(p[0] - 6, p[1] - 4); await page.mouse.move(...p, { steps: 4 }); s.mouse = p; await s.wait(150); return p; },
    async click(on, f, o = {}) { const p = await s.hover(on, f); await page.mouse.click(...p, o); await s.wait(350); },
    dblclick: (on, f) => s.click(on, f, { clickCount: 2 }), rightClick: (on, f) => s.click(on, f, { button: 'right' }),
    /** from, to: a selector or box (its middle), or [selector, [fx, fy]]. hold: true keeps the button down for the picture. */
    async drag(from, to, { hold = false } = {}) { const at = (v) => (Array.isArray(v) ? s.point(...v) : s.point(v)), a = await at(from), b = await at(to); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 12 }); s.mouse = b; if (!hold) await page.mouse.up(); await s.wait(350); },
    async key(...ks) { for (const k of ks) { await page.keyboard.press(k); await s.wait(250); } },
    async type(t) { await page.keyboard.type(t, { delay: 25 }); await s.wait(300); },
    async cmd(...ids) { for (const id of ids) { if (!(await s.ev((id) => !!app.commands.get(id), id))) throw new Error('no command ' + id); await s.ev((id) => { app.commands.run(id); }, id); await s.wait(250); } },
    async tab(t) { await s.cmd('mode.' + (MODE[t] ?? t)); await s.wait(400); },
    async seek(ms) { await s.ev((t) => { app.player.seek(t); }, ms); await s.wait(500); },
    async view(a, b) { await s.ev(([start, span]) => app.setView({ start, span }), [a, b - a]); await s.wait(300); },
    async until(what, arg) { if (typeof what === 'string') return void (await s.loc(what)); try { await page.waitForFunction(what, arg, { timeout: 45000 }); } catch { throw new Error('never came true: ' + what); } },
    row: (id) => s.box(`[data-lane="${id}"], [data-row="${id}"]`),
    /** Where a stretch of time (and of positions) is on the stroke lane. */
    async lane(t0, t1 = t0, p0 = 0, p1 = 100) {
      const c = await s.box('[data-row="lanes"] canvas, [data-lane="lanes"] canvas');
      return s.ev(async ({ c, t0, t1, p0, p1 }) => { const { posToY } = await import('/src/features/lanes/geom.js'), v = app.view, X = (t) => c.x + ((t - v.start) / v.span) * c.w, y = c.y + posToY(c.h, Math.max(p0, p1)); return { x: X(t0), y, w: X(t1) - X(t0), h: c.y + posToY(c.h, Math.min(p0, p1)) - y }; }, { c, t0, t1, p0, p1 });
    },
  };
  return s;
}

/** Opens what an entry asks for. */
async function openApp(ctx, port, e, files) {
  const page = await ctx.newPage(), s = hands(page), { open = 'sample' } = e, up = open === 'projects' ? await files.made() : null;
  s.bad = [];
  page.on('pageerror', (x) => { s.bad.push(x.message); console.log('     [page error]', x.message.slice(0, 200)); });
  const clip = { url: `/sample/${NAME}.mp4`, size: files.media.size, probe: files.media };
  await page.addInitScript((S) => { window.__stills = S; }, { fun: files.fun, now: NOW, media: { [key(CLIP)]: { ...clip, fingerprint: files.media.hash.value }, [key(`${DIR}\\${NAME}.mp4`)]: { ...clip, fingerprint: files.media.hash.value }, ...up?.media } });
  if (open === 'first') { await page.goto(`http://localhost:${port}/dev/first-start.html?state=fresh`); await s.until('[data-testid="first-start"]'); await s.wait(1500); return s; }
  await page.goto(`http://localhost:${port}/dev/guide-stills/shell.html`);
  await s.until(() => !!window.app?.project && !!window.app?.tabs);
  if (e.set) await s.ev((o) => { for (const [k, v] of Object.entries(o)) app.settings.set(k, v); }, e.set);
  if (open === 'projects') {
    await s.ev(async (u) => { for (const [p, t] of Object.entries(u.files)) await app.backend.writeWithBackup(p, t); app.settings.set('recent', u.recent); app.settings.set('library', u.library); }, up);
    await s.wait(600); await s.click('[data-folder="recent"]'); await s.wait(1500);
  } else if (open !== 'none') {
    const ok = await s.ev(async ({ open, DIR, NAME, CLIP }) => {
      const be = app.backend;
      if (open === 'video') { await be.writeText(CLIP, 'x'); return app.tabs.open([CLIP]); }
      const { sampleFiles } = await import('/src/features/onboard/sample.js');
      for (const f of sampleFiles()) {
        const to = `${DIR}\\${f.rel.replace(/\//g, '\\')}`;
        if (/\.mp4$/.test(to)) await be.writeText(to, 'x');
        else if (/\.(pawproj|funscript|json)$/.test(to)) await be.writeWithBackup(to, await (await fetch(f.url)).text());
        else await be.writeBytes(to, new Uint8Array(await (await fetch(f.url)).arrayBuffer()));
      }
      return app.tabs.open([`${DIR}\\${NAME}.pawproj`]);
    }, { open, DIR, NAME, CLIP });
    if (!ok) throw new Error('the app did not open the ' + open);
    await s.until(() => app.player.ready && app.durationMs > 1000);
    if (open === 'sample') await s.until(() => app.script.length > 50);
    await s.tab(e.tab ?? (open === 'video' ? 'shots' : 'track'));
    await s.ev(([a, b]) => app.setView({ start: a ?? 0, span: (b ?? app.durationMs) - (a ?? 0) }), e.view ?? []);
    await s.seek(e.at ?? 0);
  }
  s.tidy = () => (e.toasts ? null : s.ev(() => { for (const b of document.querySelectorAll('[data-testid="toast"] button')) b.click(); }).then(() => s.wait(250)));
  if (!e.characters) for (const b of await page.locator('.kit-section-trigger[aria-expanded="true"]:has-text("Characters")').filter({ visible: true }).all()) await b.click();   // its rows name body parts
  await page.mouse.move(e.size[0] / 2, 3);
  await s.wait(2500);   // the filmstrip and the first messages
  await s.tidy();
  return s;
}
/** Waits until two pictures in a row are the same (a busy PC draws late). */
async function settle(page, most = 20000) {
  for (let was = null, end = Date.now() + most; ;) {
    if (await page.$('vite-error-overlay')) throw new Error('the page shows an error in place of the app');
    const now = await page.screenshot();
    if (was && now.equals(was)) return;
    if (Date.now() > end) { console.log('     something on the page never stops moving; taken as it is'); return; }
    was = now; await sleep(400);
  }
}

const O = '#e76624', M_ = 36, R = 11;
/** The drawing over a picture w x h: rooms for the numbers, lines, arrow, pointer. marks: [{n, box, side, to}] in the picture's own pixels. */
function drawing(w, h, { marks, arrows, dims, pointer }) {
  const m = { t: 0, r: 0, b: 0, l: 0 }, out = [], near = (b) => Object.entries({ t: b.y, b: h - b.y - b.h, l: b.x, r: w - b.x - b.w }).sort((a, c) => a[1] - c[1])[0][0];
  for (const k of marks) { k.side ??= near(k.box); if (!(k.side in m)) throw new Error(`mark ${k.n}: no side ${k.side}`); m[k.side] = M_; }
  if (marks.length) for (const k in m) m[k] ||= 4;
  const W = w + m.l + m.r, H = h + m.t + m.b;
  const line = (pts) => `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${O}" stroke-width="1.5"/>`;
  if (dims.length) out.push(`<path fill-rule="evenodd" fill="#040507" fill-opacity=".62" d="M${m.l} ${m.t}h${w}v${h}h${-w}z${dims.map((b) => `M${m.l + b.x} ${m.t + b.y}h${b.w}v${b.h}h${-b.w}z`).join('')}"/>`, ...dims.map((b) => `<rect x="${m.l + b.x}" y="${m.t + b.y}" width="${b.w}" height="${b.h}" rx="2" fill="none" stroke="${O}" stroke-width="1.5"/>`));
  for (const side of 'trbl') {
    const flat = side === 't' || side === 'b', on = marks.filter((k) => k.side === side), len = flat ? W : H;
    for (const k of on) {
      const [fx, fy] = k.to ?? { t: [0.5, 0], b: [0.5, 1], l: [0, 0.5], r: [1, 0.5] }[side], inset = k.to ? 0 : (flat ? k.box.h : k.box.w) < 40 ? -3 : 3;   // beside a small thing, not on its words
      k.p = [Math.max(2, Math.min(w - 2, k.box.x + k.box.w * fx)) + m.l + (side === 'l' ? inset : side === 'r' ? -inset : 0), Math.max(2, Math.min(h - 2, k.box.y + k.box.h * fy)) + m.t + (side === 't' ? inset : side === 'b' ? -inset : 0)];
      k.c = k.p[flat ? 0 : 1];
    }
    on.sort((a, b) => a.c - b.c);
    const lo = R + 2, hi = len - R - 2, gap = 2 * R + 5;
    on.forEach((k, i) => { k.c = Math.max(k.c, i ? on[i - 1].c + gap : lo); });
    for (let i = on.length - 1; i >= 0; i--) on[i].c = Math.min(on[i].c, i < on.length - 1 ? on[i + 1].c - gap : hi);
    for (const k of on) {
      const at = { t: [k.c, R + 3], b: [k.c, H - R - 3], l: [R + 3, k.c], r: [W - R - 3, k.c] }[side], edge = { t: [k.c, m.t - 4], b: [k.c, H - m.b + 4], l: [m.l - 4, k.c], r: [W - m.r + 4, k.c] }[side];
      const straight = Math.abs((flat ? k.p[0] : k.p[1]) - k.c) < 1;
      out.push(line(straight ? [at, k.p] : [at, edge, k.p]), `<circle cx="${k.p[0]}" cy="${k.p[1]}" r="3" fill="${O}"/><circle cx="${at[0]}" cy="${at[1]}" r="${R}" fill="${O}"/><text x="${at[0]}" y="${at[1] + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#14100c">${k.n}</text>`);
    }
  }
  for (const a of arrows) {   // 46 px long, its point 3 px from the thing
    const room = { l: a.box.x, t: a.box.y, r: w - a.box.x - a.box.w, b: h - a.box.y - a.box.h }, from = a.from ?? 'ltrb'.split('').find((k) => room[k] >= 54) ?? 'l';
    if (room[from] < 50) throw new Error(`no room for an arrow from ${from}: more pad, or another side`);
    const [dx, dy] = { t: [0, 1], b: [0, -1], l: [1, 0], r: [-1, 0] }[from], b = a.box, x = m.l + b.x + b.w * { t: 0.5, b: 0.5, l: 0, r: 1 }[from] - dx * 3, y = m.t + b.y + b.h * { t: 0, b: 1, l: 0.5, r: 0.5 }[from] - dy * 3;
    const shape = `M${x - dx * 46} ${y - dy * 46}L${x - dx * 6} ${y - dy * 6}`, head = `M${x} ${y}L${x - dx * 13 - dy * 7} ${y - dy * 13 - dx * 7}L${x - dx * 13 + dy * 7} ${y - dy * 13 + dx * 7}z`;
    out.push(`<path d="${shape}" stroke="#07080B" stroke-width="7" stroke-linecap="round"/><path d="${head}" fill="${O}" stroke="#07080B" stroke-width="3" paint-order="stroke"/><path d="${shape}" stroke="${O}" stroke-width="3.5" stroke-linecap="round"/><path d="${head}" fill="${O}"/>`);
  }
  if (pointer) out.push(`<path transform="translate(${m.l + pointer[0]} ${m.t + pointer[1]}) scale(1.15)" d="M0 0V16.5L3.9 12.9L6.4 18.6L9 17.5L6.5 11.9H11.8z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/>`);
  return { W, H, m, svg: `<svg width="${W}" height="${H}" style="position:absolute;inset:0" font-family="'Chakra Petch'">${out.join('')}</svg>` };
}

/** Takes the picture an entry describes, from the page as it is now, and writes <name>.png (and <name>.json). */
async function take(name, e, s, desk, env) {
  await settle(s.page);
  const [VW, VH] = e.size, all = !e.crop && !e.diagram, [pt, pr, pb, pl] = Array.isArray(e.pad) ? e.pad : Array(4).fill(e.pad ?? (all || e.diagram ? 0 : 8));
  let c = env.clip;
  if (!c) {
    const b = all ? { x: 0, y: 0, w: VW, h: VH } : await s.box(e.crop ?? '#pic'), snap = (v, f) => f(v / 4) * 4, W = e.diagram ? 1e5 : VW, H = e.diagram ? 1e5 : VH;   // to 4 px: whole pixels at 1.25 too
    const x = Math.max(0, snap(b.x - pl, Math.floor)), y = Math.max(0, snap(b.y - pt, Math.floor));
    c = env.clip = { x, y, w: Math.min(W, snap(b.x + b.w + pr, Math.ceil)) - x, h: Math.min(H, snap(b.y + b.h + pb, Math.ceil)) - y };
  }
  if (!(c.w > 8 && c.h > 8)) throw new Error('the crop is empty: ' + JSON.stringify(c));
  const inside = async (on, what) => { const b = await s.box(on), x = Math.max(0, b.x - c.x), y = Math.max(0, b.y - c.y), w = Math.min(c.w, b.x - c.x + b.w) - x, h = Math.min(c.h, b.y - c.y + b.h) - y; if (w < 0 || h < 0) throw new Error(`${what} lies outside the picture`); return { x, y, w, h }; };
  const marks = []; for (const [i, k] of list(typeof e.marks === 'function' ? await e.marks(s) : e.marks).entries()) marks.push({ ...k, n: k.n ?? i + 1, box: await inside(k.on, `mark ${k.n ?? i + 1} (${k.label})`) });
  const arrows = []; for (const a of list(e.arrow)) arrows.push({ ...a, box: await inside(a.to, 'the arrow') });
  const dims = []; for (const d of list(e.dim)) dims.push(await inside(d, 'dim'));
  const raw = await s.page.screenshot({ clip: { x: c.x, y: c.y, width: c.w, height: c.h }, fullPage: !!e.diagram });
  if (env.show) writeFileSync(join(env.out, name + '.raw.png'), raw);
  const d = drawing(c.w, c.h, { marks, arrows, dims, pointer: e.pointer && s.mouse ? [s.mouse[0] - c.x, s.mouse[1] - c.y] : null });
  await desk.setViewportSize({ width: Math.max(400, d.W), height: Math.max(300, d.H) });
  await desk.evaluate(async ({ b64, W, H, m, w, h, svg }) => { const p = document.getElementById('pic'); p.innerHTML = `<div style="width:${W}px;height:${H}px;background:#07080B"><img style="position:absolute;left:${m.l}px;top:${m.t}px;width:${w}px;height:${h}px">${svg}</div>`; const i = p.querySelector('img'); i.src = 'data:image/png;base64,' + b64; await i.decode(); }, { b64: raw.toString('base64'), ...d, w: c.w, h: c.h });
  const full = await desk.screenshot({ clip: { x: 0, y: 0, width: d.W, height: d.H } }), out = join(env.out, name + '.png'), px = Math.min(1600, Math.round(d.W * e.scale));
  const q = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'png_pipe', '-i', '-', '-vf', `scale=${px}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${e.colors ?? 256}:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none`, '-frames:v', '1', '-compression_level', '9', '-pred', 'none', '-update', '1', out], { input: full, windowsHide: true, maxBuffer: 1 << 26 });
  if (q.status) throw new Error('ffmpeg: ' + (q.stderr || q.error));
  const size = [readFileSync(out).readUInt32BE(16), readFileSync(out).readUInt32BE(20)], f = (v) => +v.toFixed(4), js = join(env.out, name + '.json');
  if (marks.length) writeFileSync(js, `{"size":${JSON.stringify(size)},"regions":[\n${marks.map((k) => JSON.stringify({ n: k.n, label: k.label ?? '', box: [f((k.box.x + d.m.l) / d.W), f((k.box.y + d.m.t) / d.H), f(k.box.w / d.W), f(k.box.h / d.H)] })).join(',\n')}\n]}\n`);
  else rmSync(js, { force: true });
  const kb = Math.round(statSync(out).size / 1024);
  console.log(`${kb <= 250 ? 'ok  ' : 'BIG '} ${name}.png  ${size.join(' x ')}  ${kb} KB${marks.length ? `  ${marks.length} numbers` : ''}`);
}

/** One entry, from a fresh browser context: nothing of another picture is left in it. */
async function make(name, e0, browser, env) {
  const e = { size: [1280, 800], ...e0 }; e.scale ??= e.crop || e.diagram ? 2 : 1.25;
  const ctx = await browser.newContext({ viewport: { width: e.size[0], height: e.size[1] }, deviceScaleFactor: e.scale, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'en-US' });
  try {
    const blank = async () => { const p = await ctx.newPage(); await p.goto(`http://localhost:${env.port}/dev/guide-stills/desk.html`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 }); return p; };
    const desk = await blank(), mine = { ...env, clip: null };
    let s;
    if (e.diagram) { s = hands(await blank()); const html = await e.diagram({ lane: laneSvg, stack, esc }); await s.ev((h) => { document.getElementById('pic').innerHTML = h; }, html); await s.ev(() => document.fonts.ready.then(() => 0)); }
    else s = await openApp(ctx, env.port, e, env.files);
    const step = async (n, f) => { if (f) await f(s); if (!e.pointer && s.mouse) { await s.page.mouse.move(e.size[0] / 2, 3); await s.wait(300); } if (s.tidy) await s.tidy(); if (n) await take(n, e, s, desk, mine); };
    if (e.pair) { await step(null, e.do); for (const [n, f] of Object.entries(e.pair)) await step(n, f); } else await step(name, e.do);
  } catch (x) { x.shot = await ctx.pages().at(-1)?.screenshot().catch(() => null); throw x; } finally { await ctx.close().catch(() => {}); }
}

// ---- the run

async function main() {
  const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; };
  const out = opt('out', join(ROOT, 'docs/guide/img')), jobs = +opt('jobs', args[0] === 'all' ? 3 : 1), show = args.includes('--show') && !!args.splice(args.indexOf('--show'), 1);
  const [group, ...only] = args, groups = readdirSync(HERE).filter((f) => f.endsWith('.mjs') && /^export default/m.test(readFileSync(join(HERE, f), 'utf8'))).map((f) => f.slice(0, -4));
  if (!group || (group !== 'all' && !groups.includes(group))) { console.error(`usage: node dev/guide-stills.mjs <group | all> [name ...]\ngroups: ${groups.join(', ')}`); process.exit(2); }
  const todo = [], names = (n, e) => [n, ...Object.keys(e.pair ?? {})];
  // base.mjs first: a picture that another group makes too is made there
  for (const g of group === 'all' ? groups.sort((a, b) => (b === 'base') - (a === 'base')) : [group]) for (const [n, e] of Object.entries((await import(pathToFileURL(join(HERE, g + '.mjs')))).default)) {
    const twin = todo.findIndex(([m, x]) => (x.pair ? Object.keys(x.pair) : [m]).some((k) => (e.pair ? Object.keys(e.pair) : [n]).includes(k)));
    if (twin >= 0) { console.log(`${todo[twin][0]} is made by two groups, the one of ${g} is taken`); todo.splice(twin, 1); }
    if (!only.length || names(n, e).some((k) => only.includes(k))) todo.push([n, e]);
  }
  const lost = only.filter((o) => !todo.some(([n, e]) => names(n, e).includes(o)));
  if (lost.length) { console.error(`not in ${group}: ${lost.join(', ')}`); process.exit(2); }
  for (let i = 0; freemem() < 10 * 2 ** 30 && i < 40; i++) { if (!i) console.log('less than 10 GB of memory free, waiting'); await sleep(15000); }
  mkdirSync(out, { recursive: true });

  const req = createRequire(join(ROOT, 'package.json')), { createServer } = await import(pathToFileURL(join(ROOT, 'node_modules/vite/dist/node/index.js')).href), { chromium } = req('playwright');
  const server = await createServer({
    root: ROOT, logLevel: 'error', cacheDir: join(WORK, 'vite-' + group), optimizeDeps: { entries: ['dev/guide-stills/shell.html'] },
    server: { port: 20000 + Math.floor(Math.random() * 30000), strictPort: false, hmr: false, watch: null, fs: { allow: [ROOT, WORK, join(ROOT, '../../..')] } },   // node_modules is a link out of the worktree
    plugins: [{ name: 'stills', enforce: 'pre', transform(code, id) {   // the one place that shows a path without asking the backend
      if (!/features\/video\/player\.svelte\.js/.test(id)) return null;
      const now = code.replace('mediaUrl(path) : path)', 'mediaUrl(path) : window.__stills.url(path))');
      if (now === code) throw new Error('src/features/video/player.svelte.js: toUrl has changed, see dev/guide-stills.mjs');
      return now;
    } }],
  });
  await server.listen();
  const fun = readFileSync(join(ROOT, `sample/${NAME}.funscript`), 'utf8'), media = JSON.parse(readFileSync(join(ROOT, `sample/${NAME}.pawproj`), 'utf8')).media;
  let made = null;
  const env = { out, show, port: server.httpServer.address().port, files: { media, fun: { length: fun.length, sha: createHash('sha256').update(fun).digest('hex') }, made: () => (made ??= madeUp()) } };
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--disable-gpu'] });
  const failed = [];
  try {
    const work = async () => {
      for (let t; (t = todo.shift());) for (let k = 1; k <= 2; k++) {
        try { await make(...t, browser, env); break; } catch (x) {
          console.log(`${k === 1 ? 'again' : 'FAIL'} ${t[0]}: ${String(x.message).split('\n')[0]}`);
          if (k === 2) { failed.push(t[0]); if (x.shot) { const f = join(WORK, t[0] + '-failed.png'); writeFileSync(f, x.shot); console.log('     what the page showed: ' + f); } }
        }
      }
    };
    await Promise.all(Array.from({ length: jobs }, work));
  } finally { await browser.close().catch(() => {}); await server.close().catch(() => {}); }
  if (failed.length) console.log('not taken: ' + failed.join(', '));
  process.exit(failed.length ? 1 : 0);
}
if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase()) await main();
