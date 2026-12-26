// export-where.js -- where an export goes (paw-62ia2). One dialog for Export paw document, Export bean, Export funscripts
// and Pack project: Next to the video (Enter), Choose… (the save dialog, in the folder last chosen for this project, else
// the video's, else the dialog's own default when that folder is refused; a refused pick asks again) or Cancel, and a With video switch that makes the export a .paw pack (pack.js packProject). Next to the
// video is off when there is no video or the shell would refuse the write there: backend.writeRefusal is the same
// read-only roots check the writers make (files::check_writable), so the dialog and the write never disagree.

import { fileName, dirName, joinPath } from './project-logic.js';
import { packNames, packReady, isPackPath, packSource, changedLine } from './pack.js';

const PACK_FILTER = { name: 'Paw pack', extensions: ['paw'] };
const READ_ONLY = "The video's folder is read-only for Pawscript";

/** Would a write to `p` be refused? (no path: yes; a shell without the check: no, the write says so) */
export async function refused(be, p) {
  if (!p) return true;
  try { return !!(await be.writeRefusal?.(p)); } catch { return false; }
}

/** A toast's action that shows a written file in its folder (Pack's and Publish's too), or none when the shell cannot reveal. */
export const showInFolder = (be, path) => (path && be?.reveal ? { label: 'Show in folder', run: () => be.reveal(path) } : undefined);

/** paw-5vp4: the question before an export replaces a published file. names: the files; v: the version the first one is. -> true: replace */
export const askReplacePublished = async (app, names, v, detail) => (await app.choose({
  title: 'Replace the published file?',
  message: `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} the published v${v}.`,
  detail,
  choices: [{ id: 'replace', label: 'Replace', kind: 'danger' }, { id: 'cancel', label: 'Cancel', kind: 'primary' }],
})) === 'replace';

/** The folder Choose… starts in: the one last chosen for this project, else the video's (or the project's). */
export const exportDirOf = (app) => app.doc.project?.extra?.exportDir || dirName(app.doc.media?.path || app.project?.path || '');

/** After an export happened: the With video switch is saved (askWhere left it in to.remember), and for a chosen place the
 *  project keeps its folder (extra.exportDir, saved with it). Call it once the export's busy is over: the project's watch
 *  marks the document dirty only then, so the next write saves it. */
export function keepExport(app, to) {
  if (typeof to?.remember === 'boolean') app.settings.set('export.withVideo', to.remember);
  if (!to?.chosen || !app.project?.path) return;
  const p = app.doc.project || {}, dir = dirName(to.path);
  if (p.extra?.exportDir !== dir) app.doc.project = { ...p, extra: { ...(p.extra || {}), exportDir: dir } };
}

/** Ask where. title: the command's; files: the names written beside the video (the first one names the save dialog's
 *  file); next: that first file's path beside the video (null: no video); filter: the save dialog's; ext: added to a
 *  chosen name without one of the filter's extensions; pack: the switch's start, a flip then not remembered (null: the export.withVideo setting, a flip saved to it);
 *  why: a line above the rest; note: a line for the files only (With video off); noPack: why With video is off here (the switch shows, disabled, and the line says why).
 *  upload: the files may go to a site: a check, off at every export, leaves out what Pawscript writes about itself, and a second one, which has
 *  to be ticked then, says a person checked the motion (owner, 2026-12-26). -> bare: both are ticked.
 *  rows (one dialog for a question and a place, paw-j5tlo): [{label, options: [{value, label, tip}], value}], the first row's
 *  value picks the plan: forRow(value) -> {files, next, note, noPack, detail} in place of those four fields (detail: a line
 *  for that value only). Picking a value with a noPack line turns the switch off and disables it.
 *  -> {pack, path, chosen, remember, row} | null (canceled); remember: the switch's new state when it was flipped and is kept (keepExport saves it); row: the picked value */
