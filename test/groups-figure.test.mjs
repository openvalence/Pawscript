// The Groups picker's drawn body (paw-h8c; figure.js, BodyFigure.svelte): every part with a place on a body is a drawn zone (the genitals
// in an inset, every secondary on its owner), body / other / tentacle chips; the character card decides the drawing (pose, legs, tail,
// wings, hooves) and what is offered (absent: ghosted with "card: none"; a group carrying a secondary: "has a secondary"); painted parts
// are marked; tips are one fragment of at most 60 characters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && url.endsWith('.svelte') && !url.includes('node_modules')) {
      const file = fileURLToPath(url);
      return { format: 'module', shortCircuit: true, source: compile(readFileSync(file, 'utf8'), { filename: file, generate: 'server' }).js.code };
    }
    return next(url, ctx);
  },
});
const { render } = await import('svelte/server');
const { PARTS, PAIRED, PICK_PARTS, INNER, partsFor } = await import('../src/features/tracking/groups.js');
const F = await import('../src/features/tracking/figure.js');
const K = await import('../src/features/tracking/cards.js');
const C = await import('../src/lib/content.js');
const { default: BodyFigure } = await import('../src/features/tracking/BodyFigure.svelte');
const { VIEW, TARGETS, EXTRA, GENITALS, keyOf, figureOf, figureZones, offersFor, paintedOf, offReason, zoneTip } = F;

const FIGS = { unknown: figureOf('c1', {}), feral: figureOf('c1', { body: 'feral' }), digi: figureOf('c1', { stance: 'digitigrade' }),
  feralDigi: figureOf('c1', { body: 'feral', stance: 'digitigrade', family: 'equine' }), dragon: figureOf('c2', { family: 'dragon' }), human: figureOf('c1', { family: 'human' }),
  slitShaft: figureOf('c2', { housing: 'slit', shaft: 'tapered', anatomy: { penis: 'present' } }) };
for (const [n, fig] of Object.entries({ ...FIGS })) FIGS[n + 'Rear'] = { ...fig, view: 'rear' };
const zonesOf = (fig) => { const z = figureZones(fig); return [...z.body, ...z.inset.map((q) => ({ ...q, hit: [z.insetX + q.hit[0] * z.insetScale, q.hit[1] * z.insetScale, q.hit[2] * z.insetScale, q.hit[3] * z.insetScale] }))]; };
const key = (z) => keyOf(z.part, z.side);
const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];
const apart = (a, b) => a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1];

test('every part with a place on a body is drawn, on every figure; body / other / tentacle are the only chips', () => {
  const placed = PICK_PARTS.filter((p) => !EXTRA.includes(p)), want = placed.flatMap((p) => (PAIRED.includes(p) ? [p + 'l', p + 'r'] : [p]));
  for (const [n, fig] of Object.entries(FIGS)) {
    const got = new Set(zonesOf(fig).map(key)), tailless = fig.tail ? [] : ['tail'];
    assert.deepEqual(want.filter((k) => !got.has(k)), tailless, `${n}: every placed part drawn`);
    assert.deepEqual([...got].filter((k) => !want.includes(k)), [], `${n}: nothing groups.js lacks`);
  }
  assert.deepEqual([...EXTRA, ...GENITALS].filter((p) => !PARTS.includes(p)), []);
  const { body } = render(BodyFigure, { props: { who: 'c2' } });
  const els = [...body.matchAll(/<(g|button)\b[^>]*data-drop-part="([a-z]+)"[^>]*?>/g)].map(([, el, part]) => ({ el, part }));
  assert.deepEqual(els.filter((t) => t.el === 'button').map((t) => t.part), ['body', 'other'], 'a character: body and other are chips');
  for (const p of GENITALS) assert.equal(els.find((t) => t.part === p).el, 'g', `${p}: drawn in the inset`);
  for (const [owner, s] of Object.entries(INNER)) assert.equal(els.filter((t) => t.part === s).length, PAIRED.includes(owner) ? 2 : 1, `${s}: drawn on each ${owner}`);
  const toy = render(BodyFigure, { props: { who: 'y1' } }).body, tent = render(BodyFigure, { props: { who: 'e1' } }).body, parts = (b) => [...new Set([...b.matchAll(/data-drop-part="([a-z]+)"/g)].map((m) => m[1]))].sort();
  assert.deepEqual(parts(toy), ['balls', 'knot', 'penis', 'sheath'], 'a toy: its shaft, balls, sheath and knot only'); assert.deepEqual(parts(tent), ['tentacle'], 'a tentacle: itself, a chip');
  assert.match(body, /their L/); assert.match(body, /their R/);
});

