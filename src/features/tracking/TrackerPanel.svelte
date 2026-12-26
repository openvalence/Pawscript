<script>
  // The tracker panel (left dock, Track tab), paw-r73w in order of use: the running job / errors, the runs (ghosts) with Bake / Flip / export (paw-x7w7: a run plays live; Bake makes it permanent); the Details fold remembered (folds.js).
  // call 7: Cuts and Grid points live in the cog beside Track (TrackMenu); Track ROI always runs SAM. Trails live in the video's View menu, the
  // next run's stroke axis beside the axis tool on the video (TrackingOverlay), the groups in the Groups paint tool.
  // paw-p8o2: the shot's Adjust (Fusion on top) lives only in the shot's band, drawn in the Inspector's run piece (paw-igadz, its Adjust).
  // Track / Track ROI / Cancel / the range live on the shot chips, the Tracker row, the status bar and their keys (T, Ctrl+T,
  // Esc, I / O). Scenes (detect / describe / loop, their options) are the Scenes panel (ScenesPanel.svelte); span labels
  // come from the timeline at Track time (read.js tagSpansOf). All state is trackingFor(app).
  import Icon from '../../ui/kit/Icon.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import ProgressBar from '../../ui/kit/ProgressBar.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import ToggleButton from '../../ui/kit/ToggleButton.svelte';
  import { refToggle, REF_SERIES } from '../../lib/analyze/refdiff.js';
  import ColorSwatch from '../../ui/kit/ColorSwatch.svelte';
  import { SERIES } from '../../ui/kit/tokens.js';
  import { removeRef } from '../lanes/commands.js';
  import { decisionsOf, candidateRows, decisionLines, inputLine, modelLines, primaryHow, sceneGroups, relParse, relLabel } from '../../lib/runs-channel.js';
  import Section from '../../ui/kit/Section.svelte';
  import Badge from '../../ui/kit/Badge.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { cmd } from '../../app/cmd.js';
  import { fmtDuration } from '../../lib/time-format.js';
  import { countText, shownDone } from '../../lib/progress.js';
  import { sceneAt, colorKey } from '../../lib/runs.js';
  import { playheadFrameStart } from '../../lib/lane.js';
  import { fmtTime } from '../../lib/funscript.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { panelGhosts, groupRuns, rowShot, shotBar, playsText, playsShots, scoreWord, dirWords, fusionWord } from './runs-panel.js';
  import { shotCamera } from '../timeline/shotlist.js';
  import { ctlLog } from '../../app/ctl-log.js';
  import { foldOpen, setFold } from './folds.js';
  import { trackingFor } from './tracking.svelte.js';
  import { wholeFrame } from './track-store.svelte.js';
  import { whoName, partLabel } from './groups.js';
  import { heldText, heldScenes } from '../../lib/held.js';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);   // app never changes for a mounted panel / lane / overlay
  tr.ensureListed();

  const f = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '–' : (+x).toFixed(d));
  const key = (id) => app.commands.keysFor(id)?.[0] || '';
  /** The camera at run scene i's middle (shotlist.js shotCamera), for the why panel. */
  const camAt = (run, i) => { const s = run.scenes?.[i], m = s && (s.start_ms + s.end_ms) / 2, sh = s && tr.scenes[sceneAt(tr.scenes, m)]; return sh ? shotCamera(sh) : null; };
  const range = $derived(app.doc.range);
  const working = $derived(['track', 'scenes', 'describe', 'loop', 'camera'].includes(tr.busy));
  // elapsed time of the running job (a hung describe must be visible)
  let now = $state(Date.now());
  $effect(() => { if (!tr.startedAt) return; now = Date.now(); const iv = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(iv); });
  const elapsed = $derived(tr.startedAt ? Math.max(0, Math.round((now - tr.startedAt) / 1000)) : 0);
  const mmss = (s) => fmtDuration(s * 1000);
  // '43 % · 1:20 left', or before the first frame the sidecar's latest stderr line / stage (lib/progress.js progressText)
  const jobState = $derived(tr.progressLabel);
  // paw-rnv1: the run's characters drawn on twos / threes (lib/held.js), per run scene, in plain words
  const heldTip = (run, held) => 'Characters drawn on twos or threes\nFound from the painted parts\' own tracks\n' + held.map((s) => (run.scenes?.length > 1 ? `run shot ${s.k + 1}: ` : '') + heldText(s.chars, (w) => (w.startsWith('sem_') ? partLabel(w.slice(4)) : whoName(w)))).join('\n') + '\nRetimed to one sample per drawing\nAdjust › Drawings switches it per shot';
  const CAM_TIP = 'Moves with the whole picture (whole-frame optical flow)\nLikely follows the camera (pan, zoom, shake), not the part\nRe-track with points on the part and a stroke axis\nOr with a tighter box';
  const camText = (cm) => !cm ? 'not checked' : cm.pending ? 'checking…' : cm.error ? 'check failed: ' + cm.error : cm.skipped ? 'skipped: ' + cm.skipped
    : `${cm.flag ? 'follows it' : 'independent'} · r ${f(cm.score)} · ${Math.round(cm.together * 100)} % together`;
  // no trackers because listing failed: one inline message (with Retry) under the Tracker heading, not a second raw copy below
  const listError = $derived(!tr.trackers.length && tr.busy !== 'list' && tr.error ? tr.error : '');
  const busyText = { track: 'Tracking', scenes: 'Detecting shots', describe: 'Describing', loop: 'Looking for a loop', camera: 'Checking camera motion' };
  // paw-mwzp.2 (D12): the runs grouped by shot (default) or by tracker (runs-panel.js). Off "every shot": the current shot's
  // group and the selected run's; the reference is its own last group
  const GROUP_OPTIONS = [{ value: 'shot', label: 'by shot', tip: 'One group per shot, with who plays where in it' }, { value: 'tracker', label: 'by tracker', tip: 'One group per tracker' }];
  const allRuns = $derived(app.settings.get('tracking.runsEvery') === true);   // paw-m477k: kept (settings), like by shot / by tracker
  const by = $derived(app.settings.get('tracking.runsGroup') === 'tracker' ? 'tracker' : 'shot');
  const curScene = $derived(tr.currentScene);
  const REF_PALETTE = SERIES.filter((s) => REF_SERIES.includes(s.key));   // paw-hci9m: the colors a reference takes
  /** paw-m477k: the colors run id may take: its own and those no other run, reference or the script uses (tracking freeColors). */
  const runPalette = (id) => { const free = new Set(tr.freeColors(id).map(colorKey)); return SERIES.filter((s) => free.has(s.key)); };
  const ghosts = $derived(panelGhosts(tr.ghosts).filter((g) => g.source?.kind !== 'reference'));   // the runs (the reference is listed apart)
  const view = $derived(groupRuns({ ghosts: panelGhosts(tr.ghosts), scenes: tr.scenes, by, every: allRuns, cur: curScene, selectedId: tr.selectedId, trackerOf: (g) => tr.run(g.id)?.name || '' }));
  const runGroups = $derived(view.groups.filter((g) => g.kind !== 'ref'));
  // the selected run's actions (and Details) sit under one row: the group it was clicked in, else the first that lists it
  let actKey = $state('');
  const actGroup = $derived.by(() => { const has = (g) => g.runs.some((r) => r.id === tr.selectedId); return (view.groups.find((g) => g.key === actKey && has(g)) || view.groups.find(has))?.key ?? ''; });
  const detailsOpen = $derived(foldOpen(app, 'run'));
  /** A row click selects the run (only selects: Adjust stays on the range under the playhead, deriveRun); a second click deselects. */
  function pick(grp, g) {
    if (g.id === tr.selectedId && grp.key === actGroup) { tr.select(''); return; }
    actKey = grp.key;
    tr.select(g.id);
  }
  // the menus: a command's entry grays when it cannot run, its reason in the tooltip
  const entry = (label, id, extra = {}) => ({ label, disabled: !app.commands.enabled(id), tip: app.commands.whyNot(id) || undefined, run: () => app.commands.run(id), ...extra });
  const origName = $derived(tr.videoPath ? tr.videoPath.split(/[\/]/).pop().replace(/\.[^.]+$/, '') : 'the original');
  const overwriteEntry = (g, label) => ({ label, help: 'tracking-reference#the-tracking-panel/replace-the-original-funscript-with-this-run', disabled: !!tr.exportBlock(g) || tr.locked, run: () => tr.exportOverwrite(g.id) });
  function rowMenu(e, g) {
    const over = tr.replaces && g.source?.kind !== 'reference';
    showContextMenu(e.currentTarget, [
      entry('Export this run alone…', 'track.export', { help: 'tracking-reference#the-tracking-panel/export-this-run-alone' }),
      ...(over ? [overwriteEntry(g, 'Replace the original .funscript with this run…')] : []),
      ...(g.source?.kind === 'reference' || g.source?.derived ? [] : [splitEntry(g)]),
      ...(g.pinned || g.source?.derived ? [] : [{ separator: true }, { label: 'Remove', help: g.source?.kind === 'reference' ? 'tracking-reference#the-tracking-panel/remove-this-reference' : 'tracking-reference#the-tracking-panel/remove-this-run', run: () => (g.source?.kind === 'reference' ? removeRef(app, g.id) : tr.removeRun(g.id)) }]),
    ]);
  }
  /** paw-m477k: Split this run at the playhead (K splits the one playing there); grayed with the reason. */
  function splitEntry(g) {
    const why = tr.splitPoint(g.id, playheadFrameStart(app.player)).why || '';
    return { label: 'Split at the playhead', help: 'tracking-reference#direction-anchors-and-depth/split', shortcut: key('track.splitRun') || undefined, disabled: !!why, tip: why || undefined, run: () => tr.splitRun(g.id, playheadFrameStart(app.player)) };
  }
  function exportMenu(e) {
    const g = tr.selectedGhost, run = g && tr.run(g.id), alone = !!run && g.source?.kind !== 'reference', k = alone ? run.n : 0;
    showContextMenu(e.currentTarget, [
      entry('The whole script…', 'file.export', { help: 'publish#export', shortcut: key('file.export') }),
      ...(alone ? [entry(`Run #${k} alone as a .funscript…`, 'track.export', { help: 'tracking-reference#the-tracking-panel/export-this-run-alone' }),
        ...(tr.replaces ? [overwriteEntry(g, `Replace the original .funscript with run #${k}…`), { label: `Asks first; the original is kept as ${origName}.funscript.bak`, help: 'tracking-reference#the-tracking-panel/replace-the-original-funscript-with-this-run', disabled: true }] : [])] : []),
    ]);
  }
  // paw-ef73.33: a derived run's words (lib/link-fill.js): where it comes from and how it follows
  const fillTip = (r) => `${r.name} · ${r.derived.what}: not tracked\nThe same loop footage laid over this shot by phase\nSame picture, same value, at its source's depth\n${tr.isLiveFill(r) ? 'Follows its source until baked or detached\nRe-tracks, flips and Adjust of the source carry over' : 'Detached: an independent copy'}${r.derived.why ? ` · ${r.derived.why}` : ''}`;
