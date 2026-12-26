// F1 on the Projects page, in every state it has: the first run, the rows at the left, cards with every badge, the list, one card and
// several selected, a linked folder, the library, Stash, the menus and the dialogs they open. What a person can point at is found by
// looking under a grid of points, so headings, badges, the strip and the empty states count too, not only the controls
// (test/help-coverage-e2e.test.mjs). Fails when one of them knows only its area. HELP_LIST=1 prints those, HELP_LIST=all everything,
// HELP_SHOTS=<folder> takes a picture of some cards.
// Skipped unless E2E=1:  E2E=1 node --test test/help-projects-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';
import { startFakeStash, graphqlOver } from './fake-stash.mjs';

describe('help on the Projects page e2e', { skip: SKIP }, () => {
  let web, page, stash;
  const seen = new Map();   // 'state > label' -> { state, label, how, topic, el }

  before(async () => {
    stash = await startFakeStash({
      scenes: [{ id: '1', title: 'Harbor', interactive: true, tags: [{ id: 't1', name: 'boats' }] }, { id: '2', title: 'Lighthouse', tags: [{ id: 't1', name: 'boats' }] }],
      files: [{ id: 'f1', path: '/data/sea/harbor.mp4', basename: 'harbor.mp4', size: 9, oshash: '00000000000000a1', sceneId: '1', duration: 61 }, { id: 'f2', path: '/data/lighthouse.mp4', size: 9, oshash: '00000000000000a2', sceneId: '2', duration: 30 }],
    });
    web = await serve('dev/shell.html');
    page = await (await web.browser.newContext({ viewport: { width: 1920, height: 1040 } })).newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.exposeFunction('askStash', (q, v) => (/findScene\(/.test(q) ? { findScene: { id: String(v.id), title: 'Harbor', details: '', date: '2026-05-01', rating100: 80, studio: null, performers: [], tags: [{ id: 't1', name: 'boats' }] } } : graphqlOver('')(stash.url, q, v)));
    await page.goto(web.base + 'dev/shell.html?empty');
    await page.waitForSelector('.home');
    await page.evaluate(async (url) => {
      const [{ resolve, labelsOf }, { loadGuide }] = await Promise.all([import('/src/features/help/resolve.js'), import('/src/features/help/guide.js')]);
      const guide = await loadGuide();
      window.__walk = (within) => {
        const out = [], had = new Set();
        const add = (el, x, y) => {
          if (had.has(el) || el.closest('[data-help-card]')) return;
          had.add(el);
          const r = resolve(window.app, guide, el, x, y), own = r.how !== 'area' || r.el !== r.area?.node;   // the bare area under nothing is the area's to answer
          out.push({ label: (labelsOf(el)[0] || el.textContent.replace(/\s+/g, ' ').trim() || r.title || '').slice(0, 60), title: r.title, how: own ? r.topic ? r.how : 'none' : 'bare', topic: r.topic?.id ?? '', place: r.place,
            el: `${el.tagName.toLowerCase()}${el.dataset.testid ? `[data-testid=${el.dataset.testid}]` : ''}.${String(el.className?.baseVal ?? el.className).split(' ').filter((c) => !/^(svelte|s)-/.test(c)).slice(0, 2).join('.')}` });
        };
        for (const root of document.querySelectorAll(within)) {
          const b = root.getBoundingClientRect();
          for (let y = b.top + 3; y < Math.min(b.bottom, innerHeight); y += 7) for (let x = b.left + 3; x < Math.min(b.right, innerWidth); x += 7) {
            const el = document.elementFromPoint(x, y);
            if (el && root.contains(el)) add(el, x, y);
          }
        }
        return out;
      };
      // the disk: a folder of videos, projects of every kind, the library with a download, work that was never saved
      const be = app.backend, day = 86400000, now = Date.now(), put = (p, v) => be.files.set(p, typeof v === 'string' ? v : JSON.stringify(v));
      const proj = (title, over = {}) => ({ format: 'pawproj', version: 5, media: { path: `C:/Videos/${title}.mp4`, name: `${title}.mp4`, durationMs: 90000, fps: 30 }, axes: { stroke: Array.from({ length: 120 }, (_, i) => [i * 700, i % 2 ? 90 : 10]) }, details: { title, creator: 'AtlanticTM', tags: ['cel', 'loop'], performers: ['Paw'] }, ...over });
      const summary = (title) => ({ axes: ['stroke'], points: 120, lastAt: 83300, durationMs: 90000, pace: '0123456789', details: { title, creator: 'AtlanticTM', tags: ['cel', 'loop'], performers: ['Paw'] } });
      for (const n of ['Kneading', 'Pouncing', 'Stretching', 'Napping']) { put(`C:/Videos/${n}.pawproj`, proj(n)); if (n !== 'Napping') put(`C:/Videos/${n}.mp4`, 'v' + n); }
      put('C:/Videos/Empty.pawproj', proj('Empty', { axes: { stroke: [] } }));
      put('C:/Videos/Kneading.funscript', { actions: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }] });
      const commit = (status, note, more = []) => ({ v: 1, checkpoints: [{ id: 'c1', kind: 'commit', at: now - day, status, note }, ...more] });
      put('C:/Videos/Kneading.pawhistory/index.json', commit('final', 'Ready to publish', [{ id: 'c2', kind: 'publish', at: now, version: 2, status: 'final' }]));
      put('C:/Videos/Pouncing.pawhistory/index.json', commit('wip', 'Second half is left'));
      for (const p of ['Clips/one.mp4', 'Clips/two.mp4', 'Clips/Night/three.mp4', 'Clips/Night/Late/four.mp4']) put('C:/' + p, 'a video ' + p);
      put('C:/Clips/two.funscript', { actions: [{ at: 0, pos: 0 }] });
      const root = 'C:/Library', os = await be.fileOshash('C:/Clips/one.mp4');
      put(`${root}/${os}/one.pawproj`, proj('one'));
      put(`${root}/${os}/source.json`, { v: 1, oshash: os, project: 'one.pawproj', video: { kind: 'local', path: 'C:/Clips/one.mp4' }, pack: { path: 'C:/Paw/one.paw' } });
      put(`${root}/${os}/media/one.mp4`, 'x'.repeat(3000));
      Object.assign(be, { appPaths: async () => ({ library: root, data_dir: 'C:/Data', cache_dir: 'C:/Cache' }), stashGraphql: (u, q, v) => askStash(q, v), stashThumb: async () => null, stashKeyPresent: async () => true });
      window.fill = async () => {
        await be.autosaveWrite({ session: 's1', title: 'Untitled', content: JSON.stringify(proj('Untitled')) });
        await be.autosaveWrite({ projectPath: 'C:/Videos/Stretching.pawproj', session: 's2', title: 'Stretching', content: JSON.stringify(proj('Stretching')) });
        app.settings.set('recent', [...['Kneading', 'Pouncing', 'Stretching', 'Napping', 'Empty', 'Gone'].map((n, i) => ({ path: `C:/Videos/${n}.pawproj`, name: n, kind: 'project', openedAt: now - i * day, video: `C:/Videos/${n}.mp4`, summary: summary(n), pinned: !i }))]);
        app.settings.set('library', { folders: [{ id: 'f', name: 'Series' }, { id: 'e', name: 'Nothing yet' }, { id: 'g', name: 'Clips', dir: 'C:/Clips' }, { id: 'x', name: 'Moved away', dir: 'D:/Old' }], items: [{ path: 'C:/Videos/Kneading.pawproj', kind: 'project', folder: 'f', tags: ['series'], summary: summary('Kneading') }, { path: 'C:/Videos/Gone.pawproj', kind: 'project', folder: 'f', tags: ['series'] }] });
        app.settings.set('stash.url', url);
      };
    }, stash.url);
  });
  after(async () => { await web?.close(); await stash?.close(); });

  const settle = (ms = 250) => page.waitForTimeout(ms);
  const take = async (state, within = '.home') => { for (const r of await page.evaluate((w) => window.__walk(w), within)) { const k = `${state} > ${r.el} ${r.label}`; if (!seen.has(k)) seen.set(k, { ...r, state }); } };
  const card = (n) => page.locator('[data-testid="project-card"]').filter({ hasText: n }).first();
  const row = async (id) => { await page.locator(`[data-folder="${id}"]`).click(); await settle(600); };
  /** a list a field opens */
  const options = async (state, open) => { await open.click(); await settle(200); await take(state, '.k-pop'); await page.keyboard.press('Escape'); await settle(100); };
  /** the menu that `open` shows, and each of its submenus */
  const menu = async (state, open) => {
    await open(); await settle(150); await take(state, '.k-menu');
    for (const sub of await page.locator('.k-menu [aria-haspopup=menu]').all()) { await sub.hover().catch(() => {}); await settle(350); await take(state, '.k-menu'); }
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(100);
  };
  const right = (l) => () => l.click({ button: 'right' });
  const dialog = async (state) => { await page.waitForSelector('dialog[open]'); await settle(200); await take(state, 'dialog[open]'); await page.keyboard.press('Escape'); await settle(200); };
  const shoot = async (name, locator) => {
    if (!process.env.HELP_SHOTS) return;
    await locator.hover(); await settle(80); await page.keyboard.press('F1'); await page.waitForSelector('[data-help-card]'); await settle(400);
    await page.screenshot({ path: `${process.env.HELP_SHOTS}/${name}.png` });
    await page.keyboard.press('Escape'); await settle(100);
  };

  test('nothing in it yet', async () => { await settle(500); await take('first run', '.home, header.top .tabs'); await shoot('first-folder', page.locator('[data-testid=first-choices] button').first()); });

  test('the rows, the head and the cards', async () => {
    await page.evaluate(() => fill());
    // a project open, and back: the page asks for the shell's folders once, when it is shown
    await page.locator('.home').getByRole('button', { name: 'Empty script' }).click(); await settle(300); await page.locator('[data-testid=tab-home]').click(); await settle(900);
    await menu('tab menu', right(page.locator('[data-testid=tab-doc]')));
    await take('Recent', '.home, header.top .tabs');
    await shoot('strip', card('Kneading').locator('[data-testid=card-pace]')); await shoot('badge', card('Gone').getByText('missing', { exact: true })); await shoot('recent', page.locator('[data-folder=recent]')); await shoot('pin', page.locator('[data-pin=todo]')); await shoot('chip', page.locator('[data-testid=status-filter] button').nth(3));
    for (const id of ['todo', 'all', 'lib', 'f', 'e', 'x']) { await row(id); await take(id); }
    await row('g'); await take('linked folder');
    await page.locator('[data-branch="c:/clips/night"]').click(); await settle(); await take('subfolder');
    await page.locator('.home .head input').first().fill('Kneading'); await settle(300); await take('found elsewhere');
    await page.locator('.home .head input').first().fill('');
    await row('all'); await page.evaluate(() => app.settings.set('projects.layout', 'list')); await settle(); await take('list'); await options('Sort by', page.locator('[data-testid=project-sort] .k-select')); await options('Tag', page.locator('[data-testid=tag-filter] .k-combobox-toggle')); await shoot('column', page.locator('[data-testid=list-head] button').nth(1));
    await page.evaluate(() => app.settings.set('projects.layout', 'cards')); await settle();
    await page.locator('[data-testid=folder-new]').click(); await settle(100); await take('a new folder'); await page.keyboard.press('Escape');
  });

  test('one card and several', async () => {
    await row('recent');
    for (const n of ['Kneading', 'Napping', 'Empty', 'Untitled', 'Gone']) { await card(n).locator('.nm').click(); await settle(400); await take('panel ' + n, '[data-testid=library-panel]'); }
    await card('Kneading').locator('.nm').click(); await settle(400);
    await shoot('stroke', page.locator('[data-testid=panel-stroke]')); await shoot('note', page.locator('[data-testid=library-panel] input').first()); await shoot('performers', page.locator('[data-testid=panel-details] textarea').nth(1));
    await card('Pouncing').locator('.nm').click({ modifiers: ['Control'] }); await settle(300); await take('several', '[data-testid=library-many]');
    await shoot('several', page.locator('[data-testid=library-many] h3'));
    await menu('menu of several', right(card('Kneading')));
    await row('g'); await card('one').locator('.nm').click(); await settle(400); await take('a video alone', '[data-testid=library-panel]');
  });

  test('the menus', async () => {
    for (const id of ['todo', 'recent', 'all', 'lib', 'stash', 'f', 'g']) await menu('row menu ' + id, right(page.locator(`[data-folder="${id}"]`)));
    await row('g'); await menu('subfolder menu', right(page.locator('[data-branch="c:/clips/night"]'))); await menu('menu one', right(card('one')));
    await row('recent'); for (const n of ['Kneading', 'Stretching', 'Untitled', 'Gone']) await menu('menu ' + n, right(card(n)));
    await row('f'); await menu('menu filed', right(card('Kneading'))); await menu('menu filed and gone', right(card('Gone')));
    await row('lib'); await menu('menu in the library', right(card('one')));
    await row('recent'); await card('Kneading').click({ button: 'right' }); await settle(100);
    await shoot('menu-entry', page.locator('.k-menu').getByText('Pin to top', { exact: false }).or(page.locator('.k-menu').getByText('Unpin from Recent')).first());
    await page.locator('.k-menu').getByText('Tags…').click(); await settle(300); await take('tags of a card', '.k-popover'); await page.keyboard.press('Escape');
  });

  test('Stash', async () => {
    await row('stash'); await settle(700); await take('Stash');
    await shoot('stash-filter', page.locator('[data-testid=stash-filter]').getByText('Has a script'));
    await card('Harbor').locator('.nm').click(); await settle(900); await take('a scene', '[data-testid=library-panel]');
    await shoot('rating', page.locator('[data-testid=library-panel]').getByLabel('Rating').first());
    await menu('menu of a scene', right(card('Harbor')));
    await page.locator('[data-testid=stash-filter]').getByText('By folder').click(); await settle(700); await take('Stash by folder');
    await page.locator('[data-testid=stash-folder]').first().click(); await settle(700); await take('in a Stash folder');
    await page.evaluate(() => { window.__q = app.backend.stashGraphql; app.backend.stashGraphql = async () => { throw new Error('No connection'); }; });
    await row('recent'); await row('stash'); await settle(700); await take('Stash is off');
    await page.evaluate(() => { app.backend.stashGraphql = window.__q; });
  });

  test('the settings of Stash', async () => {
    await page.evaluate(() => import('/src/features/settings/commands.js').then((m) => m.openSettingsAt(app, 'Projects & tabs'))); await settle(700);   // a project is open: its tab, with the panel
    const group = page.locator('[data-testid=stash-group]').last();
    await group.getByRole('button', { name: 'Add pair' }).click(); await group.getByRole('button', { name: 'Connect' }).click(); await settle(300); await group.getByRole('button', { name: 'Forget key' }).scrollIntoViewIfNeeded(); await settle(150);
    await take('Stash settings', '[data-testid=stash-group]'); await shoot('connect', group.getByRole('button', { name: 'Connect' }));
    await page.locator('[data-testid=tab-home]').click(); await settle(500);
  });

  test('the dialogs', async () => {
    await row('lib'); await card('one').click({ button: 'right' }); await page.locator('.k-menu').getByText('Free space…').click(); await dialog('Free space');
    await row('g'); await page.locator('[data-folder="g"]').click({ button: 'right' }); await page.locator('.k-menu').getByText('Delete folder…').click(); await dialog('Delete folder');
    await row('recent'); for (const n of ['Untitled', 'Stretching']) { await card(n).click({ button: 'right' }); await page.locator('.k-menu').getByText(/^Discard/).click(); await dialog('Discard ' + n); }
    // the windows of an open and a publish, as project.svelte.js and remove-original.js ask them
    await page.evaluate(() => { import('/src/app/remove-original.js').then((m) => m.offerRemove(app, { kind: 'local', scriptPaths: ['C:/Videos/Kneading.funscript'], paw: 'Kneading.paw', video: 'C:/Videos/Kneading.mp4', name: 'Kneading.mp4', trash: '' })); });
    await dialog('Remove the original');
    await page.evaluate(() => { const options = [['edit', 'Edit'], ['reference', 'Reference'], ['ignore', 'Ignore']].map(([value, label]) => ({ value, label })); app.choose({ title: 'Scripts beside Kneading.mp4', message: 'Edit loads a file as the points you work on.', rows: [{ label: 'Kneading.funscript', note: 'stroke', options, value: 'edit' }], choices: [{ id: 'open', label: 'Open', kind: 'primary' }, { id: 'cancel', label: 'Cancel' }] }); });
    await dialog('Scripts beside');
  });

  test('every one of them has its own answer', () => {
    const all = [...seen.values()].filter((r) => r.how !== 'bare'), poor = all.filter((r) => r.how === 'area' || r.how === 'none');
    const show = (l) => { let s = ''; for (const r of l) { if (r.state !== s) console.log(`\n== ${(s = r.state)}`); console.log(`  ${r.label} | ${r.how} | ${r.topic} | ${r.title} | ${r.place} | ${r.el}`); } };
    if (process.env.HELP_LIST === 'all') show([...seen.values()]); else if (process.env.HELP_LIST) show(poor);
    console.log(`${all.length} things: ${all.length - poor.length} have an entry of their own, ${poor.length} only their area`);
    assert.ok(all.length > 300, `walked the page (${all.length})`);
    assert.deepEqual(poor.map((r) => `${r.state} > ${r.label} (${r.el})`), []);
  });
});
