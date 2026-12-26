// dev/card-look.mjs -- paw-bmlb6.5: the modifier card (Inspector) and the stroke lane's handles, shot for every kind over generated strokes.
// In your Tauri test instance (the CDP_* env dev/test-app.mjs prints), else on dev/shell.html in a headless browser (a Vite server of its own).
//   OPEN=1: the folded rows open, with a stack and a driver; LANE=60: the lane's height; VIEW=start,span (ms)
//   node dev/card-look.mjs <out dir> [name=before] [kinds=wriggle,pullout,...] [widths=280,330,450] [lane=1]
import { mkdirSync } from 'node:fs';
import { openLook } from './card-look-page.mjs';

const [out = '.', name = 'look', kinds = 'wriggle,pullout,throbbing,shape,amplitude,orgasm,smooth', widths = '330', lane = '1', size = '1600x1000@1'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { page, ev, close, setup, addFx, insp, laneBox, dock, laneTall } = await openLook(size);
await setup(!!process.env.OPEN);
if (process.env.LANE) console.log('lane', await laneTall(+process.env.LANE));
if (process.env.VIEW) await ev(([start, span]) => window.app.setView({ start, span }), process.env.VIEW.split(',').map(Number));
const MORE = process.env.OPEN ? { drive: { slip: { src: 'speed', lo: 0.4, hi: 1.6 }, size: { src: 'size', lo: 0.5, hi: 1.5 }, factor: { src: 'progress', lo: 0.5, hi: 1.5 }, bounce: { src: 'part:c2_penis', lo: 0.5, hi: 1.5 } }, only: { every: 2, first: 1 } } : {};
const OTHERS = process.env.OPEN ? [{ kind: 'smooth', t0: 14500, t1: 20000 }, { kind: 'amplitude', t0: 18000, t1: 25000, z: 5, muted: true }] : [];
for (const kind of kinds.split(',')) {
  await addFx(kind, MORE, OTHERS);
  for (const w of widths.split(',')) {
    await dock(+w);
    const r = await insp();
    if (r) await page.screenshot({ path: `${out}/${name}-${kind}-${w}.png`, clip: r });
  }
  if (lane === '1') { await page.mouse.move(5, 5); await page.waitForTimeout(150); await page.screenshot({ path: `${out}/${name}-${kind}-lane.png`, clip: await laneBox() }); }
}
await page.screenshot({ path: `${out}/${name}-full.png` });
await close();
