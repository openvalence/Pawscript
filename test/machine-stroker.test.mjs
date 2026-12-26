// The Machine panel's Stroker mode (paw-un2p, paw-rdyrm; src/features/machine/stroker.js): the rod as a turned part, its zones, the
// base plate (pressing it shows up to its depth more of the rod, continuous over the base), the sleeves' shapes and ridges, what is
// stored, and the size never leaving the settings (not in the usage log, not in a project). The wall and the number:
// machine-softbody.test.mjs, machine-stim.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import * as K from '../src/features/machine/stroker.js';

const strokes = (n, periodMs, lo = 0, hi = 100) => { const s = []; for (let k = 0; k < n; k++) s.push({ at: k * periodMs, pos: hi }, { at: k * periodMs + periodMs / 2, pos: lo }); return s; };
const body = K.BODY_DEFAULT, geometry = (b, sleeve) => { const pen = K.rodProfile(b); return { L: pen.length_mm, rp: pen.profile.map((p) => p[1]), body: K.validBody(b), sleeve }; };   // 140 mm long, 120 mm girth, a 30 mm end, a 15 mm plate

test('stroker: the rod: a blunt round end up to a raised rim, a narrower neck behind it, a plain rod, its root under the plate', () => {
  const p = K.rodProfile(body).profile, r = (s) => p[s][1], g = body.glansMm, crown = Math.round(0.86 * g);
  assert.ok(r(crown) > r(g + 19) * 1.03, 'the rim stands over the rod');
  assert.ok(r(g + 5) < r(crown) * 0.92 && r(g + 5) < r(g + 22), 'the neck behind it');
  assert.equal(r(0), 0); for (let s = 1; s < 0.86 * g; s++) assert.ok(r(s) >= r(s - 1), 'the end only widens');
  assert.equal(p.length, body.lengthMm + body.padMm + 1, 'the root (the plate\'s depth) beyond the visible base');
  assert.deepEqual([5, g - 2, g + 3, g + 20, body.lengthMm + 5].map((s) => K.zoneOf(s, body)), ['glans', 'corona', 'corona', 'upper', 'base']);
  const c = K.rodProfile({ ...body, knot: true }).profile; assert.ok(c[120][1] > r(120) + 5 && Math.abs(c[60][1] - r(60)) < 0.1, 'the collar is near the base only');
});

test('stroker: past a closed end and off an open one; ridges fill in between the mouths and leave the bore as it was', () => {
  const closed = geometry(body, K.sleeveFor('closed-short')), open = geometry(body, K.sleeveFor('open-short'));
  assert.deepEqual([K.overrun(closed, 10).endMm, K.overrun(closed, 4).endMm, K.overrun(closed, -5).pastMm], [0, 6, 5]);
  assert.deepEqual([K.overrun(open, 0).endMm, K.overrun(open, 0).out, K.overrun(open, 60).out], [0, true, false]);
  const sl = K.sleeveFor('closed-long'), at = (x) => K.boreAt(sl, x) - K.channelAt(sl, x);
  assert.ok(Math.abs(at(7 * 9) - 1.5) < 1e-9 && at(14 * 5) < 1e-9 && at(2) === 0 && at(198) === 0, 'crests every 14 mm, 1.5 mm high');
  assert.equal(K.channelAt(sl, -1), Infinity);
  assert.deepEqual([K.validSleeve({ ...sl, ridgeMm: 99, ridgeEvery: 1 }).ridgeMm, K.validSleeve({ ...sl, ridgeMm: undefined }).ridgeMm], [5, 0]);
  const qs = K.sleeveFor('fl-quickshot'), cl = K.sleeveFor('fl-standard');
  assert.ok(K.caseRadius(qs, qs.caseMm / 2) > K.caseRadius(qs, 2), 'the Quickshot\'s middle band');
  assert.ok(K.caseRadius(cl, 5) > K.caseRadius(cl, cl.caseMm * 0.8) * 1.2, 'the classic\'s flared entrance end');
  for (const s of K.SLEEVES) for (let x = 0; x <= s.lengthMm; x += 1) assert.ok(K.sleeveOuter(K.sleeveFor(s.id)) > K.channelAt(K.sleeveFor(s.id), x) + 2, `${s.id}: a wall at ${x}`);
});

