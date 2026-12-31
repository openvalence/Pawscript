<script>
  // FxEditor {app, id}: THE MODIFIER CARD, one layout for every kind (docs/superpowers/specs/2026-12-23-modifier-system-design.md): the
  // Inspector's, and the popover a double-click opens. From the top:
  //   head      its color, kind, look ("Tongue, changed": opens its looks), numbers, mute, menu; a line under it: when it is, or why it does nothing
  //   curve     the kind's own (fx-edit.js curveModel; a kind without one: what it does to sample strokes), a Push in / Pull out its dots
  //             (DotCurve on lib/fx.js pathDots), then the kind's choices and Fit
  //   Amount    the one number that says how much, in the same place for every kind (card.js AMOUNT)
  //   Over the span    the amount as a curve he draws (e.env); Flat / Build / Fade / Swell are starting shapes
  //   Which strokes, Driven by, Stack here    folded rows that say their setting (CardFold; StrokePick, DriveRows, StackRows)
  // Every edit is one gesture: put(fn) previews (app.begin on the first, written 60 ms apart, always from what it was at the press), commit()
  // is the undo step, cancel() the way back; fn: modifier -> modifier. Several selected: the same edit goes to all of them, the settings of a kind
  // to those of that kind (cardTargets). A linked one edits every member (editFx).
  // A spurt / throb / wink under an Orgasm / Throbbing / Winking (lib/fx.js orgasmOf) has its parent's shape: a spurt shows its own velocity and the
  // shape of all of them (spurtsOnly), a pulse its parent's card. Its presets play while hovered (120 ms), a click is one step.
  import { onDestroy, untrack } from 'svelte';
  import { CurveEditor, IconButton, ToggleButton, Button, SegmentedControl, Icon, showContextMenu } from '../../ui/kit/index.js';
  import { followPeek, followLabel } from './strength-follow.js';
  import { slotsOf, slotInfo, beatIdle, numberItems, canDrive, modMenuItems, ENV_OPTS, THROB_DIRS, BAND_OPTS, CHOICE_OPTS } from './mod-menu.js';
  import { fmtMs } from '../../lib/video.js';
  import { fmtDuration, fmtTime } from '../../lib/time-format.js';
  import { posAt } from '../../lib/core/script.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { FX_KINDS, fxParams, fxSchema, isPointFx, isPushFx, MARKER_KEYS, SPURT_PRESETS, orgasmOf, orgasmLo, PULSED, MOMENT_PARENTS, canOnly, drivable, orderOf, withPath, drawEnv, moveDot, addDot, removeDot } from '../../lib/fx.js';
  import { pushDots, smoothPath, moveEnvDot, addEnvDot } from '../../lib/fx-handles.js';
  import { lookKind, kindLabel, kindColor } from '../../lib/fx-looks.js';
  import { scriptOf } from '../../lib/script-of.js';
  import FxEditor from './FxEditor.svelte';
  import CardFold from './CardFold.svelte';
  import FineRange from './FineRange.svelte';
  import DotCurve from './DotCurve.svelte';
  import StrokePick from './StrokePick.svelte';
  import DriveRows from './DriveRows.svelte';
  import StackRows from './StackRows.svelte';
  import LookStrip from './LookStrip.svelte';
  import { editFx, curveModel, curveTwins, choicesOf, linkMembers, hasEnv, markerModel, orgasmSpurtModel, CW, CH } from './fx-edit.js';
  import { commitFx, muteFx, bakedNote, limitReader, followKeys, machineFits, trackedOf } from './commands-fx.js';
  import { stateOf } from './looks.svelte.js';
  import { cardTargets, targetsText, amountSpec, withShape, shapeOf, dotsOver, onlyWords, driveWords, stackWords, under, idleWhy } from './card.js';
  import { machineKnots } from './deps.js';
  import { aroundPlan } from './owned-fx.js';
  import { addLength } from './mod-span.js';
  import { timelineOf } from './state.svelte.js';

  let { app, id, spurtsOnly = false } = $props();
  const fx = $derived((app.doc.fx || []).find((e) => e.id === id) ?? null);

  // ---- an edit: previewed, one undo step ----
  let live = $state.raw(null), any = false, group = null, from = null, timer = null, acc = {};   // live: the edit going on (modifier -> modifier)
  const me = $derived(live && from ? live(from.find((e) => e.id === id) ?? fx) : fx);   // as the edit leaves it, before the document has it
  const targets = $derived(fx ? cardTargets(app, id) : []), many = $derived(targets.length > 1), same = $derived(targets.every((e) => lookKind(e) === lookKind(fx)));
  const writeAll = (list, fn, all) => targets.filter((e) => all || lookKind(e) === lookKind(fx)).reduce((l, e) => editFx(l, e.id, fn), list);
  const flush = () => { clearTimeout(timer); timer = null; if (group && live) app.doc.fx = writeAll(from, live, any); };
  function put(fn, { all = false } = {}) {
    if (!fx) return;
    if (!group) { group = app.begin(`Modifier: ${many ? targetsText(targets) : FX_KINDS[fx.kind]?.label ?? fx.kind}`); from = app.doc.fx; if (fx.baked) app.toast(bakedNote(app, fx)); }
    any = all; live = fn;
    timer ??= setTimeout(flush, 60);
  }
  const end = () => { const g = group; clearTimeout(timer); timer = null; group = null; live = null; acc = {}; return g; };
  function commit() { if (!group) return; flush(); end().commit(); readNotes(); }
  function cancel() { end()?.cancel(); }
  const once = (fn, o) => { put(fn, o); commit(); };
  onDestroy(commit);
  /** A number of its curve (kit CurveEditor): key -> v. */
  function preview(key, v) {
    if (!fx) return;
    const p0 = fxParams(group ? from.find((e) => e.id === id) : fx);
    // an orgasm: hold or band is decided from the params at the press (p0), not per frame; a deep hold's ceiling goes with its
    // deep end, and the ceiling never goes under the deep end
    const o = fx.kind === 'orgasm' && (key === 'lo' ? orgasmLo(p0, v) : key === 'hi' ? { hi: Math.max(v, p0.lo) } : null), patch = (acc = { ...acc, ...(o || { [key]: v }) });
    put((e) => { const params = { ...e.params, ...patch }; for (const k of Object.keys(params)) if (params[k] === undefined) delete params[k]; return { ...e, params }; });
  }

  // ---- what it is ----
  const p = $derived(me ? fxParams(me) : null);   // paw-x11iy: a knotting with no mode is cycles (Knotting); a Tie / Untie / push stores its own
  const single = $derived(fx?.kind === 'knotting' && p.mode === 'single'), unknot = $derived(fx?.kind === 'knotting' && p.mode === 'unknot'), push = $derived(isPushFx(fx));
  const linked = $derived(fx?.link ? linkMembers(app.doc.fx || [], id).length : 0);
  // a single throb (one beat long): its one beat, no period / envelope; decided from the press while a drag is open
  const point = $derived(PULSED.has(fx?.kind) && fxParams(live && from ? from.find((e) => e.id === id) ?? fx : fx).period >= fx.t1 - fx.t0);
  // paw-d1g7: a spurt inside an orgasm is its marker: the orgasm's spurt shape, only its velocity of its own
  const owner = $derived(isPointFx(fx) ? orgasmOf(app.doc.fx || [], fx) : null), pulseOwner = $derived(owner && PULSED.has(owner.kind) ? owner : null);
  const around = $derived(fx && !owner && MOMENT_PARENTS[fx.kind] ? aroundPlan(timelineOf(app), fx, addLength(app)) : null);
  const color = $derived(fx ? kindColor(lookKind(fx)) : ''), look = $derived(me && !pulseOwner ? stateOf(app, me) : null);
  const model = $derived(!me || pulseOwner || push ? { lines: [], handles: [] } : owner ? markerModel(fxParams(owner), p.vel) : curveModel(me.kind, p, point, beatIdle(app, me)));
  const tint = (l) => (l.kind && l.kind !== 'curve' ? l : { color, ...l });   // its kind's color, as on the lane
  const twin = (s) => ({ key: s.key, label: s.label, value: p[s.key] ?? s.default, min: s.min, max: s.max, step: s.step, unit: s.unit });
  const twins = $derived(!fx || push || !same ? [] : owner ? fxSchema('spurt').filter((s) => s.key === 'vel').map(twin) : curveTwins(fx.kind, p, model.handles, point).map((t) => (t.key === 'period' && beatIdle(app, me) ? { ...t, label: `${t.label} (not used)` } : t)));
  const choices = $derived(me && !owner ? choicesOf(me.kind, p) : []);
  const dirs = $derived(PULSED.has(fx?.kind) || ((fx?.kind === 'throb' || fx?.kind === 'wink') && !owner));   // a lone throb / wink has its own direction too
  let showInputs = $state(untrack(() => app.settings?.get?.('timeline.fxInputs', false)) === true);   // the setting's value once, then the toggle's
  $effect(() => { const v = showInputs; untrack(() => app.settings?.set?.('timeline.fxInputs', v)); });

  // ---- a Push in / Pull out: its dots, what plays now until the first edit stores them ----
  const base = $derived(push ? scriptOf(app, 'stroke') : []), at = (u) => posAt(base, fx.t0 + u * (fx.t1 - fx.t0));
  const acting = $derived(push ? trackedOf(app).list.find((e) => e.id === id) ?? fx : null);
  const dots = $derived(push ? pushDots(me, p, base, live ? me : acting) : []);
  const moves = $derived(push ? followKeys(app, me, p) : null);
  const under0 = $derived(push && base.length > 1 ? [Array.from({ length: 121 }, (_, k) => [k / 120, at(k / 120)])] : []);
  const pathOps = { move: moveDot, add: addDot, remove: removeDot }, envOps = { move: moveEnvDot, add: addEnvDot, remove: removeDot };
  const pathMenu = (i, set) => [...(i >= 0 ? [{ label: 'As tracked here', tip: 'Follow the strokes as tracked at this dot', disabled: dots[i]?.[1] === null, run: () => set(moveDot(dots, i, dots[i][0], null)) }] : []),
    { label: 'Smooth', tip: 'The same move with one dot fewer', disabled: dots.length < 3, run: () => set(smoothPath(dots, at)) },
    { label: 'Follow the motion again', tip: 'Drop the dots and play the motion under it', disabled: !p.path, run: () => once((e) => withPath(e, null)) }];

  // ---- its amount, its curve over the span ----
  const amount = $derived(me && !(point && !isPointFx(fx)) ? amountSpec(me) : null), mixed = $derived(many && !live && amount && targets.some((e) => { const a = amountSpec(e); return a && Math.abs(a.value - amount.value) > 1e-6; }));
  const spanned = $derived(!!fx && !isPointFx(fx) && !point && hasEnv(fx.kind)), shape = $derived(spanned ? shapeOf(me) : null);

  // ---- the folded rows ----
  const S = $derived(fx && !isPointFx(fx) ? orderOf(app.doc.fx, id) : []), slots = $derived(fx ? slotsOf(fx).filter((s) => s !== 'strength') : []);
  const picks = $derived(many ? targets.every(canOnly) : canOnly(fx)), weaker = $derived(spanned && (!FX_KINDS[fx.kind].strength || p.follow > 0));
  const cur = $derived.by(() => { app.doc.axes; return fx && !isPointFx(fx) ? under(app, fx) : []; });   // read by an open row only
  const drives = $derived(me ? driveWords(me, (src) => followLabel(src, app)) : ''), free = $derived(canDrive(me) && !many ? drivable(me.kind).length - drives.split(' · ').filter(Boolean).length : 0);
  let peekOf = null;
  onDestroy(() => peekOf?.onclose());
  /** A picker's menu: the row under the pointer plays (strength-follow.js followPeek). */
  function open(el, items, label) {
    peekOf?.onclose();
    const pk = (peekOf = followPeek(app, id));
    showContextMenu(el, items, { onactive: pk.onactive, onclose: pk.onclose, label });
  }
  const cmd = (c, a) => app.commands.run(c, { id, ...a });
  const more = (ev) => open(ev.currentTarget ?? ev, [...modMenuItems(app, fx).slice(2), ...(fx.on ? [] : [{ label: 'Delete', tip: 'Delete the modifier', run: () => cmd('timeline.fx.remove') }])], 'More');

  // its looks, folded under the name (remembered as the rows are)
  let looksOpen = $state(untrack(() => app.settings?.get?.('timeline.cardOpen', {})?.look ?? false));
  function toggleLooks() { looksOpen = !looksOpen; app.settings?.set?.('timeline.cardOpen', { ...app.settings?.get?.('timeline.cardOpen', {}), look: looksOpen }); }

  // ---- the line under the name: why it does nothing, else when it is ----
  let limited = $state(''), idle = $state('');
  const lim = limitReader(app, (v) => { limited = v; });   // paw-68kqx: read when the card opens, on a change outside a drag and when a drag ends
  let idleT = 0;
  function readNotes() { lim.read(() => fx); clearTimeout(idleT); idleT = setTimeout(() => { idle = fx && !many ? idleWhy(app, fx) : ''; }, 120); }
  $effect(() => { fx; app.doc.axes; untrack(() => { if (!group) readNotes(); }); });
  onDestroy(() => { lim.stop(); clearTimeout(idleT); });
  const when = $derived(!fx ? '' : fx.t1 === fx.t0 ? fmtMs(fx.t0) : `${fmtMs(fx.t0)} – ${fmtMs(fx.t1)} · ${fmtDuration(fx.t1 - fx.t0)}`);

  // ---- spurts: the Orgasm's shape of all of them, or a spurt's own under none ----
  const shapes = $derived(fx?.kind === 'orgasm' || (fx?.kind === 'spurt' && !owner));
  const presetOn = $derived(shapes ? SPURT_PRESETS.find((q) => MARKER_KEYS.every((k) => p[k] === q.params[k])) ?? null : null);
  let peekG = null, peekT = 0;
  const withPreset = (q) => editFx(app.doc.fx, id, (e) => ({ ...e, params: { ...e.params, ...q.params } }));
  function peek(q) {
    clearTimeout(peekT);
    peekT = setTimeout(() => { if (!fx) return; peekG ??= app.begin('Spurts (preview)', { preview: true }); app.doc.fx = withPreset(q); }, 120);
  }
  function unpeek() { clearTimeout(peekT); const g = peekG; peekG = null; g?.cancel(); }
  function pickPreset(q) { unpeek(); commitFx(app, `${fx.kind === 'orgasm' ? 'Spurts' : 'Spurt'}: ${q.label}`, withPreset(q)); }
  onDestroy(unpeek);
  const spurts = $derived(fx?.kind === 'orgasm' ? orgasmSpurtModel(p) : null);
  const spurtTwins = $derived(fx?.kind === 'orgasm' ? fxSchema('orgasm').filter((s) => MARKER_KEYS.includes(s.key)).map(twin) : []);

  // the Machine panel's simulation (machine/lane-events.svelte.js), when it is open: does this knot go in, and a fit of
  // the One knot timing so that the simulated knot goes in when the effect pops (one undo step)
  const mk = $derived(fx?.kind === 'knotting' && machineKnots ? machineKnots.verdict(app, fx.t0, fx.t1) : null);
  const mkText = $derived(machineKnots ? machineKnots.text(mk) : ''), mkReady = $derived(!!machineKnots?.ready(app));
  // (paw-3fts review: the fit runs in slices between frames; an edit to this effect meanwhile wins, the fit is dropped)
  let fitting = $state(false);
  function fitMachine() {
    cmd('timeline.fx.fitMachine');
    const job = machineFits.get(app);
    if (job) { fitting = true; job.finally(() => { fitting = false; }); }
  }
  const fitTip = $derived(!fx || many || point ? '' : fx.kind === 'shape' ? 'Fit the stroke profile to the tracked motion' : fx.kind === 'throbbing' ? 'Fit the beat period to the tracked pulses' : push && (!moves || p.path) ? 'Fit the timing to the tracked motion, levels stay'
    : single || unknot ? `Fit the ${unknot ? 'pull' : 'push'} and pop timing to the tracked motion` : '');
