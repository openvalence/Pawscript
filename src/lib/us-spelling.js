// us-spelling.js -- British -> American word map for names (identifiers, ids, keys, paths). The one source for
// dev/rename-us (the codemod) and for the load-time migrations of saved data (app/us-migrate.js).
// Holds British words on purpose: the codemod and the spelling guard skip this file. Never use for user-typed text.

const W = {
  labelled: 'labeled', labelling: 'labeling', labeller: 'labeler', labellers: 'labelers',
  cancelled: 'canceled', cancelling: 'canceling', cancellable: 'cancelable', canceller: 'canceler', cancellers: 'cancelers',
  centre: 'center', centres: 'centers', centred: 'centered', centring: 'centering', centreline: 'centerline', centrelines: 'centerlines',
  colour: 'color', colours: 'colors', coloured: 'colored', colouring: 'coloring', colourful: 'colorful', colourless: 'colorless',
  colourway: 'colorway', colourways: 'colorways', colourmap: 'colormap', colourmaps: 'colormaps',
  licence: 'license', licences: 'licenses', licenced: 'licensed',
  behaviour: 'behavior', behaviours: 'behaviors', behavioural: 'behavioral',
  neighbour: 'neighbor', neighbours: 'neighbors', neighbouring: 'neighboring', neighbourhood: 'neighborhood', neighbourhoods: 'neighborhoods',
  favour: 'favor', favours: 'favors', favoured: 'favored', favouring: 'favoring', favourite: 'favorite', favourites: 'favorites', favourable: 'favorable',
  honour: 'honor', honours: 'honors', honoured: 'honored', honouring: 'honoring',
  catalogue: 'catalog', catalogues: 'catalogs', catalogued: 'cataloged',
  metre: 'meter', metres: 'meters', millimetre: 'millimeter', millimetres: 'millimeters', centimetre: 'centimeter',
  centimetres: 'centimeters', micrometre: 'micrometer', micrometres: 'micrometers', kilometre: 'kilometer', kilometres: 'kilometers',
  travelled: 'traveled', travelling: 'traveling', traveller: 'traveler', travellers: 'travelers',
  levelled: 'leveled', levelling: 'leveling', leveller: 'leveler',
  modelled: 'modeled', modelling: 'modeling', modeller: 'modeler',
  signalled: 'signaled', signalling: 'signaling', channelled: 'channeled', channelling: 'channeling',
  totalled: 'totaled', totalling: 'totaling', tunnelled: 'tunneled', funnelled: 'funneled', fuelled: 'fueled',
  marshalled: 'marshaled', marshalling: 'marshaling', dialled: 'dialed', dialling: 'dialing', unravelled: 'unraveled',
  artefact: 'artifact', artefacts: 'artifacts',
  analyse: 'analyze', analysed: 'analyzed', analysing: 'analyzing', analyser: 'analyzer', analysers: 'analyzers',
  defence: 'defense', offence: 'offense', pretence: 'pretense',
  whilst: 'while', amongst: 'among', programme: 'program', programmes: 'programs', judgement: 'judgment', judgements: 'judgments',
  grey: 'gray', greys: 'grays', greyed: 'grayed', greying: 'graying', greyish: 'grayish', greyscale: 'grayscale',
  maths: 'math', fulfil: 'fulfill', fulfils: 'fulfills', skilful: 'skillful', instalment: 'installment', aluminium: 'aluminum',
};

// -ise / -isation verbs: stem + is(e|ed|...) -> iz(...). Words outside these stems (promise, noise, precise) never match.
const STEMS = 'normal|maxim|minim|stabil|summar|serial|organ|recogn|initial|optim|custom|synchron|general|standard|capital|random|' +
  'vector|raster|local|priorit|regular|sanit|synthes|special|character|equal|visual|util|categor|penal|parameter|memor|memo|human|' +
  'quant|ellips|item|linear|material|parenthes|polygon|styl|real|final|author|apolog|emphas|critic|minimal|central|digit|factor|' +
  'token|energ|harmon|legal|modern|neutral|global|canonical|binar|personal|anonym|symbol|theor|mobil|fertil|steril|patron|' +
  'jeopard|sympath|vapor|motor|hypothes|monet|social|rational|natural|formal|internal|external|trivial|individual|' +
  'conceptual|contextual|virtual|textual|spatial|temporal|lexical|decimal|colon|fossil|immun|magnet|rubber|subsid|terror';
const ISE = new RegExp(`^(${STEMS})is(e|ed|es|ing|ation|ations|er|ers|able)$`);
const PREFIX = /^(re|de|un|non|pre|auto|over|under|mis|sub)(?=[a-z]{4})/;

/** One lowercase word -> its American spelling, or null when it has none. */
export function usWord(w) {
  if (Object.hasOwn(W, w)) return W[w];
  if (ISE.test(w)) return w.replace(/is(?=(e|ed|es|ing|ation|ations|er|ers|able)$)/, 'iz');
  const p = PREFIX.exec(w);
  if (p) { const r = usWord(w.slice(p[0].length)); if (r) return p[0] + r; }
  return null;
}

const shape = (src, us) => (src.length > 1 && src === src.toUpperCase() ? us.toUpperCase()
  : src[0] === src[0].toUpperCase() ? us[0].toUpperCase() + us.slice(1) : us);

/** Any name (camelCase, snake_case, kebab-case, dotted id, path) with each British word part in American spelling and
 *  its case kept: 'labelling.nextUnlabelled' -> 'labeling.nextUnlabeled', 'CENTRE_MAX' -> 'CENTER_MAX'. */
export function usName(s) {
  return s.replace(/[A-Za-z]+/g, (run) => (/labelledby/i.test(run) ? run : run.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .map((part) => { const us = usWord(part.toLowerCase()); return us ? shape(part, us) : part; }).join('')));
}

/** A plain object with each key through usName (values untouched); anything else as it is. */
export const usKeys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [usName(k), v])) : o);

/** Does this text hold a word this module would respell? (the spelling guard; aria-labelledby is the DOM's own) */
export const isBritish = (s) => usName(s) !== s;