test('zones: owners tile without overlapping, each secondary inside its owner, all inside the view; the busy parts are the largest', () => {
  for (const [n, fig] of Object.entries({ ...FIGS, toy: figureOf('y1') })) {
    const zs = zonesOf(fig), owners = zs.filter((z) => !z.sec);
    for (const z of zs) assert.ok(z.hit[0] >= 0 && z.hit[1] >= 0 && z.hit[0] + z.hit[2] <= VIEW[0] && z.hit[1] + z.hit[3] <= VIEW[1], `${n} ${z.id} inside the view`);
    for (const a of owners) for (const b of owners) if (a !== b && !(a.exact && b.exact)) assert.ok(apart(a.hit, b.hit), `${n}: ${a.id} / ${b.id} do not overlap`);
    for (const s of zs.filter((z) => z.sec)) {
      const own = owners.filter((o) => o.part === F.INNER_OF[s.part] && inside(s.hit, o.hit));
      assert.equal(own.length, 1, `${n}: ${s.id} inside one ${F.INNER_OF[s.part]}`);
      assert.ok(zs.indexOf(s) > zs.indexOf(own[0]), `${n}: ${s.id} drawn after its owner (on top, so it takes the click)`);
    }
    if (fig.kind === 'toy') continue;
    const area = (p) => Math.max(...zs.filter((z) => z.part === p).map((z) => z.hit[2] * z.hit[3]));
    for (const p of ['torso', 'head', 'thigh', 'penis', 'balls']) assert.ok(area(p) >= 28 * 30, `${n} ${p}: a large target (${area(p)})`);
    for (const p of ['hand', 'foot', 'shoulder', 'forearm', 'calf', 'breast']) for (const z of zs.filter((q) => q.part === p)) assert.ok(Math.min(z.hit[2], z.hit[3]) >= (z.exact ? 17 : 26), `${n} ${z.id} ${z.hit}`);
    for (const p of ['penis', 'balls']) assert.ok(area(p) > Math.max(...['slit', 'clit', 'taint', 'anus', 'sheath', 'knot'].map(area)), `${n}: ${p} larger than the small genitals`);
  }
});

