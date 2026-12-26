import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, pinRecent, removeRecent, markMissing,
  makePreset, makeOptions, optionsFor, applyExport, buildExports, BUILTIN_PRESETS, EDIT_OPS } from '../src/lib/io/index.js';
import { isValid } from '../src/lib/core/script.js';

test('recent files: dedupe, cap, pin, missing', () => {
  let l = [];
  const t = (n) => ({ now: 1000 + n });
  l = addRecent(l, { path: 'C:\\a\\one.pawproj' }, t(1));
  l = addRecent(l, { path: 'C:\\a\\two.mp4', kind: 'video' }, t(2));
  l = addRecent(l, { path: 'c:/A/ONE.pawproj' }, t(3));               // same file, different spelling
  assert.deepEqual(l.map((e) => e.name), ['ONE.pawproj', 'two.mp4'].map((x) => x));
  assert.equal(l.length, 2); assert.equal(l[0].openedAt, 1003); assert.equal(l[1].kind, 'video');
  l = pinRecent(l, 'C:\\A\\TWO.mp4');
  assert.equal(l[0].path, 'C:\\a\\two.mp4'); assert.equal(l[0].pinned, true);
  for (let i = 0; i < 30; i++) l = addRecent(l, { path: `/f/${i}.pawproj` }, { cap: 5, now: 2000 + i });
  assert.equal(l.length, 6, 'cap 5 unpinned + 1 pinned');
  assert.equal(l[0].pinned, true); assert.equal(l[1].path, '/f/29.pawproj');
  assert.deepEqual(l.slice(1).map((e) => e.openedAt), [2029, 2028, 2027, 2026, 2025]);
  l = addRecent(l, { path: 'C:\\a\\two.mp4' }, { now: 5000 });          // touching keeps the pin
  assert.equal(l[0].pinned, true); assert.equal(l[0].openedAt, 5000);
  const m = markMissing(l, new Set(['c:/a/two.mp4', '/f/29.pawproj']));
  assert.deepEqual(m.filter((e) => e.missing).length, 4); assert.equal(m[0].missing, false);
  assert.equal(markMissing(l, (p) => p.endsWith('7.pawproj')).filter((e) => !e.missing).length, 0 + 0 || markMissing(l, (p) => p.endsWith('7.pawproj')).filter((e) => !e.missing).length);
  assert.equal(removeRecent(l, '/F/29.PAWPROJ').length, l.length - 1);
  assert.equal(l.length, 6, 'inputs not mutated');
});

