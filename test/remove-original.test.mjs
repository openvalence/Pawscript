// paw-tghb8 (task 14): once Publish put a library project's .paw out (and Stash took it into the original's Stash scene),
// the original video and the funscripts beside it are offered three choices: Remove permanently, Remove with backup,
// Leave it. Nothing happens until he picks one, and nothing but the files the dialog listed is ever touched. A re-edit
// of a project whose video is gone unpacks the video from the .paw. Against the Node fake Stash; app.backend's remove
// and removeRecoverably are spied on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startFakeStash, graphqlOver } from './fake-stash.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, R, S;
const fakes = [];
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  R = await server.ssrLoadModule('/src/app/remove-original.js');
  S = await server.ssrLoadModule('/src/app/stash-open.js');
});
after(async () => { await Promise.all(fakes.map((f) => f.close())); await server?.close(); });

const V = 'C:/clips/clip.mp4', OSH = '003f7fc000436d43', LIB = `D:/lib/${OSH}`, PAW = 'D:/paw/clip.paw';
const SHARE = 'D:/share/data/clip.mp4', SHARE_OG = 'D:/share/data/clip.OG.funscript';
const ORIGINAL = { id: '11', path: '/data/clip.mp4', size: 200003, oshash: OSH, sceneId: '7' };
const VIEWFILE = { id: '90', path: '/pawview/clip/clip.mp4', size: 200003, oshash: OSH, sceneId: '7' };
const bytes = () => Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff);
const fun = (n) => JSON.stringify({ version: '1.0', inverted: false, range: 100, actions: Array.from({ length: n }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 })) });
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const ops = (f, name) => f.seen.filter((r) => new RegExp(`\\b${name}\\b`).test(r.query || ''));
const MUTATIONS = ['sceneUpdate', 'deleteFiles', 'configureGeneral', 'metadataScan'];
const mutations = (f) => f.seen.filter((r) => MUTATIONS.some((n) => new RegExp(`\\b${n}\\b`).test(r.query || '')));

/** The mock backend with remove / removeRecoverably recorded (spy: [[op, path]]). A file whose text is 'pack' stands in for
 *  a .paw holding this video (the mock models no pack entries). */
function spied(files = {}) {
  const be = M.mockBackend(), spy = [];
  for (const [p, t] of Object.entries(files)) be.files.set(p, t);
  const fo = be.fileOshash.bind(be);
  be.fileOshash = async (p, o = {}) => (o.entry != null && be.files.get(p) === 'pack' ? OSH : fo(p, o));
  be.fileFingerprint = async (p) => ({ size: be.files.get(p).length, fingerprint: String(be.files.get(p)) });
  be.packVerify = (p, entry) => { be.verified.push([p, entry]); return { promise: Promise.resolve(), cancel() {} }; };
  be.verified = [];
  const rm = be.remove.bind(be), rr = be.removeRecoverably.bind(be);
  be.remove = async (p) => { spy.push(['remove', p]); return rm(p); };
  be.removeRecoverably = async (p) => { spy.push(['removeRecoverably', p]); return rr(p); };
  be.stashGraphql = graphqlOver('k1');
  // API.md stash_oshash: of what Stash serves for the Stash scene now (its primary file)
  be.stashOshash = async (url, id) => {
    const r = await fetch(`${url}/scene/${id}/stream`, { headers: { ApiKey: 'k1' } });
    if (!r.ok) throw Object.assign(new Error(`Stash answered ${r.status}`), { code: 'http' });
    be.files.set('stream', new Uint8Array(await r.arrayBuffer()));
    try { return await fo('stream'); } finally { be.files.delete('stream'); }
  };
  return { be, spy };
}
/** A plain app around be: settings, toasts, a scripted choose (answers in order) and openDialog. */
function plainApp(be, { settings = {}, answers = [], dialog = null, earlier = [], media = V } = {}) {
  const toasts = [], asked = [], get = (k) => settings[k];
  be.openDialog = async () => dialog;
  const app = {
    backend: be, settings: { get }, toasts, asked,
    doc: { media: { path: media }, project: { extra: { publishedEarlier: earlier } } },
    toast: (msg, kind = 'info') => toasts.push({ msg, kind }),
    choose: async (o) => { asked.push(o); return answers.shift() ?? null; },
    task: () => ({ update() {}, end() {} }),
  };
  return app;
}
const localSource = (extra = {}) => ({ v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'local', path: V }, pack: { path: PAW, at: 1 }, ...extra });
const stashSource = (video = {}) => ({ v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'stash', server: 'x', sceneId: '7', fileId: '11', stashPath: '/data/clip.mp4', path: SHARE, downloaded: false, ...video }, pack: { path: PAW, at: 1 } });
const PICK = { fileId: '90', sceneId: '7', joined: true, newScene: false, expectScene: '7' };

