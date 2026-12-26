// The Undo history panel in headless Edge (Playwright): a row click refused while a Track runs (app.undoBlock) leaves the
// highlight on the current step, and the same row works once the Track is done. Arrow keys the same.
// Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/history-panel-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'history-panel-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root"><div id="root" style="width:400px;height:600px;padding:20px;display:flex;flex-direction:column"></div>
<script type="module">
import { mount } from 'svelte';
import { createMockApp } from '/dev/mock-app.js';
import { trackingFor } from '/src/features/tracking/tracking.svelte.js';
import HistoryPanel from '/src/features/inspector/HistoryPanel.svelte';
import '/src/ui/kit/theme.css';
const app = createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 8000 }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
const toasts = []; app.toast = (m) => toasts.push(m);
const tr = trackingFor(app);
for (let i = 1; i <= 3; i++) app.transact('Bookmark ' + i, () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b' + i, at: i * 1000, name: 'b' + i }]; });
window.app = app; window.tr = tr; window.toasts = toasts;
mount(HistoryPanel, { target: document.getElementById('root'), props: { app } });
window.ready = true;
</script></body></html>`;

describe('history panel e2e', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve([PAGE, HTML]);
  });
  after(() => web?.close());

  test('a row click refused during a Track: the highlight stays on the current step, the row works after', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 900 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    const rows = p.locator('[data-testid="history"] [role="option"]');
    await rows.first().waitFor();
    const sel = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="history"] [role="option"]')].findIndex((r) => r.getAttribute('aria-selected') === 'true'));
    const index = () => p.evaluate(() => app.history.index);
    assert.deepEqual([await sel(), await index()], [3, 3]);

    await p.evaluate(() => { tr.busy = 'track'; });
    await rows.nth(1).click();
    await p.waitForTimeout(100);
    assert.equal(await index(), 3, 'refused');
    assert.match(await p.evaluate(() => toasts.at(-1)), /^Undo waits: /);
    assert.equal(await sel(), 3, 'the highlight stays on the current step');
    await p.keyboard.press('ArrowUp');
    await p.waitForTimeout(100);
    assert.deepEqual([await sel(), await index()], [3, 3], 'an arrow key is refused the same way');

    await p.evaluate(() => { tr.busy = ''; });
    await rows.nth(1).click();
    await p.waitForTimeout(100);
    assert.deepEqual([await sel(), await index()], [1, 1], 'the same row works once the Track is done');
    await p.keyboard.press('ArrowDown');
    await p.waitForTimeout(100);
    assert.deepEqual([await sel(), await index()], [2, 2]);
  });
});
