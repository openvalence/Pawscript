// Builders for the one timeline's tests. Ids are `${kind}${tag}${t0}`.
import { readdirSync, readFileSync } from 'node:fs';
import { fromScenes as convert } from '../src/features/timeline/from-scenes.js';

export const base = (tag, t0, x = {}) => ({ id: `base${tag}${t0}`, kind: 'base', tag, t0, ...x });
export const second = (tag, t0, t1, mode = 'blend', x = {}) => ({ id: `second${tag}${t0}`, kind: 'second', tag, t0, t1, mode, ...x });
export const mod = (tag, t0, t1, x = {}) => ({ id: `mod${tag}${t0}`, kind: 'mod', tag, t0, t1, mode: 'blend', ...x });
export const moment = (tag, t0) => ({ id: `moment${tag}${t0}`, kind: 'moment', tag, t0 });
/** Consecutive shots from a list of lengths; facts[i] is merged into shot i. */
export const shots = (lens, facts = []) => { let t = 0; return lens.map((l, i) => ({ start_ms: t, end_ms: (t += l), ...facts[i] })); };
export const T = (o = {}) => {
  const s = o.shots ?? [];
  return { shots: s, marks: [], detail: { spans: [] }, signal: { spans: [] }, dur: s.length ? s[s.length - 1].end_ms : 0, ...o };
};

/** Old scenes (the flat shots with join) and their fx -> T: src/features/timeline/from-scenes.js fromScenes (the dev scripts'
 *  window.__pawDev.setScenes writes the same into a doc). */
export const fromScenes = (scenes, fx = []) => T(convert(scenes, fx));

/** Old scenes as a doc's timeline fields (Task 2.4: a doc loads shots and marks): fromScenes' shots and marks, to spread into a
 *  mock app's doc. */
export function docT(scenes) {
  const { shots, marks } = fromScenes(scenes);
  return { shots, marks };
}

const SRC = new URL('../src/', import.meta.url);
/** The files under src/ (paths from src/, '/' separated, sorted) whose text matches re. */
export const grepSrc = (re) => readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => /\.(js|mjs|ts|svelte|css|json|md|html)$/.test(f) && re.test(readFileSync(new URL(f, SRC), 'utf8'))).sort();

/** The mock app of test/one-shot-live.test.mjs (dev/mock-app.js, loaded through vite: pass the module as M) loaded with T-style data
 *  o ({shots, marks, fx, detail, signal, ...}) on a video as long as the shots (10 s with none); `commands` registered. */
export function appWith(M, o = {}, commands = []) {
  const s = o.shots ?? [], dur = s.length ? s[s.length - 1].end_ms : 10000;
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: dur, fps: 30 }, ...o }, commands, keys: false });
  app.toast = () => {};
  return app;
}
