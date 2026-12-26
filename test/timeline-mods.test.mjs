// Modifiers (paw-ef73.20; paw-bmlb6.3: every one a mark on the Actions row): ONE object per effect in doc.fx
// (src/features/timeline/mods.js, lib/fx.js), owned by its mark (owned-fx.js); the climax labels and the endings read them on the
// timeline (read.js); one menu list of kinds everywhere (families.js MOD_GROUPS, add-menu.js modifierItems); the app
// commands (commands-mods / commands-fx) through vite's SSR transform.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { modsOf, spansOf, modAt, makeMod, MODS, DEFAULT_MS, modLabel } from '../src/features/timeline/mods.js';
import { sceneTags } from '../src/features/timeline/acts.js';
import { tagSpansOf, endingAuto } from '../src/features/timeline/read.js';
import { FX_KINDS, EVENT_KINDS, orderOf } from '../src/lib/fx.js';
import { railMenu } from '../src/features/timeline/marks-menu.js';
import { innerOf, dragFx, markerOwners, handlePatch } from '../src/features/timeline/fx-edit.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { fxParams } from '../src/lib/fx.js';
import { handEdits } from '../src/features/timeline/owned-fx.js';
import { NAMED, MOD_GROUPS, MOD_TAGS, kindOfTag, isModKind } from '../src/features/timeline/families.js';
import { docT, fromScenes } from './timeline-fixtures.mjs';

const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });
const A = ['anal', 'penetration'];
// two scenes: scene 1 = shots 0-2 (0-30 s), scene 2 = shots 3-4 (30-50 s)
const L = () => [S(0, 10000, { tags: A }), S(10000, 20000, { join: true, tags: A }), S(20000, 30000, { join: true, tags: A }), S(30000, 40000, { tags: ['oral'] }), S(40000, 50000, { join: true, tags: ['oral'] })];
const M = (id, kind, t0, t1, o = {}) => ({ id, kind, t0, t1, params: {}, ...o });

test('kinds: the seven event kinds (Task 6.1: no idle effect, an Idle action holds; paw-dq7nt: Winking; paw-r0vv9: Bumping); one name each', () => {
  assert.deepEqual(MODS, ['orgasm', 'knotting', 'insertion', 'pullout', 'bumping', 'throbbing', 'winking']);
  assert.deepEqual(EVENT_KINDS, MODS);
  assert.deepEqual(MODS.map(modLabel), ['Orgasm', 'Knotting', 'Push in', 'Pull out', 'Bumping', 'Throbbing', 'Winking']);
  for (const k of Object.keys(FX_KINDS)) assert.ok(FX_KINDS[k].tip?.length > 10, `${k} has a tip`);
});

test('makeMod: a long knotting is cycles (auto); a range started at a time is DEFAULT_MS long', () => {
  assert.deepEqual([makeMod('x', 'knotting', 0, 9000).params, DEFAULT_MS], [{}, 4000]);
});

test('free on the timeline: a modifier crosses shots and scenes; spansOf merges, modAt finds the latest under t', () => {
  const fx = [M('a', 'orgasm', 25000, 35000), M('b', 'orgasm', 34000, 36000), M('s', 'spurt', 26000, 26000), M('k', 'knotting', 1000, 2000)];
  assert.deepEqual(spansOf(fx, 'orgasm'), [[25000, 36000]]);
  assert.equal(modAt(fx, 34500, 'orgasm').id, 'b');
  assert.equal(modAt(fx, 26000).id, 'a', 'a spurt is a point, never "under" t');
  assert.deepEqual(modsOf(fx, null, true).map((e) => e.id), ['a', 'b', 'k']);
});

test('an orgasm effect sends Track no climax label (it only drew a band); a shot never carries it; an old idle effect is no kind', () => {
  const sc = L(), fx = [M('o', 'orgasm', 21000, 29000)];
  const lab = (f) => tagSpansOf(fromScenes(sc, f)).filter((x) => x.state === 'climax').map((x) => [x.start_ms, x.end_ms]);
  assert.deepEqual(lab(fx), []);
  assert.deepEqual(lab([M('i', 'idle', 30000, 40000)]), [], 'Task 6.1: nobody reads an old idle effect (the loader made it an Idle action)');
  assert.ok(!sceneTags(sc[2]).includes('orgasm'));
});

