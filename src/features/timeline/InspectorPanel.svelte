<script>
  // The Inspector (paw-igadz, owner: "surely we can stuff it full of useful controls, and info"): for what was clicked last in the
  // timeline (inspect.js), laid out as the modifier card is: a title line (its main button at the right end), its times and length,
  // its numbers, then one labeled row per control, last the texts whose length varies. Every control is the command or setting that
  // exists elsewhere (a right-click menu's items through MenuControls, the run piece's controls handed over by the Track lane,
  // FxEditor, the act chip's action, Autorange's setters); every number is from what plays (the final script, inspect-facts.js),
  // for the shown item only, cached per change.
  //   a shot     its span, frames and length; its type, cutaway, ending, X-ray and angle (its menu's items); the run that plays it,
  //              what it tracked and Track; outside Scenes its secondary axes (AxesLine)
  //   an action  its kind, mode (a secondary's Blend / Override / Ignore) and span; the parts it needs and how much of it a run
  //              follows, the act chip's Track button; its own effect's curve
  //   an effect  its curve editor (mute in its head) on every tab
  //   a run piece  its tracker, parts (with or without depth), points and source, then every control of the shot (the Track tab), in the piece's own shot
  //   a cut      what plays each side, its Join, Fill this cut again
  //   a loop, the Range page  as before; the Range page with the piece's intensity and its fades' starting share
  //   points     how many, their span, their positions; the Points panel edits them
  //   nothing    the project: length, strokes, tempo, how much is scripted, the shots not tracked yet and the points faster than
  //              a body moves (lib/finish.js CEILING; a click selects them), its status and the version last published
  import { tl, listOf, durOf, selOf, timelineOf } from './state.svelte.js';
  import { cleanSel, selText, shotLabel } from './shots.js';
  import { markIds } from './selection.js';
  import { trackingOf } from './deps.js';
  import { inspectKind, touched, LANE_KIND } from './inspect.js';
  import { numbersOf, overviewOf, ownOf } from './inspect-facts.js';
  import { fmtMs } from '../../lib/video.js';
  import { fmtDuration } from '../../lib/time-format.js';
  import { frameAt, gridOf, playheadFrameStart } from '../../lib/lane.js';
  import { finalOf, actingJoins, CEILING } from '../../lib/finish.js';
  import { hasIn, scriptOf } from '../../lib/script-of.js';
  import { loopsInWords } from './loop-actions.js';
  import FxEditor from './FxEditor.svelte';
  import MenuControls from './MenuControls.svelte';
  import { shotItems, shotNames } from './shot-acts.js';
  import { typeChip } from './shot-insets.js';
  import { loopPop } from './LoopPopover.svelte';
  import { modeItems } from './marks-menu.js';
  import { markSpan, marksWords } from './action-rail.js';
  import { markLabel, familyOf, familySeries } from './families.js';
  import { ownedBy } from './owned-fx.js';
  import { joinMenu } from './cut-lines.js';
  import { envOf, pieceAt, fadesOf, setBandPiece, editFadeEnv, setAutorange } from './commands-range.js';
  import AxesLine from '../tracking/AxesLine.svelte';   // paw-2pcf
  import RangePanel from './RangePanel.svelte';
  import { actSpans, followOf, chipLabel, chipTip } from '../tracking/act-chips.js';
  import { partLabel, partWord } from '../tracking/groups.js';
  import { fusionGroups } from '../../lib/fusion.js';
  import { shaftNames, partNames } from '../../lib/shaft.js';
  import { shapersAt, shapersText } from '../../lib/plays.js';
  import { channelWord } from '../../lib/runs-channel.js';
  import { runName } from '../../lib/runs.js';
  import { STATUSES } from '../../app/project-history.js';
  import { publishState } from '../history/publish-state.js';
  import { ctlLog } from '../../app/ctl-log.js';
  import { helpAt } from '../help/at.js';
  import { Button, NumberField, tooltip } from '../../ui/kit/index.js';
  import { seriesVar } from '../../ui/kit/tokens.js';

  let { app } = $props();
  const byId = (list, id) => (id == null ? null : (list || []).find((x) => x.id === id) ?? null);
  const tr = $derived(trackingOf(app));
  const fx = $derived(byId(app.doc.fx, tl.fx));
  const mark = $derived(byId(timelineOf(app).marks, tl.mark));
  const loop = $derived(byId(listOf(app, 'loops'), tl.loop));
  const loopWords = $derived(loop ? loopsInWords(app).get(loop.id) : null);   // paw-ef73.7: what it is, where from
  /** Its long words less what the title says (its frames and passes): [where, the rest]. */
  const loopRest = $derived((loopWords?.long ?? '').match(/^Loop of \d+ frames?, \d+ pass(?:es)?(?: (in shot [^.]+))?\.? ?(.*)$/s)?.slice(1) ?? ['', loopWords?.long ?? '']);
  const shots = $derived(app.doc.shots || []);   // not listOf's drag draft: a cut drag is not recounted every frame, the page follows on release
  const span = $derived.by(() => {
    const s = cleanSel(shots, selOf()), k = s.shots;
    return k.length ? { lo: k[0], n: k.length, shot: s.active, text: selText(shots, k), t0: shots[k[0]].start_ms, t1: Math.min(shots[k[k.length - 1]].end_ms, durOf(app)) } : null;
  });
  const piece = $derived(tr?.rangeSel ? tr.runRanges.find((x) => x.id === tr.rangeSel) ?? null : null);
  // paw-z1b9: the Range page: asked for (Range policy…)
  const range = $derived(tl.rangeAsk || null);
  // a cut that is no longer one (a split or a merge undone) is no page of its own
  const cutIdx = $derived(tl.cut == null ? -1 : shots.findIndex((s) => Math.abs(s.start_ms - tl.cut) <= 1));
   const sel = $derived({ fx: fx?.id, mark: mark?.id, loop: loop?.id, cut: cutIdx > 0 ? tl.cut : null, scene: span ? span.lo : -1, run: piece?.id, range });

  // last touched: a selection that changed, or a press in a lane (re-clicking the selected scene changes nothing)
  let last = $state(null), prev = null;
  $effect(() => { const s = sel, t = touched(prev, s); prev = s; if (t.length) last = t[0]; });
  $effect(() => { const k = LANE_KIND[tl.focus]; if (k) last = k; });
  const kind = $derived(inspectKind(sel, last));

  /** A menu's items as labeled rows: a submenu is a row of its own, a shot's types and whole-shot moves one each; nothing is left out. */
  const ROW_OF = { type: 'Camera', xray: 'View' };
  const rowsOf = (items) => [...Map.groupBy(items.filter((x) => !x.separator), (x) => (x.items ? x.label : ROW_OF[x.id?.match(/^(type|whole|xray)/)?.[1]] ?? ''))].map(([label, l]) => ({ label, items: l[0].items ?? l }));
  const when = (a, b) => (b == null || b === a ? fmtMs(a) : `${fmtMs(a)} – ${fmtMs(b)}`);
  const maxSpeed = CEILING.maxSpeed;
  const own = $derived(scriptOf(app, 'stroke'));   // his points: a click on 'too fast' selects those that exist (a run's or an effect's are not his)
  const fin = $derived(finalOf(app, 'stroke'));   // what plays (memoized in lib/finish.js: the same array until something changes it)
  const nums = (t0, t1) => numbersOf(fin, t0, t1, maxSpeed);
  const frames = (a, b) => { const g = gridOf(app.player); return g ? frameAt(b, g) - frameAt(a, g) : Math.round((b - a) / (app.player.frameMs || 1000 / 30)); };
  const runWord = (r) => (r ? tr.nameOf(r.id) : '');
  const partsOf = (r) => { const depth = new Set([...shaftNames(r), ...partNames(r)]); return fusionGroups(r).map((g) => partLabel(g.name) + (depth.has(g.name) ? ' (depth)' : '')); };
  const playsIn = (k) => { const s = shots[k]; if (!s) return ''; const r = tr?.playing.find((x) => x.t0 < s.end_ms && x.t1 > s.start_ms); return r ? tr.nameOf(r.run) : hasIn(own, s.start_ms, s.end_ms) ? 'your points' : hasIn(fin, s.start_ms, s.end_ms) ? 'no run' : 'nothing yet'; };
  /** What plays instead of a run, as sentences (lib/plays.js whyOf), one line per reason: [{at: its time(s) | '', text}]. */
  const whyLines = (list, whole) => [...Map.groupBy(list, (x) => x.why.filter(Boolean).join('. ') + '.')].map(([text, l]) => ({ text, at: whole(l[0]) ? '' : when(l[0].t0, l[0].t1) + (l.length > 1 ? ` and ${l.length - 1} more` : '') }));

  // ---- a shot ----
  const shotRun = $derived(kind === 'scene' && span?.n === 1 && tr ? tr.shotRun(span.lo) : null);
  const shotWhy = $derived.by(() => { const s = kind === 'scene' && span?.n === 1 && tr ? shots[span.lo] : null; return s ? whyLines((tr.heard[span.lo] || []).map((x) => ({ ...x, why: tr.whyHere(x, span.lo) })).filter((x) => x.why), (x) => x.t0 <= s.start_ms && x.t1 >= s.end_ms) : []; });
  const shotTr = $derived(span && app.mode !== 'scenes' ? tr : null);
  const trackWhat = $derived(shotTr ? app.timelineSel?.track?.().label ?? 'this shot' : '');   // what T takes: the I-O range when one is set
  // ---- an action ----
  const KIND_WORD = { base: 'Action', second: 'Secondary action', mod: 'Modifier', moment: 'Moment' };
  const markAt = $derived(mark ? markSpan(timelineOf(app).marks, timelineOf(app).dur, mark.id) : null);
  const act = $derived.by(() => {
    if (kind !== 'mark' || !mark || !tr) return null;
    const T = timelineOf(app), a = actSpans(T.marks, T.dur).find((x) => x.id === mark.id);
    if (!a) return null;
    const f = followOf(a, tr.liveOf('stroke')?.spans, (id) => tr.run(id), app.doc.axes?.stroke);
    return { needs: a.sides.map((s) => partWord(s.part)).join(a.either ? ' or ' : ' and '), share: f.runMs / Math.max(1, a.t1 - a.t0), chip: tr.actChips.find((c) => c.id === mark.id) ?? null };
  });
  /** An Override or Blend that changes nothing: why, and what he can do. */
  const modeWhy = $derived(kind === 'mark' && mark?.kind === 'second' && tr ? tr.modeWhy(mark) : null);
  const markFx = $derived(mark ? ownedBy(app.doc.fx, mark.id) : null);
  const several = $derived.by(() => {   // several marks: what they are together, then the last clicked one's own page
    const ids = kind === 'mark' ? markIds(app) : [];
    if (ids.length < 2 || markFx) return null;   // modifiers: the card says so itself
    const T = timelineOf(app), ms = T.marks.filter((m) => ids.includes(m.id)), at = ms.map((m) => markSpan(T.marks, T.dur, m.id));
    return { text: marksWords(ms), t0: Math.min(...at.map((x) => x.t0)), t1: Math.max(...at.map((x) => x.t1 ?? x.t0)) };
  });
  // ---- points (nothing on the timeline selected) ----
  const pts = $derived.by(() => {
    const { axis: ax, ats: picked } = app.doc.selection;
    if (kind || !picked.size) return null;
    const l = scriptOf(app, ax).filter((q) => picked.has(q.at));
    return l.length ? { n: l.length, axis: ax, t0: l[0].at, t1: l[l.length - 1].at, lo: Math.min(...l.map((q) => q.pos)), hi: Math.max(...l.map((q) => q.pos)) } : null;
  });
  // ---- a run piece ----
  const RUN_ROW = { reach: 'Applies to', src: 'Source', vs: 'Against', fused: 'Fused' };   // where and size carry their own label (its tip says why they are off)
  const pieceRun = $derived(piece ? tr.run(piece.run) : null);
  const pieceWhy = $derived(piece && tr ? whyLines(tr.silent.get(piece.id) || [], (x) => x.t0 <= piece.t0 && x.t1 >= piece.t1) : []);
  const pieceShapes = $derived(piece && pieceRun ? shapersText(tr.playing.filter((x) => x.run === piece.run && x.t0 < piece.t1 && x.t1 > piece.t0).flatMap((x) => shapersAt(app.doc, Math.max(x.t0, piece.t0), Math.min(x.t1, piece.t1))), fmtMs) : []);
  const pieceShot = $derived(pieceRun ? tr.sceneOf(pieceRun) : -1);
  const bar = $derived(kind === 'run' ? tr?.runBar ?? null : null);   // the Track lane's controls (its run piece's): the Track tab only
  // ---- a cut ----
  const cutAt = $derived(kind === 'cut' ? cutIdx : -1);
  const join = $derived(cutAt > 0 ? actingJoins(app.doc, app.doc.shots || []).find((j) => Math.abs(j.at - tl.cut) <= 1) ?? null : null);
  const fillItems = $derived(cutAt > 0 ? joinMenu(app, shots[cutAt].start_ms) : null);
  // ---- the Range page: the piece's intensity, its fades' starting share (Autorange's own setters, commands-range.js) ----
  const env = $derived(kind === 'range' && app.doc.finish?.autorange ? { env: envOf(app), fades: fadesOf(app) } : null);   // per edit, never per frame
  const band = $derived.by(() => {
    if (!env) return null;
    const p = pieceAt(env.env, playheadFrameStart(app.player));
    return p ? { p, strength: Math.round(100 * (p.hand?.strength ?? p.strength ?? 1)), fades: env.fades.filter((f) => !f.off && f.t1 > p.t0 && f.t0 < p.t1) } : null;
  });
  // ---- nothing: the project ----
  const ov = $derived(kind == null ? overviewOf(fin, shots, (!app.doc.media && app.scriptEndMs) || durOf(app), maxSpeed) : null);   // no video: the script's own length, not the timeline's room after it
  const status = $derived(STATUSES.find(([k]) => k === app.project?.status)?.[1] ?? '');
  const pub = $derived(kind == null ? publishState(app) : null);
  const pct = (x) => `${Math.round(100 * x)} %`;
  /** F1 on a line of the panel: which one it is (help/topics-inspector.js hits). */
  const HIT = ['Camera', 'Cutaway', 'Ending', 'View', 'Angle', 'Mode', 'Axes', 'This band', 'Fade in', 'Fade out', 'Source', 'Shot', 'Against', 'Fused'];
  const says = (label) => helpAt(() => (HIT.includes(label) ? { hit: 'insp.' + label.toLowerCase().replace(' ', '') } : { hit: 'insp.row', name: label }));
  const named = helpAt(() => ({ hit: 'insp.' + (kind === 'mark' ? (mark?.kind === 'second' ? 'second' : 'mark') : kind ?? (pts ? 'points' : 'project')), name: kind === 'mark' && !several ? markLabel(mark) || mark?.tag : undefined }));
  const timed = helpAt(() => ({ hit: kind === 'range' ? 'insp.range' : 'insp.when' }));
  const pickShots = (ks) => { if (ks.length) { tl.shots = ks; tl.scene = ks[0]; } };
