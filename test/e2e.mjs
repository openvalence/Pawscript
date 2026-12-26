// The setup every browser test shares (test/*-e2e.test.mjs): its own Vite dev server on a free port and one headless, muted Edge.
// One switch for all of them, so `npm run check` stays fast and none is forgotten (paw-9p7vu); the full suite on the rig runs them
// (node dev/rig.mjs --test). Here: E2E=1 node --test --test-concurrency=3 "test/*-e2e.test.mjs"   (PowerShell: $env:E2E=1; node ...)
import { spawnSync } from 'node:child_process';
import { existsSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** For describe's `skip`. */
export const SKIP = process.env.E2E !== '1' && 'set E2E=1 to run the browser tests';
const root = fileURLToPath(new URL('..', import.meta.url));

/** One headless, muted Edge. */
export const edge = async () => (await import('playwright')).chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });

/** -> {base (ends in /), browser, close()}. pages: what the file opens, each a path in the repo ('dev/shell.html') or [name, html] for a
 *  page of its own. Each is loaded once here: the first load makes Vite transform the whole app, which on a busy machine takes longer
 *  than the 30 s a test's own load gets. */
export async function serve(...pages) {
  const html = Object.fromEntries(pages.filter(Array.isArray)), names = pages.map((p) => [p].flat()[0]);
  const { createServer } = await import('vite');
  const own = { name: 'e2e-pages', configureServer(s) { s.middlewares.use(async (req, res, next) => {
    const h = html[req.url.slice(1)];
    if (h == null) return next();
    res.setHeader('Content-Type', 'text/html');
    res.end(await s.transformIndexHtml(req.url, h));
  }); } };
  const server = await createServer({ root, logLevel: 'error', plugins: [own], server: { port: 0, strictPort: false, hmr: false, ws: false, watch: null } });
  await server.listen();
  const base = server.resolvedUrls.local[0], browser = await edge().catch(async (e) => { await server.close(); throw e; });
  const close = async () => { await browser.close(); await server.close(); };
  try {
    const p = await browser.newPage();
    for (const n of names) await p.goto(base + n, { timeout: 240000 });
    await p.close();
  } catch (e) { await close(); throw e; }
  return { base, browser, close };
}

/** The synthetic clip dev/assets/cfr<fps>.mp4 (10 s, not in git: dev/assets/make-clips.sh), made when it is not there. */
export function clip(fps) {
  const to = `${root}dev/assets/cfr${fps}.mp4`, part = `${to}.${process.pid}.mp4`;
  if (existsSync(to)) return;
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=640x360:r=${fps}:d=10`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', part], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`no dev/assets/cfr${fps}.mp4 and ffmpeg did not make it: ${r.error?.message || r.stderr}`);
  renameSync(part, to);
}
