// dev/card-walk.mjs -- paw-bmlb6.5: every kind of modifier through its card and the stroke lane with real mouse events: amount, a handle of its curve, a
// dot over the span, every Nth stroke, one driver, the lane's amount pill; each is one undo step; Ctrl+Z back to where it was. Then a staged
// Pull out, its actions counted, and the menus. In your test instance (CDP_* env), else on dev/shell.html headless (dev/card-look-page.mjs).
//   node dev/card-walk.mjs <out dir> [kinds] [clip on the app's machine]
import { mkdirSync } from 'node:fs';
import { openLook } from './card-look-page.mjs';

const ALL = 'wriggle,bumping,flick,slap,shudder,grind,tremolo,throbbing,winking,shape,smooth,speedLimit,amplitude,offset,extremes,double,halve,timeShift,humanize,midpoints,turnsOnly,knotting,tie,untie,insertion,pullout,orgasm,spurt,throb,wink,nudge';
const [out = '.', kinds = ALL, clip] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { page, ev, setup, addFx, dock, box, laneBox, errs, close } = await openLook('1600x1000@1');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('  FAIL', m); } return c; };
const wait = (ms) => page.waitForTimeout(ms);
if (clip) { await ev((c) => window.app.project.openVideo(c, { force: true }), clip); await page.waitForFunction(() => window.app.doc.media, null, { timeout: 60000 }); await wait(1500); }
await setup(true);
await dock(330);
const fx = () => ev(() => JSON.stringify(window.app.doc.fx)), me = () => ev(() => window.app.doc.fx.find((e) => e.id === 'look')), steps = () => ev(() => (window.app.history?.entries ?? window.app._history?.entries).length);
const at = async (sel, fx = 0.5, fy = 0.5) => { await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); const r = await box(sel); return r && [r.x + r.width * fx, r.y + r.height * fy]; };
const drag = async (a, dx, dy, n = 6) => { await page.mouse.move(...a); await wait(60); await page.mouse.down(); for (let k = 1; k <= n; k++) { await page.mouse.move(a[0] + (dx * k) / n, a[1] + (dy * k) / n); await wait(25); } await page.mouse.up(); await wait(160); };
/** One edit: it changes the modifier, as one undo step. */
const edit = async (what, run, test = () => true) => {
  for (const x of await page.locator('.k-toast button').last().all()) await x.click({ timeout: 1000 }).catch(() => {});   // a toast (the autosave's) lies over the Inspector
  const a = await fx(), n = await steps();
  await run();
  const b = await fx(), m = await steps(), e = await me();
  if (!ok(a !== b, `${what}: nothing changed`)) { await page.screenshot({ path: `${out}/fail-${what.replace(/\W+/g, '-')}.png` }); throw new Error(what); } ok(m === n + 1, `${what}: ${m - n} undo steps`); ok(test(e), `${what}: ${JSON.stringify({ ...e, mask: undefined }).slice(0, 220)}`);
};
const H = () => ev(() => window.__modHandles), pill = async (id) => { const L = await laneBox(), q = (await H()).at.find((x) => x.id === id), c = await box('canvas.mods'); return q && L && [c.x + q.x, c.y + q.y]; };

