// paw-62ia2: exports ask where. Export paw document / bean / funscripts and Pack project share one dialog (export-where.js):
// Next to the video (the default), Choose… (the save dialog, in the folder last chosen for this project) and Cancel, plus a
// With video switch that writes a .paw pack. Next to the video is off when there is no video or the shell's read-only check
// (backend.writeRefusal) refuses the file there; Publish opens the dialog instead of failing in such a folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, CMDS;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  CMDS = (await server.ssrLoadModule('/src/app/project-commands.js')).default;
});
after(() => server?.close());

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const RO = "The video's folder is read-only for Pawscript";

/** A video document (C:/videos/sample.mp4) with its project. readOnly: folders writeRefusal refuses (non-funscript files,
 *  as the shell does). answers: what the dialog answers in turn ({id, on}: flip the With video switch to `on` first). */
function setup({ readOnly = [], video = true } = {}) {
  const be = M.mockBackend(), doc = M.sampleDoc({ minutes: 1 });
  if (!video) doc.media = null;
  const app = M.createMockApp({ backend: be, doc, storage: memStorage(), keys: false });
  const toasts = [], asked = [], answers = [], saves = [], packs = [];
  app.toast = (msg, kind = 'info') => { toasts.push({ msg, kind }); };
  app.project = P.createProject(app);
  app.doc.project = { path: 'C:/videos/sample.pawproj' };
  be.writeRefusal = async (p) => (!/\.funscript$/i.test(p) && readOnly.some((r) => p.toLowerCase().startsWith(r.toLowerCase() + '/')) ? `${p}: ${readOnly[0]} is read-only for Pawscript` : null);
  be.saveDialog = async (o) => { saves.push(o); return answers.shift() ?? null; };
  be.appPaths = async () => ({ data_dir: 'C:/data/app.pawscript', cache_dir: 'C:/data/app.pawscript/cache' });
  be.packWrite = (dest, manifest, entries) => { packs.push({ dest, entries }); return { promise: Promise.resolve({ path: dest, size: 1000 }), cancel() {} }; };
  // the dialog as a person sees it: message, detail and choices for the switch's state now
  app.choose = async (o) => {
    let a = answers.shift() ?? null;
    // one answer is one dialog: {id, row?: the Export row's value, on?: the With video switch}
    for (const i of a?.tick || []) o.checks[i].on = true;
    if (a && typeof a === 'object') { if (a.row) { o.rows[0].value = a.row; o.onpick?.(o.rows, 0, a.row); } if ('on' in a) o.toggle.on = a.on; a = a.id; }
    const on = !!o.toggle?.on, v = (x) => (typeof x === 'function' ? x(on) : x);
    asked.push({ title: o.title, message: v(o.message), detail: v(o.detail), choices: v(o.choices), toggle: o.toggle && { ...o.toggle }, rows: o.rows, checks: o.checks?.filter((c) => c.show(on)).map((c) => c.label) });
    return a;
  };
  return { app, be, toasts, asked, answers, saves, packs, project: app.project };
}
const choice = (q, id) => q.choices.find((c) => c.id === id);

test('Export paw document asks where: Next to the video is the default and writes <video stem>.paw.json there', async () => {
  const { be, asked, answers, saves, project } = setup();
  answers.push('next');
  assert.equal(await project.exportPaw(), true);
  assert.equal(asked.length, 1);
  const q = asked[0];
  assert.equal(q.title, 'Export paw document');
  assert.equal(q.message, 'Writes sample.paw.json.');
  assert.deepEqual(q.choices.map((c) => [c.id, c.label, c.kind ?? null, !!c.disabled]), [['next', 'Next to the video', 'primary', false], ['choose', 'Choose…', null, false], ['cancel', 'Cancel', null, false]]);
  assert.deepEqual(q.toggle, { label: 'With video', on: false });
  assert.deepEqual(saves, []);
  assert.ok(be.files.has('C:/videos/sample.paw.json'));
});