async function stash({ trash = '' } = {}) {
  const f = await startFakeStash({ key: 'k1', roots: ['/data', '/pawview'], trash, scenes: [{ id: '7', title: 'clip' }], files: [VIEWFILE, ORIGINAL] });
  fakes.push(f);
  return f;
}
const stashSettings = (f, pairs = [{ stash: '/data', local: 'D:/share/data' }]) => ({ 'stash.url': f.url, 'stash.paths': pairs, 'paw.viewPath': '/pawview' });

test('nothing happens until he picks', async () => {
  const f = await stash(), { be, spy } = spied({ [SHARE]: bytes(), [SHARE_OG]: fun(4), [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f) });
  const ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  assert.equal(await R.offerRemove(app, ctx), null);
  assert.deepEqual(await R.removeOriginal(app, ctx, null), { done: [], failed: [] });
  assert.deepEqual(mutations(f), []);
  assert.deepEqual(spy, []);
  const { be: lbe, spy: lspy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack' });
  const lapp = plainApp(lbe, { answers: ['leave'] });
  const lctx = await R.removeCtx(lapp, { source: localSource(), folder: LIB });
  assert.equal(await R.offerRemove(lapp, lctx), 'leave');
  await R.removeOriginal(lapp, lctx, 'leave');
  assert.deepEqual(lspy, []);
  assert.equal(lbe.files.has(`${LIB}/source.json`), false, 'leave records no removal');
});

test('Stash, remove permanently, no trash', async () => {
  const f = await stash(), { be, spy } = spied({ [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f, []), answers: ['delete'] });
  const ctx = await R.removeCtx(app, { source: stashSource({ path: `${LIB}/media/clip.mp4`, downloaded: true }), pick: PICK, folder: LIB });
  assert.equal(ctx.kind, 'stash');
  assert.equal(ctx.oldFileId, '11');
  assert.equal(ctx.share, false);
  const choice = await R.offerRemove(app, ctx);
  const o = app.asked[0];
  assert.equal(o.title, 'Remove the original video?');
  assert.deepEqual(o.choices.map((c) => [c.id, c.kind ?? null]), [['delete', 'danger'], ['backup', null], ['leave', 'primary']]);
  assert.match(o.detail, /deletes clip\.mp4/);
  await R.removeOriginal(app, ctx, choice);
  const names = f.seen.filter((r) => /sceneUpdate|deleteFiles/.test(r.query || '')).map((r) => (/sceneUpdate/.test(r.query) ? 'sceneUpdate' : 'deleteFiles'));
  assert.deepEqual(names, ['sceneUpdate', 'deleteFiles']);
  assert.equal(ops(f, 'sceneUpdate')[0].variables.input.primary_file_id, '90');
  assert.deepEqual(ops(f, 'deleteFiles')[0].variables.ids, ['11']);
  assert.deepEqual(f.state.files.filter((x) => x.sceneId === '7').map((x) => x.id), ['90']);
  assert.ok(!spy.some(([, p]) => /clip\.mp4$/.test(p) && !p.startsWith(LIB)), JSON.stringify(spy));
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).removed, true);
});

test('Stash, trash set: the dialog says so', async () => {
  const f = await stash({ trash: '/trash' }), { be } = spied({ [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f, []) });
  const ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  assert.equal(ctx.trash, '/trash');
  await R.offerRemove(app, ctx);
  assert.match(app.asked[0].detail, /Stash moves removed files to its trash folder, \/trash, in both cases/);
});

test('Stash, backup without trash: asks to set one', async () => {
  const pairs = [{ stash: '/data', local: 'D:/share/data' }, { stash: '/trash', local: 'D:/share/trash' }];
  // inside a Stash library: refused, nothing set, nothing removed
  let f = await stash(), { be } = spied({ [SHARE]: bytes(), [PAW]: 'pack' });
  let app = plainApp(be, { settings: stashSettings(f, pairs), answers: ['set'], dialog: 'D:/share/data/inbox' });
  let ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  await R.removeOriginal(app, ctx, 'backup');
  assert.equal(app.asked[0].title, 'Stash has no trash folder');
  assert.match(app.asked[0].detail, /changes a Stash setting/);
  assert.ok(app.toasts.some((t) => t.kind === 'error' && /\/data\/inbox/.test(t.msg)), JSON.stringify(app.toasts));
  assert.deepEqual(ops(f, 'configureGeneral'), []);
  assert.deepEqual(ops(f, 'deleteFiles'), []);
  // outside every library: only deleteTrashPath is sent, then the file is removed
  f = await stash(); ({ be } = spied({ [SHARE]: bytes(), [PAW]: 'pack' }));
  app = plainApp(be, { settings: stashSettings(f, pairs), answers: ['set'], dialog: 'D:/share/trash' });
  ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  await R.removeOriginal(app, ctx, 'backup');
  const cfg = ops(f, 'configureGeneral');
  assert.equal(cfg.length, 1);
  assert.deepEqual(cfg[0].variables.input, { deleteTrashPath: '/trash' });
  assert.equal(f.state.trash, '/trash');
  assert.equal(ops(f, 'deleteFiles').length, 1);
  assert.ok(f.seen.indexOf(cfg[0]) < f.seen.indexOf(ops(f, 'deleteFiles')[0]));
});

