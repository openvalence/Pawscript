// paw-4onkx: the project page as a library. The status a commit carries (newest entry with one wins) and the status chips;
// the pinned start page (falls back to Recent); a click selects a card, a double-click or Enter opens it; the details
// saved into the project (open: one undo step; closed: its file, nothing else touched, its undo history still paired) and
// carried by the exports (funscript metadata, paw meta within the spec's limits, a bean's meta without a title), and into
// the Stash scene (sceneUpdate, a missing tag / performer / studio created by name) against a fake GraphQL.
// project.svelte.js and the mock backend through vite's SSR transform. No audio anywhere.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { statusOf, noteOf, publishKey, historyDir } from '../src/app/project-history.js';
import { filterCards } from '../src/app/library.js';
import { startView } from '../src/app/sources.js';
import { cardEvent } from '../src/app/home.js';
import { cleanDetails, withDetails, writeDetails, formOf, sceneEdits } from '../src/app/details.js';
import { pawMeta, beanText } from '../src/lib/paw/export.js';
import { detailsOf, defaultCreator } from '../src/lib/finish.js';
import { parseBean, VERSION } from '../src/lib/paw/vendor/paw.js';
import { stashClient } from '../src/lib/stash.js';
import { parse as parseProject } from '../src/lib/io/project.js';
import { appDocFrom } from '../src/app/project-logic.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj', HIST = 'C:/clips/gen.pawhistory', FUN = 'C:/clips/gen.funscript';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const projectText = (o = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: VIDEO, name: 'gen.mp4', durationMs: 8000, fps: 30 },
  axes: { stroke: [[500, 0], [1000, 100], [2500, 0], [3000, 100]] }, ...o }, null, 2);
const fresh = (o) => { const be = M.mockBackend(); be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText(o)); return be; };
function start(be) {
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [];
  app.toast = (msg, kind = 'info') => { toasts.push({ msg, kind }); };
  app.choose = async () => null;
  app.confirm = async () => false;
  app.project = P.createProject(app);
  return { app, project: app.project, toasts };
}
const add = (app, at, pos = 50) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos }].sort((a, b) => a.at - b.at));
const index = (be) => JSON.parse(be.files.get(`${HIST}/index.json`)).checkpoints;
const DET = { title: 'Gen clip', description: 'A test clip.', performers: ['Rex', 'Ash'], tags: ['knot', 'feral'], creator: 'scripter' };

// ---------- status ----------
test('noteOf: the note of the newest commit that has one; autosaves and empty notes are passed over', () => {
  assert.equal(noteOf([]), '');
  assert.equal(noteOf([{ at: 1, kind: 'auto', note: 'x' }, { at: 2, kind: 'commit' }, { at: 3, kind: 'commit', note: '  ' }]), '');
  assert.equal(noteOf([{ at: 5, kind: 'commit', note: ' newer ' }, { at: 1, kind: 'commit', note: 'older' }, { at: 9, kind: 'commit' }]), 'newer');
});

test('statusOf: the newest entry that has a status wins; entries without one are passed over; none: null', () => {
  assert.equal(statusOf([]), null);
  assert.equal(statusOf([{ at: 1, kind: 'auto' }]), null);
  assert.equal(statusOf([{ at: 1, status: 'wip' }, { at: 2, status: 'final' }, { at: 3, kind: 'auto' }]), 'final');
  assert.equal(statusOf([{ at: 3, status: 'draft' }, { at: 1, status: 'final' }]), 'draft', 'by time, not by place in the list');
  assert.equal(statusOf([{ at: 1, status: 'wip' }, { at: 2, status: 'bogus' }]), 'wip', 'an unknown value is no status');
});

