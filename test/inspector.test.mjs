// paw-igadz: the Inspector (timeline/InspectorPanel.svelte): for each kind what it shows and that its controls are the existing commands;
// every control of a run piece in it (the floating editor gone), in the piece's own shot; the project overview's counts and that a
// click on a count selects. The panel is rendered on a mock app (svelte/server: what it shows; no DOM here, so a click is the
// function its button calls); the store's run piece logic runs on a mock app with two tracked runs. Source checks remain only for
// what was deleted and for wiring no render can show; dev/inspector-check.mjs clicks each kind in the real window.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { numbersOf, overviewOf, ownOf } from '../src/features/timeline/inspect-facts.js';
import { inspectKind, touched, LANE_KIND, ORDER } from '../src/features/timeline/inspect.js';
import { modeItems, railMenu } from '../src/features/timeline/marks-menu.js';
import { second, grepSrc, docT } from './timeline-fixtures.mjs';
import { CASES } from './fusion-synth.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(new URL('../src/features/' + f, import.meta.url), 'utf8').replaceAll('\r\n', '\n');   // a checkout may have CRLF
const insp = read('timeline/InspectorPanel.svelte'), mc = read('timeline/MenuControls.svelte');
const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t <= t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };

let server, MA, ST, SA, SH, SEL, T, TC, TLC, render, Panel;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  SA = await server.ssrLoadModule('/src/features/timeline/shot-acts.js');
  SH = await server.ssrLoadModule('/src/lib/shown.svelte.js');
  SEL = await server.ssrLoadModule('/src/features/timeline/selection.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  TC = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
  TLC = (await server.ssrLoadModule('/src/features/timeline/commands.js')).default;
  ({ render } = await server.ssrLoadModule('svelte/server'));
  Panel = (await server.ssrLoadModule('/src/features/timeline/InspectorPanel.svelte')).default;
});
after(() => server?.close());

test('the kinds: an action and a cut are their own pages; a press on the Actions row names an action', () => {
  assert.deepEqual(ORDER, ['fx', 'mark', 'loop', 'cut', 'scene', 'run', 'range']);
  assert.equal(LANE_KIND.actions, 'mark');
  const none = { fx: null, mark: null, loop: null, cut: null, scene: -1, run: null, range: null };
  assert.equal(inspectKind(none, null), null, 'nothing: the project');
  assert.equal(inspectKind({ ...none, cut: 5000, scene: 1 }, null), 'cut');
  assert.equal(inspectKind({ ...none, mark: 'm1', scene: 1 }, 'scene'), 'scene', 'the last touched wins');
  assert.deepEqual(touched({ ...none, scene: 1 }, { ...none, scene: 1, run: 'rr1' }), ['run'], 'a run piece picked after a shot');
});

test('numbers from what plays, for a span: strokes, tempo, deepest, fastest, the points too fast; cached per script and span', () => {
  const s = [...saw(0, 4000, 500, 20, 80), { at: 4025, pos: 0 }];   // strokes at 120 u/s, then 800 u/s into 0
  const n = numbersOf(s, 0, 5000, 400);
  assert.deepEqual([n.strokes, n.deepest, Math.round(n.fastest), n.unreachable], [4, 0, 800, [4025]], 'four strokes of a second each, the last down included');
  assert.ok(n.spm > 0);
  assert.equal(numbersOf(s, 0, 5000, 400), n, 'the same script and span: the cached answer');
  assert.notEqual(numbersOf([...s], 0, 5000, 400), n, 'a new script (an edit): computed again');
  assert.deepEqual(numbersOf(s, 1000, 2000, 400).unreachable, [], 'only the span');
  assert.deepEqual(numbersOf([], 0, 1000), { strokes: 0, spm: null, deepest: null, fastest: null, unreachable: [] });
});

