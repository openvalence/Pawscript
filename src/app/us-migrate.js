// us-migrate.js -- saved data from older builds: setting keys and the ids kept in them (the British names, a renamed command), renamed once
// on load with lib/us-spelling.js usName (the next save writes the new names). Never applied to user text: folders, file
// names, labels the user typed (a quick action keeps its label unless it is one of the built-in defaults).
import { usName, usKeys as renameKeys } from '../lib/us-spelling.js';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
/** Commands with a new id since 0.2.1 (the same action): a key the user gave the old one stays on it. */
const COMMANDS = { 'fx.spurtAtPlayhead': 'timeline.add.spurt', 'timeline.mod.add.push': 'timeline.mod.add.insertion', 'timeline.mod.add.pull': 'timeline.mod.add.pullout' };
const cmd = (s) => COMMANDS[usName(s)] ?? usName(s);
const keysOf = (o) => (isObj(o) ? Object.fromEntries(Object.entries(renameKeys(o)).map(([k, v]) => [COMMANDS[k] && !(COMMANDS[k] in o) ? COMMANDS[k] : k, v])) : o);
const ids = (a) => (Array.isArray(a) ? a.map((s) => (typeof s === 'string' ? cmd(s) : s)) : a);
const quick = (q) => {
  if (!isObj(q)) return q;
  const id = typeof q.id === 'string' ? usName(q.id) : q.id, op = typeof q.opId === 'string' ? usName(q.opId) : q.opId;
  return { ...q, id, opId: op, ...(id !== q.id && typeof q.label === 'string' ? { label: usName(q.label) } : {}) };
};
const opOf = (l) => (isObj(l) && typeof l.opId === 'string' && usName(l.opId) !== l.opId ? { ...l, opId: usName(l.opId), ...(typeof l.label === 'string' ? { label: usName(l.label) } : {}) } : l);

// Settings that hold ids (command, op, node type, field names): how each one is renamed.
const IDS = {
  'keys.overrides': keysOf,
  'inspector.params': renameKeys,
  'palette.recent': ids,
  'graph.palette.recent': ids,
  'inspector.favorites': ids,
  'inspector.quick': (a) => (Array.isArray(a) ? a.map(quick) : a),
  'inspector.last': opOf,
  'machine.toys': (a) => (Array.isArray(a) ? a.map(renameKeys) : a),
  'review.heatmapScale': (v) => (typeof v === 'string' ? usName(v) : v),   // a choice id ('gray')
};

/** A settings object as any build saved it -> the same with American setting keys and ids. */
export function migrateSettings(v) {
  const out = {};
  for (const [k, x] of Object.entries(isObj(v) ? v : {})) { const n = usName(k); out[n] = IDS[n] ? IDS[n](x) : x; }
  // paw-m0x7: 'autosave.seconds' (only 0 / not 0 was read) is the 'autosave' switch: 0 off, anything else on
  if ('autosave.seconds' in out) { out.autosave ??= out['autosave.seconds'] !== 0; delete out['autosave.seconds']; }
  // the lane's speed color top and the heatmap's are one setting
  if ('lanes.speedMax' in out) { out['review.heatmapMax'] ??= out['lanes.speedMax']; delete out['lanes.speedMax']; }
  // the switch 'Straight lines' is a choice now: off drew the motion of the device profile
  if ('view.showLinear' in out) { out['view.lines'] ??= out['view.showLinear'] === false ? 'device' : 'straight'; delete out['view.showLinear']; }
  return out;
}
