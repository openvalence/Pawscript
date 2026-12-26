// dev/guide-films.mjs -- the scripts of the guide's films, taken by dev/guide-motion.mjs (its class Stage is `s` here, dev/guide-sample.mjs
// is `g`). A film: {size: the window [w, h, pixels of the film per css px], settings, open: 'video' = the clip alone, as if it was
// never opened; false = nothing open, clip: another clip of dev/sample/make-clips.mjs than the sample, secs: [least, most], ready: what happens before the camera runs, run: what it sees}.

// ------------------------------------------------------------------ what a film starts from
/** The tracked project without its modifiers, anchors and Autorange: the strokes and nothing else. */
const plain = (s) => s.ev(() => app.transact('Without modifiers', () => {
  app.doc.marks = app.doc.marks.filter((m) => m.kind === 'base'); app.doc.fx = []; app.doc.finish = { ...app.doc.finish, autorange: false };
  app.doc.shots = app.doc.shots.map((x) => ({ ...x, anchors: [] })); app.doc.ghosts = app.doc.ghosts.filter((q) => q.source?.kind === 'tracker');
}));
/** The project as it is before anything was tracked: the shots and the painted parts stay (parts: false: not they). */
const untracked = async (s, { parts = true } = {}) => {
  await plain(s);
  await s.ev((parts) => {
    const tr = window.__pawDev.trackingFor(app);
    for (const r of [...tr.runs]) tr.removeRun(r.id);
    app.transact('Untracked', () => { app.doc.marks = []; app.doc.axes = { ...app.doc.axes, stroke: [] }; if (!parts) app.doc.shots = app.doc.shots.map((x) => ({ ...x, groups: [] })); });
  }, parts);
};
/** The shots, cut where the clip is cut (by: a cut some ms off). */
const cuts = (s, g, by = [0, 0]) => s.ev((cuts) => app.transact('Shots', () => { app.doc.shots = [0, ...cuts].map((t, i) => ({ start_ms: t, end_ms: cuts[i] ?? app.durationMs })); }), g.CLIP.cuts.map((t, i) => Math.round(t + by[i])));
/** The Characters cards of the Shots panel, closed. */
const fold = async (s) => { const b = s.page.getByRole('button', { name: /^Characters/i }).first(); if (await b.getAttribute('aria-expanded') === 'true') await b.click(); await s.wait(300); };
/** A clip with its shots and the quick pass over it. */
const passed = async (s, g) => {
  await cuts(s, g); await s.tracked();   // a new video is looked through first: the pass waits for that
  await s.cmd('track.flowPass'); await s.until(() => app.script.length > 20); await s.tracked();
};
const busy = () => window.__pawDev.trackingFor(app).busy;
const REST = (s) => s.put(s.w - 90, 120);   // the pointer out of the way: the black beside the picture
const QUIET = { 'tracking.dock.collapsed': true, 'tracking.blobs.labels': 'off', 'tracking.blobs.camera': false, 'tracking.shaftOverlay': false };   // the tracker's view without its words
const CLEAN = { 'lanes.ghosts': false };   // no suggested fill between the shots that are not tracked

// ------------------------------------------------------------------ the steps of the work: the film of one of them and the film of all of them
async function detect(s) {
  await s.click(s.page.getByRole('button', { name: /^Detect/ }));
  await s.until(busy); await s.wait(500);
  await s.roll(8);
  await s.tracked();
  await s.roll();
}
async function flow(s) {
  await s.click(s.page.getByRole('button', { name: 'Flow track' }));
  await s.until(busy);
  await s.tracked();
}
/** The parts of a shot, painted on its frame and named: Tab, the brush along the part, there and back in one go, Shift+A, who, the name, Enter.
 *  The picker is a drawing of a body: cut out. */
