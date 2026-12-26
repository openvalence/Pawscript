// steps.js -- the guided tour as a list: what each step says, what it points at and when it is done, read from plain facts about the
// app (tour.svelte.js factsOf), so the order, the words and the going on are tested without a window (test/tour.test.mjs). Pure.
//
// Facts s: shots (count), flow / fused (such a run is there), depth (where Fusion takes it from), canDepth, depthOpen (its popover), chip (the word on its button), painted / named (parts painted, parts with a name), tool (the Groups
// tool is open), picking (its part picker is, over the picture), mods (modifiers), published (version), gpu (false: no card runs Fusion track; null: not known yet), playing,
// error (the job of this step failed: why, in one sentence),
// reading (an overlay such as the help is open), backward (shots whose line runs against the picture); and since the step began: here (ms played), first (backward at its start),
// turned (one was backward at some look), helped (F1 was pressed), had (parts painted before it).
//
// tab: the tab the step's key works in (its target shows in others too).
// Words: **bold** is a control as the app writes it, {command id} its keys, `typed` what is typed.

const has = (list) => list?.length > 0;
const PLAYED = 3500;   // ms: enough of the clip to see three strokes

const TOOL = '[data-btn="groups"], [data-btn="track-menu"]';   // a narrow toolbar keeps the brush in the tracker's menu

/** What the clip shows, in words: a the part that moves in (Top), b the one it moves against (Bottom), stands: what they stand for; depth: the
 *  chip that reads its depth best (measured against the clip's true stroke). */
export const CLIP = { a: 'rod', b: 'sleeve', zero: 'the rod is fully inserted', hundred: 'it is fully out', down: 'the rod goes in',
  stands: 'The rod stands for a penis, and the sleeve for the body it goes into.', small: 'The first strokes of the clip are shallow', depth: 'pick', top: 'The rod goes in, so it is Top.' };

/** Each step: the title names it, `say` is what to do, `why` what that does and in which words the app talks about it (nothing is used before it
 *  was said). c: the clip's words (CLIP); names: how its two parts are named, {top, bottom}: {key, who, type}. */
export const stepsOf = (c, names) => [
  { id: 'play', title: 'Play the clip', target: '[data-command="player.toggle"]',
    say: () => `Press {player.toggle} and watch the ${c.a} move in the ${c.b}.`,
    why: () => `A funscript is a list of positions over time, from 0 to 100. At 0 ${c.zero}, and at 100 ${c.hundred}.`,
    done: (s) => s.here >= PLAYED },
  { id: 'cuts', title: 'Detect the shots', target: '[data-command="track.detectScenes"]',
    say: () => 'Press **Detect** in the Shots panel.',
    why: () => 'It finds the cuts, two in this clip, and splits the video into shots at them. Each shot is tracked on its own, because a cut moves the whole picture.',
    done: (s) => s.shots > 1 || s.busy === 'scenes' },   // it runs: on to the next step meanwhile
  { id: 'help', title: 'Open the help for a control', linger: 2500,   // Detect's first run waits for the tracker to load: the time is put to use
    say: (s) => `${s.busy ? 'While Detect runs, point' : 'Point'} at any button or panel and press {palette.help}.`,
    why: () => 'A card explains the control and lists its keys. The full guide is built in and works offline.',
    done: (s) => s.helped && !s.busy },
  { id: 'flow', title: 'Run Flow track', target: '[data-command="track.flowPass"]',
    say: () => 'Press **Flow track** in the Shots panel.',
    why: (s) => `It reads the motion of the whole picture (optical flow) and writes a first script for every shot. ${s.gpu === false ? 'Fusion track is more accurate but needs a supported graphics card, so this tour leaves it out.' : 'Nothing has to be painted for it.'}`,
    done: (s) => s.flow && !s.busy },
  { id: 'check', title: 'Check the script against the video', target: 'lane', when: (s) => s.flow || s.fused,
    say: () => `Press {player.toggle}. The line has to go down when ${c.down}, and up when it comes out.`,
    why: () => 'The line in the timeline is the script. Every change to it is saved in the project automatically.',
    done: (s) => s.here >= PLAYED },
  { id: 'flip', title: (s) => (has(s.first) ? `Shot ${s.first[0] + 1} is inverted` : 'Flip a shot'), target: 'shot', when: (s) => s.flow || s.fused,
    say: (s) => (has(s.first) ? 'Press {track.flipAtPlayhead} to flip it.' : has(s.backward) ? 'The shot is inverted now. Press {track.flipAtPlayhead} again to flip it back.' : 'Press {track.flipAtPlayhead} to flip this shot.'),
    why: (s) => (has(s.first) ? `Its line goes up when ${c.down}. Tracking measures the motion, but it can mistake in for out. Check the direction of every shot first.`
      : 'Tracking measures the motion, but it can mistake in for out. This key inverts the whole shot. In this clip, every shot already has the right direction.'),
    done: (s) => s.turned && !has(s.backward) },
  { id: 'top', tab: 'track', title: `Paint the ${c.a}`, gpu: true, target: (s) => (s.picking ? '' : s.tool ? 'top' : TOOL),
    say: (s) => part(s, names.top, `Drag over the ${c.a} in the video until it is covered. \`Shift\` erases.`),
    why: (s) => (s.painted > s.had ? `Top is the character that penetrates, and Bottom the one that is penetrated. ${c.top}` : `Fusion track follows painted parts, and one painted frame per shot is enough. ${c.stands}`),
    done: (s) => s.named > 0 },
  { id: 'bottom', tab: 'track', title: `Paint the ${c.b}`, gpu: true, target: (s) => (s.picking ? '' : s.tool ? 'bottom' : TOOL),
    say: (s) => part(s, names.bottom, `Drag over the ${c.b}. Start away from the ${c.a}, so that the paint becomes a second part.`),
    why: () => 'The stroke is measured between the two parts. A part without a name is not tracked.',
    done: (s) => s.named > 1 },
  { id: 'fuse', tab: 'track', title: 'Run Fusion track', gpu: true, target: '[data-btn="track"]',
    say: (s) => (s.busy ? 'Fusion track is running. The bar below shows its progress.' : 'Press {track.gridFrame} to run Fusion track on this shot.'),
    why: (s) => (s.busy ? 'The first run can take a minute or two, because the model has to load into video memory.' : 'It follows points on both parts through the shot and combines their motion into one stroke.'),
    done: (s) => s.fused && !s.busy },   // parts painted on two frames are tracked in two passes
  { id: 'depth', tab: 'track', title: 'Set the depth source', gpu: true, target: (s) => (has(s.backward) ? 'shot' : s.depthOpen ? `[data-testid="fuse-depth-${c.depth}"]` : '[data-testid="fuse-group"]'), when: (s) => s.canDepth,
    say: (s) => (has(s.backward) ? 'This shot is inverted. Press {track.flipAtPlayhead} to flip it first.' : s.depthOpen ? `Click **${c.depth}** in the **depth** row.` : `Click **${s.chip}** in the bar under the line.`),
    why: () => `${c.small}, but the line draws them at half depth. **${c.depth}** takes the depth from the signal the tracker rated best, which puts them near the top.`,
    done: (s) => s.depth === c.depth },
  { id: 'look', title: 'Check the tracked shot', gpu: true, target: 'shot', when: (s) => s.fused,
    say: (s) => (has(s.backward) ? 'This shot is inverted. Press {track.flipAtPlayhead} to flip it.' : `Press {player.toggle} and compare the line with the ${c.a} again.`),
    why: () => 'This shot now plays the Fusion track, and the other two still play the Flow track. Check every shot after it is tracked.',
    done: (s) => s.here >= PLAYED && !has(s.backward) },
  { id: 'mod', title: 'Add a modifier', target: '[data-look="slap/hips"]',
    say: () => 'Point at **Hips** in the Modifiers panel for a preview, then click it to add it.',
    why: () => 'A modifier changes how the strokes play and leaves the tracked data as it is. It can be edited or removed at any time. Hips adds a short rebound to every deep stroke.',
    done: (s) => s.mods > 0 },
  { id: 'publish', title: 'Publish the script',
    say: () => 'Press {file.publish}, or choose **Publish** in the File menu.',
    why: () => 'It writes the .funscript beside the video with the same name, which is how players find it. The project can be changed and published again.',
    done: (s) => s.published > 0 },
];

