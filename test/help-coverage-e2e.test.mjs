// "F1 on anything": every control of the window has an answer. It walks the real shell (headless Edge): the Projects page, the four
// workspace tabs with every panel and every setting, the menus, the tools over the picture, the dialogs, the things on the canvases;
// and asks the resolver (src/features/help/resolve.js) for each. Fails when one has no topic, or when more than CEILING of them know
// only their area. HELP_LIST=1 prints those: the work list for the topics-<area>.js files (src/features/help/README.md);
// HELP_LIST=all every control with the place it got, to read for wrong ones.
// Skipped unless E2E=1:  E2E=1 HELP_LIST=1 node --test test/help-coverage-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const CEILING = 0.05;   // the share that may answer with its area alone
const DIALOGS = ['palette.open', 'palette.help', 'palette.keys', 'file.save', 'file.export', 'track.plan', 'help.about', 'video.scrubCacheDialog', 'models.open'];

describe('help coverage e2e', { skip: SKIP }, () => {
  let web, page;
  const seen = new Map();   // 'place > label' -> { how, topic, sel }

  before(async () => {
    web = await serve('dev/shell.html');
    page = await (await web.browser.newContext({ viewport: { width: 1920, height: 1040 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(web.base + 'dev/shell.html?mode=track');
    await page.waitForSelector('[data-row="timeline.scenes"] canvas');
    await page.evaluate(async () => {
      const [{ resolve, labelsOf }, { loadGuide }] = await Promise.all([import('/src/features/help/resolve.js'), import('/src/features/help/guide.js')]);
      const guide = await loadGuide();
      const CONTROLS = 'button, input, select, textarea, a[href], [role=slider], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=combobox], [role=spinbutton], [role^=menuitem], [data-command], [data-prop], .rname, [data-testid=setting]';
      const row = (el, x, y) => {
        const r = resolve(window.app, guide, el, x, y), name = labelsOf(el)[0] || r.title || el.className || el.tagName;
        return { place: r.place || '(no place)', label: String(name).slice(0, 60), how: r.topic ? r.how : 'none', topic: r.topic?.id ?? '', el: `${el.tagName.toLowerCase()}${el.dataset.testid ? `[data-testid=${el.dataset.testid}]` : ''}${el.dataset.command ? `[data-command=${el.dataset.command}]` : ''}.${String(el.className?.baseVal ?? el.className).split(' ').filter((c) => !/^(svelte|s)-/.test(c)).slice(0, 2).join('.')}` };
      };
      window.__cover = (within = 'body') => {
        const out = [];
        for (const root of document.querySelectorAll(within)) {
          for (const el of root.querySelectorAll(CONTROLS)) {
            const b = el.getBoundingClientRect();
            if (el.closest('.kp tr:nth-child(n + 12)')) continue;
            if (b.width && b.height && !el.closest('[inert], [hidden], [data-help-card]') && el.checkVisibility({ visibilityProperty: true })) out.push(row(el, b.left + b.width / 2, b.top + b.height / 2));
          }
          for (const c of root.querySelectorAll('canvas')) {   // a grid of points: what each canvas answers there
            const b = c.getBoundingClientRect();
            if (b.width < 20 || b.height < 8 || c.closest('[inert]') || getComputedStyle(c).pointerEvents === 'none') continue;
            for (let i = 1; i < 60; i++) for (let j = 1; j < 6; j++) {
              const x = b.left + (b.width * i) / 60, y = b.top + (b.height * j) / 6, el = document.elementFromPoint(x, y);
              if (el === c) { const r = row(c, x, y), t = resolve(window.app, guide, c, x, y); out.push({ ...r, label: t.title || r.label }); }
            }
          }
        }
        return out;
      };
    });
    // things to point at: shots, actions, modifiers, moments, a selection, a range
    await page.evaluate(() => {
      const { app } = window, s = app.doc.shots[0], run = (id, a) => app.commands.run(id, a);
      app.transact('t', () => {
        app.doc.shots = [{ ...s, end_ms: 200000 }, { ...s, id: 's2', start_ms: 200000, end_ms: 420000, cutaway: true }, { ...s, id: 's3', start_ms: 420000 }];
        app.doc.marks = [{ id: 'b1', kind: 'base', tag: 'teasing', t0: 0 }, { id: 'b2', kind: 'base', t0: 200000, t1: 500000, path: { rw: 'c1', rp: 'anus', gw: 'c2', gp: 'penis', act: 'AN1' } }];
      });
      for (const [type, tag, t] of [['modifier', 'wiggle', 60000], ['modifier', 'throbbing', 230000], ['moment', 'spurt', 300000]]) try { run('timeline.add.pick', { pick: { type, tag }, t }); } catch { /* another name for it */ }
      app.doc.range = { t0: 100000, t1: 180000 };
    });
    await page.waitForTimeout(300);
  });
  after(() => web?.close());

  const take = async (where, within) => { for (const r of await page.evaluate((w) => window.__cover(w), within)) { const k = `${r.place.replace(/^\w+ tab, /, '')} > ${r.label}`; const was = seen.get(k); if (!was || (was.how !== 'area' && r.how === 'area')) seen.set(k, { ...r, where }); } };
  const settle = (ms = 250) => page.waitForTimeout(ms);

  test('the workspace tabs, every panel, every setting', async () => {
    for (const mode of ['scenes', 'track', 'refine', 'review']) {
      await page.evaluate((m) => app.setMode(m), mode);
      await settle(400);
      await take(mode, 'body');
      for (const id of await page.evaluate((m) => app.panels.filter((p) => (!p.modes || p.modes.includes(m)) && p.id !== 'guide').map((p) => p.id), mode)) {
        await page.evaluate((id) => { if (id === 'settings') app.settings.set('settings.folds', Object.fromEntries(['General', 'Interface', 'Keyboard', 'Timeline', 'Points', 'Editing', 'Playback & device', 'Projects & tabs', 'Tracking', 'Models', 'Updates', 'Review', 'Video', 'Machine', 'Labeling', 'Files', 'Track', 'Shots', 'Library'].map((g) => [g, true]))); app.showPanel(id); }, id);
        await settle(id === 'settings' ? 500 : 200);
        await take(`${mode}, ${id}`, `[data-panel="${id}"]`);
      }
      if (mode === 'refine') { await page.evaluate(() => app.commands.run('lanes.selectAll')); await settle(); await take('refine, points selected', 'body'); }
    }
    await page.evaluate(() => app.layout.toggle?.('bottom', true)); await settle(); await take('the bottom tray', 'body');
    await page.evaluate(() => app.layout.toggle?.('bottom', false));
  });

  test('the tools and the popovers of the Track tab', async () => {
    await page.evaluate(() => { app.setMode('track'); app.commands.run('lanes.selectNone'); });
    await settle(400);
    await page.locator('.tbar [aria-label="Tracker settings"]').click(); await settle(); await take('tracker settings', '.tmpop');
    await page.keyboard.press('Escape');
    for (const sel of ['.tbar [aria-haspopup=menu]', '[data-area=video] [aria-haspopup=menu]', '[data-area] header [aria-haspopup=menu]']) {
      for (const b of await page.locator(sel).all()) {
        if (!(await b.isVisible().catch(() => false)) || !(await b.isEnabled().catch(() => false))) continue;
        await b.click({ timeout: 1500 }).catch(() => {}); await settle(120); await take('a menu', '.k-menu'); await page.keyboard.press('Escape');
      }
    }
    await page.evaluate(() => app.commands.run('tracking.groups')); await settle(400); await take('Groups', 'body');
    await page.evaluate(() => app.commands.run('tracking.groups')); await settle();
  });

  test('the menus of the top bar and the right-click menus of the rows', async () => {
    for (const m of await page.locator('[role=menubar] [role=menuitem]').all()) {
      await m.click(); await settle(120); await take('top menus', '.k-menu');
      for (const sub of await page.locator('.k-menu [aria-haspopup=menu]').all()) { await sub.hover().catch(() => {}); await settle(320); await take('top menus', '.k-menu'); }
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    }
    for (const row of ['timeline.ruler', 'timeline.actions', 'timeline.scenes', 'timeline.overview', 'lanes']) for (const fx of [0.05, 0.5]) {
      const c = page.locator(`[data-row="${row}"] canvas`).last(), b = await c.boundingBox().catch(() => null);
      if (!b) continue;
      await page.mouse.click(b.x + b.width * fx, b.y + b.height / 2, { button: 'right' }); await settle(180); await take(`right click, ${row}`, '.k-menu'); await page.keyboard.press('Escape');
    }
  });

  test('the dialogs', async () => {
    for (const id of DIALOGS) {
      if (!(await page.evaluate((id) => app.commands.enabled(id), id))) { console.log(`(${id} is off here)`); continue; }
      await page.evaluate((id) => app.commands.run(id), id); await settle(450);
      await take(id, 'dialog[open]');
      for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i++) { await page.keyboard.press('Escape'); await settle(150); }
    }
  });

  test('the Projects page', async () => {
    await page.locator('[data-testid=tab-home]').click(); await settle(400);
    await take('Projects', 'body');
  });

  test('every one of them has a topic, and few know only their area', () => {
    const all = [...seen.values()], none = all.filter((r) => r.how === 'none'), area = all.filter((r) => r.how === 'area');
    const by = {};
    for (const r of area) (by[r.place.replace(/^\w+ tab, /, '')] ??= []).push(`${r.label}  (${r.el}, ${r.where})`);
    if (process.env.HELP_LIST) for (const [p, l] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) console.log(`\n${p}: ${l.length}\n  ${l.join('\n  ')}`);
    if (process.env.HELP_LIST === 'all') for (const r of all) console.log(`${r.place} | ${r.label} | ${r.how} | ${r.topic}`);
    console.log(`${all.length} controls: ${all.length - area.length - none.length} have an entry of their own, ${area.length} only their area (${((area.length / all.length) * 100).toFixed(1)} %), ${none.length} nothing`);
    assert.ok(all.length > 400, `walked the window (${all.length})`);
    assert.deepEqual(none.map((r) => `${r.place} > ${r.label}`), []);
    assert.ok(area.length / all.length <= CEILING, `${area.length} of ${all.length} know only their area; HELP_LIST=1 names them`);
  });
});
