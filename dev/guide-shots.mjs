// dev/guide-shots.mjs -- makes the guide's pictures of the window (docs/guide/img) again, from the bundled sample project
// and nine made-up projects, in a test instance on the rig. dev/guide-motion.mjs [name ...] does all of this in one go:
//   node dev/test-app.mjs start --rig --dir <scratch>          then set the CDP_* env it prints
//   node dev/rig.mjs --app exec --dir <scratch> -- node dev/guide-shots.mjs --files      the sample's copy, with a tone (the
//                                                               Audio row needs sound), and the made-up projects; prints their folder
//   node dev/guide-shots.mjs <that folder> [--out <folder>] [name ...]     all pictures, or the ones named (the keys of SHOTS)
//   node dev/test-app.mjs stop --dir <scratch>
// A picture is 1280 x 800 at 1.25 (or a crop of it), so its text can be read at 800 px wide. Numbers and lines are drawn on
// the finished picture, from where the parts are in the page. ffmpeg here brings each PNG to 256 colors (under 250 KB).
// The pictures of modifiers (img/modifiers-*.png) are not made here.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME } from './guide-sample.mjs';

const VIDEOS = 'C:/Videos', MINE = VIDEOS + '/.guide';   // the made-up projects' folder: its path is in the picture. Only ever our own (the mark), gone again with --clean
if (process.argv[2] === '--clean') { if (existsSync(MINE)) rmSync(VIDEOS, { recursive: true, force: true }); process.exit(0); }
if (process.argv[2] === '--files') {   // on the rig, in the instance's checkout (the slot's files folder is beside it, wiped at each start)
  const dir = resolve('../files/guide'), run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit', windowsHide: true }); if (r.status) process.exit(1); };
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync('sample', join(dir, 'sample'), { recursive: true });
  // a beat that swells, not a flat tone: the waveform has something to show. The test app is muted
  run('ffmpeg', ['-v', 'error', '-y', '-i', join('sample', NAME + '.mp4'), '-f', 'lavfi', '-i', "aevalsrc='0.7*sin(2*PI*180*t)*exp(-5*mod(t,0.62))*(0.35+0.65*abs(sin(t/5)))':s=44100:d=46", '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-shortest', join(dir, 'sample', NAME + '.mp4')]);
  // the project knows its video by size and hash: it gets those of the copy
  const { quick } = await import(new URL('file:///' + resolve('dev/sample/score.mjs').replace(/\\/g, '/')));
  const mp4 = readFileSync(join(dir, 'sample', NAME + '.mp4')), proj = join(dir, 'sample', NAME + '.pawproj'), d = JSON.parse(readFileSync(proj, 'utf8'));
  const q = quick(mp4);
  d.media = { ...d.media, hasAudio: true, size: q.size, hash: { algo: 'q1', value: q.fingerprint } };
  writeFileSync(proj, JSON.stringify(d));
  // the Projects page: nine made-up projects over generated clips, each with a script to its end (dev/library-fill.mjs makes the
  // big one the page is measured with; its scripts cover the first seconds only and half its clips are test cards)
  const { thumbKey, summarize } = await import(new URL('file:///' + resolve('src/app/home.js').replace(/\\/g, '/')));
  const stills = join(process.env.LOCALAPPDATA, 'app.pawscript.' + process.env.CDP_TEST_ID.split('-').slice(0, 2).join('-'), 'thumbs');   // where this instance looks for them
  if (existsSync(VIDEOS) && !existsSync(MINE)) { console.error(VIDEOS + ' is not ours'); process.exit(1); }
  rmSync(VIDEOS, { recursive: true, force: true }); mkdirSync(VIDEOS); writeFileSync(MINE, '');
  const lib = resolve(VIDEOS);
  const recent = [], items = [], now = Date.now(), folders = [{ id: 'clips', name: 'Clips', dir: lib }, { id: 'week', name: 'This week' }, { id: 'loops', name: 'Loops' }];
  const G = (c0, c1, type, seed) => `gradients=s=640x360:r=24:c0=${c0}:c1=${c1}:n=2:type=${type}:seed=${seed}:speed=0.01`, M = (x, y, z, hue) => `mandelbrot=s=640x360:r=24:start_x=${x}:start_y=${y}:start_scale=${z}:end_scale=${z / 4},hue=h=${hue}:s=0.6`;
  const made = [['Paper Lantern', 'wip', 95, 'second half still to do', ['loop', 'night'], M(-0.7436, 0.1318, 0.02, 200)], ['Copper Harbor', 'draft', 184, 'depth is right, check the end', ['slow'], G('0x7a3b1e', '0xf0b070', 'radial', 3)],
    ['Winter Orchard', 'final', 142, 'done', ['outdoor', 'slow'], G('0x0d2b45', '0x9fd3e6', 'linear', 4)], ['Glass Staircase', 'wip', 61, 'first pass, timing is rough', ['short'], M(-0.1015, 0.9563, 0.03, 90)],
    ['Quiet Meadow', null, 48, '', ['loop'], G('0x123524', '0x8fd694', 'circular', 6)], ['Marble Corridor', 'final', 213, 'done', ['night'], G('0x1b1b2f', '0xb8a9c9', 'spiral', 7)],
    ['Velvet Signal', 'draft', 77, 'loops cleaned up', ['loop', 'fast'], M(-1.25, 0.02, 0.05, 300)], ['Northern Ferry', 'wip', 126, 'first shots tracked', ['outdoor'], G('0x3a1c4a', '0xff8fab', 'radial', 9)], ['Low Tide', 'final', 168, 'done', ['slow', 'music'], G('0x03243a', '0x36c5c0', 'linear', 10)]];
  mkdirSync(stills, { recursive: true });
  for (const [i, [title, status, secs, note, tags, src]] of made.entries()) {
    const file = title.toLowerCase().replace(' ', '-'), video = join(lib, file + '.mp4'), project = join(lib, file + '.pawproj'), at = now - (i * 5 + 1) * 3600000;
    mkdirSync(lib, { recursive: true });
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-t', String(secs), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', video]);
    const stroke = []; for (let t = 400, k = 0; t < secs * 1000 - 400; k++) { const amp = 25 + 22 * Math.sin(t / 9000 + i) ** 2; stroke.push([Math.round(t), Math.round(k % 2 ? 50 - amp : 50 + amp)]); t += 300 + 260 * Math.sin(t / 14000 + i * 2) ** 2; }
    const media = { path: video, name: file + '.mp4', durationMs: secs * 1000, fps: 24, w: 640, h: 360 }, details = { title, creator: 'Kite Room', tags };
    writeFileSync(project, JSON.stringify({ format: 'pawproj', version: 5, media, axes: { stroke }, details }));
    if (status) { mkdirSync(join(lib, file + '.pawhistory')); writeFileSync(join(lib, file + '.pawhistory', 'index.json'), JSON.stringify({ v: 1, checkpoints: [{ id: String(at), at, label: 'Commit', auto: false, kind: 'commit', note, status, key: 'x' }, ...(status === 'final' ? [{ id: String(at + 1), at: at + 1, label: 'Published', auto: false, kind: 'publish', version: 1, key: 'x' }] : [])] })); }
    const st = statSync(video);
    run('ffmpeg', ['-v', 'error', '-y', '-ss', '3', '-i', video, '-frames:v', '1', '-vf', 'scale=480:-2', join(stills, `${thumbKey(project, { size: st.size, mtime_ms: Math.floor(st.mtimeMs) })}-3000.jpg`)]);
    const facts = { path: project, kind: 'project', video, openedAt: at, summary: summarize({ media, axes: { stroke: stroke.map(([t, pos]) => ({ at: t, pos })) }, shots: [], marks: [], project: { extra: { details } } }) };
    recent.push({ ...facts, name: file + '.pawproj' });
    if (i % 3 !== 1) items.push({ ...facts, folder: tags.includes('loop') ? 'loops' : 'week', tags: [] });
  }
  mkdirSync(join(dir, 'library'), { recursive: true });
  writeFileSync(join(dir, 'library', 'seed.json'), JSON.stringify({ recent, library: { folders, items } }));
  console.log(dir);
  process.exit(0);
}

