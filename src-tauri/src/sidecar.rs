//! The tracker sidecar: one run at a time. Each run goes to the resident
//! `pawtrack serve` (started on the first run, models stay loaded between runs,
//! killed after PAWTRACK_SERVE_IDLE_S without a run); when it cannot start, the
//! run is a one-shot process as before (request on stdin). Either way each
//! stdout line of the run goes to the frontend, and each stderr line as a
//! synthetic `{"type":"log","line":...}` line (uv installs, model loads and GPU
//! waits are visible, and any line is a heartbeat). A stop asks first: the
//! tracker ends at its next event, between two GPU steps, and is killed only
//! when it has not within a limit (GRACE): a process killed inside a GPU step
//! can take the graphics driver, and the window's picture, with it (paw-xlaxt).
//! When the app itself goes (a crash, a `tauri dev` rebuild, Task Manager) its
//! pipes close, which is the same ask: the tracker leaves at its next event, and
//! ends itself after a minute if it cannot (PAWTRACK_APP, pawtrack/gpu.py).

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};

// ---------------------------------------------------------------- process trees

/// A process and everything it starts, for `kill`. Windows: a Job Object.
/// Elsewhere: its process group (own_group). Dropping it (or the app's death) kills nothing.
pub struct Tree {
  #[cfg(windows)]
  job: usize, // HANDLE; 0 = no job (creation or assignment failed): taskkill /T fallback
  pid: u32,
}

impl Tree {
  /// `reap`: KILL_ON_JOB_CLOSE, the kernel kills the tree when the last handle closes, i.e. when the app dies.
  #[cfg(windows)]
  fn job(reap: bool) -> usize {
    use windows_sys::Win32::System::JobObjects::*;
    // SAFETY: plain Win32 calls on a handle we own; the struct is plain data.
    unsafe {
      let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
      if h.is_null() || !reap {
        return h as usize;
      }
      let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
      info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
      let ok = SetInformationJobObject(h, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of_val(&info) as u32);
      if ok == 0 {
        windows_sys::Win32::Foundation::CloseHandle(h);
        return 0;
      }
      h as usize
    }
  }

  /// Puts `child` in a new tree. ponytail: assigned right after spawn, so a
  /// grandchild started in that first instant would escape; CREATE_SUSPENDED +
  /// resume closes the gap if it ever matters (uv takes far longer to start python).
  pub fn new(child: &Child) -> Tree {
    #[cfg(windows)]
    {
      let job = Self::job(false);
      Tree { job: if job != 0 && Self::adopt(job, child) { job } else { 0 }, pid: child.id() }
    }
    #[cfg(not(windows))]
    Tree { pid: child.id() }
  }

  #[cfg(windows)]
  fn adopt(job: usize, child: &Child) -> bool {
    use std::os::windows::io::AsRawHandle;
    // SAFETY: both handles are valid for the duration of the call.
    unsafe { windows_sys::Win32::System::JobObjects::AssignProcessToJobObject(job as _, child.as_raw_handle() as _) != 0 }
  }

  /// Kills every process in the tree (idempotent).
  pub fn kill(&self) {
    #[cfg(windows)]
    {
      if self.job != 0 {
        // SAFETY: our own job handle, open until drop.
        unsafe { windows_sys::Win32::System::JobObjects::TerminateJobObject(self.job as _, 1) };
        return;
      }
      use std::os::windows::process::CommandExt;
      let _ = Command::new("taskkill").args(["/PID", &self.pid.to_string(), "/T", "/F"]).creation_flags(0x0800_0000).status();
    }
    #[cfg(not(windows))]
    {
      let kill = |who: String| crate::place::outside(&mut Command::new("kill")).args(["-9", "--", &who]).stderr(Stdio::null()).status().is_ok_and(|s| s.success());
      let _ = kill(format!("-{}", self.pid)) || kill(self.pid.to_string()); // not started by own_group: itself alone
    }
  }
}

/// Before the spawn of what a Tree holds: elsewhere than on Windows the process heads a group of its own, which its children join.
fn own_group(cmd: &mut Command) -> &mut Command {
  #[cfg(unix)]
  std::os::unix::process::CommandExt::process_group(cmd, 0);
  cmd
}

#[cfg(windows)]
impl Drop for Tree {
  fn drop(&mut self) {
    if self.job != 0 {
      // SAFETY: closing our own handle once.
      unsafe { windows_sys::Win32::Foundation::CloseHandle(self.job as _) };
    }
  }
}

/// One tree the app never closes: the kernel kills its members when the app
/// exits for any reason (ffmpeg children: a proxy transcode must not outlive us).
/// ponytail: Windows only. Elsewhere a crash leaves an ffmpeg to finish its file; Linux's PR_SET_PDEATHSIG follows the thread that
/// started it, and these start on pool threads that end sooner.
pub fn reap_on_exit(child: &Child) {
  #[cfg(windows)]
  {
    static JOB: std::sync::LazyLock<usize> = std::sync::LazyLock::new(|| Tree::job(true));
    if *JOB != 0 {
      Tree::adopt(*JOB, child);
    }
  }
  #[cfg(not(windows))]
  let _ = child;
}

// ---------------------------------------------------------------- asking a tracker to stop

/// One tracker process (the serve, or a one-shot run) as what stops it sees it.
struct Proc {
  tree: Tree,
  stdin: Mutex<ChildStdin>, // open while it runs: a stop is asked here
  gone: AtomicBool,         // it exited by itself (its output ended)
}

impl Proc {
  fn new(child: &mut Child) -> Arc<Proc> {
    Arc::new(Proc { tree: Tree::new(child), stdin: Mutex::new(child.stdin.take().expect("piped")), gone: AtomicBool::new(false) })
  }
  fn write(&self, line: &serde_json::Value) -> bool {
    lock(&self.stdin).write_all(format!("{line}\n").as_bytes()).is_ok()
  }
  /// `write` on a thread of its own: a process that does not read (a full pipe) never holds the caller up.
  fn tell(self: &Arc<Self>, line: serde_json::Value) {
    let p = self.clone();
    std::thread::spawn(move || p.write(&line));
  }
  /// Waits until `done` or its exit, for `limit` at most, then kills it. The one place a tracker that runs is killed.
  fn end(&self, limit: Duration, done: impl Fn() -> bool) {
    let t = Instant::now();
    while !done() && !self.gone.load(Ordering::SeqCst) {
      if t.elapsed() >= limit {
        return self.tree.kill();
      }
      std::thread::sleep(Duration::from_millis(10));
    }
  }
  /// A run's stop: sends `ask` and returns at once; the process is killed when the run has not `closed` within `grace`.
  fn stopper(self: &Arc<Self>, ask: serde_json::Value, closed: Arc<AtomicBool>, grace: Duration) -> Stop {
    let p = self.clone();
    Arc::new(move || {
      p.tell(ask.clone());
      let (p, closed) = (p.clone(), closed.clone());
      std::thread::spawn(move || p.end(grace, || closed.load(Ordering::SeqCst)));
    })
  }
}

