// Review panels in a real browser (Playwright + Edge) against dev/review.html on the mock app.
// Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/review-e2e.test.mjs
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('review e2e', { skip: SKIP }, () => {
  let web, page;

  before(async () => {
    web = await serve('dev/review.html');
  });
  after(() => web?.close());

  beforeEach(async () => {
    await page?.context().close();
    page = await (await web.browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`${web.base}dev/review.html`);
    await page.waitForFunction(() => window.H && document.querySelector('[data-panel="review.stats"] .rv-kv'));
    await page.waitForTimeout(400);
  });

  /** aria-busy flips of the Statistics body during `ms` (each recompute flips it twice). */
  const busyFlips = (ms) => page.evaluate((ms) => new Promise((res) => {
    const el = document.querySelector('[data-panel="review.stats"] .rv-body'); let n = 0;
    const mo = new MutationObserver(() => n++); mo.observe(el, { attributes: true, attributeFilter: ['aria-busy'] });
    setTimeout(() => { mo.disconnect(); res(n); }, ms);
  }), ms);

  test('Statistics is idle while nothing changes, and recomputes once after an edit', async () => {
    assert.equal(await busyFlips(1500), 0, 'no recompute loop while idle');
    const flips = busyFlips(1500);
    await page.evaluate(() => { const { app } = window.H; app.edit('test', 'stroke', [...app.doc.axes.stroke, { at: 110000, pos: 40 }]); });
    assert.equal(await flips, 2);
    const actions = await page.evaluate(() => [...document.querySelectorAll('[data-panel="review.stats"] .rv-kv span')].find((s) => s.textContent === 'Points that play').nextElementSibling.textContent);
    assert.equal(actions, String(await page.evaluate(() => window.H.app.script.length)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
  });

  // the profile editor and its stroke window slider live in the Device panel (features/playback); Review keeps the Heatmap panel
  test('Nucleus Capstan: the stroke window drives max speed; the Heatmap panel has no profile slider', async () => {
    const dev = page.locator('[data-panel="review.device"]');
    await page.evaluate(() => window.H.rv.setProfile('nucleus-capstan'));
    assert.equal(await dev.getByRole('slider').count(), 0);
    await page.evaluate(() => window.H.rv.setStrokeMm(300));
    assert.deepEqual(await page.evaluate(() => [window.H.rv.profile.maxSpeed, window.H.rv.strokeMm, window.H.app.settings.get('review.strokeMm')]), [400, 300, { 'nucleus-capstan': 300 }]);
    await page.evaluate(() => window.H.rv.setStrokeMm(100));
    assert.equal(await page.evaluate(() => window.H.rv.profile.maxSpeed), 1200);
  });
});
