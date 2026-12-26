// dev/net-check.mjs -- which hosts does Pawscript talk to? Opens the real window on the rig with a fresh profile, works in it (sample
// project, play, edit, Flow track, T, publish, idle), and prints every remote host and address of the app and all its child processes.
//   node dev/net-check.mjs --dir <scratch dir> [--branch <b>] [--minutes 10] [--real-tracker]     exit 1 when anything left the PC
// Two witnesses. Chromium's net log names every host the window asks for, whatever the protocol. A Windows kernel trace (logman: network,
// DNS client and process starts) runs from before the app starts and sees the packets and names of every process under it, the crash
// handler, the tracker and ffmpeg included. Only this PC (loopback: the test's dev server and debugging port) is left out.
// The trace misses a TCP connection nobody answers (the net log names it), and neither counts the engine's IPv6 test at start: a UDP socket
// to an address of Microsoft that sends no packet (UDP_CONNECT in the net log).
// The net log is a file of the test profile; the trace is stopped and deleted at the end and changes no setting.
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), has = (k) => args.includes('--' + k), arg = (k) => (has(k) ? args[args.indexOf('--' + k) + 1] : null);
const TRACE = 'pawscript-net-check', ETL = join(homedir(), TRACE + '.etl'), PF = join(homedir(), TRACE + '.txt');
export const stopTrace = () => spawnSync('logman', ['stop', TRACE, '-ets'], { stdio: 'ignore' });
const forget = () => [ETL, PF].forEach((f) => rmSync(f, { force: true }));
const MODELS = 'C:\\PawscriptLab\\Pawscript\\trackers';   // the rig's models folder
const LOCAL = /^(127\.|0\.0\.0\.0$|::1?$|(.*\.)?localhost$)/i;

/** What the window asked for, a request the switches stopped before it left (err ERR_NAME_NOT_RESOLVED) included. Chromium's net log, also one still being written -> [{host, urls, n, from, to, err}], this PC left out; times in s from the first event. */
export function hostsOf(text) {
  const rows = new Map(), lines = text.split(/\r?\n/);
  const c = JSON.parse(lines[0].replace(/^\{"constants":\s*/, '').replace(/,\s*$/, ''));
  const name = Object.fromEntries(Object.entries(c.logEventTypes).map(([k, v]) => [v, k])), errs = Object.fromEntries(Object.entries(c.netError).map(([k, v]) => [v, k]));
  const src = new Map();
  let t0 = null;
  for (const l of lines.slice(1)) {
    let e; try { e = JSON.parse(l.replace(/^\{?"events":\s*\[/, '').replace(/[,\]}\s]*$/, (m) => m.replace(/[,\]\s]/g, ''))); } catch { continue; }   // the last line may be cut
    if (!e?.source) continue;
    const t = +e.time; t0 ??= t;
    const p = e.params || {}, type = name[e.type] || '';
    let host = null, url = '';
    if (p.url && /^URL_REQUEST_START_JOB|^WEB_?SOCKET|^HTTP_STREAM_JOB/.test(type)) { try { const u = new URL(p.url); host = u.hostname; url = u.origin + u.pathname; } catch { /* data: and the like */ } }
    else if (typeof p.host === 'string' && /HOST_RESOLVER|QUIC_SESSION/.test(type)) host = p.host.replace(/^\w+:\/\//, '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    if (host && !LOCAL.test(host)) {
      const r = rows.get(host) || rows.set(host, { host, urls: new Set(), n: 0, from: (t - t0) / 1000, to: 0, err: new Set() }).get(host);
      if (url && type === 'URL_REQUEST_START_JOB') { r.urls.add(url); r.n++; }
      r.to = (t - t0) / 1000; src.set(e.source.id, r);
    }
    if (p.net_error && src.has(e.source.id)) src.get(e.source.id).err.add(errs[p.net_error] || p.net_error);
  }
  return [...rows.values()].map((r) => ({ ...r, urls: [...r.urls], err: [...r.err] }));
}

