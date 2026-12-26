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
    await p.waitForSelector(id(state.startsWith('ready') ? 'setup' : 'first-start'));
    return p;
  };

  test('Download goes to its end, the runtime unpacks, the page waits and the app opens on a press: never an empty window, never a reload', { timeout: 180000 }, async () => {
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
    // the questions meanwhile: each answer is in the settings file at once
    await p.waitForSelector(id('models-job'));
    await p.locator(id('setup-projects')).getByText('Beside the video').click();
    await p.locator(`${id('setup-name')}, ${id('setup-name')} input`).last().fill('Fox');
    await p.locator(id('setup-theme')).getByText('Light').click();
    const s = await p.evaluate(() => [document.querySelector('[data-testid="first-start"]').dataset.phase, JSON.parse(window.mem['pawscript.settings'])]);
    assert.deepEqual([s[0], s[1]['project.newIn'], s[1]['details.creator'], s[1]['ui.theme'], s[1]['onboard.asked']], ['download', 'beside', 'Fox', 'light', '']);
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light');
    await p.waitForSelector(id('first-start-open'), { timeout: 120000 });
    await p.waitForTimeout(500);
    assert.equal(await p.locator('.shell').count(), 0, 'it does not open under him');
    await p.click(id('first-start-open'));
    await p.waitForSelector('.shell', { timeout: 120000 });
    await p.waitForTimeout(600);
    assert.equal(await p.locator(`${id('setup')}[open]`).count(), 0, 'nothing is asked twice');
    assert.equal(await p.evaluate(() => window.app.settings.get('details.creator')), 'Fox');
    const seen = await p.evaluate(() => window.seen);
    assert.ok(seen, 'the page was not reloaded');
    assert.equal(seen.empty, 0, 'no frame without a screen');
    assert.deepEqual(seen.phases, ['pick', 'download', 'unpack', 'ready', 'open', 'app']);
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
    const p = await open('fresh', { width: 1024, height: 640 }), at = () => p.evaluate(() => ['.go', '.work', '.ask'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top)));
    const was = await at();
    await p.click(id('first-start-download'));
    await p.waitForSelector(id('models-job'));
    assert.deepEqual(await at(), was);
    await p.close();
  });

  test('the end of the page can start the tour', { timeout: 120000 }, async () => {
    const p = await open('fresh&speed=4e8');
    await p.click(id('first-start-download'));
    await p.click(id('first-start-tour'), { timeout: 60000 });
    await p.waitForFunction(() => window.app?.settings?.get('onboard.tour')?.path || document.querySelector('[data-testid="tour"]'), null, { timeout: 60000 });
    await p.close();
  });

  test('everything there already: the questions alone. Every pick takes at once and moves nothing, Done is remembered, Help shows them again', { timeout: 120000 }, async () => {
    const p = await open('ready', { width: 1000, height: 700 }), box = () => p.locator(id('setup')).boundingBox();
    const stored = () => p.evaluate(() => JSON.parse(window.mem['pawscript.settings']));
    await p.waitForTimeout(400);
    const was = await box();
    assert.ok(was.y >= 0 && was.y + was.height <= 700, 'it fits');
    assert.equal(await p.evaluate(() => { const b = document.querySelector('[data-testid="setup"] .k-dialog-body'); return b.scrollHeight - b.clientHeight; }), 0, 'with nothing to scroll');
    await p.locator(id('setup-scripts')).getByText('Live action').click();
    await p.locator(id('setup-keys')).getByText('OFS').click();
    await p.locator(id('setup-projects')).getByText('Beside the video').click();
    assert.deepEqual(await box(), was, 'no pick changes its size');
    await p.locator(id('setup-theme')).getByText('Light').click();
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light');
    await p.click(id('setup-done'));
    await p.waitForSelector(id('setup'), { state: 'hidden' });
    const s = await stored();
    assert.deepEqual([s['onboard.scripts'], s['content.furry'], s['keys.preset'], s['ui.theme'], s['project.newIn'], s['onboard.asked'], s['onboard.hints']], ['live', false, 'ofs', 'light', 'beside', '0.3.1', true]);
    assert.ok(await p.locator(id('home-first-run')).isVisible(), 'the tour stays one press away');
    await p.evaluate(() => window.app.commands.run('help.setup'));
    await p.waitForSelector(id('setup'));
    assert.equal(await p.locator(id('setup-scripts')).locator('[aria-checked=true]').innerText(), 'Live action');
    await p.keyboard.press('Escape');
    await p.waitForSelector(id('setup'), { state: 'hidden' });
    assert.deepEqual(p.errors, []);
    await p.close();
  });

  test('its tour button runs the tour', { timeout: 120000 }, async () => {
    const p = await open('ready');
    await p.evaluate(() => { window.app.commands.get('help.tour').run = () => { window.ran = 'help.tour'; }; });
    await p.click(id('setup-tour'));
    assert.deepEqual(await p.evaluate(() => [window.ran, window.app.settings.get('onboard.asked')]), ['help.tour', '0.3.1']);
    await p.close();
  });

  test('after an update from 0.3.0: one question, with what it did picked. Yes offers the projects there are; Cancel stops between two; asked once', { timeout: 120000 }, async () => {
    const p = await open('ready&used&late');
    assert.deepEqual(await p.locator('[data-question]').evaluateAll((l) => l.map((e) => e.dataset.question)), ['projects']);
    assert.equal(await p.locator(id('setup-projects')).locator('[aria-checked=true]').innerText(), 'Beside the video');
    assert.equal(await p.locator(id('setup-move')).count(), 0, 'nothing is offered before the yes');
    await p.evaluate(() => {
      const be = app.backend, names = ['a', '50% #1 “it\'s” 🐾', 'c'], mv = be.movePath.bind(be);
      names.forEach((n, i) => { be.files.set(`D:/v/${n}.mp4`, new Uint8Array(200000).fill(i + 1)); be.files.set(`D:/v/${n}.pawproj`, JSON.stringify({ media: { path: `D:/v/${n}.mp4` } })); });
      be.fileFingerprint = async (x) => ({ size: 1, fingerprint: 'q1-1-0000000' + be.files.get(x)[0] });
      be.movePath = async (...a) => { await new Promise((r) => setTimeout(r, 500)); return mv(...a); };
      app.settings.set('recent', names.map((n) => ({ path: `D:/v/${n}.pawproj`, kind: 'project', video: `D:/v/${n}.mp4` })));
    });
    await p.locator(id('setup-projects')).getByText('Library').click();
    assert.match(await p.locator(id('setup-move-go')).innerText(), /Move 3 projects/);
    const left = () => p.evaluate(() => [...app.backend.files.keys()].filter((k) => /^D:\/v\/.*pawproj$/.test(k)).length);
    assert.equal(await left(), 3, 'nothing moves before the press');
    await p.click(id('setup-move-go'));
    await p.click(id('setup-move-cancel'));
    await p.keyboard.press('Escape');   // it stays until the one under way is done
    await p.waitForSelector(`${id('setup-move')}[data-phase=done]`);
    assert.equal(await left(), 2);
    assert.match(await p.locator(id('setup-move')).innerText(), /1 project moved into the library\. Canceled, so 2 projects are still beside their videos/);
    await p.click(id('setup-done'));
    await p.waitForSelector(id('setup'), { state: 'hidden' });
    assert.deepEqual(await p.evaluate(() => { const s = JSON.parse(window.mem['pawscript.settings']); return [s['project.newIn'], s['onboard.asked']]; }), ['appData', '0.3.1']);
    assert.deepEqual(p.errors, []);
    await p.close();
  });
});
