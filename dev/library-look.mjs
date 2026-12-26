// dev/library-look.mjs -- paw-sazt9: pictures and timings of the Projects page over a made-up library (dev/library-fill.mjs) in
// YOUR test instance (CDP_* set).
//   node dev/library-look.mjs <seed.json as the app reads it> <screenshot dir> [--shots] [--time] [--view shelf]
// --shots: 1280, 1920 and 2560 wide, dark and light, 100 % and 150 %, nothing selected and one selected.
// --time: ms from a click on the folder to its first cards and to all of them settled, frames while it scrolls to the end, ms from
//         a typed letter to the filtered cards, ms from a click on a card to its preview's first frame. Medians of 3.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [seed, out] = process.argv.slice(2), has = (k) => process.argv.includes('--' + k), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (!seed || !out) { console.error('usage: node dev/library-look.mjs <seed.json> <screenshot dir> [--shots] [--time]'); process.exit(2); }
mkdirSync(out, { recursive: true });
const view = arg('view', 'shelf');
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
page.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) console.log('[console.error]', m.text().slice(0, 300)); });
const cdp = await page.context().newCDPSession(page);
const size = async (w, h, scale = 1) => { await cdp.send('Emulation.setDeviceMetricsOverride', { width: Math.round(w / scale), height: Math.round(h / scale), deviceScaleFactor: scale, mobile: false }); await wait(700); };
const med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const CARD = '[data-testid="project-card"], [data-testid="library-list"] [data-index]';
try {
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 120000 });
  await ev(() => app.tabs.closeAll({ quit: false }));
  await ev(async (p) => { const s = JSON.parse(await app.backend.readText(p)); app.settings.set('recent', s.recent); app.settings.set('library', s.library); app.settings.set('projects.sort', 'title'); }, seed);
  const pick = (id) => page.locator(`[data-folder="${id}"]`).first().click();
  const settled = async () => { let last = '', same = 0; for (let i = 0; i < 400 && same < 5; i++) { const now = await ev(() => document.querySelector('.home')?.innerText.length + '|' + document.querySelectorAll('.home img').length); same = now === last ? same + 1 : 0; last = now; await wait(150); } };
  if (has('shots')) {
    for (const theme of ['dark', 'light']) for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) for (const scale of [1, 1.5]) {
      await size(w, h, scale);
      await ev((id) => app.commands.run('view.theme.' + id), theme);
      await pick('recent'); await pick(view); await settled();
      const n = `${w}-${scale * 100}-${theme}`;
      await page.screenshot({ path: join(out, n + '.png') });
      await page.locator(CARD).nth(2).click();
      await wait(1500);
      await page.screenshot({ path: join(out, n + '-selected.png') });
      console.log(n, await ev((sel) => { const r = document.querySelector('.content')?.getBoundingClientRect(); return `cards painted in view: ${[...document.querySelectorAll(sel)].filter((e) => { const b = e.getBoundingClientRect(); return r && b.bottom <= r.bottom + 2 && b.top >= r.top - 2 && b.height > 0; }).length}`; }, CARD));
    }
    await ev(() => app.commands.run('view.theme.dark'));
  }
  if (has('time')) {
    await size(1920, 1080);
    const t = { first: [], all: [], type: [], preview: [], picture: [], worst: [], slow: [] };
    for (let r = 0; r < 3; r++) {
      await pick('recent'); await wait(600);
      const a = await ev(async ([id, sel]) => { const t0 = performance.now(); document.querySelector(`[data-folder="${id}"]`).click(); while (!document.querySelector(sel) || document.querySelector('[data-testid="view-name"]')?.innerText === 'Recent') await new Promise(requestAnimationFrame); return performance.now() - t0; }, [view, CARD]);
      t.first.push(a);
      const t0 = Date.now(); await settled(); t.all.push(a + Date.now() - t0 - 750);
      const f = await ev(async () => { const el = [...document.querySelectorAll('.content, .content .k-scroll-viewport')].filter((e) => e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY !== 'visible').at(-1); if (!el) return [0]; el.scrollTop = 0; const d = []; let last = performance.now(); for (let i = 0; i < 180; i++) { el.scrollTop += 240; await new Promise(requestAnimationFrame); const n = performance.now(); d.push(n - last); last = n; } el.scrollTop = 0; return d; });
      t.worst.push(Math.max(...f)); t.slow.push(f.filter((x) => x > 25).length);
      await wait(500);
      const q = page.locator('.home .filter input, .home input.filter').first();
      await q.click();
      t.type.push(await ev(async (sel) => { const i = document.activeElement, n0 = document.querySelector('.home').innerText; const t0 = performance.now(); i.value = 'harbor'; i.dispatchEvent(new Event('input', { bubbles: true })); while (document.querySelector('.home').innerText === n0 && performance.now() - t0 < 5000) await new Promise(requestAnimationFrame); return performance.now() - t0; }, CARD));
      await q.fill(''); await wait(500);
      // from the click itself: a picture of that card in the panel (its still), then the video's own first frame
      const [pic, vid] = await ev(async ([sel, i]) => {
        const c = document.querySelectorAll(sel)[i], t0 = performance.now(); let pic = null;
        c.querySelector('.card-open, .thumb').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        while (performance.now() - t0 < 8000) { await new Promise(requestAnimationFrame); const v = document.querySelector('[data-testid="panel-video"]'); if (pic == null && document.querySelector('.panel .preview :is(img, video[poster])')) pic = performance.now() - t0; if (v?.readyState >= 2) break; }
        return [pic ?? 8000, performance.now() - t0];
      }, [CARD, r + 1]);
      t.preview.push(vid); t.picture.push(pic);
      await page.keyboard.press('Escape');
    }
    console.log(JSON.stringify({ firstCards: Math.round(med(t.first)), settled: Math.round(med(t.all)), typeToFiltered: Math.round(med(t.type)), clickToPicture: Math.round(med(t.picture)), clickToPreview: Math.round(med(t.preview)), worstFrameScrolling: Math.round(med(t.worst)), framesOver25ms: med(t.slow), nodes: await ev(() => document.querySelectorAll('.home *').length), heapMB: await ev(() => Math.round(performance.memory.usedJSHeapSize / 1e6)) }));
  }
} finally {
  await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  await browser.close();
}