/// Ends the process from any state: a serve cancels its job and exits, a one-shot run stops at any further line.
fn bye() -> serde_json::Value {
  serde_json::json!({ "id": "bye", "cmd": "shutdown" })
}

/// How long a tracker that was asked may take before it is killed: to its next event (a canceled run), to its exit (the
/// app closes or restarts, an idle serve). The longest silent step is a cold model load (about a minute). Nobody waits
/// at the window: it shows a run as stopped at once, and on closing it is gone and a new start of the app does not wait.
const GRACE: Duration = Duration::from_secs(60);

// ---------------------------------------------------------------- the run slot

type Stop = Arc<dyn Fn() + Send + Sync>;
type Sink = Arc<dyn Fn(String) -> bool + Send + Sync>;

struct Run {
  gen: u64,
  token: Option<String>, // the front end's id for this run (paw-1sa9): a cancel naming another id leaves it alone
  canceled: Arc<AtomicBool>,
  stop: Option<Stop>, // asks it to stop, kills it after GRACE (Proc::stopper); a serve still starting is killed: no GPU work yet
  keep: Option<Stop>, // resident: ask it to stop and close with what it has (paw-0z9); one-shot: none
}

/// The current run. Each run has its own generation and canceled flag, so a
/// canceled run that is still dying can never clear or mislabel the next one.
#[derive(Default)]
pub struct Running {
  slot: Mutex<Option<Run>>,
  next: AtomicU64,
  serve: Arc<Mutex<Option<Serve>>>, // held for the whole of a resident run
  procs: Mutex<Vec<Arc<Proc>>>,     // every tracker process that may still run, for a stop that must not wait for the run
  serve_off: AtomicBool,            // it failed to start once: one-shot runs for the rest of the session
}

impl Running {
  fn lock(&self) -> std::sync::MutexGuard<'_, Option<Run>> {
    self.slot.lock().unwrap_or_else(|e| e.into_inner())
  }
  /// Claims the slot before anything is spawned.
  fn reserve(&self, token: Option<String>) -> Result<(u64, Arc<AtomicBool>), String> {
    let mut slot = self.lock();
    if slot.is_some() {
      return Err("a tracker run is already active".into());
    }
    let gen = self.next.fetch_add(1, Ordering::SeqCst) + 1;
    let canceled = Arc::new(AtomicBool::new(false));
    *slot = Some(Run { gen, token, canceled: canceled.clone(), stop: None, keep: None });
    Ok((gen, canceled))
  }
  /// False when the run was canceled while it was starting (the caller stops it).
  fn attach(&self, gen: u64, stop: Stop) -> bool {
    match self.lock().as_mut() {
      Some(r) if r.gen == gen => {
        r.stop = Some(stop);
        true
      }
      _ => false,
    }
  }
  /// The run can be asked to stop and keep what it has (paw-0z9).
  fn attach_keep(&self, gen: u64, keep: Stop) {
    if let Some(r) = self.lock().as_mut().filter(|r| r.gen == gen) {
      r.keep = Some(keep);
    }
  }
  /// Asks the current run (only when it is `token`'s) to stop and close with what it has: it stays the current run until it
  /// does, and a cancel still works meanwhile. False: it cannot (a one-shot process, still starting, another run).
  pub fn keep(&self, token: &str) -> bool {
    let keep = self.lock().as_ref().filter(|r| r.token.as_deref() == Some(token)).and_then(|r| r.keep.clone());
    keep.inspect(|k| k()).is_some()
  }
  fn release(&self, gen: u64) {
    let mut slot = self.lock();
    if slot.as_ref().is_some_and(|r| r.gen == gen) {
      *slot = None;
    }
  }
  /// Cancels the current run: marks it, frees the slot, asks it to stop. `token`: only when
  /// the current run is that one (a cancel aimed at a run that has ended never reaches the next); None: whatever runs.
  pub fn kill(&self, token: Option<&str>) {
    let run = {
      let mut slot = self.lock();
      if token.is_some() && slot.as_ref().is_some_and(|r| r.token.as_deref() != token) {
        return;
      }
      slot.take()
    };
    if let Some(r) = run {
      r.canceled.store(true, Ordering::SeqCst);
      if let Some(stop) = r.stop {
        stop();
      }
    }
  }
  fn add(&self, p: &Arc<Proc>) {
    let mut g = lock(&self.procs);
    g.retain(|p| !p.gone.load(Ordering::SeqCst));
    g.push(p.clone());
  }
  /// The window closed: asks every tracker process to exit, without waiting.
  pub fn ask_exit(&self) {
    self.kill(None);
    for p in lock(&self.procs).iter() {
      p.tell(bye());
    }
  }
  /// The app exits, restarts or updates: no tracker is left when this returns (its VRAM is free), after GRACE at most.
  pub fn shutdown(&self) {
    self.end_all(GRACE);
  }
  fn end_all(&self, limit: Duration) {
    let t = Instant::now();
    self.ask_exit();
    let procs = std::mem::take(&mut *lock(&self.procs));
    for p in procs {
      p.end(limit.saturating_sub(t.elapsed()), || false);
      p.tree.kill(); // what it left behind
    }
  }
  /// paw-cdot: the models folder or its files changed: an idle serve goes (Drop ends it, as watch_idle does), so
  /// the next run starts one that sees them; a resident run holds the lock, and keeps its serve.
  pub fn drop_idle_serve(&self) {
    if let Ok(mut g) = self.serve.try_lock() {
      *g = None;
    }
  }
}

#[derive(Debug, serde::Serialize)]
pub struct Exit {
  pub code: Option<i32>,
  pub stderr_tail: String,
  pub canceled: bool,
}

// ---------------------------------------------------------------- running

/// PAWTRACK_CMD (whitespace-split) when set: PAWTRACK_CMD="node test/fake-pawtrack.mjs" points the app at the fake
/// sidecar. Else a bundled `python/python.exe -m pawtrack.cli` (portable build, deps installed into it), else
/// `uv run --project trackers --extra sam2 --extra describe pawtrack` (explicit extras: they are never dropped).
fn command() -> Command {
  let root = crate::place::root();
  let py = crate::gpu::python_exe(&root);
  let words: Vec<String> = match std::env::var("PAWTRACK_CMD") {
    Ok(s) if !s.trim().is_empty() => s.split_whitespace().map(String::from).collect(),
    _ if py.is_file() => vec![py.to_string_lossy().into_owned(), "-m".into(), "pawtrack.cli".into()],
    _ => ["uv", "run", "--project", "trackers", "--extra", "sam2", "--extra", "describe", "pawtrack"].map(String::from).to_vec(),
  };
  let mut c = Command::new(&words[0]);
  crate::place::outside(&mut c);
  // paw-cdot: where .cache\ and .models\ are (Settings > Models; default <root>\trackers, as before)
  c.args(&words[1..]).current_dir(&root).env("PAWTRACK_MODELS", crate::models::folder());
  c.env("PAWTRACK_APP", "1"); // the end of its stdin means this app is gone: it leaves (paw-xlaxt)
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
  }
  c
}