</script>

{#snippet spurtShape()}
  <div class="presets" role="group" aria-label="Spurt presets" onpointerleave={unpeek}>
    {#each SPURT_PRESETS as q (q.id)}<Button size="sm" variant="ghost" pressed={presetOn?.id === q.id} tip={q.tip} data-testid="spurt-preset"
      onpointerenter={() => peek(q)} onclick={() => pickPreset(q)}>{q.label}</Button>{/each}
  </div>
{/snippet}
{#snippet spurtCurve()}
  <CurveEditor W={CW} H={CH} height={110} lines={spurts.lines.map(tint)} handles={spurts.handles.map((h) => ({ color, ...h }))} twins={spurtTwins} clear bind:showInputs
    label="Orgasm spurts" onpreview={preview} oncommit={commit} oncancel={cancel} />
{/snippet}
{#snippet split()}<Button size="sm" variant="ghost" tip="Split the Orgasm at the playhead" onclick={() => app.commands.run('timeline.marks.splitOrgasm', { id })}>Split here</Button>{/snippet}
{#snippet plus()}
  <IconButton size="sm" icon="plus" label="Let a number follow something" disabled={!free} tip={free ? 'Pick a number, then what it follows' : 'Every number follows something'} data-testid="fx-drive-add" onclick={(ev) => { const el = ev.currentTarget; const N = numberItems(app, fx, { free: true }); open(el, N.length === 1 ? N[0].items : N, 'Driven by'); }} />
{/snippet}

{#if fx && pulseOwner}
  <div class="fxe">
    <p class="dim" data-help={fx.kind === 'wink' ? 'modifiers-reference#wink' : 'modifiers-reference#throb'}>Its shape is the {FX_KINDS[pulseOwner.kind].label}'s</p>
    {#key pulseOwner.id}<FxEditor {app} id={pulseOwner.id} />{/key}
  </div>
{:else if fx && spurtsOnly}
  <div class="fxe nested" data-testid="spurts-all">
    <div class="opts"><b class="sub">All spurts in the Orgasm</b><span class="grow"></span>{@render split()}</div>
    {@render spurtShape()}{@render spurtCurve()}
  </div>
{:else if fx}
  <div class="fxe" data-testid="fx-card" data-kind={lookKind(fx)}>
    <div class="head">
      <i class="dot" style:background={many && !same ? 'var(--tx-mut)' : color}></i><b>{targetsText(targets)}</b>
      {#if same}<span class="look"><Button size="sm" variant="ghost" iconRight="chevron-down" pressed={looksOpen} aria-expanded={looksOpen} tip="Its look: open to try others" data-testid="fx-look" onclick={toggleLooks}>{many ? 'Look' : look.text}</Button></span>{:else}<span class="grow"></span>{/if}
      <ToggleButton size="sm" icon="hash" bind:pressed={showInputs} label={showInputs ? 'Hide numbers' : 'Show numbers'} disabled={!twins.length} tip={push ? 'Right-click a dot to type its depth' : twins.length ? undefined : 'No numbers for these together'} />
      <ToggleButton size="sm" icon={fx.muted ? 'eye-off' : 'eye'} pressed={!!fx.muted} label="Mute" tip="Turn the layer off; nothing is deleted" onclick={() => muteFx(app, id)} />
      <IconButton size="sm" icon="more" label="More" tip="Strokes, stack, copy, reset and more" data-testid="fx-more" onclick={more} />
    </div>
    <div class="state">
      {#if many}<span>Edits go to all of them</span>
      {:else if idle}<span class="warn" role="status" data-testid="fx-idle" {@attach tooltip(idle)}>{idle}</span>{:else if limited}<span class="cutoff" data-testid="fx-limited" {@attach tooltip(limited)}>{limited}</span>
      {:else}<span class="k-num">{when}</span>{/if}
      {#if owner}<span>in the orgasm</span>{/if}
      {#if linked > 1}<span class="grow"></span><span data-help="modifiers-reference#copy-split-link-and-mute/link" {@attach tooltip('Linked: edits go to all of them, spans stay their own')}>linked ×{linked}</span>
        <Button size="sm" variant="ghost" onclick={() => app.commands.run('timeline.fx.unlink', { id })} data-help="modifiers-reference#copy-split-link-and-mute/separate-them-again" tip="Unlink: each keeps the values it has now">unlink</Button>{/if}
    </div>
    {#if looksOpen && same}<LookStrip {app} {fx} />{/if}
    {#if mkText}<div class="warn" role="status" data-help="modifiers-reference#the-right-click-menu/fit-to-the-machine"><Icon name="warning" size={14} /> Machine: {mkText}</div>{/if}

    {#if same}
      {#if push}
        <DotCurve dots={dots} max={100} {at} lines={under0} play={moves} ops={pathOps} height={150} {color} label="{FX_KINDS[fx.kind].label} path" testid="fx-path" menu={pathMenu}
          word={(v, i) => (v == null ? `${i === 0 ? 'from' : i === dots.length - 1 ? 'ends' : 'here'} as tracked` : `${Math.round(v)}`)} onput={(D) => put((e) => withPath(e, D))} oncommit={commit} oncancel={cancel} />
      {:else if model.handles.length || model.lines.length}
        <CurveEditor W={CW} H={CH} height={150} lines={model.lines.map(tint)} handles={model.handles.map((h) => ({ color, ...h }))} {twins} clear bind:showInputs
          label="{FX_KINDS[fx.kind]?.label} curve" onpreview={preview} oncommit={commit} oncancel={cancel} />
      {/if}
      {#if fx.kind === 'orgasm' || dirs || choices.length || fitTip}
        <div class="opts">
          {#if fx.kind === 'orgasm'}<SegmentedControl size="sm" label="Orgasm depth" options={BAND_OPTS} value={p.hi === p.lo ? 'hold' : 'band'} onchange={(v) => cmd('timeline.fx.orgasmMode', { mode: v })} />{/if}
          {#if dirs}<SegmentedControl size="sm" label="{fx.kind === 'winking' || fx.kind === 'wink' ? 'Wink' : 'Throb'} direction" options={THROB_DIRS} value={p.dir} onchange={(v) => cmd('timeline.fx.dir', { dir: v })} />{/if}
          {#each choices as c (c.key)}<SegmentedControl size="sm" label={c.label} options={CHOICE_OPTS[fx.kind]?.[c.key] ?? c.choices} value={c.value} onchange={(v) => once((e) => ({ ...e, params: { ...e.params, [c.key]: v } }))} />{/each}
          <span class="grow"></span>
          {#if fx.kind === 'match'}<Button size="sm" variant="ghost" icon="copy" onclick={() => cmd('timeline.fx.fit')} tip="Now: {p.at == null ? 'the one in the middle of the span' : `the stroke at ${fmtTime(p.at)}`}">Copy the stroke at the playhead</Button>{/if}
          {#if fitTip}<Button size="sm" variant="ghost" icon="wand" onclick={() => cmd('timeline.fx.fit')} tip={fitTip}>Fit from motion</Button>{/if}
          {#if single}<Button size="sm" variant="ghost" onclick={fitMachine} disabled={!mkReady || fitting} tip={mkReady ? 'Fit the push so the Machine\'s knot goes in at the pop' : 'Needs the Machine panel open in Machine mode'}>Fit to the Machine</Button>{/if}
        </div>
      {/if}
      {#if fx.kind === 'spurt' && !owner}{@render spurtShape()}{/if}
    {/if}

    {#if amount}
      <div class="set"><span class="l">Amount</span><FineRange value={mixed ? null : amount.value} min={amount.min} max={amount.max} step={amount.step} dflt={amount.dflt} unit={amount.unit} scale={amount.scale} label="Amount" tip={amount.tip} testid="fx-amount"
        oninput={(v) => put((e) => amountSpec(e)?.set(e, v) ?? e, { all: spanned })} oncommit={commit} oncancel={cancel} /></div>
    {/if}
    {#if around}
      <div class="opts"><Button size="sm" variant="ghost" data-help="timeline#right-click-a-modifier-or-a-moment/select-the-orgasm-make-an-orgasm-around-it" tip={around.tip} onclick={() => app.commands.run('timeline.marks.orgasmAround', { id })}>{around.label}</Button></div>
    {/if}
    {#if owner}{#key owner.id}<FxEditor {app} id={owner.id} spurtsOnly />{/key}{/if}
    {#if spanned}
      <div class="over">
        <div class="set"><span class="l">Over the span</span><SegmentedControl size="sm" label="Amount over the span" options={ENV_OPTS} value={shape} onchange={(k) => once((e) => (amountSpec(e) ? withShape(e, k) : e), { all: true })} /></div>
        <DotCurve dots={dotsOver(me)} ops={envOps} height={64} scale={100} {color} label="Amount over the span" testid="fx-env" word={(v) => `${Math.round(v * 100)} %`} tips={'Drag: when and how much\nShift: fine · double-click: remove'}
          onput={(D) => put((e) => (amountSpec(e) ? drawEnv(e, D) : e), { all: true })} oncommit={commit} oncancel={cancel} />
      </div>
    {/if}

    <div class="folds">
      {#if spurts && same}
        <CardFold {app} name="spurts" label="Each spurt" words={presetOn?.label ?? 'your own'} tip="The kicks of every spurt in it" open extra={split}>{@render spurtShape()}{@render spurtCurve()}</CardFold>
      {/if}
      {#if picks}
        <CardFold {app} name="only" label="Which strokes" words={many && targets.some((e) => onlyWords(e) !== onlyWords(fx)) ? 'different' : onlyWords(me)} tip="Play on some of the strokes only">
          <StrokePick {app} e={me} {cur} {color} put={(fn) => put(fn, { all: true })} done={commit} {cancel} /></CardFold>
      {/if}
      {#if !many && (slots.length || canDrive(fx) || weaker)}
        <CardFold {app} name="drive" label="Driven by" words={[...slots.map((s) => slotInfo(app, me, s).word), drives || (p.follow > 0 ? 'weaker on small strokes' : '')].filter(Boolean).join(' · ') || 'nothing'} tip="What its numbers follow along the span" extra={canDrive(fx) ? plus : null}>
          <DriveRows {app} e={me} {cur} {slots} {open} {put} done={commit} {cancel} {weaker} /></CardFold>
      {/if}
      {#if S.length && !many}
        <CardFold {app} name="stack" label="Stack here" words={stackWords(S)} tip="The modifiers over it, in the order they play"><StackRows {app} {S} {id} /></CardFold>
      {/if}
    </div>
  </div>
{/if}

<style>
  .fxe { display: flex; flex-direction: column; gap: var(--space-3); padding: 0 var(--space-3); width: 360px; max-width: calc(100vw - 32px); container: fxe / inline-size; }
  .head, .opts, .set, .state { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
  .head { min-height: 24px; }
  .head b { flex: none; color: var(--tx-hi); font-weight: 600; margin: 0 var(--space-1); }
  .state { min-height: 18px; margin-top: calc(-1 * var(--space-2)); gap: var(--space-2); font-size: var(--fs-1); color: var(--tx-mut); white-space: nowrap; }
  .state .k-num { font-size: inherit; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .opts { flex-wrap: wrap; row-gap: var(--space-1); }
  .dot { width: 8px; height: 8px; border-radius: var(--radius); flex: none; }
  .look { display: flex; flex: 1; min-width: 0; }
  .cutoff { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .l { flex: none; min-width: 74px; font-size: var(--fs-1); font-weight: 600; color: var(--tx-mut); white-space: nowrap; }
  .over { display: flex; flex-direction: column; gap: var(--space-2); }
  .over .set { flex-wrap: wrap; row-gap: var(--space-1); }
  .over .set > :global(.k-segmented-control) { margin-left: auto; }
  /* a narrow Inspector: the choices' own padding goes first, then the starting shapes go under their label and Amount's label takes only its own width */
  @container fxe (max-width: 256px) { .fxe :global(.k-segmented-control) { --px: var(--space-2); } }
  @container fxe (max-width: 216px) { .over .set > :global(.k-segmented-control) { margin-left: 0; } .set > .l { min-width: 0; } }
  .folds { display: flex; flex-direction: column; }
  .folds:empty { display: none; }
  .dim { margin: 0; color: var(--tx-mut); font-size: var(--fs-1); }
  .grow { flex: 1; }
  .sub { font-size: var(--fs-1); font-weight: 600; color: var(--tx-mut); }
  .presets { display: flex; flex-wrap: wrap; gap: var(--space-1); }
  .nested { width: auto; padding: 0; }
  .warn { display: flex; align-items: center; gap: var(--space-1); color: var(--warn-ink, var(--warn)); font-size: var(--fs-1); }
</style>
