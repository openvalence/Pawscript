// The guided tour (src/features/onboard/tour) in the real shell, in headless Edge with the fake tracker of dev/tour.html: a person's keys
// and mouse from Help › Take the tour to the published script; then what must not trap him: a closed project, undo, another order, a
// smaller window, no graphics card. Skipped unless E2E=1.   SHOTS=<folder>: a picture of every step; it also prints the seconds per step.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

describe('guided tour e2e', { skip: SKIP }, () => {
  let web, page;
  before(async () => { web = await serve('dev/tour.html'); });
  after(() => web?.close());

  const open = async (query = '', viewport = { width: 1600, height: 1000 }) => {
    await page?.close();
    page = await web.browser.newPage({ viewport });
    const errors = page.errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(web.base + 'dev/tour.html' + query, { timeout: 60000 });
    await page.waitForFunction(() => window.app?.project, null, { timeout: 60000 });
    await page.evaluate(() => { app.settings.set('onboard.asked', '99'); app.commands.run('help.tour'); });   // the setup was answered: its button starts the tour
    await at('play');
  };
  const at = (id, timeout = 15000) => page.waitForFunction((x) => document.querySelector('[data-testid="tour"]')?.dataset.step === x, id, { timeout });
  const said = () => page.locator('[data-testid="tour"]').innerText().then((t) => t.replace(/\s+/g, ' '));
  const click = (id) => page.locator(`[data-testid="tour-${id}"]`).click();
  const ring = () => page.waitForSelector('[data-testid="tour-ring"]', { timeout: 5000 });
  let shots = 0;
  const shot = async (name) => { if (!process.env.SHOTS) return; await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.SHOTS}/${String(++shots).padStart(2, '0')}-${name}.png` }); };
  /** Drag the brush over a part as a hand does (truth.json's strokes, joined so they make one part). */
  const paint = async (who) => {
    const pts = await page.evaluate((who) => {
      const v = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(), k = Math.min(v.width / truth.width, v.height / truth.height), w = truth.width * k, h = truth.height * k;
      const g = Object.values(truth.seeds[0].groups).find((x) => x.who === who);
      return g.strokes.flatMap((s, i) => (i % 2 ? [...s].reverse() : s)).map(([x, y]) => [v.x + (v.width - w) / 2 + x * w, v.y + (v.height - h) / 2 + y * h]);
    }, who);
    await page.mouse.move(...pts[0]);
    await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 4 });
    await page.mouse.up();
  };

  test('a person walks it: every step by its own key or control, to the published script', async () => {
    await open('?back=1');
    const t0 = Date.now(), times = [];
    let last = t0;
    const lap = (id) => { times.push(`${id} ${((Date.now() - last) / 1000).toFixed(1)}`); last = Date.now(); };
    const layout = () => page.evaluate(() => { const r = document.querySelector('[data-testid="video-stage"]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); });
    await ring(); await shot('play');
    const before = await layout();
    await page.keyboard.press('Space');
    await at('cuts', 20000); lap('play');
    assert.equal(await layout(), before, 'the panel moved nothing');
    await ring(); await shot('cuts');
    await page.locator('[data-command="track.detectScenes"]').first().click();
    await at('help'); lap('cuts');   // Detect still runs
    await shot('help');
    await page.keyboard.press('F1');
    await page.waitForSelector('[data-help-card]', { timeout: 60000 }); await shot('help-open');   // the first F1 reads the guide: on a busy PC the dev server takes its time
    await page.waitForTimeout(4000);
    assert.equal(await page.locator('[data-testid="tour"]').getAttribute('data-step'), 'help', 'it waits while he reads');
    await page.keyboard.press('Escape');
    await at('flow', 30000); lap('help');
    await ring(); await shot('flow');
    await page.locator('[data-command="track.flowPass"]').first().click();
    await page.waitForFunction(() => /%/.test(document.querySelector('[data-testid="tour"] [role="status"]')?.innerText || ''), null, { timeout: 5000 });
    await shot('flow-runs');
    await at('check', 60000); lap('flow');
    await ring(); await shot('check');
    await page.keyboard.press('Space');
    await at('flip', 20000); lap('check');
    assert.match(await said(), /Shot 2 is inverted/);
    assert.equal(await page.evaluate(() => app.player.playing), false);
    await ring(); await shot('flip');
    await page.keyboard.press('f');
    await at('top'); lap('flip');
    await ring(); await shot('top');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => /Drag over the rod/.test(document.querySelector('[data-testid="tour"]').innerText), null, { timeout: 5000 });
    await shot('top-tool');
    const typed = await page.evaluate(async () => { const M = await import('/src/features/onboard/tour/tour.svelte.js'), G = await import('/src/features/tracking/groups.js'); return { depth: (await import('/src/features/onboard/tour/steps.js')).CLIP.depth, ...Object.fromEntries(Object.entries(M.PARTS).map(([k, g]) => [k, [g.who === 'c1' ? '1' : '2', G.partWord(g.part)]])) }; });
    await paint('c2');
    await page.waitForFunction(() => /Name the part: point at the paint/.test(document.querySelector('[data-testid="tour"]').innerText), null, { timeout: 5000 });
    await shot('top-painted');
    await page.keyboard.press('Shift+A');
    await page.keyboard.type(typed.top[0]); await page.keyboard.type(typed.top[1], { delay: 40 });
    await shot('top-name');
    await page.keyboard.press('Enter');
    await at('bottom'); lap('top');
    await shot('bottom');
    await paint('c1');
    await page.keyboard.press('Shift+A');
    await page.keyboard.type(typed.bottom[0]); await page.keyboard.type(typed.bottom[1], { delay: 40 });
    await page.keyboard.press('Enter');
    await at('fuse'); lap('bottom');
    await ring(); await shot('fuse');
    await page.keyboard.press('t');
    await page.waitForTimeout(500); await shot('fuse-runs');
    await at('depth', 30000); lap('fuse');
    const req = await page.evaluate(() => __requests.filter((r) => r.cmd === 'track').at(-1));
    assert.equal(req.tracker, 'tapnext_points');
    assert.deepEqual([req.start_ms, req.end_ms], [0, 13167], 'only the shot he painted');
    assert.equal(req.groups.length, 2);
    await ring(); await shot('depth');
    const small = () => page.evaluate(() => { const p = app.script.filter((q) => q.at > 1000 && q.at < 5000).map((q) => q.pos); return Math.min(...p); });
    const low = await small();
    // the way to that button as a hand takes it: over the lanes, which scrub under the pointer outside of the tour
    const lane = await page.locator('[data-row="lanes"]').first().boundingBox();
    await page.mouse.move(lane.x + lane.width * 0.3, lane.y - 60); await page.mouse.move(lane.x + lane.width * 0.75, lane.y + lane.height / 2, { steps: 12 }); await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => app.player.playheadMs < 13167), 'the first shot stays');
    await page.locator('[data-testid="fuse-group"] button, button[data-testid="fuse-group"]').first().click();
    await page.waitForSelector('[data-testid="fuse-popover"]'); await page.waitForTimeout(400); await ring(); await shot('depth-open');
    await page.locator(`[data-testid="fuse-depth-${typed.depth}"] button, button[data-testid="fuse-depth-${typed.depth}"]`).first().click();
    await at('look'); lap('depth');
    console.log(`the small strokes go down to ${low} as fused, to ${await small()} with the depth of ${typed.depth}`);
    await ring(); await shot('look');
    await page.keyboard.press('Space');
    await at('mod', 20000); lap('look');
    await page.waitForTimeout(500); await ring(); await shot('mod');
    await page.locator('[data-look="slap/hips"] button').first().hover();
    await page.waitForTimeout(500); await shot('mod-try');
    await page.locator('[data-look="slap/hips"] button').first().click();
    await at('publish'); lap('mod');
    await shot('publish');
    await page.keyboard.press('Control+Alt+S');
    await at('end', 20000); lap('publish');
    await shot('end');
    assert.match(await said(), /Script published 3 shots, \d+ strokes/);
    assert.equal(await page.evaluate(() => !!app.player.hoverHold), false, 'the lanes scrub under the pointer again');
    assert.ok(await page.evaluate(() => [...be.files.keys()].some((k) => k.endsWith('Pawscript tour\\Pawscript sample.funscript'))), 'the script is beside the video');
    assert.deepEqual(await page.evaluate(() => app.settings.get('onboard.tour')), null);
    assert.deepEqual(page.errors, []);
    if (process.env.SHOTS) console.log(`seconds per step: ${times.join(', ')}; all ${((Date.now() - t0) / 1000).toFixed(0)}`);
  });

  test('a closed project: the panel leads back to the same step; a second tour is a folder of its own', async () => {
    await open();
    await click('skip'); await at('cuts');
    await page.evaluate(() => app.commands.run('file.close'));
    await page.waitForFunction(() => /project of the tour is closed/.test(document.querySelector('[data-testid="tour"]')?.innerText || ''), null, { timeout: 10000 });
    await shot('closed');
    await click('reopen');
    await at('cuts');
    await page.waitForFunction(() => /Detect the shots/.test(document.querySelector('[data-testid="tour"]')?.innerText || ''), null, { timeout: 10000 });
    await click('leave');
    assert.equal(await page.locator('[data-testid="tour"]').count(), 0);
    await page.evaluate(() => app.commands.run('help.tour'));   // goes on where it was
    await at('cuts');
    await page.evaluate(() => { app.commands.run('tabs.home'); });   // it waits behind the Projects page, whose row offers the tour
    await page.evaluate(() => app.commands.run('help.tour'));
    await at('cuts');
    assert.ok(await page.evaluate(() => !app.tabs.home && /Pawscript tour\\/.test(app.doc.media.path)), 'the same copy, not a second one');
    await page.evaluate(() => app.commands.run('help.tour'));   // one that shows: a fresh copy
    await at('play');
    assert.ok(await page.evaluate(() => /Pawscript tour 2/.test(app.doc.media.path)));
    assert.deepEqual(page.errors, []);
  });

  test('someone who scripts live action: the drawn clip opens with the switch off, and undo does not bring it back', async () => {
    await open('?storage&live');
    assert.equal(await page.evaluate(() => app.settings.get('onboard.scripts')), 'live');
    assert.deepEqual(await page.evaluate(() => [app.doc.liveAction, app.doc.shots.map((s) => s.type ?? null), app.history.canUndo]), [null, [null], false]);
    await page.keyboard.press('Control+z');
    assert.equal(await page.evaluate(() => app.doc.liveAction), null);
    await page.evaluate(() => localStorage.clear());
  });

  test('Pawscript closed in the middle: the next start has the tour where it was, one that was left stays away', async () => {
    await open('?storage');
    await click('skip'); await at('cuts');
    const video = await page.evaluate(() => app.doc.media.path);
    const again = async () => {   // a new window on the same settings; the in-memory files are gone, so the video is put there again
      await page.waitForTimeout(600);
      await page.goto(`${web.base}dev/tour.html?storage&there=${encodeURIComponent(video)}`, { timeout: 60000 });
      await page.waitForFunction(() => window.app?.project, null, { timeout: 60000 });
      await page.waitForTimeout(800);
    };
    await again();
    assert.match(await said(), /project of the tour is closed/);
    await click('leave');
    await again();
    assert.equal(await page.locator('[data-testid="tour"]').count(), 0);
  });

  test('another order, undo and Back trap nobody', async () => {
    await open();
    await page.waitForFunction(() => app.commands.enabled('track.flowPass'), null, { timeout: 10000 });
    await page.evaluate(() => app.commands.run('track.flowPass'));   // before the cuts
    await page.waitForFunction(() => app.script.length > 20, null, { timeout: 10000 });
    await click('skip'); await at('cuts');
    await click('skip'); await at('help'); await page.waitForFunction(() => app.doc.shots.length === 3, null, { timeout: 10000 });
    await click('skip'); await at('check');   // Detect ran for him; Flow track was there already
    await page.evaluate(() => app.commands.run('edit.undo'));   // Detect taken back
    await click('skip'); await at('flip');
    await click('back'); await at('check');
    await click('skip'); await at('flip'); await click('skip'); await at('top');
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(400);
    const inside = await page.evaluate(() => { const r = document.querySelector('[data-testid="tour"]').getBoundingClientRect(); return r.x >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
    assert.ok(inside, 'the panel stays in a small window');
    await shot('small');
    await page.evaluate(() => app.setMode('review'));
    await click('show');
    await page.waitForFunction(() => app.mode === 'track');
    assert.deepEqual(page.errors, []);
  });

  test('Skip while another job runs waits for it, then does the step: the shots, the script, both parts', async () => {
    await open('?slow=400&back=1');   // Detect takes 4 s, a track 5 s
    await page.waitForFunction(() => app.commands.enabled('track.detectScenes'), null, { timeout: 10000 });
    const state = () => page.evaluate(() => ({ shots: app.doc.shots.length, flow: __requests.filter((r) => r.tracker === 'flow_field').length, end: Math.max(0, ...app.script.map((p) => p.at)) }));
    await click('skip'); await at('cuts');
    await click('skip'); await at('help');
    await click('skip'); await at('flow');
    assert.equal((await state()).shots, 1, 'Detect still runs');
    await click('skip');
    await page.waitForFunction(() => /continues when the tracker is finished/.test(document.querySelector('[data-testid="tour"]').innerText), null, { timeout: 3000 });
    await shot('waits');
    await at('check', 30000);
    const s = await state();
    assert.deepEqual([s.shots, s.flow], [3, 1]);
    assert.ok(s.end > 26000, `a script to the last shot, not to ${s.end}`);
    await click('skip'); await at('flip');
    // he starts a track of his own again: flip, paint and the rest wait too
    await click('skip'); await at('top');
    await page.evaluate(() => app.commands.run('track.flowPass'));
    await page.waitForFunction(() => /%/.test(document.querySelector('[data-testid="tour"] [role="status"]')?.innerText || ''), null, { timeout: 5000 });
    await click('skip'); await at('bottom', 30000);
    await click('skip'); await at('fuse', 30000);
    await click('skip'); await at('depth', 60000);
    assert.equal(await page.evaluate(() => __requests.filter((r) => r.cmd === 'track').at(-1).groups.length), 2, 'both parts were painted');
    assert.deepEqual(page.errors, []);
  });

  test('Detect fails while Skip on Flow track waits for it: its step says why, and Skip goes on to a script', async () => {
    await open('?slow=400');
    await page.waitForFunction(() => app.commands.enabled('track.detectScenes'), null, { timeout: 10000 });
    await page.evaluate(() => { const f = be.sidecar; be.sidecar = async (r, o) => { const x = await f(r, o); return r.cmd === 'scenes' ? { ...x, result: null, error: 'The video could not be read.' } : x; }; });
    for (const id of ['cuts', 'help', 'flow']) { await click('skip'); await at(id); }
    await click('skip'); await at('cuts');
    await page.waitForSelector('[data-testid="tour-error"]', { timeout: 3000 });
    await click('skip'); await at('help'); await click('skip'); await at('flow');
    await click('skip'); await at('check', 30000);
    assert.ok(await page.evaluate(() => app.script.length > 20));
    assert.deepEqual(page.errors, []);
  });

  test('Skip pressed twice while Detect runs goes on, and Flow track still runs after it', async () => {
    await open('?slow=400&gpu=0');
    await page.waitForFunction(() => app.commands.enabled('track.detectScenes'), null, { timeout: 10000 });
    for (const id of ['cuts', 'help', 'flow']) { await click('skip'); await at(id); }
    await click('skip'); await click('skip'); await at('mod');
    await click('skip'); await at('publish', 30000);
    await click('skip'); await at('end', 30000);
    assert.match(await said(), /Script published 3 shots, \d\d+ strokes/);
    assert.deepEqual(page.errors, []);
  });

  test('F1 on the panel explains the tour beside it; the guide it opens is never under the panel', async () => {
    await open();
    await page.locator('[data-testid="tour"] .say').hover();
    await page.keyboard.press('F1');
    await page.waitForSelector('[data-help-card]');
    const lies = (sel) => page.evaluate((q) => { const [a, b] = ['[data-testid="tour"]', q].map((x) => document.querySelector(x).getBoundingClientRect()); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }, sel);
    assert.equal(await page.locator('[data-help-card]').getAttribute('data-topic'), 'commands#help/take-the-tour');
    assert.equal(await lies('[data-help-card]'), false, 'the card');
    await page.keyboard.press('F1');
    await page.waitForSelector('[data-panel="guide"]');
    await page.waitForTimeout(600); await shot('guide');
    assert.equal(await lies('[data-panel="guide"]'), false, 'the guide');
    assert.deepEqual(page.errors, []);
  });

  test('a video opened while the setup is up does not answer it: the Projects page still asks', async () => {
    await open();
    await click('leave');
    const up = () => page.evaluate(() => !!document.querySelector('[data-testid="setup"]')?.open);
    await page.evaluate(() => { app.settings.set('onboard.asked', ''); app.commands.run('tabs.home'); });
    await page.waitForFunction(() => document.querySelector('[data-testid="setup"]')?.open);
    await page.evaluate(async () => { const S = await import('/src/features/onboard/sample.js'); await app.tabs.open([await S.copyVideo(app, { name: 'Another' })]); });
    await page.waitForFunction(() => /Another/.test(app.doc.media?.path));
    await page.waitForTimeout(500);
    assert.deepEqual([await up(), await page.evaluate(() => app.settings.get('onboard.asked'))], [false, '']);
    await page.evaluate(() => app.commands.run('tabs.home'));
    await page.waitForFunction(() => document.querySelector('[data-testid="setup"]')?.open);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.deepEqual([await up(), await page.evaluate(() => app.settings.get('onboard.asked'))], [false, '0.3.1']);
    assert.deepEqual(page.errors, []);
  });

  test('Fusion track fails: the step says why in one sentence, and Skip goes on without it', async () => {
    await open('?fail=tapnext_points');
    await page.waitForFunction(() => app.commands.enabled('track.flowPass'), null, { timeout: 10000 });
    for (const id of ['cuts', 'help', 'flow', 'check', 'flip', 'top', 'bottom', 'fuse']) { await click('skip'); await at(id, 20000); }
    await page.keyboard.press('t');
    await page.waitForSelector('[data-testid="tour-error"]', { timeout: 10000 });
    assert.match(await said(), /This needs about 4 GB of graphics memory, and only 0\.7 GB can be used now\. Try again/);
    assert.doesNotMatch(await said(), /traceback|input size/);
    await shot('failed');
    await click('skip'); await at('mod');   // no new line to look at
    assert.equal(await page.locator('[data-testid="tour-error"]').count(), 0);
    assert.deepEqual(page.errors, []);
  });

  test('no card for Fusion track: eight steps, and it says why', async () => {
    await open('?gpu=0');
    await page.waitForFunction(() => /Step 1 of 8/.test(document.querySelector('[data-testid="tour"]')?.innerText || ''), null, { timeout: 10000 });
    await click('skip'); await at('cuts'); await click('skip'); await at('help'); await click('skip'); await at('flow');
    assert.match(await said(), /needs a supported graphics card/);
    await shot('nogpu');
    assert.deepEqual(await page.evaluate(async () => { const S = await import('/src/features/onboard/steps.js'); S.setHints(app.settings, true); await new Promise((r) => setTimeout(r, 100)); return document.querySelector('[data-testid="onboard-hint"]').dataset.step; }), 'flow', 'the hint after the tour names Flow track, not a paint for a T that is off');
    for (const id of ['check', 'flip', 'mod', 'publish', 'end']) { await click('skip'); await at(id, 20000).catch(async (e) => { throw new Error(`${id}: ${await said()}`, { cause: e }); }); }
    assert.match(await said(), /Script published/);
    assert.deepEqual(page.errors, []);
  });
});