</script>

{#snippet runRow(grp, g)}
  {@const run = tr.run(g.id)}
  {@const sel = g.id === tr.selectedId}
  {@const sc = tr.scores[g.id]}
  {@const isRef = g.source?.kind === 'reference'}
  {@const i = rowShot(grp, g, tr.scenes, curScene)}
  {@const shot = tr.scenes[i]}
  {@const pl = shot ? playsText(tr.playing, g.id, shot, tr.runExtent(g.id), fmtTime, !isRef && !g.script?.length, tr.silentIn(g.id, shot)) : null}
  {@const k = shot && run ? sceneAt(run.scenes || [], (shot.start_ms + shot.end_ms) / 2) : -1}
  {@const fused = !!run && i >= 0 && tr.sceneSignal(run, i) === 'fused'}
  {@const facts = [
    `${g.script?.length || 0} points`,
    ...(run && shot ? dirWords(k >= 0 && run.flips.includes(k), tr.flipsOf(run).filter(([a, b]) => b > shot.start_ms && a < shot.end_ms).length) : []),
    fusionWord(fused, fused ? tr.shotDerive(i, run.id)?.fuse : null),
    run?.derived ? run.derived.what + (tr.isLiveFill(run) ? '' : ' (detached)') : '',
    run?.tag === 'camera' ? 'camera reference' : '',
  ].filter(Boolean)}
  {@const notes = (run?.notes || []).filter((n) => n.code !== 'primary' && n.code !== 'model_size')}
  {@const held = run && !run.restored ? heldScenes(run, tr.aspect).filter((s) => Object.keys(s.chars).length) : []}
  {@const word = !isRef && tr.reference ? scoreWord(sc?.overall?.f1) : null}
  {@const acts = sel && !!run && grp.key === actGroup}
  <div class="run" class:sel data-testid="run-row">
    <div class="l1">
      {#if isRef}
        <ToggleButton size="sm" icon={g.visible !== false ? 'eye' : 'eye-off'} label="Show this reference on its lane" data-ctl="run eye"
          bind:pressed={() => g.visible !== false, () => tr.toggleVisible(g.id)} />
        <ColorSwatch size="sm" label="Reference color" palette={REF_PALETTE} data-ctl="ref color"
          bind:value={() => g.color, (k) => (app.doc.ghosts = app.doc.ghosts.map((x) => (x.id === g.id ? { ...x, color: k } : x)))} />
      {:else}
        <!-- paw-m477k: the reference row's parts: an eye (its line and trackers; it still plays), its color, Remove with an Undo -->
        <ToggleButton size="sm" icon={g.visible !== false ? 'eye' : 'eye-off'} label="Show this run's line and trackers" data-ctl="run eye"
          tip={g.visible !== false ? 'Hide the line and video trackers (it still plays)' : 'Show the line and video trackers'}
          bind:pressed={() => g.visible !== false, () => tr.toggleVisible(g.id)} />
        {#if run && !run.derived}
          <ColorSwatch size="sm" label="Run color" palette={runPalette(g.id)} data-ctl="run color"
            bind:value={() => colorKey(g.color), (k) => tr.recolor(g.id, `var(--series-${k})`)} />
        {/if}
      {/if}
      <Button variant="ghost" size="sm" grow class="gname{run?.derived ? ' derived' : ''}" data-ctl="run" onclick={() => pick(grp, g)} aria-expanded={sel} tip={run?.derived ? fillTip(run) : ''}>
        <span class="nm">{tr.nameOf(g.id)}</span>
      </Button>
      {#if isRef}
        <!-- paw-hci9m: an agreement strip under its lane: solid where the turns agree, a gap where one is missing or extra -->
        <ToggleButton size="sm" icon="split" label="Draw a strip where its turns match the script" data-ctl="ref diff"
          bind:pressed={() => !!g.diff, () => (app.doc.ghosts = refToggle(app.doc.ghosts, g.id, 'diff'))} />
        <IconButton icon="trash" size="sm" label="Remove this reference" data-ctl="ref remove" onclick={() => { removeRef(app, g.id); if (tr.selectedId === g.id) tr.selectedId = ''; }} />
      {/if}
      {#if word}
        <span class="rscore" {@attach tooltip(word.tip)}>
          <span class="meter {word.tone}" aria-hidden="true">{#each [0, 1, 2, 3, 4] as n}<i class:on={n < word.steps}></i>{/each}</span>
          <span class="sw {word.tone}">{word.word}</span>
        </span>
      {:else if !isRef && tr.reference && sc?.busy}<span class="rscore busy">…</span>{/if}
      {#if run?.derived && tr.isLiveFill(run)}
        <IconButton icon="unlink" size="sm" label="Detach: an independent copy that no longer follows its source (one undo step)" onclick={() => tr.detachFill(g.id)} />
      {/if}
      {#if run?.derived || g.source?.derived}
        <IconButton icon="close" size="sm" label="Dismiss: the shot stays empty and is not refilled (one undo step; Fill from its linked shot brings it back)" onclick={() => tr.dismissFill(g.id)} />
      {:else if g.pinned}<span class="pin" role="img" aria-label="Pinned" {@attach tooltip("Pinned")}><Icon name="pin" size={12} /></span>
      {:else if !isRef}<IconButton icon="trash" size="sm" label="Remove this run" tip="Remove the run and its ranges" data-ctl="run remove" onclick={() => tr.removeRun(g.id)} />{/if}
    </div>
    <div class="l2">
      {#if pl}
        <!-- paw-m477k: by tracker, every shot it plays (not only this one's) -->
        {@const txt = by === 'tracker' && g.script?.length ? playsShots(tr.playing, g.id, tr.scenes) : pl.text}
        <span class="plays" class:on={txt.startsWith('▶')} class:off={!txt.startsWith('▶')}>{txt}</span>
        {#if pl.use && run}<Button size="sm" onclick={() => tr.useRun(g.id, pl.use.t0, pl.use.t1, `Use ${tr.nameOf(g.id)} here`)} tip="Play the run over what it tracked in this shot">Use here</Button>{/if}
      {/if}
      <span class="facts">{facts.join(' · ')}</span>
      {#if isRef}<span class="facts">reference</span>{/if}
      {#if run?.cameraMotion?.flag}<Badge tone="warn" {@attach tooltip(CAM_TIP)}>tracks the camera: {f(run.cameraMotion.score)}</Badge>{/if}
      {#if run?.lowMotion?.low}<Badge tone="warn" {@attach tooltip(`Moved only ${run.lowMotion.px.toFixed(1)} px (p5–p95, ${run.lowMotion.source}): mostly noise`)}>almost no motion: {run.lowMotion.px.toFixed(1)} px</Badge>{/if}
      {#if held.length}<Badge data-testid="held-badge" {@attach tooltip(heldTip(run, held))}>twos / threes: {held.length === 1 ? (run.scenes?.length > 1 ? 'run shot ' + (held[0].k + 1) : 'found') : held.length + ' run shots'}</Badge>{/if}
      {#if notes.length}<Badge data-help="tracking-reference#the-tracking-panel/tracker-notes" {@attach tooltip(notes.map((n) => (n.scene_index != null ? `run shot ${n.scene_index + 1}: ` : '') + n.message).join(' · '))}>{notes.length === 1 ? 'tracker note' : notes.length + ' tracker notes'}</Badge>{/if}
    </div>
    {#if acts}
      <div class="acts">
        {#if k >= 0 && shot}
          <Button size="sm" icon="flip" data-help="tracking-reference#the-tracking-panel/flip-shot" onclick={() => tr.flipScene(k, run)} tip={`Mirror this run in shot ${i + 1}${key('track.flipAtPlayhead') ? ` (${key('track.flipAtPlayhead')} flips the one under the playhead)` : ''}`}>Flip shot {i + 1}</Button>
        {/if}
        <Button size="sm" variant="ghost" pressed={detailsOpen} onclick={() => setFold(app, 'run', !detailsOpen)} tip="What the tracker decided, the score, the camera check">Details</Button>
        <span class="grow"></span>
        <IconButton icon="more" size="sm" label="More for this run" aria-haspopup="menu" onclick={(e) => rowMenu(e, g)} />
      </div>
      {#if detailsOpen}
      <!-- paw-r73w: what the sidecar decided, the score, the camera check and the lane channel -->
      <div class="gbody">
        <div class="fold" data-fold="run">
            {#if run}
              {@const decs = decisionsOf(run.notes)}
              {#each decs as d, i (i)}
                {#if d}
                  <div class="prim">
                    <p class="pline">{decs.length > 1 ? `Run shot ${i + 1} · ` : ''}Primary: {#if d.chosen}<b>{d.chosen}</b>{d.rule ? ' — ' + d.rule : ''}{:else}{d.message}{/if}</p>
                    {#if primaryHow(d.chosen)}<p class="k-hint">How: {primaryHow(d.chosen)}</p>{/if}
                    {#if relParse(run.sceneChannels?.[i])}{@const rc = run.sceneChannels[i]}{@const ax = run.channels[rc]?.axes?.[i]}<p class="k-hint">lane: {relLabel(sceneGroups(run, i), rc)} (relative, frontend{ax ? ` · axis ${ax.kind} ${ax.deg}°` : ''})</p>{/if}
                    {#if d.candidates}
                      <Section title="Why" open={false} level={4} count={Object.keys(d.candidates).length}>
                        {#each candidateRows(d, sceneGroups(run, i)) as c (c.id)}
                          <div class="cand num" class:on={c.chosen}><span class="cid">{c.id}{#if c.label}<span class="glabel">{' · '}{c.label}</span>{/if}{#if c.chosen} <Badge tone="accent">picked</Badge>{/if}</span><span>{c.text}</span></div>
                        {/each}
                        {#each decisionLines(d, camAt(run, i)) as l}<p class="k-hint num">{l}</p>{/each}
                      </Section>
                    {/if}
                  </div>
                {/if}
              {/each}
              {@const ml = modelLines(run.notes)}
              {#each ml as l, i (i)}{#if l}<p class="k-hint num" data-testid="model-size">{ml.length > 1 ? `Run shot ${i + 1} · ` : ''}{l}</p>{/if}{/each}
              {#each run.scenes || [] as s, i (i)}{#if inputLine(s.input)}<p class="k-hint num">{run.scenes.length > 1 ? `Run shot ${i + 1} · ` : ''}{inputLine(s.input)}</p>{/if}{/each}
            {/if}
            {#if !isRef && tr.reference}
              <div class="score num">
                {#if !sc}<Button size="sm" variant="ghost" onclick={() => tr.scoreGhost(g.id, { click: true })}>Score against the reference</Button>
                {:else if sc.busy}scoring…
                {:else if sc.error}<span class="bad">{sc.error}</span>
                {:else}
                  {@const o = sc.overall}
                  <span {@attach tooltip('F1 the better way up per range, fixed: as it is')}>F1 <b>{f(o.f1)}</b> fixed {f(o.f1_fixed_sign)}</span>
                  <span>P {f(o.precision)} R {f(o.recall)}</span>
                  <span {@attach tooltip("median timing error of matched turns")}>dt {f(o.dt_median_ms, 0)} ms · {f(o.dt_median_frames, 1)} f</span>
                  <span {@attach tooltip("> 0 = candidate late")}>lag {f(o.lag_ms, 0)} ms</span>
                  <span>r {f(o.r_pos)} · amp ×{f(o.amp_ratio)}</span>
                  {#if sc.scenes.length > 1}
                    <details class="sub per"><summary>per scene ({sc.scenes.length})</summary>
                      {#each sc.scenes as s, k}
                        <div class="psc"><span>#{k + 1}</span><span>F1 {f(s.f1)}</span><span>fixed {f(s.f1_fixed_sign)}</span><span>{s.sign > 0 ? '+' : '−'}</span><span>{f(s.dt_median_ms, 0)} ms</span></div>
                      {/each}
                    </details>
                  {/if}
                  <Button size="sm" variant="ghost" onclick={() => tr.scoreGhost(g.id, { click: true })} tip="Score this run against the reference again">Rescore</Button>
                {/if}
              </div>
            {/if}
            {#if run && !wholeFrame(run)}
              <div class="row cam">
                <span class="k-hint num" class:warn={run.cameraMotion?.flag} {@attach tooltip(CAM_TIP)}>Camera: {camText(run.cameraMotion)}</span>
                <Button size="sm" variant="ghost" icon="refresh" {...cmd(app, 'tracking.checkCamera', undefined, { tip: 'Compare this run with the whole-frame motion' })}>Check camera motion</Button>
              </div>
            {/if}
        </div>
      </div>
      {/if}
    {/if}
  </div>
{/snippet}

<div class="tk k-scroll" {@attach ctlLog(app, 'panel')}>
  <!-- paw-r73w: the running job and what went wrong (at the panel's foot, .status), the runs, the setup folded
       below. Track / Track ROI / Cancel / the range are the shot chips', the Tracker row's, the status bar's and their keys -->
  {#if working || (tr.error && !listError) || tr.notice || listError || tr.gpuNote}
    <section class="status">
      {#if tr.gpuNote}<p class="k-hint notice gpu" data-testid="gpu-note"><Icon name="info" size={13} /><span>{tr.gpuNote}</span></p>{/if}
      {#if working}
        <ProgressBar value={tr.progress.total ? shownDone(tr.progress.done, tr.progress.total, tr.progress.late) / tr.progress.total : null} aria-label={busyText[tr.busy]} />
        <p class="k-hint num">{busyText[tr.busy]} · {jobState}{countText(tr.progress) && ` · ${countText(tr.progress)}`} · {mmss(elapsed)}</p>
      {/if}
      {#if listError}
        <div class="err-line" role="alert">
          <Icon name="error" size={14} />
          <span class="grow" {@attach tooltip(listError)}>{listError.includes('not found') || listError.includes('no sidecar') ? 'The tracker did not start. Restart Pawscript, and see the details if it happens again.' : 'Could not list the trackers.'}
            <details class="raw"><summary>details</summary><code>{listError}</code></details></span>
          <Button size="sm" icon="refresh" disabled={tr.locked} onclick={() => tr.list()}>Retry</Button>
        </div>
      {/if}
      {#if tr.error && !listError}<p class="err-line" role="alert" {@attach tooltip(tr.error)}><Icon name="error" size={14} /><span class="grow ell2">{tr.error}</span></p>{/if}
      {#if tr.notice}<p class="k-hint notice">{tr.notice}</p>{/if}
      {#if tr.notice && tr.leftOut?.length}
        <!-- paw-b4iv.5: the shots left out, one chip per kind, each number goes to its shot -->
        <p class="leftout" data-testid="left-out">
          {#each tr.leftOut as g (g.kind + g.why)}
            <span class="lo" {@attach tooltip(`${g.kind}: ${g.why || 'not tracked'}`)}>{g.kind}{#each g.shots as q, k (k)}<Button size="sm" variant="ghost" onclick={() => app.player.seek(q.at)} aria-label="Go to shot {q.n}">{q.n}</Button>{/each}</span>
          {/each}
        </p>
      {/if}
    </section>
  {/if}

  <!-- ============ runs / ghosts (paw-mwzp.2, D12): grouped by shot or tracker, a row = two lines, actions under the selected one,
       Bake / Export last ============ -->
  <section>
    <header><h3 class="k-caps">Runs</h3>
      {#if tr.scenes.length && ghosts.length}
        <SegmentedControl size="sm" label="Group runs" options={GROUP_OPTIONS} value={by} onchange={(v) => app.settings.set('tracking.runsGroup', v)} />
        <Button size="sm" variant="ghost" pressed={allRuns} onclick={() => app.settings.set('tracking.runsEvery', !allRuns)} tip="List every shot's runs, not only this shot's">every shot</Button>
      {/if}
    </header>
    {#each view.groups as grp (grp.key)}
      {@const shot = tr.scenes[grp.shot]}
      <div class="grp" data-testid="runs-group" data-group={grp.key}>
        {#if grp.kind !== 'all'}
          <div class="gh">
            <span class="gt">{grp.title}</span>
            {#if shot}<span class="gs num">{fmtTime(shot.start_ms)}–{fmtTime(shot.end_ms)}</span>{:else if grp.kind === 'ref'}<span class="gs">read-only</span>{/if}
            {#if grp.kind !== 'ref'}<span class="gn">{grp.runs.length} run{grp.runs.length === 1 ? '' : 's'}</span>{/if}
          </div>
        {/if}
        {#if shot}
          <div class="bar" aria-hidden="true">{#each shotBar(tr.playing, shot) as p}<i style:left="{p.left}%" style:width="{p.width}%" style:background={tr.ghost(p.id)?.color}></i>{/each}</div>
        {/if}
        {#each grp.runs as g (g.id)}{@render runRow(grp, g)}{/each}
      </div>
    {/each}
    {#if !runGroups.length}
      <p class="k-hint">{ghosts.length ? `No run in shot ${curScene + 1}: “every shot” lists the other ${view.hidden}.` : 'Each finished track plays in the script at once (live); Bake makes it permanent when you want it fixed.'}</p>
    {/if}
    <footer class="foot">
      <Button size="sm" variant="ghost" {...cmd(app, 'tracking.bake')}>Bake</Button>
      <Button size="sm" iconRight="chevron-down" aria-haspopup="menu" onclick={exportMenu} tip="Export the whole script or the selected run as a .funscript">Export</Button>
    </footer>
  </section>
</div>

<style>
  .tk { height: 100%; overflow-y: auto; display: flex; flex-direction: column; font-size: var(--fs-2); }
  section { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-5) var(--space-5) var(--space-5); border-bottom: 1px solid var(--line-1); }
  header { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--space-3); min-height: 18px; }
  header h3 { flex: 1; }
  .grow { flex: 1; min-width: 0; }
  .row { display: flex; gap: var(--space-3); align-items: center; }
  .num { font-family: var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }

  details.sub { display: grid; gap: var(--space-3); }
  details.sub > summary { cursor: pointer; color: var(--tx-mut); list-style: none; display: flex; gap: var(--space-2); align-items: center; }
  details.sub > summary::before { content: ''; width: 0; height: 0; border-left: 4px solid currentColor; border-top: 3px solid transparent; border-bottom: 3px solid transparent; transition: transform var(--t-quick); }
  details.sub[open] > summary::before { transform: rotate(90deg); }
  details.sub > summary:hover { color: var(--tx); }

  .cam { flex-wrap: wrap; justify-content: space-between; }
  .cam .warn { color: var(--warn-ink); }

  .fold { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }   /* a fold's rows (paw-r73w) */
  /* the job's state sits at the panel's foot, over the rows: it comes and goes with every Track, and the runs above never move */
  .status { order: 1; position: sticky; bottom: 0; z-index: 1; flex: none; margin-top: auto; gap: var(--space-2); padding-block: var(--space-4); background: var(--bg); border: 0; border-top: var(--bw) solid var(--line-2); }
  .err-line { display: flex; gap: var(--space-3); align-items: flex-start; color: var(--bad-ink); font-size: var(--fs-2); line-height: var(--lh); }
  .err-line :global(.k-icon) { flex: none; margin-top: 2px; }
  .ell2 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
  .raw summary { cursor: pointer; color: var(--tx-mut); font-size: var(--fs-1); }
  .raw code { display: block; font: var(--fs-1) / 1.4 var(--mono); color: var(--tx-mut); white-space: pre-wrap; word-break: break-word; }
  .notice { color: var(--tx-val); }
  .leftout { display: flex; flex-wrap: wrap; gap: var(--space-1); margin: 0; }
  .lo { display: inline-flex; align-items: center; gap: 2px; border: 1px solid var(--line-3); border-radius: var(--radius); padding: 0 var(--space-1) 0 var(--space-2); font-size: var(--fs-1); color: var(--tx); }
  .gpu { display: flex; gap: var(--space-3); align-items: flex-start; }
  .gpu :global(.k-icon) { flex: none; margin-top: 2px; }

  /* runs (paw-mwzp.2) */
  .grp { display: flex; flex-direction: column; gap: var(--space-2); }
  .gh { display: flex; align-items: baseline; gap: var(--space-3); }
  .gt { color: var(--tx-hi); font-size: var(--fs-3); font-weight: 500; }
  .gs, .gn { color: var(--tx-mut); font-size: var(--fs-1); }
  .gs { font-family: var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .gn { margin-left: auto; }
  .bar { position: relative; height: 6px; border-radius: var(--radius); background: var(--bg-card); overflow: hidden; }
  .bar i { position: absolute; top: 0; bottom: 0; }
  .run { border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg); padding: var(--space-2) var(--space-3); display: flex; flex-direction: column; gap: var(--space-1); }
  .run.sel { border-color: var(--sel-line); background: var(--bg-card); }
  .l1 { display: flex; align-items: center; gap: var(--space-3); min-height: 22px; }
  .l2 { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); padding-left: calc(var(--ctl-h-sm) + var(--space-3)); color: var(--tx-mut); font-size: var(--fs-2); }
  .l1 :global(.gname) { justify-content: flex-start; padding-inline: var(--space-2); }
  .l1 :global(.gname:hover .nm) { color: var(--tx-hi); }
  .l1 :global(.gname.derived .nm) { font-style: italic; }   /* paw-ef73.33: a derived run (looped from another shot) */
  .nm { color: var(--tx); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-3); }
  .run.sel .nm { color: var(--tx-hi); }
  .plays.on { color: var(--ok-ink); }
  .plays.off { font-style: italic; }
  .facts { font-size: var(--fs-1); }
  .rscore { display: inline-flex; align-items: center; gap: var(--space-2); flex: none; font-size: var(--fs-1); color: var(--tx-mut); }
  .rscore.busy { color: var(--tx-ghost); }
  .meter { display: inline-flex; gap: 1px; }
  .meter i { width: 4px; height: 9px; border-radius: var(--radius); background: var(--line-2); }
  .meter.ok i.on { background: var(--ok); }
  .meter.warn i.on { background: var(--warn); }
  .meter.bad i.on { background: var(--bad); }
  .sw.ok { color: var(--ok-ink); }
  .sw.warn { color: var(--warn-ink); }
  .sw.bad { color: var(--bad-ink); }
  .pin { width: 20px; display: grid; place-items: center; color: var(--tx-ghost); }
  .acts { display: flex; align-items: center; gap: var(--space-3); padding-top: var(--space-2); border-top: 1px solid var(--line-1); margin-top: var(--space-2); }
  .foot { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-3); }
  .prim { display: grid; gap: var(--space-1); }
  .pline { margin: 0; font-size: var(--fs-1); color: var(--tx-val); }
  .pline b { color: var(--tx-hi); font-weight: 500; }
  .prim p.k-hint { margin: 0; }
  .cand { display: grid; grid-template-columns: minmax(64px, auto) 1fr; gap: var(--space-2); font-size: var(--fs-1); color: var(--tx-mut); }
  .cand.on { color: var(--tx-hi); }
  .cand .cid { white-space: nowrap; }
  .gbody { display: grid; gap: var(--space-3); padding-top: var(--space-2); }
  .score { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); font-size: var(--fs-1); color: var(--tx-val); }
  .score b { color: var(--tx-hi); font-weight: 500; }
  .score .bad { color: var(--bad-ink); }
  .per { flex-basis: 100%; }
  .psc { display: grid; grid-template-columns: 2.2em 1fr 1fr 1em 4em; gap: var(--space-3); }
</style>
