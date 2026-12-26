// The Projects page's panel saves the details that were on it when Save was pressed: another card picked, or more typed, while the
// files are written (a slow share) changes neither what is saved nor what still counts as unsaved. LibraryPanel.svelte's save(), run as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanDetails, sceneEdits, formOf } from '../src/app/details.js';

const src = readFileSync(new URL('../src/app/LibraryPanel.svelte', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const edited = /  const edited = .*\n/.exec(src)[0], save = /  async function save\(\) \{[\s\S]*?\n  \}\n/.exec(src)[0];
const scene = (id) => ({ id, title: 'Scene ' + id });
function panel(typed, during) {
  const sent = [], wrote = [], form = formOf(null, scene('A'));
  const p = new Function('cleanDetails', 'sceneEdits', 'client', 'writeDetails', 'form', 'typed', `
    let info = { key: 'a', project: 'a.pawproj', scene: { id: 'A', title: 'Scene A' }, details: null }, base = JSON.stringify(form), f = { ...form, ...typed }, saving = false;
    const app = { toast() {}, settings: { get() {} } }, be = {}, yes = (x) => Promise.resolve(x).catch(() => null), ownerOf = () => null, fileName = (x) => x, onsaved = null;
    ${edited}${save}
    return { save, set(x) { ({ info = info, base = base, f = f } = { info, base, f, ...x }); }, get f() { return f; }, get base() { return JSON.parse(base); } };`)(
    cleanDetails, sceneEdits, { saveScene: async (s, e) => { sent.push([s.id, e]); return true; }, scene: async (id) => scene(id) },
    async (_, path, det) => { during(p); wrote.push([path, det]); }, form, typed);
  return { p, sent, wrote };
}

test('another card with unsaved details is picked while the first one saves', async () => {
  const b = formOf(null, scene('B')), mine = { ...b, title: 'B, not saved' };
  const { p, sent, wrote } = panel({ title: 'A, typed' }, (p) => p.set({ info: { key: 'b', project: null, scene: scene('B') }, base: JSON.stringify(b), f: mine }));
  await p.save();
  assert.equal(wrote[0][1].title, 'A, typed');
  assert.deepEqual(sent, [['A', { title: 'A, typed' }]], "the first card's scene gets the first card's title");
  assert.equal(p.base.title, 'Scene B', "the second card's details still count as unsaved");
});

test('more typed while it saves still counts as unsaved', async () => {
  const { p, sent } = panel({ title: 'one' }, (p) => p.set({ f: { ...p.f, description: 'two' } }));
  await p.save();
  assert.deepEqual(sent, [['A', { title: 'one' }]]);
  assert.equal(p.base.title, 'one');
  assert.equal(p.base.description, '');
});
