// The pictures of how-it-works.md, speed.md and offline.md. The diagrams are drawn over the opened sample project, from what is in it: its
// frames, the painted parts, the tracked points, the signals and shares of its Fusion run, its script. view-flow measures the frames itself.
import { curvePath } from '../curve.mjs';

const W = 792, HI = 'var(--tx-hi)', MUT = 'var(--tx-mut)', SKY = 'var(--series-sky)', ORANGE = '#E76624', ROD = '#F9B4C0', SLEEVE = '#C3D3FF';
const css = `<style>#how{position:fixed;left:0;top:0;z-index:99999;width:${W}px;background:var(--bg);font-family:'Chakra Petch';color:var(--tx);font-size:14px;line-height:1.3;box-shadow:0 0 0 8px var(--bg)}
#how *{box-sizing:border-box}#how b{font-weight:600;color:var(--tx-hi)}#how .well{background:var(--bg-sunken);border:1px solid var(--line-2);border-radius:3px;overflow:hidden;display:block}#how svg{display:block}</style>`;
const drawn = (html, pad = 14) => (s) => s.ev((h) => { const d = document.createElement('div'); d.id = 'how'; d.innerHTML = h; document.body.append(d); return document.fonts.ready.then(() => 0); }, `${css}<div style="padding:${pad}px">${html}</div>`);
const path = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');

/** Frames of the sample at these times, as pictures w wide. */
const frames = (s, times, w = 480) => s.ev(async ([times, w]) => {
  const v = document.createElement('video'), c = document.createElement('canvas'), out = []; v.muted = true; v.src = '/sample/Pawscript sample.mp4';
  await new Promise((ok) => { v.onloadeddata = ok; }); c.width = w; c.height = (w * 9) / 16;
  for (const t of times) { await new Promise((ok) => { v.onseeked = ok; v.currentTime = (t + 8) / 1000; }); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); out.push(c.toDataURL('image/jpeg', 0.92)); }
  return out;
}, [times, w]);

/** What the project holds between two times of shot i (0, 1, 2): signals 0..1 per frame, shares, points, painted parts, script. */
const held = (s, i, t0, t1) => s.ev(async ([i, t0, t1]) => {
  const tr = (await import('/src/features/tracking/tracking.svelte.js')).trackingFor(app), r = tr.runs[0], fr = r.frames, info = tr.fuseInfo(i, r), n = i ? i + 1 : '', at = [];
  fr.t.forEach((t, k) => { if (t >= t0 && t <= t1) at.push(k); });
  // 0..1 over its own range, or over that of the pair (like): a part that stands still is then a flat line
  const range = (name) => { const v = at.map((k) => r.channels[name].v[k]).filter(Number.isFinite), lo = Math.min(...v), hi = Math.max(...v); return [(lo + hi) / 2, hi - lo]; };
  const sig = (name, like = name) => { const [mid] = range(name), size = Math.max(range(name)[1], range(like)[1]); return at.map((k) => { const x = r.channels[name].v[k]; return Number.isFinite(x) ? 0.5 + (x - mid) / size : null; }); };
  // a signal has no up of its own: turned the way the script goes, as the mix turns it
  const pts = app.script, pos = (t) => { const j = pts.findIndex((p) => p.at > t), a = pts[j - 1], b = pts[j]; return a && b ? a.pos + ((b.pos - a.pos) * (t - a.at)) / (b.at - a.at) : 50; };
  const up = (v) => { const g = at.map((k) => pos(fr.t[k])), mean = g.reduce((x, y) => x + y, 0) / g.length; return v.reduce((d, x, i) => d + ((x ?? 0.5) - 0.5) * (g[i] - mean), 0) < 0 ? v.map((x) => (x == null ? null : 1 - x)) : v; };
  const P = r.points0Primary ?? r.points0, { curveAt } = await import('/dev/curve.mjs'), picks = Array.from(P.at, (t, j) => [t, P.pos[j]]), raw = at.map((k) => curveAt(picks, fr.t[k])), own = raw.map((v) => (v - Math.min(...raw)) / (Math.max(...raw) - Math.min(...raw)));
  const share = (p) => Math.round(100 * (info?.candidates.find(p)?.share ?? 0)), one = (k) => (c) => c.kind === 'single' && c.parts[0]?.startsWith(k);
  return {
    t: at.map((k) => fr.t[k]), stroke: up(sig('fused')), body: up(sig('who_c1_proj')), pair: up(sig('who_pair_proj')), rod: up(sig(`sem_c2_penis${n}_proj`, 'who_pair_proj')), sleeve: sig(`sem_c1_torso${n}_proj`, 'who_pair_proj'), own,
    share: { pair: share((c) => c.kind === 'pair'), sleeve: share(one('c1_torso')), own: share((c) => c.id === 'primary'), rod: share(one('c2_penis')) },
    pts: at.map((k) => fr.ov[k].pts.map((p) => [p[0], p[1], p[2], p[5]])), script: app.script.filter((p) => p.at >= t0 - 2000 && p.at <= t1 + 2000).map((p) => ({ at: p.at, pos: p.pos })),
    polys: app.doc.shots[i].groups.map((g) => g.poly),
  };
}, [i, t0, t1]);

