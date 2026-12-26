// Files and projects: the Projects page, scripts beside a video, commit, export, the settings, the Device panel and the device view.

const DLG = 'dialog[open]', ROW = (k) => `[data-testid="setting"][data-key="${k}"]`;
const SW = (label) => `.pb .k-switch:has-text("${label}")`;
const panel = async (s, id) => { await s.ev((id) => { app.showPanel(id); }, id); await s.wait(500); };
/** Behind a dialog nothing but the page's color. */
const plain = (s) => s.page.addStyleTag({ content: 'dialog::backdrop { background: #08090B !important; opacity: 1 !important; }' });
/** Part of a box, in shares of it. */
const part = (sel, x0, y0, x1, y1) => async (s) => { const b = await s.box(sel); return { x: b.x + b.w * x0, y: b.y + b.h * y0, w: b.w * (x1 - x0), h: b.h * (y1 - y0) }; };

/** files-beside: a folder with its files; [name, what it is, new after Publish]. */
const folder = (title, path, files) => `<div style="border:1px solid var(--line-3);border-radius:3px;background:var(--bg-card);padding:12px 14px 14px">
  <div style="font-size:15px;font-weight:500;color:var(--tx-hi)">${title}</div><div style="font-size:14px;color:var(--tx-mut);margin:4px 0 8px">${path}</div>
  ${files.map(([name, what, out]) => `<div style="display:flex;gap:16px;justify-content:space-between;align-items:baseline;padding:5px 8px;margin-top:4px;background:var(--bg-sunken);border-left:3px solid ${out ? 'var(--ok)' : name.endsWith('.mp4') ? 'var(--tx-mut)' : 'var(--accent)'}">
    <span class="mono" style="font-size:13px;color:${out ? 'var(--ok-ink)' : 'var(--tx-hi)'}">${name}</span><span style="font-size:14px;color:var(--tx)">${what}</span></div>`).join('')}</div>`;
const publish = `<div style="display:flex;align-items:center;justify-content:center;gap:10px;height:44px;color:var(--ok-ink);font-size:15px;font-weight:500"><svg width="16" height="32"><path d="M8 0V26M2 20L8 28L14 20" fill="none" stroke="var(--ok)" stroke-width="2.5"/></svg>Publish</div>`;

