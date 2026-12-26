// The first start in a real browser, on a made-up shell (dev/first-start.js): the page, the whole download, the runtime's unpack and the
// app, one after the other in one window with nothing in between (the owner saw a splash that flashed).
//   E2E=1 node --test test/first-start-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'dev/first-start.html', id = (x) => `[data-testid="${x}"]`;

describe('the first start', { skip: SKIP }, () => {
  let web;
  before(async () => { web = await serve(PAGE); });
  after(() => web?.close());
  const open = async (state, size = { width: 1024, height: 640 }) => {
    const p = await web.browser.newPage({ viewport: size });
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(e.message));
    await p.goto(`${web.base}${PAGE}?state=${state}`);
    await p.waitForSelector(id(state.startsWith('ready') ? 'welcome' : 'first-start'));
    return p;
  };

  test('Download goes to its end, the runtime unpacks and the app opens: never an empty window, never a reload', { timeout: 180000 }, async () => {
    const p = await open('fresh&speed=2e8');
    await p.evaluate(() => {
      window.seen = { empty: 0, fracs: [], phases: [], first: true };
      const look = () => {
        const app = document.getElementById('app'), fs = document.querySelector('[data-testid="first-start"]');
        if (!app.childElementCount) window.seen.empty++;
        const ph = fs?.dataset.phase ?? 'app';
        if (window.seen.phases.at(-1) !== ph) window.seen.phases.push(ph);
        const v = document.querySelector('[data-testid="models-job"]')?.getAttribute('aria-valuenow');
        if (v != null) window.seen.fracs.push(+v);
        requestAnimationFrame(look);
      };
      look();
    });
    await p.click(id('first-start-download'));
    await p.waitForSelector('.shell', { timeout: 120000 });
    await p.waitForTimeout(300);
    const seen = await p.evaluate(() => window.seen);
    assert.ok(seen, 'the page was not reloaded');
    assert.equal(seen.empty, 0, 'no frame without a screen');
    assert.deepEqual(seen.phases, ['pick', 'download', 'unpack', 'open', 'app']);
    assert.ok(seen.fracs.every((v, i, l) => !i || v >= l[i - 1]) && seen.fracs.at(-1) > 90, `one progress over every file, never back: ${[...new Set(seen.fracs)].join(' ')}`);
    assert.equal(await p.locator(id('first-start')).count(), 0, 'the page is gone');
    assert.equal(JSON.parse(await p.evaluate(() => window.mem['pawscript.settings']))['models.setupDone'], true);
    assert.deepEqual(p.errors, []);
    await p.close();
  });

  test('a double-click on Download starts it; Cancel, then Continue: it carries on where it stopped', { timeout: 120000 }, async () => {
    const p = await open('fresh&speed=1.2e7'), pct = () => p.locator('[data-testid="models-job"]').getAttribute('aria-valuenow').then(Number);
    const at = await p.locator(id('first-start-download')).boundingBox(), xy = [at.x + 20, at.y + at.height / 2];
    await p.mouse.click(...xy); await p.waitForSelector(id('first-start-cancel')); await p.mouse.click(...xy);   // the second half lands on Cancel
    await p.waitForTimeout(700);
    assert.equal(await p.locator(id('models-error')).count(), 0, 'nothing was canceled');
    await p.waitForFunction(() => +document.querySelector('[data-testid="models-job"]')?.getAttribute('aria-valuenow') >= 3);
    await p.click(id('first-start-cancel'));
    await p.waitForSelector(id('models-error'));
    assert.match(await p.locator(id('models-error')).innerText(), /^Canceled/);
    assert.equal(await p.locator(id('first-start-later')).count(), 0, 'no runtime yet: there is no app to open');
    await p.click(id('first-start-download'));
    await p.waitForSelector(id('models-job'));
    assert.ok(await pct() >= 3);
    await p.close();
  });

  test('no supported card: the runtime alone; a Radeon 780M: one press sets the AMD runtime and everything runs', { timeout: 120000 }, async () => {
    let p = await open('nocard');
    assert.equal(await p.locator(id('first-start-size')).innerText(), '2.4 GB');
    await p.close();
    p = await open('igpu');
    await p.click(id('first-start-amd'));
    await p.waitForSelector('[data-testid="first-start-card"][data-kind="ok"]');
    assert.equal(await p.locator(id('first-start-size')).innerText(), '6.7 GB', 'the picture model with it');
    await p.close();
  });

  test('every state fits the smallest window with nothing cut, and nothing moves when the download starts', { timeout: 180000 }, async () => {
    for (const s of ['fresh', 'nocard', 'igpu', 'card4gb', 'older', 'tight', 'models', 'refused']) {
      const p = await open(s, { width: 900, height: 600 });
      const over = await p.evaluate(() => { const t = document.querySelector('.tell'), d = document.documentElement; return [d.scrollHeight - innerHeight, d.scrollWidth - innerWidth, t.scrollHeight - t.clientHeight, t.scrollWidth - t.clientWidth]; });
      assert.deepEqual(over.map((x) => Math.max(0, x)), [0, 0, 0, 0], s);
      await p.close();
    }
    const p = await open('fresh', { width: 1024, height: 640 }), at = () => p.evaluate(() => ['.go', '.work', '.films'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top)));
    const was = await at();
    await p.click(id('first-start-download'));
    await p.waitForSelector(id('models-job'));
    assert.deepEqual(await at(), was);
    await p.close();
  });

  test('the Welcome: every pick takes at once and moves nothing, Skip is remembered, Help shows it again', { timeout: 120000 }, async () => {
    const p = await open('ready', { width: 900, height: 600 }), box = () => p.locator(id('welcome')).boundingBox();
    const stored = () => p.evaluate(() => { window.app.settings.flush(); return JSON.parse(window.mem['pawscript.settings']); });
    await p.waitForTimeout(400);
    const was = await box();
    assert.ok(was.y >= 0 && was.y + was.height <= 600, 'it fits the smallest window');
    await p.locator(id('welcome-scripts')).getByText('Live action').click();
    await p.locator(id('welcome-keys')).getByText('OFS').click();
    assert.deepEqual(await box(), was, 'no pick changes its size');
    await p.locator(id('welcome-theme')).getByText('Light').click();
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light');
    await p.click(id('welcome-skip'));
    await p.waitForSelector(id('welcome'), { state: 'hidden' });
    const s = await stored();
    assert.deepEqual([s['onboard.scripts'], s['content.furry'], s['keys.preset'], s['ui.theme'], s['onboard.welcome'], s['onboard.hints']], ['live', false, 'ofs', 'light', false, true]);
    assert.ok(await p.locator(id('home-first-run')).isVisible(), 'the tour stays one press away');
    await p.evaluate(() => window.app.commands.run('help.welcome'));
    await p.waitForSelector(id('welcome'));
    assert.equal(await p.locator(id('welcome-scripts')).locator('[aria-checked=true]').innerText(), 'Live action');
    await p.keyboard.press('Escape');
    await p.waitForSelector(id('welcome'), { state: 'hidden' });
    assert.deepEqual(p.errors, []);
    await p.close();
  });

  test('the Welcome\'s two doors run the tour and the open dialog', { timeout: 120000 }, async () => {
    for (const [btn, cmd] of [['welcome-tour', 'help.tour'], ['welcome-open', 'file.open']]) {
      const p = await open('ready');
      await p.evaluate((cmd) => { window.app.commands.get(cmd).run = () => { window.ran = cmd; }; }, cmd);
      await p.click(id(btn));
      assert.equal(await p.evaluate(() => window.ran), cmd);
      assert.equal(await p.evaluate(() => window.app.settings.get('onboard.welcome')), false);
      await p.close();
    }
  });
});
