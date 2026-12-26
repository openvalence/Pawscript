// The 1:1 proof of the chapters going (owner 2026-12-14): v5 projects saved with Climax / Finish chapters (one an old Finish that
// owns its orgasm, paw-ix6c; one Climax with no orgasm of its own), read through appDocFrom, give every reader (timeline-snapshot.mjs
// digest: endings, runs, Autorange's plan, fusion, the track plan, the span labels) what the chapters gave before.
// test/fixtures/chapters-head.json is the digest the chapter code (commit aeefbcee) made of these same files; re-made only from
// that code. This module must run against both.
import { DOCS, digest } from './timeline-snapshot.mjs';
import { appDocFrom } from '../src/app/project-logic.js';

const orgasm = (id, t0, t1, on, x = {}) => ({ id, kind: 'orgasm', t0, t1, params: {}, muted: true, on, ...x });
/** name -> [doc in DOCS, chapters, the effects added] */
const SPEC = {
  plain: ['plain', [{ id: 'cA', kind: 'climax', t0: 6000, t1: 9000, name: 'Climax', color: null }, { id: 'cB', kind: 'finish', t0: 9000, t1: 12000, name: 'Finish', color: null }],
    [orgasm('o1', 6000, 9000, 'cA')]],
  oldFinish: ['joined', [{ id: 'cF', kind: 'finish', t0: 12000, t1: 16000, name: 'Finish', color: null }, { id: 'cG', t0: 16000, t1: 19000, name: 'Finish', color: null }],
    [orgasm('o2', 12000, 16000, 'cF', { muted: false, params: { mix: 0.5 } })]],
  noOrgasm: ['twoActs', [{ id: 'cC', kind: 'climax', t0: 13000, t1: 17000, name: 'Climax', color: null }], []],
  // its orgasm m1 is the Climax chapter's (the chapter code) / the Orgasm modifier's (today): made the chapter's here on both
  modifiers: ['modifiers', [{ id: 'cE', kind: 'climax', t0: 8000, t1: 10500, name: 'Climax', color: null }, { id: 'cD', kind: 'finish', t0: 10500, t1: 15000, name: 'Finish', color: null }], []],
};
/** name -> {pd (the parsed .pawproj), script} */
export const PDS = Object.fromEntries(Object.entries(SPEC).map(([name, [doc, chapters, fx]]) => {
  const d = DOCS[doc], dur = d.shots.at(-1).end_ms, own = (e) => (e.kind === 'orgasm' ? { ...e, on: 'cE' } : e);
  return [name, { script: d.script, pd: { meta: { version: 5 }, media: { path: 'C:/v/a.mp4', durationMs: dur }, axes: {}, bookmarks: [], loops: [], ghosts: [], chapters,
    extra: { shots: d.shots, marks: { v: 1, list: d.marks.filter((m) => m.tag !== 'orgasm') }, modifiers: [...(d.fx || []).map(own), ...fx], finish: { joins: {} } } } }];
}));
/** A loaded doc as the readers' T. */
export const tOf = (doc, script) => ({ shots: doc.shots, marks: doc.marks, chapters: doc.chapters ?? [], fx: doc.fx, detail: doc.detail, signal: doc.signal, dur: doc.media.durationMs, script });
export const digests = () => Object.fromEntries(Object.entries(PDS).map(([k, { pd, script }]) => { const doc = appDocFrom(pd); return [k, { digest: digest(tOf(doc, script)), converted: doc.project.converted ?? null }]; }));

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) process.stdout.write(JSON.stringify(digests()));
