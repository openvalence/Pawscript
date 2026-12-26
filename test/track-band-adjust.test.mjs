// The shot's band (paw-to4b; paw-igadz: drawn in the Inspector's run piece) holds the shot's Adjust
// strip (its only place since 145370e). The strip edits the run whose RANGE plays at the shot (tracking deriveRun, paw-1ysd), so
// the editor and its Adjust must be there whenever there is such a run, not only when a run is selected or linked: with ranges,
// nothing selected and no link (a reopened project, a run strip pick) Adjust was unreachable (dev/runsel-check.mjs found it).
// Source guard: the components do not render under node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../src/features/tracking/' + f, import.meta.url), 'utf8');
const lane = read('TrackingLane.svelte'), strip = read('DeriveStrip.svelte'), editor = readFileSync(new URL('../src/features/timeline/InspectorPanel.svelte', import.meta.url), 'utf8');

test('Adjust is there for the run the Adjust strip edits (the range playing at the shot), not only the picked run', () => {
  assert.match(strip, /const run = \$derived\(i >= 0 \? tr\.deriveRun\(i\) : null\)/, 'the strip edits deriveRun');
  assert.match(lane, /const bandRun = \$derived\(pickRun \|\| tr\.deriveRun\(tr\.editScene\)\)/);
  assert.match(lane, /\|\| tr\.shotRun\(tr\.editScene\) \|\|/, 'the pickers fall back to the run playing at the shot (paw-m477k: shotRun, its ranges)');
  assert.match(lane, /const editorOn = \$derived\.by\(\(\) => \{ const r = bandRun,/, 'the editor draws the controls for bandRun');
  const band = lane.slice(lane.indexOf('{#snippet editorBand()}'), lane.indexOf('{/snippet}', lane.indexOf('{#snippet editorBand()}')));
  assert.match(band, /data-testid="inspector-more"/, "Adjust is in the editor's band");
  assert.match(band, /\{#if tr\.bandOpen\}\s*<div class="bandmore"/, 'and the unfolded body shows when it is open');
  assert.match(editor, /\{@render bar\.band\(\)\}/, 'the Inspector draws the band');
});

// dev/runsel-check.mjs: a Runs row click set rangeSel to the run's range in that shot (c78dea02), and deriveRun follows rangeSel, so
// Adjust jumped to the clicked run. The rule (tracking deriveRun, README): selecting a run in Runs only selects.
test('a Runs row click only selects: it does not pick a range, so Adjust stays on the range under the playhead', () => {
  const panel = read('TrackerPanel.svelte');
  const at = panel.indexOf('function pick(');
  assert.ok(at >= 0, 'the row click handler');
  const body = panel.slice(at, panel.indexOf('\n  }', at));
  assert.match(body, /tr\.select\(g\.id\)/);
  assert.doesNotMatch(body, /rangeSel/, 'the row click leaves rangeSel alone');
});

// tracker-panel-check: the fusion pad and Adjust moved out of the lane's and panel's ctlLog roots (c15e29a3), so their presses stopped
// logging ui:ctl panel.fusion / panel.adjust. paw-igadz: they are the Inspector's now, a ctlLog root.
test('the Inspector is a ctlLog root, so the run piece\'s fusion pad and Adjust log ui:ctl', () => {
  assert.match(editor, /<div class="insp" data-kind=\{[^}]+\} \{@attach ctlLog\(app, 'panel'\)\}>/);
  assert.match(editor, /import \{ ctlLog \} from '\.\.\/\.\.\/app\/ctl-log\.js'/);
});

// bug hunt (pick-seat): the depth chips edit pickRun (setDepth, fuseControls with pickRun.id), but their lit state and tooltip
// read tr.fuseInfo (deriveRun: the range under the playhead). Two ranges in one shot and a Runs pick on the other: 'pick' lit
// and "seated automatically" said of a run the chips do not edit. They read pickRun's own record now.
test('the depth chips light and describe the run they edit (pickRun), not the range under the playhead', () => {
  assert.match(lane, /const depthInfo = \$derived\(depthOn \? pickRun\.channels\.fused\?\.info\?\.\[pickRunScene\]\?\.depth \?\? null : null\)/);
  assert.match(lane, /const setDepth = [^\n]*run: pickRun\.id/, 'and the chips edit pickRun');
});
