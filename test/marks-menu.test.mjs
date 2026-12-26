// Task 4.3: right-click on the Actions row (marks-menu.js, pure; the edits: commands-marks.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { T, base, second, mod, moment, shots, appWith } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { railMenu } from '../src/features/timeline/marks-menu.js';
import { railLayout, railHit } from '../src/features/timeline/action-rail.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, CMD, ST, ADD;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, CMD, ST, ADD] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/commands.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/commands-add.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const labels = (items) => items.filter((i) => i.label).map((i) => i.label);

test('railMenu: an empty spot starts things; a secondary has its mode and can become the base', () => {
  const hj = second('HA1', 5000, 9000, 'override', { path: pathOfAct('HA1') });
  const t = T({ shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), hj] });
  const empty = railMenu(t, null, 2000, {});
  assert.deepEqual(labels(empty), ['Start an action here', 'Add a secondary action from here', 'Add a modifier from here', 'Add a moment here', 'End the action here']);
  assert.equal(empty.at(-1).disabled, false, 'a base runs at 2000');
  assert.equal(railMenu(T({ shots: shots([20000]) }), null, 2000, {}).at(-1).disabled, true, 'no base: nothing to end');
  const on = railMenu(t, { id: hj.id, part: 'body' }, 6000, {});
  assert.deepEqual(on.filter((i) => i.type === 'radio').map((i) => [i.label, i.checked]), [['Blend', false], ['Override', true], ['Ignore', false]]);
  assert.ok(labels(on).includes('Make it the main action'));
});

test('owner 2026-12-14: an Orgasm or a Finish is a modifier like the others: change it (Orgasm <-> Finish too), delete it', () => {
  const og = mod('orgasm', 5000, 9000), t = T({ shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), og] });
  const on = railMenu(t, { id: og.id, part: 'body' }, 6000, {}), ch = on.find((i) => i.label === 'Change');
  assert.deepEqual(labels(on), ['Open in the Inspector', 'Add here', 'Change', 'Copy', 'Delete']);
  const kinds = ch.items.map((i) => i.label);
  assert.ok(kinds.includes('Orgasm') && kinds.includes('Finish') && kinds.includes('Knotting'), kinds.join());
  assert.deepEqual(ch.items.filter((i) => i.checked).map((i) => i.label), ['Orgasm']);
});

// UI audit 2 A15: one shape for every menu on both rails: a section naming it and its span, its editor, its rows, the destructive row last
test('railMenu shapes: a section first, the Inspector (or Curve…) next, Delete last after a separator', () => {
  const sp = moment('spurt', 12300), og = mod('orgasm', 10000, 18000), lone = moment('spurt', 3000), lk = second('HA1', 5000, 9000, 'blend', { path: pathOfAct('HA1') });
  const t = T({ shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), lk, og, sp, lone] });
  const at = (m, x = m.t0 + 10, ctx = {}) => railMenu(t, { id: m.id, part: 'body' }, x, ctx);
  const b = at(t.marks[0], 2000);
  assert.deepEqual(labels(b), ['Open in the Inspector', 'Change action', 'Split here', 'Add here', 'Make it a secondary action', 'End here', 'Delete']);
  assert.match(b[0].section, /^.+ · 0:00\.0 to 0:20\.0$/);
  assert.deepEqual(b.find((i) => i.label === 'Add here').items.map((i) => i.label), ['Secondary action', 'Modifier', 'Moment']);
  const split = (x) => b.find((i) => i.label === 'Split here') && railMenu(t, { id: t.marks[0].id, part: 'body' }, x, {}).find((i) => i.label === 'Split here');
  assert.deepEqual([split(2000).disabled, split(0).disabled, split(0).tip], [false, true, 'The action starts on this frame']);
  assert.deepEqual(split(2000).pick, { type: 'base', tag: 'AN1', path: pathOfAct('AN1'), label: undefined, family: undefined });
  const s = at(lk);
  assert.deepEqual(labels(s), ['Open in the Inspector', 'Blend', 'Override', 'Ignore', 'Change action', 'Make it the main action', 'Add here', 'Delete']);
  const acts = JSON.stringify(s.find((i) => i.label === 'Change action').items);
  assert.ok(!/"tag":"idle"/.test(acts), 'a secondary is never changed to a base-only act');
  assert.match(at(sp)[0].section, /^Spurt · 0:12\.3 · in the Orgasm 0:10\.0 to 0:18\.0$/);
  assert.equal(at(sp).find((i) => i.cmd === 'timeline.marks.select')?.label, 'Select the Orgasm');
  assert.deepEqual(at(sp, 12300, { curve: () => () => {} })[1].label, 'Curve…', 'a moment with a curve leads with it');
  assert.ok(!at(lone).some((i) => i.cmd === 'timeline.marks.select'), 'a spurt under no Orgasm has none to select');
  for (const m of t.marks) {
    const l = at(m);
    assert.ok(l[0].section, `${m.kind}: a section first`);
    assert.deepEqual([l.at(-1).label, !!l.at(-2).separator], ['Delete', true], `${m.kind}: Delete last, after a separator`);
  }
  const empty = railMenu(t, null, 12300, {});
  assert.equal(empty[0].section, '0:12.3');
  assert.ok(!labels(empty).includes('Paste'), 'no clip: no Paste');
  assert.equal(labels(railMenu(t, null, 12300, { paste: true })).at(-1), 'Paste');
  const withFx = { ...t, fx: [{ id: 'fxo', on: og.id, kind: 'orgasm', t0: 10000, t1: 18000 }] };
  const mods = railMenu(withFx, { id: og.id, part: 'body' }, 12000, { modItems: (e) => (e.id === 'fxo' ? [{ label: 'Curve…' }, { label: 'Tracks the penis' }] : []) });
  assert.deepEqual(labels(mods).slice(0, 2), ['Curve…', 'Tracks the penis'], "batch B's rows lead a modifier's menu when it gives any");
});

