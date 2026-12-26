// UI audit 2 batch B: a modifier's pickers (timeline/mod-menu.js through vite's SSR transform): which slots each kind has,
// one row per thing a modifier could play (no two alike, one name for its part), the 60 s guard, a push's own times, the
// throb's pulses in its three states, the penis read from the SAM run the modifier owns (no job). Synthetic runs only: no video, no GPU, no audio.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, MM, CF, CT, ST, TM;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  MM = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');
  CF = await server.ssrLoadModule('/src/features/timeline/commands-fx.js');
  CT = await server.ssrLoadModule('/src/features/timeline/commands-throb.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  TM = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
});
after(() => server?.close());

const ch = (t, v) => ({ t: Float64Array.from(t), v: Float32Array.from(v) });
/** A modifier's own SAM run (n 3) of the penis from a to b: its mask's area and length, a shaft pushed in from 3 s to 6 s. */
function samRun(mod, { a = 0, b = 10000 } = {}) {
  const t = []; for (let s = a; s <= b; s += 33) t.push(s);
  const inside = t.map((s) => (s < 3000 ? 0 : s > 6000 ? 1 : (s - 3000) / 3000));
  return { id: 'run3', n: 3, mod, tracker: 'sam2_mask', channels: { sem_c2_penis_area: ch(t, t.map(() => 0.02)), sem_c2_penis_alen: ch(t, t.map(() => 0.3)),
    sem_c2_penis_in: ch(t, inside), sem_c2_penis_in_conf: ch(t, t.map(() => 1)) } };
}
function mkApp(fx, runs = []) {
  const strokes = []; for (let t = 0; t <= 70000; t += 500) strokes.push({ at: t, pos: (t / 500) % 2 ? 90 : 10 });
  const app = MA.createMockApp({ doc: { axes: { stroke: strokes }, ...docT([{ start_ms: 0, end_ms: 70000, tags: ['solo'] }]), fx }, commands: [CF.default, CT.default], keys: false });
  const asked = [];
  app.toast = () => {};
  app.usage = { note: () => {} };
  app.tracking = { videoPath: 'C:/v.mp4', runs, runRanges: [], run: (id) => runs.find((r) => r.id === id) ?? null, noOf: (r) => String(r.n),
    job: async (kind, req) => { asked.push(req); return { result: {} }; } };
  ST.bindApp(app);
  return { app, asked };
}
const M = (id, kind, t0, t1, params = {}, o = {}) => ({ id, kind, t0, t1, params, ...o });
const labels = (items) => items.filter((i) => i.label).map((i) => i.label);

test('each kind shows only its own slots, in the menu as submenus with the choice in words', () => {
  const want = {
    orgasm: ['timing'], insertion: ['timing'], pullout: ['timing'], throbbing: ['pulses', 'strength'], winking: ['pulses', 'strength'],
    bumping: ['strength'], wriggle: ['strength'], flick: ['strength'], slap: ['strength'], tremolo: ['strength'], smooth: [], shape: [],
  };
  for (const [k, s] of Object.entries(want)) assert.deepEqual(MM.slotsOf(M('e', k, 0, 5000)), s, k);
  assert.deepEqual(MM.slotsOf(M('e', 'knotting', 0, 5000, { mode: 'single' })), ['timing'], 'a Tie');
  assert.deepEqual(MM.slotsOf(M('e', 'knotting', 0, 5000)), [], 'a Knotting (cycles)');
  const { app } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'even' })]);
  const subs = MM.modMenuItems(app, app.doc.fx[0]).filter((i) => i.items);
  // paw-bmlb6.5: look, strokes, what drives it; its strength is one of the numbers under Driven by
  assert.deepEqual(subs.map((i) => [i.label, i.detail]), [['Look', 'Heartbeat'], ['Which strokes', 'all'], ['Pulses from', 'Even beat · 90 bpm'], ['Driven by', 'Flat']]);
  assert.ok(subs[3].items.every((i) => i.detail === 'Flat' && i.items.some((x) => x.peek?.drive?.src === 'speed')), 'each number, its sources');
  const all = MM.modMenuItems(app, app.doc.fx[0]);
  assert.equal(all[0].label, 'Curve…');
  assert.ok(!all.some((i) => /^(Change|Delete)/.test(i.label ?? '') || i.section), 'no section, no Change, no Delete');
  assert.equal(all.at(-1).label, 'Mute');
  let opened = 0;
  const onRail = MM.modMenuItems(app, app.doc.fx[0], { curve: () => opened++ })[0];
  onRail.run();
  assert.equal(opened, 1, 'on the Actions row, Curve… opens the popover its double-click opens');
});

