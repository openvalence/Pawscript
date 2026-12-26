<script>
  import { untrack } from 'svelte';
  // paw-4onkx: the project page's panel, beside the cards: the selected card from top to bottom. Its preview (the video with
  // the native controls, and under it the stroke of the picked script with a playhead following the video), its actions
  // (the card's menu, menuItems: nothing new behind them), its status (LibraryStatus: a commit) and its
  // details, saved by Save into the project (open in a tab: through its document, one undo step; closed: its file,
  // details.js writeDetails) and into its Stash scene (lib/stash.js saveScene). Props: the page's app, the card and what
  // the page knows of it (its still, menu items), the Stash client, the library folder and drafts (card key -> the
  // unsaved details of a card left before Save, restored when it is selected again; the page's, gone when it closes).
  import Button from '../ui/kit/Button.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import Select from '../ui/kit/Select.svelte';
  import TextField from '../ui/kit/TextField.svelte';
  import Field from '../ui/kit/Field.svelte';
  import { showContextMenu } from '../ui/kit/contextmenu.js';
  import { tooltip } from '../ui/kit/tooltip.js';
  import { thumbKey } from './home.js';
  import { ownerOf } from './library-bulk.js';
  import LibraryStatus from './LibraryStatus.svelte';
  import { cleanDetails, writeDetails, formOf, sceneEdits } from './details.js';
  import { savedStroke, joinPath, dirName, fileName } from './project-logic.js';
  import { parse as parseProject, parseFunscript } from '../lib/io/index.js';
  import { isScriptOf } from './sources.js';
  import { findLibraryProject, libFolder } from './library-store.js';
  import { mapPath } from '../lib/stash.js';
  import { scriptOf } from '../lib/script-of.js';
  import { parseBean, evaluateBean } from '../lib/paw/vendor/paw.js';

  let { app, card: c, still = null, items = [], client = null, libRoot = null, stashUrl = '', drafts = null, onsaved, oncommitted, onclose } = $props();
  const be = $derived(app.backend);
  const yes = (p) => Promise.resolve(p).catch(() => null);
  const isFile = async (p) => !!p && !!(await yes(be.stat(p)))?.is_file;

  // ---- what the card is: its project, video, Stash scene, details and scripts, read when it is selected ----
  let info = $state.raw(null), video = $state(null), seq = 0;   // video: known first, so the preview does not wait for the rest
  async function load(c) {
    const s = ++seq, out = { key: c.key, project: null, video: null, sceneId: null, scene: null, sceneError: '', details: null, scripts: [] };
    info = null; video = null;
    if (c.scene) {
      const sc = c.scene, local = mapPath(app.settings.get('stash.paths') || [], sc.stashPath || '');
      const media = libRoot && sc.oshash ? joinPath(joinPath(libFolder(libRoot, sc.oshash), 'media'), sc.basename) : null;
      out.sceneId = sc.id;
      out.project = libRoot && sc.oshash ? (await yes(findLibraryProject(be, libRoot, { oshash: sc.oshash })))?.project || null : null;
      out.video = (await isFile(local)) ? local : (await isFile(media)) ? media : null;
      if (sc.interactive) out.scripts.push({ label: "Stash's funscript", load: async () => parseFunscript(await be.stashFunscript(stashUrl, sc.id)).script });
    } else {
      if (c.kind === 'project' && c.path && !c.plain) out.project = c.path;
      if (await isFile(c.video)) out.video = c.video;
      if (c.lib?.source?.video?.kind === 'stash') out.sceneId = c.lib.source.video.sceneId;
    }
    if (s !== seq) return;
    video = out.video;
    // the project's own script and details: the open document's, else its file's
    const owner = ownerOf(app, out.project);
    if (owner) {
      out.details = owner.doc.project?.extra?.details || null;
      out.scripts.unshift({ label: 'This project', load: async () => scriptOf(owner, 'stroke') });
    } else if (out.project) {
      const text = await yes(be.readText(out.project));
      let raw = null;
      try { raw = JSON.parse(text); } catch { /* unreadable: no details, no script */ }
      out.details = raw?.details || null;
      if (raw) out.scripts.unshift({ label: 'This project', load: async () => savedStroke(parseProject(text, { lenient: true, warnings: [] })) });
    }
    // the funscripts beside the video, and the beans of the project's published .paw
    if (out.video) {
      const names = ((await yes(be.listDir(dirName(out.video)))) || []).filter((e) => !e.is_dir && isScriptOf(e.name, fileName(out.video)));
      for (const e of names) out.scripts.push({ label: e.name, load: async () => parseFunscript(await be.readText(e.path)).script });
    }
    const pack = c.lib?.source?.pack?.path;
    if (pack && typeof be.packManifest === 'function') {
      const m = await yes(be.packManifest(pack)), st = await yes(be.stat(pack)), cache = (await yes(be.appPaths?.()))?.cache_dir;
      for (const f of (m?.files || []).filter((x) => x.role === 'bean')) {
        if (!cache || !st) break;
        out.scripts.push({ label: `${f.name} in ${fileName(pack)}`, load: async () => {
          const dir = joinPath(cache, 'paw-preview/' + thumbKey(pack, st)), file = joinPath(dir, f.name);
          if (!(await isFile(file))) await be.packUnpack(pack, dir, { only: [f.name] }).promise;
          const keys = evaluateBean(parseBean(await be.readText(file))).channels.stroke || [];
          return keys.filter((k) => k[1] != null).map(([at, v]) => ({ at, pos: v / 10 }));
        } });
      }
    }
    if (s !== seq) return;
    info = { ...out, asking: !!client && !!(out.sceneId || out.video) };
    pick = 0;
    fill();
    if (!info.asking) return;
    // the Stash scene: the library source's, else the one holding a file with the video's oshash. What is on the disk is on screen by now
    // (a Stash that is off answers after seconds, or not at all); what was typed meanwhile stays
    if (!out.sceneId) {
      const oshash = await yes(be.fileOshash(out.video));
      out.sceneId = oshash ? ((await yes(client.filesByOshash(oshash))) || []).find((f) => f.sceneIds?.length)?.sceneIds[0] ?? null : null;
    }
    if (out.sceneId) { try { out.scene = await client.scene(out.sceneId); } catch (e) { out.sceneError = e?.message || String(e); } }
    if (s !== seq) return;
    const mine = edited();
    info = { ...info, sceneId: out.sceneId, scene: out.scene, sceneError: out.sceneError, asking: false };
    fill(mine);
  }
  const key = $derived(c.key);   // the same card rebuilt (a disk scan, a tag) is not a new selection: the form keeps its edits
  $effect(() => { void key; untrack(() => load(c)); });

  // ---- the preview: the picked script as a line under the video, its playhead at the video's time ----
  let pick = $state(0), points = $state.raw(null), scriptErr = $state(''), vid = $state(), t = $state(0), dur = $state(0);
  const script = $derived(info?.scripts[pick]);   // the same one when the scene comes in: not read again
  $effect(() => {
    const sc = script, s = seq;
    points = null; scriptErr = '';
    sc?.load().then((p) => { if (s === seq) points = p || []; }, (e) => { if (s === seq) scriptErr = e?.message || String(e); });
  });
  const span = $derived(dur || points?.at(-1)?.at || 1);
  // ponytail: every point drawn; a few thousand strokes draw in a few ms, thin them if a long script ever stutters
  const line = $derived((points || []).map((p) => `${((p.at / span) * 1000).toFixed(1)},${(100 - p.pos).toFixed(1)}`).join(' '));
  const ph = $derived(Math.max(0, Math.min(1000, (t / span) * 1000)));
  let raf = 0;
  const follow = () => { cancelAnimationFrame(raf); const step = () => { if (!vid) return; t = vid.currentTime * 1000; if (!vid.paused) raf = requestAnimationFrame(step); }; step(); };
  $effect(() => () => cancelAnimationFrame(raf));

  // ---- details: each field the project's, else the Stash scene's; Stash gets only what differs from the scene as read ----
  let f = $state({}), base = $state('');
  // only the fields that were typed in are kept over a form read again: the empty ones of a scene not read yet never reach Stash
  const edited = () => { const was = JSON.parse(base || '{}'); return Object.fromEntries(Object.entries(f).filter(([k, v]) => String(v ?? '') !== String(was[k] ?? ''))); };
  function fill(mine = drafts?.get(info.key)) {
    const form = formOf(info.details, info.scene);
    base = JSON.stringify(form);
    f = { ...form, ...mine };
  }
  const dirty = $derived(!!info && JSON.stringify(f) !== base);
  $effect(() => { if (!info || !drafts) return; const k = info.key; if (dirty) drafts.set(k, edited()); else drafts.delete(k); });
  // a scene that couldn't be read is never written: Save keeps to the project
  const toStash = $derived(!!(client && info?.scene));
  const editable = $derived(!!info && (!!info.project || (!!c.scene && toStash)));
  let saving = $state(false);
  async function save() {
    // as it is now: another card can be picked, or more typed, while this is written
    const i = info, form = { ...f }, was = JSON.parse(base), mine = edited(), det = cleanDetails(form), said = [];
    saving = true;
    try {
      if (i.project) {
        try {
          const owner = ownerOf(app, i.project);
          if (owner) { owner.project.setDetails(det); said.push(owner.project.readOnly ? `app data (${fileName(i.project)} is ${owner.project.readOnly})` : 'the project'); }
          else { await writeDetails(be, i.project, det, { dataDir: (await yes(be.appPaths?.()))?.data_dir, keep: app.settings.get('backup.keep') }); said.push('the project'); }
        } catch (e) { app.toast(`Details not saved to ${fileName(i.project)}: ${e?.message || e}`, 'error', { timeout: 0 }); return; }
      }
      if (client && i.scene) {
        try {
          const sent = await client.saveScene(i.scene, sceneEdits(form, i.scene, was));
          if (sent) { said.push('the Stash scene'); i.scene = (await yes(client.scene(i.scene.id))) || i.scene; }
        } catch (e) {
          app.toast(`${said.length ? `Details saved to ${said.join(' and ')}. ` : ''}The Stash scene was not changed: ${e?.message || e}`, 'error', { timeout: 0 });
          return;
        }
      }
      if (i.project) { i.details = det; onsaved?.([[i.project, det]]); }
      if (info?.key === i.key) base = JSON.stringify({ ...JSON.parse(base), ...mine });
      app.toast(said.length ? `Details saved to ${said.join(' and ')}` : 'The Stash scene already has these details', 'ok');
    } finally { saving = false; }
  }
  // the panel shows three things of the card's menu: its first row (Open, Switch to tab, Start a project), the one that shows its file (reveal), and the whole menu behind More
  const first = $derived(items.find((x) => x.label && !x.separator && !x.items)), reveal = $derived(items.find((x) => x.reveal)), addTo = $derived(!reveal && items.find((x) => x.label === 'Add to'));
