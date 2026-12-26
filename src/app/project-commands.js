// project-commands.js -- File menu commands over app.project (project.svelte.js).

import { packReady, NEEDS_SHELL, PACK_TIP } from './pack.js';
import { openInPawPlayer } from './pawplayer.js';
import { cleanTip } from './clean.js';
import { estimateOf, refreshEstimate, cleanProject } from './clean.svelte.js';
import { shown as shownApp } from '../lib/shown.svelte.js';
import { scriptOf } from '../lib/script-of.js';   // paw-x7w7: baked + live
import { guard, whyOf } from './commands.js';

const P = (app) => app.project;
// the tips have no app: the menu is the shown document's (its own estimate, per app)
const est = (app = shownApp.app) => estimateOf(app);
const packTip = () => (est().shell === false ? NEEDS_SHELL : PACK_TIP);
const hasDoc = guard((app) => !!P(app)?.hasDoc, 'Open a video or script first');
const idle = guard((app) => !!P(app) && !P(app).busy, (app) => (!P(app) ? 'Open a video or script first' : 'Wait for the save or load to finish'));
const hasPoints = (app) => Object.values(app.doc.axes).some((s) => s.length) || scriptOf(app, 'stroke').length > 0;   // paw-x7w7: live runs count
// from the home tab: what was opened or imported is shown (a new document shows by itself, app.load; an import into
// the open one does not load)
// the open / import into its own tab already shows (paw-shgb tabs.open); an import into this document from home shows it
const shown = (app) => (ok) => { if (ok && app.tabs?.home && app.tabs.list.some((t) => t.app === app)) app.tabs.show(app.tabId); return ok; };

