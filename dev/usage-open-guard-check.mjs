// dev/usage-open-guard-check.mjs -- paw usage-log-and-open-guard in dev/shell.html?storage (mock backend) on its own vite, headless Edge:
//  1. a real click on the chips bar's gear logs ui:ctl with the surface in `on`; the line's `s` stays the session id;
//  2. a start-up reopen's "opening" mark goes on a reload (pagehide), and stays when the renderer crashes.
//   node dev/usage-open-guard-check.mjs <out dir>   (screenshot <out>/usage-open-guard.png)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [out] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/usage-open-guard-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const [{ createServer }, { chromium }, { tmpdir }] = await Promise.all([import('vite'), import('playwright'), import('node:os')]);
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-usageguard-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true }), ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const URL_ = vite.resolvedUrls.local[0] + 'dev/shell.html?mode=track&storage';
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
const P = 'C:/clips/check.pawproj';
const load = async (page) => { await page.goto(URL_); await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 }); };
const mark = (page) => page.evaluate(async (p) => { const g = await import('/src/app/open-guard.js'); await g.openGuarded(localStorage, p, async () => true, { stableMs: 600000 }); return g.wasOpening(localStorage, p); }, P);
const opening = (page) => page.evaluate(async (p) => (await import('/src/app/open-guard.js')).wasOpening(localStorage, p), P);
try {
  let page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
  await load(page);
  const gear = page.locator('[data-btn="track-menu"]').first();
  await gear.waitFor({ timeout: 30000 });
  const b = await gear.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'usage-open-guard.png') });
  const r = await page.evaluate(() => { const l = app.usage.lines.map((x) => JSON.parse(x)).filter((x) => x.k === 'ui:ctl').at(-1); return l && { s: l.s, on: l.on, c: l.c, sid: app.usage.sid }; });
  ok(r && r.s === r.sid && r.on === 'chips', `a real click on the gear: ui:ctl ${JSON.stringify(r)}`);
  ok(await mark(page), 'a start-up reopen holds its mark');
  await page.reload(); await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  ok(!(await opening(page)), 'a reload (pagehide) clears it: the next start reopens it');
  ok(await mark(page), 'marked again');
  let crashed = false;
  page.on('crash', () => { crashed = true; });
  const cdp = await ctx.newCDPSession(page);
  const sent = await Promise.race([cdp.send('Page.crash').then(() => 'returned', (e) => 'error: ' + String(e.message).slice(0, 120)), new Promise((r) => setTimeout(() => r('pending'), 3000))]);   // the renderer dies: no pagehide
  const alive = await Promise.race([page.evaluate(() => 1).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 3000))]);
  ok(crashed || !alive, `the renderer crashed (crash event ${crashed}, Page.crash ${sent}, page answers ${alive})`);
  page = await ctx.newPage();
  await load(page);
  ok(await opening(page), 'a renderer crash leaves it: the crash guard holds');
} catch (e) { fails++; console.log('FAIL', e?.stack || e); }
await browser.close(); await vite.close();
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
