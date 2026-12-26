<!-- FirstStart (paw-cdot): the first-start page: what Pawscript is, the graphics card found and what runs on it, one recommended
     download with its size (the full list is one click away), its progress, the runtime's unpack, and how the work goes in five short
     films. A new profile answers the setup's questions beside it (onboard/Questions.svelte) while it downloads, each answer kept at once;
     the films are one press away, and at the end the page waits for a press, for he may be in the middle of one. Up before the app when the runtime is not there yet (a release without runtime.zip), or the needed models are missing on a
     first start (first-start.js: `app`), and for the unpack alone when a start finds a zip to unpack (setup-screen.js: `status`,
     `first`, `free`). Every state has its own words in the same places: nothing on the page moves when one follows another.
     "Not now" when the app can run without it: the runtime is there (Settings > Models downloads later), or the one of the
     version before or for the other make of card is (the next start asks again). ondone(true): the app may start, ondone(a command's id): and run this then; ondone(false): the setup was refused. -->
<script>
  import { Button, Icon, ProgressBar } from '../../ui/kit/index.js';
  import ModelsList from './ModelsList.svelte';
  import Films from '../onboard/Films.svelte';
  import Questions from '../onboard/Questions.svelte';
  import { QUESTIONS, isNew, answered } from '../onboard/questions.svelte.js';
  import { models, choice, cardFor, download, cancel, plan, pickedIds, needsRuntime, olderRuntime, canGoOn, refresh, LATER, EMBEDDED, RECOMMENDED } from './store.svelte.js';
  import { fmtBytes, isRuntime } from './logic.js';
  import { cardWords, overall, unpackMeter } from './setup.js';
  import { setupText } from '../../app/setup-screen.js';
  import { dropped } from '../../app/sources.js';
  import { dropOnModels } from './drop.js';
  import { getCurrentWebview } from '@tauri-apps/api/webview';
  import { onMount, untrack } from 'svelte';

  let { app = null, status = null, free = null, first = null, ondone } = $props();

  const runtime = $derived(!!app && (app.settings.values, models.rt, needsRuntime(app)));
  const older = $derived(runtime && olderRuntime(app));
  const goOn = $derived(runtime && canGoOn(app));
  const canSkip = $derived(!runtime || goOn);
  const card = $derived(app && (app.settings.values, models.gpu, cardFor(app)));
  const words = $derived(card && cardWords(card, choice(app).id === 'runtime-rocm'));
  const ids = $derived(app ? (app.settings.values, models.facts, models.rt, pickedIds(app)) : []);
  const p = $derived(app && plan(ids, app));
  const parts = $derived(p && { rt: ids.filter((id) => isRuntime(EMBEDDED.models.find((m) => m.id === id))), models: ids.filter((id) => !isRuntime(EMBEDDED.models.find((m) => m.id === id))) });
  const own = $derived(EMBEDDED.models.some((m) => !m.required && models.picked[m.id] !== undefined && models.picked[m.id] !== (card?.runs && RECOMMENDED.includes(m.id))));   // he ticked something else
  const begun = $derived(ids.length > 0 && (!!models.error || Object.values(models.facts).some((f) => f.part > 0)));
  // the runtime's own folder may be on another drive than a models folder he chose: then no word on the room
  const tight = $derived(p?.free != null && p.free < p.room && !(app.settings.get('models.dir') || '').trim());

  const asking = untrack(() => !!app && isNew(app.settings));
  const home = asking ? 'setup' : 'films';
  let view = $state(home);   // the right side: 'setup' (the questions) | 'films' | 'list' (what to download)
  let phase = $state(first ? 'unpack' : 'pick');   // 'pick' | 'download' | 'unpack' | 'stop' (refused, failed) | 'ready' (asking: it waits for him) | 'open'
  const choosing = $derived(view === 'list' && (phase === 'pick' || phase === 'download'));
  let total = $state(0), rate = 0, title = $state('Set up Pawscript');
  $effect.pre(() => { if (app && phase === 'pick') title = older ? 'This version of Pawscript needs a newer runtime' : runtime ? 'Set up Pawscript' : 'Download the tracker models'; });   // kept while it downloads
  let un = $state.raw(first), meter = $state.raw({ frac: null, words: '' });
  const now = $derived.by(() => {
    if (phase !== 'download') return null;
    const j = models.job, o = overall(total, plan(ids.filter((id) => id !== j?.model), app).bytes, j, rate);
    rate = o.rate;
    return o;
  });

  // the app (App.svelte) is not up yet: this screen takes the drops itself
  onMount(() => {
    if (first) unpacked(status, free).then((ok) => ondone?.(ok));   // the page stays as it is until the app, or its downloads, are drawn
    if (!app || !window.__TAURI_INTERNALS__) return;
    const off = getCurrentWebview().onDragDropEvent(async (e) => { if (e.payload.type === 'drop') dropOnModels(app, { ...e.payload, paths: await dropped(app, e.payload.paths) }); });
    return () => off.then((f) => f()).catch(() => {});
  });

  /** Watches the shell's setup to its end. -> true; false: refused or failed (`un` has the words, the page stays). */
  async function unpacked(status, free) {
    phase = 'unpack';
    const step = unpackMeter();
    for (;;) {
      try { un = await status(); } catch { un = { state: 'failed', message: 'Setting up failed: the app shell stopped answering.' }; }
      if (un.state === 'ready') { un = { state: 'unpacking', what: 'code' }; meter = { frac: 1, words: meter.words }; return true; }
      if (un.state !== 'unpacking') { phase = 'stop'; return false; }
      meter = step(un.what, await Promise.resolve(free?.()).catch(() => null));
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  /** The app's turn. It is built in one go on this thread: the page says so and is painted first. */
  async function open(run) {
    phase = 'open';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    ondone?.(run || true);
  }
  /** Leaves for the app: whatever is not answered keeps the pick it shows. run: a command for it to start with. */
  function done(run) {
    app.settings.set('models.setupDone', true);
    if (asking) answered(app.settings); else app.settings.flush();
    return open(run);
  }
  function notNow() {
    if (goOn) sessionStorage.setItem(LATER, '1');
    return done();
  }
  let began = 0;
  const stop = () => { if (performance.now() - began > 600) cancel(app); };   // Cancel stands where Download was: the second half of a double-click is no Cancel
  async function go() {
    began = performance.now(); total = p.whole; rate = 0; phase = 'download';
    const r = await download(app, ids);
    // the runtime came: it is unpacked here, also when a model failed after it (then the page goes on with that)
    if (r === 'unpack') {
      const why = models.error;
      if (!(await unpacked(() => app.backend.portableStatus(), () => app.backend.modelsInfo(null).then((i) => i.free)))) return;
      await refresh(app);
      if (why) models.error = why;
    }
    if (models.error) phase = 'pick';
    else if (!asking) done();
    else { phase = 'ready'; app.settings.set('models.setupDone', true); app.settings.flush(); }
  }
</script>

<div class="fs" class:asking data-testid="first-start" data-phase={phase} data-models-drop>
  <div class="page">
    <section class="tell">
      <header>
        <img src={new URL('../../assets/brand/pawscript-app.svg', import.meta.url).href} alt="" width="40" height="40" />
        <h1>{title}</h1>
      </header>
      <p class="lead">Pawscript tracks the motion in a video and writes it as a funscript. Everything runs on this PC, and no video or script is uploaded.{#if app}{' '}Only this download needs the internet.{/if}</p>

      {#if words}
        <div class="card" data-testid="first-start-card" data-kind={card.kind}>
          <Icon name={card.runs ? 'check' : card.kind === 'igpu' ? 'info' : 'warning'} size={16} />
          <div>
            <b>{words.title}</b>
            {#each words.lines as l (l)}<p>{l}</p>{/each}
            {#if card.kind === 'igpu'}<Button size="sm" onclick={() => app.settings.set('models.runtime', 'runtime-rocm')} data-testid="first-start-amd">Use the AMD runtime</Button>{/if}
          </div>
        </div>
      {/if}

      <!-- the one place for the size, the progress and what went wrong; its height is kept -->
      <div class="work" data-testid="first-start-work">
        {#if phase === 'download'}
          <div class="head"><b>Downloading</b><span class="k-num big">{Math.floor(now.frac * 100)}%</span></div>
          <ProgressBar value={now.frac} aria-label="Download" data-testid="models-job" />
          <p class="k-num nums">{now.words}</p>
          <p class="k-hint">{models.job?.title || 'Starting'}. Every file is verified by its checksum.</p>
        {:else if phase === 'unpack' || phase === 'open'}
          <div class="head"><b>{phase === 'open' ? 'Opening Pawscript' : setupText(un || { state: 'unpacking' })}</b>{#if phase === 'open' || meter.frac != null}<span class="k-num big">{phase === 'open' ? 100 : Math.floor(meter.frac * 100)}%</span>{/if}</div>
          <ProgressBar value={phase === 'open' ? 1 : meter.frac} aria-label="Setting up" data-testid="setup-bar" />
          <p class="k-num nums">{phase === 'open' ? 'Setup complete' : meter.words || 'Reading the archive'}</p>
          <p class="k-hint">Unpacking runs once and takes about a minute.{#if !asking}{' '}Pawscript opens when it is finished.{/if}</p>
        {:else if phase === 'ready'}
          <div class="head"><b>Setup complete</b></div>
          <p>The tour goes through the workflow on a sample clip, from the first shot to the published script.</p>
          <p class="k-hint">The preferences are saved.</p>
        {:else if phase === 'stop'}
          <div class="head"><b>Setup stopped</b></div>
          <p class="err" data-testid="setup-error">{setupText(un)}</p>
          <p class="k-hint">{un.packaged ? 'Close Pawscript, then start it again.' : 'Close Pawscript, then see README.txt in this folder.'}</p>
        {:else}
          <div class="head"><b>{begun ? 'Left to download' : own ? 'Your choice' : 'Recommended download'}</b><span class="k-num big" data-testid="first-start-size">{fmtBytes(p.bytes)}</span></div>
          {#if models.error}
            <p class:err={!/^Canceled/.test(models.error)} data-testid="models-error">{models.error.replace(/\.?$/, '.')}</p>
          {:else}
            <p>{#if parts.rt.length}{fmtBytes(plan(parts.rt, app).bytes)} for the runtime: Python, PyTorch and FFmpeg.{' '}{/if}{#if parts.models.length}{fmtBytes(plan(parts.models, app).bytes)} for {parts.models.length === 1 ? 'one tracking model' : `${parts.models.length} tracking models`}.{:else if runtime && !card.runs}No models are needed on this PC.{/if}</p>
          {/if}
          <p class="k-hint" class:tight>{tight ? `The setup needs ${fmtBytes(p.room)} of free space, and this drive has ${fmtBytes(p.free)}.` : `${fmtBytes(p.disk)} on disk once it is set up${p.free != null ? `, ${fmtBytes(p.free)} free` : ''}.`}</p>
        {/if}
      </div>

      <div class="go">
        {#if phase === 'pick'}
          <Button variant="primary" size="lg" icon="download" disabled={!!models.job || !ids.length} onclick={go} data-testid="first-start-download">{begun ? 'Continue the download' : 'Download'}</Button>
          {#if canSkip}<Button size="lg" disabled={!!models.job} onclick={notNow} tip={goOn ? 'Uses the installed runtime; the next start asks again' : ''} data-testid="first-start-later">Not now</Button>{/if}
        {:else if phase === 'download'}
          <Button size="lg" disabled={!models.job} onclick={stop} tip="Keeps what is downloaded so far, to continue later" data-testid="first-start-cancel">Cancel</Button>
        {:else if phase === 'ready'}
          <Button variant="primary" size="lg" onclick={() => done()} data-testid="first-start-open">Open Pawscript</Button>
          <Button size="lg" icon="play" onclick={() => done('help.tour')} data-testid="first-start-tour">Take the tour (5 minutes)</Button>
        {/if}
      </div>
      {#if app}
        <div class="views">
          {#if view !== home && (choosing || view !== 'list')}<Button size="sm" variant="ghost" icon={asking ? 'settings' : 'film'} onclick={() => (view = home)} data-testid="first-start-back">{asking ? 'Back to the preferences' : 'Back to the workflow'}</Button>{/if}
          {#if !choosing && (phase === 'pick' || phase === 'download')}<Button size="sm" variant="ghost" icon="list" onclick={() => (view = 'list')} data-testid="first-start-choose">Choose what to download</Button>{/if}
          {#if asking && view !== 'films'}<Button size="sm" variant="ghost" icon="film" onclick={() => (view = 'films')} data-testid="first-start-films">Show the workflow</Button>{/if}
        </div>
      {/if}
    </section>

    <section class="show">
      {#if choosing}
        <div class="box"><ModelsList {app} pick /></div>
      {:else if asking && view !== 'films'}
        <div class="box ask" data-testid="first-start-questions">
          <h2>Preferences</h2>
          <Questions {app} list={QUESTIONS} />
          <p class="k-hint">Changes are saved immediately. All of these are also in Settings.</p>
        </div>
      {:else}
        <Films />
      {/if}
    </section>
  </div>
  <p class="foot k-hint">Free and open source (GPL-3.0). No account, no telemetry. Adults only.</p>
</div>

<style>
  .fs { height: 100vh; box-sizing: border-box; display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: var(--space-5); padding: var(--space-7) var(--space-7) var(--space-5); background: var(--bg); color: var(--tx); font: var(--fs-4) / var(--lh) var(--font); }
  .page { align-self: center; justify-self: center; width: min(1180px, 100%); height: min(540px, 100%); min-height: 0; display: grid; grid-template-columns: minmax(340px, 5fr) minmax(0, 7fr); gap: clamp(24px, 4vw, 56px); }
  .tell { min-width: 0; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: var(--space-6); }
  .show { min-width: 0; min-height: 0; }
  header { display: flex; align-items: center; gap: var(--space-5); }
  h1 { margin: 0; font-size: var(--fs-6); font-weight: 500; line-height: var(--lh-tight); color: var(--tx-hi); text-wrap: balance; }
  p { margin: 0; }
  b { font-weight: 500; color: var(--tx-hi); }
  .lead { text-wrap: pretty; }
  .card { display: flex; gap: var(--space-4); padding: var(--space-5); border: 1px solid var(--line-2); border-radius: var(--radius); background: var(--bg-raised); font-size: var(--fs-3); }
  .card > :global(svg) { flex: none; margin-top: 1px; color: var(--warn-ink); }
  .card[data-kind='ok'] > :global(svg), .card[data-kind='untested'] > :global(svg) { color: var(--ok-ink); }
  .card[data-kind='igpu'] > :global(svg) { color: var(--accent-ink); }
  .card > div { display: grid; justify-items: start; gap: var(--space-2); min-width: 0; }
  .work { display: grid; align-content: start; gap: var(--space-3); min-height: 116px; font-size: var(--fs-3); }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-4); font-size: var(--fs-5); }
  .big { color: var(--tx-hi); font-size: var(--fs-5); }
  .nums { color: var(--tx-val); font-size: var(--fs-2); }
  .err { color: var(--bad-ink); overflow-wrap: anywhere; }
  .tight { color: var(--warn-ink); }
  .go { display: flex; flex-wrap: wrap; gap: var(--space-4); min-height: var(--ctl-h-lg); }
  .views { display: flex; flex-wrap: wrap; margin-left: calc(-1 * var(--pad-x)); }
  .views :global(button) { color: var(--tx-mut); }
  .asking .page { height: min(640px, 100%); }
  .ask { display: grid; align-content: start; gap: var(--space-5); padding: var(--space-6); }
  h2 { margin: 0; font-size: var(--fs-5); font-weight: 500; line-height: var(--lh-tight); color: var(--tx-hi); }
  .box { height: 100%; box-sizing: border-box; overflow: auto; border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg-raised); }
  .foot { text-align: center; }
  @media (max-height: 660px) { .fs { padding-top: var(--space-6); gap: var(--space-4); } .tell { gap: var(--space-5); } }
</style>