/// Calls `f` with each non-blank line (lossy UTF-8, so one bad byte cannot end
/// the stream) until it returns false. True when the stream ended (EOF).
fn lines(r: impl Read, mut f: impl FnMut(String) -> bool) -> bool {
  let mut r = BufReader::new(r);
  let mut buf = Vec::new();
  loop {
    buf.clear();
    match r.read_until(b'\n', &mut buf) {
      Ok(0) => return true,
      Ok(_) => {}
      Err(_) => return false,
    }
    let s = String::from_utf8_lossy(&buf);
    let s = s.trim_end_matches(['\r', '\n']);
    if !s.trim().is_empty() && !f(s.to_string()) {
      return false;
    }
  }
}

/// One run of `cmd` (blocking): `send` gets every stdout line and every stderr
/// line wrapped as a log event; false from it (the webview is gone) stops the
/// run, its output drained to the end, so a full pipe can never hang it. stdin
/// stays open after the request: any further line asks it to stop (cli.py main).
fn run(running: &Running, token: Option<String>, mut cmd: Command, body: &str, send: &(dyn Fn(String) -> bool + Sync), grace: Duration) -> Result<Exit, String> {
  let (gen, canceled) = running.reserve(token)?;
  let out = (|| {
    let mut child = own_group(&mut cmd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| format!("cannot start the tracker: {e}"))?;
    let p = Proc::new(&mut child);
    running.add(&p);
    let stop = p.stopper(serde_json::json!({ "cmd": "cancel" }), Arc::default(), grace);
    if !running.attach(gen, stop.clone()) {
      stop();
    }
    let stdout = child.stdout.take().expect("piped");
    let stderr = child.stderr.take().expect("piped");
    let (code, stderr_tail) = std::thread::scope(|s| {
      // stderr: drained on its own thread (a full pipe would stall the child), forwarded, tail kept
      let err = s.spawn(|| {
        let mut tail = String::new();
        lines(stderr, |l| {
          let _ = send(serde_json::json!({ "type": "log", "line": l }).to_string());
          tail.push_str(&l);
          tail.push('\n');
          if tail.len() > 8000 {
            tail = tail[tail.ceil_char_boundary(tail.len() - 4000)..].to_string();
          }
          true
        });
        tail
      });
      let _ = lock(&p.stdin).write_all(format!("{body}\n").as_bytes());
      let mut forward = true;
      lines(stdout, |l| {
        if forward && !send(l) {
          forward = false;
          stop();
        }
        true
      });
      let code = child.wait().ok().and_then(|s| s.code());
      p.gone.store(true, Ordering::SeqCst);
      p.tree.kill(); // strays left after the sidecar exited (and their hold on the stderr pipe)
      (code, err.join().unwrap_or_default())
    });
    Ok(Exit { code, stderr_tail, canceled: canceled.load(Ordering::SeqCst) })
  })();
  running.release(gen);
  out
}

// ---------------------------------------------------------------- the resident serve

/// The resident `pawtrack serve` (trackers/pawtrack/serve.py, PROTOCOL "pawtrack serve"): JSON Lines both ways, one
/// request per line with an `id`, its events echo the id, a result / error line closes it. Models stay loaded
/// between runs; serve itself unloads them after its own idle time, and this side kills the process after
/// PAWTRACK_SERVE_IDLE_S (default 600) without a run, so an idle app holds no VRAM and no python.
struct Serve {
  proc: Arc<Proc>,
  child: Child,
  lines: mpsc::Receiver<String>, // stdout; disconnected = the process is gone
  log: Arc<Mutex<Log>>,
  last: Instant,
}

/// Where serve's stderr goes: the running job's channel (as log lines), and a tail for its error message.
#[derive(Default)]
struct Log {
  send: Option<Sink>,
  tail: String,
}

impl Drop for Serve {
  fn drop(&mut self) {
    self.proc.tell(bye());
    self.proc.end(GRACE, || false);
    self.proc.tree.kill(); // what it left behind
    let _ = self.child.wait();
  }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
  m.lock().unwrap_or_else(|e| e.into_inner())
}

/// PAWTRACK_SERVE=0 turns the resident off (one process per run, as before); =1 forces it. Default: on, except with
/// PAWTRACK_CMD (the fake sidecar answers one request per process).
fn serve_wanted() -> bool {
  match std::env::var("PAWTRACK_SERVE").as_deref() {
    Ok("0") => false,
    Ok("1") => true,
    _ => std::env::var("PAWTRACK_CMD").map_or(true, |s| s.trim().is_empty()),
  }
}

fn env_secs(name: &str, default: u64) -> Duration {
  Duration::from_secs(std::env::var(name).ok().and_then(|s| s.parse().ok()).unwrap_or(default))
}

/// Spawns serve and waits for its hello (stderr goes to `send` meanwhile: uv installs show). Err = it did not come up.
fn start(mut cmd: Command, send: &Sink, running: &Running, gen: u64) -> Result<Serve, String> {
  let mut child = own_group(&mut cmd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| format!("cannot start serve: {e}"))?;
  let proc = Proc::new(&mut child);
  running.add(&proc);
  let p = proc.clone();
  running.attach(gen, Arc::new(move || p.tree.kill())); // a cancel while it starts kills it: before its hello nothing is on the GPU
  let (stdout, stderr) = (child.stdout.take().expect("piped"), child.stderr.take().expect("piped"));
  let (tx, lines_rx) = mpsc::channel();
  let p = proc.clone();
  std::thread::spawn(move || {
    lines(stdout, |l| {
      let _ = tx.send(l);
      true
    });
    p.gone.store(true, Ordering::SeqCst);
  });
  let log = Arc::new(Mutex::new(Log { send: Some(send.clone()), tail: String::new() }));
  let lg = log.clone();
  std::thread::spawn(move || {
    lines(stderr, |l| {
      let mut g = lock(&lg);
      if let Some(s) = &g.send {
        let _ = s(serde_json::json!({ "type": "log", "line": l }).to_string());
      }
      g.tail.push_str(&l);
      g.tail.push('\n');
      if g.tail.len() > 8000 {
        g.tail = g.tail[g.tail.ceil_char_boundary(g.tail.len() - 4000)..].to_string();
      }
      true
    })
  });
  let s = Serve { proc, child, lines: lines_rx, log, last: Instant::now() };
  // ponytail: no hello timeout of its own; the front end's start timeout (no line for 180 s) cancels a stuck start
  let hello = s.lines.recv().map_err(|_| format!("serve exited at start\n{}", lock(&s.log).tail))?;
  let v: serde_json::Value = serde_json::from_str(&hello).unwrap_or_default();
  if !v["protocol"].as_str().is_some_and(|p| p.starts_with("pawtrack-serve/")) {
    return Err(format!("serve said {hello:?} instead of hello"));
  }
  Ok(s)
}

/// Ends the serve after `idle` without a run (checks every 15 s; a running job holds the lock, so it is never idle).
fn watch_idle(slot: Arc<Mutex<Option<Serve>>>, pid: u32, idle: Duration) {
  std::thread::spawn(move || loop {
    std::thread::sleep(Duration::from_secs(15).min(idle));
    let Ok(mut g) = slot.try_lock() else { continue };
    match g.as_ref() {
      Some(s) if s.child.id() == pid => {
        if s.last.elapsed() >= idle {
          *g = None; // Drop ends it
          return;
        }
      }
      _ => return, // replaced or gone
    }
  });
}