</script>

{#snippet numbers(n)}
  <div class="nums num" data-testid="insp-numbers">
    <span {@attach says('strokes')}><b>{n.strokes}</b> stroke{n.strokes === 1 ? '' : 's'}</span>
    <span {@attach says('per min')}><b>{n.spm != null ? Math.round(n.spm) : '–'}</b> per min</span>
    <span {@attach says('deepest')}>deepest <b>{n.deepest ?? '–'}</b></span>
    <span {@attach says('fastest')}>fastest <b>{n.fastest != null ? Math.round(n.fastest) : '–'}</b>/s</span>
    {#if n.unreachable.length}{@const mine = ownOf(n.unreachable, own)}<Button size="sm" variant="ghost" class="warn" data-testid="insp-unreachable"
      tip={mine.length ? 'Select your points faster than 800 pos/s' : 'Too fast in what plays; none of them are your points'}
      disabled={!mine.length} onclick={() => app.select(mine, 'stroke')}>{n.unreachable.length} too fast</Button>{/if}
  </div>
{/snippet}
<!-- the title line: a colored dot where the thing has a color, its name, what it is, its main button at the right end; under it when it is and how long -->
{#snippet title(name, o = {})}
  <div class="title" {@attach named}>{#if o.dot}<i class="dot" style:background={o.dot}></i>{/if}<b>{name}</b>{#if o.what}<span class="what" data-testid={o.whatId}>{o.what}</span>{/if}<span class="grow"></span>{@render o.main?.()}</div>
  <p class="state num" data-testid={o.id} {@attach timed}>{#if o.t0 != null}<span class="k-num">{when(o.t0, o.t1 > o.t0 ? o.t1 : null)}</span>{/if}{o.t1 > o.t0 ? ` · ${fmtDuration(o.t1 - o.t0)}` : ''}{o.more ?? ''}</p>
{/snippet}
{#snippet menuRows(items)}
  <div class="rows">{#each rowsOf(items) as q (q.label)}<MenuControls {app} items={q.items} label={q.label} />{/each}</div>
{/snippet}
{#snippet row(label, text, id)}
  <p class="row" {@attach says(label)}><span class="l">{label}</span><span class="v" data-testid={id} {@attach tooltip(text)}>{text}</span></p>
{/snippet}
{#snippet why(lines, id)}
  {#each lines as l (l.text)}<p class="desc" data-testid={id}>{#if l.at}<span class="k-num">{l.at}:</span>{' '}{/if}{l.text}</p>{/each}
{/snippet}

<div class="insp" data-kind={kind ?? (pts ? 'points' : 'project')} {@attach ctlLog(app, 'panel')}>
  {#if kind === 'fx'}
    {#key fx.id}<FxEditor {app} id={fx.id} />{/key}
    {#if fx.t1 > fx.t0}{@render numbers(nums(fx.t0, fx.t1))}{/if}
  {:else if kind === 'mark'}
    {#if several}
      {@render title(several.text, { t0: several.t0, t1: several.t1 })}
      {@render numbers(nums(several.t0, several.t1))}
    {/if}
    {#if markFx}{#key markFx.id}<FxEditor {app} id={markFx.id} />{/key}
      {#if markAt && markAt.t1 > markAt.t0}{@render numbers(nums(markAt.t0, markAt.t1))}{/if}
    {:else}
      {#snippet chip()}{#if act?.chip}<Button size="sm" icon="target" data-testid="insp-act-chip" tip={chipTip(act.chip, app.commands.keysFor?.('track.gridFrame')?.[0] || 'T')}
        onclick={() => tr.paintChip(act.chip)}>{chipLabel(act.chip)}</Button>{/if}{/snippet}
      {@render title(markLabel(mark) || mark.tag || KIND_WORD[mark.kind], { dot: seriesVar(familySeries(familyOf(mark))), what: KIND_WORD[mark.kind], whatId: 'insp-mark-kind', t0: markAt?.t0, t1: markAt?.t1, main: chip })}
      {#if markAt && markAt.t1 > markAt.t0}{@render numbers(nums(markAt.t0, markAt.t1))}{/if}
      {#if mark.kind === 'second'}<div class="rows"><MenuControls {app} items={modeItems(mark)} label="Mode" /></div>{/if}
      {#if act}<p class="desc" data-testid="insp-mark-parts">Needs the {act.needs} · {pct(act.share)} followed by a run</p>{/if}
      {#if mark.kind === 'second' && modeWhy}<p class="desc" data-testid="insp-mode-why">{modeWhy.join('. ')}.</p>{/if}
    {/if}
  {:else if kind === 'loop'}
    {#snippet options()}<Button size="sm" variant="ghost" icon="settings" tip="Its length, repeats and playback" onclick={() => (loopPop.id = loop.id)}>Options…</Button>{/snippet}
    {@render title('Loop', { what: loopWords?.short, t0: loop.t0, t1: loop.t1, more: loopRest[0] ? ` · ${loopRest[0]}` : '', main: options })}
    {@render numbers(nums(loop.t0, loop.t1))}
    {#if loopRest[1]}<p class="desc">{loopRest[1]}</p>{/if}
  {:else if kind === 'cut'}
    {@render title('Cut', { t0: tl.cut, more: cutAt > 0 ? ` · shot ${shotLabel(shots, cutAt - 1)} to ${shotLabel(shots, cutAt)}` : '' })}
    {#if cutAt > 0}
      {@const a = playsIn(cutAt - 1)}{@const b = playsIn(cutAt)}
      <div class="rows">{@render row('Plays', a === b ? `${a} on both sides` : `${a} before, ${b} after`, 'insp-cut-sides')}
        {@render row('Join', join ? `${join.params.type}, tidy ${join.params.tidy ? 'on' : 'off'}` : 'none here (off, baked or held)', 'insp-cut-join')}
        {#if fillItems}<MenuControls {app} items={fillItems} label="Fill" />{/if}</div>
    {/if}
  {:else if kind === 'scene'}
    {#snippet track()}{#if shotTr && span.n === 1}<Button size="sm" icon="target" data-command="track.gridFrame" data-testid="insp-track-shot" disabled={!app.commands.enabled('track.gridFrame')}
      tip="Track {trackWhat} (points over the whole frame)" onclick={() => app.commands.run('track.gridFrame')}>Fusion track{trackWhat === span.text ? '' : `: ${trackWhat}`}</Button>{/if}{/snippet}
    {@render title(span.text, { what: span.n > 1 ? '' : shots[span.lo].cutaway ? 'Cutaway' : typeChip(shots[span.lo], shotNames(app)).label, id: 'insp-shot-len', t0: span.t0, t1: span.t1, more: ` · ${frames(span.t0, span.t1)} frames`, main: track })}
    {@render numbers(nums(span.t0, span.t1))}
    {#if span.n === 1}
      <div data-testid="insp-shot-controls">{@render menuRows(shotItems(app, span.lo))}</div>
      {#if shotRun}<div class="rows">{@render row(tr.playing.some((x) => x.run === shotRun.id && x.t0 < span.t1 && x.t1 > span.t0) ? 'Plays' : 'Set to', runWord(shotRun) + (partsOf(shotRun).length ? ': ' + partsOf(shotRun).join(', ') : ''), 'insp-shot-run')}</div>{/if}
    {/if}
    {#if shotTr}<div class="row top"><span class="l" {@attach says('Axes')}>Axes</span><AxesLine {app} tr={shotTr} shot={span.shot} /></div>{/if}
    {@render why(shotWhy, 'insp-shot-why')}
  {:else if kind === 'run'}
    {@render title(runWord(pieceRun) || 'Tracker run', { dot: tr.ghost(piece.run)?.color || pieceRun?.color, t0: piece.t0, t1: piece.t1 })}
    {@render numbers(nums(piece.t0, piece.t1))}
    {#if pieceRun}
      <div class="rows">
        {@render row('Tracked', [runName(pieceRun) !== runWord(pieceRun) && runName(pieceRun), pieceRun.params?.box_points && `${pieceRun.params.box_points} points`, pieceShot >= 0 && `source ${channelWord(tr.shotSource(pieceRun, pieceShot))}`].filter(Boolean).join(' · '), 'insp-run-facts')}
        {@render row('Parts', partsOf(pieceRun).join(', ') || 'none painted: the point grid alone', 'insp-run-parts')}
      </div>
    {/if}
    {#if bar}
      <div class="runed k-runbar" role="region" aria-label="The run's controls" data-testid="run-editor">
        {#if bar.here}
          <div class="row"><span class="l" {@attach says('Shot')}>Shot</span><div class="opts">{@render bar.chip()}{@render bar.pol()}</div></div>
          <div class="rctl" role="group" aria-label="The run's controls" data-testid="run-bar">
            {#each bar.groups as g (g.key)}<div class="g" data-group={g.key}>{#if RUN_ROW[g.key]}<span class="l" {@attach says(RUN_ROW[g.key])}>{RUN_ROW[g.key]}</span>{/if}{@render g.snip('editor')}</div>{/each}
          </div>
          {@render bar.band()}
        {:else}<span class="dim" data-testid="run-editor-none">No run plays in this shot</span>{/if}
      </div>
    {/if}
    {@render why(pieceWhy, 'insp-run-why')}
    {#each pieceShapes as l (l)}<p class="desc" data-testid="insp-run-shaped">{l}</p>{/each}
  {:else if kind === 'range'}
    {@const live = !!app.doc.finish?.autorange}
    {#snippet onoff()}<Button size="sm" pressed={live} data-testid="autorange-live" shortcut={app.commands.keysFor?.('timeline.autorange')?.[0] || ''}
      tip={live ? 'Autorange live: the stroke plays through its bands' : 'Autorange off: the points play as they are'} onclick={() => setAutorange(app, !live)}>{live ? 'Live' : 'Off'}</Button>{/snippet}
    {@render title('Autorange', { more: live ? 'The stroke plays through its bands' : 'The points play as they are', main: onoff })}
    <RangePanel {app} />
    {#if band}
      <div class="rows" data-testid="insp-range-piece">
        <div class="row" {@attach says('This band')}><span class="l">This band</span><NumberField size="sm" label="Strength of the band at the playhead" value={band.strength} min={0} max={100} step={1} unit="%" data-testid="insp-range-strength"
          oncommit={(v) => setBandPiece(app, band.p, { strength: v / 100 }, 'Range: strength')} /></div>
        {#each band.fades as f (f.key)}
          <div class="row" {@attach says(f.side === 'in' ? 'Fade in' : 'Fade out')}><span class="l">{f.side === 'in' ? 'Fade in' : 'Fade out'}</span><NumberField size="sm" label={f.side === 'in' ? 'Fade in starts at' : 'Fade out ends at'} value={Math.round(100 * f.share)} min={0} max={100} step={1} unit="%"
            data-testid="insp-range-fade" oncommit={(v) => editFadeEnv(app, f.key, { share: v / 100 })} /></div>
        {/each}
      </div>
    {/if}
    <p class="desc">Drag the band on the stroke: its edges, end bars and keys. Right-click it for more.</p>
  {:else if pts}
    {#snippet edit()}{#if app.mode !== 'scenes'}<Button size="sm" icon="keyframe" data-testid="insp-points-edit" tip="Type their time and position" onclick={() => app.showPanel?.('inspector.selection')}>Edit</Button>{/if}{/snippet}
    {@render title(`${pts.n} point${pts.n === 1 ? '' : 's'}`, { what: pts.axis, t0: pts.t0, t1: pts.t1, main: edit })}
    {#if pts.axis === 'stroke' && pts.n > 1}{@render numbers(nums(pts.t0, pts.t1))}{/if}
    <div class="rows">{@render row('Position', pts.lo === pts.hi ? `${Math.round(pts.lo)}` : `${Math.round(pts.lo)} to ${Math.round(pts.hi)}`, 'insp-points-pos')}</div>
  {:else if ov}
    <div class="title" {@attach named}><b>{app.project?.name || 'Project'}</b></div>
    <p class="state num" {@attach timed}><span class="k-num">{fmtDuration(ov.dur)}</span> · <span data-testid="insp-scripted">{pct(ov.scripted)} scripted</span></p>
    {@render numbers(ov)}
    <div class="rows">
      {#if ov.untracked.length}<div class="row" {@attach says('not tracked yet')}><span class="l">Shots</span><Button size="sm" variant="ghost" data-testid="insp-untracked" tip="Select the shots where nothing plays yet"
        onclick={() => pickShots(ov.untracked)}>{ov.untracked.length} shot{ov.untracked.length === 1 ? '' : 's'} not tracked yet</Button></div>{/if}
      {#if status || pub}<div class="row" {@attach says('History')}><span class="l">History</span><Button size="sm" variant="ghost" data-testid="insp-status" tip="The project history: commits and versions"
        onclick={() => app.commands.run('file.history')}>{[status, pub?.text].filter(Boolean).join(' · ')}</Button></div>{/if}
    </div>
  {/if}
</div>

<style>
  .insp { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3) 0; min-width: 0; --lab: 74px; }   /* --lab: the label column, the modifier card's */
  .insp > :global(*) { margin-left: var(--space-3); margin-right: var(--space-3); }
  /* FxEditor sizes itself for the popover (360 px): in the dock it takes the dock's width */
  .insp :global(.fxe) { width: auto; max-width: none; padding: 0; }
  .title, .row, .opts { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
  .opts { flex-wrap: wrap; }
  .title { min-height: 24px; gap: var(--space-2); font-size: var(--fs-ui); }
  .title b { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--tx-hi); font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: var(--radius); flex: none; }
  .what { flex: 0 1000 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--fs-1); color: var(--tx-mut); }
  .grow { flex: 1; }
  .state { min-height: 18px; margin-top: calc(-1 * var(--space-2)); margin-bottom: 0; font-size: var(--fs-1); line-height: 18px; color: var(--tx-mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .state .k-num, .dim { font-size: var(--fs-1); color: var(--tx-mut); white-space: nowrap; }
  .rows { display: flex; flex-direction: column; gap: var(--space-1); }
  .row { margin-top: 0; margin-bottom: 0; min-height: 22px; font-size: var(--fs-2); color: var(--tx-val); }
  .rows > .row > .l + :global(.k-button) { margin-left: calc(-1 * var(--space-2)); padding: 0 var(--space-2); }   /* a button's words start on the column too */
  .top { align-items: flex-start; }
  .top .l { line-height: 22px; }
  .top :global(.ax > .k-button) { padding: 0 var(--space-2); }
  .l { flex: none; width: var(--lab); font-size: var(--fs-1); font-weight: 600; color: var(--tx-mut); white-space: nowrap; }
  .v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .desc { margin-top: 0; margin-bottom: 0; font-size: var(--fs-2); color: var(--tx-val); line-height: 1.45; }
  hr { margin-top: 0; margin-bottom: 0; border: 0; border-top: var(--bw) solid var(--line-1); }
  .nums { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3); min-height: 22px; border-bottom: var(--bw) solid var(--line-1); padding-bottom: var(--space-2); font-size: var(--fs-1); color: var(--tx-mut); }
  .nums b { color: var(--tx-hi); font-weight: 600; }
  .nums :global(.warn) { color: var(--warn-ink); }
  /* the run piece's controls (the Track lane's, drawn here: its snippets keep their own look) */
  .runed { display: flex; flex-direction: column; gap: var(--space-1); padding: 0; background: none; overflow: visible; white-space: normal; font: var(--fs-1) / 1.3 var(--font); }
  .rctl { display: flex; flex-direction: column; gap: var(--space-1); }
  .g { display: flex; align-items: center; min-width: 0; min-height: 24px; }
  .g[data-group='pair'] { margin-left: var(--lab); }
  .g > :global(.grp) { flex: 1; flex-wrap: wrap; min-width: 0; }
  /* where, size: their own label hangs in the column, what wraps stays right of it */
  .g:is([data-group='where'], [data-group='size']) > :global(.grp) { padding-left: var(--lab); }
  .g :global(.gw) { width: var(--lab); margin-left: calc(-1 * var(--lab)); padding: 0; font-weight: 600; text-transform: capitalize; }
  .runed :global(.bandrow) { margin-left: calc(-1 * var(--space-2)); }
  .g :global(:is(.sep, .k-sep)) { display: none; }   /* one group per line: no separators */
</style>
