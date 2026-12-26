// paw-7cxb: a second stroke over a SAM group re-prompts SAM with all of its strokes and grows past a line the first stopped at.
import { test } from 'node:test';
import assert from 'node:assert/strict';

async function tool() {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
    const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), GJ = await server.ssrLoadModule('/src/features/tracking/groups.js');
    const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
    doc.media = { ...(doc.media || {}), path: 'C:\clip.mp4' };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
    const tr = app.tracking = T.trackingFor(app); app.mode = 'track';
    app.player.timeMs = 1000;
    const G = GS.groupsFor(app), toasts = [];
    app.toast = (m, k) => toasts.push([m, k]);
    G.toggle(true);
    G.app.settings.set('tracking.groups.grow', true);
    const { w, h } = G.size, reqs = [];
    const rect = (x0, x1, y0 = 0.38, y1 = 0.62) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = (x + 0.5) / w >= x0 && (x + 0.5) / w < x1 && (y + 0.5) / h >= y0 && (y + 0.5) / h < y1 ? 1 : 0; return { mask: GJ.encodeMask({ w, h, a }), score: 0.9, area: 0 }; };
    let answer = () => ({ result: { mask_wh: [w, h], masks: [] } });
    tr.job = (label, req) => { reqs.push(req); return Promise.resolve(answer(req)); };
    const px = (g) => G.maskFor(g).a.reduce((s, v) => s + (v >= 0.5), 0);
    const inB = (g) => { const m = G.maskFor(g); let n = 0; for (let y = 0; y < h; y++) for (let x = Math.ceil(0.55 * w); x < 0.75 * w; x++) n += m.a[y * w + x] >= 0.5; return n; };
    const scribble = async (x0, x1, y = 0.5) => { assert.ok(G.begin(x0, y, false)); for (let i = 1; i <= 30; i++) G.move(x0 + ((x1 - x0) * i) / 30, y); G.end(); await new Promise((r) => setTimeout(r, 10)); };
    const encL = (x, y, r) => {   // a disc + the low-res logits the sidecar sends with `logits: true`
      const a = new Float32Array(w * h); for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) a[Y * w + X] = Math.hypot(X + 0.5 - x, Y + 0.5 - y) < r ? 1 : 0;
      const q = new Int8Array(256 * 256);
      for (let Y = 0; Y < 256; Y++) for (let X = 0; X < 256; X++) q[Y * 256 + X] = Math.max(-127, Math.min(127, Math.round(Math.max(-12, Math.min(12, (r - Math.hypot(((X + 0.5) / 256) * w - x, ((Y + 0.5) / 256) * h - y)) * 1.5)) / 0.25)));
      return { mask: GJ.encodeMask({ w, h, a }), score: 0.9, area: 0, logits: { w: 256, h: 256, s: 0.25, b64: Buffer.from(q.buffer).toString('base64') } };
    };
    const settle = async () => { for (let i = 0; i < 400 && (G.dial?.busy || G.dial?.pend); i++) await new Promise((r) => setTimeout(r, 5)); };
    return { server, app, G, tr, reqs, toasts, rect, encL, settle, w, h, px, inB, scribble, setAnswer: (f) => { answer = f; } };
  } catch (e) { server.close(); throw e; }   // paw-us5qj: a load that throws leaves no server behind; not awaited: with a module that never finishes loading, close() never returns
}