test('Stash, no share: funscripts stay', async () => {
  const f = await stash(), { be, spy } = spied({ [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f, []), answers: ['delete'] });
  const ctx = await R.removeCtx(app, { source: stashSource({ path: `${LIB}/media/clip.mp4`, downloaded: true }), pick: PICK, folder: LIB });
  await R.offerRemove(app, ctx);
  assert.match(app.asked[0].detail, /funscripts beside it stay/);
  await R.removeOriginal(app, ctx, 'delete');
  assert.ok(!spy.some(([, p]) => /funscript$/.test(p)), JSON.stringify(spy));
});

test('Stash, share: funscripts follow the choice', async () => {
  const f = await stash({ trash: '/trash' }), { be, spy } = spied({ [SHARE]: bytes(), [SHARE_OG]: fun(4), 'D:/share/data/clipper.funscript': fun(4), [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f) });
  const ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  assert.equal(ctx.share, true);
  assert.deepEqual(ctx.scriptPaths, [SHARE_OG]);
  const r = await R.removeOriginal(app, ctx, 'backup');
  assert.deepEqual(spy, [['removeRecoverably', SHARE_OG]]);
  assert.deepEqual(r.failed, []);
  assert.equal(be.files.has(SHARE), true, 'the video itself goes through Stash');
});

test('local, backup', async () => {
  const earlier = 'C:/clips/clip.pawscript.funscript';
  const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [earlier]: fun(4), [PAW]: 'pack', 'C:/clips/notes.txt': 'x' });
  const app = plainApp(be, { earlier: [{ path: earlier, axis: 'stroke', version: 2 }] });
  const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  assert.equal(ctx.kind, 'local');
  await R.removeOriginal(app, ctx, 'backup');
  assert.deepEqual(spy.map(([op, p]) => [op, p]).sort(), [['removeRecoverably', V], ['removeRecoverably', 'C:/clips/clip.funscript'], ['removeRecoverably', earlier]].sort());
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).removed, true);
});

test('never a video he did not pick', async () => {
  const others = ['C:/clips/clip2.mp4', 'C:/clips/clipper.mp4', 'C:/clips/clipper.funscript', 'C:/clips/clip2.funscript'];
  for (const choice of ['delete', 'backup', 'leave']) {
    const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack', ...Object.fromEntries(others.map((p) => [p, bytes()])) });
    const app = plainApp(be);
    const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
    await R.removeOriginal(app, ctx, choice);
    assert.ok(!spy.some(([, p]) => others.includes(p)), `${choice}: ${JSON.stringify(spy)}`);
    for (const p of others) assert.equal(be.files.has(p), true, p);
  }
});

// bughunt: a local video that can't be removed (in use, read-only) keeps its funscripts, and the next Publish asks again
test('local: the video not removed, its funscripts stay', async () => {
  for (const choice of ['delete', 'backup']) {
    const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack' });
    const inUse = () => { throw Object.assign(new Error('in use'), { code: 'io' }); };
    be.remove = async (p) => { spy.push(['remove', p]); if (p === V) inUse(); };
    be.removeRecoverably = async (p) => { spy.push(['removeRecoverably', p]); if (p === V) inUse(); };
    const app = plainApp(be);
    const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
    const r = await R.removeOriginal(app, ctx, choice);
    assert.deepEqual(spy.map(([, p]) => p), [V], choice);
    assert.deepEqual(r.done, []);
    assert.ok(r.failed.some((f) => /clip\.funscript/.test(f)), JSON.stringify(r.failed));
    assert.equal(be.files.has('C:/clips/clip.funscript'), true);
    assert.equal(be.files.has(`${LIB}/source.json`), false, 'no removal recorded');
  }
});