const { connectTestApp } = await import('./cdp-connect.mjs');
const argv = process.argv.slice(2), io = argv.indexOf('--out'), given = io < 0 ? null : argv.splice(io, 2)[1], [files, ...only] = argv;
if (!files) { console.error('usage: node dev/guide-shots.mjs --files | <files folder> [name ...]'); process.exit(2); }
const OUT = given ?? fileURLToPath(new URL('../docs/guide/img/', import.meta.url)), at = (p) => (files + '/' + p).replace(/\\/g, '/');
const { browser, page } = await connectTestApp();
const cdp = await page.context().newCDPSession(page);
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const cmd = async (...ids) => { for (const id of ids) { await ev((id) => app.commands.run(id), id); await wait(150); } };
let K = 1.25, VW = 1280, VH = 800;
const size = async (w = 1280, h = 800, k = 1.25) => { [VW, VH, K] = [w, h, k]; await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: k, mobile: false }); await wait(500); };
/** {x, y, w, h, r, b, cx, cy} of the first visible match, in page pixels. */
const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error('not on the page: ' + sel); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.x + b.width, b: b.y + b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; };
const row = (id) => box(`[data-lane="${id}"], [data-row="${id}"]`);
const grab = async (clip = { x: 0, y: 0, width: VW, height: VH }) => ({ clip, b64: (await page.screenshot({ clip })).toString('base64') });