/** Flow's own steps on the sample's frames from t0 to t1: the motion of every square (16 x 9) from picture to picture, less what most squares
 *  share, the strongest pattern of the whole stretch, and its speed added up. { at: the picture with the clearest way in, field: [x, y] a square there; say: 0..1 a square; line } */
const flowOf = (s, t0, t1) => s.ev(async ([t0, t1]) => {
  const v = document.createElement('video'), c = document.createElement('canvas'), N = 144, B = 20, P = 14, R = 14, step = 2000 / 30, ts = [], G = [];   // every second frame
  v.muted = true; v.src = '/sample/Pawscript sample.mp4'; await new Promise((ok) => { v.onloadeddata = ok; });
  c.width = 320; c.height = 180; const x = c.getContext('2d', { willReadFrequently: true });
  for (let t = t0; t <= t1; t += step) { await new Promise((ok) => { v.onseeked = ok; v.currentTime = (t + 8) / 1000; }); x.drawImage(v, 0, 0, 320, 180); const d = x.getImageData(0, 0, 320, 180).data, g = new Float32Array(57600); for (let i = 0; i < 57600; i++) g[i] = 0.3 * d[4 * i] + 0.6 * d[4 * i + 1] + 0.1 * d[4 * i + 2]; ts.push(t); G.push(g); }
  const rows = [], most = (a) => { const n = new Map(); for (const z of a) n.set(z, (n.get(z) ?? 0) + 1); return [...n].sort((p, q) => q[1] - p[1])[0][0]; };
  for (let f = 1; f < G.length; f++) {
    const a = G[f - 1], b = G[f], row = new Float32Array(2 * N);
    for (let q = 0; q < N; q++) {
      const x0 = (q % 16) * B, y0 = Math.floor(q / 16) * B, cost = (dx, dy) => { let e = 0, n = 0; for (let y = Math.max(y0 - P, 0, -dy); y < Math.min(y0 + B + P, 180, 180 - dy); y++) for (let u = Math.max(x0 - P, 0, -dx); u < Math.min(x0 + B + P, 320, 320 - dx); u++, n++) e += Math.abs(a[y * 320 + u] - b[(y + dy) * 320 + u + dx]); return e / Math.max(1, n); };
      let best = cost(0, 0) - 1.5, m = [0, 0];   // a flat square stays where it is
      for (let dy = -R; dy <= R; dy++) for (let dx = -5; dx <= 5; dx++) { const e = cost(dx, dy) + 0.12 * Math.hypot(dx, dy); if (e < best) { best = e; m = [dx, dy]; } }
      row[2 * q] = m[0]; row[2 * q + 1] = m[1];
    }
    for (const k of [0, 1]) { const cam = most(Array.from({ length: N }, (_, q) => row[2 * q + k])); for (let q = 0; q < N; q++) row[2 * q + k] -= cam; }
    rows.push(row);
  }
  let w = new Float32Array(2 * N).fill(1);
  for (let k = 0; k < 60; k++) { const n = new Float32Array(2 * N); for (const r of rows) { let d = 0; for (let j = 0; j < 2 * N; j++) d += r[j] * w[j]; for (let j = 0; j < 2 * N; j++) n[j] += d * r[j]; } const l = Math.hypot(...n); w = n.map((z) => z / l); }
  let sum = 0, line = rows.map((r) => (sum += r.reduce((d, z, j) => d + z * w[j], 0)));
  const up = w.reduce((d, z, j) => d + (j % 2 ? z : 0), 0) < 0 ? -1 : 1, slope = (line.at(-1) - line[0]) / (line.length - 1); line = line.map((z, i) => up * (z - i * slope)); const lo = Math.min(...line), hi = Math.max(...line);
  const say = Array.from({ length: N }, (_, q) => Math.hypot(w[2 * q], w[2 * q + 1])), top = Math.max(...say), f = rows.map((r, i) => [say.reduce((d, z, q) => d + (z > top * 0.4 ? (r[2 * q + 1] < -1 && Math.abs(r[2 * q]) < 3 ? 1 : r[2 * q + 1] > 0 ? -2 : 0) : 0), 0), i]).sort((p, q) => q[0] - p[0])[0][1];
  return { at: ts[f], field: Array.from({ length: N }, (_, q) => [rows[f][2 * q], rows[f][2 * q + 1]]), say: say.map((z) => z / top), line: line.map((z) => (z - lo) / (hi - lo)) };
}, [t0, t1]);

