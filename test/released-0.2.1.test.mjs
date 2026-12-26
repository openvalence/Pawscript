// Projects saved by the released 0.2.1 (test/fixtures/released/0.2.1: made with that version's own code) open in this one, play what
// 0.2.1 played, and the old file stays recoverable. played.json is what 0.2.1 played and exported (its finalAxes). What each rule
// leaves out, and why, is in docs/project-compat.md. TOL: every point plays within 1 of 100, a live run's too (it is baked as it played: today's tracking code composes a run its own way).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parse, MIGRATIONS } from '../src/lib/io/index.js';
import { migrate, CURRENT_VERSION } from '../src/lib/io/project.js';

const root = fileURLToPath(new URL('..', import.meta.url)), FIX = join(root, 'test/fixtures/released/0.2.1'), DIR = 'C:/clips/';
const TOL = 1;
let server, M, A, P, PC, TB, TK, S, FIN;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  [M, A, P, PC, TB, TK, S, FIN] = [await L('/dev/mock-app.js'), await L('/src/app/app.svelte.js'), await L('/src/app/project.svelte.js'), await L('/src/app/project-commands.js'),
    await L('/src/features/timeline/boot.js'), await L('/src/features/tracking/tracking.svelte.js'), await L('/src/lib/shown.svelte.js'), await L('/src/lib/finish.js')];
});
after(() => server?.close());

