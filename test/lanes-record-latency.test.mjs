// paw-8cr0 (bug hunt #95): the recording latency is a reaction time (wall clock). At 0.5x the playhead moves half as far in it,
// so a tap or a number key while playing lands latency x rate before the press, not latency: the event's own time.
// Model: a 120 ms reaction lag (setting 120), an event at 10000, the key pressed at player.timeMs 10000 + 120 x rate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 16);
globalThis.cancelAnimationFrame ??= (id) => clearTimeout(id);
const Rec = await import('../src/features/lanes/recorder.svelte.js');
const { lanes } = await import('../src/features/lanes/state.svelte.js');
const cmds = (await import('../src/features/lanes/commands.js')).default;

const LAG = 120, EVENT = 10010;   // between two frames at 30 fps: without a video the time runs on between them, and a sample keeps its own
function fakeApp(rate) {
  const settings = { 'lanes.latencyMs': LAG, 'edit.snapFrames': false };
  const app = { player: { timeMs: EVENT + LAG * rate, playheadMs: EVENT + LAG * rate, frameMs: 1000 / 30, playing: true, rate, play() {}, pause() {} }, settings: { get: (k, d) => settings[k] ?? d, set: (k, v) => { settings[k] = v; } },
    doc: { activeAxis: 'stroke', axes: { stroke: [] }, ghosts: [], selection: { axis: 'stroke', ats: new Set() }, fx: [] }, durationMs: 60000, toast() {} };
  app.transact = (_l, f) => f(); app.edit = (_l, axis, s) => { app.doc.axes[axis] = s; }; app.select = (ats, axis) => { app.doc.selection = { axis, ats: new Set(ats) }; };
  return app;
}

for (const rate of [1, 0.5, 0.25]) {
  test(`tap recording at ${rate}x: the key press lands where the event was`, () => {
    const app = fakeApp(rate);
    assert.ok(Rec.startRecording(app, 'tap'));
    Rec.recordKey(app, 100);
    assert.equal(lanes(app).rec.samples[0].t, EVENT);
    Rec.stopRecording(app, { commit: false });
  });
  test(`a number key while playing at ${rate}x: the point lands where the event was`, () => {
    const app = fakeApp(rate);
    cmds.find((c) => c.id === 'lanes.point5').run(app);
    assert.deepEqual(app.doc.axes.stroke.map((a) => a.at), [EVENT]);
  });
}
