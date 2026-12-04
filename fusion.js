// fusion.js: the fusion figure on the front page. The app's Track-tab view of a real tracking run, drawn without the
// picture: every tracked point, the camera's own points, the characters, the moving groups, the pinned body parts, and the
// fusion view on top (each part's ring, share and motion, the pairs, the stroke axis, the fused result). Two scenes play in
// turn, each showing one thing fusion does, with the lanes of the fused stroke and each part's share under it.
// The drawing is copied from the Pawscript app (GPL-3.0-or-later, same author) with the Svelte, settings, hover and plate
// plumbing taken out:
//   src/features/tracking/blobs.js        drawBlobsView (heatmap, points, bodies, pinned parts), drawLabels, heatSplats,
//                                          medianNN, heatRadius, heatAlpha, sprite, drawHeat, arrow, cross, duo, gauge
//   src/features/tracking/fusion-view.js  fuseWeightsAt, partWeights, drawFusion
//   src/ui/kit/curve.js                   placeLabels, densify
// The data (fusion/scenes.json) is baked from the run by the app's own modules with body parts only: genital parts are
// dropped everywhere (their points are never drawn) and the fusion is re-run on the body parts alone.
(() => {
  const fig = document.querySelector('[data-fusion]');
  if (!fig) return;
  const over = fig.querySelector('canvas[data-fusion-stage]');
  const laneEls = [...fig.querySelectorAll('canvas[data-fusion-lane]')];
  const titleEl = fig.querySelector('[data-fusion-title]'), textEl = fig.querySelector('[data-fusion-text]'), stepEl = fig.querySelector('[data-fusion-step]');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const P8 = globalThis.pawDraw;   // paw.js: runs, guides, head, color, ramp (the site's lanes)
  const fin = (v) => typeof v === 'number' && v === v;
  const FADE = 450, STILL_MS = 3000;
  const COPY = {
    hands: ['Hands count for less', 'Both bodies move together, and fusion gives their torso and thigh against each other about 70% of the stroke. A hand moves with the stroke too, but a hand often moves on its own, so it starts at a fifth of a body’s say and ends up near 20%.'],
    switch: ['Relative or absolute, per window', 'Fusion weighs every candidate again each 0.5 s from the last 2 s of motion. Here the top body moving in the frame reads cleanest at first, then for 1.5 s the two bodies against each other read better, so it switches to them and back.'],
  };

  // ---- the data: fusion/scenes.json (bake3.mjs) ----
  // a point's class: 40 + slot, + 50 when visible; slot 0..3 its moving group, 4 static (the camera's points), 5 unassigned,
  // 6 + k pinned body part k, 49 never drawn
  let D = null;
  const decode = (d) => {
    D = d;
    for (const S of d.scenes) {
      S.N = S.t.length; S.X = []; S.Y = []; S.C = [];
      let px = [], py = [];
      for (let i = 0; i < S.N; i++) {
        const dx = S.px[i], dy = S.py[i], n = dx.length, x = new Float32Array(n), y = new Float32Array(n), c = new Uint8Array(n);
        for (let j = 0; j < n; j++) { const a = j < px.length ? px[j] + dx[j] : dx[j], b = j < py.length ? py[j] + dy[j] : dy[j]; x[j] = a / d.q; y[j] = b / d.q; dx[j] = a; dy[j] = b; c[j] = S.cls[i].charCodeAt(j) - 40; }
        px = dx; py = dy; S.X.push(x); S.Y.push(y); S.C.push(c);
      }
      S.px = S.py = S.cls = null;
      // the stage shows the part of the frame the scene's bodies use: their centers' 5th to 95th percentile over the scene
      // (a part that strays for a few frames would otherwise zoom the whole scene out)
      const xs = [], ys = [];
      for (const F of S.frames) for (const c of [...F.p.map((p) => p?.c), ...F.w]) if (c) { xs.push(c[0]); ys.push(c[1]); }
      const pc = (a, f) => a.sort((u, v) => u - v)[Math.round(f * (a.length - 1))];
      S.box = [pc(xs, 0.05), pc(ys, 0.05), pc(xs, 0.95), pc(ys, 0.95)];
    }
  };
  const SKIP = 49, visible = (c) => c >= 50 && c - 50 !== SKIP, slotOf = (c) => (c >= 50 ? c - 50 : c);
  const cycle = () => D.scenes.reduce((a, S) => a + S.dur, 0);
  const sceneAt = (t) => { let T = ((t % cycle()) + cycle()) % cycle(); for (const [k, S] of D.scenes.entries()) { if (T < S.dur) return { k, S, t: T }; T -= S.dur; } return { k: 0, S: D.scenes[0], t: 0 }; };
  const frameAt = (S, ms) => Math.max(0, Math.min(S.N - 1, Math.floor((ms * D.fps) / 1000 + 1e-3)));

  // ---- fusion-view.js ----
  /** The fusion's candidate weights at t from info.windows [{t, t1, w: {id: share}}]: each window covering t counts with its
   *  triangular cross-fade (as fuseScene blends them) -> {id: weight} summing to 1 ({} = none). */
  function fuseWeightsAt(info, t) {
    const out = {}, ws = info?.windows || [];
    let tot = 0;
    for (const w of ws) {
      if (w.t > t) break;
      if (!(t <= w.t1)) continue;
      const half = (w.t1 - w.t) / 2 || 1, tri = 1 + 1e-3 - Math.abs(t - (w.t + half)) / half;
      if (!(tri > 0)) continue;
      for (const id in w.w) { const x = w.w[id] * tri; out[id] = (out[id] || 0) + x; tot += x; }
    }
    if (tot > 0) for (const id in out) out[id] /= tot;
    return out;
  }
  /** Each part's say at t: {part: {w (share of the fused stroke), sign}}; a relationship's weight is split between its
   *  sides by their say there. (A part is its index in the scene's parts.) */
  function partWeights(info, t) {
    const W = fuseWeightsAt(info, t), out = {};
    const add = (k, w, s) => { const o = out[k] || (out[k] = { w: 0, sign: 0 }); o.w += w; o.sign += w * s; };
    for (const c of info?.candidates || []) {
      const w = W[c.id];
      if (!(w > 0) || !c.parts?.length) continue;
      const s = c.sign < 0 ? -1 : 1;
      if (c.split?.length) for (const x of c.split) add(x.p, w * x.w, x.s);
      else if (c.parts.length === 1) add(c.parts[0], w, s);
      else { add(c.parts[0], w / 2, s); add(c.parts[1], w / 2, -s); }
    }
    for (const k in out) out[k].sign = out[k].w > 0 ? out[k].sign / out[k].w : 0;
    return out;
  }
  function arrowF(ctx, x0, y0, x1, y1, head = 7) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 1) return;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, h = Math.min(head, L / 2);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * h - uy * h * 0.55, y1 - uy * h + ux * h * 0.55); ctx.lineTo(x1 - ux * h + uy * h * 0.55, y1 - uy * h - ux * h * 0.55); ctx.closePath(); ctx.fill();
  }
  const UNDER = 'rgba(0, 0, 0, .7)';
  function duoF(ctx, w, col) { ctx.strokeStyle = UNDER; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); }
  const TRAVEL_S = 0.3;   // arrows: 0.3 s of travel (each part's velocity is baked over its last 120 ms)

  /** The contribution view: parts [{name, c}], P = partWeights at t, o = {info, fr, fv, aspect, color(name), ink, text}. */
  function drawFusion(ctx, env, parts, P, o) {
    const { info, fr, aspect = 1, color, ink } = o, u = info.dir.u, n = [-u[1], u[0]], k0 = env.k || 1;
    let mx = 0;
    for (const k in P) mx = Math.max(mx, P[k].w);
    if (!(mx > 0)) return;
    const byName = {};
    for (const b of parts || []) if (b?.c) byName[b.name] = b;
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.font = FONT_S; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    // pairs first (under the rings): a line between the two parts, its width the pair's say
    const W = fuseWeightsAt(info, o.t);
    let pmx = 0;
    for (const c of info.candidates) if (c.parts?.length === 2) pmx = Math.max(pmx, W[c.id] || 0);
    for (const c of info.candidates) {
      const w = W[c.id] || 0, a = byName[c.parts?.[0]], b = byName[c.parts?.[1]];
      if (c.parts?.length !== 2 || !a || !b || !(w > 0.02 * pmx)) continue;
      const [x0, y0] = env.map(a.c[0], a.c[1]), [x1, y1] = env.map(b.c[0], b.c[1]);
      ctx.globalAlpha = 0.25 + 0.5 * (w / pmx); ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); duoF(ctx, 1 + 4 * (w / pmx), ink); ctx.setLineDash([]);
    }
    // parts: ring by weight, share, sign-aligned motion on the axis; the fused arrow is their weighted mean
    let sx = 0, sy = 0, sw = 0, sa = 0;
    for (const name in P) {
      const p = P[name], b = byName[name];
      if (!b || !(p.w > 0)) continue;
      const wn = p.w / mx, [cx, cy] = env.map(b.c[0], b.c[1]), col = color(name), vel = fr.p[name]?.v;
      const v = vel ? (vel[0] * aspect * u[0] + vel[1] * u[1]) * p.sign : NaN;
      ctx.globalAlpha = 0.45 + 0.55 * wn;
      ctx.beginPath(); ctx.arc(cx, cy, 7 + 15 * wn, 0, 2 * Math.PI); duoF(ctx, 1.5 + 2 * wn, col);
      if (fin(v)) {
        const [ex, ey] = env.map(b.c[0] + (u[0] / aspect) * v * TRAVEL_S, b.c[1] + u[1] * v * TRAVEL_S);
        ctx.fillStyle = col; ctx.strokeStyle = UNDER; ctx.lineWidth = 2 + 2.5 * wn + 2.5; arrowF(ctx, cx, cy, ex, ey, 8);
        ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 2 + 2.5 * wn; arrowF(ctx, cx, cy, ex, ey, 7);
        sa += p.w * v;
        const vn = vel[0] * aspect * n[0] + vel[1] * n[1];   // its motion across the stroke direction
        if (Math.abs(vn) * TRAVEL_S > 0.004) {
          const [nx, ny] = env.map(b.c[0] + (n[0] / aspect) * vn * TRAVEL_S, b.c[1] + n[1] * vn * TRAVEL_S);
          ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nx, ny); duoF(ctx, 1.5, o.text || ink);
        }
      }
      ctx.globalAlpha = 1;
      sx += p.w * b.c[0]; sy += p.w * b.c[1]; sw += p.w;
    }
    // the scene's stroke direction at the contact: a double arrow through the middle of the leading relationship's sides
    const cOf = (L) => { let x = 0, y = 0, k = 0; for (const nm of L || []) { const b = byName[nm]; if (b) { x += b.c[0]; y += b.c[1]; k++; } } return k ? [x / k, y / k] : null; };
    const ca = cOf(info.dir.a), cb = cOf(info.dir.b), cc = ca && cb ? [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2] : ca || cb, L7 = 0.07 / k0;
    if (cc) {
      const [d0x, d0y] = env.map(cc[0] - (u[0] / aspect) * L7, cc[1] - u[1] * L7), [d1x, d1y] = env.map(cc[0] + (u[0] / aspect) * L7, cc[1] + u[1] * L7), [mx2, my] = env.map(cc[0], cc[1]);
      ctx.globalAlpha = 1; ctx.fillStyle = ink; ctx.strokeStyle = UNDER; ctx.lineWidth = 5.5; arrowF(ctx, mx2, my, d1x, d1y, 10); arrowF(ctx, mx2, my, d0x, d0y, 10);
      ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 3; arrowF(ctx, mx2, my, d1x, d1y, 9); arrowF(ctx, mx2, my, d0x, d0y, 9);
      o.marks.push([[d0x, d0y], [d1x, d1y]]); o.labels.push({ str: 'stroke', ax: d1x, ay: d1y, col: ink, prio: 4, ga: o.alpha, font: FONT });
    }
    // the fused result at the weighted center: its arrow (the parts' weighted motion) and the fused value 0..1
    if (sw > 0) {
      const fx = sx / sw, fy = sy / sw, [cx, cy] = env.map(fx, fy), va = sa / sw, L12 = 0.12 / k0;
      const [ax0, ay0] = env.map(fx - (u[0] / aspect) * L12, fy - u[1] * L12), [ax1, ay1] = env.map(fx + (u[0] / aspect) * L12, fy + u[1] * L12);
      ctx.globalAlpha = 0.8; ctx.setLineDash([8, 4]); ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); duoF(ctx, 1.5, ink); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 2 * Math.PI); ctx.fill();
      if (fin(va)) {
        const [ex, ey] = env.map(fx + (u[0] / aspect) * va * TRAVEL_S, fy + u[1] * va * TRAVEL_S);
        ctx.fillStyle = ink; ctx.strokeStyle = UNDER; ctx.lineWidth = 7.5; arrowF(ctx, cx, cy, ex, ey, 11);
        ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 5; arrowF(ctx, cx, cy, ex, ey, 10);
      }
      // gauge: a short scale along the axis beside the center, the fused value as a dot on it (0 = one end, 1 = the other)
      const fv = o.fv, Dd = Math.hypot(ax1 - ax0, ay1 - ay0) || 1, px = (ax1 - ax0) / Dd, py = (ay1 - ay0) / Dd, off = 26, L = 46;
      const gx = cx - py * off, gy = cy + px * off, g0x = gx - px * L / 2, g0y = gy - py * L / 2, g1x = gx + px * L / 2, g1y = gy + py * L / 2;
      ctx.beginPath(); ctx.moveTo(g0x, g0y); ctx.lineTo(g1x, g1y); duoF(ctx, 3, o.text || ink);
      if (fin(fv)) { const f = Math.max(0, Math.min(1, fv)); ctx.beginPath(); ctx.arc(g0x + (g1x - g0x) * f, g0y + (g1y - g0y) * f, 5, 0, 2 * Math.PI); ctx.fillStyle = ink; ctx.fill(); ctx.strokeStyle = UNDER; ctx.lineWidth = 1.5; ctx.stroke(); }
      o.marks.push([[ax0, ay0], [ax1, ay1]], [[g0x, g0y], [g1x, g1y]]);
      o.labels.push({ str: fin(fv) ? `fused ${Math.max(0, Math.min(1, fv)).toFixed(2)}` : 'fused', ax: g1x, ay: g1y, col: ink, prio: 5, ga: o.alpha, font: FONT_BIG });
    }
    ctx.restore();
  }

  // ---- blobs.js ----
  const JUMP = 0.1;   // a step > 0.1 frame is a re-seed (cut, chunk border), not motion
  function arrow(ctx, x0, y0, x1, y1) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 1) return;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, h = Math.min(7, L / 2);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * h - uy * h * 0.5, y1 - uy * h + ux * h * 0.5); ctx.lineTo(x1 - ux * h + uy * h * 0.5, y1 - uy * h - ux * h * 0.5); ctx.closePath(); ctx.fill();
  }
  function cross(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke(); }
  /** Stroke the current path twice: a dark solid under-stroke, then the color. */
  function duo(ctx, w, dash = []) {
    const a = ctx.globalAlpha, c = ctx.strokeStyle;
    ctx.globalAlpha = a * 0.7; ctx.strokeStyle = 'rgba(0, 0, 0, .75)'; ctx.lineWidth = w + 2.5; ctx.setLineDash([]); ctx.stroke();
    ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
  }
  /** A small vertical 0..1 gauge (a part's _proj) with its top-left corner at (x, y - 13). */
  function gauge(ctx, x, y, v, col) {
    ctx.lineWidth = 1; ctx.fillStyle = 'rgba(0, 0, 0, .55)'; ctx.fillRect(x - 1, y - 14, 7, 28);
    ctx.strokeStyle = ctx.fillStyle = col; ctx.strokeRect(x, y - 13, 5, 26);
    if (fin(v)) { const f = Math.max(0, Math.min(1, v)); ctx.fillRect(x, y + 13 - 26 * f, 5, 26 * f); }
  }
  const pathPoly = (ctx, env, poly) => { poly.forEach(([x, y], i) => { const [Xp, Yp] = env.map(x, y); i ? ctx.lineTo(Xp, Yp) : ctx.moveTo(Xp, Yp); }); ctx.closePath(); };
  /** Point j's speed on frame i (frame heights / s): NaN when either frame has it occluded or it jumped. */
  function pointSpeed(S, i, j, aspect) {
    if (!i || j >= S.X[i - 1].length || !visible(S.C[i][j]) || !visible(S.C[i - 1][j])) return NaN;
    const dx = S.X[i][j] - S.X[i - 1][j], dy = S.Y[i][j] - S.Y[i - 1][j], dt = (S.t[i] - S.t[i - 1]) / 1000;
    return dt > 0 && Math.abs(dx) <= JUMP && Math.abs(dy) <= JUMP ? Math.hypot(dx * aspect, dy) / dt : NaN;
  }

  // heatmap: a soft field over each group's area; each group's splat radius follows its own point spacing
  const HEAT_K = 1.6, HEAT_R_MIN = 0.015, HEAT_R_MAX = 0.08, HEAT_FULL = 1, HEAT_TOP = 0.85, HEAT_FLOOR = 0.35, HEAT_BG = 0.4;
  function medianNN(xs, ys) {
    const n = xs.length;
    if (n < 2) return NaN;
    const d = [];
    for (let q = 0, step = Math.max(1, Math.floor(n / 48)); q < n; q += step) {
      let b = Infinity;
      for (let j = 0; j < n; j++) { const dx = xs[j] - xs[q], dy = ys[j] - ys[q], e = dx * dx + dy * dy; if (e > 0 && e < b) b = e; }
      d.push(b);
    }
    d.sort((a, b) => a - b);
    return Math.sqrt(d[d.length >> 1]);
  }
  const heatRadius = (nn, k = HEAT_K) => (fin(nn) && nn < Infinity ? Math.max(HEAT_R_MIN, Math.min(HEAT_R_MAX, k * nn)) : HEAT_R_MAX);
  const heatAlpha = (r, nn) => { const ov = fin(nn) && nn > 0 && nn < Infinity ? Math.max(1, (Math.PI * r * r) / (nn * nn)) : 1; return 1 - (1 - HEAT_TOP) ** (1 / ov); };
  /** Frame i's splats (brightness = speed over a floor): [{x, y, c (slot), r (frame heights), a}]. */
  function heatSplats(S, i, aspect) {
    const out = [], Xs = new Map(), at = (c) => Xs.get(c) || (Xs.set(c, { x: [], y: [], j: [] }), Xs.get(c));
    for (let j = 0; j < S.X[i].length; j++) { const c = S.C[i][j]; if (!visible(c)) continue; const g = at(slotOf(c)); g.x.push(S.X[i][j] * aspect); g.y.push(S.Y[i][j]); g.j.push(j); }
    for (const [c, g] of Xs) {
      const nn = medianNN(g.x, g.y), r = heatRadius(nn), a0 = heatAlpha(r, nn) * (c === 4 || c === 5 ? HEAT_BG : 1);
      for (let q = 0; q < g.j.length; q++) {
        const sp = pointSpeed(S, i, g.j[q], aspect), b = fin(sp) ? HEAT_FLOOR + (1 - HEAT_FLOOR) * Math.min(1, sp / HEAT_FULL) : 1;
        out.push({ x: g.x[q] / aspect, y: g.y[q], c, r, a: a0 * b });
      }
    }
    return out;
  }
  const sprites = new Map();
  let heatCv = null;
  function sprite(color) {
    let s = sprites.get(color);
    if (!s) {
      s = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      x.fillStyle = '#888888'; x.fillStyle = color;
      const c = /^#[0-9a-f]{6}$/i.test(x.fillStyle) ? x.fillStyle : '#888888';
      for (const [o, a] of [[0, 'ff'], [0.35, 'b0'], [0.7, '40'], [1, '00']]) g.addColorStop(o, c + a);
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      sprites.set(color, s);
    }
    return s;
  }
  /** Splats into a small offscreen canvas in picture space, then composited at opacity through env.map. */
  function drawHeat(ctx, env, splats, palette, aspect, opacity = 1) {
    const Hh = 270, Ww = Math.max(1, Math.round(Hh * aspect));
    if (!splats.length || !(opacity > 0)) return;
    if (!heatCv) heatCv = document.createElement('canvas');
    if (heatCv.width !== Ww || heatCv.height !== Hh) { heatCv.width = Ww; heatCv.height = Hh; }
    const h = heatCv.getContext('2d');
    h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, Ww, Hh);
    for (const s of splats) { const sp = sprite(palette(s.c)), r = s.r * Hh; h.globalAlpha = s.a; h.drawImage(sp, s.x * Ww - r, s.y * Hh - r, 2 * r, 2 * r); }
    const [x0, y0] = env.map(0, 0), [x1, y1] = env.map(1, 0), [x2, y2] = env.map(0, 1);
    ctx.save(); ctx.globalAlpha *= opacity; ctx.transform((x1 - x0) / Ww, (y1 - y0) / Ww, (x2 - x0) / Hh, (y2 - y0) / Hh, x0, y0); ctx.drawImage(heatCv, 0, 0); ctx.restore();
  }
  // a part drawn from its points (its outline was not a carried painting on this frame): their hull, pushed out a little
  function hullOf(P) {
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  // labels: on a dark plate, beside their thing, clear of the others and of every center marker (curve.js placeLabels)
  const P_GROUP = 3, P_BODY = 2, LH = 18, LPAD = 5, LOST_FRAMES = 6;
  const FONT = '500 12px "Chakra Petch", sans-serif', FONT_BIG = '500 13px "Chakra Petch", sans-serif', FONT_S = '500 11px "Chakra Petch", sans-serif';
  // the app's dark-theme overlay inks (src/ui/kit/theme.css); the stage is dark in either site theme
  const INK = { text: '#ECEFF4', axis: '#F5A733' }, GROUPS = ['#1FC3FA', '#F5A733', '#3CEBC0', '#CC5CBC'], STATIC = '#A0A3A8', PLATE = 'rgba(8, 9, 11, .78)';

  /** One frame of the tracker view, bottom to top: heatmap, points, bodies, pinned parts, then the labels. weight = each
   *  pinned part's say (the fusion view): its points bigger, the rest fainter. */
  function drawBlobsView(ctx, env, S, i, o) {
    const { aspect, weight, alpha = 1 } = o, X = S.X, Y = S.Y, C = S.C, t = S.t[i], fr = S.frames[i];
    const bodyCol = [...GROUPS];
    fr.g.forEach((b, g) => { if (b && b.w >= 0) bodyCol[g] = D.who[b.w].color; });   // a body holding one character wears its color
    const palette = (s) => (s < 4 ? bodyCol[s] : s === 4 ? STATIC : s === 5 ? INK.text : S.parts[s - 6]?.color || STATIC);
    const labels = [], marks = [];
    let L = 1;
    const A = (a) => { ctx.globalAlpha = a * L * alpha; };
    const label = (str, ax, ay, col, prio, big = false) => labels.push({ str, ax, ay, col, prio, ga: ctx.globalAlpha, font: big ? FONT_BIG : FONT });
    const mark = (x, y, r = 8) => marks.push([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]);
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.font = FONT; ctx.textBaseline = 'middle';

    // heatmap: every visible point a soft splat in its group's color, brighter the faster it moves (70 %)
    ctx.globalAlpha = alpha; drawHeat(ctx, env, heatSplats(S, i, aspect), palette, aspect, 0.7);

    // points: every visible point a dot in its group's color, pinned members ringed in their part's color, points that just
    // went occluded hollow for a few frames (90 %)
    L = 0.9;
    const fills = new Map(), rings = new Map(), add = (m, c, r, x, y) => { const k = c + '|' + r; let a = m.get(k); if (!a) m.set(k, (a = [c, r])); a.push(x, y); };
    for (let j = 0; j < X[i].length; j++) {
      const c = C[i][j], s = slotOf(c);
      if (s === SKIP) continue;
      const col = palette(s), part = s >= 6;
      if (visible(c)) {
        const w = weight ? (part ? Math.round(4 * (weight[s - 6] || 0)) / 4 : 0) : 1;   // the fusion view: a part's say, in quarters
        add(fills, col + '|' + (weight ? 0.3 + 0.7 * w : 1), weight ? 0.8 + 0.9 * w : 1, X[i][j], Y[i][j]); if (part) add(rings, col, 1, X[i][j], Y[i][j]); continue;
      }
      let n = 1;
      while (n <= LOST_FRAMES && i - n >= 0 && !(j < X[i - n].length && visible(C[i - n][j]))) n++;
      if (n <= LOST_FRAMES && i - n >= 0) add(rings, col, 1, X[i][j], Y[i][j]);
    }
    for (const [key, rs, ...a] of fills.values()) {
      const [col, d] = key.split('|');
      ctx.fillStyle = col; A((col === STATIC || col === INK.text ? 0.55 : 0.9) * +d); ctx.beginPath();
      for (let k = 0; k < a.length; k += 2) { const [x, y] = env.map(a[k], a[k + 1]), r = 1.8 * rs; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 2 * Math.PI); }
      ctx.fill();
    }
    ctx.lineWidth = 1.25;
    for (const [col, , ...a] of rings.values()) {
      ctx.strokeStyle = col; A(0.9); ctx.beginPath();
      for (let k = 0; k < a.length; k += 2) { const [x, y] = env.map(a[k], a[k + 1]); ctx.moveTo(x + 3.5, y); ctx.arc(x, y, 3.5, 0, 2 * Math.PI); }
      ctx.stroke();
    }

    // bodies: the characters (a ring and their name), each moving group's center path (2 s back, dashed 2 s ahead), its
    // anchored center (crosshair) and a velocity arrow (0.25 s of travel)
    L = 1;
    fr.w.forEach((c, w) => {
      if (!c) return;
      const [x, y] = env.map(c[0], c[1]), col = D.who[w].color;
      ctx.strokeStyle = ctx.fillStyle = col; A(0.95);
      ctx.beginPath(); ctx.arc(x, y, 11, 0, 2 * Math.PI); duo(ctx, 2.5);
      mark(x, y, 12);
      label(D.who[w].name, x, y, col, P_BODY, true);
    });
    fr.g.forEach((b, g) => {
      if (!b) return;
      const col = bodyCol[g], cAt = (j) => S.frames[j]?.g[g]?.c;
      ctx.strokeStyle = ctx.fillStyle = col;
      const seg = (dir, limit, fade) => {
        if (!fade) ctx.beginPath();
        for (let j = i + dir; j >= 0 && j < S.N; j += dir) {
          const a = j - dir, dt = Math.abs(S.t[j] - t), p = cAt(j), q = cAt(a);
          if (dt > limit || !p || !q || Math.abs(p[0] - q[0]) > JUMP || Math.abs(p[1] - q[1]) > JUMP) break;
          const [x0, y0] = env.map(q[0], q[1]), [x1, y1] = env.map(p[0], p[1]);
          if (fade) { A(0.9 * (1 - dt / limit)); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
          else { if (a === i) ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
        }
        if (!fade) { A(0.6); ctx.stroke(); }
      };
      ctx.lineWidth = 2;
      seg(-1, 2000, true);
      ctx.setLineDash([4, 4]); seg(1, 2000, false); ctx.setLineDash([]);
      const [cx, cy] = env.map(b.c[0], b.c[1]);
      ctx.strokeStyle = ctx.fillStyle = col; A(0.85); ctx.lineWidth = 2;
      cross(ctx, cx, cy, 6); ctx.beginPath(); ctx.arc(cx, cy, 2, 0, 2 * Math.PI); ctx.fill();
      mark(cx, cy, 7);
      if (b.v) { const [ex, ey] = env.map(b.c[0] + b.v[0] * 0.25, b.c[1] + b.v[1] * 0.25); ctx.lineWidth = 2; arrow(ctx, cx, cy, ex, ey); }
    });

    // pinned parts: a dash-dot outline (faint, short dashes while unsure), the anchored center as a crosshair, the part's
    // name, its _proj as a gauge
    fr.p.forEach((pp, k) => {
      if (!pp) return;
      const col = S.parts[k].color, [lx, ly] = env.map(pp.c[0], pp.c[1]), poly = S.paint[k];
      let ol = [];
      if (pp.m && poly) ol = poly.map(([x, y]) => { const p = x * aspect, q = y, [a, b, ox, oy] = pp.m; return [(a * p - b * q + ox) / aspect, b * p + a * q + oy]; });
      else {
        const own = [];
        for (let j = 0; j < X[i].length; j++) if (visible(C[i][j]) && slotOf(C[i][j]) === 6 + k) own.push([X[i][j] * aspect, Y[i][j]]);
        const hv = hullOf(own), cx = pp.c[0] * aspect, cy = pp.c[1], pad = 0.012;
        ol = hv.length >= 3 ? hv.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [(x + ((x - cx) / d) * pad) / aspect, y + ((y - cy) / d) * pad]; }) : [];
      }
      ctx.strokeStyle = ctx.fillStyle = col;
      if (ol.length >= 3) { ctx.beginPath(); pathPoly(ctx, env, ol); A(0.85 * (pp.u ? 0.45 : 1)); duo(ctx, 1.5, pp.u ? [2, 4] : [7, 3, 2, 3]); }
      A(1); ctx.lineWidth = 2;
      cross(ctx, lx, ly, 7); mark(lx, ly, 8);
      const sh = o.share?.[k]?.w || 0;   // the fusion view: the part's share goes in its label, parts under 3% (12% on a phone) go unnamed
      if (!o.share) label(S.parts[k].name, lx, ly, col, P_GROUP); else if (sh >= (cw < 600 ? 0.12 : 0.03)) label(`${S.parts[k].name} ${Math.round(sh * 100)}%`, lx, ly, col, P_GROUP);
      if (fin(pp.g)) { A(1); gauge(ctx, lx - 17, ly, pp.g, col); }
    });
    ctx.restore();
    return { labels, marks };
  }

  // curve.js
  function densify(poly, step = 3) {
    const out = [];
    poly.forEach((p, i) => {
      const q = poly[i + 1];
      out.push(p);
      if (!q) return;
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step);
      for (let j = 1; j < n; j++) out.push([p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n]);
    });
    return out;
  }
  const SIDES = [[1, -1], [1, 1], [-1, -1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]];
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const clearOf = (pts, r, pad) => pts.every(([x, y]) => x < r.x - pad || x > r.x + r.w + pad || y < r.y - pad || y > r.y + r.h + pad);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function placeLabels(items, lines, W, H, G = 8) {
    const pts = lines.flatMap((l) => densify(l)), marks = items.map((it) => [it.x, it.y]), placed = [];
    return items.map((it) => {
      let first = null;
      for (const far of [0, 1, 2]) {
        for (const [ux, uy] of SIDES) {
          const gx = G + far * it.w * 0.5, gy = G + far * it.h;
          const r = { x: it.x + (ux > 0 ? gx : ux < 0 ? -gx - it.w : -it.w / 2), y: it.y + (uy > 0 ? gy : uy < 0 ? -gy - it.h : -it.h / 2), w: it.w, h: it.h };
          if (!(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H)) continue;
          first ??= r;
          if (clearOf(pts, r, 1) && clearOf(marks, r, 7) && !placed.some((q) => overlap(q, r))) { placed.push(r); return { x: r.x, y: r.y }; }
        }
      }
      const r = first ?? { x: clamp(it.x + G, 0, Math.max(0, W - it.w)), y: clamp(it.y - G - it.h, 0, Math.max(0, H - it.h)), w: it.w, h: it.h };
      placed.push(r);
      return { x: r.x, y: r.y, bg: true };
    });
  }
  function drawLabels(ctx, env, labels, marks) {
    const order = labels.map((_, k) => k).sort((a, b) => labels[b].prio - labels[a].prio || a - b);
    const items = order.map((k) => { const l = labels[k]; ctx.font = l.font; return { x: l.ax, y: l.ay, w: ctx.measureText(l.str).width + 2 * LPAD, h: LH }; });
    const at = placeLabels(items, marks, cw, ch, 10);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    order.forEach((k, n) => {
      const l = labels[k], r = at[n], { w, h } = items[n];
      const x = r.x, y = r.y, nx = Math.max(x, Math.min(l.ax, x + w)), ny = Math.max(y, Math.min(l.ay, y + h));
      ctx.globalAlpha = l.ga;
      if (Math.hypot(nx - l.ax, ny - l.ay) > 14) {
        ctx.beginPath(); ctx.moveTo(l.ax, l.ay); ctx.lineTo(nx, ny);
        ctx.strokeStyle = 'rgba(0, 0, 0, .7)'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = l.col; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.fillStyle = PLATE; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 3); else ctx.rect(x, y, w, h); ctx.fill();
      ctx.strokeStyle = l.col; ctx.lineWidth = 1; ctx.globalAlpha = l.ga * 0.55; ctx.stroke(); ctx.globalAlpha = l.ga;
      ctx.font = l.font; ctx.fillStyle = l.col; ctx.fillText(l.str, x + LPAD, y + h / 2 + 0.5);
    });
  }

  // ---- the stage (TrackingOverlay.svelte's draw for a stored run: the blobs view, then the fusion view) ----
  const g = over.getContext('2d');
  let cw = 0, ch = 0;
  const fit = (el, ctx) => { const r = el.getBoundingClientRect(), dpr = devicePixelRatio || 1; el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr); ctx.setTransform(el.width / r.width, 0, 0, el.height / r.height, 0, 0); return [r.width, r.height]; };
  function drawOverlay(ms) {
    g.clearRect(0, 0, cw, ch);
    if (!D || !cw) return;
    const { k: sk, S, t: st } = sceneAt(ms), i = frameAt(S, st), t = S.t[i], fr = S.frames[i], info = S.info, aspect = D.w / D.h;
    // the frame zoomed onto the scene's bodies: their centers' box with room around it, fitted to the stage
    const [bx0, by0, bx1, by1] = S.box, cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
    const k = Math.min(cw / ((bx1 - bx0) * aspect * 1.9), ch / ((by1 - by0) * 1.9));   // px per frame height
    const env = { map: (nx, ny) => [cw / 2 + (nx - cx) * aspect * k, ch / 2 + (ny - cy) * k], k: k / ch };
    const P = partWeights(info, t);
    let mx = 0;
    for (const p in P) mx = Math.max(mx, P[p].w);
    const weight = mx > 0 ? S.parts.map((_, p) => (P[p] ? P[p].w / mx : 0)) : null;
    const alpha = still.matches ? 1 : Math.min(1, Math.min(st, S.dur - st) / FADE);
    // the picture's edge, faint, so the zoom reads as a part of the frame
    { const [x0, y0] = env.map(0, 0), [x1, y1] = env.map(1, 1); g.globalAlpha = 0.5 * alpha; g.strokeStyle = 'rgba(236, 239, 244, .25)'; g.lineWidth = 1; g.setLineDash([2, 4]); g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1); g.setLineDash([]); g.globalAlpha = 1; }
    const { labels, marks } = drawBlobsView(g, env, S, i, { aspect, weight, alpha, share: mx > 0 ? P : null });
    const parts = fr.p.map((p, q) => (p ? { name: q, c: p.c } : null)).filter(Boolean);
    g.save(); g.globalAlpha = alpha;
    drawFusion(g, env, parts, P, { info, t, fr, fv: fr.f, aspect, color: (q) => S.parts[q].color, ink: INK.axis, text: INK.text, labels, marks, alpha });
    g.restore();
    g.save(); drawLabels(g, env, labels, marks); g.restore();
    if (titleEl && titleEl.dataset.k !== String(sk)) {
      titleEl.dataset.k = String(sk);
      const [a, b] = COPY[S.key] || ['', ''];
      titleEl.textContent = a; if (textEl) textEl.textContent = b; if (stepEl) stepEl.textContent = `${sk + 1} / ${D.scenes.length}`;
    }
  }

  // ---- the lanes: the fused stroke (colored by speed) and each part's share ----
  const lanes = laneEls.map((el) => ({ el, g: el.getContext('2d'), k: el.dataset.fusionLane, W: 0, H: 0 }));
  function drawLane(Ln, ms) {
    const { g: c, W, H, k } = Ln;
    c.clearRect(0, 0, W, H);
    if (!D || !W || !P8) return;
    const { S, t: st } = sceneAt(ms);
    const WIN = Math.max(4000, Math.min(8000, W * 8)), t0 = st - WIN / 2, xOf = (t) => ((t - t0) / WIN) * W, m = Math.max(5, Math.min(12, H * 0.14)), Yp = (p) => m + (1 - p) * (H - 2 * m);
    if (k === 'share') {
      for (let x = 0; x < W; x += 2) {
        const t = t0 + (x / W) * WIN;
        if (t < 0 || t >= S.dur) continue;
        const P = partWeights(S.info, t);
        let y = H;
        for (const [p] of S.parts.entries()) { const hh = (P[p]?.w || 0) * H; if (!hh) continue; c.fillStyle = S.parts[p].color; c.globalAlpha = 0.85; c.fillRect(x, y - hh, 2, hh); y -= hh; }
      }
      c.globalAlpha = 1;
    } else {
      P8.guides(c, W, Yp);
      const pts = [], i0 = Math.max(0, frameAt(S, t0)), i1 = Math.min(S.N - 1, frameAt(S, t0 + WIN) + 1);
      for (let i = i0; i <= i1; i++) {
        const v = S.frames[i].f;
        if (!fin(v) || S.t[i] < t0) { if (!fin(v)) pts.push([null]); continue; }
        const pv = i > 0 && fin(S.frames[i - 1].f) ? Math.abs(v - S.frames[i - 1].f) / ((S.t[i] - S.t[i - 1]) / 1000) * 100 : 0;
        pts.push([xOf(S.t[i]), Yp(v), pv]);
      }
      P8.runs(c, pts, P8.ramp, true);
    }
    const v = k === 'share' ? undefined : S.frames[frameAt(S, st)].f;
    P8.head(c, W / 2, H, fin(v) ? Yp(v) : undefined);
  }

  // ---- the clock runs while the figure is on screen; reduced motion holds the first scene at 3 s ----
  let start = performance.now(), raf = 0, onScreen = false, pausedAt = null, near = false;
  const now = () => (still.matches ? STILL_MS : pausedAt ?? performance.now() - start);
  const paint = () => { const ms = now(); drawOverlay(ms); for (const Ln of lanes) drawLane(Ln, ms); };
  const frame = () => { raf = 0; paint(); if (onScreen && D && !still.matches) raf = requestAnimationFrame(frame); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const load = () => fetch('/fusion/scenes.json').then((r) => r.json()).then((d) => { decode(d); start = performance.now(); pausedAt = onScreen ? null : 0; kick(); }).catch(() => {});
  new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting && !near) { near = true; load(); } }, { rootMargin: '600px 0px' }).observe(fig);
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && pausedAt !== null) { start = performance.now() - pausedAt; pausedAt = null; }
    if (!onScreen && pausedAt === null) pausedAt = performance.now() - start;
    kick();
  }).observe(fig);
  const ro = new ResizeObserver(() => { [cw, ch] = fit(over, g); for (const Ln of lanes) [Ln.W, Ln.H] = fit(Ln.el, Ln.g); kick(); });
  ro.observe(over); for (const Ln of lanes) ro.observe(Ln.el);
  still.addEventListener('change', kick);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', kick);
  document.fonts?.ready.then(kick);
})();