test('commit: the status is stored on the entry; a commit without one keeps the project at its last; a status alone is a commit', async () => {
  const be = fresh();
  const { app, project } = start(be);
  await project.openProject(PROJ);
  assert.equal(project.status, null, 'a new project has none');
  add(app, 4000);
  await project.commit({ note: 'first', status: 'draft' });
  assert.equal(index(be).at(-1).status, 'draft');
  assert.equal(project.status, 'draft');
  add(app, 4500);
  await project.commit({ note: 'second' });
  assert.equal('status' in index(be).at(-1), false, 'no status picked: none stored');
  assert.equal(project.status, 'draft', 'still the last one');
  add(app, 5000);
  await project.commit({ status: 'final' });
  assert.equal(project.status, 'final');
  // nothing else changed: a new status is still a commit, a new entry (the Final commit before it stays as it was)
  const n = index(be).length;
  assert.ok(await project.commit({ status: 'wip' }));
  assert.equal(index(be).length, n + 1);
  assert.equal(index(be).at(-2).status, 'final');
  assert.equal(project.status, 'wip');
  assert.equal(await project.commit({ status: 'wip' }), null, 'the same status and nothing changed: no commit');
  assert.equal(index(be).length, n + 1);
  const entry = app.settings.get('recent').find((e) => e.path === PROJ);
  assert.ok(entry?.summary && !('status' in entry.summary), 'the page reads the status from the history, never a copy in the summary');
});

test('status chips: a card shows with any picked status; "No status" picks the cards with none; none picked = all', () => {
  const cards = [{ key: 'a', name: 'a', status: 'wip' }, { key: 'b', name: 'b', status: 'final' }, { key: 'c', name: 'c', status: null }, { key: 'd', name: 'd' }];
  const keys = (status) => filterCards(cards, { status }).map((c) => c.key);
  assert.deepEqual(keys([]), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keys(['wip']), ['a']);
  assert.deepEqual(keys(['wip', 'final']), ['a', 'b']);
  assert.deepEqual(keys(['none']), ['c', 'd']);
  assert.deepEqual(filterCards(cards.map((c) => ({ ...c, tags: c.key === 'a' ? ['x'] : [] })), { tags: ['x'], status: ['final'] }), [], 'with the tag chips: both must hold');
});

// ---------- the pin ----------
test('startView: the pinned row while it is there, else Recent', () => {
  const lib = { folders: [{ id: 'f1', name: 'Set' }], items: [] };
  assert.equal(startView('', lib), 'recent', 'nothing pinned');
  assert.equal(startView('all', lib), 'all');
  assert.equal(startView('f1', lib), 'f1');
  assert.equal(startView('f9', lib), 'recent', 'its folder was deleted');
  assert.equal(startView('stash', lib, { root: 'D:/lib', stash: true }), 'stash');
  assert.equal(startView('stash', lib, { root: 'D:/lib', stash: false }), 'recent', 'Stash was cleared');
  assert.equal(startView('lib', lib, { root: 'D:/lib' }), 'lib');
  assert.equal(startView('lib', lib, { root: null }), 'recent', 'no library folder');
});

// ---------- selection ----------
test('cardEvent: a click selects, a double-click or Enter opens, anything else does nothing', () => {
  assert.equal(cardEvent({ type: 'click' }), 'select');
  assert.equal(cardEvent({ type: 'dblclick' }), 'open');
  assert.equal(cardEvent({ type: 'keydown', key: 'Enter' }), 'open');
  assert.equal(cardEvent({ type: 'keydown', key: ' ' }), null);
  assert.equal(cardEvent({ type: 'keydown', key: 'ArrowRight' }), null);
});

// ---------- details: the project ----------
test('cleanDetails: trimmed, lists from text or arrays, each name once; nothing = null', () => {
  assert.equal(cleanDetails({ title: '  ', performers: ' \n ' }), null);
  assert.deepEqual(cleanDetails({ title: ' T ', performers: 'Doe, Jane\nRex\nrex\n', tags: ['a', ' a ', 'b'], creator: 'me', studio: 'ignored' }),
    { title: 'T', creator: 'me', performers: ['Doe, Jane', 'Rex'], tags: ['a', 'b'] }, 'performers one per line: a comma stays in the name');
  assert.deepEqual(cleanDetails({ tags: 'a, b' }), { tags: ['a', 'b'] });
});

test('open project: details are one undo step, written into the .pawproj and read back by a reopen', async () => {
  const be = fresh();
  const { app, project } = start(be);
  await project.openProject(PROJ);
  assert.equal(project.setDetails(DET), true);
  assert.equal(project.setDetails({ ...DET }), false, 'the same details: no step');
  assert.deepEqual(app.doc.project.extra.details, DET);
  app.undo();
  assert.equal(app.doc.project.extra.details, undefined, 'Ctrl+Z takes it back');
  app.redo();
  await project.flush();
  assert.deepEqual(JSON.parse(be.files.get(PROJ)).details, DET, 'a top-level block of the file');
  await project.close();
  await project.openProject(PROJ);
  assert.deepEqual(app.doc.project.extra.details, DET);
});