test('delete mark is one undo step with its owned effect', () => {
  const app = appWith(M, { shots: shots([20000]) }, CMD.default);
  app.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'tie' }, t: 5000 });
  const n = () => [app.doc.marks.length, app.doc.fx.length], id = app.doc.marks[0]?.id;
  assert.deepEqual(n(), [1, 1]);
  ST.tl.focus = 'actions'; ST.tl.mark = id;
  assert.equal(app.commands.keysFor('timeline.marks.delete').length, 0, 'the key is lanes.delete (test/delete-selected.test.mjs)');
  app.commands.run('timeline.marks.delete', { id });
  assert.deepEqual(n(), [0, 0]);
  app.undo();
  assert.deepEqual(n(), [1, 1]);
  ST.tl.focus = null; ST.tl.mark = null;
});

test('change a moment: the same effect kind keeps its edits (tie -> untie); another kind replaces it, a toast says so, undo brings it back', () => {
  const app = appWith(M, { shots: shots([20000]) }, CMD.default), said = [];
  app.toast = (m) => said.push(m);
  app.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'tie' }, t: 5000 });
  const id = app.doc.marks[0].id, fx0 = app.doc.fx[0];
  assert.equal(said.length, 0);
  app.doc.fx = [{ ...fx0, params: { ...fx0.params, popAt: 0.8, depth: 30 } }];   // the user's knotting edits
  const steps = app.history.entries.length;
  app.commands.run('timeline.marks.change', { id, pick: { type: 'moment', tag: 'untie' } });
  const k = app.doc.fx[0];
  assert.deepEqual([app.doc.marks[0].tag, k.id, k.params.mode, k.params.popAt, k.params.depth, said, app.history.entries.length], ['untie', fx0.id, 'unknot', 0.8, 30, [], steps + 1]);
  const edited = app.doc.fx;
  app.commands.run('timeline.marks.change', { id, pick: { type: 'moment', tag: 'spurt' } });
  assert.deepEqual([app.doc.marks[0].tag, app.doc.fx.map((e) => [e.kind, e.on]), said], ['spurt', [['spurt', id]], ['Knotting edits reset: {edit.undo} to undo']]);
  app.undo();
  assert.deepEqual([app.doc.marks[0].tag, app.doc.fx], ['untie', edited]);
  // an unedited effect replaced: no toast
  const b = appWith(M, { shots: shots([20000]) }, CMD.default), heard = [];
  b.toast = (m) => heard.push(m);
  b.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'tie' }, t: 5000 });
  b.commands.run('timeline.marks.change', { id: b.doc.marks[0].id, pick: { type: 'moment', tag: 'spurt' } });
  assert.deepEqual([b.doc.fx.map((e) => e.kind), heard], [['spurt'], []]);
});