/** The kernel trace -> {procs: [names under the app], seen: [{proc, to, n}]}; root: the path end of the app's exe. */
export function fromTrace(root) {
  const ps = `$e = Get-WinEvent -Path '${ETL}' -Oldest -FilterXPath '*[System[(EventID=1 or EventID=12 or EventID=17 or EventID=28 or EventID=42 or EventID=58 or EventID=3006)]]'
    foreach ($x in $e) { $d = $x.Properties; switch ($x.Id) {
      1 { if ($x.ProviderName -like '*Kernel-Process') { $n = @($d | ForEach-Object Value | Where-Object { "$_" -like '\\Device\\*' })[0]; "P|$($d[0].Value)|$($d[3].Value)|$n" } }
      3006 { "D|$($x.ProcessId)|$($d[0].Value)" }
      default { if ($x.ProviderName -like '*Kernel-Network') { $a = $d[2].Value; $ip = if ($a -is [byte[]]) { [Net.IPAddress]::new($a) } else { [Net.IPAddress]::new([BitConverter]::GetBytes([uint32]$a)) }
        $q = [int]$d[4].Value; "C|$($d[0].Value)|$($x.Id)|$ip|$((($q -band 255) * 256) + ($q -shr 8))" } } } }`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', maxBuffer: 1 << 30, windowsHide: true }).split(/\r?\n/);
  const mine = new Map(), seen = new Map();   // in time order: a process id used again counts from its new start
  for (const l of out) {
    const [k, pid, a, b, c] = l.split('|');
    if (k === 'P') { if (b.toLowerCase().endsWith(root.toLowerCase()) || mine.has(a)) mine.set(pid, b.split('\\').at(-1)); else mine.delete(pid); }
    else if ((k === 'C' || k === 'D') && mine.has(pid)) {
      const to = k === 'D' ? `name ${a}` : `${{ 12: 'tcp', 17: 'tcp (failed)', 28: 'tcp', 42: 'udp', 58: 'udp' }[a]} ${b}:${c}`;
      if (LOCAL.test(k === 'D' ? a : b)) continue;
      const key = mine.get(pid) + ' ' + to; seen.set(key, { proc: mine.get(pid), to, n: (seen.get(key)?.n || 0) + 1 });
    }
  }
  return { procs: [...new Set(mine.values())], seen: [...seen.values()] };
}

