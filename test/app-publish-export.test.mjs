// paw-5vp4: Publish and Export beside the video, through the project store. Device safe uses the active device profile and the
// dialog names it; Export asks before it replaces the published file, and Publish puts vN back when an export did; an axis
// file an earlier publish wrote and this one does not goes to the Recycle Bin.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/gold/clip.mp4', FUN = 'C:/gold/clip.funscript', ROLL = 'C:/gold/clip.roll.funscript';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
async function start() {
  const be = M.mockBackend();
  be.files.set(VIDEO, 'v');
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [], asked = [], answers = [];
  app.toast = (msg, kind = 'info') => { toasts.push({ msg, kind }); };
  // one answer is one dialog: an id, or {id, row: the Export row's value}
  app.choose = async (o) => { asked.push(o); let a = answers.shift() ?? null; if (a && typeof a === 'object') { if (a.row) { o.rows[0].value = a.row; o.onpick?.(o.rows, 0, a.row); } a = a.id; } return a; };
  app.confirm = async () => false;
  app.project = P.createProject(app);
  assert.equal(await app.project.openVideo(VIDEO), true);
  return { app, be, project: app.project, toasts, asked, answers };
}
// the Fleshlight Launch profile is gone (paw-fdryc): a custom profile with its old figures stands in
const SLOW = { id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 };
const pts = Array.from({ length: 40 }, (_, i) => ({ at: 1000 + i * 60, pos: i % 2 ? 98 : 2 }));   // 1600 u/s, 60 ms apart
const maxSpeed = (s) => Math.max(...s.slice(1).map((b, i) => (Math.abs(b.pos - s[i].pos) * 1000) / (b.at - s[i].at)));
const minGap = (s) => Math.min(...s.slice(1).map((b, i) => b.at - s[i].at));
const stampOf = (text) => JSON.parse(text).metadata?.pawscript?.publish ?? null;

test('Device safe is the active profile\'s (Launch: 200 u/s, 100 ms apart) and the dialog says so', async () => {
  const { app, be, project, asked, answers } = await start();
  app.settings.set('review.profiles', [SLOW]); app.settings.set('review.profile', 'slow');
  app.edit('Add points', 'stroke', pts);
  be.saveDialog = async () => 'D:/out/clip.funscript';   // paw-62ia2: Choose… is a save dialog
  answers.push({ id: 'choose', row: 'safe' });
  assert.equal(await project.exportDialog(), true);
  assert.match(asked[0].detail(false), /for the Slow stroker profile/);
  assert.match(asked[0].detail(false), /200 pos\/s/);
  const s = JSON.parse(be.files.get('D:/out/clip.funscript')).actions;
  assert.ok(maxSpeed(s) <= 200 + 1e-9, `${maxSpeed(s)} u/s`);
  assert.ok(minGap(s) >= 100, `${minGap(s)} ms`);
});