test("sides: their L on the viewer's right in front, on the viewer's left from behind; both sides alike (mirrored), tagged like the picture (LT, RH)", () => {
  for (const [n, fig] of Object.entries(FIGS)) {
    const Z = figureZones(fig), zs = Z.body, rear = fig.view === 'rear';
    for (const p of PAIRED.filter((q) => PICK_PARTS.includes(q))) {
      const l = zs.find((z) => z.part === p && z.side === 'l'), r = zs.find((z) => z.part === p && z.side === 'r'), cx = (z) => z.hit[0] + z.hit[2] / 2;
      assert.ok(rear ? cx(l) < 118 && cx(r) > 118 : cx(l) > 118 && cx(r) < 118, `${n} ${p}: their L on the viewer's ${rear ? 'left' : 'right'}`);
      if (l.t) assert.ok(rear ? l.t[0] < 118 : l.t[0] > 118, `${n} ${p}: its tag on its own side`);
      if (l.exact) assert.ok(Math.abs(cx(l) - (236 - cx(r))) <= 1.5, `${n} ${p}: mirrored`);
      else assert.equal(cx(l), 236 - cx(r), `${n} ${p}: mirrored`);
      const arcs = (d) => [...d.matchAll(/a(-?[\d.]+) (-?[\d.]+)/g)].map((m) => m[1] + ' ' + m[2]).join('|');
      assert.equal(arcs(l.d[0]), arcs(r.d[0]), `${n} ${p}: the same arcs on both sides`);
    }
    const capL = Z.captions.find((c) => c.side === 'l');
    assert.ok(rear ? capL.x < 118 : capL.x > 118, `${n}: the "their L" caption on the L side`);
    assert.equal(capL.text, 'their L');
  }
  const rearHtml = render(BodyFigure, { props: { who: 'c1', fig: figureOf('c1', {}, 'rear') } }).body;
  const lx = +/data-drop-part="thigh" data-drop-side="l"[^>]*>(?:<!--[^>]*-->)*<rect[^>]*x="([\d.]+)"/.exec(rearHtml)[1];
  assert.ok(lx < 118, "rendered from behind: the L thigh on the viewer's left");
  const { body } = render(BodyFigure, { props: { who: 'c1' } });
  const tags = [...body.matchAll(/data-drop-part="([a-z]+)" data-drop-side="([lr])"[^>]*>(?:(?!<\/g>)[\s\S])*?<text class="tag[^"]*"[^>]*>([^<]+)<\/text>/g)];
  assert.ok(tags.length >= 14 && tags.every((m) => m[3].startsWith(m[2].toUpperCase())), 'every side tag starts with the stored side');
  assert.ok(tags.some((m) => m[1] === 'thigh' && m[2] === 'l' && m[3] === 'LT'), 'the left thigh reads LT, as on the picture');
});

test('the card switches the figure: pose, stance, tail, wings, hooves; an unknown card is the generic anthro', () => {
  assert.deepEqual(FIGS.unknown, { kind: 'body', view: 'front', pose: 'anthro', stance: null, tail: true, wings: false, hooves: false, shaft: 'generic', knot: true, slitShaft: false });
  assert.equal(FIGS.feral.pose, 'feral'); assert.equal(FIGS.digi.stance, 'digitigrade');
  assert.equal(figureOf('c1', { family: 'canine' }).stance, 'digitigrade', "the family's usual stance when none is set");
  assert.equal(figureOf('c1', { family: 'canine', stance: 'plantigrade' }).stance, 'plantigrade', 'the card wins');
  assert.equal(figureOf('c1', { detected: { body: { value: 'feral', score: 0.7 } } }).pose, 'feral', "a describer's guess draws too");
  assert.equal(FIGS.human.tail, false); assert.ok(FIGS.dragon.wings && figureOf('c1', { family: 'avian' }).wings && !FIGS.unknown.wings);
  assert.ok(FIGS.feralDigi.hooves && !FIGS.dragon.hooves);
  assert.deepEqual(figureOf('y1', {}), { kind: 'toy', shaft: 'generic', knot: true, slitShaft: false }); assert.deepEqual(figureOf('e1', {}), { kind: 'tentacle' });
  const zone = (fig, id) => figureZones(fig).body.find((z) => z.id === id);
  assert.ok(zone(FIGS.digiRear, 'calf@r').hit[3] > zone(FIGS.unknownRear, 'calf@r').hit[3], 'digitigrade: the calf is the long section down to the paw');
  assert.ok(zone(FIGS.digiRear, 'foot@r').hit[3] < zone(FIGS.unknownRear, 'foot@r').hit[3], 'digitigrade: the foot is only the part on the ground');
  assert.notDeepEqual(zone(FIGS.feralRear, 'thigh@r').hit, zone(FIGS.unknownRear, 'thigh@r').hit, 'feral: another pose from behind');
  for (const n of ['feral', 'digi', 'feralDigi']) assert.deepEqual(figureZones(FIGS[n]).body, figureZones(FIGS.unknown).body, `${n}: the front is one figure for every card`);
  assert.equal(figureZones(FIGS.dragon).wings.length, 2); assert.equal(figureZones(FIGS.unknown).wings.length, 0);
  assert.ok(!figureZones(FIGS.human).body.some((z) => z.part === 'tail'));
  assert.notEqual(zone(FIGS.feralDigiRear, 'foot@r').d[0], zone(figureOf('c1', { body: 'feral', stance: 'digitigrade' }, 'rear'), 'foot@r').d[0], 'hooves');
});

test('front: every pickable body part has a zone, its shape the click target; the owner zones tile (each inner edge in exactly two zones, the outline one closed loop)', () => {
  const placed = PICK_PARTS.filter((p) => !EXTRA.includes(p) && !GENITALS.includes(p) && !GENITALS.includes(F.INNER_OF[p]));
  const want = placed.flatMap((p) => (PAIRED.includes(p) ? [p + 'l', p + 'r'] : [p])), body = figureZones(FIGS.unknown).body;
  assert.deepEqual(want.filter((k) => !body.some((z) => key(z) === k)), [], 'every pickable front part has a zone');
  assert.ok(body.filter((z) => !z.sec).every((z) => z.exact), 'every owner: its shape takes the click');
  const segs = (d) => { const o = []; let cur; for (const [, c, b] of d.matchAll(/([MCZ])([^MCZ]*)/g)) { const v = b.trim().split(/\s+/).map(Number); if (c === 'M') cur = v; else if (c === 'C') { o.push([cur, v.slice(0, 2), v.slice(2, 4), v.slice(4, 6)]); cur = v.slice(4, 6); } } return o; };
  const sk = (s) => s.map((p) => p.join(' ')).join(',');
  for (const [n, fig, furry] of [['tail', FIGS.unknown, true], ['tailless', FIGS.human, true], ['content.furry off', FIGS.unknown, false]]) {
    C.bindSettings(furry ? null : { get: (k) => (k === C.FURRY ? false : undefined) });
    try {
      const all = figureZones(fig).body.filter((z) => !z.sec).flatMap((z) => z.d.flatMap(segs)), seen = new Map();
      for (const s of all) seen.set(sk(s), (seen.get(sk(s)) || 0) + 1);
      assert.ok([...seen.values()].every((c) => c === 1), `${n}: no edge drawn twice the same way (no overlap)`);
      const outer = all.filter((s) => !seen.has(sk([...s].reverse())));
      const next = new Map(outer.map((s) => [s[0].join(' '), s]));
      assert.equal(next.size, outer.length, `${n}: the outline never branches`);
      let p = outer[0][3].join(' '), steps = 1;
      while (p !== outer[0][0].join(' ') && next.has(p)) { p = next.get(p)[3].join(' '); steps++; }
      assert.equal(steps, outer.length, `${n}: the outline is one closed loop (no gap between zones)`);
    } finally { C.bindSettings(null); }
  }
});

test('the shaft per the card: each type its own drawing; the knot is the bulb at its base, part of its outline; the slit housing holds the shaft', () => {
  const shaft = (card, who = 'c2') => { const z = figureZones(figureOf(who, card)); return { pen: z.inset.find((q) => q.part === 'penis'), knot: z.inset.find((q) => q.part === 'knot'), z }; };
  const types = ['humanoid', 'canine', 'tapered', 'equine'], paths = types.map((t) => shaft(K.withShaft({}, t)).pen.d[0]);
  assert.equal(new Set([...paths, shaft({}).pen.d[0]]).size, 5, 'four shaft types and the generic one: five drawings');
  for (const t of types) assert.equal(figureOf('c2', K.withShaft({}, t)).shaft, t);
  for (const t of ['pegging', 'other', 'none']) assert.equal(figureOf('c2', K.withShaft({}, t)).shaft, 'generic');
  const widthAt = (d, y) => { const xs = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]).filter(([, py]) => Math.abs(py - y) <= 1).map(([x]) => x); return xs.length ? Math.max(...xs) - Math.min(...xs) : 0; };
  const can = shaft(K.withShaft({}, 'canine'));
  assert.ok(figureOf('c2', K.withShaft({}, 'canine')).knot && widthAt(can.pen.d[0], 83) >= 1.6 * widthAt(can.pen.d[0], 64), "canine: the shaft's own outline swells into the knot, wider than the shaft");
  assert.ok(widthAt(can.knot.d[0], 83) >= 1.6 * 20, 'the knot zone is that bulb');
  const [, py, , ph] = can.pen.hit, [, ky, kw, kh] = can.knot.hit;
  assert.ok(ky > py + ph / 2 && ky + kh <= py + ph, 'the knot sits at the base (the lower part of the shaft)');
  assert.ok(kw >= 40 && kh >= 30, `the knot is large enough to click on its own (${kw} x ${kh})`);
  const sheath = can.z.inset.find((q) => q.part === 'sheath'), balls = can.z.inset.find((q) => q.part === 'balls');
  assert.ok(ky + kh <= sheath.hit[1] && sheath.hit[1] + sheath.hit[3] <= balls.hit[1], 'knot, then the sheath, then the balls below');
  assert.equal(balls.d.length, 2, 'the balls are a pair');
  const hum = shaft(K.withShaft({}, 'humanoid'));
  assert.ok(!figureOf('c2', K.withShaft({}, 'humanoid')).knot && widthAt(hum.pen.d[0], 83) === 0, 'humanoid: a straight base, no bulb');
  assert.ok(hum.knot, 'the knot zone is still there (ghosted by the card)');
  const slit = shaft({ housing: 'slit', shaft: 'tapered' }).z.inset, std = shaft({}).z.inset, at = (zs, p) => zs.find((q) => q.part === p).hit;
  assert.deepEqual(at(slit, 'slit'), at(std, 'sheath'), "slit housing: the shaft comes out of the slit, in the sheath's place");
  assert.notDeepEqual(at(shaft({ housing: 'slit', anatomy: { penis: 'absent' } }).z.inset, 'slit'), at(std, 'sheath'), 'no penis: the slit in its own place');
  const toy = figureZones(figureOf('y1', K.withShaft({}, 'canine')));
  assert.equal(toy.inset.find((q) => q.part === 'penis').d[0], can.pen.d[0], "a Toy's card draws its shaft too");
});

