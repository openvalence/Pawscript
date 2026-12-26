<script>
  // The seeder dataset picker (paw-855t): at the top of the labeling workspace. Shows the active dataset and its count ("v2 · 37 labeled"),
  // switches (the image list marks, counter, next unlabeled, shuffle order and Suggest follow it), makes a new one (its name typed inline in
  // the menu: no dialog), renames, hides ("archive": nothing is ever removed from disk) and sets whether the dataset also learns from the
  // painted groups of .pawproj projects (off for a new one, on for v1). Logic: workspace.svelte.js / datasets.js.
  // Import from v2 (importer.js): the v2 labels in the same gallery tiles with their regions drawn; click / Shift+click / All shown pick,
  // Done converts them into v3 (already present ones cannot be picked) and opens the gallery on Imported.
  import Button from '../../ui/kit/Button.svelte';
  import Checkbox from '../../ui/kit/Checkbox.svelte';
  import { untrack } from 'svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { listed, archivedOf, pickerText } from './datasets.js';
  import { galleryList, GALLERY_FILTERS, markOfLabel } from './labels.js';
  import { toggleSel, rangeSel, allShown, importText } from './importer.js';
  import { groupColor } from '../tracking/colors.js';

  let { ws } = $props();
  let open = $state(false), name = $state(''), renaming = $state(''), rename = $state(''), gal = $state(false), filt = $state(null);
  // the labeled gallery: every label of the active set, newest edit first; In progress by default when any is
  const all = $derived(gal ? galleryList(ws.labeled, ws.marks, ws.skipped, 'all') : []);
  const f = $derived(filt ?? (all.some((e) => e.state === 'progress') ? 'progress' : 'all'));
  const cells = $derived(galleryList(all.map((e) => e.key), ws.marks, ws.skipped, f));
  let summary = $state('');
  const MARK = { complete: '✓✓', none: '∅', progress: '✓', '': '' };
  const TIP = { complete: 'fully labeled', none: 'nothing to label', progress: 'in progress', '': '' };
  function showGallery() { open = false; gal = true; summary = ''; ws.loadInfo(); }
  // ---- the import browse view ----
  let sel = $state.raw(new Set()), anchor = '', impF = $state('all'), saving = $state(false);
  const IMP_FILTERS = GALLERY_FILTERS.filter(([id]) => id !== 'imported');
  const byKey = $derived(new Map((ws.importList || []).map((l) => [l.key, l])));
  const impCells = $derived(ws.importList ? galleryList(byKey.keys(), new Map([...byKey].map(([k, l]) => [k, markOfLabel(l)])), new Set(), impF) : []);
  const shownKeys = $derived(impCells.map((e) => e.key));
  const allOn = $derived(shownKeys.some((k) => !ws.labeled.has(k)) && shownKeys.every((k) => ws.labeled.has(k) || sel.has(k)));
  $effect(() => { const c = impCells; untrack(() => ws.wantThumbs(c.map((e) => ({ key: e.key, path: e.image })))); });
  const shapes = (key) => { const l = byKey.get(key); return (l?.groups || []).filter((g) => g.poly?.length >= 3).map((g) => ({ c: groupColor(g.name), p: g.poly.map(([x, y]) => `${x * l.w},${y * l.h}`).join(' ') })); };
  function openImport() { open = false; sel = new Set(); anchor = ''; ws.loadImport(); }
  function closeImport() { ws.closeImport(); sel = new Set(); }
  function tap(key, ev) { sel = ev.shiftKey && anchor ? rangeSel(sel, shownKeys, anchor, key, ws.labeled) : toggleSel(sel, key, ws.labeled); anchor = key; }
  async function finish() {
    if (!sel.size || saving) return;
    saving = true;
    const r = await ws.importSelected([...sel]).finally(() => { saving = false; });
    closeImport();
    if (!r) return;
    filt = 'imported'; showGallery(); summary = importText(r, act?.name);
  }
  async function go(key) { const r = await ws.goTo(key); if (r !== 'folder') gal = false; }
  const reg = $derived(ws.ds.reg), act = $derived(ws.ds.active);
  const rows = $derived(listed(reg)), hidden = $derived(archivedOf(reg));
  const count = (d) => (d.id === reg?.active ? ws.labeled.size : ws.others.get(d.id)?.size);
  async function create() { const n = name.trim(); if (!n) return; name = ''; const id = await ws.createDataset(n); if (id) open = false; }
  async function pick(id) { open = false; await ws.switchDataset(id); }
  async function commitRename() { const id = renaming; renaming = ''; if (id) await ws.ds.rename(id, rename); }
  const key = (e) => { if (e.key === 'Escape') { open = false; renaming = ''; e.stopPropagation(); } };
