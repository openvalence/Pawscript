// paw-x1gb: a setting's number field (app/Prop.svelte) scrubbed away and back to where it started fires no oncommit (NumberField),
// so Prop kept its mid-drag draft and showed it over every later change of the setting (Reset all, Import, another panel).
// Real Settings panel in a browser (Playwright + Edge, its own Vite). Skipped unless E2E=1:  E2E=1 node --test test/prop-draft-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('prop draft e2e', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve('dev/shell.html');
  });
  after(() => web?.close());

  test('scrub away and back, then the setting changes elsewhere: the field shows the new value', async () => {
    const page = await web.browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`${web.base}dev/shell.html?mode=script`);
    await page.waitForFunction(() => !!window.app?.commands, null, { timeout: 60000 });
    const KEY = 'tracking.boxPoints', set = (v) => page.evaluate(([k, x]) => window.app.settings.set(k, x), [KEY, v]);
    await page.evaluate(() => window.app.commands.run('settings.open'));
    await page.locator('[data-testid="settings-panel"] input').first().fill('Points in the box');
    const field = page.locator(`[data-prop="${KEY}"] .k-number-field`).first(), input = field.locator('input');
    await field.waitFor({ timeout: 20000 });
    await field.scrollIntoViewIfNeeded();
    await set(64); await page.waitForTimeout(100);
    const v0 = await input.inputValue(), b = await field.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await field.hover(); await page.mouse.down();   // hover waits until the field takes the pointer (its section opens)
    for (let d = 2; d <= 40; d += 2) await page.mouse.move(x + d, y);   // scrub up
    const vMid = await input.inputValue();
    for (let d = 38; d >= 3; d -= 1) await page.mouse.move(x + d, y);   // and back to the start value
    const vEnd = await input.inputValue();
    await page.mouse.up();
    await set(256); await page.waitForTimeout(200);   // the same setting changed elsewhere
    assert.notEqual(vMid, v0, 'the scrub moved the value');
    assert.equal(vEnd, v0, 'the scrub ended at its start value');
    assert.equal(await input.inputValue(), '256');
  });
});