/// A line of run `id` told from serve's own prefix (`{"id":"<id>","type":"<type>"`: pawtrack/serve.py writes the id
/// first) without parsing it -> (type, the rest after the id member). A TAPNext scene's frames are ~75 KB lines,
/// thousands of them, and a full parse of each only to read the id took longer than sending it (debug build:
/// 231 MB of frames 13.5 s -> 4.6 s, paw-iyl3). None: another id or another layout, which the parse handles as before.
fn own<'a>(line: &'a str, id: &str) -> Option<(&'a str, &'a str)> {
  let body = line.strip_prefix("{\"id\":\"")?.strip_prefix(id)?.strip_prefix("\",")?;
  let ty = body.strip_prefix("\"type\":\"")?.split('"').next()?;
  Some((ty, body))
}

fn close_of(ty: &str) -> Option<i32> {
  match ty {
    "result" => Some(0),
    "error" => Some(1),
    _ => None,
  }
}

fn canceled_exit() -> Option<Result<Exit, String>> {
  Some(Ok(Exit { code: None, stderr_tail: String::new(), canceled: true }))
}

/// One run on the resident serve (started first if needed). None = serve could not start and nothing was sent: the
/// caller runs it as a one-shot process (and so does every later run this session).
fn run_resident(running: &Running, token: Option<String>, cmd: impl FnOnce() -> Command, request: &serde_json::Value, send: Sink, grace: Duration) -> Option<Result<Exit, String>> {
  if running.serve_off.load(Ordering::SeqCst) || !request.is_object() {
    return None;
  }
  let (gen, canceled) = match running.reserve(token) {
    Ok(x) => x,
    Err(e) => return Some(Err(e)),
  };
  let out = (|| {
    let slot = running.serve.clone();
    let mut g = lock(&slot);
    if g.as_mut().is_some_and(|s| s.child.try_wait().ok().flatten().is_some()) {
      *g = None; // died since the last run
    }
    if g.is_none() {
      match start(cmd(), &send, running, gen) {
        Ok(s) => {
          watch_idle(slot.clone(), s.child.id(), env_secs("PAWTRACK_SERVE_IDLE_S", 600));
          *g = Some(s);
        }
        Err(_) if canceled.load(Ordering::SeqCst) => return canceled_exit(),
        Err(e) => {
          running.serve_off.store(true, Ordering::SeqCst);
          let _ = send(serde_json::json!({ "type": "log", "line": format!("pawtrack serve unavailable, one process per run: {e}") }).to_string());
          return None;
        }
      }
    }
    let s = g.as_mut().expect("started");
    let id = format!("app{gen}");
    let mut req = request.clone();
    req["id"] = id.clone().into();
    {
      let mut l = lock(&s.log);
      l.send = Some(send.clone());
      l.tail.clear();
    }
    let closed = Arc::new(AtomicBool::new(false));
    let ask = serde_json::json!({ "id": format!("{id}-x"), "cmd": "cancel", "target": id });
    let stop = s.proc.stopper(ask.clone(), closed.clone(), grace);
    if !running.attach(gen, stop.clone()) {
      return canceled_exit();
    }
    let (mut code, mut restart) = (None, false);
    if s.proc.write(&req) {
      if canceled.load(Ordering::SeqCst) {
        s.proc.tell(ask); // canceled as the request went out: the first one may have come before it
      }
      let (p, id2) = (s.proc.clone(), id.clone());
      running.attach_keep(gen, Arc::new(move || p.tell(serde_json::json!({ "id": format!("{id2}-k"), "cmd": "cancel", "target": id2, "keep": true }))));
      let mut forward = true;
      while let Ok(mut line) = s.lines.recv() {
        // results get stored (scene describe): the closing line goes out without the id, as a one-shot run's
        let close = if let Some((ty, body)) = own(&line, &id) {
          let c = close_of(ty);
          if c.is_some() {
            line = format!("{{{body}");
          }
          c
        } else {
          let mut v: serde_json::Value = serde_json::from_str(&line).unwrap_or_default();
          if v["id"].as_str() != Some(id.as_str()) {
            continue;
          }
          let c = close_of(v["type"].as_str().unwrap_or(""));
          if c.is_some() {
            v.as_object_mut().map(|o| o.remove("id"));
            line = v.to_string();
          }
          c
        };
        if close.is_some() {
          // paw-ldfs: serve exits itself after this error (a broken CUDA context)
          restart = serde_json::from_str::<serde_json::Value>(&line).is_ok_and(|v| v["restart"] == true);
        }
        if forward && !send(line) {
          forward = false; // the webview is gone: stop the job, keep draining to its close
          stop();
        }
        if close.is_some() {
          code = close;
          break;
        }
      }
    }
    closed.store(true, Ordering::SeqCst);
    let tail = {
      let mut l = lock(&s.log);
      l.send = None;
      std::mem::take(&mut l.tail)
    };
    s.last = Instant::now();
    if code.is_none() {
      code = s.child.wait().ok().and_then(|x| x.code()); // died mid-run: the next run starts a new one
      *g = None;
    } else if restart {
      // paw-i5hm: let it finish exiting (its VRAM goes with it), bounded (Drop): the next
      // run starts a new serve instead of writing to a process on its way out
      *g = None;
    }
    Some(Ok(Exit { code, stderr_tail: tail, canceled: canceled.load(Ordering::SeqCst) }))
  })();
  running.release(gen);
  out
}

