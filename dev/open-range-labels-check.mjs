// dev/open-range-labels-check.mjs -- the add menu's open range and the small labels, in dev/shell.html (mock backend) on its own vite,
// headless Edge (the pattern of knot-under-cut-check.mjs --shell). Asserted on the store and on what is painted:
//  1. Throbbing open at 7 s, Winking at 8 s cuts it to 7-8 s; an Orgasm at 22 s leaves Winking at 8-12 s (it was stretched to 8-22 s);
//  2. Shift+A, typing "blowjob" lists Fellatio;
//  3. a shot selected, I: the pill no longer names an old shot;
//  4. the Track tab's runs footer has no "Everything plays live."; a toast with one long action puts it on its own row.
//   node dev/open-range-labels-check.mjs <out dir>       (screenshots in <out>)
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [out] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/open-range-labels-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-openrange-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });

try {
  await page.goto(vite.resolvedUrls.local[0] + 'dev/shell.html?mode=refine');
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  await wait(1000);

  // 1. the open range
  const spans = await ev(() => {
    app.doc.marks = []; app.doc.fx = [];
    const pick = (p, t) => app.commands.run('timeline.add.pick', { pick: p, t });
    const span = (tag) => { const m = app.doc.marks.find((x) => x.tag === tag); return m && [m.t0, m.t1]; };
    pick({ type: 'mod', tag: 'throbbing' }, 7000);
    pick({ type: 'mod', tag: 'winking' }, 8000);
    const mid = { throbbing: span('throbbing'), winking: span('winking') };
    pick({ type: 'mod', tag: 'orgasm' }, 22000);
    app.setView({ start: 0, span: 30000 });
    return { mid, winking: span('winking'), orgasm: span('orgasm') };
  });
  ok(JSON.stringify(spans.mid) === '{"throbbing":[7000,8000],"winking":[8000,12000]}', `Winking inside Throbbing cuts it: ${JSON.stringify(spans.mid)}`);
  ok(JSON.stringify([spans.winking, spans.orgasm]) === '[[8000,12000],[22000,26000]]', `the Orgasm leaves Winking as it was: ${JSON.stringify(spans)}`);
  await wait(500);
  await page.screenshot({ path: `${out}/open-range.png` });

  // 2. the add menu's search
  await ev(() => app.player.seek(3000));
  await page.mouse.move(800, 300); await page.keyboard.press('Shift+A');
  await page.waitForSelector('.k-menu', { timeout: 5000 });
  await page.keyboard.type('blowjob'); await wait(400);
  const labels = await ev(() => [...document.querySelectorAll('.k-menu .k-item-label')].map((e) => e.textContent.trim()));
  ok(labels.includes('Fellatio'), `"blowjob" lists: ${labels.slice(0, 6).join(', ') || 'nothing'}`);
  await page.screenshot({ path: `${out}/add-menu-blowjob.png` });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(300);

  // 3. I with a shot selected: the pill no longer names an old shot
  await ev(async () => {
    const { setSel } = await import('/src/features/timeline/state.svelte.js');
    app.doc.range = null; setSel({ active: 0, shots: [0] });
  });
  await wait(300);
  const pill = () => ev(() => document.querySelector('[data-testid="selection-pill"]')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
  const before = await pill();
  await ev(() => app.player.seek(6000)); await wait(200);
  await ev(() => app.commands.run('range.in')); await wait(400);
  const after = await pill(), r = await ev(() => app.doc.range);
  ok(/Shot 1/.test(before), `before I the pill shows the shot: "${before}"`);
  ok(!/Shot/.test(after) && r?.t0 === 6000, `after I: "${after}", range ${JSON.stringify(r)}`);
  await page.screenshot({ path: `${out}/range-in-pill.png` });

  // 4. the runs footer and a toast with one long action
  await ev(() => app.setMode('track')); await wait(800);
  const foot = await ev(() => document.querySelector('footer.foot')?.innerText.replace(/\s+/g, ' ').trim() ?? null);
  ok(foot != null && !/plays live/i.test(foot) && /Bake/.test(foot) && /Export/.test(foot), `the runs footer: "${foot}"`);
  await ev(() => app.toast('Published sample.funscript beside the video', 'ok', { timeout: 60000, action: { label: 'Show in folder', run() {} } }));
  await wait(500);
  const t = await ev(() => { const el = [...document.querySelectorAll('.k-toast')].find((e) => /Published/.test(e.innerText)); return el && { more: el.classList.contains('kit-toast-host-more'), h: el.getBoundingClientRect().height }; });
  ok(t?.more, `a long single action goes on its own row: ${JSON.stringify(t)}`);
  await page.screenshot({ path: `${out}/toast-long-action.png` });
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
await vite.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
