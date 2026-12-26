// paw-k7fv3: the modifier card in a narrow Inspector, in headless Edge (Playwright): the starting shapes of "Over the span" are whole at
// every width the dock takes, and the handles' labels stay in the curve's box, off each other and off the handles, while one is dragged far out.
// Skipped unless E2E=1 so `npm run check` stays fast:  E2E=1 node --test test/fx-card-narrow-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'fx-card-narrow-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"><style>#root .fxe, #amp .fxe, #tie .fxe { width: auto; max-width: none; padding: 0; }</style></head>
<body class="kit-root"><div id="root" style="width:220px;margin:20px 300px"></div><div id="amp" style="width:220px;margin:20px 300px"></div><div id="tie" style="width:220px;margin:20px 300px"></div>
<script type="module">
import { mount } from 'svelte';
import { createMockApp } from '/dev/mock-app.js';
import FxEditor from '/src/features/timeline/FxEditor.svelte';
import '/src/ui/kit/theme.css';
const stroke = Array.from({ length: 16 }, (_, k) => ({ at: k * 500, pos: k % 2 ? 90 : 10 }));
const app = createMockApp({ doc: { axes: { stroke }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 8000 }],
  fx: [{ id: 'fx1', kind: 'wriggle', t0: 0, t1: 4000 }, { id: 'fx2', kind: 'amplitude', t0: 4000, t1: 8000 }, { id: 'fx3', kind: 'knotting', t0: 0, t1: 3000, params: { mode: 'single' } }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
app.toast = () => {};
mount(FxEditor, { target: document.getElementById('root'), props: { app, id: 'fx1' } });
mount(FxEditor, { target: document.getElementById('amp'), props: { app, id: 'fx2' } });
mount(FxEditor, { target: document.getElementById('tie'), props: { app, id: 'fx3' } });
window.ready = true;
</script></body></html>`;

describe('modifier card in a narrow Inspector e2e', { skip: SKIP }, () => {
  let web, p;
  before(async () => {
    web = await serve([PAGE, HTML]);
    p = await web.browser.newPage({ viewport: { width: 1000, height: 900 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
  });
  after(() => web?.close());
  const width = async (w) => { await p.evaluate((w) => { for (const id of ['root', 'amp', 'tie']) document.getElementById(id).style.width = w + 'px'; }, w); await p.waitForTimeout(100); };

  test('every choice is whole and inside the card, from the narrowest dock up', { timeout: 120000 }, async () => {
    for (const w of [168, 200, 220, 240, 280, 348]) {
      await width(w);
      const bad = await p.evaluate(() => { const R = document.getElementById('root').getBoundingClientRect().right; return [...document.querySelectorAll('.k-segmented-control')].flatMap((s) => [
        ...(s.getBoundingClientRect().right > R + 0.5 ? [`${s.getAttribute('aria-label')} runs ${Math.round(s.getBoundingClientRect().right - R)} px out`] : []),
        ...[...s.querySelectorAll('.kit-segmented-control-label')].filter((l) => l.scrollWidth > l.clientWidth).map((l) => `${l.textContent} is cut`)]).concat(document.getElementById('root').scrollWidth > document.getElementById('root').clientWidth + 1 ? ['the card runs out of the dock'] : []); });
      assert.deepEqual(bad, [], `${w} px`);
    }
  });

  test('a Tie: Fit from motion and Fit to the Machine are whole and inside the card, from the narrowest dock up', { timeout: 120000 }, async () => {
    for (const w of [168, 200, 220, 240, 280, 348]) {
      await width(w);
      const [bad, seen] = await p.evaluate(() => { const T = document.getElementById('tie'), R = T.getBoundingClientRect().right, B = [...T.querySelectorAll('button')].filter((b) => /^Fit /.test(b.textContent.trim()));
        return [B.filter((b) => b.getBoundingClientRect().right > R + 0.5 || b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim()), B.map((b) => b.textContent.trim())]; });
      assert.deepEqual([bad, seen], [[], ['Fit from motion', 'Fit to the Machine']], `${w} px`);
    }
  });

  test('at the narrowest dock every Wriggle handle has its label (paw-gmg1b)', { timeout: 60000 }, async () => {
    await width(168);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#root .k-curve .h')].filter((h) => !h.querySelector('.tag')).map((h) => h.dataset.key)), []);
  });

  test('a handle dragged far out: every label stays in the box, off the others and off the handles', { timeout: 240000 }, async () => {
    const look = () => p.evaluate(() => {
      const box = document.querySelector('#root .k-curve').getBoundingClientRect(), hs = [...document.querySelectorAll('#root .k-curve .h')], out = [];
      const tags = hs.map((h) => ({ t: h.querySelector('.tag')?.textContent, r: h.querySelector('.tag')?.getBoundingClientRect() }));
      tags.forEach(({ t, r }, i) => {
        if (!r) return out.push(`${hs[i].dataset.key} has no label`);
        if (r.left < box.left || r.top < box.top || r.right > box.right || r.bottom > box.bottom) out.push(`"${t}" out of the box`);
        for (const o of tags.slice(i + 1)) if (o.r && r.left < o.r.right - 1 && o.r.left < r.right - 1 && r.top < o.r.bottom - 1 && o.r.top < r.bottom - 1) out.push(`"${t}" on "${o.t}"`);
        for (const h of hs) { const q = h.getBoundingClientRect(), x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2; if (x > r.left && x < r.right && y > r.top && y < r.bottom) out.push(`"${t}" on the handle ${h.dataset.key}`); }
      });
      return out;
    });
    const bad = [];
    for (const w of [220, 348]) {
      await width(w);
      for (const key of ['slipEnd', 'slip', 'rate', 'from']) for (const [dx, dy] of [[0, 300], [0, -300], [260, 0], [-260, 0]]) {
        const b = await p.locator(`#root .k-curve .h[data-key="${key}"]`).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await p.mouse.move(x, y); await p.mouse.down();
        const seen = new Set();
        for (let i = 1; i <= 25; i++) { await p.mouse.move(x + (dx * i) / 25, y + (dy * i) / 25); await p.waitForTimeout(20); for (const s of await look()) seen.add(s); }
        await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(50);
        if (seen.size) bad.push(`${w} px, ${key} by ${dx},${dy}: ${[...seen].slice(0, 4).join('; ')}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});