test('paw-7cxb: a stroke painted from a SAM group past the line it stopped at grows the group across it', async () => {
  const t = await tool();
  try {
    const { G, reqs, rect, w, h } = t;
    // the part is x 0.2 .. 0.8; a countershade line at x 0.5 stopped SAM: its answers for the left alone end there
    t.setAnswer((req) => ({ result: { mask_wh: [w, h], masks: req.pos.some(([x]) => x > 0.52) ? (req.single ? [rect(0.2, 0.8)] : [rect(0.2, 0.5), rect(0.2, 0.8)]) : [rect(0.3, 0.45), rect(0.2, 0.5)] } }));
    await t.scribble(0.25, 0.45);
    assert.equal(G.groups.length, 1);
    assert.equal(t.inB(G.groups[0]), 0, 'the first stroke stopped at the line');
    const a1 = t.px(G.groups[0]);
    await t.scribble(0.4, 0.72);
    assert.equal(reqs.length, 2, 'the second stroke asked SAM');
    assert.ok(reqs[1].pos.some(([x]) => x < 0.3) && reqs[1].pos.some(([x]) => x > 0.6), 'all strokes are positives');
    assert.equal(G.groups.length, 1, 'the same group');
    assert.ok(t.inB(G.groups[0]) > 0.8 * 0.2 * 0.2 * w * h, `the group reached past the line: ${t.inB(G.groups[0])} px there, ${a1} -> ${t.px(G.groups[0])}`);
  } finally { await t.server.close(); }
});

test('paw-7cxb: a first SAM answer that did not grow (the stroke alone) grows on the next stroke, however much bigger the part is', async () => {
  const t = await tool();
  try {
    const { G, reqs, rect, w, h, toasts } = t;
    // the first answer is the stroke's own strip; the part (x 0.2 .. 0.8) is far more than twelve times it
    t.setAnswer((req) => ({ result: { mask_wh: [w, h], masks: reqs.length > 1 ? [rect(0.2, 0.8)] : [rect(0.36, 0.44, 0.48, 0.52)] } }));
    await t.scribble(0.37, 0.43);
    assert.equal(G.groups.length, 1);
    const a1 = t.px(G.groups[0]);
    await t.scribble(0.38, 0.7);
    assert.equal(reqs.length, 2);
    assert.ok(t.px(G.groups[0]) > 12 * a1 && t.inB(G.groups[0]) > 0, `the group grew to the part: ${a1} -> ${t.px(G.groups[0])} px (${toasts.map(([m]) => m).join(' | ')})`);
  } finally { await t.server.close(); }
});

test('paw-7cxb: a SAM group keeps its strokes through a rename: the next stroke re-prompts with all of them and the prior mask', async () => {
  const t = await tool();
  try {
    const { G, reqs, rect, w, h } = t;
    t.setAnswer((req) => ({ result: { mask_wh: [w, h], masks: req.pos.some(([x]) => x > 0.52) ? [rect(0.2, 0.8)] : [rect(0.3, 0.45), rect(0.2, 0.5)] } }));
    await t.scribble(0.25, 0.45);
    G.name('c1_thigh_l');
    assert.equal(G.groups[0].name, 'c1_thigh_l');
    await t.scribble(0.4, 0.72);
    assert.ok(reqs[1].pos.some(([x]) => x < 0.3), 'the first stroke is still a positive');
    assert.ok(reqs[1].mask?.rle?.length, 'the SAM mask of the group is the prior');
    assert.ok(t.inB(G.groups[0]) > 0 && G.maskFor(G.groups[0]).a[Math.floor(0.5 * h) * w + Math.floor(0.25 * w)] >= 0.5, 'grown, the region of the first stroke kept');
  } finally { await t.server.close(); }
});

test('paw-7cxb: Alt + wheel moves a fresh SAM group every notch, either way, even when SAM says the same again', async () => {
  const t = await tool();
  try {
    const { G, w, h, encL, settle } = t;
    const cx = w * 0.4, cy = h * 0.5;
    t.setAnswer(() => ({ result: { mask_wh: [w, h], masks: [encL(cx, cy, 20)] } }));   // SAM's answer is the part, and it keeps saying so
    assert.ok(G.begin(0.4, 0.5, false)); G.end(); await new Promise((r) => setTimeout(r, 10));
    const seq = [t.px(G.groups[0])];
    for (const dir of [1, 1, -1, -1, -1, 1]) {
      assert.ok(G.dialNotch(dir, [0.4, 0.5])); await settle();
      assert.doesNotMatch(G.dial.label, /no more/, `notch ${seq.length}: ${G.dial.label}`);
      seq.push(G.dial.mask.a.reduce((s, v) => s + (v >= 0.5), 0));
    }
    G.commitDial();
    for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], 'every notch moves it: ' + seq.join(' '));
    assert.ok(seq[2] > seq[1] && seq[1] > seq[0] && seq[5] < seq[4] && seq[6] > seq[5], 'the way it was asked: ' + seq.join(' '));
  } finally { await t.server.close(); }
});