/// Writes `request` (one JSON object) to stdin, closes it, sends each output
/// line over `on_line` as it arrives, then `{"type":"exit"}` (channel messages
/// are ordered: the front end drains until it sees it). Resolves when the
/// process exits. `run`: the front end's id for this run, which `sidecar_cancel` names (an older front end sends none).
#[tauri::command]
pub async fn sidecar_run(app: AppHandle, request: serde_json::Value, on_line: Channel<String>, run: Option<String>) -> Result<Exit, String> {
  tauri::async_runtime::spawn_blocking(move || {
    // the shared build's first start: python\ appears only when its one-time setup is done (portable.rs)
    if let Err(m) = crate::portable::wait_ready() {
      let _ = on_line.send(r#"{"type":"exit"}"#.into());
      return Err(m);
    }
    let running = app.state::<Running>();
    let ch = on_line.clone();
    let send: Sink = Arc::new(move |l| ch.send(l).is_ok());
    let serve = || {
      let mut c = command();
      c.arg("serve");
      c
    };
    let r = match serve_wanted().then(|| run_resident(&running, run.clone(), serve, &request, send.clone(), GRACE)).flatten() {
      Some(r) => r,
      None => self::run(&running, run, command(), &request.to_string(), &*send, GRACE),
    };
    let _ = on_line.send(r#"{"type":"exit"}"#.into());
    r
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Cancels the current run (async: Esc must not block the window); it is killed only when it does not stop within GRACE. `run`: only when the current run
/// is that one (sidecar_run's `run`); none: whatever runs (an older front end, the sweep after a reload).
#[tauri::command]
pub async fn sidecar_cancel(app: AppHandle, run: Option<String>) {
  let _ = tauri::async_runtime::spawn_blocking(move || app.state::<Running>().kill(run.as_deref())).await;
}

/// Asks the current run to stop and close with what it tracked so far (paw-0z9). False: it cannot, cancel it.
#[tauri::command]
pub async fn sidecar_keep(app: AppHandle, run: String) -> bool {
  tauri::async_runtime::spawn_blocking(move || app.state::<Running>().keep(&run)).await.unwrap_or(false)
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::time::{Duration, Instant};

  #[test]
  fn generations_keep_runs_apart() {
    let r = Running::default();
    let (a, ca) = r.reserve(None).unwrap();
    assert!(r.reserve(None).is_err(), "one run at a time");
    r.kill(None); // A canceled, slot free at once
    let (b, cb) = r.reserve(None).unwrap();
    r.release(a); // the dying A finishes late
    assert!(r.reserve(None).is_err(), "A must not clear B's slot");
    assert!(ca.load(Ordering::SeqCst) && !cb.load(Ordering::SeqCst), "only A is canceled");
    r.kill(None);
    assert!(cb.load(Ordering::SeqCst));
    r.release(b);
    assert!(r.reserve(None).is_ok());
  }

  /// paw-1sa9: a cancel names its run; one aimed at a run that has ended (tab A's, as tab B's starts) is a no-op.
  #[test]
  fn a_cancel_by_id_reaches_only_that_run() {
    let r = Running::default();
    let (a, ca) = r.reserve(Some("A".into())).unwrap();
    r.release(a); // A ends
    let (b, cb) = r.reserve(Some("B".into())).unwrap(); // B starts
    r.kill(Some("A")); // A's cancel arrives late
    assert!(!ca.load(Ordering::SeqCst) && !cb.load(Ordering::SeqCst), "a stale id cancels nothing");
    assert!(r.reserve(None).is_err(), "B keeps the slot");
    r.kill(Some("B"));
    assert!(cb.load(Ordering::SeqCst), "the current id cancels its run");
    let (c, cc) = r.reserve(None).unwrap();
    r.kill(Some("B")); // an id against a run without one (an older front end's): no-op
    assert!(!cc.load(Ordering::SeqCst));
    r.kill(None); // no id: whatever runs, as before
    assert!(cc.load(Ordering::SeqCst));
    r.release(b);
    r.release(c);
  }

  /// The same with processes: a stale id leaves the running child alone, its own id kills it.
  #[test]
  fn a_cancel_by_id_kills_only_its_process() {
    let r = Arc::new(Running::default());
    let pid = Arc::new(Mutex::new(None::<u32>));
    let (r2, p2) = (r.clone(), pid.clone());
    let h = std::thread::spawn(move || {
      run(&r2, Some("B".into()), node("console.log(JSON.stringify({pid:process.pid})); setInterval(()=>{},1000)"), "{}", &|l| {
        let v: serde_json::Value = serde_json::from_str(&l).unwrap_or_default();
        if let Some(p) = v["pid"].as_u64() {
          *p2.lock().unwrap() = Some(p as u32);
        }
        true
      }, Duration::from_millis(500))
    });
    let t = Instant::now();
    let pid = loop {
      if let Some(p) = *pid.lock().unwrap() {
        break p;
      }
      assert!(t.elapsed() < Duration::from_secs(20), "child never started");
      std::thread::sleep(Duration::from_millis(20));
    };
    r.kill(Some("A"));
    std::thread::sleep(Duration::from_millis(300));
    assert!(alive(pid) && !h.is_finished(), "a stale id must not touch the run");
    r.kill(Some("B"));
    let ex = h.join().unwrap().unwrap();
    assert!(ex.canceled);
  }

  #[test]
  fn serve_lines_are_read_from_their_prefix_without_a_parse() {
    let f = r#"{"id":"app3","type":"frame","t_ms":0,"overlay":{"pts":[[0.1,0.2,1]]}}"#;
    assert_eq!(own(f, "app3").map(|x| x.0), Some("frame"));
    let (ty, body) = own(r#"{"id":"app3","type":"result","x":[1,{"id":"q"}]}"#, "app3").unwrap();
    assert_eq!((ty, close_of(ty)), ("result", Some(0)));
    let out = format!("{{{body}");   // what goes out: the same JSON less the id member
    assert_eq!(serde_json::from_str::<serde_json::Value>(&out).unwrap(), serde_json::json!({ "type": "result", "x": [1, { "id": "q" }] }));
    assert_eq!(own(r#"{"id":"app3","type":"error","message":"m"}"#, "app3").map(|x| close_of(x.0)), Some(Some(1)));
    for l in [r#"{"id":"app31","type":"frame"}"#, r#"{"id":"app4","type":"frame"}"#, r#"{"type":"frame","id":"app3"}"#, r#"{"id":"app3"}"#, "not json"] {
      assert!(own(l, "app3").is_none(), "{l}: the parse decides");
    }
  }

  fn node(script: &str) -> Command {
    let mut c = Command::new("node");
    c.args(["-e", script]);
    c
  }

  #[test]
  fn rejected_second_run_spawns_nothing() {
    let r = Running::default();
    let _ = r.reserve(None).unwrap();
    let e = run(&r, None, Command::new("pawscript-no-such-program"), "{}", &|_| true, GRACE).unwrap_err();
    assert_eq!(e, "a tracker run is already active"); // not "cannot start": nothing was spawned
  }

  #[test]
  fn stderr_is_streamed_as_log_lines() {
    let r = Running::default();
    let got = Mutex::new(Vec::new());
    let ex = run(&r, None, node("console.error('waiting for the GPU'); console.log('{\"type\":\"result\"}')"), "{}", &|l| {
      got.lock().unwrap().push(l);
      true
    }, GRACE)
    .unwrap();
    let got = got.into_inner().unwrap();
    let log = serde_json::json!({ "type": "log", "line": "waiting for the GPU" });
    assert!(got.iter().any(|l| serde_json::from_str::<serde_json::Value>(l).ok() == Some(log.clone())), "{got:?}");
    assert!(got.contains(&r#"{"type":"result"}"#.to_string()));
    assert_eq!((ex.code, ex.canceled), (Some(0), false));
    assert!(ex.stderr_tail.contains("waiting for the GPU"));
  }

  #[test]
  fn gone_frontend_kills_a_chatty_child() {
    let r = Running::default();
    let t = Instant::now();
    let ex = run(&r, None, node("const s='x'.repeat(200)+'\\n'; for(;;) process.stdout.write(s)"), "{}", &|_| false, Duration::from_millis(500)).unwrap();
    assert!(t.elapsed() < Duration::from_secs(20), "the run must end, not hang on a full pipe");
    assert_ne!(ex.code, Some(0));
    assert!(r.reserve(None).is_ok(), "slot freed");
  }

  /// App death = the job handle closes: an ffmpeg's orphaned child must die with it (reap_on_exit).
  #[cfg(windows)]
  #[test]
  fn closing_the_tree_kills_orphans() {
    let mut c = Command::new("cmd");
    c.args(["/C", "node", "-e", "console.log(process.pid); setInterval(()=>{},1000)"]).stdout(Stdio::piped());
    let mut child = c.spawn().unwrap();
    let tree = Tree { job: Tree::job(true), pid: child.id() };
    assert!(tree.job != 0 && Tree::adopt(tree.job, &child), "job object assigned");
    let mut line = String::new();
    BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let pid: u32 = line.trim().parse().unwrap();
    child.kill().unwrap(); // the parent only, like taskkill without /T
    let _ = child.wait();
    std::thread::sleep(Duration::from_millis(300));
    assert!(alive(pid), "orphan still running before the handle closes");
    drop(tree);
    let t = Instant::now();
    while alive(pid) {
      assert!(t.elapsed() < Duration::from_secs(5), "orphan {pid} survived the job handle closing");
      std::thread::sleep(Duration::from_millis(50));
    }
  }

  fn alive(pid: u32) -> bool {
    #[cfg(windows)]
    {
      let out = Command::new("tasklist").args(["/FI", &format!("PID eq {pid}"), "/NH"]).output().unwrap();
      String::from_utf8_lossy(&out.stdout).contains(&pid.to_string())
    }
    // one that has ended and that nobody has waited for yet (Z) still has its number
    #[cfg(target_os = "linux")]
    return std::fs::read_to_string(format!("/proc/{pid}/stat")).is_ok_and(|s| !s.rsplit(") ").next().unwrap_or("").starts_with('Z'));
    #[cfg(not(any(windows, target_os = "linux")))]
    Command::new("kill").args(["-0", &pid.to_string()]).status().unwrap().success()
  }

  /// A fake `pawtrack serve`: hello, `slow` answers cancel (with keep: a partial result), `stuck` ignores it, anything else
  /// returns its pid. A shutdown closes the job and exits after 700 ms (a GPU step to finish), unless it is `stuck`.
  const FAKE_SERVE: &str = r#"
    const out = (o) => console.log(JSON.stringify(o)); let cur = null;
    out({ type: 'hello', protocol: 'pawtrack-serve/1', pid: process.pid });
    require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
      const r = JSON.parse(l);
      if (r.cmd === 'cancel') { if (r.target === cur?.id && cur.cmd === 'slow') { out(r.keep ? { id: cur.id, type: 'result', partial: true } : { id: cur.id, type: 'error', message: 'canceled', canceled: true }); cur = null; } return; }
      if (r.cmd === 'shutdown') { if (cur?.cmd !== 'stuck') setTimeout(() => { if (cur) out({ id: cur.id, type: 'error', message: 'stopped between steps', canceled: true }); process.exit(0); }, 700); return; }
      if (r.cmd === 'slow' || r.cmd === 'stuck') { cur = r; console.error('working'); out({ id: r.id, type: 'progress', done: 0, total: 1 }); return; }
      out({ id: r.id, type: 'result', pid: process.pid });
    });"#;

  fn collect() -> (Arc<Mutex<Vec<serde_json::Value>>>, Sink) {
    let got = Arc::new(Mutex::new(Vec::new()));
    let g = got.clone();
    (got, Arc::new(move |l: String| { g.lock().unwrap().push(serde_json::from_str(&l).unwrap()); true }))
  }

  fn resident(r: &Running, cmd: &str, sink: Sink) -> Exit {
    run_resident(r, None, || node(FAKE_SERVE), &serde_json::json!({ "cmd": cmd }), sink, Duration::from_millis(500)).expect("resident").unwrap()
  }

  fn pid_of(got: &Arc<Mutex<Vec<serde_json::Value>>>) -> u64 {
    got.lock().unwrap().iter().rev().find_map(|e| e["pid"].as_u64()).expect("a result with a pid")
  }

  fn wait_for(got: &Arc<Mutex<Vec<serde_json::Value>>>, ty: &str) {
    let t = Instant::now();
    while !got.lock().unwrap().iter().any(|e| e["type"] == ty) {
      assert!(t.elapsed() < Duration::from_secs(20), "no {ty} event");
      std::thread::sleep(Duration::from_millis(20));
    }
  }

  #[test]
  fn resident_runs_share_one_process_and_cancel_cooperatively() {
    let r = Arc::new(Running::default());
    let (got, sink) = collect();
    let ex = resident(&r, "a", sink.clone());
    assert_eq!((ex.code, ex.canceled), (Some(0), false));
    assert!(got.lock().unwrap().last().unwrap().get("id").is_none(), "the result line goes out as a one-shot run's");
    let pid = pid_of(&got);
    resident(&r, "b", sink.clone());
    assert_eq!(pid_of(&got), pid, "the second run reuses the process");
    // cooperative cancel: the job closes itself, the process stays
    let (r2, s2) = (r.clone(), sink.clone());
    let h = std::thread::spawn(move || resident(&r2, "slow", s2));
    wait_for(&got, "progress");
    r.kill(None);
    let ex = h.join().unwrap();
    assert!(ex.canceled);
    assert!(got.lock().unwrap().iter().any(|e| e["type"] == "log" && e["line"] == "working"), "stderr comes as log lines");
    resident(&r, "c", sink.clone());
    assert_eq!(pid_of(&got), pid, "a cooperative cancel keeps the process");
    // a job that ignores the cancel: the process is killed after the grace time, the next run starts a new one
    got.lock().unwrap().clear();
    let (r2, s2) = (r.clone(), sink.clone());
    let h = std::thread::spawn(move || resident(&r2, "stuck", s2));
    wait_for(&got, "progress");
    r.kill(None);
    assert!(h.join().unwrap().canceled);
    assert!(!alive(pid as u32) || { std::thread::sleep(Duration::from_millis(500)); !alive(pid as u32) }, "the stuck serve was killed");
    resident(&r, "d", sink.clone());
    assert_ne!(pid_of(&got), pid, "a new serve after the kill");
    r.shutdown();
  }

  /// paw-0z9: keep reaches the named run only, which closes with a result and is not canceled; one that ignores it can still be canceled.
  #[test]
  fn a_run_can_be_asked_to_stop_and_keep_what_it_has() {
    let r = Arc::new(Running::default());
    assert!(!r.keep("A"), "nothing runs");
    let (got, sink) = collect();
    let go = |cmd: &'static str| {
      got.lock().unwrap().clear();
      let (r2, s2) = (r.clone(), sink.clone());
      let h = std::thread::spawn(move || {
        run_resident(&r2, Some("A".into()), || node(FAKE_SERVE), &serde_json::json!({ "cmd": cmd }), s2, Duration::from_millis(500)).expect("resident").unwrap()
      });
      wait_for(&got, "progress");
      h
    };
    let h = go("slow");
    assert!(!r.keep("B") && r.keep("A"));
    let ex = h.join().unwrap();
    assert_eq!((ex.code, ex.canceled), (Some(0), false));
    assert_eq!(got.lock().unwrap().last().unwrap()["partial"], true);
    let h = go("stuck");
    assert!(r.keep("A"));
    r.kill(Some("A"));
    assert!(h.join().unwrap().canceled);
    r.shutdown();
  }

  /// paw-xlaxt: the app closes mid-Track: the tracker is asked and ends itself between two steps, nothing is left when
  /// `shutdown` returns; one that does not answer is killed at the limit, so closing never hangs.
  #[test]
  fn closing_asks_the_tracker_first_and_kills_it_only_at_the_limit() {
    let r = Arc::new(Running::default());
    let (got, sink) = collect();
    let go = |cmd: &'static str| {
      resident(&r, "a", sink.clone());
      let pid = pid_of(&got) as u32;
      got.lock().unwrap().clear();
      let (r2, s2) = (r.clone(), sink.clone());
      let h = std::thread::spawn(move || run_resident(&r2, None, || node(FAKE_SERVE), &serde_json::json!({ "cmd": cmd }), s2, GRACE).expect("resident").unwrap());
      wait_for(&got, "progress");
      (pid, h)
    };
    let (pid, h) = go("slow");
    // as the serve is busy inside a step, the cancel is not answered either: both come through the same line
    let t = Instant::now();
    r.shutdown();
    assert!(!alive(pid), "no tracker is left");
    assert!(t.elapsed() < Duration::from_secs(5), "as soon as it exited: {:?}", t.elapsed());
    assert!(h.join().unwrap().canceled);
    assert!(got.lock().unwrap().iter().any(|e| e["type"] == "error" && e["canceled"] == true), "it closed its job itself: {:?}", got.lock().unwrap());
    let (pid, h) = go("stuck");
    let t = Instant::now();
    r.end_all(Duration::from_millis(500));
    assert!((Duration::from_millis(450)..Duration::from_secs(4)).contains(&t.elapsed()), "{:?}", t.elapsed());
    assert!(h.join().unwrap().canceled);
    assert!(!alive(pid), "killed at the limit");
  }

  /// A tracker that writes down what happens to it: `step` / `done` around each batch (300 ms in which it reads nothing, as
  /// inside a GPU step), `asked`, and `left` when it goes by itself. Killed in a batch its last line is `step`.
  const RECORDING: &str = r#"
    const fs = require('fs'), log = (s) => fs.appendFileSync(LOG, s + '\n'), out = (o) => console.log(JSON.stringify(o));
    for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
    let job = null, stop = false, go = false;
    if (SERVE) out({ type: 'hello', protocol: 'pawtrack-serve/1' });
    require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
      const r = JSON.parse(l);
      if (r.cmd === 'cancel' || r.cmd === 'shutdown') { log('asked'); stop = true; go ||= !SERVE || r.cmd === 'shutdown'; } else job = r;
    }).on('close', () => { log('asked'); stop = go = true; });
    const turn = () => {
      if (stop && job) { out({ id: job.id, type: 'error', message: 'canceled', canceled: true }); job = null; }
      stop = false;
      if (go) { log('left'); process.exit(0); }
      if (job?.cmd === 'quick') { out({ id: job.id, type: 'result', pid: process.pid }); job = null; }
      if (job) { log('step'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); log('done'); out({ id: job.id, type: 'progress' }); }
      setTimeout(turn, 5);
    };
    turn();"#;

  fn recording(log: &std::path::Path, serve: bool) -> Command {
    node(&RECORDING.replace("LOG", &format!("{:?}", log.to_string_lossy())).replace("SERVE", &serve.to_string()))
  }
  fn job_on(r: &Running, log: &std::path::Path, serve: bool, cmd: &str, sink: Sink) -> Exit {
    let q = serde_json::json!({ "cmd": cmd });
    if serve { run_resident(r, None, || recording(log, true), &q, sink, GRACE).expect("resident").unwrap() } else { run(r, None, recording(log, false), &q.to_string(), &*sink, GRACE).unwrap() }
  }
  fn read(log: &std::path::Path) -> Vec<String> {
    std::fs::read_to_string(log).unwrap_or_default().lines().map(String::from).collect()
  }
  fn until(what: &str, limit: u64, f: impl Fn() -> bool) {
    let t = Instant::now();
    while !f() {
      assert!(t.elapsed() < Duration::from_secs(limit), "never: {what}");
      std::thread::sleep(Duration::from_millis(20));
    }
  }
  /// Asked, and no batch cut off; `left`: gone by itself too.
  fn asked_not_killed(way: &str, log: &std::path::Path, left: bool) {
    let l = read(log);
    let n = |w: &str| l.iter().filter(|x| *x == w).count();
    assert!(n("asked") > 0 && n("step") == n("done"), "{way}: {l:?}");
    assert_eq!(l.last().unwrap() == "left", left, "{way}: {l:?}");
  }

  /// paw-xlaxt: every way a tracker is ended while it works asks it first, and it goes between two batches. (A stall or a
  /// start timeout and the sweep after a reload are the front end's sidecar_cancel: `Stop` here.)
  #[test]
  fn every_way_out_asks_the_tracker_first() {
    let t = tempfile::tempdir().unwrap();
    for serve in [true, false] {
      let kind = if serve { "serve" } else { "one-shot" };
      for way in ["stop", "window gone", "app closes"] {
        let log = t.path().join(format!("{kind} {way}.txt"));
        let r = Arc::new(Running::default());
        let (got, all) = collect();
        let sink: Sink = if way == "window gone" { Arc::new(|_| false) } else { all.clone() };
        let (r2, l2) = (r.clone(), log.clone());
        let h = std::thread::spawn(move || job_on(&r2, &l2, serve, "long", sink));
        until("a batch", 20, || read(&log).contains(&"step".into()));
        let t0 = Instant::now();
        match way {
          "stop" => r.kill(None),
          "app closes" => r.shutdown(),
          _ => {}
        }
        assert!(way != "stop" || t0.elapsed() < Duration::from_millis(200), "a stop returns at once: {:?}", t0.elapsed());
        h.join().unwrap();
        let way = format!("{kind}, {way}");
        let stays = serve && !way.ends_with("closes");
        asked_not_killed(&way, &log, !stays);
        if stays {
          // the next run after it: the same process, which then goes when it is idle
          assert_eq!(job_on(&r, &log, true, "quick", all).code, Some(0));
          let pid = pid_of(&got) as u32;
          let child = lock(&r.serve).as_ref().unwrap().child.id();
          watch_idle(r.serve.clone(), child, Duration::from_millis(200));
          until("the idle serve goes", 10, || lock(&r.serve).is_none());
          assert!(!alive(pid));
          asked_not_killed(&format!("{way}, then idle"), &log, true);
        }
      }
    }
  }

  /// paw-xlaxt: the app dies in the middle of a Track (a crash, Task Manager, a `tauri dev` rebuild): nothing kills the
  /// tracker with it, the end of its stdin is the ask.
  #[test]
  fn a_tracker_outlives_a_killed_app_to_the_end_of_its_batch() {
    let t = tempfile::tempdir().unwrap();
    for kind in ["serve", "one-shot"] {
      let log = t.path().join(kind);
      let mut app = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "sidecar::tests::app_to_kill", "--ignored", "--nocapture", "--test-threads=1"])
        .env("PAW_APP_LOG", &log)
        .env("PAW_APP_KIND", kind)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
      until("a batch", 20, || read(&log).iter().filter(|l| *l == "step").count() > 1);
      app.kill().unwrap(); // the fake app only: no GPU work here
      let _ = app.wait();
      until("the tracker leaves by itself", 10, || read(&log).last().is_some_and(|l| l == "left"));
      asked_not_killed(kind, &log, true);
    }
  }

  /// The app `a_tracker_outlives_a_killed_app_to_the_end_of_its_batch` kills (run only by it: ignored otherwise).
  #[test]
  #[ignore]
  fn app_to_kill() {
    let Some(log) = std::env::var_os("PAW_APP_LOG") else { return };
    job_on(&Running::default(), std::path::Path::new(&log), std::env::var("PAW_APP_KIND").unwrap() == "serve", "long", Arc::new(|_| true));
  }

  /// paw-xlaxt: an idle serve (the models changed, 10 minutes without a run) is asked too: it may be giving its memory back.
  #[test]
  fn an_idle_serve_is_asked_to_exit() {
    let out = std::env::temp_dir().join(format!("pawscript-serve-exit-{}", std::process::id()));
    let _ = std::fs::remove_file(&out);
    let fake = FAKE_SERVE.replace("process.exit(0)", &format!("require('fs').writeFileSync({:?}, 'clean'); process.exit(0)", out.to_string_lossy()));
    let r = Running::default();
    let (got, sink) = collect();
    run_resident(&r, None, || node(&fake), &serde_json::json!({ "cmd": "a" }), sink, GRACE).expect("resident").unwrap();
    r.drop_idle_serve();
    assert!(!alive(pid_of(&got) as u32));
    assert_eq!(std::fs::read_to_string(&out).ok().as_deref(), Some("clean"), "it exited by itself");
    let _ = std::fs::remove_file(&out);
  }

  /// paw-xlaxt: one process per run: a cancel is a line on its stdin, the run ends when the process did.
  #[test]
  fn a_canceled_one_shot_run_ends_itself() {
    let r = Arc::new(Running::default());
    let (got, sink) = collect();
    let script = r#"
      let n = 0;
      require('readline').createInterface({ input: process.stdin }).on('line', () => {
        if (++n === 1) return console.log(JSON.stringify({ type: 'progress' }));
        setTimeout(() => { console.log(JSON.stringify({ type: 'error', message: 'canceled', canceled: true })); process.exit(0); }, 700);
      });"#;
    let (r2, s2) = (r.clone(), sink.clone());
    let h = std::thread::spawn(move || run(&r2, None, node(script), "{}", &*s2, GRACE).unwrap());
    wait_for(&got, "progress");
    let t = Instant::now();
    r.kill(None);
    assert!(t.elapsed() < Duration::from_millis(300), "a stop returns at once");
    let ex = h.join().unwrap();
    assert_eq!((ex.code, ex.canceled), (Some(0), true));
    assert_eq!(got.lock().unwrap().last().unwrap()["canceled"], true);
  }

  /// paw-i5hm: after an error with `restart: true` serve stops reading and exits a moment later (a broken CUDA
  /// context); a run sent at once must get a fresh serve, not the one on its way out.
  #[test]
  fn a_run_right_after_a_restart_error_gets_a_fresh_serve() {
    let fake = r#"
      const out = (o) => console.log(JSON.stringify(o));
      out({ type: 'hello', protocol: 'pawtrack-serve/1' });
      const rl = require('readline').createInterface({ input: process.stdin });
      rl.on('line', (l) => {
        const r = JSON.parse(l);
        if (r.cmd === 'shutdown') process.exit(0);
        if (r.cmd === 'boom') { out({ id: r.id, type: 'error', message: 'CUDA error', restart: true }); rl.close(); setTimeout(() => process.exit(3), 400); return; }
        out({ id: r.id, type: 'result', pid: process.pid });
      });"#;
    let r = Running::default();
    let (got, sink) = collect();
    let go = |cmd: &str| run_resident(&r, None, || node(fake), &serde_json::json!({ "cmd": cmd }), sink.clone(), GRACE).expect("resident").unwrap();
    assert_eq!(go("a").code, Some(0));
    let pid = pid_of(&got);
    let ex = go("boom");
    assert_eq!((ex.code, ex.canceled), (Some(1), false));
    let ex = go("b");
    assert_eq!(ex.code, Some(0), "the run after the restart error succeeds");
    assert_ne!(pid_of(&got), pid, "on a new serve");
    assert!(!alive(pid as u32), "the old serve is gone");
    r.shutdown();
  }

  #[test]
  fn resident_that_cannot_start_falls_back() {
    let r = Running::default();
    let (_, sink) = collect();
    assert!(run_resident(&r, None, || node("process.exit(3)"), &serde_json::json!({ "cmd": "a" }), sink.clone(), GRACE).is_none());
    assert!(run_resident(&r, None, || panic!("not tried again"), &serde_json::json!({ "cmd": "a" }), sink, GRACE).is_none());
    assert!(r.reserve(None).is_ok(), "slot freed for the one-shot run");
  }

  /// A uv-like parent (cmd / sh) whose child (node) prints its pid and sleeps:
  /// cancel must kill both, and report the run as canceled.
  #[test]
  fn cancel_kills_the_whole_tree() {
    let r = Arc::new(Running::default());
    let script = "console.log(JSON.stringify({type:'pid',pid:process.pid})); setInterval(()=>{},1000)";
    #[cfg(windows)]
    let parent = {
      let mut c = Command::new("cmd");
      c.args(["/C", "node", "-e", script]);
      c
    };
    #[cfg(not(windows))]
    let parent = {
      let mut c = Command::new("sh");
      c.args(["-c", &format!("node -e \"{script}\"; true")]);
      c
    };
    let child_pid = Arc::new(Mutex::new(None::<u32>));
    let (r2, cp) = (r.clone(), child_pid.clone());
    let h = std::thread::spawn(move || {
      run(&r2, None, parent, "{}", &|l| {
        let v: serde_json::Value = serde_json::from_str(&l).unwrap_or_default();
        if let Some(p) = v.get("pid").and_then(|p| p.as_u64()) {
          *cp.lock().unwrap() = Some(p as u32);
        }
        true
      }, Duration::from_millis(500))
    });
    let t = Instant::now();
    let pid = loop {
      if let Some(p) = *child_pid.lock().unwrap() {
        break p;
      }
      assert!(t.elapsed() < Duration::from_secs(20), "child never started");
      std::thread::sleep(Duration::from_millis(20));
    };
    assert!(alive(pid));
    r.kill(None);
    let ex = h.join().unwrap().unwrap();
    assert!(ex.canceled);
    let t = Instant::now();
    while alive(pid) {
      assert!(t.elapsed() < Duration::from_secs(5), "grandchild {pid} survived the cancel");
      std::thread::sleep(Duration::from_millis(50));
    }
  }
}
