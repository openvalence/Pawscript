"""drive.py -- the real Linux program on a virtual screen, driven from outside through WebKitWebDriver (as dev/test-app.mjs does on Windows
over CDP). Its own HOME, so the settings, projects and caches of the person whose PC it is stay out of it.

  python3 drive.py <program> <video> <out folder> <script.js> [--extra <folder with usr/bin/{Xvfb,WebKitWebDriver}, usr/lib/gstreamer-1.0>]

script.js: steps separated by lines of "// ---- name [seconds]"; each is the body of an async function (app = the app); its result is printed,
and a picture is taken after it (<out>/<n>-name.png)."""
import base64, json, os, re, shutil, subprocess, sys, time, urllib.request, urllib.error
a = sys.argv[1:]
extra = a[a.index('--extra') + 1] if '--extra' in a else None
prog, video, out, script = a[:4]
out = os.path.abspath(out); extra = extra and os.path.abspath(extra)
N = int(os.environ.get('DRIVE_N', 97)); PORT = 4400 + N   # another number: a second run beside this one
home = os.path.join(out, 'home'); shutil.rmtree(home, ignore_errors=True); os.makedirs(home); run = os.path.join(out, 'run'); os.makedirs(run, exist_ok=True); os.chmod(run, 0o700)
real = os.path.expanduser('~')
env = {k: v for k, v in os.environ.items() if k not in ('WAYLAND_DISPLAY', 'DBUS_SESSION_BUS_ADDRESS')}
env |= dict(HOME=home, XDG_RUNTIME_DIR=run, DISPLAY=f':{N}', GDK_BACKEND='x11', LIBGL_ALWAYS_SOFTWARE='1', __GLX_VENDOR_LIBRARY_NAME='mesa', NO_AT_BRIDGE='1',
            TAURI_AUTOMATION='true', TAURI_WEBVIEW_AUTOMATION='true', GST_REGISTRY=os.path.join(out, 'gst.bin'), PULSE_SERVER='none', GST_PLUGIN_FEATURE_RANK='fakeaudiosink:MAX',   # a test makes no sound
           
            UV_CACHE_DIR=os.path.join(real, '.cache/uv'), UV_PYTHON_INSTALL_DIR=os.path.join(real, '.local/share/uv/python'))
for k in ('XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME'): env.pop(k, None)
b = lambda n: os.path.join(extra, 'usr/bin', n) if extra and os.path.exists(os.path.join(extra, 'usr/bin', n)) else n
if extra: env['GST_PLUGIN_PATH'] = os.path.join(extra, 'usr/lib/gstreamer-1.0')
# DRIVE_REAL=1: a real window in the session this runs in (its own WAYLAND_DISPLAY / DISPLAY / XDG_RUNTIME_DIR), on the real card
real_window = os.environ.get('DRIVE_REAL') == '1'
if real_window:
    for k in ('XDG_RUNTIME_DIR', 'DISPLAY', 'GDK_BACKEND', 'LIBGL_ALWAYS_SOFTWARE', '__GLX_VENDOR_LIBRARY_NAME', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS'):
        env.pop(k, None)
        if os.environ.get(k): env[k] = os.environ[k]
env |= dict(kv.split('=', 1) for kv in os.environ.get('DRIVE_ENV', '').split(';') if '=' in kv)
log = open(os.path.join(out, 'app.log'), 'w')
ps = [subprocess.Popen(['sleep', 'infinity'] if real_window else [b('Xvfb'), f':{N}', '-screen', '0', '1600x1000x24'], stdout=log, stderr=log)]
time.sleep(1)
ps.append(subprocess.Popen(['dbus-run-session', '--', b('WebKitWebDriver'), f'--port={PORT}', '--host=127.0.0.1'], env=env, stdout=log, stderr=log, start_new_session=True))
def call(method, path, body=None, t=600):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}' + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    try: return json.load(urllib.request.urlopen(r, timeout=t))['value']
    except urllib.error.HTTPError as e: return {'http': e.code, 'said': e.read().decode()[:600]}
sid = None
try:
    for _ in range(40):
        try: call('GET', '/status', t=2); break
        except OSError: time.sleep(0.25)
    s = call('POST', '/session', {'capabilities': {'alwaysMatch': {'webkitgtk:browserOptions': {'binary': os.path.abspath(prog), 'args': [os.path.abspath(video)]}}}}, 60)
    sid = s.get('sessionId')
    if not sid: print('no session', s); raise SystemExit(1)
    call('POST', f'/session/{sid}/timeouts', {'script': 600000})
    steps = re.split(r'^// ---- (.+)$', open(script, encoding='utf-8').read(), flags=re.M)
    for n, (name, body) in enumerate(zip(steps[1::2], steps[2::2])):
        t = time.time()
        r = call('POST', f'/session/{sid}/execute/async', {'args': [], 'script': 'const done = arguments[arguments.length - 1], sleep = (ms) => new Promise((r) => setTimeout(r, ms)); (async () => {' + body + '})().then((r) => done(JSON.stringify(r) ?? "ok"), (e) => done("FAILED " + e + " " + (e?.stack || "").slice(0, 400)));'})
        print(f'{name}  [{time.time() - t:.1f} s]  {str(r)[:1500]}', flush=True)
        p = call('GET', f'/session/{sid}/screenshot')
        if isinstance(p, str): open(os.path.join(out, f'{n}-{re.sub("[^a-z0-9]+", "-", name.lower())}.png'), 'wb').write(base64.b64decode(p))
finally:
    if sid:
        try: call('DELETE', f'/session/{sid}', t=10)
        except Exception: pass
    for p in reversed(ps):
        try: os.killpg(p.pid, 15) if p is not ps[0] else p.terminate()
        except OSError: pass
