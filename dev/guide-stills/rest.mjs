// The pictures no other group makes: the problems of review.md, the filled loop of animation.md, the first start of requirements.md.

import { tooFast } from './base.mjs';

/** A piece of the overview shown larger over the video area, so its 2 px ticks can be seen; two thin lines lead back to the piece. */
async function loupe(s, piece, box, top) {
  const b64 = (await s.page.screenshot({ clip: { x: piece.x, y: piece.y, width: piece.w, height: piece.h } })).toString('base64');
  await s.ev(({ b64, p, b, top }) => {
    const d = document.createElement('div'); d.id = 'loupe'; d.style.cssText = 'position:fixed;inset:0;z-index:9;pointer-events:none';
    d.innerHTML = `<div style="position:absolute;left:0;right:0;top:0;height:${top}px;background:#07080B"></div><svg style="position:absolute;inset:0;width:100%;height:100%"><path d="M${b.x} ${b.y + b.h}L${p.x} ${top}M${b.x + b.w} ${b.y + b.h}L${p.x + p.w} ${top}" stroke="#ECEFF4" stroke-opacity=".4"/></svg>
      <img src="data:image/png;base64,${b64}" style="position:absolute;box-sizing:border-box;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;border:1px solid rgba(236,239,244,.4);image-rendering:pixelated">`;
    document.body.append(d); return d.querySelector('img').decode();
  }, { b64, p: piece, b: box, top });
}

export default {
  // review.md, "Problems": two moves of the build-up made too fast by hand; the red one with its right-click menu open
  problems: {
    size: [1000, 700], tab: 'review', at: 28000, view: [27300, 33300],
    async do(s) {
      await tooFast(s);
      await s.wait(2500);
      const o = await s.row('timeline.overview'), x = (t) => 104 + (t / 46000) * (o.w - 104), amber = x(26040), red = x(29250);
      await loupe(s, { x: amber - 20, y: o.y + o.h - 22, w: red - amber + 40, h: 22 }, { x: 260, y: o.y - 135, w: 5 * (red - amber + 40), h: 110 }, o.y);
      s.tick = (t) => ({ x: 260 + 5 * (x(t) - amber + 20) - 6, y: o.y - 135 + 96, w: 12, h: 13 });
      await s.rightClick({ x: red + 1, y: o.y + o.h - 8, w: 6, h: 6 });
    },
    crop: ['#loupe img', '.sb', '[data-row="lanes"], [data-lane="lanes"]'], pad: [6, 0, 0, 0],
    marks: [{ on: (s) => s.tick(29250), label: 'A red tick', side: 't', to: [1.3, 0.5] }, { on: (s) => s.tick(26040), label: 'An amber tick', side: 't', to: [1.15, 0.5] }, { on: '.sb .k-num:text-is("2")', label: 'The number of errors and warnings', side: 'b' }],
  },
  // animation.md, "Fill the loops": one pass of the steady strokes, marked with L twice, before and after Ctrl+L
  tile: {
    open: 'video', size: [760, 720], tab: 'refine', view: [12900, 16900], at: 13167,
    async do(s) {
      await s.ev(() => app.edit('Points', 'stroke', [...Array.from({ length: 4 }, (_, i) => ({ at: 1167 + i * 3000, pos: 85 })), ...[[13167, 85], [13667, 15], [14167, 85]].map(([at, pos]) => ({ at, pos })), ...Array.from({ length: 9 }, (_, i) => ({ at: 17167 + i * 3500, pos: 85 }))]));
      await s.key('l'); await s.seek(14167); await s.key('l'); await s.key('Shift+L');
      await s.ev(() => app.player.pause?.()); await s.seek(0);
    },
    crop: ['[data-row="timeline.scenes"], [data-lane="timeline.scenes"]', '[data-row="lanes"], [data-lane="lanes"]'], pad: 0,
    pair: { 'pass-one': null, 'pass-all': async (s) => { await s.seek(13667); await s.cmd('loops.tile'); await s.until(() => app.doc.loops[0]?.tiledTo > 0); await s.seek(0); } },
  },
  // requirements.md, "The first start"
  'first-start': { open: 'first', size: [1200, 760], crop: { x: 12, y: 92, w: 488, h: 436 }, pad: 0 },   // without the films beside it: they are pictures of their own
  'first-start-list': { open: 'first', size: [1200, 760], scale: 1.36, crop: { x: 12, y: 92, w: 1172, h: 556 }, pad: 0, do: (s) => s.click('[data-testid="first-start-choose"]') },
};
