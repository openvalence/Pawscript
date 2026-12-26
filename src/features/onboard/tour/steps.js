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
export const CLIP = { a: 'rod', b: 'sleeve', watch: 'Watch how far the rod is in the sleeve.', zero: 'the rod is all the way in', hundred: 'it is all the way out', down: 'the rod goes in', short: 'Rod in, line down.',
  stands: 'The rod stands for a penis, and the sleeve for the body it goes into.', small: 'The small strokes at the start only go in a little', depth: 'pick', move: 'the depth comes from the signal the tracker chose, and they move to the top', top: 'The rod goes in, so it is Top.' };

/** c: the clip's words (CLIP); names: how its two parts are named, {top, bottom}: {key, who, type}. */
export const stepsOf = (c, names) => [
  { id: 'play', title: 'Watch the clip', target: '[data-command="player.toggle"]',
    say: () => `Press {player.toggle} to play it. ${c.watch}`,
    why: () => `A script is a line over time. At 0 ${c.zero}, and at 100 ${c.hundred}.`,
    done: (s) => s.here >= PLAYED },
  { id: 'cuts', title: 'Find the shots', target: '[data-command="track.detectScenes"]',
    say: () => 'Press **Detect** in the Shots panel.',
    why: () => 'The camera changes twice in this clip. Detect divides the video at each cut, because the tracker starts over there.',
    done: (s) => s.shots > 1 || s.busy === 'scenes' },   // it runs: on to the next step meanwhile
  { id: 'help', title: 'Ask what anything is', linger: 2500,   // Detect's first run waits for the tracker to load: the time is put to use
    say: (s) => `${s.busy ? 'While Detect works, point' : 'Point'} at any button or panel and press {palette.help}.`,
    why: () => 'It explains the thing under the pointer. The whole guide is built in and works offline.',
    done: (s) => s.helped && !s.busy },
  { id: 'flow', title: 'Make a first script', target: '[data-command="track.flowPass"]',
    say: () => 'Press **Flow track** in the Shots panel.',
    why: (s) => (s.gpu === false ? 'Flow reads the motion of the whole video. Fusion track needs a supported graphics card, so this tour leaves it out.' : 'Flow reads the motion of the whole video. There is nothing to paint.'),
    done: (s) => s.flow && !s.busy },
  { id: 'check', title: 'Compare the line with the picture', target: 'lane', when: (s) => s.flow || s.fused,
    say: () => `Press {player.toggle} and watch both. When ${c.down}, the line goes down.`,
    why: () => 'This line is the script. The project saves itself after every change.',
    done: (s) => s.here >= PLAYED },
  { id: 'flip', title: (s) => (has(s.first) ? `Shot ${s.first[0] + 1} runs backward` : 'Learn the flip key'), target: 'shot', when: (s) => s.flow || s.fused,
    say: (s) => (has(s.first) ? 'Press {track.flipAtPlayhead} to flip it.' : has(s.backward) ? 'The line runs backward now. Press {track.flipAtPlayhead} again to flip it back.' : 'Press {track.flipAtPlayhead} to flip this shot.'),
    why: (s) => (has(s.first) ? `The line goes up there when ${c.down}. The tracker often reads a shot the wrong way round, so check the direction of every shot first.`
      : 'Every shot of this clip came out the right way round. In other videos some run backward, and this key fixes a whole shot.'),
    done: (s) => s.turned && !has(s.backward) },
  { id: 'top', tab: 'track', title: `Paint the ${c.a}`, gpu: true, target: (s) => (s.picking ? '' : s.tool ? 'top' : TOOL),
    say: (s) => part(s, names.top, `Drag on the video until the whole ${c.a} is covered. \`Shift\` erases.`),
    why: (s) => (s.painted > s.had ? `Top is the one that gives, and Bottom the one that receives. ${c.top}` : `${c.stands} Fusion reads the stroke from the parts you paint, and one frame of the shot is enough.`),
    done: (s) => s.named > 0 },
  { id: 'bottom', tab: 'track', title: `Paint the ${c.b}`, gpu: true, target: (s) => (s.picking ? '' : s.tool ? 'bottom' : TOOL),
    say: (s) => part(s, names.bottom, `Drag over the ${c.b}. A stroke that starts away from the ${c.a} begins a new part.`),
    why: () => 'The stroke is measured between the two parts. Parts without a name are not tracked.',
    done: (s) => s.named > 1 },
  { id: 'fuse', tab: 'track', title: 'Track the parts', gpu: true, target: '[data-btn="track"]',
    say: (s) => (s.busy ? 'The tracker follows both parts now. The bar shows how far it is.' : 'Press {track.gridFrame} to start the Fusion track.'),
    why: (s) => (s.busy ? 'The first track can take a minute or two, because the model loads.' : 'It follows both parts through the shot and fuses their motion into one stroke.'),
    done: (s) => s.fused && !s.busy },   // parts painted on two frames are tracked in two passes
  { id: 'depth', tab: 'track', title: 'Choose where the depth comes from', gpu: true, target: (s) => (has(s.backward) ? 'shot' : s.depthOpen ? `[data-testid="fuse-depth-${c.depth}"]` : '[data-testid="fuse-group"]'), when: (s) => s.canDepth,
    say: (s) => (has(s.backward) ? 'The line runs against the picture here. Press {track.flipAtPlayhead} to flip it first.' : s.depthOpen ? `Click **${c.depth}** beside **depth**.` : `Click **${s.chip}** in the bar under the line.`),
    why: () => `${c.small}, but the line draws them in the middle. With **${c.depth}**, ${c.move}.`,
    done: (s) => s.depth === c.depth },
  { id: 'look', title: 'Check the new line', gpu: true, target: 'shot', when: (s) => s.fused,
    say: (s) => (has(s.backward) ? 'The line runs against the picture here. Press {track.flipAtPlayhead} to flip it.' : `Press {player.toggle} and watch the shot. ${c.short}`),
    why: () => 'Fusion plays in this shot now, and Flow still plays in the others. Check every shot after you track it.',
    done: (s) => s.here >= PLAYED && !has(s.backward) },
  { id: 'mod', title: 'Add a modifier', target: '[data-look="slap/hips"]',
    say: () => 'Point at **Hips** in the Modifiers panel to try it. Click it to add it to the shot.',
    why: () => 'A modifier shapes the strokes, and it can be changed or removed at any time. This one adds a short rebound to every deep turn.',
    done: (s) => s.mods > 0 },
  { id: 'publish', title: 'Publish the script',
    say: () => 'Press {file.publish}, or choose **Publish** in the File menu.',
    why: () => 'It writes a .funscript beside the video, where players look for it. The project stays open to change.',
    done: (s) => s.published > 0 },
];

// painting one part: the tool, the paint, the name
function part(s, name, paint) {
  if (!s.tool) return 'Press {tracking.groups} to open the Groups tool.';
  if (s.painted <= s.had) return paint;
  return `Keep the pointer on the paint and press {tracking.groupsAssignType}. Press \`${name.key}\` for ${name.who}, type \`${name.type}\` and press \`Enter\`.`;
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
