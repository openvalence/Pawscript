// paw-iihak: the Projects page in headless Edge: a title saved in the details panel is the card's at once, also on a card that is not in
// Recent (its title was read from the file when the page was shown, and stayed the old one until it was shown again).
// Skipped unless E2E=1:  E2E=1 node --test test/project-page-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'project-page-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root" style="margin:0"><div id="root" style="width:1400px;height:900px;display:flex"></div>
<script type="module">
import { mount, unmount } from 'svelte';
import { createMockApp, mockBackend } from '/dev/mock-app.js';
import ProjectPage from '/src/app/ProjectPage.svelte';
import '/src/ui/kit/theme.css';
const be = mockBackend(), text = (title) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: null, name: 'x.mp4', durationMs: 8000, fps: 30 }, axes: { stroke: [[500, 0], [1000, 100]] }, details: { title } });
const paths = { linked: 'C:/clips/linked.pawproj', item: 'C:/clips/item.pawproj' };
for (const [k, p] of Object.entries(paths)) be.files.set(p, text('Old ' + k));
const bare = JSON.parse(text('Bare')); bare.axes = { stroke: [] }; bare.media.path = 'C:/clips/x.mp4';
be.files.set('C:/clips/bare.pawproj', JSON.stringify(bare));
for (const p of ['W:/v/a.mp4', 'W:/v/sub/b.mp4', 'W:/v/sub/deep/c.mp4']) be.files.set(p, 'a video of a linked folder: ' + p);
const script = JSON.stringify({ actions: [{ at: 0, pos: 0 }] });
be.files.set('W:/v/sub/b.funscript', script);
const asked = (window.asked = []);
for (const k of ['readText', 'stat', 'exists']) { const f = be[k]; be[k] = (p, ...a) => { if (/^W:/.test(p)) asked.push(k + ' ' + p); return f.call(be, p, ...a); }; }
const app = createMockApp({ backend: be, keys: false, doc: {} });
const toasts = (window.toasts = []);
app.toast = (text, kind, opts) => { toasts.push({ text, kind, opts }); };
const summary = { details: { title: 'Old item' }, durationMs: 8000 };
app.settings.set('library', { folders: [{ id: 'f', name: 'Folder' }, { id: 'g', name: 'Linked', dir: 'W:/v' }], items: [{ path: paths.linked, kind: 'project', folder: 'f', tags: [] }, { path: paths.item, kind: 'project', folder: 'f', tags: [], summary }, { path: 'C:/clips/bare.pawproj', kind: 'project', folder: 'f', tags: [] }] });
app.settings.set('projects.start', location.hash.slice(1) || 'f');
window.app = app; window.be = be;
const show = () => mount(ProjectPage, { target: document.getElementById('root'), props: { app } });
let page = show();
window.remount = async () => { await unmount(page); page = show(); };
window.ready = true;
</script></body></html>`;

describe('projects page e2e', { skip: SKIP }, () => {
  let web;
  before(async () => { web = await serve([PAGE, HTML]); });
  after(() => web?.close());

  test('Save in the details panel: the card has the new title at once, its file and its library item too', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    for (const k of ['linked', 'item']) {
      const path = `C:/clips/${k}.pawproj`, card = p.locator(`[data-testid="project-card"][data-path="${path}"]`), title = p.locator('[data-testid="library-panel"] input[aria-label="Title"]');
      await card.getByText(`Old ${k}`).first().waitFor({ timeout: 20000 });
      await card.locator('.card-open').click();
      await p.waitForFunction((t) => document.querySelector('[data-testid="library-panel"] input[aria-label="Title"]')?.value === t, `Old ${k}`, { timeout: 20000 });
      await title.fill(`New ${k}`);
      await p.locator('[data-testid="panel-save"]').click();
      await p.waitForFunction((path) => /New/.test(JSON.parse(be.files.get(path)).details.title), path, { timeout: 20000 });
      await card.getByText(`New ${k}`).first().waitFor({ timeout: 3000 }).catch(() => {});
      assert.match(await card.innerText(), new RegExp(`New ${k}`), `${k}: the card`);
      assert.equal(await p.locator('[data-testid="library-panel"] .name').innerText(), `New ${k}`, `${k}: the panel's heading`);
    }
    assert.equal(await p.evaluate(() => app.settings.get('library').items.find((i) => /item/.test(i.path)).summary.details.title), 'New item');
  });

  test('a linked folder: only the scripts its walk found are read, again at a look back at the window', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } });
    await p.goto(web.base + PAGE + '#g');
    const script = (v) => p.locator(`[data-testid="project-card"][data-key$="${v}"] [data-testid="card-script"]`);
    await script('/b.mp4').getByText('b.funscript').waitFor({ timeout: 240000 });
    assert.deepEqual(await p.evaluate(() => asked.splice(0)), ['readText W:/v/sub/b.funscript']);
    await p.evaluate(() => { be.files.set('W:/v/sub/deep/c.funscript', be.files.get('W:/v/sub/b.funscript')); window.dispatchEvent(new Event('focus')); });
    await script('/c.mp4').getByText('c.funscript').waitFor({ timeout: 20000 });
    assert.deepEqual((await p.evaluate(() => asked.splice(0))).sort(), ['readText W:/v/sub/deep/c.funscript'], 'the one read before has not changed');
  });

  test('5000 videos: the page holds the cards in view alone, the arrows move the selection, and a page left and shown again is where it was (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.evaluate(() => { for (let i = 0; i < 5000; i++) be.files.set(`X:/many/v${String(i).padStart(4, '0')}.mp4`, 'v'); const l = app.settings.get('library'); app.settings.set('library', { ...l, folders: [...l.folders, { id: 'many', name: 'Many', dir: 'X:/many' }] }); });
    await p.locator('[data-folder="many"]').first().click();
    const card = p.locator('[data-testid="project-card"]'), at = () => p.evaluate(() => [document.querySelector('[data-testid="project-cards"] .k-scroll-viewport').scrollTop, document.querySelector('.card.selected')?.dataset.key.slice(-8, -4)]);
    await p.locator('[data-key="x:/many/v0000.mp4"]').waitFor({ timeout: 30000 });
    assert.ok(await card.count() < 80, 'cards in the page: ' + await card.count());
    await p.locator('[data-key="x:/many/v0001.mp4"]').click();
    await p.keyboard.press('ArrowRight');
    assert.equal((await at())[1], '0002');
    await p.keyboard.press('End');
    await p.waitForFunction(() => document.querySelector('.card.selected')?.dataset.key.includes('4999'), null, { timeout: 5000 });
    const [y] = await at();
    assert.ok(y > 10000);
    await p.evaluate(() => remount());
    await p.waitForFunction((y) => Math.abs(document.querySelector('[data-testid="project-cards"] .k-scroll-viewport').scrollTop - y) < 2, y, { timeout: 5000 });
    assert.equal((await at())[1], '4999');
    await p.locator('.head input').fill('mp4');   // a search is a new list: from its top
    await p.waitForFunction(() => document.querySelector('[data-testid="project-cards"] .k-scroll-viewport').scrollTop === 0, null, { timeout: 5000 });
    await p.locator('.head input').fill('v0012');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="project-card"]').length === 1, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  });

  test('several selected: a tag, a status and a drag go to all of them, and Undo takes the tag back (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    const card = (n) => p.locator(`[data-testid="project-card"][data-path="C:/clips/${n}.pawproj"]`), n = () => p.locator('.card.selected').count();
    const file = (f) => p.evaluate((f) => { const t = be.files.get('C:/clips/' + f); return t ? JSON.parse(t) : null; }, f), panel = p.locator('[data-testid="library-many"]');
    await card('linked').getByText('Old linked').waitFor({ timeout: 20000 });
    await card('linked').click();
    await card('item').click({ modifiers: ['Control'] });
    assert.equal(await n(), 2);
    await panel.locator('input[aria-label="Add a tag to all"]').fill('night');
    await p.keyboard.press('Enter');
    await panel.locator('[data-testid="many-tags"]').getByText('night').waitFor({ timeout: 5000 });
    assert.deepEqual([(await file('linked.pawproj')).details, (await file('item.pawproj')).details], [{ title: 'Old linked', tags: ['night'] }, { title: 'Old item', tags: ['night'] }]);
    await card('item').getByText('night').waitFor({ timeout: 3000 });
    const undo = await p.evaluate(() => toasts.at(-1));
    assert.match(undo.text, /Added night to 2 videos/);
    await p.evaluate(() => toasts.at(-1).opts.action.run());
    assert.deepEqual((await file('item.pawproj')).details, { title: 'Old item' });
    await panel.getByRole('radio', { name: 'Draft' }).click();
    await panel.locator('input[aria-label="Commit note"]').fill('first pass');
    await panel.locator('[data-testid="panel-commit"]').click();
    for (const k of ['linked', 'item']) await card(k).locator('[data-testid="card-status"]').getByText('Draft').waitFor({ timeout: 5000 });
    assert.equal((await file('item.pawhistory/index.json')).checkpoints[0].note, 'first pass');
    // a drag of one selected card takes the others along
    const a = await card('item').boundingBox(), to = await p.locator('[data-folder="g"]').boundingBox();
    await p.mouse.move(a.x + 40, a.y + 40); await p.mouse.down(); await p.mouse.move(to.x + 30, to.y + 8, { steps: 6 }); await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => app.settings.get('library').items.filter((i) => i.folder === 'g').map((i) => i.path.split('/').pop()).sort()), ['item.pawproj', 'linked.pawproj']);
    await p.locator('[data-folder="g"]').click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="project-card"]').length === 5, null, { timeout: 5000 });
    // as after a click on Undo: its message goes, and the focus with it; the app's keymap has a Ctrl+A of its own
    await p.evaluate(() => { document.activeElement.blur(); document.addEventListener('keydown', (e) => { if (e.target === document.body) e.preventDefault(); }); });
    await p.keyboard.press('Control+a');
    assert.equal(await n(), 5);
    await p.keyboard.press('Escape');
    assert.equal(await n(), 0);
    assert.deepEqual(errors, []);
  });

  test('search across fields, a tag filter, and the way to where the words are found (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    const names = () => p.locator('[data-testid="project-card"]').evaluateAll((l) => l.map((e) => e.dataset.path.split('/').pop()).sort());
    await p.evaluate(() => { const l = app.settings.get('library'); app.settings.set('library', { ...l, items: l.items.map((i) => (i.path.endsWith('item.pawproj') ? { ...i, tags: ['gift'] } : i)) }); });
    await p.locator('[data-folder="all"]').click();
    const search = p.locator('.home .head input').first();
    await search.fill('old item gift');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="project-card"]').length === 1);
    assert.deepEqual(await names(), ['item.pawproj']);
    await search.fill('');
    await p.locator('[data-testid="tag-filter"] input').click();
    await p.getByRole('option', { name: 'gift' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="project-card"]').length === 1);
    await p.locator('[data-folder="g"]').click();
    await search.fill('gift');
    const there = p.locator('[data-testid="search-elsewhere"]').getByRole('button', { name: /in All projects/ });
    await there.click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="project-card"]').length === 1);
    assert.equal(await search.inputValue(), 'gift', 'the words stay');
    assert.deepEqual(errors, []);
  });

  test('To do and the subfolder tree: Final leaves To do, a subfolder lists its own videos (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    const has = (n) => p.waitForFunction((n) => document.querySelectorAll('[data-testid="project-card"]').length === n, n, { timeout: 8000 });
    const count = () => p.locator('[data-testid="project-card"]').count();
    await p.locator('[data-folder="todo"]').click();
    await p.locator('[data-path="C:/clips/item.pawproj"]').waitFor({ timeout: 8000 });
    await p.locator('[data-testid="project-card"].plain').first().waitFor({ timeout: 8000 });
    const n = await count();
    await p.locator('[data-path="C:/clips/item.pawproj"]').click();
    await p.locator('[data-testid="panel-status"]').getByRole('radio', { name: 'Final' }).click();
    await p.locator('[data-testid="panel-commit"]').click();
    await has(n - 1);
    assert.equal(await p.locator('[data-path="C:/clips/item.pawproj"]').count(), 0);
    await p.locator('[data-folder="g"]').click();
    await p.locator('[data-branch="w:/v/sub"]').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="view-name"]').textContent === 'sub');
    const paths = await p.locator('[data-testid="project-card"]').evaluateAll((l) => l.map((e) => e.dataset.path));
    assert.ok(paths.length && paths.every((x) => x.startsWith('W:/v/sub/')), String(paths));
    await p.locator('[data-testid="folder-crumbs"]').getByRole('button', { name: 'Linked' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="project-card"]').length > n, paths.length);
    assert.deepEqual(errors, []);
  });

  test('list view: the same cards and selection as rows, a column sorts, and the size of the cards changes how many fit (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1920, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    const perRow = () => p.locator('[data-testid="project-card"]').evaluateAll((l) => l.filter((e) => Math.abs(e.getBoundingClientRect().top - l[0].getBoundingClientRect().top) < 2).length);
    await p.locator('[data-folder="f"]').click();
    await p.locator('[data-path="C:/clips/item.pawproj"]').click();
    const wide = await perRow();
    await p.evaluate(() => app.settings.set('projects.cardSize', 400));
    await p.waitForTimeout(100);
    assert.ok((await perRow()) < wide || wide === 1);
    await p.getByRole('radio', { name: 'List' }).click();
    await p.locator('[data-testid="list-head"]').waitFor({ timeout: 5000 });
    assert.equal(await perRow(), 1);
    assert.equal(await p.locator('.card.selected').getAttribute('data-path'), 'C:/clips/item.pawproj');
    assert.ok(await p.locator('[data-testid="card-pace"]').first().isVisible(), 'the strip is in the list too');
    const names = () => p.locator('.card .nm').allInnerTexts(), up = await names();
    await p.locator('[data-testid="list-head"]').getByRole('button', { name: 'Title' }).click();
    await p.waitForTimeout(100);
    assert.deepEqual(await names(), up.reverse());
    assert.deepEqual(errors, []);
  });

  test('nothing in it yet: adding a folder is offered first; a folder dropped on the window is linked and shown; Space plays (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.evaluate(() => { app.settings.set('recent', []); app.settings.set('library', { folders: [], items: [] }); });
    await p.locator('[data-testid="first-choices"]').getByRole('button', { name: /Add a folder/ }).waitFor({ timeout: 8000 });
    await p.evaluate(async () => { const m = await import('/src/app/ProjectPage.svelte'); m.linkDirs(app, ['W:/v']); });
    await p.waitForFunction(() => document.querySelector('[data-testid="view-name"]').textContent === 'v', null, { timeout: 8000 });
    await p.locator('[data-testid="project-card"]').first().click();
    await p.locator('[data-testid="panel-video"]').waitFor({ timeout: 8000 });
    await p.evaluate(() => { window.played = 0; document.querySelector('[data-testid="panel-video"]').play = async () => { window.played++; }; });
    await p.keyboard.press('Space');
    assert.equal(await p.evaluate(() => window.played), 1);
    assert.deepEqual(errors, []);
  });

  test('a double-click in a narrow window opens the card its first click was on, though the panel moves the cards (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1028, height: 749 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.evaluate(() => { for (let i = 0; i < 9; i++) be.files.set(`X:/nine/n${i}.mp4`, 'v'); const l = app.settings.get('library'); app.settings.set('library', { ...l, folders: [...l.folders, { id: 'nine', name: 'Nine', dir: 'X:/nine' }] }); window.opened = []; const o = async (l) => { window.opened.push(...l); }; if (app.tabs) app.tabs.open = o; app.project = { ...app.project, openPaths: o }; });
    await p.locator('[data-folder="nine"]').first().click();
    for (const i of [2, 1]) {
      const card = p.locator(`[data-key="x:/nine/n${i}.mp4"]`);
      await card.waitFor({ timeout: 8000 }); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      await card.dblclick();
      await p.waitForFunction(() => window.opened.length, null, { timeout: 5000 });
      assert.deepEqual(await p.evaluate(() => window.opened.splice(0)), [`X:/nine/n${i}.mp4`]);
    }
  });

  test('a Stash that answers late: the project\'s details are there at once, what is typed stays, and only that goes to the scene (paw-sazt9)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.evaluate(() => {
      be.files.set('W:/v/a.pawproj', be.files.get('C:/clips/item.pawproj'));
      const scene = { id: '7', title: 'Scene title', details: 'From Stash', date: '2026-01-02', rating100: 80, studio: { id: '1', name: 'Kite Room' }, performers: [], tags: [] };
      const gate = new Promise((r) => { window.answer = r; });
      window.sent = [];
      be.fileOshash = async () => 'abc';
      be.stashGraphql = async (url, q, v) => {
        if (/sceneUpdate/.test(q)) { window.sent.push(v.input); return { sceneUpdate: { id: '7' } }; }
        if (/findFiles/.test(q)) { await gate; return { findFiles: { files: [{ id: '1', path: '/a.mp4', basename: 'a.mp4', size: 1, fingerprints: [{ type: 'oshash', value: 'abc' }], scenes: [{ id: '7' }] }] } }; }
        if (/findScene\(/.test(q)) return { findScene: scene };
        return {};
      };
      app.settings.set('stash.url', 'http://127.0.0.1:9');
    });
    await p.locator('[data-folder="g"]').first().click();
    const card = p.locator('[data-testid="project-card"][data-path="W:/v/a.pawproj"]'), panel = p.locator('[data-testid="library-panel"]');
    await card.locator('.card-open').click();
    await panel.locator('input[aria-label="Title"]').waitFor({ timeout: 5000 });
    assert.match(await panel.innerText(), /Asking Stash/);
    await panel.locator('input[aria-label="Title"]').fill('Typed early');
    await p.evaluate(() => answer());
    await panel.locator('input[aria-label="Studio"]').waitFor({ timeout: 5000 });
    assert.deepEqual(await p.evaluate(() => ['Title', 'Studio', 'Description'].map((l) => document.querySelector(`[data-testid="library-panel"] [aria-label="${l}"]`).value)), ['Typed early', 'Kite Room', 'From Stash']);
    // another card and back: the draft holds what was typed alone
    await p.keyboard.press('Escape');
    await p.locator('[data-key="w:/v/sub/b.mp4"]').click(); await card.locator('.card-open').click();
    await panel.locator('input[aria-label="Studio"]').waitFor({ timeout: 5000 });
    await panel.locator('[data-testid="panel-save"]').click();
    await p.waitForFunction(() => window.sent.length, null, { timeout: 5000 });
    assert.deepEqual(await p.evaluate(() => window.sent), [{ id: '7', title: 'Typed early' }]);
  });

  test('a script with no points says so instead of an empty box (paw-oyvb2)', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1400, height: 900 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.locator('[data-testid="project-card"][data-path="C:/clips/bare.pawproj"] .card-open').click();
    await p.locator('[data-testid="panel-stroke-none"]').waitFor({ timeout: 20000 });
    assert.equal(await p.locator('[data-testid="panel-stroke"]').count(), 0);
  });
});
