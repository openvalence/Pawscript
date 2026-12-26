// dev/finder-view-check.mjs -- "Show what Suggest sees" in YOUR test instance (node dev/test-app.mjs start ...; the fake tracker's traced
// suggest_groups) on a clip, with real keys and clicks: off by default; Alt+Shift+S paints the heat and lists the parts; the layout stays; a
// click on a part shows it alone; a dropped spot says why; the project is untouched; after a reload the view is on but reads nothing until asked.
//   node dev/finder-view-check.mjs <clip.mp4> <out dir>      (screenshots: <out>/finder-*.png)
import { mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/finder-view-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const STAGE = '[data-testid="video-stage"]', PANEL = '[data-testid="finder-panel"]', LINE = '[data-testid="finder-line"]';
const stage = () => page.locator(STAGE).boundingBox(), shot = (n) => page.screenshot({ path: `${out}/finder-${n}.png` });
const lineIs = (re) => page.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.textContent || ''), [LINE, re.source], { timeout: 15000 });
async function load() {
  await page.waitForFunction(() => window.app && window.__pawDev, null, { timeout: 120000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev(() => { app.player.pause(); app.commands.run('mode.track'); });
  await wait(600);
}

try {
  await load();
  await ev(() => { app.settings.set('finder.show', false); app.settings.set('finder.part', ''); app.transact('shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.durationMs }]; }); });
  await ev(() => app.player.seek(2000));
  await wait(800);
  ok(await page.locator(PANEL).count() === 0, 'off: no panel');
  const box = await stage(), doc = await ev(() => JSON.stringify([app.doc.shots, app._history.list().length]));
  await shot('off');

  await page.keyboard.press('Alt+Shift+S');
  await lineIs(/offered/);
  await wait(400);
  await shot('all');
  console.log('line:', await page.locator(LINE).textContent());
  console.log((await page.locator(PANEL).innerText()).replace(/\n+/g, ' | '));
  ok(JSON.stringify(await stage()) === JSON.stringify(box), 'the stage did not move');
  ok(/Reads more like the torso/.test(await page.locator(PANEL).innerText()), 'a dropped spot says why');
  const p = await page.locator(PANEL).boundingBox();
  ok(p.x >= box.x && p.x + p.width <= box.x + box.width + 1 && p.y + p.height <= box.y + box.height + 1, 'the panel lies inside the stage');

  await page.locator(`${PANEL} [data-part="hand"]`).click();
  await wait(300);
  ok(await ev(() => app.settings.get('finder.part')) === 'hand', 'a click on a part shows it alone');
  await shot('one');
  await page.locator(`${PANEL} [data-part="hand"]`).click();
  ok(await ev(() => app.settings.get('finder.part')) === '', 'a second click shows all');
  await page.locator(`${PANEL} [data-state="out"]`).first().hover();
  await wait(200);
  await shot('hover');

  await page.locator('[data-testid="finder-fold"]').click();
  await wait(200);
  ok((await page.locator(PANEL).boundingBox()).height < 70 && await page.locator(`${PANEL} [data-part]`).count() === 0, 'the arrow folds the list');
  await shot('folded');
  await page.locator('[data-testid="finder-fold"]').click();

  await ev(() => app.player.seek(3000));
  await wait(60);
  ok(await page.locator(`${PANEL} [data-part]`).count() > 0, 'moving on keeps the last rows until the next answer');
  await lineIs(/offered/);
  ok(await ev(() => JSON.stringify([app.doc.shots, app._history.list().length])) === doc, 'nothing in the project changed, no undo step');

  await wait(1500);   // the settings file is written a moment later
  await page.reload();
  await load();
  await wait(1500);
  ok(/Not read yet/.test(await page.locator(LINE).textContent()), 'after a reload: on, and nothing read');
  await page.locator('[data-testid="finder-read"]').click();
  await lineIs(/offered/);
  ok(true, 'the button reads the frame');
  await page.keyboard.press('Alt+Shift+S');
  await wait(300);
  ok(await page.locator(PANEL).count() === 0, 'the key turns it off');
} catch (e) { fails++; console.log('FAIL', e?.stack || e); await shot('error').catch(() => {}); }
finally { await browser.close().catch(() => {}); }
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
