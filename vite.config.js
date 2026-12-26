import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
// paw-frhy / paw-0tas: the build's commit and date (About, Copy bug report, the undo history's stamp)
// PAWSCRIPT_COMMIT (the packaging script): the commit of a source copy that has no git folder
let commit = (process.env.PAWSCRIPT_COMMIT || '').trim().slice(0, 8);
if (!commit) try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || commit; } catch { /* no git: a source copy */ }
const build = { commit: commit || 'unknown', date: new Date().toISOString().slice(0, 10) };
const NO_PREBUNDLE = { noDiscovery: true, include: [], exclude: ['svelte'] };

export default defineConfig({
  plugins: [svelte()],
  // test hygiene: ~100 test files each start an SSR vite server on the one shared node_modules/.vite. Each ran the client dep
  // optimizer, whose deps_temp_* renames contend (and hang on Windows). SSR never uses the bundles, so node --test children skip it.
  // Vite 8 + vite-plugin-svelte 7 also prebundle svelte for the ssr environment (deps_ssr), and the plugin adds svelte to include
  // unless it is excluded, so both environments exclude it.
  // .claude/worktrees holds whole copies of the repo (agent worktrees): the dep scan would crawl every copy's pages and the
  // watcher every copy's files, so `npm run dev` never got to listening (2026-12-14, 32 worktrees)
  ...(process.env.NODE_TEST_CONTEXT ? { optimizeDeps: NO_PREBUNDLE, ssr: { optimizeDeps: NO_PREBUNDLE } } : { optimizeDeps: { entries: ['**/*.html', '!**/.claude/**', '!**/src-tauri/**', '!**/trackers/**'] } }),
  define: { __PAWSCRIPT_VERSION__: JSON.stringify(version), __PAWSCRIPT_BUILD__: JSON.stringify(build) },   // lib/provenance.js: the version a written funscript names, the build
  build: {
    // only pictures go into the code as data: addresses. The packaged window's content security policy (tauri.conf.json) refuses to
    // fetch one, so the sample's small index.json made Help > Open the sample project fail there, and never from the dev server
    assetsInlineLimit: (file) => (/\.(webp|svg|png)$/i.test(file) ? undefined : false),
    target: 'es2022',   // top-level await (src/app/plugins.js loads each feature on its own); WebView2 is evergreen Chromium
    // kit components are side-effect free (their CSS is not): lets unused kit modules drop out of the bundle
    rolldownOptions: { treeshake: { moduleSideEffects: (id) => !id.includes('/src/ui/kit/') || /\.css($|\?)|type=style|\/kit\/index\.js$/.test(id) } },
  },
  server: {
    port: 5173,
    strictPort: true,
    // src-tauri/target is cargo's build dir; trackers/ is the Python sidecar (venv, models).
    watch: { ignored: ['**/src-tauri/**', '**/trackers/**', '**/target*/**', '**/.claude/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
});