test('front / rear: the same zones; from behind the inset runs anus first and the shaft hangs, the front-facing parts are seen through', () => {
  for (const base of [FIGS.unknown, FIGS.feral, FIGS.slitShaft]) {
    const f = figureZones(base), r = figureZones({ ...base, view: 'rear' }), ids = (z) => [...z.body, ...z.inset].map((q) => q.id).sort();
    assert.deepEqual(ids(r), ids(f), 'the same parts, the same ids');
    const y = (z, p) => z.inset.find((q) => q.part === p).hit[1];
    assert.ok(y(f, 'penis') < y(f, 'anus') && y(r, 'anus') < y(r, 'taint') && y(r, 'taint') < y(r, 'balls') && y(r, 'balls') < y(r, 'penis'), 'rear: anus, taint, balls, the shaft');
    assert.ok(r.body.filter((q) => q.far).map((q) => q.part).every((p) => ['breast', 'nipple', 'stomachbulge', 'neckbulge', 'tongue'].includes(p)) && r.body.some((q) => q.far), 'rear: the front parts drawn as seen through');
    assert.ok(!f.body.some((q) => q.far));
    assert.ok(r.body.find((q) => q.part === 'torso').d.length > f.body.find((q) => q.part === 'torso').d.length, 'rear: the cheeks are drawn on the torso');
  }
  assert.equal(figureOf('c1', {}, 'sideways').view, 'front');
  const { body } = render(BodyFigure, { props: { who: 'c1', onview: () => {} } });
  assert.match(body, />front</); assert.match(body, />rear</);
});