/** Lays pictures ({b64, clip, x, y, w?, h?, sharp?}) and drawings on one canvas, all in page pixels, and writes <name>.png. In the app's page:
 *  its fonts are loaded there. draw: {n, at, via?, to} a numbered disc with a line to a dot; {text, at, size?, color?, align?}; {line: [[x, y], ...], color?}. */
async function compose(name, w, h, pics, draw = []) {
  const b64 = await ev(async ({ w, h, k, pics, draw }) => {
    const c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)), g = c.getContext('2d');
    g.scale(k, k); g.fillStyle = '#07080B'; g.fillRect(0, 0, w, h);
    for (const p of pics) { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + p.b64)).blob()); g.imageSmoothingEnabled = !p.sharp; g.drawImage(im, p.x, p.y, p.w ?? p.clip.width, p.h ?? p.clip.height); }
    const O = '#e76624', dot = (x, y) => { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fillStyle = O; g.fill(); };
    const path = (pts, color) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.strokeStyle = color; g.lineWidth = 1.25; g.stroke(); };
    for (const d of draw) {
      if (d.line) path(d.line, d.color ?? O);
      if (d.to) { path([d.at, ...(d.via ?? []), d.to], O); dot(...d.to); }
      if (d.n) { g.beginPath(); g.arc(...d.at, 11, 0, 7); g.fillStyle = O; g.fill(); g.fillStyle = '#14100c'; g.font = '700 14px "Chakra Petch"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.n, d.at[0], d.at[1] + 0.5); }
      if (d.text) { g.font = `500 ${d.size ?? 15}px "Chakra Petch"`; g.fillStyle = d.color ?? '#ECEFF4'; g.textAlign = d.align ?? 'left'; g.textBaseline = 'middle'; g.fillText(d.text, ...d.at); }
    }
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  }, { w, h, k: K, pics, draw });
  const out = join(OUT, name + '.png');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'png_pipe', '-i', '-', '-vf', 'split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none', '-frames:v', '1', '-update', '1', out], { input: Buffer.from(b64, 'base64'), windowsHide: true });
  if (r.status) throw new Error('ffmpeg: ' + r.stderr);
  const kb = Math.round(statSync(out).size / 1024);
  console.log(`${kb < 250 ? 'ok  ' : 'BIG '} ${name}.png  ${Math.round(w * K)} x ${Math.round(h * K)}  ${kb} KB`);
}
const one = async (name, clip, draw = [], pad = { l: 0, t: 0, r: 0, b: 0 }) => { const s = await grab(clip); await compose(name, s.clip.width + pad.l + pad.r, s.clip.height + pad.t + pad.b, [{ ...s, x: pad.l, y: pad.t }], draw); };

/** The sample as it is on the disk, on a tab, whole in view, the pointer off everything, the device view and hints away. */
async function open(tab, { t = 2100, view = null, plain = false } = {}) {
  await page.keyboard.press('Escape');   // a menu left open by a picture that failed
  await ev(() => { while (app.history.canUndo) app.history.undo(); app.select([]); app.doc.range = null; });
  if (plain) await ev(() => app.transact('Without modifiers', () => { app.doc.marks = app.doc.marks.filter((m) => m.kind === 'base'); app.doc.fx = app.doc.fx.filter((e) => ['patch', 'nudge'].includes(e.kind)); app.doc.shots = app.doc.shots.map((s) => ({ ...s, anchors: [] })); }));   // an anchor would decide the direction, whatever F says
  await cmd('mode.' + tab);
  await ev(({ t, view }) => { app.player.seek(t); app.setView(view ?? { start: 0, span: app.durationMs }); }, { t, view });
  await page.mouse.move(VW / 2, 3);
  await wait(1800);
}

