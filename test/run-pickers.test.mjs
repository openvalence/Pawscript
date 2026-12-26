// The run row's pickers (src/features/tracking/run-pickers.js): the source radios and "Measured against", as the row, the
// Inspector and the run strip's piece menu draw them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceItems, againstItems, drawWindow, drawPath, sizeTip } from '../src/features/tracking/run-pickers.js';

const ch = (v) => ({ t: [0, 500, 1000], v });
const run = { id: 'r1', channels: { proj_cam: ch([0.1, 0.5, 0.2]), cam_x: ch([0.3, 0.4, 0.3]) }, scenes: [{ start_ms: 0, end_ms: 10000 }], notes: [] };
const fake = (over = {}) => {
  const log = [];
  return { log, scenes: [{ start_ms: 0, end_ms: 10000 }], app: {}, runRanges: [],
    shotSource: () => 'proj_cam', shotDerive: () => null, againstFixed: () => null,
    shaftOffer: () => ({ ok: false, why: 'no shaft pass in this run: paint the penis and track again' }),
    setSource: (c, id) => log.push(['source', c, id]), setAgainst: (a, id) => log.push(['against', a, id]), ...over };
};
const flat = (items) => items.flatMap((it) => (it.items ? [it, ...flat(it.items)] : [it]));

test('sourceItems gives radios with one checked, and a row writes through setSource for the run', () => {
  const tr = fake(), items = flat(sourceItems(tr, run, 0)), radios = items.filter((it) => it.type === 'radio');
  assert.ok(radios.length >= 3, 'the tracker\'s choice, the shaft and the channels');
  assert.equal(radios.filter((it) => it.checked).length, 1, 'one checked');
  radios.find((it) => it.checked).run();
  assert.deepEqual(tr.log, [['source', 'proj_cam', 'r1']]);
});

test('a grayed row has a short label and its reason as the tip', () => {
  const shaft = sourceItems(fake(), run, 0).find((it) => it.peek?.source === 'shaft');
  assert.equal(shaft.label, 'Shaft');
  assert.ok(shaft.disabled);
  assert.match(shaft.tip, /^No shaft read in this shot\nNo shaft pass in this run/);
  for (const it of flat(sourceItems(fake(), run, 0))) assert.doesNotMatch(it.label || '', /\u2014|not here/, it.label);
});

test('againstItems: Camera, None, then Camera removal…; no Strength / Smooth radios', () => {
  const items = againstItems(fake(), run, 0), labels = items.map((it) => it.label).filter(Boolean);
  assert.deepEqual(labels, ['Camera', 'None', 'Camera removal…']);
  assert.equal(items.find((it) => it.checked)?.label, 'Camera');
  assert.ok(!flat(items).some((it) => /Strength|Smooth|%|ms$/.test(it.label || '')), 'no camera removal radios');
});

test('Camera removal… unfolds Adjust\'s camera fold and shows the Inspector', () => {
  const set = {}, shown = [];
  const tr = fake({ app: { settings: { get: (k, d) => set[k] ?? d, set: (k, v) => { set[k] = v; } }, showPanel: (p) => shown.push(p) }, select() {} });
  againstItems(tr, run, 0).at(-1).run();
  assert.equal(tr.bandOpen, true);
  assert.equal(set['tracking.panel.open'].camera, true);
  assert.deepEqual(shown, ['timeline.inspector']);
});

test('drawWindow: a short shot whole, a longer one 8 s around the playhead, held inside the shot', () => {
  const s = { start_ms: 10000, end_ms: 40000 };
  assert.deepEqual(drawWindow({ start_ms: 1000, end_ms: 6000 }, 99999), [1000, 6000]);
  assert.deepEqual(drawWindow(s, 25000), [21000, 29000]);
  assert.deepEqual(drawWindow(s, 11000), [10000, 18000]);
  assert.deepEqual(drawWindow(s, 0), [10000, 18000]);
  assert.deepEqual(drawWindow(s, 90000), [32000, 40000]);
});

test('drawPath: 100 at the top, only the shot\'s points, nothing where the source has none', () => {
  const s = { start_ms: 0, end_ms: 1000 };
  assert.equal(drawPath([{ at: 0, pos: 0 }, { at: 500, pos: 100 }, { at: 1000, pos: 50 }], s, [0, 1000]), 'M0.00 100L50.00 0');
  assert.equal(drawPath([], s, [0, 1000]), '');
  assert.equal(drawPath(null, s, [0, 1000]), '');
});

test('every row that can be picked draws what it plays over one window; a grayed one draws nothing; the playhead is marked while inside', () => {
  const asked = [], app = { player: { timeMs: 2500 } };
  const tr = fake({ app, drawnScript: (c, id, i) => (asked.push([c, id, i]), [{ at: 0, pos: 0 }, { at: 8000, pos: 100 }]) });
  const rows = flat(sourceItems(tr, run, 0)).filter((it) => it.type === 'radio');
  assert.deepEqual(asked, [], 'opening the menu composes nothing');
  for (const it of rows) assert.equal(!!it.draw, !it.disabled, it.label);
  const own = rows.find((it) => it.checked);
  assert.equal(own.draw(), 'M0.00 100L100.00 0');
  own.draw();
  assert.deepEqual(asked, [['proj_cam', 'r1', 0]], 'composed once');
  assert.equal(own.mark(), 31.25);
  app.player.timeMs = 9000;
  assert.equal(own.mark(), null, 'outside the window: no line');
  assert.ok(flat(sourceItems(tr, { ...run, restored: true }, 0)).every((it) => !it.draw), 'a restored run has no tracks to compose');
});

test('a size chip names Adjust only on a run Adjust can change', () => {
  const x = { tip: 'Even strokes' }, fusion = { channels: { centroid_x: ch([0]), centroid_y: ch([0]), cam_x: ch([0]), cam_y: ch([0]) } };
  assert.equal(sizeTip(x, fusion), 'Even strokes\nRight-click: its settings in Adjust');
  assert.equal(sizeTip(x, run), 'Even strokes', 'no point center stored (Flow track, Track part)');
});