test('paw-8b4h / paw-ix6c: a cum tag Describe saw is no span and no tag', () => {
  const det = [S(0, 10000, { tags: A, describe: { tags: [{ tag: 'cumshot', score: 0.9 }] } }), S(10000, 20000, { tags: A })];
  assert.deepEqual(tagSpansOf(fromScenes(det)), [], 'no climax label from a detection');
  assert.ok(!sceneTags(det[0]).includes('orgasm'));
});

test('paw-8b4h the endings read the effects: an act-less shot with an Orgasm effect is busy (not "after"); the shot keeps no tag', () => {
  const quiet = { summary: { acts: [], positions: [], views: [], count: 'duo', species: ['wolf'] } };
  const l = [S(0, 10000, { tags: A }), S(10000, 20000, { describe: quiet })];
  assert.deepEqual(endingAuto(fromScenes(l)), [null, 'after']);
  const t = fromScenes(l, [M('o', 'orgasm', 12000, 18000)]);
  assert.deepEqual(endingAuto(t), [null, null]);
  assert.ok(!(t.shots[1].tags || []).length, 'the stored shot keeps no effect');
});

test('inner events: an orgasm\'s spurts move with it; other kinds have none', () => {
  const fx = [M('o', 'orgasm', 1000, 3000), M('s1', 'spurt', 1500, 1500), M('s2', 'spurt', 5000, 5000), M('k', 'knotting', 1000, 3000)];
  assert.deepEqual(innerOf(fx, fx[0]).map((e) => e.id), ['s1']);
  assert.deepEqual(innerOf(fx, fx[3]), []);
  const m = dragFx(fx, 'o', 'body', { dt: 1000 });
  assert.deepEqual(m.filter((e) => e.kind !== 'knotting').map((e) => [e.id, e.t0]), [['o', 2000], ['s1', 2500], ['s2', 5000]]);
  assert.equal(dragFx(fx, 'o', 't1', { t: 4000 }).find((e) => e.id === 's1').t0, 1500, 'a resize leaves the spurts');
});

// paw-bmlb6.3: one table (families.js MOD_TABLE); what a kind added to FX_KINDS gets with no row of its own is More
test('the modifiers: every kind a person places once, named by its effect; no Nudge, Patch, Join, retired kind or point; a row with no kind is skipped', () => {
  assert.equal(new Set(MOD_TAGS).size, MOD_TAGS.length, 'each once');
  const labels = MOD_TAGS.map((tag) => NAMED[tag].label);
  assert.equal(new Set(labels).size, labels.length, 'each name once');
  const placed = Object.keys(FX_KINDS).filter((k) => !FX_KINDS[k].point && !FX_KINDS[k].system && !FX_KINDS[k].retired && k !== 'nudge');
  assert.deepEqual(MOD_TAGS.filter((x) => x !== 'finish').map(kindOfTag).sort(), placed.sort(), 'Finish alone has no effect');
  for (const k of placed) assert.ok(isModKind(k) && NAMED[MOD_TAGS.find((x) => kindOfTag(x) === k)].label === FX_KINDS[k].label, k);
  for (const k of ['nudge', 'patch', 'join', 'spurt']) assert.ok(!isModKind(k), k);
  for (const k of ['extremes', 'midpoints', 'turnsOnly']) assert.ok(isModKind(k) && !MOD_TAGS.includes(k), `${k}: an old one has its mark, none is offered`);
  assert.ok(MOD_GROUPS.every(([, l]) => l.length && l.every((tag) => NAMED[tag])));
});