test('closed project: writeDetails sets the block and nothing else; the undo history stays paired; refused while another window holds it', async () => {
  const be = fresh({ version: 3, someBlock: { keep: 1 } });
  const before = JSON.parse(be.files.get(PROJ));
  const sha = (await be.readFile(PROJ)).sha256;
  be.files.set(`${HIST}/undo.json`, `{"v":1,"build":"x","projectSha":${JSON.stringify(sha)},"entries":[]}`);
  const now = await writeDetails(be, PROJ, { ...DET, performers: 'Rex\nAsh' });
  const after = JSON.parse(be.files.get(PROJ));
  assert.deepEqual(after.details, DET);
  const { details: _, ...rest } = after;
  assert.deepEqual(rest, before, 'every other key as it was: version 3 not migrated, an unknown block kept');
  assert.equal(JSON.parse(be.files.get(`${HIST}/undo.json`)).projectSha, now, 'undo.json follows the new file');
  assert.deepEqual(appDocFrom(parseProject(be.files.get(PROJ), { lenient: true })).project.extra.details, DET, 'the project layer reads it');
  await writeDetails(be, PROJ, {});
  assert.equal('details' in JSON.parse(be.files.get(PROJ)), false, 'emptied: the block goes');

  be.files.set(`${historyDir(PROJ)}/lock.json`, JSON.stringify({ id: 'other', app: 'elsewhere', at: Date.now() }));
  await assert.rejects(writeDetails(be, PROJ, DET, { dataDir: 'D:/one' }), /open in another Pawscript window/);
  // paw-j5kv6: this same app left it (a crash or a reload a moment ago); it was refused for 90 s
  be.files.set(`${historyDir(PROJ)}/lock.json`, JSON.stringify({ id: 'killed-run', app: 'D:/one', at: Date.now() - 1000 }));
  await writeDetails(be, PROJ, DET, { dataDir: 'D:/one' });
  assert.deepEqual(JSON.parse(be.files.get(PROJ)).details, DET, 'saved at once');
  be.files.delete(`${historyDir(PROJ)}/lock.json`);
  be.files.set(PROJ, '{"format": "not a project"}');
  await assert.rejects(writeDetails(be, PROJ, DET), /could not be read/);
});

// ---------- details: the exports ----------
test('funscript metadata: the keys the details hold; one they leave empty keeps the file\'s own; no details leaves it all', () => {
  const md = { title: 'theirs', creator: 'them', duration: 10, notes: 'kept' };
  assert.equal(withDetails(md, null), md);
  assert.deepEqual(withDetails(md, DET), { ...DET, duration: 10, notes: 'kept' });
  assert.deepEqual(withDetails(md, { title: 'only' }), { title: 'only', creator: 'them', duration: 10, notes: 'kept' }, 'a foreign script keeps its creator');
});

test('default creator (details.creator): the project\'s own wins, then the file\'s, then the setting', () => {
  const app = (details, def) => ({ doc: { project: { extra: { details } } }, settings: { get: (k) => (k === 'details.creator' ? def : undefined) } });
  assert.deepEqual(detailsOf(app({ title: 'T' }, ' Me ')), { title: 'T', creator: 'Me' });
  assert.deepEqual(detailsOf(app(null, 'Me')), { creator: 'Me' });
  assert.deepEqual(detailsOf(app({ creator: 'Mine' }, 'Me')), { creator: 'Mine' });
  assert.equal(detailsOf(app(null, '')), null);
  assert.equal(detailsOf({ doc: { project: null } }), null, 'no settings: no default');
  assert.equal(defaultCreator(app(null, undefined)), '');
  assert.deepEqual(pawMeta(detailsOf(app(null, 'Me'))), { tool: 'Pawscript', creator: 'Me' });
  const md = { title: 'theirs', creator: 'them' };
  assert.deepEqual(withDetails(md, null, 'Me'), md, 'a script with its own creator keeps it');
  assert.deepEqual(withDetails({ title: 'x' }, null, 'Me'), { title: 'x', creator: 'Me' });
  assert.deepEqual(withDetails(md, { creator: 'Mine' }, 'Me'), { title: 'theirs', creator: 'Mine' });
  assert.equal(withDetails(md, null, ''), md);
});