const rowsOf = (items) => items.map((i) => (i.separator ? '---' : i.section ? `[${i.section}]` : `${i.type === 'radio' ? (i.checked ? '(o) ' : '( ) ') : i.type === 'checkbox' ? (i.checked ? '[x] ' : '[ ] ') : ''}${i.label}${i.disabled ? ' (off)' : ''}`));
/** A menu asks one question: no two rows alike, one name for the part, no word of the insides. */
function clean(items) {
  const L = labels(items);
  assert.equal(new Set(L).size, L.length, L.join(' | '));
  assert.ok(!L.some((l) => /\bits (part|penis|balls|hole)\b|\bit again\b|Generated|Auto\b|Nothing tracked/i.test(l)), L.join(' | '));
  assert.ok(items.every((i) => !i.tip || i.tip.length <= 60), items.map((i) => i.tip).join(' | '));
}
const PEN = ['---', 'Track the penis…', 'Paint the penis by hand…'], AGAIN = ['---', 'Track the penis again…', 'Paint the penis by hand…'];

test('timing: one row per thing it could play, what plays checked; its own curve through timeline.fx.source, one undo step', () => {
  // a Tie over its own run: the run's times, or its own curve
  const { app } = mkApp([M('i', 'knotting', 2000, 8000, { mode: 'single' })], [samRun('i')]);
  const items = () => MM.driveItems(app, app.doc.fx[0], 'timing');
  assert.deepEqual(rowsOf(items()), ['(o) Times of #3 SAM · Top penis', '( ) Its own curve', ...AGAIN]);
  assert.equal(MM.slotInfo(app, app.doc.fx[0], 'timing').word, 'Times of #3 SAM · Top penis');
  clean(items());
  const n = app.history.entries.length;
  items().find((i) => i.label === 'Its own curve').run();
  assert.equal(app.doc.fx[0].src, 'none');
  assert.equal(app.history.entries.length, n + 1);
  assert.equal(app.history.undoLabel, 'Knotting: its own timing');
  assert.deepEqual(rowsOf(items()).slice(0, 2), ['( ) Times of #3 SAM · Top penis', '(o) Its own curve']);
  app.undo();
  assert.equal(app.doc.fx[0].src, undefined);
});

test('timing with nothing tracked: one row, then track or paint', () => {
  for (const [k, p, part, word] of [['knotting', { mode: 'single' }, 'penis', 'Its own curve'], ['insertion', { to: 0 }, 'penis', 'Its own curve'], ['orgasm', {}, 'balls', 'No spurts']]) {
    const { app } = mkApp([M('i', k, 2000, 8000, p)]), items = MM.driveItems(app, app.doc.fx[0], 'timing');
    assert.deepEqual(rowsOf(items), [`(o) ${word}`, '---', `Track the ${part}…`, `Paint the ${part} by hand…`], k);
    clean(items);
  }
});