// paw-ck1m: a mark changed to an event kind makes a new owned effect; it takes the run that tracks its part, as an add does
// (commit wrote fx straight to doc.fx and skipped withRunSources)
test('paw-ck1m: a Winking changed to Throbbing over a run with Top penis is sourced from it, one toast, one undo', async () => {
  const { channelOf } = await server.ssrLoadModule('/src/lib/runs.js');
  const app = appWith(M, { shots: shots([20000]) }, CMD.default), said = [];
  app.toast = (m) => said.push(m);
  app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'winking', t1: 9000 }, t: 5000 });
  const beat = []; for (let t = 0; t < 20000; t += 40) beat.push([t, 1 - 0.2 * Math.max(0, Math.sin((t / 400) * Math.PI))]);
  app.tracking = { runs: [{ id: 'run1', n: 1, tracker: 'tapnext_points', range: { start: 0, end: 20000 }, channels: { sem_c2_penis_scale: channelOf(beat) } }], runRanges: [] };
  const id = app.doc.marks.find((x) => x.tag === 'winking').id, steps = app.history.entries.length;
  said.length = 0;
  app.commands.run('timeline.marks.change', { id, pick: { type: 'mod', tag: 'throbbing' } });
  const m = app.doc.fx.find((e) => e.kind === 'throbbing');
  assert.deepEqual([m?.on, m?.src, said, app.history.entries.length], [id, { run: 'run1', ch: 'sem_c2_penis_scale' }, ["Throbbing uses run #1's Top penis"], steps + 1]);
  app.undo();
  assert.deepEqual(app.doc.fx.map((e) => e.kind), ['winking']);
});

test('End here on a base ends the clicked base; a click just left of its start is refused, the base before untouched', () => {
  const marks = [base('AN1', 0, { path: pathOfAct('AN1') }), base('HA1', 10000, { path: pathOfAct('HA1') })];
  const app = appWith(M, { shots: shots([20000]), marks }, CMD.default), said = [];
  app.toast = (m) => said.push(m);
  const L = railLayout(T({ shots: shots([20000]), marks: app.doc.marks }), { view: { start: 0, span: 20000 }, w: 1000 }), hit = railHit(L, 501, 20);
  assert.deepEqual(hit, { id: 'baseHA110000', part: 't0' }, "within reach of HA1's start edge");
  assert.deepEqual(railHit(L, 497, 20), { id: 'baseAN10', part: 't1' }, "just inside AN1: AN1's end handle (a shared boundary has both)");
  const end = railMenu(T({ shots: shots([20000]), marks: app.doc.marks }), hit, 9940, {}).find((i) => i.label === 'End here');
  const before = app.doc.marks, steps = app.history.entries.length;
  app.commands.run(end.cmd, { ...end.args, t: 9940 });
  assert.deepEqual([app.doc.marks, app.history.entries.length, said], [before, steps, ['End it after its start and before the next action']]);
  app.commands.run(end.cmd, { ...end.args, t: 15000 });
  assert.deepEqual(app.doc.marks.map((m) => [m.id, m.t1]), [['baseAN10', undefined], ['baseHA110000', 15000]]);
});

test('Remove the end, set the mode, make it the base: one undo step each; a refused one toasts and leaves the doc', () => {
  const marks = [base('AN1', 0, { path: pathOfAct('AN1'), t1: 4000 }), second('HA1', 5000, 9000, 'blend', { path: pathOfAct('HA1') })];
  const app = appWith(M, { shots: shots([20000]), marks }, CMD.default), said = [], run = (id, a) => app.commands.run(id, a);
  app.toast = (m) => said.push(m);
  const n0 = app.history.entries.length;
  run('timeline.marks.clearEnd', { id: 'baseAN10' });
  run('timeline.marks.setMode', { id: 'secondHA15000', mode: 'ignore' });
  assert.deepEqual([app.doc.marks.find((m) => m.id === 'baseAN10').t1, app.doc.marks.find((m) => m.id === 'secondHA15000').mode], [undefined, 'ignore']);
  ST.tl.mark = 'baseAN10';
  run('timeline.marks.promote', { id: 'baseAN10' });
  assert.deepEqual([ST.tl.mark, said], ['baseAN10', ['Only a secondary action can become the main action']], 'refused: the selection stays');
  const doc = app.doc.marks;
  run('timeline.marks.clearEnd', { id: 'baseAN10' });
  run('timeline.marks.delete', { id: 'nope' });
  assert.deepEqual([app.doc.marks, said.slice(1)], [doc, ['No end to remove', 'Nothing to delete here']]);
  ST.tl.mark = 'secondHA15000';
  run('timeline.marks.promote', { id: 'secondHA15000' });
  assert.deepEqual([app.doc.marks.filter((m) => m.kind === 'base').map((m) => [m.tag, m.t0, m.t1]), app.doc.marks.some((m) => m.kind === 'second'), ST.tl.mark, app.history.entries.length],
    [[['AN1', 0, undefined], ['HA1', 5000, undefined], ['AN1', 9000, undefined]], false, null, n0 + 3]);
  ST.tl.mark = null;
});