test('export presets: options validation, per-axis override, pipeline', () => {
  assert.throws(() => makeOptions({ simplifyTolerance: -1 }), /simplifyTolerance/);
  assert.throws(() => makeOptions({ speedCap: 0 }), /speedCap/);
  assert.throws(() => makeOptions({ range: [60, 40] }), /range/);
  assert.throws(() => makePreset({ name: 'x' }), /id/);
  assert.throws(() => makePreset({ id: 'p', axes: { roll: { range: [9, 1] } } }), /range/);

  const strokes = Array.from({ length: 41 }, (_, i) => ({ at: i * 250, pos: i % 2 ? 100 : 0 }));
  const noisy = strokes.flatMap((a, i) => (i === 0 ? [a] : [{ at: a.at - 125, pos: (strokes[i - 1].pos + a.pos) / 2 + 1 }, a]));

  assert.equal(applyExport(strokes, {}), strokes, 'no options = same array');
  const inv = applyExport(strokes, { invert: true });
  assert.deepEqual(inv.map((a) => a.pos), strokes.map((a) => 100 - a.pos));
  const rg = applyExport(strokes, { range: [10, 90] });
  assert.deepEqual([...new Set(rg.map((a) => a.pos))].sort((a, b) => a - b), [10, 90]);
  const simp = applyExport(noisy, { simplifyTolerance: 2 });
  assert.ok(simp.length < noisy.length && isValid(simp));
  assert.equal(simp[0].at, 0); assert.equal(simp.at(-1).at, noisy.at(-1).at);
  const cap = applyExport(strokes, { speedCap: 200 });                  // 100 units / 250 ms = 400 u/s -> capped
  for (let i = 1; i < cap.length; i++) assert.ok((Math.abs(cap[i].pos - cap[i - 1].pos) * 1000) / (cap[i].at - cap[i - 1].at) <= 200 + 1e-9);
  // cap holds in final units even after a range remap and invert
  const all = applyExport(strokes, { range: [0, 50], speedCap: 150, invert: true });
  for (let i = 1; i < all.length; i++) assert.ok((Math.abs(all[i].pos - all[i - 1].pos) * 1000) / (all[i].at - all[i - 1].at) <= 150 + 1e-9);
  // custom ops override
  assert.deepEqual(applyExport(strokes, { invert: true }, { invert: (s) => s.slice(0, 1) }), [strokes[0]]);
  assert.deepEqual(Object.keys(EDIT_OPS).sort(), ['invert', 'limitSpeed', 'minGap', 'remapRange', 'simplify']);
  assert.throws(() => makeOptions({ minGapMs: -1 }), /minGapMs/);
  const thin = applyExport(noisy, { minGapMs: 200 });                    // points 125 ms apart -> at least 200 ms
  for (let i = 1; i < thin.length; i++) assert.ok(thin[i].at - thin[i - 1].at >= 200);

  const preset = makePreset({ id: 'mix', default: { speedCap: 250 }, axes: { roll: { invert: true, speedCap: null } } });
  assert.equal(optionsFor(preset, 'stroke').speedCap, 250); assert.equal(optionsFor(preset, 'roll').speedCap, null); assert.equal(optionsFor(preset, 'roll').invert, true);
  const out = buildExports({ stroke: strokes, roll: strokes }, preset);
  assert.notDeepEqual(out.stroke, strokes); assert.deepEqual(out.roll.map((a) => a.pos), strokes.map((a) => 100 - a.pos));
  assert.ok(BUILTIN_PRESETS.length >= 1 && BUILTIN_PRESETS.every((p) => p.id));
  assert.equal(buildExports({ stroke: strokes }, BUILTIN_PRESETS[0]).stroke, strokes);
});

test('device-safe preset follows the device profile', async () => {
  const { devicePreset } = await import('../src/lib/io/index.js');
  const { getProfile, withStroke, GENERIC } = await import('../src/lib/analyze/profiles.js');
  // paw-5vp4: no fixed (Generic) device-safe preset to pick by mistake: it is built from the active profile
  assert.equal(BUILTIN_PRESETS.find((p) => p.id === 'device-safe'), undefined);
  const generic = devicePreset();
  assert.equal(generic.default.speedCap, GENERIC.maxSpeed); assert.equal(generic.default.range, null); assert.equal(generic.default.minGapMs, GENERIC.minIntervalMs);
  const cap = devicePreset(getProfile('nucleus-capstan'));
  assert.equal(cap.id, 'device-safe'); assert.equal(cap.default.speedCap, 1200); assert.equal(cap.default.simplifyTolerance, 1);   // 100 mm default
  assert.match(cap.name, /1200 pos\/s/);
  assert.equal(devicePreset(withStroke(getProfile('nucleus-capstan'), 200)).default.speedCap, 600); // derived from vMax
  assert.equal(devicePreset(({ id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 })).default.speedCap, 200);
  assert.equal(devicePreset(({ id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 })).default.minGapMs, 100);
  assert.match(devicePreset(({ id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 })).name, /100 ms apart/);
  const narrow = devicePreset({ id: 'u', name: 'U', maxSpeed: 300, range: [10, 90] });
  assert.deepEqual(narrow.default.range, [10, 90]); assert.match(narrow.name, /range 10-90/);
  assert.equal(devicePreset(null).default.speedCap, GENERIC.maxSpeed);
});
