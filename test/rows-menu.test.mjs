// UI audit 2, batch E: the right-click menu of a timeline row's header (lane.js `menu`, commands-view.js rowMenu), the rows' toggle
// commands, and Reset rows leaving the hidden kinds alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, CV, LANES, LAYOUT, CMDS;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [CV, LANES, LAYOUT, CMDS] = await Promise.all(['/src/features/timeline/commands-view.js', '/src/features/timeline/lane.js', '/src/app/layout.svelte.js', '/src/features/timeline/commands.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const mk = (values = {}, mode = 'refine') => {
  const v = { ...values }, rows = {};
  const app = { v, rows, mode, panels: [], shown: [], toast() {}, showPanel(id) { app.shown.push(id); return true; },
    settings: { get: (k, d) => v[k] ?? d, set: (k, x) => { v[k] = x; } },
    layout: { row: (id) => ({ height: null, collapsed: false, ...rows[id] }), setRow: (id, p) => { rows[id] = { ...rows[id], ...p }; }, resetRows() { for (const k in rows) delete rows[k]; } } };
  return app;
};
const row = (id) => LANES.default.find((r) => r.id === id);
const labels = (items) => items.filter((i) => i.label || i.section).map((i) => i.label ?? `[${i.section}]`);
const tabRows = () => LANES.default.filter((r) => r.height !== 'fill');

test('every row menu: its title, then Hide, Reset height, Rows and Reset rows', () => {
  const app = mk();
  for (const r of tabRows()) {
    const m = CV.rowMenu(app, r, tabRows());
    assert.equal(m[0].section, r.title);
    assert.deepEqual(labels(m).slice(-4), [`Hide ${r.title}`, 'Reset height', 'Rows', 'Reset rows to this tab’s default'], r.id);
    assert.equal(m.find((i) => i.label === 'Reset height').disabled, true, 'at the default height');
  }
});

test('the rows\' own rows: Actions kinds and one lane per kind, Shots kinds, Time block', () => {
  const app = mk();
  const own = (id) => CV.rowMenu(app, row(id), tabRows()).slice(1).filter((i) => i.type);
  assert.deepEqual(own('timeline.actions').map((i) => [i.type, i.label, i.checked]),
    [['checkbox', 'Actions', true], ['checkbox', 'Secondary actions', true], ['checkbox', 'Modifiers', true], ['checkbox', 'Moments', true], ['checkbox', 'One lane per kind', false]]);
  assert.deepEqual(own('timeline.scenes').map((i) => [i.type, i.label, i.checked]), [['checkbox', 'Shots', true]]);
  assert.deepEqual(own('timeline.overview'), []);
  assert.deepEqual(own('timeline.ruler').map((i) => i.label), ['Timecode', 'Frames', 'Repeated frames', 'Fades and dissolves', 'Cut guide lines', 'Off', 'Ruler only', 'Every row']);
  assert.deepEqual(own('timeline.waveform'), [], 'a row with nothing of its own');
  own('timeline.actions')[2].run();
  assert.deepEqual(app.v['timeline.hiddenKinds'], ['modifiers']);
  assert.equal(own('timeline.actions')[2].checked, false);
  own('timeline.ruler')[6].run();
  assert.equal(app.v['timeline.frameCursor'], 'ruler');
});

test('Hide and Reset height act on the row; Rows lists every row of the tab and the Rows panel', () => {
  const app = mk();
  const aud = row('timeline.waveform');
  app.layout.setRow(aud.id, { height: 60 });
  let m = CV.rowMenu(app, aud, tabRows());
  assert.equal(m.find((i) => i.label === 'Reset height').disabled, false);
  m.find((i) => i.label === 'Reset height').run();
  assert.equal(app.rows[aud.id].height, null);
  m.find((i) => i.label === 'Hide Audio').run();
  assert.equal(app.rows[aud.id].collapsed, true);
  m = CV.rowMenu(app, aud, tabRows());
  assert.ok(m.some((i) => i.label === 'Show Audio'), 'a hidden row offers Show');
  const sub = m.find((i) => i.label === 'Rows').items;
  assert.deepEqual(sub.filter((i) => i.type).map((i) => [i.label, i.checked]).find((x) => x[0] === 'Audio'), ['Audio', false]);
  sub.at(-1).run();
  assert.deepEqual(app.shown, ['timeline.rows']);
  // a kinds row hides its kinds, on every tab
  CV.rowMenu(app, row('timeline.scenes'), tabRows()).find((i) => i.label === 'Hide Shots').run();
  assert.deepEqual(app.v['timeline.hiddenKinds'], ['shots']);
});

test('the Actions row is fixed (no splitter); every row has its name tip', () => {
  assert.equal(row('timeline.actions').fixed, true);
  for (const r of tabRows()) assert.ok(LANES.ROW_TIPS[r.id], r.id);
  assert.ok(LANES.ROW_TIPS.tracking);
});

test('resetRows keeps the hidden kinds (the Rows panel\'s Show all kinds does that)', () => {
  const app = mk({ 'timeline.hiddenKinds': ['shots', 'moments'], 'layout.v': LAYOUT.LAYOUT_V });
  const L = new LAYOUT.Layout(app);
  L.setRow('timeline.waveform', { collapsed: false });
  L.resetRows();
  assert.deepEqual(app.v['timeline.hiddenKinds'], ['shots', 'moments']);
  assert.equal(L.row('timeline.waveform').collapsed, true);
});

test('timeline.toggle.*: one checked "Show the <row> row" per row, none for the fill rows or the filmstrip', () => {
  const t = CMDS.default.filter((c) => c.id.startsWith('timeline.toggle.'));
  const ids = t.map((c) => c.id).sort();
  assert.ok(ids.includes('timeline.toggle.waveform') && ids.includes('timeline.toggle.tracking') && ids.includes('timeline.toggle.scenes'));
  assert.ok(!ids.includes('timeline.toggle.filmstrip'), 'the filmstrip toggle is gone');
  assert.ok(!ids.includes('timeline.toggle.lanes'));
  for (const c of t) { assert.equal(typeof c.checked, 'function', c.id); assert.equal(typeof c.when, 'function', c.id); assert.match(c.title, /^Show the .+ row$/); assert.equal(c.group, 'rows'); }
  const aud = t.find((c) => c.id === 'timeline.toggle.waveform');
  const app = mk({}, 'scenes');
  assert.equal(aud.when(app), false, 'Audio is not on the Shots tab');
  assert.equal(aud.when.why, 'This row is not on this tab');
  app.mode = 'refine';
  assert.equal(aud.when(app), true);
  assert.equal(aud.checked(app), true);
  aud.run(app);
  assert.equal(aud.checked(app), false);
  assert.equal(CMDS.default.find((c) => c.id === 'timeline.rows.panel').title, 'Rows panel…');
});