async function paint(s, parts, speed) {
  await s.key('Tab', 500);
  for (const p of parts) {
    await s.ev((r) => window.__pawDev.groupsFor(app).setRadius(r), p.who === 'c1' ? p.r * 1.45 : p.r);   // the sleeve in one go, without gaps between the rows
    const R = p.strokes.map((r, i) => (i % 2 ? r.toReversed() : r)), ends = p.who === 'c1' ? [...p.strokes.map((r) => r.at(-1)).toReversed(), ...p.strokes.map((r) => r[0])] : [];   // the sleeve: once around its two ends too
    const P = []; for (const q of [...R.flat(), ...ends]) P.push(await s.pic(...q));
    await s.trace(P, speed);
    await s.wait(450);
    s.cut();
    await s.key('Shift+A', 400);
    await s.key(p.who === 'c2' ? '2' : '1', 200); await s.type(p.part, 60); await s.wait(300); await s.key('Enter', 500); await s.quiet();
    await s.roll(); await s.wait(600);
  }
}
/** T: the points of the parts while it follows them, at `fast` times the speed, then the rest at `faster`; the finished line. */
async function track(s, fast, faster) {
  await s.key('t', 400);
  await s.until(() => { const tr = window.__pawDev.trackingFor(app); return tr.busy || tr.error; });
  s.cut();
  await s.until(() => { const tr = window.__pawDev.trackingFor(app); return !tr.busy || tr.live?.seen?.t?.length > 1; });
  if (!(await s.ev(busy))) await s.tracked();   // refused at once: its error
  await s.roll(fast);
  await s.until(() => { const tr = window.__pawDev.trackingFor(app); return !tr.busy || tr.live?.frames?.t?.length > 0; });
  await s.roll(faster);
  await s.tracked();
  await s.roll();
  await s.wait(900);
  s.cut(); await s.quiet(); await s.roll();
  await s.wait(200);
}

/** The word on the bar under the line, then where the depth comes from: as the tour does it. */
async function depth(s, from) {
  await s.click('[data-testid="fuse-group"]', { then: 450 });
  await s.click(`[data-testid="fuse-depth-${from}"]`, { then: 700 });
  await s.key('Escape', 100);
  await s.move([s.w - 90, 120]); await s.wait(300);
}