export default [
  { id: 'file.open', title: 'Open…', keys: ['Ctrl+O'], menu: 'File', group: 'open', when: idle, run: (app) => Promise.resolve(P(app).openDialog()).then(shown(app)) },
  { id: 'file.openRecent', title: 'Open recent file', menu: 'File', group: 'open', hidden: true, when: idle, run: (app, args) => P(app).openRecent(args?.path) },
  { id: 'file.import', title: 'Import funscript…', keys: ['Ctrl+Shift+O'], menu: 'File', group: 'open', when: idle, run: (app) => Promise.resolve(P(app).importDialog()).then(shown(app)) },
  // paw-up1r stage 2: the project is written as it changes; Ctrl+S commits (its dialog lists the changes since the last
  // commit, an optional note), Publish is the only write of the funscripts beside the video. The id stays file.save (bindings).
  { id: 'file.save', title: 'Commit…', keys: ['Ctrl+S'], menu: 'File', group: 'save', when: hasDoc, aliases: ['checkpoint'], tip: 'A named checkpoint, with what changed', run: (app) => P(app).askCommit() },
  { id: 'file.publish', title: 'Publish', keys: ['Ctrl+Alt+S'], menu: 'File', group: 'save', when: (app) => idle(app) && hasPoints(app),
    why: (app) => (!P(app) ? 'No project open' : P(app).busy ? 'Busy: wait for the save or load to finish' : 'Nothing to publish yet: no axis has points'), tip: 'Write the funscripts beside the video as the next version', run: (app) => P(app).publish() },
  // paw-fjpp3: the current script in PawPlayer, nothing exported (pawplayer.js); also a button in the transport row
  { id: 'file.openInPawPlayer', title: 'Open in PawPlayer', keys: ['Ctrl+Alt+P'], menu: 'File', group: 'save', aliases: ['preview', 'watch', 'test'], tip: 'Open the current script there at the playhead',
    when: guard((app) => idle(app) && !!app.doc.media?.path && !app.player?.missing && hasPoints(app),
      (app) => whyOf(app, idle) || (!app.doc.media?.path ? 'Open a video first' : app.player?.missing ? 'The video file is missing, locate it first' : 'No script yet: no axis has points')),
    run: (app) => openInPawPlayer(app) },
  // paw-tghb8: a project beside its video (or in the old projects folder) into the library; it asks first
  { id: 'file.moveToLibrary', title: 'Move to library', menu: 'File', group: 'save', tip: "Move this project's files into the library",
    when: guard((app) => idle(app) && !!P(app).path && !P(app).isLibrary && !!app.doc.media?.path,
      (app) => whyOf(app, idle) || (!P(app).path ? 'The project is not written yet' : P(app).isLibrary ? 'This project is in the library already' : 'Open the video first: its library folder is named by it')),
    run: (app) => P(app).moveToLibrary() },
  { id: 'file.history', title: 'Checkpoints', aliases: ['project history', 'commits', 'versions', 'history'], menu: 'File', group: 'save', when: hasDoc, run: (app) => { app.tabs?.show(app.tabId); app.showPanel?.('history.entries'); } },
  { id: 'file.saveAs', title: 'Save project as…', tip: 'Write a copy of the project under a new name', keys: ['Ctrl+Shift+S'], menu: 'File', group: 'save', when: hasDoc, run: (app) => P(app).saveAs() },
  { id: 'file.export', title: 'Export funscripts…', tip: 'Write the funscripts to a folder you pick', keys: ['Ctrl+E'], menu: 'File', group: 'save', when: (app) => idle(app) && hasPoints(app),
    why: (app) => (!P(app) ? 'No project open' : P(app).busy ? 'Busy: wait for the save or load to finish' : 'Nothing to export yet: track a shot, or add a point with {lanes.addPoint}'), run: (app) => P(app).exportDialog() },
  // paw-qno0.1: the funscript's successor, with the autorange and every live modifier as layers a player can tune
  { id: 'file.exportPaw', title: 'Export paw document', menu: 'File', group: 'save', when: (app) => idle(app) && hasPoints(app), aliases: ['paw'],
    tip: 'Write the script with its layers',
    why: (app) => (!P(app) ? 'No project open' : P(app).busy ? 'Busy: wait for the save or load to finish' : 'Nothing to export yet: no axis has points'), run: (app) => P(app).exportPaw() },
  // paw-qno0.2: the paw document plus the video's fingerprint; beans from elsewhere linked to the video by theirs
  { id: 'file.exportBean', title: 'Export bean', menu: 'File', group: 'save', when: (app) => idle(app) && hasPoints(app) && !!app.doc.media?.path, aliases: ['bean'],
    tip: "Write the script and the video's fingerprint",
    why: (app) => (!P(app) ? 'No project open' : P(app).busy ? 'Busy: wait for the save or load to finish' : !app.doc.media?.path ? 'Open the video first: a bean names it by its fingerprint' : 'Nothing to export yet: no axis has points'), run: (app) => P(app).exportBean() },
  { id: 'file.linkBeans', title: 'Link beans…', menu: 'File', group: 'share', when: (app) => idle(app) && !!app.doc.media?.path, aliases: ['bean'],
    tip: 'Check .bean files against this video, link the matches',
    why: (app) => (!P(app) ? 'No project open' : P(app).busy ? 'Busy: wait for the save or load to finish' : 'Open the video first: beans are matched to it by fingerprint'), run: (app) => P(app).linkBeans() },
  // paw-qno0.11: the linked beans listed, each with Unlink (features/beans/BeansDialog.svelte)
  { id: 'file.linkedBeans', title: 'Linked beans…', menu: 'File', group: 'share', when: hasDoc, aliases: ['bean', 'unlink'],
    tip: 'The beans linked to this video, each with Unlink', run: (app) => { P(app).beansDialog = true; } },
  { id: 'file.revert', title: 'Revert to saved', menu: 'File', group: 'save', when: guard((app) => idle(app) && app.doc.dirty && !!(P(app).path || P(app).base), (app) => whyOf(app, idle) || (app.doc?.dirty ? 'Save the project once first' : 'No changes since it was saved')), run: (app) => P(app).revert() },
  // paw-2k9s / paw-zkvc: share one file, free what is cached. Their tips read the shell's answer (cleanTip / packTip)
  { id: 'file.pack', title: 'Pack project…', menu: 'File', group: 'share', get tip() { return packTip(); }, when: guard((app) => { refreshEstimate(app); return idle(app) && hasDoc(app) && packReady(app); }, (app) => whyOf(app, idle, hasDoc)), why: (app) => (packReady(app) ? '' : NEEDS_SHELL), run: (app) => P(app).exportPaw({ pack: true }) },
  { id: 'file.clean', title: 'Clean project', menu: 'File', group: 'share', get tip() { return cleanTip(est()); }, when: (app) => { refreshEstimate(app); return idle(app) && !!app.doc.media?.path && !!app.backend.mediaCacheRemoveOf; }, why: (app) => cleanTip(est(app)), run: (app) => cleanProject(app) },
  { id: 'file.cleanRuns', title: 'Clean project and remove tracker runs', menu: 'File', group: 'share', get tip() { return cleanTip(est(), { runs: true }); }, when: (app) => idle(app) && !!app.doc.media?.path && !!app.backend.removeRecoverably, why: (app) => cleanTip(est(app), { runs: true }), run: (app) => cleanProject(app, { runs: true }) },
  // Ctrl+W does nothing while the home tab hides the document (paw-idb5, the owner); the tab's x and File > Close still close it
  { id: 'file.close', title: 'Close', keys: ['Ctrl+W'], menu: 'File', group: 'close', when: guard((app) => idle(app) && hasDoc(app), (app) => whyOf(app, idle, hasDoc)), run: (app) => (app.tabs?.hidden && app.commands.via === 'key' ? undefined : P(app).close()) },
];