// paw-bdcy2 C10: the Add menu
test('the Modifier list: the groups by what they do, the last used on top too, every group whole; a tip on every row', async () => {
  const { addEntries, RECENT } = await import('../src/features/timeline/add-menu.js');
  const list = (recent) => addEntries({ names: {}, recent }).find((i) => i.label === 'Modifier').items;
  const mod = list(), rows = (l) => l.filter((i) => !i.section);
  assert.deepEqual(mod.filter((i) => i.section).map((i) => i.section), MOD_GROUPS.map(([g]) => g));
  assert.deepEqual(rows(mod).map((i) => i.pick.tag), MOD_TAGS);
  for (const i of rows(mod)) assert.ok(i.tip?.length > 10 && i.tip.length <= 60 && !i.tip.startsWith(i.label), `${i.label}: ${i.tip}`);
  assert.ok(!mod.some((i) => ['Getting hard', 'Tied'].includes(i.label)));
  assert.equal(mod.find((i) => i.label === 'Knotting').tip, FX_KINDS.knotting.tip, 'a tip is its effect\'s: one copy');
  const last = list(['smooth', 'gone', 'knotting', 'smooth', 'flick', 'slap']);
  assert.deepEqual([last[0].section, ...last.slice(1, 1 + RECENT).map((i) => i.pick.tag)], ['Last used', 'smooth', 'knotting', 'flick']);
  assert.deepEqual(rows(last).slice(RECENT).map((i) => i.pick.tag), MOD_TAGS, 'the groups stay as they are');
  assert.ok(rows(last).slice(0, RECENT).every((i) => i.search === false) && rows(last).slice(RECENT).every((i) => i.search !== false), 'the search shows each once');
});

test('the Add menu search shows each act once: the Secondary copies do not take part; New action… once a tree, not searched', async () => {
  const { addEntries } = await import('../src/features/timeline/add-menu.js');
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const M = addEntries({ names: {} }).map((i) => (i.items ? { ...i, items: i.items.map(function live(it) { return it.items ? { ...it, items: it.items.map(live) } : it.pick ? { ...it, run: () => {} } : it; }) } : i));
  const leaves = (t) => { const out = []; const walk = (l) => l.forEach((i) => (i.items ? walk(i.items) : i.pick && out.push(i))); walk(t.items); return out; };
  const sec = leaves(M.find((i) => i.label === 'Secondary action')), base = leaves(M.find((i) => i.label === 'Action'));
  assert.ok(sec.length > 50 && sec.every((i) => i.search === false), 'every Secondary leaf is left out of the search');
  assert.ok(base.filter((i) => i.pick.type === 'base').every((i) => i.search !== false));
  assert.deepEqual([sec, base].map((l) => l.filter((i) => i.label === 'New action…').length), [1, 1]);
  assert.ok(base.find((i) => i.label === 'New action…').search === false);
  // what the kit's searchItems shows once it skips `search: false` leaves (ui/kit/menus.js, batch D): one Rimming
  const hits = searchItems(M, 'rimming').filter((i) => i.search !== false && i.detail !== 'Modifier');   // (Wriggle has the word too)
  assert.deepEqual(hits.map((i) => [i.detail, i.label]), [['Action › Oral', 'Rimming'], ['Action › Oral', 'Tongue fucking (anus)']], 'one row per act (tongue fucking has the tagger label deep rimming)');
});

test('the Secondary tree lists only what plays as a secondary: no Look down, Line up or Idle, so no Moving family', async () => {
  const { addEntries } = await import('../src/features/timeline/add-menu.js');
  const [A, B] = addEntries({ names: {} });
  const fam = (t, f) => t.items.find((i) => i.label === f);
  assert.deepEqual(fam(A, 'Moving').items.map((i) => i.label), ['Look down', 'Line up', 'Idle']);
  assert.equal(fam(B, 'Moving'), undefined);
  assert.equal(fam(B, 'Knot'), undefined, 'an empty family is left out');
  const custom = [{ id: 'custom:spooning', label: 'Spooning', family: 'moving' }];
  assert.deepEqual(fam(addEntries({ custom, names: {} })[1], 'Moving').items.map((i) => i.label), ['Spooning'], 'his own tag keeps its family');
});

test('the Add menu search words: cum finds Orgasm and Spurt, knot the knot entries, idle the idle acts', async () => {
  const { addEntries } = await import('../src/features/timeline/add-menu.js');
  const { searchItems } = await import('../src/ui/kit/menus.js');
  const live = (items) => items.map((it) => (it.items ? { ...it, items: live(it.items) } : it.pick ? { ...it, run: () => {} } : it));
  const M = live(addEntries({ names: {} })), labels = (q) => searchItems(M, q, { max: 99 }).filter((i) => i.search !== false && /^(Modifier|Moment|Action)/.test(i.detail)).map((i) => i.label);
  assert.deepEqual(labels('cum').slice(0, 2), ['Orgasm', 'Spurt']);
  for (const w of ['Knotting', 'Bumping', 'Tie', 'Untie']) assert.ok(labels('knot').includes(w), `knot: ${w}`);
  for (const w of ['Idle', 'Look down', 'Line up']) assert.ok(labels('idle').includes(w), `idle: ${w}`);
  assert.ok(labels('wiggle').includes('Wriggle'));
});