test("the owner's case: the video's folder is read-only, Next to the video is off with the reason, Choose… is the default and starts there", async () => {
  const { be, toasts, asked, answers, saves, project, app } = setup({ readOnly: ['C:/videos'] });
  answers.push('choose', 'D:/out/mine.paw.json');
  assert.equal(await project.exportPaw(), true, JSON.stringify(toasts));
  const q = asked[0];
  assert.equal(choice(q, 'next').disabled, true);
  assert.equal(choice(q, 'next').tip, RO);
  assert.ok(choice(q, 'next').tip.length <= 60);
  assert.equal(choice(q, 'choose').kind, 'primary');
  assert.match(q.detail, /^The video's folder is read-only for Pawscript\. Choose another place\.$/m);
  assert.equal(saves[0].defaultPath, 'sample.paw.json', "the video's folder is refused: Choose… starts in the save dialog's own default, not there");
  assert.ok(be.files.has('D:/out/mine.paw.json'));
  assert.equal(be.files.has('C:/videos/sample.paw.json'), false);
  // the project keeps the folder: the next export's Choose… starts there
  assert.equal(app.doc.project.extra.exportDir, 'D:/out');
  answers.push('choose', null);
  assert.equal(await project.exportBean(), false);
  assert.equal(asked[1].title, 'Export bean');
  assert.equal(saves[1].defaultPath, 'D:/out/sample.bean');
  // a script answering Next while it is off gets the save dialog, never a write into the read-only folder
  answers.push('next', 'D:/out/sample.bean');
  assert.equal(await project.exportBean(), true);
  assert.equal(saves.length, 3);
  assert.ok(be.files.has('D:/out/sample.bean'));
});

test('a name typed without the extension gets it; Cancel writes nothing', async () => {
  const { be, answers, project } = setup();
  answers.push('choose', 'D:/out/mine');
  assert.equal(await project.exportPaw(), true);
  assert.ok(be.files.has('D:/out/mine.paw.json'));
  const n = be.files.size;
  answers.push('cancel');
  assert.equal(await project.exportPaw(), false);
  assert.equal(be.files.size, n);
});

test('With video writes a .paw pack through Pack project, and the switch is remembered', async () => {
  const { app, asked, answers, packs, project, toasts } = setup();
  answers.push({ id: 'next', row: 'all', on: true });
  assert.equal(await project.exportDialog(), true, JSON.stringify(toasts));
  assert.equal(packs.length, 1);
  assert.equal(packs[0].dest, 'C:/videos/sample.paw');
  assert.match(asked[0].message, /^Writes sample\.paw, one file with the video/);
  assert.equal(app.settings.get('export.withVideo'), true);
  answers.push('cancel');
  await project.exportDialog();
  assert.equal(asked[1].toggle.on, true, 'the next Export funscripts starts with With video on');
});

test('a bean and a paw document start with With video off, whatever Export funscripts remembers, and a flip there is not remembered', async () => {
  const { app, be, asked, answers, packs, project, toasts } = setup();
  app.settings.set('export.withVideo', true);
  answers.push('next', 'next');
  assert.equal(await project.exportBean(), true, JSON.stringify(toasts));
  assert.equal(await project.exportPaw(), true, JSON.stringify(toasts));
  assert.deepEqual(asked.map((q) => q.toggle.on), [false, false]);
  assert.deepEqual(packs, []);
  assert.ok(be.files.has('C:/videos/sample.bean') && be.files.has('C:/videos/sample.paw.json'));
  app.settings.set('export.withVideo', false);
  answers.push({ id: 'next', on: true });
  assert.equal(await project.exportBean(), true, JSON.stringify(toasts));
  assert.equal(packs.length, 1);
  assert.equal(app.settings.get('export.withVideo'), false);
});

test('With video in a read-only folder: Next to the video is off for the pack (a .paw is not exempt), Choose… writes it', async () => {
  const { asked, answers, packs, saves, project } = setup({ readOnly: ['C:/videos'] });
  answers.push({ id: 'choose', on: true, row: 'all' }, 'D:/share/sample');
  assert.equal(await project.exportDialog(), true);
  const q = asked.at(-1);
  assert.equal(q.title, 'Export funscripts');
  assert.equal(choice(q, 'next').disabled, true);
  assert.deepEqual(saves.at(-1).filters, [{ name: 'Paw pack', extensions: ['paw'] }]);
  assert.equal(packs.at(-1).dest, 'D:/share/sample.paw');
});

test('Export funscripts: Choose… names the files after the chosen name, every axis in that folder', async () => {
  const { be, asked, answers, saves, project } = setup();
  answers.push({ id: 'choose', row: 'all' }, 'D:/out/take2.funscript');
  assert.equal(await project.exportDialog(), true);
  const q = asked[0];
  assert.equal(q.message, 'Writes sample.funscript, sample.roll.funscript.');
  assert.equal(choice(q, 'next').disabled, false, 'funscripts are written beside any video (the shell exempts them)');
  assert.equal(saves[0].defaultPath, 'C:/videos/sample.funscript');
  assert.ok(be.files.has('D:/out/take2.funscript'));
  assert.ok(be.files.has('D:/out/take2.roll.funscript'));
  answers.push({ id: 'next', row: 'active' });
  assert.equal(await project.exportDialog(), true);
  assert.ok(be.files.has('C:/videos/sample.funscript'));
});

test('File › Pack project opens the same dialog with With video on', async () => {
  const { app, asked, answers, packs } = setup();
  answers.push('next');
  assert.equal(await CMDS.find((c) => c.id === 'file.pack').run(app), true);
  assert.equal(asked[0].title, 'Pack project');
  assert.equal(asked[0].toggle.on, true);
  assert.equal(packs[0].dest, 'C:/videos/sample.paw');
  assert.equal(app.settings.get('export.withVideo'), false, 'opening it from Pack does not change the setting');
});

test('no video: Next to the video is off ("No video is open"), Choose… is the default', async () => {
  const { asked, answers, saves, be, project } = setup({ video: false });
  answers.push('choose', 'D:/out/x.paw.json');
  assert.equal(await project.exportPaw(), true);
  assert.equal(choice(asked[0], 'next').tip, 'No video is open');
  assert.equal(choice(asked[0], 'choose').kind, 'primary');
  assert.equal(saves[0].defaultPath, 'C:/videos/sample.paw.json', 'named after the project, in its folder');
  assert.ok(be.files.has('D:/out/x.paw.json'));
});

test('Publish writes next to the video with no question; where the shell refuses the funscripts there, it opens the dialog', async () => {
  const { be, app, asked, answers, project } = setup();
  assert.equal(await project.publish(), true);
  assert.equal(asked.length, 0);
  assert.ok(be.files.has('C:/videos/sample.funscript'));
  be.writeRefusal = async (p) => (/^C:\/videos\//.test(p) ? 'read-only' : null);
  app.edit('Add points', 'stroke', [{ at: 100, pos: 0 }, { at: 400, pos: 100 }]);
  answers.push('choose', 'D:/out/sample.funscript');
  assert.equal(await project.publish(), true);
  assert.equal(asked.length, 1, 'no axes question: every axis, as is');
  assert.equal(asked[0].title, 'Export funscripts');
  assert.match(asked[0].detail, /^Publish writes next to the video, and Pawscript won't write there\./);
  assert.equal(choice(asked[0], 'next').disabled, true);
  assert.ok(be.files.has('D:/out/sample.funscript'));
});

// review fixes: an axis file's name is never doubled (exportTo names every axis after `at`, so `at` carries no axis)
test('Export funscripts with a first axis other than stroke: Next writes sample.roll.funscript, never sample.roll.roll.funscript', async () => {
  const { be, app, asked, answers, project } = setup();
  app.doc.activeAxis = 'roll';
  answers.push({ id: 'next', row: 'active' });
  assert.equal(await project.exportDialog(), true);
  assert.equal(asked[0].message, 'Writes sample.roll.funscript.');
  assert.deepEqual([...be.files.keys()].filter((p) => /\.funscript$/.test(p)), ['C:/videos/sample.roll.funscript']);
  // no stroke at all: All axes starts with roll
  app.doc.axes.stroke = [];
  be.files.clear();
  answers.push({ id: 'next', row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.deepEqual([...be.files.keys()].filter((p) => /\.funscript$/.test(p)), ['C:/videos/sample.roll.funscript']);
});

test('Choose… with a name that carries an axis: the axis tag is the axis, not part of the name', async () => {
  const { be, app, answers, saves, project } = setup();
  answers.push({ id: 'choose', row: 'all' }, 'D:/out/take2.roll.funscript');
  assert.equal(await project.exportDialog(), true);
  assert.ok(be.files.has('D:/out/take2.funscript'));
  assert.ok(be.files.has('D:/out/take2.roll.funscript'));
  assert.equal([...be.files.keys()].some((p) => /roll\.roll/.test(p)), false);
  // Only roll, the save dialog's own name accepted (Windows separators kept)
  app.doc.activeAxis = 'roll';
  answers.push({ id: 'choose', row: 'active' }, 'D:\\out\\take3.roll.funscript');
  assert.equal(await project.exportDialog(), true);
  assert.equal(saves.at(-1).defaultPath, 'D:/out/sample.roll.funscript');
  assert.ok(be.files.has('D:\\out\\take3.roll.funscript'));
});

test('Device safe or Only one axis: With video is off and disabled, and the dialog says why', async () => {
  const { app, asked, answers, packs, project } = setup();
  app.settings.set('export.withVideo', true);
  answers.push({ id: 'next', row: 'safe' });
  assert.equal(await project.exportDialog(), true);
  const q = asked[0];
  assert.equal(q.toggle.on, false);
  assert.equal(q.toggle.disabled, true);
  assert.match(q.detail, /A pack never applies a device profile, so With video is off for Device safe\./);
  // a script flipping the disabled switch still gets no pack
  answers.push({ id: 'next', on: true, row: 'safe' });
  assert.equal(await project.exportDialog(), true);
  assert.equal(packs.length, 0, 'a Device safe pick never becomes an as-is pack');
  assert.equal(app.settings.get('export.withVideo'), true, 'the setting is untouched');
  answers.push({ id: 'cancel', row: 'active' });
  await project.exportDialog();
  assert.match(asked[2].detail, /so With video is off for Only stroke\./);
  // All axes keeps the switch
  answers.push({ id: 'cancel', row: 'all' });
  await project.exportDialog();
  assert.ok(!asked[3].toggle.disabled);
  assert.equal(asked[3].toggle.on, true);
});

test('Next to the video with With video on asks before replacing a .paw already there', async () => {
  const { be, asked, answers, packs, project } = setup();
  be.files.set('C:/videos/sample.paw', 'old');
  answers.push({ id: 'next', on: true }, 'cancel');
  assert.equal(await project.exportPaw(), false);
  assert.equal(asked[1].title, 'Replace sample.paw?');
  assert.equal(asked[1].message, 'sample.paw is already next to the video.');
  assert.equal(packs.length, 0);
  answers.push({ id: 'next', on: true }, 'replace');   // the canceled one left the switch where it was
  assert.equal(await project.exportPaw(), true);
  assert.equal(packs.length, 1);
  assert.equal(packs[0].dest, 'C:/videos/sample.paw');
});

test('a document with no project file keeps no export folder (it would make the next save a Save As)', async () => {
  const { be, app, answers, project } = setup();
  app.doc.project = null;
  answers.push('choose', 'D:/out/x.paw.json');
  assert.equal(await project.exportPaw(), true);
  assert.ok(be.files.has('D:/out/x.paw.json'));
  assert.equal(app.doc.project?.extra?.exportDir, undefined);
});

// review fixes (paw-62ia2)
test('Choose… never starts in a refused folder: the project\'s last folder if it is writable, else the save dialog\'s default', async () => {
  const { app, answers, saves, project } = setup({ readOnly: ['C:/videos', 'E:/locked'] });
  app.doc.project = { path: 'C:/videos/sample.pawproj', extra: { exportDir: 'E:/locked' } };
  answers.push('choose', 'D:/out/a.paw.json');
  assert.equal(await project.exportPaw(), true);
  assert.equal(saves[0].defaultPath, 'sample.paw.json');
  assert.equal(app.doc.project.extra.exportDir, 'D:/out');
  answers.push('choose', 'D:/out/b.paw.json');
  assert.equal(await project.exportPaw(), true);
  assert.equal(saves[1].defaultPath, 'D:/out/sample.paw.json');
});

test('a picked path the shell refuses says so in the dialog and asks again, never the raw export error', async () => {
  const { be, toasts, asked, answers, saves, project } = setup({ readOnly: ['C:/videos'] });
  answers.push('choose', 'C:/videos/mine.paw.json', 'again', 'D:/out/mine.paw.json');
  assert.equal(await project.exportPaw(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 2);
  assert.equal(asked[1].title, "Can't write there");
  assert.match(asked[1].message, /read-only, so nothing was written/);
  assert.deepEqual(asked[1].choices.map((c) => c.id), ['again', 'cancel']);
  assert.equal(saves.length, 2);
  assert.equal(be.files.has('C:/videos/mine.paw.json'), false);
  assert.ok(be.files.has('D:/out/mine.paw.json'));
  assert.deepEqual(toasts.filter((t) => t.kind === 'error'), []);
  // Cancel at that question leaves it there
  answers.push('choose', 'C:/videos/x.paw.json', 'cancel');
  assert.equal(await project.exportPaw(), false);
  assert.equal(be.files.has('C:/videos/x.paw.json'), false);
  assert.equal(saves.length, 3);
});

test('the With video switch is saved once an export happens, not by a Cancel or a canceled save dialog', async () => {
  const { app, answers, project } = setup();
  answers.push({ id: 'cancel', row: 'all', on: true });
  assert.equal(await project.exportDialog(), false);
  assert.equal(app.settings.get('export.withVideo'), false, 'Cancel');
  answers.push({ id: 'choose', row: 'all', on: true }, null);
  assert.equal(await project.exportDialog(), false);
  assert.equal(app.settings.get('export.withVideo'), false, 'the save dialog canceled');
  answers.push({ id: 'next', row: 'all', on: true });
  assert.equal(await project.exportDialog(), true);
  assert.equal(app.settings.get('export.withVideo'), true);
});

// bug export-choose-name-not-honored: Choose… writes the file the save dialog confirmed
test('Choose… with one axis writes exactly the chosen file, never the chosen name plus an axis tag', async () => {
  const { be, app, answers, project, toasts } = setup();
  app.doc.activeAxis = 'roll';
  answers.push({ id: 'choose', row: 'active' }, 'D:/out/myroll.funscript');
  assert.equal(await project.exportDialog(), true);
  assert.deepEqual([...be.files.keys()].filter((p) => /\.funscript$/.test(p)), ['D:/out/myroll.funscript']);
  assert.equal(toasts.at(-1).msg, 'Exported myroll.funscript to out', 'the toast names the file he picked');
});

test('Choose… with a .pawscript name keeps the tag: the original beside the video is never the target', async () => {
  const { be, asked, answers, project } = setup();
  const theirs = JSON.stringify({ actions: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }] });
  await be.writeText('C:/videos/sample.funscript', theirs);
  await be.writeText('C:/videos/sample.pawscript.funscript', JSON.stringify({ actions: [{ at: 0, pos: 5 }] }));
  answers.push({ id: 'choose', row: 'all' }, 'C:/videos/sample.pawscript.funscript', 'replace');
  assert.equal(await project.exportDialog(), true, JSON.stringify(asked.slice(1)));
  assert.match(asked[1].message, /^sample\.pawscript\.funscript is not the version opened here/, 'the replace asked about is the picked file');
  assert.equal(be.files.get('C:/videos/sample.funscript'), theirs);
  assert.notEqual(JSON.parse(be.files.get('C:/videos/sample.pawscript.funscript')).actions.length, 1);
  assert.ok(be.files.has('C:/videos/sample.pawscript.roll.funscript'));
});

// bug export-pack-ships-published-not-current: a pack carries the published version (paw-up1r), and the dialog and toast say so
test('With video after a Publish: the dialog and the toast name the published version and the changes the pack leaves out', async () => {
  const { app, asked, answers, packs, project, toasts } = setup();
  assert.equal(await project.publish(), true);
  answers.push({ id: 'next', on: true, row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.match(asked[0].message, /^Writes sample\.paw, one file with the video, the bean and a funscript per axis of the published v1, and the project/);
  assert.doesNotMatch(asked[0].detail, /changes since/, 'nothing changed since v1');
  assert.deepEqual(toasts.at(-1), { msg: 'Packed sample.paw (1.0 KB) with the published v1', kind: 'ok' });
  app.edit('Add points', 'stroke', [{ at: 1000, pos: 77 }, { at: 2000, pos: 3 }, { at: 3000, pos: 77 }, { at: 4000, pos: 3 }]);
  answers.push({ id: 'next', row: 'all' });   // the switch is remembered: Enter packs again
  assert.equal(await project.exportDialog(), true);
  assert.equal(asked[1].toggle.on, true);
  assert.match(asked[1].detail, /^The pack's funscripts and bean are v1, and its project holds the changes since\. Publish first to put them in the funscripts too\.$/);
  assert.equal(toasts.at(-1).kind, 'warn');
  assert.match(toasts.at(-1).msg, /with the published v1\. The pack's funscripts and bean are v1, and its project holds the changes since\. Publish first to put them in the funscripts too$/);
  assert.equal(packs.length, 2);
  // which is what the pack holds: the funscript is v1, the project the edited stroke
  const at = (n) => packs[1].entries.find((e) => e.name === n).text;
  assert.notEqual(JSON.parse(at('sample.funscript')).actions.length, 4);
  assert.match(at('sample.pawproj'), /"stroke": \[\s*\[1000, 77\]/);
  // switched off, the line goes: the funscripts written are the current work
  answers.push('cancel');
  await project.exportPaw({ pack: false });
  assert.doesNotMatch(asked.at(-1).detail, /changes since/);
});

// a published record without a key (an adopted v1, or one rebuilt from the history's publish entry): no change is claimed
// unless the chip counts edits since (publish-state.js)
test('With video and a key-less published v1, nothing changed: no changes line, an ok toast', async () => {
  const { asked, answers, project, toasts } = setup();
  assert.equal(await project.publish(), true);
  project.published = { ...project.published, key: null };
  answers.push({ id: 'next', on: true, row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.doesNotMatch(asked[0].detail, /changes since/);
  assert.deepEqual(toasts.at(-1), { msg: 'Packed sample.paw (1.0 KB) with the published v1', kind: 'ok' });
});

// the dialog and the pack decide from one read: a published funscript that is gone means the pack holds the current work
test('With video when a published funscript is gone: the dialog names no published version, and the pack holds the current work', async () => {
  const { app, be, asked, answers, packs, project, toasts } = setup();
  assert.equal(await project.publish(), true);
  await be.remove('C:/videos/sample.funscript');
  app.edit('Add points', 'stroke', [{ at: 1000, pos: 77 }, { at: 2000, pos: 3 }, { at: 3000, pos: 77 }, { at: 4000, pos: 3 }]);
  answers.push({ id: 'next', on: true, row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.doesNotMatch(asked[0].message, /published/);
  assert.doesNotMatch(asked[0].detail, /changes since/);
  assert.equal(JSON.parse(packs[0].entries.find((e) => e.name === 'sample.funscript').text).actions.length, 4);
  assert.deepEqual(toasts.at(-1), { msg: 'Packed sample.paw (1.0 KB)', kind: 'ok' });
});

// a pack of a published project never runs beforeWrite once the command asks (it drops a flip, derive or Detail drag preview
// in progress, and a big pack takes a while with the app usable)
test('With video after a Publish and an edit: the where dialog and the pack never call beforeWrite', async () => {
  const { app, answers, project } = setup();
  assert.equal(await project.publish(), true);
  app.edit('Add points', 'stroke', [{ at: 1000, pos: 77 }, { at: 2000, pos: 3 }]);
  let n = 0, asking = false;
  const was = app.beforeWrite, ask = app.choose;
  app.beforeWrite = () => { if (asking) n++; return was?.(); };
  app.choose = (o) => { asking = true; return ask(o); };
  answers.push({ id: 'next', on: true, row: 'all' });
  assert.equal(await project.exportDialog(), true);
  assert.equal(n, 0);
});

// Only roll -> Choose… -> the stroke's published file: the next Publish writes the stroke back, never "nothing changed"
test('a published file replaced by another axis is published again', async () => {
  const { app, be, answers, project, toasts } = setup();
  assert.equal(await project.publish(), true);
  const stroke = be.files.get('C:/videos/sample.funscript');
  app.doc.activeAxis = 'roll';
  answers.push({ id: 'choose', row: 'active' }, 'C:/videos/sample.funscript', 'replace');
  assert.equal(await project.exportDialog(), true, JSON.stringify(toasts));
  assert.notEqual(be.files.get('C:/videos/sample.funscript'), stroke);
  assert.equal(app.doc.files.stroke.script, null, "the stroke's save target no longer holds what the document last wrote there");
  assert.equal(await project.publish(), true);
  assert.doesNotMatch(toasts.at(-1).msg, /nothing changed/);
  assert.equal(JSON.parse(be.files.get('C:/videos/sample.funscript')).actions.length, JSON.parse(stroke).actions.length);
});

// a pack names vN only when its files are vN: another axis's v1 (Only roll chosen into the stroke's file) or a Device safe
// export over the published file is not, so the pack holds the current work and names no version
for (const [name, ans] of [['Only roll into the stroke\'s file', [{ id: 'choose', row: 'active' }, 'C:/videos/sample.funscript', 'replace']], ['Device safe over it', [{ id: 'next', row: 'safe' }, 'replace']]]) {
  test(`With video after ${name}: the pack names no published version and holds the current work`, async () => {
    const { app, be, asked, answers, packs, project, toasts } = setup();
    assert.equal(await project.publish(), true);
    app.doc.activeAxis = 'roll';
    answers.push(...ans);
    assert.equal(await project.exportDialog(), true, JSON.stringify(toasts));
    const disk = JSON.parse(be.files.get('C:/videos/sample.funscript')).actions;
    answers.push({ id: 'next', on: true, row: 'all' });
    assert.equal(await project.exportDialog(), true, JSON.stringify(toasts));
    assert.doesNotMatch(asked.at(-1).message, /published/);
    assert.deepEqual(toasts.at(-1), { msg: 'Packed sample.paw (1.0 KB)', kind: 'ok' });
    const packed = JSON.parse(packs[0].entries.find((e) => e.name === 'sample.funscript').text).actions;
    assert.notDeepEqual(packed, disk, 'not the file that replaced v1');
    assert.equal(packed.length, app.doc.axes.stroke.length);
  });
}

test('Export funscripts for an upload: off every time, the motion has to be ticked, and nothing of Pawscript is in the file', async () => {
  const { app, be, toasts, asked, answers, project } = setup(), files = {};
  const write = be.writeWithBackup; be.writeWithBackup = async (p, s, o) => { if (/\.funscript$/.test(p)) files[p] = JSON.parse(s); return write(p, s, o); };
  app.doc.project = { ...app.doc.project, extra: { details: { title: 'A title', tags: ['one'] } } };
  answers.push('next');
  assert.equal(await project.exportDialog(), true);
  const [path, full] = Object.entries(files)[0];
  assert.equal(full.metadata.pawscript.app, 'Pawscript');
  assert.deepEqual(asked[0].checks, ['Leave out the Pawscript data'], 'the second line only with the first');
  // ticked, the motion not: no button takes it, a script's answer neither
  answers.push({ id: 'next', tick: [0] });
  assert.equal(await project.exportDialog(), false);
  assert.equal(asked[1].checks.length, 2);
  assert.deepEqual([choice(asked[1], 'next'), choice(asked[1], 'choose')].map((c) => [c.disabled, c.tip]), [[true, 'Tick the last line first'], [true, 'Tick the last line first']]);
  answers.push({ id: 'next', tick: [0, 1] });
  assert.equal(await project.exportDialog(), true);
  const bare = files[path];
  assert.deepEqual(bare.actions, full.actions);
  assert.equal(bare.metadata.title, 'A title');
  assert.ok(!/pawscript/i.test(JSON.stringify(Object.values(files))), 'every axis');
  assert.match(toasts.at(-1).msg, /without the Pawscript data/);
  answers.push('cancel');
  await project.exportDialog();
  assert.deepEqual(asked.at(-1).checks, ['Leave out the Pawscript data'], 'off again at the next export');
  // a pack is the whole project: no such line with it
  answers.push({ id: 'cancel', on: true });
  await project.exportDialog();
  assert.deepEqual(asked.at(-1).checks, []);
});