// bughunt: the dialog stood open while the Paw folder's share went away (or the .paw was moved): the original is the only copy
test('the .paw gone or another video by the time he picks: nothing is removed', async () => {
  for (const choice of ['delete', 'backup']) for (const now of [null, 'another pack']) {
    const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack' });
    const app = plainApp(be), ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
    if (now) be.files.set(PAW, now); else be.files.delete(PAW);
    assert.deepEqual((await R.removeOriginal(app, ctx, choice)).done, [], choice);
    assert.deepEqual(spy, []);
    assert.match(app.toasts.at(-1).msg, /^The original stays: clip\.paw didn't read back/);
  }
});
test('Free space keeps the video copy of a removed original while its .paw cannot be read', async () => {
  const media = `${LIB}/media/clip.mp4`, record = JSON.stringify(localSource({ removed: true }));
  const { be } = spied({ [media]: bytes(), [`${LIB}/source.json`]: record });
  await assert.rejects(R.freeMedia(plainApp(be), LIB), /clip\.mp4 may be the only copy/);
  assert.ok(be.files.has(media));
  be.files.set(PAW, 'pack');
  assert.deepEqual(await R.freeMedia(plainApp(be), LIB), ['clip.mp4']);
  assert.deepEqual(be.verified, [[PAW, 'clip.mp4']]);
});

// the oshash sees the size and both ends only: before anything goes for good the whole video in the .paw is read (pack.rs verify)
test('a .paw damaged in its middle, or the check canceled: nothing goes for good', async () => {
  const media = `${LIB}/media/clip.mp4`;
  const damaged = () => ({ promise: Promise.reject(Object.assign(new Error('clip.paw is damaged'), { code: 'corrupt' })), cancel() {} });
  const held = () => { let stop; return { promise: new Promise((_, no) => { stop = () => no(Object.assign(new Error('canceled'), { code: 'canceled' })); }), cancel: () => stop() }; };
  for (const [verify, said] of [[damaged, /clip\.paw is damaged/], [held, /^Canceled\./]]) {
    const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack', [media]: bytes(), [`${LIB}/source.json`]: JSON.stringify(localSource({ removed: true })) });
    const app = plainApp(be), ended = [];
    be.packVerify = verify;
    app.task = (label, { cancel }) => { if (verify === held) setTimeout(cancel); return { update() {}, end: () => ended.push(label) }; };
    const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
    assert.deepEqual((await R.removeOriginal(app, ctx, 'delete')).done, []);
    assert.match(app.toasts.at(-1).msg, said);
    if (verify === damaged) await assert.rejects(R.freeMedia(app, LIB), /may be the only copy/); else assert.deepEqual(await R.freeMedia(app, LIB), []);
    assert.deepEqual(spy, []);
    assert.equal(be.files.has(`${LIB}/source.json`) && be.files.has(media) && be.files.has(V), true);
    assert.deepEqual(ended, ['Checking clip.paw', 'Checking clip.paw']);
    // with a backup too: Windows can delete a file too large for the Recycle Bin for good
    assert.deepEqual((await R.removeOriginal(app, ctx, 'backup')).done, []);
    assert.deepEqual(spy, []);
  }
});
test('Remove permanently reads the .paw whole first; an original that is only missing counts as gone for Free space', async () => {
  const media = `${LIB}/media/clip.mp4`, { be, spy } = spied({ [V]: bytes(), [PAW]: 'pack', [media]: bytes(), [`${LIB}/source.json`]: JSON.stringify(localSource()) });
  const app = plainApp(be), ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  await R.removeOriginal(app, ctx, 'leave');
  assert.deepEqual(be.verified, []);
  await R.removeOriginal(app, ctx, 'delete');
  assert.deepEqual(be.verified, [[PAW, 'clip.mp4']]);
  assert.deepEqual(spy, [['remove', V]]);
  be.files.set(`${LIB}/source.json`, JSON.stringify(localSource()));   // not recorded as removed: he deleted it himself
  assert.deepEqual(await R.freeMedia(app, LIB), ['clip.mp4']);
  assert.equal(be.verified.length, 2);
});

// ---- paw-7b5ux: a video goes only once another copy of it was opened and checked right before ----
const other = () => Uint8Array.from({ length: 200003 }, (_, i) => i & 0xff), MEDIA = `${LIB}/media/clip.mp4`;
const libFiles = (source, more = {}) => ({ [MEDIA]: bytes(), ...(source && { [`${LIB}/source.json`]: typeof source === 'string' ? source : JSON.stringify(source) }), ...more });

test('Free space: a file at the original\'s path counts only when it is the same video', async () => {
  const source = localSource({ pack: undefined });
  let { be, spy } = spied(libFiles(source, { [V]: other() }));
  await assert.rejects(R.freeMedia(plainApp(be), LIB), /clip\.mp4 may be the only copy/);
  assert.deepEqual(spy, []);
  ({ be, spy } = spied(libFiles(source, { [V]: bytes() })));
  assert.deepEqual(await R.freeMedia(plainApp(be), LIB), ['clip.mp4']);
  assert.equal(be.files.has(V), true);
});

test('Free space: no readable source.json, nothing goes', async () => {
  for (const source of [null, '{half a']) {
    const { be, spy } = spied(libFiles(source, { [V]: bytes(), [PAW]: 'pack' }));
    await assert.rejects(R.freeMedia(plainApp(be), LIB), /source\.json/);
    assert.deepEqual(spy, []);
  }
});

test('Free space: a download goes only while Stash still serves that video, or its .paw holds it', async () => {
  const source = stashSource({ path: MEDIA, downloaded: true }), files = () => libFiles({ ...source, pack: undefined }, { [`${LIB}/media/clip.funscript`]: fun(4) });
  const f = await stash(), serve = (b) => { f.state.files = [{ ...ORIGINAL, bytes: b }]; };
  serve(bytes());
  let { be, spy } = spied(files());
  assert.deepEqual((await R.freeMedia(plainApp(be, { settings: stashSettings(f, []) }), LIB)).sort(), ['clip.funscript', 'clip.mp4']);
  for (const gone of [() => serve(other()), () => { f.state.files = []; }]) {
    gone();
    ({ be, spy } = spied(files()));
    await assert.rejects(R.freeMedia(plainApp(be, { settings: stashSettings(f, []) }), LIB), /clip\.mp4 may be the only copy/);
    assert.deepEqual(spy, []);
  }
  // Stash has it no more, the .paw does: read whole
  ({ be } = spied(libFiles(source, { [PAW]: 'pack' })));
  assert.deepEqual(await R.freeMedia(plainApp(be, { settings: stashSettings(f, []) }), LIB), ['clip.mp4']);
  assert.deepEqual(be.verified, [[PAW, 'clip.mp4']]);
});

test('the .paw or the original replaced during the check: nothing is removed', async () => {
  for (const choice of ['delete', 'backup']) for (const swap of [(be) => be.files.delete(PAW), (be) => be.files.set(PAW, 'another pack'), (be) => be.files.set(V, other())]) {
    const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack' });
    const app = plainApp(be), ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
    be.packVerify = () => ({ promise: Promise.resolve().then(() => { swap(be); }), cancel() {} });
    assert.deepEqual((await R.removeOriginal(app, ctx, choice)).done, [], choice);
    assert.deepEqual(spy, []);
    assert.equal(app.toasts.at(-1).kind, 'error');
  }
});

test('Stash: the original replaced on the share, or the trash folder unset meanwhile: nothing goes', async () => {
  let f = await stash(), { be } = spied({ [SHARE]: bytes(), [PAW]: 'pack' }), app = plainApp(be, { settings: stashSettings(f) });
  let ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  be.files.set(SHARE, other());
  assert.deepEqual((await R.removeOriginal(app, ctx, 'delete')).done, []);
  assert.deepEqual(ops(f, 'deleteFiles'), []);
  f = await stash({ trash: '/trash' });
  ({ be } = spied({ [SHARE]: bytes(), [PAW]: 'pack' }));
  app = plainApp(be, { settings: stashSettings(f), answers: ['cancel'] });
  ctx = await R.removeCtx(app, { source: stashSource(), pick: PICK, folder: LIB });
  f.state.trash = '';
  await R.removeOriginal(app, ctx, 'backup');
  assert.equal(app.asked.at(-1)?.title, 'Stash has no trash folder');
  assert.deepEqual(ops(f, 'deleteFiles'), []);
});

// bughunt: Clip.Part2.funscript beside Clip.Part2.mp4 is that video's, not Clip.mp4's
test('local: another video\'s funscripts are never offered', async () => {
  const W = 'C:/clips/clip.Part2.mp4', mine = 'C:/clips/clip.funscript', roll = 'C:/clips/clip.roll.funscript';
  const theirs = ['C:/clips/clip.Part2.funscript', 'C:/clips/clip.part2.roll.funscript'];
  const { be, spy } = spied({ [V]: bytes(), [W]: bytes(), [mine]: fun(4), [roll]: fun(4), [PAW]: 'pack', ...Object.fromEntries(theirs.map((p) => [p, fun(4)])) });
  const app = plainApp(be);
  const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  assert.deepEqual([...ctx.scriptPaths].sort(), [mine, roll].sort());
  await R.removeOriginal(app, ctx, 'delete');
  assert.deepEqual(spy.map(([, p]) => p).sort(), [V, mine, roll].sort());
  for (const p of [W, ...theirs]) assert.equal(be.files.has(p), true, p);
});

// bughunt: off a fixed drive removeRecoverably copies into the backups folder: the dialog and the toast say so
test('local, backup off a fixed drive: says where it went', async () => {
  const { be } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(4), [PAW]: 'pack' });
  be.removeRecoverably = async (p) => { be.files.delete(p); return `D:/data/backups/removed/1-${p.split('/').pop()}`; };
  const app = plainApp(be);
  const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  await R.offerRemove(app, ctx);
  assert.match(app.asked[0].detail, /network drive.*backups folder/);
  await R.removeOriginal(app, ctx, 'backup');
  const t = app.toasts.at(-1);
  assert.equal(t.kind, 'ok');
  assert.match(t.msg, /clip\.mp4 \(moved to D:\/data\/backups\/removed\/1-clip\.mp4\)/);
});

