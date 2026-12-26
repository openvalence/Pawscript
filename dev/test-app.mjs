// dev/test-app.mjs -- launch an isolated Pawscript test instance that scripts can drive over CDP, on a hidden desktop.
//
//   node dev/test-app.mjs start   --dir <scratch dir> --target <your CARGO_TARGET_DIR> [--id <earlier id>]   -> prints the env for dev/cdp.mjs
//   node dev/test-app.mjs stop    --dir <scratch dir>                    -> ends what start launched: the app is asked to close first
//                                                                           and its tracker gets a minute to leave before the kill
//   node dev/test-app.mjs restart --dir <scratch dir>                    -> stop, then start the same instance again (same id, target, ports,
//                                                                           dist: localStorage and app data survive, as in the real app)
//   start ... --real-tracker [--gb N]   dev only: the REAL sidecar (trackers\.venv, or PAWTRACK_PY; cwd = the repo) instead of the fake, each process
//                                       admitted by trackers/gpu_lock.py --gb N (default 10). Its GPU use is real: mind the GPU rules.
//                                       (gpu_lock counts this instance's sidecar as the owner's.)
//   start --rig [--branch <b>]           on the sim rig instead (your committed HEAD, or <b>; dev/rig.mjs --app, docs/dev-rig.md):
//                                       the same CDP_* line, its ports tunneled here; stop --dir ends it as usual. No restart there.
//
// This is the only way to open a real app window. The owner may be playing a fullscreen game on this machine, so
// the app (cargo, the exe, WebView2) runs on a separate, never-displayed Win32 desktop, WinSta0\PawscriptTest
// (dev/hidden-desktop.cs, built into <dir>/hidden-desktop.exe by the C# compiler that ships with Windows). A window
// on a desktop that is not the input desktop cannot become the foreground window, take focus or knock a game out of
// fullscreen, whatever the app or WebView2 does; nothing appears on the owner's screen and nothing gets a console
// window. CDP input, screenshots, rAF, WebGL (hardware) and video all work there. Never start the app any other way
// (no plain `tauri dev` or built exe for testing, no headed browser).
//
// Also (ARCHITECTURE.md, Standards):
//  - a WebView2 debugging port and a preview port drawn from the instance id (high ports, never 9333 / 5173 / 9477): a new id
//    gets free ones, the same id (--id, restart) gets the same ones, so the page origin and its localStorage survive a restart (paw-hoxz);
//  - its own identifier (app.pawscript.test-<id>), so settings / autosaves / window state / the WebView2 profile
//    never mix with anyone's, and the single-instance plugin can never hand anything to the owner's app;
//  - a build stamped with VITE_TEST_ID, so scripts can assert window.__pawscriptTestId before acting; with hidden source maps
//    (dist/assets/*.js.map, served by the preview port: dev/perf/probe.mjs maps CPU profiles to src/ file:line through them);
//  - its own library folder (<dir>/library) and a Stash API key kept in memory, never the owner's Credential Manager entry;
//  - the fake sidecar (no GPU) unless --real-tracker; stop ends only processes whose command line is still this instance's.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { writeFileSync, readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : null; };
const dir = arg('dir');
if (!dir) { console.error('usage: node dev/test-app.mjs start|stop|restart --dir <scratch dir> [--target <CARGO_TARGET_DIR>]'); process.exit(2); }
if (process.platform !== 'win32') { console.error('Windows only (the hidden desktop is a Win32 desktop)'); process.exit(2); }
const stateFile = join(dir, 'test-app.json');
const onRig = () => { try { return JSON.parse(readFileSync(stateFile, 'utf8')).rig === true; } catch { return false; } };
if (rest.includes('--rig') || (cmd === 'stop' && onRig())) {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('rig.mjs', import.meta.url)), '--app', cmd, '--dir', dir, ...(arg('branch') ? ['--branch', arg('branch')] : []), ...(rest.includes('--real-tracker') ? ['--real-tracker'] : [])], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

