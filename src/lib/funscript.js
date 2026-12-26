// funscript.js -- axis names (T-code and words), the axis of a file name, and the clock format; pure, no DOM, no imports.
// Parsing and writing funscripts: lib/io/funscript.js.

const NAMED = { '': 'L0', stroke: 'L0', surge: 'L1', sway: 'L2', twist: 'R0', roll: 'R1', pitch: 'R2',
  vib: 'V0', valve: 'A0', suck: 'A1', lube: 'A2' };
const TCODE = ['L0', 'L1', 'L2', 'R0', 'R1', 'R2', 'V0', 'V8', 'V9', 'A0', 'A1', 'A2'];
// Keys are lowercase; look up with the lowercased suffix.
export const AXES = Object.freeze({ ...NAMED, ...Object.fromEntries(TCODE.map((id) => [id.toLowerCase(), id])) });

export function axisOf(fileName) {
  const file = String(fileName).split(/[\\/]/).pop();
  const m = /^(.*)\.funscript$/i.exec(file);
  if (!m) return null;
  const dot = m[1].lastIndexOf('.');
  const suffix = dot < 0 ? '' : m[1].slice(dot + 1).toLowerCase();
  if (dot >= 0 && suffix in AXES) return { base: m[1].slice(0, dot), axis: AXES[suffix] };
  return { base: m[1], axis: 'L0' };
}


const pad = (v) => String(v).padStart(2, '0');

export function fmtTime(ms) {
  const t = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (t >= 3600000) {
    const s = Math.floor(t / 1000);
    return Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }
  const d = Math.floor(t / 100);
  return Math.floor(d / 600) + ':' + pad(Math.floor(d / 10) % 60) + '.' + (d % 10);
}