// review: the longer-stem rule holds for any extension (Clip.Part2.wmv), and a toast after the Recycle Bin says what Windows may have done
test('local: a longer-stem file of any kind keeps its funscripts; the Recycle Bin is said truthfully', async () => {
  const mine = 'C:/clips/clip.funscript', theirs = 'C:/clips/clip.Part2.funscript';
  const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.Part2.wmv': bytes(), [mine]: fun(4), [theirs]: fun(4), 'C:/clips/clip.Part20.funscript': fun(4), [PAW]: 'pack' });
  const app = plainApp(be);
  const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  assert.deepEqual([...ctx.scriptPaths].sort(), [mine, 'C:/clips/clip.Part20.funscript'].sort());
  await R.removeOriginal(app, ctx, 'backup');
  assert.ok(!spy.some(([, p]) => p === theirs));
  const t = app.toasts.at(-1);
  assert.match(t.msg, /^Removed: clip\.mp4 \(Recycle Bin\), /);
  assert.match(t.msg, /\nIf Windows asked to delete one for good and you said yes, that one is not in the Recycle Bin/);
  assert.doesNotMatch(t.msg, /with backup/);
});

// review: the local target is the video the project plays, checked by oshash; the path source.json recorded may be stale
test('local: the playing copy, never the stale recorded path', async () => {
  const moved = 'C:/moved/clip.mp4';
  const { be, spy } = spied({ [V]: Uint8Array.from({ length: 200003 }, (_, i) => i & 0xff), [moved]: bytes(), [PAW]: 'pack' });
  const app = plainApp(be, { media: moved, answers: ['delete'] });
  const ctx = await R.removeCtx(app, { source: localSource(), folder: LIB });
  assert.equal(ctx.video, moved);
  await R.offerRemove(app, ctx);
  assert.ok(app.asked[0].message.includes(moved), app.asked[0].message);
  await R.removeOriginal(app, ctx, 'delete');
  assert.deepEqual(spy, [['remove', moved]]);
  assert.equal(be.files.has(V), true, 'the other file at the recorded path stays');
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).video.path, moved);
});

