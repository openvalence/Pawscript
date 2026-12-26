// The curve editor's numeric twins (kit CurveEditor) in the real FxEditor (Playwright + Edge headless): a twin scrubbed away
// and back to its start value fires no NumberField oncommit, yet its release closes the modifier's undo group, so later
// edits are their own steps and mark the document unsaved.
// Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/fx-twin-scrub-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'fx-twin-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root"><div id="root" style="width:400px;padding:20px"></div>
<script type="module">
import { mount } from 'svelte';
import { createMockApp } from '/dev/mock-app.js';
import FxEditor from '/src/features/timeline/FxEditor.svelte';
import '/src/ui/kit/theme.css';
const app = createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 8000 }],
  fx: [{ id: 'fx1', kind: 'shape', t0: 0, t1: 4000 }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
app.toast = () => {};
app.history.markSaved();
window.app = app;
mount(FxEditor, { target: document.getElementById('root'), props: { app, id: 'fx1' } });
window.ready = true;
</script></body></html>`;

describe('fx twin scrub e2e', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve([PAGE, HTML]);
  });
  after(() => web?.close());

  test('a twin scrubbed there and back: the release closes the group', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 900 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.getByRole('button', { name: /Show numbers/ }).first().click();
    const field = p.locator('.k-curve-twins .k-number-field').first();
    await field.waitFor();
    const v0 = await field.locator('input').getAttribute('aria-valuenow');
    const b = await field.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down();
    for (const dx of [10, 20, 40, 20, 10, 3]) { await p.mouse.move(x + dx, y); await p.waitForTimeout(30); }
    const mid = await p.evaluate(() => !!app._history.open);
    await p.mouse.up();
    await p.waitForTimeout(200);
    assert.equal(mid, true, 'the scrub opened the group');
    assert.equal(await field.locator('input').getAttribute('aria-valuenow'), v0, 'the scrub ended at its start value');
    assert.equal(await p.evaluate(() => app._history.open?.label ?? null), null, 'the release closes the group');
    const later = await p.evaluate(() => {
      app.edit('Add point', 'stroke', [{ at: 1000, pos: 20 }]);
      return { dirty: app.doc.dirty, last: app.history.entries.at(-1)?.label };
    });
    assert.deepEqual(later, { dirty: true, last: 'Add point' }, 'a later edit is its own step and unsaved');
  });

  test('a twin scrub canceled by the system (pointercancel) where it began: the group closes too', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 900 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.getByRole('button', { name: /Show numbers/ }).first().click();
    const field = p.locator('.k-curve-twins .k-number-field').first();
    await field.waitFor();
    const b = await field.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down();
    for (const dx of [10, 20, 40, 20, 10, 3]) { await p.mouse.move(x + dx, y); await p.waitForTimeout(30); }
    assert.equal(await p.evaluate(() => !!app._history.open), true, 'the scrub opened the group');
    // a pen lifted out of range, a touch taken by the system: the field ends its gesture on pointercancel
    await field.evaluate((el) => el.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true })));
    await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => app._history.open?.label ?? null), null, 'the cancel closes the group');
    await p.mouse.up();
  });
});
