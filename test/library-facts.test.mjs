// paw-sazt9: the reader behind the Projects page's cards (src/app/library-facts.js): the cards in view first and told as they come in,
// nothing read twice while its size and date are the same, and the last visit's facts shown before any project is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryFacts, FACTS_FILE } from '../src/app/library-facts.js';
import { itemCard } from '../src/app/library.js';

/** Files in memory: every call answered on a later turn and written to log. */
function disk(files) {
  const log = [], at = new Map(), f = new Map(Object.entries(files));
  const call = (name, fn) => async (p, ...a) => { log.push(name + ' ' + p); await new Promise((r) => setImmediate(r)); return fn(p, ...a); };
  return { log, files: f, touch: (p, text) => { f.set(p, text); at.set(p, (at.get(p) || 1) + 1); },
    stat: call('stat', (p) => ({ exists: f.has(p), size: f.get(p)?.length ?? 0, mtime_ms: at.get(p) || 1 })),
    exists: call('exists', (p) => f.has(p)),
    readText: call('readText', (p) => { if (!f.has(p)) throw new Error('not found'); return f.get(p); }),
    writeText: call('writeText', (p, t) => { f.set(p, t); }),
    fileOshash: call('fileOshash', () => 'abc'),
    listDir: call('listDir', (d) => [...f.keys()].filter((p) => p.startsWith(d + '/') && !p.slice(d.length + 1).includes('/')).map((path) => ({ path, name: path.slice(d.length + 1), is_dir: false, size: f.get(path).length, mtime_ms: at.get(path) || 1 }))) };
}
const DIRS = async () => ({ library: '/lib', data_dir: '/data', cache_dir: '/cache' });
const project = (title, status) => ({ text: JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'x.mp4', name: 'x.mp4', durationMs: 5000 }, axes: { stroke: [[0, 0], [900, 90]] }, details: { title } }), status });
function shelf(n) {
  const files = {}, cards = [];
  for (let i = 0; i < n; i++) {
    const p = `/shelf/${i}.pawproj`;
    files[p] = project('Title ' + i).text;
    files[`/shelf/${i}.mp4`] = 'video';
    files[`/shelf/${i}.pawhistory/index.json`] = JSON.stringify({ checkpoints: [{ at: 1, status: i % 2 ? 'wip' : 'final' }] });
    cards.push(itemCard({ path: p, kind: 'project', video: `/shelf/${i}.mp4` }));
  }
  return { files, cards };
}
const idle = async (facts) => { for (let i = 0; i < 4000; i++) { await new Promise((r) => setTimeout(r, 2)); if (!facts.busy) return; } throw new Error('never done'); };

test('the cards in view are read first, and each is told when it is read', async () => {
  const { files, cards } = shelf(200), be = disk(files), first = [];
  const facts = libraryFacts({ be, paths: DIRS, onchange: () => { for (const c of cards) if (facts.get(c.key) && !first.includes(c.key)) first.push(c.key); } });
  const view = cards.slice(150, 158).map((c) => c.key);
  facts.show(cards); facts.see(view);
  await idle(facts);
  assert.deepEqual([...first.slice(0, 8)].sort(), [...view].sort());
  assert.equal(first.length, 200);
  assert.equal(facts.get(cards[3].key).details.title, 'Title 3');
  assert.equal(facts.get(cards[3].key).status, 'wip');
  assert.equal(facts.get(cards[4].key).status, 'final');
});

test('a second look reads no project again but the one that changed; a file that went is missing', async () => {
  const { files, cards } = shelf(20), be = disk(files), facts = libraryFacts({ be, paths: DIRS });
  facts.show(cards); await idle(facts);
  be.touch('/shelf/3.pawproj', project('Renamed').text); be.files.delete('/shelf/5.pawproj');
  be.log.length = 0;
  facts.look(); await idle(facts);
  assert.deepEqual(be.log.filter((l) => /readText .*\.pawproj$/.test(l)), ['readText /shelf/3.pawproj']);
  assert.equal(facts.get(cards[3].key).details.title, 'Renamed');
  assert.equal(facts.get(cards[5].key).missing, true);
});

test('the next start shows the kept facts before a project is read, and reads none of them again', async () => {
  const { files, cards } = shelf(20), be = disk(files), one = libraryFacts({ be, paths: DIRS });
  one.show(cards); await idle(one); await one.stop();
  assert.ok(be.files.has('/cache/' + FACTS_FILE));
  be.log.length = 0;
  let known = null;
  const two = libraryFacts({ be, paths: DIRS, onchange: () => { known ??= [two.get(cards[7].key)?.details.title, be.log.filter((l) => l.endsWith('.pawproj')).length]; } });
  two.show(cards); await idle(two);
  assert.deepEqual(known, ['Title 7', 0]);
  assert.deepEqual(be.log.filter((l) => /readText .*\.pawproj$/.test(l)), []);
  // a file that is not ours to trust: dropped, the page still reads
  be.files.set('/cache/' + FACTS_FILE, '{"v":1,"cards":');
  const three = libraryFacts({ be, paths: DIRS });
  three.show(cards); await idle(three);
  assert.equal(three.get(cards[7].key).details.title, 'Title 7');
});