/** [debug port, preview port] of an instance id: 20000..48999, under Windows' ephemeral range, far from 5173 / 9333 / 9477. */
const portsOf = (id) => { const web = 20000 + (createHash('sha256').update(id).digest().readUInt32BE(0) % 14500) * 2; return [web + 1, web]; };
const isFree = (p) => new Promise((ok) => { const s = createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); });
const bothFree = async (id) => (await Promise.all(portsOf(id).map(isFree))).every(Boolean);
const commandLine = (pid) => {
  try { return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`], { encoding: 'utf8', windowsHide: true }).trim(); } catch { return ''; }
};
// paw-4sals: a tracker may be on the GPU, so a kill comes last. The app is asked to close over CDP first (window_close_now:
// its tracker is told to stop between two GPU steps), then the tracker gets a minute to leave, as the app gives it.
const trackerUp = (pid) => {   // a tracker among the programs under pid
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$all = Get-CimInstance Win32_Process; $tree = @(${Number(pid)}); do { $new = @($all | Where-Object { $tree -contains $_.ParentProcessId -and $tree -notcontains $_.ProcessId }); $tree += @($new | ForEach-Object ProcessId) } while ($new.Count); ` +
      `@($all | Where-Object { $tree -contains $_.ProcessId -and $_.CommandLine -match 'pawtrack\\.cli|fake-pawtrack\\.mjs' }).Count`], { encoding: 'utf8', windowsHide: true }).trim() !== '0';
  } catch { return false; }
};
const askToClose = async ({ cdpPort, url, testId }) => {
  const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
  const ws = new WebSocket(list.find((x) => x.type === 'page' && x.url.startsWith(url)).webSocketDebuggerUrl);
  // only this instance's page acts on it; a hung page does not answer, so the wait is short
  const expression = `window.__pawscriptTestId === ${JSON.stringify(testId)} && void window.__TAURI_INTERNALS__.invoke('window_close_now')`;
  await new Promise((ok) => {
    const t = setTimeout(ok, 3000);
    ws.onmessage = ws.onerror = ws.onclose = () => { clearTimeout(t); ok(); };
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } }));
  });
  ws.close();
};
const stopAll = async (st) => {
  const [app] = st.procs;
  if (commandLine(app.pid).includes(app.mark)) {
    const had = trackerUp(app.pid);   // looked for before the ask too: it can be gone before the next look
    try { await askToClose(st); } catch { /* no window yet, or no longer: nothing to ask */ }
    let up = trackerUp(app.pid);
    if (had || up) {
      for (const until = Date.now() + 60_000; up && Date.now() < until; up = trackerUp(app.pid)) await new Promise((ok) => setTimeout(ok, 250));
      console.log(up ? 'tracker: still running after a minute, killed with the app' : 'tracker: exited by itself');
    }
  }
  for (const { pid, mark } of st.procs) {
    // a PID can be reused once its process is gone: never kill one whose command line is not ours any more
    if (!commandLine(pid).includes(mark)) { console.log(`${pid}: already gone`); continue; }
    try { execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }); } catch { /* exited meanwhile */ }
    console.log(`${pid}: stopped`);
  }
};

if (cmd === 'stop') { await stopAll(JSON.parse(readFileSync(stateFile, 'utf8'))); process.exit(0); }
if (cmd !== 'start' && cmd !== 'restart') { console.error('start, stop or restart'); process.exit(2); }
const prev = cmd === 'restart' ? JSON.parse(readFileSync(stateFile, 'utf8')) : null;
if (prev) await stopAll(prev);
const target = prev?.target ?? arg('target');
if (!target) { console.error('--target <CARGO_TARGET_DIR> is required (never share the default target dir with a running app)'); process.exit(2); }
// a pool target on the second PC (the dev/remote runner: <Root>\targets\<k>, lock <k>.lock = 'run folder|deadline') belongs to
// the run holding its lock (its lines get PAWSCRIPT_RUN): a second cargo on it cannot replace the running exe (paw-6ttm)
if (/[\\/]targets[\\/]\d+[\\/]?$/.test(target)) {
  let holder = '';
  try { holder = readFileSync(resolve(target) + '.lock', 'utf8').split('|')[0].trim(); } catch { /* no lock: nobody holds it */ }
  if (!holder || !process.env.PAWSCRIPT_RUN || resolve(holder) !== resolve(process.env.PAWSCRIPT_RUN)) {
    console.error(`cargo target ${target} is a pool slot ${holder ? 'held by ' + holder : 'nobody holds'}: take one through the dev/remote runner`); process.exit(1);
  }
}
const gb = prev ? prev.gb : rest.includes('--real-tracker') ? Number(arg('gb') || 10) : null;   // null: the fake sidecar