test('stroker: the base plate: it gives up to its depth when pressed, not before, and the channel goes no deeper than that', () => {
  const qs = geometry(body, K.sleeveFor('fl-quickshot')), cl = geometry(body, K.sleeveFor('closed-long')), give = (g, e) => K.padPress(g, e).c;
  // the Quickshot's case stands 11.5 mm in front of its channel: it meets the plate before the channel does
  assert.equal(K.sleeveFor('fl-quickshot').frontMm, 11.5);
  assert.deepEqual([give(qs, 20), give(cl, 0)], [0, 0]); assert.ok(give(qs, 5) > 3);
  let prev = 0; for (let e = -1; e >= -60; e -= 1) { const x = give(cl, e); assert.ok(x >= prev - 1e-9 && x <= body.padMm + 1e-9, `gives ${x.toFixed(2)} at ${e}`); prev = x; }
  assert.ok(prev > 0.9 * body.padMm, 'pressed hard: nearly its whole depth');
  assert.equal(give(geometry({ ...body, padMm: 0 }, K.sleeveFor('closed-long')), -30), 0, 'no depth: it does not give');
  assert.ok(K.seated(cl, -60) >= -body.padMm - 1e-9);
  for (const g of [cl, qs]) { const at = g.sleeve.frontMm || 0; assert.ok(Math.abs(K.seated(g, at + 0.01) - K.seated(g, at - 0.01)) < 0.03, 'no jump at the base'); }
});

test('stroker: stored body and sleeves are sanitized', () => {
  assert.deepEqual(K.validBody(null), { ...K.BODY_DEFAULT });
  const b = K.validBody({ lengthMm: 9999, girthMm: 'x', glansMm: 80, knot: 'yes', padMm: 99 });
  assert.deepEqual([b.lengthMm, b.girthMm, b.knot, b.padMm], [300, 120, false, 40]);
  assert.ok(b.glansMm <= 60);
  assert.equal(K.validSleeve({ profile: [[0, 1]], lengthMm: 50 }), null);
  const s = K.sleeveFor('open-short', { 'open-short': { lengthMm: 100, soft: 3 } });
  assert.deepEqual([s.lengthMm, s.soft, s.name, s.open], [100, 1, 'Open-ended short sleeve', true]);
  assert.equal(K.sleeveFor('nope').id, 'closed-long');
  const imp = K.sleeveFromToy({ id: 'u-1', name: 'Mine', length_mm: 120, profile: [[0, 5], [120, 12]] });
  assert.equal(K.sleeveFor('u-1', {}, [imp]).name, 'Mine');
  // generic ids; the named presets (the owner's request) from one table, flagged when not verified
  for (const p of K.SLEEVES) assert.match(p.id, /^(closed-long|closed-short|open-short|ring|fl-quickshot|fl-pilot|fl-go|fl-standard)$/);
  for (const id of ['fl-quickshot', 'fl-pilot', 'fl-go', 'fl-standard']) assert.match(K.sleeveFor(id).tip, /approx\./i);
  assert.deepEqual(['fl-quickshot', 'fl-pilot', 'fl-go', 'fl-standard'].map((id) => K.sleeveFor(id).open), [true, false, false, false]);
  // short to long, after the generic ones
  assert.deepEqual(K.SLEEVES.slice(-4).map((x) => x.id), ['fl-quickshot', 'fl-pilot', 'fl-go', 'fl-standard']);
  assert.deepEqual([K.SLEEVE_SPECS['fl-standard'].caseMm, K.SLEEVE_SPECS['fl-standard'].channelMm, K.SLEEVE_SPECS['fl-standard'].verified], [248, 216, ['caseMm', 'channelMm']]);
  const qs = K.SLEEVE_SPECS['fl-quickshot'];
  assert.deepEqual([qs.caseMm, qs.channelMm, qs.verified], [112, 89, ['caseMm', 'channelMm']]);
  assert.match(qs.source, /owner/);
  // GO and Pilot: the maker's stated depth (not verified); their totals from the pictures, a little longer (end wall, cap)
  for (const [id, depth] of [['fl-pilot', 178], ['fl-go', 203]]) {
    const sp = K.SLEEVE_SPECS[id];
    assert.deepEqual([sp.verified, sp.stated, sp.channelMm], [[], ['channelMm'], depth]);
    assert.ok(sp.caseMm >= depth + 4 && sp.caseMm <= depth + 32, `${id}: total ${sp.caseMm} vs depth ${depth}`);
    assert.match(sp.source, /up to/);
    assert.match(K.sleeveFor(id).tip, /maker states/);
  }
  assert.equal(K.sleeveFor('fl-quickshot').lengthMm, 89);
  // a user's copy overrides the preset
  assert.equal(K.sleeveFor('fl-pilot', { 'fl-pilot': { lengthMm: 160 } }).lengthMm, 160);
});

