// dev/pad-drag-check.mjs -- the fusion pad by the chip's face, in the real window: a drag moves it (one undo step) and opens nothing,
// a click opens the pad, Esc puts a drag back. node dev/pad-drag-check.mjs <the sample .pawproj, as the app sees it> [picture.png]
import assert from 'node:assert/strict';
import { connectTestApp } from './cdp-connect.mjs';

const [project, shot] = process.argv.slice(2);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), chip = '[data-testid=fuse-group]';
await ev((p) => app.project.openPaths([p]), project);
await page.waitForFunction(() => app.durationMs > 1000, null, { timeout: 30000 });
await ev(() => app.commands.run('mode.track'));
await ev(() => app.player.seek(25000));
await wait(1500);
const box = await page.locator(chip).first().boundingBox();
const state = () => ev(() => ({ pad: app.doc.shots.map((s) => JSON.stringify(Object.values(s.derives || {}).map((d) => d.fuse?.pad ?? null))).join(' '), undo: app.history.undoLabel ?? null, open: !!document.querySelector('[data-testid=fuse-popover]') }));
const [x, y] = [box.x + 14, box.y + box.height / 2], before = await state();
const press = async (dx, dy, end) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 6 }); await wait(250); await end?.(); await page.mouse.up(); await wait(400); };

await press(30, -24, async () => { if (shot) await page.screenshot({ path: shot }); await page.keyboard.press('Escape'); });
assert.deepEqual(await state(), before, 'Esc: as it was');
await press(30, -24);
const after = await state();
assert.notEqual(after.pad, before.pad, 'the drag wrote the pad');
assert.equal(after.open, false, 'and opened nothing');
await ev(() => app.history.undo());
await wait(300);
assert.equal((await state()).pad, before.pad, 'one undo takes it back');
await page.locator(chip).first().click();
await wait(400);
assert.equal((await state()).open, true, 'a click still opens the pad');
await page.keyboard.press('Escape');
console.log('ok', JSON.stringify({ after: after.pad.slice(0, 200), undo: after.undo }));
await browser.close();