mkdirSync(dir, { recursive: true });
// --id <id of an earlier run>: the same identifier, so the same app data folder and the same ports (origin): a check over a restart
let id = prev?.id ?? arg('id');
if (id) {
  // its ports, once a just-stopped instance has let go of them
  let free = false;
  for (let k = 0; k < 20 && !(free = await bothFree(id)); k++) await new Promise((ok) => setTimeout(ok, 250));
  if (!free) { console.error(`the ports of ${id} (${portsOf(id).join(', ')}) are taken: is it still running? (node dev/test-app.mjs stop --dir ...)`); process.exit(1); }
} else {
  for (let k = 0; k < 50 && !id; k++) { const c = 'test-' + randomBytes(4).toString('hex'); if (await bothFree(c)) id = c; }
  if (!id) { console.error('no free port pair found'); process.exit(1); }
}
const [cdpPort, webPort] = portsOf(id);
const dist = resolve(dir, 'dist');
// --stamp <s>: the id alone names a rig slot, which others get later; the stamp makes the id a script checks this instance's only
const stamp = prev?.testId?.slice(id.length + 1) || arg('stamp'), testId = stamp ? `${id}-${stamp}` : id;
const env = { ...process.env, VITE_EXPOSE_APP: '1', VITE_TEST_ID: testId };
// node_modules as Node finds it: here, or in a folder above (a worktree; the rig's shared one)
const bin = (p) => { for (let d = resolve('.'); ; d = dirname(d)) { if (existsSync(join(d, 'node_modules', p))) return join(d, 'node_modules', p); if (dirname(d) === d) return resolve('node_modules', p); } };
const node = process.execPath, vite = bin('vite/bin/vite.js'), tauri = bin('@tauri-apps/cli/tauri.js');
const q = (s) => `"${s}"`;

// Everything here runs with piped or ignored stdio and windowsHide, so Node creates it with CREATE_NO_WINDOW.
const run = (exe, args) => { const r = spawnSync(exe, args, { env, windowsHide: true, encoding: 'utf8' }); process.stdout.write(r.stdout + r.stderr); return r.status === 0; };
const src = resolve('dev/hidden-desktop.cs'), launcher = join(dir, 'hidden-desktop.exe');
const csc = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
if ((!existsSync(launcher) || statSync(launcher).mtimeMs < statSync(src).mtimeMs) && !run(csc, ['/nologo', '/target:winexe', '/out:' + launcher, src])) { console.error('could not build ' + launcher); process.exit(1); }
if (!(prev && existsSync(join(dist, 'index.html'))) && !run(node, [vite, 'build', '--outDir', dist, '--emptyOutDir', '--sourcemap', 'hidden'])) { console.error('build failed'); process.exit(1); }

// detached (outlives this script) and a GUI exe (never a console); what it starts goes on the hidden desktop
const onHiddenDesktop = (command, extraEnv, log) => {
  const p = spawn(launcher, [id], { env: { ...extraEnv, PAWTEST_CMD: command, PAWTEST_OUT: join(dir, log + '.log'), PAWTEST_ERR: join(dir, log + '.err.log') }, stdio: 'ignore', windowsHide: true, detached: true });
  p.unref();
  return p.pid;
};
const preview = onHiddenDesktop(`${q(node)} ${q(vite)} preview --outDir ${q(dist)} --port ${webPort} --strictPort`, env, 'preview');
const cfg = join(dir, 'tauri-test.json');
// what the window gets in the product, and wry's own defaults for a commit that sets none. PAWTEST_NETLOG=1 (dev/net-check.mjs) adds Chromium's net log, and
// the page comes out of the exe with its content security policy, as in the packaged app, instead of from the dev server
// (the stamp in the title makes cargo build again: it does not see that the page in the exe changed)
const netlog = !!process.env.PAWTEST_NETLOG;
const ownArgs = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.windows[0].additionalBrowserArgs
  ?? '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required';