test('Make it a secondary action: a base becomes a blend secondary over its span (the menu offers it), one undo step; promote takes it back', () => {
  const marks = [base('presenting', 0), base('AN1', 5000, { path: pathOfAct('AN1') }), base('idle', 9000)];
  const t = T({ shots: shots([20000]), marks });
  assert.ok(labels(railMenu(t, { id: 'baseAN15000', part: 'body' }, 6000, {})).includes('Make it a secondary action'));
  const app = appWith(M, { shots: shots([20000]), marks }, CMD.default), said = [], run = (id, a) => app.commands.run(id, a);
  app.toast = (m) => said.push(m);
  const n0 = app.history.entries.length;
  ST.tl.mark = 'baseAN15000';
  run('timeline.marks.demote', { id: 'baseAN15000' });
  const s2 = app.doc.marks.find((m) => m.kind === 'second');
  assert.deepEqual([app.doc.marks.filter((m) => m.kind === 'base').map((m) => m.tag), [s2.tag, s2.t0, s2.t1, s2.mode, !!s2.path], ST.tl.mark, app.history.entries.length],
    [['presenting', 'idle'], ['AN1', 5000, 9000, 'blend', true], null, n0 + 1], 'presenting runs on under it');
  run('timeline.marks.demote', { id: s2.id });
  assert.deepEqual(said, ['Only a main action can become a secondary action']);
  run('timeline.marks.promote', { id: s2.id });
  assert.deepEqual(app.doc.marks.filter((m) => m.kind === 'base').map((m) => [m.tag, m.t0, m.t1]), [['presenting', 0, undefined], ['AN1', 5000, undefined], ['idle', 9000, undefined]], 'back as it was');
  assert.equal(app.undo().label, 'Make it the main action');
  assert.equal(app.undo().label, 'Make it a secondary action');
  assert.deepEqual(app.doc.marks.map((m) => m.id), marks.map((m) => m.id), 'undo puts the base back');
});

test('railLayout: the selected mark (tl.mark) is marked selected; an id no mark has selects nothing', () => {
  const t = T({ shots: shots([20000]), marks: [base('AN1', 0, { path: pathOfAct('AN1') }), moment('spurt', 8000)] });
  const sel = (id) => railLayout(t, { view: { start: 0, span: 20000 }, w: 1000, selected: id }).items.filter((i) => i.selected).map((i) => i.id);
  assert.deepEqual([sel('momentspurt8000'), sel('baseAN10'), sel('gone'), sel(null)], [['momentspurt8000'], ['baseAN10'], [], []]);
});

// Task 4.6
test('a tag made on the spot is saved app-wide', () => {
  const app = appWith(M, {}), tag = { id: 'custom:tail-wag', label: 'Tail wag', family: 'presenting' };
  ADD.noteCustomTag(app, tag); assert.deepEqual(app.settings.get('timeline.customTags'), [tag]);
});
test('Shift+K: an action on the playhead frame, selected, its card open; again there: the same one; New tag… opens the card at the spot', () => {
  const app = appWith(M, { shots: shots([20000]) }, CMD.default);
  ST.bindApp(app);
  app.player.seek(5010);
  app.commands.run('timeline.actions.startHere');
  const [m] = app.doc.marks;
  assert.deepEqual([app.doc.marks.length, m.kind, m.tag, ST.tl.mark, ST.tl.actCard], [1, 'base', 'act', m.id, { id: m.id }]);
  assert.ok(m.t0 <= 5010 && 5010 - m.t0 < 34, `on the frame's start: ${m.t0}`);
  ST.tl.actCard = null;
  app.commands.run('timeline.actions.startHere');
  assert.deepEqual([app.doc.marks.length, ST.tl.actCard], [1, { id: m.id }]);
  app.commands.run('timeline.add.pick', { pick: { type: 'newTag', as: 'second', family: 'oral' }, t: 7000 });
  assert.deepEqual([app.doc.marks.length, ST.tl.actCard], [1, { as: 'second', family: 'oral', t: 7000 }]);
  ST.tl.actCard = ST.tl.mark = null;
});