test('a looser notch never shows less than the notch before it, a tighter one never more (a hand-painted group, the margin taken once)', async () => {
  const t = await tool();
  try {
    const { G, w, h, encL, settle } = t;
    G.app.settings.set('tracking.groups.grow', false);   // a hand-painted, ragged group: SAM's notches are cleaned with the margin, the painted one was too
    assert.ok(G.begin(0.3, 0.5, false));
    for (const [x, y] of [[0.5, 0.5], [0.45, 0.44], [0.35, 0.44], [0.33, 0.57], [0.42, 0.57]]) for (let i = 1; i <= 10; i++) G.move(x - 0.01 * (10 - i), y);
    G.end(); await new Promise((r) => setTimeout(r, 10));
    assert.equal(G.groups.length, 1);
    t.setAnswer(() => ({ result: { mask_wh: [w, h], masks: [encL(w * 0.4, h * 0.5, 40)] } }));   // SAM: the bigger part round it
    const shown = () => G.dial.mask.a.reduce((s, v) => s + (v >= 0.5), 0), seq = [t.px(G.groups[0])];
    for (const dir of [1, 1, 1, 1, -1, -1, -1, -1, -1, -1]) { assert.ok(G.dialNotch(dir, [0.4, 0.5])); await settle(); seq.push(shown()); }
    G.commitDial();
    for (let i = 1; i <= 4; i++) assert.ok(seq[i] >= seq[i - 1], `looser +${i} shows no less: ${seq.join(' ')}`);
    for (let i = 5; i < seq.length; i++) assert.ok(seq[i] <= seq[i - 1], `a tighter notch shows no more: ${seq.join(' ')}`);
  } finally { await t.server.close(); }
});

test('paw-7cxb: a wheel click the other way is a notch at once (what the last turn left never eats it); a line-mode click is one too', async () => {
  const t = await tool();
  try {
    const { G } = t, calls = [];
    G.dialNotch = (n) => { calls.push(n); return true; };
    G.dialWheel(-30, 0, 0.4, 0.5);    // a touchpad nudge up, under a notch
    G.dialWheel(100, 0, 0.4, 0.5);    // one click down
    assert.deepEqual(calls, [-1], 'the click down is a tighter notch');
    G.dialWheel(-100, 0, 0.4, 0.5);
    assert.deepEqual(calls, [-1, 1]);
    G.dialWheel(-3, 1, 0.4, 0.5);     // one click in lines (3 lines)
    assert.deepEqual(calls, [-1, 1, 1]);
  } finally { await t.server.close(); }
});

test('paw-7cxb: Alt + wheel while a grow stroke waits for SAM is kept and runs on the grown group', async () => {
  const t = await tool();
  try {
    const { G, w, h, encL, settle } = t;
    let release;
    t.tr.job = (label, req) => { t.reqs.push(req); return t.reqs.length === 1 ? new Promise((res) => { release = () => res({ result: { mask_wh: [w, h], masks: [encL(w * 0.4, h * 0.5, 20)] } }); }) : Promise.resolve({ result: { mask_wh: [w, h], masks: [encL(w * 0.4, h * 0.5, 20)] } }); };
    assert.ok(G.begin(0.4, 0.5, false)); G.end();
    assert.ok(G.draft?.waiting);
    assert.ok(G.dialNotch(1, [0.4, 0.5]), 'the notch is taken');
    release(); await new Promise((r) => setTimeout(r, 20)); await settle();
    assert.ok(G.dial, 'the notch ran once the group landed'); assert.match(G.dial.label, /looser \+1/);
  } finally { await t.server.close(); }
});
