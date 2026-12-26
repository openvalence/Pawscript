// dev/pad-drag-check.mjs -- the fusion pad by the chip's face, in the real window: a drag moves it (one undo step) and opens nothing,
// a click opens the pad, Esc puts a drag back; the finished line follows the drag, Simplify leaves the tracked strokes live, and a Patch over the shot is said
// and muted on the row. node dev/pad-drag-check.mjs <the sample .pawproj, as the app sees it> [picture.png]
import assert from 'node:assert/strict';
import { connectTestApp } from './cdp-connect.mjs';

const [project, shot] = process.argv.slice(2);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), chip = '[data-testid=fuse-group]';
await ev((p) => app.project.openPaths([p]), project);
await page.waitForFunction(() => app.durationMs > 1000, null, { timeout: 30000 });
await ev(() => app.commands.run('mode.track'));
await ev(() => app.player.seek(25000));
await wait(6000);   // (the loops found after opening are an undo step of their own)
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
await page.keyboard.press('Escape'); await wait(300);

// owner 2026-12-26, "still not working in my app": Simplify had written a Patch over the shot, and no control of the run showed under it
const line = () => ev(() => { const s = app.doc.shots.find((q) => 25000 >= q.start_ms && 25000 < q.end_ms), p = app.script, out = []; for (let t = s.start_ms + 200; t < s.end_ms - 200; t += 50) { const k = p.findIndex((q) => q.at > t); out.push(k > 0 ? p[k - 1].pos + ((p[k].pos - p[k - 1].pos) * (t - p[k - 1].at)) / (p[k].at - p[k - 1].at) : 50); } return out; });
const off = (a, b) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length;
const moves = async (dx, dy) => { const a = await line(); await press(dx, dy); await wait(700); const b = await line(); await ev(() => app.history.undo()); await wait(700); return off(a, b); };
const free = await moves(150, 20);
assert.ok(free > 0.5, `the finished line follows the pad (${free.toFixed(2)})`);
const fx = () => ev(() => app.doc.fx.map((e) => [e.kind, !!e.muted]));
const fx0 = await fx();
await ev(() => app.commands.run('track.simplifyDetail')); await wait(500); await ev(() => app.commands.run('track.simplifyAccept')); await wait(500);
assert.deepEqual(await fx(), fx0, 'Simplify writes no Patch over tracked strokes');
await ev(() => { const s = app.doc.shots.find((q) => 25000 >= q.start_ms && 25000 < q.end_ms); app.edit('Hand', 'stroke', app.script.map((p) => (p.at > s.start_ms && p.at < s.end_ms ? { at: p.at + 3, pos: Math.min(100, p.pos + 1) } : p))); });
await wait(900);
assert.ok((await fx()).some(([k, m]) => k === 'patch' && !m), 'a hand edit of the whole shot is a Patch: ' + JSON.stringify(await fx()));
const under = await moves(150, 20), held = page.locator('[data-testid=run-patched]').first();
assert.ok(under < free / 4, `under it the pad does not show (${under.toFixed(2)})`);
assert.equal(await held.isVisible(), true, 'the row says so');
if (shot) await page.screenshot({ path: shot.replace(/(\.\w+)$/, '-held$1') });
await held.click(); await wait(900);
{ const now = await fx(); assert.ok(now.some(([k, m]) => k === 'patch' && m), 'a click mutes it: ' + JSON.stringify(now)); }
assert.equal(await held.count(), 0, 'and the button is gone');
const again = await moves(150, 20);
assert.ok(again > free / 2, `the pad shows again (${again.toFixed(2)})`);
console.log('pad on the finished line', free.toFixed(2), 'under the Patch', under.toFixed(2), 'muted', again.toFixed(2));
await page.keyboard.press('Escape');
console.log('ok', JSON.stringify({ after: after.pad.slice(0, 200), undo: after.undo }));
await browser.close();
