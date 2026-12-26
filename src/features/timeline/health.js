// paw-actp: the finishing chain's condition for the status bar's health slot (lib/health.js)
import { finalOf, seamsHeld } from '../../lib/finish.js';
import { fmtSpanTime } from '../../lib/time-format.js';

export default [
  // a cut the owner's placed points hold over the device's speed: the cap at cuts never moves them (lib/join.js capSeams)
  { id: 'finish.seamHeld', pri: 8, read: (app) => {
    const h = seamsHeld(finalOf(app));
    if (!h.length) return null;
    return { tone: 'warn', text: h.length === 1 ? 'A cut too fast to play' : `${h.length} cuts too fast to play`,
      tip: `Your placed points there need ${h[0].speed} pos/s at ${fmtSpanTime(h[0].at)}`, action: { label: 'Show', run: () => app.player.seek(h[0].at) } };
  } },
];