test("a linked folder: only the scripts its walk listed are read, once, and the badges come after the rest", async () => {
  const be = disk({ '/v/a.mp4': 'video', '/v/b.mp4': 'video', '/v/b.funscript': '{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}', '/v/b.roll.funscript': '{}' });
  const entries = await be.listDir('/v'), cards = ['a', 'b'].map((n) => ({ ...itemCard({ path: `/v/${n}.mp4`, kind: 'video', video: `/v/${n}.mp4` }), plain: true }));
  const facts = libraryFacts({ be, paths: DIRS });
  be.log.length = 0;
  facts.show(cards, entries); await idle(facts);
  assert.deepEqual(be.log.filter((l) => / \/v\//.test(l)), ['readText /v/b.funscript'], 'no library: nothing is hashed');
  assert.equal(facts.get(cards[1].key).script.file, 'b.funscript');
  assert.deepEqual([facts.get(cards[0].key).badges, facts.get(cards[1].key).badges.map((b) => b.text)], [[], ['has a script']]);
  be.log.length = 0;
  facts.look(); await idle(facts);
  assert.deepEqual(be.log.filter((l) => / \/v\//.test(l)), []);
});

test('the same cards shown again: nothing to read, and it says so', async () => {
  const { files, cards } = shelf(3), be = disk(files);
  let settled = 0;
  const facts = libraryFacts({ be, paths: DIRS, onchange: (s) => { if (s) settled++; } });
  facts.show(cards); await idle(facts);
  be.log.length = 0; settled = 0;
  facts.show([...cards]); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([settled, be.log], [1, []]);
});

test('how far along a project is: read for the cards in view alone', async () => {
  const { files, cards } = shelf(30), be = disk(files), facts = libraryFacts({ be, paths: DIRS });
  facts.show(cards); facts.see([cards[0].key, cards[1].key]);
  await idle(facts); await new Promise((r) => setTimeout(r, 120));
  assert.equal(facts.get(cards[1].key).summary.points, 2);
  assert.equal(facts.get(cards[9].key).summary, undefined);
});

test('a video that was never opened: the ones in view get a still and their length, one at a time, each tried once', async () => {
  const names = ['a', 'b', 'bad', 'far'], be = disk(Object.fromEntries(names.map((n) => [`/v/${n}.mp4`, 'video'])));
  let now = 0, most = 0;
  const made = [];
  Object.assign(be, { makeDir: async () => {}, mediaProbe: async (p) => { if (p.includes('bad')) throw new Error('not a video'); return { duration_ms: 60000 }; },
    saveFrame: async (video, ms, dest, o) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 3)); now--; made.push([video, ms, o.maxWidth]); if (video.includes('bad')) throw new Error('no frame'); be.files.set(dest, 'jpg'); } });
  const entries = await be.listDir('/v'), cards = names.map((n) => ({ ...itemCard({ path: `/v/${n}.mp4`, kind: 'video', video: `/v/${n}.mp4` }), plain: true }));
  const facts = libraryFacts({ be, paths: DIRS });
  facts.show(cards, entries); facts.see(cards.slice(0, 3).map((c) => c.key));
  await idle(facts); await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual([most, made.map((m) => m[0])], [1, ['/v/a.mp4', '/v/b.mp4', '/v/bad.mp4']]);
  assert.deepEqual(made[0], ['/v/a.mp4', 6000, 480]);
  assert.equal(facts.get(cards[0].key).durationMs, 60000);
  assert.match(facts.get(cards[0].key).thumb, /^\/data\/thumbs\/[0-9a-f]{16}-6000\.jpg$/);
  assert.equal(facts.get(cards[2].key).thumb, null);
  // a project that says 5 s with a video of a minute: the frame is where the video is
  be.files.set('/v/p.pawproj', project('P').text); be.files.set('/v/p.mp4', 'video');
  const p = itemCard({ path: '/v/p.pawproj', kind: 'project', video: '/v/p.mp4' });
  facts.show([...cards, p], await be.listDir('/v')); facts.see([p.key]);
  await idle(facts); await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual([made.at(-1).slice(0, 2), facts.get(p.key).durationMs], [['/v/p.mp4', 6000], 5000]);
  facts.see(cards.slice(0, 3).map((c) => c.key));
  made.length = 0;
  facts.look(); await idle(facts); await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(made, [], 'found on the disk, or tried before');
  assert.equal(facts.get(cards[1].key).durationMs, 60000);
});