// ---- pieces of drawings

const line = (v, x, y, w, h, color, width, more = '') => { const p = v.map((z, i) => (z == null ? null : [x + (i / (v.length - 1)) * w, y + h - z * h])).filter(Boolean); return `<path d="${path(p)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${more}/>`; };
const poly = (p, w, h, color, o = 0.32) => `<path d="M${p.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join('L')}z" fill="${color}" fill-opacity="${o}" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
/** Strokes between the heights a and b, as a device plays them. */
const waves = (a, b) => curvePath([8, 25, 42, 59, 76, 93, 110].map((x, i) => [x, i % 2 ? b : a]));
const head = (x, y, a, color, k = 1) => `<path transform="translate(${x} ${y}) rotate(${a}) scale(${k})" d="M0 0L-9 -5V5z" fill="${color}"/>`;
const text = (x, y, t, size = 14, color = HI, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${more}>${t}</text>`;

/** A box of the video's picture, in shares of it. */
const pic = (x, y, w, h) => async (s) => { const b = await s.box('[data-testid="video-stage"]'), pw = Math.min(b.w, (b.h * 16) / 9), ph = (pw * 9) / 16, l = b.x + (b.w - pw) / 2, t = b.y + (b.h - ph) / 2; return { x: l + x * pw, y: t + y * ph, w: w * pw, h: h * ph }; };

