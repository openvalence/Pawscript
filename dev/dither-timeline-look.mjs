// dev/dither-timeline-look.mjs -- the timeline's dither (paw-v4rdo) to look at: dev/shell.html in headless Edge (its own vite, the mock
// backend, a generated 10 minute document with actions, a modifier, an orgasm and a range), dark and light, at 100 % and 150 %.
//   node dev/dither-timeline-look.mjs <out dir> [tag]      -> <out>/<tag>-<theme>-<scale>-<what>.png
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [out = '.', tag = 'look'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-dither-timeline-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, ''), browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
for (const scale of [1, 1.5]) {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: scale })).newPage();
  page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
  for (let k = 0; k < 40; k++) { try { await page.goto(base + '/dev/shell.html?mode=script'); break; } catch { await page.waitForTimeout(1000); } }
  await page.waitForFunction(() => window.app?.commands, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  if (process.env.FLAT) await page.evaluate(() => { app.settings.set('ui.ditherFills', false); app.commands.run('view.theme.dark'); });
  const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
  await ev(() => {
    const M = 60000, b = (id, t0, tag, more) => ({ id, kind: 'base', t0, tag, ...more });
    app.doc.marks = [b('a1', 0, 'teasing'), b('a2', 1.2 * M, 'stroking', { t1: 3.5 * M }), b('a3', 3.5 * M, 'fellatio'), b('a4', 5.2 * M, 'stroking'), b('a5', 6.2 * M, 'stroking'),
      b('a6', 7 * M, 'anal'), b('a7', 8.2 * M, 'teasing', { t1: 9.6 * M }), { id: 's1', kind: 'second', t0: 2 * M, t1: 2.8 * M, tag: 'fellatio' }, { id: 'm1', kind: 'mod', t0: 7.3 * M, t1: 8 * M, tag: 'wiggle' }];
  });
  const lane = async (what, sel = ['[data-tl-lane="overview"]', '[data-tl-lane="actions"]']) => {
    await wait(350);
    const r = await ev(() => { const b = [...document.querySelectorAll('[data-tl-lane]')].map((e) => e.getBoundingClientRect()), s = document.querySelector('.lane canvas, [data-lane="stroke"], canvas.base')?.getBoundingClientRect(); return { y: Math.min(...b.map((q) => q.top)), b: innerHeight, s: s && [s.top, s.bottom] }; });
    await page.screenshot({ path: `${out}/${tag}-${await ev(() => document.documentElement.dataset.theme || 'dark')}-${scale * 100}-${what}.png`, clip: { x: 0, y: Math.max(0, r.y - 4), width: 1600, height: Math.min(1000 - r.y + 4, 1000) } });
  };
  // the cells pan with their block: the same picture some device px to the left, at any fraction of a pixel
  const still = await ev(async () => {
    const c = document.querySelector('[data-tl-lane="actions"] canvas'), d = c.width / c.clientWidth, W = c.width, span = 60000, ms = span / c.clientWidth, frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
    const shot = async (start) => { app.setView({ start, span }); await frame(); v = app.view.start; return c.getContext('2d').getImageData(0, 0, W, c.height).data; };
    let v; const x0 = () => Math.round(((210000 - v) / ms) * d), at = 235000, a = await shot(at), xa = x0(), out = [];
    for (const px of [1, 2.5, 7.3, 40.9]) {
      const b = await shot(at + px * ms), k = xa - x0(); let bad = 0;
      for (let y = Math.round(20 * d); y < c.height - 4 * d; y++) for (let x = Math.round(20 * d); x < W - k - 20 * d; x++) for (let q = 0; q < 3; q++) if (Math.abs(a[(y * W + x + k) * 4 + q] - b[(y * W + x) * 4 + q]) > 3) { bad++; break; }
      out.push(bad);
    }
    return out;
  });
  if (still.some(Boolean) && !process.env.FLAT) { fails++; }
  console.log(`${still.some(Boolean) ? 'FAIL' : 'ok  '} ${scale * 100} %: cells that changed while panning ${JSON.stringify(still)}`);
  for (const theme of ['dark', 'light']) {
    await ev((t) => { app.commands.run('view.theme.' + t); app.doc.range = null; app.setView({ start: 0, span: app.durationMs }); }, theme);
    await lane('all');
    await ev(() => app.setView({ start: 150000, span: 60000 })); await lane('minute');
    await ev(() => app.setView({ start: 205000, span: 12000 })); await lane('close');
    await ev(() => { app.doc.range = { t0: 170000, t1: 195000 }; app.setView({ start: 150000, span: 60000 }); }); await lane('range');
    // what an undo changed, held
    if (process.env.LANE) {
      await ev(() => { app.doc.range = null; app.commands.run('mode.refine'); app.setView({ start: 150000, span: 60000 }); }); await wait(600);
      await ev(() => { const s = app.script; app.edit('Move points', 'stroke', s.map((p) => (p.at > 170000 && p.at < 178000 ? { at: p.at, pos: Math.round(50 + (p.pos - 50) * 0.3) } : p.at > 190000 && p.at < 190400 ? { at: p.at, pos: 50 } : p))); }); await wait(300);
      await ev(() => { app.undo(); }); await lane('undo');
      await wait(1000);
      await ev(() => app.setView({ start: 0, span: app.durationMs })); await ev(() => { app.redo(); }); await lane('redo-whole');
      await wait(1000); await ev(() => { app.undo(); }); await wait(1000);
      await ev(() => app.commands.run('mode.scenes'));
    }
    if (process.env.EXPANDED) { await ev(() => { app.doc.range = null; app.settings.set('timeline.actionsExpanded', true); app.setView({ start: 0, span: app.durationMs }); }); await lane('expanded'); await ev(() => app.settings.set('timeline.actionsExpanded', false)); }
  }
  await page.close();
}
await browser.close(); await vite.close(); process.exit(fails ? 1 : 0);