test('As is exports the final, the device profile never applied (owner Dec 18: the player fits the device)', async () => {
  const { app, be, project, answers } = await start();
  const F = await server.ssrLoadModule('/src/lib/finish.js');
  app.settings.set('review.profiles', [SLOW]); app.settings.set('review.profile', 'slow');
  app.edit('Add points', 'stroke', Array.from({ length: 30 }, (_, i) => ({ at: i * 400, pos: i % 2 ? 80 : 20 })));   // 150 u/s
  app.doc.fx = [{ id: 's', kind: 'spurt', t0: 6000, t1: 6000, params: {} }];
  const fin = F.finalOf(app);
  assert.ok(maxSpeed(fin) > SLOW.maxSpeed && maxSpeed(fin) <= F.CEILING.maxSpeed + 1, `${maxSpeed(fin)} u/s: the spurt as it plays, under the ceiling`);
  be.saveDialog = async () => 'D:/out/clip.funscript';
  answers.push({ id: 'choose', row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.deepEqual(JSON.parse(be.files.get('D:/out/clip.funscript')).actions, fin.map(({ at, pos }) => ({ at, pos })));
});

test('Export next to the video asks before it replaces the published file; Publish writes v1 again after an export did', async () => {
  const { app, be, project, toasts, asked, answers } = await start();
  app.edit('Add points', 'stroke', pts);
  assert.equal(await project.publish(), true);
  const v1 = be.files.get(FUN);
  assert.equal(stampOf(v1).version, 1);
  assert.equal(await project.publish(), true);
  assert.equal(toasts.at(-1).msg, 'v1 is published: nothing changed since');

  assert.equal(await project.exportTo({ axes: ['stroke'], preset: 'device-safe' }), false, 'canceled');
  assert.equal(asked.at(-1).title, 'Replace the published file?');
  assert.match(asked.at(-1).message, /^clip\.funscript is the published v1\.$/);
  assert.equal(be.files.get(FUN), v1, 'v1 untouched');
  const n = asked.length;
  assert.equal(await project.exportTo({ axes: ['stroke'], dir: 'C:/gold', preset: 'device-safe' }), false, 'the video\'s folder picked as "a folder"');
  assert.equal(asked.length, n + 1);
  assert.equal(be.files.get(FUN), v1);

  answers.push('replace');
  assert.equal(await project.exportTo({ axes: ['stroke'], preset: 'device-safe' }), true);
  assert.equal(stampOf(be.files.get(FUN)), null, 'the export is there now');
  assert.equal(await project.publish(), true);
  assert.match(toasts.at(-1).msg, /^Published v1 again: clip\.funscript/);
  assert.equal(stampOf(be.files.get(FUN)).version, 1);
  assert.deepEqual(JSON.parse(be.files.get(FUN)).actions, JSON.parse(v1).actions);
  assert.equal(stampOf(be.files.get(FUN)).commit, stampOf(v1).commit, 'the same v1, not a new version');
  assert.equal(project.published.version, 1);

  assert.equal(await project.publish(), true);
  assert.equal(toasts.at(-1).msg, 'v1 is published: nothing changed since');
});

test('Publish after an axis was emptied: the v1 axis file goes to the Recycle Bin, and the toast says so', async () => {
  const { app, be, project, toasts } = await start();
  app.edit('Add points', 'stroke', pts);
  app.edit('Add points', 'roll', pts);
  assert.equal(await project.publish(), true);
  assert.equal(stampOf(be.files.get(ROLL)).version, 1);
  app.edit('Clear', 'roll', []);
  assert.equal(await project.publish(), true);
  assert.equal(stampOf(be.files.get(FUN)).version, 2);
  assert.equal(be.files.has(ROLL), false, 'no v1 roll beside the v2 stroke');
  assert.equal(stampOf(be.recycled.get(ROLL)).version, 1, 'recoverable');
  assert.equal(app.doc.files.roll, undefined, 'the project no longer points at it (Pack reads the published files through it)');
  assert.match(toasts.at(-1).msg, /\nNot in v2: clip\.roll\.funscript moved to the Recycle Bin/);
});

test('Publish names the shots nothing plays in, and not the ones that are meant to be empty', async () => {
  const { app, project, toasts } = await start();
  app.edit('Add points', 'stroke', pts);   // in shot 1 only
  const end = pts.at(-1).at + 1, shot = (k, o = {}) => ({ start_ms: end + (k - 2) * 1000, end_ms: end + (k - 1) * 1000, ...o });
  app.transact('Shots', () => {
    app.doc.shots = [{ start_ms: 0, end_ms: end }, shot(2), shot(3, { cutaway: 'scene' }), shot(4, { ending: 'intro' }), shot(5), shot(6), shot(7, { ending: 'outro' }), shot(8, { ending: 'none' }), shot(9, { ending: 'none' })];
    app.doc.marks = [{ id: 'm1', kind: 'base', tag: 'presenting', t0: shot(8).start_ms }, { id: 'm2', kind: 'base', tag: 'oral', t0: shot(9).start_ms }];
  });
  assert.equal(await project.publish(), true);
  assert.match(toasts.at(-1).msg, /\. No script on shots 2, 5 to 6, 9$/);
  assert.match(toasts.at(-1).msg, /^Published v1: /, 'it is published all the same');
});

test('Export this run alone asks before it replaces the published .pawscript file', async () => {
  const { app, be, project, asked, answers } = await start(), ALT = 'C:/gold/clip.pawscript.funscript';
  const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  be.files.set(FUN, JSON.stringify({ version: '1.0', actions: pts.slice(0, 9) }));   // somebody else's script
  app.edit('Add points', 'stroke', pts);
  answers.push('alt');
  assert.equal(await project.publish(), true);
  const v1 = be.files.get(ALT), n = asked.length;
  assert.equal(stampOf(v1).version, 1);
  app.doc.ghosts = [{ id: 'run1', name: 'Run 1', script: pts.slice(0, 5), visible: true, source: { kind: 'tracker', tracker: 'flow' } }];
  assert.equal(await T.trackingFor(app).exportGhost('run1'), null, 'canceled');
  assert.equal(asked.length, n + 1);
  assert.match(asked.at(-1).message, /^clip\.pawscript\.funscript is the published v1\.$/);
  assert.equal(be.files.get(ALT), v1, 'v1 untouched');
  assert.equal(be.files.has(`${ALT}.bak`), false);
  answers.push('replace');
  assert.equal(await T.trackingFor(app).exportGhost('run1'), ALT);
  assert.equal(be.files.get(`${ALT}.bak`), v1);
  assert.equal(JSON.parse(be.files.get(ALT)).actions.length, 5);
  assert.equal(await T.trackingFor(app).exportGhost('run1'), ALT, 'an export over an export asks nothing');
  assert.equal(asked.length, n + 2);
});

test('a video whose name ends in an axis word: its stroke script loads as the stroke, Publish names it so, and dropping the script alone opens the video', async () => {
  for (const stem of ['C:/gold/Solo.Twist', 'C:/gold/scene.v0']) {
    const be = M.mockBackend(), video = `${stem}.mp4`, script = `${stem}.funscript`, alt = `${stem}.pawscript.funscript`;
    be.files.set(video, 'v');
    be.files.set(script, JSON.stringify({ version: '1.0', actions: pts }));
    const open = async (path) => {
      const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false }), toasts = [], answers = [];
      app.toast = (msg) => { toasts.push(msg); };
      app.choose = async (o) => { if (o.rows) { o.rows[0].value = 'edit'; o.onpick?.(o.rows, 0, 'edit'); return 'open'; } return answers.shift() ?? null; };
      app.confirm = async () => false;
      app.project = P.createProject(app);
      assert.equal(await app.project.openPaths([path]), true);
      return { app, answers, axes: () => Object.keys(app.doc.axes).filter((a) => app.doc.axes[a].length) };
    };
    const a = await open(video);
    assert.deepEqual(a.axes(), ['stroke'], stem);
    be.files.set(script, JSON.stringify({ version: '1.0', actions: pts.slice(3) }));   // somebody changed it meanwhile
    a.app.edit('Cut', 'stroke', pts.slice(1));
    a.answers.push('alt');
    assert.equal(await a.app.project.publish(), true);
    assert.deepEqual([...be.files.keys()].filter((f) => /\.funscript$/.test(f)).sort(), [script, alt].sort());
    for (const k of [...be.files.keys()]) if (/pawproj/.test(k)) be.files.delete(k);
    const b = await open(script);
    assert.deepEqual(b.axes(), ['stroke'], 'the script alone');
    assert.equal(b.app.doc.media?.path, video, 'and its video opens with it');
  }
});