test('a push over its run: its times, the strokes under it, its own curve; its own times keep the current fit', () => {
  const { app } = mkApp([M('i', 'insertion', 2000, 8000, { to: 0 })], [samRun('i')]);
  const rows = () => MM.driveItems(app, app.doc.fx[0], 'timing'), pick = (l) => rows().find((i) => i.label === l).run();
  assert.deepEqual(rowsOf(rows()), ['( ) Times of #3 SAM · Top penis', '(o) The strokes under it', '( ) Its own curve', ...AGAIN]);
  clean(rows());
  pick('Times of #3 SAM · Top penis');
  assert.deepEqual(app.doc.fx[0].src, { run: 'run3', ch: 'sem_c2_penis_in' });
  assert.equal(MM.slotInfo(app, app.doc.fx[0], 'timing').word, 'Times of #3 SAM · Top penis');
  const fit = CF.ownTiming(app, app.doc.fx[0]);
  app.commands.run('timeline.fx.timing', { id: 'i', own: true });   // as a drag of its handles stores them
  assert.deepEqual({ push: app.doc.fx[0].params.push, popAt: app.doc.fx[0].params.popAt }, fit);
  const l = rowsOf(rows());
  assert.deepEqual(l.slice(0, -3), ['( ) Times of #3 SAM · Top penis', '( ) The strokes under it', '( ) Its own curve', '(o) Its own times']);
  clean(rows());
  const n = app.history.entries.length;
  pick('The strokes under it');
  assert.equal(app.history.entries.length, n + 1, 'one step: its times go, the strokes play');
  assert.deepEqual([app.doc.fx[0].src, app.doc.fx[0].params], [undefined, { to: 0 }]);
  assert.equal(rows().find((i) => i.checked).label, 'The strokes under it');
});

const pulses = (app) => MM.driveItems(app, app.doc.fx[0], 'pulses'), info = (app) => MM.slotInfo(app, app.doc.fx[0], 'pulses');
test('pulses with nothing tracked: the beat or the penis, each once', () => {
  const { app } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'even' })]);
  assert.deepEqual(rowsOf(pulses(app)), ['(o) Even beat · 90 bpm', '[From the picture]', '( ) The penis', '[ ] Invert (off)', ...PEN]);
  clean(pulses(app));
  assert.deepEqual([info(app).word, info(app).say, MM.beatIdle(app, app.doc.fx[0])], ['Even beat · 90 bpm', 'One dip every 667 ms', '']);
  const w = mkApp([M('wk', 'winking', 1000, 8000, { beat: 'even' })]).app;
  assert.deepEqual(rowsOf(pulses(w)).slice(1), ['[From the picture]', '( ) The hole', '---', 'Paint the hole by hand…']);
  clean(pulses(w));
});

test('pulses from the picture: the beat period plays nothing and says so', () => {
  const tw = [2000, 3000, 4000, 5000].map((at) => ({ at, size: 20, end: 'small' }));
  const { app } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'mask' }, { mask: { t0: 1000, t1: 8000, twitches: tw } })]);
  assert.deepEqual(rowsOf(pulses(app)), ['( ) Even beat · 90 bpm', '[From the picture]', '(o) The penis', '[ ] Invert', ...PEN]);
  assert.deepEqual([info(app).label, info(app).word, info(app).say], ['Pulses from', 'The penis · 4 pulses', 'Each dip lands where it is smallest']);
  assert.equal(MM.beatIdle(app, app.doc.fx[0]), 'the pulses come from the picture');
  assert.ok(!MM.modMenuItems(app, app.doc.fx[0]).some((i) => i.label === 'Beat period from'));
});

test('its own run gives no pace: it is no source, and nothing says it is missing', () => {
  const { app } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'even' })], [samRun('th')]);
  assert.deepEqual(rowsOf(pulses(app)), ['(o) Even beat · 90 bpm', '[From the picture]', '( ) The penis', '( ) #3 SAM · Top penis', '[ ] Invert (off)', ...AGAIN]);
  clean(pulses(app));
});

