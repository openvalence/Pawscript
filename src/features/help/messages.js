// messages.js -- a message on the screen (a toast, the health slot of the status bar) and its entry in the guide's Messages page,
// where names and numbers are examples: '3 cuts too fast to play' is '2 cuts too fast to play' there, 'my-video.pawproj' 'clip.pawproj'.
import { guideNow } from './guide.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** the entry's name as a pattern: file names, numbers, `Name` and three dots stand for anything; what follows the message is free */
export function patternOf(name) {
  const p = name.split(/(\b[\w-]+\.(?:mp4|paw|pawproj|pawruns|funscript|bak|pt|txt|json)\b|\bName\b|\.{3}|…|\d+(?:[.,]\d+)*)/)
    .map((s, i) => (i % 2 ? (/^\d/.test(s) ? '\\d+(?:[.,]\\d+)*' : '.*?') : esc(s))).join('');
  return new RegExp(`^${p}(?=$|[\\s.,:;(·])`, 'i');
}
/** the name in `names` that `text` begins with, the one with the most words of its own; '' without one */
export function messageIn(names, text) {
  const own = (n) => n.replace(/\.{3}|\d+|\b[\w-]+\.\w+\b/g, '').length;
  return names.filter((n) => own(n) > 7 && patternOf(n).test(text)).sort((a, b) => own(b) - own(a))[0] ?? '';
}

let known = null, of = null;
/** what a canvas would answer (at.js) for this message */
export function messageHit(text) {
  const g = guideNow();
  if (g && of !== g) { of = g; known = [...g.topics.values()].filter((t) => t.kind === 'term' && t.id.startsWith('messages#')).flatMap((t) => t.names); }
  const name = known && messageIn(known, String(text).replace(/\s+/g, ' ').trim());
  const said = String(text).replace(/\s+/g, ' ').trim();   // the card is titled with the message itself, not with the guide's example of it
  return { hit: 'message', ...(name && { name }), ...(said && { said: said.length > 80 ? said.slice(0, 78).replace(/\s\S*$/, '') + '…' : said }) };
}
/** the toast under a point of the toast host; null beside them */
export function toastHit({ clientX, clientY }) {
  const m = document.elementFromPoint(clientX, clientY)?.closest('.k-toast')?.querySelector('.kit-toast-host-msg');
  return m ? messageHit([...m.childNodes].find((n) => n.nodeType === 3)?.data ?? m.textContent) : null;
}