// painting one part: the tool, the paint, the name
function part(s, name, paint) {
  if (!s.tool) return 'Press {tracking.groups} to open the Groups tool.';
  if (s.painted <= s.had) return paint;
  return `Name the part: point at the paint and press {tracking.groupsAssignType}. Press \`${name.key}\` for ${name.who}, type \`${name.type}\` and press \`Enter\`.`;
}

/** The steps of this PC: without a card for Fusion track, its steps are left out. */
export const onPC = (steps, s) => steps.filter((x) => !x.gpu || s.gpu !== false);
/** The step after (dir 1: the next one still to do) or before (dir -1) step id. -> its id, 'end' after the last. */
export function move(steps, id, s, dir = 1) {
  const l = onPC(steps, s), at = steps.findIndex((x) => x.id === id), can = (x) => x.when?.(s) ?? true;
  if (dir < 0) return l.findLast((x) => steps.indexOf(x) < at && can(x))?.id ?? id;
  const fresh = { ...s, here: 0, first: s.backward, turned: has(s.backward), helped: false };
  return l.find((x) => steps.indexOf(x) > at && can(x) && !x.done(fresh))?.id ?? 'end';
}
/** One look at the app. st {open, since}: open = the step was seen not done since it began, since = when it got done (0: not yet).
 *  A step that was done when it began (Back) waits for Next. -> {st, go: true when the step is over and has been seen to be} */
export function look(step, st, s, now) {
  if (!step.done(s)) return { st: { open: true, since: 0 }, go: false };
  if (!st.open) return { st, go: false };
  const since = (!s.reading && st.since) || now, wait = step.linger ?? (s.playing ? 5000 : 1200);   // the clip plays: a moment to go on watching
  return { st: { open: true, since }, go: now - since >= wait };
}

/** Which shots the line runs backward in: script [{at, pos}] against the clip's true turns [[ms, pos]], per shot [t0, t1]. A shot
 *  with no line, or one that says neither, is not backward. at(t) -> the script's position. */
export function backwardIn(turns, shots, at) {
  return shots.flatMap(([a, b], k) => {
    const p = turns.filter(([t]) => t >= a && t < b).map(([t, y]) => [at(t), y]).filter(([x]) => Number.isFinite(x));
    const mean = (i) => p.reduce((n, q) => n + q[i], 0) / p.length, mx = mean(0), my = mean(1);
    return p.length > 2 && p.reduce((n, [x, y]) => n + (x - mx) * (y - my), 0) < 0 ? [k] : [];
  });
}

/** A text of the list -> [{t} | {b} | {code} | {id}]. */
export const wordsOf = (text) => text.split(/(\{[\w.]+\}|\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((p) => {
  const m = p.match(/^(?:\{(.+)\}|\*\*(.+)\*\*|`(.+)`)$/);
  return !m ? { t: p } : m[1] ? { id: m[1] } : m[2] ? { b: m[2] } : { code: m[3] };
});
