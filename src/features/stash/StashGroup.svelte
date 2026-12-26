<!-- StashGroup (paw-tghb8): Settings > Projects & tabs under the Stash server row: the API key (sent to the shell, kept in
     Credential Manager, never shown or written to settings), Connect, the "Stash path -> path on this PC" pairs (guessed
     on the first Connect, his edits kept after) and where Stash sees the Paw folder (pawview's mount). -->
<script module>
  import { stashClient, guessMappings, fullPair, pawViewRoot } from '../../lib/stash.js';

  /** Stores a typed key, checks the server, and guesses the path pairs while none is filled in (his blank rows go,
   *  half-filled ones stay). -> the status line;
   *  rejects with the error as the shell or Stash gave it. */
  export async function connect(app, key) {
    const S = app.settings, be = app.backend, url = S.get('stash.url').trim().replace(/\/+$/, '');
    if (!url) throw new Error('No Stash server set, type its address above');
    if (key) await be.stashKeySet(key);
    const c = stashClient(be, url);
    const v = await c.version(), { roots } = await c.config(), line = `Connected to Stash ${v}`, view = pawViewRoot(roots);
    if (view && !S.get('paw.viewPath').trim()) S.set('paw.viewPath', view);   // pawview's mount, while he has set none
    const mine = S.get('stash.paths');
    if (mine.some(fullPair)) return line;
    const pairs = await guessMappings(be, c);
    if (pairs.length) S.set('stash.paths', [...mine.filter((p) => p.stash || p.local), ...pairs]);
    const miss = roots.filter((r) => r !== view && !pairs.some((p) => p.stash === r));   // pawview's mount has no folder on this PC
    return miss.length ? `${line}; no folder on this PC matches ${miss.join(', ')}` : line;
  }
</script>

<script>
  import { Button, IconButton, TextField } from '../../ui/kit/index.js';
  import { SCHEMA } from '../../app/settings.svelte.js';
  import { onLinux } from '../../lib/system.js';

  let { app } = $props();
  let key = $state(''), saved = $state(false), busy = $state(false), status = $state(''), bad = $state(false);
  const pairs = $derived(app.settings.get('stash.paths'));
  const say = (text, err = false) => { status = text; bad = err; };
  const errText = (e) => e?.message || String(e);
  const refresh = () => app.backend.stashKeyPresent().then((v) => (saved = v), (e) => say(errText(e), true));
  $effect(() => { refresh(); });

  async function run() {
    busy = true;
    try { say(await connect(app, key.trim())); key = ''; } catch (e) { say(errText(e), true); } finally { busy = false; refresh(); }
  }
  async function forget() {
    try { await app.backend.stashKeyClear(); say('API key removed'); } catch (e) { say(errText(e), true); }
    refresh();
  }
  const setPairs = (list) => app.settings.set('stash.paths', list);
  const edit = (i, side, v) => setPairs(pairs.map((p, j) => (j === i ? { ...p, [side]: v.trim() } : p)));
</script>

<div class="sg" data-testid="stash-group">
  <span class="lbl" data-help="settings-reference#projects--tabs/stash-api-key">Stash API key</span>
  <span class="k-hint" data-help="settings-reference#projects--tabs/stash-api-key">From Stash, Settings › Security; empty when Stash has no password</span>
  <div class="line">
    <TextField size="sm" type="password" bind:value={key} label="Stash API key" placeholder={saved ? 'Saved' : 'None saved'} onenter={run} />
    <Button size="sm" icon="link" loading={busy} disabled={busy} onclick={run} tip="Save the API key and test the Stash server">Connect</Button>
    {#if saved}<Button size="sm" onclick={forget} tip="Remove the API key from {onLinux() ? 'the password store' : 'Windows Credential Manager'}">Forget key</Button>{/if}
  </div>
  {#if status}<p class:err={bad} class:k-hint={!bad} data-testid="stash-status">{status}</p>{/if}
  <span class="lbl" data-help="settings-reference#projects--tabs/stash-paths">{SCHEMA['stash.paths'].label}</span>
  <span class="k-hint" data-help="settings-reference#projects--tabs/stash-paths">{SCHEMA['stash.paths'].doc}</span>
  {#each pairs as p, i (i)}
    <div class="line" data-testid="stash-pair">
      <TextField size="sm" value={p.stash} label="Stash path" placeholder="Stash path" onchange={(v) => edit(i, 'stash', v)} />
      <TextField size="sm" value={p.local} label="Path on this PC" placeholder="Path on this PC" onchange={(v) => edit(i, 'local', v)} />
      <IconButton icon="close" size="sm" label="Remove pair" onclick={() => setPairs(pairs.filter((_, j) => j !== i))} />
    </div>
  {/each}
  <Button size="sm" icon="add" onclick={() => setPairs([...pairs, { stash: '', local: '' }])}>Add pair</Button>
  <span class="lbl" data-help="settings-reference#projects--tabs/paw-folder-in-stash">{SCHEMA['paw.viewPath'].label}</span>
  <span class="k-hint" data-help="settings-reference#projects--tabs/paw-folder-in-stash">{SCHEMA['paw.viewPath'].doc}</span>
  <TextField size="sm" value={app.settings.get('paw.viewPath')} label={SCHEMA['paw.viewPath'].label} full placeholder="Found from Stash on Connect" onchange={(v) => app.settings.set('paw.viewPath', v.trim())} />
</div>

<style>
  /* the settings rows' grid: the same left edge, and the right edge of their controls (the reset column is left free) */
  .sg { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); padding: var(--space-2) calc(var(--space-2) + var(--space-3) + 24px) var(--space-3) var(--space-4); justify-items: start; }
  .line { display: flex; align-items: center; gap: var(--space-2); width: 100%; }
  .line > :global(.k-text-field) { flex: 1 1 0; min-width: 0; }
  .lbl { font-size: var(--fs-2); margin-top: var(--space-3); }
  .err { color: var(--bad-ink); overflow-wrap: anywhere; }
  p, .k-hint { margin: 0; font-size: var(--fs-1); }
</style>