test('the overview: length, scripted share, the shots not tracked yet (cutaways left out), the points too fast', () => {
  const s = [...saw(0, 4000, 500, 20, 80), { at: 4025, pos: 0 }];
  const shots = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 8000 }, { start_ms: 8000, end_ms: 10000, cutaway: 'scene' }];
  const o = overviewOf(s, shots, 10000, 400);
  assert.deepEqual([o.dur, o.scripted, o.untracked, o.unreachable], [10000, 0.5, [1], [4025]]);
  assert.equal(o.strokes, 4);
  assert.equal(overviewOf(s, shots, 10000, 400), o, 'cached');
  assert.equal(overviewOf(s, [], 10000, 400).scripted, 0.4025, 'no shots: first to last point');
});

// ---- the panel on a mock app ----
const SHOTS3 = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 9000 }, { start_ms: 9000, end_ms: 12000 }];
function mock({ stroke = saw(0, 11800, 400, 10, 90), shots = SHOTS3, mode = 'track', ...doc } = {}) {
  const app = MA.createMockApp({ doc: { ...MA.sampleDoc(), axes: { stroke }, shots, marks: [], fx: [], loops: [], ...doc }, keys: false, commands: [TC, TLC] });
  app.doc.media = { ...app.doc.media, durationMs: 12000 }; app.toast = () => {};
  ST.bindApp?.(app); SEL.bindSelection(app); SH.shown.app = app;
  Object.assign(ST.tl, { shots: [], scene: -1, cut: null, fx: null, fxSel: [], mark: null, loop: null, rangeAsk: null, focus: null });
  app.setMode?.(mode);
  return app;
}
/** What the panel paints: its kind and its words (comments and tags stripped). */
function shown(app) {
  const h = render(Panel, { props: { app } }).body.replace(/<!--[^>]*-->/g, '');
  return { kind: h.match(/class="insp[^"]*" data-kind="([^"]+)"/)?.[1] ?? h.match(/data-kind="([^"]+)"/)?.[1], html: h, text: h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
}

test('nothing selected: the project: length, numbers, scripted share, the shots not tracked yet and the points too fast', () => {
  const pts = [...saw(0, 4800, 400, 10, 90), { at: 4830, pos: 50 }];   // shot 1 only; its last move far too fast
  const app = mock({ stroke: pts });
  const p = shown(app);
  assert.equal(p.kind, 'project');
  assert.match(p.text, /12 s/);
  assert.match(p.text, /42 % scripted/, 'shot 1 of 12 s');
  assert.match(p.text, /2 shots not tracked yet/);
  assert.match(p.text, /1 too fast/);
  const o = overviewOf(pts, app.doc.shots, 12000, 400);
  assert.deepEqual(o.untracked, [1, 2], 'the count a click selects (pickShots: the timeline selection, one at a time)');
});

test('"N too fast" selects only his own points: a run or an effect makes points his script does not have', () => {
  assert.deepEqual(ownOf([100, 200, 300], [{ at: 100, pos: 0 }, { at: 300, pos: 90 }]), [100, 300]);
  assert.deepEqual(ownOf([150], [{ at: 100, pos: 0 }]), [], 'none of them his: the button is disabled');
  const app = mock({ stroke: [...saw(0, 4800, 400, 10, 90), { at: 4830, pos: 50 }] });
  assert.doesNotMatch(shown(app).html, /data-testid="insp-unreachable"[^>]*disabled/, 'his fast point: the button selects it');
});

test('a shot: its span, frames, its menu\'s own items, the run that plays it, Track says what it tracks; none of it on Scenes', () => {
  const app = mock();
  ST.tl.shots = [1]; ST.tl.scene = 1;
  const p = shown(app);
  assert.equal(p.kind, 'scene');
  assert.match(p.text, /Shot 2 Static Fusion track 0:05\.000 – 0:09\.000/, 'the type its row shows, detected or his');
  assert.match(p.text, /4\.0 s · 120 frames/);
  for (const l of ['Camera', 'Cutaway', 'Ending', 'View', 'Angle']) assert.match(p.html, new RegExp(`role="group" aria-label="${l}"`), `a labeled row: ${l}`);
  const ids = (list) => list.flatMap((x) => (x.items ? ids(x.items) : x.separator ? [] : [x.id]));
  for (const id of ids(SA.shotItems(app, 1))) assert.match(p.html, new RegExp(`data-item="${id}"`), `nothing of the menu is left out: ${id}`);
  for (const id of ['type-static', 'xray']) assert.match(p.html, new RegExp(`data-item="${id}"`), id);
  assert.match(p.text, /Your own points play here/);
  assert.match(p.text, /Fusion track 0:05/, 'T takes the selected shot');
  app.doc.range = { t0: 1000, t1: 3000 };
  assert.match(shown(app).text, /Fusion track: the I-O range/, 'an I-O range set: T tracks it, and the button says so');
  app.doc.range = null;
  app.setMode('scenes');
  assert.doesNotMatch(shown(app).html, /insp-track-shot|insp-shot-run/, 'Scenes: no tracking here');
});

test('a shot\'s controls are its right-click menu\'s items: each one undo step through shot-acts.js', () => {
  const app = mock();
  const items = SA.shotItems(app, 1), row = (id, list = items) => list.flatMap((x) => [x, ...(x.items || [])]).find((x) => x.id === id);
  assert.ok(['type-static', 'cutawayMenu', 'ending', 'xray', 'angle'].every((id) => row(id)), 'type, cutaway, ending, X-ray, angle');
  const n0 = app.history.entries.length;
  row('type-static').run();
  assert.equal(app.doc.shots[1].type, 'static');
  row('xray').run();
  assert.ok((app.doc.shots[1].tags || []).some((t) => (t.id ?? t) === 'internal'), 'X-ray on');
  row('cut-scene').run();
  assert.equal(app.doc.shots[1].cutaway, 'scene');
  assert.equal(app.history.entries.length - n0, 3, 'one undo step each');
  assert.equal(SA.shotItems(app, 1).find((x) => x.id === 'type-static').checked, true, 'checked as it is now');
  assert.doesNotMatch(read('timeline/ScenesLane.svelte'), /const shotAct =/, 'no second copy of the actions in the Shots row');
});

test('a cut: both sides and its Join; a cut that is no longer one (a split or a merge undone) is no page of its own', () => {
  const app = mock();
  ST.tl.cut = 5000;
  let p = shown(app);
  assert.equal(p.kind, 'cut');
  assert.match(p.text, /Cut 0:05\.000/);
  assert.match(p.text, /Plays your points on both sides/);
  assert.match(p.text, /Join (none|\w+, tidy)/);
  ST.tl.cut = 7000;   // stale (the split that made it undone): 7 s is inside shot 2
  p = shown(app);
  assert.notEqual(p.kind, 'cut', 'not an empty "Cut 0:07.000" page');
  assert.equal(p.kind, 'project');
});

test('an action: its kind and span, a secondary\'s mode through the menu\'s setMode command', () => {
  const m = second('thigh', 1000, 3000, 'blend');
  const app = mock({ marks: [m] });
  ST.tl.mark = m.id;
  const p = shown(app);
  assert.equal(p.kind, 'mark');
  assert.match(p.text, /Secondary action 0:01\.000 – 0:03\.000 · 2\.0 s/);
  assert.match(p.text, /Blend Override Ignore/);
  const items = modeItems(app.doc.marks[0]);
  assert.deepEqual(railMenu({ marks: [m], dur: 5000 }, { id: m.id }, 1500, {}).filter((x) => x.type === 'radio').map((x) => x.args), items.map((x) => x.args), 'the right-click menu builds the same');
  const it = items.find((x) => x.label === 'Override');
  app.commands.run(it.cmd, it.args);   // what MenuControls' button does with a command item
  assert.equal(app.doc.marks[0].mode, 'override');
});

test('points picked with nothing on the timeline selected: how many, when, their positions; a selected shot keeps its page', () => {
  const app = mock();
  app.select([400, 800, 1200], 'stroke');
  let p = shown(app);
  assert.equal(p.kind, 'points');
  assert.match(p.text, /3 points stroke Edit 0:00\.400 – 0:01\.200 · 800 ms/);
  assert.match(p.text, /Position 10 to 90/);
  ST.tl.shots = [1]; ST.tl.scene = 1;
  assert.equal(shown(app).kind, 'scene');
  ST.tl.shots = []; ST.tl.scene = -1; app.select([]);
  assert.equal(shown(app).kind, 'project');
});

test('the Actions row mounts with a Track chip already there (before its first paint)', async () => {
  const app = mock({ marks: [{ id: 'a', kind: 'base', t0: 0, tag: 'HA1', path: { rw: 'c1', rp: 'penis', gw: 'c2', gp: 'hand' } }] });
  Object.defineProperty(T.trackingFor(app), 'actChips', { value: [{ key: 'a', id: 'a', act: 'base', part: 'hand', who: 'c2', t0: 0, t1: 12000 }] });
  app.settings.set('timeline.actionsExpanded', false);
  const Lane = (await server.ssrLoadModule('/src/features/timeline/ActionsLane.svelte')).default;
  assert.doesNotThrow(() => render(Lane, { props: { app } }).body);
});

test('a loop: its frames and passes, and where, in the head; the rest of its words once', () => {
  const app = mock({ loops: [{ id: 'l1', t0: 5000, t1: 6000 }] });
  ST.tl.loop = 'l1';
  const p = shown(app);
  assert.equal(p.kind, 'loop');
  assert.match(p.text, /^Loop 30 f × 1 Options… 0:05\.000 – 0:06\.000 · 1\.0 s · in shot 2 /);
  assert.doesNotMatch(p.text, /Loop of/);
});

test('an effect: its curve editor (FxEditor) on any tab, then its numbers', () => {
  for (const mode of ['track', 'refine']) {
    const app = mock({ fx: [{ id: 'fx1', kind: 'shape', t0: 2000, t1: 6000 }], mode });
    ST.tl.fx = 'fx1';
    const p = shown(app);
    assert.equal(p.kind, 'fx', mode);
    assert.match(p.text, /Reshape .*0:02\.000 – 0:06\.000/, mode);
    assert.match(p.html, /data-testid="insp-numbers"/);
  }
  assert.doesNotMatch(insp, /orgasm|tremor/i, 'schema-driven: FxEditor shows whatever an effect has');
});

// ---- a run piece: the store (two tracked runs, as test/run-select.test.mjs) ----
const sc = CASES.find((c) => c.id === 'handjob').make();
const CH = Object.fromEntries(Object.entries(sc.run.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const TS = CH[Object.keys(CH)[0]].map(([t]) => t);
const TAP = { id: 'tapnext_points', name: 'TAPNext++ (painted groups)', params: [] };
const RSHOTS = [{ start_ms: 0, end_ms: 6000, tags: ['handjob'] }, { start_ms: 6000, end_ms: 13000, tags: ['handjob'] }, { start_ms: 13000, end_ms: 19968, tags: ['handjob'] }];
const PTS = Array.from({ length: 76 }, (_, k) => ({ at: 100 + k * 260 + (k % 3) * 7, pos: k % 2 ? 85 - (k % 5) : 12 + (k % 4) }));
async function twoRuns() {
  const app = MA.createMockApp({ doc: { ...MA.sampleDoc(), axes: { stroke: [] }, ...docT(RSHOTS), ghosts: [], project: { path: 'C:/videos/insp.pawproj' } }, keys: false, commands: TC }), tr = T.trackingFor(app);
  ST.bindApp?.(app); SEL.bindSelection(app);
  Object.assign(ST.tl, { shots: [], scene: -1, cut: null });
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label) => (label === 'track' ? { result: { samples: TS.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 150)]), points: PTS, scenes: RSHOTS.map(({ start_ms, end_ms }) => ({ start_ms, end_ms, sign: 1 })), channels: CH, notes: [] } } : { canceled: true });
  app.toast = () => {};
  await tr.runsLoad;
  const A = (await tr.runTrack(TAP, { start: 0, end: 19968 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  const B = (await tr.runTrack(TAP, { start: 6000, end: 19968 }, { axis: 'auto' }, null, [])).run.id;
  return { app, tr, A, B };
}

test('a run piece silent over part of its length says where and why, as one readable line', async () => {
  const { app, tr, A } = await twoRuns();
  app.doc.marks = [{ id: 'm1', kind: 'base', t0: 0, tag: 'handjob' }, { id: 'm2', kind: 'base', t0: 2000, tag: 'spreading' }, { id: 'm3', kind: 'base', t0: 4000, tag: 'handjob' }];
  tr.rangeSel = tr.runRanges.find((r) => r.run === A).id;
  const why = shown(app).html.match(/data-testid="insp-run-why"[^>]*>(.*?)<\/p>/s)?.[1].replace(/<[^>]*>/g, '');
  assert.match(why || '', /^0:02\.000 [\u2013-] 0:04\.000: Held at the top because this part of the shot is tagged Spreading\. Use a run here to play it\.$/);
});

test('a selected run piece is edited in its own shot wherever the playhead is: Adjust, Detail, the band\'s facts, the direction', async () => {
  const { app, tr, A, B } = await twoRuns();
  const pa = tr.runRanges.find((r) => r.run === A);
  app.player.seek(16000);   // shot 3, where #2 plays
  assert.equal(tr.currentScene, 2);
  assert.equal(tr.editScene, 2, 'nothing selected: the playhead\'s shot, as before');
  assert.equal(tr.flipTarget?.r.id, B, 'and the direction is F\'s: the run that plays at the playhead');
  tr.rangeSel = pa.id;
  assert.equal(tr.editScene, 0, 'Adjust (DeriveStrip) and Detail (DetailChip) edit the piece\'s shot');
  assert.ok(tr.editTime >= pa.t0 && tr.editTime < Math.min(pa.t1, 6000), `the orgasm and the shaft note are read in it (${tr.editTime})`);
  const ft = tr.flipTarget;
  assert.equal(ft?.r.id, A, 'the direction button names #1');
  assert.equal(ft.i, 0, 'its shot 1');
  tr.flipScene(ft.i, ft.r);   // what the button runs
  assert.ok(tr.run(A).flips.includes(0), '#1 shot 1 flipped');
  assert.ok(!tr.run(B).flips.length, 'not the playhead\'s run');
  app.timelineSel.clear();
  assert.equal(tr.rangeSel, '', 'Esc / a clear drops the piece: the Inspector shows the project');
  assert.equal(tr.editScene, 2);
  const lane = read('tracking/TrackingLane.svelte');
  for (const f of ['tracking/DeriveStrip.svelte', 'tracking/DetailChip.svelte']) assert.match(read(f), /const i = \$derived\(tr\.editScene\)/, f);
  assert.match(lane, /const orgNow = \$derived\(modAt\(app\.doc\.fx, tr\.editTime, 'orgasm'\)\)/);
  assert.match(lane, /const playAt = \$derived\.by\(\(\) => \{ tr\.runs; return tr\.flipTarget; \}\)/);
  assert.match(lane, /onclick=\{flipShown\}/, 'the button flips the shot it names (F itself stays the playhead\'s)');
});

test('the floating run editor is gone: a double-click or "Open controls in the Inspector" selects the piece and shows the Inspector', () => {
  const strip = read('tracking/RunRangeStrip.svelte');
  assert.ok(!existsSync(new URL('../src/features/tracking/RunEditor.svelte', import.meta.url)), 'no stage overlay');
  assert.doesNotMatch(read('tracking/overlay.js'), /run-editor|RunEditor/);
  assert.deepEqual(grepSrc(/openRunEditor|runEdOpen|--runed-w/), [], 'its opener, its state and its stage inset went');
  assert.match(strip, /export function openPiece\(tr, r\) \{ selectPiece\(tr, r\); tr\.bandOpen = true; tr\.app\.showPanel\?\.\('timeline\.inspector'\); \}/);
  assert.match(strip, /export function selectPiece\(tr, r\) \{ selectRun\(\); tr\.rangeSel = r\.id; tr\.polSel = null; tr\.select\(r\.run\); \}/);
  assert.match(strip, /ondblclick=\{\(e\) => openAt\(e, r\)\}/, 'a double-click');
  assert.match(strip, /\{ label: 'Open controls in the Inspector', [^}]*run: \(\) => \{ openPiece\(tr, r\); goToShot\(tr, r, shot\); \} \}/, 'its menu item');
  assert.match(insp, /\{#each bar\.groups as g \(g\.key\)\}<div class="g" data-group=\{g\.key\}>.*\{@render g\.snip\('editor'\)\}<\/div>\{\/each\}/, 'the row\'s groups, one per line, with its label');
  assert.match(insp, /\{@render bar\.band\(\)\}/, 'the shot\'s band: Adjust, Detail, the orgasm');
});

test('MenuControls runs an item\'s own action (its run, else its command)', () => {
  assert.match(mc, /const go = \(it\) => \(it\.run \? it\.run\(\) : it\.cmd && app\.commands\.run\(it\.cmd, it\.args\)\)/);
});

test('the Range page paints: its title, live or off, the ladder\'s rows, the gaps in words', () => {
  const app = mock();
  ST.tl.rangeAsk = 1; ST.tl.rangeGaps = [{ row: { i: 1, kind: 'tease', why: 'no act', lo: 80, hi: 100, t0: 5000 } }];
  app.doc.finish = { ...app.doc.finish, autorange: true };
  const p = shown(app);
  assert.equal(p.kind, 'range');
  assert.match(p.text, /^Autorange Live The stroke plays through its bands Device Stroker Machine Defaults Ladder /);
  assert.match(p.text, /Gaps 1 shot without strokes Accept all/);
  ST.tl.rangeGaps = [];
});

test("the Range page: the envelope once per edit, only the piece lookup per playhead tick; Autorange's own setters", () => {
  assert.match(insp, /const env = \$derived\(kind === 'range' && app\.doc\.finish\?\.autorange \? \{ env: envOf\(app\), fades: fadesOf\(app\) \} : null\)/);
  const band = insp.slice(insp.indexOf('const band = $derived.by'), insp.indexOf('// ---- nothing'));
  assert.doesNotMatch(band, /envOf\(|fadesOf\(/, 'the per-tick part reads no whole-script work');
  assert.match(insp, /oncommit=\{\(v\) => setBandPiece\(app, band\.p, \{ strength: v \/ 100 \}, 'Range: strength'\)\}/);
  assert.match(insp, /oncommit=\{\(v\) => editFadeEnv\(app, f\.key, \{ share: v \/ 100 \}\)\}/);
});

test('interface text: one-line tooltips of 60 characters or less', () => {
  const src = [insp, mc].join('\n');
  const tips = [...src.matchAll(/\btip="([^"]*)"/g), ...src.matchAll(/\btip=\{[^}]*?'([^']+)'(?: : '([^']+)')?/g)].flatMap((m) => m.slice(1).filter(Boolean));
  assert.ok(tips.length >= 5);
  for (const t of tips) assert.ok(t.length <= 60 && !t.includes('\n'), t);
});