</script>

<aside class="panel" aria-label="Selected" data-testid="library-panel">
  <div class="phead">
    <h3 class="name" {@attach tooltip(c.name)}>{c.name}</h3>
    <IconButton icon="close" size="sm" label="Close the panel" class="pclose" onclick={onclose} />
  </div>

  <section class="preview" data-testid="panel-preview">
    {#if video}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video bind:this={vid} src={be.mediaUrl(video)} poster={still ? be.mediaUrl(still) : undefined} controls preload="metadata" data-testid="panel-video"
        onloadedmetadata={() => { dur = (vid.duration || 0) * 1000; }} onplay={follow} onseeked={follow} ontimeupdate={() => { t = vid.currentTime * 1000; }}></video>
    {:else if still}
      <img src={be.mediaUrl(still)} alt="" />
    {:else}
      <div class="novideo k-hint">{info ? 'No video on this PC to play' : 'Reading…'}</div>
    {/if}
    {#if info?.scripts.length > 1}
      <Select size="sm" full label="Script" options={info.scripts.map((s, i) => ({ value: i, label: s.label }))} bind:value={pick} />
    {/if}
    {#if info?.scripts.length && points?.length === 0 && !scriptErr}
      <div class="stroke none k-hint" data-testid="panel-stroke-none">No points yet</div>
    {:else if info?.scripts.length}
      <svg class="stroke" viewBox="0 0 1000 100" preserveAspectRatio="none" data-testid="panel-stroke" aria-label="Stroke of {info.scripts[pick]?.label}">
        <polyline points={line} vector-effect="non-scaling-stroke" />
        <line class="ph" x1={ph} x2={ph} y1="0" y2="100" vector-effect="non-scaling-stroke" data-testid="panel-playhead" />
      </svg>
      {#if scriptErr}<p class="k-hint">Couldn't read {info.scripts[pick]?.label}: {scriptErr}</p>{/if}
    {:else if info}
      <p class="k-hint">No script yet.</p>
    {/if}
  </section>

  {#if first}
    <section class="acts" data-testid="panel-actions">
      <Button size="sm" variant="primary" icon={first.icon} disabled={first.disabled} tip={first.tip} onclick={() => first.run()}>{first.label}</Button>
      {#if reveal}<Button size="sm" icon={reveal.icon} tip={reveal.tip} onclick={() => reveal.run()}>{reveal.label}</Button>{/if}
      {#if addTo}<Button size="sm" icon={addTo.icon} iconRight="chevron-down" disabled={addTo.disabled} tip="Add the scene to the library or a folder" onclick={(e) => showContextMenu(e.currentTarget, addTo.items)}>{addTo.label}</Button>{/if}
      {#if items.length > 2}<Button size="sm" icon="more" iconRight="chevron-down" tip="Everything the card’s right-click menu has" onclick={(e) => showContextMenu(e.currentTarget, items)}>More</Button>{/if}
    </section>
  {/if}

  <LibraryStatus {app} cards={[c]} {oncommitted} />

  {#if info && editable}
    <section class="details" data-testid="panel-details">
      {#snippet field(label, control)}
        <Field inline {label}>{#snippet children({ id })}{@render control(id)}{/snippet}</Field>
      {/snippet}
      {#snippet title(id)}<TextField {id} size="sm" full label="Title" bind:value={f.title} />{/snippet}
      {#snippet description(id)}<textarea {id} class="desc" rows="4" aria-label="Description" bind:value={f.description} spellcheck="false"></textarea>{/snippet}
      {#snippet performers(id)}<textarea {id} class="desc" rows="2" aria-label="Performers" placeholder="One per line" bind:value={f.performers} spellcheck="false"></textarea>{/snippet}
      {#snippet tags(id)}<TextField {id} size="sm" full label="Tags" placeholder="Separated by commas" bind:value={f.tags} />{/snippet}
      {#snippet creator(id)}<TextField {id} size="sm" full label="Creator" placeholder={app.settings.get('details.creator') || 'Who scripted it'} bind:value={f.creator} />{/snippet}
      {#snippet studio(id)}<TextField {id} size="sm" full label="Studio" bind:value={f.studio} />{/snippet}
      {#snippet date(id)}<TextField {id} size="sm" full type="date" label="Date" bind:value={f.date} />{/snippet}
      {#snippet rating(id)}<TextField {id} size="sm" full type="number" label="Rating" placeholder="0 to 100" min="0" max="100" bind:value={f.rating} />{/snippet}
      {@render field('Title', title)}
      {@render field('Description', description)}
      {@render field('Performers', performers)}
      {@render field('Tags', tags)}
      {#if info.project}{@render field('Creator', creator)}{/if}
      {#if toStash}
        {@render field('Studio', studio)}
        {@render field('Date', date)}
        {@render field('Rating', rating)}
      {/if}
      {#if info.sceneId && client && !info.scene && !info.asking}<p class="k-hint" data-testid="panel-scene-unread"><Icon name="warning" size={12} /> Couldn't read the Stash scene, so Save only saves to the project.{info.sceneError ? ` ${info.sceneError}` : ''}</p>{/if}
      <div class="save">
        <span class="k-hint small">{#if dirty}<b data-testid="panel-unsaved">Unsaved details</b> · {/if}Saves to {[info.project && 'the project', toStash && 'the Stash scene'].filter(Boolean).join(' and ')}{info.asking ? '. Asking Stash…' : ''}</span>
        <Button size="sm" variant="primary" icon="check" loading={saving} disabled={saving} onclick={save} data-testid="panel-save">Save</Button>
      </div>
    </section>
  {:else if info?.asking && c.scene}
    <p class="k-hint">Asking Stash…</p>
  {:else if info && c.scene}
    <p class="k-hint" data-testid="panel-scene-unread"><Icon name="warning" size={12} /> Couldn't read the Stash scene, so its details can't be edited here.{info.sceneError ? ` ${info.sceneError}` : ''}</p>
  {:else if info}
    <p class="k-hint" data-testid="panel-no-project">No project yet. Opening it starts one, and then its details can be edited here.</p>
  {/if}
</aside>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--space-5); min-width: 0; padding: var(--space-4); border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg-raised); align-self: start; max-height: 100%; overflow-y: auto; }
  .panel > :global(*) { flex: none; }
  .phead { display: flex; align-items: center; gap: var(--space-3); }
  .name { flex: 1; min-width: 0; font-size: var(--fs-3); font-weight: 500; color: var(--tx-hi); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* minmax(0, 1fr): a grid column's default min is its widest child's own width, so the date field (and long tags) pushed
     every field past the panel's edge and gave it a horizontal scroll bar */
  .preview { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); }
  video, img, .novideo { width: 100%; aspect-ratio: 16 / 9; background: var(--bg-sunken); border-radius: var(--radius); object-fit: contain; }
  .novideo { display: grid; place-items: center; }
  .stroke { width: 100%; height: 56px; background: var(--bg-sunken); border-radius: var(--radius); }
  .stroke.none { display: grid; place-items: center; }
  .stroke polyline { fill: none; stroke: var(--reality); stroke-width: 1.25; }
  .stroke .ph { stroke: var(--highlight); stroke-width: 2; }
  .acts { display: flex; flex-wrap: wrap; gap: var(--space-2, 4px); }
  .small { font-size: var(--fs-1); }
  .details { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); --field-label-w: 80px; --ctl-h: var(--ctl-h-sm); }
  .desc { width: 100%; box-sizing: border-box; resize: vertical; padding: var(--space-2) var(--space-3); border: 1px solid var(--line-ctl); border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx); font: inherit; font-size: var(--fs-2); }
  .save { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
</style>
