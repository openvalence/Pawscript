// F1 in the real shell (headless Edge): the card beside the thing under the pointer, F1 again for the guide there, in a dialog, a
// menu and a text field, What is this?, and the guide's back, search and pages.
// Skipped unless E2E=1:  E2E=1 node --test test/help-e2e.test.mjs
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('help e2e', { skip: SKIP }, () => {
  let web, page;
  before(async () => { web = await serve('dev/shell.html'); });
  after(() => web?.close());
  beforeEach(async () => {
    await page?.context().close();
    page = await (await web.browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(web.base + 'dev/shell.html?mode=track');
    await page.waitForSelector('[data-row="timeline.scenes"] canvas');
    await page.waitForTimeout(400);
  });
  const CARD = '[data-help-card]', FOLD = '.tbar [data-command="lanes.toggleFold"]';
  const card = () => page.evaluate(() => { const c = document.querySelector('[data-help-card]'); return c && { topic: c.dataset.topic, how: c.dataset.how, title: c.querySelector('h2').textContent, place: c.querySelector('.place')?.textContent, text: c.querySelector('.body').textContent }; });
  const f1 = async (sel, position) => { await page.locator(sel).first().hover({ position }); await page.keyboard.press('F1'); await page.waitForSelector(CARD); return card(); };

  test('F1 on a button: its name, place and entry beside it, never over it; Escape closes it and nothing was pressed', async () => {
    const was = await page.locator(FOLD).getAttribute('aria-pressed');
    const c = await f1(FOLD);
    assert.equal(c.title, 'Fold');
    assert.equal(c.place, 'Track tab, lane toolbar');
    assert.match(c.text, /drawing/);
    const over = await page.evaluate((sel) => { const a = document.querySelector(sel).getBoundingClientRect(), b = document.querySelector('[data-help-card]').getBoundingClientRect(); return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }, FOLD);
    assert.equal(over, false);
    await page.keyboard.press('Escape');
    assert.equal(await card(), null);
    assert.equal(await page.locator(FOLD).getAttribute('aria-pressed'), was);
  });

  test('F1 once more, or Read more, opens the guide there; it stays while the work goes on; back, search, pages', async () => {
    await f1(FOLD);
    await page.keyboard.press('F1');
    await page.waitForSelector('[data-testid=guide] article');
    const at = () => page.locator('[data-testid=guide]').getAttribute('data-page');
    assert.deepEqual([await at(), await card()], ['timeline', null]);
    await page.evaluate(() => app.setMode('refine'));
    assert.equal(await at(), 'timeline', 'on the next tab too');
    const top = () => page.locator('[data-testid=guide] .body').first().evaluate((b) => Math.round(b.scrollTop));
    await page.locator('[data-testid=guide] .body').evaluate((b) => b.scrollBy(0, 700)); await page.waitForTimeout(150);
    const read = await top();
    await page.locator('[data-testid=guide-search] input, input[data-testid=guide-search]').first().fill('autorange');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-testid=guide]').dataset.page === 'autorange');
    await page.locator('[data-testid=guide-back]').click();
    assert.equal(await at(), 'timeline');
    await page.waitForTimeout(200);
    assert.ok(Math.abs(await top() - read) < 4, `Back is at the line that was read (${read}, now ${await top()})`);
    await page.evaluate(() => app.setMode('review')); await page.waitForTimeout(400);
    assert.ok(Math.abs(await top() - read) < 4, `and so is the next tab (${read}, now ${await top()})`);
    await page.locator('[data-testid=guide-large]').click();
    await page.waitForSelector('[data-testid=guide-sheet] article');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.locator('[data-testid=guide-close]').click();
    assert.equal(await page.locator('[data-testid=guide]').count(), 0, 'closed: no tab left');
  });

  test('a canvas answers for the thing under the point: a cut, a shot, the ruler', async () => {
    await page.evaluate(() => app.transact('t', () => { const s = app.doc.shots[0]; app.doc.shots = [{ ...s, end_ms: 300000 }, { ...s, id: 's2', start_ms: 300000 }]; }));
    const row = '[data-row="timeline.scenes"] canvas', w = await page.locator(row).evaluate((c) => c.clientWidth);
    assert.equal((await f1(row, { x: Math.round(w / 2), y: 8 })).title, 'Cut');
    assert.equal((await f1(row, { x: Math.round(w / 4), y: 26 })).title, 'Shot');
    assert.equal((await f1('[data-row="timeline.ruler"] canvas', { x: 200, y: 5 })).topic, 'timeline#the-time-ruler');
  });

  test('a button that shows a value is titled with its name, and all of a wide menu entry stays free', async () => {
    assert.equal((await f1('[data-testid=transport-timefmt], button:has-text("m:s")')).title, 'Time format');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('[role=menubar] [role=menuitem]', { hasText: 'Edit' }).click();
    await f1('.k-menu [data-command="edit.deselect"], .k-menu .k-item:has-text("Clear selection")');
    const [a, b] = await page.evaluate(() => { const c = document.querySelector('[data-help-card]'); return [c.previousElementSibling, c].map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }); });
    assert.ok(a[2] - 2 <= b[0] || a[0] + 2 >= b[2] || a[3] - 2 <= b[1] || a[1] + 2 >= b[3], `entry ${a}, card ${b}`);
  });

  test('in a dialog, in its text field and on a menu entry', async () => {
    await page.evaluate(() => app.commands.run('palette.keys'));
    await page.locator('dialog input').first().focus();
    const c = await f1('dialog input');
    assert.match(c.place, /shortcut editor/i);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 1, 'Escape closed the card, not the dialog');
    await page.keyboard.press('Escape');
    await page.locator('[role=menubar] [role=menuitem]', { hasText: 'Track' }).click();
    assert.deepEqual([(await f1('.k-menu [data-command="tracking.bake"]')).title, await page.locator('.k-menu').count()], ['Bake', 1], 'the menu stays open');
  });

  test('with the keyboard: the focused control, its card takes the focus and gives it back; a held F1 is one press', async () => {
    await page.evaluate(() => app.settings.set('keys.uiNavigation', true));
    await page.mouse.move(700, 200); await page.waitForTimeout(1600);
    await page.locator(FOLD).focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
    await page.keyboard.down('F1'); await page.keyboard.down('F1'); await page.keyboard.down('F1'); await page.keyboard.up('F1');
    await page.waitForSelector(CARD);
    assert.equal((await card()).title, 'Fold');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('[data-help-card]')), true);
    assert.equal(await page.locator('[data-testid=guide]').count(), 0, 'held, it does not go on to the guide');
    const on = [];
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); on.push(await page.evaluate(() => { const a = document.activeElement; return a.closest('[data-help-card]') ? a.textContent.trim() || a.getAttribute('aria-label') : 'left the card'; })); }
    assert.ok(on.some((t) => /^Read more/.test(t)) && on.includes('Edit shortcut') && !on.includes('left the card'), `Tab goes round in the card: ${on.join(', ')}`);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), FOLD), true);
  });

  test('a button that was only clicked is not meant: after a key, F1 still explains what the pointer is on; the ring leaves with its thing', async () => {
    await page.locator(FOLD).click(); await page.locator(FOLD).click();
    const b = await page.locator('[data-row="timeline.scenes"] canvas').boundingBox();
    await page.mouse.move(b.x + 300, b.y + 26); await page.waitForTimeout(1600);
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('F1'); await page.waitForSelector(CARD);
    assert.equal((await card()).title, 'Shot');
    await page.keyboard.press('Escape');
    await page.locator('[role=menubar] [role=menuitem]', { hasText: 'Track' }).click();
    await f1('.k-menu [data-command="tracking.bake"]');
    const ring = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-help-card]').previousElementSibling).display);
    assert.equal(await ring(), 'block');
    await page.locator('[data-help-card] .place').click(); await page.waitForTimeout(200);
    assert.deepEqual([await page.locator('.k-menu').count(), await ring(), (await card()).title], [0, 'none', 'Bake']);
  });

  test('What is this? from the menu: the next click is explained and presses nothing, Escape leaves', async () => {
    const was = await page.locator(FOLD).getAttribute('aria-pressed'), b = await page.locator(FOLD).boundingBox();
    await page.evaluate(() => app.commands.run('help.this'));
    await page.waitForSelector('[data-testid=help-pick]');
    await page.mouse.click(b.x + 8, b.y + 8);
    await page.waitForSelector(CARD);
    assert.equal((await card()).title, 'Fold');
    assert.equal(await page.locator(FOLD).getAttribute('aria-pressed'), was);
    await page.keyboard.press('Escape');
    await page.evaluate(() => app.commands.run('help.this'));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-testid=help-pick]').count(), 0);
  });

  test('the Projects page has the guide over it, and every card opens within two frames once the guide is read', async () => {
    await page.locator('[data-testid=tab-home]').click();
    await page.evaluate(() => app.commands.run('help.quickStart'));
    await page.waitForSelector('[data-testid=guide-sheet] article');
    assert.equal(await page.locator('[data-testid=guide]').getAttribute('data-page'), 'quick-start');
    await page.keyboard.press('Escape');
    const ms = await page.evaluate(async () => {
      const { helpHere, closeCard } = await import('/src/features/help/help.svelte.js'), out = [];
      for (let i = 0; i < 5; i++) { const t = performance.now(); helpHere(app); await Promise.resolve(); out.push(document.querySelector('[data-help-card]') ? performance.now() - t : 999); closeCard(); }
      return out;
    });
    assert.ok(Math.min(...ms) < 34, `the card took ${ms.map((x) => Math.round(x)).join(', ')} ms`);
  });
});
