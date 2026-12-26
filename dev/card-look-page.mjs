// dev/card-look-page.mjs -- the page dev/card-look.mjs and dev/card-walk.mjs drive: the real app over CDP when CDP_PORT is set, else dev/shell.html.
import { fileURLToPath } from 'node:url';

export async function openLook(size = '1600x1000@1') {
  const [, W, H, D] = size.match(/^(\d+)x(\d+)@([\d.]+)$/).map(Number), errs = [];
  let page, end, cdp = null;
  if (process.env.CDP_PORT) {
    const { connectTestApp } = await import('./cdp-connect.mjs');
    const c = await connectTestApp();
    page = c.page; end = () => c.browser.close().catch(() => {});
    cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: Math.round(W / D), height: Math.round(H / D), deviceScaleFactor: D, mobile: false });
  } else {
    const { createServer } = await import('vite'), root = fileURLToPath(new URL('..', import.meta.url));
    const server = await createServer({ root, logLevel: 'error', define: { 'import.meta.env.VITE_TEST_ID': '"look"' }, server: { port: 5400 + Math.floor(Math.random() * 100), strictPort: false, hmr: false, ws: false, watch: null } });
    await server.listen();
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
    page = await browser.newPage({ viewport: { width: Math.round(W / D), height: Math.round(H / D) }, deviceScaleFactor: D });
    end = async () => { await browser.close(); await server.close(); };
    page.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message.slice(0, 400)); });
    page.on('console', (m) => { if (m.type() === 'error' && !/Vite server|local resource/.test(m.text())) console.log('[console]', m.text().slice(0, 300)); });
    await page.goto(`${server.resolvedUrls.local[0]}dev/shell.html`);
  }
  await page.waitForFunction(() => window.app?.doc?.axes, null, { timeout: 120000 });
  const ev = (f, a) => page.evaluate(f, a);
  /** Uneven strokes over 40 s, a hold, three shots, nothing else. */
  const setup = async (open = false) => {
    await ev((o) => { globalThis.__open = o; }, open);
    await ev(() => {
      const app = window.app, s = [];
      let t = 0, k = 0;
      const step = [430, 520, 380, 610, 450, 700, 400, 560];
      while (t < 40000) { s.push({ at: t, pos: k % 2 ? 78 + ((k * 7) % 17) : 6 + ((k * 5) % 19) }); t += step[k % 8]; k++; }
      app.transact('Strokes (look)', () => {
        app.doc.axes = { ...app.doc.axes, stroke: s };
        window.__pawDev.setScenes([{ start_ms: 0, end_ms: 14000, tags: ['anal'] }, { start_ms: 14000, end_ms: 28000, tags: ['anal'] }, { start_ms: 28000, end_ms: 40000, tags: ['anal'] }]);
        app.doc.fx = []; app.doc.ghosts = []; app.doc.loops = []; app.doc.bookmarks = [];
        app.doc.finish = { ...(app.doc.finish || {}), autorange: false, joins: { all: { off: true } } };
      });
      app.setMode('track');
      app.showPanel('timeline.inspector');
      app.setView({ start: 14500, span: 11000 });
      app.player.seek?.(17000);
      const o = globalThis.__open;
      app.settings?.set?.('timeline.actionsExpanded', false);
      app.settings?.set?.('timeline.cardOpen', { only: o, drive: o, stack: o, spurts: true, look: false });
    });
    await page.waitForTimeout(500);
  };
  /** One modifier of `kind` alone over 16..23 s (a moment on 18 s), on the Actions row where its kind has a mark there. */
  const addFx = async (kind, more = {}, others = []) => {
    const id = await ev(({ kind, more, others }) => {
      const app = window.app, point = ['spurt', 'throb', 'wink'].includes(kind);
      const one = (kind, id, more) => ({ id, kind, t0: point ? 18000 : 16000, t1: point ? 18000 : 23000, params: {}, ...more });
      app.transact('Modifier (look)', () => {
        const marked = kind !== 'nudge', tie = kind === 'tie' || kind === 'untie';
        const L = [...others.map((o, i) => one(o.kind, `o${i}`, o)), tie ? { ...one('knotting', 'look', more), t0: 16500, t1: 19500, params: { mode: kind === 'tie' ? 'single' : 'unknot', popAt: 0.5 } } : one(kind, 'look', more)];
        const base = (app.doc.marks || []).filter((m) => m.kind === 'base');
        app.doc.marks = marked ? [...base, tie || point ? { id: 'mk', kind: 'moment', tag: kind, t0: 18000 } : { id: 'mk', kind: 'mod', tag: kind === 'wriggle' ? 'wiggle' : kind, t0: 16000, t1: 23000 }] : base;
        app.doc.marks = [...app.doc.marks, ...others.map((o, i) => ({ id: `mo${i}`, kind: 'mod', tag: o.kind === 'wriggle' ? 'wiggle' : o.kind, t0: o.t0, t1: o.t1 }))].sort((a, b) => a.t0 - b.t0);
        app.doc.fx = L.map((e) => (e.id !== 'look' ? { ...e, on: `m${e.id}` } : marked ? { ...e, on: 'mk' } : e));
      });
      return app.doc.fx.find((e) => e.id === 'look')?.on ?? null;
    }, { kind, more, others });
    await ev(async (on) => { const tl = window.__pawDev?.tl ?? (await import('/src/features/timeline/state.svelte.js')).tl; tl.fx = on ? null : 'look'; tl.mark = on; }, id);
    await page.waitForTimeout(450);
  };
  const box = (sel) => ev((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && r.width ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; }, sel);
  const insp = async () => { const r = await box('.insp'); return r && { x: r.x - 6, y: r.y - 30, width: r.width + 12, height: Math.min(Math.max(r.height, 60) + 44, H / D - r.y + 30) }; };
  const laneBox = async () => { const r = await box('canvas.mods'); return { x: 0, y: r.y - 6, width: W / D, height: r.height + 12 }; };
  const dock = async (w) => { await ev((w) => { window.app.layout.size('right', w); }, w); await page.waitForTimeout(200); };
  /** The stroke lane about px tall (Ctrl+wheel, as he does it). */
  const laneTall = async (px) => {
    for (let k = 0; k < 60; k++) {
      const r = await box('canvas.mods'), d = px - r.height;
      if (Math.abs(d) < 4) break;
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.keyboard.down('Control'); await page.mouse.wheel(0, d > 0 ? -60 : 60); await page.keyboard.up('Control');
      await page.waitForTimeout(40);
      if (Math.abs((await box('canvas.mods')).height - r.height) < 0.5) break;
    }
    return (await box('canvas.mods')).height;
  };
  return { page, ev, setup, laneTall, addFx, insp, laneBox, dock, box, errs, close: end };
}