export const FILMS = {
  // all of it: a video opened, its shots found, the quick pass, two parts painted in one shot, that shot tracked, and it plays
  'loop-overview': {
    size: [1120, 700], open: 'video', secs: [18, 26],
    settings: { ...QUIET, ...CLEAN, 'tracking.groups.snap': true, 'tracking.groups.labels': 'all' },
    async ready(s) {
      await s.tab('track', { left: false, right: false, timeline: 320, without: ['timeline.overview'] });
      await s.tab('scenes', { left: true, right: false, timeline: 320 }); await fold(s); await s.quiet(); await s.put(500, 150);
    },
    async run(s, g) {
      const [t0, t1] = g.CLIP.shots[0], parts = g.PARTS[0];
      await s.wait(500);
      await detect(s); await s.wait(500);
      await flow(s); await s.wait(900);
      const L = await s.lane(), row = await s.row('timeline.scenes');
      await s.click([L.X((t0 + t1) / 2), row.cy], { then: 100 });
      s.cut();
      await REST(s);   // off the lane first: the playhead follows the pointer there
      await s.ev(() => app.layout.toggle('right', false)); await s.view_(t0, t1 - t0 + 500); await s.quiet(); await s.seek(parts[0].t); await s.wait(400); await s.put(...(await s.pic(0.2, 0.3)));
      await s.roll();
      await paint(s, parts, 1500);
      await s.key('Tab', 200);
      await track(s, 8, 12);
      await depth(s, 'pick'); await s.seek(t0 + 5000); await s.wait(300);
      await s.key('Space', 2400);
      s.poster();
      await s.wait(300);
      await s.ev(() => app.player.pause());
    },
  },
  // Fusion track on a painted shot: the points and the outlines while it works, the line, and it plays
  'loop-track': {
    size: [1040, 780], settings: { ...QUIET, ...CLEAN }, secs: [4, 17],
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[0];
      await untracked(s);
      await s.tab('track', { left: false, right: false, timeline: 300, without: ['timeline.overview'] });
      await s.seek(g.PARTS[0][0].t); await s.view_(t0, t1 - t0 + 500);
      const L = await s.lane(), row = await s.row('timeline.scenes');
      await s.click([L.X((t0 + t1) / 2), row.cy]);
      await s.ev(() => app.layout.toggle('right', false));   // a click on a shot opens the Inspector
      await REST(s);
    },
    async run(s, g) {
      await s.wait(500);
      await track(s, 6, 12);
      await depth(s, 'shaft'); await s.seek(g.CLIP.at.in); await s.wait(300);
      await s.key('Space', 1900);
      s.poster();
      await s.wait(900);
      await s.ev(() => app.player.pause());
    },
  },
  // Detect on a video that was never opened: the cuts come up on the Shots row
  'loop-detect': {
    size: [1040, 692], open: 'video',
    async ready(s) { await s.tab('scenes', { left: true, right: false, timeline: 300 }); await fold(s); await s.put(420, 120); },
    async run(s) { await s.wait(700); await detect(s); s.poster(); await s.wait(1400); },
  },
  // the quick pass over the whole video, nothing painted
  'loop-flow': {
    size: [1040, 692], open: 'video',
    async ready(s, g) {
      await s.tab('track', { left: false, right: false, timeline: 330 });
      await s.tab('scenes', { left: true, right: false, timeline: 330 }); await fold(s);
      await cuts(s, g);
      await s.quiet(); await s.put(420, 120);
    },
    async run(s) { await s.wait(700); await flow(s); s.poster(); await s.wait(1800); },
  },
  // the parts painted with the brush and named
  'loop-paint': {
    size: [1040, 692],
    settings: { 'tracking.groups.snap': true, 'tracking.groups.labels': 'all' },
    async ready(s, g) {
      await untracked(s, { parts: false });
      await s.tab('track', { left: false, right: false, timeline: 200, without: ['timeline.overview'] });
      await s.seek(g.PARTS[0][0].t); await s.view_(...g.CLIP.shots[0]);
      await s.put(...(await s.pic(0.2, 0.3)));
    },
    async run(s, g) { await s.wait(500); await paint(s, g.PARTS[0], 800); s.poster(); await s.wait(900); },
  },
  // the picture is deep and the line is high: F
  'loop-flip': {
    size: [1040, 692],
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: false, right: false, timeline: 330, without: ['timeline.overview'] });
      await s.seek(g.turnsIn(t0 + 1000, t1, 'deep')[1].t); await s.cmd('track.flipAtPlayhead');
      await s.view_(t0 - 300, 9000); await REST(s);
    },
    async run(s) {
      await s.wait(1600);
      await s.key('f', 400);
      s.poster();
      await s.wait(1800);
    },
  },
  // the rod is as far in as it goes and the line stays above 0: Alt+2 on that frame (a depth key works in the Track tab alone)
  'loop-anchor': {
    size: [1040, 692], settings: QUIET,
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[1];
      await plain(s);
      await s.ev(() => { const tr = window.__pawDev.trackingFor(app); tr.setFuse(1, { depth: 'pick' }, { run: tr.runs[0].id }); });
      await s.tab('track', { left: false, right: false, timeline: 330, without: ['timeline.overview'] });
      await s.seek(g.turnsIn(t0, t1, 'deep')[2].t); await s.view_(t0 - 300, 7000); await REST(s);
    },
    async run(s) {
      await s.wait(1300);
      await s.key('Alt+2', 400);
      s.poster();
      await s.wait(1900);
    },
  },
  // the red tick on the overview, its menu, the lane goes to the points, Alt+L slows them down
  'loop-review': {
    size: [1120, 700],
    async ready(s, g) {
      await plain(s);
      await s.tab('review', { left: true, right: false, timeline: 340 });
      const T = g.turnsIn(...g.CLIP.shots[2]).filter((q) => q.pos < 25 || q.pos > 75), k = T.findIndex((q, j) => j > 1 && q.pos > 75 && T[j + 1]?.pos < 25);
      s.bad = { was: T[k].t, at: T[k + 1].t - 50, pos: 98 };
      await s.ev((b) => { const S = app.script.filter((p) => Math.abs(p.at - b.was) >= 130); S.push({ at: b.at, pos: b.pos }); app.edit('Move points', 'stroke', S.sort((a, b) => a.at - b.at)); }, s.bad);
      await s.seek(0); await s.view_(0, 9000); await s.wait(1500); await s.put(500, 200);
    },
    async run(s, g) {
      const o = await s.row('timeline.overview'), L = await s.lane(), x = o.r - L.w + ((s.bad.at + 25) / g.CLIP.end) * L.w;
      await s.wait(700);
      await s.click([x + 1, o.b - 5], { button: 'right', then: 600 });
      await s.click(s.page.getByRole('menuitem', { name: /Select its points/ }), { then: 1100 });
      s.poster();
      await s.key('Alt+l', 1700);
    },
  },
  // strokes selected with a box, then S, Y, 0.6 makes them smaller and G moves them up
  'loop-refine': {
    size: [1040, 692],
    async ready(s, g) {
      const [t0] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: false, right: false, timeline: 340, without: ['timeline.overview'] });
      await s.seek(t0); await s.view_(t0 - 300, 6000); await REST(s);
    },
    async run(s, g) {
      const [t0] = g.CLIP.shots[1], L = await s.lane(), T = g.turnsIn(t0 + 300, t0 + 3300);
      await s.wait(500);
      await s.drag([[L.X(T[0].t - 200), L.y + 5], [L.X(T.at(-1).t + 200), L.y + L.h - 5]], { ms: 900 });
      await s.wait(400);
      await s.key('s'); await s.key('y'); await s.type('0.6', 160); await s.wait(500); await s.key('Enter');
      await s.wait(300);
      await s.key('g'); await s.move([s.x, s.y - 22], { ms: 700, bend: 0 }); await s.click();
      s.poster();
      await s.wait(800);
    },
  },
  // Commit with a note, then Publish: the script is beside the video
  'loop-publish': {
    size: [1040, 692], open: 'video',
    async ready(s, g) {
      await passed(s, g);
      await s.tab('review', { left: true, right: false });
      await s.seek(0); await s.view_(0, g.CLIP.end); await s.put(560, 300);
    },
    async run(s) {
      await s.wait(600);
      await s.key('Control+s', 900);
      await s.type('First draft, all shots checked', 55); await s.wait(400);
      await s.key('Enter', 1100);
      s.cut(); await s.quiet(); await s.roll();
      await s.key('Control+Alt+s', 900);
      s.poster();
      await s.wait(1900);
    },
  },
  // Shift+A over a shot, a few letters, Enter; then the end of the new action is dragged to where it stops in the picture
  'loop-actions': {
    size: [1040, 692], open: 'video',
    async ready(s, g) {
      await passed(s, g);
      await s.tab('track', { left: false, right: true, timeline: 330, without: ['timeline.overview'] });
      await s.seek(1000); await s.view_(0, 21000); await s.quiet(); await s.put(300, 120);
    },
    async run(s, g) {
      const L = await s.lane(), row = await s.row('timeline.scenes'), acts = await s.row('timeline.actions');
      await s.wait(500);
      await s.click([L.X(6000), row.cy], { then: 300 });
      await s.key('Shift+A', 600);
      await s.type('teas', 0); await s.wait(700);
      await s.key('Enter', 700);
      await s.drag([[L.X(g.CLIP.cuts[0]) - 2, acts.cy], [L.X(g.CLIP.at.in), acts.cy]], { ms: 1200, hold: 250 });
      s.poster();
      await s.wait(900);
    },
  },
  // the fusion pad's handle is dragged to the right and back, then the depth is taken from the visible part of the rod: the line follows
  'loop-mix': {
    size: [1040, 692], settings: QUIET,
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[1];
      await plain(s);
      await s.ev(() => { const tr = window.__pawDev.trackingFor(app), run = tr.runs[0].id; tr.setFuse(1, { depth: 'pick' }, { run }); });
      await s.tab('track', { left: false, right: false, timeline: 340, without: ['timeline.overview'] });
      await s.seek(t0 + 1500); await s.view_(t0 - 300, t1 - t0 + 300); await REST(s);
    },
    async run(s) {
      await s.wait(500);
      await s.click('[data-testid="fuse-group"]', { then: 500 });
      const pad = await s.at('[data-testid="fuse-standing-pad"] .dot');   // the handle rests where the automatic mix sits, at the left
      await s.move(pad); await s.wait(200);
      await s.down();
      await s.move([pad[0] + 86, pad[1] - 34], { ms: 1300 }); await s.wait(700);
      await s.move(pad, { ms: 1100 }); await s.wait(300);
      await s.up(); await s.wait(500);
      await s.click('[data-testid="fuse-depth-shaft"]', { then: 900 });
      s.poster();
      await s.wait(900);
    },
  },
  // the pointer goes near each burst, the arrow keys to its first frame, U puts a spurt there
  'loop-moments': {
    size: [1040, 692],
    async ready(s, g) {
      const b = g.CLIP.at.bursts;
      await plain(s);
      await s.tab('refine', { left: false, right: true, timeline: 320, without: ['timeline.overview'] });
      await s.seek(b[0] - 1200); await s.view_(b[0] - 1500, b.at(-1) - b[0] + 3500); await s.put(300, 120);
    },
    async run(s, g) {
      const L = await s.lane();
      await s.wait(400);
      for (const t of g.CLIP.at.bursts.slice(0, 3)) {
        await s.move([L.X(t - 2.5 * g.CLIP.frame), L.Y(70)]); await s.wait(200);
        await s.step(t);
        await s.key('u', 500);
      }
      s.poster();
      await s.wait(900);
    },
  },
  // the script plays on the small six-axis machine over the video
  'loop-machine': {
    size: [1040, 780],
    async ready(s, g) {
      const [t0] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('review', { left: false, right: false, timeline: 270, without: ['timeline.overview'] });
      await s.ev(() => { app.player.ui.sim || app.commands.run('video.sim'); app.player.ui.sr6 || app.commands.run('video.sr6'); app.settings.set('video.sr6view', { w: 320, fx: 0, fy: 1 }); });
      await s.seek(t0 + 8700); await s.view_(t0 + 7000, 7000); await s.put(560, 16);
    },
    async run(s) { await s.wait(300); await s.key('Space', 3200); s.poster(); await s.wait(1200); await s.ev(() => app.player.pause()); },
  },
  // the Projects page: a card pointed at plays, a click shows its details at the right
  'loop-library': {
    size: [1280, 800], open: false,
    async ready(s) {
      const dir = s.shelf().replace(/\\/g, '/');
      await s.ev(async (p) => { const S = JSON.parse(await app.backend.readText(p)); app.settings.set('recent', S.recent); app.settings.set('library', S.library); }, dir + '/library/seed.json');
      await s.wait(800); await s.click('[data-folder="recent"]'); await s.wait(3500); await s.put(420, 60);
    },
    async run(s) {
      const card = (i) => s.page.locator('[data-testid="project-card"]').nth(i);
      await s.wait(500);
      await s.move(card(1), { fx: 0.3, fy: 0.25 }); await s.move(card(1), { fx: 0.75, fy: 0.25, ms: 1500, bend: 0 }); await s.wait(300);
      await s.click(card(3), { fy: 0.25, then: 2600 });
      s.poster();
      await s.wait(700);
    },
  },
  // Ctrl+K, a word, Enter
  'loop-palette': {
    size: [1040, 692],
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: false, right: false, timeline: 320, without: ['timeline.overview'] });
      await s.seek(t0); await s.view_(t0 - 600, t1 - t0 + 1200); await REST(s);
    },
    async run(s) {
      await s.wait(500);
      await s.key('Control+k', 500);
      await s.type('autor'); await s.wait(700);
      s.poster();
      await s.key('Enter', 700);
      await s.wait(1200);
    },
  },
  // K splits the run at the playhead, then the piece under the playhead takes its strokes from another part
  'loop-split': {
    size: [1040, 692], settings: QUIET,
    async ready(s, g) {
      const [t0, t1] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('track', { left: false, right: false, timeline: 340, without: ['timeline.overview'] });
      await s.seek(g.CLIP.at.buildup[0]); await s.view_(t0 - 300, t1 - t0 + 600); await REST(s);
    },
    async run(s, g) {
      await s.wait(700);
      await s.key('k', 900);
      const L = await s.lane(), t = g.CLIP.at.buildup[0] + 2000;
      await s.move([L.X(t), L.Y(60)]); await s.move([L.X(t), L.y + L.h + 40], { bend: 0 });   // the playhead follows the pointer over the lane: into the second piece
      await s.click(s.page.locator('[data-testid="run-controls"]').getByText('Fused').first(), { then: 500 });
      const list = s.page.locator('[role="menuitemradio"], [role="option"], [role="menuitem"]').filter({ hasText: /drawn/ });
      await s.click(list.last(), { fx: 0.3, then: 900 });
      s.poster();
      await s.wait(900);
    },
  },
  // steps with Fold off, then on: from drawing to drawing (a clip on threes)
  'loop-fold': {
    size: [1120, 740], open: 'video', clip: 'drawn',
    async ready(s) {
      await s.cmd('track.flowPass'); await s.until(busy); await s.tracked();
      await s.tab('refine', { left: false, right: false, timeline: 320, without: ['timeline.overview'] });
      await s.cmd('lanes.toggleFold'); await s.wait(1000); await s.until(() => !window.__pawDev.trackingFor(app).busy); await s.wait(500); await s.cmd('lanes.toggleFold');   // the first time it reads the whole video
      await s.seek(2000); await s.view_(1800, 2400); await REST(s);
    },
    async run(s) {
      await s.wait(500);
      for (let i = 0; i < 6; i++) await s.key('ArrowRight', 200);
      await s.click('[data-command="lanes.toggleFold"]', { then: 700 });
      for (let i = 0; i < 10; i++) await s.key('ArrowRight', 220);
      s.poster();
      await s.wait(700);
    },
  },
  // Make loop: a loop whose last stroke is cut short gets its end bent to its start
  'loop-loop': {
    size: [1120, 740], open: 'video', clip: 'drawn',
    async ready(s) {
      await s.ev(() => app.transact('A script by hand', () => { app.doc.axes = { ...app.doc.axes, stroke: [...Array.from({ length: 19 }, (_, i) => ({ at: i * 500, pos: i % 2 ? 6 : 96 })), { at: 9500, pos: 6 }, { at: 9860, pos: 45 }] }; }));
      await s.tab('refine', { left: false, right: false, timeline: 340, without: ['timeline.overview'] });
      await s.seek(8500); await s.view_(7000, 3000); await REST(s);
    },
    async run(s) {
      await s.wait(900);
      await s.click('[data-testid="make-loop"]', { then: 700 });
      s.poster();
      await s.wait(1600);
    },
  },
  // a tab dragged to the edge of another area, then the line between two areas
  'loop-panels': {
    size: [1120, 700],
    async ready(s, g) { await plain(s); await s.tab('refine', { left: false, right: true, timeline: 300 }); await s.seek(g.PARTS[1][0].t); await s.view_(0, g.CLIP.end); await s.put(500, 330); },
    async run(s) {
      const V = await s.box('[data-area="video"]');
      await s.wait(500);
      await s.move(s.page.locator('[role="tab"][aria-label="Points"], [role="tab"]:has-text("Points")').first()); await s.wait(250);
      await s.down();
      await s.move([V.x + 30, V.cy], { ms: 1100 }); await s.wait(500);
      await s.up(); await s.wait(700);
      s.poster();
      const N = await s.box('[data-area="video"]');   // it made room: the line at its left is the one between the two
      await s.drag([[N.x - 1, N.cy], [N.x - 90, N.cy]], { ms: 900 });
      await s.wait(700);
    },
  },
  // a look dragged from the panel onto a shot, then one of its handles
  'loop-modifier': {
    size: [1120, 700],
    async ready(s, g) {
      const [t0] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: true, timeline: 380 }); await s.ev(() => app.showPanel('timeline.library')); await s.wait(400);
      await s.page.locator('.tile[data-look="slap/hips"]').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await s.seek(t0 + 500); await s.view_(t0 - 300, 5200);
      await s.put(300, 300);
    },
    async run(s, g) {
      const L = await s.lane();
      await s.wait(400);
      await s.move('.tile[data-look="slap/hips"] .look-hit');
      await s.wait(200);
      await s.down();
      await s.move([L.X(g.CLIP.shots[1][0] + 2200), L.Y(45)], { ms: 1000 });
      await s.wait(500);
      await s.up();
      await s.wait(700);
      const h = await s.handle('bounce');
      await s.move(h);
      await s.down();
      await s.move([h[0], h[1] - 34], { ms: 1100, bend: 0 });
      await s.wait(250);
      await s.up();
      s.poster();
      await s.wait(900);
    },
  },
  // the deep edge of a band goes down on the lane and the strokes with it
  'loop-autorange': {
    size: [1040, 692],
    async ready(s, g) {
      const [t0, t1] = g.CLIP.at.buildup;
      await plain(s);
      await s.ev((t0) => app.transact('A shallow band', () => { app.doc.finish = { ...app.doc.finish, autorange: true }; app.doc.marks = app.doc.marks.map((m) => (m.t0 === t0 ? { ...m, range: { lo: 45, hi: 100, lo1: 45, hi1: 100 } } : m)); }), t0);
      await s.tab('refine', { timeline: 390 });
      await s.seek(t0); await s.view_(t0 - 1500, t1 - t0 + 1800);
      const b = await s.box('[data-area="timeline"]');
      await s.crop(0, b.y, s.w, b.h);
      await s.put(620, b.y + 18);
    },
    async run(s, g) {
      const [t0, t1] = g.CLIP.at.buildup, t = (t0 + t1) / 2, L = await s.lane();
      await s.wait(900);
      const e = await s.edge('lo', t);
      await s.move(e);
      await s.down();
      await s.move([e[0] + 6, L.Y(3)], { ms: 1800, bend: 0 });
      await s.wait(300);
      await s.up();
      s.poster();
      await s.wait(1300);
    },
  },
  // a cut some frames late: its grip on the Shots row dragged to the first frame of the new picture
  'loop-cut': {
    size: [1040, 692], open: 'video',
    async ready(s, g) {
      const t = g.CLIP.cuts[0];
      await cuts(s, g, [8 * g.CLIP.frame, 0]);
      await s.tab('scenes', { left: false, right: false, timeline: 300 });
      await s.seek(t + 8 * g.CLIP.frame); await s.view_(t - 500, 1200); await s.quiet(); await REST(s);
    },
    async run(s, g) {
      const row = await s.row('timeline.scenes'), t = g.CLIP.cuts[0], v = { s: t - 500, n: 1200 }, x0 = 104, X = (q) => x0 + ((q - v.s) / v.n) * (row.r - x0);
      await s.wait(700);
      await s.drag([[X(t + 8 * g.CLIP.frame), row.cy], [X(t), row.cy]], { ms: 1500, hold: 300 });
      s.poster();
      await s.wait(1300);
    },
  },
  // L at both ends of one pass of a drawn loop, then Ctrl+L: its strokes over all the passes
  'loop-tile': {
    size: [1040, 692], open: 'video', clip: 'drawn',
    async ready(s) {
      await s.ev(() => app.transact('One pass by hand', () => { app.doc.loops = []; app.doc.axes = { ...app.doc.axes, stroke: [{ at: 1000, pos: 96 }, { at: 1500, pos: 6 }, { at: 2000, pos: 96 }] }; }));
      await s.tab('refine', { left: false, right: false, timeline: 330, without: ['timeline.overview'] });
      await s.view_(700, 5000); await s.seek(1000);
      await s.ev(() => { app.doc.range = { t0: 1000, t1: 10000 }; }); await REST(s);
    },
    async run(s) {
      const L = await s.lane();
      await s.wait(400);
      await s.move([L.X(1000) + 3, L.Y(30)]); await s.key('l', 500);
      await s.move([L.X(2000) + 3, L.Y(30)]); await s.key('l', 900);
      await s.move([L.X(1500), L.Y(60)]); await s.wait(300);   // into the pass: it is the loop under the playhead
      await s.key('Control+l', 300);
      await s.until(() => app.script.length > 9); await s.wait(700);
      s.poster();
      await s.wait(900);
      await s.ev(() => app.player.pause());
    },
  },
  // Transform: a tool's card, its factor dragged with the line drawn beside the strokes, Apply
  'loop-transform': {
    size: [1120, 780],
    async ready(s, g) {
      const [t0] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: false, right: true, timeline: 290, without: ['timeline.overview'] }); await s.ev(() => app.showPanel('inspector.tools'));
      await s.ev((T) => app.select(app.script.filter((p) => p.at > T[0] && p.at < T[1]).map((p) => p.at)), [t0 + 300, t0 + 3400]);
      await s.seek(t0 + 500); await s.view_(t0 - 300, 5000); await s.put(300, 120);
    },
    async run(s) {
      await s.wait(400);
      await s.click('[data-testid="tool-row-ampScale"], [data-testid^="tool-row-"]:has-text("Scale amplitude")', { then: 700 });
      const card = s.page.locator('[data-testid^="tool-"][role="group"]').first(), bar = card.getByLabel('factor').first();   // a number is dragged sideways
      const [x, y] = await s.at(bar);
      await s.drag([[x, y], [x - 150, y]], { ms: 1200, hold: 300 });
      s.poster();
      await s.wait(500);
      await s.click(card.getByRole('button', { name: /^Apply/ }).first(), { then: 1200 });
    },
  },
  // F1 over a button, then over another: its card opens beside it (taken last, from the final version)
  'loop-help': {
    size: [1120, 740],
    async ready(s, g) {
      const [t0] = g.CLIP.shots[1];
      await plain(s);
      await s.tab('refine', { left: false, right: false, timeline: 320, without: ['timeline.overview'] });
      await s.seek(t0 + 500); await s.view_(t0 - 300, 9000); await s.put(700, 300);
    },
    async run(s) {
      await s.wait(500);
      await s.move('[data-btn="track"]'); await s.wait(250);
      await s.key('F1'); await s.page.locator('[data-testid="help-card"]').waitFor(); await s.wait(2300);
      s.poster();
      await s.key('Escape', 400);
      await s.move('[data-command="lanes.toggleFold"]'); await s.wait(250);
      await s.key('F1', 2400);
      await s.key('Escape', 300);
    },
  },
  // Help, Take the tour: the first steps, each done as it says (taken last, from the final version)
  'loop-tour': {
    size: [1120, 740], open: false, secs: [8, 22],
    async ready(s) {
      await s.ev((dir) => {   // the tour's copy goes where the other films' files are, not to the Videos folder of this PC
        const be = app.backend, stat = be.stat?.bind(be);
        be.stat = async (p) => (/[\\/](Videos|Documents)$/.test(p) ? null : stat(p)); be.openDialog = async () => dir;
      }, s.dir);
      await s.cmd('help.tour'); await s.page.locator('[data-testid="tour"]').waitFor({ timeout: 60000 });
      await s.until(() => app.player.ready); await s.wait(2500); await fold(s); await s.quiet(); await s.put(470, 150);
    },
    async run(s) {
      const step = (id) => s.until((id) => document.querySelector('[data-testid="tour"]')?.dataset.step === id, id);
      await s.wait(1200);
      await s.key('Space', 300);
      await s.page.locator('[data-testid="tour-next"]').waitFor(); await s.key('Space', 400);
      if (await s.ev(() => document.querySelector('[data-testid="tour"]').dataset.step === 'play')) await s.click('[data-testid="tour-next"]');
      await step('cuts');
      await s.wait(500);
      await s.click('[data-command="track.detectScenes"]');
      await step('help'); await s.wait(700);
      await s.move(s.page.getByRole('button', { name: 'Flow track' }).first()); await s.wait(200);
      await s.key('F1', 2300);
      s.poster();
      await s.key('Escape', 500);
      await s.roll(8);
      await step('flow');
      await s.roll(); await s.wait(1500);
    },
  },
};
