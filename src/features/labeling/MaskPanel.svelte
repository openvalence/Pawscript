<!--
  MaskPanel: the dataset painter's mask chain for one part, in the script graph's own editor (features/graph/GraphEditor.svelte)
  driven by the painter's MaskChains controller (maskchains.svelte.js). It takes the whole view; the picture is a window over it
  (LabelWorkspace.svelte, kit WindowFrame); its bar is fixed height. Keys and the wheel stay in it (data-own-input: the Groups tool leaves its wheel, the
  peek key and Tab here): the painter's own keys (Delete, Ctrl+Z, letters) would act on the painted groups otherwise. The arrows
  move to the previous / next picture, except while a value control has focus.
-->
<script>
  import { untrack } from 'svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import ToggleButton from '../../ui/kit/ToggleButton.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import GraphEditor from '../graph/GraphEditor.svelte';
  import { GraphUI } from '../graph/ui.svelte.js';
  import { eventChord } from '../../app/keymap.js';
  import { partWord, INNER } from '../tracking/groups.js';
  import { sourceLabel, flowParts, FLOW_PRESETS, nestOrder, paintedMaps, TEMPLATES } from './maskchains.svelte.js';
  import Popover from '../../ui/kit/Popover.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import Chip from '../../ui/kit/Chip.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import NumberField from '../../ui/kit/NumberField.svelte';

  let { app, ws } = $props();
  // svelte-ignore state_referenced_locally
  const ctl = ws.masks, ui = new GraphUI(app);

  const heat = $derived(ws.maskScratch ? ws.maskTests.currentArgs?.heat ?? null : ws.heat && ws.heat.key === ws.current?.key ? ws.heat : null);
  const parts = $derived.by(() => {
    const byScore = Object.entries(heat?.parts || {}).sort((a, b) => (b[1].score ?? 0) - (a[1].score ?? 0)).map(([n]) => n);
    return [...new Set([...byScore, ...Object.keys(ctl.stored), ...(ctl.part ? [ctl.part] : [])])];
  });
  $effect(() => {
    if (ctl.part) return;
    const solo = ws.heatSolo?.startsWith('p:') ? ws.heatSolo.slice(2) : '';
    const first = solo || parts[0];
    if (first) untrack(() => ctl.setPart(first));
  });
  // the picture's sources, then one run per change of the chain or the picture (in the worker: chainworker.js)
  const painted = $derived.by(() => { const size = ws.G.size; return ws.ready && size ? paintedMaps(ws.parts, size) : []; });
  // a scratch picture in the window: the chain runs on its heat (no painted groups); else on the dataset picture on screen
  const sx = $derived(ws.maskScratch ? ws.maskTests.currentArgs : null);
  const picture = $derived(ws.maskScratch ? (ws.maskTests.current ? { id: ws.maskTests.current.id, image: ws.maskTests.fileOf(ws.maskTests.current) } : null) : ws.current ? { id: ws.current.key, image: ws.current.path } : null);
  $effect(() => { const args = sx ? { ...sx, parts, picture } : { heat, size: ws.G.size, painted, parts, picture, pixels: ws.pixels }; void ctl.part; void ctl.sam?.version; untrack(() => ctl.setSources(args)); });
  $effect(() => { void ctl.graph; void ctl.sources; untrack(() => ctl.evaluate()); });
  // preview on click: the selected node's (or wire's) output is what the picture window shows; the Mask node shows the result
  $effect(() => {
    const one = ui.one, wire = ui.wire;
    if (!ctl.previewOn) return;
    untrack(() => {
      const l = wire && ctl.graph.links.find((x) => x.id === wire);
      if (l) ctl.setProbe(l.from, l.out); else if (one) ctl.setProbe(one);
    });
  });

  // the parts in evaluation order (a part after those its chain reads through Part result), numbered
  const ord = $derived(ctl.orderOf(parts));
  // numbered by flow (the parts of one flow share its number): '1 genitals: penis', '2 torso'; an inner section indented under its
  // owner with the owner's number and a letter: '1 penis', '1a knot'
  const partOpts = $derived.by(() => {
    const num = new Map(), list = nestOrder(ord.order), sub = new Set(list.filter((n, i) => i > 0 && INNER[list[i - 1]] === n)); let k = 0, last = 0;
    return list.map((n) => {
      const f = ctl.flowOf(n), key = f ? f.id : n;
      if (!sub.has(n) && !num.has(key)) num.set(key, ++k);
      const at = sub.has(n) ? `  ${last}a` : (last = num.get(key));
      return { value: n, label: `${at} ${f ? `${f.name}: ` : ''}${partWord(n)}`, hint: f ? 'flow' : ctl.isEdited(n) ? 'edited' : '' };
    });
  });
  const flow = $derived(ctl.flowOf(ctl.part));
  // New flow: a name and its parts (the genitals grouping offered as a start)
  let newOpen = $state(false), newName = $state(''), newParts = $state(new Set()), newSeed = $state(false), orderOpen = $state(false);
  const flowChoices = $derived(nestOrder([...new Set([...parts, ...FLOW_PRESETS.flatMap((p) => p.parts)])]));
  const togglePart = (p) => { const s = new Set(newParts); if (s.has(p)) s.delete(p); else s.add(p); newParts = s; };
  function makeTemplate(name, keep) {
    const r = ctl.newTemplate(name, { keep }); newOpen = false;
    const lost = [...r.replaced, ...r.dropped];
    app.toast?.(r.kept.length ? `${r.parts.length ? name : 'Nothing made'}; own chain kept: ${r.kept.map(partWord).join(', ')}` : `${name}: ${r.parts.length} parts${lost.length ? `; replaced ${lost.map(partWord).join(', ')} (Ctrl+Z restores)` : ''}`, 'quiet');
  }
  function createFlow() { ctl.newFlow(newName.trim(), [...newParts], { seed: newSeed }); newOpen = false; newName = ''; newParts = new Set(); }
  const ORDERS = [{ value: 'fixed', label: 'fixed' }, { value: 'cleanest', label: 'cleanest first' }];
  function flowMenu(e) {
    const outside = parts.filter((p) => !(flow ? flowParts(flow) : [ctl.part]).includes(p));
    showContextMenu(e.currentTarget, [
      { label: 'New flow…', icon: 'add', run: () => { newParts = new Set([ctl.part]); newOpen = true; } },
      { label: 'Add part to this flow', items: outside.length ? outside.map((p) => ({ label: partWord(p), run: () => ctl.addPart(p) })) : [{ label: 'No other part', disabled: true }] },
      ...(flow ? [{ label: 'Priority…', run: () => { orderOpen = true; } }, { label: `Split ${partWord(ctl.part)} out`, run: () => ctl.splitPart(ctl.part) }] : []),
    ]);
  }
  const err = $derived(ctl.diags.find((d) => d.severity === 'error'));
  // the heat grid of the picture shown: lengths are in px at 1000, the grid says how fine one cell is
  const gridNote = $derived.by(() => { const l = Object.values(heat?.parts || {})[0] || Object.values(heat?.tags || {})[0]; return l ? `heat ${l.w} x ${l.h}, ${heat.source === 'taggerine' ? 'taggerine' : 'Hydra'}` : ''; });
  const poolN = $derived(ws.pool.filter((x) => x.dataset === ws.datasetId && x.part === ctl.part).length);
  const n = $derived(ctl.output ? ctl.statusOf(ctl.output.node).summary : '');
  function copyMenu(e) {
    const others = parts.filter((x) => x !== ctl.part);
    showContextMenu(e.currentTarget, others.length ? others.map((x) => ({ label: `${partWord(x)}${ctl.isEdited(x) ? '' : " (today's rule)"}`, run: () => ctl.copyFrom(x) }))
      : [{ label: 'No other part on this picture', disabled: true }]);
  }
  async function copyText(text, what) {
    try { await navigator.clipboard.writeText(text); app.toast?.(`${what} copied`, 'quiet'); } catch (e) { app.toast?.(String(e?.message || e), 'error'); }
  }
  async function exportFile() {
    const text = ctl.exportText(), name = `mask-${ctl.part}.pawgraph`;
    if (app.backend?.isTauri && app.backend.saveDialog) {
      const p = await app.backend.saveDialog({ defaultPath: name, filters: [{ name: 'Pawscript graph', extensions: ['pawgraph'] }] });
      if (p) { await app.backend.writeText(p, text); app.toast?.(`Exported ${name}`, 'ok'); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  // a value control with focus keeps its arrows (data-arrow-nav: the app's key guard passes them); elsewhere they move picture to picture
  const FIELD = 'input, select, textarea, [role=combobox], [role=listbox], [role=option], [role=slider], .k-number-field';
  const isField = (el) => !!el?.closest?.(FIELD);
  let fieldFocus = $state(false);
  // Blender's connect to viewer: Ctrl+Shift+click on a node previews its output, the toggle on or off
  function viewer(e) {
    const id = e.ctrlKey && e.shiftKey && e.button === 0 ? e.target.closest?.('[data-gid]')?.dataset.gid : null;
    if (!id) return;
    e.preventDefault(); e.stopPropagation();
    ctl.setProbe(id);
  }
  // keys inside the panel: the canvas's own (Blender's node editor, maskkeys.js); nothing reaches the painter's key map but the
  // arrows (picture to picture)
  function keydown(e) {
    const chord = eventChord(e), inField = !!e.target.closest?.('input, textarea, select, [contenteditable], [role=combobox], [role=listbox]');
    if (!chord || /^Arrow(Left|Right)$/.test(chord)) return;
    e.stopPropagation();
    if (inField) return;
    const ed = ui.editor, act = ctl.keyAction(chord), anySel = () => ui.sel.size > 0;
    if (!act || (act === 'confirm' && !ed?.grabbing)) return;   // Enter confirms a grab; else it is the focused control's
    e.preventDefault();
    if (ed?.grabbing && act !== 'confirm' && act !== 'escape') return;   // a grab holds the keys but its own
    const DO = {
      delete: () => ed?.remove(false), dissolve: () => ed?.remove(true),
      duplicate: () => ed?.duplicate({ grab: true, keepInputs: true }), grab: () => ed?.grab(),
      add: () => ed?.openPalette({}),
      toggleAll: () => (anySel() ? ed?.selectNone() : ed?.selectAll()), selectAll: () => ed?.selectAll(), selectNone: () => ed?.selectNone(),
      mute: () => ed?.toggleMute(), collapse: () => ed?.toggleCollapse(),
      fit: () => ed?.fit(), frame: () => ed?.frameSelection(),
      probe: () => { const id = ed?.current?.() || ui.one; ctl.setProbe(ctl.probe?.node === id ? null : id); },
      copy: () => ed?.copy(), paste: () => ed?.paste(),
      undo: () => ctl.undo(), redo: () => ctl.redo(),
      confirm: () => ed?.confirmGrab(),
      escape: () => (ed?.grabbing ? ed.cancelGrab() : ed?.escapable?.() ? ed.escape() : ctl.probe ? ctl.setProbe(null) : ws.setMask(false)),
    };
    DO[act]?.();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="mp" data-testid="label-mask-panel" data-arrow-nav={fieldFocus ? '' : null} onkeydown={keydown} onwheel={(e) => e.stopPropagation()} onpointerdowncapture={viewer}
     onfocusin={(e) => { ui.focused = true; fieldFocus = isField(e.target); }} onfocusout={() => { ui.focused = false; fieldFocus = false; }}>
  <div class="mbar" role="toolbar" aria-label="Mask chain">
    <span class="k-caps">Mask chain</span>
    <span class="mpart"><Select size="sm" options={partOpts} value={ctl.part} label="Part" full placeholder="No part yet" onchange={(v) => ctl.setPart(v)} /></span>
    <span class="k-hint mstate" {@attach tooltip(ctl.isEdited() ? 'Suggest uses this chain for the part' : "Suggest uses the seeder's own outlines")}>{ctl.isEdited() ? 'edited' : "today's rule"}</span>
    <Button size="sm" variant="ghost" icon="layers" onclick={flowMenu} tip="Flows: one graph making several parts">Flow</Button>
    <Popover bind:open={newOpen} label="New flow" title="New flow">
      {#snippet trigger({ props })}<span {...props} class="manchor" aria-hidden="true"></span>{/snippet}
      <div class="nf">
        <TextField size="sm" bind:value={newName} placeholder="Flow name" label="Flow name" />
        <div class="nfp">{#each flowChoices as p (p)}<Chip selected={newParts.has(p)} onclick={() => togglePart(p)}>{partWord(p)}</Chip>{/each}</div>
        <div class="nfb">{#each TEMPLATES as t (t.name)}<Button size="sm" variant="ghost" onclick={(e) => makeTemplate(t.name, e.shiftKey)} tip="A ready flow; replaces own chains, Shift keeps them">{t.name}</Button>{/each}</div>
        <div class="nfb">
          {#each FLOW_PRESETS as pr (pr.name)}<Button size="sm" variant="ghost" onclick={() => { newName ||= pr.name; newParts = new Set(pr.parts); }} tip="A suggested grouping to start from">{pr.name}</Button>{/each}
          <span class="grow"></span>
          <ToggleButton size="sm" variant="ghost" pressed={newSeed} onchange={(on) => (newSeed = on)} tip="Each part: Hotspot, Inscribed, SAM, Smooth edge">Seed and grow</ToggleButton>
          <Button size="sm" variant="primary" disabled={!newParts.size} onclick={createFlow} tip="Each part's chain comes in beside the others">Create</Button>
        </div>
      </div>
    </Popover>
    {#if flow}
      <Popover bind:open={orderOpen} label="Priority" title="Priority">
        {#snippet trigger({ props })}<span {...props} class="manchor" aria-hidden="true"></span>{/snippet}
        <div class="nf">
          <SegmentedControl size="sm" options={ORDERS} value={flow.order || 'fixed'} label="Order" onchange={(v) => ctl.setFlow({ order: v })} />
          {#each ctl.priority as p, i (p)}
            <div class="nfb">
              <span class="num k-hint">#{i + 1}</span><span class="grow">{partWord(p)}</span>
              <span class="num k-hint" {@attach tooltip('Share in its main hotspot x its height x score')}>{(ctl.cleanness[p] ?? 0).toFixed(2)}</span>
              <IconButton size="sm" icon="chevron-up" label="Earlier" disabled={flow.order === 'cleanest' || i === 0} onclick={() => ctl.movePriority(p, -1)} />
              <IconButton size="sm" icon="chevron-down" label="Later" disabled={flow.order === 'cleanest' || i === ctl.priority.length - 1} onclick={() => ctl.movePriority(p, 1)} />
            </div>
          {/each}
          <div class="nfb">
            <span class="grow k-hint" {@attach tooltip('Earlier parts are taken out of later ones, grown by this')}>Margin</span>
            <NumberField size="sm" value={flow.claimMargin ?? 3.125} min={0} max={100} step={0.5} unit="px@1000" label="Margin" oncommit={(v) => ctl.setFlow({ claimMargin: v })} />
            <ToggleButton size="sm" variant="ghost" pressed={flow.claims !== 'off'} onchange={(on) => ctl.setFlow({ claims: on ? 'on' : 'off' })} tip="Off: parts may overlap freely">Claims</ToggleButton>
          </div>
        </div>
      </Popover>
    {/if}
    <Button size="sm" variant="ghost" icon="copy" disabled={!!flow} onclick={copyMenu} tip="Start this part's chain from another part's">Copy from</Button>
    <Button size="sm" variant="ghost" icon="refresh" disabled={!ctl.isEdited() || !!flow} onclick={() => ctl.reset()} tip="Back to today's rule">Reset</Button>
    <Button size="sm" variant="ghost" icon="add" onclick={() => ui.editor?.openPalette({})} tip="Add node" shortcut="Shift+A">Add</Button>
    <ToggleButton size="sm" variant="ghost" icon="add" pressed={ws.maskTests.has(ws.current?.key)} disabled={!ws.current} onchange={() => ws.maskTests.toggle(ws.current?.key)} tip="The picture on screen in the test set (24 at most)">In test set</ToggleButton>
    <ToggleButton size="sm" variant="ghost" icon="target" pressed={ctl.previewOn} onchange={(on) => ctl.setPreview(on)} tip="Click shows a node's output · Ctrl+Shift+click always">Preview on click</ToggleButton>
    <ToggleButton size="sm" variant="ghost" icon="check" pressed={ctl.checkOn} disabled={!ctl.check} onchange={(on) => (ctl.checkOn = on)} tip="Missed hatched, overgrown dotted, spill solid">Check</ToggleButton>
    <span class="grow"></span>
    {#if ctl.chainMs >= 1}<span class="k-hint num" {@attach tooltip('The chain, each node at its last computed time')}>{Math.round(ctl.chainMs)} ms</span>{/if}
    {#if poolN}<span class="k-hint num" {@attach tooltip('Staged for the train pool: review in the sheet')}>pool {poolN}</span>{/if}
    {#if ctl.regridNotice}
      <span class="k-hint num mslot mwarn">sizes before Upscale may be 1.5 x too large
        <Button size="sm" variant="ghost" onclick={() => ctl.regrid()} tip="Tuned on taggerine: sizes x 43/64, one undo step">Rescale</Button>
        <Button size="sm" variant="ghost" onclick={() => ctl.keepSizes()} tip="Keep these sizes, never ask again">Keep</Button></span>
    {:else}
    <span class="k-hint num mslot" {@attach tooltip(err ? err.message : sourceLabel(heat) || 'No heat for this picture yet')}>{#if err}<Icon name="error" size={12} /> {err.message}{:else}{ord.cycles.length ? `cycle: ${ord.cycles[0].replace('>', ' reads ')} · ` : ''}{ctl.sam?.pending ? `SAM ${ctl.sam.pending} left · ` : ''}{n ? `${n} · ` : ''}{gridNote ? `${gridNote} · ` : ''}{sourceLabel(heat) || (ws.heatBusy ? 'reading the models' : ws.heatNote || 'no heat yet')}{/if}</span>
    {/if}
    <IconButton size="sm" icon="undo" label="Undo" tip="Undo chain edit" shortcut="Ctrl+Z" disabled={!ctl.canUndo} onclick={() => ctl.undo()} />
    <IconButton size="sm" icon="redo" label="Redo" shortcut="Ctrl+Y" disabled={!ctl.canRedo} onclick={() => ctl.redo()} />
    <IconButton size="sm" icon="list" label="Copy recipe" tip="Copy the flat recipe as text" onclick={() => copyText(ctl.recipeText(), 'Recipe')} />
    <IconButton size="sm" icon="export" label="Export" tip="Export as .pawgraph" onclick={exportFile} />
    <IconButton size="sm" icon="zoom-fit" label="Reset window" tip="Picture window back to its default place" onclick={() => ws.resetMaskWin()} />
    <IconButton size="sm" icon="close" label="Close" tip="Close the mask chain" onclick={() => ws.setMask(false)} />
  </div>
  <div class="mbody">
    {#if ctl.part}<GraphEditor {app} {ctl} {ui} />{/if}
  </div>
</div>

<style>
  .mp { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--bg); }
  .mbar { flex: none; display: flex; align-items: center; gap: 4px; height: 32px; padding: 0 6px; background: var(--bg-raised); border-bottom: 1px solid var(--line-1); overflow: hidden; white-space: nowrap; }
  .mpart { width: 168px; flex: none; }
  .mwarn { color: var(--warn-ink); }
  .manchor { display: inline-block; width: 0; height: 24px; }
  .nf { display: flex; flex-direction: column; gap: 8px; width: 320px; }
  .nfp { display: flex; flex-wrap: wrap; gap: 4px; }
  .nfb { display: flex; align-items: center; gap: 4px; }
  .mstate { flex: none; width: 10ch; }
  .grow { flex: 1 1 auto; min-width: 4px; }
  .mslot { flex: 0 1 34ch; min-width: 0; overflow: hidden; text-overflow: ellipsis; display: inline-flex; align-items: center; gap: 3px; }
  .mbody { flex: 1 1 auto; min-height: 0; display: flex; }
  .mbody > :global(.gview) { flex: 1 1 auto; }
</style>