export async function askWhere(app, { title, files, next, filter, ext, pack = null, why = '', note = '', noPack = '', rows = null, forRow = null, upload = false }) {
  const be = app.backend, video = app.doc.media?.path || null, P = app.project;
  const canPack = packReady(app), names = packNames({ video, project: P?.path || P?.base });
  const packNext = video ? joinPath(dirName(video), names.pack) : null;
  // the plan of the row's value: with no rows, the fields as given. A pack holds the video, so with none open it is off
  const planOf = (v) => {
    const p = rows ? forRow(v) : { files, next, note, noPack, detail: '' };
    return { ...p, noPack: p.noPack || (!video && canPack ? 'A pack holds the video, and no video is open.' : '') };
  };
  const values = rows ? rows[0].options.map((o) => o.value) : [null];
  const plans = Object.fromEntries(values.map((v) => [v, planOf(v)]));
  const packBlocked = canPack ? await refused(be, packNext) : true;
  const blockedBy = Object.fromEntries(await Promise.all(values.map(async (v) => [v, [await refused(be, plans[v].next), packBlocked]])));   // [off, on]
  const cur = () => plans[rows ? rows[0].value : null];
  const start = canPack && !cur().noPack && (pack ?? !!app.settings.get('export.withVideo'));
  const toggle = canPack ? { label: 'With video', on: start, ...(cur().noPack ? { disabled: true } : {}) } : null;
  const blocked = (on) => blockedBy[rows ? rows[0].value : null][+on];
  const why0 = (on) => (!video ? 'No video is open' : blocked(on) ? READ_ONLY : '');
  // a pack carries the published version when its files read (pack.js packSource, packProject's own answer): the dialog names it
  const pv = canPack ? (await packSource(app, be, names.base)).pv : null;
  const bare = { label: 'Leave out the Pawscript data', on: false, show: (on) => !on };   // a pack is the project, data and all
  const seen = { label: 'I checked the motion, and this script follows the rules of the site', on: false, show: (on) => !on && bare.on };
  const open = (on) => upload && !on && bare.on && !seen.on, TICK = 'Tick the last line first';
  const pick = await app.choose({
    title, toggle, rows, checks: upload ? [bare, seen] : null,
    // the switch follows the row: a value that cannot be a pack turns it off and disables it (the line says why)
    onpick: (_, __, v) => { if (!toggle) return; const np = plans[v].noPack; toggle.disabled = !!np; if (np) toggle.on = false; },
    message: (on) => (on ? `Writes ${names.pack}, one file with the video, the bean${pv ? ` and a funscript per axis of the published v${pv.version}` : ', a funscript per axis'}, and the project with its tracker runs.`
      : `Writes ${cur().files.join(', ')}.`),
    detail: (on) => [why, on ? '' : cur().note, cur().detail, video && blocked(on) ? `${READ_ONLY}. Choose another place.` : '', canPack ? cur().noPack : '', on ? changedLine(pv) : '',
      upload && !on && bare.on ? 'The file does not say how it was made: no tracker runs, version or project name. Title, tags and creator stay.' : ''].filter(Boolean).join('\n'),
    choices: (on) => [
      { id: 'next', label: 'Next to the video', kind: blocked(on) ? undefined : 'primary', disabled: blocked(on) || open(on), tip: why0(on) || (open(on) ? TICK : '') },
      { id: 'choose', label: 'Choose…', kind: blocked(on) ? 'primary' : undefined, ...(open(on) ? { disabled: true, tip: TICK } : {}) },
      { id: 'cancel', label: 'Cancel' },
    ],
  });
  const plan = cur(), row = rows ? rows[0].value : null;
  files = plan.files; next = plan.next;
  const on = !!toggle?.on && !plan.noPack;   // a disabled switch stays off, even flipped by a script
  const remember = pack == null && toggle && !plan.noPack && on !== start ? on : undefined;   // saved once an export happens (keepExport), not by a Cancel
  if ((pick !== 'next' && pick !== 'choose') || open(on)) return null;
  const plain = upload && !on && bare.on;
  if (pick === 'next' && !blocked(on)) {
    // the native save dialog confirms a replace; Next to the video asks here for a pack (a .paw.json or .bean is the document's own export)
    if (on && (await be.exists?.(packNext)) && (await app.choose({
      title: `Replace ${names.pack}?`, message: `${names.pack} is already next to the video.`,
      choices: [{ id: 'replace', label: 'Replace', kind: 'danger' }, { id: 'cancel', label: 'Cancel', kind: 'primary' }],
    })) !== 'replace') return null;
    return { pack: on, path: on ? packNext : next, chosen: false, remember, row, bare: plain };
  }
  // Choose…, or a script that answered Next while it is off
  const name = on ? names.pack : fileName(next || files[0]);
  let from = exportDirOf(app);
  // the folder is refused (the video's, usually): start in the save dialog's own default instead, like the other save dialogs
  if (from && (await refused(be, joinPath(from, name)))) from = '';
  for (;;) {
    let path = await be.saveDialog({ title, defaultPath: from ? joinPath(from, name) : name, filters: [on ? PACK_FILTER : filter] });
    if (!path) return null;
    if (on ? !isPackPath(path) : !filter.extensions.some((e) => path.toLowerCase().endsWith('.' + e))) path += on ? '.paw' : ext;
    let why = null;
    try { why = await be.writeRefusal?.(path); } catch { /* a shell that cannot say: the write will */ }
    if (!why) return { pack: on, path, chosen: true, remember, row, bare: plain };
    const again = await app.choose({
      title: "Can't write there", message: 'Pawscript treats that folder as read-only, so nothing was written. Pick another folder.', detail: String(why),
      choices: [{ id: 'again', label: 'Choose again…', kind: 'primary' }, { id: 'cancel', label: 'Cancel' }],
    });
    if (again !== 'again') return null;
    from = '';
  }
}
