// paw-sazt9: one change to many projects (src/app/library-bulk.js, details.js commitFile): what they share, the edit, a status committed into
// closed projects, and all of it taken back byte for byte.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { shared, common, editDetails, eachCard, changeDetails, changeStatus, editable } from '../src/app/library-bulk.js';
import { commitFile } from '../src/app/details.js';
import { statusOf, noteOf, historyDir, contentKey } from '../src/app/project-history.js';

let server, M;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
});
after(() => server?.close());

const text = (details) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'x.mp4', name: 'x.mp4', durationMs: 5000 }, axes: { stroke: [[0, 0], [900, 90]] }, ...(details ? { details } : {}) }, null, 1);
const card = (n, details = {}) => ({ key: n, path: `/v/${n}.pawproj`, kind: 'project', summary: { details } });
const app = (be) => ({ backend: be, settings: { get: () => 5 }, tabs: null });

test('what the selection shares, and what differs', () => {
  const cards = [card('a', { tags: ['Night', 'loop'], creator: 'Odd' }), card('b', { tags: ['night'], creator: 'Odd' }), card('c', { tags: ['night', 'short'] })];
  const tags = shared(cards, (c) => c.summary.details.tags);
  assert.deepEqual(tags, [{ name: 'Night', n: 3 }, { name: 'loop', n: 1 }, { name: 'short', n: 1 }]);
  assert.equal(common(cards, (c) => c.summary.details.creator), null);
  assert.equal(common(cards.slice(0, 2), (c) => c.summary.details.creator), 'Odd');
  assert.deepEqual([editable(cards[0]), editable({ ...cards[0], o: { missing: true } }), editable({ ...cards[0], plain: true })], [true, false, false]);
});

test('an edit adds once, drops whatever the case, and leaves the rest', () => {
  const d = { title: 'T', description: 'D', tags: ['Night', 'loop'], performers: ['Doe, Jane'] };
  assert.deepEqual(editDetails(d, { add: { tags: ['night', ' new  tag '], performers: ['Ash'] }, drop: { tags: ['LOOP'] } }), { title: 'T', description: 'D', tags: ['Night', 'new tag'], performers: ['Doe, Jane', 'Ash'] });
  assert.deepEqual(editDetails(null, { set: { creator: 'Odd' } }), { creator: 'Odd' });
});

test('a tag on three closed projects, one of them gone: the two have it, the third is named, and Undo gives the files back', async () => {
  const be = M.mockBackend(), a = app(be), cards = ['a', 'b', 'c'].map((n) => card(n));
  be.files.set('/v/a.pawproj', text({ title: 'A' })); be.files.set('/v/b.pawproj', text());
  const was = [be.files.get('/v/a.pawproj'), be.files.get('/v/b.pawproj')].map((t) => JSON.parse(t)), said = [];
  const r = await eachCard(cards, (c) => changeDetails(a, c.path, (d) => editDetails(d, { add: { tags: ['night'] } }), (p, d) => said.push([p, d?.tags])));
  assert.deepEqual(r.done.map((x) => x.card.key).sort(), ['a', 'b']);
  assert.deepEqual(r.failed.map((x) => x.card.key), ['c']);
  assert.deepEqual(JSON.parse(be.files.get('/v/a.pawproj')).details, { title: 'A', tags: ['night'] });
  assert.equal(said.length, 2);
  for (const x of r.done) await x.back();
  assert.deepEqual([be.files.get('/v/a.pawproj'), be.files.get('/v/b.pawproj')].map((t) => JSON.parse(t)), was);
  assert.equal(await changeDetails(a, '/v/a.pawproj', (d) => d), null, 'nothing to change: nothing written');
});

test('a status committed into a closed project: an entry with the project as it is, taken back whole', async () => {
  const be = M.mockBackend(), a = app(be), P = '/v/a.pawproj', I = historyDir(P) + '/index.json', list = () => JSON.parse(be.files.get(I)).checkpoints;
  be.files.set(P, text());
  const undo = await changeStatus(a, P, { status: 'draft', note: ' first pass ' });
  assert.deepEqual([statusOf(list()), noteOf(list()), list().length, list()[0].auto], ['draft', 'first pass', 1, false]);
  assert.equal(be.files.get(`${historyDir(P)}/${list()[0].id}.pawproj`), text());
  assert.equal(await changeStatus(a, P, { status: 'draft' }), null, 'the same status, nothing changed: no second commit');
  await changeStatus(a, P, { status: 'final' });
  assert.deepEqual([statusOf(list()), list().length], ['final', 2]);
  await assert.rejects(undo(), /committed again since/);
  // the automatic entry of the same document becomes the commit, as in an open project; its runs stay named
  be.files.set(I, JSON.stringify({ v: 1, checkpoints: [{ id: '5', at: 5, label: 'On close', auto: true, kind: 'auto', key: contentKey(text()), runRefs: { r: 'h' } }] }));
  const was = be.files.get(I), r = await commitFile(be, P, { status: 'wip' });
  assert.deepEqual([list().length, list()[0].kind, list()[0].status, list()[0].runRefs], [1, 'commit', 'wip', { r: 'h' }]);
  await r.undo();
  assert.equal(be.files.get(I), was);
});

test('never over a history that could not be read, nor a project another window holds', async () => {
  const be = M.mockBackend(), P = '/v/a.pawproj', I = historyDir(P) + '/index.json';
  be.files.set(P, text()); be.files.set(I, '{"v":1,"checkp');
  await assert.rejects(commitFile(be, P, { status: 'wip' }), /could not be read/);
  assert.equal(be.files.get(I), '{"v":1,"checkp');
  const read = be.readText, had = be.exists;
  be.files.set(I, '{"v":1,"checkpoints":[{"id":"1","at":1,"key":"k","kind":"commit","auto":false}]}');
  be.exists = async (p) => (p === I ? false : had.call(be, p)); be.readText = async (p) => { if (p === I) throw Object.assign(new Error('the network path was not found'), { code: 'io' }); return read.call(be, p); };
  await assert.rejects(commitFile(be, P, { status: 'wip' }), /network path/);
  Object.assign(be, { readText: read, exists: had });
  assert.equal(JSON.parse(be.files.get(I)).checkpoints.length, 1, 'a share that stumbles: the history stays');
  be.files.delete(I);
  be.files.set(historyDir(P) + '/lock.json', JSON.stringify({ id: 'other', app: 'elsewhere', at: Date.now() }));
  await assert.rejects(commitFile(be, P, { status: 'wip' }), /open in another Pawscript window/);
});

test('tags typed with commas are several tags, as in the panel for one card; a performer with a comma stays whole', () => {
  assert.deepEqual(editDetails({ tags: ['night'] }, { add: { tags: ['solo, outdoor , Night'] } }).tags, ['night', 'solo', 'outdoor']);
  assert.deepEqual(editDetails(null, { add: { performers: ['Doe, Jane'] } }).performers, ['Doe, Jane']);
});
