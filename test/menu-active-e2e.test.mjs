// paw-t992h: MenuList's onactive reaches submenu rows (the source chip's part measures preview on hover): the row under the
// pointer in an open submenu is reported, its opener when the pointer leaves the submenu's rows, null when the menu closes.
// In headless Edge (Playwright). Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/menu-active-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'menu-active-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root"><button id="b" style="margin:20px">open</button>
<script type="module">
import { showContextMenu } from '/src/ui/kit/contextmenu.js';
import '/src/ui/kit/theme.css';
window.seen = [];
const items = [{ label: 'Flow', run() {} }, { label: 'Hips', items: [{ label: 'Position', run() {} }, { label: 'Angle', run() {} }] }, { label: 'Off', disabled: true, run() {} }];
document.getElementById('b').onclick = (e) => showContextMenu(e.currentTarget, items, { onactive: (it) => seen.push(it?.label ?? null) });
window.peeky = (e) => showContextMenu(e, [{ label: 'Plain', run() {} }, { label: 'Top', peek: {}, run() {} }, { label: 'Off', peek: {}, disabled: true, run() {} }, { label: 'Parts', items: [{ label: 'Tip', peek: {}, run() {} }, { label: 'More', run() {} }] }], { onactive() {} });
window.typed = (e) => showContextMenu(e, [...items.slice(0, 2), { label: 'Moment', search: 'only', items: [{ label: 'Spurt', run: () => seen.push('ran Spurt') }] }], { search: true });
// paw-c37q2: a tall list hanging from the last of three rows, opened at a point
window.tall = (x, y) => showContextMenu({ x, y }, ['One', 'Two', 'Three'].map((label) => ({ label, items: Array.from({ length: 20 }, (_, k) => ({ label: label + " " + k, run() {} })) })), {});
// paw-bmkym: a menu that is typed into: s finds 20 rows, sa 5, sam 1
window.finds = (x, y) => showContextMenu({ x, y }, ['One', 'Two', 'Three', 'Four'].map((label, i) => ({ label, items: Array.from({ length: 5 }, (_, k) => ({ label: (i ? 's' : k ? 'sa' : 'sam') + ' row that is longer than the menu ' + k, run() {} })) })), { search: true });
window.ready = true;
</script></body></html>`;

describe('menu onactive e2e', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve([PAGE, HTML]);
  });
  after(() => web?.close());

  test('a row for the search only is not in the menu, and typing finds it', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    await p.evaluate(() => typed(document.getElementById('b')));
    const rows = () => p.locator('.k-item').allInnerTexts();
    assert.deepEqual((await rows()).map((x) => x.trim()), ['Flow', 'Hips']);
    await p.keyboard.type('spu');
    assert.match((await rows()).join('|'), /^Spurt\s+Moment$/);
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => seen.at(-1)), 'ran Spurt');
  });

  test('a row that previews makes the menu see-through where it stands, its own row solid; any other row brings it back', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    await p.evaluate(() => peeky(document.getElementById('b')));
    const row = (t) => p.locator('.k-item', { hasText: t }).first();
    // each panel: its background's alpha and its place
    const look = async () => { await p.waitForTimeout(400); return p.evaluate(() => [...document.querySelectorAll('.k-menu')].map((m) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(m).backgroundColor; c.fillRect(0, 0, 1, 1); const r = m.getBoundingClientRect(); return { a: c.getImageData(0, 0, 1, 1).data[3] / 255, x: r.x, y: r.y, on: [...m.children].filter((x) => x.dataset.active).map((x) => getComputedStyle(x).opacity) }; })); };
    await row('Plain').hover(); const solid = await look();
    await row('Top').hover(); const glass = await look();
    assert.ok(solid[0].a > 0.9 && glass[0].a < 0.4, `${solid[0].a} -> ${glass[0].a}`);
    assert.deepEqual([glass[0].x, glass[0].y, glass[0].on], [solid[0].x, solid[0].y, ['1']]);
    await row('Off').hover(); assert.ok((await look())[0].a > 0.9, 'a row that cannot be picked previews nothing');
    await row('Parts').hover(); await row('Tip').hover();
    assert.ok((await look()).every((m) => m.a < 0.4), 'the submenu and the menu it hangs from');
    await row('More').hover(); assert.ok((await look()).every((m) => m.a > 0.9));
  });

  test('paw-c37q2: a diagonal across the other rows into a tall submenu keeps it, on either side, however slow; straight up takes the next row at once', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const at = (t) => p.locator('.k-item', { has: p.locator(`.k-item-label:text-is("${t}")`) }).boundingBox();
    const open = () => p.evaluate(() => document.querySelector('.k-item[aria-expanded=true] > .k-item-label')?.textContent);
    for (const [side, x] of [['right', 100], ['left', 600]]) for (const [pace, px] of [['slow', 1], ['fast', 40]]) for (const start of [0.2, 0.5, 0.9]) {
      await p.evaluate((x) => tall(x, 480), x);
      const r = await at('Three'), a = [Math.round(r.x + r.width * start), Math.round(r.y + r.height / 2)];
      await p.mouse.move(a[0] - 3, a[1] - 5); await p.mouse.move(...a, { steps: 4 });
      const to = await at('Three 2'), b = [Math.round(to.x + to.width * (side === 'left' ? 0.6 : 0.4)), Math.round(to.y + to.height / 2)];
      assert.equal(b[0] > a[0], side === 'right', `the list is on the ${side}`);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / px);
      for (let i = 1; i <= n; i++) await p.mouse.move(Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n));
      assert.equal(await open(), 'Three', `${side}, ${pace}, from ${start}`);
      assert.equal(await p.evaluate(() => document.querySelector('.k-menu .k-menu > .k-item[data-active] > .k-item-label')?.textContent), 'Three 2');
      await p.mouse.move(...a, { steps: 6 });
      const two = await at('Two');
      for (let y = a[1] - 1; y >= two.y + two.height / 2; y--) await p.mouse.move(a[0], y);
      assert.equal(await open(), 'Two', `${side}: straight up, without a wait`);
      await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    }
  });

  test('paw-bmkym: typing in a menu never moves it: the side and the edges it opened on stay, a long list scrolls in the room there is', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const at = () => p.evaluate(() => { const m = document.querySelector('.k-menu'), r = m.getBoundingClientRect(); return { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), side: m.dataset.side, rows: m.querySelectorAll('.k-item').length, cut: [...m.querySelectorAll('.k-item-label')].some((l) => l.scrollWidth > l.clientWidth), scrolls: m.scrollHeight > m.clientHeight + 1 }; });
    for (const [x, y, edges] of [[200, 350, ['top', 'left']], [520, 350, ['top', 'left']], [780, 350, ['top', 'right']], [200, 580, ['bottom', 'left']], [200, 500, ['bottom', 'left']]]) {
      await p.evaluate(([x, y]) => finds(x, y), [x, y]);
      // it slides in; then its edges as of every painted frame
      await p.evaluate(async () => { const m = document.querySelector('.k-menu'); await Promise.all(m.getAnimations().map((a) => a.finished)); window.painted = new Set(); const see = () => { const r = m.getBoundingClientRect(); if (m.isConnected) { painted.add([r.top, r.bottom].map(Math.round).join()); requestAnimationFrame(see); } }; see(); });
      const was = await at(), rows = [];
      for (const k of ['s', 'a', 'm', 'Backspace', 'Backspace', 'Backspace']) {
        await p.keyboard.press(k); await p.waitForTimeout(80);
        const now = await at(); rows.push(now.rows);
        assert.deepEqual([now.side, ...edges.map((e) => now[e])], [was.side, ...edges.map((e) => was[e])], `${x},${y} after ${k} (${now.rows} rows)`);
        assert.ok(now.top >= 8 && now.bottom <= 592 && now.left >= 8 && now.right <= 792, `${x},${y} after ${k}: in the window`);
        assert.ok(!now.cut, `${x},${y} after ${k}: the names whole`);
        if (now.rows === 20 && y === 350) assert.ok(now.scrolls);
      }
      assert.deepEqual(rows, [20, 5, 1, 5, 20, 4]);
      const kept = await p.evaluate((k) => [...new Set([...painted].map((s) => s.split(',')[k]))], edges[0] === 'top' ? 0 : 1);
      assert.deepEqual(kept, [String(was[edges[0]])], `${x},${y}: not for one frame`);
      await p.keyboard.press('Escape');
    }
  });

  test('submenu rows fire onactive; the opener when back on it; null on close', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const last = () => p.evaluate(() => seen.at(-1));
    const row = (label) => p.locator('.k-item', { hasText: label }).first();
    await p.click('#b');
    await row('Flow').hover();
    await p.waitForTimeout(50);
    assert.equal(await last(), 'Flow');
    await row('Hips').hover();
    await row('Position').waitFor();
    await p.waitForTimeout(50);
    assert.equal(await last(), 'Hips', 'the opener');
    await row('Position').hover();
    await p.waitForTimeout(50);
    assert.equal(await last(), 'Position', 'a submenu row is reported');
    await row('Angle').hover();
    await p.waitForTimeout(50);
    assert.equal(await last(), 'Angle');
    await p.keyboard.press('ArrowLeft');   // back to the opener: the submenu closes
    await p.waitForTimeout(50);
    assert.equal(await last(), 'Hips');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(50);
    assert.equal(await last(), null, 'closed: nothing is under the pointer');
    // the button's second click closes it (no onclose then): still null
    await p.click('#b');
    await row('Flow').hover();
    await p.waitForTimeout(50);
    await p.click('#b');
    await p.waitForTimeout(50);
    assert.equal(await last(), null);
  });
});
