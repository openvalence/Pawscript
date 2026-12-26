<!-- Questions: the setup's questions (questions.svelte.js) as rows, each with its answer picked and written the moment it changes. On the
     page of the first start and in the Setup dialog. app: {backend, settings}, an app or the first start's stand-in. onfolder(): the library
     folder was changed. children: under the projects row (the dialog's move). Props {app, list, onfolder, children}. -->
<script>
  import { SegmentedControl, Select, TextField, Checkbox, Field, Button } from '../../ui/kit/index.js';
  import { applyLook } from '../../app/core-commands.js';
  import { applySetting } from '../settings/logic.js';
  import { answer, fieldOf, isNew } from './questions.svelte.js';

  let { app, list, onfolder, children } = $props();
  const get = (k) => app.settings.get(k);
  const put = (q, v) => { answer(app.settings, q, v); if (q.look) applyLook(app); };
  let root = $state('');
  $effect(() => { Promise.resolve(app.backend.appPaths?.()).then((p) => { root = p?.library || ''; }, () => {}); });
  async function pick() {
    const dir = await app.backend.openDialog?.({ title: 'Library folder', directory: true, multiple: false, defaultPath: root });
    if (typeof dir !== 'string' || !dir) return;
    const was = get('library.dir');
    app.settings.set('library.dir', dir);
    root = dir;
    await Promise.resolve(app.settings.flush()).catch(() => {});   // the shell reads the folder from the file
    if (!isNew(app.settings)) applySetting(app, 'library.dir', was);
    onfolder?.();
  }
</script>

<div class="qs">
  {#each list as q (q.id)}
    {@const f = fieldOf(q, app.settings)}
    {@const v = get(q.key)}
    <Field label={f.label} inline hint={f.hint} data-question={q.id}>
      {#snippet children({ id, describedby })}
        {#if q.check}<Checkbox {id} size="sm" checked={!!v} onchange={(on) => put(q, on)} label={q.check} data-testid="setup-{q.id}" />
        {:else if q.id === 'device'}<Select {id} aria-describedby={describedby} full label={f.label} options={f.options} value={v} onchange={(x) => put(q, x)} data-testid="setup-{q.id}" />
        {:else if f.options}<SegmentedControl {id} aria-describedby={describedby} label={f.label} full options={f.options} value={v} onchange={(x) => put(q, x)} data-testid="setup-{q.id}" />
        {:else}<TextField {id} aria-describedby={describedby} full value={v} oninput={(x) => put(q, x)} data-testid="setup-{q.id}" />{/if}
      {/snippet}
    </Field>
    {#if q.library}
      <div class="under">
        <!-- kept when it does not apply: no pick moves the rows below -->
        <p class="dir" class:off={v !== 'appData' || !root}><span class="path" data-testid="setup-library-dir">{root}</span><Button size="sm" variant="ghost" disabled={v !== 'appData'} onclick={pick} tip="Another folder or drive for the library" data-testid="setup-library-pick">Change…</Button></p>
        {@render children?.()}
      </div>
    {/if}
  {/each}
</div>

<style>
  /* every hint is one line, so no pick moves the rest */
  .qs { display: grid; gap: var(--space-5); --field-label-w: 172px; }
  .under { margin: calc(-1 * var(--space-4)) 0 0 calc(var(--field-label-w) + var(--space-4)); min-width: 0; }
  .dir { margin: 0; display: flex; align-items: center; gap: var(--space-3); font-size: var(--fs-2); color: var(--tx-val); }
  .dir.off { visibility: hidden; }
  .path { min-width: 0; overflow-wrap: anywhere; user-select: text; }
</style>
