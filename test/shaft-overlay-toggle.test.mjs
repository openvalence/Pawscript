// paw-6cx3a: the shaft on the video is a View toggle (tracking.shaftOverlay), cuts nothing out of the other layers, and with its SAM
// mask on show draws only what the mask can't show (drawShaft inMask). Synthetic shafts only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as SO from '../src/features/tracking/shaft-overlay.js';

const { drawShaft, maskNames, inMaskOf } = SO;
const A = 16 / 9, CW = 1280, CH = 720, E = { map: (x, y) => [x * CW, y * CH], w: CW, h: CH };
const root = fileURLToPath(new URL('..', import.meta.url));

function stub() {
  const log = { dash: [], strokes: [], fills: [], text: [], clips: 0 };
  const ctx = {
    globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', textBaseline: '', lineCap: '', lineJoin: '', _dash: '',
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, rect() {}, clip() { log.clips++; },
    fill() { log.fills.push({ style: this.fillStyle, alpha: this.globalAlpha }); }, fillRect() {}, strokeRect() {}, fillText(s) { log.text.push(s); },
    stroke() { log.strokes.push({ style: this.strokeStyle, width: this.lineWidth, dash: this._dash }); },
    setLineDash(d) { this._dash = d.join(','); log.dash.push(this._dash); }, measureText: (s) => ({ width: 6 * s.length }),
  };
  return { ctx, log };
}
const shaft = (x = 0.5, y = 0.5, ang = -0.6, vis = 0.12) => {
  const u = [Math.cos(ang), Math.sin(ang)];
  return { name: 'c1_penis', base: [x, y], entry: [x + (vis * u[0]) / A, y + vis * u[1]], u, w: 0.04, in: 0.4, conf: 0.9, knot: null, state: 'seen' };
};
const draw = (o = {}) => { const { ctx, log } = stub(); const r = drawShaft(ctx, E, shaft(), { color: 'c', ink: 'i', back: 'b', aspect: A, full: 0.3, ...o }); return { r, log }; };
const outline = (log) => log.strokes.filter((s) => s.style === 'c' && s.width === 1.5 && s.dash === '');   // the visible part's solid outline

test('inMask: no visible-part outline or fill; the ghost, the entry bar and its label, the 0 / 50 / 100 ticks and the script stay', () => {
  const full = draw({ script: { p: 90, color: 'sc' } }), mask = draw({ script: { p: 90, color: 'sc' }, inMask: true });
  assert.equal(outline(full.log).length, 1, 'today: the visible part outlined');
  assert.equal(outline(mask.log).length, 0, 'in the mask: no outline');
  assert.ok(!mask.log.fills.some((f) => f.style === 'c' && Math.abs(f.alpha - 0.08) < 1e-9), 'and no fill over the mask');
  for (const { log } of [full, mask]) {
    assert.ok(log.strokes.some((s) => s.style === 'c' && s.dash === '5,4'), 'the ghost (dashed) to the full length');
    assert.ok(log.strokes.some((s) => s.style === 'i' && s.width === 2.25), 'the entry bar');
    assert.ok(log.text.some((t) => /^tracked \d+/.test(t)), 'its label');
    for (const p of ['0', '50', '100']) assert.ok(log.text.includes(p), `tick ${p}`);
    assert.ok(log.fills.some((f) => f.style === 'sc') && log.text.includes('script 90'), 'the script diamond');
    assert.ok(log.strokes.some((s) => s.style === '#F5B94D'), 'its gap line');
  }
  assert.ok(mask.r.w > 0 && mask.r.handles?.tip && mask.r.outline.length > 3, 'the click target, the handles and the near reach stay');
});

test('the shaft\'s mask: an added part (mask_part), a SAM run\'s own object (mask_of into modGroups), a penis painted as two', () => {
  assert.deepEqual(maskNames({ masks: [[], []], mask_part: ['c1_penis', 'c2_anus'] }, null), ['c1_penis', 'c2_anus']);
  assert.deepEqual(maskNames({ masks: [[], []], mask_of: [1, 0] }, { modGroups: ['c2_anus', 'c1_penis'] }), ['c1_penis', 'c2_anus']);
  assert.deepEqual(maskNames({ masks: [[]] }, {}), [null], 'nothing names it');
  assert.deepEqual(maskNames({}, null), []);
  assert.equal(inMaskOf('c1_penis', ['c2_anus', 'c1_penis2']), true);
  assert.equal(inMaskOf('c1_penis', ['c2_penis', null]), false, 'another character\'s');
  assert.equal(inMaskOf('c1_penis', []), false, 'no mask: the full outline');
});

test('nothing is cut out: keepOff is gone and the overlay clips nothing round the shaft; the toggle gates the shaft', () => {
  assert.equal(SO.keepOff, undefined);
  const src = readFileSync(new URL('../src/features/tracking/TrackingOverlay.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /keepOff|evenodd/);
  assert.match(src, /const shOn = app\.settings\.get\('tracking\.shaftOverlay', true\) !== false;/);
  assert.match(src, /shSoon = !shOn \? null :/, 'off: no shaft, so no gauge and no handles');
  assert.match(src, /inMask: inMaskOf\(sh\.name, masked\)/);
});

let server, M, Q;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  Q = await server.ssrLoadModule('/src/features/tracking/commands.js');
});
after(() => server?.close());

test('View > Show the shaft on the video: on by default, the command flips tracking.shaftOverlay', () => {
  const app = M.createMockApp({ doc: M.sampleDoc(), keys: false, backend: M.mockBackend() });
  const toasts = [];
  app.toast = (s) => toasts.push(s);
  const c = Q.default.find((x) => x.id === 'tracking.shaftOverlay');
  assert.equal(c.menu, 'View');
  assert.equal(c.checked(app), true, 'on by default');
  c.run(app);
  assert.equal(app.settings.get('tracking.shaftOverlay'), false);
  assert.equal(c.checked(app), false);
  c.run(app);
  assert.equal(app.settings.get('tracking.shaftOverlay'), true);
  assert.deepEqual(toasts, ['Shaft on the video off', 'Shaft on the video on']);
});