test('local: a recorded path gone is no silent skip, the playing copy is offered', async () => {
  const moved = 'C:/moved/clip.mp4', { be } = spied({ [moved]: bytes(), [PAW]: 'pack' });
  const ctx = await R.removeCtx(plainApp(be, { media: moved }), { source: localSource(), folder: LIB });
  assert.equal(ctx?.video, moved);
});

test('local: another video playing, or a pack that is not it: said, nothing offered', async () => {
  const { be, spy } = spied({ [V]: Uint8Array.from({ length: 200003 }, (_, i) => i & 0xff), [PAW]: 'pack' });
  const app = plainApp(be);
  assert.equal(await R.removeCtx(app, { source: localSource(), folder: LIB }), null);
  assert.ok(app.toasts.some((t) => t.kind === 'warn' && t.msg.includes(V)), JSON.stringify(app.toasts));
  const { be: be2 } = spied({ [V]: bytes(), [PAW]: 'half a pack' });
  const app2 = plainApp(be2);
  assert.equal(await R.removeCtx(app2, { source: localSource(), folder: LIB }), null);
  assert.ok(app2.toasts.some((t) => t.kind === 'error' && /clip\.paw didn't read back/.test(t.msg)), JSON.stringify(app2.toasts));
  assert.deepEqual(spy, []);
});

test('local: a copy inside the library folder is never offered', async () => {
  const media = `${LIB}/media/clip.mp4`, { be } = spied({ [media]: bytes(), [PAW]: 'pack' });
  assert.equal(await R.removeCtx(plainApp(be, { media }), { source: localSource({ video: { kind: 'local', path: media } }), folder: LIB }), null);
});

test('no offer once removed', async () => {
  const { be } = spied({ [PAW]: 'pack' });
  assert.equal(await R.removeCtx(plainApp(be), { source: localSource({ removed: true }), folder: LIB }), null);
  const f = await stash(), { be: sbe } = spied({ [PAW]: 'pack' });
  f.state.files = f.state.files.filter((x) => x.id !== '11');   // the original went earlier
  assert.equal(await R.removeCtx(plainApp(sbe, { settings: stashSettings(f) }), { source: stashSource(), pick: { ...PICK, joined: false, newScene: true, expectScene: null }, folder: LIB }), null);
});

test('downloaded copy goes once Stash has the pack', async () => {
  const media = `${LIB}/media/clip.mp4`;
  for (const readable of [true, false]) {
    const f = await stash(), { be } = spied({ [media]: bytes(), [PAW]: 'pack' });
    const app = plainApp(be, { settings: stashSettings(f, []) });
    const ctx = await R.removeCtx(app, { source: stashSource({ path: media, downloaded: true }), pick: PICK, folder: LIB });
    if (!readable) be.files.delete(PAW);   // gone between the offer and the pick
    await R.removeOriginal(app, ctx, 'delete');
    assert.equal(be.files.has(media), !readable, `readable ${readable}`);
  }
});

test('the download stays while the open project plays it', async () => {
  const media = `${LIB}/media/clip.mp4`, f = await stash(), { be } = spied({ [media]: bytes(), [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f, []) });
  app.doc.media = { path: media };
  const ctx = await R.removeCtx(app, { source: stashSource({ path: media, downloaded: true }), pick: PICK, folder: LIB });
  assert.deepEqual(await R.removeOriginal(app, ctx, 'delete'), { done: ['clip.mp4'], failed: [] });
  assert.equal(be.files.has(media), true);
});

test('Download again after a Stash removal takes the Paw file', async () => {
  const media = `${LIB}/media/clip.mp4`, f = await stash(), { be } = spied({ [PAW]: 'pack' });
  const app = plainApp(be, { settings: stashSettings(f, []) }), source = stashSource({ path: media, downloaded: true });
  await R.removeOriginal(app, await R.removeCtx(app, { source, pick: PICK, folder: LIB }), 'delete');
  assert.deepEqual(f.state.files.map((x) => x.id), ['90']);
  const got = [];
  be.stashFunscript = async () => null;
  be.stashDownload = (url, id, dest, o) => { got.push({ id, dest, size: o.size, basename: o.basename }); be.files.set(dest, bytes()); return { promise: Promise.resolve(), cancel() {} }; };
  assert.equal(await S.downloadScene(app, source, media), true, JSON.stringify(app.toasts));
  assert.deepEqual(got, [{ id: '7', dest: media, size: 200003, basename: 'clip.mp4' }]);
});

// ---- through the project: Publish offers, and a re-edit unpacks the video ----

/** A library project of clip.mp4 (library-publish.test.mjs's setup); answers: the remove dialog's picks, in order. */
async function libProject({ answers = [] } = {}) {
  const { be, spy } = spied({ [V]: bytes(), 'C:/clips/clip.funscript': fun(6) });
  be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw Object.assign(new Error('not found: ' + p), { code: 'not_found' }); return { size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  be.packWrite = (dest) => { be.files.set(dest, 'pack'); return { promise: Promise.resolve({ path: dest, size: 4242 }), cancel() {} }; };
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [], asked = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async (o) => {
    if (o.rows) { o.rows.forEach((r, i) => { r.value = 'reference'; o.onpick(o.rows, i, 'reference'); }); return 'open'; }
    asked.push(o);
    return answers.shift() ?? null;
  };
  app.confirm = async () => false;
  app.project = P.createProject(app);
  app.settings.set('project.newIn', 'appData');
  app.settings.set('paw.folder', 'D:/paw');
  assert.equal(await app.project.openPaths([V]), true, JSON.stringify(toasts));
  app.doc.media = { ...app.doc.media, durationMs: 60000, fps: 30 };
  add(app, 1000); add(app, 1500); add(app, 2000);
  assert.equal(await app.project.flush(), true);
  return { be, spy, app, project: app.project, toasts, asked };
}

test('publish offers, backup removes, a republish asks no more', async () => {
  const { be, spy, app, project, toasts, asked } = await libProject({ answers: ['backup'] });
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 1, JSON.stringify(toasts));
  assert.equal(asked[0].title, 'Remove the original video?');
  assert.deepEqual(spy.filter(([op]) => op === 'removeRecoverably').map(([, p]) => p).sort(), ['C:/clips/clip.funscript', V].sort());
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).removed, true);
  add(app, 2500);
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 1, 'no second offer');
});

