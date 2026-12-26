// dev/export-commit-tab-check.mjs -- the Export dialog, the commit list and the tab name in dev/shell.html (mock backend) on its
// own vite, headless Edge. A video opened with its same-stem funscript as the reference (clip.funscript held), a few points, a
// Throbbing mark with the modifier it owns. Asserted on what is painted:
//  1. the tab reads "clip" before and after the first write (Ctrl+S's commit makes clip.pawproj);
//  2. the commit list says the mark once (not the mark and its modifier);
//  3. Export's first dialog's primary button is "As is"; the where dialog writes clip.pawscript.funscript and says why;
//     Next to the video writes that file, the reference stays as it was.
//   node dev/export-commit-tab-check.mjs <out dir>   (screenshots <out>/export-*.png, commit.png)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const [out] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/export-commit-tab-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const [{ createServer }, { chromium }] = await Promise.all([import('vite'), import('playwright')]);
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-exportcheck-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const tabText = () => ev(() => document.querySelector('[data-testid="tab-doc"] .go')?.textContent.trim());
const VIDEO = 'C:/clips/clip.mp4', FUN = 'C:/clips/clip.funscript', ALT = 'C:/clips/clip.pawscript.funscript';

try {
  await page.goto(vite.resolvedUrls.local[0] + 'dev/shell.html?empty');
  await page.waitForFunction(() => window.app?.project, null, { timeout: 60000 });
  const REF = JSON.stringify({ version: '1.0', actions: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }, { at: 1000, pos: 0 }] });
  ok(await ev(async ({ VIDEO, FUN, REF }) => {
    app.backend.files.set(VIDEO, 'v'); app.backend.files.set(FUN, REF);
    return app.project.openVideo(VIDEO, { mode: 'reference' });
  }, { VIDEO, FUN, REF }), 'opened clip.mp4 with clip.funscript as its reference');
  await page.waitForFunction(() => document.querySelector('[data-testid="tab-doc"]'), null, { timeout: 15000 });
  const t0 = await tabText();
  ok(t0 === 'clip', `tab before the first write: "${t0}"`);

  await ev(() => {
    const a = window.app;
    a.edit('Add points', 'stroke', [{ at: 200, pos: 30 }, { at: 700, pos: 80 }, { at: 1200, pos: 20 }]);
    a.doc.marks = [...(a.doc.marks || []), { id: 'mchk', kind: 'mod', tag: 'throbbing', t0: 400, t1: 1100 }];
    a.doc.fx = [...(a.doc.fx || []), { id: 'xchk', kind: 'throb', on: 'mchk', t0: 400, t1: 1100 }];
    a.project.askCommit();
  });
  await page.waitForSelector('[data-testid="commit-changes"]', { timeout: 15000 });
  const lines = await ev(() => document.querySelector('[data-testid="commit-changes"]').textContent);
  await page.screenshot({ path: `${out}/commit.png` });
  ok((lines.match(/throbbing/g) || []).length === 1 && !/throb added/.test(lines), `commit list says the mark once: ${lines.trim()}`);
  await page.click('[data-testid="commit-ok"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="commit-dialog"]') && window.app.project.path, null, { timeout: 15000 });
  const t1 = await tabText(), path = await ev(() => window.app.project.path);
  ok(t1 === 'clip' && /clip\.pawproj$/.test(path), `tab after the first write (${path}): "${t1}"`);

  ev(() => { window.__exp = window.app.project.exportDialog(); });
  await page.waitForSelector('[data-choice="all"]', { timeout: 15000 });
  const labels = await ev(() => [...document.querySelectorAll('[data-choice]')].map((b) => b.textContent.trim()));
  await page.screenshot({ path: `${out}/export-which.png` });
  ok(JSON.stringify(labels) === JSON.stringify(['As is', 'Device safe', 'Cancel']), `Export choices: ${JSON.stringify(labels)}`);
  await page.click('[data-choice="all"]');
  await page.waitForSelector('[data-choice="next"]', { timeout: 15000 });
  const where = await ev(() => ({ msg: document.querySelector('.choice .msg')?.textContent.trim(), det: document.querySelector('.choice .det')?.textContent.trim() }));
  await page.screenshot({ path: `${out}/export-where.png` });
  ok(where.msg === 'Writes clip.pawscript.funscript.', `where dialog: "${where.msg}"`);
  ok(/clip\.funscript is a reference, so this writes clip\.pawscript\.funscript\./.test(where.det || ''), `its line: "${where.det}"`);
  await page.click('[data-choice="next"]');
  ok(await ev(() => window.__exp), 'exported');
  const written = await ev(({ FUN, ALT, REF }) => ({ alt: app.backend.files.has(ALT) ? JSON.parse(app.backend.files.get(ALT)).actions.length : 0, refKept: app.backend.files.get(FUN) === REF }), { FUN, ALT, REF });
  ok(written.alt === 3 && written.refKept, `wrote clip.pawscript.funscript (${written.alt} points), the reference unchanged: ${written.refKept}`);
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
await vite.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