export default {
  // how-it-works.md, "From picture to stroke": 1 to 6 as in the table under it
  'how-steps': {
    crop: '#how', pad: 0,
    async do(s) {
      const [a, b, seed, mid] = await frames(s, [300, 27167, 13200, 14900]), d = await held(s, 1, 14100, 14900), m = await held(s, 1, 21800, 25200), e = await held(s, 2, 28590, 30600), w = 118, h = 118;
      const img = (src, x, y, iw, more = '') => `<image href="${src}" x="${x}" y="${y}" width="${iw}" height="${(iw * 9) / 16}" ${more}/>`, zoom = 1.18 * h, full = (zoom * 16) / 9, ox = -(full * 0.505 - w / 2), view = (html) => `<g transform="translate(${ox.toFixed(1)} -10)">${html}</g>`;
      const trail = d.pts[0].map((_, j) => { const p = d.pts.map((f) => f[j]), last = p.at(-1); return last[3] && last[2] ? { p: p.slice(-12).map((q) => [q[0] * full, q[1] * zoom]), color: last[3] === 6 ? ROD : SLEEVE } : null; }).filter(Boolean);
      const cells = [
        ['Shots', 'Found where the picture cuts', `${img(a, -13, -14, 144)}${img(b, -13, 53, 144)}<rect y="56" width="${w}" height="6" fill="var(--bg)"/><path d="M0 59H${w}" stroke="${ORANGE}" stroke-width="2.5" stroke-dasharray="7 4"/>`],
        ['Parts', 'Painted on one frame', view(`${img(seed, 0, 0, full)}${poly(d.polys[0], full, zoom, ROD, 0.4)}${poly(d.polys[1], full, zoom, SLEEVE, 0.4)}`)],
        ['Motion', 'Followed from frame to frame', view(`${img(mid, 0, 0, full, 'opacity=".45"')}${trail.map((q) => `<path d="${path(q.p)}" fill="none" stroke="${q.color}" stroke-width="1.5" opacity=".7"/><circle cx="${q.p.at(-1)[0]}" cy="${q.p.at(-1)[1]}" r="2.8" fill="${q.color}"/>`).join('')}`)],
        ['One stroke', 'All motion mixed into one line', `${line(m.own, 6, 10, 106, 17, SLEEVE, 1.3)}${line(m.rod, 6, 34, 106, 17, ROD, 1.3)}<path d="M59 58v7" stroke="${MUT}" stroke-width="1.5"/>${head(59, 71, 90, MUT, 0.8)}${line(m.stroke, 6, 78, 106, 32, SKY, 2.8)}`],
        ['Turns', 'A point at each turn', (() => { const p = e.script.filter((q) => q.at > 28500 && q.at < 30600).map((q) => [8 + ((q.at - 28584) / 1978) * 102, 102 - q.pos * 0.86]); return `<path d="${curvePath(p)}" fill="none" stroke="${SKY}" stroke-width="2"/>${p.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${HI}"/>`).join('')}`; })()],
        ['Check', 'Corrected and published by you', `<path d="${waves(28, 88)}" fill="none" stroke="${MUT}" stroke-width="1.5" stroke-dasharray="4 3"/><path d="${waves(88, 28)}" fill="none" stroke="${SKY}" stroke-width="2.4"/><circle cx="96" cy="96" r="14" fill="var(--ok)" stroke="var(--bg-sunken)" stroke-width="3"/><path d="M89 96l5 5l9 -10" fill="none" stroke="#07080B" stroke-width="3"/>`],
      ];
      await drawn(`<div style="display:flex;justify-content:space-between">${cells.map(([t, c, svg], i) => `<div class="step" style="width:${w}px;position:relative"><svg class="well" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${svg}</svg><div style="font-size:16px;margin-top:8px"><b>${t}</b></div><div style="font-size:13px;line-height:1.25;margin-top:2px">${c}</div>${i < 5 ? `<svg style="position:absolute;left:${w}px;top:${h / 2 - 6}px" width="12" height="12"><path d="M2 1L10 6L2 11z" fill="${ORANGE}"/></svg>` : ''}</div>`).join('')}</div>`, 6)(s);
    },
    marks: ['Shots', 'Parts', 'Motion', 'One stroke', 'Turns', 'Check'].map((label, i) => ({ on: `#how .step:nth-child(${i + 1})`, label, side: 't' })),
  },
  // how-it-works.md, "One stroke from many parts": the shares and signals of shot 2
  'how-mix': {
    crop: '#how', pad: 0,
    async do(s) {
      const d = await held(s, 1, 21800, 26900), X = 252, w = 476, rows = [['The rod against the sleeve', 'pair', ORANGE], ['The tracker\'s own choice', 'own', 'var(--series-gray)'], ['The rod on its own', 'rod', ROD], ['The sleeve on its own', 'sleeve', SLEEVE]];
      const H = 50, end = X + w, all = rows.length * H, y2 = all + 34;
      await drawn(`<svg width="764" height="${y2 + 112}" font-family="'Chakra Petch'">${rows.map(([t, k, c], i) => { const y = i * H; return `<rect x="${X}" y="${y}" width="${w}" height="${H - 8}" fill="var(--bg-sunken)" stroke="var(--line-1)"/>${line(d[k], X + 4, y + 6, w - 8, H - 20, c, 1.6)}${text(0, y + 18, t, 15)}<rect y="${y + 26}" width="150" height="7" fill="var(--line-1)"/><rect y="${y + 26}" width="${1.5 * d.share[k]}" height="7" fill="${c}"/>${text(232, y + 34, d.share[k] + ' %', 15, HI, 'text-anchor="end" font-weight="600"')}${d.share[k] ? `<path d="M${end + 6} ${y + 21}H${end + 30}" stroke="${c}" stroke-width="${Math.max(1.5, d.share[k] / 6)}"/>` : ''}`; }).join('')}
<path d="M${end + 32} 16V${y2 + 50}H${end + 16}" fill="none" stroke="${MUT}" stroke-width="2"/>${head(end + 6, y2 + 50, 180, MUT, 1.2)}
<rect x="${X}" y="${y2}" width="${w}" height="104" fill="var(--bg-sunken)" stroke="var(--line-3)"/>${line(d.stroke, X + 4, y2 + 12, w - 8, 80, SKY, 4)}${text(0, y2 + 44, 'One stroke', 20, HI, 'font-weight="600"')}${text(0, y2 + 66, 'The mix, by these shares', 14, 'var(--tx)')}</svg>`)(s);
    },
  },
  // how-it-works.md, "From a line to points": the line of shot 3 and the points made of it
  'how-turns': {
    crop: '#how', pad: 0,
    async do(s) {
      const t0 = 28400, t1 = 30750, d = await held(s, 2, t0, t1), w = 764, x = (t) => ((t - t0) / (t1 - t0)) * w, y1 = 28, h = 116, y2 = 206, near = (t) => d.t.reduce((b, v, i) => (Math.abs(v - t) < Math.abs(d.t[b] - t) ? i : b), 0);
      const all = d.script.map((p) => [x(p.at), y1 + 12 + (1 - d.body[near(p.at)]) * (h - 24), y2 + 12 + (1 - p.pos / 100) * (h - 24)]), on = all.filter(([a]) => a > 0 && a < w);
      await drawn(`<svg width="${w}" height="${y2 + h}" font-family="'Chakra Petch'">${text(0, 16, '<tspan font-weight="600">The line from the tracker</tspan><tspan dx="10" fill="var(--tx)" font-size="14">a dot for every frame, a ring at each turn</tspan>', 17)}${text(0, y2 - 12, '<tspan font-weight="600">The script</tspan><tspan dx="10" fill="var(--tx)" font-size="14">a point at each turn, a curve from one to the next</tspan>', 17)}
<rect y="${y1}" width="${w}" height="${h}" fill="var(--bg-sunken)" stroke="var(--line-2)"/><rect y="${y2}" width="${w}" height="${h}" fill="var(--bg-sunken)" stroke="var(--line-2)"/>
${on.map(([a, b, c]) => `<path d="M${a} ${b}V${y1 + h}M${a} ${y2}V${c}" stroke="${ORANGE}" stroke-width="1.5" stroke-dasharray="3 4" opacity=".75"/>`).join('')}
${line(d.body, 0, y1 + 12, w, h - 24, 'var(--series-violet)', 2.5)}${d.body.map((v, i) => `<circle cx="${(i / (d.body.length - 1)) * w}" cy="${y1 + 12 + (1 - v) * (h - 24)}" r="2.2" fill="${HI}"/>`).join('')}${on.map(([a, b]) => `<circle cx="${a}" cy="${b}" r="7" fill="var(--bg-sunken)" stroke="${ORANGE}" stroke-width="2.5"/>`).join('')}
<clipPath id="lane"><rect y="${y2}" width="${w}" height="${h}"/></clipPath><path clip-path="url(#lane)" d="${curvePath(all.map(([a, , c]) => [a, c]))}" fill="none" stroke="${SKY}" stroke-width="2.5"/>${on.map(([a, , c]) => `<circle cx="${a}" cy="${c}" r="5" fill="${HI}"/>`).join('')}</svg>`)(s);
    },
  },
  // how-it-works.md and tracking.md, the quick pass: measured on the frames of shot 2, as Flow does
  'view-flow': {
    crop: '#how', pad: 0,
    async do(s) {
      const f = await flowOf(s, 21800, 27067), [pic] = await frames(s, [f.at], 960), w = 448, h = 252, q = w / 16, X = w + 44, L = 764 - X, on = (i) => f.say[i] > 0.4;
      await drawn(`<svg width="764" height="${h + 26}" font-family="'Chakra Petch'">${text(0, 14, 'The motion of every square', 15, HI, 'font-weight="600"')}${text(X, 14, 'The strongest pattern is the stroke', 15, HI, 'font-weight="600"')}
<g transform="translate(0 26)"><image href="${pic}" width="${w}" height="${h}" opacity=".6"/>${f.field.map(([dx, dy], i) => { const x = (i % 16) * q, y = Math.floor(i / 16) * q, cx = x + q / 2, cy = y + q / 2, l = Math.hypot(dx, dy), k = Math.min(2.6, 24 / l), ex = cx + dx * k, ey = cy + dy * k; return `<rect x="${x}" y="${y}" width="${q}" height="${q}" fill="${on(i) ? ORANGE : 'none'}" fill-opacity=".32" stroke="${on(i) ? ORANGE : '#fff'}" stroke-opacity="${on(i) ? 0.9 : 0.16}"/>${l < 0.5 ? `<circle cx="${cx}" cy="${cy}" r="1.5" fill="#fff" opacity=".6"/>` : `<path d="M${cx - (dx * k) / 2} ${cy - (dy * k) / 2}L${ex - (dx * k) / 2} ${ey - (dy * k) / 2}" stroke="#fff" stroke-width="2"/>${head((ex + cx) / 2 + (dx / l) * 5, (ey + cy) / 2 + (dy / l) * 5, (Math.atan2(dy, dx) * 180) / Math.PI, '#fff', 0.8)}`}`; }).join('')}
<path d="M${w + 10} ${h / 2}H${w + 26}" stroke="${ORANGE}" stroke-width="3"/>${head(w + 36, h / 2, 0, ORANGE, 1.3)}<rect x="${X}" width="${L}" height="${h}" fill="var(--bg-sunken)" stroke="var(--line-2)"/>${line(f.line, X + 8, 40, L - 16, h - 80, SKY, 3)}</g></svg>`)(s);
    },
  },
  // speed.md: to scale, the times of its table
  'speed-hour': {
    crop: '#how', pad: 0,
    async do(s) {
      const w = 764, m = w / 60, halo = 'stroke="var(--bg)" stroke-width="8" paint-order="stroke"', bar = (y, a, b, c, t, sub, tx = b * m + 12) => `<rect x="${a * m}" y="${y}" width="${(b - a) * m}" height="40" rx="2" fill="${c}"/>${text(tx, y + 18, t, 17, HI, `font-weight="600" ${halo}`)}${text(tx, y + 35, sub, 14, 'var(--tx)', halo)}`, shots = await frames(s, Array.from({ length: 11 }, (_, i) => 700 + i * 4300), 160);
      await drawn(`<svg width="${w}" height="236" font-family="'Chakra Petch'"><clipPath id="film"><rect y="22" width="${w}" height="40" rx="2"/></clipPath>${text(0, 14, 'One hour of video', 17, HI, 'font-weight="600"')}<g clip-path="url(#film)">${shots.map((p, i) => `<image href="${p}" x="${i * 71}" y="22" width="71.2" height="40"/>`).join('')}</g><rect x=".5" y="22.5" width="${w - 1}" height="39" rx="2" fill="none" stroke="var(--line-4)"/>
${Array.from({ length: 7 }, (_, i) => `<path d="M${Math.min(w - 0.5, i * 10 * m + 0.5)} 66V206" stroke="var(--line-2)"/>${text(i ? (i < 6 ? i * 10 * m : w) : 0, 224, i ? `${i * 10} min` : '0', 13, MUT, `text-anchor="${i ? (i < 6 ? 'middle' : 'end') : 'start'}"`)}`).join('')}
${bar(84, 0, 10, 'var(--series-violet)', 'Detect finds the shots', '10 minutes, 6 times real time')}${bar(146, 10, 14, SKY, 'Flow track makes the first script', '4 minutes, 15 times real time')}</svg><div style="margin-top:10px;font-size:14px">Measured on a <b>Radeon RX 9070 XT</b>, on six live action videos that are one hour long together.</div>`)(s);
    },
  },
  // offline.md, "What stays and what goes out": 1 to 5 as in the table under it
  'offline-connections': {
    crop: '#how', pad: 0,
    async do(s) {
      const [pic] = await frames(s, [22000]), d = await held(s, 1, 21800, 26900), y = [0, 84, 190, 274], h = 70, X = 474, w = 290;
      const box = (i, t, sub, dash) => `<g class="n${i + 2}"><rect x="${X + 0.5}" y="${y[i] + 0.5}" width="${w - 1}" height="${h - 1}" rx="3" fill="var(--bg-card)" stroke="${dash ? 'var(--line-ctl)' : SKY}" ${dash ? 'stroke-dasharray="6 4"' : ''}/>${text(X + 14, y[i] + 29, t, 16, HI, 'font-weight="600"')}${text(X + 14, y[i] + 51, sub, 14, 'var(--tx)')}</g><path d="M378 ${y[i] + h / 2}H${dash ? X - 10 : X}" stroke="${dash ? 'var(--line-ctl-hover)' : SKY}" stroke-width="2" ${dash ? 'stroke-dasharray="6 5"' : ''}/>${dash ? head(X - 2, y[i] + h / 2, 0, 'var(--line-ctl-hover)') : ''}${head(369, y[i] + h / 2, 180, dash ? 'var(--line-ctl-hover)' : SKY)}`;
      await drawn(`<svg width="764" height="345" font-family="'Chakra Petch'"><g class="n1"><rect x="1" y="1" width="366" height="342" rx="4" fill="var(--bg-raised)" stroke="var(--ok)" stroke-width="2"/>${text(20, 34, 'Your PC', 22, HI, 'font-weight="600"')}${text(20, 56, 'Your videos and scripts stay here', 15, 'var(--ok-ink)')}
${text(20, 92, 'Videos', 15, HI)}<image href="${pic}" x="20" y="102" width="150" height="84"/>${text(198, 92, 'Trackers', 15, HI)}<image href="${pic}" x="198" y="102" width="150" height="84" opacity=".22"/>${[[d.polys[1], SLEEVE], [d.polys[0], ROD]].map(([p, c]) => `<g transform="translate(198 102)">${poly(p, 150, 84, c, 0.75)}</g>`).join('')}
<path d="M174 144h10" stroke="${MUT}" stroke-width="2"/>${head(194, 144, 0, MUT)}<path d="M273 190v14" stroke="${MUT}" stroke-width="2"/>${head(273, 214, 90, MUT)}
${text(20, 210, 'Scripts and projects', 15, HI)}<rect x="20" y="220" width="328" height="70" fill="var(--bg-sunken)" stroke="var(--line-2)"/>${line(d.stroke, 26, 230, 316, 50, SKY, 2.5)}${text(20, 320, 'Works with the network cable unplugged', 15, 'var(--tx)')}</g>
${box(0, 'dl.openvalence.org', 'Runtime and models, once')}${box(1, 'pawscript.app or github.com', 'The check for a new version')}${text(X, 178, 'Only if you set them up', 15, HI)}${box(2, 'Your Stash server', 'At the address you enter', true)}${box(3, 'Your Valence hub', 'At the address you enter', true)}</svg>`)(s);
    },
    marks: [{ on: '#how .n1', label: 'On your PC', side: 'l' }, ...['dl.openvalence.org', 'pawscript.app or github.com', 'Your Stash server', 'Your Valence hub'].map((label, i) => ({ on: `#how .n${i + 2}`, label, side: 'r' }))],
  },
  // how-it-works.md, "The tracker's view": 1 to 6 as in the table under it
  'how-tracker-view': {
    size: [1000, 900], tab: 'track', at: 24440, view: [21800, 26690],
    set: { 'tracking.shaftOverlay': false, 'tracking.blobs.fusion': false, 'tracking.blobs.camera': false, 'tracking.dock.hidden': ['g1', 'g2', 'g3', 'g4'], 'tracking.blobs.bodiesOpacity': 0, 'tracking.blobs.heatOpacity': 100, 'timeline.hiddenKinds': ['base', 'secondary', 'modifiers', 'moments', 'shots'] },
    async do(s) {
      await s.cmd('layout.toggleLeft', 'layout.toggleRight', 'video.sim', 'timeline.autorange');
      await s.ev(() => { app.transact('Clean', () => { app.doc.fx = []; }); app.layout.setRow('timeline.overview', { collapsed: true }); });
      await s.ev(() => { for (const r of document.querySelectorAll('[data-row]')) if (/hidden/i.test(r.textContent)) r.style.display = 'none'; });   // their stubs say only that they are hidden
      const b = await s.box('.tbar'); await s.drag({ x: 500, y: b.y - 2, w: 1, h: 1 }, { x: 500, y: b.y + 110, w: 1, h: 1 }); await s.wait(600);
    },
    crop: async (s) => { const v = await s.box('[data-area="video"]'), e = await s.box('[data-testid="run-strip"]'); return { x: 0, y: v.y, w: 1000, h: e.y - v.y }; }, pad: 0, colors: 56,
    marks: [
      { on: pic(0.437, 0.012, 0.222, 0.095), label: 'Dashed outline', side: 'r' }, { on: pic(0.45, 0.39, 0.1, 0.24), label: 'Small dots', side: 'r', to: [0.45, 0.93] },
      { on: pic(0.505, 0.215, 0.16, 0.11), label: 'Label and cross', side: 'r', to: [1, 0.2] }, { on: pic(0.45, 0.64, 0.06, 0.36), label: 'Dashed line', side: 'r', to: [0.3, 0.6] },
      { on: '[data-testid="tracker-dock"]', label: 'Column at the left', side: 'l' }, { on: (s) => s.lane(21800, 26690), label: 'Line on the lane', side: 'r', to: [0.926, 0] },
    ],
  },
};
