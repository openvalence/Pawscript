// privacy-match.mjs -- the privacy gate's matcher, shared by the gate (test/release-paperwork.test.mjs) and the generators that must drop
// what it flags (dev/species-gen.mjs). Code only: the marker list is private (dev/share/privacy-markers.json, absent from the public tree)
// and the owner email and machine name are read here, never written anywhere.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { hostname } from 'node:os';

/** The markers: the private list plus the git user's email and this machine's name. root: the repo root (with a trailing slash). */
export function privacyMarkers(root) {
  let email = '';
  try { email = execFileSync('git', ['config', 'user.email'], { cwd: root, encoding: 'utf8' }).trim(); } catch { /* none set */ }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const markers = JSON.parse(readFileSync(root + 'dev/share/privacy-markers.json', 'utf8')).markers
    .map((m) => ({ name: m.name, src: m.rx.join('|'), flags: m.flags, allow: m.allow ? new RegExp(m.allow, 'i') : null }));
  if (/^[^@]+@/.test(email)) markers.push({ name: 'owner email', src: `${esc(email)}|\\b${esc(email.split('@')[0])}\\b`, flags: 'i' });
  markers.push({ name: 'machine name (this PC)', src: `\\b${esc(hostname())}\\b`, flags: 'i' });
  return markers;
}
/** The gate's hits of one marker in a text: the matches its `allow` does not excuse. -> [match]. */
export const hitsOf = (m, text) => [...String(text).matchAll(new RegExp(m.src, 'g' + m.flags))].filter((x) => !m.allow?.test(x[0]));
/** Does the text trip any marker? */
export const trips = (markers, text) => markers.some((m) => hitsOf(m, text).length > 0);