</script>

{#if act}
  <div class="dsp" data-testid="dataset-picker" onkeydown={key} role="presentation">
    <Button size="sm" icon="folder" pressed={open} onclick={() => (open = !open)} data-testid="dataset-button"
      tip="Dataset: image labels, its own suggestions and score">{pickerText(act, ws.counts.labeled)}</Button>
    {#if open}
      <div class="menu" data-testid="dataset-menu">
        {#each rows as d (d.id)}
          <div class="row" class:on={d.id === reg.active}>
            {#if renaming === d.id}
              <input class="nm" bind:value={rename} onkeydown={(e) => { if (e.key === 'Enter') commitRename(); }} onblur={commitRename} aria-label="Dataset name" data-testid="dataset-rename-input" />
            {:else}
              <button type="button" class="pk" onclick={() => pick(d.id)} data-testid="dataset-row-{d.id}" aria-pressed={d.id === reg.active}>
                <span class="chk">{d.id === reg.active ? '✓' : ''}</span>{d.name}<span class="k-hint num">{count(d) != null ? ` · ${count(d).toLocaleString('en-US')} labels` : ''}{d.legacy ? ' · not moved yet' : ''}</span>
              </button>
              <button type="button" class="mini" onclick={() => { renaming = d.id; rename = d.name; }} {@attach tooltip('Rename')}>rename</button>
              {#if d.id !== reg.active}<button type="button" class="mini" onclick={() => ws.ds.archive(d.id, true)} {@attach tooltip('Hide from this list, nothing is deleted')}>hide</button>{/if}
            {/if}
          </div>
        {/each}
        <div class="row"><Button size="sm" variant="ghost" icon="list" onclick={showGallery} data-testid="dataset-gallery-open" tip="Every labeled picture of this set, newest first">Labeled · {ws.labeled.size.toLocaleString('en-US')}</Button></div>
        {#if ws.importFrom}<div class="row"><Button size="sm" variant="ghost" icon="list" onclick={openImport} data-testid="dataset-import-open" tip="Pick {ws.importFrom.name} pictures to copy into this set, converted">Import from {ws.importFrom.name}</Button></div>{/if}
        <div class="row proj">
          <span {@attach tooltip('Also learn from the groups painted in your projects')}><Checkbox size="sm" checked={act.projects} onchange={(v) => ws.ds.setProjects(act.id, v)} label="also learn from projects" /></span>
        </div>
        <div class="row new">
          <input class="nm" bind:value={name} placeholder="new dataset name" onkeydown={(e) => { if (e.key === 'Enter') create(); }} aria-label="New dataset name" data-testid="dataset-new-input" />
          <Button size="sm" disabled={!name.trim() || !!reg.error} onclick={create} data-testid="dataset-create" tip="Make an empty dataset and switch to it">New</Button>
        </div>
        {#if hidden.length}
          <div class="row hid"><span class="k-hint">hidden:</span>{#each hidden as d (d.id)}<button type="button" class="mini" onclick={() => ws.ds.archive(d.id, false)} {@attach tooltip('Show it in the list again')}>{d.name} (show)</button>{/each}</div>
        {/if}
        {#if reg.error}<div class="row"><span class="k-hint">The old labels could not be moved into v1 ({reg.error}); they are used where they are.</span></div>{/if}
      </div>
    {/if}
  </div>
{/if}
{#if gal}
  <div class="gal" data-testid="dataset-gallery" role="dialog" aria-label="Labeled pictures" tabindex="-1" onkeydown={(e) => { if (e.key === 'Escape') { gal = false; e.stopPropagation(); } }}>
    <div class="gh">
      {#each GALLERY_FILTERS as [id, text] (id)}<Button size="sm" variant="ghost" pressed={f === id} onclick={() => (filt = id)} data-testid="gallery-filter-{id}">{text}</Button>{/each}
      <span class="k-hint num">{cells.length.toLocaleString('en-US')} shown · {act?.name}{ws.readOnly ? ' · view-only' : ''}</span>
      <span class="grow k-hint" data-testid="gallery-summary">{summary}</span>
      <Button size="sm" variant="ghost" icon="close" onclick={() => (gal = false)} aria-label="Close" />
    </div>
    <div class="gg k-scroll">
      {#each cells as e (e.key)}
        <div role="button" tabindex="0" class="gc" onclick={() => go(e.key)} onkeydown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(e.key); } }} data-testid="gallery-cell" data-state={e.state} {@attach tooltip([TIP[e.state], `${e.n} group${e.n === 1 ? '' : 's'}`, e.skipped ? 'skipped for later' : '', e.imported ? 'imported, not used until edited' : ''].filter(Boolean).join(' · '))}>
          {#if ws.thumbs.has(e.key)}<img src={ws.thumbUrl(e)} alt="" loading="lazy" decoding="async" draggable="false" />{/if}
          <i class="mk">{MARK[e.state]}{e.skipped ? '»' : ''}</i><b class="num">{e.n}</b>
          {#if e.imported}<i class="imp" aria-label="imported, not used until edited">{e.imported}</i>{/if}
        </div>
      {/each}
    </div>
  </div>
{/if}
{#if ws.importList}
  <div class="gal" data-testid="import-browse" role="dialog" aria-label="Import pictures" tabindex="-1" onkeydown={(e) => { if (e.key === 'Escape') { closeImport(); e.stopPropagation(); } }}>
    <div class="gh">
      {#each IMP_FILTERS as [id, text] (id)}<Button size="sm" variant="ghost" pressed={impF === id} onclick={() => (impF = id)}>{text}</Button>{/each}
      <span class="k-hint num">{impCells.length.toLocaleString('en-US')} shown · {ws.importFrom?.name}</span>
      <span class="grow"></span>
      <span class="k-hint num cnt" data-testid="import-count">{sel.size.toLocaleString('en-US')} selected</span>
      <Button size="sm" variant="ghost" pressed={allOn} onclick={() => (sel = allShown(sel, shownKeys, ws.labeled))} data-testid="import-all" tip="Every shown picture not in this set; again: none">All shown</Button>
      <Button size="sm" disabled={!sel.size || saving} onclick={finish} data-testid="import-done" tip="Copy the selected pictures into {act?.name}, converted">Done</Button>
      <Button size="sm" variant="ghost" icon="close" onclick={closeImport} aria-label="Close" />
    </div>
    <div class="gg k-scroll">
      {#each impCells as e (e.key)}
        {@const have = ws.labeled.has(e.key)}
        <div role="button" tabindex="0" class="gc pick" class:sel={sel.has(e.key)} class:have aria-disabled={have} aria-pressed={sel.has(e.key)} onclick={(ev) => tap(e.key, ev)} onkeydown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tap(e.key, ev); } }} data-testid="import-cell" {@attach tooltip(have ? `already in ${act?.name}` : `${e.n} group${e.n === 1 ? '' : 's'}`)}>
          {#if ws.thumbs.has(e.key)}<img src={ws.thumbUrl(e)} alt="" loading="lazy" decoding="async" draggable="false" />{/if}
          {#if byKey.get(e.key)?.w}<svg viewBox="0 0 {byKey.get(e.key).w} {byKey.get(e.key).h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{#each shapes(e.key) as s, i (i)}<polygon points={s.p} fill={s.c} stroke={s.c} />{/each}</svg>{/if}
          <i class="mk">{have ? act?.name : MARK[e.state]}</i><b class="num">{e.n}</b>
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .gal { position: fixed; z-index: 75; inset: 64px 16px 88px 16px; display: flex; flex-direction: column; background: var(--bg-card); border: 1px solid var(--line-2); border-radius: var(--radius); box-shadow: var(--shadow-2); }
  .gh { display: flex; align-items: center; gap: 6px; padding: 6px; border-bottom: 1px solid var(--line-1); flex-wrap: wrap; }
  .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gg { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, 96px); gap: 4px; padding: 6px; align-content: start; }
  .gc { position: relative; width: 96px; height: 64px; padding: 0; border: 1px solid var(--line-1); background: var(--media-bg); cursor: pointer; overflow: hidden; content-visibility: auto; contain-intrinsic-size: 96px 64px; }
  .gc img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .gc:hover { border-color: var(--tx-hi); }
  .gc .mk { position: absolute; right: 2px; top: 1px; font-style: normal; font-size: var(--fs-1); line-height: 1; color: var(--ok, var(--series-green)); text-shadow: 0 0 3px var(--media-bg), 0 0 3px var(--media-bg); }
  .gc[data-state='progress'] .mk { color: var(--tx-hi); }
  .gc .imp { position: absolute; left: 2px; top: 1px; font-style: normal; font-size: var(--fs-1); line-height: 1; color: var(--bg); background: var(--warn, var(--series-yellow)); padding: 0 3px; border-radius: var(--radius); }
  .gc svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .gc svg polygon { fill-opacity: 0.3; stroke-width: 1; vector-effect: non-scaling-stroke; }
  .pick { user-select: none; }
  .pick.sel { outline: 2px solid var(--tx-hi); outline-offset: -2px; }
  .pick.have { cursor: default; opacity: 0.45; }
  .pick.have:hover { border-color: var(--line-1); }
  .cnt { width: 12ch; text-align: right; white-space: nowrap; }
  .gc b { position: absolute; left: 2px; bottom: 1px; font-weight: 500; font-size: var(--fs-1); line-height: 1; color: var(--tx-hi); background: color-mix(in srgb, var(--bg) 70%, transparent); padding: 0 3px; border-radius: var(--radius); }
  .dsp { position: relative; display: inline-flex; }
  .menu { position: absolute; top: calc(100% + 4px); left: 0; z-index: 70; min-width: 300px; display: flex; flex-direction: column; gap: 2px; padding: 6px; background: var(--bg-card); border: 1px solid var(--line-2); border-radius: var(--radius); box-shadow: var(--shadow-2); font-size: var(--fs-1); }
  .row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .row.on .pk { color: var(--tx-hi); font-weight: 600; }
  .pk { flex: 1; text-align: left; background: none; border: 0; color: var(--tx); font: inherit; padding: 3px 4px; cursor: pointer; border-radius: var(--radius); }
  .pk:hover { background: color-mix(in srgb, var(--tx) 10%, transparent); }
  .chk { display: inline-block; width: 1.2em; color: var(--ok, var(--series-green)); }
  .mini { background: none; border: 0; color: var(--tx-mut); font: inherit; text-decoration: underline dotted; cursor: pointer; padding: 0 2px; }
  .nm { flex: 1; min-width: 0; font: inherit; color: var(--tx-hi); background: var(--bg-sunken); border: 1px solid var(--line-1); border-radius: var(--radius); padding: 2px 6px; }
  .proj, .new, .hid { padding-top: 4px; border-top: 1px solid var(--line-1); margin-top: 2px; }
</style>
