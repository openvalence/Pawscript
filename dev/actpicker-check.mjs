// dev/actpicker-check.mjs -- paw-vwmo: the act picker's floating card, headless Edge on dev/shell.html (its own vite, random port),
// a GENERATED clip (dev/assets/cfr2997.mp4). Four shots, no action marked. Shift+K at the start of shot 2 (Task 4.6: the add boxes
// went with the act header strip) makes an action there and opens the card; Bottom -> anus -> penis by mouse makes it "anal
// penetration" with the Top filled in as the giver (one base mark on the Actions row, its path stored). Scrubbing on the ruler keeps
// the card; Escape closes it; a click on the action only selects it, a double-click opens the card again; typing "rim" + Enter makes
// it rimming. A Solo scene: who is the Actor or the Toy; the Characters section offers Duo / Solo.
//   node dev/actpicker-check.mjs [out-dir]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [out = ''] = process.argv.slice(2);
if (out) mkdirSync(out, { recursive: true });
const root = fileURLToPath(new URL('..', import.meta.url));
const { createServer } = await import('vite');
// hmr / ws off: the page logs a failed websocket, and Vite 8's client a failed send of that error (not counted below)
const server = await createServer({ root, logLevel: 'error', cacheDir: process.env.VITE_CACHE_DIR || undefined, server: { port: 20000 + Math.floor(Math.random() * 20000), strictPort: true, hmr: false, ws: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource|WebSocket|\[vite\]|Failed to send error to Vite server/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 300)); } });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const card = () => ev(() => { const c = document.querySelector('[data-testid="act-card"]'); return c && c.matches(':popover-open') ? { name: c.querySelector('[data-testid="act-name"]')?.textContent.trim() ?? '', rect: c.getBoundingClientRect().toJSON() } : null; });
const acts = () => ev(() => window.app.doc.marks.filter((m) => m.kind === 'base').map((m) => ({ t0: m.t0, t1: m.t1, tag: m.tag, path: m.path })));
/** Shift+K on the frame at t: a new action there, its card open. */
const startAt = async (t) => { await ev((x) => window.app.player.seek(x, { exact: true }), t); await page.mouse.click(2, 2); await wait(200); await page.keyboard.press('Shift+K'); await wait(400); };
const chip = async (step, v) => { const b = await page.$(`[data-testid="act-card"] [data-step="${step}"][data-v="${v}"]`); if (!ok(!!b, `the ${step} chip ${v} is on the card`)) return; await b.click(); await wait(250); };
const shoot = async (name) => { if (out) await page.screenshot({ path: `${out}/actpicker-${name}.png` }); };
try {
  await page.goto(server.resolvedUrls.local[0] + 'dev/shell.html?mode=scenes&video=/dev/assets/cfr2997.mp4');
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  await ev(() => {
    window.app.setMode?.('scenes');
    window.__pawDev.setScenes([0, 1, 2, 3].map((i) => ({ start_ms: i * 6000, end_ms: (i + 1) * 6000 })));
    window.app.doc.marks = [];
    window.app.doc.roster = null;
  });
  await wait(600);
  await ev(() => window.app.setView({ start: 0, span: 24000 }));
  await page.mouse.move(2, 2);
  await wait(600);
  const geo = await ev(() => { const c = document.querySelector('[data-tl-lane="actions"] canvas').getBoundingClientRect(), v = window.app.view; return { left: c.left, top: c.top, w: c.width, h: c.height, v }; });
  const X = (t) => geo.left + ((t - geo.v.start) / geo.v.span) * geo.w, yRow = geo.top + geo.h / 2;
  // Shift+K at the start of shot 2 (6-12 s): an action there, the card on it
  await startAt(6000);
  let c = await card();
  ok(!!c, 'Shift+K opens the act card');
  ok(c && Math.abs(c.rect.left - X(6000)) < 40, `the card opens at the action (left ${c && Math.round(c.rect.left)} vs ${Math.round(X(6000))})`);
  await shoot('1-open');
  await chip('rw', 'c1');
  await chip('rp', 'anus');
  await shoot('2-where');
  await chip('gp', 'penis');
  await wait(300);
  let a = await acts();
  ok(a.length === 1 && Math.abs(a[0].t0 - 6000) < 34, `one action at the start of shot 2 (${JSON.stringify(a.map((r) => [r.t0, r.t1]))})`);
  ok(a[0]?.path?.rw === 'c1' && a[0]?.path?.rp === 'anus' && a[0]?.path?.gp === 'penis', 'its path: Bottom anus <- penis');
  ok(a[0]?.path?.gw === 'c2', `the Top is filled in as the giver (${a[0]?.path?.gw})`);
  ok(a[0]?.tag && a[0].tag !== 'act', `its tag is the act the path names (${a[0]?.tag})`);
  c = await card();
  ok(c && /^anal penetration/.test(c.name), `the card names the act (${c?.name})`);
  ok(c && /Top → Bottom/.test(c.name), 'and who gives to whom');
  await shoot('3-done');
  // scrubbing on the ruler keeps the card
  const ruler = await ev(() => { const r = document.querySelector('[data-tl-lane="ruler"]')?.getBoundingClientRect(); return r ? { x: r.left + r.width * 0.6, y: r.top + r.height / 2 } : null; });
  if (ok(!!ruler, 'the ruler is on screen')) {
    await page.mouse.move(ruler.x, ruler.y); await page.mouse.down(); await page.mouse.move(ruler.x + 80, ruler.y, { steps: 6 }); await page.mouse.up(); await wait(300);
    ok(!!(await card()), 'scrubbing on the ruler keeps the card open');
  }
  await page.keyboard.press('Escape'); await wait(300);
  ok(!(await card()), 'Escape closes it');
  // a click selects the action without the card; a double-click opens it, typing completes a named act
  await page.mouse.click(X(8000), yRow); await wait(400);
  ok(!(await card()), 'a click on the action only selects it (no card)');
  await page.mouse.dblclick(X(8000), yRow); await wait(400);
  c = await card();
  ok(c && /anal penetration/.test(c.name), 'a double-click on the action opens its card');
  await page.keyboard.type('rim'); await wait(200); await page.keyboard.press('Enter'); await wait(300);
  a = await acts();
  ok(a[0]?.tag === 'AN17' || a[0]?.path?.act === 'AN17', `typing "rim" + Enter: rimming (${a[0]?.tag}, ${a[0]?.path?.act})`);
  await shoot('4-typed');
  await page.mouse.click(geo.left + geo.w - 20, geo.top + geo.h + 200); await wait(300);
  ok(!(await card()), 'a click outside closes it');
  // a Solo scene: the card's who is the Actor or the Toy; the Characters section shows the Duo / Solo choice
  await ev(() => { window.app.doc.marks = []; window.app.doc.roster = { v: 1, solo: true }; });
  await wait(500);
  await startAt(15000);
  const who = await ev(() => [...document.querySelectorAll('[data-testid="act-card"] [data-step="rw"]')].map((b) => `${b.dataset.v}:${b.textContent.trim()}`));
  ok(JSON.stringify(who) === '["c1:Actor","y1:Toy 1"]', `Solo: who is the Actor or the Toy (${who.join(', ')})`);
  await chip('rw', 'y1'); await chip('rp', 'sleeve'); await chip('gp', 'penis');
  a = await acts();
  ok(a[0]?.path?.gw === 'c1' && a[0]?.path?.rw === 'y1', `Solo: the Actor into the Toy's sleeve (${a[0]?.path?.gw} -> ${a[0]?.path?.rw}, ${a[0]?.tag})`);
  await shoot('5-solo');
  await page.keyboard.press('Escape'); await wait(200);
  const cast = await ev(() => document.querySelector('[data-testid="card-cast"]')?.textContent ?? null);
  ok(cast != null, `the Characters section offers Duo / Solo (${cast?.trim()})`);
} finally {
  await browser.close();
  await server.close();
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