/** The fixture folder `name` on a mock disk, its project opened (or `file` in it). -> {app, be, toasts, text (the old file), was (played), path} */
async function open(name, { stem = name, runs = null, edit = null } = {}) {
  const dir = join(FIX, name), be = M.mockBackend({ cow: true }), m = new Map(), toasts = [];
  const walk = (d, r) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p, r + f + '/'); else if (f !== 'played.json') be.files.set(r + f, f.endsWith('.pawruns') ? new Uint8Array(readFileSync(p)) : readFileSync(p, 'utf8')); } };
  walk(dir, DIR);
  if (edit) { const f = `${DIR}${stem}.pawproj`, o = JSON.parse(be.files.get(f)); edit(o); be.files.set(f, JSON.stringify(o)); }
  if (runs) be.files.set(`${DIR}${stem}.pawruns`, new Uint8Array(readFileSync(runs)));
  be.files.set(`${DIR}${stem}.mp4`, 'not a real video: ' + stem);
  const app = A.createApp({ backend: be, storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
  app.settings.set('project.newIn', 'beside');   // what a profile from before 0.3.1 keeps (onboard/questions.svelte.js initSetup)
  app.toast = (msg, kind = 'info') => { toasts.push([kind, msg]); }; app.choose = async () => null; app.confirm = async () => true;
  app.commands.register(PC.default, 'project');
  app.project = P.createProject(app);
  TB.default(app);
  app.tracking = TK.trackingFor(app);
  S.shown.app = app;
  const path = `${DIR}${stem}.pawproj`, text = be.files.get(path);
  assert.ok(await app.project.openProject(path), 'it opens');
  if (be.files.has(`${DIR}${stem}.pawruns`)) await new Promise((r) => setTimeout(r, 500));   // its runs are read and composed again after the open: what plays then
  assert.deepEqual(toasts.filter(([k]) => k === 'error'), [], 'with no error');
  return { app, be, toasts, text, path, was: JSON.parse(readFileSync(join(dir, 'played.json'), 'utf8')) };
}
const at = (s, t) => { const i = s.findIndex((p) => p[0] >= t); if (i < 0) return s.at(-1)[1]; if (!i) return s[0][1]; const [a, b] = [s[i - 1], s[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0] || 1); };
/** The stretches where the script plays more than tol off what 0.2.1 played, outside `skip` [[t0, t1]]. */
function off(app, was, tol, skip = [], axis = 'stroke') {
  const now = FIN.finalAxes(app)[axis].map((p) => [p.at, p.pos]), out = [];
  for (let t = was[axis][0][0]; t <= was[axis].at(-1)[0]; t += 20) {
    if (skip.some(([a, b]) => t >= a && t <= b)) continue;
    const d = Math.abs(at(now, t) - at(was[axis], t));
    if (d > tol) { const l = out.at(-1); if (l && t - l[1] <= 40) { l[1] = t; l[2] = Math.max(l[2], Math.round(d)); } else out.push([t, t, Math.round(d)]); }
  }
  return out;
}
const said = (o) => o.toasts.map((x) => x[1]).join('\n');

test('effects: the strokes outside every modifier play as 0.2.1 played them, every modifier is still there', async () => {
  const o = await open('effects'), was = JSON.parse(o.text).modifiers;
  // a modifier's own span plays today's recipe; its edges reach the turn beside it
  const spans = was.filter((e) => e.kind !== 'idle').map((e) => [e.t0 - 500, e.t1 + 1000]);
  assert.equal(was.filter((e) => e.kind === 'idle').length, 1, 'an Idle rested, and still does: it is in what is compared');
  assert.deepEqual(off(o.app, o.was, TOL, spans), [], 'a single knot does not hold the strokes after it: 0.2.1 let them go');
  const n = (k) => o.app.doc.fx.filter((e) => e.kind === k).length;
  assert.deepEqual([n('orgasm'), n('spurt'), n('throbbing'), n('shape'), n('insertion'), n('pullout'), n('knotting')], [3, 4, 4, 1, 1, 1, 5]);
  // one that played one knot plays one (its settings touched or not); one that played cycles plays cycles
  assert.deepEqual(o.app.doc.marks.filter((m) => ['tie', 'untie', 'knotting'].includes(m.tag)).sort((a, b) => a.t0 - b.t0).map((m) => [m.tag, m.free]), [['knotting', undefined], ['tie', true], ['untie', undefined], ['knotting', undefined], ['tie', true]]);
  assert.equal(o.app.doc.marks.filter((m) => m.tag === 'idle').length, 1);
  assert.equal(o.app.doc.fx.find((e) => e.t0 === 132000).muted, true, 'a muted one stays muted');
  assert.match(said(o), /Knotting modifiers with one knot are/);
  // saved and opened again, an edit undone: the strokes after the Ties still play
  o.app.transact('Bookmark', () => { o.app.doc.bookmarks = [{ id: 'b', at: 5000, note: '' }]; });
  assert.equal(await o.app.project.flush(), true);
  assert.ok(await o.app.project.openProject(o.path, { force: true }));
  assert.deepEqual(off(o.app, o.was, TOL, spans), [], 'after a save and a reopen');
  const tie = o.app.doc.marks.find((m) => m.tag === 'tie');
  o.app.transact('Delete', () => { o.app.doc.marks = o.app.doc.marks.filter((m) => m !== tie); });
  o.app.undo();
  assert.equal(o.app.doc.marks.find((m) => m.id === tie.id)?.free, true, 'after an undo');
  assert.deepEqual(off(o.app, o.was, TOL, spans), []);
});

test('the open message is short: at most four sentences after the heading', async () => {
  for (const [name, opts] of [['effects'], ['scenes'], ['autorange'], ['tracked'], ['between'], ['sample', { stem: 'Pawscript sample', runs: join(root, 'sample/Pawscript sample.pawruns') }]]) {
    const msg = (await open(name, opts)).app.doc.project.converted;
    assert.ok(msg.match(/\.(?= |$)/g).length <= 4, `${name}: ${msg}`);
    assert.equal(/Autorange/.test(msg), name === 'autorange', msg);
  }
});

test('the Joins are off in a project from 0.2.1; the command Joins at every cut turns them on', async () => {
  const { joinsOn } = await server.ssrLoadModule('/src/features/timeline/library.js'), { joinsOf } = await server.ssrLoadModule('/src/lib/join.js');
  const o = await open('scenes'), n = () => joinsOf(o.app.doc.shots, o.app.doc.finish.joins).length;
  assert.match(said(o), /Joins at cuts are off/);
  assert.equal(n(), 0);
  assert.equal(joinsOn(o.app), true);
  assert.equal(n(), 6);
});

test('scenes: hand-made points, a second axis, cuts, tags, Detail, loops, bookmarks', async () => {
  const o = await open('scenes'), d = o.app.doc, cuts = [20000, 40000, 50000, 60000, 80000, 100000];
  assert.deepEqual(off(o.app, o.was, TOL, [[82000, 92000]]), []);
  assert.deepEqual(off(o.app, o.was, TOL, [], 'roll'), []);
  assert.deepEqual(d.shots.slice(1).map((s) => s.start_ms), cuts);
  assert.deepEqual(d.loops.map((l) => [l.id, l.t0, l.t1, l.tiledTo]), [['lp1', 24000, 25600, 30000], ['lp2', 104000, 105600, undefined]]);
  assert.deepEqual(d.bookmarks.map((b) => [b.at, b.note]).sort((a, b) => a[0] - b[0]), [[1000, 'after the last Publish'], [12500, 'look here'], [90000, 'second mark']]);
  assert.deepEqual(d.detail, { spans: [{ t0: 20000, t1: 40000, shape: 'free', sens: 30 }, { t0: 22000, t1: 26000, shape: 'turns', sens: 0 }] }, "a scene's Detail over that scene, its area on top");
  assert.deepEqual(d.project.extra.someonesTool, { keep: 'me' }, 'a block this version does not know rides along');
  assert.equal(d.project.extra.review, undefined, 'the ignored problems go: Review has no problem list');
});

test('what has no place any more is named once, in words', async () => {
  const o = await open('scenes');
  assert.match(said(o), /node graph/i);
  assert.match(said(o), /plan/i);
  assert.match(said(o), /chapters are gone/i);
  await o.app.project.flush(); o.app.transact('Bookmark', () => { o.app.doc.bookmarks = [...o.app.doc.bookmarks, { id: 'b', at: 5000, note: '' }]; });
  assert.equal(await o.app.project.flush(), true);
  o.toasts.length = 0;
  assert.ok(await o.app.project.openProject(o.path, { force: true }));
  assert.doesNotMatch(said(o), /Converted/, 'saved since: said once');
});

test('autorange: every turn at its time, the policy, the hand band and the edge key kept', async () => {
  const o = await open('autorange'), f = JSON.parse(o.text).finish;
  assert.deepEqual([o.app.doc.finish.autorange, o.app.doc.finish.policy, o.app.doc.finish.bands, o.app.doc.finish.keys], [true, f.policy, f.bands, f.keys]);
  const now = FIN.finalAxes(o.app).stroke;
  assert.deepEqual(o.was.stroke.filter(([t]) => !now.some((p) => Math.abs(p.at - t) <= 1)), []);
});

test('tracked: what a live run played is baked, its flip, anchors, groups and baked shot kept; a range override is a shot with that source', async () => {
  const o = await open('tracked'), d = o.app.doc;
  assert.deepEqual(off(o.app, o.was, TOL), []);
  const s = d.shots.find((x) => x.start_ms === 32000);
  assert.equal(s?.end_ms, 36000);
  assert.equal((s.derives?.run1 ?? s.derive)?.source, 'fused');
  assert.deepEqual(d.shots.map((x) => (x.groups || []).length > 0), d.shots.map((x) => ![32000, 36000].includes(x.start_ms)), 'each painted group on the shot of its frame');
});

test('an Idle whose end lies right before a stroke: the line goes to that stroke at a speed 0.2.1 allowed, with no jump', async () => {
  let t1 = 0;
  const o = await open('effects', { edit: (d) => {
    const e = d.modifiers.find((m) => m.kind === 'idle'), next = d.axes.stroke.map((p) => p[0] ?? p.at).find((t) => t > e.t1);
    t1 = e.t1 = next - 37;
  } });
  const s = FIN.finalAxes(o.app).stroke, k = s.findIndex((p) => p.at > t1), [a, b] = [s[k - 1], s[k]];
  assert.equal(b.at, t1 + 37);
  assert.ok(Math.abs(b.pos - a.pos) / (b.at - a.at) <= 0.25, `${a.at} ${a.pos} -> ${b.at} ${b.pos}`);
});

test('between: a run plays on over shots with no action, and an off-screen shot keeps the strokes carried into it', async () => {
  const o = await open('between'), { app } = o, wait = () => new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(off(app, o.was, TOL), [], 'on open');
  app.transact('Bookmark', () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b', at: 5000, note: '' }]; });
  assert.equal(await app.project.flush(), true);
  assert.ok(await app.project.openProject(o.path, { force: true })); await wait();
  assert.deepEqual(off(app, o.was, TOL), [], 'saved and opened again');
  assert.ok(await app.project.restoreCheckpoint(app.project.checkpoints.find((c) => /older version/.test(c.label)).id)); await wait();
  assert.deepEqual(off(app, o.was, TOL), [], 'gone back to the old file');
});

test('a tracked shot can play its run live again (Track > Unbake)', async () => {
  const o = await open('tracked'), n = () => o.app.doc.axes.stroke.length;
  assert.ok(n() > 100);
  assert.match(said(o), /tracked shots are baked \(Track > Unbake/);
  assert.equal(o.app.history.canUndo, false, 'no undo step of its own');
  assert.ok(o.app.tracking.unbake({ all: true }) >= 4);
  assert.equal(n(), 0);
  assert.ok(FIN.finalAxes(o.app).stroke.length > 100, 'the run plays');
});

test('only the open that converts bakes: saved by this version and opened again, a live run is still live', async () => {
  const { app, path } = await open('tracked'), points = () => (app.doc.axes.stroke || []).length;
  assert.ok(app.tracking.unbake({ all: true }) >= 4);
  assert.equal(await app.project.flush(), true);
  const n = points();
  assert.ok(await app.project.openProject(path, { force: true }));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(app.doc.project.meta.migratedFrom, null, 'a file of this version');
  assert.equal(points(), n, 'nothing was baked by opening it');
});

test("going back to an entry 0.2.1 kept, or to the file as it was opened, plays what it played", async () => {
  const o = await open('tracked'), { app } = o;
  app.transact('Bookmark', () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b', at: 5000, note: '' }]; });
  assert.equal(await app.project.flush(), true);
  app.tracking.unbake({ all: true });
  await app.project.flush();
  const e = app.project.checkpoints.find((c) => /older version/.test(c.label));
  assert.ok(await app.project.restoreCheckpoint(e.id));
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(off(app, o.was, TOL), []);
});

test('the sample 0.2.1 shipped plays the same outside its Orgasm', async () => {
  const o = await open('sample', { stem: 'Pawscript sample', runs: join(root, 'sample/Pawscript sample.pawruns') });
  const p = JSON.parse(o.text), m = p.modifiers.filter((e) => e.kind === 'orgasm').map((e) => [e.t0 - 500, e.t1 + 700]);
  assert.deepEqual(off(o.app, o.was, TOL, m), []);
});

test('the first save keeps the old file, word for word, for good; 0.2.1 refuses the new one', async () => {
  for (const [name, opts] of [['scenes'], ['tracked'], ['sample', { stem: 'Pawscript sample', runs: join(root, 'sample/Pawscript sample.pawruns') }]]) {
    const o = await open(name, opts), { app, be, text, path } = o;
    for (let i = 0; i < 12; i++) {   // more writes than the rolling .bak files kept
      app.transact('Bookmark', () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b' + i, at: 5000 + i, note: '' }]; });
      assert.equal(await app.project.flush(), true);
    }
    const hist = path.replace(/\.pawproj$/, '.pawhistory/'), index = JSON.parse(be.files.get(hist + 'index.json'));
    const e = (index.list ?? index.entries ?? index.checkpoints).find((x) => be.files.get(`${hist}${x.id}.pawproj`) === text);
    assert.ok(e, `${name}: the file 0.2.1 wrote is in its history`);
    assert.equal(e.keep, true, 'never thinned out');
    assert.match(e.label, /older version/);
    const v = JSON.parse(be.files.get(path)).version;
    assert.ok(v > 4, 'a new version number');
    assert.throws(() => migrate({ format: 'pawproj', version: v }, MIGRATIONS, 4), /update Pawscript/, "0.2.1's check (it reads up to 4)");
    assert.equal(parse(text).meta.migratedFrom, 4);
    assert.equal(v, CURRENT_VERSION);
  }
});

test('the old file is not written over when its copy cannot be kept', async () => {
  const { app, be, text, path } = await open('scenes'), write = be.writeText;
  be.writeText = async (p, ...a) => { if (/\.pawhistory\/\d+\.pawproj$/.test(p)) throw new Error('disk full'); return write.call(be, p, ...a); };
  app.transact('Bookmark', () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b', at: 5000, note: '' }]; });
  await app.project.flush();
  assert.equal(be.files.get(path), text);
  assert.match(app.project.writeError, /disk full/);
  be.writeText = write;
  assert.equal(await app.project.flush(), true, 'written once it can be');
  assert.notEqual(be.files.get(path), text);
});

test("work 0.2.1 kept in app data and never in a project: it plays, and its snapshot is kept in the history of the project it gets", async () => {
  const o = await open('between'), { app, be } = o, video = `${DIR}between.mp4`, snap = JSON.stringify({ ...JSON.parse(o.text), pawscriptAutosaveOf: video });
  await app.project.close?.({ force: true });
  for (const k of [...be.files.keys()]) if (k.startsWith(DIR) && k !== video) be.files.delete(k);
  await be.autosaveWrite({ projectPath: null, session: 'old', title: 'between', content: snap });
  assert.ok(await app.project.openPaths([video]));
  assert.deepEqual(off(app, o.was, TOL), []);
  assert.equal(await app.project.flush(), true);
  assert.ok([...be.files].some(([k, v]) => k.startsWith(`${DIR}between.pawhistory/`) && v === snap));
});

test('a damaged project says where its earlier states are, and stays as it is', async () => {
  const o = await open('between'), half = o.text.slice(0, o.text.length / 2);
  o.be.files.set(o.path, half); o.toasts.length = 0;
  assert.equal(await o.app.project.openProject(o.path, { force: true }), false);
  assert.match(said(o), /not a usable project[^]*copy the newest \.pawproj from between\.pawhistory over it/);
  assert.equal(o.be.files.get(o.path), half);
});

test('settings, rebound keys and the layout from 0.2.1 (settings.json: every setting off its default): what still exists keeps its value, what was renamed carries over', async () => {
  const { SCHEMA, Settings } = await server.ssrLoadModule('/src/app/settings.svelte.js'), { usName } = await import('../src/lib/us-spelling.js');
  const old = JSON.parse(readFileSync(join(FIX, 'settings.json'), 'utf8')), m = new Map([['pawscript.settings', JSON.stringify(old)]]);
  const app = A.createApp({ backend: M.mockBackend(), storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } });
  const toasts = []; app.toast = (x, kind) => { toasts.push([kind, x]); };
  app.commands.register(PC.default, 'project'); app.project = P.createProject(app); TB.default(app);
  const get = (k) => app.settings.get(k), own = ['layout', 'layout.v', 'keys.overrides', 'palette.recent', 'mode'];
  const fits = Object.keys(SCHEMA).filter((k) => k in old && !own.includes(k) && typeof old[k] !== 'object' && app.settings.accepts(k, old[k]) && usName(String(old[k])) === String(old[k]));
  assert.ok(fits.length > 80);
  assert.deepEqual(fits.filter((k) => get(k) !== old[k]), []);
  assert.equal(get('review.heatmapScale'), 'gray');
  assert.equal(new Settings({ getItem: () => JSON.stringify({ 'lanes.speedMax': 410 }), setItem() {} }).get('review.heatmapMax'), 410, 'the lane\'s speed color top is the one top number now');
  assert.equal(get('review.heatmapMax'), old['review.heatmapMax'], 'one set for it stays');
  assert.equal(get('keys.overrides')['timeline.add.spurt']?.[0], 'Ctrl+Alt+U', 'the spurt key he chose');
  assert.deepEqual([get('keys.overrides')['edit.undo'], get('keys.overrides')['labeling.next']], [['Ctrl+Alt+Z'], ['J']]);
  assert.deepEqual(new Settings({ getItem: () => JSON.stringify({ 'keys.overrides': { 'timeline.mod.add.push': ['F9'] } }), setItem() {} }).get('keys.overrides'), { 'timeline.mod.add.insertion': ['F9'] }, 'Push is Push in');
  assert.deepEqual(get('palette.recent').slice(0, 3), ['timeline.add.spurt', 'tool.humanize', 'edit.undo']);
  app.mode = 'track';
  assert.equal(app.layout.cur.timeline.size, 333);
  assert.equal(app.layout.row('tracking').height, 210);
  app.mode = 'refine';
  assert.equal(app.layout.cur.right.size, 411);
  assert.deepEqual(toasts.filter(([k]) => k === 'error'), []);
  // a key whose command or setting is gone does nothing
  assert.equal(app.commands.get?.('timeline.plan.split') ?? null, null);
});