// paw-7b5ux: the project plays another video by now (Locate video): the .paw of the first one is not written over
test('publish: a .paw of another video is never replaced, though it is the one source.json records', async () => {
  const { be, app, project, toasts } = await libProject({ answers: ['leave'] });
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  be.files.set(V, other());
  add(app, 2500);
  const wrote = [], pw = be.packWrite;
  be.packWrite = (dest, ...a) => { wrote.push(dest); return pw(dest, ...a); };
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.deepEqual(wrote, ['D:/paw/clip (2).paw']);
});

test('publish: dismissed, nothing removed', async () => {
  const { be, spy, project, asked } = await libProject();
  assert.equal(await project.publish(), true);
  assert.equal(asked.length, 1);
  assert.deepEqual(spy.filter(([, p]) => p.startsWith('C:/clips/')), []);
  assert.equal(be.files.has(V), true);
});

test('two publishes at once: the second is refused before it writes', async () => {
  const { be, project, toasts, asked } = await libProject({ answers: ['leave'] });
  let writes = 0;
  const pw = be.packWrite;
  be.packWrite = (...a) => { writes++; return pw(...a); };
  const [a, b] = await Promise.all([project.publish(), project.publish()]);
  assert.deepEqual([a, b], [true, false], JSON.stringify(toasts));
  assert.equal(writes, 1);
  assert.ok(toasts.some((t) => /still busy \(publish\)/.test(t.msg)), JSON.stringify(toasts));
  assert.equal(asked.length, 1);
});

