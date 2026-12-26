// point-range.js -- paw-suvv9: the span a point edit takes with no point selected. A click on a shot, an effect or an action sets the
// I-O range for Track (timeline/selection.js clickRange); no point edit (Cut, the transforms, Fix, the Inspector's batch rows and
// Quick keys, a snippet fit, Adopt in range) ever acts on that one. Reached through app.timelineSel, so no feature imports the timeline.

/** A selected loop or Range piece, else the I-O range when he set it himself, else null (timeline/selection.js pointSpan). */
export const pointRange = (app) => (app.timelineSel?.points ? app.timelineSel.points() : app.doc.range);
/** Why a point edit is off while only a click set the range: a tooltip (60 chars at most), else ''. */
export const clickRangeWhy = (app) => (app.doc.range?.t1 > app.doc.range?.t0 && !pointRange(app) ? `The range is from a click: select points or press ${['range.in', 'range.out'].map((id) => app.commands?.keysFor?.(id)?.[0]).filter(Boolean).join(' / ')}` : '');
