// Panels and the transport row fit what they are given, in a real browser (Playwright + headless Edge): the Points panel with a
// long "File" line, and the transport with a longer clock than 0:00.000. Skipped unless E2E=1:
//   E2E=1 node --test test/panel-fit-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'panel-fit-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root"><div id="root" style="width:330px;height:900px;display:flex;flex-direction:column"></div>
<script type="module">
import { mount, unmount } from 'svelte';
import { createMockApp } from '/dev/mock-app.js';
import SelectionPanel from '/src/features/inspector/SelectionPanel.svelte';
import NextStep from '/src/features/onboard/NextStep.svelte';
import '/src/ui/kit/theme.css';
const app = createMockApp({ doc: { axes: { stroke: [{ at: 0, pos: 4 }, { at: 400, pos: 97 }, { at: 58870, pos: 10 }] }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 60000, fps: 30 } }, keys: false });
app.project = { originOf: () => 'Written by Pawscript 0.3.0 on 2026-12-20 from A fairly long project name.pawproj' };
app.doc.files = { stroke: { path: 'C:/v/t.funscript', raw: {} } };
window.app = app;
window.hint = () => mount(NextStep, { target: document.getElementById('root'), props: { app } });
window.unhint = (c) => unmount(c);
mount(SelectionPanel, { target: document.getElementById('root'), props: { app } });
window.ready = true;
</script></body></html>`;

describe('panels fit', { skip: SKIP }, () => {
  let web;
  before(async () => {
    web = await serve([PAGE, HTML], 'dev/shell.html');
  });
  after(() => web?.close());

  test('The first-run hint row: a pane built again leaves one row, a pane gone leaves none (paw-ww27e)', { timeout: 120000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 900, height: 950 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready);
    const seen = await p.evaluate(async () => {
      const row = document.createElement('div'), n = () => row.querySelectorAll('[data-testid=onboard-hint]').length, tick = () => new Promise((r) => setTimeout(r, 50)), out = [];
      row.dataset.hintRow = ''; document.body.append(row);
      window.app.settings.set('onboard.hints', true);
      for (let i = 0; i < 3; i++) { const c = window.hint(); await tick(); out.push(n()); await window.unhint(c); await tick(); out.push(n()); }
      return out;
    });
    assert.deepEqual(seen, [1, 0, 1, 0, 1, 0]);
    await p.close();
  });

  test('Points: a long File line wraps inside the panel and cuts no name, 200 to 520 px', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 900, height: 950 } });
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready && document.querySelector('[data-testid="script-origin"]'), null, { timeout: 240000 });
    for (const w of [200, 240, 330, 520]) {
      const r = await p.evaluate(async (w) => {
        const el = document.getElementById('root'); el.style.width = w + 'px';
        await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
        const right = el.getBoundingClientRect().right;
        return { cut: [...el.querySelectorAll('dt')].filter((d) => d.scrollWidth > d.clientWidth + 1).map((d) => d.textContent),
          out: [...el.querySelectorAll('dt, dd')].filter((d) => d.scrollWidth > d.clientWidth + 1 || d.getBoundingClientRect().right > right).map((d) => d.textContent) };
      }, w);
      assert.deepEqual(r, { cut: [], out: [] }, `${w} px`);
    }
    await p.close();
  });

  test('Transport: the row fits from 360 to 1300 px in every time format, and with an hour-long video', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1600, height: 900 } });
    await p.goto(web.base + 'dev/shell.html');
    await p.waitForFunction(() => window.app?.player && document.querySelector('.tx .row'), null, { timeout: 240000 });
    const bad = await p.evaluate(async () => {
      const row = document.querySelector('.tx .row'), tx = row.closest('.tx'), frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
      const over = [], P = app.player;
      for (const [name, ms] of [['short', 60000], ['hour', 2 * 3600000]]) {
        P.durationMs = ms; P.frameCount = Math.round(ms * 60 / 1000);
        for (const fmt of ['ms', 'frames', 'tc', 'sec']) {
          P.setUi({ timeFmt: fmt }); await frame();
          for (let w = 360; w <= 1300; w += 20) {
            tx.style.width = tx.style.maxWidth = tx.style.minWidth = w + 'px'; await frame();
            const end = tx.getBoundingClientRect().right, last = [...row.querySelectorAll('button')].filter((b) => b.offsetWidth).at(-1).getBoundingClientRect().right;
            if (row.scrollWidth > row.clientWidth + 0.5 || last > end + 0.5) over.push(`${name} ${fmt} ${w}: ${Math.round(Math.max(row.scrollWidth - row.clientWidth, last - end))} px over`);
          }
        }
      }
      return over;
    });
    assert.deepEqual(bad, []);
  });

  test('Compare: its numbers follow the script after the project is closed and another one opened', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 1600, height: 900 } });
    await p.goto(web.base + 'dev/shell.html');
    await p.waitForFunction(() => window.app?.player, null, { timeout: 240000 });
    const r = await p.evaluate(async () => {
      const w = (ms) => new Promise((f) => setTimeout(f, ms)), out = [];
      const fill = () => { const s = Array.from({ length: 50 }, (_, i) => ({ at: 400 + i * 400, pos: i % 2 ? 90 : 10 })); app.doc.axes = { stroke: s }; app.doc.ghosts = [{ id: 'g', name: 'G', script: s.slice(0, 40), visible: true, source: { kind: 'tracker' } }]; };
      const show = async () => { for (let i = 0; i < 60 && !document.querySelector('.rv .rv-foot'); i++) { app.setMode('review'); app.layout.tab('left', 'review.compare'); await w(300); } await w(500); };
      const numbers = () => /Matched/.test(document.querySelector('.rv .rv-foot')?.closest('.rv').textContent ?? 'no Compare panel');
      await show(); fill(); await w(700); out.push(numbers());
      app.project.close(); for (let i = 0; i < 6; i++) { await w(300); app.dialog?.resolve?.('discard'); }
      await app.project.openVideo('C:/v/a.mp4', { force: true, mode: 'ignore' }); app.setMode('review'); app.layout.tab('left', 'review.compare'); await w(3000); app.doc.axes = { stroke: [] }; await w(600); out.push(numbers());
      fill(); await w(700); out.push(numbers());
      return out;
    });
    assert.deepEqual(r, [true, false, true]);
  });
});
