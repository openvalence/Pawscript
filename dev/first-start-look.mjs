// dev/first-start-look.mjs -- pictures of the first start in headless Edge, on dev/first-start.html's made-up shell: every state of the
// first-start page, at the window sizes and display scalings people have. Nothing is downloaded.
//   node dev/first-start-look.mjs <out-dir> [name ...]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const out = resolve(process.argv[2]), only = process.argv.slice(3), root = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(out, { recursive: true });
const S = { a: [1440, 900, 1], b: [1024, 640, 1], c: [960, 600, 1.5], d: [2560, 1440, 1] };   // c: the default window at 150 %
const shots = [
  ['fresh', 'fresh', 'a'], ['fresh-small', 'fresh', 'b'], ['fresh-scaled', 'fresh', 'c'], ['fresh-large', 'fresh', 'd'], ['fresh-light', 'fresh&theme=light', 'a'], ['fresh-contrast', 'fresh&theme=contrast', 'a'],
  ['list', 'fresh', 'a', 'choose'], ['list-small', 'fresh', 'b', 'choose'], ['list-nocard', 'nocard', 'a', 'choose'],
  ['amd', 'amd', 'a'], ['nocard', 'nocard', 'a'], ['nocard-small', 'nocard', 'b'], ['nocard-scaled', 'nocard', 'c'], ['oldcard', 'oldcard', 'a'], ['igpu', 'igpu', 'a'], ['igpu-small', 'igpu', 'b'], ['card4gb', 'card4gb', 'b'], ['otheramd', 'otheramd', 'a'], ['untested', 'untested', 'a'],
  ['models', 'models', 'a'], ['older', 'older', 'a'], ['older-light', 'older&theme=light', 'b'], ['tight', 'tight', 'a'],
  ['downloading', 'downloading', 'a', 'download'], ['downloading-small', 'downloading', 'b', 'download'], ['downloading-scaled', 'downloading', 'c', 'download'], ['downloading-light', 'downloading&theme=light', 'a', 'download'], ['downloading-list', 'downloading', 'a', 'download choose'],
  ['stopped', 'stopped', 'a', 'download stop'], ['broken', 'broken', 'a', 'download fail'], ['broken-small', 'broken', 'b', 'download fail'], ['offline', 'offline', 'a', 'download fail'],
  ['unpacking', 'unpacking', 'a', 'unpack'], ['unpacking-small', 'unpacking', 'b', 'unpack'], ['refused', 'refused', 'a'], ['refused-scaled', 'refused', 'c'],
  ['films', 'fresh', 'a', 'films'], ['ready', 'fresh&speed=4e8', 'a', 'end'], ['ready-small', 'fresh&speed=4e8', 'b', 'end'],
  ['setup', 'ready', 'a', 'app'], ['setup-small', 'ready', 'b', 'app'], ['setup-scaled', 'ready', 'c', 'app'], ['setup-light', 'ready&theme=light', 'a', 'app'], ['setup-live', 'ready', 'a', 'app live'], ['setup-one', 'ready&used&late', 'a', 'app'], ['projects', 'ready', 'a', 'app skip'], ['projects-small', 'ready', 'b', 'app skip'],
].filter(([n]) => !only.length || only.includes(n));
const server = await createServer({ root, cacheDir: join(out, '.vite'), logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [], exclude: ['svelte'] }, server: { port: 0, strictPort: false, hmr: false, ws: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
let bad = 0;
try {
  for (const [name, state, size, act = ''] of shots) {
    const [width, height, deviceScaleFactor] = S[size], ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor }), page = await ctx.newPage();
    page.on('pageerror', (e) => { bad++; console.log('FAIL', name, e.message); });
    await page.goto(`${server.resolvedUrls.local[0]}dev/first-start.html?state=${state}`, { timeout: 240000 });
    const id = (x) => page.locator(`[data-testid=${x}]`), app = /app/.test(act);
    await id(app ? 'setup' : 'first-start').first().waitFor({ timeout: 60000 });
    if (/live/.test(act)) await id('setup-scripts').getByText('Live action').click();
    if (/skip/.test(act)) await id('setup-done').click();
    if (/download/.test(act)) { await id('first-start-download').click(); if (!/fail/.test(act)) await page.waitForTimeout(3000); }
    if (/stop/.test(act)) await id('first-start-cancel').click();
    if (/stop|fail/.test(act)) await id('models-error').waitFor();
    if (/choose/.test(act)) await id('first-start-choose').click();
    if (/films/.test(act)) await id('first-start-films').click();
    if (/end/.test(act)) { await id('first-start-download').click(); await id('first-start-open').waitFor({ timeout: 60000 }); }
    if (/unpack/.test(act)) await page.waitForTimeout(20000);
    await page.waitForTimeout(700);
    // nothing past the window, nothing cut on the left side
    const over = app ? await page.evaluate(() => { const w = document.querySelector('[data-testid=setup]'), b = w.querySelector('.k-dialog-body'); return { page: 0, wide: 0, tell: b.scrollHeight - b.clientHeight, tellW: b.scrollWidth - b.clientWidth }; }) : await page.evaluate(() => { const t = document.querySelector('.tell'), d = document.documentElement; return { page: d.scrollHeight - innerHeight, wide: d.scrollWidth - innerWidth, tell: t.scrollHeight - t.clientHeight, tellW: t.scrollWidth - t.clientWidth }; });
    if (over.page > 0 || over.wide > 0 || over.tell > 0 || over.tellW > 0) { bad++; console.log('FAIL', name, 'does not fit', JSON.stringify(over)); }
    await page.screenshot({ path: join(out, name + '.png') });
    console.log('shot', name);
    await ctx.close();
  }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
