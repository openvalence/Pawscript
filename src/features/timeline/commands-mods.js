// commands-mods.js -- a command per modifier a person places (paw-bmlb6.3: each a mark on the Actions row, in every tab), for the palette and
// his own keys, and the one that adds the last used again. What a new one covers: mod-span.js. args {t0, t1}: exactly that span;
// {params, only, drive, env, look, label}: what it takes over its kind's defaults (commands-add.js addModifierOver).
import { modWords } from './add-menu.js';
import { NAMED, kindOfTag, MOD_TAGS } from './families.js';
import { FX_KINDS } from '../../lib/fx.js';
import { applyPick, addModifierOver, addTime } from './commands-add.js';
import { lastMod, modSpan } from './mod-span.js';
import { matchStrokes } from './match.js';
import { guard } from '../../app/commands.js';

const open = guard((app) => app.durationMs > 0, 'Open a video or script first');
const G = { menu: 'Edit', group: 'add' };
export default [
  { id: 'timeline.mod.repeat', title: 'Add the last modifier again', keys: ['Shift+Q'], ...G, repeat: false, aliases: ['repeat modifier', 'last used modifier'],
    when: guard((app) => open(app) && !!lastMod(app), (app) => (open(app) ? 'Add a modifier first' : 'Open a video or script first')),
    run: (app) => { const t = addTime(app), s = modSpan(app, t, true), r = s.by === 'range'; return applyPick(app, { type: 'mod', ...lastMod(app), ...(r && { t1: s.t1 }) }, r ? s.t0 : t); } },
  // Finish has no effect of its own: a mark all the same
  ...MOD_TAGS.map((tag) => ({ id: `timeline.mod.add.${kindOfTag(tag)}`, title: `Add ${NAMED[tag].label}`, group: 'add', aliases: modWords(tag), when: open,
    // Match strokes with no span given: over the selected strokes, like the one at t (the lane's right-click) or at the playhead
    run: (app, a) => (tag === 'match' && !(a?.t1 > a?.t0) ? !!matchStrokes(app, a?.t ?? addTime(app)) : FX_KINDS[kindOfTag(tag)] ? !!addModifierOver(app, kindOfTag(tag), a?.t1 > a?.t0 ? a : null, a) : applyPick(app, { type: 'mod', tag, ...(a?.t1 > a?.t0 && { t1: a.t1 }) }, a?.t0 ?? addTime(app))) })),
];
