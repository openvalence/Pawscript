// node dev/shaft-region-check.mjs [shot.png]  -- paw-ktat, headless: the shaft gauge painted by the real overlay code (lib/shaft.js
// shaftOverlay -> shaft-overlay.js drawShaft) on a synthetic frame: a penis painted as two groups (tip above a hand, base below), the
// balls under it, the sidecar's stored base at the tip and a stale hand fix (a half turn, a quarter frame down: the owner's case).
// Counts the gauge's painted pixels outside the penis region (+ the margin; its label plate beside it aside) on a letterboxed canvas. Starts its own vite server.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
const shot = process.argv[2] || null;
const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { port: 5291, strictPort: false, hmr: false } });
await server.listen();
const port = server.config.server.port, b = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
try {
  const p = await b.newPage({ viewport: { width: 900, height: 600 } });
  p.on('pageerror', (e) => { fails++; console.log('[pageerror]', e.message); });
  await p.goto(`http://localhost:${server.resolvedUrls?.local?.[0] ? new URL(server.resolvedUrls.local[0]).port : port}/dev/blobs-density.html`);
  const res = await p.evaluate(async () => {
    const S = await import('/src/lib/shaft.js'), O = await import('/src/features/tracking/shaft-overlay.js'), { channelOf } = await import('/src/lib/runs.js');
    const A = 16 / 9, T = Array.from({ length: 30 }, (_, i) => Math.round((i * 1000) / 30)), X = 0.55, TIP = 0.4, BASE = 0.65, W = 0.03;
    const ch = (f) => channelOf(T.map((t) => [t, f(t)]));
    const pts = T.map(() => { const o = [], add = (x, y, id) => o.push([x, y, 1, -1, 0, id]); for (let y = TIP; y <= 0.52; y += 0.02) for (const dx of [-0.008, 0.008]) add(X + dx, y, 1); for (let y = 0.58; y <= BASE + 1e-9; y += 0.0175) for (const dx of [-0.008, 0.008]) add(X + dx, y, 3); for (const dx of [-0.02, 0, 0.02]) add(X + dx, 0.72, 2); return o; });
    const P = 'sem_c2_penis_', run = { id: 'run12', range: { start: 0, end: 1000 }, flips: [],
      channels: { [P + 'len']: ch(() => 0.5), [P + 'in']: ch(() => 0.5), [P + 'in_conf']: ch(() => 0.99), [P + 'w']: ch(() => W), [P + 'bx']: ch(() => X), [P + 'by']: ch(() => TIP), [P + 'ex']: ch(() => X), [P + 'ey']: ch(() => 0.52) },
      scenes: [{ start_ms: 0, end_ms: 1000, sign: -1, groups: { sem_c2_penis: { id: 1 }, sem_c2_penis2: { id: 3 }, sem_c2_balls: { id: 2 } }, shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'relative', l_full_w: 8 } } }],
      frames: { t: T, v: T.map(() => 0), ov: pts.map((q) => ({ pts: q })) } };
    const cv = document.createElement('canvas'); cv.width = 900; cv.height = 600; document.body.style.margin = '0'; document.body.innerHTML = ''; document.body.appendChild(cv);
    const ctx = cv.getContext('2d'), vx = 50, vy = 47, vw = 800, vh = 450;   // the picture letterboxed in the canvas
    const E = { w: 900, h: 600, map: (x, y) => [vx + x * vw, vy + y * vh] };
    const paint = (calib) => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 900, 600); ctx.fillStyle = '#202020'; ctx.fillRect(vx, vy, vw, vh);
      const sh = S.shaftOverlay(run, 500, calib, { aspect: A });
      const lab = O.drawShaft(ctx, E, sh, { color: '#ff00ff', ink: '#ffffff', back: 'rgba(0,0,0,0)', aspect: A, full: sh.region ? sh.region.L : 0.15 });
      const img = ctx.getImageData(0, 0, 900, 600).data, m = S.REGION.MARGIN * (BASE - TIP) + W / 2;
      const [x0, y0] = E.map(X - 0.008 - m / A, TIP - m), [x1, y1] = E.map(X + 0.008 + m / A, BASE + m);
      let inR = 0, out = 0, offPic = 0;
      for (let y = 0; y < 600; y++) for (let x = 0; x < 900; x++) {
        const k = 4 * (y * 900 + x), mag = img[k] > 120 && img[k + 2] > 120 && img[k + 1] < 90;   // the gauge's magenta
        if (!mag || (x >= lab.x - 2 && x <= lab.x + lab.w + 2 && y >= lab.y - 2 && y <= lab.y + lab.h + 2)) continue;   // the label plate sits beside the shaft
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) inR++; else out++;
        if (x < vx || x >= vx + vw || y < vy || y >= vy + vh) offPic++;
      }
      return { inR, out, offPic, base: sh.base, region: sh.region || null };
    };
    return { stale: paint({ fix: [{ t: 0, da: 3.08, bx: -0.083, by: 0.259, L: 0.153 }] }), plain: paint(null) };
  });
  for (const [k, r] of Object.entries(res)) {
    ok(r.inR > 200, `${k}: the gauge is painted on the penis (${r.inR} px inside the region)`);
    ok(r.out <= 0.02 * r.inR, `${k}: ${r.out} gauge px outside the region + margin`);
    ok(r.offPic === 0, `${k}: nothing painted outside the picture (${r.offPic} px)`);
    ok(Math.abs(r.base[1] - 0.65) < 0.02, `${k}: base at the balls end (${r.base.map((v) => v.toFixed(3))}; ${r.region?.why || 'as drawn'})`);
  }
  if (shot) await p.screenshot({ path: shot });
} finally { await b.close(); await server.close(); }
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