async function work(minutes) {   // on the rig, in the instance's checkout (rig.mjs --app exec)
  const { connectTestApp } = await import('./cdp-connect.mjs');
  const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s', did = (s) => console.log(`${at()}  ${s}`);
  const { browser, page } = await connectTestApp(), ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
  const until = async (f, a, ms = 60000) => { for (const t = Date.now() + ms; !(await ev(f, a));) { if (Date.now() > t) { await page.screenshot({ path: '../files/net-check.png' }); throw new Error('waited too long: ' + f + '\nthe window says: ' + (await ev(() => document.body.innerText)).slice(-600)); } await wait(250); } };   // waitForFunction needs eval, which the page's policy refuses
  const home = join(process.cwd(), '..', 'files', 'home');   // the sample's copy goes here, not to this user's Videos
  mkdirSync(join(home, 'Videos'), { recursive: true });
  await until(() => !!(window.app?.project && window.__pawDev), null, 60000);
  await ev((h) => { app.backend.appPaths = async () => ({ config_dir: h + '\\AppData\\Roaming\\x', data_dir: h + '\\AppData\\Local\\x' }); }, home);
  // the models as after a finished download (else a source checkout's tracker fetches them from their publisher, which the packaged Python cannot)
  if (existsSync(MODELS)) {
    await ev((d) => { app.backend.openDialog = async () => d; app.commands.run('models.chooseFolder'); }, MODELS);
    await until((d) => app.settings.get('models.dir') === d, MODELS, 20000); await wait(1000);
  }
  await ev(() => { void app.commands.run('help.sample'); });
  await until(() => app.doc?.media?.path && app.player.ready && app.script.length > 10, null, 60000);
  await ev(() => { const t = app.toast.bind(app); window.__toasts = []; app.toast = (...a) => { window.__toasts.push(String(a[0])); return t(...a); }; });   // the project's tab has an app of its own
  const said = () => ev(() => window.__toasts.splice(0).join(' / '));
  did('opened the sample project');
  const idle = () => until(() => !window.__pawDev.trackingFor(app).busy, null, 300000);
  await idle();
  await ev(() => app.player.seek(2000)); await page.keyboard.press('Space'); await wait(25000); await page.keyboard.press('Space');
  did(`played to ${await ev(() => Math.round(app.player.timeMs))} ms`);
  await ev(() => { const s = app.doc.axes.stroke.map((p) => ({ ...p })); if (s[5]) { s[5].pos = Math.max(0, s[5].pos - 10); app.edit('Move point', 'stroke', s); } });
  did('moved a point');
  for (const [id, label] of [['track.flowPass', 'Flow track'], ['track.gridFrame', 'T']]) {
    await until(() => window.__pawDev.trackingFor(app).canGrid, null, 60000).catch(() => console.log('no point tracker listed'));
    await ev((c) => { app.setMode('track'); app.player.seek(8000); void app.commands.run(c); }, id);
    await until(() => window.__pawDev.trackingFor(app).busy, null, 15000).catch(() => console.log(`${label} did not start`));
    await idle(); await wait(1000);
    did(`${label}: ${await ev(() => window.__pawDev.trackingFor(app).runs.length)} runs, said "${await said()}"`);
  }
  await page.keyboard.press('Control+Alt+S'); await wait(5000);
  did(`Ctrl+Alt+S: said "${await said()}"`);
  await ev(() => { void app.commands.run('settings.open'); });
  await page.getByTestId('settings-search').first().click({ timeout: 10000 }); await page.keyboard.type('updates', { delay: 60 }); await wait(2000);
  did('typed in the search field of Settings');
  for (const id of ['help.about', 'help.quickStart']) { await ev((c) => { void app.commands.run(c); }, id); await wait(3000); await page.keyboard.press('Escape'); }
  if (process.env.NET_SHOT) await page.screenshot({ path: process.env.NET_SHOT });
  did('opened About and Quick start; idle from here');
  while (Date.now() - t0 < minutes * 60e3) await wait(5000);
  const version = await browser.version();
  await browser.close();   // the connection only: the app keeps running
  stopTrace();
  did(`end of the session (WebView2 ${version})`);
  const st = JSON.parse(readFileSync('../app/test-app.json', 'utf8')), trace = fromTrace(st.target.replace(/^\w:/, '').replaceAll('/', '\\') + '\\debug\\pawscript.exe');
  const hosts = hostsOf(readFileSync('../app/netlog.json', 'utf8'));
  writeFileSync('../app/net-check.json', JSON.stringify({ minutes, version, hosts, trace }, null, 1));
  console.log(`\nprocesses watched: ${trace.procs.join(', ')}`);
  if (!trace.procs.length) { console.log('FAIL the trace has no Pawscript process'); process.exit(2); }
  console.log(`\nhosts the window asked for (net log): ${hosts.length || 'none'}`);
  for (const h of hosts) { console.log(`  ${h.host}  ${h.n} requests, ${h.from.toFixed(0)} to ${h.to.toFixed(0)} s${h.err.length ? ', ' + h.err.join(' ') : ''}`); for (const u of h.urls.slice(0, 6)) console.log('      ' + u.slice(0, 160)); }
  console.log(`\nremote names and addresses, all processes (kernel trace): ${trace.seen.length || 'none'}`);
  for (const s of trace.seen) console.log(`  ${s.proc}  ${s.to}  x${s.n}`);
  process.exit(trace.seen.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (has('trace')) {
    stopTrace(); forget();
    writeFileSync(PF, ['{7DD42A49-5329-4832-8DFD-43D979153A88} 0x30 5', '{22FB2CD6-0E7B-422B-A0C7-2FAD1FD0E716} 0x10 5', '{1C95126E-7EEA-49A9-A3FE-A378B03DDB4D} 0xffffffffffffffff 5'].join('\r\n'));   // Kernel-Network, Kernel-Process (starts), DNS-Client
    process.exit(spawnSync('logman', ['start', TRACE, '-pf', PF, '-o', ETL, '-max', '2000', '-ets'], { stdio: 'inherit' }).status);
  }
  if (has('untrace')) { stopTrace(); forget(); process.exit(0); }
  if (has('work')) await work(+arg('minutes'));
  const dir = arg('dir'), minutes = arg('minutes') || '10', here = dirname(fileURLToPath(import.meta.url));
  if (!dir) { console.error('usage: node dev/net-check.mjs --dir <scratch dir> [--branch <b>] [--minutes 10] [--real-tracker]'); process.exit(2); }
  const node = (f, a) => spawnSync(process.execPath, [join(here, f), ...a], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PAWTEST_NETLOG: '1', FAKE_GRID: '1', FAKE_FLOW: '1' } }).status;
  const branch = arg('branch') ? ['--branch', arg('branch')] : [];
  let code = node('rig.mjs', [...branch, '--', 'node dev/net-check.mjs --trace']);
  try {
    if (!code) code = node('test-app.mjs', ['start', '--rig', '--dir', dir, ...branch, ...(has('real-tracker') ? ['--real-tracker'] : [])]);
    if (!code) code = node('rig.mjs', ['--app', 'exec', '--dir', dir, '--', `node dev/net-check.mjs --work --minutes ${minutes}`]);
  } finally {
    if (existsSync(join(dir, 'test-app.json'))) node('test-app.mjs', ['stop', '--dir', dir]);
    node('rig.mjs', [...branch, '--', 'node dev/net-check.mjs --untrace']);
  }
  process.exit(code);
}