writeFileSync(cfg, JSON.stringify({
  identifier: 'app.pawscript.' + id,
  build: netlog ? { devUrl: null, frontendDist: relative('src-tauri', dist).replaceAll('\\', '/'), beforeDevCommand: '' }   // relative: Tauri reads C:\... as an address
    : { devUrl: `http://localhost:${webPort}`, beforeDevCommand: '' },
  // off-screen, unfocused and taskbar-less as well, in case anything ever ran it outside the hidden desktop
  // the WebView2 switches in the config, not WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: an ssh logon (the sim rig) ignores that variable.
  // The product's own (tauri.conf.json) come first. The test instance never makes a sound (the clips beep for sync checks; audio still decodes).
  app: { windows: [{ label: 'main', title: 'Pawscript (' + (netlog ? testId : id) + ')', width: 1600, height: 1000, x: -32000, y: -32000, focus: false, skipTaskbar: true, visible: true, resizable: true,
    additionalBrowserArgs: `${ownArgs} --remote-debugging-port=${cdpPort} --mute-audio${netlog ? ` --log-net-log="${resolve(dir, 'netlog.json')}"` : ''}` }] },
}));
// the sidecar's cwd is the repo root (src-tauri/src/sidecar.rs); PAWTRACK_CMD is split on whitespace
const py = process.env.PAWTRACK_PY || resolve('trackers/.venv/Scripts/python.exe');   // PAWTRACK_PY: a worktree (no .venv of its own) names the main checkout's python
const app = onHiddenDesktop(`${q(node)} ${q(tauri)} dev --no-watch${netlog ? ' --no-dev-server' : ''} --config ${q(cfg)}`, {
  ...process.env, CARGO_TARGET_DIR: resolve(target), HF_HUB_OFFLINE: '1', PAWSCRIPT_LIBRARY_DIR: resolve(dir, 'library'),   // never the owner's library
  PAWSCRIPT_PREVIEW_DIR: resolve(dir, 'preview'),   // Open in PawPlayer's beans (src-tauri/src/pawplayer.rs)
  PAWSCRIPT_STASH_KEY: 'memory',   // never the owner's Stash key in Credential Manager (src-tauri/src/stash.rs store)
  ...(gb == null ? {} : { PAWTRACK_SERVE: '1', PYTHONPATH: resolve('trackers') + (netlog ? ';' + resolve('dev/share') : '') }),   // PYTHONPATH (dev/share: the packaged app's sitecustomize.py, for net-check): this checkout's sidecar, not the one the venv installed (the main checkout's)
  // PAWTRACK_SERVE: the resident sidecar, as his app runs it (PAWTRACK_CMD alone means one process per run: no stop that keeps, a cancel kills mid-kernel)
  PAWTRACK_CMD: gb == null ? 'node test/fake-pawtrack.mjs' : gb ? `${py} ${resolve('trackers/gpu_lock.py')} --gb ${gb} ${py} -m pawtrack.cli`
    : `${py} -m pawtrack.cli`,   // --gb 0, the rig: its app runs as a limited user, who cannot read the process list the lock goes by (it waited forever)
}, 'tauri');
const url = netlog ? 'http://tauri.localhost/' : `http://localhost:${webPort}/`;
writeFileSync(stateFile, JSON.stringify({ id, testId, cdpPort, webPort, url, target: resolve(target), gb, procs: [{ pid: app, mark: id }, { pid: preview, mark: id }] }, null, 1));
console.log(`${prev ? 're' : ''}started ${id} on the hidden desktop${gb == null ? '' : ` with the REAL sidecar (gpu_lock --gb ${gb})`}: debug port ${cdpPort}, page ${url} (state in ${stateFile}; logs tauri[.err].log, preview[.err].log)`);
console.log(`CDP_PORT=${cdpPort} CDP_EXPECT_URL=${url} CDP_TEST_ID=${testId}`);
process.exit(0);