// table: card, entity, painted -> the reason per key
const offs = (rows) => Object.fromEntries(rows.filter((o) => o.off).map((o) => [o.key, o.off]));
const T = [
  { n: 'unknown card: everything offered', who: 'c1', cards: {}, off: {} },
  { n: 'penis absent: penis and its knot', who: 'c1', cards: { c1: { anatomy: { penis: 'absent' } } }, off: { penis: 'card: none', knot: 'card: none' } },
  { n: 'female preset: penis, balls, knot', who: 'c1', cards: { c1: K.preset({}, 'female') }, off: { penis: 'card: none', balls: 'card: none', knot: 'card: none' } },
  { n: 'breast absent: both breasts and the nipple', who: 'c1', cards: { c1: { anatomy: { breast: 'absent' } } }, off: { breastl: 'card: none', breastr: 'card: none', nipple: 'card: none' } },
  { n: 'canine shaft: the knot is expected', who: 'c2', cards: { c2: K.withShaft({}, 'canine') }, off: {} },
  { n: 'humanoid shaft: no knot', who: 'c2', cards: { c2: K.withShaft({}, 'humanoid') }, off: { knot: 'card: none' } },
  { n: 'humanoid shaft, a knot painted: offered', who: 'c2', cards: { c2: K.withShaft({}, 'humanoid') }, painted: ['c2_knot'], off: {} },
  { n: 'no shaft: penis and knot', who: 'c2', cards: { c2: K.withShaft({}, 'none') }, off: { penis: 'card: none', knot: 'card: none' } },
  { n: 'slit housing: no balls, no sheath', who: 'c1', cards: { c1: K.withHousing({}, 'slit') }, off: { balls: 'card: none', sheath: 'card: none' } },
  { n: 'sheath housing: no slit', who: 'c1', cards: { c1: K.withHousing({}, 'sheath') }, off: { slit: 'card: none' } },
  { n: 'sheath housing, a slit the owner applied: offered', who: 'c1', cards: { c1: K.withHousing({ anatomy: { slit: 'present' } }, 'sheath') }, off: {} },
  { n: 'no housing: no sheath, no slit', who: 'c1', cards: { c1: K.withHousing({}, 'none') }, off: { sheath: 'card: none', slit: 'card: none' } },
  { n: 'a toy: its own card', who: 'y1', cards: { y1: { anatomy: { sheath: 'absent' } } }, off: { sheath: 'card: none' } },
];
test('offers: the card ghosts what it marks absent, through the housing and shaft tables (table)', () => {
  for (const t of T) {
    const rows = offersFor({ who: t.who, cardOf: (w) => t.cards[w], painted: new Set(t.painted || []) });
    assert.deepEqual(offs(rows), t.off, t.n);
    assert.deepEqual(rows.map((o) => o.key), TARGETS.filter((o) => partsFor(t.who).includes(o.part)).map((o) => keyOf(o.part, o.side)), `${t.n}: every part of its kind listed`);
  }
});