test('stroker: the stroke window and the camera are stored as fractions of the length; older stored mm still read', async () => {
  const { camOf, camToStore, strokerCam } = await import('../src/features/machine/stroker3d.js');
  const b = K.validBody({ lengthMm: 187.37 }), r = { downMm: -20, upMm: 140 };
  assert.deepEqual(K.rigOf(K.rigToStore(r, b), b), r);
  assert.deepEqual(K.rigOf(null, b, K.sleeveFor('fl-quickshot')), K.rigFor(b, K.sleeveFor('fl-quickshot')), 'null: the sleeve\'s own window');
  assert.deepEqual(K.rigOf({ downMm: 3, upMm: 90 }, b), { downMm: 3, upMm: 90 }, 'an older {downMm, upMm}');
  const c = { ...strokerCam('side', b.lengthMm), pan: [4, 103.05, -2] };
  assert.deepEqual(camOf(camToStore(c, b.lengthMm), b.lengthMm).pan.map((v) => +v.toFixed(6)), [4, 103.05, -2]);
  assert.deepEqual(camOf({ az: 10, el: 20, zoom: 1, pan: [0, 50, 0], shift: 0 }, b.lengthMm).pan, [0, 50, 0], 'an older pan in mm');
  assert.deepEqual(camOf(null, b.lengthMm), strokerCam('quarter', b.lengthMm));
});

// paw-garg: a recognizable size, every setting the Stroker writes from it, then every place the app writes things out
test('stroker: the size and what is drawn from it stay in the settings: no log, project, pack, funscript, history, resume, report', async () => {
  registerHooks({
    load(url, ctx, next) {
      if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
      if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
      if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
      if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
      return next(url, ctx);
    },
  });
  const { createApp } = await import('../src/app/app.svelte.js');
  const { projectDoc, saveItems } = await import('../src/app/project-logic.js');
  const { exportHistory } = await import('../src/app/project-history.js');
  const { reportText, privateNames, keepConsoleErrors, keptErrors } = await import('../src/app/bug-report.js');
  const { camToStore, strokerCam } = await import('../src/features/machine/stroker3d.js');
  keepConsoleErrors();
  const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const app = createApp({ storage, commands: [] });
  app.load({ axes: { stroke: strokes(3, 1000) }, activeAxis: 'stroke' });
  app.settings.set('machine.units', 'mm');   // an ordinary setting is logged (the log is on)
  // the size (every number recognizable) and what StrokerView writes from it: a sleeve picked (its own window: the rig
  // cleared), a marker dragged, the camera framed on the rod (pan = length x 0.55 = 103.05)
  const body = { lengthMm: 187.37, girthMm: 133.71, glansMm: 39.13, taper: 0.07, knot: false };
  app.settings.set('stroker.body', body);
  app.settings.set('stroker.sleeve', 'fl-quickshot');
  app.settings.set('stroker.rig', null);
  const rig = K.rigOf(null, body, K.sleeveFor('fl-quickshot'));   // {downMm: 75, upMm: 162.37}
  app.settings.set('stroker.rig', K.rigToStore({ ...rig, downMm: 40 }, body));
  app.settings.set('stroker.cam', camToStore(strokerCam('quarter', body.lengthMm), body.lengthMm));
  console.error('[stroker] a console error for the report');
  app.edit('Add point', 'stroke', [...app.doc.axes.stroke, { at: 3500, pos: 40 }]);
  app.usage.flushAll?.();
  const SIZE = /187\.37|172\.37|162\.37|179\.37|103\.05|133\.71|39\.13/;   // the size, length - 15 / 25 / 8, the pan, girth, glans
  assert.match(JSON.stringify(app.settings.get('stroker.body')), SIZE, 'the size itself stays in the settings');
  assert.doesNotMatch(JSON.stringify([app.settings.get('stroker.rig'), app.settings.get('stroker.cam')]), SIZE, 'rig / cam as stored do not give it back');
  const outputs = {
    usage: JSON.stringify([app.usage.log, app.usage.lines || []]),
    storage: JSON.stringify([...mem].filter(([k]) => k !== 'pawscript.settings')),   // the usage ring, the resume store
    project: JSON.stringify([projectDoc(app.doc), app.saveBlocks?.()]),   // a pack carries this project (pack.js)
    funscript: JSON.stringify(saveItems(app.doc, 'C:/x/clip').items.map((x) => x.text)),
    history: exportHistory(app._history, app.doc.read()).json,
    report: reportText({ m: { windows: 'w', gpus: ['g'], runtime: 'r' }, errs: keptErrors(), names: privateNames(app) }),
  };
  assert.match(outputs.usage, /machine\.units/);
  assert.match(outputs.usage, /edit:commit/);
  for (const [where, text] of Object.entries(outputs)) {
    assert.doesNotMatch(text, SIZE, where);
    assert.doesNotMatch(text, /stroker\.(body|rig|cam)/, where);
  }
  // the frame's state on window (dev/stroker-check.mjs) only in dev and test builds
  const src = readFileSync(new URL('../src/features/machine/StrokerView.svelte', import.meta.url), 'utf8');
  assert.match(src, /const DEBUG = [^\n]*import\.meta\.env\.DEV \|\| import\.meta\.env\.VITE_TEST_ID/);
  assert.equal(src.match(/globalThis\.__strokerView =/g).length, 1);
  assert.match(src, /if \(DEBUG\) globalThis\.__strokerView =/);
});
