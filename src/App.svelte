<script>
  // The real app's root: the shell plus the Tauri-only wiring (file drops, launch paths and single-instance
  // hand-off, close guard, the last document reopened at startup). The app object itself is built in start.js.
  import { onMount } from 'svelte';
  import { getCurrentWebview } from '@tauri-apps/api/webview';
  import Shell from './app/Shell.svelte';
  import ClosingPanel from './app/ClosingPanel.svelte';
  import { labelingFor } from './features/labeling/workspace.svelte.js';
  import { closeApp } from './app/writing.svelte.js';
  import { foldProjects } from './app/library-fold.js';
  import { setup } from './features/onboard/questions.svelte.js';
  import { linkDirs } from './app/ProjectPage.svelte';
  import { dropped, foldersIn } from './app/sources.js';
  import { dropOnModels } from './features/models/drop.js';
  import { dropOnMaskChain } from './features/labeling/workspace.svelte.js';

  let { app } = $props();
  let dropping = $state(false);

  /** Dropped on the window: a folder is linked on the Projects page, files open. */
  async function opened(paths) {
    const dirs = await foldersIn(app.backend, paths), files = paths.filter((p) => !dirs.includes(p));
    if (dirs.length) { linkDirs(app, dirs); app.tabs.show('home'); }
    if (files.length) await app.tabs.open(files);
  }

  onMount(() => {
    const offs = [];
    const keep = (p) => p.then((f) => offs.push(f)).catch((e) => console.warn('[app]', e));
    if (!window.__TAURI_INTERNALS__) return;   // a plain browser (start.js swapped in the in-memory backend): no native events
    keep(getCurrentWebview().onDragDropEvent(async (e) => {
      const t = e.payload.type;
      dropping = t === 'enter' || t === 'over';
      if (t !== 'drop') return;
      const drop = { ...e.payload, paths: await dropped(app, e.payload.paths) };
      if (drop.paths.length && !dropOnModels(app.tabs.current, drop) && !dropOnMaskChain(app.tabs.current || app, drop)) opened(drop.paths);
    }));
    // through the tabs: the open document dropped / launched again only switches to it (paw-shgb)
    keep(app.backend.onOpenPaths((paths) => paths?.length && app.tabs.open(paths)));

    // close guard: armed while the app runs; a held-back close writes every tab (no question, paw-up1r) and the usage log
    // (its app:close line, paw-mn92), then closes for real; a write still under way shows the Writing panel (paw-ee14:
    // Cancel stays in the app). The shell closes anyway if the page goes quiet (paw-a82t), and on a second close at once.
    keep(app.backend.onCloseRequested(() => closeApp(app)));

    (async () => {
      const paths = await app.backend.launchPaths().catch(() => []);
      // paw-bztd + paw-shgb: straight back where the owner was, every tab that was open; launched with a file: that too
      await app.tabs.restore();
      labelingFor(app.tabs.current || app).restore().catch(() => {});   // the labeling workspace, if it was open, on the picture it was on
      if (paths?.length) await app.tabs.open(paths);
      setup.late = true;   // a question that is new in this version is asked now, over whatever is open (onboard/Setup.svelte)
      // paw-tghb8: the old projects folder into the library after the tabs are back: hashing a video on an offline share
      // waits for its timeout, and a project a tab names stays where it is
      await foldProjects(app).catch((e) => console.warn('[library] fold:', e));
    })();
    app.project.startAutosave();
    app.project.refreshRecent?.();
    return () => offs.forEach((f) => f());
  });

  $effect(() => { app.backend.closeGuard(true).catch?.(() => {}); });
</script>

<Shell {app} {dropping} />
<ClosingPanel {app} />
