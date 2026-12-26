// paw-j5tlo: Export funscripts is one dialog: the Export row (As is, Only <axis>, Device safe), the With video switch (off and disabled
// unless As is), then Next to the video / Choose… / Cancel. Toasts of a written file carry Show in folder.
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

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

function setup() {
  const be = M.mockBackend(), doc = M.sampleDoc({ minutes: 1 });
  const app = M.createMockApp({ backend: be, doc, storage: memStorage(), keys: false });
  const toasts = [], asked = [], answers = [], revealed = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.project = P.createProject(app);
  app.doc.project = { path: 'C:/videos/sample.pawproj' };
  be.reveal = (p) => revealed.push(p);
  be.packWrite = () => ({ promise: Promise.resolve({ path: 'C:/videos/sample.paw', size: 1 }), cancel() {} });
  // the dialog as a person sees it: pick the Export row's value (the switch follows through onpick), flip the switch, press a button
  app.choose = async (o) => {
    let a = answers.shift() ?? null;
    if (a && typeof a === 'object') { if (a.row) { o.rows[0].value = a.row; o.onpick?.(o.rows, 0, a.row); } if ('on' in a) o.toggle.on = a.on; a = a.id; }
    const on = !!o.toggle?.on, v = (x) => (typeof x === 'function' ? x(on) : x);
    asked.push({ title: o.title, rows: o.rows, message: v(o.message), detail: v(o.detail), choices: v(o.choices), toggle: o.toggle && { ...o.toggle } });
    return a;
  };
  return { app, be, toasts, asked, answers, revealed, project: app.project };
}

test('one dialog: the Export row, With video, then the three buttons', async () => {
  const { asked, answers, project } = setup();
  answers.push('cancel');
  assert.equal(await project.exportDialog(), false);
  assert.equal(asked.length, 1, 'no second question');
  const q = asked[0];
  assert.equal(q.title, 'Export funscripts');
  assert.equal(q.rows.length, 1);
  assert.equal(q.rows[0].label, 'Export');
  assert.deepEqual(q.rows[0].options.map((o) => o.label), ['As is', 'Only stroke', 'Device safe']);
  assert.deepEqual(q.rows[0].options.map((o) => o.tip), ['Every axis exactly as the editor plays it', 'The active axis alone; With video is off', 'Speed, spacing and range fit the device profile']);
  assert.deepEqual(q.choices.map((c) => [c.id, c.label]), [['next', 'Next to the video'], ['choose', 'Choose…'], ['cancel', 'Cancel']]);
  assert.equal(q.choices[0].kind, 'primary');
  assert.equal(q.toggle.label, 'With video');
  assert.ok(!q.toggle.disabled);
});

test('Device safe and Only one axis turn With video off and disable it; As is keeps it', async () => {
  const { app, asked, answers, project } = setup();
  app.settings.set('export.withVideo', true);
  answers.push({ id: 'cancel', row: 'safe' });
  await project.exportDialog();
  assert.equal(asked[0].toggle.disabled, true);
  assert.equal(asked[0].toggle.on, false);
  assert.match(asked[0].detail, /A pack never applies a device profile, so With video is off for Device safe\./);
  assert.match(asked[0].detail, /^Device safe exports every axis for the .* profile: speed capped at \d+ pos\/s/m);
  answers.push({ id: 'cancel', row: 'active' });
  await project.exportDialog();
  assert.equal(asked[1].toggle.disabled, true);
  assert.match(asked[1].detail, /so With video is off for Only stroke\./);
  answers.push({ id: 'cancel', row: 'all' });
  await project.exportDialog();
  assert.ok(!asked[2].toggle.disabled);
  assert.equal(asked[2].toggle.on, true, 'the remembered switch is back on As is');
});

test('the pick of the row decides what is written, and the toast shows the folder', async () => {
  const { be, toasts, answers, revealed, project } = setup();
  answers.push({ id: 'next', row: 'safe' });
  assert.equal(await project.exportDialog(), true);
  assert.ok(be.files.has('C:/videos/sample.funscript'));
  const t = toasts.at(-1);
  assert.match(t.msg, /\(.*\)/, 'the preset is named');
  assert.equal(t.opts.action?.label, 'Show in folder');
  assert.equal(t.opts.timeout, 10000);
  t.opts.action.run();
  assert.deepEqual(revealed, ['C:/videos/sample.funscript']);
});