// ---- the app: one set of commands, edits on doc.fx ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, CM, CF, CA, ST, LN;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  CM = await server.ssrLoadModule('/src/features/timeline/commands-mods.js');
  CF = await server.ssrLoadModule('/src/features/timeline/commands-fx.js');
  CA = await server.ssrLoadModule('/src/features/timeline/commands-add.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  LN = await server.ssrLoadModule('/src/features/timeline/lane.js');
});
const laneById = (id) => LN.default.find((l) => l.id === id);
after(() => server?.close());
const mkApp = (fx = [], mode = 'scenes', more = []) => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT(L()), fx }, commands: [...CM.default, ...CF.default, ...more], keys: false });
  app.toast = () => {}; app.mode = mode;
  ST.bindApp(app);
  return app;
};

test('paw-bmlb6.3: a command per modifier, in every tab: a mark that owns its effect, over the range he set', () => {
  for (const mode of ['scenes', 'track', 'refine', 'review']) {
    const app = mkApp([], mode);
    assert.deepEqual(CM.default.map((c) => c.id), ['timeline.mod.repeat', ...MOD_TAGS.map((x) => `timeline.mod.add.${kindOfTag(x)}`)]);
    app.doc.range = { t0: 41000, t1: 45000 }; app.player.seek(42000);
    app.commands.run('timeline.mod.add.shape');
    const m = app.doc.marks.find((x) => x.tag === 'shape');
    assert.deepEqual([m.kind, m.t0, m.t1, ST.tl.mark], ['mod', 41000, 45000, m.id], mode);
    assert.deepEqual(app.doc.fx.map((e) => [e.kind, e.t0, e.t1, e.on]), [['shape', 41000, 45000, m.id]]);
    app.undo();
    assert.deepEqual([app.doc.fx.length, app.doc.marks.some((x) => x.tag === 'shape')], [0, false], 'one undo step');
  }
});

test('what a new modifier covers, for every kind: the range, else the short action here, else the default length', () => {
  const app = mkApp(), over = (kind) => { const id = CA.addModifierOver(app, kind), m = app.doc.marks.find((x) => x.id === id) ?? assert.fail(`${kind}: ${id}, ${app.doc.marks.map((x) => x.id)}`); app.undo(); ST.tl.openMark = null; return [m.t0, m.t1]; };
  app.transact('Actions', () => { app.doc.marks = [{ id: 'a', kind: 'base', tag: 'presenting', t0: 0 }, { id: 'b', kind: 'base', tag: 'teasing', t0: 30000 }, { id: 'c', kind: 'base', tag: 'presenting', t0: 35000 }]; });
  for (const kind of ['smooth', 'orgasm', 'knotting', 'offset']) {
    app.doc.range = null; ST.setSel(); ST.tl.mark = null;
    app.player.seek(32000); assert.deepEqual(over(kind), [30000, 35000], `${kind}: a 5 s action`);
    ST.tl.mark = null; app.doc.range = null;
    app.player.seek(10000); assert.deepEqual(over(kind), [10000, 14000], `${kind}: a long one, 4 s`);
    ST.tl.mark = null; app.doc.range = { t0: 8000, t1: 19000 };
    assert.deepEqual(over(kind), [8000, 19000], `${kind}: the range`);
  }
});

test('addModifierOver takes what a preset or a card gives; Shift+Q adds the last one again as it was, and the menu opens with it', () => {
  const app = mkApp(), last = () => app.doc.fx.at(-1);
  const id = CA.addModifierOver(app, 'tremolo', { t0: 1000, t1: 3000 }, { params: { rate: 12 }, only: 'in', look: 'buzz', label: 'Buzz' });
  assert.deepEqual([last().on, last().params.rate, last().only, last().look, last().label], [id, 12, 'in', 'buzz', 'Buzz']);
  assert.ok(last().params.depth > 0, 'the kind\'s own defaults for the rest');
  assert.equal(app.history.entries.at(-1).label, 'Add Buzz');
  app.doc.range = { t0: 20000, t1: 22000 }; app.player.seek(20000);
  app.commands.run('timeline.mod.repeat');
  assert.deepEqual([app.doc.fx.length, last().t0, last().t1, last().params.rate, last().label], [2, 20000, 22000, 12, 'Buzz']);
  assert.equal(CA.addCtx(app, 0).recent[0], 'tremolo');
  assert.equal(CA.addModifierOver(app, 'patch', { t0: 0, t1: 9 }), null, 'a hand edit is no modifier');
});