test('publish: the funscript beside the video carries the details; changed details are a new version', async () => {
  const be = fresh();
  const { app, project } = start(be);
  await project.openProject(PROJ);
  project.setDetails(DET);
  assert.equal(await project.publish(), true);
  const md = JSON.parse(be.files.get(FUN)).metadata;
  for (const k of ['title', 'description', 'performers', 'tags', 'creator']) assert.deepEqual(md[k], DET[k], k);
  assert.equal(md.pawscript.publish.version, 1);
  project.setDetails({ ...DET, title: 'Renamed' });
  assert.equal(await project.publish(), true);
  assert.equal(JSON.parse(be.files.get(FUN)).metadata.title, 'Renamed');
  assert.equal(JSON.parse(be.files.get(FUN)).metadata.pawscript.publish.version, 2);
  assert.equal(publishKey({ stroke: app.doc.axes.stroke }, []), publishKey({ stroke: app.doc.axes.stroke }, [], null), 'no details: the key as before');
});

test('paw meta: title and creator within 128 characters; a bean keeps creator and tool, never a title', () => {
  const long = 'x'.repeat(300);
  assert.deepEqual(pawMeta(null), { tool: 'Pawscript' });
  const m = pawMeta({ ...DET, title: long, creator: long });
  assert.deepEqual(Object.keys(m).sort(), ['creator', 'title', 'tool']);
  assert.equal(m.title.length, 128);
  assert.equal(m.creator.length, 128);
  const doc = { format: 'paw', version: VERSION, meta: pawMeta(DET), channels: { stroke: [[0, 0], [1000, 1000]] } };
  const bean = parseBean(beanText(doc, { durationMs: 8000, fps: [30, 1] }));
  assert.deepEqual(bean.documents[0].paw.meta, { tool: 'Pawscript', creator: 'scripter' });
  assert.equal(doc.meta.title, 'Gen clip', 'the paw document itself keeps its title');
});