test("a run that throbs: the even beat at its pace or at its own; what was stored still plays", () => {
  const run = samRun('th'), t = []; for (let s = 0; s <= 10000; s += 33) t.push(s);
  run.channels.sem_c2_penis_scale = ch(t, t.map((s) => 1 - 0.1 * Math.exp(-((((s % 800) - 400) / 80) ** 2))));
  const { app } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'even' })], [run]);
  const top = () => rowsOf(pulses(app)).filter((l) => /bpm|pace/.test(l)), pick = (l) => pulses(app).find((i) => i.label === l).run();
  assert.deepEqual(top(), ['( ) Even beat · 90 bpm', "[Even beat at a run's pace]", '(o) 76 bpm · #3 SAM · Top penis'], 'as it played before: the one run that fits');
  assert.equal(info(app).word, 'Even beat · 76 bpm, #3 SAM · Top penis');
  assert.equal(MM.beatIdle(app, app.doc.fx[0]), '#3 SAM · Top penis sets the pace');
  clean(pulses(app));
  const n = app.history.entries.length;
  pick('Even beat · 90 bpm');
  assert.equal(app.history.entries.length, n + 1);
  assert.equal(app.history.undoLabel, 'Throbbing: even beat');
  assert.deepEqual(top().map((l) => l.slice(0, 3)), ['(o)', '[Ev', '( )']);
  assert.equal(CF.trackedOf(app).list[0].params.period, 667);
  pick('76 bpm · #3 SAM · Top penis');
  assert.equal(app.history.undoLabel, 'Throbbing: even beat at the pace of run #3');
  assert.ok(Math.abs(CF.trackedOf(app).list[0].params.period - 800) < 20);
  assert.deepEqual(app.doc.fx[0].src, { run: 'run3', ch: 'sem_c2_penis_scale' });
});

test('a 61 s Throbbing: the penis is off with why, the word says the even beat plays; the strength lists what there is', () => {
  const { app } = mkApp([M('th', 'throbbing', 0, 61000, { beat: 'mask' })]);
  const pen = pulses(app).find((i) => i.label === 'The penis');
  assert.equal(pen.disabled, true);
  assert.equal(pen.tip, 'The SAM job runs on 60 s or less; split it to use it');
  assert.equal(MM.modMenuItems(app, app.doc.fx[0]).find((i) => i.label === 'Pulses from').detail, "Even beat: over the mask's 60 s limit");
  const st = MM.driveItems(app, app.doc.fx[0], 'strength');
  assert.ok(!st.some((i) => /^(Tracked parts|SAM runs)$/.test(i.section ?? '')), 'no empty section');
  clean(st);
  assert.ok(st.filter((i) => ['Penis', 'Balls', 'Knot', 'Anus', 'Slit', 'Stomach bulge', 'Neck bulge'].includes(i.label)).every((i) => i.disabled), 'the mask jobs over 60 s');
  assert.deepEqual(rowsOf(st).slice(-3), PEN);
});

test('call 2: a Throbbing that owns a SAM run plays its mask, no job of its own', async () => {
  const { app, asked } = mkApp([M('th', 'throbbing', 1000, 8000, { beat: 'mask' }, { src: { run: 'run3', ch: 'sem_c2_penis_scale' } })], [samRun('th')]);
  let items = MM.driveItems(app, app.doc.fx[0], 'pulses');
  assert.ok(items.some((i) => i.label === 'The penis · run #3'), labels(items).join(' | '));
  assert.ok(!items.some((i) => i.label === '#3 SAM · Top penis'), 'its own run is the penis, not listed twice');
  items.find((i) => i.label === 'The penis · run #3').run();
  assert.equal(app.doc.fx[0].params.maskFrom, 'run3:c2_penis');
  items = MM.driveItems(app, app.doc.fx[0], 'pulses');
  assert.equal(items.find((i) => i.label === 'The penis · run #3').checked, true);
  assert.deepEqual(TM.staleThrobs(app.doc.fx, (e) => !!e.params.maskFrom), [], 'it reads the run: no SAM job');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(asked.length, 0);
  // a new src: the penis is read from it (here none, so its own job again)
  app.commands.run('timeline.fx.source', { id: 'th', src: 'none' });
  assert.equal(app.doc.fx[0].params.maskFrom, undefined);
});