test('Earlier / Later in the stack: one undo step; the order is no loose row of a modifier\'s menu (its Stack has it)', async () => {
  const app = mkApp([], 'scenes', (await server.ssrLoadModule('/src/features/timeline/commands-marks.js')).default), play = () => orderOf(app.doc.fx, app.doc.fx[0].id).map((e) => e.kind);
  CA.addModifierOver(app, 'smooth', { t0: 1000, t1: 9000 });
  const b = CA.addModifierOver(app, 'tremolo', { t0: 2000, t1: 9000 }), n = app.history.entries.length;
  const menu = railMenu({ ...app.doc.timeline, marks: app.doc.marks, fx: app.doc.fx, dur: 60000, shots: [] }, { id: b, part: 'body' }, 2000, { modItems: () => [{ label: 'Stack', items: [] }] });
  assert.deepEqual(menu.filter((i) => /stack/i.test(i.label ?? '')).map((i) => i.label), ['Stack']);
  assert.deepEqual(play(), ['smooth', 'tremolo']);
  app.commands.run('timeline.marks.earlier', { id: b });
  assert.deepEqual([play(), app.history.entries.length, app.history.entries.at(-1).label], [['tremolo', 'smooth'], n + 1, 'Tremolo earlier in the stack']);
  app.undo();
  assert.deepEqual(play(), ['smooth', 'tremolo']);
});

test('Delete takes an old orgasm\'s spurts', () => {
  const app = mkApp([M('o', 'orgasm', 20000, 25000), M('s', 'spurt', 21000, 21000)]);
  ST.tl.fx = 'o';
  app.commands.run('timeline.fx.remove', { id: 'o' });
  assert.deepEqual(app.doc.fx, [], 'the orgasm went with its spurt');
});

test('the Hand edits row: a Patch and a Nudge, never a mark\'s effect nor a script edit on its way to its mark', () => {
  const fx = [M('k', 'knotting', 1, 2, { on: 'm' }), M('s', 'shape', 0, 9), M('p', 'patch', 0, 9), M('n', 'nudge', 0, 9)];
  assert.deepEqual(handEdits(fx).map((e) => e.id), ['p', 'n']);
});

test('Task 6.1: the Hand edits row lists what nobody owns: an Orgasm modifier\'s orgasm and a mark\'s spurt go, an old unowned one stays', () => {
  const fx = [{ id: 'o', kind: 'orgasm', t0: 4000, t1: 8000, params: {}, on: 'ch1' }, { id: 'old', kind: 'spurt', t0: 6000, t1: 6000, params: {} },
    { id: 'ps', kind: 'spurt', t0: 5000, t1: 5000, params: {}, on: 'p' }, { id: 'oo', kind: 'orgasm', t0: 9000, t1: 12000, params: {} }, { id: 'os', kind: 'spurt', t0: 10000, t1: 10000, params: {} }];
  const row = handEdits(fx);
  assert.deepEqual(row.map((e) => e.id), ['old', 'oo', 'os']);
  assert.equal(markerOwners(row).get('os')?.id, 'oo', "an old orgasm's spurt keeps its block");
});

test("Task 4.7 fix: an owned effect's handle write drops the span part (a spurt's frame is its moment's)", () => {
  const sp = { id: 'ps', kind: 'spurt', t0: 5000, t1: 5000, params: {}, on: 'p' }, list = [sp];
  const at = handlesOf(sp, fxParams(sp), { frameMs: 40 }).find((h) => h.id === 'at');
  const patch = at.set({ t: 5400, pos: at.pos + 20, u: 0, px: 0 }, { t: 5000, pos: at.pos, u: 0, px: 0, p: fxParams(sp) });
  assert.ok(patch.$t0 === 5400 && patch.vel > 1, 'the handle asks for a new frame and more strength');
  const out = handlePatch(list, 'ps', patch)[0];
  assert.deepEqual([out.t0, out.t1, out.params.vel], [5000, 5000, patch.vel]);
  const free = handlePatch([{ ...sp, on: undefined }], 'ps', patch)[0];
  assert.deepEqual([free.t0, free.t1], [5400, 5400], 'an unowned spurt moves');
});