// ---------- details: Stash ----------
const SCENE7 = { id: '7', title: 'Scene', details: 'From Stash', date: '2026-01-02', rating100: 80, studio: { id: '3', name: 'Studio A' }, performers: [{ id: '1', name: 'Rex' }], tags: [{ id: '2', name: 'knot' }] };
function fakeStash({ tags = [], performers = [], studios = [], fail = null } = {}) {
  const calls = [], have = { tags, performers, studios };
  let n = 100;
  const be = {
    async stashGraphql(url, query, variables) {
      calls.push({ query, variables });
      const m = /(find(?:Tags|Performers|Studios))\(filter/.exec(query);
      if (m) {   // Stash's q matches a name or an alias
        const key = m[1].slice(4).toLowerCase(), q = variables.filter.q.toLowerCase();
        return { [m[1]]: { [key]: have[key].filter((x) => [x.name, ...(x.aliases || x.alias_list || [])].some((v) => v.toLowerCase().includes(q))) } };
      }
      const c = /(tag|performer|studio)Create/.exec(query);
      if (c) { if (fail === variables.input.name) throw new Error('create refused'); const id = String(n++); have[c[1] + 's'].push({ id, name: variables.input.name }); return { [c[0]]: { id } }; }
      if (query.includes('sceneUpdate')) return { sceneUpdate: { id: variables.input.id } };
      if (query.includes('findScene(')) return { findScene: SCENE7 };
      throw new Error('unexpected query: ' + query);
    },
  };
  return { client: stashClient(be, 'http://stash:9999'), calls };
}
const kinds = (calls) => calls.map((c) => /(find\w+|\w+Create|sceneUpdate)\(/.exec(c.query)[1]);

test('Stash: scene() reads names with their ids; saveScene sends only what changed, reusing the scene\'s ids, an alias before a create', async () => {
  const { client, calls } = fakeStash({ tags: [{ id: '2', name: 'knot' }, { id: '9', name: 'knotted' }], performers: [{ id: '1', name: 'Rex' }, { id: '5', name: 'Jane Doe', alias_list: ['Ash'] }] });
  const scene = await client.scene('7');
  assert.deepEqual(scene, { id: '7', title: 'Scene', details: 'From Stash', date: '2026-01-02', rating100: 80, studio: 'Studio A', performers: ['Rex'], tags: ['knot'],
    refs: { studio: [{ id: '3', name: 'Studio A' }], performer: [{ id: '1', name: 'Rex' }], tag: [{ id: '2', name: 'knot' }] } });
  assert.deepEqual(calls[0].variables, { id: '7' });
  calls.length = 0;
  const input = await client.saveScene(scene, { title: 'Gen clip', details: 'From Stash', performers: ['rex', 'Ash'], tags: ['Knot', 'feral'], studio: 'New Studio', date: '2026-01-02', rating100: 80 });
  assert.deepEqual(input, { id: '7', title: 'Gen clip', studio_id: '100', performer_ids: ['1', '5'], tag_ids: ['2', '101'] },
    'details, date and rating as the scene has them: left out; Rex and knot keep their ids; Ash is Jane Doe\'s alias');
  assert.deepEqual(kinds(calls), ['findStudios', 'studioCreate', 'findPerformers', 'findTags', 'tagCreate', 'sceneUpdate'], 'only the new names are looked up');
  assert.deepEqual(calls.at(-1).variables.input, input);
  calls.length = 0;
  const cleared = await client.saveScene(scene, { title: '', details: '', studio: '', performers: [], tags: [], date: '', rating100: null });
  assert.deepEqual(cleared, { id: '7', title: null, details: null, date: null, rating100: null, studio_id: null, performer_ids: [], tag_ids: [] }, 'fields emptied on purpose clear the scene\'s');
  assert.equal(calls.length, 1, 'nothing to look up: the update alone');
  calls.length = 0;
  assert.deepEqual(await client.saveScene(scene, { title: 'Only this' }), { id: '7', title: 'Only this' }, 'a field not given is not touched');
});

test('Stash: only the fields edited in the form go, so Stash keeps its own; each field the project\'s, else the scene\'s; a failed create leaves the scene as it was', async () => {
  const { client, calls } = fakeStash({ fail: 'new tag' });
  const scene = await client.scene('7');
  // the project has a title and creator only: the scene fills the rest
  const f = formOf({ title: 'Mine', creator: 'me' }, scene);
  assert.deepEqual(f, { title: 'Mine', description: 'From Stash', performers: 'Rex', tags: 'knot', creator: 'me', studio: 'Studio A', date: '2026-01-02', rating: '80' });
  calls.length = 0;
  assert.equal(await client.saveScene(scene, sceneEdits(f, scene, f)), null, 'nothing edited: no update, though the project\'s title differs from the scene\'s');
  assert.equal(calls.length, 0);
  // his project copied the scene's tags; Stash's tagger has added one since; he fixes a typo in the title: the title alone goes
  const tagged = { ...scene, tags: ['knot', 'feral'], refs: { ...scene.refs, tag: [...scene.refs.tag, { id: '9', name: 'feral' }] } };
  const loaded = formOf({ title: 'Tpyo', tags: ['knot'] }, tagged);
  assert.equal(loaded.tags, 'knot');
  assert.deepEqual(await client.saveScene(tagged, sceneEdits({ ...loaded, title: 'Typo' }, tagged, loaded)), { id: '7', title: 'Typo' }, 'Stash keeps the tag its tagger added');
  assert.deepEqual(kinds(calls), ['sceneUpdate']);
  // a field he does edit goes, against the scene: the tags as typed
  calls.length = 0;
  assert.deepEqual(await client.saveScene(tagged, sceneEdits({ ...loaded, tags: 'knot, feral, solo' }, tagged, loaded)).then((x) => x.tag_ids), ['2', '9', '100'], 'knot and feral keep their ids, solo is created');
  assert.equal(sceneEdits({ ...formOf(null, scene), rating: 'x' }, scene, formOf(null, scene)).rating100, 80, 'a rating that isn\'t a number keeps the scene\'s');
  calls.length = 0;
  await assert.rejects(client.saveScene(scene, sceneEdits({ ...formOf(null, scene), tags: 'knot, new tag' }, scene, formOf(null, scene))), /create refused/);
  assert.equal(calls.some((c) => c.query.includes('sceneUpdate')), false, 'no update after a failed create');
});