// Task 4.6 fix round 1
test('the Actions row turned off (the Rows tab hides its kinds: a stub): Shift+K turns it on and opens the card; New tag… for a secondary shows those', async () => {
  const [{ default: lanes }, KH] = await Promise.all(['/src/features/timeline/lane.js', '/src/features/timeline/kinds-hidden.js'].map((f) => server.ssrLoadModule(f)));
  const row = lanes.find((r) => r.id === 'timeline.actions'), app = appWith(M, { shots: shots([20000]) }, CMD.default);
  ST.bindApp(app);
  KH.setHidden(app, row.kinds, true);   // what the Rows tab's chip, the row's hide chip and its Hide menu entry all do
  assert.equal(KH.rowState(row, KH.hiddenOf(app), true), 'stub', 'off; a stored layout collapse never hides a kinds row on its own');
  app.player.seek(3000);
  app.commands.run('timeline.actions.startHere');
  assert.deepEqual([KH.rowState(row, KH.hiddenOf(app), true), app.settings.get('timeline.hiddenKinds'), ST.tl.actCard], ['shown', ['secondary', 'modifiers', 'moments'], { id: app.doc.marks[0].id }]);
  app.commands.run('timeline.add.pick', { pick: { type: 'newTag', as: 'second', family: 'oral' }, t: 7000 });
  assert.deepEqual(app.settings.get('timeline.hiddenKinds'), ['modifiers', 'moments']);
  ST.tl.actCard = ST.tl.mark = null;
});

test('a tag kept app-wide is never renamed by a later one of the same id; any script names a tag', async () => {
  const { customTagId } = await server.ssrLoadModule('/src/features/timeline/families.js');
  const app = appWith(M, {}), tag = { id: 'custom:tail-wag', label: 'Tail wag', family: 'presenting' };
  ADD.noteCustomTag(app, tag); ADD.noteCustomTag(app, { id: 'custom:tail-wag', label: 'TAIL  wag!', family: 'oral' });
  assert.deepEqual(app.settings.get('timeline.customTags'), [tag]);
  assert.deepEqual([customTagId('ケモ'), customTagId('?!')], ['custom:ケモ', 'custom:']);
});

// QA walk: naming a "?" in the act picker was the undo step "Change"; it names the act now.
test('naming an action is one step that names the act', () => {
  const app = appWith(M, { shots: shots([20000]), marks: [base('act', 0, { t1: 9000 })] }, CMD.default);
  app.commands.run('timeline.marks.change', { id: 'baseact0', pick: { tag: 'AN1', path: pathOfAct('AN1') } });
  assert.equal(app.history.entries.at(-1).label, 'Name action: Anal penetration');
});

test('paw-059jm: changing an unedited Throbbing (an old one with no `beat`, or one with a mask answer) to another kind says no reset', () => {
  for (const was of [(e) => ({ ...e, params: {} }), (e) => ({ ...e, mask: { t0: e.t0, t1: e.t1, twitches: [{ at: 6000, size: 3 }], seed: 'tagger' } })]) {
    const app = appWith(M, { shots: shots([20000]) }, CMD.default), said = [];
    app.toast = (m) => /^(No strokes play here|The script does not reach)/.test(m) || said.push(m);   // paw-68kqx: no strokes here, that note aside
    app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'throbbing', t1: 9000 }, t: 5000 });
    assert.equal(app.doc.fx[0]?.kind, 'throbbing');
    app.doc.fx = [was(app.doc.fx[0])];
    app.commands.run('timeline.marks.change', { id: app.doc.marks[0].id, pick: { type: 'mod', tag: 'knotting' } });
    assert.deepEqual([app.doc.fx.map((e) => e.kind), said], [['knotting'], []]);
  }
});