export default {
  // interface.md and library.md, "The Projects page": the lists of both follow these numbers
  projects: {
    open: 'projects', size: [1280, 900],
    async do(s) {   // the mock has no library folder; the page asks for it when it is shown, so a project is opened and closed once
      await s.ev(async () => {
        const was = await app.backend.appPaths(); app.backend.appPaths = async () => ({ ...was, library: 'C:\\Users\\you\\AppData\\Local\\Pawscript\\Library' });
        await app.tabs.open(['C:\\Videos\\quiet-meadow.pawproj']);
      });
      await s.wait(1500); await s.key('Control+w'); await s.until('[data-folder="lib"]');
      await s.click('[data-folder="all"]'); await s.click('[data-testid="project-cards"] >> text=Winter Orchard');
    },
    marks: [
      { on: '.home .filter', label: 'Search', side: 't', to: [0.85, 0] },
      { on: '[data-testid="project-sort"]', label: 'Sort by and the arrow', side: 't' },
      { on: '[data-testid="project-layout"]', label: 'Cards, List and the size of the cards', side: 't' },
      { on: '.home .acts', label: 'Open video or project, Import funscript, Empty script', side: 't' },
      { on: ['[data-folder="todo"]', '[data-folder="loops"]'], label: 'The list at the left', side: 'l' },
      { on: ['[data-testid="folder-new"]', '[data-testid="folder-add"]'], label: 'New folder, Add folder', side: 'l' },
      { on: ['[data-testid="status-filter"] >> text=WIP', '[data-testid="tag-filter"] input'], label: 'Status and tag filters', side: 't', to: [0.66, 0] },
      { on: '[data-testid="project-cards"] [role="option"]:has-text("Quiet Meadow")', label: 'A card', side: 'b' },
      { on: '.home .panel', label: 'The panel at the right', side: 'r' },
    ],
  },
  'projects-many': {
    open: 'projects', crop: () => ({ x: 252, y: 84, w: 1016, h: 520 }), pad: 0,
    async do(s) {
      const card = (t) => s.click(`[data-testid="project-cards"] >> text=${t}`);
      await card('Paper Lantern'); await s.page.keyboard.down('Control');
      for (const t of ['Copper Harbor', 'Winter Orchard', 'Glass Staircase', 'Quiet Meadow']) await card(t);
      await s.page.keyboard.up('Control');
      await s.click('[data-testid="many-tags"] input'); await s.type('animation'); await s.key('Enter'); await s.click('.k-toast [aria-label="Dismiss"]'); await s.ev(() => document.activeElement.blur());
    },
  },
  'scripts-beside': {
    open: 'none', crop: DLG, pad: 12,
    async do(s) {
      await s.ev(async () => {   // one file Pawscript published, one from somebody else
        const { sampleFiles } = await import('/src/features/onboard/sample.js'), V = 'C:\\Videos\\clip', be = app.backend;
        const own = await (await fetch(sampleFiles().find((f) => /\.funscript$/.test(f.rel)).url)).text();
        await be.writeText(V + '.mp4', 'x');
        await be.writeText(V + '.funscript', own.replaceAll('Pawscript sample', 'clip'));
        await be.writeText(V + ' (1).funscript', JSON.stringify({ version: '1.0', metadata: { creator: 'Kite Room' }, actions: JSON.parse(own).actions.slice(4) }));
        app.tabs.open([V + '.mp4']);
      });
      await s.until('[data-testid="dialog-rows"]'); await plain(s);
    },
  },
  'files-beside': {
    diagram: () => `<div style="display:grid;grid-template-columns:340px 340px;gap:0 28px;padding:16px;background:var(--bg)">
      ${['Beside the video', 'In the library'].map((t) => `<div style="font-size:18px;font-weight:700;color:var(--tx-hi);margin-bottom:10px">${t}</div>`).join('')}
      <div>${folder('The folder of the video', 'C:\\Videos', [['clip.mp4', 'the video'], ['clip.pawproj', 'the project'], ['clip.pawruns', 'tracker runs'], ['clip.pawhistory', 'history']])}
        ${publish}${folder('The same folder', 'C:\\Videos', [['clip.funscript', 'the script', true]])}</div>
      <div>${folder('The folder of the video', 'C:\\Videos', [['clip.mp4', 'the video']])}<div style="height:12px"></div>
        ${folder('The library folder', 'Pawscript\\Library', [['clip.pawproj', 'the project'], ['clip.pawruns', 'tracker runs'], ['clip.pawhistory', 'history']])}
        ${publish}${folder('The folder of the video', 'C:\\Videos', [['clip.funscript', 'the script', true]])}</div></div>`,
  },
  'commit-window': {
    tab: 'refine', crop: DLG, pad: 12,
    async do(s) {
      await s.ev(() => {
        app.transact('Move points', () => { app.doc.axes.stroke = app.doc.axes.stroke.map((p) => (p.at > 5200 && p.at < 9000 ? { ...p, pos: Math.max(0, p.pos - 6) } : p)); });
        app.transact('Slap', () => { app.doc.fx = [...app.doc.fx, { id: 'guide1', kind: 'slap', t0: 29000, t1: 32000, params: {} }]; });
      });
      await s.cmd('file.save'); await s.until(DLG); await s.wait(500);
      await s.click('[data-testid="commit-status"] >> text=Draft'); await s.click('[data-testid="commit-note"]'); await s.type('first half done'); await plain(s);
    },
  },
  'export-window': {
    tab: 'refine', crop: DLG, pad: 12,
    async do(s) {
      await s.ev(() => { app.backend.packWrite = async () => ({}); app.backend.writeRefusal = async () => null; });   // as in the real shell
      await s.cmd('file.export'); await s.until(DLG); await plain(s);
    },
    marks: [
      { on: '[data-testid="dialog-rows"]', label: 'What to write', side: 'r' },
      { on: '[data-testid="dialog-toggle"]', label: 'With video', side: 'l' },
      { on: '[data-testid="dialog-check"]', label: 'Leave out the Pawscript data', side: 'l' },
      { on: ['[data-choice="next"]', '[data-choice="choose"]'], label: 'Next to the video, Choose…', side: 'b' },
    ],
  },
  // settings.md: the list under the picture follows these numbers
  'settings-panel': {
    tab: 'track', size: [1280, 1200], set: { 'tracking.model': 'auto' }, crop: ['.sp .bar', ROW('tracking.model')], pad: [0, 0, 8, 0],
    async do(s) { await panel(s, 'settings'); await s.click('[data-testid="settings-search"]'); await s.type('small'); await s.ev(() => document.activeElement.blur()); },
    marks: [
      { on: '[data-testid="settings-search"]', label: 'Search settings', side: 't' },
      { on: ['[data-testid="settings-changed"]', '.sp .bar >> text=Changed'], label: 'Changed', side: 'l', to: [-0.03, 0.5] },
      { on: ['[data-testid="settings-advanced"]', '.sp .bar >> text=Show advanced'], label: 'Show advanced', side: 'r', to: [1.04, 0.5] },
      { on: '[data-testid="settings-menu"]', label: 'The ⋯ button', side: 't' },
      { on: ROW('tracking.model'), label: 'A changed setting', side: 'r' },
    ],
  },
  // playback.md, "A toy over Bluetooth or USB": the list under the picture follows these numbers. The device is made up, nothing is connected
  'device-panel': {
    tab: 'refine', size: [1280, 1500], crop: ['.pb >> text=/^Device$/', '.pb >> text=Duplicate', '.pb [role="listbox"]', '.pb .k-select'], pad: [10, 10, 4, 10], set: { 'playback.range': [40, 60], 'playback.scrub': false },
    async do(s) {
      await panel(s, 'playback'); await s.click('.pb >> text=Valence hub');
      await s.ev(() => { const P = app.playback; P.status = 'on'; P.devices = [{ index: 0, name: 'Bluetooth stroker', linear: [{ feature: 0, steps: 100 }], other: [] }, { index: 1, name: 'Bluetooth vibrator', linear: [], other: ['vibration'] }]; P.deviceIndex = 0; });
    },
    marks: [
      { on: ['.pb button:has-text("Disconnect")', '.pb button:has-text("Scan")'], label: 'Connect and Scan' },
      { on: '.pb [role="listbox"]', label: 'The toys' },
      { on: SW('Play on device'), label: 'Play on device with the video', to: [-0.02, 0.5] },
      { on: [SW('Follow scrubbing'), SW('Invert')], label: 'Follow scrubbing, Latency offset, Range, Invert' },
      { on: '.pb .k-select', label: 'Device profile' },
    ].map((m) => ({ side: 'l', ...m })),
  },
  // playback.md, "The device view": the list under the picture follows these numbers
  'device-view': {
    tab: 'review', at: 7000, crop: '[data-area="video"]', pad: 0,
    do: (s) => s.ev(() => { if (!app.player.ui.sim) app.commands.run('video.sim'); app.player.ui = { ...app.player.ui, simWidth: 230, simLead: 2500 }; }),
    marks: [
      { on: part('.vsim .graph', 0.028, 0, 0.235, 1), label: 'The marker', side: 't', to: [0.163, 0.485] },
      { on: part('.vsim .graph', 0.25, 0, 1, 1), label: 'The script that comes next', side: 'r' },
      { on: '.vsim .spd', label: 'The speed now and the limit', side: 'r' },
      { on: '.vsim .sub', label: 'The position now', side: 'r' },
    ],
  },
  'offline-updates': {
    tab: 'track', size: [1280, 1400], crop: ['[data-group="Projects & tabs"]', '[data-testid="updates-group"]'], pad: 0,
    async do(s) {   // on, as in the installed app
      await s.ev(async () => { (await import('/src/app/settings.svelte.js')).installedDefaults(true); app.settings.set('settings.folds', { General: false, Updates: true }); });
      await panel(s, 'settings');
    },
  },
};
