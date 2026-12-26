// paw-xlaxt: the graphics driver restarting empties every canvas. The browser gives each one back blank ("contextrestored"), and
// nothing in the app changed, so the lanes stayed blank until a restart: now they are all drawn again.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, SKIP } from './e2e.mjs';

let S;
before(async () => { if (!SKIP) S = await serve('dev/shell.html'); }, { timeout: 300000 });
after(async () => { await S?.close(); });

// the visible 2D canvases: how many painted pixels each has
const look = () => [...document.querySelectorAll('canvas')].filter((c) => c.width && c.height && c.offsetParent && !c.dataset.gl).flatMap((c) => {
  const x = c.getContext('2d'); if (!x) return [];
  c.dataset.t ||= 'c' + Math.random();
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
  return [{ id: c.dataset.t, cls: `${c.className} in ${c.parentElement.className}`, n }];
});

for (const mode of ['script', 'track', 'review']) test(`${mode}: every canvas that had a picture has it again after its context is restored`, { skip: SKIP, timeout: 120000 }, async () => {
  const p = await S.browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto(S.base + 'dev/shell.html?mode=' + mode);
  await p.waitForFunction(() => document.querySelectorAll('canvas').length > 3);
  await p.waitForTimeout(1500);
  const was = (await p.evaluate(look)).filter((c) => c.n);
  assert.ok(was.length > 3, JSON.stringify(was));
  await p.evaluate((ids) => {
    const all = ids.map((id) => document.querySelector(`[data-t="${id}"]`)).filter(Boolean);
    for (const c of all) c.getContext('2d').reset();
    for (const c of all) c.dispatchEvent(new Event('contextrestored'));
  }, was.map((c) => c.id));
  await p.waitForTimeout(800);
  const now = Object.fromEntries((await p.evaluate(look)).map((c) => [c.id, c.n]));
  assert.deepEqual(was.filter((c) => c.id in now && !now[c.id]).map((c) => c.cls), []);
  await p.close();
});