for (const kind of (kinds || ALL).split(',')) {
  await addFx(kind);
  const start = await fx(), n0 = await steps(), has = (s) => page.locator(s).count();
  console.log(kind);
  ok(await has('[data-testid="fx-card"]'), 'no card');
  if (await has('[data-testid="fx-amount"]')) await edit('amount', async () => { const r = await at('[data-testid="fx-amount"] .t'); await drag(r, -60, 0); });
  if (kind === 'wriggle') await edit('amount typed', async () => { await page.mouse.click(...(await at('[data-testid="fx-amount"] .val'))); await wait(80); await page.keyboard.type('80'); await page.keyboard.press('Enter'); await wait(120); }, (e) => Math.abs((e.params.envPeak ?? 1) - 0.8) < 0.01);
  if (await has('[data-testid="fx-path"]')) await edit('path dot', async () => { const r = await at('[data-testid="fx-path"] .d:nth-of-type(2)'); await drag(r, 20, -30); }, (e) => e.params.path?.length >= 2);
  else if (await has('.k-curve .h')) await edit('curve handle', async () => { const was = await fx(); for (const d of [24, -24, 90]) { await drag(await at('.k-curve .h'), d, d); await wait(80); if ((await fx()) !== was) break; } }); // one at its limit goes the other way
  if (await has('[data-testid="fx-env"]')) {
    await edit('dot over the span', async () => { const r = await at('[data-testid="fx-env"]', 0.4, 0.5); await drag(r, 0, 12); }, (e) => e.env?.length === 3);
    await edit('dot removed', async () => { const r = await at('[data-testid="fx-env"] .d:nth-of-type(2)'); await page.mouse.dblclick(...r); await wait(200); }, (e) => e.env?.length === 2);
    await edit('Swell', async () => { await page.locator('.over').getByText('Swell', { exact: true }).click(); await wait(200); }, (e) => e.env?.length === 5);
  }
  if (await has('[data-fold="only"]')) {
    await edit('every Nth', async () => { const r = await at('[data-testid="only-every"] .t'); await drag(r, 24, 0); }, (e) => e.only?.every >= 2);
    await edit('first stroke', async () => { for (const u of [0.3, 0.42, 0.55]) { const was = (await me()).only.first, r = await at('[data-testid="only-strip"]', u); await page.mouse.click(...r); await wait(200); if ((await me()).only.first !== was) break; } }, (e) => e.only?.first > 0);
  }
  if ((await has('[data-testid="fx-drive-add"]')) && !(await page.locator('[data-testid="fx-drive-add"]').isDisabled())) {
    await edit('driver', async () => {
      await page.locator('[data-testid="fx-drive-add"]').scrollIntoViewIfNeeded(); await page.locator('[data-testid="fx-drive-add"]').click(); await wait(200);
      if (!(await page.getByText('Stroke speed', { exact: true }).count())) { await page.locator('.k-item-chev svg').first().hover(); await wait(400); }
      await page.screenshot({ path: `${out}/menu-drive.png` });
      await page.getByText('Stroke speed', { exact: true }).last().click({ timeout: 4000 }).catch((e) => ok(false, e.message.split('\n')[0])); await wait(250);
    }, (e) => Object.values(e.drive ?? {})[0]?.src === 'speed');
    await edit('driver range', async () => { const r = await at('[data-testid="drive-range"] .t:last-of-type'); await drag(r, 24, 0); }, (e) => Object.values(e.drive ?? {})[0]?.hi > 1.75);
  }
  const p = await pill('master');
  if (p) {
    await page.mouse.move(p[0], p[1]); await wait(150);
    ok(/drag it/.test(await page.locator('[data-testid="status-hint"]').textContent().catch(() => '')), 'no hint in the status bar');
    await edit('lane amount', () => drag(p, 0, 12));
  }
  const said = (await H()).labels ?? [];
  ok(said.every((a, i) => said.every((b, j) => i === j || a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0)), 'labels overlap');
  await page.mouse.move(900, 300);
  await page.screenshot({ path: `${out}/walk-${kind}.png` });
  const n1 = await steps();
  await ev(() => document.activeElement?.blur?.());
  for (let k = n1; k > n0; k--) { await page.keyboard.press('Control+z'); await wait(40); }
  await wait(120);
  ok((await fx()) === start, `undo ${n1 - n0} steps: ${(await fx()).slice(0, 200)} | ${start.slice(0, 200)}`);
}

