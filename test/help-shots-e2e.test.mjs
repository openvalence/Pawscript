// F1 on the Shots row, the ruler and the Shots panel (headless Edge, the real shell): the camera's word, the line at the foot, a black
// shot, the playhead, a loop's end, a shot in the list, and the rows of a cut's menu each answer for themselves.
// Skipped unless E2E=1:  E2E=1 node --test test/help-shots-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

let web, page;
before(async () => {
  if (SKIP) return;
  web = await serve('dev/shell.html');
  page = await (await web.browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  await page.goto(web.base + 'dev/shell.html?mode=scenes');
  await page.waitForSelector('[data-row="timeline.scenes"] canvas');
  await page.evaluate(async () => {
    const s = app.doc.shots[0], end = app.durationMs;
    app.transact('t', () => {
      app.doc.shots = [{ ...s, end_ms: 200000 }, { ...s, id: 's2', start_ms: 200000, end_ms: 300000, kind: 'blank' }, { ...s, id: 's3', start_ms: 300000, end_ms: end }];
      app.doc.loops = [{ id: 'l1', t0: 400000, t1: 420000, tiledTo: 480000 }];
    });
    app.player.seek(100000);
    const [{ resolve }, { loadGuide }] = await Promise.all([import('/src/features/help/resolve.js'), import('/src/features/help/guide.js')]), guide = await loadGuide();
    const at = (el, x, y) => resolve(app, guide, el, x, y).topic?.id;
    window.on = (sel) => { const el = document.querySelector(sel), b = el.getBoundingClientRect(); return at(el, b.x + b.width / 2, b.y + b.height / 2); };
    /** every topic of a row's canvas, a point each 4 x 2 px */
    window.row = (id) => { const c = [...document.querySelectorAll(`[data-row="${id}"] canvas`)].find((x) => x.clientWidth > 300), b = c.getBoundingClientRect(), out = new Set(); for (let x = 1; x < b.width; x += 4) for (let y = 1; y < b.height; y += 2) out.add(at(c, b.x + x, b.y + y)); return [...out]; };
  });
  await page.waitForTimeout(500);
});
after(() => web?.close());

test('the marks of the Shots row and of the ruler', { skip: SKIP }, async () => {
  const shots = await page.evaluate(() => row('timeline.scenes')), ruler = await page.evaluate(() => row('timeline.ruler'));
  for (const t of ['timeline#what-a-shot-is', 'timeline#correct-a-cut', 'timeline#camera-types', 'timeline#the-line-under-a-shot', 'timeline#other-signs-on-a-shot/a-black-shot', 'timeline#the-loop-bar', 'timeline#the-loop-bar/the-end-of-the-repeats']) assert.ok(shots.includes(t), `${t} in ${shots.join(', ')}`);
  for (const t of ['timeline#the-playhead', 'timeline#the-time-ruler', 'timeline#the-range']) assert.ok(ruler.includes(t), `${t} in ${ruler.join(', ')}`);
});

test('the Shots panel: a button, a line of the list, a field of a card', { skip: SKIP }, async () => {
  assert.deepEqual(await page.evaluate(() => ['.scp [data-command="track.detectScenes"]', '.scp .shot', '.scp .shot .st', '.cards [aria-label="Genital housing"]'].map(on)),
    ['timeline#detect', 'interface#shots/the-list-of-shots', 'interface#shots/baked-live-not-tracked', 'painting#characters/genital-housing']);
});

test("a cut's menu", { skip: SKIP }, async () => {
  const b = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-row="timeline.scenes"] canvas')].find((x) => x.clientWidth > 300), r = c.getBoundingClientRect(); return { x: r.x + r.width * (200000 / app.durationMs), y: r.y + 14 }; });
  await page.mouse.click(b.x, b.y, { button: 'right' });
  await page.waitForSelector('.k-menu .k-item');
  const got = await page.evaluate(() => [...document.querySelectorAll('.k-menu .k-item')].map((n) => n.dataset.help));
  assert.deepEqual([got[0], got.at(-1)], ['timeline#correct-a-cut/go-to-the-cut', 'timeline#correct-a-cut/merge-across']);
});
