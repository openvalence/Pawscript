// node _looks.mjs <a checkout of Pawscript>   writes media/looks.json and the pictures in _parts/70-features.html (between <!-- looks --> and <!-- /looks -->)
// Eight modifier looks of the program on eight seconds of the sample's published script, worked out by the program's own code
// (src/lib/fx.js), at four amounts. The page draws these lines and works nothing out itself. Then: node _build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { slopes, along, path } from './_curve.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), SRC = resolve(process.argv[2]), lib = (f) => import(pathToFileURL(join(SRC, 'src/lib', f)));
const { applyFx, withAmount } = await lib('fx.js'), { LOOKS, applyLook, kindLabel } = await lib('fx-looks.js'), { CEILING } = await lib('ceiling.js');

const T0 = 5100, T1 = 13167, MS = T1 - T0;   // the slow presses of shot 1: up at both ends, so the stretch closes to a loop
const turns = [];
for (const [t, p] of JSON.parse(readFileSync(join(HERE, 'media/script.json'), 'utf8')).filter(([t]) => t >= T0 && t < T1)) {   // only the turns: the points between are the sample's own Reshape
  const a = turns.at(-1), b = turns.at(-2);
  if (b && (a[1] - b[1]) * (p - a[1]) > 0) turns.pop();
  turns.push([t - T0, p]);
}
if ((turns.at(-1)[1] - turns.at(-2)[1]) * (turns[0][1] - turns.at(-1)[1]) > 0) turns.pop();
const base = [-1, 0, 1].flatMap((k) => turns.map(([t, p]) => ({ at: t + k * MS, pos: p })));

const WANT = ['slap/hips', 'wriggle/steady', 'flick/flutter', 'shudder/hard', 'double/other', 'pullout/stages', 'amplitude/build', 'shape/square'];
const all = process.argv.includes('--list'); if (all) { for (const l of LOOKS) console.log(l.id.padEnd(22), kindLabel(l.kind), '|', l.name, '|', l.tip); process.exit(); }
const AMOUNTS = [.25, .5, .75, 1], LOOP = new Set(['pullout', 'amplitude']);
const cut = (s) => {   // the middle copy, closed at both ends, on the curve a device plays
  const A = s.map((q) => [q.at, q.pos]), m = slopes(A);
  return [[0, along(A, m, 0)], ...A.filter(([t]) => t > 0 && t < MS), [MS, along(A, m, MS)]].map(([t, p]) => [Math.round(t), Math.round(p * 10) / 10]);
};
const ctx = { maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs };
const play = (look, v) => { const [t0, t1] = LOOP.has(look.kind) ? [0, MS] : [-MS, 2 * MS]; const e = applyLook({ id: 'x', kind: look.kind, t0, t1, params: {} }, look); return cut(applyFx(base, [v < 1 ? withAmount(e, v) : e], ctx)); };
const plain = cut(base);
const looks = WANT.map((id) => { const l = LOOKS.find((x) => x.id === id); if (!l) throw new Error(`no look ${id}`); return { id, kind: kindLabel(l.kind), name: l.name, tip: l.tip, at: AMOUNTS.map((v) => play(l, v)) }; });
for (const l of looks) { const s = l.at.at(-1); console.log(l.id.padEnd(20), l.kind, '|', l.name, '|', l.tip, '| points', s.length, 'ends', s[0][1], s.at(-1)[1], 'changed', JSON.stringify(s) !== JSON.stringify(plain)); }
writeFileSync(join(HERE, 'media/looks.json'), JSON.stringify({ ms: MS, amounts: AMOUNTS, plain, looks: Object.fromEntries(looks.map((l) => [l.id, l.at])) }));

const VIEW = { pullout: [0, MS], amplitude: [0, MS] }, line = (s, [a, b], w = 120, h = 46, k = .42) => { const i0 = Math.max(0, s.findIndex(([t]) => t > a) - 1), i1 = s.findIndex(([t]) => t >= b); return path(s, slopes(s, true), (t) => (t - a) / (b - a) * w, (p) => h - p * k, i0, i1 < 0 ? s.length - 1 : i1); };
const tile = (id, kind, name, s, v, tip) => `    <button type="button" data-look="${id}" data-tip="${tip}" aria-pressed="${id === WANT[0]}"><svg viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true">${id ? `<path class="was" d="${line(plain, v)}"/>` : ''}<path d="${line(s, v)}"/></svg><b>${kind}</b><span>${name}</span></button>`;
const html = [tile('', 'As tracked', 'No modifier', plain, [600, 3400], 'The strokes as the tracker made them'), ...looks.map((l) => tile(l.id, l.kind, l.name, l.at.at(-1), VIEW[l.id.split('/')[0]] || [600, 3400], l.tip))].join('\n');
const part = join(HERE, '_parts/70-features.html'), text = readFileSync(part, 'utf8');
const still = `<svg class="b-still" viewBox="0 0 1048 182" preserveAspectRatio="none" aria-hidden="true"><path d="${line(looks[0].at.at(-1), [0, MS], 1048, 182, 1.82)}"/></svg>`;
writeFileSync(part, text.replace(/<!-- still -->[\s\S]*?<!-- \/still -->/, `<!-- still -->${still}<!-- /still -->`).replace(/<!-- looks -->[\s\S]*?<!-- \/looks -->/, `<!-- looks -->\n${html}\n    <!-- /looks -->`));