test('offers: pegging names the linked Toy for the shaft; a group carrying a secondary is only an owner part; painted parts are marked', () => {
  const r = K.linkToy({ c1: K.preset({}, 'female') }, ['c1', 'c2'], 'c1'), cardOf = (w) => r.cards[w];
  const peg = offersFor({ who: 'c1', cardOf });
  assert.deepEqual(peg.filter((o) => o.who === 'y1').map((o) => o.part), ['penis', 'knot'], "pegging: the shaft is the Toy's");
  assert.equal(peg.find((o) => o.part === 'penis').off, '', "the Toy's penis is offered though the character's own is absent");
  assert.equal(peg.find((o) => o.part === 'penis').name, 'y1_penis');
  const g = { name: 'unassigned_1', secondary: { w: 2, h: 2, rle: [0, 4] } };
  const sec = offersFor({ who: 'c1', group: g });
  assert.deepEqual([...new Set(sec.filter((o) => !o.off).map((o) => o.part))].sort(), Object.keys(INNER).sort(), 'only the seven owners');
  assert.ok(sec.filter((o) => o.off).every((o) => o.off === 'has a secondary'));
  assert.equal(offReason('thigh', { group: g }), 'has a secondary'); assert.equal(offReason('thigh', { group: { name: 'unassigned_2' } }), '');
  assert.equal(offReason('knot', { card: { anatomy: { penis: 'absent' } }, group: g }), 'card: none', 'the card reason first');
  const groups = [{ name: 'c1_thigh_l' }, { name: 'c1_penis', knot: { w: 2, h: 2, rle: [0, 4] } }, { name: 'c2_head' }, { name: 'unassigned_3' }];
  const painted = paintedOf(groups, groups[2]);
  assert.deepEqual([...painted].sort(), ['c1_knot', 'c1_penis', 'c1_thigh_l'], 'names, a carried secondary too; the group being named left out');
  assert.deepEqual(offersFor({ who: 'c1', painted }).filter((o) => o.has).map((o) => o.key).sort(), ['knot', 'penis', 'thighl']);
  const { body } = render(BodyFigure, { props: { who: 'c1', offers: offersFor({ who: 'c1', painted, cardOf: () => ({ anatomy: { breast: 'absent' } }) }) } });
  const cls = (part, side = '') => [...body.matchAll(/<g\b[^>]*class="([^"]*)"[^>]*data-drop-part="([a-z]+)"(?: data-drop-side="([lr])")?/g)].filter((m) => m[2] === part && (m[3] || '') === side).map((m) => m[1])[0];
  assert.ok(/\bhas\b/.test(cls('thigh', 'l')) && !/\bhas\b/.test(cls('thigh', 'r')), 'the painted side is marked, the other free');
  assert.ok(/\boff\b/.test(cls('breast', 'l')) && /aria-disabled="true"/.test(body), 'an absent part is ghosted and disabled');
});

