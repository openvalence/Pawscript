// Kit interaction checks in a real browser (Playwright + Edge) against the gallery's E2E fixtures
// (src/ui/kit/_gallery/E2E.svelte, dev/kit.html#e2e/full).
// Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/kit-e2e.test.mjs
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('kit e2e', { skip: SKIP }, () => {
  let web, page;

  before(async () => {
    web = await serve('dev/kit.html');
  });
  after(() => web?.close());

  beforeEach(async () => {
    await page?.context().close();
    const ctx = await web.browser.newContext({ viewport: { width: 1280, height: 900 } });
    page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`${web.base}dev/kit.html?motion=reduce#e2e/full`);
    await page.waitForSelector('[data-testid=log]');
    await page.waitForFunction(() => !document.querySelector('.e2e .k-hint')); // every fixture landed
  });

  const id = (t) => `[data-testid="${t}"]`;
  const text = (t) => page.locator(id(t)).textContent();
  const log = () => text('log');
  /** Label of the keyboard-active item: the focused element, or its aria-activedescendant. */
  const active = () => page.evaluate(() => {
    const a = document.activeElement;
    const d = a?.getAttribute('aria-activedescendant');
    const el = d ? document.getElementById(d) : a;
    return (el?.querySelector('.k-item-label')?.textContent ?? el?.textContent ?? '').trim();
  });
  const visibleMenus = () => page.locator('[role=menu]:visible').count();

  test('Menu: arrows, submenu in/out, Enter selects, Esc returns focus', async () => {
    await page.click(id('menu-btn'));
    await page.waitForSelector('[role=menu]:visible');
    await page.keyboard.press('ArrowDown');
    if ((await active()) !== 'Open…') await page.keyboard.press('ArrowDown'); // menus may open with nothing active
    assert.equal(await active(), 'Open…');
    await page.keyboard.press('ArrowDown');
    assert.equal(await active(), 'Recent');
    await page.keyboard.press('ArrowRight');
    assert.equal(await visibleMenus(), 2, 'submenu opens');
    assert.equal(await active(), 'alpha.funscript');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await visibleMenus(), 1, 'submenu closes');
    assert.equal(await active(), 'Recent');
    await page.keyboard.press('ArrowDown'); // skips the separator and the disabled item
    assert.equal(await active(), 'Save');
    await page.keyboard.press('Escape');
    assert.equal(await visibleMenus(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), 'menu-btn');
    await page.click(id('menu-btn'));
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.match(await log(), /menu:save/);
    assert.equal(await visibleMenus(), 0);
  });

  test('MenuBar: arrows between menus, open with ArrowDown, Esc returns focus', async () => {
    await page.focus(id('before-menubar'));
    await page.keyboard.press('Tab');
    assert.equal(await active(), 'File');
    await page.keyboard.press('ArrowRight');
    assert.equal(await active(), 'Edit');
    await page.keyboard.press('ArrowDown');
    await page.waitForSelector('[role=menu]:visible');
    assert.equal(await active(), 'Undo');
    await page.keyboard.press('ArrowRight'); // to the next menu, open
    assert.equal(await visibleMenus(), 1);
    assert.equal(await active(), 'Heatmap');
    await page.keyboard.press('Escape');
    assert.equal(await visibleMenus(), 0);
    assert.equal(await active(), 'View');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.match(await log(), /bar:open/);
  });

  test('Tabs: arrows move with automatic activation, disabled skipped', async () => {
    await page.click(`${id('tabs-block')} [role=tab]:has-text("Alpha")`);
    await page.keyboard.press('ArrowRight');
    assert.equal(await text('tab-value'), 'b');
    assert.match(await text('tab-panel'), /panel b/);
    await page.keyboard.press('ArrowRight');
    assert.equal(await text('tab-value'), 'c', 'disabled tab skipped');
    await page.keyboard.press('Home');
    assert.equal(await text('tab-value'), 'a');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await text('tab-value'), 'c', 'wraps');
  });

  test('Tabs: overflow menu lists every tab and selecting one activates it', async () => {
    assert.equal(await page.locator(`${id('tabs-block')} [aria-label="More tabs"]`).count(), 0, 'no button when the tabs fit');
    const more = page.locator(`${id('tabs-ov')} button[aria-label="More tabs"]`);
    await more.click();
    await page.waitForSelector('[role=menu]:visible');
    const items = page.locator('[role=menu]:visible [role=menuitemradio]');
    assert.deepEqual((await items.allTextContents()).map((s) => s.trim()), ['Alpha', 'Beta (3)', 'Off', 'Gamma', 'Delta', 'Omega']);
    assert.equal(await items.nth(0).getAttribute('aria-checked'), 'true', 'the active tab is checked');
    assert.equal(await items.nth(2).getAttribute('aria-disabled'), 'true', 'disabled tab disabled');
    assert.equal(await more.getAttribute('aria-expanded'), 'true');
    await page.waitForTimeout(700); // past the tooltip delay, pointer still on the button
    assert.equal(await page.evaluate(() => !!document.querySelector('.k-tip:popover-open')), false, 'no tip while the menu is open');
    await items.nth(5).click();
    assert.equal(await visibleMenus(), 0);
    assert.equal(await text('tab-ov-value'), 'omega');
    assert.match(await log(), /tabs-ov:omega/);
    const focused = await page.evaluate(() => {
      const a = document.activeElement, l = a.closest('[role=tablist]').getBoundingClientRect(), r = a.getBoundingClientRect();
      return { role: a.getAttribute('role'), sel: a.getAttribute('aria-selected'), text: a.textContent.trim(), inView: r.left >= l.left - 1 && r.right <= l.right + 1 };
    });
    assert.deepEqual(focused, { role: 'tab', sel: 'true', text: 'Omega', inView: true }, 'focus on the chosen tab, scrolled into view');
    // keyboard: the button is the next tab stop after the tablist; Esc returns focus to it
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'More tabs');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[role=menu]:visible');
    await page.keyboard.press('Escape');
    assert.equal(await visibleMenus(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'More tabs');
  });

  test('Tabs: no tab is ever cut at an edge; the wheel moves by whole tabs; the order never changes', async () => {
    const strip = () => page.evaluate(() => { const l = document.querySelector('[data-testid=tabs-ov] [role=tablist]'), b = l.getBoundingClientRect();
      const t = [...l.children].map((c) => ({ n: c.textContent.trim(), r: c.getBoundingClientRect(), on: getComputedStyle(c).visibility === 'visible' })), s = t.filter((x) => x.on);
      return { shown: s.map((x) => x.n), cut: s.filter((x) => x.r.left < b.left - 1 || x.r.right > b.right + 1).map((x) => x.n), all: t.map((x) => x.n), gap: Math.round(s[0].r.left - b.left) }; });
    const all = ['Alpha', 'Beta3', 'Off', 'Gamma', 'Delta', 'Omega'];
    const names = async (want) => { const s = await strip(); assert.deepEqual(s.cut, [], 'nothing cut'); assert.equal(s.gap, 0, 'starts at the edge'); assert.deepEqual(s.all.map((n) => n.replace(/\s+/g, '')), all, 'order kept');
      assert.ok(s.shown.includes(want), `${want} is in ${s.shown}`); return s.shown; };
    const first = await names('Alpha');
    await page.click(`${id('tabs-ov')} [role=tab]:has-text("Alpha")`);
    for (const want of ['Beta 3', 'Gamma', 'Delta', 'Omega']) { await page.keyboard.press('ArrowRight'); await names(want); assert.equal(await active(), want, 'the arrow keys focus a tab that was hidden'); }
    await page.hover(`${id('tabs-ov')} [role=tablist]`);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);
    assert.deepEqual(await names('Alpha'), first, 'the wheel goes back to the start');
    // narrower than the active tab: that tab alone, its name shortened with an ellipsis, never cut
    await page.evaluate(() => { document.querySelector('[data-testid=tabs-ov]').style.width = '66px'; }); await page.waitForTimeout(200);
    const tiny = await strip(), l = await page.evaluate(() => { const e = document.querySelector('[data-testid=tabs-ov] [aria-selected=true] .kit-tab-label'); return { short: e.scrollWidth > e.clientWidth, dots: getComputedStyle(e).textOverflow }; });
    assert.deepEqual([tiny.shown.length, tiny.cut], [1, []]); assert.deepEqual(l, { short: true, dots: 'ellipsis' });
    await page.evaluate(() => { document.querySelector('[data-testid=tabs-ov]').style.width = ''; });
  });

  test('Tabs: icons that stand alone keep their places whichever is picked; the picked one is named after the last', async () => {
    const look = () => page.evaluate(() => { const b = document.querySelector('[data-testid=tabs-ic]');
      return { xs: [...b.querySelectorAll('[role=tab]')].map((t) => Math.round(t.getBoundingClientRect().x)), name: b.querySelector('.kit-tab-name')?.textContent, on: b.querySelector('[aria-selected=true]').getAttribute('aria-label') }; });
    const first = await look();
    assert.equal(first.name, 'Points');
    for (const n of ['Undo history', 'Settings', 'Machine']) {
      await page.locator(id('tabs-ic')).getByRole('tab', { name: n }).click(); await page.waitForTimeout(60);
      assert.deepEqual(await look(), { xs: first.xs, name: n, on: n });
    }
  });

  test('Slider: arrows, Shift fine (x0.1), PageUp / PageDown x10, Ctrl round values, Home/End', async () => {
    await page.focus(`${id('slider-block')} [role=slider]`);
    await page.keyboard.press('ArrowRight');
    assert.equal(await text('slider-value'), '51');
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await text('slider-value'), '51.1');   // paw-wfd2.2: Shift is the fine step on every numeric control, as in Blender
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('PageUp');
    assert.equal(await text('slider-value'), '61');
    await page.keyboard.press('PageDown');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await text('slider-value'), '50');
    await page.keyboard.press('Control+ArrowRight');
    assert.equal(await text('slider-value'), '60');
    await page.keyboard.press('End');
    assert.equal(await text('slider-value'), '100');
    await page.keyboard.press('Home');
    assert.equal(await text('slider-value'), '0');
  });

  test('Dialog: focus trap wraps, Esc closes, focus returns', async () => {
    await page.click(id('dlg-open'));
    await page.waitForSelector('dialog[open]');
    const focusId = () => page.evaluate(() => document.activeElement?.dataset.testid ?? document.activeElement?.tagName);
    const inDialog = () => page.evaluate(() => !!document.activeElement?.closest('dialog[open]'));
    assert.equal(await focusId(), 'dlg-first', 'focus starts on the first field');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await inDialog(), `Tab ${i + 1} stays inside`);
    }
    await page.focus(id('dlg-first'));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await inDialog(), 'Shift+Tab from the first stop wraps inside');
    assert.notEqual(await focusId(), 'dlg-first');
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.match(await log(), /dlg:escape/);
    assert.equal(await focusId(), 'dlg-open', 'focus back on the opener');
  });

  // App shortcuts listen on window: a modal Dialog and an open menu must keep their keystrokes to themselves.
  const windowKeys = () => page.evaluate(() => {
    window.__keys = [];
    window.addEventListener('keydown', (e) => window.__keys.push((e.ctrlKey ? 'Ctrl+' : '') + e.key));
  });
  const seen = () => page.evaluate(() => window.__keys.join(' '));

  test('Dialog: no keydown leaks to window listeners; fields still type, Tab still wraps', async () => {
    await windowKeys();
    await page.click(id('dlg-open'));
    await page.waitForSelector('dialog[open]');
    for (const k of ['5', 'i', 'Control+2', 'Delete', 'Backspace', 'Control+z', 'Tab', 'Enter']) await page.keyboard.press(k);
    assert.equal(await seen(), '', 'nothing reached window');
    await page.fill(id('dlg-first'), '');
    await page.keyboard.type('a5');
    assert.equal(await page.inputValue(id('dlg-first')), 'a5');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.keyboard.press('5');
    assert.equal(await seen(), '5', 'keys reach window again once it closes');
  });

  test('Menu: an open menu stops non-menu keys (digits, Ctrl combos) from reaching window', async () => {
    await windowKeys();
    await page.click(id('menu-btn'));
    await page.waitForSelector('[role=menu]:visible');
    for (const k of ['5', 'Control+2', '[', 'Delete']) await page.keyboard.press(k);
    assert.equal(await visibleMenus(), 1, 'still open');
    assert.equal(await seen(), '');
    await page.keyboard.press('Escape');
    assert.equal(await visibleMenus(), 0);
  });

  test('Menu: a diagonal move into a submenu keeps it open; resting on or moving down to another row switches', async () => {
    await page.clock.install();   // paw-pr0gu: the menu's grace timers count the page's time, which only runFor moves below
    await page.click(id('menu-btn'));
    await page.waitForSelector('[role=menu]:visible');
    const row = async (t) => page.locator(`[role=menu] .k-item:has(> .k-item-label:text-is("${t}"))`).boundingBox();
    const recent = await row('Recent');
    const start = { x: recent.x + 20, y: recent.y + recent.height / 2 };
    await page.mouse.move(start.x, start.y, { steps: 3 });
    assert.equal(await visibleMenus(), 2, 'opens on hover');
    await page.clock.pauseAt(Date.now() + 60_000);   // from here a slow machine puts no time between two moves
    const beta = await row('beta.funscript'), dis = await row('Disabled');
    const end = { x: beta.x + 30, y: beta.y + beta.height - 3 };
    const at = (i) => ({ x: start.x + (end.x - start.x) * i / 20, y: start.y + (end.y - start.y) * i / 20 });
    const diagonal = async (to) => { for (let i = 1; i <= to; i++) { await page.mouse.move(at(i).x, at(i).y); await page.clock.runFor(30); } };   // 600 ms in all: slower than the old 300 ms grace
    const crossing = [...Array(20).keys()].find((i) => at(i).y > dis.y + 2 && at(i).x < dis.x + dis.width);
    assert.ok(crossing, 'the diagonal crosses another row on its way');
    await diagonal(20);
    assert.equal(await visibleMenus(), 2, 'still open at the end of a slow diagonal');
    assert.equal(await active(), 'beta.funscript');
    await page.mouse.move(start.x, start.y, { steps: 4 });
    await diagonal(crossing);
    assert.equal(await visibleMenus(), 2, 'on the crossed row, on its way');
    await page.clock.runFor(400);
    assert.equal(await visibleMenus(), 1, 'resting there takes that row');
    await page.mouse.move(start.x, start.y, { steps: 4 });
    assert.equal(await visibleMenus(), 2);
    const save = await row('Save');
    for (let i = 1; i <= 6; i++) await page.mouse.move(start.x, start.y + (save.y + save.height / 2 - start.y) * i / 6);
    assert.equal(await visibleMenus(), 1, 'straight down to another row closes it at once');
    assert.equal(await active(), 'Save');
  });

  test('Menu: only the gutters its rows use; labels share one left edge', async () => {
    const lefts = () => page.evaluate(() => { const m = [...document.querySelectorAll('[role=menu]')].at(-1), l = m.getBoundingClientRect().left; return [...new Set([...m.querySelectorAll(':scope > .k-item > .k-item-label')].map((e) => Math.round(e.getBoundingClientRect().left - l)))]; });
    // the build puts theme.css after the components, the dev server before them: a tie in specificity shows only in the app
    await page.evaluate(() => { const s = [...document.querySelectorAll('style')].filter((x) => x.textContent.includes('.k-menu-sep')); if (!s.length) throw new Error('no theme.css'); document.head.append(...s); });
    await page.click(id('menu-btn'));
    await page.waitForSelector('[role=menu]:visible');
    const cut = await page.evaluate(() => [...document.querySelectorAll('[role=menu] .k-item-label')].filter((l) => l.scrollWidth > l.clientWidth).map((l) => l.textContent.trim()));
    assert.deepEqual(cut, [], 'no label is cut');
    const plain = await lefts();
    assert.equal(plain.length, 1);
    assert.ok(plain[0] <= 12, `no icon or check in this menu: its words start at its edge (${plain[0]} px)`);
    await page.keyboard.press('Escape');
    await page.click(id('gap-menu-btn'));
    await page.waitForSelector('[role=menu]:visible');
    const icons = await lefts();
    assert.equal(icons.length, 1);
    assert.ok(icons[0] >= 24 && icons[0] <= 34, `one gutter for the icons, none for checks (${icons[0]} px)`);
  });

  test('NumberField: drag to scrub changes the value, one commit', async () => {
    const box = await page.locator(`${id('number-block')} input`).boundingBox();
    const y = box.y + box.height / 2, x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 6, y);
    await page.mouse.up();
    await page.waitForTimeout(50);
    const v = Number(await text('num-value'));
    assert.ok(v > 10, `value grew from 10, got ${v}`);
    assert.ok(Number(await text('num-changes')) >= 1, 'onchange live');
    assert.equal(await text('num-commits'), '1', 'exactly one commit per gesture');
  });

  test('VirtualList: 100 000 rows keep the DOM small', async () => {
    const rows = () => page.locator(id('vrow')).count();
    assert.ok((await rows()) < 60, `rendered ${await rows()} rows`);
    await page.locator(`${id('vlist')} .k-virtual-list, ${id('vlist')} [role=list], ${id('vlist')} [role=listbox]`).first().evaluate((el) => {
      const s = el.scrollHeight > el.clientHeight ? el : el.querySelector('*') ?? el;
      s.scrollTop = s.scrollHeight;
    });
    await page.waitForTimeout(100);
    assert.ok((await rows()) < 60);
    assert.ok(await page.locator(`${id('vrow')}:has-text("Row 99999")`).count(), 'last row reachable');
  });
  // ---- tooltip lifetime: a tip never outlives its trigger, its visibility, the hover or the focus ----
  // open, or still painted: a closed popover that keeps an author display (.k-tip's flex) stays drawn at its last place
  const tipOpen = () => page.evaluate(() => [...document.querySelectorAll('.k-tip')].some((t) => t.matches(':popover-open') || t.checkVisibility()));
  const hoverTip = async (t) => {
    const b = await page.locator(id(t)).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await page.waitForFunction(() => !!document.querySelector('.k-tip:popover-open'), null, { timeout: 2000 });
    return b;
  };

  test('Tooltip: moving the pointer away hides the tip (plain hover, no events lost)', async () => {
    const b = await hoverTip('tip-plain');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height + 80, { steps: 4 });   // off the button, onto nothing
    await page.waitForTimeout(250);
    assert.equal(await tipOpen(), false, 'tip hidden after the pointer left');
    await hoverTip('tip-plain');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height + 80, { steps: 1 });   // a jump: pointerleave is the only event
    await page.waitForTimeout(250);
    assert.equal(await tipOpen(), false, 'tip hidden after a jump away');
  });
  test('NumberField: Enter and Escape give the keyboard back; in a popover or dialog it stays', async () => {
    const f = page.locator(`${id('number-block')} input`), on = () => f.evaluate((el) => document.activeElement === el);
    await f.click(); await page.keyboard.type('12'); await page.keyboard.press('Enter');
    assert.deepEqual([await text('num-value'), await on()], ['12', false], 'Enter writes it and lets go');
    await f.click(); await page.keyboard.type('99'); await page.keyboard.press('Escape');
    assert.deepEqual([await text('num-value'), await f.inputValue(), await on()], ['12', '12', false], 'Escape puts it back and lets go');
    const box = f.locator('xpath=ancestor::section');
    await box.evaluate((el) => el.setAttribute('role', 'dialog'));
    await f.click(); await page.keyboard.type('13'); await page.keyboard.press('Enter');
    assert.deepEqual([await text('num-value'), await on()], ['13', true]);
    await box.evaluate((el) => { el.removeAttribute('role'); el.dataset.gid = 'n'; el.tabIndex = 0; });
    await f.click(); await page.keyboard.press('Enter');
    assert.equal(await box.evaluate((el) => document.activeElement === el), true, 'on a node card the card gets the keyboard');
    await box.evaluate((el) => { el.blur(); delete el.dataset.gid; el.removeAttribute('tabindex'); });
  });

  test('Tooltip: a slider and a number field without a tip of their own name their value', async () => {
    const tip = () => page.evaluate(() => document.querySelector('.k-tip:popover-open')?.textContent);
    for (const [sel, want] of [[`${id('slider-block')} .k-slider`, /^Fixture slider: \d/], ['.k-number-field:has([aria-label="Fixture number"])', /^Fixture number: \d+\n0 to 1000$/]]) {
      await page.hover(sel);
      await page.waitForFunction(() => !!document.querySelector('.k-tip:popover-open'), null, { timeout: 2000 });
      assert.match(await tip(), want);
      await page.mouse.move(2, 2); await page.waitForTimeout(500);
    }
  });
  test('Tooltip: a label cut with an ellipsis shows in full; one that fits leaves the tip around it alone', async () => {
    const tip = () => page.evaluate(() => document.querySelector('.k-tip:popover-open')?.textContent);
    await hoverTip('tip-cut');
    await page.waitForTimeout(200);
    assert.equal(await tip(), 'A label too long for its box');
    await page.mouse.move(2, 2); await page.waitForTimeout(500);
    await hoverTip('tip-uncut');
    assert.equal(await tip(), 'Host tip');
    await page.mouse.move(2, 2); await page.waitForTimeout(500);
  });
  test('Tooltip: a trigger that removes itself on click takes its tip with it', async () => {
    await hoverTip('tip-self');
    await page.mouse.down();
    assert.equal(await tipOpen(), false, 'a press hides the tip at once');
    await page.mouse.up();
    assert.equal(await page.locator(id('tip-self')).count(), 0, 'the trigger is gone');
    await page.waitForTimeout(800); // longer than the show delay: nothing may come back under the still pointer
    assert.equal(await tipOpen(), false);
  });

  test('Tooltip: removed by keyboard while its keyboard-shown tip is open', async () => {
    await page.focus(id('tip-hidden'));
    await page.keyboard.press('Shift+Tab'); // keyboard focus on tip-keyed: :focus-visible shows the tip
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), 'tip-keyed');
    assert.equal(await tipOpen(), true, 'keyboard focus shows the tip');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator(id('tip-keyed')).count(), 0);
    await page.waitForTimeout(200);
    assert.equal(await tipOpen(), false);
  });

  test('Tooltip: a keyboard-shown tip hides when the mouse moves elsewhere', async () => {
    await page.mouse.move(5, 5);
    await page.focus(id('tip-hidden'));
    await page.keyboard.press('Shift+Tab');   // keyboard focus on tip-keyed shows its tip
    assert.equal(await tipOpen(), true);
    await page.mouse.move(40, 40, { steps: 2 });   // the pointer is nowhere near the focused trigger
    await page.waitForTimeout(100);
    assert.equal(await tipOpen(), false, 'moving the mouse elsewhere hides a focus-shown tip');
    await page.keyboard.press('Tab');   // leave the trigger focused elsewhere for the next test
  });
  test('Tooltip: a trigger hidden by its parent under a still pointer loses its tip', async () => {
    await hoverTip('tip-hidden');
    await page.evaluate(() => { document.querySelector('[data-testid=tip-parent]').style.display = 'none'; });
    await page.waitForTimeout(300);
    assert.equal(await tipOpen(), false, 'the watchdog hid it (display: none)');
    await page.evaluate(() => { document.querySelector('[data-testid=tip-parent]').style.display = ''; });
    await page.mouse.move(5, 5);
    await hoverTip('tip-hidden');
    await page.evaluate(() => { document.querySelector('[data-testid=tip-parent]').style.visibility = 'hidden'; });
    await page.waitForTimeout(300);
    assert.equal(await tipOpen(), false, 'the watchdog hid it (visibility: hidden)');
  });

  test('Tooltip: Escape, scroll and window blur hide; never shows with a button held; one at a time', async () => {
    await hoverTip('tip-plain');
    await page.keyboard.press('Escape');
    assert.equal(await tipOpen(), false, 'Escape');
    await page.mouse.move(5, 5);
    await hoverTip('tip-plain');
    await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
    assert.equal(await tipOpen(), false, 'scroll');
    await page.mouse.move(5, 5);
    await hoverTip('tip-plain');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal(await tipOpen(), false, 'window blur');
    // press elsewhere, drag onto the trigger with the button held: no tip
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.mouse.down();
    const b = await page.locator(id('tip-plain')).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.waitForTimeout(800);
    assert.equal(await tipOpen(), false, 'no tip while a button is held');
    await page.mouse.up();
    await page.mouse.move(5, 5);
    // one shared tip: hovering a second trigger replaces the first
    await hoverTip('tip-plain');
    await hoverTip('tip-hidden');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.k-tip:popover-open').length), 1);
    assert.equal(await page.evaluate(() => document.querySelector('.k-tip').textContent), 'Hidden by parent');
  });
  test('Tooltip: a native title= becomes a kit tip on hover (WebView2 leaves native ones up after the pointer leaves)', async () => {
    await page.evaluate(() => {
      const b = Object.assign(document.createElement('button'), { title: 'Native title', textContent: 'titled' });
      b.dataset.testid = 'tip-native';
      b.style.cssText = 'position:fixed;left:600px;top:400px';
      document.body.append(b);
    });
    await page.mouse.move(5, 5);
    await hoverTip('tip-native');
    assert.equal(await page.evaluate(() => document.querySelector('.k-tip').textContent), 'Native title');
    assert.deepEqual(await page.locator(id('tip-native')).evaluate((b) => [b.getAttribute('title'), b.getAttribute('aria-description')]),
      [null, 'Native title'], 'the title attribute is gone before the WebView can show its own tooltip; screen readers keep it');
    const b = await page.locator(id('tip-native')).boundingBox();
    for (let i = 1; i <= 6; i++) await page.mouse.move(b.x + b.width / 2 + i * 3, b.y + b.height / 2 + i * 15);
    await page.waitForTimeout(250);
    assert.equal(await tipOpen(), false, 'gone once the pointer left');
    await page.locator(id('tip-native')).evaluate((b) => b.setAttribute('title', 'Changed'));   // a component rewrote it
    await hoverTip('tip-native');
    assert.equal(await page.evaluate(() => document.querySelector('.k-tip').textContent), 'Changed', 're-adopted');
  });
  // ---- gaps closed after the feature migrations ----
  test('Section: wide content never widens it; actions show on focus within, or always', async () => {
    const w = (t) => page.locator(id(t)).evaluate((el) => el.getBoundingClientRect().width);
    assert.ok((await w('sec-wide')) <= 240, `section ${await w('sec-wide')}px stays inside its 240px dock`);
    const over = await page.locator(id('sec-wrap')).evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(over <= 1, `nothing overflows the dock (scrollWidth excess ${over}px)`);
    const op = (t) => page.locator(id(t)).evaluate((el) => +getComputedStyle(el.parentElement).opacity);
    assert.equal(await op('sec-act'), 0, 'hover-mode actions hidden at rest');
    assert.equal(await op('sec-act-always'), 1, "actionsVisible='always'");
    await page.focus(id('sec-inner'));
    await page.waitForTimeout(200);
    assert.equal(await op('sec-act'), 1, 'focus anywhere inside the Section shows its actions');
  });

  test('Button grow fills the free space of its row', async () => {
    const g = await page.locator(id('grow-btn')).boundingBox(), f = await page.locator(id('fixed-btn')).boundingBox();
    const row = await page.locator(id('grow-row')).boundingBox();
    assert.ok(Math.abs(f.x + f.width - (row.x + row.width)) <= 1, 'row filled to its end');
    assert.ok(g.width > f.width * 2, `grow ${g.width} vs fixed ${f.width}`);
  });

  test('SegmentedControl: too narrow, only the longest label is cut', async () => {
    const cut = await page.locator(id('seg-narrow')).evaluate((e) => [...e.querySelectorAll('.kit-segmented-control-label')].map((l) => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect().width - l.getBoundingClientRect().width > 0.05; }));
    assert.deepEqual(cut, [false, false, true]);
  });

  test('Menu items take a custom {path} glyph; no tooltip on a button whose menu is open', async () => {
    const b = await page.locator(id('gap-menu-btn')).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await page.waitForFunction(() => !!document.querySelector('.k-tip:popover-open'));
    await page.mouse.down(); await page.mouse.up();
    await page.waitForSelector('[role=menu]:visible');
    assert.equal(await page.locator(id('gap-menu-btn')).getAttribute('aria-expanded'), 'true');
    await page.mouse.move(b.x + b.width / 2 + 1, b.y + b.height / 2, { steps: 2 });
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => !!document.querySelector('.k-tip:popover-open')), false, 'tip suppressed while open');
    const d = await page.locator('[role=menu] [role^=menuitem]').first().locator('path').first().getAttribute('d');
    assert.equal(d, 'M2.75 8h10.5M8 2.75v10.5');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator(id('gap-menu-btn')).getAttribute('aria-expanded'), null, 'restored on close');
  });
});