test('re-edit unpacks the video from the pack', async () => {
  const { be, app, project, toasts } = await libProject({ answers: ['delete'] });
  assert.equal(await project.publish(), true);
  assert.equal(be.files.has(V), false);
  const path = project.path, calls = [];
  be.packUnpack = (p, dir, o = {}) => { calls.push({ p, dir, only: o.only }); be.files.set(`${dir}/clip.mp4`, bytes()); return { promise: Promise.resolve([`${dir}/clip.mp4`]), cancel() {} }; };
  assert.equal(await project.openProject(path, { force: true }), true, JSON.stringify(toasts));
  assert.deepEqual(calls, [{ p: PAW, dir: `${LIB}/media`, only: ['clip.mp4'] }]);
  assert.equal(app.doc.media.path, `${LIB}/media/clip.mp4`);
});

test('removing the original the open project plays: it plays the copy unpacked from the pack at once, no Locate video', async () => {
  const { be, app, project, toasts } = await libProject({ answers: ['delete'] });
  be.packUnpack = (p, dir) => { be.files.set(`${dir}/clip.mp4`, bytes()); return { promise: Promise.resolve([`${dir}/clip.mp4`]), cancel() {} }; };
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(be.files.has(V), false);
  assert.equal(app.doc.media.path, `${LIB}/media/clip.mp4`, JSON.stringify(toasts.map((t) => t.msg)));
});

test('Cancel on that unpack is no error: it says how to get the video back', async () => {
  const { be, project, toasts } = await libProject({ answers: ['delete'] });
  assert.equal(await project.publish(), true);
  const path = project.path;
  toasts.length = 0;
  be.packUnpack = () => ({ promise: Promise.reject(Object.assign(new Error('canceled'), { code: 'canceled' })), cancel() {} });
  assert.equal(await project.openProject(path, { force: true }), true, JSON.stringify(toasts));
  const said = toasts.filter((t) => /unpack/i.test(t.msg));
  assert.deepEqual(said.map((t) => [t.kind, t.msg]), [['info', 'Unpack canceled. Open the project again to unpack clip.mp4']], JSON.stringify(toasts));
});

test('an original only moved is relinked, never unpacked', async () => {
  const { be, app, project, toasts } = await libProject({ answers: ['leave'] });
  assert.equal(await project.publish(), true);
  const path = project.path, moved = 'C:/moved/clip.mp4', calls = [];
  be.files.set(moved, be.files.get(V)); be.files.delete(V);
  be.relinkSearch = async () => [moved];
  be.packUnpack = (p, dir, o = {}) => { calls.push({ p, dir }); be.files.set(`${dir}/clip.mp4`, bytes()); return { promise: Promise.resolve([`${dir}/clip.mp4`]), cancel() {} }; };
  assert.equal(await project.openProject(path, { force: true }), true, JSON.stringify(toasts));
  assert.deepEqual(calls, []);
  assert.equal(app.doc.media.path, moved);
});

// bughunt: Publish lets go of busy before the Stash wait and the remove offer; its end must not clear what another command took
test('publish: a busy another command took meanwhile stays', async () => {
  const { app, project, toasts, asked } = await libProject();
  app.choose = async (o) => { asked.push(o); project.busy = 'pack'; return 'leave'; };
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 1);
  assert.equal(project.busy, 'pack');
});

// bughunt: Stash set but not answering: the toast says the remove offer was skipped, not only that Stash wasn't asked
test('publish: Stash not answering, the skipped remove offer is said', async () => {
  const { be, app, project, toasts, asked } = await libProject();
  app.settings.set('stash.url', 'http://127.0.0.1:9');
  be.stashGraphql = async () => { throw Object.assign(new Error('No connection'), { code: 'offline' }); };
  assert.equal(await project.publish(), true, JSON.stringify(toasts));
  assert.equal(asked.length, 0);
  assert.ok(toasts.some((t) => t.kind === 'warn' && /removing the original wasn't offered/.test(t.msg)), JSON.stringify(toasts));
});

test('the remove dialog focuses Leave it, never a remove choice (it opens on its own after Publish)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/app/remove-original.js', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => l.includes("label: 'Remove permanently'"));
  assert.match(line, /id: 'leave', label: 'Leave it', kind: 'primary'/);
  assert.doesNotMatch(line, /id: 'delete'[^}]*kind: 'primary'/);
});