test('tips: one fragment, at most 60 characters, for every zone of every entity and state; accessible names', () => {
  const states = [{}, { anatomy: { penis: 'absent', breast: 'absent' } }, K.withShaft({}, 'humanoid')];
  const g = { name: 'unassigned_1', secondary: { w: 2, h: 2, rle: [0, 4] } };
  const all = ['c1', 'c2', 'b2', 'y1', 'e1'].flatMap((who) => states.flatMap((card) => {
    const painted = paintedOf(PICK_PARTS.map((p) => ({ name: `${who}_${p}${PAIRED.includes(p) ? '_r' : ''}` })));
    return [...offersFor({ who, cardOf: () => card, group: g }), ...offersFor({ who, cardOf: () => card, painted })].map((o) => zoneTip(o, who));
  }));
  const r = K.linkToy({ c1: {} }, ['c1'], 'c1');
  all.push(...offersFor({ who: 'c1', cardOf: (w) => r.cards[w] }).map((o) => zoneTip(o, 'c1')));
  for (const t of all) { assert.ok(t.length <= 60, `${t.length}: ${t}`); assert.doesNotMatch(t, /\.$|—/, t); }
  assert.equal(zoneTip(offersFor({ who: 'c1' }).find((o) => o.key === 'calfl'), 'c1'), 'LC: their left calf, knee down to the foot');
  assert.equal(zoneTip(offersFor({ who: 'c1', cardOf: () => ({ anatomy: { penis: 'absent' } }) }).find((o) => o.key === 'penis'), 'c1'), 'penis: card: none');
  const { body } = render(BodyFigure, { props: { who: 'c1' } });
  assert.match(body, /aria-label="Bottom L thigh"/); assert.match(body, /aria-label="Bottom knot"/);
});

test('paw-fqqu: a typed part with no who given goes to the one who can have it; both can: the who stays (the row shows it)', () => {
  const D = ['c1', 'c2'], pick = (f, cards = {}, who = 'c1', roster = D) => F.whoForPart(f, { who, roster, cardOf: (w) => cards[w] || {} });
  assert.equal(pick('penis'), 'c1', 'the default Duo, cards unknown: both can, the who stays');
  assert.equal(pick('penis', {}, 'c2'), 'c2');
  assert.equal(pick('penis', { c1: K.preset({}, 'female') }), 'c2', "the Bottom's card says none: the Top's");
  assert.equal(pick('slit', { c2: K.preset({}, 'male') }, 'c2'), 'c1', "the Top's card says none: the Bottom's");
  assert.equal(pick('pe', { c2: { anatomy: { penis: 'present' } } }), 'c2', 'both can, only the Top has it on the card');
  assert.equal(pick('penis', { c1: { anatomy: { penis: 'present' } }, c2: { anatomy: { penis: 'present' } } }, 'c2'), 'c2', 'both have it: the who stays');
  assert.equal(pick('tail', {}, 'y1', ['c1', 'c2', 'y1']), 'c1', 'a toy has no tail');
  assert.equal(pick('', { c1: K.preset({}, 'female') }), 'c1'); assert.equal(pick('zzz'), 'c1');
  assert.equal(F.offerLabel({ part: 'hand', side: 'l' }), 'L hand'); assert.equal(F.offerLabel({ part: 'stomachbulge' }), 'stomach bulge zone');
});