test('paw-x11iy review 2: addModifierOver takes no knot mode (a Knotting is cycles; a Tie / Untie is a moment\'s)', () => {
  const app = mkApp([], 'refine');
  CA.addModifierOver(app, 'knotting', { t0: 41000, t1: 45000, mode: 'single' });
  assert.deepEqual(app.doc.fx.map((e) => [e.kind, e.params]), [['knotting', {}]]);
});

test('the Hand edits row is there only while there are any', () => {
  const row = laneById('timeline.fx');
  assert.equal(row.title, 'Hand edits');
  assert.equal(row.visible(mkApp([M('s', 'shape', 0, 9)])), false);
  assert.equal(row.visible(mkApp([M('p', 'patch', 0, 9)])), true);
});

test('Task 6.1 fix: U adds a spurt moment on the playhead\'s frame, its spurt effect owned; again: the next one', async () => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT(L()), fx: [] }, commands: [...CA.default, ...CF.default], keys: false });
  app.toast = () => {}; ST.bindApp(app);
  assert.deepEqual([app.commands.keysFor('timeline.add.spurt'), app.commands.get('timeline.add.spurt').title], [['U'], 'Add a spurt at the playhead']);
  app.player.seek(10017);
  const at = 10000;   // the frame 10017 is in, as K, I and Shift+A (the video player's timeMs only ever rests on a frame's start)
  app.commands.run('timeline.add.spurt', { t: 3000 });   // the pointer's time is never used
  const m = app.doc.marks.filter((x) => x.kind === 'moment');
  assert.deepEqual(m.map((x) => [x.tag, x.t0]), [['spurt', at]]);
  assert.deepEqual(app.doc.fx.map((e) => [e.kind, e.t0, e.on]), [['spurt', at, m[0].id]]);
  app.player.seek(12000); app.commands.run('timeline.add.spurt');
  assert.equal(app.doc.marks.filter((x) => x.kind === 'moment').length, 2);
  app.undo();
  assert.equal(app.doc.fx.length, 1, 'one undo step each');
});

test('final review I1: U twice on one frame adds one spurt (refused with a toast); a held U does not repeat; it is in Edit', async () => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT(L()), fx: [] }, commands: [...CA.default, ...CF.default], keys: false });
  const toasts = []; app.toast = (m) => /^(No strokes play here|The script does not reach)/.test(m) || toasts.push(m); ST.bindApp(app);   // paw-68kqx: no strokes here, that note aside
  const cmd = app.commands.get('timeline.add.spurt');
  assert.deepEqual([cmd.repeat, cmd.menu], [false, 'Edit']);
  app.player.seek(10017);
  app.commands.run('timeline.add.spurt'); app.commands.run('timeline.add.spurt');
  assert.equal(app.doc.marks.filter((x) => x.kind === 'moment' && x.tag === 'spurt').length, 1, 'one spurt moment');
  assert.equal(app.doc.fx.filter((e) => e.kind === 'spurt').length, 1, 'one spurt effect');
  assert.deepEqual(toasts, ['A spurt is already on this frame']);
});

// paw-hi5m: every tile does something (Modifiers panel, paw-bmlb6.2: Join and Range are no modifiers and have commands). The
// Script tile added nothing (no effect to drop) and went; so did 'lines.probe', which nothing read since the graph went.
test('Modifiers panel: every look plans a new modifier of its kind; no Script tile, no probe line width', async () => {
  const { LOOKS, lookKind } = await server.ssrLoadModule('/src/lib/fx-looks.js');
  const { planAdd } = await server.ssrLoadModule('/src/features/timeline/looks.svelte.js');
  const app = mkApp([]), kindOf = (p) => { const e = p?.fx.find((x) => x.id === p.id); return e && lookKind(e); };
  assert.deepEqual(LOOKS.filter((l) => kindOf(planAdd(app, l, { t0: 1000, t1: 5000, at: 3000 })) !== l.kind).map((l) => l.id), []);
  assert.ok(!LOOKS.some((l) => l.kind === 'script'));
  const { LINE_KINDS } = await import('../src/lib/line-widths.js');
  const { SCHEMA } = await server.ssrLoadModule('/src/app/settings.svelte.js');
  assert.ok(!LINE_KINDS.includes('probe') && !SCHEMA['lines.probe']);
  for (const k of LINE_KINDS) assert.ok(SCHEMA['lines.' + k], k);
});