// a staged Pull out on the lane: out, hold halfway, out
await addFx('pullout');
await ev(() => window.app.setView({ start: 14500, span: 11000 })); await wait(300);
{
  let acts = 0;
  const n0 = await steps(), dot = async (i) => pill(`dot${i}`), Y = async (pos) => { const c = await box('canvas.mods'); return c.y + 10 + (1 - pos / 100) * (c.height - 20); }, X = async (t) => { const c = await box('canvas.mods'); return c.x + ((t - 14500) / 11000) * c.width; };
  const go = async (i, t, pos) => { const a = await dot(i); await drag(a, (await X(t)) - a[0], (await Y(pos)) - a[1], 10); acts++; };
  console.log('staged pull out from', JSON.stringify((await H()).at.filter((q) => q.id.startsWith('dot')).map((q) => q.id)));
  await go(1, 18200, 50); await go(2, 20800, 52);
  const e = await me();
  console.log(`staged pull out: ${acts} actions, ${(await steps()) - n0} undo steps, path ${JSON.stringify(e.params.path)}`);
  await page.mouse.move(900, 300); await wait(200);
  const L = await laneBox(); await page.screenshot({ path: `${out}/staged-pullout.png`, clip: L });
  // a dot from a click on the line, taken away by a double-click; the menus
  const a = await dot(1), b = await dot(2), mid = [(a[0] + b[0]) / 2, 0]; mid[1] = (a[1] + b[1]) / 2;
  await edit('click on the line', async () => { await page.mouse.click(...mid); await wait(250); }, (x) => x.params.path.length === e.params.path.length + 1);
  await edit('double-click a dot', async () => { await wait(400); await page.mouse.dblclick(...(await dot(2))); await wait(300); }, (x) => x.params.path.length === e.params.path.length);
  await page.mouse.click(...(await dot(1)), { button: 'right' }); await wait(300);
  await page.screenshot({ path: `${out}/menu-dot.png` });
  await edit('As tracked here', async () => { await page.getByText('As tracked here', { exact: true }).click(); await wait(250); }, (x) => x.params.path.some((d, i) => i && d[1] === null));
  await page.mouse.click(...(await dot(1)), { button: 'right' }); await wait(300);
  await edit('Follow the motion again', async () => { await page.getByText('Follow the motion again', { exact: true }).click(); await wait(250); }, (x) => !x.params.path);
}
// the same card in the popover of a double-click on the row; its curve builds the Orgasm up in one step (dev/mods-e2e.mjs had this)
await addFx('orgasm');
{
  const r = await box('[data-tl-lane="actions"]');
  await page.mouse.dblclick(r.x + r.width * 0.5, r.y + r.height / 2); await wait(600);
  if (ok(await page.locator('[data-testid="mark-fx-pop"] [data-testid="fx-card"]').count(), 'no card in the popover')) await edit('popover: first dot down', async () => { await drag(await at('[data-testid="mark-fx-pop"] [data-testid="fx-env"] .d'), 0, 40); }, (e) => e.env?.[0]?.[1] < 0.5);
  await page.screenshot({ path: `${out}/popover.png` });
  await page.keyboard.press('Escape');
}
// the card's own menu, and several selected
await addFx('wriggle');
await page.locator('[data-testid="fx-more"]').click(); await wait(300);
await page.screenshot({ path: `${out}/menu-card.png` });
await page.keyboard.press('Escape');
await addFx('amplitude', {}, [{ kind: 'smooth', t0: 14500, t1: 20000 }, { kind: 'amplitude', t0: 24000, t1: 27000 }]);
await ev(async () => { const m = window.__pawDev?.tl ?? (await import('/src/features/timeline/state.svelte.js')).tl; m.markSel = ['mk', 'mo0', 'mo1']; }); await wait(300);
await edit('amount of three', async () => { const r = await at('[data-testid="fx-amount"] .t'); await drag(r, -80, 0); });
ok(await ev(() => window.app.doc.fx.every((e) => (e.params.envPeak ?? 1) < 0.9)), `all three: ${await fx()}`);
await page.screenshot({ path: `${out}/several.png` });
console.log(errs.length ? `page errors: ${errs.join(' | ').slice(0, 500)}` : 'no page errors', bad ? `${bad} FAILED` : 'all ok');
await close();
process.exit(bad || errs.length ? 1 : 0);
