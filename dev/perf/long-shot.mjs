// dev/perf/long-shot.mjs -- paw-g5hio: one long uncut shot, tracked: S seconds at 30 fps, 3 painted parts (their six measures, the bodies, the
// camera: the signals his menu lists) and the Flow run under it. A stroke whose rhythm and size wander, with rests and noise. Self-contained:
// dev/perf/signal-pick.mjs hands its source to the page, test/ calls it. lib: {makeRun} (src/lib/runs.js). -> {flow, run, T0, range}
export function longShot(lib, S) {
  const N = Math.round(S * 30), T0 = 3166 * (S > 100 ? 1 : 0), ts = Array.from({ length: N - (T0 ? 96 : 0) }, (_, i) => Math.round(T0 + (i * 1000) / 30));
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), noise = (a) => a * (rnd() + rnd() + rnd() - 1.5);
  // a stroke whose rhythm wanders between 380 and 620 ms, rests now and then
  let ph = 0; const ang = [], amp = [];
  for (const t of ts) { const per = 480 + 70 * Math.sin(t / 9100) + 50 * Math.sin(t / 2300); ph += (2 * Math.PI * 1000) / 30 / per; ang.push(ph); amp.push(Math.sin(t / 17000) > 0.97 ? 0.05 : 0.6 + 0.4 * Math.sin(t / 5300)); }
  const ch = {}, sig = (g, lag, n = 0.004) => ts.map((t, i) => [t, g * amp[i] * Math.sin(ang[i] - lag) + noise(n)]);
  const drift = (i, k) => 0.02 * Math.sin(ts[i] / (7000 + 900 * k));
  [['c1_hips', 0.05, 0.1], ['c2_penis', -0.012, 0.4], ['c1_balls', 0.03, 0.7]].forEach(([p, g, lag], k) => {
    const y = sig(g, lag), x = sig(g * 0.3, lag + 0.2);
    ch[`sem_${p}_x`] = x.map(([t, v], i) => [t, 0.4 + 0.1 * k + v + drift(i, k)]);
    ch[`sem_${p}_y`] = y.map(([t, v], i) => [t, 0.45 + 0.05 * k + v + drift(i, k + 3)]);
    ch[`sem_${p}_n`] = ts.map((t) => [t, 20 + Math.round(4 * rnd())]);
    ch[`sem_${p}_proj`] = y; ch[`sem_${p}_rel`] = sig(g * 0.5, lag, 0.006); ch[`sem_${p}_scale`] = sig(0.1, lag + 1, 0.02).map(([t, v]) => [t, 1 + v]);
  });
  for (const [n, g, lag] of [['who_c1_proj', 0.04, 0.2], ['who_c2_proj', -0.01, 0.5], ['who_pair_proj', 0.05, 0.2], ['who_p1h2_proj', 0.045, 0.3], ['who_p2h1_proj', 0.02, 0.9], ['proj', 0.03, 0.2], ['proj_cam', 0.03, 0.25], ['centroid_x', 0.01, 0.2], ['centroid_y', 0.03, 0.2], ['cam_x', 0.002, 1], ['cam_y', 0.003, 2], ['cam_conf', 0.01, 0]]) ch[n] = sig(g, lag).map(([t, v]) => [t, (/^c/.test(n) ? 0.5 : 0) + v]);
  const turns = (lag) => { const o = []; for (let i = 1; i < ts.length; i++) if (Math.cos(ang[i - 1] - lag) * Math.cos(ang[i] - lag) <= 0) o.push({ at: ts[i], pos: Math.round(50 + 48 * amp[i] * Math.sign(Math.sin(ang[i] - lag))) }); return o.filter((p, k) => !k || p.at > o[k - 1].at); };
  const samples = sig(0.48, 0.2, 0.02).map(([t, v]) => [t, 0.5 + v]), range = { start: T0, end: ts[ts.length - 1] + 33 }, scene = { start_ms: T0, end_ms: range.end, sign: 1, groups: Object.fromEntries(['c1_hips', 'c2_penis', 'c1_balls'].map((n, g) => ['sem_' + n, { label: n, source: 'user', id: g + 1, points: 20 }])) };
  const mk = (n, id, result, runs) => lib.makeRun({ n, tracker: { id, name: id }, params: {}, range, roi: null, frames: null, runs, result: { samples, confidence: samples.map(([t]) => [t, 0.9]), ...result } });
  const flow = mk(1, 'flow_field', { points: turns(0.35), channels: { cam_x: ch.cam_x, cam_y: ch.cam_y }, scenes: [{ ...scene, groups: undefined }] }, []);
  const run = mk(2, 'tapnext_points', { points: turns(0.2), flow: turns(0.35), channels: ch, scenes: [scene] }, [flow]);
  run.painted = ['c1_hips', 'c2_penis', 'c1_balls'];
  return { flow, run, T0, range };
}