// paw-ck1m after Task 6.1: the action line is now the only way to add an event modifier, so its add sources the new effect
// from a run that already tracks its part, in the same undo step (applyPick went straight to doc.fx and skipped it)
test('paw-ck1m: a Throbbing added from the action line over a run with Top penis and balls is sourced from it, one toast, one undo', async () => {
  const { channelOf } = await server.ssrLoadModule('/src/lib/runs.js');
  const app = mkApp([]), toasts = [];
  app.toast = (m) => /^(No strokes play here|The script does not reach)/.test(m) || toasts.push(m);   // paw-68kqx: no strokes here, that note aside
  const beat = []; for (let t = 0; t < 20000; t += 40) beat.push([t, 1 - 0.2 * Math.max(0, Math.sin((t / 400) * Math.PI))]);   // swells every 800 ms
  const ch = channelOf(beat);
  app.tracking = { runs: [{ id: 'run1', n: 1, tracker: 'tapnext_points', range: { start: 0, end: 20000 }, channels: { sem_c2_penis_scale: ch, sem_c2_balls_scale: ch } }], runRanges: [] };
  assert.equal(CA.applyPick(app, { type: 'mod', tag: 'throbbing', t1: 9000 }, 5000), true);
  const m = app.doc.fx.find((e) => e.kind === 'throbbing');
  assert.deepEqual([m?.t0, m?.t1, !!m?.on, m?.src], [5000, 9000, true, { run: 'run1', ch: 'sem_c2_penis_scale' }]);
  assert.deepEqual(toasts, ["Throbbing uses run #1's Top penis"]);
  app.undo();
  assert.deepEqual([app.doc.fx, app.doc.marks.filter((x) => x.tag === 'throbbing')], [[], []]);
});

test('paw-r0vv9: an owned effect stays off the Hand edits row: select-all / invert skip it, Delete refuses it; the popover\'s eye mutes it', () => {
  const app = mkApp([], 'refine');
  app.doc.marks = [...(app.doc.marks || []), { id: 'mk', kind: 'mod', tag: 'knotting', t0: 1000, t1: 3000, mode: 'blend' }, { id: 'mo', kind: 'mod', tag: 'orgasm', t0: 6000, t1: 8000, mode: 'blend' }];
  app.doc.fx = [M('k', 'knotting', 1000, 3000, { on: 'mk' }), M('o', 'orgasm', 6000, 8000, { on: 'mo', muted: true }), M('r', 'patch', 4000, 5000)];
  assert.deepEqual(app.doc.fx.map((e) => e.id), ['k', 'o', 'r'], 'owned effects on their marks');
  ST.tl.focus = 'fx'; ST.tl.fx = null; ST.tl.fxSel = [];
  app.commands.run('timeline.fx.selectAll');
  assert.deepEqual(ST.tl.fxSel, ['r'], 'Ctrl+A: the row\'s own effects only');
  app.commands.run('timeline.fx.invertSelection');
  assert.deepEqual(ST.tl.fxSel, [], 'invert: nothing owned comes in');
  ST.tl.fxSel = ['k', 'r'];
  CF.deleteFx(app, CF.selIds(app));
  assert.deepEqual(app.doc.fx.map((e) => e.id), ['k', 'o'], 'Delete takes the row\'s, never the Knotting mark\'s');
  app.commands.run('timeline.fx.remove', { id: 'k' });
  assert.deepEqual(app.doc.fx.map((e) => e.id), ['k', 'o'], 'nor by id');
  // the curve popover opened from the Orgasm mark: nothing selected on the Hand edits row, the eye still unmutes it
  ST.tl.fx = null; ST.tl.fxSel = [];
  CF.muteFx(app, 'o');
  assert.equal(app.doc.fx.find((e) => e.id === 'o').muted, undefined, 'unmuted');
  CF.muteFx(app, 'o');
  assert.equal(app.doc.fx.find((e) => e.id === 'o').muted, true, 'muted again');
});