const ACT = { fellatio: { rw: 'c1', rp: 'mouth', gw: 'c2', gp: 'penis', act: 'MO1' } };
const clipOf = (x, y, r, b) => ({ x, y, width: r - x, height: b - y });
/** The stroke lane's plot: where a time is (the lane's head is left of it), its top and its bottom. */
const plot = async () => { const l = await row('lanes'), v = await ev(() => ({ s: app.view.start, n: app.view.span })), x0 = 104; return { top: l.y, bottom: l.b, x: (t) => x0 + ((t - v.s) / v.n) * (l.r - x0) }; };

/** Some rows of the timeline one under the other, the ones between them left out. */
async function stack(name, ids, pics = [], y = 0) {
  for (const id of ids) { const r = await row(id), g = await grab(clipOf(0, r.y, VW, r.b)); pics.push({ ...g, x: 0, y }); y += r.h + 1; }
  await compose(name, VW, y, pics);
}

const usual = () => ev(() => { app.settings.set('tracking.trails', 'blobs'); app.settings.set('tracking.shaftOverlay', true); });

const SHOTS = {
  // interface.md: the numbers follow the table "The parts of the window"
  async window(name) {
    await open('track', { t: 22784 });
    await ev(() => { app.settings.set('tracking.trails', 'groups'); app.settings.set('tracking.shaftOverlay', false); }); await wait(800);
    const [m, st, home, L, V, R, T, tray, lanes] = await Promise.all(['.menus', '.stages', '[data-testid="tab-home"]', '[data-area="left"]', '[data-area="video"]', '[data-area="right"]', '[data-area="timeline"]', '[data-testid="tray-toggle"]', '[data-lane="timeline.overview"], [data-row="timeline.overview"]'].map(box));
    const P = 34, X = (x) => x + P, Y = (y) => y + P, right = VW + 2 * P;
    await one(name, undefined, [
      { n: '1', at: [X(m.cx), 14], to: [X(m.cx), Y(m.y + 3)] },
      { n: '2', at: [X(st.cx), 14], to: [X(st.cx), Y(st.y + 1)] },
      { n: '3', at: [X(home.r + 8), 14], to: [X(home.r + 8), Y(home.y + 4)] },
      { n: '4', at: [14, Y(L.cy)], to: [X(8), Y(L.cy)] },
      { n: '5', at: [X(650), 14], to: [X(650), Y(V.y + 10)] },
      { n: '6', at: [right - 14, Y(R.cy)], to: [X(R.r - 8), Y(R.cy)] },
      { n: '7', at: [14, Y((T.y + lanes.y) / 2)], to: [X(4), Y((T.y + lanes.y) / 2)] },
      { n: '8', at: [14, Y((lanes.y + T.b) / 2)], to: [X(6), Y((lanes.y + T.b) / 2)] },
      { n: '9', at: [X(tray.cx), VH + 2 * P - 14], to: [X(tray.cx), Y(tray.b - 3)] },
      { n: '10', at: [X(400), VH + 2 * P - 14], to: [X(400), Y(VH - 5)] },
    ], { l: P, t: P, r: P, b: P });
    await usual();
  },
  async 'tab-shots'(name) {
    await open('scenes');
    await page.getByRole('button', { name: /^Characters/i }).first().click();
    await page.mouse.move(VW / 2, 3); await wait(800);
    await one(name);
    await page.getByRole('button', { name: /^Characters/i }).first().click();
  },
  async 'tab-track'(name) { await open('track', { t: 25500 }); await one(name); },
  async 'tab-refine'(name) {
    await open('refine', { t: 24181, view: { start: 20500, span: 13000 } });
    await ev(() => { app.select(app.script.filter((p) => p.at > 25800 && p.at < 28000).map((p) => p.at)); app.showPanel('inspector.tools'); });
    await wait(1200);
    await one(name);
  },
  async 'tab-review'(name) { await open('review'); await wait(2500); await one(name); },
  // interface.md, "The names of the rows"
  async 'timeline-rows'(name) {
    await open('track', { t: 22784 });
    const ids = ['timeline.overview', 'timeline.ruler', 'timeline.actions', 'timeline.scenes', 'timeline.fx'], rows = await Promise.all(ids.map(row)), lane = await row('lanes'), strip = await box('[data-testid="run-strip"]'), ctl = await box('[data-testid="run-controls"]');
    const top = rows[0].y - 2, P = 34;
    const ys = [...rows.map((r, i) => r.y + (i === 3 ? 22 : 12)), lane.y + 11, strip.cy, ctl.cy].map((y) => y - top + 4);
    await one(name, clipOf(0, top, VW, lane.b), ys.map((y, i) => ({ n: String(i + 1), at: [14, i === 5 ? y + 9 : y], to: [P + (i < 6 ? 2 : i === 6 ? 108 : 112), y] })), { l: P, t: 4, r: 0, b: 4 });
  },
  // tracking.md: shot 2 with its run piece, the playhead on a deep turn. The docks are folded: the picture and the lane, nothing else
  async 'tracked-shot'(name) {
    await open('track', { t: 25884, view: { start: 20300, span: 6800 }, plain: true });
    await ev(() => { app.settings.set('tracking.trails', 'groups'); app.settings.set('tracking.shaftOverlay', false); }); await cmd('layout.toggleLeft', 'layout.toggleRight'); await wait(1500);
    const V = await box('[data-testid="video-stage"]'), a = await grab(clipOf(V.x, V.y, V.r, V.b));
    await stack(name, ['timeline.ruler', 'lanes'], [{ ...a, x: (VW - a.clip.width) / 2, y: 0 }], a.clip.height + 6);
    await cmd('layout.toggleLeft', 'layout.toggleRight'); await usual();
  },
  // autorange.md: penetration in shot 2, Fellatio from the cut to shot 3
  async autorange(name) {
    await open('refine', { t: 0, view: { start: 21500, span: 11500 }, plain: true });
    await ev((path) => app.transact('Two actions', () => {
      const [, a] = app.doc.marks, cut = app.doc.shots[2].start_ms;
      app.doc.marks = [{ ...a, t0: 0, t1: cut }, { ...a, id: 'mkguide', t0: cut, t1: app.durationMs, path }];
    }), ACT.fellatio);
    await cmd('timeline.autorange'); await wait(2500);
    await stack(name, ['timeline.actions', 'timeline.scenes', 'lanes']);
    await cmd('timeline.autorange');
  },
  // editing.md
  async 'points-box'(name) {
    await open('refine', { t: 0, view: { start: 21500, span: 5600 }, plain: true });
    await ev(() => app.select(app.script.filter((p) => p.at > 22700 && p.at < 24700).map((p) => p.at))); await wait(900);
    await stack(name, ['timeline.ruler', 'lanes']);
  },
  // fix-tracking.md: the end of shot 2 as it is, after F, and after K in its middle and F; the same four frames above
  async directions(name) {
    const view = { start: 21700, span: 5100 }, times = [22284, 23717, 25050, 26318], H = 165, fw = 250, fh = 141, gap = 26;
    await open('refine', { t: times[0], view, plain: true });
    const frames = [];
    for (const t of times) { await ev((t) => app.player.seek(t), t); await wait(700); const v = await box('[data-testid="video-stage"]'); const w = v.h * 16 / 9; frames.push(await grab({ x: v.cx - w / 2, y: v.y, width: w, height: v.h })); }
    await ev(() => app.player.seek(0)); await wait(500);   // the playhead out of the lane
    const lanes = [];
    const lane = async () => { await wait(1200); await cmd('mode.refine'); await ev((v) => app.setView(v), view); await wait(1200); const p = await plot(); lanes.push(await grab(clipOf(76, p.top, VW, p.bottom))); };
    const flip = async (t) => { await cmd('mode.track'); await ev((t) => app.player.seek(t), t); await wait(500); await cmd('track.flipAtPlayhead'); await wait(500); await ev(() => app.player.seek(0)); };
    await lane();
    await flip(23000); await lane(); await flip(23000);
    await cmd('mode.track'); await ev(() => app.player.seek(24638)); await wait(500); await cmd('track.splitRun'); await flip(26000); await lane();
    const p = await plot(), X = (t) => p.x(t) - 76, w = VW - 76, h = lanes[0].clip.height, top = fh + 24, draw = [], pics = [];
    frames.forEach((f, i) => { const x = Math.max(4, Math.min(w - fw - 4, X(times[i]) - fw / 2)); pics.push({ ...f, x, y: 4, w: fw, h: fh }); const lx = X(times[i]), color = 'rgba(231,102,36,.6)';
      draw.push({ line: [[lx, 4 + fh], [lx, top + 4]], color }, ...lanes.map((_, k) => ({ line: [[lx, top + k * (H + gap) + gap], [lx, top + (k + 1) * (H + gap)]], color })), { text: i % 2 ? 'out' : 'in', at: [lx + 7, fh + 15], size: 14 }); });
    lanes.forEach((l, i) => { pics.push({ ...l, x: 0, y: top + i * (H + gap) + gap, w, h: H }); draw.push({ text: ['Right', 'Upside down', 'Turned over halfway'][i], at: [30, top + i * (H + gap) + 13] }); });
    await compose(name, w, top + 3 * (H + gap) + 4, pics, draw);
  },
  // review.md: a move over 1200 pos/s and one over 800
  async problems(name) {
    await size(1000, 700, 1.6);
    await open('review', { t: 28000, plain: true, view: { start: 27300, span: 6000 } });
    await ev(() => { const s = app.script.filter((p) => !(p.at > 24200 && p.at < 25000) && !(p.at > 29000 && p.at < 29560)); s.push({ at: 24285, pos: 98 }, { at: 28960, pos: 95 }); app.edit('Move points', 'stroke', s.sort((a, b) => a.at - b.at)); });
    await wait(2500);
    const o = await row('timeline.overview'), x = (t) => 104 + (t / 46000) * (VW - 104), top = o.y - 2, [red, amber] = [x(28935), x(24233)];
    // the ticks are 2 px: that piece of the overview four times as large, above it
    const Z = 4, zx = amber - 14, zw = red - amber + 28, near = await grab(clipOf(zx, o.b - 18, zx + zw, o.b + 3)), nx = (VW - zw * Z) / 2, nh = near.clip.height * Z, P = 34 + nh + 26, ty = 34 + 17 * Z;
    await page.mouse.click(red + 2.5, o.b - 6, { button: 'right' }); await wait(700);
    const n = await page.locator('.k-num').filter({ hasText: /^2$/ }).last().boundingBox(), main = await grab(clipOf(0, top, VW, VH)), h = main.clip.height, zoomed = (v) => nx + (v - zx) * Z, line = 'rgba(236,239,244,.35)';
    await compose(name, VW, P + h + 34, [{ ...near, x: nx, y: 34, w: zw * Z, h: nh, sharp: true }, { ...main, x: 0, y: P }], [
      { line: [[nx, 34], [nx + zw * Z, 34], [nx + zw * Z, 34 + nh], [nx, 34 + nh], [nx, 34]], color: line }, { line: [[nx, 34 + nh], [zx, P + o.b - 18 - top]], color: line }, { line: [[nx + zw * Z, 34 + nh], [zx + zw, P + o.b - 18 - top]], color: line },
      { n: '1', at: [zoomed(red) + 22, 14], via: [[zoomed(red) + 22, ty]], to: [zoomed(red) + 7, ty] }, { n: '2', at: [zoomed(amber) - 22, 14], via: [[zoomed(amber) - 22, ty]], to: [zoomed(amber) - 7, ty] },
      { n: '3', at: [n.x + 4, P + h + 20], to: [n.x + 4, P + h - 3] }]);
    await page.keyboard.press('Escape'); await size();
  },
  // library.md: last, it closes the project. Made-up names, generated clips
  async projects(name) {
    await ev(async (p) => {
      while (app.history.canUndo) app.history.undo();
      await app.tabs.closeAll({ quit: false });
      const s = JSON.parse(await app.backend.readText(p));
      app.settings.set('recent', s.recent); app.settings.set('library', s.library);
    }, at('library/seed.json'));
    await wait(1000);
    await page.locator('[data-folder="recent"]').first().click(); await wait(4000);
    await page.locator('[data-testid="project-card"]').nth(1).click(); await wait(3000);
    await page.mouse.move(VW / 2, 3); await wait(500);
    await one(name);
  },
};

await size();
try {
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 120000 });
  await ev(async () => { await app.tabs.closeAll({ quit: false }); app.settings.reset(Object.keys(app.settings.values)); });   // a fresh app: nothing left of an earlier run
  await page.reload();
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 120000 });
  await ev(async (p) => {
    app.settings.set('onboard.hints', false);
    await app.project.openProject(p, { force: true });
  }, at(`sample/${NAME}.pawproj`));
  await page.waitForFunction(() => app.player.ready && app.script.length > 50, null, { timeout: 60000 });
  await ev(() => { if (app.player.ui.sim) app.commands.run('video.sim'); for (const t of document.querySelectorAll('.k-toast')) [...t.querySelectorAll('button')].at(-1).click(); });
  await wait(6000);   // the opening message goes, the filmstrip and the waveform fill
  for (const [name, make] of Object.entries(SHOTS)) if (!only.length || only.includes(name)) await make(name);
} finally {
  await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  await browser.close();
}
